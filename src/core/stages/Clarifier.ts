import type { AuditFault, FieldPath } from '@orkestrel/contract'
import type { SubjectDoorInterface } from '@orkestrel/reason'
import type {
	Ambiguity,
	ClarifierInterface,
	ClarifierOptions,
	ClarifyResult,
	ComputedField,
	Entity,
	Intent,
	InterpretContextInterface,
	NarratorInterface,
	NumberRefusal,
	Recipe,
} from '../types.js'
import { isArray, isFiniteNumber } from '@orkestrel/contract'
import { createSubjectDoor, formatField, matchesFrozenTree } from '@orkestrel/reason'
import { InterpretError } from '../errors.js'
import {
	buildSubject,
	collectCarriedEntities,
	collectShapeDefaults,
	computeAmbiguityOrder,
	filterComputedFaults,
	findEntityField,
	findFieldDescription,
	resolveClarifierOptions,
	resolveExpression,
	settleEntities,
	variablesOf,
} from '../helpers.js'
import { CONFIDENCE_COMPUTED, CONFIDENCE_DEFAULT } from '../constants.js'
import { InterpretLedger } from '../InterpretLedger.js'
import { Narrator } from '../Narrator.js'

/**
 * Implements the clarify stage: resolves same-domain carry-over and declaratively
 * computed fields against an already-assigned entity set, admits the subject they
 * build through the recipe's shape, and surfaces an {@link Ambiguity} for everything
 * the door refused.
 *
 * @remarks
 * Resolution order: fresh (already-assigned) entities always win; carry-over
 * fills a mapping only from the same domain's and recipe's most recent prior turn (a
 * domain change drops carry-over entirely), only with what was stated or supplied, because a
 * computed or defaulted value is worked out again, and never overwrites a fresh
 * value; a supplied value no mapping names carries on its own field, and every supplied one
 * carries with detail `proposed`, doubted as any carried value is; computed fields
 * resolve in dependency (topological) order through `resolveExpression` — an unresolved input, a non-finite result, or a
 * dependency cycle leaves the field a gap, never landing an entity; the door then
 * reads the whole subject, so `parse` fills each default still absent and a computed
 * value stands over a default. A computation reads every resolved numeric field and
 * every default in the shape by name, is trusted no more than the least of what it
 * read, and can address one
 * numeric element of an array-valued field as `{field}.{index}`, so an
 * aggregate over a collection of known length is declarable while a collection
 * whose length varies per turn has none — an unbound element abandons the
 * whole expression. `floor` comes from {@link ClarifierOptions} rather than a
 * hardcoded constant, and gates whether a resolved entity's confidence counts
 * as "resolved enough" when raising ambiguities — a field with a value below
 * `floor` raises its ambiguity whether or not the shape requires the field, because it
 * is evidence a value was stated, so neither it nor a default stands. A mapped field left
 * to a default or a prior turn raises one too while a number nobody claimed could be its
 * value. An `extracted`, `proposed`, or `computed` entity counts as stated for this check;
 * a proposed entity has already passed the host's checks. Every ambiguity here blocks the subject. A question reads the
 * shape's `description` for the field, and otherwise renders through the injected
 * {@link NarratorInterface}'s `ambiguity.entity` line rather than minted from a literal
 * here, so wording stays caller data.
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { Clarifier } from '@orkestrel/interpret'
 *
 * const clarifier = new Clarifier({ floor: 0.3 })
 * clarifier.clarify(
 * 	[],
 * 	{
 * 		id: 't1',
 * 		name: 'Arithmetic',
 * 		domain: 'arithmetic',
 * 		intents: ['calculate'],
 * 		mappings: [{ entity: 'value', aliases: [], field: 'value' }],
 * 		computations: [],
 * 		definition: { reasoning: 'symbolic', id: 't1', name: 'Arithmetic', equations: [], variables: {} },
 * 		shape: objectShape({ value: numberShape() }),
 * 	},
 * 	undefined,
 * 	{ action: 'calculate', domain: 'arithmetic', confidence: 1 },
 * ) // { entities: [], ambiguities: [{ field: 'value', ... }] }
 * ```
 */
export class Clarifier implements ClarifierInterface {
	static readonly #planCache = new WeakMap<readonly ComputedField[], readonly ComputedField[]>()
	readonly #floor: number
	readonly #narrator: NarratorInterface
	readonly #door: SubjectDoorInterface = createSubjectDoor()

