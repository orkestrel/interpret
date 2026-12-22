import type { ContractShape } from '@orkestrel/contract'
import type { LayoutDocument, LayoutTreeNode, MarkdownSource } from '@orkestrel/markdown'
import type { ReasonResult } from '@orkestrel/reason'
import type {
	AccountDefinition,
	DeclarationColumn,
	DeclarationForm,
	DeclarationScanOptions,
	DocumentBinding,
	DocumentDeclaration,
	Entity,
	EntityCompilation,
	EntityRule,
	EntityValue,
	FamilyResult,
	InterpretLayoutOptions,
	NumberScanOptions,
	ReadNumber,
	ReadbackOptions,
	ReadbackResult,
	Recipe,
} from './types.js'
import { holds, isArray, isString, pickDefined } from '@orkestrel/contract'
import {
	isLayoutDocument,
	parseLayout,
	projectMarkdownSpan,
	sliceSource,
	walkLayoutNodes,
} from '@orkestrel/markdown'
import { formatField } from '@orkestrel/reason'
import {
	DECLARATION_BINDER_PATTERN,
	DECLARATION_PERIOD_PATTERN,
	DECLARATION_PUNCTUATED_PATTERN,
	DECLARATION_ROTATED_PATTERN,
	DECLARATION_SHAPES,
	DECLARATION_WORDED_PATTERN,
	INTERPRET_TEXT_LIMIT,
	NUMBER_CANDIDATE_PATTERN,
	READER_WORDS,
} from './constants.js'
import { InterpretError } from './errors.js'
import {
	collapseWhitespace,
	computeNumericHeaderColumns,
	extractDeclarationNumber,
	findDeclarationColumn,
	findEntityField,
	findUnclaimedNumbers,
	hasTableSentenceBreak,
	maskStrikethrough,
	maskTableFootnotes,
	matchesDeclarationLabel,
	matchesPeriodBandRow,
	normalizeDeclarationLabel,
	resolveDeclarationScanOptions,
	resolveInterpretLayoutOptions,
	resolveNumberScanOptions,
	resolveReadbackOptions,
	scopeNumbers,
	splitDeclarationClauses,
} from './helpers.js'
import { parseQuantityUnit } from './parsers.js'
import { isEntityRule, isRecipe } from './validators.js'
import { EntityCompiler } from './EntityCompiler.js'
import { Narrator } from './Narrator.js'
import { NumberReader } from './NumberReader.js'
import { Clarifier } from './stages/Clarifier.js'
import { Normalizer } from './stages/Normalizer.js'

/**
 * Assigns exact reader occurrences to a matched recipe's entity mappings.
 *
 * @remarks
 * The rightmost exactly matching entity or alias token anchors each mapping; fuzzy aliases
 * claim nothing. Distinct numbers beside a field's retained anchor spans withhold every mapping
 * on that field with `conflict`, keeping earlier refusals and correction reasons.
 * Each mapping's selected anchor counts. Overlapping mentions keep the later start, then the
 * longer span at equal starts; a span with no linked number leaves its displaced span eligible.
 * Another field's longer declared anchor owns its words only within one clause.
 * Tied numbers are candidates; negated clauses contribute none. Each occurrence counts once,
 * equal values agree, and separate occurrences without values differ. Foreign numbers remain
 * candidates. A lone array mapping is exempt, even without a claim. Otherwise the rightmost
 * anchor remains selected without an earlier fallback. A number must sit beside its anchor
 * with only `is`, `of`, `at`, `to`, `=`,
 * or `:` between them. An article also links when the number follows the anchor.
 * Negation in the clause refuses every claim there. Equal-distance numbers or competing
 * anchors tied for a number leave it unclaimed. An unreadable occurrence never fills a field.
 * An anchor tied between numbers still contests both. A trailing colon permits only forward
 * claims. A backward claim refuses a preceding lone punctuation token, another number, or
 * the reader's hedge flag; `before` records that neighbor. Trailing sentence punctuation
 * on the previous number forms a boundary. A number's following neighbor must be the text's
 * end, a sentence end, a whole anchor, or a conditional link; otherwise scalar assignment and
 * array collection ask. A comma admits unless followed by a number. The links `is`, `of`, `at`,
 * `to`, `a`, `an`, `the`, `and`, and `with` require a declared whole anchor next, allowing one
 * article (`a`, `an`, or `the`); a numeric target refuses. Sentence punctuation must touch the
 * number and precede whitespace or the text's end. Other words, scripts, punctuation, and
 * adjacent numbers refuse with `after` and the immediate neighbor's preview in `word`.
 * When the text contains `sorry` (except `sorry to/for`), `hang on`, `used to be`, or
 * `was/were going to be`, suspect or changed occurrences ask without substituting a rival.
 * A sole array mapping collects values only after an anchor claims a number, and refuses
 * collection when any occurrence is unreadable or refused by that correction rule. Other array mappings receive
 * one anchored value. Unclaimed occurrences reach the clarifier as question candidates.
 * Runs after recipe selection; extraction remains recipe-agnostic.
 *
 * @param numbers - The occurrences from `scanNumbers(text)`, including their spans and flags
 * @param mappings - The matched recipe's entity mappings
 * @param text - The same text the occurrences index
 * @param shape - The recipe's shape, which says which field holds many
 * @returns The assigned entities, one per filled mapping
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { assignEntities, scanNumbers } from '@orkestrel/interpret'
 *
 * const shape = objectShape({ age: numberShape(), score: numberShape() })
 * const mappings = [
 * 	{ entity: 'age', aliases: ['years old'], field: 'age' },
 * 	{ entity: 'score', aliases: ['credit score'], field: 'score' },
 * ]
 * assignEntities(scanNumbers('age 25 with score 720'), mappings, 'age 25 with score 720', shape)
 * // [{ name: 'age', value: 25, ... }, { name: 'score', value: 720, ... }]
 * // `with` keeps age because the declared score anchor follows it.
 * ```
 */
export function assignEntities(
	numbers: readonly ReadNumber[],
	mappings: readonly EntityRule[],
	text: string,
	shape: ContractShape,
): readonly Entity[] {
	return compileEntities(numbers, mappings, text, shape).entities
}

/**
 * Compiles exact reader occurrences into entities and bounded refusal evidence.
 *
 * @remarks
 * Uses the same decisions as `assignEntities`, which returns only this result's entities.
 * Each unclaimed occurrence keeps its first recorded decision; a claimed occurrence keeps none.
 * Records follow input occurrence order. Only `NUMBER_REFUSAL_LIMIT` records are constructed,
 * with the rest counted in `omitted`; `refusals` is absent when there are none.
 * Text and neighboring words use the contract's `preview`. Positions address normalized text:
 * callers composing stages obtain it through `createNormalizer().normalize(text).text`.
 * No diagnosis beyond the decisions made by assignment is inferred.
 *
 * @param numbers - The occurrences read from the normalized text
 * @param mappings - The matched recipe's mappings
 * @param text - The normalized text indexed by the occurrences
 * @param shape - The recipe's subject shape
 * @returns The assigned entities and any bounded refusal records
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { compileEntities, createNormalizer, scanNumbers } from '@orkestrel/interpret'
 *
 * const text = createNormalizer().normalize('years 3 months').text
 * const result = compileEntities(scanNumbers(text), [{ entity: 'years', aliases: [], field: 'years' }], text, objectShape({ years: numberShape() }))
 * result.entities // []
 * result.refusals?.items[0]?.reason // 'after'
 * result.refusals?.items[0]?.start // 6
 * ```
 */
export function compileEntities(
	numbers: readonly ReadNumber[],
	mappings: readonly EntityRule[],
	text: string,
	shape: ContractShape,
): EntityCompilation {
	return new EntityCompiler().execute(numbers, mappings, text, shape)
}

/**
 * Reads every number in a text exactly, or says why it cannot.
 *
 * @remarks
 * A digit-holding nonspace token must match a declared numeric form whole, less trailing
 * sentence punctuation; otherwise it carries `unreadable: 'undeclared'` and no value.
 * Declared digits, shorthand, and word forms read to a value, and each number carries its span and what
 * the words around it say. It never assigns a number to a field: read this beside a recipe, and a
 * check that a proposed value appears here is exact where `extractNumbers` reads digits only.
 * Fractions join plain numbers only; a fraction after a scaled number is unreadable.
 *
 * @param text - The text to read
 * @param options - Optional attached-unit and signed-literal scanning settings
 * @returns Every number, in the order written
 * @throws {@link InterpretError} with `OPTIONS` on malformed options or `TEXT_LIMIT` above {@link INTERPRET_TEXT_LIMIT} UTF-16 units.
 *
 * @example
 * ```ts
 * import { scanNumbers } from '@orkestrel/interpret'
 *
 * scanNumbers('$75k at 6%').map((number) => number.value) // [75000, 6]
 * scanNumbers('twelve fifty')[0]?.unreadable               // 'spoken'
 * scanNumbers('call 555-0142')[0]?.unreadable              // 'undeclared'
 * scanNumbers('8.4m and -0.8', { units: ['m'], signed: true }).map((number) => number.value) // [8.4, -0.8]
 * ```
 */
export function scanNumbers(text: string, options?: NumberScanOptions): readonly ReadNumber[] {
	const slot = Symbol.for('@orkestrel/interpret:numberReader')
	const existing: unknown = Reflect.get(scanNumbers, slot)
	const reader = existing instanceof NumberReader ? existing : new NumberReader()
	if (!(existing instanceof NumberReader)) Reflect.set(scanNumbers, slot, reader)
	return reader.read(text, options)
}

