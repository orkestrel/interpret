import type {
	Ambiguity,
	Entity,
	FormatResult,
	FormatterInterface,
	FormatterOptions,
	Intent,
	NarratorInterface,
	Recipe,
} from '../types.js'
import { formatField } from '@orkestrel/reason'
import { DEFAULT_VERBS } from '../constants.js'
import { findEntityField, resolveFormatterOptions } from '../helpers.js'
import { Narrator } from '../Narrator.js'

/**
 * Implements the format stage: renders the refined natural-language prompt for a
 * matched recipe.
 *
 * @remarks
 * Primitive strings retain their text; other values use the contract's total `preview`
 * renderer. Composite defaults render as `object` or `array` without coercion or traversal.
 * Shape: the `prompt.base` line (`{verb} {recipe.name}`, with any leading space trimmed when
 * `intent.action` is absent), then the `prompt.entities` clause for every non-default entity
 * (each rendered `{label}: {value}` through {@link NarratorInterface#label} and
 * {@link NarratorInterface#value}), then the `prompt.defaults` clause for default-provenance
 * entities (through the same `NarratorInterface` methods), then the `prompt.ambiguities` clause
 * listing every ambiguity's question. Each clause
 * is rendered through the injected {@link NarratorInterface}'s matching
 * `prompt.*` line rather than minted from a literal here, so a caller rewords
 * the assembly by overriding those frames in a `LexiconInput`. `verbs` maps
 * `intent.action` to its display verb; an action absent from the map falls
 * back to the action string itself, and an intent carrying no action at all
 * renders an empty verb. Every parameter is read — the signature carries no
 * argument the body ignores.
 *
 * @example
 * ```ts
 * import { objectShape } from '@orkestrel/contract'
 * import { Formatter } from '@orkestrel/interpret'
 *
 * const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
 * formatter.format(
 * 	{ action: 'calculate', domain: 'arithmetic', confidence: 1 },
 * 	{
 * 		id: 't1',
 * 		name: 'Arithmetic',
 * 		domain: 'arithmetic',
 * 		intents: ['calculate'],
 * 		mappings: [],
 * 		shape: objectShape({}),
 * 		computations: [],
 * 		definition: { reasoning: 'symbolic', id: 't1', name: 'Arithmetic', equations: [], variables: {} },
 * 	},
 * 	[],
 * 	[],
 * ) // { prompt: 'Calculate Arithmetic' }
 * ```
 */
export class Formatter implements FormatterInterface {
	readonly #verbs: Readonly<Record<string, string>>
	readonly #narrator: NarratorInterface
	readonly #limit: number | undefined

	constructor(options?: FormatterOptions) {
		const resolved = resolveFormatterOptions(options)
		this.#verbs = resolved.defaults
			? { ...DEFAULT_VERBS, ...resolved.verbs }
			: { ...resolved.verbs }
		this.#narrator = resolved.narrator ?? new Narrator()
		this.#limit = resolved.limit
	}

	format(
		intent: Intent,
		recipe: Recipe,
		entities: readonly Entity[],
		ambiguities: readonly Ambiguity[],
	): FormatResult {
		const action = intent.action
		const given = action !== undefined && Object.hasOwn(this.#verbs, action)
		const verb = action === undefined ? '' : ((given ? this.#verbs[action] : undefined) ?? action)
		const faultedFields = new Set(
			ambiguities
				.filter(
					(ambiguity) => ambiguity.fault !== undefined && ambiguity.fault.reason !== 'missing',
				)
				.map((ambiguity) => formatField(ambiguity.field)),
		)
		const resolved: string[] = []
		const defaults: string[] = []
		for (const entity of entities) {
			const field = findEntityField(entity, recipe.mappings)
			if (faultedFields.has(formatField(field))) continue
			const rendered = `${this.#narrator.label(field)}: ${this.#narrator.value(field, entity.value)}`
			if (entity.provenance.category === 'default') defaults.push(rendered)
			else resolved.push(rendered)
		}

		const basePrompt = this.#narrator.line('prompt.base', { verb, name: recipe.name })
		const parts = [verb === '' ? basePrompt.trimStart() : basePrompt]

		if (resolved.length > 0) {
			parts.push(this.#narrator.line('prompt.entities', { fields: resolved.join(', ') }))
		}

		if (defaults.length > 0) {
			parts.push(this.#narrator.line('prompt.defaults', { fields: defaults.join(', ') }))
		}

		const visible = this.#limit === undefined ? ambiguities : ambiguities.slice(0, this.#limit)
		if (visible.length > 0) {
			parts.push(
				this.#narrator.line('prompt.ambiguities', {
					questions: visible.map((ambiguity) => ambiguity.question).join(' '),
				}),
			)
		}

		return { prompt: parts.join('') }
	}
}
