import { numberShape, objectShape } from '@orkestrel/contract'
import { EntityCompiler, NumberReader, ReaderToken, compileEntities } from '@src/core'
import type { EntityCompilation } from '@src/core'
import { describe, expect, it } from 'vitest'
import {
	BLOCKED_READING,
	NESTED_READING,
	SPACED_LONG_TEXT,
	SPACED_READINGS,
	WIDE_GAP_READINGS,
} from '../../setup.js'

// The entity compiler, the number reader, and the reader token: each is a class of the
// barrel, and the compiler serves any number of sequential calls.

describe('EntityCompiler', () => {
	const mappings = [{ entity: 'age', aliases: [], field: 'age' }]
	const shape = objectShape({ age: numberShape() })

	it('serves sequential calls without leaking an earlier call or changing its result', () => {
		const compiler = new EntityCompiler()
		const reader = new NumberReader()
		const first = compiler.execute(reader.read('age 25'), mappings, 'age 25', shape)
		const second = compiler.execute(reader.read('age 30'), mappings, 'age 30', shape)
		expect(first.entities.map((entity) => entity.value)).toEqual([25])
		expect(second.entities.map((entity) => entity.value)).toEqual([30])
		expect(second.entities).not.toBe(first.entities)
		expect(
			compiler.execute(reader.read('age 41'), mappings, 'age 41', shape).entities,
		).toHaveLength(1)
		expect(first.entities.map((entity) => entity.value)).toEqual([25])
		expect(second.entities.map((entity) => entity.value)).toEqual([30])
	})

	it('starts each call without the refusals and the claims of the last', () => {
		const compiler = new EntityCompiler()
		const reader = new NumberReader()
		const refused = compiler.execute(reader.read('age 25 3'), mappings, 'age 25 3', shape)
		expect(refused.refusals).toBeDefined()
		const clean = compiler.execute(reader.read('age 25'), mappings, 'age 25', shape)
		expect(clean.refusals).toBeUndefined()
		expect(clean.entities.map((entity) => entity.value)).toEqual([25])
		expect(compiler.execute([], [], '', shape)).toEqual({ entities: [] })
	})

	it.each(SPACED_READINGS)(
		'reads %j after a longer text exactly as a fresh compiler does',
		(text) => {
			const reader = new NumberReader()
			const reused = new EntityCompiler()
			reused.execute(reader.read(SPACED_LONG_TEXT), mappings, SPACED_LONG_TEXT, shape)
			const warmed = reused.execute(reader.read(text), mappings, text, shape)
			const fresh = new EntityCompiler().execute(reader.read(text), mappings, text, shape)
			expect(warmed).toEqual(fresh)
		},
	)

	it('keeps the plain reading after a longer text and after a shorter one', () => {
		const reader = new NumberReader()
		const compiler = new EntityCompiler()
		compiler.execute(reader.read(SPACED_LONG_TEXT), mappings, SPACED_LONG_TEXT, shape)
		const short = compiler.execute(reader.read('age 25'), mappings, 'age 25', shape)
		const again = compiler.execute(reader.read('age 25'), mappings, 'age 25', shape)
		expect(short.entities.map((entity) => entity.value)).toEqual([25])
		expect(again).toEqual(short)
	})

	it.each(SPACED_READINGS)(
		'compiles %j the same through compileEntities, whatever compiled before it',
		(text) => {
			const reader = new NumberReader()
			const numbers = reader.read(text)
			const expected = new EntityCompiler().execute(numbers, mappings, text, shape)
			const first = compileEntities(numbers, mappings, text, shape)
			compileEntities(reader.read(SPACED_LONG_TEXT), mappings, SPACED_LONG_TEXT, shape)
			const second = compileEntities(numbers, mappings, text, shape)
			expect(first).toEqual(expected)
			expect(second).toEqual(expected)
			expect(second).not.toBe(first)
		},
	)

	it.each(SPACED_READINGS.filter((text) => /^age\s+25$/.test(text)))(
		'assigns 25 across the lone gap %j, after a longer text too',
		(text) => {
			const reader = new NumberReader()
			const compiler = new EntityCompiler()
			compiler.execute(reader.read(SPACED_LONG_TEXT), mappings, SPACED_LONG_TEXT, shape)
			const result = compiler.execute(reader.read(text), mappings, text, shape)
			expect(result.entities.map((entity) => entity.value)).toEqual([25])
			expect(result.refusals).toBeUndefined()
		},
	)

	it('refuses a blocked gap after a longer text exactly as before it', () => {
		const reader = new NumberReader()
		const compiler = new EntityCompiler()
		const before = compiler.execute(reader.read(BLOCKED_READING), mappings, BLOCKED_READING, shape)
		compiler.execute(reader.read(SPACED_LONG_TEXT), mappings, SPACED_LONG_TEXT, shape)
		const after = compiler.execute(reader.read(BLOCKED_READING), mappings, BLOCKED_READING, shape)
		expect(before.entities).toEqual([])
		expect(after).toEqual(before)
	})

	it('keeps a blocked gap refused while a call nested in an input accessor reuses the scratch', () => {
		const reader = new NumberReader()
		const nested: EntityCompilation[] = []
		// Warm the shared scratch to the long text, so a nested call that skipped the guard would
		// reuse the very buffer the outer call views instead of growing a new one.
		compileEntities(reader.read(SPACED_LONG_TEXT), mappings, SPACED_LONG_TEXT, shape)
		// The nested text holds spaces at offsets 3 to 5: written over the outer call's prefix counts,
		// they make the outer gap `# ` look as clean as spaces, and the outer call would assign 25.
		const trapped = reader.read(BLOCKED_READING).map((number) =>
			Object.defineProperty({ ...number }, 'start', {
				enumerable: true,
				get: () => {
					nested.push(compileEntities(reader.read(NESTED_READING), mappings, NESTED_READING, shape))
					return number.start
				},
			}),
		)
		const outer = compileEntities(trapped, mappings, BLOCKED_READING, shape)
		expect(nested.length).toBeGreaterThan(0)
		expect(nested.map((inner) => inner.entities.map((entity) => entity.value))).toEqual(
			nested.map(() => [25]),
		)
		expect(outer.entities).toEqual([])
		expect(
			compileEntities(reader.read(BLOCKED_READING), mappings, BLOCKED_READING, shape).entities,
		).toEqual([])
	})

	it.each(WIDE_GAP_READINGS)(
		'assigns 25 across a gap of 34 non-ASCII spaces, past the 32-unit fallback, in %j',
		(text) => {
			const reader = new NumberReader()
			const result = new EntityCompiler().execute(reader.read(text), mappings, text, shape)
			expect(result.entities.map((entity) => entity.value)).toEqual([25])
			expect(result.refusals).toBeUndefined()
		},
	)
})