/**
 * Scans a natural-language explanation against a definition and its result, reporting verdict
 * polarity, missing values, swapped field values, unexpected numbers, and lost field labels.
 *
 * @remarks
 * Constructs a `Narrator` from `options.lexicon`, `options.glossary`, `options.formatters`,
 * `options.locale`, `options.register`, and `options.variants`, then verifies `text` with
 * `options.subject` and `options.labels`.
 *
 * @param text - The natural-language text to verify
 * @param definition - The definition the result answers
 * @param result - The reasoned or family result the text explains
 * @param options - Optional wording, formatter, subject, and label verification settings
 * @returns The verification result
 * @throws {@link InterpretError} Thrown when `options.lexicon`, `options.locale`, `options.register`, or `options.variants` is invalid (`LEXICON`), `options.glossary` or `options.formatters` is invalid (`GLOSSARY`), or `text` exceeds {@link INTERPRET_TEXT_LIMIT} UTF-16 units (`TEXT_LIMIT`)
 *
 * @example
 * ```ts
 * import { createAtom, createLogicalDefinition, createLogicalReasoner, createRule } from '@orkestrel/reason'
 * import { createNarrator, renderAccount, scanAccountNarration } from '@orkestrel/interpret'
 *
 * const definition = createLogicalDefinition('loan', 'Loan', [
 * 	createRule('adult', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true), {
 * 		name: 'Adult',
 * 	}),
 * ])
 * const result = createLogicalReasoner().reason({ age: 25 }, definition)
 * const text = renderAccount(createNarrator().narrate(definition, result))
 * scanAccountNarration(text, definition, result).passed // true
 * ```
 */
export function scanAccountNarration(
	text: string,
	definition: AccountDefinition,
	result: ReasonResult | FamilyResult,
	options?: ReadbackOptions,
): ReadbackResult {
	const resolved = resolveReadbackOptions(options)
	const narratorOptions = pickDefined({
		lexicon: resolved.lexicon,
		glossary: resolved.glossary,
		formatters: resolved.formatters,
		locale: resolved.locale,
		register: resolved.register,
		variants: resolved.variants,
		minimal: resolved.minimal,
	})
	const verifyOptions = pickDefined({
		subject: resolved.subject,
		labels: resolved.labels,
		strict: resolved.strict,
		detail: resolved.detail,
	})
	const isDefaultNarrator = Object.keys(narratorOptions).length === 0
	const slot = Symbol.for('@orkestrel/interpret:defaultNarrator')
	const cachedNarrator: unknown = isDefaultNarrator
		? Reflect.get(scanAccountNarration, slot)
		: undefined
	const narrator =
		cachedNarrator instanceof Narrator ? cachedNarrator : new Narrator(narratorOptions)
	if (isDefaultNarrator && !(cachedNarrator instanceof Narrator)) {
		Reflect.set(scanAccountNarration, slot, narrator)
	}
	return narrator.verify(text, definition, result, verifyOptions)
}

/**
 * Determines whether a structured key-value text supplies a clean, unambiguous subject for a recipe.
 *
 * @param text - The structured key-value text to inspect
 * @param recipe - The target recipe
 * @returns True if every clause binds a distinct mapped field cleanly with no refusals, ambiguities, or repairs; false otherwise
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { createLogicalDefinition } from '@orkestrel/reason'
 * import { matchesCleanSubject } from '@orkestrel/interpret'
 *
 * const recipe = {
 * 	id: 'loan',
 * 	name: 'Loan',
 * 	domain: 'loans',
 * 	intents: ['check'],
 * 	mappings: [{ entity: 'age', aliases: [], field: 'age' }],
 * 	computations: [],
 * 	definition: createLogicalDefinition('loan', 'Loan', []),
 * 	shape: objectShape({ age: numberShape() }),
 * }
 * matchesCleanSubject('age: 25', recipe) // true
 * matchesCleanSubject('age is maybe 25?', recipe) // false
 * ```
 */
export function matchesCleanSubject(text: string, recipe: Recipe): boolean {
	return holds(() => {
		if (!isString(text) || !isRecipe(recipe)) return false
		if (text.trim() === '' || text.length > INTERPRET_TEXT_LIMIT) return false
		const clauses = text
			.split(/\r?\n|;|,(?!\d{3}(?:\D|$))/u)
			.map((part) => part.trim())
			.filter((part) => part.length > 0)
		if (clauses.length === 0) return false

		const anchorMap = new Map<string, string>()
		const ambiguousKeys = new Set<string>()
		for (const mapping of recipe.mappings) {
			const fieldKey = formatField(mapping.field)
			for (const candidate of [mapping.entity, fieldKey, ...mapping.aliases]) {
				const key = collapseWhitespace(candidate).toLowerCase()
				if (key === '') continue
				const existing = anchorMap.get(key)
				if (existing !== undefined && existing !== fieldKey) ambiguousKeys.add(key)
				else anchorMap.set(key, fieldKey)
			}
		}

		const seenFields = new Set<string>()
		for (const clause of clauses) {
			const match = /^([^:=]+?)\s*[:=]\s*(.+)$/u.exec(clause)
			const rawKey = match?.[1]
			const rawTail = match?.[2]
			if (rawKey === undefined || rawTail === undefined) return false
			const key = collapseWhitespace(rawKey).toLowerCase()
			if (ambiguousKeys.has(key)) return false
			const fieldKey = anchorMap.get(key)
			if (fieldKey === undefined || seenFields.has(fieldKey)) return false
			seenFields.add(fieldKey)
			const rawValue = rawTail.trim()
			if (rawValue.length === 0 || /[?!]|\.\s/u.test(rawValue)) return false
		}

		const normalized = new Normalizer().normalize(text).text
		const numbers = scanNumbers(normalized, recipe.numbers)
		if (
			!numbers.every(
				(entry) =>
					entry.value !== undefined &&
					entry.unreadable === undefined &&
					entry.foreign === undefined &&
					entry.hedged !== true &&
					entry.suspect !== true &&
					entry.changed !== true &&
					entry.composite !== true,
			)
		) {
			return false
		}

		const compiled = compileEntities(numbers, recipe.mappings, normalized, recipe.shape)
		if (compiled.refusals !== undefined || compiled.entities.length === 0) return false

		const compiledFields = new Set(
			compiled.entities.map((entity) => formatField(findEntityField(entity, recipe.mappings))),
		)
		for (const fieldKey of seenFields) {
			if (!compiledFields.has(fieldKey)) return false
		}

		const clarified = new Clarifier().clarify(
			compiled.entities,
			recipe,
			undefined,
			{ confidence: 1 },
			findUnclaimedNumbers(scopeNumbers(numbers, recipe.mappings), compiled.entities),
			compiled.refusals,
		)
		return clarified.ambiguities.length === 0 && clarified.repairs.length === 0
	})
}

/**
 * Scans inline (`label: value`, `label = value`, worded cues) and rotated (`value [unit] -- label`)
 * declarations from raw text while preserving exact UTF-16 `span`, `key`, and `reading` bounds.
 *
 * @param text - Raw input text to inspect (within {@link INTERPRET_TEXT_LIMIT})
 * @param options - Optional attached-unit and signed-literal scanning configuration
 * @returns Immutable array of scanned {@link DocumentDeclaration} entries in document order
 * @throws {@link InterpretError} with `TEXT_LIMIT` when `text` exceeds {@link INTERPRET_TEXT_LIMIT} UTF-16 units
 *
 * @example
 * ```ts
 * import { scanInlineDeclarations } from '@orkestrel/interpret'
 *
 * const items = scanInlineDeclarations('Weight: 120 kg\n42 -- Tare weight', { units: ['kg'] })
 * items.map((item) => [item.form, item.label, item.value])
 * // [['inline', 'weight', 120], ['rotated', 'tare weight', 42]]
 * ```
 */
