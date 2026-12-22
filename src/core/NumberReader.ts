import type {
	CardinalResult,
	NumberReaderInterface,
	NumberScanOptions,
	QuantityBound,
	QuantityDimension,
	ReaderMarks,
	ReaderTokenInterface,
	ReadNumber,
	WordNumberResult,
} from './types.js'
import { attempt, isSuccess } from '@orkestrel/contract'
import {
	BOUND_CUES,
	INTERPRET_TEXT_LIMIT,
	NUMBER_CANDIDATE_PATTERN,
	QUANTITY_ALIASES,
	READER_SCALES,
	READER_SHAPES,
	READER_WORDS,
} from './constants.js'
import { InterpretError } from './errors.js'
import { computeScaledDecimal, resolveNumberScanOptions } from './helpers.js'
import { parseQuantityUnit } from './parsers.js'
import { ReaderToken } from './ReaderToken.js'

/**
 * Reads every number in one text, exactly or not at all.
 *
 * @remarks
 * Every digit-holding nonspace run, less trailing sentence punctuation, must match a declared
 * numeric form whole: digits, comma groups, decimals, dollars, percent, or a declared suffix.
 * Other forms read as `unreadable: 'undeclared'`, with no value. Word numbers retain their exact
 * grammar; ranges, ambiguous grouping, and inexact arithmetic also read as unreadable.
 * Context can mark an admitted number `foreign`, such as a year or a phone number.
 * Unsupported words after a number are left for the compiler's neighbor admission check.
 * The words around a number add `hedged`, `suspect`, `changed`, and
 * `composite`. It never assigns a number to a field, because that is a recipe's question.
 * Spans index the text as given: every normalization replaces one character with one.
 * A fraction joins only a plain number; a scaled cardinal or literal with a fraction refuses.
 * Input beyond `INTERPRET_TEXT_LIMIT` UTF-16 units throws `InterpretError('TEXT_LIMIT')`.
 *
 * @example
 * ```ts
 * import { NumberReader } from '@orkestrel/interpret'
 *
 * const reader = new NumberReader()
 * reader.read('$75k at 6%').map((number) => number.value) // [75000, 6]
 * reader.read('drift -0.8 m', { units: ['m'], signed: true })[0]?.value // -0.8
 * ```
 */
