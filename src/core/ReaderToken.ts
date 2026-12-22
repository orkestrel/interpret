import type {
	ReaderMarks,
	ReaderTokenForm,
	ReaderTokenInput,
	ReaderTokenInterface,
} from './types.js'
import { READER_WORDS } from './constants.js'

/**
 * Holds one scanned token, whose marks land on it as the reader's passes walk the sentence.
 *
 * @remarks
 * The number reader builds one token per scanned run from fields it has already read, so the
 * constructor takes them whole and checks none: it is the hot path of every scan.
 *
 * @example
 * ```ts
 * import { ReaderToken } from '@orkestrel/interpret'
 *
 * const token = new ReaderToken({ form: 'number', raw: '25', lower: '25', canon: '25', start: 4, end: 6 })
 * token.mark({ value: 25 })
 * token.marks.end // 6
 * token.marks.value // 25
 * ```
 */
export class ReaderToken implements ReaderTokenInterface {
	static readonly #SYNONYMS: ReadonlyMap<string, string> = new Map(
		Object.entries(READER_WORDS.synonyms),
	)

	readonly form: ReaderTokenForm
	readonly raw: string
	readonly lower: string
	readonly start: number
	readonly #end: number
	// Few passes read past a word's lowercase text, so its fold waits for its first use.
	#canon: string | undefined
	// Most tokens are words no pass marks or reads the marks of, so the record waits for its first use.
	#marks: ReaderMarks | undefined = undefined

	constructor(input: ReaderTokenInput) {
		this.form = input.form
		this.raw = input.raw
		this.lower = input.lower
		this.start = input.start
		this.#end = input.end
		this.#canon = input.canon
	}

	get canon(): string {
		this.#canon ??= this.form === 'word' ? this.#fold() : this.lower
		return this.#canon
	}

	get marks(): ReaderMarks {
		this.#marks ??= { end: this.#end, index: 0, sentence: 0, segment: 0 }
		return this.#marks
	}

	mark(marks: Partial<ReaderMarks>): void {
		this.#marks = { ...this.marks, ...marks }
	}

	// Maps a spelling variant to its canonical unit, and folds a regular plural.
	#fold(): string {
		const { lower: whole } = this
		// Every fold drops a final `s`, so any other ending is only ever a synonym.
		if (whole.charCodeAt(whole.length - 1) !== 115) {
			return ReaderToken.#SYNONYMS.get(whole) ?? whole
		}
		const lower = whole.endsWith("'s") ? whole.slice(0, -2) : whole
		const synonym = ReaderToken.#SYNONYMS.get(lower)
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
}