export function scanInlineDeclarations(
	text: string,
	options?: NumberScanOptions,
): readonly DocumentDeclaration[] {
	if (text.length > INTERPRET_TEXT_LIMIT) {
		scanNumbers(text, options)
	}
	const maskedText = maskStrikethrough(text)
	if (!NUMBER_CANDIDATE_PATTERN.test(maskedText)) return Object.freeze([])
	const resolvedScan = resolveNumberScanOptions(options)
	const results: DocumentDeclaration[] = []
	const pos = { offset: 0 }
	while (pos.offset < maskedText.length) {
		const nl = maskedText.indexOf('\n', pos.offset)
		const lineEnd = nl === -1 ? maskedText.length : nl
		const rawLine = maskedText.slice(pos.offset, lineEnd)
		const lineText = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
		const lineStart = pos.offset
		pos.offset = lineEnd + 1
		if (!NUMBER_CANDIDATE_PATTERN.test(lineText)) continue

		const rotated = DECLARATION_ROTATED_PATTERN.exec(lineText)
		if (rotated?.[1] !== undefined && rotated[2] !== undefined) {
			const valRelStart = lineText.indexOf(rotated[1])
			const labelRelStart = lineText.lastIndexOf(rotated[2])
			const readings = scanNumbers(rotated[1], options)
			const entry = readings.find(
				(item) =>
					item.value !== undefined && item.unreadable === undefined && item.foreign === undefined,
			)
			if (
				entry !== undefined &&
				entry.value !== undefined &&
				valRelStart >= 0 &&
				labelRelStart >= 0
			) {
				const lead = lineText.length - lineText.trimStart().length
				const trimmed = lineText.trim()
				const label = normalizeDeclarationLabel(rotated[2])
				if (label.length > 0) {
					const valStart = lineStart + valRelStart
					const reading: ReadNumber = Object.freeze({
						...entry,
						start: valStart + entry.start,
						end: valStart + entry.end,
					})
					const keyStart = lineStart + labelRelStart
					const rotatedForm: DeclarationForm = 'rotated'
					results.push(
						Object.freeze({
							form: rotatedForm,
							label,
							value: entry.value,
							...(entry.unit === undefined ? {} : { unit: entry.unit }),
							...(entry.dimension === undefined ? {} : { dimension: entry.dimension }),
							interrupted: false,
							span: Object.freeze({
								start: lineStart + lead,
								end: lineStart + lead + trimmed.length,
							}),
							key: Object.freeze({ start: keyStart, end: keyStart + rotated[2].length }),
							reading,
						}),
					)
				}
			}
			continue
		}

		const firstPipe = lineText.indexOf('|')
		if (
			!lineText.includes('::') &&
			!lineText.includes('=>') &&
			firstPipe > 0 &&
			firstPipe === lineText.lastIndexOf('|')
		) {
			const pipeRot = DECLARATION_SHAPES.pipe.exec(lineText)
			if (pipeRot?.[1] !== undefined && pipeRot[2] !== undefined) {
				const leftText = pipeRot[1]
				const rawRight = pipeRot[2].trim()
				const readable = scanNumbers(leftText, options).filter(
					(item) =>
						item.value !== undefined && item.unreadable === undefined && item.foreign === undefined,
				)
				const entry = readable.length === 1 ? readable[0] : undefined
				const valRelStart = lineText.indexOf(leftText)
				const labelRelStart = lineText.indexOf(rawRight, firstPipe + 1)
				const antiIndexOk =
					entry !== undefined &&
					(entry.unit !== undefined ||
						DECLARATION_SHAPES.currency.test(leftText) ||
						leftText.slice(entry.end).trim().length > 0 ||
						(!DECLARATION_SHAPES.year.test(leftText.trim()) &&
							normalizeDeclarationLabel(rawRight).split(' ').length >= 2))
				if (
					entry !== undefined &&
					entry.value !== undefined &&
					antiIndexOk &&
					valRelStart >= 0 &&
					labelRelStart >= 0 &&
					matchesDeclarationLabel(rawRight)
				) {
					const lead = lineText.length - lineText.trimStart().length
					const trimmed = lineText.trim()
					const label = normalizeDeclarationLabel(rawRight)
					if (label.length > 0) {
						const valStart = lineStart + valRelStart
						const reading: ReadNumber = Object.freeze({
							...entry,
							start: valStart + entry.start,
							end: valStart + entry.end,
						})
						const keyStart = lineStart + labelRelStart
						const rotatedForm: DeclarationForm = 'rotated'
						results.push(
							Object.freeze({
								form: rotatedForm,
								label,
								value: entry.value,
								...(entry.unit === undefined ? {} : { unit: entry.unit }),
								...(entry.dimension === undefined ? {} : { dimension: entry.dimension }),
								interrupted: false,
								span: Object.freeze({
									start: lineStart + lead,
									end: lineStart + lead + trimmed.length,
								}),
								key: Object.freeze({ start: keyStart, end: keyStart + rawRight.length }),
								reading,
							}),
						)
						continue
					}
				}
			}
		}

		const lineLead = lineText.length - lineText.trimStart().length
		const lineBody = lineText.trim()
		// A line with no break is one clause, which needs neither the split nor its frozen records.
		const clauses = DECLARATION_SHAPES.break.test(lineText)
			? splitDeclarationClauses(lineText, lineStart)
			: [{ text: lineBody, start: lineStart + lineLead }]
		for (const clause of clauses) {
			if (!DECLARATION_BINDER_PATTERN.test(clause.text)) continue
			const entries = scanNumbers(clause.text, options)
			const prev = { offset: 0 }
			for (let entryIdx = 0; entryIdx < entries.length; entryIdx += 1) {
				const entry = entries[entryIdx]
				if (entry === undefined || entry.start < prev.offset) continue
				const sliceFrom = Math.min(prev.offset, entry.start)
				// The attached unit only moves where the next number's prefix starts.
				const spaceCode =
					entry.foreign === undefined && entryIdx + 1 < entries.length
						? clause.text.charCodeAt(entry.end)
						: 0
				const trailing =
					spaceCode === 32 || spaceCode === 9
						? DECLARATION_SHAPES.trailing.exec(clause.text.slice(entry.end))
						: null
				const unitTok = trailing?.[2]
				const unitLower = unitTok?.toLowerCase() ?? ''
				const unitStem = unitLower.endsWith('s') ? unitLower.slice(0, -1) : unitLower
				const isAttachedUnit =
					trailing !== null &&
					unitTok !== undefined &&
					(parseQuantityUnit(unitTok) !== undefined ||
						READER_WORDS.generalUnits.has(unitLower) ||
						READER_WORDS.generalUnits.has(unitStem) ||
						READER_WORDS.dollars.has(unitLower) ||
						READER_WORDS.foreignCurrency.has(unitLower) ||
						resolvedScan.units.has(unitLower) ||
						resolvedScan.units.has(unitStem) ||
						(entry.unit !== undefined && unitLower === entry.unit.toLowerCase()) ||
						DECLARATION_SHAPES.symbol.test(unitTok) ||
						DECLARATION_SHAPES.code.test(unitTok))
				prev.offset =
					isAttachedUnit && trailing !== null ? entry.end + trailing[0].length : entry.end
				if (
					entry.value === undefined ||
					entry.unreadable !== undefined ||
					entry.foreign !== undefined
				) {
					continue
				}
				const prefix = clause.text.slice(sliceFrom, entry.start)
				const lead = prefix.trimEnd()
				// Both prefix patterns search from every start, so each runs only on an ending it admits.
				const leadEnd = lead.charAt(lead.length - 1)
				const punctuated =
					leadEnd !== '' && ':=>-–—'.includes(leadEnd)
						? DECLARATION_PUNCTUATED_PATTERN.exec(prefix)
						: null
				const worded =
					punctuated === null &&
					lead.length < prefix.length &&
					DECLARATION_SHAPES.cue.test(lead.slice(lead.lastIndexOf(' ') + 1))
						? DECLARATION_WORDED_PATTERN.exec(prefix)
						: null
				const rawLabel = punctuated?.[1] ?? punctuated?.[2] ?? worded?.[1]
				if (rawLabel === undefined) {
					const suffix = clause.text.slice(entry.end)
					const colonMatch =
						suffix.includes('::') || suffix.includes('->')
							? DECLARATION_SHAPES.colon.exec(suffix)
							: null
					const parenMatch =
						colonMatch === null && suffix.includes('(') && DECLARATION_SHAPES.gap.test(prefix)
							? DECLARATION_SHAPES.paren.exec(suffix)
							: null
					if (colonMatch === null && parenMatch === null) continue
					const rawColonLabel = colonMatch?.[1]?.trim()
					const rawParenLabel = parenMatch?.[1]?.trim()
					const isValidColon = rawColonLabel !== undefined && matchesDeclarationLabel(rawColonLabel)
					const isValidParen =
						!isValidColon &&
						rawParenLabel !== undefined &&
						matchesDeclarationLabel(rawParenLabel) &&
						normalizeDeclarationLabel(rawParenLabel).split(' ').length >= 2 &&
						!DECLARATION_SHAPES.qualifier.test(rawParenLabel)
					const matchedRawLabel = isValidColon
						? rawColonLabel
						: isValidParen
							? rawParenLabel
							: undefined
					const activeMatch = isValidColon ? colonMatch : isValidParen ? parenMatch : null
					if (matchedRawLabel !== undefined && activeMatch !== null) {
						const label = normalizeDeclarationLabel(matchedRawLabel)
						if (label.length > 0) {
							const sepPos = activeMatch[0].includes('::')
								? activeMatch[0].indexOf('::') + 2
								: activeMatch[0].indexOf('->') + 2
							const delimIdx = isValidColon ? sepPos : activeMatch[0].indexOf('(') + 1
							const relLabelOffset = suffix.indexOf(matchedRawLabel, Math.max(0, delimIdx))
							const keyStart = clause.start + entry.end + relLabelOffset
							const matchEndOffset = entry.end + activeMatch[0].length
							prev.offset = Math.max(prev.offset, matchEndOffset)
							const reading: ReadNumber = Object.freeze({
								...entry,
								start: clause.start + entry.start,
								end: clause.start + entry.end,
							})
							const rotatedForm: DeclarationForm = 'rotated'
							results.push(
								Object.freeze({
									form: rotatedForm,
									label,
									value: entry.value,
									...(entry.unit === undefined ? {} : { unit: entry.unit }),
									...(entry.dimension === undefined ? {} : { dimension: entry.dimension }),
									interrupted: false,
									span: Object.freeze({
										start: clause.start + entry.start,
										end: clause.start + matchEndOffset,
									}),
									key: Object.freeze({
										start: keyStart,
										end: keyStart + matchedRawLabel.length,
									}),
									reading,
								}),
							)
						}
					}
					continue
				}
				const label = normalizeDeclarationLabel(rawLabel)
				if (label.length === 0) continue
				if (
					punctuated === null &&
					(DECLARATION_SHAPES.stop.test(label) || DECLARATION_SHAPES.citation.test(label))
				) {
					continue
				}
				const matchStart = punctuated !== null ? punctuated.index : (worded?.index ?? 0)
				const relKeyStart = prefix.indexOf(rawLabel, matchStart)
				const keyStart = clause.start + sliceFrom + (relKeyStart >= 0 ? relKeyStart : matchStart)
				const reading: ReadNumber = Object.freeze({
					...entry,
					start: clause.start + entry.start,
					end: clause.start + entry.end,
				})
				const inlineForm: DeclarationForm = 'inline'
				results.push(
					Object.freeze({
						form: inlineForm,
						label,
						value: entry.value,
						...(entry.unit === undefined ? {} : { unit: entry.unit }),
						...(entry.dimension === undefined ? {} : { dimension: entry.dimension }),
						interrupted: false,
						span: Object.freeze({ start: keyStart, end: reading.end }),
						key: Object.freeze({ start: keyStart, end: keyStart + rawLabel.length }),
						reading,
					}),
				)
			}
		}
	}
	return Object.freeze(results)
}

