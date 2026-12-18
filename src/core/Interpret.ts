import type { ContractInterface, ContractShape, FieldPath } from '@orkestrel/contract'
import type { EmitterInterface } from '@orkestrel/emitter'
import type { LayoutDocument } from '@orkestrel/markdown'
import type { Definition, ReasonResult } from '@orkestrel/reason'
import type {
	Account,
	AccountDefinition,
	Ambiguity,
	Amendment,
	ClarifierInterface,
	ClarifyResult,
	Entity,
	EntityMeasure,
	EntityRule,
	ExtractorInterface,
	ExtractResult,
	FamilyProgram,
	FamilyProgramResult,
	FamilyQualification,
	FamilyQualificationResult,
	FamilyRating,
	FamilyRatingResult,
	FamilyResult,
	FamilyWorkflow,
	FamilyWorkflowResult,
	FormatResult,
	FormatterInterface,
	GenerateResult,
	GeneratorInterface,
	Intent,
	InterpretContextInterface,
	InterpretErrorCode,
	InterpretEventMap,
	InterpretInterface,
	InterpretLayoutOptions,
	InterpretOptions,
	InterpretStage,
	InterpretTurnOptions,
	Interpretation,
	NarratorInterface,
	NormalizeResult,
	NumberRefusals,
	NumberScanOptions,
	NormalizerInterface,
	QuantityBound,
	ReadNumber,
	StageFailure,
	StageRecord,
	Recipe,
	RecipeRecord,
} from './types.js'
import {
	attempt,
	createContract,
	describeFaults,
	errorToMessage,
	isError,
	isArray,
	isString,
	pickDefined,
	preview,
} from '@orkestrel/contract'
import { findFieldShape, formatField } from '@orkestrel/reason'
import { Emitter } from '@orkestrel/emitter'
import { compileEntities, scanNumbers } from './compilers.js'
import {
	BOUND_CUES,
	CONFIDENCE_EXACT,
	INTERPRET_STAGES,
	INTERPRET_TEXT_LIMIT,
	QUANTITY_UNITS,
	REVISION_CUES,
} from './constants.js'
import { amendmentContract } from './contracts.js'
import { InterpretError, isInterpretError } from './errors.js'
import {
	amendEntities,
	assertInterpretation,
	assertRecipe,
	canonicalize,
	collectClaims,
	collectKeywordDomains,
	computeQuantityValue,
	digestValue,
	findEntityField,
	findUnclaimedNumbers,
	inheritIntent,
	matchRecipe,
	matchesArrayField,
	resolveIntent,
	resolveInterpretLayoutOptions,
	resolveInterpretOptions,
	resolveInterpretTurnOptions,
	scopeNumbers,
} from './helpers.js'
import { InterpretContext } from './InterpretContext.js'
import { parseQuantityUnit } from './parsers.js'
import { quantityBoundShape } from './shapers.js'
import { RecipeManager } from './managers/RecipeManager.js'
import { Narrator } from './Narrator.js'
import { Clarifier } from './stages/Clarifier.js'
import { Extractor } from './stages/Extractor.js'
import { Formatter } from './stages/Formatter.js'
import { Generator } from './stages/Generator.js'
import { Normalizer } from './stages/Normalizer.js'

/**
 * Implements the interpretation orchestrator — the sole public entry point of the
 * `interprets` module, mirroring the reasons `Reason` orchestrator shape: it runs the
 * `[normalize, extract, clarify, format, generate]` pipeline, owns the recipe
 * registry and the context, and exposes the reverse direction.
 *
 * @remarks
 * `interpret()` is genuinely synchronous — it returns its
 * {@link Interpretation} directly, never a `Promise` — each phase producing
 * one {@link StageRecord}. Between `extract` and `clarify` the orchestrator matches
 * the classified {@link Intent} against its added {@link Recipe}s and,
 * on a match, assigns the extracted numbers to that recipe's mappings
 * (`assignEntities`) — a recipe-owned step, not a sixth stage. No match, or a
 * matched recipe whose intent confidence falls below the configured `floor`,
 * yields an explicit, auditable incomplete result (a `field: 'intent'`
 * ambiguity, absent subject/definition) rather than an arbitrary fallback
 * recipe. `subject` stays absent while a required ambiguity is open, and
 * `add` refuses a recipe that does not stand with `InterpretError('DEFINITION')`. A stage throw is caught, marked on its record and on
 * `failures`, emitted as `error`, and still yields a visible incomplete result
 * — never a silent fallback. Every result carries a `digest` over its original
 * text plus the matched recipe id/version and the built subject/definition,
 * so re-running the same text against the same recipe version reproduces the
 * same digest (the replay contract). `interpret(text, { previous })` carries from that one turn in
 * place of the history, and `amend` reruns the pipeline from clarify over an interpretation with
 * entities supplied or withdrawn. `describe` / `narrate` are the reverse
 * direction (structure → prose). `destroy()` is idempotent, tears down the
 * registry and the context it constructed itself — a context supplied through
 * `options.context` is shared, so it stays alive for whoever else holds it —
 * then destroys the emitter last; every method afterwards except the
 * {@link emitter} getter throws `InterpretError('DESTROYED', …)`.
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { createFactorGroup, createFieldFactor, createQuantitativeDefinition } from '@orkestrel/reason'
 * import { Interpret, Extractor } from '@orkestrel/interpret'
 *
 * const interpret = new Interpret({
 * 	extractor: new Extractor({ actions: { calculate: 'calculate' }, domains: { arithmetic: ['arithmetic'] } }),
 * 	recipes: [
 * 		{
 * 			id: 't1',
 * 			name: 'Arithmetic',
 * 			domain: 'arithmetic',
 * 			intents: ['calculate'],
 * 			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
 * 			shape: objectShape({ value: numberShape() }),
 * 			computations: [],
 * 			definition: createQuantitativeDefinition('t1', 'Arithmetic', [
 * 				createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
 * 			]),
 * 		},
 * 	],
 * })
 * interpret.interpret('calculate arithmetic value 42').subject // { value: 42 }
 * ```
 */