describe('NumberReader', () => {
	it('reads each text on its own, whatever it read before', () => {
		const reader = new NumberReader()
		expect(reader.read('drift -0.8 m', { units: ['m'], signed: true })[0]?.value).toBe(-0.8)
		expect(reader.read('drift -0.8 m')[0]?.value).not.toBe(-0.8)
		expect(reader.read('$75k at 6%').map((number) => number.value)).toEqual([75000, 6])
	})

	it('remembers frozen options and reads live ones again after a change', () => {
		const reader = new NumberReader()
		const frozen = Object.freeze({ units: Object.freeze(['kg']), signed: true })
		expect(reader.read('-5kg', frozen)[0]).toMatchObject({ value: -5, unit: 'kg' })
		expect(reader.read('-5kg', frozen)[0]).toMatchObject({ value: -5, unit: 'kg' })

		// A frozen record over a live list still changes when the list does.
		const units = ['kg']
		const shallow = Object.freeze({ units })
		expect(reader.read('6box', shallow)[0]?.value).toBeUndefined()
		units.push('box')
		expect(reader.read('6box', shallow)[0]).toMatchObject({ value: 6, unit: 'box' })

		const state = { signed: false }
		const accessor = Object.freeze(
			Object.defineProperty({}, 'signed', { get: () => state.signed, enumerable: true }),
		)
		expect(reader.read('-5', accessor)[0]?.value).toBeUndefined()
		state.signed = true
		expect(reader.read('-5', accessor)[0]?.value).toBe(-5)
	})
})

describe('ReaderToken', () => {
	it('is built from one input and takes marks without changing the input', () => {
		const input = { form: 'number', raw: '25', lower: '25', canon: '25', start: 4, end: 6 } as const
		const token = new ReaderToken(input)
		expect([token.form, token.raw, token.lower, token.canon, token.start]).toEqual([
			'number',
			'25',
			'25',
			'25',
			4,
		])
		expect(token.marks).toEqual({ end: 6, index: 0, sentence: 0, segment: 0 })
		const before = token.marks
		token.mark({ value: 25, index: 3 })
		expect(before).toEqual({ end: 6, index: 0, sentence: 0, segment: 0 })
		expect(token.marks).toEqual({ end: 6, index: 3, sentence: 0, segment: 0, value: 25 })
		expect(input.end).toBe(6)
	})

	it('keeps a canon it is given and otherwise folds a word to its canonical unit or singular', () => {
		const given = new ReaderToken({
			form: 'word',
			raw: 'Hours',
			lower: 'hours',
			canon: 'given',
			start: 0,
			end: 5,
		})
		expect(given.canon).toBe('given')
		const folds = [
			['hrs', 'hour'],
			['weeks', 'week'],
			["week's", 'week'],
			['companies', 'company'],
			['boxes', 'box'],
			['inches', 'inch'],
			['classes', 'class'],
			['glass', 'glass'],
			['status', 'status'],
			['basis', 'basis'],
			['gas', 'gas'],
			['box', 'box'],
		] as const
		for (const [lower, canon] of folds) {
			const token = new ReaderToken({
				form: 'word',
				raw: lower,
				lower,
				start: 0,
				end: lower.length,
			})
			expect([lower, token.canon, token.canon]).toEqual([lower, canon, canon])
		}
		const mark = new ReaderToken({ form: 'mark', raw: '@', lower: 'ats', start: 0, end: 1 })
		expect(mark.canon).toBe('ats')
	})
})