/**
 * Scans plain text, PDF-extracted text, or a pre-parsed `@orkestrel/markdown` `LayoutDocument` for
 * label-bound numeric declarations across stacked blocks, cards, tables, rotated `value -- label`
 * pairs, inline clauses, and isolated outline entries while preserving exact raw UTF-16 `span`,
 * `key`, and `reading` coordinates.
 *
 * @remarks
 * Interrupted stacked blocks (`LayoutStacked.interrupted === true`) are rejected fail-closed by
 * default to prevent off-by-N misalignment across interjected prose notes; pass
 * `{ interrupted: true }` to opt in and retain their `interrupted: true` flag.
 *
 * @param input - Raw document string (of any length) or pre-parsed `LayoutDocument`
 * @param options - Optional unit, signed-literal, layout tab-stop, and interrupted-stack settings
 * @returns Immutable array of scanned {@link DocumentDeclaration} entries in structural traversal order
 * @throws {@link InterpretError} with `OPTIONS` when `input` or `options` is malformed
 *
 * @example
 * ```ts
 * import { scanDeclarations } from '@orkestrel/interpret'
 *
 * const found = scanDeclarations('Weight\n120 kg\n\n42 -- Tare weight', { units: ['kg'] })
 * found.map((entry) => [entry.form, entry.label, entry.value])
 * // [['card', 'weight', 120], ['rotated', 'tare weight', 42]]
 * ```
 */
