import type {
	Entity,
	InterpretLedgerEntry,
	InterpretLedgerInterface,
	InterpretLedgerOptions,
	InterpretLedgerSnapshot,
	Interpretation,
	Recipe,
} from './types.js'
import {
	isArray,
	isString,
	optionalOption,
	parseJSON,
	pickDefined,
	resolveOptionFields,
} from '@orkestrel/contract'
import { formatField } from '@orkestrel/reason'
import { CONFIDENCE_CARRIED, CONTESTED_REFUSAL_REASONS } from './constants.js'
import { buildOptionError, cloneEntity, cloneUnknown, findEntityField } from './helpers.js'
import { isInterpretLedgerSnapshot } from './validators.js'

/**
 * Maintains per-`(domain, recipe)` carry-over entities and AGM conflict contractions across turns
 * for an {@link InterpretContext}, preventing unrelated domains or recipes from evicting settled
 * facts past the `history` ring-buffer cap while keeping `previous()` and `entities()` unchanged.
 *
 * @remarks
 * `record` copies the entities it keeps and `select` returns copies, so a caller never shares a
 * mutable `value` or `field` with the ledger.
 *
 * @example
 * ```ts
 * import { createInterpretLedger } from '@orkestrel/interpret'
 *
 * const ledger = createInterpretLedger()
 * ledger.count // 0
 * ```
 */
export class InterpretLedger implements InterpretLedgerInterface {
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

	constructor(options?: InterpretLedgerOptions) {
		const resolved = resolveOptionFields(
			options,
			{ snapshot: optionalOption(isInterpretLedgerSnapshot) },
			{ door: 'InterpretLedger', refuse: (fault) => buildOptionError(fault) },
		)
		const snapshot = resolved.snapshot
		if (snapshot === undefined) return
		this.#turnSeq = snapshot.sequence
		for (const entry of snapshot.entries) {
			const parsed = parseJSON(entry.key)
			if (!isArray(parsed) || parsed.length !== 3) continue
			const [scope, bucketKey, innerKey] = parsed
			if (!isString(scope) || !isString(bucketKey) || !isString(innerKey)) {
				continue
			}
			const record = {
				seq: entry.sequence,
				fieldKey: entry.field ?? '',
				entity: entry.entity === undefined ? undefined : cloneEntity(entry.entity),
				turnContested: entry.contested === undefined ? undefined : new Set(entry.contested),
			}
			const store = scope === 'd' ? this.#byDomain : scope === 'r' ? this.#byRecipe : undefined
			if (store === undefined) continue
			this.#ensureBucket(store, bucketKey).set(innerKey, record)
			const turnFromEntry = Math.floor(entry.sequence / 2)
			if (turnFromEntry > this.#turnSeq) this.#turnSeq = turnFromEntry
		}
	}

	/**
	 * Holds how many keyed records are retained across domain and recipe buckets.
	 *
	 * @returns The total retained entry count
	 */
	get count(): number {
		const domainTotal = Iterator.from(this.#byDomain.values()).reduce(
			(sum, bucket) => sum + bucket.size,
			0,
		)
		const recipeTotal = Iterator.from(this.#byRecipe.values()).reduce(
			(sum, bucket) => sum + bucket.size,
			0,
		)
		return domainTotal + recipeTotal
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
				CONTESTED_REFUSAL_REASONS.some((reason) => reason === refusal.reason)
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
					...(entity.field === undefined
						? {}
						: { field: typeof entity.field === 'string' ? entity.field : [...entity.field] }),
					value: cloneUnknown(entity.value),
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
	 * @returns Newly built carried entities, with a structured clone of each value and a copied field path where no mapping names the entity, ready for `Clarifier` settlement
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
				...(mapping === undefined && entity.field !== undefined
					? { field: typeof entity.field === 'string' ? entity.field : [...entity.field] }
					: {}),
				value: cloneUnknown(entity.value),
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

	/**
	 * Returns a serializable snapshot of the ledger state.
	 *
	 * @returns A fresh {@link InterpretLedgerSnapshot}
	 */
	snapshot(): InterpretLedgerSnapshot {
		const entries: InterpretLedgerEntry[] = []
		for (const [bucketKey, bucket] of this.#byDomain) {
			for (const [innerKey, item] of bucket) {
				entries.push({
					sequence: item.seq,
					key: JSON.stringify(['d', bucketKey, innerKey]),
					...pickDefined({
						field: item.fieldKey === '' ? undefined : item.fieldKey,
						entity: item.entity === undefined ? undefined : cloneEntity(item.entity),
						contested: item.turnContested === undefined ? undefined : [...item.turnContested],
					}),
				})
			}
		}
		for (const [bucketKey, bucket] of this.#byRecipe) {
			for (const [innerKey, item] of bucket) {
				entries.push({
					sequence: item.seq,
					key: JSON.stringify(['r', bucketKey, innerKey]),
					...pickDefined({
						field: item.fieldKey === '' ? undefined : item.fieldKey,
						entity: item.entity === undefined ? undefined : cloneEntity(item.entity),
						contested: item.turnContested === undefined ? undefined : [...item.turnContested],
					}),
				})
			}
		}
		entries.sort((left, right) => left.sequence - right.sequence)
		return { sequence: this.#turnSeq, entries }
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
	): Map<
		string,
		{
			readonly seq: number
			readonly fieldKey: string
			readonly entity: Entity | undefined
			readonly turnContested: ReadonlySet<string> | undefined
		}
	> {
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