	constructor(options?: ClarifierOptions) {
		const resolved = resolveClarifierOptions(options)
		this.#floor = resolved.floor
		this.#narrator = resolved.narrator ?? new Narrator()
	}

	clarify(
		entities: readonly Entity[],
		recipe: Recipe,
		context: InterpretContextInterface | undefined,
		intent: Intent,
		unclaimed: ReadonlyArray<number | string> = [],
		refusals?: readonly NumberRefusal[],
	): ClarifyResult {
		const resolved: Entity[] = entities.map((entity) => {
			if (entity.provenance.category === 'extracted' || entity.span === undefined) return entity
			const { span: _span, ...stripped } = entity
			return stripped
		})
		const filledEntityNames = new Set(resolved.map((entity) => entity.name))
		const filledFields = new Set(
			resolved.map((entity) => formatField(findEntityField(entity, recipe.mappings))),
		)

		this.#carryOver(recipe, context, intent, filledEntityNames, filledFields, resolved, refusals)
		this.#resolveComputations(recipe, filledFields, resolved)

		const subject = buildSubject(resolved, recipe.mappings)
		const admission = this.#door.admit(subject, recipe.shape)
		// A refusal with no fault names nothing to ask, so it is the recipe's error, not a question.
		if (admission.subject === undefined && admission.faults.length === 0) {
			const { refusals: shapeRefusals } = admission
			const causes = shapeRefusals.map(({ cause, message }) => message ?? cause).join(', ')
			throw new InterpretError(
				'DEFINITION',
				`The shape of recipe "${recipe.id}" admits no subject: ${causes}`,
				{ refusals: shapeRefusals },
			)
		}
		const settled = settleEntities(resolved, recipe.mappings, admission)
		const faults = filterComputedFaults(admission.faults, recipe.computations)
		const defaults = new Map(
			collectShapeDefaults(recipe.shape, subject).map((entry) => [
				formatField(entry.field),
				entry.value,
			]),
		)

		return {
			entities: settled,
			ambiguities: this.#collectAmbiguities(recipe, settled, faults, unclaimed, defaults, refusals),
			repairs: admission.repairs,
			defaulted: admission.defaulted,
		}
	}