export function scanDeclarations(
	input: string | LayoutDocument,
	options?: DeclarationScanOptions,
): readonly DocumentDeclaration[] {
	const resolved = resolveDeclarationScanOptions(options)
	if (!isString(input) && !isLayoutDocument(input)) {
		throw new InterpretError('OPTIONS', 'Declaration scan input must be a string or LayoutDocument')
	}
	const document: LayoutDocument = isString(input)
		? parseLayout(input, pickDefined({ tab: resolved.tab }))
		: input

	const nodes: LayoutTreeNode[] = []
	walkLayoutNodes(document, (node) => {
		nodes.push(node)
	})

	const results: DocumentDeclaration[] = []

	for (const node of nodes) {
		const pairs: Array<{
			readonly form: DeclarationForm
			readonly labelSource: MarkdownSource
			readonly valueSource: MarkdownSource
			readonly columnSource?: MarkdownSource
			readonly unitSource?: MarkdownSource
			readonly entry?: ReadNumber
			readonly interrupted: boolean
		}> = []
		const inlineTargets: Array<{
			readonly source: MarkdownSource
			readonly sliceStart: number
			readonly sliceText: string
			readonly unitSource?: MarkdownSource
			readonly preScanned?: readonly DocumentDeclaration[]
		}> = []

		if (node.structure === 'stacked') {
			if (node.interrupted && !resolved.interrupted) continue
			for (const entry of node.entries) {
				if (!matchesDeclarationLabel(maskStrikethrough(entry.label.text))) continue
				pairs.push({
					form: 'stacked',
					labelSource: entry.label,
					valueSource: entry.value,
					interrupted: node.interrupted,
				})
			}
		} else if (node.structure === 'card') {
			if (matchesDeclarationLabel(maskStrikethrough(node.label.text))) {
				pairs.push({
					form: 'card',
					labelSource: node.label,
					valueSource: node.value,
					interrupted: false,
				})
			}
		} else if (node.structure === 'pair') {
			if (node.direction === 'rotated') {
				pairs.push({
					form: 'rotated',
					labelSource: node.label,
					valueSource: node.value,
					interrupted: false,
				})
			} else {
				if (
					node.value.text.length <= INTERPRET_TEXT_LIMIT &&
					!NUMBER_CANDIDATE_PATTERN.test(node.value.text)
				) {
					continue
				}
				const clauses = splitDeclarationClauses(maskStrikethrough(node.value.text), 0)
				const firstClause = clauses[0]
				if (firstClause !== undefined) {
					const innerFirst = scanInlineDeclarations(firstClause.text, resolved.numbers)
					if (innerFirst.length > 0) {
						inlineTargets.push({
							source: node.value,
							sliceStart: firstClause.start,
							sliceText: firstClause.text,
							preScanned: innerFirst,
						})
					} else if (matchesDeclarationLabel(maskStrikethrough(node.label.text))) {
						pairs.push({
							form: 'inline',
							labelSource: node.label,
							valueSource: sliceSource(node.value, firstClause.start, firstClause.end),
							interrupted: false,
						})
					}
					for (let idx = 1; idx < clauses.length; idx += 1) {
						const tailClause = clauses[idx]
						if (tailClause !== undefined) {
							inlineTargets.push({
								source: node.value,
								sliceStart: tailClause.start,
								sliceText: tailClause.text,
							})
						}
					}
				}
			}
		} else if (node.structure === 'table') {
			const readableCellCache = new Map<string, readonly ReadNumber[]>()
			for (const hCell of node.header) {
				const masked = maskTableFootnotes(hCell.text)
				if (!readableCellCache.has(masked)) {
					readableCellCache.set(
						masked,
						scanNumbers(masked, resolved.numbers).filter(
							(item) =>
								item.value !== undefined &&
								item.unreadable === undefined &&
								item.foreign === undefined,
						),
					)
				}
			}
			const header0Masked =
				node.header[0] !== undefined ? maskTableFootnotes(node.header[0].text) : ''
			const headerNums =
				node.header[0] !== undefined ? (readableCellCache.get(header0Masked) ?? []) : []
			const headerFirstEcho =
				headerNums.length === 2 &&
				headerNums[0] !== undefined &&
				headerNums[1] !== undefined &&
				headerNums[0].value === headerNums[1].value &&
				header0Masked.slice(headerNums[0].end).trim().startsWith('(')
			const headerFirstEntry =
				headerNums.length === 1 ? headerNums[0] : headerFirstEcho ? headerNums[0] : undefined
			const headerFirstPost =
				headerFirstEntry !== undefined && node.header[0] !== undefined
					? header0Masked.slice(
							headerFirstEcho && headerNums[1] !== undefined
								? headerNums[1].end
								: headerFirstEntry.end,
						)
					: ''
			const headerFirstNumeric =
				headerFirstEntry !== undefined &&
				node.header[0] !== undefined &&
				/^[([\s]*[$€£¥]?[([\s]*$/u.test(header0Masked.slice(0, headerFirstEntry.start)) &&
				!/[.?!]\s+\S/u.test(headerFirstPost) &&
				headerFirstPost.trim().split(/\s+/).filter(Boolean).length <= 3 &&
				node.header.slice(1).every((cell) => {
					const nums = readableCellCache.get(maskTableFootnotes(cell.text)) ?? []
					return nums.length !== 1
				})
			const headerFirstIsValueWord =
				/^(?:value|amount|reading|metric|measure|quantity|total|cost|price|rate|score|count|figure|number|result|output|input|size|weight|duration|distance|capacity|balance|limit|budget|deposit|revenue|term|fee|tax|yield)$/iu.test(
					normalizeDeclarationLabel(header0Masked),
				)
			const tableRows = [node.header, ...node.rows]
			let activeHeader: readonly MarkdownSource[] | undefined = node.header
			let activeHeaderNumeric: readonly number[] = computeNumericHeaderColumns(
				node.header,
				(text) => readableCellCache.get(text) ?? scanNumbers(text, resolved.numbers),
			)
			for (let rowIndex = 0; rowIndex < tableRows.length; rowIndex += 1) {
				const row = tableRows[rowIndex]
				if (row === undefined || row.length === 0) continue
				if (rowIndex > 0 && matchesPeriodBandRow(row)) {
					const normPeriods = row
						.slice(1)
						.map((c) => normalizeDeclarationLabel(maskStrikethrough(c.text).trim()))
						.filter((t) => t.length > 0)
					if (new Set(normPeriods).size === normPeriods.length) {
						activeHeader = row
						for (const rCell of row) {
							const masked = maskTableFootnotes(rCell.text)
							if (!readableCellCache.has(masked)) {
								readableCellCache.set(
									masked,
									scanNumbers(masked, resolved.numbers).filter(
										(item) =>
											item.value !== undefined &&
											item.unreadable === undefined &&
											item.foreign === undefined,
									),
								)
							}
						}
						activeHeaderNumeric = computeNumericHeaderColumns(
							row,
							(text) => readableCellCache.get(text) ?? scanNumbers(text, resolved.numbers),
						)
					} else {
						activeHeader = undefined
						activeHeaderNumeric = []
					}
					continue
				}
				if (row.length === 1) {
					const onlyCell = row[0]
					const onlyMasked = onlyCell !== undefined ? maskStrikethrough(onlyCell.text) : ''
					if (onlyCell !== undefined && onlyMasked.trim().length > 0) {
						inlineTargets.push({ source: onlyCell, sliceStart: 0, sliceText: onlyMasked })
					}
					continue
				}
				const isHeader = rowIndex === 0
				const numericCols: number[] = []
				const cellEntries = new Map<number, ReadNumber>()
				for (let colIdx = 1; colIdx < row.length; colIdx += 1) {
					const cell = row[colIdx]
					if (cell === undefined) continue
					const cellMasked = maskTableFootnotes(cell.text)
					const cachedCellNums = readableCellCache.get(cellMasked)
					const cellNums =
						cachedCellNums ??
						scanNumbers(cellMasked, resolved.numbers).filter(
							(item) =>
								item.value !== undefined &&
								item.unreadable === undefined &&
								item.foreign === undefined,
						)
					if (cachedCellNums === undefined) readableCellCache.set(cellMasked, cellNums)
					const isRedundantEcho =
						cellNums.length === 2 &&
						cellNums[0] !== undefined &&
						cellNums[1] !== undefined &&
						(cellNums[0].value === cellNums[1].value ||
							(cellNums[0].value !== undefined &&
								cellNums[1].value !== undefined &&
								cellNums[0].value < 0 &&
								cellNums[1].value === -cellNums[0].value &&
								cellNums[1].value >= 10 &&
								cellMasked.trim().endsWith(')'))) &&
						cellMasked.slice(cellNums[0].end).trim().startsWith('(')
					const only =
						cellNums.length === 1 ? cellNums[0] : isRedundantEcho ? cellNums[0] : undefined
					if (only === undefined) continue
					const pre = cellMasked.slice(0, only.start)
					const postEnd = isRedundantEcho && cellNums[1] !== undefined ? cellNums[1].end : only.end
					const post = cellMasked.slice(postEnd)
					if (
						/^[([\s]*[$€£¥]?[([\s]*$/u.test(pre) &&
						!/[.?!]\s+\S/u.test(post) &&
						post.trim().split(/\s+/).filter(Boolean).length <= 3
					) {
						numericCols.push(colIdx)
						cellEntries.set(colIdx, only)
					}
				}
				if (numericCols.length === 0) {
					const firstCell = row[0]
					if (firstCell !== undefined) {
						const firstMasked = maskTableFootnotes(firstCell.text)
						const cachedFirstNums = readableCellCache.get(firstMasked)
						const firstNums =
							cachedFirstNums ??
							scanNumbers(firstMasked, resolved.numbers).filter(
								(item) =>
									item.value !== undefined &&
									item.unreadable === undefined &&
									item.foreign === undefined,
							)
						if (cachedFirstNums === undefined) readableCellCache.set(firstMasked, firstNums)
						const firstEcho =
							firstNums.length === 2 &&
							firstNums[0] !== undefined &&
							firstNums[1] !== undefined &&
							firstNums[0].value === firstNums[1].value &&
							firstMasked.slice(firstNums[0].end).trim().startsWith('(')
						const onlyFirst =
							firstNums.length === 1 ? firstNums[0] : firstEcho ? firstNums[0] : undefined
						const preFirst = onlyFirst !== undefined ? firstMasked.slice(0, onlyFirst.start) : ''
						const postFirst =
							onlyFirst !== undefined
								? firstMasked.slice(
										firstEcho && firstNums[1] !== undefined ? firstNums[1].end : onlyFirst.end,
									)
								: ''
						const cleanFirst =
							onlyFirst !== undefined &&
							/^[([\s]*[$€£¥]?[([\s]*$/u.test(preFirst) &&
							!/[.?!]\s+\S/u.test(postFirst) &&
							postFirst.trim().split(/\s+/).filter(Boolean).length <= 3
						const isPeriodHeaderFirst =
							isHeader &&
							row.length >= 3 &&
							DECLARATION_PERIOD_PATTERN.test(normalizeDeclarationLabel(firstMasked.trim()))
						const allowReversed =
							!isPeriodHeaderFirst &&
							cleanFirst &&
							onlyFirst !== undefined &&
							(isHeader ||
								headerFirstNumeric ||
								headerFirstIsValueWord ||
								onlyFirst.unit !== undefined ||
								/^\s*[$€£¥]/u.test(firstMasked) ||
								postFirst.trim().length > 0)
						if (allowReversed && onlyFirst !== undefined) {
							const bestReversed = { index: -1, tier: -1 }
							for (let candidateIdx = 1; candidateIdx < row.length; candidateIdx += 1) {
								const candidate = row[candidateIdx]
								if (candidate === undefined) continue
								const trimmedCandidate = maskStrikethrough(candidate.text).trim()
								if (/[.?!]\s+\S/u.test(trimmedCandidate)) continue
								const noDot = trimmedCandidate.replace(/\.$/u, '')
								if (!matchesDeclarationLabel(noDot)) continue
								const normalizedLabel = normalizeDeclarationLabel(noDot)
								const wordCount = normalizedLabel.split(' ').length
								const hasLower = /\p{Ll}/u.test(noDot)
								const isCodeToken =
									!hasLower &&
									((/[\d/_-]/u.test(noDot) && noDot.length <= 16) || /^[A-Z]{1,3}$/u.test(noDot))
								const tier = isCodeToken
									? 1
									: wordCount >= 2 && hasLower
										? 4
										: (hasLower && /^[A-Za-z]{2,}(?:'[A-Za-z]+)?$/u.test(noDot)) || wordCount >= 2
											? 3
											: 2
								if (tier >= bestReversed.tier) {
									bestReversed.index = candidateIdx
									bestReversed.tier = tier
								}
							}
							const revLabelCell = bestReversed.index >= 1 ? row[bestReversed.index] : undefined
							if (revLabelCell !== undefined) {
								const trimmedRaw = revLabelCell.text.trimEnd()
								const cleanLabelSource = trimmedRaw.endsWith('.')
									? sliceSource(revLabelCell, 0, trimmedRaw.length - 1)
									: revLabelCell
								pairs.push({
									form: 'table',
									labelSource: cleanLabelSource,
									valueSource: firstCell,
									entry: onlyFirst,
									interrupted: false,
								})
								continue
							}
						}
					}
					for (let cellIdx = 0; cellIdx < row.length; cellIdx += 1) {
						const cell = row[cellIdx]
						if (cell === undefined) continue
						const cellMasked = maskTableFootnotes(cell.text)
						if (cellMasked.trim().length === 0) continue
						const nextCell = row[cellIdx + 1]
						const nextMasked = nextCell !== undefined ? maskStrikethrough(nextCell.text) : ''
						const canProbeNext =
							nextCell !== undefined &&
							nextMasked.trim().length > 0 &&
							scanNumbers(nextMasked, resolved.numbers).length === 0 &&
							scanInlineDeclarations(nextMasked, resolved.numbers).length === 0
						inlineTargets.push({
							source: cell,
							sliceStart: 0,
							sliceText: cellMasked,
							...(canProbeNext ? { unitSource: nextCell } : {}),
						})
					}
					continue
				}
				if (numericCols.length === 1) {
					const numColIdx = numericCols[0]
					const numCell = numColIdx === undefined ? undefined : row[numColIdx]
					if (numColIdx === undefined || numCell === undefined) continue
					if (
						isHeader &&
						row.length >= 3 &&
						DECLARATION_PERIOD_PATTERN.test(
							normalizeDeclarationLabel(maskStrikethrough(numCell.text).trim()),
						)
					) {
						continue
					}
					const best = { index: -1, tier: -1, struckLabel: false }
					for (let candidateIdx = 0; candidateIdx < numColIdx; candidateIdx += 1) {
						const candidate = row[candidateIdx]
						if (candidate === undefined) continue
						const trimmedLabel = maskStrikethrough(candidate.text).trim()
						if (candidate.text.trim().length > 0 && trimmedLabel.length === 0) {
							best.struckLabel = true
							continue
						}
						if (
							extractDeclarationNumber(trimmedLabel) !== undefined ||
							hasTableSentenceBreak(trimmedLabel)
						) {
							continue
						}
						const normalizedLabel = normalizeDeclarationLabel(trimmedLabel)
						const wordCount = normalizedLabel.length === 0 ? 0 : normalizedLabel.split(' ').length
						const isTableRowLabel =
							matchesDeclarationLabel(trimmedLabel) ||
							(normalizedLabel.length > 0 &&
								/^\p{L}[\p{L}\p{N} '’_/&(),%$*–—.-]{0,99}$/u.test(normalizedLabel) &&
								wordCount <= 12)
						if (!isTableRowLabel) continue
						const hasLower = /\p{Ll}/u.test(trimmedLabel)
						const isCodeToken =
							!hasLower &&
							((/[\d/_-]/u.test(trimmedLabel) && trimmedLabel.length <= 16) ||
								/^[A-Z]{1,3}$/u.test(trimmedLabel))
						const tier = isCodeToken
							? 1
							: wordCount >= 2 && hasLower
								? 4
								: (hasLower && /^[A-Za-z]{2,}(?:'[A-Za-z]+)?$/u.test(trimmedLabel)) ||
									  wordCount >= 2
									? 3
									: 2
						if (tier >= best.tier) {
							best.index = candidateIdx
							best.tier = tier
						}
					}
					const headerFallback =
						!isHeader && !best.struckLabel && activeHeader !== undefined
							? activeHeader[numColIdx]
							: undefined
					const headerFallbackTrimmed = maskStrikethrough(headerFallback?.text ?? '').trim()
					const headerFallbackNormalized = normalizeDeclarationLabel(headerFallbackTrimmed)
					const headerFallbackValid =
						headerFallback !== undefined &&
						extractDeclarationNumber(headerFallbackTrimmed) === undefined &&
						!hasTableSentenceBreak(headerFallbackTrimmed) &&
						(matchesDeclarationLabel(headerFallbackTrimmed) ||
							(headerFallbackNormalized.length > 0 &&
								/^\p{L}[\p{L}\p{N} '’_/&(),%$*–—.-]{0,99}$/u.test(headerFallbackNormalized) &&
								headerFallbackNormalized.split(' ').length <= 12))
					const yearFallbackCell =
						best.index < 0 &&
						!best.struckLabel &&
						!headerFallbackValid &&
						numColIdx >= 1 &&
						activeHeader !== undefined &&
						!activeHeader
							.slice(1)
							.some((cell) =>
								DECLARATION_PERIOD_PATTERN.test(
									normalizeDeclarationLabel(maskStrikethrough(cell.text).trim()),
								),
							)
							? row[0]
							: undefined
					const yearFallbackValid =
						yearFallbackCell !== undefined &&
						/^(?:19|20)\d{2}(?:(?:\s*[-–—/]\s*|\s+)(?:19|20)\d{2})?$/u.test(
							maskStrikethrough(yearFallbackCell.text).trim(),
						)
					const labelCell =
						best.index >= 0
							? row[best.index]
							: headerFallbackValid
								? headerFallback
								: yearFallbackValid
									? yearFallbackCell
									: undefined
					if (labelCell === undefined) continue
					const maybeUnit = row[numColIdx + 1]
					const unitSource =
						maybeUnit !== undefined && maskStrikethrough(maybeUnit.text).trim().length > 0
							? maybeUnit
							: undefined
					const preEntry = cellEntries.get(numColIdx)
					const columnSource =
						!isHeader && best.index >= 0 && !best.struckLabel && activeHeader !== undefined
							? findDeclarationColumn(activeHeader, row, numColIdx, activeHeaderNumeric)
							: undefined
					pairs.push({
						form: 'table',
						labelSource: labelCell,
						valueSource: numCell,
						...(columnSource === undefined ? {} : { columnSource }),
						...(unitSource === undefined ? {} : { unitSource }),
						...(preEntry === undefined ? {} : { entry: preEntry }),
						interrupted: false,
					})
					continue
				}
				if (isHeader) continue
				const firstNumCol = numericCols[0]
				if (firstNumCol === undefined) continue
				const bestRow = { index: -1, tier: -1, struckLabel: false }
				for (let candidateIdx = 0; candidateIdx < firstNumCol; candidateIdx += 1) {
					const candidate = row[candidateIdx]
					if (candidate === undefined) continue
					const trimmedLabel = maskStrikethrough(candidate.text).trim()
					if (candidate.text.trim().length > 0 && trimmedLabel.length === 0) {
						bestRow.struckLabel = true
						continue
					}
					if (
						extractDeclarationNumber(trimmedLabel) !== undefined ||
						hasTableSentenceBreak(trimmedLabel)
					) {
						continue
					}
					const normalizedLabel = normalizeDeclarationLabel(trimmedLabel)
					const wordCount = normalizedLabel.length === 0 ? 0 : normalizedLabel.split(' ').length
					const isTableRowLabel =
						matchesDeclarationLabel(trimmedLabel) ||
						(normalizedLabel.length > 0 &&
							/^\p{L}[\p{L}\p{N} '’_/&(),%$*–—.-]{0,99}$/u.test(normalizedLabel) &&
							wordCount <= 12)
					if (!isTableRowLabel) continue
					const hasLower = /\p{Ll}/u.test(trimmedLabel)
					const isCodeToken =
						!hasLower &&
						((/[\d/_-]/u.test(trimmedLabel) && trimmedLabel.length <= 16) ||
							/^[A-Z]{1,3}$/u.test(trimmedLabel))
					const tier = isCodeToken
						? 1
						: wordCount >= 2 && hasLower
							? 4
							: (hasLower && /^[A-Za-z]{2,}(?:'[A-Za-z]+)?$/u.test(trimmedLabel)) || wordCount >= 2
								? 3
								: 2
					if (tier >= bestRow.tier) {
						bestRow.index = candidateIdx
						bestRow.tier = tier
					}
				}
				const rowLabelCell = bestRow.index >= 0 ? row[bestRow.index] : undefined
				const yearRowFallback =
					rowLabelCell === undefined &&
					!bestRow.struckLabel &&
					firstNumCol >= 1 &&
					activeHeader !== undefined &&
					!activeHeader
						.slice(1)
						.some((cell) =>
							DECLARATION_PERIOD_PATTERN.test(
								normalizeDeclarationLabel(maskStrikethrough(cell.text).trim()),
							),
						)
						? row[0]
						: undefined
				const yearRowValid =
					yearRowFallback !== undefined &&
					/^(?:19|20)\d{2}(?:(?:\s*[-–—/]\s*|\s+)(?:19|20)\d{2})?$/u.test(
						maskStrikethrough(yearRowFallback.text).trim(),
					)
				for (const numColIdx of numericCols) {
					const numCell = row[numColIdx]
					if (numCell === undefined) continue
					const headerCandidate =
						rowLabelCell === undefined && !bestRow.struckLabel && activeHeader !== undefined
							? activeHeader[numColIdx]
							: undefined
					const headerTrimmed = maskStrikethrough(headerCandidate?.text ?? '').trim()
					const headerNormalized = normalizeDeclarationLabel(headerTrimmed)
					const headerValid =
						headerCandidate !== undefined &&
						extractDeclarationNumber(headerTrimmed) === undefined &&
						!hasTableSentenceBreak(headerTrimmed) &&
						(matchesDeclarationLabel(headerTrimmed) ||
							(headerNormalized.length > 0 &&
								/^\p{L}[\p{L}\p{N} '’_/&(),%$*–—.-]{0,99}$/u.test(headerNormalized) &&
								headerNormalized.split(' ').length <= 12))
					const labelCell =
						rowLabelCell ??
						(headerValid ? headerCandidate : yearRowValid ? yearRowFallback : undefined)
					if (labelCell === undefined) continue
					const preEntry = cellEntries.get(numColIdx)
					const columnSource =
						rowLabelCell !== undefined && !bestRow.struckLabel && activeHeader !== undefined
							? findDeclarationColumn(activeHeader, row, numColIdx, activeHeaderNumeric)
							: undefined
					pairs.push({
						form: 'table',
						labelSource: labelCell,
						valueSource: numCell,
						...(columnSource === undefined ? {} : { columnSource }),
						...(preEntry === undefined ? {} : { entry: preEntry }),
						interrupted: false,
					})
				}
			}
		} else if (node.structure === 'paragraph' || node.structure === 'entry') {
			const source = node.structure === 'paragraph' ? node.source : node.content
			// Text past the limit still goes on, because the scan is what refuses it.
			if (
				source.text.length <= INTERPRET_TEXT_LIMIT &&
				!NUMBER_CANDIDATE_PATTERN.test(source.text)
			) {
				continue
			}
			const maskedSource = maskStrikethrough(source.text)
			if (maskedSource.trim().length > 0) {
				inlineTargets.push({ source, sliceStart: 0, sliceText: maskedSource })
			}
		}

		for (const pair of pairs) {
			const maskedLabel = maskStrikethrough(pair.labelSource.text)
			const label = normalizeDeclarationLabel(maskedLabel)
			if (label.length === 0) continue
			const maskedValue = maskStrikethrough(pair.valueSource.text)
			const readable =
				pair.entry === undefined
					? scanNumbers(maskedValue, resolved.numbers).filter(
							(item) =>
								item.value !== undefined &&
								item.unreadable === undefined &&
								item.foreign === undefined,
						)
					: undefined
			const entry =
				pair.entry ?? (readable !== undefined && readable.length === 1 ? readable[0] : undefined)
			if (entry === undefined || entry.value === undefined) continue
			if (pair.entry === undefined) {
				const pre = maskedValue.slice(0, entry.start)
				const post = maskedValue.slice(entry.end)
				if (
					!/^[([\s]*$/u.test(pre) ||
					/[.?!]\s+\S/u.test(post) ||
					post.trim().split(/\s+/).filter(Boolean).length > 3
				) {
					continue
				}
			}

			const maskedUnit =
				pair.unitSource !== undefined ? maskStrikethrough(pair.unitSource.text).trim() : ''
			const combinedProbe =
				entry.unit === undefined && pair.unitSource !== undefined && maskedUnit.length > 0
					? scanNumbers(`${maskedValue.trim()} ${maskedUnit}`, resolved.numbers).find(
							(item) =>
								item.value !== undefined &&
								item.unreadable === undefined &&
								item.foreign === undefined,
						)
					: undefined
			const resolvedUnit = entry.unit ?? combinedProbe?.unit
			const resolvedDimension = entry.dimension ?? combinedProbe?.dimension

			const keySpan = projectMarkdownSpan(pair.labelSource, 0, pair.labelSource.text.length) ?? {
				start: 0,
				end: pair.labelSource.text.length,
			}
			const readSpan = projectMarkdownSpan(pair.valueSource, entry.start, entry.end) ?? {
				start: entry.start,
				end: entry.end,
			}
			const valueFullSpan = projectMarkdownSpan(
				pair.valueSource,
				0,
				pair.valueSource.text.length,
			) ?? { start: 0, end: pair.valueSource.text.length }
			const unitFullSpan =
				combinedProbe?.unit !== undefined && pair.unitSource !== undefined
					? (projectMarkdownSpan(pair.unitSource, 0, pair.unitSource.text.length) ?? {
							start: 0,
							end: pair.unitSource.text.length,
						})
					: undefined

			const spanStart = Math.min(keySpan.start, valueFullSpan.start)
			const spanEnd = Math.max(keySpan.end, valueFullSpan.end, unitFullSpan?.end ?? 0)
			const colLabel =
				pair.columnSource === undefined
					? ''
					: normalizeDeclarationLabel(maskStrikethrough(pair.columnSource.text))
			const colSpan =
				pair.columnSource !== undefined && colLabel.length > 0
					? projectMarkdownSpan(pair.columnSource, 0, pair.columnSource.text.length)
					: undefined
			const column: DeclarationColumn | undefined =
				colSpan === undefined
					? undefined
					: Object.freeze({
							label: colLabel,
							key: Object.freeze({ start: colSpan.start, end: colSpan.end }),
						})
			const reading: ReadNumber = Object.freeze({
				...entry,
				start: readSpan.start,
				end: readSpan.end,
				...(resolvedUnit === undefined ? {} : { unit: resolvedUnit }),
				...(resolvedDimension === undefined ? {} : { dimension: resolvedDimension }),
			})
			results.push(
				Object.freeze({
					form: pair.form,
					label,
					...(column === undefined ? {} : { column }),
					value: entry.value,
					...(resolvedUnit === undefined ? {} : { unit: resolvedUnit }),
					...(resolvedDimension === undefined ? {} : { dimension: resolvedDimension }),
					interrupted: pair.interrupted,
					span: Object.freeze({ start: spanStart, end: spanEnd }),
					key: Object.freeze({ start: keySpan.start, end: keySpan.end }),
					reading,
				}),
			)
		}

		for (const target of inlineTargets) {
			const inner = target.preScanned ?? scanInlineDeclarations(target.sliceText, resolved.numbers)
			for (const decl of inner) {
				const maskedTargetUnit =
					target.unitSource !== undefined ? maskStrikethrough(target.unitSource.text).trim() : ''
				const combinedProbe =
					decl.unit === undefined &&
					inner.length === 1 &&
					target.unitSource !== undefined &&
					maskedTargetUnit.length > 0
						? scanNumbers(`${target.sliceText.trim()} ${maskedTargetUnit}`, resolved.numbers).find(
								(item) =>
									item.value === decl.value &&
									item.unreadable === undefined &&
									item.foreign === undefined,
							)
						: undefined
				const resolvedUnit = decl.unit ?? combinedProbe?.unit
				const resolvedDimension = decl.dimension ?? combinedProbe?.dimension
				const attachedUnit =
					combinedProbe !== undefined &&
					(combinedProbe.unit !== undefined ||
						(decl.dimension === undefined && combinedProbe.dimension !== undefined))
				const unitFullSpan =
					attachedUnit && target.unitSource !== undefined
						? (projectMarkdownSpan(target.unitSource, 0, target.unitSource.text.length) ?? {
								start: 0,
								end: target.unitSource.text.length,
							})
						: undefined
				const projSpan = projectMarkdownSpan(
					target.source,
					target.sliceStart + decl.span.start,
					target.sliceStart + decl.span.end,
				) ?? { start: decl.span.start, end: decl.span.end }
				const projKey = projectMarkdownSpan(
					target.source,
					target.sliceStart + decl.key.start,
					target.sliceStart + decl.key.end,
				) ?? { start: decl.key.start, end: decl.key.end }
				const projRead = projectMarkdownSpan(
					target.source,
					target.sliceStart + decl.reading.start,
					target.sliceStart + decl.reading.end,
				) ?? { start: decl.reading.start, end: decl.reading.end }
				const spanEnd = Math.max(projSpan.end, unitFullSpan?.end ?? 0)
				const reading: ReadNumber = Object.freeze({
					...decl.reading,
					start: projRead.start,
					end: projRead.end,
					...(resolvedUnit === undefined ? {} : { unit: resolvedUnit }),
					...(resolvedDimension === undefined ? {} : { dimension: resolvedDimension }),
				})
				results.push(
					Object.freeze({
						form: decl.form,
						label: decl.label,
						value: decl.value,
						...(resolvedUnit === undefined ? {} : { unit: resolvedUnit }),
						...(resolvedDimension === undefined ? {} : { dimension: resolvedDimension }),
						interrupted: decl.interrupted,
						span: Object.freeze({ start: projSpan.start, end: spanEnd }),
						key: Object.freeze({ start: projKey.start, end: projKey.end }),
						reading,
					}),
				)
			}
		}
	}

	return Object.freeze(results)
}

/**
 * Scans plain text, PDF-extracted text, or a pre-parsed `@orkestrel/markdown` `LayoutDocument` for
 * schema-declared discrete bindings across stacked blocks, cards, rotated pairs, inline key-value
 * pairs, and tables while preserving exact raw UTF-16 `span`, `key`, and `match` bounds.
 *
 * @param input - Raw document string or pre-parsed `LayoutDocument`
 * @param rules - Compiled or plain {@link EntityRule} definitions carrying discrete `values`
 * @param options - Optional layout tab-stop and `interrupted` stacked-block settings
 * @returns Immutable array of scanned {@link DocumentBinding} entries in structural traversal order
 * @throws {@link InterpretError} with `OPTIONS` when `input`, `options`, or `rules` collide or are malformed
 *
 * @example
 * ```ts
 * import { scanBindings } from '@orkestrel/interpret'
 *
 * const found = scanBindings('Status: Active', [
 * 	{
 * 		entity: 'status',
 * 		aliases: [],
 * 		field: 'status',
 * 		values: [{ value: 'active', aliases: ['on'] }],
 * 	},
 * ])
 * found.map((entry) => [entry.entity, entry.value])
 * // [['status', 'active']]
 * ```
 */
export function scanBindings(
	input: string | LayoutDocument,
	rules: readonly EntityRule[],
	options?: InterpretLayoutOptions,
): readonly DocumentBinding[] {
	if (options !== undefined && typeof options === 'boolean') {
		throw new InterpretError('OPTIONS', 'Binding scan options must be an object when supplied')
	}
	const resolvedOptions = options === undefined ? undefined : resolveInterpretLayoutOptions(options)
	const tabOpt = resolvedOptions?.tab
	const allowInterrupted = resolvedOptions?.interrupted ?? false
	if (!isString(input) && !isLayoutDocument(input)) {
		throw new InterpretError('OPTIONS', 'Binding scan input must be a string or LayoutDocument')
	}
	if (!isArray(rules)) {
		throw new InterpretError('OPTIONS', 'Binding scan rules must be an array')
	}
	const byLabel = new Map<
		string,
		{ readonly entity: string; readonly tokens: ReadonlyMap<string, EntityValue['value']> }
	>()
	const seenEntities = new Set<string>()
	for (const rule of rules) {
		if (!isEntityRule(rule)) {
			throw new InterpretError(
				'OPTIONS',
				'Binding scan rules must contain valid EntityRule entries',
			)
		}
		if (seenEntities.has(rule.entity)) {
			throw new InterpretError('OPTIONS', `Duplicate binding rule entity "${rule.entity}"`)
		}
		seenEntities.add(rule.entity)
		if (rule.values === undefined || rule.values.length === 0) continue
		const tokens = new Map<string, EntityValue['value']>()
		for (const ev of rule.values) {
			for (const candidate of [String(ev.value), ...ev.aliases]) {
				const token = candidate.trim().toLowerCase().replace(/\s+/gu, ' ')
				if (token.length === 0) continue
				const prior = tokens.get(token)
				if (prior !== undefined && prior !== ev.value) {
					throw new InterpretError(
						'OPTIONS',
						`Duplicate binding value token "${token}" in rule "${rule.entity}"`,
					)
				}
				tokens.set(token, ev.value)
			}
		}
		if (tokens.size === 0) continue
		const compiled = { entity: rule.entity, tokens }
		for (const rawLabel of [rule.entity, ...rule.aliases]) {
			const normLabel = normalizeDeclarationLabel(rawLabel)
			if (normLabel.length === 0) continue
			const existing = byLabel.get(normLabel)
			if (existing !== undefined && existing.entity !== rule.entity) {
				throw new InterpretError(
					'OPTIONS',
					`Duplicate binding rule label "${normLabel}" across "${existing.entity}" and "${rule.entity}"`,
				)
			}
			byLabel.set(normLabel, compiled)
		}
	}
	if (byLabel.size === 0) return Object.freeze([])

	const document: LayoutDocument = isString(input)
		? parseLayout(input, pickDefined({ tab: tabOpt }))
		: input
	const nodes: LayoutTreeNode[] = []
	walkLayoutNodes(document, (node) => {
		nodes.push(node)
	})

	const rawPairs: Array<{
		readonly form: DeclarationForm
		readonly rule: {
			readonly entity: string
			readonly tokens: ReadonlyMap<string, EntityValue['value']>
		}
		readonly labelSource: MarkdownSource
		readonly valueSource: MarkdownSource
		readonly interrupted: boolean
		readonly columnSource?: MarkdownSource
	}> = []

	for (const node of nodes) {
		const inlineBlockSources: Array<{
			readonly source: MarkdownSource
			readonly sliceStart: number
			readonly sliceText: string
		}> = []
		if (node.structure === 'stacked') {
			if (node.interrupted && !allowInterrupted) continue
			for (const entry of node.entries) {
				const rule = byLabel.get(normalizeDeclarationLabel(maskStrikethrough(entry.label.text)))
				if (rule !== undefined) {
					rawPairs.push({
						form: 'stacked',
						rule,
						labelSource: entry.label,
						valueSource: entry.value,
						interrupted: node.interrupted,
					})
				}
			}
		} else if (node.structure === 'card') {
			const rule = byLabel.get(normalizeDeclarationLabel(maskStrikethrough(node.label.text)))
			if (rule !== undefined) {
				rawPairs.push({
					form: 'card',
					rule,
					labelSource: node.label,
					valueSource: node.value,
					interrupted: false,
				})
			}
		} else if (node.structure === 'pair') {
			if (node.direction === 'rotated') {
				const rule = byLabel.get(normalizeDeclarationLabel(maskStrikethrough(node.label.text)))
				if (rule !== undefined) {
					rawPairs.push({
						form: 'rotated',
						rule,
						labelSource: node.label,
						valueSource: node.value,
						interrupted: false,
					})
				}
			} else {
				const maskedVal = maskStrikethrough(node.value.text)
				const clauses = splitDeclarationClauses(maskedVal, 0)
				const firstClause = clauses[0]
				if (firstClause !== undefined) {
					const hasLeadingSeparator = /[;|]/u.test(maskedVal.slice(0, firstClause.start))
					const firstPairMatch = /^\s*([^:=\n]{1,120}?)\s*(?:::|=>|:|=)\s*(.+?)\s*$/u.exec(
						firstClause.text,
					)
					const firstIsOwnPair =
						firstPairMatch?.[1] !== undefined &&
						firstPairMatch[2] !== undefined &&
						(hasLeadingSeparator || byLabel.has(normalizeDeclarationLabel(firstPairMatch[1])))
					if (!firstIsOwnPair && !hasLeadingSeparator) {
						const rule = byLabel.get(normalizeDeclarationLabel(maskStrikethrough(node.label.text)))
						if (rule !== undefined) {
							rawPairs.push({
								form: 'inline',
								rule,
								labelSource: node.label,
								valueSource: sliceSource(node.value, firstClause.start, firstClause.end),
								interrupted: false,
							})
						}
					}
					const tailStart = firstIsOwnPair || hasLeadingSeparator ? 0 : 1
					for (let idx = tailStart; idx < clauses.length; idx += 1) {
						const tailClause = clauses[idx]
						if (tailClause !== undefined) {
							inlineBlockSources.push({
								source: node.value,
								sliceStart: tailClause.start,
								sliceText: tailClause.text,
							})
						}
					}
				}
			}
		} else if (node.structure === 'paragraph' || node.structure === 'entry') {
			const inlineSrc = node.structure === 'paragraph' ? node.source : node.content
			for (const lineMatch of maskStrikethrough(inlineSrc.text).matchAll(/[^\n]+/gu)) {
				inlineBlockSources.push({
					source: inlineSrc,
					sliceStart: lineMatch.index,
					sliceText: lineMatch[0],
				})
			}
		} else if (node.structure === 'table') {
			if (node.header.length === 1) {
				const hdrOnly = node.header[0]
				if (hdrOnly !== undefined) {
					for (const lineMatch of maskStrikethrough(hdrOnly.text).matchAll(/[^\n]+/gu)) {
						inlineBlockSources.push({
							source: hdrOnly,
							sliceStart: lineMatch.index,
							sliceText: lineMatch[0],
						})
					}
				}
			}
			let activeBindingHeader: readonly MarkdownSource[] | undefined = node.header
			let activeBindingHeaderNumeric: readonly number[] = computeNumericHeaderColumns(
				node.header,
				(text) => scanNumbers(text, undefined),
			)
			for (let rowIndex = 0; rowIndex < node.rows.length; rowIndex += 1) {
				const row = node.rows[rowIndex]
				if (row === undefined || row.length === 0) continue
				if (row.length === 1) {
					const onlyCell = row[0]
					if (onlyCell !== undefined) {
						for (const lineMatch of maskStrikethrough(onlyCell.text).matchAll(/[^\n]+/gu)) {
							inlineBlockSources.push({
								source: onlyCell,
								sliceStart: lineMatch.index,
								sliceText: lineMatch[0],
							})
						}
					}
					continue
				}
				if (matchesPeriodBandRow(row)) {
					const normPeriods = row
						.slice(1)
						.map((c) => normalizeDeclarationLabel(maskStrikethrough(c.text).trim()))
						.filter((t) => t.length > 0)
					if (new Set(normPeriods).size === normPeriods.length) {
						activeBindingHeader = row
						activeBindingHeaderNumeric = computeNumericHeaderColumns(row, (text) =>
							scanNumbers(text, undefined),
						)
					} else {
						activeBindingHeader = undefined
						activeBindingHeaderNumeric = []
					}
					continue
				}
				const matchedRowIdx = row.slice(0, -1).findIndex((cell) => {
					const cellTrimmed = maskStrikethrough(cell.text).trim()
					return (
						!hasTableSentenceBreak(cellTrimmed) &&
						byLabel.has(normalizeDeclarationLabel(cellTrimmed))
					)
				})
				const matchedRowCell = matchedRowIdx >= 0 ? row[matchedRowIdx] : undefined
				const matchedRowRule =
					matchedRowCell === undefined
						? undefined
						: byLabel.get(normalizeDeclarationLabel(maskStrikethrough(matchedRowCell.text)))
				const boundCols = new Set<number>()
				if (matchedRowRule !== undefined && matchedRowCell !== undefined) {
					for (let colIdx = matchedRowIdx + 1; colIdx < row.length; colIdx += 1) {
						const valCell = row[colIdx]
						if (valCell === undefined) continue
						const normToken = maskStrikethrough(valCell.text)
							.trim()
							.toLowerCase()
							.replace(/\s+/gu, ' ')
						if (!matchedRowRule.tokens.has(normToken)) continue
						const colSource =
							activeBindingHeader !== undefined
								? findDeclarationColumn(
										activeBindingHeader,
										row,
										colIdx,
										activeBindingHeaderNumeric,
									)
								: undefined
						rawPairs.push({
							form: 'table',
							rule: matchedRowRule,
							labelSource: matchedRowCell,
							valueSource: valCell,
							interrupted: false,
							...(colSource === undefined ? {} : { columnSource: colSource }),
						})
						boundCols.add(colIdx)
					}
				}
				if (activeBindingHeader !== undefined && row.length === activeBindingHeader.length) {
					for (let colIdx = 0; colIdx < row.length; colIdx += 1) {
						if (boundCols.has(colIdx)) continue
						const hdrCell = activeBindingHeader[colIdx]
						const valCell = row[colIdx]
						if (hdrCell === undefined || valCell === undefined) continue
						const hdrTrimmed = maskStrikethrough(hdrCell.text).trim()
						const hdrRule = hasTableSentenceBreak(hdrTrimmed)
							? undefined
							: byLabel.get(normalizeDeclarationLabel(hdrTrimmed))
						if (hdrRule !== undefined) {
							rawPairs.push({
								form: 'table',
								rule: hdrRule,
								labelSource: hdrCell,
								valueSource: valCell,
								interrupted: false,
							})
						}
					}
				}
			}
		}

		for (const target of inlineBlockSources) {
			const clauses = splitDeclarationClauses(target.sliceText, target.sliceStart)
			for (const clause of clauses) {
				const pairMatch = /^\s*([^:=\n]{1,120}?)\s*(?:::|=>|:|=)\s*(.+?)\s*$/u.exec(clause.text)
				if (pairMatch?.[1] === undefined || pairMatch[2] === undefined) continue
				const inlineRule = byLabel.get(normalizeDeclarationLabel(pairMatch[1]))
				if (inlineRule === undefined) continue
				const keyRelStart = clause.text.indexOf(pairMatch[1])
				const valRelStart = clause.text.lastIndexOf(pairMatch[2])
				if (keyRelStart < 0 || valRelStart < 0) continue
				rawPairs.push({
					form: 'inline',
					rule: inlineRule,
					labelSource: sliceSource(
						target.source,
						clause.start + keyRelStart,
						clause.start + keyRelStart + pairMatch[1].length,
					),
					valueSource: sliceSource(
						target.source,
						clause.start + valRelStart,
						clause.start + valRelStart + pairMatch[2].length,
					),
					interrupted: false,
				})
			}
		}
	}

	const results: DocumentBinding[] = []
	for (const pair of rawPairs) {
		const maskedLabel = maskStrikethrough(pair.labelSource.text)
		const label = normalizeDeclarationLabel(maskedLabel)
		if (label.length === 0) continue
		const maskedValue = maskStrikethrough(pair.valueSource.text)
		const normVal = maskedValue.trim().toLowerCase().replace(/\s+/gu, ' ')
		if (normVal.length === 0) continue
		const matched = pair.rule.tokens.get(normVal)
		if (matched === undefined) continue
		const labelTrimStart = maskedLabel.search(/\S/u)
		const labelTrimEnd = maskedLabel.trimEnd().length
		const labelStart = labelTrimStart >= 0 ? labelTrimStart : 0
		const labelEnd = labelTrimEnd > labelStart ? labelTrimEnd : pair.labelSource.text.length
		const keySpan = projectMarkdownSpan(pair.labelSource, labelStart, labelEnd) ?? {
			start: labelStart,
			end: labelEnd,
		}
		const valTrimStart = maskedValue.search(/\S/u)
		const valTrimEnd = maskedValue.trimEnd().length
		const valStart = valTrimStart >= 0 ? valTrimStart : 0
		const valEnd = valTrimEnd > valStart ? valTrimEnd : pair.valueSource.text.length
		const matchSpan = projectMarkdownSpan(pair.valueSource, valStart, valEnd) ?? {
			start: valStart,
			end: valEnd,
		}
		const maskedCol =
			pair.columnSource === undefined ? '' : maskStrikethrough(pair.columnSource.text)
		const colLabel = pair.columnSource === undefined ? '' : normalizeDeclarationLabel(maskedCol)
		const colTrimStart = maskedCol.search(/\S/u)
		const colTrimEnd = maskedCol.trimEnd().length
		const colKey =
			pair.columnSource !== undefined &&
			colLabel.length > 0 &&
			colTrimStart >= 0 &&
			colTrimEnd > colTrimStart
				? projectMarkdownSpan(pair.columnSource, colTrimStart, colTrimEnd)
				: undefined
		const column: DeclarationColumn | undefined =
			colKey === undefined
				? undefined
				: Object.freeze({
						label: colLabel,
						key: Object.freeze({ start: colKey.start, end: colKey.end }),
					})
		results.push(
			Object.freeze({
				form: pair.form,
				entity: pair.rule.entity,
				label,
				...(column === undefined ? {} : { column }),
				value: matched,
				interrupted: pair.interrupted,
				span: Object.freeze({
					start: Math.min(keySpan.start, matchSpan.start),
					end: Math.max(keySpan.end, matchSpan.end),
				}),
				key: Object.freeze({ start: keySpan.start, end: keySpan.end }),
				match: Object.freeze({ start: matchSpan.start, end: matchSpan.end }),
			}),
		)
	}

	return Object.freeze(results)
}
