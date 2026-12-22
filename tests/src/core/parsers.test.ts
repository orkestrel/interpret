import {
	createInterpretContext,
	createInterpretLedger,
	parseDecimalFraction,
	parseInterpretContextSnapshot,
	parseInterpretLedgerSnapshot,
	parseLiteralNumber,
	parseQuantityUnit,
	parseRecipe,
	QUANTITY_ALIASES,
	QUANTITY_UNITS,
} from '@src/core'
import { describe, expect, it } from 'vitest'
import { buildInterpretRecipe } from '../../setup.js'

// The interprets coercers — `parse*` returns `T | undefined` off-shape and
// never throws, so JSON intake stays total at the boundary.

describe('parseRecipe', () => {
	it('parses a valid JSON recipe and rejects invalid JSON / off-shape data', () => {
		const recipe = buildInterpretRecipe()
		expect(parseRecipe(JSON.stringify(recipe))).toEqual(recipe)
		expect(parseRecipe('not json')).toBeUndefined()
		expect(parseRecipe('{"id":"t1"}')).toBeUndefined()
	})
})

describe('parseLiteralNumber', () => {
	it('parses standard and localized comma-decimal numeric literals and rejects invalid tokens', () => {
		expect(parseLiteralNumber('$1,250.00')).toEqual({ value: 1250, percent: false })
		expect(parseLiteralNumber('-12.5%')).toEqual({ value: -12.5, percent: true })
		expect(parseLiteralNumber('1,500', false)).toEqual({ value: 1500, percent: false })
		expect(parseLiteralNumber('1,500', true)).toEqual({ value: 1.5, percent: false })
		expect(parseLiteralNumber('1.234,56', true)).toEqual({ value: 1234.56, percent: false })
		expect(parseLiteralNumber('--5')).toBeUndefined()
		expect(parseLiteralNumber('not-a-number')).toBeUndefined()
		expect(parseLiteralNumber('$1,250.00')).toEqual(parseLiteralNumber('$1,250.00'))
		expect(parseLiteralNumber('1.234,56', true)).toEqual(parseLiteralNumber('1.234,56', true))
		expect(parseLiteralNumber('2.500,75', false)).toBeUndefined()
	})
})

