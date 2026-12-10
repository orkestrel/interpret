import { isRecord, numberShape, objectShape } from '@orkestrel/contract'
import {
	createQuantitativeDefinition,
	createFactorGroup,
	createFieldFactor,
} from '@orkestrel/reason'
import {
	createInterpretLedger,
	InterpretContext,
	InterpretLedger,
	isInterpretError,
	parseInterpretLedgerSnapshot,
} from '@src/core'
import { captureError, requireValue } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import { buildInterpretation, buildInterpretRecipe } from '../../setup.js'

describe('InterpretLedger', () => {
	it('retains keyed (domain, recipe) facts beyond the ring buffer cap and contracts contested nested paths', () => {
		const definition = createQuantitativeDefinition('r1', 'R1', [
			createFactorGroup('g', 'sum', [createFieldFactor('age', ['applicant', 'age'])]),
		])
		const shape = objectShape({ applicant: objectShape({ age: numberShape() }) })
		const context = new InterpretContext({ history: 2 })
		const ledger = context.ledger
		expect(ledger).toBeDefined()

		const insurance = {
			id: 'ins',
			name: 'ins',
			domain: 'insurance',
			intents: ['calculate'],
			mappings: [{ entity: 'age', aliases: [], field: ['applicant', 'age'] }],
			computations: [],
			definition,
			shape,
		}
		const auto = {
			id: 'auto',
			name: 'auto',
			domain: 'automotive',
			intents: ['calculate'],
			mappings: [{ entity: 'age', aliases: [], field: ['applicant', 'age'] }],
			computations: [],
			definition,
			shape,
		}

		context.add({
			text: 'age 25',
			normalized: 'age 25',
			intent: { action: 'calculate', domain: 'insurance', confidence: 1 },
			recipe: 'ins',
			version: 1,
			entities: [{ name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 }],
			mappings: [],
			ambiguities: [],
			repairs: [],
			defaulted: [],
			prompt: '',
			stages: [],
			failures: [],
			confidence: 1,
			digest: 'd1',
		})

		// Push 2 unrelated domain turns to evict 'ins' from context.previous().
		for (const d of ['d2', 'd3']) {
			context.add({
				text: 'auto',
				normalized: 'auto',
				intent: { action: 'calculate', domain: 'automotive', confidence: 1 },
				recipe: 'auto',
				version: 1,
				entities: [
					{ name: 'age', value: 40, provenance: { category: 'extracted' }, confidence: 1 },
				],
				mappings: [],
				ambiguities: [],
				repairs: [],
				defaulted: [],
				prompt: '',
				stages: [],
				failures: [],
				confidence: 1,
				digest: d,
			})
		}

		expect(context.previous()).toHaveLength(2)
		expect(ledger.select(insurance)).toMatchObject([{ name: 'age', value: 25 }])
		expect(ledger.select(auto)).toMatchObject([{ name: 'age', value: 40 }])

		// Unreciped same-domain refusal contracts nested path ['applicant', 'age'].
		context.add({
			text: 'age 25 vs 30',
			normalized: 'age 25 vs 30',
			intent: { action: 'calculate', domain: 'insurance', confidence: 1 },
			entities: [],
			refusals: {
				items: [
					{ text: '"25"', start: 4, end: 6, reason: 'conflict', field: ['applicant', 'age'] },
				],
				omitted: 0,
			},
			mappings: [],
			ambiguities: [],
			repairs: [],
			defaulted: [],
			prompt: '',
			stages: [],
			failures: [],
			confidence: 1,
			digest: 'd4',
		})
		expect(ledger.select(insurance)).toEqual([])

		context.clear()
		expect(ledger.select(auto)).toEqual([])
		context.destroy()
	})

	it('constructs standalone, restores across JSON snapshot, and rejects malformed snapshot options', () => {
		const definition = createQuantitativeDefinition('r1', 'R1', [
			createFactorGroup('g', 'sum', [createFieldFactor('age', 'age')]),
		])
		const shape = objectShape({ age: numberShape() })
		const recipe = {
			id: 'ins',
			name: 'ins',
			domain: 'insurance',
			intents: ['calculate'],
			mappings: [{ entity: 'age', aliases: [], field: 'age' }],
			computations: [],
			definition,
			shape,
		}
		const ledger = createInterpretLedger()
		expect(ledger.count).toBe(0)
		ledger.record({
			text: 'age 29',
			normalized: 'age 29',
			intent: { action: 'calculate', domain: 'insurance', confidence: 1 },
			recipe: 'ins',
			version: 1,
			entities: [{ name: 'age', value: 29, provenance: { category: 'extracted' }, confidence: 1 }],
			mappings: [],
			ambiguities: [],
			repairs: [],
			defaulted: [],
			prompt: '',
			stages: [],
			failures: [],
			confidence: 1,
			digest: 'd1',
		})
		expect(ledger.count).toBe(1)

		const parsed = parseInterpretLedgerSnapshot(JSON.stringify(ledger.snapshot()))
		expect(parsed).toBeDefined()
		const restored = createInterpretLedger(parsed === undefined ? undefined : { snapshot: parsed })
		expect(restored.count).toBe(1)
		expect(restored.select(recipe)).toMatchObject([{ name: 'age', value: 29 }])

		restored.clear()
		expect(restored.count).toBe(0)

		const bad = captureError(() => {
			Reflect.construct(InterpretLedger, [{ snapshot: { sequence: 'bad', entries: [] } }])
		})
		expect(isInterpretError(bad) && bad.code === 'OPTIONS').toBe(true)
	})

	it('holds its own copy of a carried value, so a caller changing the one it was handed changes nothing', () => {
		const ledger = createInterpretLedger()
		const recipe = buildInterpretRecipe({
			id: 'tags',
			domain: 'tagging',
			mappings: [{ entity: 'tags', aliases: [], field: 'tags' }],
		})
		const tags = ['a', 'b']
		ledger.record(
			buildInterpretation({
				recipe: 'tags',
				intent: { action: 'calculate', domain: 'tagging', confidence: 1 },
				entities: [
					{ name: 'tags', value: tags, provenance: { category: 'extracted' }, confidence: 1 },
				],
			}),
		)
		tags.push('c')
		const [first] = ledger.select(recipe)
		Reflect.apply(Array.prototype.push, requireValue(first).value, ['d'])
		expect(ledger.select(recipe).map((entity) => entity.value)).toEqual([['a', 'b']])
	})

	it('carries a function by identity and copies the container that holds it', () => {
		const ledger = createInterpretLedger()
		const recipe = buildInterpretRecipe({
			id: 'handlers',
			domain: 'handling',
			mappings: [
				{ entity: 'handler', aliases: [], field: 'handler' },
				{ entity: 'bundle', aliases: [], field: 'bundle' },
			],
		})
		const bundle = { callback: Number, tags: ['x'] }
		ledger.record(
			buildInterpretation({
				recipe: 'handlers',
				intent: { action: 'calculate', domain: 'handling', confidence: 1 },
				entities: [
					{ name: 'handler', value: Number, provenance: { category: 'extracted' }, confidence: 1 },
					{ name: 'bundle', value: bundle, provenance: { category: 'extracted' }, confidence: 1 },
				],
			}),
		)
		bundle.tags.push('y')
		const selected = ledger.select(recipe)
		expect(selected.map((entity) => entity.name)).toEqual(['handler', 'bundle'])
		expect(requireValue(selected[0]).value).toBe(Number)
		const carried = requireValue(selected[1]).value
		expect(isRecord(carried) && carried.callback).toBe(Number)
		expect(isRecord(carried) && carried.tags).toEqual(['x'])
		expect(carried).not.toBe(bundle)
		if (!isRecord(carried)) throw new Error('Expected carried record')
		Reflect.set(carried, 'extra', true)
		const again = requireValue(ledger.select(recipe)[1]).value
		expect(isRecord(again) && again.extra).toBeUndefined()
	})

	it('snapshots a function-valued entity to JSON and restores it by identity', () => {
		const ledger = createInterpretLedger()
		const recipe = buildInterpretRecipe({
			id: 'handlers',
			domain: 'handling',
			mappings: [{ entity: 'handler', aliases: [], field: 'handler' }],
		})
		const token = Symbol('k')
		ledger.record(
			buildInterpretation({
				recipe: 'handlers',
				intent: { action: 'calculate', domain: 'handling', confidence: 1 },
				entities: [
					{ name: 'handler', value: Number, provenance: { category: 'extracted' }, confidence: 1 },
					{ name: 'token', value: token, provenance: { category: 'proposed' }, confidence: 1 },
				],
			}),
		)
		const snapshot = ledger.snapshot()
		expect(() => JSON.stringify(snapshot)).not.toThrow()
		const restored = createInterpretLedger({ snapshot })
		expect(restored.count).toBe(ledger.count)
		const selected = restored.select(recipe)
		expect(selected.map((entity) => entity.value)).toEqual([Number, token])
		expect(requireValue(selected[0]).value).toBe(Number)
		expect(requireValue(selected[1]).value).toBe(token)
	})

	it('holds its own copy of a proposed entity field path, so a caller changing either one changes nothing', () => {
		const ledger = createInterpretLedger()
		const recipe = buildInterpretRecipe({ id: 'tagging', domain: 'tagging', mappings: [] })
		const field = ['tags']
		ledger.record(
			buildInterpretation({
				recipe: 'tagging',
				intent: { action: 'calculate', domain: 'tagging', confidence: 1 },
				entities: [
					{ name: 'tags', field, value: 1, provenance: { category: 'proposed' }, confidence: 1 },
				],
			}),
		)
		field.push('x')
		const [first] = ledger.select(recipe)
		expect(requireValue(first).field).toEqual(['tags'])
		Reflect.apply(Array.prototype.push, requireValue(requireValue(first).field), ['y'])
		expect(ledger.select(recipe).map((entity) => entity.field)).toEqual([['tags']])
	})
})
