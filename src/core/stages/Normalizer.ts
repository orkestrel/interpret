import type {
	NormalizeResult,
	NormalizerInterface,
	NormalizerOptions,
	TextChange,
} from '../types.js'
import { escapeRegExp } from '@orkestrel/contract'
import { DEFAULT_CONTRACTIONS, INTERPRET_TEXT_LIMIT } from '../constants.js'
import { InterpretError } from '../errors.js'
import { applyReplacements, collapseWhitespace, resolveNormalizerOptions } from '../helpers.js'

/**
 * Implements the normalize stage: applies contraction, abbreviation, and correction
 * substitutions in order, then collapses whitespace.
 *
 * @remarks
 * Raw input longer than {@link INTERPRET_TEXT_LIMIT} UTF-16 units throws
 * `InterpretError('TEXT_LIMIT')` before substitutions or whitespace cleanup.
 * The bound has no option to raise it and also applies when composing public stages.
 * The caller's `contractions` map is merged over `DEFAULT_CONTRACTIONS`;
 * `abbreviations` and `corrections` carry no built-in vocabulary, so each is
 * exactly what the caller supplied. `text` is never mutated, and every
 * substitution actually applied
 * (one entry per matching map key, not per occurrence) is recorded on the
 * result's `changes`, in `contractions → abbreviations → corrections` order,
 * so the audit trail explains every character difference between `text` and
 * `NormalizeResult.text` (the final whitespace collapse carries no entry of
 * its own — it is structural cleanup, not a substitution).
 *
 * @example
 * ```ts
 * import { Normalizer } from '@orkestrel/interpret'
 *
 * const normalizer = new Normalizer({ contractions: { "can't": 'cannot' } })
 * normalizer.normalize("can't   stop")
 * // { text: 'cannot stop', changes: [{ from: "can't", to: 'cannot' }] }
 * ```
 */
export class Normalizer implements NormalizerInterface {
	readonly #contractions: Readonly<Record<string, string>>
	readonly #abbreviations: Readonly<Record<string, string>>
	readonly #corrections: Readonly<Record<string, string>>

	constructor(options?: NormalizerOptions) {
		const resolved = resolveNormalizerOptions(options)
		this.#contractions = resolved.defaults
			? { ...DEFAULT_CONTRACTIONS, ...resolved.contractions }
			: { ...resolved.contractions }
		this.#abbreviations = { ...resolved.abbreviations }
		this.#corrections = { ...resolved.corrections }
	}

	normalize(text: string): NormalizeResult {
		if (text.length > INTERPRET_TEXT_LIMIT)
			throw new InterpretError('TEXT_LIMIT', `Text exceeds ${INTERPRET_TEXT_LIMIT} UTF-16 units`)
		const changes: TextChange[] = []
		const working = [this.#contractions, this.#abbreviations, this.#corrections].reduce(
			(prior, map) => {
				const applied = this.#applyStage(prior, map)
				changes.push(...applied.changes)
				return applied.text
			},
			text,
		)
		return { text: collapseWhitespace(working), changes }
	}

	// One substitution pass over `map`, recording only the keys that actually
	// matched. A chaining pass over the leaf `applyReplacements`, so it stays a
	// private orchestration step rather than a leaf of its own.
	#applyStage(text: string, map: Readonly<Record<string, string>>): NormalizeResult {
		const changes: TextChange[] = []
		const working = Object.entries(map).reduce((prior, [from, to]) => {
			const pattern = new RegExp(
				`\\b${escapeRegExp(from).replace(/['\u2019]/g, "['\\u2019]")}\\b`,
				'i',
			)
			if (pattern.test(prior)) {
				const replaced = applyReplacements(prior, { [from]: to })
				changes.push({ from, to })
				return replaced
			}
			return prior
		}, text)
		return { text: working, changes }
	}
}
