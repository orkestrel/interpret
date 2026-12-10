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
	static readonly #SAFE_SINGLE_PASS_KEY_RE = /^[A-Za-z0-9]+(?:['\u2019][A-Za-z0-9]+)*$/
	static readonly #TO_EDGE_UNSAFE_RE = /^['\u2019_]|['\u2019_]$/
	readonly #contractions: {
		readonly entries: ReadonlyArray<{
			readonly index: number
			readonly from: string
			readonly to: string
			readonly singlePattern: RegExp
			readonly globalPattern: RegExp
		}>
		readonly byKey: ReadonlyMap<
			string,
			{
				readonly index: number
				readonly from: string
				readonly to: string
			}
		>
		readonly combinedPattern: RegExp | undefined
		readonly singlePass: boolean
	}
	readonly #abbreviations: {
		readonly entries: ReadonlyArray<{
			readonly index: number
			readonly from: string
			readonly to: string
			readonly singlePattern: RegExp
			readonly globalPattern: RegExp
		}>
		readonly byKey: ReadonlyMap<
			string,
			{
				readonly index: number
				readonly from: string
				readonly to: string
			}
		>
		readonly combinedPattern: RegExp | undefined
		readonly singlePass: boolean
	}
	readonly #corrections: {
		readonly entries: ReadonlyArray<{
			readonly index: number
			readonly from: string
			readonly to: string
			readonly singlePattern: RegExp
			readonly globalPattern: RegExp
		}>
		readonly byKey: ReadonlyMap<
			string,
			{
				readonly index: number
				readonly from: string
				readonly to: string
			}
		>
		readonly combinedPattern: RegExp | undefined
		readonly singlePass: boolean
	}

	constructor(options?: NormalizerOptions) {
		const resolved = resolveNormalizerOptions(options)
		const contractions = resolved.defaults
			? { ...DEFAULT_CONTRACTIONS, ...resolved.contractions }
			: { ...resolved.contractions }
		this.#contractions = this.#compileStage(contractions)
		this.#abbreviations = this.#compileStage({ ...resolved.abbreviations })
		this.#corrections = this.#compileStage({ ...resolved.corrections })
	}

	normalize(text: string): NormalizeResult {
		if (text.length > INTERPRET_TEXT_LIMIT)
			throw new InterpretError('TEXT_LIMIT', `Text exceeds ${INTERPRET_TEXT_LIMIT} UTF-16 units`)
		if (text.length === 0) return { text: '', changes: [] }
		const changes: TextChange[] = []
		const stage0 = this.#applyStage(
			[{ rawStart: 0, rawEnd: text.length, text, changed: false }],
			text,
			this.#contractions,
			changes,
		)
		const stage1 = this.#applyStage(stage0.segments, stage0.text, this.#abbreviations, changes)
		const stage2 = this.#applyStage(stage1.segments, stage1.text, this.#corrections, changes)
		const collapsed = this.#collapseSegments(stage2.segments, stage2.text)
		const edits = this.#buildEdits(collapsed.segments)
		return {
			text: collapseWhitespace(collapsed.text),
			changes,
			...(edits.length === 0 ? {} : { edits }),
		}
	}

	#compileStage(map: Readonly<Record<string, string>>): {
		readonly entries: ReadonlyArray<{
			readonly index: number
			readonly from: string
			readonly to: string
			readonly singlePattern: RegExp
			readonly globalPattern: RegExp
		}>
		readonly byKey: ReadonlyMap<
			string,
			{
				readonly index: number
				readonly from: string
				readonly to: string
			}
		>
		readonly combinedPattern: RegExp | undefined
		readonly singlePass: boolean
	} {
		const rawEntries = Object.entries(map)
		const entries: Array<{
			readonly index: number
			readonly from: string
			readonly to: string
			readonly singlePattern: RegExp
			readonly globalPattern: RegExp
		}> = []
		const partGroups: Array<readonly string[]> = []
		const byKey = new Map<
			string,
			{
				readonly index: number
				readonly from: string
				readonly to: string
			}
		>()
		const sources: string[] = []
		for (let index = 0; index < rawEntries.length; index += 1) {
			const pair = rawEntries[index]
			if (pair === undefined) continue
			const from = pair[0]
			const to = pair[1]
			const source = `\\b${escapeRegExp(from).replace(/['\u2019]/g, "['\\u2019]")}\\b`
			const singlePattern = new RegExp(source, 'i')
			// `globalPattern` is global-flagged and shared by every call: read it only through `matchAll`, which copies it.
			entries.push({ index, from, to, singlePattern, globalPattern: new RegExp(source, 'gi') })
			sources.push(source)
			const canonical = from.replace(/\u2019/g, "'").toLowerCase()
			partGroups.push(canonical.split("'"))
			if (!byKey.has(canonical)) {
				byKey.set(canonical, { index, from, to })
			}
		}
		if (entries.length === 0) {
			return { entries, byKey, combinedPattern: undefined, singlePass: true }
		}
		const singlePass =
			byKey.size === entries.length &&
			entries.every((entry, entryIndex) => {
				if (!Normalizer.#SAFE_SINGLE_PASS_KEY_RE.test(entry.from)) return false
				if (entry.to.length === 0 || Normalizer.#TO_EDGE_UNSAFE_RE.test(entry.to)) return false
				const entryParts = partGroups[entryIndex] ?? []
				const headMatch = /^([A-Za-z0-9]+)(?![A-Za-z0-9_])/.exec(entry.to)
				const tailMatch = /(?<![A-Za-z0-9_])([A-Za-z0-9]+)$/.exec(entry.to)
				const headWord = headMatch?.[1]?.toLowerCase()
				const tailWord = tailMatch?.[1]?.toLowerCase()
				return entries.every((other, otherIndex) => {
					if (other.index === entry.index) return true
					const otherParts = partGroups[otherIndex] ?? []
					if (
						Normalizer.#hasPartContainment(entryParts, otherParts) ||
						Normalizer.#hasPartContainment(otherParts, entryParts) ||
						Normalizer.#hasEdgePartOverlap(entryParts, otherParts)
					) {
						return false
					}
					if (other.index <= entry.index) return true
					if (other.singlePattern.test(entry.to)) return false
					if (otherParts.length >= 2) {
						if (headWord !== undefined && otherParts.slice(1).includes(headWord)) return false
						if (tailWord !== undefined && otherParts.slice(0, -1).includes(tailWord)) return false
					}
					return true
				})
			})
		const combinedPattern =
			singlePass && sources.length > 0 ? new RegExp(sources.join('|'), 'gi') : undefined
		return { entries, byKey, combinedPattern, singlePass }
	}

	static #hasPartContainment(inner: readonly string[], outer: readonly string[]): boolean {
		if (inner.length === 0 || inner.length > outer.length) return false
		for (let start = 0; start <= outer.length - inner.length; start += 1) {
			const matches = inner.every((part, offset) => outer[start + offset] === part)
			if (matches) return true
		}
		return false
	}

	static #hasEdgePartOverlap(left: readonly string[], right: readonly string[]): boolean {
		const maxOverlap = Math.min(left.length, right.length) - 1
		for (let size = 1; size <= maxOverlap; size += 1) {
			const leftOffset = left.length - size
			const matches = right
				.slice(0, size)
				.every((part, offset) => left[leftOffset + offset] === part)
			if (matches) return true
		}
		return false
	}

	#applyStage(
		initialSegments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		currentText: string,
		stage: {
			readonly entries: ReadonlyArray<{
				readonly index: number
				readonly from: string
				readonly to: string
				readonly singlePattern: RegExp
				readonly globalPattern: RegExp
			}>
			readonly byKey: ReadonlyMap<
				string,
				{
					readonly index: number
					readonly from: string
					readonly to: string
				}
			>
			readonly combinedPattern: RegExp | undefined
			readonly singlePass: boolean
		},
		changes: TextChange[],
	): {
		readonly segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>
		readonly text: string
	} {
		if (stage.entries.length === 0 || currentText.length === 0) {
			return { segments: initialSegments, text: currentText }
		}
		if (stage.singlePass && stage.combinedPattern !== undefined) {
			const seen = new Uint8Array(stage.entries.length)
			const ranges: Array<{
				readonly start: number
				readonly end: number
				readonly replacement: string
			}> = []
			for (const match of currentText.matchAll(stage.combinedPattern)) {
				const matchedText = match[0]
				const key = matchedText.replace(/\u2019/g, "'").toLowerCase()
				const entry = stage.byKey.get(key)
				if (entry === undefined) continue
				seen[entry.index] = 1
				ranges.push({
					start: match.index,
					end: match.index + matchedText.length,
					replacement: entry.to,
				})
			}
			if (ranges.length === 0) return { segments: initialSegments, text: currentText }
			for (let index = 0; index < stage.entries.length; index += 1) {
				const entry = stage.entries[index]
				if (entry !== undefined && seen[index] === 1) {
					changes.push({ from: entry.from, to: entry.to })
				}
			}
			return this.#applySortedRanges(initialSegments, currentText, ranges)
		}

		return stage.entries.reduce<{
			readonly segments: ReadonlyArray<{
				readonly rawStart: number
				readonly rawEnd: number
				readonly text: string
				readonly changed: boolean
			}>
			readonly text: string
		}>(
			(state, entry) => {
				if (!entry.singlePattern.test(state.text)) return state
				changes.push({ from: entry.from, to: entry.to })
				const ranges: Array<{
					readonly start: number
					readonly end: number
					readonly replacement: string
				}> = []
				for (const match of state.text.matchAll(entry.globalPattern)) {
					ranges.push({
						start: match.index,
						end: match.index + match[0].length,
						replacement: entry.to,
					})
				}
				return ranges.length === 0
					? state
					: this.#applySortedRanges(state.segments, state.text, ranges)
			},
			{ segments: initialSegments, text: currentText },
		)
	}

	#collapseSegments(
		initialSegments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		currentText: string,
	): {
		readonly segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>
		readonly text: string
	} {
		if (currentText.length === 0) return { segments: initialSegments, text: currentText }
		const ranges: Array<{
			readonly start: number
			readonly end: number
			readonly replacement: string
		}> = []
		for (const match of currentText.matchAll(/(?:^\s+|[^\S ]\s*|\s{2,}|\s+$)/g)) {
			const start = match.index
			const end = start + match[0].length
			const replacement = start === 0 || end === currentText.length ? '' : ' '
			if (match[0] !== replacement) {
				ranges.push({ start, end, replacement })
			}
		}
		if (ranges.length === 0) return { segments: initialSegments, text: currentText }
		return this.#applySortedRanges(initialSegments, currentText, ranges)
	}

	#applySortedRanges(
		segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		sourceText: string,
		ranges: ReadonlyArray<{
			readonly start: number
			readonly end: number
			readonly replacement: string
		}>,
	): {
		readonly segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>
		readonly text: string
	} {
		if (ranges.length === 0) return { segments, text: sourceText }
		const updated: Array<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}> = []
		const parts: string[] = []
		let segIndex = 0
		let segStart = 0
		let segOffset = 0

		for (let rangeIndex = 0; rangeIndex < ranges.length; rangeIndex += 1) {
			const range = ranges[rangeIndex]
			if (range === undefined) continue
			const before = this.#emitSegmentsBefore(
				segments,
				segIndex,
				segStart,
				segOffset,
				range.start,
				updated,
				parts,
			)
			const span = this.#consumeRangeSpan(
				segments,
				before.segIndex,
				before.segStart,
				before.segOffset,
				range.start,
				range.end,
			)
			if (span.overlapCount > 0 && !(range.replacement.length === 0 && span.allChanged)) {
				updated.push({
					rawStart: span.spanStart,
					rawEnd: span.spanEnd,
					text: range.replacement,
					changed: true,
				})
				parts.push(range.replacement)
			}
			segIndex = span.segIndex
			segStart = span.segStart
			segOffset = span.segOffset
		}

		this.#emitTrailingSegments(segments, segIndex, segOffset, updated, parts)

		return { segments: updated, text: parts.join('') }
	}

	#emitSegmentsBefore(
		segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		startIndex: number,
		startOffset: number,
		initialCharOffset: number,
		rangeStart: number,
		updated: Array<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		parts: string[],
	): { readonly segIndex: number; readonly segStart: number; readonly segOffset: number } {
		let segIndex = startIndex
		let segStart = startOffset
		let segOffset = initialCharOffset

		for (let idx = startIndex; idx < segments.length; idx += 1) {
			const seg = segments[idx]
			if (seg === undefined) break
			const segEnd = segStart + seg.text.length
			if (segEnd <= rangeStart) {
				if (segOffset === 0) {
					updated.push(seg)
					parts.push(seg.text)
				} else if (segOffset < seg.text.length) {
					const slice = seg.text.slice(segOffset)
					updated.push({
						rawStart: seg.changed ? seg.rawStart : seg.rawStart + segOffset,
						rawEnd: seg.rawEnd,
						text: slice,
						changed: seg.changed,
					})
					parts.push(slice)
				}
				segIndex = idx + 1
				segStart = segEnd
				segOffset = 0
				continue
			}
			if (segStart + segOffset < rangeStart) {
				const cut = rangeStart - segStart
				const slice = seg.text.slice(segOffset, cut)
				updated.push({
					rawStart: seg.changed ? seg.rawStart : seg.rawStart + segOffset,
					rawEnd: seg.changed ? seg.rawEnd : seg.rawStart + cut,
					text: slice,
					changed: seg.changed,
				})
				parts.push(slice)
				segOffset = cut
			}
			break
		}

		return { segIndex, segStart, segOffset }
	}

	#consumeRangeSpan(
		segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		startIndex: number,
		startOffset: number,
		initialCharOffset: number,
		rangeStart: number,
		rangeEnd: number,
	): {
		readonly spanStart: number
		readonly spanEnd: number
		readonly allChanged: boolean
		readonly overlapCount: number
		readonly segIndex: number
		readonly segStart: number
		readonly segOffset: number
	} {
		let segIndex = startIndex
		let segStart = startOffset
		let segOffset = initialCharOffset
		let spanStart = Number.POSITIVE_INFINITY
		let spanEnd = 0
		let allChanged = true
		let overlapCount = 0

		for (let idx = startIndex; idx < segments.length; idx += 1) {
			const seg = segments[idx]
			if (seg === undefined || segStart >= rangeEnd) break
			const segEnd = segStart + seg.text.length
			if (segEnd <= rangeStart) {
				segIndex = idx + 1
				segStart = segEnd
				segOffset = 0
				continue
			}
			const leftCut = Math.max(0, rangeStart - segStart)
			const rightCut = Math.min(seg.text.length, rangeEnd - segStart)
			const rStart = seg.changed ? seg.rawStart : seg.rawStart + leftCut
			const rEnd = seg.changed ? seg.rawEnd : seg.rawStart + rightCut
			if (rStart < spanStart) spanStart = rStart
			if (rEnd > spanEnd) spanEnd = rEnd
			if (!seg.changed) allChanged = false
			overlapCount += 1
			if (rangeEnd >= segEnd) {
				segIndex = idx + 1
				segStart = segEnd
				segOffset = 0
			} else {
				segOffset = rightCut
				break
			}
		}

		return { spanStart, spanEnd, allChanged, overlapCount, segIndex, segStart, segOffset }
	}

	#emitTrailingSegments(
		segments: ReadonlyArray<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		startIndex: number,
		initialCharOffset: number,
		updated: Array<{
			readonly rawStart: number
			readonly rawEnd: number
			readonly text: string
			readonly changed: boolean
		}>,
		parts: string[],
	): void {
		for (let idx = startIndex; idx < segments.length; idx += 1) {
			const seg = segments[idx]
			if (seg === undefined) break
			const offset = idx === startIndex ? initialCharOffset : 0
			if (offset === 0) {
				updated.push(seg)
				parts.push(seg.text)
			} else if (offset < seg.text.length) {
				const slice = seg.text.slice(offset)
				updated.push({
					rawStart: seg.changed ? seg.rawStart : seg.rawStart + offset,
					rawEnd: seg.rawEnd,
					text: slice,
					changed: seg.changed,
				})
				parts.push(slice)
			}
		}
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