	// Same-domain-only carry-over of what earlier turns stated, delegating belief-revision
	// contraction to `collectCarriedEntities` while contracting any field refused cleanly in the
	// current turn before settling `resolved`.
	#carryOver(
		recipe: Recipe,
		context: InterpretContextInterface | undefined,
		intent: Intent,
		filledEntityNames: Set<string>,
		filledFields: Set<string>,
		resolved: Entity[],
		refusals?: readonly NumberRefusal[],
	): void {
		if (context === undefined) return
		const domainLower = intent.domain?.toLowerCase()
		if (domainLower === undefined || domainLower !== recipe.domain.toLowerCase()) return
		const fresh = [...filledFields]
		const currentContested = new Set(
			(refusals ?? [])
				.filter(
					(refusal) =>
						refusal.field !== undefined &&
						(refusal.reason === 'conflict' ||
							refusal.reason === 'correction' ||
							refusal.reason === 'negation' ||
							refusal.reason === 'tie' ||
							refusal.reason === 'dimension' ||
							refusal.reason === 'part'),
				)
				.map((refusal) => formatField(refusal.field ?? '')),
		)
		const ledger = InterpretLedger.read(context)
		const rawHeld =
			ledger === undefined
				? collectCarriedEntities(
						context
							.previous()
							.filter(
								(prior) =>
									prior.intent.domain?.toLowerCase() === domainLower &&
									(prior.recipe === undefined || prior.recipe === recipe.id),
							),
						recipe,
					)
				: ledger.select(recipe)
		const held = rawHeld.filter(
			(entity) => !currentContested.has(formatField(findEntityField(entity, recipe.mappings))),
		)
		for (const mapping of recipe.mappings) {
			if (filledEntityNames.has(mapping.entity)) continue
			const found = held.find((entity) => entity.name === mapping.entity)
			if (found === undefined) continue
			const { field: _field, ...carried } = found
			resolved.push(carried)
			filledEntityNames.add(mapping.entity)
			filledFields.add(formatField(mapping.field))
		}
		for (const entity of held) {
			const key = formatField(findEntityField(entity, recipe.mappings))
			if (entity.provenance.detail === undefined || filledEntityNames.has(entity.name)) continue
			if (filledFields.has(key) || fresh.some((field) => key.startsWith(`${field}.`))) continue
			// The subject is written in order, so an object a fresh value sits inside is written first.
			if (fresh.some((field) => field.startsWith(`${key}.`))) resolved.unshift(entity)
			else resolved.push(entity)
			filledEntityNames.add(entity.name)
			filledFields.add(key)
		}
	}

	// Resolves computed fields in dependency order, seeding bindings from each default the shape
	// holds, then from every already-resolved numeric field (extracted/carried) and each numeric
	// element of an array-valued field under `{field}.{index}`, then growing bindings as each
	// computed field lands. A computed field is trusted no more than the least of what it read. A
	// scalar field whose path formats to an array element's key — `['value', '0']` and the first
	// element of `value` both format to `value.0` — collides here, and the entity later in
	// `resolved` overwrites the earlier binding.
	#resolveComputations(recipe: Recipe, filledFields: Set<string>, resolved: Entity[]): void {
		const bindings: Record<string, number> = {}
		const trust = new Map<string, number>()
		const subject = buildSubject(resolved, recipe.mappings)
		for (const { field, value } of collectShapeDefaults(recipe.shape, subject)) {
			this.#bind(bindings, trust, formatField(field), value, CONFIDENCE_DEFAULT)
		}
		for (const entity of resolved) {
			const field = formatField(findEntityField(entity, recipe.mappings))
			this.#bind(bindings, trust, field, entity.value, entity.confidence)
		}

		for (const computation of this.#orderComputations(recipe.computations)) {
			const key = formatField(computation.field)
			if (filledFields.has(key)) continue
			const value = resolveExpression(computation.expression, bindings)
			if (value === undefined) continue
			const inputs = variablesOf(computation.expression).map((name) => trust.get(name) ?? 0)
			const confidence = Math.min(CONFIDENCE_COMPUTED, ...inputs)
			const mapping = recipe.mappings.find((candidate) => formatField(candidate.field) === key)
			resolved.push({
				name: mapping?.entity ?? key,
				...(mapping === undefined ? { field: computation.field } : {}),
				value,
				provenance: { category: 'computed' },
				confidence,
			})
			filledFields.add(key)
			bindings[key] = value
			trust.set(key, confidence)
		}
	}

	// Binds a finite number under its key, and each finite element of an array under `{key}.{index}`.
	#bind(
		bindings: Record<string, number>,
		trust: Map<string, number>,
		key: string,
		value: unknown,
		confidence: number,
	): void {
		if (isFiniteNumber(value)) {
			bindings[key] = value
			trust.set(key, confidence)
			return
		}
		if (!isArray(value)) return
		for (const [index, item] of Array.prototype.entries.call(value)) {
			if (!isFiniteNumber(item)) continue
			bindings[`${key}.${index}`] = item
			trust.set(`${key}.${index}`, confidence)
		}
	}

	// Kahn's-algorithm topological order over the computed fields' field-to-
	// field dependency graph (through `variablesOf`) — a dependency cycle
	// excludes every field it involves from the returned order, so a cyclic
	// field (and anything depending on it) resolves to a gap rather than an
	// arbitrary evaluation order. A compositional graph traversal, so it stays
	// a private orchestration step rather than a leaf.
	#orderComputations(computations: readonly ComputedField[]): readonly ComputedField[] {
		if (computations.length === 0) return computations
		const cached = Clarifier.#planCache.get(computations)
		if (cached !== undefined) return cached

		const byField = new Map<string, ComputedField>()
		for (const computation of computations) byField.set(formatField(computation.field), computation)

		const dependents = new Map<string, string[]>()
		const inDegree = new Map<string, number>()
		for (const key of byField.keys()) inDegree.set(key, 0)

		for (const [key, computation] of byField) {
			const dependencies = variablesOf(computation.expression).filter((name) => byField.has(name))
			inDegree.set(key, dependencies.length)
			for (const dependency of dependencies) {
				const list = dependents.get(dependency) ?? []
				list.push(key)
				dependents.set(dependency, list)
			}
		}

		const queue: string[] = []
		for (const [key, degree] of inDegree) if (degree === 0) queue.push(key)

		const ordered: ComputedField[] = []
		for (const key of queue) {
			if (key === undefined) continue
			const computation = byField.get(key)
			if (computation !== undefined) ordered.push(computation)
			for (const dependent of dependents.get(key) ?? []) {
				const next = (inDegree.get(dependent) ?? 0) - 1
				inDegree.set(dependent, next)
				if (next === 0) queue.push(dependent)
			}
		}

		const frozen = Object.freeze(ordered)
		if (matchesFrozenTree(computations)) Clarifier.#planCache.set(computations, frozen)
		return frozen
	}

	// One ambiguity per fault the door refused, one per mapped value read below the floor, and one
	// per mapped field this text left to a default or a prior turn while a number nobody claimed
	// could be its value. Extracted, host-checked proposed, and computed values have no such doubt.
	#collectAmbiguities(
		recipe: Recipe,
		resolved: readonly Entity[],
		faults: readonly AuditFault[],
		unclaimed: ReadonlyArray<number | string>,
		defaults: ReadonlyMap<string, unknown>,
		refusals?: readonly NumberRefusal[],
	): readonly Ambiguity[] {
		const candidates = unclaimed.map(String)
		const refused = new Set(faults.map((fault) => formatField(fault.path)))
		const doubted = recipe.mappings.flatMap((mapping) => {
			const key = formatField(mapping.field)
			if (refused.has(key)) return []
			const entity = resolved.find((candidate) => candidate.name === mapping.entity)
			if (entity !== undefined && entity.confidence < this.#floor) {
				return [this.#ask(recipe, mapping.field, [], undefined, refusals)]
			}
			const stated =
				entity?.provenance.category === 'extracted' ||
				entity?.provenance.category === 'proposed' ||
				entity?.provenance.category === 'computed'
			if (stated || unclaimed.length === 0) return []
			if (
				entity?.provenance.category === 'default' ||
				(entity === undefined && defaults.has(key))
			) {
				const defaultValue = entity === undefined ? defaults.get(key) : entity.value
				const baseQuestion = this.#narrator.line('ambiguity.default', {
					label: this.#narrator.label(mapping.field),
					default: this.#narrator.value(mapping.field, defaultValue),
					candidates: this.#narrator.choice(mapping.field, unclaimed),
				})
				const attributed = refusals?.find(
					(entry) => entry.field !== undefined && formatField(entry.field) === key,
				)
				const question =
					attributed === undefined
						? baseQuestion
						: this.#narrator.line('ambiguity.fault', {
								fault: this.#narrator.explain(attributed),
								question: baseQuestion,
							})
				return [
					{
						field: mapping.field,
						question,
						candidates,
						required: true,
					},
				]
			}
			return [this.#ask(recipe, mapping.field, candidates, undefined, refusals)]
		})
		return computeAmbiguityOrder(
			[
				...faults.map((fault) =>
					this.#ask(
						recipe,
						fault.path,
						fault.reason === 'missing' ? candidates : [],
						fault,
						refusals,
					),
				),
				...doubted,
			],
			recipe,
			resolved,
		)
	}

	// Words a question from glossary.questions, the shape's description, or the narrator's line,
	// prefixing non-missing faults and attributed missing-field number refusals through ambiguity.fault.
	#ask(
		recipe: Recipe,
		field: FieldPath,
		candidates: readonly string[],
		fault?: AuditFault,
		refusals?: readonly NumberRefusal[],
	): Ambiguity {
		const key = formatField(field)
		const mapping = recipe.mappings.find((candidate) => formatField(candidate.field) === key)
		const target = mapping?.field ?? field
		const name = mapping?.entity ?? key
		const custom = this.#narrator.phrase('questions', key, '')
		const baseQuestion =
			custom !== ''
				? custom
				: (findFieldDescription(recipe.shape, field) ??
					this.#narrator.line('ambiguity.entity', {
						entity: name,
						label: this.#narrator.label(target),
					}))
		const attributed =
			fault === undefined || fault.reason === 'missing'
				? refusals?.find((entry) => entry.field !== undefined && formatField(entry.field) === key)
				: undefined
		const explanation =
			fault !== undefined && fault.reason !== 'missing'
				? this.#narrator.explain(fault)
				: attributed === undefined
					? undefined
					: this.#narrator.explain(attributed)
		const question =
			explanation === undefined
				? baseQuestion
				: this.#narrator.line('ambiguity.fault', {
						fault: explanation,
						question: baseQuestion,
					})
		return {
			field: target,
			question,
			candidates,
			required: true,
			...(fault === undefined ? {} : { fault }),
		}
	}
}