export class Interpret implements InterpretInterface {
	static readonly #REVISION_CUE_PATTERNS: ReadonlyArray<{
		readonly test: RegExp
		readonly strip: RegExp
	}> = [...REVISION_CUES]
		.sort((left, right) => right.length - left.length)
		.map((cue) => {
			const cueBody = cue.replace(/\s+/g, '\\s+')
			return Object.freeze({
				test: new RegExp(`^${cueBody}(?=$|[\\s,:])`, 'i'),
				strip: new RegExp(`^${cueBody}[\\s,:]*`, 'i'),
			})
		})
	static readonly #FIELD_CONTRACTS = new WeakMap<ContractShape, ContractInterface<unknown>>()

	readonly #recipes: RecipeManager
	readonly #context: InterpretContextInterface
	readonly #ownsContext: boolean
	readonly #normalizer: NormalizerInterface
	readonly #extractor: ExtractorInterface
	readonly #clarifier: ClarifierInterface
	readonly #formatter: FormatterInterface
	readonly #generator: GeneratorInterface
	readonly #floor: number
	readonly #numbers: NumberScanOptions | undefined
	readonly #layout: InterpretLayoutOptions | undefined
	readonly #ownsExtractor: boolean
	readonly #narrator: NarratorInterface
	readonly #emitter: Emitter<InterpretEventMap>
	#destroyed = false

	constructor(options?: InterpretOptions) {
		const resolved = resolveInterpretOptions(options)
		for (const recipe of resolved.recipes ?? []) assertRecipe(recipe)
		this.#floor = resolved.floor
		this.#recipes = new RecipeManager(pickDefined({ recipes: resolved.recipes }))
		this.#ownsContext = resolved.context === undefined
		this.#context =
			resolved.context ?? new InterpretContext(pickDefined({ history: resolved.history }))
		this.#narrator = new Narrator(resolved.narrator)
		this.#layout = resolveInterpretLayoutOptions(resolved.layout)
		this.#normalizer = resolved.normalizer ?? new Normalizer(pickDefined({ layout: this.#layout }))
		this.#numbers = resolved.numbers === undefined ? undefined : structuredClone(resolved.numbers)
		this.#ownsExtractor = resolved.extractor === undefined
		this.#extractor = resolved.extractor ?? new Extractor(pickDefined({ numbers: this.#numbers }))
		this.#clarifier =
			resolved.clarifier ?? new Clarifier({ floor: this.#floor, narrator: this.#narrator })
		this.#formatter = resolved.formatter ?? new Formatter({ narrator: this.#narrator })
		this.#generator = resolved.generator ?? new Generator()
		this.#emitter = new Emitter<InterpretEventMap>(
			pickDefined({ on: resolved.on, error: resolved.error }),
		)
	}

	get emitter(): EmitterInterface<InterpretEventMap> {
		return this.#emitter
	}

	get narrator(): NarratorInterface {
		this.#ensureAlive()
		return this.#narrator
	}

	interpret(texts: readonly string[], options?: InterpretTurnOptions): readonly Interpretation[]
	interpret(text: string, options?: InterpretTurnOptions): Interpretation
	interpret(
		input: string | readonly string[],
		options?: InterpretTurnOptions,
	): Interpretation | readonly Interpretation[] {
		this.#ensureAlive()
		const resolved = resolveInterpretTurnOptions(options)
		const previous = resolved.previous
		if (previous !== undefined) assertInterpretation(previous)
		if (isArray<unknown>(input)) {
			const texts: string[] = []
			for (let index = 0; index < input.length; index += 1) {
				const entry = input[index]
				if (!isString(entry)) {
					throw new InterpretError('OPTIONS', 'Interpret texts must contain only strings')
				}
				texts.push(entry)
			}
			const batchContext =
				previous === undefined
					? undefined
					: new InterpretContext({
							history: texts.length + 1,
							...(this.#context.session === undefined ? {} : { session: this.#context.session }),
						})
			if (batchContext !== undefined && previous !== undefined) batchContext.add(previous)
			const results: Interpretation[] = []
			for (let index = 0; index < texts.length; index += 1) {
				this.#ensureAlive()
				const entry = texts[index]
				if (entry === undefined) continue
				const result = this.#read(
					entry,
					batchContext ?? this.#context,
					resolved.numbers,
					resolved.layout,
				)
				if (result.subject !== undefined) this.#context.subjects.add(result.subject)
				if (result.definition !== undefined) {
					this.#context.definitions.add(result.definition, { id: result.definition.id })
				}
				if (batchContext !== undefined) batchContext.add(result)
				this.#context.add(result)
				this.#emitter.emit('interpret', result)
				results.push(result)
			}
			return results
		}
		this.#ensureAlive()
		const result = this.#read(
			input,
			previous === undefined ? this.#context : this.#seed(previous),
			resolved.numbers,
			resolved.layout,
		)
		if (result.subject !== undefined) this.#context.subjects.add(result.subject)
		if (result.definition !== undefined) {
			this.#context.definitions.add(result.definition, { id: result.definition.id })
		}
		this.#context.add(result)
		this.#emitter.emit('interpret', result)
		return result
	}

	amend(interpretation: Interpretation, amendment: Amendment): Interpretation {
		this.#ensureAlive()
		assertInterpretation(interpretation)
		const record = this.#findRecord(interpretation)
		const changes = this.#admit(amendment)
		const { normalized, entities, ambiguities } = interpretation
		const { mappings, shape } = record.recipe
		const hasRevision = entities.some(
			(entity) =>
				entity.provenance.category === 'extracted' && entity.provenance.detail === 'revision',
		)
		const allRecipes = this.#recipes.recipes().map((item) => item.recipe)
		const chunked = interpretation.document !== undefined
		const ownIntent = hasRevision
			? resolveIntent(
					(chunked && normalized.length > INTERPRET_TEXT_LIMIT
						? this.#extractLayout(normalized)
						: this.#extractor.extract(normalized)
					).intent,
					normalized,
					allRecipes,
				)
			: undefined
		const revisionOffset = hasRevision ? this.#stripRevisionPrefix(normalized) : 0
		const revisedBody = revisionOffset > 0 ? normalized.slice(revisionOffset) : ''
		const activeRevision =
			revisionOffset > 0 &&
			revisedBody.trim() !== '' &&
			ownIntent !== undefined &&
			matchRecipe(ownIntent, allRecipes, 0) === undefined
		const scanned = interpretation.numbers ?? record.recipe.numbers ?? this.#numbers
		const numbers = this.#replay(activeRevision ? revisedBody : normalized, scanned, chunked)
		const rawCompiled = compileEntities(
			numbers,
			mappings,
			activeRevision ? revisedBody : normalized,
			shape,
		)
		const hasReplyEntity = entities.some(
			(entity) =>
				entity.provenance.category === 'extracted' && entity.provenance.detail === 'reply',
		)
		const coveredByPrior = new Set(
			entities
				.filter(
					(entity) =>
						entity.provenance.category === 'carried' || entity.provenance.category === 'proposed',
				)
				.map((entity) => formatField(findEntityField(entity, mappings))),
		)
		const replyFields = hasReplyEntity
			? [
					...mappings
						.map((mapping) => mapping.field)
						.filter((field) => !coveredByPrior.has(formatField(field))),
					...ambiguities
						.map((ambiguity) => ambiguity.field)
						.filter((field) => !coveredByPrior.has(formatField(field))),
				]
			: []
		const replyMatched =
			!activeRevision && rawCompiled.entities.length === 0 && replyFields.length > 0
				? this.#matchStandaloneReply(normalized, numbers, mappings, shape, replyFields)
				: []
		const assigned = activeRevision
			? rawCompiled.entities.map<Entity>((entity) => ({
					...entity,
					provenance: { category: 'extracted', detail: 'revision' },
					...(entity.span === undefined
						? {}
						: {
								span: {
									start: entity.span.start + revisionOffset,
									end: entity.span.end + revisionOffset,
								},
							}),
				}))
			: replyMatched.length === 1
				? replyMatched
				: rawCompiled.entities
		const amendedRefusals =
			activeRevision && rawCompiled.refusals !== undefined
				? {
						...rawCompiled.refusals,
						items: rawCompiled.refusals.items.map((item) => ({
							...item,
							start: item.start + revisionOffset,
							end: item.end + revisionOffset,
						})),
					}
				: replyMatched.length === 1
					? undefined
					: rawCompiled.refusals
		const stated = amendEntities(entities, assigned, changes, record.recipe)
		const removed = new Set(changes.removed)
		// What was stated is settled, so only what the turn itself carried is left to carry.
		const carried = entities.filter(
			(entity) => entity.provenance.category === 'carried' && !removed.has(entity.name),
		)
		const claimNumbers = activeRevision
			? numbers.map((number) => ({
					...number,
					start: number.start + revisionOffset,
					end: number.end + revisionOffset,
				}))
			: numbers
		const unclaimed =
			replyMatched.length === 1
				? []
				: this.#findUnclaimedAfterSettlement(
						claimNumbers,
						collectClaims(assigned, stated),
						mappings,
						amendedRefusals,
					)
		const result = this.#record(
			this.#settle(
				interpretation.text,
				normalized,
				interpretation.intent,
				record,
				stated,
				unclaimed,
				this.#seed({ ...interpretation, entities: carried }),
				// A phase before clarify keeps its record, and one the interpretation holds none of did not run.
				INTERPRET_STAGES.slice(0, INTERPRET_STAGES.indexOf('clarify')).map(
					(stage) =>
						interpretation.stages.find((held) => held.stage === stage) ?? {
							stage,
							input: undefined,
							output: undefined,
							failed: false,
						},
				),
				amendedRefusals,
			),
			scanned,
			interpretation.document,
			interpretation.interrupted,
		)
		this.#emitter.emit('interpret', result)
		return result
	}

	add(recipe: Recipe): void {
		this.#ensureAlive()
		assertRecipe(recipe)
		this.#recipes.add(recipe, { id: recipe.id })
		this.#emitter.emit('add', recipe.id)
	}

	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	remove(target?: string | readonly string[]): boolean | void {
		this.#ensureAlive()
		if (target === undefined) return this.#recipes.remove()
		if (isString(target)) return this.#recipes.remove(target)
		return this.#recipes.remove(target)
	}

	recipe(id: string): Recipe | undefined {
		this.#ensureAlive()
		return this.#recipes.recipe(id)?.recipe
	}

	recipes(): readonly Recipe[] {
		this.#ensureAlive()
		return this.#recipes.recipes().map((record) => record.recipe)
	}

	describe(definition: AccountDefinition): Account {
		this.#ensureAlive()
		return this.#narrator.describe(definition)
	}

	narrate(definition: Definition, result: ReasonResult): Account
	narrate(definition: FamilyQualification, result: FamilyQualificationResult): Account
	narrate(definition: FamilyRating, result: FamilyRatingResult): Account
	narrate(definition: FamilyProgram, result: FamilyProgramResult): Account
	narrate(definition: FamilyWorkflow, result: FamilyWorkflowResult): Account
	narrate(definition: AccountDefinition, result: ReasonResult | FamilyResult): Account
	narrate(definition: AccountDefinition, result: ReasonResult | FamilyResult): Account {
		this.#ensureAlive()
		return this.#narrator.narrate(definition, result)
	}

	destroy(): void {
		if (this.#destroyed) return
		this.#recipes.destroy()
		if (this.#ownsContext) this.#context.destroy()
		this.#destroyed = true
		this.#emitter.emit('destroy')
		this.#emitter.destroy()
	}

	// A context holding one interpretation, so carry-over reads that one and no history.
	#seed(previous: Interpretation): InterpretContextInterface {
		const { session } = this.#context
		const context = new InterpretContext({
			history: 1,
			...(session === undefined ? {} : { session }),
		})
		context.add(previous)
		return context
	}

	// The record an interpretation was read against, or a refusal naming what the registry holds.
	#findRecord(interpretation: Interpretation): RecipeRecord {
		const { recipe, version } = interpretation
		const record = recipe === undefined ? undefined : this.#recipes.recipe(recipe)
		if (record !== undefined && record.version === version) return record
		throw new InterpretError(
			'VERSION',
			recipe === undefined
				? 'The interpretation matched no recipe, so there is none to amend it under'
				: `Recipe ${preview(recipe)} version ${String(version)} is not held; ${
						record === undefined
							? 'the registry holds no recipe of that id'
							: `the registry holds version ${String(record.version)}`
					}`,
		)
	}

	// An amendment owned and admitted whole, with each entity named once.
	#admit(amendment: Amendment): Amendment {
		const owned = amendmentContract.own(amendment)
		if (!owned.success) {
			const { faults, cause } = owned.error
			throw new InterpretError(
				'AMENDMENT',
				`Amendment is malformed: ${
					faults.length > 0
						? describeFaults(faults, amendmentContract.schema)
						: errorToMessage(cause)
				}`,
				{ faults },
			)
		}
		const names = [
			...(owned.value.entities ?? []).map((entity) => entity.name),
			...(owned.value.removed ?? []),
		]
		const repeated = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))]
		if (repeated.length > 0) {
			throw new InterpretError(
				'AMENDMENT',
				`Amendment names ${repeated.map((name) => preview(name)).join(', ')} more than once; supply or withdraw each entity once`,
				{ faults: [] },
			)
		}
		return owned.value
	}

	// Reads a text to a result that is not recorded yet.
	#read(
		text: string,
		context: InterpretContextInterface,
		turn: NumberScanOptions | undefined,
		turnLayout: boolean | InterpretLayoutOptions | undefined,
	): Interpretation {
		const stages: StageRecord[] = []
		const normalizer =
			turnLayout === undefined
				? this.#normalizer
				: new Normalizer(pickDefined({ layout: turnLayout }))

		const normalizedResult = attempt(() => normalizer.normalize(text))
		if (!normalizedResult.success) {
			const error = normalizedResult.error
			return this.#fail(
				text,
				text,
				{ confidence: 0 },
				[],
				[],
				stages,
				'normalize',
				isInterpretError(error) && error.code === 'TEXT_LIMIT' ? 'TEXT_LIMIT' : 'NORMALIZE_FAILED',
				text,
				error,
				['extract', 'clarify', 'format', 'generate'],
				undefined,
				undefined,
			)
		}
		const normalized: NormalizeResult = normalizedResult.value
		const doc = normalized.document
		const interrupted = normalized.interrupted
		const chunked = doc !== undefined
		stages.push({ stage: 'normalize', input: text, output: normalized, failed: false })

		const extractResult = attempt(() =>
			chunked && normalized.text.length > INTERPRET_TEXT_LIMIT
				? this.#extractLayout(normalized.text)
				: this.#extractor.extract(normalized.text),
		)
		if (!extractResult.success) {
			const error = extractResult.error
			return this.#record(
				this.#fail(
					text,
					normalized.text,
					{ confidence: 0 },
					[],
					[],
					stages,
					'extract',
					'EXTRACT_FAILED',
					normalized.text,
					error,
					['clarify', 'format', 'generate'],
					undefined,
					undefined,
				),
				undefined,
				doc,
				interrupted,
			)
		}
		const extract: ExtractResult = extractResult.value
		stages.push({ stage: 'extract', input: normalized.text, output: extract, failed: false })

		const recipes = this.#recipes.recipes().map((record) => record.recipe)
		const resolved = resolveIntent(extract.intent, normalized.text, recipes)
		const matched = matchRecipe(resolved, recipes, this.#floor)
		const primary = matched === undefined ? undefined : this.#recipes.recipe(matched.id)

		if (primary !== undefined) {
			const scanned = turn ?? primary.recipe.numbers ?? this.#numbers
			const numbers = this.#scan(normalized.text, scanned, extract.occurrences, chunked)
			const { mappings, shape } = primary.recipe
			const compiled = compileEntities(numbers, mappings, normalized.text, shape)
			return this.#record(
				this.#settle(
					text,
					normalized.text,
					resolved,
					primary,
					compiled.entities,
					this.#findUnclaimedAfterSettlement(
						numbers,
						compiled.entities,
						mappings,
						compiled.refusals,
					),
					context,
					stages,
					compiled.refusals,
				),
				scanned,
				doc,
				interrupted,
			)
		}

		const continued = this.#continue(
			normalized.text,
			resolved,
			recipes,
			context,
			turn,
			extract.occurrences,
			chunked,
		)
		if (continued === undefined) {
			return this.#record(
				this.#gate(text, normalized.text, resolved, [], stages, 'NO_RECIPE', undefined, undefined),
				undefined,
				doc,
				interrupted,
			)
		}

		return this.#record(
			this.#settle(
				text,
				normalized.text,
				continued.intent,
				continued.record,
				continued.entities,
				continued.unclaimed,
				context,
				stages,
				continued.refusals,
			),
			continued.numbers,
			doc,
			interrupted,
		)
	}

	#splitChunks(text: string): ReadonlyArray<{ readonly text: string; readonly offset: number }> {
		const chunks: Array<{ readonly text: string; readonly offset: number }> = []
		const state = { start: 0, cursor: 0 }
		while (state.start < text.length) {
			if (text.length - state.start <= INTERPRET_TEXT_LIMIT) {
				chunks.push({ text: text.slice(state.start), offset: state.start })
				break
			}
			const limit = state.start + INTERPRET_TEXT_LIMIT
			const breakAt = text.lastIndexOf('\n', limit)
			const end = breakAt >= state.start ? breakAt + 1 : limit
			chunks.push({ text: text.slice(state.start, end), offset: state.start })
			state.start = end
		}
		return chunks
	}

	#extractLayout(text: string): ExtractResult {
		const chunks = this.#splitChunks(text)
		const numbers: number[] = []
		const occurrences: ReadNumber[] = []
		const tally = { sentenceOffset: 0, segmentOffset: 0 }
		const best: { intent: Intent } = { intent: { confidence: 0 } }
		for (const chunk of chunks) {
			const part = this.#extractor.extract(chunk.text)
			if (
				part.intent.confidence > best.intent.confidence ||
				(part.intent.confidence === best.intent.confidence &&
					part.intent.domain !== undefined &&
					best.intent.domain === undefined)
			) {
				best.intent = part.intent
			}
			for (const num of part.numbers) numbers.push(num)
			const partOcc = part.occurrences ?? scanNumbers(chunk.text)
			const localMax = { sentence: -1, segment: -1 }
			for (const entry of partOcc) {
				if (entry.sentence > localMax.sentence) localMax.sentence = entry.sentence
				if (entry.segment > localMax.segment) localMax.segment = entry.segment
				occurrences.push({
					...entry,
					start: chunk.offset + entry.start,
					end: chunk.offset + entry.end,
					sentence: tally.sentenceOffset + entry.sentence,
					segment: tally.segmentOffset + entry.segment,
				})
			}
			if (localMax.sentence >= 0) tally.sentenceOffset += localMax.sentence + 1
			if (localMax.segment >= 0) tally.segmentOffset += localMax.segment + 1
		}
		return { intent: best.intent, numbers, occurrences }
	}

	#scanChunked(text: string, options: NumberScanOptions | undefined): readonly ReadNumber[] {
		const chunks = this.#splitChunks(text)
		const occurrences: ReadNumber[] = []
		const tally = { sentenceOffset: 0, segmentOffset: 0 }
		for (const chunk of chunks) {
			const partOcc = scanNumbers(chunk.text, options)
			const localMax = { sentence: -1, segment: -1 }
			for (const entry of partOcc) {
				if (entry.sentence > localMax.sentence) localMax.sentence = entry.sentence
				if (entry.segment > localMax.segment) localMax.segment = entry.segment
				occurrences.push({
					...entry,
					start: chunk.offset + entry.start,
					end: chunk.offset + entry.end,
					sentence: tally.sentenceOffset + entry.sentence,
					segment: tally.segmentOffset + entry.segment,
				})
			}
			if (localMax.sentence >= 0) tally.sentenceOffset += localMax.sentence + 1
			if (localMax.segment >= 0) tally.segmentOffset += localMax.segment + 1
		}
		return occurrences
	}

	// The numbers one text reads as under the scan options in force: a scan with them when a tier
	// set them, else the extractor's own occurrences, else the default scan. The extractor's
	// occurrences stand for a scan with them when this orchestrator built that extractor itself.
	#scan(
		text: string,
		numbers: NumberScanOptions | undefined,
		occurrences: readonly ReadNumber[] | undefined,
		chunked: boolean,
	): readonly ReadNumber[] {
		if (numbers === undefined) {
			if (occurrences !== undefined) return occurrences
			return chunked && text.length > INTERPRET_TEXT_LIMIT
				? this.#scanChunked(text, undefined)
				: scanNumbers(text)
		}
		if (occurrences !== undefined && this.#ownsExtractor && numbers === this.#numbers) {
			return occurrences
		}
		return chunked && text.length > INTERPRET_TEXT_LIMIT
			? this.#scanChunked(text, numbers)
			: scanNumbers(text, numbers)
	}

	// The same scan an earlier interpretation read under, run again over one text.
	#replay(
		text: string,
		numbers: NumberScanOptions | undefined,
		chunked: boolean,
	): readonly ReadNumber[] {
		if (numbers !== undefined) {
			return chunked && text.length > INTERPRET_TEXT_LIMIT
				? this.#scanChunked(text, numbers)
				: scanNumbers(text, numbers)
		}
		const extract =
			chunked && text.length > INTERPRET_TEXT_LIMIT
				? this.#extractLayout(text)
				: this.#extractor.extract(text)
		if (extract.occurrences !== undefined) return extract.occurrences
		return chunked && text.length > INTERPRET_TEXT_LIMIT
			? this.#scanChunked(text, undefined)
			: scanNumbers(text)
	}

	// A result carrying the scan options and layout provenance it was read under.
	#record(
		result: Interpretation,
		numbers: NumberScanOptions | undefined,
		document?: LayoutDocument,
		interrupted?: boolean,
	): Interpretation {
		if (numbers === undefined && document === undefined && interrupted !== true) return result
		return {
			...result,
			...(numbers === undefined ? {} : { numbers: structuredClone(numbers) }),
			...(document === undefined ? {} : { document }),
			...(interrupted === true ? { interrupted: true } : {}),
		}
	}

	// Continuation when no fresh domain matched: handles open single-slot compatible replies,
	// open mapped follow-ups, and explicit-cue anchored verbal revisions on settled turns.
	#continue(
		normalized: string,
		resolved: Intent,
		recipes: readonly Recipe[],
		context: InterpretContextInterface,
		turn: NumberScanOptions | undefined,
		occurrences?: readonly ReadNumber[],
		chunked: boolean = false,
	):
		| {
				readonly intent: Intent
				readonly record: RecipeRecord
				readonly entities: readonly Entity[]
				readonly unclaimed: ReadonlyArray<number | string>
				readonly refusals: NumberRefusals | undefined
				readonly numbers: NumberScanOptions | undefined
		  }
		| undefined {
		if (resolved.domain !== undefined) return undefined
		if (collectKeywordDomains(normalized, recipes).length > 1) return undefined
		const latest = context.previous().at(-1)
		if (
			latest === undefined ||
			latest.recipe === undefined ||
			latest.failures.length > 0 ||
			latest.intent.domain === undefined
		) {
			return undefined
		}
		const candidate = this.#recipes.recipe(latest.recipe)
		if (
			candidate === undefined ||
			candidate.version !== latest.version ||
			candidate.recipe.domain.toLowerCase() !== latest.intent.domain.toLowerCase()
		) {
			return undefined
		}
		const { mappings, shape } = candidate.recipe
		const scanned = turn ?? candidate.recipe.numbers ?? this.#numbers

		// Explicit-cue anchored verbal revision on an already settled prior turn (`continuation-13` / `14`).
		if (latest.subject !== undefined) {
			const offset = this.#stripRevisionPrefix(normalized)
			if (offset === 0) return undefined
			const prefixLower = normalized.slice(0, offset).toLowerCase()
			const prefixActionCreate = resolved.action === 'create' && /\bmake\b/i.test(prefixLower)
			const actionCompatible =
				resolved.action === undefined ||
				resolved.action === 'update' ||
				prefixActionCreate ||
				candidate.recipe.intents.length === 0 ||
				candidate.recipe.intents.some(
					(action) => action.toLowerCase() === resolved.action?.toLowerCase(),
				)
			if (!actionCompatible) return undefined
			const revisedBody = normalized.slice(offset)
			if (revisedBody.trim() === '') return undefined
			const revisedNumbers = this.#replay(revisedBody, scanned, chunked)
			const revisedCompiled = compileEntities(revisedNumbers, mappings, revisedBody, shape)
			if (revisedCompiled.entities.length === 0) return undefined
			const intentForRevision: Intent =
				(resolved.action === 'update' || prefixActionCreate) &&
				candidate.recipe.intents.length > 0 &&
				!candidate.recipe.intents.some(
					(action) => action.toLowerCase() === resolved.action?.toLowerCase(),
				)
					? {
							...(resolved.domain === undefined ? {} : { domain: resolved.domain }),
							confidence: resolved.confidence,
						}
					: resolved
			const { subject: _omittedSubject, ...unsettled } = latest
			const inherited = inheritIntent(intentForRevision, unsettled)
			if (matchRecipe(inherited, recipes, 0)?.id !== candidate.recipe.id) return undefined
			return {
				intent: inherited,
				record: candidate,
				entities: revisedCompiled.entities.map((entity) => ({
					...entity,
					provenance: { category: 'extracted', detail: 'revision' },
					...(entity.span === undefined
						? {}
						: {
								span: {
									start: entity.span.start + offset,
									end: entity.span.end + offset,
								},
							}),
				})),
				unclaimed: this.#findUnclaimedAfterSettlement(
					revisedNumbers,
					revisedCompiled.entities,
					mappings,
					revisedCompiled.refusals,
				),
				refusals:
					revisedCompiled.refusals === undefined
						? undefined
						: {
								...revisedCompiled.refusals,
								items: revisedCompiled.refusals.items.map((item) => ({
									...item,
									start: item.start + offset,
									end: item.end + offset,
								})),
							},
				numbers: scanned,
			}
		}

		if (
			resolved.action !== undefined &&
			candidate.recipe.intents.length > 0 &&
			!candidate.recipe.intents.some(
				(action) => action.toLowerCase() === resolved.action?.toLowerCase(),
			)
		) {
			return undefined
		}
		const numbers = this.#scan(normalized, scanned, occurrences, chunked)
		const compiled = compileEntities(numbers, mappings, normalized, shape)
		const inherited = inheritIntent(resolved, latest)
		if (matchRecipe(inherited, recipes, 0)?.id !== candidate.recipe.id) return undefined
		if (compiled.entities.length > 0) {
			return {
				intent: inherited,
				record: candidate,
				entities: compiled.entities,
				unclaimed: this.#findUnclaimedAfterSettlement(
					numbers,
					compiled.entities,
					mappings,
					compiled.refusals,
				),
				refusals: compiled.refusals,
				numbers: scanned,
			}
		}

		// Open-turn single-slot reply settlement (`continuation-11a` / `11b`).
		if (latest.ambiguities.length > 0) {
			const replyMatches = this.#matchStandaloneReply(
				normalized,
				numbers,
				mappings,
				shape,
				latest.ambiguities.map((ambiguity) => ambiguity.field),
			)
			if (replyMatches.length === 1 && replyMatches[0] !== undefined) {
				return {
					intent: inherited,
					record: candidate,
					entities: [replyMatches[0]],
					unclaimed: [],
					refusals: undefined,
					numbers: scanned,
				}
			}
		}

		const soleNumber = numbers.length === 1 ? numbers[0] : undefined
		const openScalarReply =
			latest.ambiguities.length > 0 &&
			soleNumber !== undefined &&
			soleNumber.value !== undefined &&
			soleNumber.unreadable === undefined &&
			soleNumber.foreign === undefined &&
			normalized.slice(0, soleNumber.start).trim() === '' &&
			/^[.,!?]*$/.test(normalized.slice(soleNumber.end).trim())
		if (!openScalarReply) return undefined
		return {
			intent: inherited,
			record: candidate,
			entities: compiled.entities,
			unclaimed: this.#findUnclaimedAfterSettlement(
				numbers,
				compiled.entities,
				mappings,
				compiled.refusals,
			),
			refusals: compiled.refusals,
			numbers: scanned,
		}
	}

	#findUnclaimedAfterSettlement(
		numbers: readonly ReadNumber[],
		entities: readonly Entity[],
		mappings: readonly EntityRule[],
		refusals: NumberRefusals | undefined,
	): ReadonlyArray<number | string> {
		const scoped = scopeNumbers(numbers, mappings)
		if (refusals === undefined || refusals.items.length === 0 || entities.length === 0) {
			return findUnclaimedNumbers(scoped, entities)
		}
		const settledFields = new Set(
			entities.map((entity) => formatField(findEntityField(entity, mappings))),
		)
		const settledSpans = refusals.items.filter(
			(item) =>
				item.reason === 'correction' &&
				item.field !== undefined &&
				settledFields.has(formatField(item.field)),
		)
		if (settledSpans.length === 0) return findUnclaimedNumbers(scoped, entities)
		const filtered = scoped.filter(
			(number) =>
				!settledSpans.some((item) => item.start === number.start && item.end === number.end),
		)
		return findUnclaimedNumbers(filtered, entities)
	}

	// The pipeline from the confidence gate on, over what a text or an amendment states. The one
	// path to a result, so an amended interpretation is settled as a read one is.
	#settle(
		text: string,
		normalized: string,
		intent: Intent,
		record: RecipeRecord,
		stated: readonly Entity[],
		unclaimed: ReadonlyArray<number | string>,
		context: InterpretContextInterface,
		stages: StageRecord[],
		refusals?: NumberRefusals,
	): Interpretation {
		const { recipe, version } = record
		if (intent.confidence < this.#floor) {
			return this.#gate(
				text,
				normalized,
				intent,
				stated,
				stages,
				'LOW_CONFIDENCE',
				recipe.id,
				version,
				refusals,
			)
		}

		const clarifiedResult = attempt(() =>
			this.#clarifier.clarify(stated, recipe, context, intent, unclaimed, refusals?.items),
		)
		if (!clarifiedResult.success) {
			const error = clarifiedResult.error
			return this.#fail(
				text,
				normalized,
				intent,
				stated,
				[],
				stages,
				'clarify',
				'CLARIFY_FAILED',
				stated,
				error,
				['format', 'generate'],
				recipe.id,
				version,
				refusals,
			)
		}
		const clarified: ClarifyResult = clarifiedResult.value
		stages.push({ stage: 'clarify', input: stated, output: clarified, failed: false })

		const formatInput = { intent, entities: clarified.entities, ambiguities: clarified.ambiguities }
		const formattedResult = attempt(() =>
			this.#formatter.format(intent, recipe, clarified.entities, clarified.ambiguities),
		)
		if (!formattedResult.success) {
			const error = formattedResult.error
			return this.#fail(
				text,
				normalized,
				intent,
				clarified.entities,
				clarified.ambiguities,
				stages,
				'format',
				'FORMAT_FAILED',
				formatInput,
				error,
				['generate'],
				recipe.id,
				version,
				refusals,
			)
		}
		const formatted: FormatResult = formattedResult.value
		stages.push({ stage: 'format', input: formatInput, output: formatted, failed: false })

		// A subject the door refused, or one a required question stands over, is no subject, so it
		// is not built: no stage record or mapping holds what the door refused.
		if (clarified.ambiguities.some((ambiguity) => ambiguity.required)) {
			stages.push({ stage: 'generate', input: undefined, output: undefined, failed: false })
			const digest = digestValue({
				text,
				recipeId: recipe.id,
				version,
				subject: undefined,
				definition: recipe.definition,
			})
			return {
				...(refusals === undefined ? {} : { refusals }),
				text,
				normalized,
				intent,
				recipe: recipe.id,
				version,
				entities: clarified.entities,
				definition: recipe.definition,
				mappings: [],
				ambiguities: clarified.ambiguities,
				repairs: clarified.repairs,
				defaulted: clarified.defaulted,
				prompt: formatted.prompt,
				stages,
				failures: [],
				confidence: 0,
				digest,
			}
		}

		const generatedResult = attempt(() => this.#generator.generate(clarified.entities, recipe))
		if (!generatedResult.success) {
			const error = generatedResult.error
			return this.#fail(
				text,
				normalized,
				intent,
				clarified.entities,
				clarified.ambiguities,
				stages,
				'generate',
				'GENERATE_FAILED',
				clarified.entities,
				error,
				[],
				recipe.id,
				version,
				refusals,
			)
		}
		const generated: GenerateResult = generatedResult.value
		stages.push({ stage: 'generate', input: clarified.entities, output: generated, failed: false })

		const digest = digestValue({
			text,
			recipeId: recipe.id,
			version,
			subject: generated.subject,
			definition: generated.definition,
		})
		return {
			...(refusals === undefined ? {} : { refusals }),
			text,
			normalized,
			intent,
			recipe: recipe.id,
			version,
			entities: clarified.entities,
			subject: generated.subject,
			definition: generated.definition,
			mappings: generated.mappings,
			ambiguities: clarified.ambiguities,
			repairs: clarified.repairs,
			defaulted: clarified.defaulted,
			prompt: formatted.prompt,
			stages,
			failures: [],
			confidence: generated.confidence,
			digest,
		}
	}

	// A NO_RECIPE / LOW_CONFIDENCE match gate — an explicit incomplete result
	// carrying a `field: 'intent'` ambiguity whose candidates are the added
	// recipes' domain names, plus the matching StageFailure. The question
	// renders through the narrator's `ambiguity.*` line, so gate wording stays
	// caller data. No `error` emit — a gate is a deliberate incomplete outcome,
	// not a stage throw.
	#gate(
		text: string,
		normalized: string,
		intent: Intent,
		entities: readonly Entity[],
		stages: StageRecord[],
		code: 'NO_RECIPE' | 'LOW_CONFIDENCE',
		recipeId: string | undefined,
		version: number | undefined,
		refusals?: NumberRefusals,
	): Interpretation {
		const domains = [...new Set(this.#recipes.recipes().map((record) => record.recipe.domain))]
		const ambiguity: Ambiguity = {
			field: 'intent',
			question: this.#narrator.line(
				code === 'NO_RECIPE' ? 'ambiguity.intent' : 'ambiguity.confidence',
				{},
			),
			candidates: domains,
			required: true,
		}
		const failure: StageFailure = {
			stage: 'clarify',
			code,
			message:
				code === 'NO_RECIPE'
					? 'No added recipe matched the classified intent'
					: 'Classified intent confidence fell below the configured floor',
		}
		return this.#assemble(
			text,
			normalized,
			intent,
			entities,
			[ambiguity],
			stages,
			[failure],
			['clarify', 'format', 'generate'],
			recipeId,
			version,
			refusals,
		)
	}

	// A stage throw — mark the failed stage's record, emit `error` with the raw
	// thrown value, and assemble a visible incomplete result. The one site the
	// thrown value is rendered to a message (folded here, its sole use).
	#fail(
		text: string,
		normalized: string,
		intent: Intent,
		entities: readonly Entity[],
		ambiguities: readonly Ambiguity[],
		stages: StageRecord[],
		stage: InterpretStage,
		code: InterpretErrorCode,
		input: unknown,
		error: unknown,
		remaining: readonly InterpretStage[],
		recipeId: string | undefined,
		version: number | undefined,
		refusals?: NumberRefusals,
	): Interpretation {
		const message = isError(error) ? error.message : String(error)
		stages.push({ stage, input, output: undefined, failed: true, error: message })
		this.#emitter.emit('error', error)
		return this.#assemble(
			text,
			normalized,
			intent,
			entities,
			ambiguities,
			stages,
			[{ stage, code, message }],
			remaining,
			recipeId,
			version,
			refusals,
		)
	}

	// Assemble a visible incomplete result: pad the un-run stages with skipped
	// records so `stages` always holds one record per phase, and digest over the known
	// pre-image.
	#assemble(
		text: string,
		normalized: string,
		intent: Intent,
		entities: readonly Entity[],
		ambiguities: readonly Ambiguity[],
		stages: StageRecord[],
		failures: readonly StageFailure[],
		remaining: readonly InterpretStage[],
		recipeId: string | undefined,
		version: number | undefined,
		refusals?: NumberRefusals,
	): Interpretation {
		for (const stage of remaining) {
			stages.push({ stage, input: undefined, output: undefined, failed: false })
		}
		const digest = digestValue({
			text,
			recipeId,
			version,
			subject: undefined,
			definition: undefined,
		})
		return {
			text,
			normalized,
			...(refusals === undefined ? {} : { refusals }),
			intent,
			...(recipeId === undefined ? {} : { recipe: recipeId }),
			...(version === undefined ? {} : { version }),
			entities,
			mappings: [],
			ambiguities,
			repairs: [],
			defaulted: [],
			prompt: '',
			stages,
			failures: [...failures],
			confidence: 0,
			digest,
		}
	}

	#matchRevisionLead(slice: string): number {
		const leadingWs = /^\s*/.exec(slice)?.[0].length ?? 0
		const trimmedSlice = slice.slice(leadingWs)
		const matchedCue = Interpret.#REVISION_CUE_PATTERNS.find((entry) =>
			entry.test.test(trimmedSlice),
		)
		if (matchedCue === undefined) return 0
		const cueMatch = matchedCue.strip.exec(trimmedSlice)
		return cueMatch === null ? 0 : leadingWs + cueMatch[0].length
	}

	#stripRevisionPrefix(normalized: string): number {
		const firstOffset = this.#matchRevisionLead(normalized)
		if (firstOffset === 0) return 0
		return firstOffset + this.#matchRevisionLead(normalized.slice(firstOffset))
	}

	#resolveReplySourceUnit(
		number: ReadNumber,
		rawUnit: string | undefined,
		measure: EntityMeasure,
	): string | undefined {
		if (number.money === true && measure.unit !== 'usd') return undefined
		if (number.percent === true && measure.dimension !== 'ratio') return undefined
		if (rawUnit !== undefined) {
			const stripped = rawUnit.replace(/\.+$/u, '')
			if (
				/^(?:watts?|kilowatts?|kw|megawatts?|mw|sqft|acres?|hectares?|tons?|tonnes?|pints?|cups?|floz)$/i.test(
					stripped,
				)
			) {
				return undefined
			}
		}
		const parsedUnit =
			rawUnit === undefined
				? undefined
				: parseQuantityUnit(
						rawUnit.toLowerCase() === 'in.' ? 'in.' : rawUnit.replace(/\.+$/u, ''),
						measure,
					)
		const targetUnit = Object.hasOwn(QUANTITY_UNITS, measure.unit)
			? QUANTITY_UNITS[measure.unit]
			: undefined
		if (
			parsedUnit !== undefined &&
			(targetUnit === undefined ||
				parsedUnit.dimension !== measure.dimension ||
				parsedUnit.base !== targetUnit.base)
		) {
			return undefined
		}
		return parsedUnit !== undefined
			? parsedUnit.unit
			: number.percent === true
				? 'percent'
				: measure.unit
	}

	#matchStandaloneReply(
		normalized: string,
		numbers: readonly ReadNumber[],
		mappings: readonly EntityRule[],
		shape: ContractShape,
		targetFields: readonly FieldPath[],
	): readonly Entity[] {
		const boundCanonical = canonicalize(quantityBoundShape)
		const soleNumber =
			numbers.length === 1
				? numbers[0]
				: numbers.length === 2 && numbers[0]?.bound?.relation === 'between'
					? numbers[0]
					: undefined
		const upperPair =
			numbers.length === 2 && soleNumber?.bound?.relation === 'between' ? numbers[1] : undefined
		if (soleNumber !== undefined) {
			const endSpanNum = upperPair ?? soleNumber
			const beforeNum = normalized
				.slice(0, soleNumber.start)
				.trim()
				.toLowerCase()
				.replace(/\s+/g, ' ')
			const leadAllowed =
				beforeNum === '' ||
				(soleNumber.bound !== undefined &&
					[
						...BOUND_CUES.above,
						...BOUND_CUES.below,
						...BOUND_CUES.from,
						...BOUND_CUES.to,
						...BOUND_CUES.between,
					].includes(beforeNum))
			const afterLead = normalized.slice(endSpanNum.end)
			const rawAfter = afterLead.trim()
			const unitSpaceMatch = /^(\s*)([a-z\p{L}°]+\.?)/iu.exec(afterLead)
			const unitToken = unitSpaceMatch?.[2]
			const tailCueRegex =
				/^,?\s*(?:or more|and up|or less|or fewer|at least|at most|minimum|min|maximum|max|tops)\b/iu
			if (leadAllowed) {
				const compatible: Entity[] = []
				const seenFields = new Set<string>()
				for (const targetField of targetFields) {
					const key = formatField(targetField)
					if (seenFields.has(key)) continue
					seenFields.add(key)
					const mapping = mappings.find((item) => formatField(item.field) === key)
					const fieldShape = findFieldShape(shape, targetField)
					if (!fieldShape.declared || fieldShape.shape === undefined) continue
					const cleanedUnit =
						unitToken === undefined
							? undefined
							: unitToken.toLowerCase() === 'in.'
								? 'in.'
								: unitToken.replace(/\.+$/u, '')
					const parsedUnit =
						cleanedUnit === undefined ? undefined : parseQuantityUnit(cleanedUnit, mapping?.measure)
					const consumedUnit = parsedUnit !== undefined && unitSpaceMatch !== null
					const tailAfterUnit = consumedUnit
						? afterLead.slice(unitSpaceMatch[0].length).trim()
						: rawAfter
					const tailCueMatch =
						soleNumber.bound === undefined ? null : tailCueRegex.exec(tailAfterUnit)
					const residualTail =
						tailCueMatch === null
							? tailAfterUnit
							: tailAfterUnit.slice(tailCueMatch[0].length).trim()
					if (!/^[.,!?]*$/u.test(residualTail)) continue
					const resolvedEnd = consumedUnit
						? endSpanNum.end + unitSpaceMatch[0].length
						: endSpanNum.end
					const targetBound = canonicalize(fieldShape.shape) === boundCanonical
					if (soleNumber.bound !== undefined) {
						if (!targetBound) continue
						const measure = mapping?.measure
						if (measure !== undefined) {
							const srcUnit = this.#resolveReplySourceUnit(
								soleNumber,
								consumedUnit ? unitToken : undefined,
								measure,
							)
							if (srcUnit === undefined) continue
							const cMin =
								soleNumber.bound.minimum === undefined
									? undefined
									: computeQuantityValue(soleNumber.bound.minimum, srcUnit, measure.unit)
							const cMax =
								soleNumber.bound.maximum === undefined
									? undefined
									: computeQuantityValue(soleNumber.bound.maximum, srcUnit, measure.unit)
							if (cMin?.unreadable !== undefined || cMax?.unreadable !== undefined) continue
							const convertedBound: QuantityBound = {
								relation: soleNumber.bound.relation,
								...(cMin?.value === undefined ? {} : { minimum: cMin.value }),
								...(cMax?.value === undefined ? {} : { maximum: cMax.value }),
							}
							compatible.push({
								name: mapping?.entity ?? key,
								...(mapping === undefined ? { field: targetField } : {}),
								value: convertedBound,
								provenance: { category: 'extracted', detail: 'reply' },
								confidence: CONFIDENCE_EXACT,
								span: { start: soleNumber.start, end: resolvedEnd },
							})
						} else {
							if (consumedUnit) continue
							compatible.push({
								name: mapping?.entity ?? key,
								...(mapping === undefined ? { field: targetField } : {}),
								value: soleNumber.bound,
								provenance: { category: 'extracted', detail: 'reply' },
								confidence: CONFIDENCE_EXACT,
								span: { start: soleNumber.start, end: endSpanNum.end },
							})
						}
						continue
					}
					if (
						targetBound ||
						soleNumber.value === undefined ||
						soleNumber.unreadable !== undefined ||
						soleNumber.foreign !== undefined
					) {
						continue
					}
					const measure = mapping?.measure
					const srcUnit =
						measure === undefined
							? undefined
							: this.#resolveReplySourceUnit(
									soleNumber,
									consumedUnit ? unitToken : undefined,
									measure,
								)
					const convertedScalar =
						measure !== undefined && srcUnit !== undefined
							? computeQuantityValue(soleNumber.value, srcUnit, measure.unit)
							: undefined
					if (
						measure !== undefined &&
						(convertedScalar === undefined ||
							convertedScalar.unreadable !== undefined ||
							convertedScalar.value === undefined)
					) {
						continue
					}
					if (measure === undefined && consumedUnit) continue
					const resolvedScalar = convertedScalar?.value ?? soleNumber.value
					const targetFieldShape = fieldShape.shape
					const cachedContract = Interpret.#FIELD_CONTRACTS.get(targetFieldShape)
					const contract =
						cachedContract !== undefined
							? { success: true as const, value: cachedContract }
							: attempt(() => createContract(targetFieldShape))
					if (cachedContract === undefined && contract.success) {
						Interpret.#FIELD_CONTRACTS.set(targetFieldShape, contract.value)
					}
					const wrappedValue = matchesArrayField(shape, targetField)
						? [resolvedScalar]
						: resolvedScalar
					if (contract.success && contract.value.is(wrappedValue)) {
						compatible.push({
							name: mapping?.entity ?? key,
							...(mapping === undefined ? { field: targetField } : {}),
							value: wrappedValue,
							provenance: { category: 'extracted', detail: 'reply' },
							confidence: CONFIDENCE_EXACT,
							span: { start: soleNumber.start, end: resolvedEnd },
						})
					}
				}
				return compatible
			}
		}

		// Standalone discrete value reply (`numbers.length === 0`).
		if (numbers.length === 0) {
			const trimmed = normalized.trim()
			const bare = trimmed
				.replace(/[.,!?]+$/u, '')
				.trim()
				.toLowerCase()
				.replace(/\s+/g, ' ')
			if (bare !== '') {
				const compatibleValues: Entity[] = []
				const seenFields = new Set<string>()
				for (const targetField of targetFields) {
					const key = formatField(targetField)
					if (seenFields.has(key)) continue
					seenFields.add(key)
					const mapping = mappings.find((item) => formatField(item.field) === key)
					const foundEntry = mapping?.values?.find((entry) =>
						entry.aliases.some((alias) => alias.trim().toLowerCase().replace(/\s+/g, ' ') === bare),
					)
					if (foundEntry !== undefined) {
						const start = normalized.indexOf(trimmed)
						compatibleValues.push({
							name: mapping?.entity ?? key,
							...(mapping === undefined ? { field: targetField } : {}),
							value: matchesArrayField(shape, targetField) ? [foundEntry.value] : foundEntry.value,
							provenance: { category: 'extracted', detail: 'reply' },
							confidence: CONFIDENCE_EXACT,
							span: { start, end: start + trimmed.replace(/[.,!?]+$/u, '').trim().length },
						})
					}
				}
				return compatibleValues
			}
		}
		return []
	}

	#ensureAlive(): void {
		if (this.#destroyed) throw new InterpretError('DESTROYED', 'Interpret has been destroyed')
	}
}