export class NumberReader implements NumberReaderInterface {
	static readonly #EMPTY_SET: ReadonlySet<never> = new Set()
	static readonly #EMPTY_MAP: ReadonlyMap<string, never> = new Map<string, never>()
	static readonly #DEFAULTS = resolveNumberScanOptions()
	// Resolved settings of options no caller can change later, so a document's scans resolve once.
	static readonly #RESOLVED = new WeakMap<
		NumberScanOptions,
		ReturnType<typeof resolveNumberScanOptions>
	>()
	static readonly #UNITS: ReadonlyMap<string, number> = new Map(Object.entries(READER_SCALES.units))
	static readonly #TENS: ReadonlyMap<string, number> = new Map(Object.entries(READER_SCALES.tens))
	static readonly #WORD_SCALES: ReadonlyMap<string, number> = new Map(
		Object.entries(READER_SCALES.word),
	)
	static readonly #DIGIT_SCALES: ReadonlyMap<string, number> = new Map(
		Object.entries(READER_SCALES.digit),
	)
	// Every word `#readWordNumber` can open a number on.
	static readonly #OPENERS: ReadonlySet<string> = new Set([
		'once',
		'twice',
		'thrice',
		'half',
		'quarter',
		'hundred',
		'a',
		'an',
		...READER_WORDS.loose,
		...Object.keys(READER_SCALES.units),
		...Object.keys(READER_SCALES.tens),
	])
	static readonly #CURRENCY_RE = new RegExp(
		READER_SHAPES.currency.source,
		READER_SHAPES.currency.flags,
	)
	static readonly #DIGIT_RE = new RegExp(READER_SHAPES.digit.source, READER_SHAPES.digit.flags)
	static readonly #ABBREV_TAIL_RE = /\.\s*[^A-Z\s]/y
	static readonly #GROUPED_RE = /(?:[ \u202f]+\d{3})+(?=\s|[.,!?;]*(?:\s|$))/y
	static readonly #PERCENT_RE = /\s?%/y
	static readonly #PERCENT_PUNCT_RE = /[.,!?;:]+(?=\s|$|\)|\])/y
	static readonly #HYPHEN_UNIT_RE = /-([\p{L}]+)/uy
	static readonly #ATTACHED_UNIT_RE = /([^\d\s.,!?;()[\]:=/]+)/uy
	static readonly #LETTERS_RE = /[a-z]+/iy
	static readonly #UNICODE_RE = /[\u2018\u2019\u2010-\u2015\u2212\u00a0]/
	static readonly #QUOTES_RE = /[\u2018\u2019]/g
	static readonly #DASHES_RE = /[\u2010-\u2015\u2212]/g
	static readonly #NBSP_RE = /\u00a0/g
	static readonly #COMMAS_RE = /,/g
	static readonly #BRACKET_RE = /[([)\]]/
	static readonly #ROUND_LIST_RE = /^\(([1-9]\d{0,2})\)$/
	static readonly #SQUARE_LIST_RE = /^\[([1-9]\d{0,2})\]$/
	static readonly #LIST_RE = /^(\d{1,3})([.)])$/
	static readonly #WRAPPED_RE = /^(\*\*|\*|`)(.+?)\1([.,!?;)\]]*)$/
	static readonly #WRAPPER_RE = /[*`()[\]\s]/
	static readonly #SIGNED_FIELD_RE = /^([\p{L}][\p{L}_'-]*)([:=,])([+-]?(?:\d|\.\d)[^:=]*)$/u
	static readonly #FIELD_RE = /^([\p{L}][\p{L}_'-]*)([:=,])(\d[^:=]*|\.\d[^:=]*)$/u
	static readonly #DECLARED_RE =
		/^(?<sign>[+-])?(?<num>(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?<hyphen>-)?(?<suffix>[^\d\s.,!?;()[\]:=/]+)?$/u
	static readonly #WORD_SUFFIX_RE = /^[\p{L}]+$/u
	static readonly #LATIN_RE = /^[a-z]+$/iu
	static readonly #DOTS_RE = /\.+$/u
	static readonly #THOUSANDS_RE = /^[1-9]\d{0,2}\.\d{3}$/
	static readonly #ZIP_RE = /^\d{5}$/
	static readonly #STATE_RE = /^[A-Z]{2}$/
	static readonly #PHONE_RE = /^\d{7,}$/
	static readonly #YEAR_RE = /^(?:19|20)\d{2}$/
	static readonly #MONTH_RE = /^[A-Z][a-z]/
	static readonly #LIST_BODY_RE = /^[ \t]+(\S.*)$/
	static readonly #LIST_GAP_RE = /^[ \t]{2,}[(\d+-]/
	static readonly #FIRST_RUN_RE = /^\S+/
	static readonly #AMOUNT_RE = /^[%$€£¥]/
	static readonly #RUN_TAIL_RE = /[.,;:!?)]+$/
	static readonly #CURRENCY_CODE_RE = /^(?:usd|eur|gbp|cad|aud|chf|jpy|cny)$/
	static readonly #CORRECTION_LEADS = NumberReader.#indexPairs(READER_WORDS.correctionPairs, 1)
	static readonly #HEDGE_LEADS = NumberReader.#indexPairs(READER_WORDS.hedgePairs, 1)
	static readonly #DOUBT_LEADS = NumberReader.#indexPairs(READER_WORDS.doubtPairs, 1)
	static readonly #HEDGE_FOLLOWS = NumberReader.#indexPairs(READER_WORDS.hedgeAfterPairs, 0)
	// The word lists `#ROLES` folds together, so `#annotate` classifies a token in one lookup.
	static readonly #ENDS: ReadonlySet<string> = new Set(['\n', ...READER_WORDS.sentenceEnds])
	static readonly #CUES: ReadonlySet<string> = new Set([
		'sorry',
		...READER_WORDS.corrections,
		...NumberReader.#CORRECTION_LEADS.keys(),
		...READER_WORDS.changes,
		...READER_WORDS.compositeCues,
	])
	// What a token says of the text around it: 1 breaks a segment, 2 ends a sentence, 4 is a cue.
	static readonly #ROLES: ReadonlyMap<string, number> = new Map(
		[...NumberReader.#ENDS, ...READER_WORDS.segmentMarks, ...NumberReader.#CUES].map((word) => [
			word,
			(NumberReader.#ENDS.has(word) ? 3 : READER_WORDS.segmentMarks.has(word) ? 1 : 0) |
				(NumberReader.#CUES.has(word) ? 4 : 0),
		]),
	)
	// Each gate unions the lists its pass checks, so a word in none of them costs one lookup.
	static readonly #BOUND_LEAD_ENDS: ReadonlySet<string> = new Set(
		[...BOUND_CUES.above, ...BOUND_CUES.below, ...BOUND_CUES.from, ...BOUND_CUES.to].map((cue) =>
			cue.slice(cue.lastIndexOf(' ') + 1),
		),
	)
	static readonly #BOUND_AFTER_STARTS: ReadonlySet<string> = new Set(
		[...BOUND_CUES.afterFrom, ...BOUND_CUES.afterTo].map((cue) => cue.split(' ')[0] ?? cue),
	)
	static readonly #BOUND_ABOVE_SET: ReadonlySet<string> = new Set(BOUND_CUES.above)
	static readonly #BOUND_BELOW_SET: ReadonlySet<string> = new Set(BOUND_CUES.below)
	static readonly #BOUND_FROM_SET: ReadonlySet<string> = new Set(BOUND_CUES.from)
	static readonly #BOUND_TO_SET: ReadonlySet<string> = new Set(BOUND_CUES.to)
	static readonly #BOUND_AFTER_FROM_SET: ReadonlySet<string> = new Set(BOUND_CUES.afterFrom)
	static readonly #BOUND_AFTER_TO_SET: ReadonlySet<string> = new Set(BOUND_CUES.afterTo)

	// A scanner's cursors: pass, checked nonspace boundary, closing wrapper, unit absorption, and cardinal.
	#at = 0
	#boundary = 0
	#close = 0
	#closeLen = 0
	#cursor = 0
	#cardinal: CardinalResult = { value: 0, part: 0, next: 0, last: '', money: false }
	#matchedOpen: ReadonlySet<number> = NumberReader.#EMPTY_SET
	#matchedClose: ReadonlySet<number> = NumberReader.#EMPTY_SET
	#units: ReadonlySet<string> = NumberReader.#EMPTY_SET
	#signed = false
	// What the last run and word walks saw on the way: a digit, and a capital.
	#runHasDigit = false
	#wordHasUpper = false
	// The sentence of each token and the segment of each number, in buffers every read reuses.
	#sentences = new Int32Array(1024)
	#segments = new Int32Array(128)

	read(text: string, options?: NumberScanOptions): readonly ReadNumber[] {
		const resolved = this.#resolve(options)
		this.#units = resolved.units
		this.#signed = resolved.signed
		if (text.length > INTERPRET_TEXT_LIMIT)
			throw new InterpretError('TEXT_LIMIT', `Text exceeds ${INTERPRET_TEXT_LIMIT} UTF-16 units`)
		try {
			if (!NUMBER_CANDIDATE_PATTERN.test(text)) return []
			const numbers: number[] = []
			const tokens = this.#mergeNumbers(this.#scan(text), numbers)
			if (numbers.length === 0) return []
			this.#markPairs(tokens, numbers)
			return this.#annotate(tokens, numbers, text)
		} finally {
			this.#at = 0
			this.#boundary = 0
			this.#close = 0
			this.#closeLen = 0
			this.#cursor = 0
			this.#matchedOpen = NumberReader.#EMPTY_SET
			this.#matchedClose = NumberReader.#EMPTY_SET
			this.#units = NumberReader.#EMPTY_SET
			this.#signed = false
		}
	}

	// Remembers what frozen plain-data options resolve to. Any other options resolve on every read.
	#resolve(options?: NumberScanOptions): ReturnType<typeof resolveNumberScanOptions> {
		if (options === undefined) return NumberReader.#DEFAULTS
		const known = NumberReader.#RESOLVED.get(options)
		if (known !== undefined) return known
		const resolved = resolveNumberScanOptions(options)
		const settled = attempt(() => this.#isSettled(options))
		if (isSuccess(settled) && settled.value) NumberReader.#RESOLVED.set(options, resolved)
		return resolved
	}

	#isSettled(options: NumberScanOptions): boolean {
		if (!Object.isFrozen(options)) return false
		const fields = Object.values(Object.getOwnPropertyDescriptors(options))
		if (!fields.every((field) => 'value' in field)) return false
		const { units } = options
		return (
			units === undefined ||
			(Object.isFrozen(units) &&
				Object.values(Object.getOwnPropertyDescriptors(units)).every((field) => 'value' in field))
		)
	}

	// === Scanner: text to raw tokens

	#scan(text: string): readonly ReaderTokenInterface[] {
		const source = NumberReader.#UNICODE_RE.test(text)
			? text
					.replace(NumberReader.#QUOTES_RE, "'")
					.replace(NumberReader.#DASHES_RE, '-')
					.replace(NumberReader.#NBSP_RE, ' ')
			: text
		const tokens: ReaderTokenInterface[] = []
		this.#at = 0
		this.#boundary = 0
		this.#close = 0
		this.#closeLen = 0
		if (source.includes('(') || source.includes('[')) {
			const openStack: number[] = []
			const bracketTypes: number[] = []
			const matchedOpen = new Set<number>()
			const matchedClose = new Set<number>()
			for (let i = 0; i < source.length; i += 1) {
				const code = source.charCodeAt(i)
				if (code === 40 || code === 91) {
					openStack.push(i)
					bracketTypes.push(code === 40 ? 41 : 93)
				} else if (code === 41 || code === 93) {
					if (bracketTypes[bracketTypes.length - 1] === code) {
						const openIdx = openStack.pop()
						bracketTypes.pop()
						if (openIdx !== undefined) {
							matchedOpen.add(openIdx)
							matchedClose.add(i)
						}
					}
				}
			}
			this.#matchedOpen = matchedOpen
			this.#matchedClose = matchedClose
		} else {
			this.#matchedOpen = NumberReader.#EMPTY_SET
			this.#matchedClose = NumberReader.#EMPTY_SET
		}
		while (this.#at < source.length) this.#at = this.#scanAt(source, this.#at, tokens)
		return tokens
	}

	// Where a run ends once the closers that match an opener outside it are left to the brackets.
	#cleanedEndOffset(run: string, start: number, afterPunctEnd: number): number {
		const state = { end: afterPunctEnd }
		while (state.end > 0) {
			const code = run.charCodeAt(state.end - 1)
			if ((code !== 41 && code !== 93) || !this.#matchedClose.has(start + state.end - 1)) break
			state.end -= 1
		}
		return state.end < afterPunctEnd && !NumberReader.#BRACKET_RE.test(run.slice(0, state.end))
			? state.end
			: afterPunctEnd
	}

	// Scans the token at one place, and answers where the next one starts.
	#scanAt(source: string, index: number, tokens: ReaderTokenInterface[]): number {
		if (this.#close > 0 && index === this.#close) {
			const end = Math.min(source.length, index + this.#closeLen)
			const mark = source.slice(index, end)
			this.#close = 0
			this.#closeLen = 0
			tokens.push(
				new ReaderToken({
					form: 'mark',
					raw: mark,
					lower: mark,
					canon: mark,
					start: index,
					end,
				}),
			)
			return end
		}
		const code = source.charCodeAt(index)
		if (code === 10) {
			tokens.push(
				new ReaderToken({
					form: 'mark',
					raw: '\n',
					lower: '\n',
					canon: '\n',
					start: index,
					end: index + 1,
				}),
			)
			return index + 1
		}
		if (this.#isSpaceCode(code)) return this.#spaceEnd(source, index + 1)
		const opensCurrency = this.#opensCurrency(source, index, code)
		const word = opensCurrency ? undefined : this.#scanWordAt(source, index)
		if (index >= this.#boundary) {
			if (this.#close === 0 && (code === 40 || code === 91) && this.#opensLine(source, index)) {
				const enclosedEnd = this.#scanRunEnd(source, index, source.length)
				const enclosedRun = source.slice(index, enclosedEnd)
				const enclosedMatch =
					code === 40
						? NumberReader.#ROUND_LIST_RE.exec(enclosedRun)
						: NumberReader.#SQUARE_LIST_RE.exec(enclosedRun)
				const digits = enclosedMatch?.[1]
				if (digits !== undefined && this.#hasEnclosedListBody(source, enclosedEnd)) {
					const markerEnd = enclosedEnd
					const openChar = code === 40 ? '(' : '['
					const closeChar = code === 40 ? ')' : ']'
					tokens.push(
						new ReaderToken({
							form: 'mark',
							raw: openChar,
							lower: openChar,
							canon: openChar,
							start: index,
							end: index + 1,
						}),
					)
					const token = this.#numberToken(digits, index + 1, markerEnd - 1)
					token.mark({ value: Number(digits), foreign: 'list' })
					tokens.push(token)
					tokens.push(
						new ReaderToken({
							form: 'mark',
							raw: closeChar,
							lower: closeChar,
							canon: closeChar,
							start: markerEnd - 1,
							end: markerEnd,
						}),
					)
					return markerEnd
				}
			}
			if (this.#close === 0 && (code === 40 || code === 91) && this.#matchedOpen.has(index)) {
				const openChar = code === 40 ? '(' : '['
				tokens.push(
					new ReaderToken({
						form: 'mark',
						raw: openChar,
						lower: openChar,
						canon: openChar,
						start: index,
						end: index + 1,
					}),
				)
				return index + 1
			}
			// A word holds only letters and apostrophes, so the run's walk goes on from its end.
			const rawRunEnd = this.#scanRunEnd(source, index + (word?.length ?? 0), source.length)
			const rawHasDigit = this.#runHasDigit
			if (
				!rawHasDigit &&
				(this.#close === 0 ? code !== 42 && code !== 96 : true) &&
				!opensCurrency
			) {
				const fastRunEnd = this.#close > index ? Math.min(rawRunEnd, this.#close) : rawRunEnd
				this.#boundary = Math.max(index + 1, fastRunEnd)
			} else {
				const rawRun = source.slice(index, rawRunEnd)
				if (this.#close === 0) {
					const listMatch =
						rawHasDigit && rawRun.length <= 4 && code >= 48 && code <= 57
							? NumberReader.#LIST_RE.exec(rawRun)
							: null
					if (
						listMatch?.[1] !== undefined &&
						listMatch[2] !== undefined &&
						rawRunEnd < source.length &&
						this.#isSpaceCode(source.charCodeAt(rawRunEnd)) &&
						this.#opensLine(source, index)
					) {
						const digits = listMatch[1]
						const marker = listMatch[2]
						const digitsEnd = index + digits.length
						const markerEnd = rawRunEnd
						const token = this.#numberToken(digits, index, digitsEnd)
						token.mark({ value: Number(digits), foreign: 'list' })
						tokens.push(token)
						tokens.push(
							new ReaderToken({
								form: 'mark',
								raw: marker,
								lower: marker,
								canon: marker,
								start: digitsEnd,
								end: markerEnd,
							}),
						)
						return markerEnd
					}
					const md =
						(code === 42 || code === 96) && rawRun.length >= 3
							? NumberReader.#WRAPPED_RE.exec(rawRun)
							: null
					if (
						md?.[1] !== undefined &&
						md[2] !== undefined &&
						!NumberReader.#WRAPPER_RE.test(md[2])
					) {
						const tail = md[3] ?? ''
						const tailStart = index + md[1].length + md[2].length + md[1].length
						const allClosersBalanced = [...tail].every(
							(c, offset) => (c !== ')' && c !== ']') || this.#matchedClose.has(tailStart + offset),
						)
						if (allClosersBalanced) {
							const openLen = md[1].length
							tokens.push(
								new ReaderToken({
									form: 'mark',
									raw: md[1],
									lower: md[1],
									canon: md[1],
									start: index,
									end: index + openLen,
								}),
							)
							this.#close = index + openLen + md[2].length
							this.#closeLen = openLen
							return index + openLen
						}
					}
					const kv =
						rawHasDigit &&
						code >= 65 &&
						(rawRun.includes(':') || rawRun.includes('=') || rawRun.includes(','))
							? (this.#signed ? NumberReader.#SIGNED_FIELD_RE : NumberReader.#FIELD_RE).exec(rawRun)
							: null
					if (kv?.[1] !== undefined && kv[2] !== undefined) {
						const prefixEnd = index + kv[1].length
						tokens.push(this.#wordToken(kv[1], this.#lower(kv[1]), index))
						tokens.push(
							new ReaderToken({
								form: 'mark',
								raw: kv[2],
								lower: kv[2],
								canon: kv[2],
								start: prefixEnd,
								end: prefixEnd + 1,
							}),
						)
						this.#boundary = prefixEnd + 1
						return prefixEnd + 1
					}
				}
				const currency = opensCurrency
					? this.#execSticky(NumberReader.#CURRENCY_RE, source, index)
					: undefined
				const start = index + (currency?.length ?? 0)
				const runLimit = this.#close > index ? this.#close : source.length
				const runEnd =
					currency === undefined && this.#close <= index
						? rawRunEnd
						: this.#scanRunEnd(source, start, runLimit)
				const run =
					currency === undefined && this.#close <= index ? rawRun : source.slice(start, runEnd)
				// A currency prefix holds no digit, so the last run walked answers for the whole run.
				const hasDigit = this.#runHasDigit
				this.#boundary = Math.max(index + 1, runEnd)
				if (hasDigit) {
					const afterPunctEnd = this.#punctuationStart(run)
					const end =
						start +
						(this.#close === 0 ? this.#cleanedEndOffset(run, start, afterPunctEnd) : afterPunctEnd)
					const plain = (currency === undefined || code === 36) && this.#isPlain(source, start, end)
					if (
						!plain &&
						this.#hasAsciiDigit(source, index, end) &&
						!this.#matchesAdmittedToken(source.slice(index, end))
					) {
						const token = this.#numberToken(source.slice(index, end), index, end)
						token.mark({ unreadable: 'undeclared' })
						tokens.push(token)
						return end
					}
				}
			}
		}
		if (word !== undefined) return this.#scanWord(source, index, word, tokens)
		if (code === 39 || code === 34) return index + 1
		if (
			opensCurrency ||
			(code >= 48 && code <= 57) ||
			code === 46 ||
			(this.#signed && (code === 45 || code === 43))
		) {
			const literal = this.#readLiteral(source, index)
			if (literal !== undefined) {
				this.#readSuffix(source, literal)
				tokens.push(literal)
				return literal.marks.end
			}
		}
		// A currency letter that opens no literal, such as the `us` of `usage`, starts a word.
		const lettered = opensCurrency ? this.#scanWordAt(source, index) : undefined
		if (lettered !== undefined) return this.#scanWord(source, index, lettered, tokens)
		if (code === 45) return this.#scanHyphen(source, index, tokens)
		const char = source.charAt(index)
		const reading = code === 64 ? 'at' : char
		tokens.push(
			new ReaderToken({
				form: 'mark',
				raw: char,
				lower: reading,
				canon: reading,
				start: index,
				end: index + 1,
			}),
		)
		return index + 1
	}

	#scanWord(source: string, index: number, word: string, tokens: ReaderTokenInterface[]): number {
		const end = index + word.length
		const lower = this.#wordHasUpper ? word.toLowerCase() : word
		if (lower === 'out' && READER_WORDS.workOut.has(tokens.at(-1)?.lower ?? '')) {
			tokens.pop()
			return end
		}
		tokens.push(this.#wordToken(word, lower, index))
		// An abbreviation's dot ends the sentence only when a capital or the end of the text follows.
		if (source.charCodeAt(end) === 46 && READER_WORDS.abbreviations.has(lower)) {
			NumberReader.#ABBREV_TAIL_RE.lastIndex = end
			if (NumberReader.#ABBREV_TAIL_RE.test(source)) return end + 1
		}
		return end
	}

	// A hyphen joins words; digit-holding runs have already passed whole-token admission.
	#scanHyphen(source: string, at: number, tokens: ReaderTokenInterface[]): number {
		const glued =
			(at > 0 ? !this.#isSpaceCode(source.charCodeAt(at - 1)) : false) &&
			(at + 1 < source.length ? !this.#isSpaceCode(source.charCodeAt(at + 1)) : false)
		if (glued && this.#isLetterCode(source.charCodeAt(at + 1))) {
			const next = this.#scanWordAt(source, at + 1)
			if (next === undefined) return at + 1
			const word = this.#wordToken(next, this.#wordHasUpper ? next.toLowerCase() : next, at + 1)
			word.mark({ glued: true })
			tokens.push(word)
			return at + 1 + next.length
		}
		const lower = glued ? 'range' : '-'
		tokens.push(
			new ReaderToken({
				form: 'mark',
				raw: '-',
				lower,
				canon: lower,
				start: at,
				end: at + 1,
			}),
		)
		return at + 1
	}

	// One digit literal with its currency prefix, percent sign, and attached letters.
	#readLiteral(source: string, index: number): ReaderTokenInterface | undefined {
		const code = source.charCodeAt(index)
		const currency = this.#opensCurrency(source, index, code)
			? this.#execSticky(NumberReader.#CURRENCY_RE, source, index)
			: undefined
		const signed = currency === undefined && this.#signed && (code === 45 || code === 43)
		const start = index + (currency?.length ?? (signed ? 1 : 0))
		const digits = this.#readDigits(source, start)
		if (digits === undefined) return undefined
		const digitsEnd = start + digits.length
		const magnitude = Number(
			digits.includes(',') ? digits.replace(NumberReader.#COMMAS_RE, '') : digits,
		)
		const groupedEnd = this.#groupedEnd(source, digitsEnd)
		const end = this.#percentEnd(source, groupedEnd)
		const percent = end > groupedEnd
		const undeclared =
			currency !== undefined &&
			(percent ||
				!(
					(code === 36 && this.#isPlain(source, start, digitsEnd)) ||
					READER_SHAPES.admitted.test(source.slice(index, digitsEnd))
				))
		const marks: { -readonly [Key in keyof ReaderMarks]?: ReaderMarks[Key] } = {
			value: signed && code === 45 && magnitude !== 0 ? -magnitude : magnitude,
		}
		if (undeclared) marks.unreadable = 'undeclared'
		else if (groupedEnd > digitsEnd) marks.unreadable = 'grouping'
		if (currency !== undefined) marks.money = true
		if (percent) marks.percent = true
		const token = this.#numberToken(digits, index, end)
		token.mark(marks)
		return token
	}

	// The digit literal at one place: the whole `READER_SHAPES.digit` match, scanned by hand when plain.
	#readDigits(source: string, start: number): string | undefined {
		const whole = this.#digitsEnd(source, start, source.length)
		const next = source.charCodeAt(whole)
		if (whole > start && next === 44) {
			return this.#execSticky(NumberReader.#DIGIT_RE, source, start)
		}
		const fraction = next === 46 ? this.#digitsEnd(source, whole + 1, source.length) : whole
		const end = fraction > whole + 1 ? fraction : whole
		return end > start ? source.slice(start, end) : undefined
	}

	#digitsEnd(source: string, start: number, limit: number): number {
		for (let pos = start; pos < limit; pos += 1) {
			const code = source.charCodeAt(pos)
			if (code < 48 || code > 57) return pos
		}
		return Math.max(start, limit)
	}

	// Whether a slice is digits, one optional fraction, and an optional percent: always admitted.
	#isPlain(source: string, start: number, end: number): boolean {
		const whole = this.#digitsEnd(source, start, end)
		if (whole === start) return false
		const dotted = whole < end && source.charCodeAt(whole) === 46
		const digitsEnd = dotted ? this.#digitsEnd(source, whole + 1, end) : whole
		if (dotted && digitsEnd === whole + 1) return false
		return digitsEnd === end || (digitsEnd + 1 === end && source.charCodeAt(digitsEnd) === 37)
	}

	#groupedEnd(source: string, end: number): number {
		const code = source.charCodeAt(end)
		if (code !== 32 && code !== 0x202f) return end
		NumberReader.#GROUPED_RE.lastIndex = end
		return end + (NumberReader.#GROUPED_RE.exec(source)?.[0].length ?? 0)
	}

	// Where a percent sign written after a literal ends, or the literal's own end when none counts.
	#percentEnd(source: string, end: number): number {
		if (source.charCodeAt(end) !== 37 && source.charCodeAt(end + 1) !== 37) return end
		NumberReader.#PERCENT_RE.lastIndex = end
		const percent = NumberReader.#PERCENT_RE.exec(source)
		if (percent === null) return end
		const after = end + percent[0].length
		NumberReader.#PERCENT_PUNCT_RE.lastIndex = after
		return after === source.length ||
			this.#isSpaceCode(source.charCodeAt(after)) ||
			NumberReader.#PERCENT_PUNCT_RE.test(source) ||
			(this.#close > 0 && after === this.#close) ||
			this.#matchedClose.has(after)
			? after
			: end
	}

	#matchesDeclaredUnit(suffix: string): string | undefined {
		if (this.#units.size === 0) return undefined
		const cleaned = suffix.trim().toLowerCase().replace(NumberReader.#DOTS_RE, '')
		if (cleaned === '') return undefined
		if (this.#units.has(cleaned)) {
			return NumberReader.#LATIN_RE.test(cleaned) ? this.#canon(cleaned) : cleaned
		}
		if (NumberReader.#LATIN_RE.test(cleaned)) {
			const canon = this.#canon(cleaned)
			if (this.#units.has(canon)) return canon
		}
		const qty = parseQuantityUnit(cleaned)
		if (qty !== undefined && this.#units.has(qty.unit)) return qty.unit
		return undefined
	}

	#matchesAdmittedToken(whole: string): boolean {
		if (READER_SHAPES.admitted.test(whole)) return true
		const match = NumberReader.#DECLARED_RE.exec(whole)
		if (match?.groups === undefined) return false
		const { sign, hyphen, suffix } = match.groups
		if (sign !== undefined && !this.#signed) return false
		if (suffix === undefined) return hyphen === undefined
		if (hyphen === '-' && !NumberReader.#WORD_SUFFIX_RE.test(suffix)) return false
		return this.#matchesDeclaredUnit(suffix) !== undefined
	}

	// Declared suffixes on a literal that has passed whole-token admission.
	#readSuffix(source: string, token: ReaderTokenInterface): void {
		const start = token.marks.end
		const bounded = this.#close > start
		const tail = bounded ? source.slice(start, this.#close) : source
		const scanAt = bounded ? 0 : start
		if (!bounded && scanAt >= source.length) return
		if (bounded && tail.length === 0) return
		if (token.marks.money !== true && this.#units.size > 0) {
			const hyphenated = this.#execStickyMatch(NumberReader.#HYPHEN_UNIT_RE, tail, scanAt)
			if (hyphenated?.[1] !== undefined) {
				const unit = this.#matchesDeclaredUnit(hyphenated[1])
				if (unit !== undefined) {
					token.mark({ end: start + hyphenated[0].length, unit })
					return
				}
			}
			const attached = this.#execStickyMatch(NumberReader.#ATTACHED_UNIT_RE, tail, scanAt)
			if (attached?.[1] !== undefined) {
				const unit = this.#matchesDeclaredUnit(attached[1])
				if (unit !== undefined) {
					token.mark({ end: start + attached[0].length, unit })
					return
				}
			}
		}
		if (!this.#isLetterCode(tail.charCodeAt(scanAt))) return
		const letters = this.#execSticky(NumberReader.#LETTERS_RE, tail, scanAt)
		if (letters !== undefined) {
			const suffix = letters.toLowerCase()
			if (suffix === 'ish') {
				token.mark({ end: start + letters.length, hedged: true })
				return
			}
			if (READER_WORDS.gluedScales.has(suffix)) {
				token.mark({ end: start + letters.length })
				this.#scale(token, NumberReader.#DIGIT_SCALES.get(suffix) ?? 1)
				return
			}
			if (
				token.marks.money === true &&
				(suffix === 'm' || suffix === 'mm' || suffix === 'b' || suffix === 'bn')
			) {
				token.mark({ end: start + letters.length })
				this.#scale(token, suffix === 'b' || suffix === 'bn' ? 1e9 : 1e6)
				return
			}
			token.mark({ end: start + letters.length })
			if (suffix === 'm' || suffix === 'mm' || suffix === 'b' || suffix === 'bn') {
				token.mark({ unreadable: 'shorthand' })
			}
		}
	}

	#scale(token: ReaderTokenInterface, scale: number): void {
		if (token.marks.scaled === true) {
			const { value } = token.marks
			token.mark({
				...(value === undefined ? {} : { value: value * scale }),
				unreadable: 'joined' as const,
				scaled: true,
			})
			return
		}
		const digits =
			token.marks.word === true
				? token.marks.value === undefined
					? ''
					: String(token.marks.value)
				: token.raw
		const negative =
			token.marks.word !== true && token.marks.value !== undefined && token.marks.value < 0
		const scaled = computeScaledDecimal(digits, scale)
		const value = scaled.value === undefined ? undefined : negative ? -scaled.value : scaled.value
		token.mark({
			...(value === undefined ? {} : { value: value === 0 ? 0 : value }),
			...(scaled.unreadable === undefined ? {} : { unreadable: scaled.unreadable }),
			scaled: true,
		})
	}

	// === Reader: raw tokens to numbers read exactly

	#spanToken(
		raw: readonly ReaderTokenInterface[],
		first: number,
		next: number,
		marks: Partial<ReaderMarks>,
	): ReaderTokenInterface {
		const text = raw
			.slice(first, next)
			.map((token) => token.raw)
			.join(' ')
		const token = this.#numberToken(text, raw[first]?.start ?? 0, raw[next - 1]?.marks.end ?? 0)
		token.mark({ word: true, ...marks })
		return token
	}

	#isNumberWord(token: ReaderTokenInterface | undefined): boolean {
		return (
			token?.form === 'word' &&
			(NumberReader.#UNITS.get(token.lower) !== undefined ||
				NumberReader.#TENS.get(token.lower) !== undefined)
		)
	}

	// A strict cardinal grammar. A spoken pairing such as "twelve fifty" reads as unreadable, never a guess.
	#readCardinal(raw: readonly ReaderTokenInterface[], first: number): CardinalResult {
		const article = raw[first]?.lower === 'a' || raw[first]?.lower === 'an'
		this.#cardinal = {
			value: 0,
			part: article ? 1 : 0,
			next: article ? first + 1 : first,
			last: article ? 'unit' : '',
			money: false,
			ceiling: Number.POSITIVE_INFINITY,
		}
		while (this.#readCardinalWord(raw)) continue
		return { ...this.#cardinal, value: this.#cardinal.value + this.#cardinal.part }
	}

	// Reads the word at the cardinal's place into it, and answers whether the cardinal goes on.
	#readCardinalWord(raw: readonly ReaderTokenInterface[]): boolean {
		const { next, last, part, value, ceiling = Number.POSITIVE_INFINITY } = this.#cardinal
		const token = raw[next]
		if (token?.form !== 'word') return false
		const word = token.lower
		const spoken = last === 'unit' || last === 'teen' || last === 'tens'
		const heard = spoken ? { unreadable: 'spoken' as const } : {}
		const unit = NumberReader.#UNITS.get(word)
		if (unit !== undefined) {
			if (last === 'tens' && unit > 0 && unit < 10) {
				return this.#growCardinal({ part: part + unit, last: 'unit' })
			}
			return this.#growCardinal({ ...heard, part: part + unit, last: unit < 10 ? 'unit' : 'teen' })
		}
		const tens = NumberReader.#TENS.get(word)
		if (tens !== undefined) return this.#growCardinal({ ...heard, part: part + tens, last: 'tens' })
		const whole = last === '' ? 1 : part
		if (word === 'hundred') {
			const invalid = last === 'hundred' || (last !== '' && (part <= 0 || part >= 10))
			return this.#growCardinal({
				...(invalid ? { unreadable: 'joined' as const } : {}),
				part: whole * 100,
				last: 'hundred',
			})
		}
		if (word === 'dozen') {
			return this.#growCardinal({
				...(last === 'scale' || 12 >= ceiling ? { unreadable: 'joined' as const } : {}),
				part: whole * 12,
				last: 'scale',
				ceiling: 12,
			})
		}
		const scale = NumberReader.#WORD_SCALES.get(word)
		if (scale !== undefined) {
			return this.#growCardinal({
				...(last === 'scale' || scale >= ceiling ? { unreadable: 'joined' as const } : {}),
				value: value + whole * scale,
				part: 0,
				last: 'scale',
				ceiling: scale,
				...(word === 'grand' ? { money: true } : {}),
			})
		}
		if (word !== 'and' || !this.#isNumberWord(raw[next + 1])) return false
		if (last === 'hundred') return this.#growCardinal({})
		if (last === 'scale') this.#cardinal = { ...this.#cardinal, unreadable: 'joined' }
		return false
	}

	#growCardinal(reading: Partial<CardinalResult>): true {
		this.#cardinal = { ...this.#cardinal, ...reading, next: this.#cardinal.next + 1 }
		return true
	}

	// "and a half", "and a quarter", and "point five" after a cardinal.
	#readWordFraction(
		raw: readonly ReaderTokenInterface[],
		index: number,
	): { readonly amount: number; readonly next: number } | undefined {
		if (raw[index]?.lower === 'and' && raw[index + 1]?.lower === 'a') {
			if (raw[index + 2]?.lower === 'half') return { amount: 0.5, next: index + 3 }
			if (raw[index + 2]?.lower === 'quarter') return { amount: 0.25, next: index + 3 }
		}
		if (raw[index]?.lower !== 'point') return undefined
		const digits: number[] = []
		while (this.#isDigitWord(raw[index + 1 + digits.length])) {
			digits.push(NumberReader.#UNITS.get(raw[index + 1 + digits.length]?.lower ?? '') ?? 0)
		}
		if (digits.length === 0) return undefined
		return { amount: Number(`0.${digits.join('')}`), next: index + 1 + digits.length }
	}

	#isDigitWord(token: ReaderTokenInterface | undefined): boolean {
		const unit = token?.form === 'word' ? NumberReader.#UNITS.get(token.lower) : undefined
		return unit !== undefined && unit < 10
	}

	// A number written in words at this position, or undefined. Loose words read as unreadable.
	#readWordNumber(
		raw: readonly ReaderTokenInterface[],
		index: number,
	): WordNumberResult | undefined {
		const token = raw[index]
		if (token === undefined || !NumberReader.#OPENERS.has(token.lower)) return undefined
		const next = raw[index + 1]
		const lower = token.lower
		// "twice a week" states a count in a word no field phrase carries, so it reads as unreadable.
		if (
			(lower === 'once' || lower === 'twice' || lower === 'thrice') &&
			READER_WORDS.per.has(next?.lower ?? '') &&
			READER_WORDS.timeUnits.has(raw[index + 2]?.canon ?? '')
		) {
			return {
				token: this.#spanToken(raw, index, index + 1, { unreadable: 'frequency' }),
				next: index + 1,
			}
		}
		if (lower === 'half') return this.#readHalf(raw, index)
		if (lower === 'quarter') {
			if (next?.lower === 'million') {
				return { token: this.#spanToken(raw, index, index + 2, { value: 250000 }), next: index + 2 }
			}
			if (
				next?.lower === 'of' &&
				raw[index + 2]?.lower === 'a' &&
				raw[index + 3]?.lower === 'million'
			) {
				return { token: this.#spanToken(raw, index, index + 4, { value: 250000 }), next: index + 4 }
			}
			return undefined
		}
		if (READER_WORDS.loose.has(lower)) return this.#readLoose(raw, index)
		const article =
			(lower === 'a' || lower === 'an') &&
			(next?.lower === 'hundred' ||
				next?.lower === 'dozen' ||
				NumberReader.#WORD_SCALES.get(next?.lower ?? '') !== undefined)
		if (!article && !this.#isNumberWord(token) && lower !== 'hundred') return undefined
		if (
			lower === 'one' &&
			(READER_WORDS.notOneBefore.has(raw[index - 1]?.lower ?? '') ||
				READER_WORDS.notOneAfter.has(next?.lower ?? '') ||
				(next?.lower === 'time' && next.marks.glued === true))
		) {
			return undefined
		}
		const cardinal = this.#readCardinal(raw, index)
		const fraction = this.#readWordFraction(raw, cardinal.next)
		const end = fraction?.next ?? cardinal.next
		const scaled = raw
			.slice(index, cardinal.next)
			.some(
				(part) =>
					NumberReader.#WORD_SCALES.get(part.lower) !== undefined || part.lower === 'hundred',
			)
		return {
			token: this.#spanToken(raw, index, end, {
				value: cardinal.value + (fraction?.amount ?? 0),
				...(cardinal.unreadable === undefined ? {} : { unreadable: cardinal.unreadable }),
				...(fraction !== undefined && scaled ? { unreadable: 'joined' as const } : {}),
				...(scaled ? { scaled: true } : {}),
				...(cardinal.money ? { money: true } : {}),
				...(end - index === 1 && lower === 'one' ? { weak: true } : {}),
			}),
			next: end,
		}
	}

	#readHalf(raw: readonly ReaderTokenInterface[], index: number): WordNumberResult | undefined {
		const next = raw[index + 1]
		if (raw[index - 1]?.lower === 'a' && raw[index - 2]?.lower === 'and') {
			return {
				token: this.#spanToken(raw, index, index + 1, { unreadable: 'fraction', tail: true }),
				next: index + 1,
			}
		}
		if (next?.lower !== 'a' && next?.lower !== 'an') return undefined
		const scale = raw[index + 2]?.lower ?? ''
		if (scale === 'dozen') {
			return { token: this.#spanToken(raw, index, index + 3, { value: 6 }), next: index + 3 }
		}
		const whole = NumberReader.#WORD_SCALES.get(scale)
		if (whole !== undefined) {
			return {
				token: this.#spanToken(raw, index, index + 3, { value: whole / 2 }),
				next: index + 3,
			}
		}
		return {
			token: this.#spanToken(raw, index, index + 1, { unreadable: 'fraction' }),
			next: index + 1,
		}
	}

	#readLoose(raw: readonly ReaderTokenInterface[], index: number): WordNumberResult {
		const hop = raw[index + 1]?.lower === 'of' ? 2 : 1
		const follow = raw[index + hop]?.lower ?? ''
		if (READER_WORDS.magnitudes.has(follow) || follow === 'dollars' || follow === 'bucks') {
			const money = follow === 'grand' || follow === 'dollars' || follow === 'bucks'
			return {
				token: this.#spanToken(raw, index, index + hop + 1, {
					unreadable: 'loose',
					magnitude: true,
					...(money ? { money: true } : {}),
				}),
				next: index + hop + 1,
			}
		}
		return {
			token: this.#spanToken(raw, index, index + 1, { unreadable: 'loose', loose: true }),
			next: index + 1,
		}
	}

	// Scale words, currency, percent, and "and a half" written after a number, absorbed into it.
	#absorbUnits(
		raw: readonly ReaderTokenInterface[],
		index: number,
		token: ReaderTokenInterface,
	): number {
		this.#cursor = index + 1
		while (this.#absorbWord(raw, token)) this.#cursor += 1
		// A word number's own words are behind it, and its span already holds them.
		if (this.#cursor - 1 > index) {
			token.mark({ end: raw[this.#cursor - 1]?.marks.end ?? token.marks.end })
		}
		if (
			token.marks.unreadable === undefined &&
			token.marks.word !== true &&
			token.marks.percent !== true &&
			token.marks.scaled !== true &&
			token.raw.charCodeAt(token.raw.length - 4) === 46 &&
			NumberReader.#THOUSANDS_RE.test(token.raw)
		) {
			token.mark({ unreadable: 'grouping' })
		}
		return this.#cursor
	}

	// Absorbs the word at the cursor into the number, and answers whether to go on.
	#absorbWord(raw: readonly ReaderTokenInterface[], token: ReaderTokenInterface): boolean {
		const next = raw[this.#cursor]
		if (next?.form !== 'word') return false
		const word = next.lower
		const written = token.marks.word === true
		const scale = NumberReader.#DIGIT_SCALES.get(word)
		const follow = raw[this.#cursor + 2]?.lower
		if (!written && scale !== undefined) {
			this.#scale(token, scale)
			if (word === 'grand') token.mark({ money: true })
		} else if (written && (word === 'k' || word === 'grand')) {
			this.#scale(token, 1000)
			if (word === 'grand') token.mark({ money: true })
		} else if (word === 'm' || word === 'mm' || word === 'b') {
			if (token.marks.money === true) this.#scale(token, word === 'b' ? 1e9 : 1e6)
			else {
				const unit = this.#matchesDeclaredUnit(word)
				if (unit !== undefined) token.mark({ unit })
				else if (token.marks.unreadable === undefined) token.mark({ unreadable: 'shorthand' })
			}
		} else if (READER_WORDS.dollars.has(word)) token.mark({ money: true })
		else if (word === 'percent' || word === 'pct' || word === 'percentage') {
			token.mark({
				percent: true,
				...(token.marks.money === true ? { unreadable: 'undeclared' as const } : {}),
			})
		} else if (word === 'per' && raw[this.#cursor + 1]?.lower === 'cent') {
			token.mark({
				percent: true,
				...(token.marks.money === true ? { unreadable: 'undeclared' as const } : {}),
			})
			this.#cursor += 1
		} else if (READER_WORDS.foreignCurrency.has(next.canon)) {
			token.mark({ unreadable: 'foreign currency' })
		} else if (next.lower === 'figures') token.mark({ unreadable: 'shorthand' })
		else if (
			word === 'and' &&
			raw[this.#cursor + 1]?.lower === 'a' &&
			(follow === 'half' || follow === 'quarter')
		) {
			const { value } = token.marks
			if (token.marks.scaled === true) token.mark({ unreadable: 'joined' })
			if (value !== undefined) token.mark({ value: value + (follow === 'half' ? 0.5 : 0.25) })
			this.#cursor += 2
		} else if (
			word === 'and' &&
			token.marks.scaled === true &&
			raw[this.#cursor + 1]?.form === 'number'
		) {
			const followNum = raw[this.#cursor + 1]
			const followAfter = raw[this.#cursor + 2]
			const followAfterWord = followAfter?.form === 'word' ? followAfter.lower : ''
			const followHasScale =
				followAfterWord !== '' &&
				(NumberReader.#DIGIT_SCALES.get(followAfterWord) !== undefined ||
					READER_WORDS.dollars.has(followAfterWord) ||
					followAfterWord === 'percent' ||
					followAfterWord === 'pct' ||
					followAfterWord === 'percentage' ||
					followAfterWord === 'm' ||
					followAfterWord === 'mm' ||
					followAfterWord === 'b')
			if (
				followNum !== undefined &&
				followNum.marks.money !== true &&
				followNum.marks.percent !== true &&
				followNum.marks.scaled !== true &&
				!followNum.raw.includes('.') &&
				!followHasScale
			) {
				token.mark({ unreadable: 'joined' })
			}
			return false
		} else return false
		return true
	}

	// Merges every token, and logs the merged index of each number.
	#mergeNumbers(
		raw: readonly ReaderTokenInterface[],
		numbers: number[],
	): readonly ReaderTokenInterface[] {
		const merged: ReaderTokenInterface[] = []
		this.#at = 0
		while (this.#at < raw.length) this.#at = this.#mergeAt(raw, this.#at, merged, numbers)
		return merged
	}

	// Merges the token at one place, and answers where the next one starts.
	#mergeAt(
		raw: readonly ReaderTokenInterface[],
		index: number,
		merged: ReaderTokenInterface[],
		numbers: number[],
	): number {
		const token = raw[index]
		if (token === undefined) return raw.length
		if (token.form === 'word') {
			const parsed = this.#readWordNumber(raw, index)
			if (parsed !== undefined) {
				numbers.push(merged.length)
				merged.push(parsed.token)
				return this.#absorbUnits(raw, parsed.next - 1, parsed.token)
			}
		}
		if (token.form === 'number') numbers.push(merged.length)
		merged.push(token)
		return token.form === 'number' && token.marks.foreign === undefined
			? this.#absorbUnits(raw, index, token)
			: index + 1
	}

	// Pairs of numbers that together state no single value: ranges, alternatives, and dimensions.
	#markPairs(tokens: readonly ReaderTokenInterface[], numbers: readonly number[]): void {
		for (const index of numbers) {
			const first = tokens[index]
			if (first === undefined) continue
			const unitFirst = tokens[index + 1]
			const unitSecond = tokens[index + 4]
			const spacedUnitPair =
				unitFirst?.form === 'word' &&
				!READER_WORDS.alternatives.has(unitFirst.lower) &&
				!READER_WORDS.dimensions.has(unitFirst.lower) &&
				!READER_WORDS.functions.has(unitFirst.lower) &&
				unitFirst.lower !== 'and' &&
				unitSecond?.form === 'word' &&
				unitFirst.canon === unitSecond.canon &&
				tokens[index + 3]?.form === 'number'
			const joiner = spacedUnitPair
				? (tokens[index + 2]?.lower ?? '')
				: (tokens[index + 1]?.lower ?? '')
			const second = spacedUnitPair ? tokens[index + 3] : tokens[index + 2]
			if (
				second?.form !== 'number' ||
				first.marks.foreign !== undefined ||
				second.marks.foreign !== undefined
			) {
				continue
			}
			const between = joiner === 'and' && this.#lowerBefore(tokens, index, 1) === 'between'
			const reason = READER_WORDS.dimensions.has(joiner)
				? ('dimensions' as const)
				: READER_WORDS.alternatives.has(joiner) || between
					? ('range' as const)
					: undefined
			if (reason === undefined) continue
			if (
				reason === 'range' &&
				(joiner === 'to' || between) &&
				first.marks.unreadable === undefined &&
				second.marks.unreadable === undefined &&
				first.marks.value !== undefined &&
				second.marks.value !== undefined &&
				first.marks.value <= second.marks.value
			) {
				first.mark({
					bound: {
						relation: 'between',
						minimum: first.marks.value,
						maximum: second.marks.value,
					},
				})
			}
			first.mark({ unreadable: reason })
			second.mark({ unreadable: reason })
		}
	}

	// === Flags: what the words around a number say about it

	// Projects each number under the flags its sentence and neighbors give it. No token takes the
	// flags back, because no pass reads another number's.
	#annotate(
		tokens: readonly ReaderTokenInterface[],
		numbers: readonly number[],
		text: string,
	): readonly ReadNumber[] {
		if (this.#sentences.length < tokens.length) {
			this.#sentences = new Int32Array(Math.max(tokens.length, this.#sentences.length * 2))
		}
		if (this.#segments.length < numbers.length) {
			this.#segments = new Int32Array(Math.max(numbers.length, this.#segments.length * 2))
		}
		const sentences = this.#sentences
		const segments = this.#segments
		// What each sentence says of its numbers: 1 corrected, 2 changed, 4 composite.
		const cues: number[] = [0]
		let sentenceAt = 0
		let segmentAt = 0
		let seen = 0
		let role = 0
		for (let index = 0; index < tokens.length; index += 1) {
			const token = tokens[index]
			// The role still held is the token's before this one.
			if ((role & 1) !== 0) {
				segmentAt += 1
				if ((role & 2) !== 0) {
					sentenceAt += 1
					cues.push(0)
				}
			}
			sentences[index] = sentenceAt
			role = token === undefined ? 0 : (NumberReader.#ROLES.get(token.lower) ?? 0)
			if (token === undefined) continue
			if (token.form === 'number') {
				segments[seen] = segmentAt
				seen += 1
				continue
			}
			if ((role & 4) === 0) continue
			const { lower } = token
			const before = index > 0 ? tokens[index - 1] : undefined
			const after = tokens[index + 1]?.lower
			const corrected =
				(READER_WORDS.corrections.has(lower) && !(lower === 'old' && this.#isTimeWord(before))) ||
				NumberReader.#CORRECTION_LEADS.get(lower)?.has(before?.lower ?? '') === true ||
				(lower === 'sorry' && after !== 'to' && after !== 'for')
			cues[sentenceAt] =
				(cues[sentenceAt] ?? 0) |
				(corrected ? 1 : 0) |
				(READER_WORDS.changes.has(lower) ? 2 : 0) |
				(READER_WORDS.compositeCues.has(lower) ? 4 : 0)
		}
		const counted = this.#findCountedPeriods(tokens, numbers, sentences)
		const results: ReadNumber[] = []
		for (let nIdx = 0; nIdx < numbers.length; nIdx += 1) {
			const index = numbers[nIdx]
			if (index === undefined) continue
			const token = tokens[index]
			if (token === undefined) continue
			const sentence = sentences[index] ?? 0
			const cue = cues[sentence] ?? 0
			const patch: { -readonly [Key in keyof ReaderMarks]?: ReaderMarks[Key] } = {
				index,
				sentence,
				segment: segments[nIdx] ?? 0,
			}
			this.#flagForeign(tokens, index, token, patch)
			this.#flagHedge(tokens, sentences, index, sentence, patch)
			this.#flagBound(tokens, sentences, index, token, sentence, patch)
			this.#flagSuspect(tokens, index, patch)
			this.#flagPeriod(tokens, index, token, sentence, counted, patch)
			if ((cue & 1) !== 0) patch.suspect = true
			if ((cue & 2) !== 0) patch.changed = true
			if ((cue & 4) !== 0) patch.composite = true
			results.push(this.#project(token, patch, tokens, text))
		}
		return results
	}

	// Which numbers count each period in each sentence: "for 2 weeks", "over 3 months".
	#findCountedPeriods(
		tokens: readonly ReaderTokenInterface[],
		numbers: readonly number[],
		sentences: Int32Array,
	): ReadonlyMap<string, number | ReaderTokenInterface> {
		let counted: Map<string, number | ReaderTokenInterface> | undefined = undefined
		for (let nIdx = 0; nIdx < numbers.length; nIdx += 1) {
			const index = numbers[nIdx]
			if (index === undefined) continue
			const number = tokens[index]
			const unit = tokens[index + 1]
			if (
				number === undefined ||
				unit === undefined ||
				!READER_WORDS.countedOver.has(this.#lowerBefore(tokens, index, 1) ?? '')
			) {
				continue
			}
			const key = `${String(sentences[index] ?? 0)} ${unit.canon}`
			counted ??= new Map<string, number | ReaderTokenInterface>()
			const prev = counted.get(key)
			if (prev === undefined) counted.set(key, number)
			else if (prev !== number) counted.set(key, 2)
		}
		return counted ?? NumberReader.#EMPTY_MAP
	}

	// Marks each number that is a date, time, age, year, address, or identifier rather than a quantity.
	#flagForeign(
		tokens: readonly ReaderTokenInterface[],
		index: number,
		token: ReaderTokenInterface,
		patch: {
			foreign?: ReaderMarks['foreign']
			phone?: boolean
			yearish?: boolean
			reference?: string
		},
	): void {
		const { money, percent, scaled, unreadable } = token.marks
		const plain = money !== true && percent !== true
		const lead = index > 0 ? tokens[index - 1] : undefined
		const before = lead?.lower
		const after = tokens[index + 1]?.lower
		const beyond = tokens[index + 2]?.lower
		const timed = this.#isTimeWord(tokens[index + 1])
		const opensLine = index === 0 || before === '\n'
		if (opensLine && plain && (after === '.' || after === ')')) patch.foreign = 'list'
		if (this.#isMonth(lead) || this.#isMonth(tokens[index + 1])) {
			patch.foreign = 'date'
		}
		if (
			after === 'am' ||
			after === 'pm' ||
			after === "o'clock" ||
			after === 'oclock' ||
			((after === 'a' || after === 'p') && beyond === '.' && tokens[index + 3]?.lower === 'm')
		) {
			patch.foreign = 'time'
		}
		if (after === 'old' || (timed && beyond === 'old')) {
			patch.foreign = 'age'
		}
		if (after === 'ago' || (timed && beyond === 'ago')) {
			patch.foreign = 'past'
		}
		if (before === 'every' && timed) patch.foreign = 'period'
		if (before === '#') patch.foreign = 'reference'
		if (!plain) return
		const earlier = this.#lowerBefore(tokens, index, 2)
		if (
			READER_WORDS.ageBefore.has(before ?? '') ||
			(earlier === 'i' && (before === 'am' || before === 'm')) ||
			((earlier === 'he' || earlier === 'she') && (before === 'is' || before === 's'))
		) {
			patch.foreign = 'age'
		}
		if (before === 'at' && (earlier === 'me' || earlier === 'us')) patch.foreign = 'phone'
		if (
			token.raw.length === 5 &&
			NumberReader.#ZIP_RE.test(token.raw) &&
			NumberReader.#STATE_RE.test(lead?.raw ?? '')
		) {
			patch.foreign = 'zip'
		}
		const nextWord = tokens[index + 1]
		if (
			nextWord?.form === 'word' &&
			this.#isCapitalCode(nextWord.raw.charCodeAt(0)) &&
			((tokens[index + 2]?.form === 'word' &&
				READER_WORDS.streets.has(tokens[index + 2]?.lower ?? '')) ||
				(tokens[index + 3]?.form === 'word' &&
					READER_WORDS.streets.has(tokens[index + 3]?.lower ?? '')))
		) {
			patch.foreign = 'address'
		}
		if (token.raw.length >= 7 && scaled !== true && NumberReader.#PHONE_RE.test(token.raw))
			patch.phone = true
		if (token.raw.length === 4 && scaled !== true && NumberReader.#YEAR_RE.test(token.raw)) {
			const nextIsHead = nextWord?.form === 'word' && !READER_WORDS.functions.has(nextWord.lower)
			if (unreadable === 'range' || (READER_WORDS.yearCues.has(before ?? '') && !nextIsHead)) {
				patch.foreign = 'year'
			} else patch.yearish = true
		}
		const refLimit = Math.min(3, index)
		for (let step = 1; step <= refLimit; step += 1) {
			const walked = tokens[index - step]
			if (walked === undefined) break
			if (walked.form === 'word' && READER_WORDS.references.has(walked.lower)) {
				patch.reference = walked.lower
				break
			}
			if (!READER_WORDS.referenceLinks.has(walked.lower)) break
		}
	}

	// Marks each number its writer states as inexact.
	#flagHedge(
		tokens: readonly ReaderTokenInterface[],
		sentences: Int32Array,
		index: number,
		sentence: number,
		patch: { hedged?: boolean },
	): void {
		const before = this.#lowerBefore(tokens, index, 1) ?? ''
		const earlier = this.#lowerBefore(tokens, index, 2) ?? ''
		const article = before === 'a' || before === 'an' || before === 'the'
		if (
			before === '~' ||
			READER_WORDS.hedgesBefore.has(before) ||
			(article && READER_WORDS.hedgesBefore.has(earlier)) ||
			NumberReader.#HEDGE_LEADS.get(before)?.has(earlier) === true ||
			NumberReader.#HEDGE_LEADS.get(earlier)?.has(this.#lowerBefore(tokens, index, 3) ?? '') ===
				true ||
			this.#hedgesAfter(tokens, index + 1) ||
			(tokens[index + 1]?.form === 'word' && this.#hedgesAfter(tokens, index + 2))
		) {
			patch.hedged = true
			return
		}
		const limit = Math.min(6, index)
		for (let steps = 1; steps <= limit; steps += 1) {
			const walked = tokens[index - steps]
			if (walked === undefined || (sentences[index - steps] ?? 0) !== sentence) return
			const leads = NumberReader.#DOUBT_LEADS.get(walked.lower)
			if (
				(leads !== undefined && leads.has(this.#lowerBefore(tokens, index, steps + 1) ?? '')) ||
				(steps <= 3 && READER_WORDS.hedgesNear.has(walked.lower))
			) {
				patch.hedged = true
				return
			}
		}
	}

	#hedgesAfter(tokens: readonly ReaderTokenInterface[], at: number): boolean {
		const lower = tokens[at]?.lower
		if (lower === undefined) return false
		if (READER_WORDS.hedgesAfter.has(lower)) return true
		const follows = NumberReader.#HEDGE_FOLLOWS.get(lower)
		return follows !== undefined && follows.has(tokens[at + 1]?.lower ?? '')
	}

	// Marks additive comparative or interval `bound` cues while keeping `hedged: true`.
	#flagBound(
		tokens: readonly ReaderTokenInterface[],
		sentences: Int32Array,
		index: number,
		token: ReaderTokenInterface,
		sentence: number,
		patch: { foreign?: ReaderMarks['foreign']; bound?: QuantityBound; hedged?: boolean },
	): void {
		const { value } = token.marks
		if (
			token.marks.bound !== undefined ||
			token.marks.unreadable !== undefined ||
			token.marks.foreign !== undefined ||
			patch.foreign !== undefined ||
			value === undefined ||
			!Number.isFinite(value)
		) {
			return
		}
		const w1 = index > 0 ? tokens[index - 1] : undefined
		const cued = w1?.form === 'word' && NumberReader.#BOUND_LEAD_ENDS.has(w1.lower)
		const w2 = cued && index > 1 ? tokens[index - 2] : undefined
		const w3 = cued && index > 2 ? tokens[index - 3] : undefined
		if (
			w3?.form === 'word' &&
			w2?.form === 'word' &&
			w1?.form === 'word' &&
			(sentences[index - 3] ?? 0) === sentence &&
			(sentences[index - 2] ?? 0) === sentence &&
			(sentences[index - 1] ?? 0) === sentence
		) {
			const bound = this.#matchLeadBound(`${w3.lower} ${w2.lower} ${w1.lower}`, value)
			if (bound !== undefined) {
				patch.bound = bound
				patch.hedged = true
				return
			}
		}
		if (
			w2?.form === 'word' &&
			w1?.form === 'word' &&
			(sentences[index - 2] ?? 0) === sentence &&
			(sentences[index - 1] ?? 0) === sentence
		) {
			const bound = this.#matchLeadBound(`${w2.lower} ${w1.lower}`, value)
			if (bound !== undefined) {
				patch.bound = bound
				patch.hedged = true
				return
			}
		}
		if (
			cued &&
			(sentences[index - 1] ?? 0) === sentence &&
			(w1.lower !== 'over' || !this.#isTimeWord(tokens[index + 1]))
		) {
			const bound = this.#matchLeadBound(w1.lower, value)
			if (bound !== undefined) {
				patch.bound = bound
				patch.hedged = true
				return
			}
		}

		if (
			!NumberReader.#BOUND_AFTER_STARTS.has(tokens[index + 1]?.lower ?? '') &&
			!NumberReader.#BOUND_AFTER_STARTS.has(tokens[index + 2]?.lower ?? '') &&
			!NumberReader.#BOUND_AFTER_STARTS.has(tokens[index + 3]?.lower ?? '')
		) {
			return
		}
		const maybeUnit = tokens[index + 1]
		const afterUnitPos =
			maybeUnit?.form === 'word' &&
			(sentences[index + 1] ?? 0) === sentence &&
			(parseQuantityUnit(maybeUnit.raw) !== undefined ||
				READER_WORDS.generalUnits.has(maybeUnit.canon))
				? index + 2
				: index + 1
		const scanPos =
			tokens[afterUnitPos]?.lower === ',' && (sentences[afterUnitPos] ?? 0) === sentence
				? afterUnitPos + 1
				: afterUnitPos
		const f1 = tokens[scanPos]
		const f2 = tokens[scanPos + 1]
		if (
			f1?.form === 'word' &&
			f2?.form === 'word' &&
			(sentences[scanPos] ?? 0) === sentence &&
			(sentences[scanPos + 1] ?? 0) === sentence
		) {
			const phrase2 = `${f1.lower} ${f2.lower}`
			const bound2: QuantityBound | undefined = NumberReader.#BOUND_AFTER_FROM_SET.has(phrase2)
				? { relation: 'from', minimum: value }
				: NumberReader.#BOUND_AFTER_TO_SET.has(phrase2)
					? { relation: 'to', maximum: value }
					: undefined
			if (bound2 !== undefined) {
				patch.bound = bound2
				patch.hedged = true
				return
			}
		}
		if (f1?.form === 'word' && (sentences[scanPos] ?? 0) === sentence) {
			const bound1: QuantityBound | undefined = NumberReader.#BOUND_AFTER_FROM_SET.has(f1.lower)
				? { relation: 'from', minimum: value }
				: NumberReader.#BOUND_AFTER_TO_SET.has(f1.lower)
					? { relation: 'to', maximum: value }
					: undefined
			if (bound1 !== undefined) {
				patch.bound = bound1
				patch.hedged = true
			}
		}
	}

	#matchLeadBound(phrase: string, value: number): QuantityBound | undefined {
		if (NumberReader.#BOUND_ABOVE_SET.has(phrase)) return { relation: 'above', minimum: value }
		if (NumberReader.#BOUND_BELOW_SET.has(phrase)) return { relation: 'below', maximum: value }
		if (NumberReader.#BOUND_FROM_SET.has(phrase)) return { relation: 'from', minimum: value }
		if (NumberReader.#BOUND_TO_SET.has(phrase)) return { relation: 'to', maximum: value }
		return undefined
	}

	// Marks each number a sentence dates, corrects, or negates.
	#flagSuspect(
		tokens: readonly ReaderTokenInterface[],
		index: number,
		patch: { suspect?: boolean },
	): void {
		const before = this.#lowerBefore(tokens, index, 1) ?? ''
		const earlier = this.#lowerBefore(tokens, index, 2) ?? ''
		// "It'll last 5 hours" and "put in 60 hours" use the same words as a dated value and state a current one.
		const verbLast = before === 'last' && READER_WORDS.verbLastBefore.has(earlier)
		if (READER_WORDS.suspectBefore.has(before) && !verbLast) patch.suspect = true
		if (
			READER_WORDS.offsetBefore.has(before) &&
			this.#isTimeWord(tokens[index + 1]) &&
			!READER_WORDS.putInBefore.has(earlier)
		) {
			patch.suspect = true
		}
		if (
			(tokens[index + 1]?.lower === 'last' && this.#isTimeWord(tokens[index + 2])) ||
			(tokens[index + 2]?.lower === 'last' && this.#isTimeWord(tokens[index + 3]))
		) {
			patch.suspect = true
		}
		const lim = Math.min(3, index)
		for (let step = 1; step <= lim; step += 1) {
			if (tokens[index - step]?.lower === 'been') {
				patch.suspect = true
				break
			}
		}
	}

	// Marks a rate stated over a period the message also counts: "40 hours a week for 2 weeks".
	#flagPeriod(
		tokens: readonly ReaderTokenInterface[],
		index: number,
		token: ReaderTokenInterface,
		sentence: number,
		counted: ReadonlyMap<string, number | ReaderTokenInterface>,
		patch: { composite?: boolean },
	): void {
		if (
			counted.size === 0 ||
			token.marks.money === true ||
			!READER_WORDS.generalUnits.has(tokens[index + 1]?.canon ?? '') ||
			!READER_WORDS.per.has(tokens[index + 2]?.lower ?? '')
		) {
			return
		}
		const period = tokens[index + 3]
		if (period === undefined || !READER_WORDS.calendarPeriods.has(period.canon)) return
		const others = counted.get(`${String(sentence)} ${period.canon}`)
		if (others !== undefined && (others === 2 || others !== token)) patch.composite = true
	}

	// === Leaves

	#project(
		token: ReaderTokenInterface,
		patch: Partial<ReaderMarks>,
		tokens: readonly ReaderTokenInterface[],
		text: string,
	): ReadNumber {
		const { marks } = token
		const { index = 0, sentence = 0, segment = 0 } = patch
		const unit = tokens[index + 1]
		const paired = marks.bound?.relation === 'between'
		const pairUpper = paired ? tokens[index + 2] : undefined
		const pairUnit = paired ? tokens[index + 3] : undefined
		const resolvedUnit =
			marks.unit ??
			(unit !== undefined && READER_WORDS.generalUnits.has(unit.canon) ? unit.canon : undefined)
		// A word token holds no space or dot, so its lowercase text is already a whole alias key.
		const unitDimension: QuantityDimension | undefined =
			marks.money === true
				? 'currency'
				: marks.percent === true
					? 'ratio'
					: marks.unit !== undefined
						? parseQuantityUnit(marks.unit)?.dimension
						: unit?.form === 'word'
							? QUANTITY_ALIASES[unit.lower]?.dimension
							: pairUpper?.marks.money === true
								? 'currency'
								: pairUpper?.marks.percent === true
									? 'ratio'
									: pairUnit?.form === 'word'
										? QUANTITY_ALIASES[pairUnit.lower]?.dimension
										: undefined
		// A value past what a number holds exactly is not read, whatever its digits say.
		const { value } = marks
		const exact = value !== undefined && Number.isSafeInteger(Math.trunc(value))
		const unreadable =
			marks.unreadable ?? (value !== undefined && !exact ? ('overflow' as const) : undefined)
		const foreign = patch.foreign ?? marks.foreign
		const reference = patch.reference ?? marks.reference
		const bound = patch.bound ?? marks.bound
		// Assigned in the order the record prints, because its serialized form is compared byte for byte.
		const reading: Pick<ReadNumber, 'raw' | 'start' | 'end'> & {
			-readonly [Key in keyof ReadNumber]?: ReadNumber[Key]
		} = { raw: text.slice(token.start, marks.end), start: token.start, end: marks.end }
		if (value !== undefined && unreadable === undefined) reading.value = value
		if (unreadable !== undefined) reading.unreadable = unreadable
		if (foreign !== undefined) reading.foreign = foreign
		if (marks.money === true) reading.money = true
		if (marks.percent === true) reading.percent = true
		if (marks.scaled === true) reading.scaled = true
		if (marks.word === true) reading.word = true
		if (marks.hedged === true || patch.hedged === true) reading.hedged = true
		if (patch.suspect === true) reading.suspect = true
		if (patch.changed === true) reading.changed = true
		if (patch.composite === true) reading.composite = true
		if (marks.loose === true) reading.loose = true
		if (marks.magnitude === true) reading.magnitude = true
		if (marks.weak === true) reading.weak = true
		if (marks.tail === true) reading.tail = true
		if (patch.yearish === true) reading.yearish = true
		if (patch.phone === true) reading.phone = true
		if (reference !== undefined) reading.reference = reference
		if (resolvedUnit !== undefined) reading.unit = resolvedUnit
		if (unitDimension !== undefined) reading.dimension = unitDimension
		if (bound !== undefined) reading.bound = bound
		this.#place(reading, sentence, segment)
		return reading
	}

	// Writes the last two required fields where the record prints them, which completes the reading.
	#place(
		reading: Pick<ReadNumber, 'raw' | 'start' | 'end'> & {
			-readonly [Key in keyof ReadNumber]?: ReadNumber[Key]
		},
		sentence: number,
		segment: number,
	): asserts reading is ReadNumber {
		reading.sentence = sentence
		reading.segment = segment
	}

	#numberToken(raw: string, start: number, end: number): ReaderTokenInterface {
		const lower = this.#lower(raw)
		return new ReaderToken({ form: 'number', raw, lower, canon: lower, start, end })
	}

	// A word token, which folds its own canonical form when a pass first asks for it.
	#wordToken(raw: string, lower: string, start: number): ReaderTokenInterface {
		return new ReaderToken({ form: 'word', raw, lower, start, end: start + raw.length })
	}

	// The canonical form of a word no token holds.
	#canon(word: string): string {
		return this.#wordToken(word, word.toLowerCase(), 0).canon
	}

	#lower(raw: string): string {
		for (let pos = 0; pos < raw.length; pos += 1) {
			const code = raw.charCodeAt(pos)
			if (code > 127 || this.#isCapitalCode(code)) return raw.toLowerCase()
		}
		return raw
	}

	#execSticky(sticky: RegExp, source: string, index: number): string | undefined {
		sticky.lastIndex = index
		return sticky.exec(source)?.[0]
	}

	#execStickyMatch(sticky: RegExp, source: string, index: number): RegExpExecArray | null {
		sticky.lastIndex = index
		return sticky.exec(source)
	}

	// Whether `\s` matches a code unit, compared by number because every character asks.
	#isSpaceCode(code: number): boolean {
		if (code < 0x1680) return code === 32 || (code >= 9 && code <= 13) || code === 0xa0
		if (code > 0x3000) return code === 0xfeff
		return (
			code === 0x1680 ||
			(code >= 0x2000 && code <= 0x200a) ||
			code === 0x2028 ||
			code === 0x2029 ||
			code === 0x202f ||
			code === 0x205f ||
			code === 0x3000
		)
	}

	// Whether a currency prefix can open here: a symbol, `us`, `c$`, or `a$` in either case.
	#opensCurrency(source: string, index: number, code: number): boolean {
		if (code === 36 || code === 8364 || code === 163 || code === 165) return true
		if (code === 117 || code === 85) {
			const next = source.charCodeAt(index + 1)
			return next === 115 || next === 83
		}
		return (
			(code === 99 || code === 67 || code === 97 || code === 65) &&
			source.charCodeAt(index + 1) === 36
		)
	}

	// Where the sentence punctuation closing a run starts, or the run's end without any.
	#punctuationStart(run: string): number {
		for (let end = run.length; end > 0; end -= 1) {
			const code = run.charCodeAt(end - 1)
			if (code !== 46 && code !== 44 && code !== 33 && code !== 63 && code !== 59 && code !== 58) {
				return end
			}
		}
		return 0
	}

	// Where a nonspace run ends, noting on the way whether it holds a digit.
	#scanRunEnd(source: string, start: number, limit: number): number {
		this.#runHasDigit = false
		for (let pos = start; pos < limit; pos += 1) {
			const code = source.charCodeAt(pos)
			if (code >= 48 && code <= 57) this.#runHasDigit = true
			else if ((code <= 32 || code > 127) && this.#isSpaceCode(code)) return pos
		}
		return limit
	}

	// Where the whitespace from one place ends, stopping at any newline because it is a mark.
	#spaceEnd(source: string, start: number): number {
		for (let pos = start; pos < source.length; pos += 1) {
			const code = source.charCodeAt(pos)
			if (code === 10 || !this.#isSpaceCode(code)) return pos
		}
		return source.length
	}

	#hasAsciiDigit(source: string, start: number, end: number): boolean {
		for (let pos = start; pos < end; pos += 1) {
			const c = source.charCodeAt(pos)
			if (c >= 48 && c <= 57) return true
		}
		return false
	}

	#scanWordAt(source: string, index: number): string | undefined {
		const len = source.length
		if (index >= len) return undefined
		const first = source.charCodeAt(index)
		if (!this.#isLetterCode(first)) return undefined
		this.#wordHasUpper = first <= 90
		for (let pos = index + 1; pos < len; pos += 1) {
			const c = source.charCodeAt(pos)
			if (c >= 97 && c <= 122) continue
			if (c >= 65 && c <= 90) {
				this.#wordHasUpper = true
				continue
			}
			if (c === 39 && pos + 1 < len && source.charCodeAt(pos - 1) !== 39) {
				const next = source.charCodeAt(pos + 1)
				if ((next >= 97 && next <= 122) || (next >= 65 && next <= 90)) continue
			}
			return source.slice(index, pos)
		}
		return source.slice(index, len)
	}

	#lowerBefore(
		tokens: readonly ReaderTokenInterface[],
		index: number,
		steps: number,
	): string | undefined {
		return index >= steps ? tokens[index - steps]?.lower : undefined
	}

	// Indexes `first_second` pairs by the word at `side`, so a lookup joins no strings.
	static #indexPairs(
		pairs: ReadonlySet<string>,
		side: 0 | 1,
	): ReadonlyMap<string, ReadonlySet<string>> {
		const index = new Map<string, Set<string>>()
		for (const pair of pairs) {
			const cut = pair.indexOf('_')
			const first = pair.slice(0, cut)
			const second = pair.slice(cut + 1)
			const key = side === 0 ? first : second
			const others = index.get(key) ?? new Set<string>()
			others.add(side === 0 ? second : first)
			index.set(key, others)
		}
		return index
	}

	#opensLine(source: string, index: number): boolean {
		for (let pos = index - 1; pos >= 0; pos -= 1) {
			const ch = source.charAt(pos)
			if (ch === '\n') return true
			if (ch !== ' ' && ch !== '\t') return false
		}
		return true
	}

	#hasEnclosedListBody(source: string, markerEnd: number): boolean {
		const nl = source.indexOf('\n', markerEnd)
		const rawTail = source.slice(markerEnd, nl === -1 ? source.length : nl)
		const tail = rawTail.endsWith('\r') ? rawTail.slice(0, -1) : rawTail
		const bodyMatch = NumberReader.#LIST_BODY_RE.exec(tail)
		if (bodyMatch?.[1] === undefined) return false
		if (NumberReader.#LIST_GAP_RE.test(tail)) return false
		const firstToken = NumberReader.#FIRST_RUN_RE.exec(bodyMatch[1])?.[0] ?? ''
		if (firstToken === '--' || firstToken.startsWith('--')) return false
		if (NumberReader.#AMOUNT_RE.test(firstToken)) return false
		const cleaned = firstToken.replace(NumberReader.#RUN_TAIL_RE, '')
		const lower = cleaned.toLowerCase()
		const canon = this.#canon(cleaned)
		if (
			NumberReader.#CURRENCY_CODE_RE.test(lower) ||
			parseQuantityUnit(cleaned) !== undefined ||
			READER_WORDS.generalUnits.has(canon) ||
			READER_WORDS.dollars.has(canon) ||
			READER_WORDS.foreignCurrency.has(canon) ||
			this.#units.has(lower) ||
			this.#units.has(canon)
		) {
			return false
		}
		return true
	}

	#isCapitalCode(code: number): boolean {
		return code >= 65 && code <= 90
	}

	#isLetterCode(code: number): boolean {
		return this.#isCapitalCode(code) || (code >= 97 && code <= 122)
	}

	#isTimeWord(token: ReaderTokenInterface | undefined): boolean {
		return token?.form === 'word' && READER_WORDS.timeUnits.has(token.canon)
	}

	#isMonth(token: ReaderTokenInterface | undefined): boolean {
		return (
			token?.form === 'word' &&
			READER_WORDS.months.has(token.lower) &&
			NumberReader.#MONTH_RE.test(token.raw)
		)
	}
}
