import { parseLiteralNumber, parseRecipe } from '@src/core'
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
	})
})
