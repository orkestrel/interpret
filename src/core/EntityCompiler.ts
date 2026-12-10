import type { ContractShape, FieldPath } from '@orkestrel/contract'
import type {
	AnchorLookup,
	AnchorProbe,
	EntityAnchor,
	Entity,
	EntityCompilation,
	EntityCompilerInterface,
	EntityMeasure,
	EntityRule,
	QuantityBound,
	QuantityPart,
	QuantityUnit,
	ReadNumber,
	NumberRefusal,
	NumberRefusalDecision,
	NumberRefusalReason,
	NumberUnreadable,
	TextSpan,
} from './types.js'
import { escapeRegExp, preview } from '@orkestrel/contract'
import { findFieldShape, formatField, matchesFrozenTree } from '@orkestrel/reason'
import {
	BOUND_CUES,
	CLAUSE_BREAK_PATTERN,
	CONFIDENCE_ALIAS,
	CONFIDENCE_COLLECT,
	CONFIDENCE_EXACT,
	CONTRAST_CUES,
	CORRECTION_CUES,
	NEGATION_PATTERN,
	NUMBER_REFUSAL_LIMIT,
	QUANTITY_JOINERS,
	QUANTITY_UNITS,
} from './constants.js'
import {
	canonicalize,
	collectReferences,
	computeQuantitySum,
	computeQuantityValue,
	findSpanOffset,
	matchesArrayField,
	tokenize,
} from './helpers.js'
import { parseQuantityUnit } from './parsers.js'
import { quantityBoundShape } from './shapers.js'

/**
 * Compiles one text's numeric occurrences into recipe assignments and bounded refusal evidence.
 *
 * @remarks
 * Aliases match exact token sequences, and a token also matches with its trailing periods removed,
 * so a word declared with its own period still matches itself. That admits a token and leaves clause
 * boundaries as written. Overlapping mentions keep the later start, then the longer span at equal
 * starts. Silent spans hide nothing, and each mapping's selected anchor counts.
 * Another field's longer anchor owns its words only within one clause.
 * Distinct values beside a field's retained anchors refuse assignment with `conflict`.
 * Tied anchors still contest their adjacent numbers; a trailing colon claims only forward.
 * A backward claim refuses preceding lone punctuation, another number, or the reader's hedge
 * flag, with `before` evidence. A previous number's trailing sentence punctuation is
 * a boundary. The following neighbor must be the text's end, a sentence end, a whole anchor,
 * or a conditional link. The links `is`, `of`, `at`, `to`,
 * `a`, `an`, `the`, `and`, and `with` require a whole anchor next, allowing one intervening
 * article. A numeric target refuses. Sentence punctuation must touch the number and be
 * followed by whitespace or the text's end; detached punctuation refuses.
 * A comma admits unless a number follows it.
 * Every other neighbor refuses scalar claims and array collection, with its text in `word`.
 * Explicit corrections, including `wait` except `wait to`, refuse occurrences
 * marked suspect or changed without substituting a rival value.
 * Decisions are captured where they occur, retained once per occurrence, and discarded for
 * claimed occurrences. Only the bounded public records render text through `preview`.
 * One instance serves any number of sequential `execute` calls: each call starts from empty
 * state, and each result holds copies, so a later call never reads or changes an earlier result.
 *
 * @example
 * ```ts
 * import { EntityCompiler, scanNumbers } from '@orkestrel/interpret'
 * import { numberShape, objectShape } from '@orkestrel/contract'
 *
 * const compiler = new EntityCompiler()
 * const mappings = [{ entity: 'age', aliases: [], field: 'age' }]
 * const shape = objectShape({ age: numberShape() })
 * compiler.execute(scanNumbers('age 25'), mappings, 'age 25', shape).entities[0]?.value // 25
 * compiler.execute(scanNumbers('age 30'), mappings, 'age 30', shape).entities[0]?.value // 30
 * ```
 */
