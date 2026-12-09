import type {
	ReaderMarks,
	ReaderTokenForm,
	ReaderTokenInput,
	ReaderTokenInterface,
} from './types.js'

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
	readonly form: ReaderTokenForm
	readonly raw: string
	readonly lower: string
	readonly canon: string
	readonly start: number
	#marks: ReaderMarks

	constructor(input: ReaderTokenInput) {
		this.form = input.form
		this.raw = input.raw
		this.lower = input.lower
		this.canon = input.canon
		this.start = input.start
		this.#marks = { end: input.end, index: 0, sentence: 0, segment: 0 }
	}

	get marks(): ReaderMarks {
		return this.#marks
	}

	mark(marks: Partial<ReaderMarks>): void {
		this.#marks = { ...this.#marks, ...marks }
	}
}