describe('parseQuantityUnit', () => {
	it('resolves every canonical lowercase QUANTITY_UNITS entry without case sensitivity', () => {
		expect(Object.keys(QUANTITY_UNITS)).toHaveLength(37)
		for (const key of Object.keys(QUANTITY_UNITS)) {
			const expected = QUANTITY_UNITS[key]
			expect(parseQuantityUnit(key.toUpperCase())).toEqual(expected)
		}
	})

	it('resolves common unit aliases and symbol forms', () => {
		expect(parseQuantityUnit('hrs')?.unit).toBe('hour')
		expect(parseQuantityUnit('mins')?.unit).toBe('minute')
		expect(parseQuantityUnit('km')?.unit).toBe('kilometer')
		expect(parseQuantityUnit('lb')?.unit).toBe('pound')
		expect(parseQuantityUnit('oz')?.unit).toBe('ounce')
		expect(parseQuantityUnit('gal')?.unit).toBe('gallon')
		expect(parseQuantityUnit('°C')?.unit).toBe('celsius')
		expect(parseQuantityUnit('fahrenheit')?.unit).toBe('fahrenheit')
	})

	it('reads every catalogued alias in any case, padded or dotted, to the same frozen unit', () => {
		expect(Object.isFrozen(QUANTITY_ALIASES)).toBe(true)
		expect(Object.keys(QUANTITY_ALIASES)).toContain('hrs')
		for (const [alias, unit] of Object.entries(QUANTITY_ALIASES)) {
			expect(parseQuantityUnit(alias)).toBe(unit)
			expect(parseQuantityUnit(`\t${alias.toUpperCase()}.. `)).toBe(unit)
			expect(QUANTITY_UNITS[unit.unit]).toBe(unit)
		}
		for (const word of ['', ' ', '...', 'constructor', '__proto__', 'cny']) {
			expect(parseQuantityUnit(word)).toBeUndefined()
		}
	})

	it('keeps its alias record unchanged through every way a caller could write it', () => {
		const before = Object.entries(QUANTITY_ALIASES)
		expect(Object.isFrozen(QUANTITY_ALIASES)).toBe(true)
		expect(Object.getPrototypeOf(QUANTITY_ALIASES)).toBe(null)
		expect(Reflect.set(QUANTITY_ALIASES, 'hrs', QUANTITY_UNITS.day)).toBe(false)
		expect(Reflect.deleteProperty(QUANTITY_ALIASES, 'hrs')).toBe(false)
		expect(Reflect.defineProperty(QUANTITY_ALIASES, 'zz', { value: QUANTITY_UNITS.day })).toBe(
			false,
		)
		expect(() => Object.assign(QUANTITY_ALIASES, { hrs: QUANTITY_UNITS.day })).toThrow(TypeError)
		expect(() => Reflect.apply(Map.prototype.clear, QUANTITY_ALIASES, [])).toThrow(TypeError)
		expect(Object.entries(QUANTITY_ALIASES)).toEqual(before)
		expect(parseQuantityUnit('hrs')?.unit).toBe('hour')
	})

	it('disambiguates overloaded short tokens by EntityMeasure context and guards bare in', () => {
		expect(parseQuantityUnit('pound')?.unit).toBe('pound')
		expect(parseQuantityUnit('pounds', { dimension: 'currency', unit: 'gbp' })?.unit).toBe('gbp')
		expect(parseQuantityUnit('m', { dimension: 'length', unit: 'meter' })?.unit).toBe('meter')
		expect(parseQuantityUnit('m', { dimension: 'duration', unit: 'minute' })?.unit).toBe('minute')
		expect(parseQuantityUnit('s', { dimension: 'duration', unit: 'second' })?.unit).toBe('second')
		expect(parseQuantityUnit('g', { dimension: 'mass', unit: 'gram' })?.unit).toBe('gram')
		expect(parseQuantityUnit('l', { dimension: 'volume', unit: 'liter' })?.unit).toBe('liter')
		expect(parseQuantityUnit('c', { dimension: 'temperature', unit: 'celsius' })?.unit).toBe(
			'celsius',
		)
		expect(parseQuantityUnit('f', { dimension: 'temperature', unit: 'fahrenheit' })?.unit).toBe(
			'fahrenheit',
		)
		expect(parseQuantityUnit('k', { dimension: 'temperature', unit: 'kelvin' })?.unit).toBe(
			'kelvin',
		)
		expect(parseQuantityUnit('in.')).toBeUndefined()
		expect(parseQuantityUnit('in.', { dimension: 'duration', unit: 'hour' })).toBeUndefined()
		expect(parseQuantityUnit('in.', { dimension: 'length', unit: 'meter' })?.unit).toBe('inch')
		expect(parseQuantityUnit('in')).toBeUndefined()
		for (const token of ['m', 's', 'g', 'l', 'c', 'f', 'k']) {
			expect(parseQuantityUnit(token)).toBeUndefined()
			expect(parseQuantityUnit(token, { dimension: 'count', unit: 'each' })).toBeUndefined()
		}
		for (const proto of ['toString', '__proto__', 'constructor', 'valueOf']) {
			expect(parseQuantityUnit(proto)).toBeUndefined()
		}
	})

	it('returns undefined for out-of-table or blank tokens', () => {
		for (const raw of ['', '   ', 'watt', 'kilowatt', 'sqft', 'acre', 'ton']) {
			expect(parseQuantityUnit(raw)).toBeUndefined()
		}
	})
})

describe('parseDecimalFraction', () => {
	it('parses decimal and scientific numeric strings into exact BigInt fractions and rejects out-of-range or off-shape inputs', () => {
		expect(parseDecimalFraction('0')).toEqual([0n, 1n])
		expect(parseDecimalFraction('-0')).toEqual([0n, 1n])
		expect(parseDecimalFraction('1.25')).toEqual([125n, 100n])
		expect(parseDecimalFraction('-40')).toEqual([-40n, 1n])
		expect(parseDecimalFraction('1e-7')).toEqual([1n, 10000000n])
		expect(parseDecimalFraction('1e41')).toBeUndefined()
		expect(parseDecimalFraction('1e-41')).toBeUndefined()
		expect(parseDecimalFraction('NaN')).toBeUndefined()
		expect(parseDecimalFraction('Infinity')).toBeUndefined()
		expect(parseDecimalFraction('')).toBeUndefined()
		expect(parseDecimalFraction('abc')).toBeUndefined()
	})
})

describe('snapshot parsers', () => {
	it('parses valid InterpretLedgerSnapshot and InterpretContextSnapshot JSON and rejects malformed input', () => {
		const ledger = createInterpretLedger()
		const ledgerJson = JSON.stringify(ledger.snapshot())
		expect(parseInterpretLedgerSnapshot(ledgerJson)).toEqual(ledger.snapshot())
		expect(parseInterpretLedgerSnapshot('not json')).toBeUndefined()
		expect(parseInterpretLedgerSnapshot('{"sequence":-1,"entries":[]}')).toBeUndefined()

		const context = createInterpretContext({ session: 's1', history: 2 })
		const contextJson = JSON.stringify(context.snapshot())
		expect(parseInterpretContextSnapshot(contextJson)).toEqual(context.snapshot())
		expect(parseInterpretContextSnapshot('not json')).toBeUndefined()
		expect(parseInterpretContextSnapshot('{}')).toBeUndefined()
		context.destroy()
	})
})
