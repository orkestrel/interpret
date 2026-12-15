import {
	computeTextSpan,
	INTERPRET_TEXT_LIMIT,
	isInterpretError,
	isTextEdit,
	Normalizer,
} from '@src/core'
import { captureError } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'

// The `Normalizer` stage — `.claude/rules/tests.md` § Test contract: same
// inputs → same outputs, so every
// scenario double-invokes to pin run-twice determinism directly.

describe('Normalizer', () => {
	it('accepts the UTF-16 boundary and refuses one unit beyond before whitespace cleanup', () => {
		const normalizer = new Normalizer()
		expect(INTERPRET_TEXT_LIMIT).toBe(65_536)
		const boundary = '😀'.repeat(32_768)
		expect(normalizer.normalize(boundary).text).toBe(boundary)
		const error = captureError(() => normalizer.normalize(`${boundary} `))
		expect(isInterpretError(error)).toBe(true)
		expect(error).toMatchObject({ code: 'TEXT_LIMIT' })
	})
	it('merges caller maps OVER the neutral built-in defaults', () => {
		const normalizer = new Normalizer({ corrections: { teh: 'the' } })
		const result = normalizer.normalize("can't teh stop")
		expect(result.text).toBe('cannot the stop')
		expect(result.changes).toEqual([
			{ from: "can't", to: 'cannot' },
			{ from: 'teh', to: 'the' },
		])
	})

	it('applies contractions → abbreviations → corrections, in that pinned order', () => {
		const normalizer = new Normalizer({
			abbreviations: { yr: 'year' },
			corrections: { cannot: 'CANNOT' },
		})
		// "can't" expands to "cannot" through the built-in contraction FIRST, so the
		// later correction stage (targeting "cannot") sees the already-expanded
		// text and fires too — proving sequencing, not independent maps.
		const result = normalizer.normalize("can't wait 1 yr")
		expect(result.text).toBe('CANNOT wait 1 year')
		expect(result.changes.map((change) => change.from)).toEqual(["can't", 'yr', 'cannot'])
	})

	it('is word-boundary safe — "in" never matches inside "information"', () => {
		const normalizer = new Normalizer({ corrections: { in: 'IN' } })
		expect(normalizer.normalize('information about in').text).toBe('information about IN')
	})

	it('matches a map key holding regex metacharacters literally', () => {
		const normalizer = new Normalizer({ abbreviations: { 'e.g': 'for example' } })
		expect(normalizer.normalize('egg')).toEqual({ text: 'egg', changes: [] })
		expect(normalizer.normalize('see e.g this')).toEqual({
			text: 'see for example this',
			changes: [{ from: 'e.g', to: 'for example' }],
			edits: [{ raw: { start: 4, end: 7 }, normalized: { start: 4, end: 15 } }],
		})
	})

	it('collapses whitespace after every substitution, with no change entry for it', () => {
		const normalizer = new Normalizer()
		const result = normalizer.normalize('  a    b  ')
		expect(result.text).toBe('a b')
		expect(result.changes).toEqual([])
		expect(result.edits).toEqual([
			{ raw: { start: 0, end: 2 }, normalized: { start: 0, end: 0 } },
			{ raw: { start: 3, end: 7 }, normalized: { start: 1, end: 2 } },
			{ raw: { start: 8, end: 10 }, normalized: { start: 3, end: 3 } },
		])
	})

	it('records no changes when no map key matches', () => {
		const normalizer = new Normalizer()
		const result = normalizer.normalize('hello world')
		expect(result.text).toBe('hello world')
		expect(result.changes).toEqual([])
	})

	it('is deterministic across repeated calls', () => {
		const normalizer = new Normalizer({ corrections: { teh: 'the' } })
		const text = "can't teh stop"
		expect(normalizer.normalize(text)).toEqual(normalizer.normalize(text))
	})

	it('expands the shipped neutral English contractions by default and skips them when defaults is false', () => {
		const defaulted = new Normalizer()
		expect(defaulted.normalize("I'm sure they're ready and couldn't wait, let's go").text).toBe(
			'i am sure they are ready and could not wait, let us go',
		)
		const disabled = new Normalizer({ defaults: false, contractions: { "can't": 'can not' } })
		expect(disabled.normalize("I'm sure can't").text).toBe("I'm sure can not")
		expect(new Normalizer({ defaults: false }).normalize("can't stop")).toEqual({
			text: "can't stop",
			changes: [],
		})
	})

	it('expands typographic right single quotes identically to ASCII apostrophes and expands modal contractions', () => {
		const normalizer = new Normalizer()
		expect(normalizer.normalize('I’m 29 and can’t wait')).toEqual({
			text: 'i am 29 and cannot wait',
			changes: [
				{ from: "can't", to: 'cannot' },
				{ from: "i'm", to: 'i am' },
			],
			edits: [
				{ raw: { start: 0, end: 3 }, normalized: { start: 0, end: 4 } },
				{ raw: { start: 11, end: 16 }, normalized: { start: 12, end: 18 } },
			],
		})
		expect(
			normalizer.normalize("that'll help, there'll be news, who'll go, what'll happen, shan't wait")
				.text,
		).toBe('that will help, there will be news, who will go, what will happen, shall not wait')
	})

	it('refuses unknown keys and non-record option bags with OPTIONS', () => {
		for (const bad of [{ extra: true }, 'bad', { defaults: 'yes' }, { contractions: { a: 1 } }]) {
			const refused = captureError(() => Reflect.construct(Normalizer, [bad]))
			expect(isInterpretError(refused) && refused.code).toBe('OPTIONS')
		}
	})

	it('preserves raw spans on re-edited changed segments and treats $& literally', () => {
		const chainNormalizer = new Normalizer({ corrections: { will: 'shall' } })
		const chain = chainNormalizer.normalize("won't go")
		expect(chain.text).toBe('shall not go')
		expect(chain.edits).toEqual([{ raw: { start: 0, end: 5 }, normalized: { start: 0, end: 9 } }])

		const trimmedAbbr = new Normalizer({ abbreviations: { amt: '  amount' } }).normalize('amt 50')
		expect(trimmedAbbr.text).toBe('amount 50')
		expect(trimmedAbbr.edits).toEqual([
			{ raw: { start: 0, end: 3 }, normalized: { start: 0, end: 6 } },
		])

		const literalDollar = new Normalizer({ corrections: { cost: '$&!' } }).normalize('cost is high')
		expect(literalDollar.text).toBe('$&! is high')
	})

	it('scales deterministically near INTERPRET_TEXT_LIMIT under single-pass defaults and handles fallback rules', () => {
		const singlePass = new Normalizer()
		const unit = "I'm ready and can't stop. "
		const largeText = unit.repeat(2500).trimEnd()
		expect(largeText.length).toBe(64_999)
		const first = singlePass.normalize(largeText)
		const second = singlePass.normalize(largeText)
		expect(second).toEqual(first)
		expect(first.changes).toEqual([
			{ from: "can't", to: 'cannot' },
			{ from: "i'm", to: 'i am' },
		])
		expect(first.edits).toHaveLength(5000)

		const chainedStage = new Normalizer({
			defaults: false,
			corrections: { alpha: 'beta', beta: 'gamma', '@fee': 'at-fee' },
		})
		const chainedResult = chainedStage.normalize('alpha and call@fee today')
		expect(chainedResult.text).toBe('gamma and callat-fee today')
		expect(chainedResult.changes).toEqual([
			{ from: 'alpha', to: 'beta' },
			{ from: 'beta', to: 'gamma' },
			{ from: '@fee', to: 'at-fee' },
		])

		const overlapping = new Normalizer({
			defaults: false,
			contractions: { 'b c': 'X', 'a b': 'Y' },
		}).normalize('a b c')
		expect(overlapping.text).toBe('a X')
		expect(overlapping.changes).toEqual([{ from: 'b c', to: 'X' }])

		const boundaryPhrase = new Normalizer({
			defaults: false,
			contractions: { foo: 'a', 'a bar': 'baz' },
		}).normalize('foo bar')
		expect(boundaryPhrase.text).toBe('baz')

		const multiWordChain = new Normalizer({
			defaults: false,
			abbreviations: { ny: 'new york', 'new york city': 'NYC' },
		}).normalize('ny city')
		expect(multiWordChain.text).toBe('NYC')

		const mergedWithDefaults = new Normalizer({
			contractions: { 'is ready': 'all set' },
		}).normalize("it's ready")
		expect(mergedWithDefaults.text).toBe('it all set')

		const apostropheChain = new Normalizer({
			defaults: false,
			contractions: { x: 'don', "don't": 'do not' },
		}).normalize("x't")
		expect(apostropheChain.text).toBe('do not')

		const reverseApostropheOverlap = new Normalizer({
			defaults: false,
			contractions: { "b'c": 'Y', "a'b": 'X' },
		}).normalize("a'b'c")
		expect(reverseApostropheOverlap.text).toBe("a'Y")
	})
})

