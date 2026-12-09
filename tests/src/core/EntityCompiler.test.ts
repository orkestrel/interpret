import { numberShape, objectShape } from '@orkestrel/contract'
import { EntityCompiler, NumberReader, ReaderToken } from '@src/core'
import { describe, expect, it } from 'vitest'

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
})

describe('NumberReader', () => {
	it('reads each text on its own, whatever it read before', () => {
		const reader = new NumberReader()
		expect(reader.read('drift -0.8 m', { units: ['m'], signed: true })[0]?.value).toBe(-0.8)
		expect(reader.read('drift -0.8 m')[0]?.value).not.toBe(-0.8)
		expect(reader.read('$75k at 6%').map((number) => number.value)).toEqual([75000, 6])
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
		token.mark({ value: 25, index: 3 })
		expect(token.marks).toEqual({ end: 6, index: 3, sentence: 0, segment: 0, value: 25 })
		expect(input.end).toBe(6)
	})
})
