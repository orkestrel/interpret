import type {
	ExtractorInterface,
	ExtractorOptions,
	ExtractResult,
	NumberScanOptions,
} from '../types.js'
import { DEFAULT_ACTIONS } from '../constants.js'
import { classifyIntent, resolveExtractorOptions } from '../helpers.js'
import { scanNumbers } from '../compilers.js'

/**
 * Implements the extract stage: recipe-agnostic intent classification plus exact reader values.
 *
 * @remarks
 * Deliberately never named `Parser` — the `contracts` module already owns
 * `Parser<T>`, so a class of that name would collide in type space.
 * `extract` never reads a `Recipe`: numbers → entity assignment is a
 * separate orchestrator-owned step that runs only after a recipe has
 * matched (`assignEntities` in `compilers.ts`), never inside this stage, so
 * extraction stays recipe-agnostic.
 * Unreadable occurrences contribute no numeric fragments. Word forms contribute their
 * exact values. Direct stage callers receive the same numbers recorded by `Interpret`.
 * `numbers` scans `extract` text with those {@link NumberScanOptions}; `Interpret` reuses the
 * occurrences only when no higher tier of its scan precedence applies.
 *
 * @example
 * ```ts
 * import { Extractor } from '@orkestrel/interpret'
 *
 * const extractor = new Extractor({
 * 	actions: { calculate: 'compute' },
 * 	domains: { rating: ['rate'] },
 * })
 * extractor.extract('calculate my rate at 85')
 * // { intent: { action: 'compute', domain: 'rating', confidence: 1 }, numbers: [85] }
 * extractor.extract('amount 3 000 000').numbers // []
 * extractor.extract('six and a half').numbers // [6.5]
 * ```
 */
export class Extractor implements ExtractorInterface {
	readonly #actions: Readonly<Record<string, string>>
	readonly #domains: Readonly<Record<string, readonly string[]>>
	readonly #numbers: NumberScanOptions | undefined

	constructor(options?: ExtractorOptions) {
		const resolved = resolveExtractorOptions(options)
		const domainWords = new Set(
			Object.values(resolved.domains ?? {})
				.flat()
				.map((keyword) => keyword.toLowerCase()),
		)
		const defaultActions = resolved.defaults
			? Object.fromEntries(Object.entries(DEFAULT_ACTIONS).filter(([key]) => !domainWords.has(key)))
			: {}
		this.#actions = { ...defaultActions, ...resolved.actions }
		this.#domains = { ...resolved.domains }
		this.#numbers = resolved.numbers === undefined ? undefined : structuredClone(resolved.numbers)
	}

	extract(text: string): ExtractResult {
		const occurrences = scanNumbers(text, this.#numbers)
		const numbers = occurrences.flatMap((number) =>
			number.value === undefined ? [] : [number.value],
		)
		const intent = classifyIntent(text, this.#actions, this.#domains)
		return { intent, numbers, occurrences }
	}
}
