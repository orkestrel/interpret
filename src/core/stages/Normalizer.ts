import type {
	NormalizeResult,
	NormalizerInterface,
	NormalizerOptions,
	TextChange,
	TextEdit,
} from '../types.js'
import { escapeRegExp } from '@orkestrel/contract'
import { DEFAULT_CONTRACTIONS, INTERPRET_TEXT_LIMIT } from '../constants.js'
import { InterpretError } from '../errors.js'
import { collapseWhitespace, resolveNormalizerOptions } from '../helpers.js'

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
		const segments: Array<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}> = text.length === 0 ? [] : [{ rawStart: 0, rawEnd: text.length, text, changed: false }]
		for (const map of [this.#contractions, this.#abbreviations, this.#corrections]) {
			const stage = this.#applyMap(segments, map)
			changes.push(...stage.changes)
			segments.splice(0, segments.length, ...stage.segments)
		}
		const collapsed = this.#collapseSegments(segments)
		const edits = this.#buildEdits(collapsed)
		return {
			text: collapseWhitespace(collapsed.map((segment) => segment.text).join('')),
			changes,
			...(edits.length === 0 ? {} : { edits }),
		}
	}

	#applyMap(
		initialSegments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		map: Readonly<Record<string, string>>,
	): {
		readonly segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>
		readonly changes: readonly TextChange[]
	} {
		const changes: TextChange[] = []
		const segments = [...initialSegments]
		for (const [from, to] of Object.entries(map)) {
			const current = segments.map((segment) => segment.text).join('')
			const singlePattern = new RegExp(
				`\\b${escapeRegExp(from).replace(/['\u2019]/g, "['\\u2019]")}\\b`,
				'i',
			)
			if (!singlePattern.test(current)) continue
			changes.push({ from, to })
			const globalPattern = new RegExp(singlePattern.source, 'gi')
			const matches = [...current.matchAll(globalPattern)].toReversed()
			for (const match of matches) {
				const start = match.index
				const end = start + match[0].length
				const replacement = match[0].replace(singlePattern, () => to)
				const updated = this.#spliceSegments(segments, start, end, replacement)
				segments.splice(0, segments.length, ...updated)
			}
		}
		return { segments, changes }
	}

	#collapseSegments(
		initialSegments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
	): ReadonlyArray<{
		readonly rawStart: number
		readonly rawEnd: number
		readonly text: string
		readonly changed: boolean
	}> {
		const current = initialSegments.map((segment) => segment.text).join('')
		if (current.length === 0) return initialSegments
		const matches = [...current.matchAll(/\s+/g)].toReversed()
		const segments = [...initialSegments]
		for (const match of matches) {
			const start = match.index
			const end = start + match[0].length
			const replacement = start === 0 || end === current.length ? '' : ' '
			if (match[0] === replacement) continue
			const updated = this.#spliceSegments(segments, start, end, replacement)
			segments.splice(0, segments.length, ...updated)
		}
		return segments
	}

	#spliceSegments(
		segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		replaceStart: number,
		replaceEnd: number,
		replacement: string,
	): ReadonlyArray<{
		readonly rawStart: number
		readonly rawEnd: number
		readonly text: string
		readonly changed: boolean
	}> {
		const starts: number[] = []
		for (let i = 0; i < segments.length; i += 1) {
			starts.push(i === 0 ? 0 : (starts[i - 1] ?? 0) + (segments[i - 1]?.text.length ?? 0))
		}
		const overlapped = segments.flatMap((segment, idx) => {
			const segStart = starts[idx] ?? 0
			const segEnd = segStart + segment.text.length
			if (segEnd <= replaceStart || segStart >= replaceEnd) return []
			const leftCut = Math.max(0, replaceStart - segStart)
			const rightCut = Math.min(segment.text.length, replaceEnd - segStart)
			return [
				{
					changed: segment.changed,
					rawStart: segment.changed ? segment.rawStart : segment.rawStart + leftCut,
					rawEnd: segment.changed ? segment.rawEnd : segment.rawStart + rightCut,
				},
			]
		})
		const allOverlappedChanged = overlapped.length > 0 && overlapped.every((span) => span.changed)
		const spanRawStart =
			overlapped.length === 0 ? 0 : Math.min(...overlapped.map((span) => span.rawStart))
		const spanRawEnd =
			overlapped.length === 0 ? 0 : Math.max(...overlapped.map((span) => span.rawEnd))
		const replacementSegment =
			overlapped.length === 0 || (replacement.length === 0 && allOverlappedChanged)
				? []
				: [{ rawStart: spanRawStart, rawEnd: spanRawEnd, text: replacement, changed: true }]
		const beforeSegments = segments.flatMap((segment, idx) => {
			const segStart = starts[idx] ?? 0
			const segEnd = segStart + segment.text.length
			if (segEnd <= replaceStart) return [segment]
			if (segStart >= replaceStart) return []
			const leftCut = Math.max(0, replaceStart - segStart)
			if (leftCut === 0) return []
			return [
				{
					rawStart: segment.rawStart,
					rawEnd: segment.changed ? segment.rawEnd : segment.rawStart + leftCut,
					text: segment.text.slice(0, leftCut),
					changed: segment.changed,
				},
			]
		})
		const afterSegments = segments.flatMap((segment, idx) => {
			const segStart = starts[idx] ?? 0
			const segEnd = segStart + segment.text.length
			if (segStart >= replaceEnd) return [segment]
			if (segEnd <= replaceEnd) return []
			const rightCut = Math.min(segment.text.length, replaceEnd - segStart)
			return [
				{
					rawStart: segment.changed ? segment.rawStart : segment.rawStart + rightCut,
					rawEnd: segment.rawEnd,
					text: segment.text.slice(rightCut),
					changed: segment.changed,
				},
			]
		})
		return [...beforeSegments, ...replacementSegment, ...afterSegments]
	}

	#buildEdits(
		segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
	): readonly TextEdit[] {
		const starts: number[] = []
		for (let i = 0; i < segments.length; i += 1) {
			starts.push(i === 0 ? 0 : (starts[i - 1] ?? 0) + (segments[i - 1]?.text.length ?? 0))
		}
		const edits: TextEdit[] = []
		for (let i = 0; i < segments.length; i += 1) {
			const segment = segments[i]
			if (segment === undefined || !segment.changed) continue
			const start = starts[i] ?? 0
			const end = start + segment.text.length
			const prev = edits[edits.length - 1]
			if (
				prev !== undefined &&
				prev.normalized.end === start &&
				(segment.rawStart < prev.raw.end ||
					(segment.rawStart === prev.raw.start && segment.rawEnd === prev.raw.end))
			) {
				edits[edits.length - 1] = {
					raw: {
						start: Math.min(prev.raw.start, segment.rawStart),
						end: Math.max(prev.raw.end, segment.rawEnd),
					},
					normalized: { start: prev.normalized.start, end },
				}
			} else {
				edits.push({
					raw: { start: segment.rawStart, end: segment.rawEnd },
					normalized: { start, end },
				})
			}
		}
		return edits
	}
}