describe('Normalizer (layout pre-stage)', () => {
	it('keeps default flat normalization unchanged and rejects > 65_536 UTF-16 units', () => {
		const flat = new Normalizer()
		const simple = flat.normalize("I'm ready")
		expect(simple.document).toBeUndefined()
		expect(simple.interrupted).toBeUndefined()
		const oversized = `${'hello '.repeat(11_000)}`
		const thrown = captureError(() => flat.normalize(oversized))
		expect(isInterpretError(thrown) && thrown.code).toBe('TEXT_LIMIT')
	})

	it('normalizes per structural unit, isolates outline markers, unwraps wraps/hyphens, and maps exact UTF-16 spans', () => {
		const raw = [
			'5) 14934',
			'6) Speci-',
			'   fication weight: 120 kg',
			'',
			'Net weight',
			'95 kg',
			'',
			'42 kg -- Tare weight',
			'',
			'Metric   Value',
			'Height   180 cm',
		].join('\n')
		const normalizer = new Normalizer({ layout: true })
		const result = normalizer.normalize(raw)
		expect(result.document?.structure).toBe('document')
		expect(result.interrupted).toBeUndefined()
		expect(result.text).toBe(
			[
				'14934',
				'Specification weight: 120 kg',
				'Net weight: 95 kg',
				'Tare weight: 42 kg',
				'Metric: Value',
				'Height: 180 cm',
			].join('\n'),
		)
		for (const edit of result.edits ?? []) {
			expect(isTextEdit(edit)).toBe(true)
		}
		const edits = result.edits ?? []
		const idx14934 = result.text.indexOf('14934')
		expect(
			raw.slice(
				computeTextSpan({ start: idx14934, end: idx14934 + 5 }, edits).start,
				computeTextSpan({ start: idx14934, end: idx14934 + 5 }, edits).end,
			),
		).toBe('14934')
		const idxSpec = result.text.indexOf('Specification')
		const mappedSpec = computeTextSpan(
			{ start: idxSpec, end: idxSpec + 'Specification'.length },
			edits,
		)
		expect(raw.slice(mappedSpec.start, mappedSpec.end)).toBe('Speci-\n   fication')
		const idx95 = result.text.indexOf('95 kg')
		const mapped95 = computeTextSpan({ start: idx95, end: idx95 + '95 kg'.length }, edits)
		expect(raw.slice(mapped95.start, mapped95.end)).toBe('95 kg')
		const idx180 = result.text.indexOf('180 cm')
		const mapped180 = computeTextSpan({ start: idx180, end: idx180 + '180 cm'.length }, edits)
		expect(raw.slice(mapped180.start, mapped180.end)).toBe('180 cm')
	})

	it('rejects interrupted stacked blocks fail-closed by default and admits them only on opt-in', () => {
		const raw = [
			'Gross Weight',
			'Tare Weight',
			'See schedule B for carrier adjustments.',
			'',
			'120 kg',
			'42 kg',
			'',
			'Final check complete.',
		].join('\n')
		const closed = new Normalizer({ layout: true }).normalize(raw)
		expect(closed.interrupted).toBe(true)
		expect(closed.document?.structure).toBe('document')
		expect(closed.text).toBe('Final check complete.')

		const open = new Normalizer({ layout: { interrupted: true } }).normalize(raw)
		expect(open.interrupted).toBe(true)
		expect(open.text).toBe('Gross Weight: 120 kg\nTare Weight: 42 kg\nFinal check complete.')
	})

	it('normalizes > 65_536 UTF-16 multi-page documents per unit while still refusing an oversized single unit', () => {
		const page = '5) Gross weight: 120 kg\n\nNet weight\n80 kg\n\nSummary section line.\n\n'
		const largeDoc = page.repeat(1200)
		expect(largeDoc.length).toBeGreaterThan(INTERPRET_TEXT_LIMIT)
		const normalizer = new Normalizer({ layout: true, corrections: { section: 'unit' } })
		const result = normalizer.normalize(largeDoc)
		expect(result.document?.structure).toBe('document')
		expect(result.changes).toEqual([{ from: 'section', to: 'unit' }])
		expect(
			result.text.startsWith('Gross weight: 120 kg\nNet weight: 80 kg\nSummary unit line.'),
		).toBe(true)

		const hugeParagraph = 'word '.repeat(14_000)
		const thrown = captureError(() => normalizer.normalize(hugeParagraph))
		expect(isInterpretError(thrown) && thrown.code).toBe('TEXT_LIMIT')
	})

	it('preserves decimal lines such as 9.7 meters and 35.2 percent when layout normalization is enabled', () => {
		const raw = '2.1 Overview\n9.7 meters\n35.2 percent;\n\nGross weight: 120 kg'
		const result = new Normalizer({ layout: true }).normalize(raw)
		expect(result.text).toBe('Overview\n9.7 meters 35.2 percent;\nGross weight: 120 kg')
	})
})
