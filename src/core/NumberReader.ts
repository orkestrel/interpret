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
import {
	BOUND_CUES,
	INTERPRET_TEXT_LIMIT,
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
	static readonly #HAS_NUMBER_CANDIDATE_RE =
		/\d|(?<![a-z])(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|grand|mil|dozen|half|quarter|once|twice|thrice|couple|few|several|handful|dozens|hundreds|thousands|pair|trio)(?![a-z])/i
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
	static readonly #CORRECTION_SECOND_WORDS: ReadonlySet<string> = new Set(
		[...READER_WORDS.correctionPairs].map((pair) => pair.slice(pair.indexOf('_') + 1)),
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

	read(text: string, options?: NumberScanOptions): readonly ReadNumber[] {
		const resolved = resolveNumberScanOptions(options)
		this.#units = resolved.units
		this.#signed = resolved.signed
		if (text.length > INTERPRET_TEXT_LIMIT)
			throw new InterpretError('TEXT_LIMIT', `Text exceeds ${INTERPRET_TEXT_LIMIT} UTF-16 units`)
		try {
			if (!NumberReader.#HAS_NUMBER_CANDIDATE_RE.test(text)) return []
			const merged = this.#mergeNumbers(this.#scan(text))
			if (!merged.some((token) => token.form === 'number')) return []
			const tokens = this.#annotate(this.#markPairs(merged))
			const results: ReadNumber[] = []
			for (let idx = 0; idx < tokens.length; idx += 1) {
				const token = tokens[idx]
				if (token !== undefined && token.form === 'number') {
					results.push(this.#project(token, tokens, text))
				}
			}
			return results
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

	// === Scanner: text to raw tokens

	#scan(text: string): readonly ReaderTokenInterface[] {
		const source = /[\u2018\u2019\u2010-\u2015\u2212\u00a0]/.test(text)
			? text
					.replace(/[‘’]/g, "'")
					.replace(/[‐-―−]/g, '-')
					.replace(/ /g, ' ')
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

	#cleanedEndOffset(
		run: string,
		start: number,
		afterPunctEnd: number,
		stripClosers: boolean,
	): number {
		if (!stripClosers) return afterPunctEnd
		const matchedOffsets: number[] = []
		for (let pos = afterPunctEnd - 1; pos >= 0; pos -= 1) {
			const c = run.charAt(pos)
			if (c !== ')' && c !== ']') break
			if (!this.#matchedClose.has(start + pos)) break
			matchedOffsets.push(pos)
		}
		const candidateEnd = afterPunctEnd - matchedOffsets.length
		return candidateEnd < afterPunctEnd && !/[([)\]]/.test(run.slice(0, candidateEnd))
			? candidateEnd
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
		const char = source.charAt(index)
		if (index >= this.#boundary) {
			if (this.#close === 0 && (code === 40 || code === 91) && this.#opensLine(source, index)) {
				const enclosedEnd = this.#scanRunEnd(source, index, source.length)
				const enclosedRun = source.slice(index, enclosedEnd)
				const enclosedMatch =
					code === 40
						? /^\(([1-9]\d{0,2})\)$/.exec(enclosedRun)
						: /^\[([1-9]\d{0,2})\]$/.exec(enclosedRun)
				const digits = enclosedMatch?.[1]
				if (digits !== undefined && this.#hasEnclosedListBody(source, enclosedEnd)) {
					const markerEnd = enclosedEnd
					const closeChar = code === 40 ? ')' : ']'
					tokens.push(
						new ReaderToken({
							form: 'mark',
							raw: char,
							lower: char,
							canon: char,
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
				tokens.push(
					new ReaderToken({
						form: 'mark',
						raw: char,
						lower: char,
						canon: char,
						start: index,
						end: index + 1,
					}),
				)
				return index + 1
			}
			const rawRunEnd = this.#scanRunEnd(source, index, source.length)
			const rawHasDigit = this.#hasAsciiDigit(source, index, rawRunEnd)
			if (
				!rawHasDigit &&
				(this.#close === 0 ? code !== 42 && code !== 96 : true) &&
				!this.#canStartCurrency(code)
			) {
				const fastRunEnd = this.#close > index ? Math.min(rawRunEnd, this.#close) : rawRunEnd
				this.#boundary = Math.max(index + 1, fastRunEnd)
			} else {
				const rawRun = source.slice(index, rawRunEnd)
				if (this.#close === 0) {
					const listMatch =
						rawHasDigit && rawRun.length <= 4 && code >= 48 && code <= 57
							? /^(\d{1,3})([.)])$/.exec(rawRun)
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
							? /^(\*\*|\*|`)(.+?)\1([.,!?;)\]]*)$/.exec(rawRun)
							: null
					if (md?.[1] !== undefined && md[2] !== undefined && !/[*`()[\]\s]/.test(md[2])) {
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
							? (this.#signed
									? /^([\p{L}][\p{L}_'-]*)([:=,])([+-]?(?:\d|\.\d)[^:=]*)$/u
									: /^([\p{L}][\p{L}_'-]*)([:=,])(\d[^:=]*|\.\d[^:=]*)$/u
								).exec(rawRun)
							: null
					if (kv?.[1] !== undefined && kv[2] !== undefined) {
						const prefixEnd = index + kv[1].length
						tokens.push(this.#wordToken(kv[1], index, prefixEnd))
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
				const currency = this.#canStartCurrency(code)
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
				const hasDigit =
					currency === undefined && this.#close <= index
						? rawHasDigit
						: this.#hasAsciiDigit(source, index, runEnd)
				this.#boundary = Math.max(index + 1, runEnd)
				if (hasDigit) {
					const trimmedInner = run.replace(/[)\]]+[.,!?;:]*$/, '')
					const stripClosers = this.#close === 0 && !/[([)\]]/.test(trimmedInner)
					const punctEndMatch = /[.,!?;:]+$/.exec(run)
					const afterPunctEnd =
						punctEndMatch === null ? run.length : run.length - punctEndMatch[0].length
					const cleanedEndOffset = this.#cleanedEndOffset(run, start, afterPunctEnd, stripClosers)
					const cleanedRun = run.slice(0, cleanedEndOffset)
					const whole = source.slice(index, start + cleanedRun.length)
					if (this.#hasAsciiDigit(whole, 0, whole.length) && !this.#matchesAdmittedToken(whole)) {
						const token = this.#numberToken(whole, index, index + whole.length)
						token.mark({ unreadable: 'undeclared' })
						tokens.push(token)
						return token.marks.end
					}
				}
			}
		}
		if (code === 10) {
			tokens.push(
				new ReaderToken({
					form: 'mark',
					raw: char,
					lower: '\n',
					canon: '\n',
					start: index,
					end: index + 1,
				}),
			)
			return index + 1
		}
		if (this.#isSpaceCode(code) || code === 39 || code === 34) return index + 1
		if (
			this.#canStartCurrency(code) ||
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
		const word = this.#scanWordAt(source, index)
		if (word !== undefined) return this.#scanWord(source, index, word, tokens)
		if (code === 45) return this.#scanHyphen(source, index, tokens)
		const reading = char === '@' ? 'at' : char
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
		if (word.toLowerCase() === 'out' && READER_WORDS.workOut.has(tokens.at(-1)?.lower ?? '')) {
			tokens.pop()
			return end
		}
		tokens.push(this.#wordToken(word, index, end))
		// An abbreviation's dot ends the sentence only when a capital or the end of the text follows.
		if (source.charCodeAt(end) === 46 && READER_WORDS.abbreviations.has(word.toLowerCase())) {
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
		if (glued && this.#isLetter(source[at + 1])) {
			const next = this.#scanWordAt(source, at + 1)
			if (next === undefined) return at + 1
			const word = this.#wordToken(next, at + 1, at + 1 + next.length)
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
		const currency = this.#canStartCurrency(code)
			? this.#execSticky(NumberReader.#CURRENCY_RE, source, index)
			: undefined
		const signChar =
			currency === undefined && this.#signed && (code === 45 || code === 43)
				? source[index]
				: undefined
		const start = index + (currency?.length ?? (signChar === undefined ? 0 : 1))
		const digits = this.#execSticky(NumberReader.#DIGIT_RE, source, start)
		if (digits === undefined) return undefined
		const token = this.#numberToken(digits, index, start + digits.length)
		const rawValue = (signChar === '-' ? -1 : 1) * Number(digits.replace(/,/g, ''))
		token.mark({ value: rawValue === 0 ? 0 : rawValue })
		NumberReader.#GROUPED_RE.lastIndex = token.marks.end
		const grouped = NumberReader.#GROUPED_RE.exec(source)
		if (grouped !== null)
			token.mark({ unreadable: 'grouping', end: token.marks.end + grouped[0].length })
		if (currency !== undefined) token.mark({ money: true })
		if (
			currency !== undefined &&
			!READER_SHAPES.admitted.test(source.slice(index, start + digits.length))
		)
			token.mark({ unreadable: 'undeclared' })
		NumberReader.#PERCENT_RE.lastIndex = token.marks.end
		const percent = NumberReader.#PERCENT_RE.exec(source)
		if (percent !== null) {
			const afterPercentIdx = token.marks.end + percent[0].length
			NumberReader.#PERCENT_PUNCT_RE.lastIndex = afterPercentIdx
			if (
				afterPercentIdx === source.length ||
				this.#isSpaceCode(source.charCodeAt(afterPercentIdx)) ||
				NumberReader.#PERCENT_PUNCT_RE.test(source) ||
				(this.#close > 0 && afterPercentIdx === this.#close) ||
				this.#matchedClose.has(afterPercentIdx)
			) {
				token.mark({
					percent: true,
					end: afterPercentIdx,
					...(currency !== undefined ? { unreadable: 'undeclared' as const } : {}),
				})
			}
		}
		return token
	}

	#matchesDeclaredUnit(suffix: string): string | undefined {
		if (this.#units.size === 0) return undefined
		const cleaned = suffix.trim().toLowerCase().replace(/\.+$/u, '')
		if (cleaned === '') return undefined
		if (this.#units.has(cleaned)) {
			return /^[a-z]+$/iu.test(cleaned) ? this.#canon(cleaned) : cleaned
		}
		if (/^[a-z]+$/iu.test(cleaned)) {
			const canon = this.#canon(cleaned)
			if (this.#units.has(canon)) return canon
		}
		const qty = parseQuantityUnit(cleaned)
		if (qty !== undefined && this.#units.has(qty.unit)) return qty.unit
		return undefined
	}

	#matchesAdmittedToken(whole: string): boolean {
		if (READER_SHAPES.admitted.test(whole)) return true
		const match =
			/^(?<sign>[+-])?(?<num>(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?<hyphen>-)?(?<suffix>[^\d\s.,!?;()[\]:=/]+)?$/u.exec(
				whole,
			)
		if (match?.groups === undefined) return false
		const { sign, hyphen, suffix } = match.groups
		if (sign !== undefined && !this.#signed) return false
		if (suffix === undefined) return hyphen === undefined
		if (hyphen === '-' && !/^[\p{L}]+$/u.test(suffix)) return false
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
		const letters = this.#execSticky(NumberReader.#LETTERS_RE, tail, scanAt)
		if (letters !== undefined) {
			const suffix = letters.toLowerCase()
			if (suffix === 'ish') {
				token.mark({ end: start + letters.length, hedged: true })
				return
			}
			if (READER_WORDS.gluedScales.has(suffix)) {
				token.mark({ end: start + letters.length })
				this.#scale(token, this.#own(READER_SCALES.digit, suffix) ?? 1)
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
			(this.#own(READER_SCALES.units, token.lower) !== undefined ||
				this.#own(READER_SCALES.tens, token.lower) !== undefined)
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
		const unit = this.#own(READER_SCALES.units, word)
		if (unit !== undefined) {
			if (last === 'tens' && unit > 0 && unit < 10) {
				return this.#growCardinal({ part: part + unit, last: 'unit' })
			}
			return this.#growCardinal({ ...heard, part: part + unit, last: unit < 10 ? 'unit' : 'teen' })
		}
		const tens = this.#own(READER_SCALES.tens, word)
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
		const scale = this.#own(READER_SCALES.word, word)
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
			digits.push(this.#own(READER_SCALES.units, raw[index + 1 + digits.length]?.lower ?? '') ?? 0)
		}
		if (digits.length === 0) return undefined
		return { amount: Number(`0.${digits.join('')}`), next: index + 1 + digits.length }
	}

	#isDigitWord(token: ReaderTokenInterface | undefined): boolean {
		const unit = token?.form === 'word' ? this.#own(READER_SCALES.units, token.lower) : undefined
		return unit !== undefined && unit < 10
	}

	// A number written in words at this position, or undefined. Loose words read as unreadable.
	#readWordNumber(
		raw: readonly ReaderTokenInterface[],
		index: number,
	): WordNumberResult | undefined {
		const token = raw[index]
		if (token === undefined) return undefined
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
				this.#own(READER_SCALES.word, next?.lower ?? '') !== undefined)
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
					this.#own(READER_SCALES.word, part.lower) !== undefined || part.lower === 'hundred',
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
		const whole = this.#own(READER_SCALES.word, scale)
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
			/^[1-9]\d{0,2}\.\d{3}$/.test(token.raw)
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
		const scale = this.#own(READER_SCALES.digit, word)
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
				(this.#own(READER_SCALES.digit, followAfterWord) !== undefined ||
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

	#mergeNumbers(raw: readonly ReaderTokenInterface[]): readonly ReaderTokenInterface[] {
		const merged: ReaderTokenInterface[] = []
		this.#at = 0
		while (this.#at < raw.length) this.#at = this.#mergeAt(raw, this.#at, merged)
		return merged
	}

	// Merges the token at one place, and answers where the next one starts.
	#mergeAt(
		raw: readonly ReaderTokenInterface[],
		index: number,
		merged: ReaderTokenInterface[],
	): number {
		const token = raw[index]
		if (token === undefined) return raw.length
		if (token.form === 'word') {
			const parsed = this.#readWordNumber(raw, index)
			if (parsed !== undefined) {
				merged.push(parsed.token)
				return this.#absorbUnits(raw, parsed.next - 1, parsed.token)
			}
		}
		if (token.form === 'number' && token.marks.foreign === undefined) {
			merged.push(token)
			return this.#absorbUnits(raw, index, token)
		}
		merged.push(token)
		return index + 1
	}

	// Pairs of numbers that together state no single value: ranges, alternatives, and dimensions.
	#markPairs(tokens: readonly ReaderTokenInterface[]): readonly ReaderTokenInterface[] {
		for (const [index, first] of tokens.entries()) {
			if (first.form !== 'number') continue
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
			const between = joiner === 'and' && tokens[index - 1]?.lower === 'between'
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
		return tokens
	}

	// === Flags: what the words around a number say about it

	#annotate(tokens: readonly ReaderTokenInterface[]): readonly ReaderTokenInterface[] {
		const len = tokens.length
		const sentences = new Int32Array(len)
		const corrected = new Set<number>()
		const changed = new Set<number>()
		const compound = new Set<number>()
		const numbers: number[] = []
		const state = { sentence: 0, segment: 0 }
		for (let index = 0; index < len; index += 1) {
			const token = tokens[index]
			if (token === undefined) continue
			const before = index > 0 ? tokens[index - 1] : undefined
			if (before !== undefined) {
				const ended = this.#endsSentence(before)
				if (ended) {
					state.sentence += 1
					state.segment += 1
				} else if (READER_WORDS.segmentMarks.has(before.lower)) {
					state.segment += 1
				}
			}
			const { sentence } = state
			sentences[index] = sentence
			if (token.form === 'number') {
				token.mark({ index, sentence, segment: state.segment })
				numbers.push(index)
				continue
			}
			const { lower } = token
			if (READER_WORDS.corrections.has(lower) && !(lower === 'old' && this.#isTimeWord(before))) {
				corrected.add(sentence)
			}
			if (
				NumberReader.#CORRECTION_SECOND_WORDS.has(lower) &&
				READER_WORDS.correctionPairs.has(this.#pair(before?.lower, lower))
			) {
				corrected.add(sentence)
			}
			const after = index + 1 < len ? tokens[index + 1]?.lower : undefined
			if (lower === 'sorry' && after !== 'to' && after !== 'for') corrected.add(sentence)
			if (READER_WORDS.changes.has(lower)) changed.add(sentence)
			if (READER_WORDS.compositeCues.has(lower)) compound.add(sentence)
		}
		if (numbers.length === 0) return tokens
		const counted = this.#findCountedPeriods(tokens, numbers, sentences)
		for (let nIdx = 0; nIdx < numbers.length; nIdx += 1) {
			const index = numbers[nIdx]
			if (index === undefined) continue
			const token = tokens[index]
			if (token === undefined) continue
			const sentence = sentences[index] ?? 0
			const patch: {
				foreign?: ReaderMarks['foreign']
				phone?: boolean
				yearish?: boolean
				reference?: string
				hedged?: boolean
				bound?: QuantityBound
				suspect?: boolean
				changed?: boolean
				composite?: boolean
			} = {}
			this.#flagForeign(tokens, index, token, patch)
			this.#flagHedge(tokens, sentences, index, sentence, patch)
			this.#flagBound(tokens, sentences, index, token, sentence, patch)
			this.#flagSuspect(tokens, index, patch)
			this.#flagPeriod(tokens, index, token, sentence, counted, patch)
			if (corrected.has(sentence)) patch.suspect = true
			if (changed.has(sentence)) patch.changed = true
			if (compound.has(sentence)) patch.composite = true
			if (
				patch.foreign !== undefined ||
				patch.phone !== undefined ||
				patch.yearish !== undefined ||
				patch.reference !== undefined ||
				patch.hedged !== undefined ||
				patch.bound !== undefined ||
				patch.suspect !== undefined ||
				patch.changed !== undefined ||
				patch.composite !== undefined
			) {
				token.mark({
					...(patch.foreign === undefined ? {} : { foreign: patch.foreign }),
					...(patch.phone === undefined ? {} : { phone: patch.phone }),
					...(patch.yearish === undefined ? {} : { yearish: patch.yearish }),
					...(patch.reference === undefined ? {} : { reference: patch.reference }),
					...(patch.hedged === undefined ? {} : { hedged: patch.hedged }),
					...(patch.bound === undefined ? {} : { bound: patch.bound }),
					...(patch.suspect === undefined ? {} : { suspect: patch.suspect }),
					...(patch.changed === undefined ? {} : { changed: patch.changed }),
					...(patch.composite === undefined ? {} : { composite: patch.composite }),
				})
			}
		}
		return tokens
	}

	// Which numbers count each period in each sentence: "for 2 weeks", "over 3 months".
	#findCountedPeriods(
		tokens: readonly ReaderTokenInterface[],
		numbers: readonly number[],
		sentences: Int32Array,
	): ReadonlyMap<string, number | ReaderTokenInterface> {
		const counted = new Map<string, number | ReaderTokenInterface>()
		for (let nIdx = 0; nIdx < numbers.length; nIdx += 1) {
			const index = numbers[nIdx]
			if (index === undefined) continue
			const number = tokens[index]
			const unit = tokens[index + 1]
			if (
				number === undefined ||
				unit === undefined ||
				!READER_WORDS.countedOver.has(tokens[index - 1]?.lower ?? '')
			) {
				continue
			}
			const key = `${String(sentences[index] ?? 0)} ${unit.canon}`
			const prev = counted.get(key)
			if (prev === undefined) counted.set(key, number)
			else if (prev !== number) counted.set(key, 2)
		}
		return counted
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
		const before = tokens[index - 1]?.lower
		const after = tokens[index + 1]?.lower
		const beyond = tokens[index + 2]?.lower
		const opensLine = index === 0 || before === '\n'
		if (opensLine && plain && (after === '.' || after === ')')) patch.foreign = 'list'
		if (this.#isMonth(tokens[index - 1]) || this.#isMonth(tokens[index + 1])) {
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
		if (after === 'old' || (this.#isTimeWord(tokens[index + 1]) && beyond === 'old')) {
			patch.foreign = 'age'
		}
		if (after === 'ago' || (this.#isTimeWord(tokens[index + 1]) && beyond === 'ago')) {
			patch.foreign = 'past'
		}
		if (before === 'every' && this.#isTimeWord(tokens[index + 1])) patch.foreign = 'period'
		if (before === '#') patch.foreign = 'reference'
		if (!plain) return
		const earlier = tokens[index - 2]?.lower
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
			/^\d{5}$/.test(token.raw) &&
			/^[A-Z]{2}$/.test(tokens[index - 1]?.raw ?? '')
		) {
			patch.foreign = 'zip'
		}
		const nextWord = tokens[index + 1]
		if (
			nextWord?.form === 'word' &&
			/^[A-Z]/.test(nextWord.raw) &&
			((tokens[index + 2]?.form === 'word' &&
				READER_WORDS.streets.has(tokens[index + 2]?.lower ?? '')) ||
				(tokens[index + 3]?.form === 'word' &&
					READER_WORDS.streets.has(tokens[index + 3]?.lower ?? '')))
		) {
			patch.foreign = 'address'
		}
		if (token.raw.length >= 7 && scaled !== true && /^\d{7,}$/.test(token.raw)) patch.phone = true
		if (token.raw.length === 4 && scaled !== true && /^(?:19|20)\d{2}$/.test(token.raw)) {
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
		const before = tokens[index - 1]?.lower ?? ''
		const earlier = tokens[index - 2]?.lower
		const article = before === 'a' || before === 'an' || before === 'the'
		if (
			before === '~' ||
			READER_WORDS.hedgesBefore.has(before) ||
			(article && READER_WORDS.hedgesBefore.has(earlier ?? ''))
		) {
			patch.hedged = true
		}
		if (
			READER_WORDS.hedgePairs.has(this.#pair(earlier, before)) ||
			READER_WORDS.hedgePairs.has(this.#pair(tokens[index - 3]?.lower, earlier))
		) {
			patch.hedged = true
		}
		const limit = Math.min(6, index)
		for (let steps = 0; steps < limit; steps += 1) {
			const pos = index - 1 - steps
			const walked = tokens[pos]
			if (walked === undefined || (sentences[pos] ?? 0) !== sentence) break
			const prior = tokens[pos - 1]?.lower
			if (READER_WORDS.doubtPairs.has(this.#pair(prior, walked.lower))) patch.hedged = true
			if (steps < 3 && READER_WORDS.hedgesNear.has(walked.lower)) patch.hedged = true
		}
		const after1 = tokens[index + 1]
		if (after1 !== undefined) {
			if (
				READER_WORDS.hedgesAfter.has(after1.lower) ||
				READER_WORDS.hedgeAfterPairs.has(this.#pair(after1.lower, tokens[index + 2]?.lower))
			) {
				patch.hedged = true
			}
			if (after1.form === 'word') {
				const after2 = tokens[index + 2]?.lower
				if (
					READER_WORDS.hedgesAfter.has(after2 ?? '') ||
					READER_WORDS.hedgeAfterPairs.has(this.#pair(after2, tokens[index + 3]?.lower))
				) {
					patch.hedged = true
				}
			}
		}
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
		const w1 = tokens[index - 1]
		const w2 = tokens[index - 2]
		const w3 = tokens[index - 3]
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
			w1?.form === 'word' &&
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
		const before = tokens[index - 1]?.lower ?? ''
		const earlier = tokens[index - 2]?.lower ?? ''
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
		tokens: readonly ReaderTokenInterface[],
		text: string,
	): ReadNumber {
		const { marks } = token
		const unit = tokens[marks.index + 1]
		const pairUpper = marks.bound?.relation === 'between' ? tokens[marks.index + 2] : undefined
		const pairUnit = marks.bound?.relation === 'between' ? tokens[marks.index + 3] : undefined
		const resolvedUnit =
			marks.unit ??
			(unit !== undefined && READER_WORDS.generalUnits.has(unit.canon) ? unit.canon : undefined)
		const unitDimension: QuantityDimension | undefined =
			marks.money === true
				? 'currency'
				: marks.percent === true
					? 'ratio'
					: marks.unit !== undefined
						? parseQuantityUnit(marks.unit)?.dimension
						: unit?.form === 'word'
							? parseQuantityUnit(unit.raw)?.dimension
							: pairUpper?.marks.money === true
								? 'currency'
								: pairUpper?.marks.percent === true
									? 'ratio'
									: pairUnit?.form === 'word'
										? parseQuantityUnit(pairUnit.raw)?.dimension
										: undefined
		// A value past what a number holds exactly is not read, whatever its digits say.
		const exact = marks.value !== undefined && Number.isSafeInteger(Math.trunc(marks.value))
		return {
			raw: text.slice(token.start, marks.end),
			start: token.start,
			end: marks.end,
			...(exact && marks.value !== undefined && marks.unreadable === undefined
				? { value: marks.value }
				: {}),
			...(marks.unreadable !== undefined
				? { unreadable: marks.unreadable }
				: marks.value !== undefined && !exact
					? { unreadable: 'overflow' as const }
					: {}),
			...(marks.foreign === undefined ? {} : { foreign: marks.foreign }),
			...(marks.money === true ? { money: true } : {}),
			...(marks.percent === true ? { percent: true } : {}),
			...(marks.scaled === true ? { scaled: true } : {}),
			...(marks.word === true ? { word: true } : {}),
			...(marks.hedged === true ? { hedged: true } : {}),
			...(marks.suspect === true ? { suspect: true } : {}),
			...(marks.changed === true ? { changed: true } : {}),
			...(marks.composite === true ? { composite: true } : {}),
			...(marks.loose === true ? { loose: true } : {}),
			...(marks.magnitude === true ? { magnitude: true } : {}),
			...(marks.weak === true ? { weak: true } : {}),
			...(marks.tail === true ? { tail: true } : {}),
			...(marks.yearish === true ? { yearish: true } : {}),
			...(marks.phone === true ? { phone: true } : {}),
			...(marks.reference === undefined ? {} : { reference: marks.reference }),
			...(resolvedUnit === undefined ? {} : { unit: resolvedUnit }),
			...(unitDimension === undefined ? {} : { dimension: unitDimension }),
			...(marks.bound === undefined ? {} : { bound: marks.bound }),
			sentence: marks.sentence,
			segment: marks.segment,
		}
	}

	#numberToken(raw: string, start: number, end: number): ReaderTokenInterface {
		const lower = raw.toLowerCase()
		return new ReaderToken({ form: 'number', raw, lower, canon: lower, start, end })
	}

	#wordToken(raw: string, start: number, end: number): ReaderTokenInterface {
		const lower = raw.toLowerCase()
		return new ReaderToken({
			form: 'word',
			raw,
			lower,
			canon: this.#canonLower(lower),
			start,
			end,
		})
	}

	// Lowercases, maps a spelling variant to its canonical unit, and folds a regular plural.
	#canon(word: string): string {
		return this.#canonLower(word.toLowerCase())
	}

	#canonLower(rawLower: string): string {
		const lower = rawLower.endsWith("'s") ? rawLower.slice(0, -2) : rawLower
		const synonym = this.#own(READER_WORDS.synonyms, lower)
		if (synonym !== undefined) return synonym
		if (lower.length <= 3 || lower.endsWith('ss') || lower.endsWith('us') || lower.endsWith('is')) {
			return lower
		}
		if (lower.endsWith('ies')) return `${lower.slice(0, -3)}y`
		if (
			lower.endsWith('xes') ||
			lower.endsWith('ches') ||
			lower.endsWith('shes') ||
			lower.endsWith('sses')
		) {
			return lower.slice(0, -2)
		}
		if (lower.endsWith('s')) return lower.slice(0, -1)
		return lower
	}

	#own<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
		return Object.hasOwn(table, key) ? table[key] : undefined
	}

	#execSticky(sticky: RegExp, source: string, index: number): string | undefined {
		sticky.lastIndex = index
		return sticky.exec(source)?.[0]
	}

	#execStickyMatch(sticky: RegExp, source: string, index: number): RegExpExecArray | null {
		sticky.lastIndex = index
		return sticky.exec(source)
	}

	#isSpaceCode(code: number): boolean {
		if (code < 128) return code === 32 || (code >= 9 && code <= 13)
		return /\s/.test(String.fromCharCode(code))
	}

	#canStartCurrency(code: number): boolean {
		return (
			code === 36 ||
			code === 8364 ||
			code === 163 ||
			code === 165 ||
			code === 117 ||
			code === 85 ||
			code === 99 ||
			code === 67 ||
			code === 97 ||
			code === 65
		)
	}

	#scanRunEnd(source: string, start: number, limit: number): number {
		for (let pos = start; pos < limit; pos += 1) {
			if (this.#isSpaceCode(source.charCodeAt(pos))) return pos
		}
		return limit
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
		if (!((first >= 97 && first <= 122) || (first >= 65 && first <= 90))) return undefined
		for (let pos = index + 1; pos < len; pos += 1) {
			const c = source.charCodeAt(pos)
			if ((c >= 97 && c <= 122) || (c >= 65 && c <= 90)) continue
			if (c === 39 && pos + 1 < len && source.charCodeAt(pos - 1) !== 39) {
				const next = source.charCodeAt(pos + 1)
				if ((next >= 97 && next <= 122) || (next >= 65 && next <= 90)) continue
			}
			return source.slice(index, pos)
		}
		return source.slice(index, len)
	}

	#pair(first: string | undefined, second: string | undefined): string {
		return `${first ?? ''}_${second ?? ''}`
	}

	#endsSentence(token: ReaderTokenInterface): boolean {
		return token.lower === '\n' || READER_WORDS.sentenceEnds.has(token.lower)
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
		const bodyMatch = /^[ \t]+(\S.*)$/.exec(tail)
		if (bodyMatch?.[1] === undefined) return false
		if (/^[ \t]{2,}[(\d+-]/.test(tail)) return false
		const firstToken = /^\S+/.exec(bodyMatch[1])?.[0] ?? ''
		if (firstToken === '--' || firstToken.startsWith('--')) return false
		if (/^[%$€£¥]/.test(firstToken)) return false
		const cleaned = firstToken.replace(/[.,;:!?)]+$/, '')
		const lower = cleaned.toLowerCase()
		const canon = this.#canon(cleaned)
		if (
			/^(?:usd|eur|gbp|cad|aud|chf|jpy|cny)$/.test(lower) ||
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

	#isLetter(char: string | undefined): boolean {
		return char !== undefined && /[a-z]/i.test(char)
	}

	#isTimeWord(token: ReaderTokenInterface | undefined): boolean {
		return token?.form === 'word' && READER_WORDS.timeUnits.has(token.canon)
	}

	#isMonth(token: ReaderTokenInterface | undefined): boolean {
		return (
			token?.form === 'word' &&
			READER_WORDS.months.has(token.lower) &&
			/^[A-Z][a-z]/.test(token.raw)
		)
	}
}