export class EntityCompiler implements EntityCompilerInterface {
	static readonly #WRAPPERS: readonly string[] = Object.freeze(['**', '__', '*', '_', '`'])
	static readonly #HESITANT_CORRECTION_RE =
		/\b(?:wait(?!\s+to\b)|sorry(?!\s+(?:to|for)\b)|hang\s+on|actually|i\s+mean|make\s+that)\b/i
	static readonly #CORRECTION_RE =
		/\b(?:wait(?!\s+to\b)|sorry(?!\s+(?:to|for)\b)|hang\s+on|used\s+to\s+be|(?:was|were)\s+going\s+to\s+be)\b/i
	static readonly #HESITANT_REVISION_BLOCK_RE =
		/\b(?:used\s+to\s+be|(?:was|were)\s+going\s+to\s+be)\b/i
	static readonly #PAST_ESTIMATE_RE =
		/\b(?:initially|originally|previously|formerly|first\s+planned)\b/i
	static readonly #SETTLED_REVISION_RE =
		/\b(?:revised|final|updated|confirmed|settled|actual|now)\b/i
	static readonly #ALLOWED_WORD_RE = /\b(?:is|are|of|at|to|a|an|the)\b/gi
	static readonly #ARTICLE_RE = /\b(?:a|an|the)\b/gi
	static readonly #NON_SPACE_RE = /\S+/g
	static readonly #CLAUSE_BREAK_RE = new RegExp(
		CLAUSE_BREAK_PATTERN.source,
		CLAUSE_BREAK_PATTERN.flags,
	)
	// Global-flagged and shared: read it only through `matchAll`, which copies it, never `test` or `exec`.
	static readonly #NEGATION_RE = new RegExp(NEGATION_PATTERN.source, NEGATION_PATTERN.flags)
	static readonly #VALUE_NEGATION_RE = new RegExp(NEGATION_PATTERN.source, 'iu')
	static readonly #BOUND_CANONICAL = canonicalize(quantityBoundShape)
	static readonly #NON_ASCII_SPACE_RE = /\s/
	// Grow-only scratch shared by every instance. `execute` claims it through `#scratchBusy`; a call
	// that runs while another holds it, reached from caller code such as an accessor on an input,
	// allocates local buffers instead. No result holds a view of the scratch.
	static #scratchBusy = false
	static #badPrefixScratch: Int32Array = new Int32Array(0)
	static #articlePrefixScratch: Int32Array = new Int32Array(0)
	static #nextNonSpaceScratch: Int32Array = new Int32Array(0)
	static readonly #INLINE_BULLET_RE = /(?:^|\s)([-*•]\s+)(?=\S)/g
	static readonly #LEADING_NEGATION_RE = /^(?:not|never|no|neither|nor|cannot|without)\s+/i
	static readonly #CORRECTION_CUE_PATTERNS: readonly RegExp[] = Object.freeze(
		CORRECTION_CUES.map(
			(phrase) =>
				new RegExp(
					`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`,
					'giu',
				),
		),
	)
	static readonly #REPLACEMENT_CUE_PATTERNS: readonly RegExp[] = Object.freeze(
		CONTRAST_CUES.replacement.map(
			(phrase) =>
				new RegExp(
					`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`,
					'giu',
				),
		),
	)
	static readonly #NEGATION_CUE_PATTERNS: readonly RegExp[] = Object.freeze(
		CONTRAST_CUES.negation.map(
			(phrase) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`, 'giu'),
		),
	)
	static readonly #mappingPlans = new WeakMap<
		readonly EntityRule[],
		{
			readonly valuePlans: ReadonlyArray<{
				readonly mapping: EntityRule
				readonly exactBoolean: boolean
				readonly sortedAliases: ReadonlyArray<{
					readonly entry: NonNullable<EntityRule['values']>[number]
					readonly alias: string
					readonly words: readonly string[]
					readonly pattern: RegExp
				}>
				readonly anchorPatterns: readonly RegExp[]
			}>
			readonly numericMappings: readonly EntityRule[]
			readonly numericMatchers: ReadonlyArray<{
				readonly mapping: EntityRule
				readonly entityToken: string
				readonly matchers: ReadonlyArray<{
					readonly words: readonly string[]
					readonly includesDot: boolean
					readonly hasAnd: boolean
					readonly isExact: boolean
					readonly pattern: RegExp
				}>
			}>
			readonly hasMeasured: boolean
			readonly heads: RegExp
			readonly tailWindow: number
			readonly declaredReferences: ReadonlySet<string>
		}
	>()

	#boundary = Infinity
	#owner: TextSpan | undefined
	#badPrefix: Int32Array = new Int32Array(0)
	#articlePrefix: Int32Array = new Int32Array(0)
	#nextNonSpace: Int32Array = new Int32Array(0)
	#numberStarts: ReadonlySet<number> = new Set()
	#heads: RegExp = /^$/iu
	#tailWindow = 80
	#declaredReferences: ReadonlySet<string> = new Set()
	#followingWords = new Map<ReadNumber, string>()
	readonly #probes = new Map<string, AnchorProbe>()
	readonly #entities: Entity[] = []
	readonly #claimed = new Set<ReadNumber>()
	readonly #superseded = new Set<ReadNumber>()
	readonly #supersededUnmeasured = new Set<ReadNumber>()
	readonly #supersededReasons = new Map<ReadNumber, 'correction' | 'negation'>()
	readonly #decisions = new Map<ReadNumber, NumberRefusalDecision>()
	readonly #extraUnreadable = new Map<ReadNumber, NumberUnreadable>()
	readonly #boundShapes = new Set<EntityRule>()

	execute(
		numbers: readonly ReadNumber[],
		mappings: readonly EntityRule[],
		text: string,
		shape: ContractShape,
	): EntityCompilation {
		const owned = !EntityCompiler.#scratchBusy
		EntityCompiler.#scratchBusy = true
		try {
			return this.#execute(numbers, mappings, text, shape, owned)
		} finally {
			if (owned) EntityCompiler.#scratchBusy = false
		}
	}

	#execute(
		numbers: readonly ReadNumber[],
		mappings: readonly EntityRule[],
		text: string,
		shape: ContractShape,
		owned: boolean,
	): EntityCompilation {
		this.#reset()
		if (mappings.length === 0) return this.#finish(numbers)
		const plan = this.#getPlan(mappings)
		this.#declaredReferences = plan.declaredReferences
		const { valuePlans, numericMappings, numericMatchers, hasMeasured, heads, tailWindow } = plan
		if (numbers.length === 0 && valuePlans.length === 0) return this.#finish(numbers)
		for (const mapping of mappings) {
			const found = findFieldShape(shape, mapping.field)
			if (
				found.declared &&
				found.shape !== undefined &&
				canonicalize(found.shape) === EntityCompiler.#BOUND_CANONICAL
			) {
				this.#boundShapes.add(mapping)
			}
		}
		if (valuePlans.length > 0) this.#compileValues(valuePlans, text, shape, numbers)
		if (numbers.length === 0 || numericMappings.length === 0) return this.#finish(numbers)
		const textLength = text.length
		const size = textLength + 1
		// The call that owns the scratch views exactly [0, size) of it, so no read passes the text's
		// end; a nested call gets fresh zeroed buffers and leaves the shared scratch untouched.
		const { badPrefix, articlePrefix, nextNonSpace } = EntityCompiler.#borrow(owned, size)
		// Marks sit at pos + 1 until the single forward pass folds them into running counts.
		badPrefix.fill(0)
		for (let pos = 0; pos < textLength; pos += 1) {
			const code = text.charCodeAt(pos)
			if (code === 61 || code === 58 || EntityCompiler.#isWhitespaceAt(text, pos, code)) {
				badPrefix[pos + 1] = 1
			}
		}
		for (const found of text.matchAll(EntityCompiler.#ALLOWED_WORD_RE)) {
			const end = Math.min(textLength, found.index + found[0].length)
			for (let pos = found.index; pos < end; pos += 1) badPrefix[pos + 1] = 1
		}
		for (let pos = 0; pos < textLength; pos += 1) {
			badPrefix[pos + 1] = (badPrefix[pos] ?? 0) + (badPrefix[pos + 1] === 1 ? 0 : 1)
		}
		articlePrefix.fill(0)
		for (const found of text.matchAll(EntityCompiler.#ARTICLE_RE)) {
			const end = Math.min(textLength, found.index + found[0].length)
			for (let pos = found.index; pos < end; pos += 1) articlePrefix[pos + 1] = 1
		}
		for (let pos = 0; pos < textLength; pos += 1) {
			articlePrefix[pos + 1] = (articlePrefix[pos] ?? 0) + (articlePrefix[pos + 1] ?? 0)
		}
		this.#badPrefix = badPrefix
		this.#articlePrefix = articlePrefix
		nextNonSpace[textLength] = textLength
		for (let pos = textLength - 1; pos >= 0; pos -= 1) {
			nextNonSpace[pos] = EntityCompiler.#isWhitespaceAt(text, pos, text.charCodeAt(pos))
				? (nextNonSpace[pos + 1] ?? textLength)
				: pos
		}
		const tokens = tokenize(text)
		const spans = numbers
		const numberStarts = new Set(
			numbers.filter((number) => !this.#claimed.has(number)).map((number) => number.start),
		)
		const followingWords = new Map<ReadNumber, string>()
		const precedingWords = new Map<ReadNumber, string>()
		const neighbors = [...text.matchAll(EntityCompiler.#NON_SPACE_RE)]
		const cursor = { index: 0 }
		const numberEnds = new Set(
			numbers.filter((number) => !this.#claimed.has(number)).map((number) => number.end),
		)
		for (const number of numbers) {
			while (cursor.index < neighbors.length) {
				const word = neighbors[cursor.index]
				if (word === undefined || word.index + word[0].length > number.start) break
				cursor.index += 1
			}
			const prior = neighbors[cursor.index - 1]
			if (prior === undefined) continue
			const end = prior.index + prior[0].length
			const boundary = /[.,!?;]+$/.exec(prior[0])
			if (boundary !== null && numberEnds.has(end - boundary[0].length)) continue
			if (/^[\p{P}\p{S}]+$/u.test(prior[0]) || numberEnds.has(end) || number.hedged === true)
				precedingWords.set(number, prior[0])
		}
		const unbound = new Set(
			numbers.filter((number) => {
				const effectiveEnd = this.#outerSpan(text, number).end
				const word = this.#followingRefusal(
					effectiveEnd,
					text,
					nextNonSpace,
					numberStarts,
					heads,
					tailWindow,
				)
				if (word === undefined) return false
				followingWords.set(number, word)
				return true
			}),
		)
		this.#nextNonSpace = nextNonSpace
		this.#numberStarts = numberStarts
		this.#heads = heads
		this.#tailWindow = tailWindow
		this.#followingWords = followingWords
		const hesitantCorrection = EntityCompiler.#HESITANT_CORRECTION_RE.test(text)
		const correction = EntityCompiler.#CORRECTION_RE.test(text)
		const measuredInfo = hasMeasured
			? this.#markMeasuredIslands(
					numbers,
					numericMappings,
					text,
					nextNonSpace,
					unbound,
					hesitantCorrection,
				)
			: undefined
		const located = numericMatchers.map(({ mapping, matchers }) =>
			matchers.reduce<EntityAnchor>(
				(matched, candidate) => {
					const occurrences = Array.from(text.matchAll(candidate.pattern)).filter(
						(found) =>
							!/[,!?;:\n]/.test(found[0]) && (candidate.includesDot || !found[0].includes('.')),
					)
					const anchors = [
						...matched.anchors,
						...occurrences.map((found) => ({
							start: found.index,
							end: found.index + found[0].length,
						})),
					]
					if (
						!tokens.some((_token, index) =>
							candidate.words.every((word, offset) => {
								const tok = tokens[index + offset]
								return tok === word || tok?.replace(/\.+$/u, '') === word
							}),
						)
					) {
						return { ...matched, anchors }
					}
					const found = occurrences.at(-1)
					if (found !== undefined && found.index > matched.position) {
						return {
							mapping,
							anchors,
							position: found.index,
							end: found.index + found[0].length,
							confidence: candidate.isExact ? CONFIDENCE_EXACT : CONFIDENCE_ALIAS,
							detail: candidate.isExact ? 'keyword' : 'alias',
						}
					}
					return { ...matched, anchors }
				},
				{ mapping, position: -1, end: -1, confidence: 0, detail: 'keyword', anchors: [] },
			),
		)
		const andAnchorSpans = numericMatchers.flatMap(({ matchers }) =>
			matchers.flatMap((candidate) => {
				if (!candidate.hasAnd) return []
				return Array.from(text.matchAll(candidate.pattern))
					.filter((found) => !/[.,!?;:\n]/.test(found[0]))
					.map((found) => ({
						start: found.index,
						end: found.index + found[0].length,
					}))
			}),
		)
		const matches = located
			.filter((match) => match.position >= 0)
			.sort((left, right) => left.position - right.position)

		const positions = numbers.map((number, index) => ({
			start: number.start,
			end: number.end,
			index,
		}))
		const rawBreaks: TextSpan[] = [...text.matchAll(EntityCompiler.#CLAUSE_BREAK_RE)]
			.map((found) => ({ start: found.index, end: found.index + found[0].length }))
			.filter(
				(brk) =>
					!/^and$/i.test(text.slice(brk.start, brk.end)) ||
					!andAnchorSpans.some((anchor) => anchor.start <= brk.start && brk.end <= anchor.end),
			)
		for (const found of text.matchAll(EntityCompiler.#INLINE_BULLET_RE)) {
			const bullet = found[1]
			if (bullet === undefined) continue
			const bulletStart = found.index + (found[0].length - bullet.length)
			const bulletEnd = bulletStart + bullet.length
			const tailSlice = text.slice(bulletStart, Math.min(textLength, bulletEnd + tailWindow))
			if (this.#bulletStartsAnchor(tailSlice, heads)) {
				rawBreaks.push({ start: bulletStart, end: bulletEnd })
			}
		}
		rawBreaks.sort((left, right) => left.start - right.start || left.end - right.end)
		const breaks: TextSpan[] = []
		for (const brk of rawBreaks) {
			const prev = breaks.at(-1)
			if (prev !== undefined && brk.start < prev.end) continue
			breaks.push(brk)
		}
		const lookup: AnchorLookup = {
			text,
			numbers,
			starts: [...positions].sort((left, right) => left.start - right.start),
			ends: [...positions].sort((left, right) => left.end - right.end),
			breaks,
			negations: [...text.matchAll(EntityCompiler.#NEGATION_RE)].map((found) => ({
				start: found.index,
				end: found.index + found[0].length,
			})),
		}
		this.#markUnmeasuredRevisions(located, lookup, numbers, text, hesitantCorrection)
		const resolvedMatches = matches.map((match) => {
			if (match.mapping.measure === undefined && this.#supersededUnmeasured.size === 0) return match
			const primaryProbe = this.#probe(
				lookup,
				{ start: match.position, end: match.end },
				match.mapping,
			)
			const primaryHasLive = primaryProbe.candidates.some((candidate) => {
				const number = numbers[candidate.index]
				if (
					number === undefined ||
					(match.mapping.measure !== undefined && this.#superseded.has(number)) ||
					this.#supersededUnmeasured.has(number)
				) {
					return false
				}
				if (match.mapping.measure === undefined) return true
				const veto = this.#measureVeto(number, match.mapping.measure, text, measuredInfo)
				if (veto !== undefined) {
					this.#refuse(number, veto, match.mapping.field)
					return false
				}
				return true
			})
			if (primaryHasLive) return match
			const fallbackSpan = [...match.anchors]
				.sort((left, right) => right.start - left.start || right.end - left.end)
				.find((anchor) =>
					this.#probe(lookup, anchor, match.mapping).candidates.some((candidate) => {
						const number = numbers[candidate.index]
						if (
							number === undefined ||
							(match.mapping.measure !== undefined && this.#superseded.has(number)) ||
							this.#supersededUnmeasured.has(number)
						) {
							return false
						}
						return (
							match.mapping.measure === undefined ||
							this.#measureVeto(number, match.mapping.measure, text, measuredInfo) === undefined
						)
					}),
				)
			if (fallbackSpan === undefined) return match
			const exact =
				text.slice(fallbackSpan.start, fallbackSpan.end).toLowerCase() ===
				match.mapping.entity.toLowerCase()
			const detail: 'keyword' | 'alias' = exact ? 'keyword' : 'alias'
			return {
				...match,
				position: fallbackSpan.start,
				end: fallbackSpan.end,
				confidence: exact ? CONFIDENCE_EXACT : CONFIDENCE_ALIAS,
				detail,
			}
		})
		const measuredAnchors = new Set(
			resolvedMatches.filter((match) => match.mapping.measure !== undefined).map((match) => match),
		)
		const allMeasured =
			resolvedMatches.length > 0 &&
			resolvedMatches.every((match) => match.mapping.measure !== undefined)
		const claims = resolvedMatches.flatMap((match) => {
			const probe = this.#probe(lookup, { start: match.position, end: match.end }, match.mapping)
			if (probe.negated) {
				const start = findSpanOffset(lookup.starts, probe.clause.start)
				const end = findSpanOffset(lookup.starts, probe.clause.end)
				for (const position of lookup.starts.slice(start, end)) {
					const number = numbers[position.index]
					if (number !== undefined && !this.#superseded.has(number)) {
						this.#refuse(number, 'negation', match.mapping.field)
					}
				}
			}
			const usableCandidates = probe.candidates.filter((candidate) => {
				const number = numbers[candidate.index]
				if (
					number === undefined ||
					(match.mapping.measure !== undefined && this.#superseded.has(number)) ||
					this.#supersededUnmeasured.has(number)
				) {
					return false
				}
				if (match.mapping.measure === undefined) return true
				const veto = this.#measureVeto(number, match.mapping.measure, text, measuredInfo)
				if (veto !== undefined) {
					this.#refuse(number, veto, match.mapping.field)
					return false
				}
				return true
			})
			const narrowedCandidates =
				usableCandidates.length > 1 && allMeasured && measuredAnchors.has(match)
					? this.#narrowMeasuredCandidates(
							usableCandidates,
							match,
							resolvedMatches,
							lookup,
							numbers,
							text,
							measuredInfo,
						)
					: usableCandidates
			if (narrowedCandidates.length > 1) {
				for (const candidate of narrowedCandidates) {
					const number = numbers[candidate.index]
					if (number !== undefined) this.#refuse(number, 'tie', match.mapping.field)
				}
			}
			const anchored = narrowedCandidates.length === 1 ? narrowedCandidates[0] : undefined
			return anchored === undefined ? [] : [{ match, ...anchored }]
		})
		const lone = mappings.length === 1 ? numericMappings[0] : undefined
		if (lone !== undefined && matchesArrayField(shape, lone.field) && claims.length > 0) {
			if (
				numbers.some((number) => {
					const before = precedingWords.get(number)
					if (before !== undefined && claims.some((claim) => number.end <= claim.match.position)) {
						this.#refuse(number, 'before', lone.field, before)
						return true
					}
					if (unbound.has(number)) {
						this.#refuse(number, 'after', lone.field, followingWords.get(number))
						return true
					}
					const ishMatch = /(?<=\d)(ish)(?=$|\s)/i.exec(number.raw)
					if (number.hedged === true && ishMatch?.[1] !== undefined) {
						this.#refuse(number, 'after', lone.field, ishMatch[1])
						return true
					}
					if (number.unreadable !== undefined) {
						this.#refuse(number, 'unreadable', lone.field)
						return true
					}
					if (correction && (number.suspect === true || number.changed === true)) {
						this.#refuse(number, 'correction', lone.field)
						return true
					}
					return false
				})
			) {
				for (const number of numbers) this.#refuse(number, 'collection', lone.field)
				return this.#finish(numbers)
			}
			for (const number of numbers) {
				if (number.unreadable === undefined && number.value !== undefined) this.#claimed.add(number)
			}
			this.#entities.push({
				name: lone.entity,
				value: numbers.flatMap((number) =>
					number.unreadable === undefined && number.value !== undefined ? [number.value] : [],
				),
				provenance: { category: 'extracted', detail: 'collect' },
				confidence: CONFIDENCE_COLLECT,
			})
			return this.#finish(numbers)
		}
		if (lone !== undefined && matchesArrayField(shape, lone.field)) return this.#finish(numbers)
		const conflicts = this.#conflicts(
			located,
			resolvedMatches,
			lookup,
			correction,
			hesitantCorrection,
			allMeasured,
			text,
			measuredInfo,
		)
		for (const claim of claims) {
			if (conflicts.has(claim.match.mapping)) continue
			const number = spans[claim.index]
			if (number === undefined || this.#claimed.has(number)) continue
			const mapping = claim.match.mapping
			if (
				(mapping.measure !== undefined && this.#superseded.has(number)) ||
				this.#supersededUnmeasured.has(number)
			) {
				continue
			}
			const isBoundField = this.#boundShapes.has(mapping)
			const isMeasured = mapping.measure !== undefined
			// A number goes to the anchor nearest it, so a farther one cannot take it by coming first.
			const rivals = resolvedMatches.flatMap((other) => {
				if (other.mapping === mapping && other !== claim.match) return []
				const assigned = claims.find((candidate) => candidate.match === other)
				if (assigned !== undefined && assigned.index === claim.index) return [assigned]
				const anchor = { start: other.position, end: other.end }
				const probe = this.#probe(lookup, anchor, other.mapping)
				const contested = probe.negated
					? undefined
					: this.#findDirectLinks(text, anchor, [number], probe.clause, other.mapping)[0]
				return contested === undefined
					? []
					: [{ match: other, index: claim.index, gap: contested.gap }]
			})
			const competingMeasures =
				rivals.length > 1 && rivals.every((other) => other.match.mapping.measure !== undefined)
			if (competingMeasures) {
				const compatibleRivals = rivals.filter((other) => {
					const veto = this.#measureVeto(number, other.match.mapping.measure, text, measuredInfo)
					return veto === undefined
				})
				if (compatibleRivals.length === 0) {
					if (mapping.measure !== undefined) {
						const veto = this.#measureVeto(number, mapping.measure, text, measuredInfo)
						if (veto !== undefined) this.#refuse(number, veto, mapping.field)
					}
					continue
				}
				const ranked = compatibleRivals
					.map((other) => ({
						rival: other,
						tuple: this.#pairScore(number, other, text, measuredInfo),
					}))
					.sort((left, right) => {
						for (let idx = 0; idx < left.tuple.length; idx += 1) {
							const diff = (right.tuple[idx] ?? 0) - (left.tuple[idx] ?? 0)
							if (diff !== 0) return diff
						}
						return 0
					})
				const best = ranked[0]
				const runnerUp = ranked[1]
				if (
					best !== undefined &&
					runnerUp !== undefined &&
					best.tuple.every((val, idx) => val === runnerUp.tuple[idx])
				) {
					this.#refuse(number, 'tie')
					continue
				}
				if (best?.rival !== claim) continue
			} else {
				const nearest = Math.min(...rivals.map((other) => other.gap))
				const held = rivals.filter((other) => other.gap === nearest)
				if (held.length !== 1) {
					this.#refuse(number, 'tie')
					continue
				}
				if (held[0] !== claim) continue
			}
			const before = precedingWords.get(number)
			if (
				before !== undefined &&
				number.end <= claim.match.position &&
				!(isBoundField && number.bound !== undefined)
			) {
				this.#refuse(number, 'before', mapping.field, before)
				continue
			}
			if (isBoundField && number.bound !== undefined) {
				if (correction && (number.suspect === true || number.changed === true)) {
					this.#refuse(number, 'correction', mapping.field)
					continue
				}
				const boundOutcome = this.#resolveBoundEntity(number, numbers, claim.index, mapping, text)
				if (boundOutcome !== undefined) {
					this.#claimed.add(number)
					if (number.bound.relation === 'between') {
						const upper = numbers[claim.index + 1]
						if (upper !== undefined) this.#claimed.add(upper)
					}
					this.#entities.push({
						name: mapping.entity,
						value: boundOutcome.bound,
						provenance: { category: 'extracted', detail: claim.match.detail },
						confidence: claim.match.confidence,
						span: boundOutcome.span,
					})
					continue
				}
				continue
			}
			if (isBoundField && number.bound === undefined) {
				continue
			}
			if (!isBoundField && isMeasured && number.bound !== undefined) {
				const leadCue = this.#leadingBoundWord(number, text)
				const trailCue = this.#trailingBoundWord(number, text)
				if (trailCue !== undefined) {
					this.#refuse(number, 'after', mapping.field, trailCue)
					continue
				}
				if (leadCue !== undefined) {
					this.#refuse(number, 'before', mapping.field, leadCue)
					continue
				}
			}
			if (number.value === undefined) {
				if (isMeasured && number.unreadable === 'foreign currency') {
					this.#refuse(number, 'dimension', mapping.field)
					continue
				}
				this.#refuse(number, 'unreadable', mapping.field)
				continue
			}
			if (number.unreadable !== undefined && number.unreadable !== 'foreign currency') {
				this.#refuse(number, 'unreadable', mapping.field)
				continue
			}
			const veto = isMeasured
				? this.#measureVeto(number, mapping.measure, text, measuredInfo)
				: undefined
			if (veto !== undefined) {
				this.#refuse(number, veto, mapping.field)
				continue
			}
			if (isMeasured && mapping.measure?.dimension === 'count') {
				const unitEntry = measuredInfo?.unitWords.get(number) ?? this.#trailingUnit(text, number)
				const partSet = new Set(
					(mapping.measure.parts ?? []).map((part) => part.trim().toLowerCase()),
				)
				const mappingWords = new Set(
					[mapping.entity, ...mapping.aliases].map((word) => word.trim().toLowerCase()),
				)
				if (
					unitEntry !== undefined &&
					partSet.has(unitEntry.word.toLowerCase()) &&
					!mappingWords.has(unitEntry.word.toLowerCase())
				) {
					this.#refuse(number, 'part', mapping.field, unitEntry.word)
					continue
				}
				const nextNum = numbers[claim.index + 1]
				if (nextNum !== undefined && !this.#claimed.has(nextNum) && partSet.size > 0) {
					const betweenText = text
						.slice(unitEntry?.end ?? number.end, nextNum.start)
						.trim()
						.toLowerCase()
						.replace(/\s+/g, ' ')
					if (QUANTITY_JOINERS.includes(betweenText) || betweenText === '') {
						const nextUnit =
							measuredInfo?.unitWords.get(nextNum) ?? this.#trailingUnit(text, nextNum)
						if (nextUnit !== undefined && partSet.has(nextUnit.word.toLowerCase())) {
							this.#refuse(number, 'part', mapping.field, nextUnit.word)
							this.#refuse(nextNum, 'part', mapping.field, nextUnit.word)
							continue
						}
					}
				}
				const prevNum = numbers[claim.index - 1]
				if (
					prevNum !== undefined &&
					!this.#claimed.has(prevNum) &&
					partSet.size > 0 &&
					prevNum.sentence === number.sentence
				) {
					const prevUnit = measuredInfo?.unitWords.get(prevNum) ?? this.#trailingUnit(text, prevNum)
					if (prevUnit !== undefined && prevUnit.end <= number.start) {
						const betweenBack = text
							.slice(prevUnit.end, number.start)
							.trim()
							.toLowerCase()
							.replace(/\s+/g, ' ')
						const prevLower = prevUnit.word.toLowerCase()
						const curLower = unitEntry?.word.toLowerCase()
						const pairedPart =
							partSet.has(prevLower) ||
							(curLower !== undefined && partSet.has(curLower) && mappingWords.has(prevLower))
						if (pairedPart && (QUANTITY_JOINERS.includes(betweenBack) || betweenBack === '')) {
							this.#refuse(prevNum, 'part', mapping.field, prevUnit.word)
							this.#refuse(number, 'part', mapping.field, prevUnit.word)
							continue
						}
					}
				}
			}
			const absorbedEnd =
				isMeasured && measuredInfo !== undefined
					? (measuredInfo.absorbedEnd.get(number) ?? number.end)
					: number.end
			const trailingBoundAfterUnit =
				isMeasured && !isBoundField && number.bound === undefined
					? this.#trailingBoundWord(number, text, absorbedEnd)
					: undefined
			if (trailingBoundAfterUnit !== undefined) {
				this.#refuse(number, 'after', mapping.field, trailingBoundAfterUnit)
				continue
			}
			if (unbound.has(number)) {
				this.#refuse(number, 'after', mapping.field, this.#followingWords.get(number))
				continue
			}
			const ishMatch = /(?<=\d)(ish)(?=$|\s)/i.exec(number.raw)
			if (number.hedged === true && ishMatch?.[1] !== undefined) {
				this.#refuse(number, 'after', mapping.field, ishMatch[1])
				continue
			}
			const blockedByCorrection =
				correction &&
				(number.suspect === true || number.changed === true) &&
				(!isMeasured || hesitantCorrection || this.#superseded.size === 0)
			if (blockedByCorrection) {
				this.#refuse(number, 'correction', mapping.field)
				continue
			}
			if (isMeasured && mapping.measure !== undefined) {
				const measuredOutcome = this.#resolveMeasuredEntity(
					number,
					claim.index,
					numbers,
					mapping,
					resolvedMatches,
					text,
					shape,
					nextNonSpace,
					measuredInfo,
				)
				if (!measuredOutcome.admitted) continue
				this.#claimed.add(number)
				for (const extra of measuredOutcome.extraClaimed) this.#claimed.add(extra)
				this.#entities.push({
					name: mapping.entity,
					value: measuredOutcome.value,
					provenance: { category: 'extracted', detail: claim.match.detail },
					confidence: claim.match.confidence,
					span: measuredOutcome.span,
				})
				continue
			}
			const value = number.value
			this.#claimed.add(number)
			this.#entities.push({
				name: mapping.entity,
				value: matchesArrayField(shape, mapping.field) ? [value] : value,
				provenance: { category: 'extracted', detail: claim.match.detail },
				confidence: claim.match.confidence,
				span: { start: number.start, end: number.end },
			})
		}
		return this.#finish(numbers)
	}

	#probe(lookup: AnchorLookup, anchor: TextSpan, mapping?: EntityRule): AnchorProbe {
		const key = `${anchor.start}:${anchor.end}:${mapping?.entity ?? ''}`
		const cached = this.#probes.get(key)
		if (cached !== undefined) return cached
		const clause = {
			start: lookup.breaks[findSpanOffset(lookup.breaks, anchor.start) - 1]?.end ?? 0,
			end: lookup.breaks[findSpanOffset(lookup.breaks, anchor.end)]?.start ?? lookup.text.length,
		}
		const negation = lookup.negations[findSpanOffset(lookup.negations, clause.start)]
		const negated = negation !== undefined && negation.start < clause.end
		const before = lookup.ends[findSpanOffset(lookup.ends, anchor.start + 1, 'end') - 1]
		const after = lookup.starts[findSpanOffset(lookup.starts, anchor.end)]
		const adjacent = [before, after].filter((number) => number !== undefined)
		const linked = negated
			? []
			: this.#findDirectLinks(lookup.text, anchor, adjacent, clause, mapping)
		const candidates = linked.flatMap((candidate) => {
			const number = adjacent[candidate.index]
			return number === undefined || candidate.gap !== linked[0]?.gap
				? []
				: [{ index: number.index, gap: candidate.gap }]
		})
		const result = { clause, negated, candidates }
		this.#probes.set(key, result)
		return result
	}

	#findDirectLinks(
		text: string,
		anchor: TextSpan,
		numbers: readonly TextSpan[],
		clause: TextSpan,
		mapping?: EntityRule,
	): ReadonlyArray<{ readonly index: number; readonly gap: number }> {
		const results: Array<{ readonly index: number; readonly gap: number }> = []
		const isBoundField = mapping !== undefined && this.#boundShapes.has(mapping)
		const measure = mapping?.measure
		const anchorOuter = this.#outerSpan(text, anchor, true)
		const anchorHasColon =
			text[anchorOuter.end] === ':' || (anchorOuter.end > anchor.end && text[anchor.end] === ':')
		for (const [index, number] of numbers.entries()) {
			if (number.start < clause.start || number.start >= clause.end) continue
			if (anchorHasColon && number.start < anchorOuter.end) continue
			if (number.end > anchorOuter.start && number.start < anchorOuter.end) continue
			const numOuter = this.#outerSpan(text, number)
			const effectiveNumStart = numOuter.start
			const baseNumEnd = numOuter.end
			const absorbedUnit =
				measure !== undefined && number.end <= anchorOuter.start
					? this.#absorbedUnitEnd(text, baseNumEnd, anchorOuter.start, measure)
					: undefined
			const effectiveNumEnd = absorbedUnit ?? baseNumEnd
			const gapStart = number.start >= anchorOuter.end ? anchorOuter.end : effectiveNumEnd
			const gapEnd = number.start >= anchorOuter.end ? effectiveNumStart : anchorOuter.start
			if (gapEnd < gapStart) continue
			if ((this.#badPrefix[gapEnd] ?? 0) !== (this.#badPrefix[gapStart] ?? 0)) {
				const slice = text.slice(gapStart, gapEnd)
				const sliceAllowed =
					(gapEnd - gapStart <= 32 &&
						/^(?:[\s:=]|\b(?:is|are|of|at|to|a|an|the)\b)*$/i.test(slice)) ||
					(isBoundField && this.#isBoundLeadGap(slice))
				if (!sliceAllowed) continue
			}
			if (
				number.start < anchorOuter.end &&
				(this.#articlePrefix[anchorOuter.start] ?? 0) !==
					(this.#articlePrefix[effectiveNumEnd] ?? 0)
			) {
				continue
			}
			results.push({
				index,
				gap: Math.max(number.start - anchorOuter.end, anchorOuter.start - effectiveNumEnd, 0),
			})
		}
		return results.sort((left, right) => left.gap - right.gap)
	}

	*#candidates(
		lookup: AnchorLookup,
		anchors: readonly TextSpan[],
		mapping?: EntityRule,
		resolvedMatches?: readonly EntityAnchor[],
		allMeasured?: boolean,
		text?: string,
		measuredInfo?: {
			readonly unitWords: ReadonlyMap<ReadNumber, { readonly word: string; readonly end: number }>
		},
	): Generator<ReadNumber> {
		for (const anchor of anchors) {
			const usable = this.#probe(lookup, anchor, mapping).candidates.filter((candidate) => {
				const number = lookup.numbers[candidate.index]
				return (
					number !== undefined &&
					!this.#supersededUnmeasured.has(number) &&
					!(
						mapping?.measure !== undefined &&
						(this.#superseded.has(number) ||
							(text !== undefined &&
								this.#measureVeto(number, mapping.measure, text, measuredInfo) !== undefined))
					)
				)
			})
			const resolvedMatch = resolvedMatches?.find(
				(item) =>
					item.mapping === mapping && item.position === anchor.start && item.end === anchor.end,
			)
			const effective =
				usable.length > 1 &&
				allMeasured === true &&
				mapping?.measure !== undefined &&
				resolvedMatches !== undefined &&
				text !== undefined
					? this.#narrowMeasuredCandidates(
							usable,
							resolvedMatch ?? {
								mapping,
								position: anchor.start,
								end: anchor.end,
								confidence: CONFIDENCE_EXACT,
								detail: 'keyword',
								anchors,
							},
							resolvedMatches,
							lookup,
							lookup.numbers,
							text,
							measuredInfo,
						)
					: usable
			for (const candidate of effective) {
				const number = lookup.numbers[candidate.index]
				if (number !== undefined) yield number
			}
		}
	}

	#conflicts(
		located: readonly EntityAnchor[],
		resolvedMatches: readonly EntityAnchor[],
		lookup: AnchorLookup,
		correction: boolean,
		hesitantCorrection: boolean,
		allMeasured: boolean,
		text?: string,
		measuredInfo?: {
			readonly unitWords: ReadonlyMap<ReadNumber, { readonly word: string; readonly end: number }>
		},
	): ReadonlySet<EntityRule> {
		const fields = Map.groupBy(located, (match) =>
			JSON.stringify(
				typeof match.mapping.field === 'string' ? [match.mapping.field] : match.mapping.field,
			),
		)
		return new Set(
			[...fields.values()].flatMap((group) => {
				const mapping = group[0]?.mapping
				const field = mapping?.field
				if (mapping === undefined || field === undefined) return []
				const others = located
					.filter((match) => !group.includes(match))
					.flatMap((match) => match.anchors)
					.filter((anchor) => {
						const boundary = lookup.breaks[findSpanOffset(lookup.breaks, anchor.start)]
						return boundary === undefined || boundary.start >= anchor.end
					})
					.sort((left, right) => left.start - right.start || right.end - left.end)
				this.#owner = undefined
				const owners = others.map((other) => {
					this.#owner =
						this.#owner === undefined || other.end > this.#owner.end ? other : this.#owner
					return this.#owner
				})
				this.#boundary = Infinity
				const mentions = group
					.flatMap((match) => match.anchors)
					.sort((left, right) => right.start - left.start || right.end - left.end)
					.filter((anchor) => {
						const owner = owners[findSpanOffset(others, anchor.start + 1) - 1]
						if (
							owner !== undefined &&
							owner.end >= anchor.end &&
							owner.end - owner.start > anchor.end - anchor.start
						)
							return false
						if (anchor.end > this.#boundary) return false
						if (this.#probe(lookup, anchor, mapping).candidates.length === 0) return false
						this.#boundary = anchor.start
						return true
					})
					.concat(
						group.flatMap((match) =>
							match.position < 0 ? [] : [{ start: match.position, end: match.end }],
						),
					)
				const candidates = this.#candidates(
					lookup,
					mentions,
					mapping,
					resolvedMatches,
					allMeasured,
					text,
					measuredInfo,
				)
				const first = candidates.next().value
				if (
					first === undefined ||
					!Iterator.from(candidates).some(
						(number) =>
							number !== first &&
							(number.value === undefined ||
								first.value === undefined ||
								number.value !== first.value),
					)
				)
					return []
				for (const number of this.#candidates(
					lookup,
					mentions,
					mapping,
					resolvedMatches,
					allMeasured,
					text,
					measuredInfo,
				)) {
					const asCorrection =
						correction &&
						(number.suspect === true || number.changed === true) &&
						(mapping.measure === undefined || hesitantCorrection || this.#superseded.size === 0)
					this.#refuse(number, asCorrection ? 'correction' : 'conflict', field)
				}
				return group.map((match) => match.mapping)
			}),
		)
	}

	#refuse(
		number: ReadNumber,
		reason: NumberRefusalReason,
		field?: FieldPath,
		word?: string,
		unreadable?: NumberUnreadable,
	): void {
		if (!this.#decisions.has(number)) {
			this.#decisions.set(number, {
				reason,
				...(field === undefined ? {} : { field }),
				...(word === undefined ? {} : { word }),
			})
			if (unreadable !== undefined) this.#extraUnreadable.set(number, unreadable)
		}
	}

	#finish(numbers: readonly ReadNumber[]): EntityCompilation {
		const unclaimedNumbers = numbers.filter(
			(number) =>
				!this.#claimed.has(number) &&
				(number.reference === undefined ||
					number.unreadable !== undefined ||
					number.value === undefined ||
					this.#declaredReferences.has(number.reference.toLowerCase())),
		)
		const retained = unclaimedNumbers.slice(0, NUMBER_REFUSAL_LIMIT)
		const omitted = Math.max(0, unclaimedNumbers.length - NUMBER_REFUSAL_LIMIT)
		const items: NumberRefusal[] = []
		for (const number of retained) {
			const fallbackReason = this.#supersededReasons.get(number) ?? 'unanchored'
			this.#refuse(number, fallbackReason)
			const decision = this.#decisions.get(number)
			if (decision === undefined) continue
			const unreadableDetail = this.#extraUnreadable.get(number) ?? number.unreadable
			items.push({
				text: preview(number.raw),
				start: number.start,
				end: number.end,
				reason: decision.reason,
				...(decision.reason === 'unreadable' && unreadableDetail !== undefined
					? { unreadable: unreadableDetail }
					: {}),
				...(decision.word === undefined ? {} : { word: preview(decision.word) }),
				...(decision.field === undefined ? {} : { field: decision.field }),
			})
		}
		return {
			entities: [...this.#entities],
			...(items.length === 0 ? {} : { refusals: { items, omitted } }),
		}
	}

	// Hands out `size` entries of each buffer: views of the grown shared scratch for its owner, else fresh ones.
	static #borrow(
		owned: boolean,
		size: number,
	): { badPrefix: Int32Array; articlePrefix: Int32Array; nextNonSpace: Int32Array } {
		if (!owned) {
			return {
				badPrefix: new Int32Array(size),
				articlePrefix: new Int32Array(size),
				nextNonSpace: new Int32Array(size),
			}
		}
		EntityCompiler.#badPrefixScratch = EntityCompiler.#grow(EntityCompiler.#badPrefixScratch, size)
		EntityCompiler.#articlePrefixScratch = EntityCompiler.#grow(
			EntityCompiler.#articlePrefixScratch,
			size,
		)
		EntityCompiler.#nextNonSpaceScratch = EntityCompiler.#grow(
			EntityCompiler.#nextNonSpaceScratch,
			size,
		)
		return {
			badPrefix: EntityCompiler.#badPrefixScratch.subarray(0, size),
			articlePrefix: EntityCompiler.#articlePrefixScratch.subarray(0, size),
			nextNonSpace: EntityCompiler.#nextNonSpaceScratch.subarray(0, size),
		}
	}

	// Returns the buffer when it holds `size` entries, else a larger zeroed one; contents are never trusted.
	static #grow(buffer: Int32Array, size: number): Int32Array {
		return buffer.length >= size ? buffer : new Int32Array(size)
	}

	// Space test by UTF-16 unit: ASCII by code, every other unit by the `\s` class.
	static #isWhitespaceAt(text: string, pos: number, code: number): boolean {
		if (code === 32 || code === 9 || code === 10 || code === 13 || code === 11 || code === 12) {
			return true
		}
		if (code < 128) return false
		return EntityCompiler.#NON_ASCII_SPACE_RE.test(text.charAt(pos))
	}

	// Empties every per-call collection and cursor, so a call never reads an earlier call's state.
	#reset(): void {
		this.#boundary = Infinity
		this.#owner = undefined
		this.#badPrefix = new Int32Array(0)
		this.#articlePrefix = new Int32Array(0)
		this.#nextNonSpace = new Int32Array(0)
		this.#numberStarts = new Set()
		this.#heads = /^$/iu
		this.#tailWindow = 80
		this.#declaredReferences = new Set()
		this.#followingWords = new Map()
		this.#probes.clear()
		this.#entities.length = 0
		this.#claimed.clear()
		this.#superseded.clear()
		this.#supersededUnmeasured.clear()
		this.#supersededReasons.clear()
		this.#decisions.clear()
		this.#extraUnreadable.clear()
		this.#boundShapes.clear()
	}

	// === Wave 3C discrete value extraction, bounded repair islands, measurement & bounds

	#followingRefusal(
		effectiveEnd: number,
		text: string,
		nextNonSpace: Int32Array,
		numberStarts: ReadonlySet<number>,
		heads: RegExp,
		tailWindow: number,
		allowBoundTrail = false,
	): string | undefined {
		const textLength = text.length
		const basePos = nextNonSpace[effectiveEnd] ?? textLength
		const rawTail = text.slice(basePos, Math.min(textLength, basePos + 40))
		const boundTrail = allowBoundTrail
			? /^(?:,?\s*(?:or\s+more|and\s+up|or\s+less|or\s+fewer|at\s+least|at\s+most|minimum|min|maximum|max|tops)\b)/i.exec(
					rawTail,
				)
			: null
		const scanFrom = boundTrail === null ? effectiveEnd : basePos + boundTrail[0].length
		const firstNonSpace = nextNonSpace[scanFrom] ?? textLength
		const tailEnd = Math.min(textLength, firstNonSpace + tailWindow)
		const tail = text.slice(scanFrom, tailEnd)
		const adjacent = numberStarts.has(firstNonSpace)
		const following = (adjacent ? /^\s*(\S+)/ : /^\s*([.,!?;)\]]|\S+)/).exec(tail)
		const word = following?.[1]
		if (word === undefined || (!adjacent && /^[.!?;)\]]+(?=\s|$)/.test(tail))) return undefined
		const comma = /^\s*,\s*/.exec(tail)
		if (!adjacent && comma !== null && !numberStarts.has(scanFrom + comma[0].length))
			return undefined
		if (this.#bulletStartsAnchor(tail, heads)) return undefined
		const linkWord = /^(?:is|are|of|at|to|a|an|the|and|with)(?=\s|$)/i.exec(
			text.slice(firstNonSpace, Math.min(textLength, firstNonSpace + 8)),
		)
		if (linkWord !== null) {
			const afterFirstWord = nextNonSpace[firstNonSpace + linkWord[0].length] ?? textLength
			const artMatch = /^(?:a|an|the)(?=\s|$)/i.exec(
				text.slice(afterFirstWord, Math.min(textLength, afterFirstWord + 8)),
			)
			const afterLinkNonSpace =
				artMatch === null
					? afterFirstWord
					: (nextNonSpace[afterFirstWord + artMatch[0].length] ?? textLength)
			const afterLink = text.slice(
				afterLinkNonSpace,
				Math.min(textLength, afterLinkNonSpace + tailWindow),
			)
			if (this.#bulletStartsAnchor(afterLink, heads)) return undefined
		}
		return word
	}

	#getPlan(mappings: readonly EntityRule[]) {
		const cached = EntityCompiler.#mappingPlans.get(mappings)
		if (cached !== undefined) return cached
		const valueMappings = mappings.filter(
			(mapping) => mapping.values !== undefined && mapping.values.length > 0,
		)
		const valuePlans = valueMappings.map((mapping) => {
			const entries = mapping.values ?? []
			const exactBoolean =
				entries.length === 2 &&
				entries.some((entry) => entry.value === true) &&
				entries.some((entry) => entry.value === false)
			const sortedAliases = entries
				.flatMap((entry) =>
					entry.aliases.map((alias) => ({
						entry,
						alias: alias.trim(),
						words: tokenize(alias),
					})),
				)
				.filter((item) => item.alias !== '')
				.sort(
					(left, right) =>
						right.alias.length - left.alias.length || right.words.length - left.words.length,
				)
				.map((item) => ({
					...item,
					pattern: new RegExp(
						`(?<![\\p{L}\\p{N}])${escapeRegExp(item.alias).replace(/\s+/g, '[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`,
						'giu',
					),
				}))
			const anchorPatterns = [mapping.entity, ...mapping.aliases]
				.map((phrase) => phrase.trim())
				.filter((phrase) => phrase !== '')
				.map(
					(phrase) =>
						new RegExp(
							`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase).replace(/\s+/g, '[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`,
							'iu',
						),
				)
			return { mapping, exactBoolean, sortedAliases, anchorPatterns }
		})
		const numericMappings = mappings.filter((mapping) => mapping.values === undefined)
		const numericMatchers = numericMappings.map((mapping) => {
			const entityToken = mapping.entity.toLowerCase()
			const matchers = [mapping.entity, ...mapping.aliases]
				.map((token) => ({ token, words: tokenize(token) }))
				.filter((entry) => entry.words.length > 0)
				.map((entry) => ({
					words: entry.words,
					includesDot: entry.token.includes('.'),
					hasAnd: entry.words.includes('and'),
					isExact: entry.token.toLowerCase() === entityToken,
					pattern: new RegExp(
						`(?<![\\p{L}\\p{N}])${entry.words.map((word) => escapeRegExp(word)).join("[^\\p{L}\\p{N}./%$\\p{Sc}'-]+")}(?![\\p{L}\\p{N}])`,
						'giu',
					),
				}))
			return { mapping, entityToken, matchers }
		})
		const anchorParts = mappings.flatMap((mapping) =>
			[mapping.entity, ...mapping.aliases]
				.map((anchor) => tokenize(anchor))
				.filter((anchor) => anchor.length > 0),
		)
		const maxAnchorLength = Math.max(
			32,
			...mappings.flatMap((mapping) =>
				[mapping.entity, ...mapping.aliases].map((anchor) => anchor.length + 16),
			),
		)
		const heads = new RegExp(
			`^\\s*(?:${anchorParts
				.map((anchor) =>
					anchor.map((word) => escapeRegExp(word)).join("[^\\p{L}\\p{N}./%$\\p{Sc}'-]+"),
				)
				.join('|')})[.,!?;:]*\\s*(?=\\s|$|\\)|\\])`,
			'iu',
		)
		const declaredReferences = collectReferences(mappings)
		const plan = {
			valuePlans,
			numericMappings,
			numericMatchers,
			hasMeasured: numericMappings.some((mapping) => mapping.measure !== undefined),
			heads,
			tailWindow: maxAnchorLength + 48,
			declaredReferences,
		}
		if (matchesFrozenTree(mappings)) EntityCompiler.#mappingPlans.set(mappings, plan)
		return plan
	}

	#outerSpan(text: string, span: TextSpan, includeColon = false): TextSpan {
		for (const mark of EntityCompiler.#WRAPPERS) {
			const len = mark.length
			if (span.start < len || text.slice(span.start - len, span.start) !== mark) continue
			if (text.slice(span.end, span.end + len) === mark) {
				return { start: span.start - len, end: span.end + len }
			}
			if (
				includeColon &&
				text[span.end] === ':' &&
				text.slice(span.end + 1, span.end + 1 + len) === mark
			) {
				return { start: span.start - len, end: span.end + 1 + len }
			}
		}
		return span
	}

	#bulletStartsAnchor(tail: string, heads: RegExp): boolean {
		const bullet = /^\s*[-*•]\s+([\s\S]*)$/.exec(tail)
		const candidate = (bullet?.[1] ?? tail).trimStart()
		if (heads.test(candidate)) return true
		const bare = candidate.replace(EntityCompiler.#LEADING_NEGATION_RE, '').trimStart()
		if (bare !== candidate && heads.test(bare)) return true
		for (const mark of EntityCompiler.#WRAPPERS) {
			for (const probe of [candidate, bare]) {
				if (!probe.startsWith(mark)) continue
				const inner = probe.slice(mark.length)
				const closeAt = inner.indexOf(mark)
				if (closeAt <= 0) continue
				const unwrapped = `${inner.slice(0, closeAt)}${inner.slice(closeAt + mark.length)}`
				if (heads.test(unwrapped)) return true
				const stripped = unwrapped.replace(EntityCompiler.#LEADING_NEGATION_RE, '').trimStart()
				if (stripped !== unwrapped && heads.test(stripped)) return true
			}
		}
		return false
	}

	#markUnmeasuredRevisions(
		located: readonly EntityAnchor[],
		lookup: AnchorLookup,
		numbers: readonly ReadNumber[],
		text: string,
		hesitantCorrection: boolean,
	): void {
		if (hesitantCorrection || EntityCompiler.#HESITANT_REVISION_BLOCK_RE.test(text)) return
		const grouped = new Map<string, EntityAnchor[]>()
		for (const match of located) {
			if (match.mapping.measure !== undefined || match.anchors.length < 2) continue
			const fieldKey = formatField(match.mapping.field)
			const bucket = grouped.get(fieldKey)
			if (bucket === undefined) grouped.set(fieldKey, [match])
			else bucket.push(match)
		}
		for (const group of grouped.values()) {
			const pastEntries: Array<{
				readonly number: ReadNumber
				readonly field: FieldPath
				readonly clause: TextSpan
			}> = []
			const settledEntries: Array<{
				readonly number: ReadNumber
				readonly clause: TextSpan
			}> = []
			const neutralValues = new Set<number | undefined>()
			for (const match of group) {
				for (const anchor of match.anchors) {
					const probe = this.#probe(lookup, anchor, match.mapping)
					if (probe.negated || probe.candidates.length !== 1) continue
					const candidateIndex = probe.candidates[0]?.index
					const candidate = candidateIndex === undefined ? undefined : numbers[candidateIndex]
					if (
						candidate === undefined ||
						candidate.value === undefined ||
						candidate.unreadable !== undefined
					) {
						continue
					}
					const clauseText = text.slice(probe.clause.start, probe.clause.end)
					const isPast = EntityCompiler.#PAST_ESTIMATE_RE.test(clauseText)
					const isSettled = EntityCompiler.#SETTLED_REVISION_RE.test(clauseText)
					if (isPast && !isSettled) {
						pastEntries.push({
							number: candidate,
							field: match.mapping.field,
							clause: probe.clause,
						})
					} else if (isSettled && !isPast) {
						settledEntries.push({ number: candidate, clause: probe.clause })
					} else if (!isPast && !isSettled) {
						neutralValues.add(candidate.value)
					}
				}
			}
			if (pastEntries.length === 0 || settledEntries.length === 0) continue
			const lastSettled = settledEntries.reduce((latest, entry) =>
				entry.number.start > latest.number.start ? entry : latest,
			)
			const settledValues = new Set(settledEntries.map((entry) => entry.number.value))
			if (settledValues.size !== 1) continue
			if ([...neutralValues].some((value) => value !== lastSettled.number.value)) continue
			for (const past of pastEntries) {
				const hasLaterSettled = settledEntries.some(
					(settled) =>
						settled.clause.start >= past.clause.end && settled.number.start > past.number.end,
				)
				if (!hasLaterSettled) continue
				this.#supersededUnmeasured.add(past.number)
				this.#supersededReasons.set(past.number, 'correction')
				this.#refuse(past.number, 'correction', past.field)
			}
		}
	}

	#compileValues(
		valuePlans: ReadonlyArray<{
			readonly mapping: EntityRule
			readonly exactBoolean: boolean
			readonly sortedAliases: ReadonlyArray<{
				readonly entry: NonNullable<EntityRule['values']>[number]
				readonly alias: string
				readonly words: readonly string[]
				readonly pattern: RegExp
			}>
			readonly anchorPatterns: readonly RegExp[]
		}>,
		text: string,
		shape: ContractShape,
		numbers: readonly ReadNumber[],
	): void {
		const clauseMatches = [...text.matchAll(/[^.!?\n;]+/gu)]
		for (const plan of valuePlans) {
			const { mapping, exactBoolean, sortedAliases, anchorPatterns } = plan
			const matchedHits: Array<{
				readonly value: string | number | boolean
				readonly span: TextSpan
			}> = []
			for (const clauseMatch of clauseMatches) {
				const clauseStart = clauseMatch.index
				const rawClause = clauseMatch[0]
				const trailingChar = text.charAt(clauseStart + rawClause.length)
				if (trailingChar === '?') continue
				const interrogative =
					/^\s*(?:do|does|did|is|are|was|were|can|could|will|would|should|has|have|had|whether|if)\b/iu.test(
						rawClause,
					)
				const colonPos = rawClause.indexOf(':')
				const minRelStart = interrogative ? (colonPos >= 0 ? colonPos + 1 : rawClause.length) : 0
				if (minRelStart >= rawClause.length) continue
				const clauseBody = rawClause.slice(minRelStart)
				const splitMatches = [
					...clauseBody.matchAll(/[,\n]|\b(?:and|but|while|though|although)\b/gi),
				]
				const subStarts = [
					minRelStart,
					...splitMatches.map((m) => minRelStart + m.index + m[0].length),
				]
				const subEnds = [...splitMatches.map((m) => minRelStart + m.index), rawClause.length]
				const subclauses = subStarts.map((start, idx) => {
					const end = subEnds[idx] ?? rawClause.length
					const subText = rawClause.slice(start, end)
					return {
						start,
						end,
						hasAnchor: anchorPatterns.some((pattern) => pattern.test(subText)),
					}
				})
				const takenMask = new Uint8Array(rawClause.length)
				for (const item of sortedAliases) {
					for (const hit of rawClause.matchAll(item.pattern)) {
						const relStart = hit.index
						const relEnd = relStart + hit[0].length
						if (relStart < minRelStart) continue
						if (takenMask.subarray(relStart, relEnd).some((mark) => mark === 1)) continue
						const subIdx = findSpanOffset(subclauses, relStart + 1, 'end')
						const sub = subclauses[subIdx] ?? {
							start: minRelStart,
							end: rawClause.length,
							hasAnchor: false,
						}
						const lowerAlias = item.alias.toLowerCase()
						const genericBool =
							lowerAlias === 'yes' ||
							lowerAlias === 'no' ||
							lowerAlias === 'true' ||
							lowerAlias === 'false'
						if (genericBool && valuePlans.length > 1 && !sub.hasAnchor) {
							continue
						}
						const lookbackStart = Math.max(sub.start, relStart - 64)
						const localPrefix = rawClause.slice(lookbackStart, relStart)
						const lastThree = localPrefix.trim().split(/\s+/).slice(-3).join(' ')
						const negated = EntityCompiler.#VALUE_NEGATION_RE.test(lastThree)
						takenMask.fill(1, relStart, relEnd)
						const absStart = clauseStart + relStart
						const absEnd = clauseStart + relEnd
						const firstNum = findSpanOffset(numbers, absStart + 1, 'end')
						for (let ni = firstNum; ni < numbers.length; ni += 1) {
							const num = numbers[ni]
							if (num === undefined || num.start >= absEnd) break
							if (num.end > absStart) this.#claimed.add(num)
						}
						if (negated && !exactBoolean) continue
						const resolvedValue =
							negated && exactBoolean && typeof item.entry.value === 'boolean'
								? !item.entry.value
								: item.entry.value
						matchedHits.push({
							value: resolvedValue,
							span: { start: absStart, end: absEnd },
						})
					}
				}
			}
			if (matchedHits.length === 0) continue
			const uniqueValues = [...new Set(matchedHits.map((hit) => hit.value))]
			if (uniqueValues.length !== 1) continue
			const chosen = matchedHits.at(-1)
			const uniqueValue = uniqueValues[0]
			if (chosen === undefined || uniqueValue === undefined) continue
			this.#entities.push({
				name: mapping.entity,
				value: matchesArrayField(shape, mapping.field) ? [uniqueValue] : uniqueValue,
				provenance: { category: 'extracted', detail: 'value' },
				confidence: CONFIDENCE_ALIAS,
				span: chosen.span,
			})
		}
	}

	#markMeasuredIslands(
		numbers: readonly ReadNumber[],
		mappings: readonly EntityRule[],
		text: string,
		nextNonSpace: Int32Array,
		unbound: Set<ReadNumber>,
		hesitantCorrection: boolean,
	): {
		readonly unitWords: ReadonlyMap<ReadNumber, { readonly word: string; readonly end: number }>
		readonly absorbedEnd: ReadonlyMap<ReadNumber, number>
	} {
		const unitWords = new Map<ReadNumber, { readonly word: string; readonly end: number }>()
		const absorbedEnd = new Map<ReadNumber, number>()
		const matchedUnit = new Map<ReadNumber, QuantityUnit>()
		const measuredMappings = mappings.filter((mapping) => mapping.measure !== undefined)
		const textLength = text.length
		for (const number of numbers) {
			const baseEnd = this.#outerSpan(text, number).end
			const firstPos = nextNonSpace[baseEnd] ?? textLength
			const after = /^(°[cfk]\b|[a-z\p{L}]+\.?)/iu.exec(
				text.slice(firstPos, Math.min(textLength, firstPos + 32)),
			)
			if (after?.[1] === undefined) continue
			const rawWord = after[1]
			const normalizedWord = rawWord.toLowerCase() === 'in.' ? 'in.' : rawWord.replace(/\.+$/u, '')
			const wordEnd =
				rawWord.toLowerCase() === 'in.'
					? firstPos + rawWord.length
					: firstPos + normalizedWord.length
			unitWords.set(number, { word: normalizedWord, end: wordEnd })
			const hitUnit = measuredMappings
				.map((mapping) => {
					const parsed = parseQuantityUnit(normalizedWord, mapping.measure)
					const target =
						mapping.measure !== undefined && Object.hasOwn(QUANTITY_UNITS, mapping.measure.unit)
							? QUANTITY_UNITS[mapping.measure.unit]
							: undefined
					return parsed !== undefined &&
						target !== undefined &&
						parsed.dimension === mapping.measure?.dimension &&
						parsed.base === target.base
						? parsed
						: undefined
				})
				.find((unit) => unit !== undefined)
			if (hitUnit !== undefined) {
				absorbedEnd.set(number, wordEnd)
				matchedUnit.set(number, hitUnit)
			}
		}

		if (!hesitantCorrection) {
			const breaks = [...text.matchAll(EntityCompiler.#CLAUSE_BREAK_RE)].map((found) => ({
				start: found.index,
				end: found.index + found[0].length,
			}))
			const sentenceLiveCount = new Map<number, number>()
			for (const number of numbers) {
				sentenceLiveCount.set(number.sentence, (sentenceLiveCount.get(number.sentence) ?? 0) + 1)
			}

			for (const cuePattern of EntityCompiler.#CORRECTION_CUE_PATTERNS) {
				for (const cueHit of text.matchAll(cuePattern)) {
					const brkIdx = findSpanOffset(breaks, cueHit.index, 'start')
					const cStart = brkIdx === 0 ? 0 : (breaks[brkIdx - 1]?.end ?? 0)
					const cEnd = brkIdx < breaks.length ? (breaks[brkIdx]?.start ?? textLength) : textLength
					const startIdx = findSpanOffset(numbers, cStart, 'start')
					for (let ni = startIdx; ni < numbers.length; ni += 1) {
						const number = numbers[ni]
						if (number === undefined || number.start > cEnd) break
						if (number.end <= cEnd) {
							if (!this.#superseded.has(number)) {
								sentenceLiveCount.set(
									number.sentence,
									Math.max(0, (sentenceLiveCount.get(number.sentence) ?? 0) - 1),
								)
							}
							this.#superseded.add(number)
							this.#supersededReasons.set(number, 'correction')
						}
					}
				}
			}

			for (const repPattern of EntityCompiler.#REPLACEMENT_CUE_PATTERNS) {
				for (const repHit of text.matchAll(repPattern)) {
					const repEnd = repHit.index + repHit[0].length
					const brkIdx = findSpanOffset(breaks, repEnd, 'start')
					const cEnd = brkIdx < breaks.length ? (breaks[brkIdx]?.start ?? textLength) : textLength
					const firstAfter = numbers[findSpanOffset(numbers, repEnd, 'start')]
					const supersededTarget =
						firstAfter !== undefined &&
						firstAfter.end <= cEnd &&
						/^(?:\s|\b(?:a|an|the)\b)*$/i.test(text.slice(repEnd, firstAfter.start))
							? firstAfter
							: undefined
					if (supersededTarget === undefined) continue
					const liveInSentence = sentenceLiveCount.get(supersededTarget.sentence) ?? 0
					const hasKeptPeer = liveInSentence > (this.#superseded.has(supersededTarget) ? 0 : 1)
					if (hasKeptPeer) {
						if (!this.#superseded.has(supersededTarget)) {
							sentenceLiveCount.set(supersededTarget.sentence, Math.max(0, liveInSentence - 1))
						}
						this.#superseded.add(supersededTarget)
						this.#supersededReasons.set(supersededTarget, 'correction')
					}
				}
			}

			for (const negPattern of EntityCompiler.#NEGATION_CUE_PATTERNS) {
				for (const negHit of text.matchAll(negPattern)) {
					const negEnd = negHit.index + negHit[0].length
					const brkIdx = findSpanOffset(breaks, negEnd, 'start')
					const cEnd = brkIdx < breaks.length ? (breaks[brkIdx]?.start ?? textLength) : textLength
					const firstAfter = numbers[findSpanOffset(numbers, negEnd, 'start')]
					const target =
						firstAfter !== undefined &&
						firstAfter.end <= cEnd &&
						/^(?:\s|=|:|\b(?:a|an|the|for|at|to)\b)*$/i.test(text.slice(negEnd, firstAfter.start))
							? firstAfter
							: undefined
					if (target === undefined) continue
					const liveInSentence = sentenceLiveCount.get(target.sentence) ?? 0
					const hasSibling = liveInSentence > (this.#superseded.has(target) ? 0 : 1)
					if (hasSibling) {
						if (!this.#superseded.has(target)) {
							sentenceLiveCount.set(target.sentence, Math.max(0, liveInSentence - 1))
						}
						this.#superseded.add(target)
						this.#supersededReasons.set(target, 'negation')
					}
				}
			}
		}

		// Mark unbound numbers with absorbed measured units clean when neighbor rules or compatible compound followers admit `unitEnd`.
		for (let ni = 0; ni < numbers.length; ni += 1) {
			const number = numbers[ni]
			if (number === undefined) continue
			const endAt = absorbedEnd.get(number)
			if (endAt === undefined) continue
			if (!unbound.has(number)) {
				const afterUnit = text.slice(endAt, Math.min(textLength, endAt + 32))
				const rateMatch =
					/^\s*(?:(per)\s+[\p{L}]+|(a|an)\s+(?:second|sec|minute|min|hour|hr|day|week|wk|month|mo|year|yr|person|guest|night|mile|km|kilometer|meter|lb|pound|kg|liter|gallon)\b|(\/)\s*[\p{L}]+)/iu.exec(
						afterUnit,
					)
				const rateWord = rateMatch?.[1] ?? rateMatch?.[2] ?? rateMatch?.[3]
				if (rateWord !== undefined) {
					unbound.add(number)
					this.#followingWords.set(number, rateWord)
				}
				continue
			}
			const refusalAfter = this.#followingRefusal(
				endAt,
				text,
				this.#nextNonSpace,
				this.#numberStarts,
				this.#heads,
				this.#tailWindow,
			)
			if (refusalAfter === undefined) {
				unbound.delete(number)
				this.#followingWords.delete(number)
				continue
			}
			const nextNum = numbers[ni + 1]
			const curUnit = matchedUnit.get(number)
			const nextUnit = nextNum === undefined ? undefined : matchedUnit.get(nextNum)
			const joinText =
				nextNum === undefined ||
				curUnit === undefined ||
				nextUnit === undefined ||
				nextNum.sentence !== number.sentence
					? undefined
					: text.slice(endAt, nextNum.start).trim().toLowerCase().replace(/\s+/g, ' ')
			const hedgedJoiner =
				joinText !== undefined && nextNum?.hedged === true
					? /^(?:and|, and|plus|\+|&)\s+(?:about|around|roughly|nearly|almost|approximately)$/i.test(
							joinText,
						)
					: false
			if (
				joinText !== undefined &&
				curUnit !== undefined &&
				nextUnit !== undefined &&
				(joinText === '' || QUANTITY_JOINERS.includes(joinText) || hedgedJoiner) &&
				curUnit.dimension === nextUnit.dimension
			) {
				unbound.delete(number)
				this.#followingWords.delete(number)
				continue
			}
			unbound.add(number)
			this.#followingWords.set(number, refusalAfter)
		}

		return { unitWords, absorbedEnd }
	}

	#trailingUnit(
		text: string,
		number: TextSpan,
	): { readonly word: string; readonly end: number } | undefined {
		const slice = text.slice(number.end, Math.min(text.length, number.end + 40))
		const match = /^\s*(°[cfk]\b|[a-z\p{L}]+\.?)/iu.exec(slice)
		if (match?.[1] === undefined) return undefined
		const rawWord = match[1]
		const offset = match[0].length - rawWord.length
		const normalized = rawWord.toLowerCase() === 'in.' ? 'in.' : rawWord.replace(/\.+$/u, '')
		if (normalized === '') return undefined
		const end =
			rawWord.toLowerCase() === 'in.'
				? number.end + offset + rawWord.length
				: number.end + offset + normalized.length
		return { word: normalized, end }
	}

	#absorbedUnitEnd(
		text: string,
		baseEnd: number,
		anchorStart: number,
		measure: EntityMeasure,
	): number | undefined {
		const unit = this.#trailingUnit(text, { start: 0, end: baseEnd })
		if (unit === undefined || anchorStart < unit.end) return undefined
		const parsed = parseQuantityUnit(unit.word, measure)
		const target = Object.hasOwn(QUANTITY_UNITS, measure.unit)
			? QUANTITY_UNITS[measure.unit]
			: undefined
		if (
			parsed === undefined ||
			target === undefined ||
			parsed.dimension !== measure.dimension ||
			parsed.base !== target.base
		) {
			return undefined
		}
		return unit.end
	}

	#isBoundLeadGap(slice: string): boolean {
		const normalized = slice.trim().toLowerCase().replace(/\s+/g, ' ')
		if (normalized === '') return false
		const leadList = [
			...BOUND_CUES.above,
			...BOUND_CUES.below,
			...BOUND_CUES.from,
			...BOUND_CUES.to,
			...BOUND_CUES.between,
		]
		return leadList.some((cue) => {
			if (normalized === cue) return true
			return (
				normalized.endsWith(` ${cue}`) &&
				/^(?:is|are|of|at|to|=|:|\s)*$/i.test(normalized.slice(0, normalized.length - cue.length))
			)
		})
	}

	#measureVeto(
		number: ReadNumber,
		measure: EntityMeasure | undefined,
		text: string,
		measuredInfo?: {
			readonly unitWords: ReadonlyMap<ReadNumber, { readonly word: string; readonly end: number }>
		},
	): 'dimension' | undefined {
		if (measure === undefined) return undefined
		if (number.money === true && measure.unit !== 'usd') return 'dimension'
		if (number.unreadable === 'foreign currency') return 'dimension'
		if (number.percent === true && measure.dimension !== 'ratio') return 'dimension'
		const unitEntry = measuredInfo?.unitWords.get(number) ?? this.#trailingUnit(text, number)
		if (unitEntry === undefined) return undefined
		const lower = unitEntry.word.toLowerCase()
		if (
			/^(?:watts?|kilowatts?|kw|megawatts?|mw|sqft|acres?|hectares?|tons?|tonnes?|pints?|cups?|floz|kbps|mbps|gbps|kb|mb|gb|tb|hz|khz|mhz|ghz)$/i.test(
				lower,
			)
		) {
			return 'dimension'
		}
		const parsed = parseQuantityUnit(unitEntry.word, measure)
		const target = Object.hasOwn(QUANTITY_UNITS, measure.unit)
			? QUANTITY_UNITS[measure.unit]
			: undefined
		if (parsed === undefined) return undefined
		if (
			target === undefined ||
			parsed.dimension !== measure.dimension ||
			parsed.base !== target.base
		) {
			return 'dimension'
		}
		return undefined
	}

	#narrowMeasuredCandidates(
		candidates: ReadonlyArray<{ readonly index: number; readonly gap: number }>,
		match: EntityAnchor,
		allMatches: readonly EntityAnchor[],
		lookup: AnchorLookup,
		numbers: readonly ReadNumber[],
		text: string,
		measuredInfo?: {
			readonly unitWords: ReadonlyMap<ReadNumber, { readonly word: string; readonly end: number }>
		},
	): ReadonlyArray<{ readonly index: number; readonly gap: number }> {
		const clause = this.#probe(
			lookup,
			{ start: match.position, end: match.end },
			match.mapping,
		).clause
		const scored = candidates.map((candidate) => {
			const number = numbers[candidate.index]
			if (number === undefined) return { candidate, score: [0, 0, 0, -candidate.gap] as const }
			const claimedEarlierForward =
				number.end <= match.position &&
				allMatches.some(
					(other) =>
						other !== match &&
						other.mapping.measure !== undefined &&
						other.position >= clause.start &&
						other.end <= number.start &&
						this.#findDirectLinks(
							text,
							{ start: other.position, end: other.end },
							[number],
							clause,
							other.mapping,
						).length > 0,
				)
			const unitEntry = measuredInfo?.unitWords.get(number) ?? this.#trailingUnit(text, number)
			const parsed =
				unitEntry === undefined
					? undefined
					: parseQuantityUnit(unitEntry.word, match.mapping.measure)
			const dimMatch =
				parsed !== undefined ||
				(number.money === true && match.mapping.measure?.dimension === 'currency') ||
				(number.percent === true && match.mapping.measure?.dimension === 'ratio')
					? 1
					: 0
			const isUnitAnchor =
				unitEntry !== undefined && match.position >= number.end && match.end <= unitEntry.end
			const properOwner = isUnitAnchor ? 0 : 1
			const forwardOrder = number.start >= match.end ? 1 : claimedEarlierForward ? -1 : 0
			return {
				candidate,
				score: [dimMatch, properOwner, forwardOrder, -candidate.gap] as const,
			}
		})
		const sorted = [...scored].sort((left, right) => {
			for (let idx = 0; idx < left.score.length; idx += 1) {
				const diff = (right.score[idx] ?? 0) - (left.score[idx] ?? 0)
				if (diff !== 0) return diff
			}
			return 0
		})
		const best = sorted[0]
		if (best === undefined) return candidates
		return sorted
			.filter((entry) => entry.score.every((val, idx) => val === best.score[idx]))
			.map((entry) => entry.candidate)
	}

	#pairScore(
		number: ReadNumber,
		rival: { readonly match: EntityAnchor; readonly gap: number },
		text: string,
		measuredInfo?: {
			readonly unitWords: ReadonlyMap<ReadNumber, { readonly word: string; readonly end: number }>
		},
	): readonly [number, number, number, number] {
		const measure = rival.match.mapping.measure
		const unitEntry = measuredInfo?.unitWords.get(number) ?? this.#trailingUnit(text, number)
		const parsed = unitEntry === undefined ? undefined : parseQuantityUnit(unitEntry.word, measure)
		const dimMatch =
			measure !== undefined &&
			((parsed !== undefined && parsed.dimension === measure.dimension) ||
				(number.money === true && measure.unit === 'usd') ||
				(number.percent === true && measure.dimension === 'ratio'))
				? 1
				: 0
		const isUnitToken =
			unitEntry !== undefined &&
			rival.match.position >= number.end &&
			rival.match.end <= unitEntry.end
		const properOwner = isUnitToken ? 0 : 1
		const forwardOrder = number.start >= rival.match.end ? 1 : 0
		return [dimMatch, properOwner, forwardOrder, -rival.gap]
	}

	#leadingBoundWord(number: ReadNumber, text: string): string | undefined {
		const prefix = text.slice(Math.max(0, number.start - 32), number.start).toLowerCase()
		const found =
			/\b(more than|greater than|less than|fewer than|no less than|not less than|no more than|not more than|not exceeding|at least|at most|up to|minimum|min|maximum|max|over|above|under|below|exceeding)\s*$/i.exec(
				prefix,
			)
		return found?.[1]
	}

	#trailingBoundWord(
		number: ReadNumber,
		text: string,
		fromPos: number = number.end,
	): string | undefined {
		const suffix = text.slice(fromPos, Math.min(text.length, fromPos + 32))
		const found =
			/^\s*,?\s*(or more|and up|or less|or fewer|at least|at most|minimum|min|maximum|max|tops)\b/i.exec(
				suffix,
			)
		return found?.[1]
	}

	#resolveBoundEntity(
		number: ReadNumber,
		numbers: readonly ReadNumber[],
		claimIndex: number,
		mapping: EntityRule,
		text: string,
	): { readonly bound: QuantityBound; readonly span: TextSpan } | undefined {
		const bound = number.bound
		if (bound === undefined) return undefined
		const upperNumber = bound.relation === 'between' ? numbers[claimIndex + 1] : undefined
		const spanEndNum = upperNumber ?? number
		const unitEntry = this.#trailingUnit(text, spanEndNum)
		const measure = mapping.measure
		if (measure !== undefined) {
			const lowerVeto = this.#measureVeto(number, measure, text)
			if (lowerVeto !== undefined) {
				this.#refuse(number, lowerVeto, mapping.field)
				return undefined
			}
			if (upperNumber !== undefined) {
				if (upperNumber.unreadable === 'foreign currency') {
					this.#refuse(number, 'dimension', mapping.field)
					return undefined
				}
				if (upperNumber.unreadable !== undefined && upperNumber.unreadable !== 'range') {
					this.#refuse(number, 'unreadable', mapping.field)
					return undefined
				}
				const upperVeto = this.#measureVeto(upperNumber, measure, text)
				if (upperVeto !== undefined) {
					this.#refuse(number, upperVeto, mapping.field)
					return undefined
				}
			}
			const parsed =
				unitEntry === undefined ? undefined : parseQuantityUnit(unitEntry.word, measure)
			const target = Object.hasOwn(QUANTITY_UNITS, measure.unit)
				? QUANTITY_UNITS[measure.unit]
				: undefined
			if (
				parsed !== undefined &&
				(target === undefined ||
					parsed.dimension !== measure.dimension ||
					parsed.base !== target.base)
			) {
				this.#refuse(number, 'dimension', mapping.field)
				return undefined
			}
			const sourceUnit =
				parsed !== undefined ? parsed.unit : number.percent === true ? 'percent' : measure.unit
			const convMin =
				bound.minimum === undefined
					? undefined
					: computeQuantityValue(bound.minimum, sourceUnit, measure.unit)
			const convMax =
				bound.maximum === undefined
					? undefined
					: computeQuantityValue(bound.maximum, sourceUnit, measure.unit)
			if (convMin?.unreadable !== undefined || convMax?.unreadable !== undefined) {
				this.#refuse(
					number,
					'unreadable',
					mapping.field,
					undefined,
					convMin?.unreadable ?? convMax?.unreadable,
				)
				return undefined
			}
			const converted: QuantityBound = {
				relation: bound.relation,
				...(convMin?.value === undefined ? {} : { minimum: convMin.value }),
				...(convMax?.value === undefined ? {} : { maximum: convMax.value }),
			}
			const endPos =
				parsed !== undefined && unitEntry !== undefined ? unitEntry.end : spanEndNum.end
			const tailWord = this.#followingRefusal(
				endPos,
				text,
				this.#nextNonSpace,
				this.#numberStarts,
				this.#heads,
				this.#tailWindow,
				true,
			)
			if (tailWord !== undefined) {
				this.#refuse(number, 'after', mapping.field, tailWord)
				return undefined
			}
			return { bound: converted, span: { start: number.start, end: endPos } }
		}
		const tailWord = this.#followingRefusal(
			spanEndNum.end,
			text,
			this.#nextNonSpace,
			this.#numberStarts,
			this.#heads,
			this.#tailWindow,
			true,
		)
		if (tailWord !== undefined) {
			this.#refuse(number, 'after', mapping.field, tailWord)
			return undefined
		}
		return {
			bound,
			span: {
				start: number.start,
				end: spanEndNum.end,
			},
		}
	}

	#resolveMeasuredEntity(
		number: ReadNumber,
		claimIndex: number,
		numbers: readonly ReadNumber[],
		mapping: EntityRule,
		matches: readonly EntityAnchor[],
		text: string,
		shape: ContractShape,
		nextNonSpace: Int32Array,
		measuredInfo?: {
			readonly unitWords: ReadonlyMap<ReadNumber, { readonly word: string; readonly end: number }>
		},
	):
		| {
				readonly admitted: true
				readonly value: unknown
				readonly span: TextSpan
				readonly extraClaimed: readonly ReadNumber[]
		  }
		| { readonly admitted: false } {
		const measure = mapping.measure
		if (measure === undefined || number.value === undefined) return { admitted: false }
		const unitEntry = measuredInfo?.unitWords.get(number) ?? this.#trailingUnit(text, number)
		const parsed = unitEntry === undefined ? undefined : parseQuantityUnit(unitEntry.word, measure)

		// Count fields already passed `parts` gating before neighbor checks.
		if (measure.dimension === 'count') {
			const scalarVal = matchesArrayField(shape, mapping.field) ? [number.value] : number.value
			return {
				admitted: true,
				value: scalarVal,
				span: {
					start: number.start,
					end: parsed !== undefined && unitEntry !== undefined ? unitEntry.end : number.end,
				},
				extraClaimed: [],
			}
		}

		// Linear physical compound scan (`duration`, `length`, `mass`, `volume`).
		const targetUnit = Object.hasOwn(QUANTITY_UNITS, measure.unit)
			? QUANTITY_UNITS[measure.unit]
			: undefined
		if (
			(measure.dimension === 'duration' ||
				measure.dimension === 'length' ||
				measure.dimension === 'mass' ||
				measure.dimension === 'volume') &&
			parsed !== undefined &&
			unitEntry !== undefined &&
			targetUnit !== undefined
		) {
			const otherAnchorWords = new Set(
				matches
					.filter((other) => other.mapping !== mapping)
					.flatMap((other) => [other.mapping.entity, ...other.mapping.aliases])
					.map((word) => word.trim().toLowerCase()),
			)
			const parts: Array<{
				readonly number: ReadNumber
				readonly unit: NonNullable<ReturnType<typeof parseQuantityUnit>>
				readonly end: number
			}> = [{ number, unit: parsed, end: unitEntry.end }]

			// Walk backward across preceding un-anchored descending joiners, for example "5 hours and 30 minutes of training".
			for (let walkIdx = claimIndex - 1; walkIdx >= 0; walkIdx -= 1) {
				const prevNum = numbers[walkIdx]
				const headPart = parts[0]
				if (
					prevNum === undefined ||
					headPart === undefined ||
					prevNum.value === undefined ||
					prevNum.unreadable !== undefined ||
					this.#claimed.has(prevNum) ||
					this.#superseded.has(prevNum) ||
					prevNum.sentence !== number.sentence
				) {
					break
				}
				const prevUnitEntry =
					measuredInfo?.unitWords.get(prevNum) ?? this.#trailingUnit(text, prevNum)
				if (prevUnitEntry === undefined || prevUnitEntry.end > headPart.number.start) break
				if (otherAnchorWords.has(prevUnitEntry.word.toLowerCase())) break
				const joinSlice = text
					.slice(prevUnitEntry.end, headPart.number.start)
					.trim()
					.toLowerCase()
					.replace(/\s+/g, ' ')
				if (joinSlice !== '' && !QUANTITY_JOINERS.includes(joinSlice)) break
				const prevParsed = parseQuantityUnit(prevUnitEntry.word, measure)
				if (prevParsed === undefined || prevParsed.dimension !== measure.dimension) break
				if (prevNum.bound !== undefined || prevNum.hedged === true) {
					this.#refuse(prevNum, 'part', mapping.field)
					this.#refuse(number, 'part', mapping.field)
					return { admitted: false }
				}
				if (prevParsed.base !== targetUnit.base) {
					this.#refuse(prevNum, 'part', mapping.field)
					this.#refuse(number, 'part', mapping.field)
					return { admitted: false }
				}
				const prevScale = prevParsed.numerator * headPart.unit.denominator
				const curScale = headPart.unit.numerator * prevParsed.denominator
				if (prevScale <= curScale) {
					this.#refuse(prevNum, 'part', mapping.field)
					this.#refuse(number, 'part', mapping.field)
					return { admitted: false }
				}
				parts.unshift({ number: prevNum, unit: prevParsed, end: prevUnitEntry.end })
			}

			// Walk forward across trailing descending joiners, for example "training 5 hours and 30 minutes".
			for (let walkIdx = claimIndex + 1; walkIdx < numbers.length; walkIdx += 1) {
				const nextNum = numbers[walkIdx]
				const tailPart = parts[parts.length - 1]
				if (
					nextNum === undefined ||
					tailPart === undefined ||
					nextNum.value === undefined ||
					nextNum.unreadable !== undefined ||
					this.#claimed.has(nextNum) ||
					this.#superseded.has(nextNum) ||
					nextNum.sentence !== number.sentence
				) {
					break
				}
				const joinSlice = text
					.slice(tailPart.end, nextNum.start)
					.trim()
					.toLowerCase()
					.replace(/\s+/g, ' ')
				const hedgedJoinerMatch =
					nextNum.hedged === true
						? /^(and|, and|plus|\+|&)\s+(?:about|around|roughly|nearly|almost|approximately)$/i.exec(
								joinSlice,
							)
						: null
				if (
					joinSlice !== '' &&
					!QUANTITY_JOINERS.includes(joinSlice) &&
					hedgedJoinerMatch === null
				) {
					break
				}
				const nextUnitEntry =
					measuredInfo?.unitWords.get(nextNum) ?? this.#trailingUnit(text, nextNum)
				if (nextUnitEntry === undefined || otherAnchorWords.has(nextUnitEntry.word.toLowerCase())) {
					break
				}
				const nextParsed = parseQuantityUnit(nextUnitEntry.word, measure)
				if (nextParsed === undefined || nextParsed.dimension !== measure.dimension) break
				if (nextNum.bound !== undefined || nextNum.hedged === true) {
					for (const part of parts) this.#refuse(part.number, 'part', mapping.field)
					this.#refuse(nextNum, 'part', mapping.field)
					return { admitted: false }
				}
				if (nextParsed.base !== targetUnit.base) {
					for (const part of parts) this.#refuse(part.number, 'part', mapping.field)
					this.#refuse(nextNum, 'part', mapping.field)
					return { admitted: false }
				}
				const tailScale = tailPart.unit.numerator * nextParsed.denominator
				const nextScale = nextParsed.numerator * tailPart.unit.denominator
				if (tailScale <= nextScale) {
					for (const part of parts) this.#refuse(part.number, 'part', mapping.field)
					this.#refuse(nextNum, 'part', mapping.field)
					return { admitted: false }
				}
				parts.push({ number: nextNum, unit: nextParsed, end: nextUnitEntry.end })
			}

			if (parts.length > 1) {
				const sumParts: readonly QuantityPart[] = parts.map((part) => ({
					value: part.number.value ?? 0,
					unit: part.unit.unit,
				}))
				const summed = computeQuantitySum(sumParts, measure.unit)
				if (summed === undefined) {
					for (const part of parts) this.#refuse(part.number, 'dimension', mapping.field)
					return { admitted: false }
				}
				if (summed.unreadable !== undefined || summed.value === undefined) {
					for (const part of parts) {
						this.#refuse(part.number, 'unreadable', mapping.field, undefined, summed.unreadable)
					}
					return { admitted: false }
				}
				const lastPart = parts[parts.length - 1]
				const compoundTailRefusal =
					lastPart === undefined ? undefined : this.#followingWords.get(lastPart.number)
				if (compoundTailRefusal !== undefined) {
					for (const part of parts) {
						this.#refuse(part.number, 'after', mapping.field, compoundTailRefusal)
					}
					return { admitted: false }
				}
				const firstPart = parts[0]
				return {
					admitted: true,
					value: matchesArrayField(shape, mapping.field) ? [summed.value] : summed.value,
					span: {
						start: firstPart?.number.start ?? number.start,
						end: lastPart?.end ?? unitEntry.end,
					},
					extraClaimed: parts.map((part) => part.number).filter((item) => item !== number),
				}
			}
		}

		// Single-number conversion (`R3C-7`).
		const sourceUnit =
			parsed !== undefined ? parsed.unit : number.percent === true ? 'percent' : measure.unit
		const converted =
			sourceUnit === measure.unit && parsed?.offset === undefined
				? computeQuantityValue(number.value, measure.unit, measure.unit)
				: computeQuantityValue(number.value, sourceUnit, measure.unit)
		if (converted === undefined) {
			this.#refuse(number, 'dimension', mapping.field)
			return { admitted: false }
		}
		if (converted.unreadable !== undefined || converted.value === undefined) {
			this.#refuse(
				number,
				'unreadable',
				mapping.field,
				undefined,
				converted.unreadable ?? 'precision',
			)
			return { admitted: false }
		}
		const tailPos = nextNonSpace[number.end] ?? number.end
		const spanEnd =
			parsed !== undefined && unitEntry !== undefined && tailPos <= unitEntry.end
				? unitEntry.end
				: number.end
		return {
			admitted: true,
			value: matchesArrayField(shape, mapping.field) ? [converted.value] : converted.value,
			span: { start: number.start, end: spanEnd },
			extraClaimed: [],
		}
	}
}
