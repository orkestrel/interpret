import type { Entity } from '@src/core'
import { Generator } from '@src/core'
import { describe, expect, it } from 'vitest'
import { buildInterpretRecipe, TRICKY_KEYS } from '../../../setup.js'

// The `Generator` stage — entity → field, every value as it stands, mean
// confidence, and a `FieldMapping` for EVERY subject field.

describe('Generator', () => {
	const generator = new Generator()

	it('maps an entity to its recipe field and builds the subject', () => {
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
		]
		const result = generator.generate(entities, recipe)
		expect(result.subject).toEqual({ value: 42 })
		expect(result.definition).toBe(recipe.definition)
		expect(result.mappings).toEqual([
			{
				field: 'value',
				entity: 'value',
				value: 42,
				provenance: { category: 'extracted' },
				confidence: 0.9,
			},
		])
		expect(result.confidence).toBe(0.9)
	})

	it('falls back to the entity name itself as the field when no mapping matches', () => {
		const recipe = buildInterpretRecipe({ mappings: [] })
		const entities: readonly Entity[] = [
			{ name: 'term', value: 12, provenance: { category: 'default' }, confidence: 1 },
		]
		const result = generator.generate(entities, recipe)
		expect(result.subject).toEqual({ term: 12 })
		expect(result.mappings[0]?.field).toBe('term')
	})

	it('keeps a single-element array, because the door has read it against the shape', () => {
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{
				name: 'value',
				value: [42],
				provenance: { category: 'extracted', detail: 'collect' },
				confidence: 0.9,
			},
		]
		const result = generator.generate(entities, recipe)
		expect(result.subject.value).toEqual([42])
	})

	it('keeps a multi-element numeric array as it stands, deriving no sibling field', () => {
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{
				name: 'value',
				value: [10, 20, 30],
				provenance: { category: 'extracted', detail: 'collect' },
				confidence: 0.9,
			},
		]
		const result = generator.generate(entities, recipe)
		expect(result.subject).toEqual({ value: [10, 20, 30] })
		expect(result.mappings).toHaveLength(1)
		expect(result.mappings[0]?.provenance.category).toBe('extracted')
	})

	it('writes a nested array mapping at its own path, deriving no sibling field', () => {
		const recipe = buildInterpretRecipe({
			mappings: [{ entity: 'value', aliases: [], field: ['address', 'amounts'] }],
		})
		const entities: readonly Entity[] = [
			{
				name: 'value',
				value: [10, 20, 30],
				provenance: { category: 'extracted', detail: 'collect' },
				confidence: 0.9,
			},
		]
		const result = generator.generate(entities, recipe)
		expect(result.subject).toEqual({ address: { amounts: [10, 20, 30] } })
		expect(result.mappings.map((mapping) => mapping.field)).toEqual([['address', 'amounts']])
	})

	it('leaves a multi-element NON-numeric array untouched', () => {
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{
				name: 'value',
				value: ['a', 'b'],
				provenance: { category: 'extracted' },
				confidence: 0.5,
			},
		]
		const result = generator.generate(entities, recipe)
		expect(result.subject).toEqual({ value: ['a', 'b'] })
		expect(result.mappings).toHaveLength(1)
	})

	it('emits a FieldMapping for EVERY field, including defaults and computed entries', () => {
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
			{ name: 'term', value: 12, provenance: { category: 'default' }, confidence: 1 },
			{
				name: 'monthly',
				value: 500,
				provenance: { category: 'computed' },
				confidence: 0.9,
			},
		]
		const result = generator.generate(entities, recipe)
		expect(result.mappings).toHaveLength(3)
		expect(result.mappings.map((mapping) => mapping.field).sort()).toEqual([
			'monthly',
			'term',
			'value',
		])
	})

	it('lands an entity on its own field before any mapping or its name', () => {
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{
				name: 'value',
				field: ['terms', 'rate'],
				value: 3,
				provenance: { category: 'default' },
				confidence: 1,
			},
		]
		const result = generator.generate(entities, recipe)
		expect(result.subject).toEqual({ terms: { rate: 3 } })
		expect(result.mappings[0]?.field).toEqual(['terms', 'rate'])
	})

	it('computes confidence as the mean of input entities, returning 0 for an empty set', () => {
		const recipe = buildInterpretRecipe()
		expect(generator.generate([], recipe).confidence).toBe(0)
		const entities: readonly Entity[] = [
			{ name: 'a', value: 1, provenance: { category: 'extracted' }, confidence: 1 },
			{ name: 'b', value: 2, provenance: { category: 'extracted' }, confidence: 0.5 },
		]
		expect(generator.generate(entities, buildInterpretRecipe({ mappings: [] })).confidence).toBe(
			0.75,
		)
	})

	it('assigns every TRICKY_KEYS value as a field path, refusing UNSAFE_FIELD_SEGMENTS (prototype-pollution defense)', () => {
		// UPDATED for the refactored `setField` semantics: `UNSAFE_FIELD_SEGMENTS`
		// (`@orkestrel/template`) refuses `__proto__` / `prototype` / `constructor` — not
		// only `__proto__` as the pre-refactor expectation pinned.
		const UNSAFE = new Set(['__proto__', 'prototype', 'constructor'])
		const observed = TRICKY_KEYS.map((key) => {
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: key }],
			})
			const entities: readonly Entity[] = [
				{
					name: 'value',
					value: 42,
					provenance: { category: 'extracted' },
					confidence: 1,
				},
			]
			const result = generator.generate(entities, recipe)
			const owned = Object.hasOwn(result.subject, key)
			return {
				key,
				owned,
				value: owned ? result.subject[key] : undefined,
				mapped: result.mappings[0]?.field,
			}
		})
		expect(observed).toEqual(
			TRICKY_KEYS.map((key) => ({
				key,
				owned: !UNSAFE.has(key),
				value: UNSAFE.has(key) ? undefined : 42,
				mapped: key,
			})),
		)
	})

	it('is deterministic across repeated calls', () => {
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{
				name: 'value',
				value: [10, 20, 30],
				provenance: { category: 'extracted' },
				confidence: 0.9,
			},
		]
		expect(generator.generate(entities, recipe)).toEqual(generator.generate(entities, recipe))
	})

	describe('immutability', () => {
		it('never mutates the input entities array or its element objects', () => {
			const recipe = buildInterpretRecipe()
			const entity: Entity = {
				name: 'value',
				value: 42,
				provenance: { category: 'extracted' },
				confidence: 0.9,
			}
			const entities = Object.freeze([entity])
			const before = structuredClone(entities)
			const result = generator.generate(entities, recipe)
			expect(entities).toEqual(before)
			expect(result.subject).not.toBe(entities)
		})

		it('never mutates a multi-element array entity value while building the subject', () => {
			const recipe = buildInterpretRecipe()
			const value = Object.freeze([10, 20, 30])
			const entities: readonly Entity[] = [
				{ name: 'value', value, provenance: { category: 'extracted' }, confidence: 0.9 },
			]
			const result = generator.generate(entities, recipe)
			// `value` stays frozen and unchanged (a mutation would throw under
			// strict mode / fail this equality) — the array is carried through,
			// never mutated in place, even though it is not deep-cloned.
			expect(value).toEqual([10, 20, 30])
			expect(result.subject.value).toEqual([10, 20, 30])
		})

		it('builds a fresh subject reference on every call — no shared mutable state across calls', () => {
			const recipe = buildInterpretRecipe()
			const entities: readonly Entity[] = [
				{ name: 'value', value: 1, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const first = generator.generate(entities, recipe)
			const second = generator.generate(entities, recipe)
			expect(first.subject).not.toBe(second.subject)
			expect(first.subject).toEqual(second.subject)
		})
	})
})
