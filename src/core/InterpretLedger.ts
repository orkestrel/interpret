import type { Entity, InterpretContextInterface, Interpretation, Recipe } from './types.js'
import { formatField } from '@orkestrel/reason'
import { CONFIDENCE_CARRIED } from './constants.js'
import { findEntityField } from './helpers.js'

/**
 * Maintains per-`(domain, recipe)` carry-over entities and AGM conflict contractions across turns
 * for an {@link InterpretContext}, preventing unrelated domains or recipes from evicting settled
 * facts past the `history` ring-buffer cap while keeping `previous()` and `entities()` unchanged.
 *
 * @remarks
 * Package-internal state attached using a `WeakMap` keyed by context instance; custom external
 * `InterpretContextInterface` implementations fall back cleanly through `collectCarriedEntities`.
 */
export class InterpretLedger {
	static readonly #registry = new WeakMap<InterpretContextInterface, InterpretLedger>()
	readonly #byRecipe = new Map<
		string,
		Map<
			string,
			{
				readonly seq: number
				readonly fieldKey: string
				readonly entity: Entity | undefined
				readonly turnContested: ReadonlySet<string> | undefined
			}
		>
	>()
	readonly #byDomain = new Map<
		string,
		Map<
			string,
			{
				readonly seq: number
				readonly fieldKey: string
				readonly entity: Entity | undefined
				readonly turnContested: ReadonlySet<string> | undefined
			}
		>
	>()
	#turnSeq = 0

	constructor(context: InterpretContextInterface) {
		InterpretLedger.#registry.set(context, this)
	}

	/**
	 * Looks up the ledger attached to an {@link InterpretContext} instance, if present.
	 *
	 * @param context - The interpretation context
	 * @returns The attached ledger, or `undefined` for custom context implementations
	 */
	static read(context: InterpretContextInterface): InterpretLedger | undefined {
		return InterpretLedger.#registry.get(context)
	}

	/**
	 * Records one completed turn into the keyed `(domain, recipe)` ledger bucket with AGM
	 * contraction over contested field paths, discarding bulky turn prose.
	 *
	 * @param result - The completed interpretation to index
	 */
	record(result: Interpretation): void {
		this.#turnSeq += 1
		const baseSeq = this.#turnSeq * 2
		const domainLower = result.intent.domain?.toLowerCase()
		if (domainLower === undefined) return
		const bucket =
			result.recipe !== undefined
				? this.#ensureBucket(this.#byRecipe, `${domainLower}\0${result.recipe}`)
				: this.#ensureBucket(this.#byDomain, domainLower)

		const contested = new Set<string>()
		for (const refusal of result.refusals?.items ?? []) {
			if (
				refusal.field !== undefined &&
				(refusal.reason === 'conflict' ||
					refusal.reason === 'correction' ||
					refusal.reason === 'negation' ||
					refusal.reason === 'tie' ||
					refusal.reason === 'dimension' ||
					refusal.reason === 'part')
			) {
				const fieldKey = formatField(refusal.field)
				contested.add(fieldKey)
				bucket.set(`c:${fieldKey}`, {
					seq: baseSeq,
					fieldKey,
					entity: undefined,
					turnContested: undefined,
				})
			}
		}

		const turnContested = contested.size > 0 ? contested : undefined
		for (const entity of result.entities) {
			const { category, detail } = entity.provenance
			if (category !== 'extracted' && category !== 'proposed' && category !== 'carried') continue
			const supplied = category === 'proposed' || (category === 'carried' && detail === 'proposed')
			const entityKey = `e:${entity.name}:${entity.field === undefined ? '' : formatField(entity.field)}`
			bucket.set(entityKey, {
				seq: baseSeq + 1,
				fieldKey: '',
				turnContested: category === 'carried' ? turnContested : undefined,
				entity: {
					name: entity.name,
					...(entity.field === undefined ? {} : { field: entity.field }),
					value: entity.value,
					provenance: { category: 'carried', ...(supplied ? { detail: 'proposed' } : {}) },
					confidence: CONFIDENCE_CARRIED,
				},
			})
		}
	}

	/**
	 * Selects carried entities applicable to `recipe` in deterministic mapping-first order.
	 *
	 * @param recipe - The target recipe governing domain, id, and mapping rules
	 * @returns Ordered carried entities ready for `Clarifier` settlement
	 */
	select(recipe: Recipe): readonly Entity[] {
		const domainLower = recipe.domain.toLowerCase()
		const domainBucket = this.#byDomain.get(domainLower)
		const recipeBucket = this.#byRecipe.get(`${domainLower}\0${recipe.id}`)
		if (domainBucket === undefined && recipeBucket === undefined) return []

		const events: Array<{
			readonly seq: number
			readonly fieldKey: string
			readonly entity: Entity | undefined
			readonly turnContested: ReadonlySet<string> | undefined
		}> = []

		for (const entry of domainBucket?.values() ?? []) events.push(entry)
		for (const entry of recipeBucket?.values() ?? []) events.push(entry)
		if (events.length === 0) return []
		events.sort((left, right) => left.seq - right.seq)

		const carriedByField = new Map<string, Entity>()
		for (const event of events) {
			if (event.entity === undefined) {
				carriedByField.delete(event.fieldKey)
				continue
			}
			const { entity, turnContested } = event
			const supplied = entity.provenance.detail === 'proposed'
			const mapping = recipe.mappings.find((candidate) => candidate.entity === entity.name)
			if (mapping === undefined && !supplied) continue
			const key =
				mapping !== undefined
					? formatField(mapping.field)
					: formatField(findEntityField(entity, recipe.mappings))
			if (turnContested !== undefined && turnContested.has(key)) continue
			carriedByField.set(key, {
				name: entity.name,
				...(mapping === undefined && entity.field !== undefined ? { field: entity.field } : {}),
				value: entity.value,
				provenance: { category: 'carried', ...(supplied ? { detail: 'proposed' } : {}) },
				confidence: CONFIDENCE_CARRIED,
			})
		}

		const ordered: Entity[] = []
		const emitted = new Set<string>()
		for (const mapping of recipe.mappings) {
			const key = formatField(mapping.field)
			const candidate = carriedByField.get(key)
			if (candidate === undefined || candidate.name !== mapping.entity) continue
			ordered.push(candidate)
			emitted.add(key)
		}
		for (const [key, candidate] of carriedByField) {
			if (emitted.has(key)) continue
			ordered.push(candidate)
		}
		return ordered
	}

	/** Clears all accumulated keyed state across every domain and recipe bucket. */
	clear(): void {
		this.#byRecipe.clear()
		this.#byDomain.clear()
		this.#turnSeq = 0
	}

	#ensureBucket(
		store: Map<
			string,
			Map<
				string,
				{
					readonly seq: number
					readonly fieldKey: string
					readonly entity: Entity | undefined
					readonly turnContested: ReadonlySet<string> | undefined
				}
			>
		>,
		key: string,
	) {
		const existing = store.get(key)
		if (existing !== undefined) return existing
		const created = new Map<
			string,
			{
				readonly seq: number
				readonly fieldKey: string
				readonly entity: Entity | undefined
				readonly turnContested: ReadonlySet<string> | undefined
			}
		>()
		store.set(key, created)
		return created
	}
}
