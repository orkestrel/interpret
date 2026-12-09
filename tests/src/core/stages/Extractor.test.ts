import { Extractor, INTERPRET_TEXT_LIMIT, InterpretError, isInterpretError } from '@src/core'
import { captureError } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'

// The `Extractor` stage — recipe-agnostic: intent classification + raw
// number mining only, never entity assignment.

describe('Extractor', () => {
	it('meets the reader limit even without a normalizer', () => {
		const extractor = new Extractor()
		expect(extractor.extract(' '.repeat(INTERPRET_TEXT_LIMIT - 1) + '3').numbers).toEqual([3])
		expect(() => extractor.extract(' '.repeat(INTERPRET_TEXT_LIMIT) + '3')).toThrow(
			new InterpretError('TEXT_LIMIT', `Text exceeds ${INTERPRET_TEXT_LIMIT} UTF-16 units`),
		)
	})
	it('scans with its own numbers option, and with none admits no signed literal', () => {
		expect(new Extractor().extract('drift -0.8 m').numbers).not.toContain(-0.8)
		const signed = new Extractor({ numbers: { signed: true, units: ['m'] } })
		expect(signed.extract('drift -0.8 m').numbers).toEqual([-0.8])
		expect(signed.extract('drift -0.8 m').occurrences?.[0]?.unit).toBe('m')
		const refused = captureError(() => new Extractor({ numbers: { units: ['m2'] } }))
		expect(isInterpretError(refused) && refused.code).toBe('OPTIONS')
	})
	it('holds its own copy of the numbers option, so a caller changing the one it was handed changes nothing', () => {
		const options = { signed: true, units: ['m'] }
		const extractor = new Extractor({ numbers: options })
		const text = 'drift -0.8kg and 3 kg'
		const expected = new Extractor({ numbers: { signed: true, units: ['m'] } }).extract(text)
		const widened = new Extractor({ numbers: { signed: true, units: ['m', 'kg'] } }).extract(text)
		expect(widened).not.toEqual(expected)
		Reflect.apply(Array.prototype.push, options.units, ['kg'])
		expect(extractor.extract(text)).toEqual(expected)
	})
	it('records no fragments from unreadable grouping', () => {
		expect(new Extractor().extract('amount 3 000 000').numbers).toEqual([])
	})
	it('records a word form read exactly', () => {
		expect(new Extractor().extract('value six and a half').numbers).toEqual([6.5])
	})
	it('extracts raw numbers and classifies intent from caller vocabulary', () => {
		const extractor = new Extractor({
			actions: { calculate: 'compute' },
			domains: { rating: ['rate'] },
			defaults: false,
		})
		const result = extractor.extract('calculate my rate at 85')
		expect(result.numbers).toEqual([85])
		expect(result.intent).toEqual({ action: 'compute', domain: 'rating', confidence: 1 })
	})

	it('produces NO entities — extraction never assigns numbers to a recipe', () => {
		const extractor = new Extractor()
		const result = extractor.extract('age is 25, income was $50,000')
		expect(result.numbers).toEqual([25, 50000])
		expect(Object.keys(result)).not.toContain('entities')
	})

	it('classifies shipped action verbs by default without auto-classifying domains, and disables defaults when defaults is false', () => {
		const defaulted = new Extractor()
		expect(defaulted.extract('calculate my insurance at 85').intent).toEqual({
			action: 'calculate',
			confidence: 0.5,
		})
		const disabled = new Extractor({ defaults: false })
		expect(disabled.extract('calculate my rate at 85').intent).toEqual({ confidence: 0 })
		expect(disabled.extract('calculate my insurance at 85').intent).toEqual({ confidence: 0 })
	})

	it('reports numbers and intent confidence separately, storing no completeness of its own', () => {
		const extractor = new Extractor({ actions: { calculate: 'compute' }, defaults: false })
		const unnumbered = extractor.extract('calculate please')
		const unclassified = extractor.extract('85')
		const both = extractor.extract('calculate 85')

		expect(unnumbered.numbers).toEqual([])
		expect(unnumbered.intent.confidence).toBeGreaterThan(0)
		expect(unclassified.numbers).toEqual([85])
		expect(unclassified.intent.confidence).toBe(0)
		expect(both.numbers).toEqual([85])
		expect(both.intent.confidence).toBeGreaterThan(0)
		expect(Object.hasOwn(both, 'complete')).toBe(false)
	})

	it('is deterministic across repeated calls', () => {
		const extractor = new Extractor({
			actions: { calculate: 'compute' },
			domains: { rating: ['rate'] },
			defaults: false,
		})
		const text = 'calculate my rate at 85'
		expect(extractor.extract(text)).toEqual(extractor.extract(text))
	})

	it('refuses unknown keys and malformed option values with OPTIONS', () => {
		for (const bad of [{ extra: 1 }, null, { defaults: 1 }, { domains: { a: [1] } }]) {
			const error = captureError(() => Reflect.construct(Extractor, [bad]))
			expect(isInterpretError(error) && error.code).toBe('OPTIONS')
		}
	})

	it('yields conflicting default action keys to caller-declared domain keywords unless explicitly overridden in actions', () => {
		const rating = new Extractor({
			actions: { calculate: 'compute' },
			domains: { rating: ['quote'] },
		})
		expect(rating.extract('calculate my quote at 85')).toEqual({
			intent: { action: 'compute', domain: 'rating', confidence: 1 },
			numbers: [85],
			occurrences: [expect.objectContaining({ value: 85 })],
		})

		const audit = new Extractor({
			domains: { compliance: ['audit'] },
		})
		expect(audit.extract('review compliance audit')).toEqual({
			intent: { action: 'evaluate', domain: 'compliance', confidence: 1 },
			numbers: [],
			occurrences: [],
		})

		const explicitOverride = new Extractor({
			actions: { quote: 'price' },
			domains: { rating: ['quote'] },
		})
		expect(explicitOverride.extract('quote check').intent).toEqual({
			domain: 'rating',
			confidence: 0.5,
		})
	})

	it('keeps field nouns free of default action collisions and supports determine, inspect, and search', () => {
		const extractor = new Extractor()
		expect(extractor.extract('check my credit score').intent.action).toBe('check')
		expect(extractor.extract('check my mortgage rate').intent.action).toBe('check')
		expect(extractor.extract('compare house price').intent.action).toBe('compare')
		expect(extractor.extract('check total amount').intent.action).toBe('check')
		expect(extractor.extract('explain the sum').intent.action).toBe('explain')
		expect(extractor.extract('determine suitability').intent.action).toBe('evaluate')
		expect(extractor.extract('inspect hull length 18').intent.action).toBe('check')
		expect(extractor.extract('search records').intent.action).toBe('find')
	})
})
