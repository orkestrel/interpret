import type { Entity, Intent, ProvenanceCategory } from '@src/core'
import {
	arrayShape,
	numberShape,
	objectShape,
	optionalShape,
	stringShape,
} from '@orkestrel/contract'
import {
	createAtom,
	createConstant,
	createLogicalDefinition,
	createOperation,
	createRule,
	createVariable,
} from '@orkestrel/reason'
import {
	buildSubject,
	Clarifier,
	createInterpretLedger,
	InterpretContext,
	isInterpretError,
	Narrator,
} from '@src/core'
import { captureError, requireValue } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	buildCarriedEntity,
	buildInterpretation,
	buildInterpretRecipe,
	buildProposedEntity,
	buildStatedEntity,
	buildSuppliedEntity,
	seedInterpretContext,
	UNCOMPILABLE_SHAPE,
} from '../../../setup.js'

// The `Clarifier` stage — carry-over, the door's defaults, computed fields (topological,
// gap-on-cycle), and what the door refuses as ambiguities. Drives a REAL
// `InterpretContext` (through `seedInterpretContext`) — the Clarifier only ever
// calls `context.previous()`.

const intent: Intent = { action: 'calculate', domain: 'arithmetic', confidence: 1 }

describe('Clarifier', () => {
	it.each<[ProvenanceCategory, boolean]>([
		['proposed', false],
		['default', true],
	])('treats %s as stated only when appropriate', (category, asks) => {
		const recipe = buildInterpretRecipe({
			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			shape: objectShape({ value: numberShape() }),
			computations: [],
		})
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category }, confidence: 1 },
		]
		const result = new Clarifier().clarify(entities, recipe, undefined, intent, [99])
		expect(result.entities).toEqual(entities)
		expect(result.ambiguities.map((ambiguity) => ambiguity.field)).toEqual(asks ? ['value'] : [])
		expect(result.ambiguities.flatMap((ambiguity) => ambiguity.candidates)).toEqual(
			asks ? ['99'] : [],
		)
	})
	it('throws the recipe’s error, with its refusals, for a shape that admits no subject', () => {
		const recipe = buildInterpretRecipe({
			id: 'shapeless',
			mappings: [],
			shape: UNCOMPILABLE_SHAPE,
		})
		const error = captureError(() => new Clarifier().clarify([], recipe, undefined, intent))
		if (!isInterpretError(error)) throw new Error('Expected an interpret error')
		expect(error.code).toBe('DEFINITION')
		expect(error.message).toMatch(/^The shape of recipe "shapeless" admits no subject: ./)
		expect(error.context).toMatchObject({ refusals: [{ cause: 'thrown' }] })
	})
	it('passes through fresh entities untouched when nothing else applies', () => {
		const clarifier = new Clarifier()
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
		]
		const result = clarifier.clarify(entities, recipe, undefined, intent)
		expect(result.entities).toEqual(entities)
		expect(result.ambiguities).toEqual([])
		expect(Object.hasOwn(result, 'complete')).toBe(false)
	})

	describe('carry-over', () => {
		it('carries a same-domain prior entity when the fresh set leaves it unfilled', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			})
			const prior = buildInterpretation({
				intent,
				entities: [
					{ name: 'value', value: 99, provenance: { category: 'extracted' }, confidence: 1 },
				],
			})
			const result = clarifier.clarify([], recipe, seedInterpretContext([prior]), intent)
			expect(result.entities).toEqual([
				{ name: 'value', value: 99, provenance: { category: 'carried' }, confidence: 0.7 },
			])
		})

		it('drops carry-over across a domain change', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			})
			const prior = buildInterpretation({
				intent: { action: 'calculate', domain: 'other', confidence: 1 },
				entities: [
					{ name: 'value', value: 99, provenance: { category: 'extracted' }, confidence: 1 },
				],
			})
			const result = clarifier.clarify([], recipe, seedInterpretContext([prior]), intent)
			expect(result.entities).toEqual([])
		})

		it('lets a fresh value win over a carried one', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			})
			const prior = buildInterpretation({
				intent,
				entities: [
					{ name: 'value', value: 99, provenance: { category: 'extracted' }, confidence: 1 },
				],
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: 5, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, seedInterpretContext([prior]), intent)
			expect(result.entities).toEqual(fresh)
		})
	})

	describe('carry-over of a supplied value', () => {
		const recipe = buildInterpretRecipe()

		it('carries a proposed value, mapped or not, and one carried as proposed, with that detail', () => {
			const prior = buildInterpretation({
				intent,
				entities: [
					buildProposedEntity('rate', 4, ['terms', 'rate']),
					buildProposedEntity('value', 99),
					buildProposedEntity('plain', 'a'),
					buildSuppliedEntity('months', 12, ['terms', 'months']),
				],
			})
			const result = new Clarifier().clarify([], recipe, seedInterpretContext([prior]), intent)
			expect(result.entities).toEqual([
				buildSuppliedEntity('value', 99),
				buildSuppliedEntity('rate', 4, ['terms', 'rate']),
				buildSuppliedEntity('plain', 'a'),
				buildSuppliedEntity('months', 12, ['terms', 'months']),
			])
		})

		it('keeps the detail of a mapped value carried as proposed, and adds none to another', () => {
			for (const entity of [buildSuppliedEntity('value', 99), buildCarriedEntity('value', 99)]) {
				const prior = buildInterpretation({ intent, entities: [entity] })
				const result = new Clarifier().clarify([], recipe, seedInterpretContext([prior]), intent)
				expect(result.entities).toEqual([entity])
			}
		})

		it('takes no unmapped value that nobody supplied', () => {
			const prior = buildInterpretation({
				intent,
				entities: [
					buildStatedEntity('plain', 1),
					buildCarriedEntity('other', 2),
					{ ...buildProposedEntity('term', 12), provenance: { category: 'default' } },
					{ ...buildProposedEntity('sum', 24), provenance: { category: 'computed' } },
				],
			})
			const result = new Clarifier().clarify([], recipe, seedInterpretContext([prior]), intent)
			expect(result.entities).toEqual([])
		})

		it('favors the latest turn, and lets a fresh value by name or field win over it', () => {
			const context = seedInterpretContext([
				buildInterpretation({
					intent,
					entities: [buildProposedEntity('rate', 4), buildProposedEntity('value', 1)],
				}),
				buildInterpretation({
					intent,
					entities: [buildProposedEntity('rate', 5), buildStatedEntity('value', 2)],
				}),
			])
			const clarifier = new Clarifier()
			expect(clarifier.clarify([], recipe, context, intent).entities).toEqual([
				buildCarriedEntity('value', 2),
				buildSuppliedEntity('rate', 5),
			])
			const named = [buildStatedEntity('value', 3), buildProposedEntity('rate', 6)]
			expect(clarifier.clarify(named, recipe, context, intent).entities).toEqual(named)
			const placed = [buildStatedEntity('value', 3), buildProposedEntity('price', 6, 'rate')]
			expect(clarifier.clarify(placed, recipe, context, intent).entities).toEqual(placed)
		})

		it('lets a fresh value inside a supplied object or over a supplied member win over it', () => {
			const terms = { rate: 4, months: 12 }
			const inner = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: ['terms', 'rate'] }],
			})
			const whole = buildInterpretation({
				intent,
				entities: [buildProposedEntity('terms', terms, ['terms'])],
			})
			const restated = new Clarifier().clarify(
				[buildStatedEntity('value', 9)],
				inner,
				seedInterpretContext([whole]),
				intent,
			)
			expect(buildSubject(restated.entities, inner.mappings)).toEqual({
				terms: { rate: 9, months: 12 },
			})
			const outer = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'terms' }],
			})
			const member = buildInterpretation({
				intent,
				entities: [buildProposedEntity('terms.rate', 4, ['terms', 'rate'])],
			})
			const replaced = new Clarifier().clarify(
				[buildStatedEntity('value', { rate: 9 })],
				outer,
				seedInterpretContext([member]),
				intent,
			)
			expect(replaced.entities).toEqual([buildStatedEntity('value', { rate: 9 })])
			const carried = new Clarifier().clarify(
				[],
				inner,
				seedInterpretContext([
					buildInterpretation({
						intent,
						entities: [buildStatedEntity('value', 1), ...whole.entities],
					}),
				]),
				intent,
			)
			expect(buildSubject(carried.entities, inner.mappings)).toEqual({ terms })
		})

		it('crosses no domain and no recipe', () => {
			const entities = [buildProposedEntity('rate', 4), buildProposedEntity('value', 99)]
			const context = seedInterpretContext([
				buildInterpretation({ intent: { ...intent, domain: 'other' }, entities }),
				buildInterpretation({ intent, recipe: 'other', entities }),
			])
			expect(new Clarifier().clarify([], recipe, context, intent).entities).toEqual([])
		})

		it('still asks of a mapped one while an unclaimed number could be its value', () => {
			const prior = buildInterpretation({ intent, entities: [buildProposedEntity('value', 99)] })
			const result = new Clarifier().clarify([], recipe, seedInterpretContext([prior]), intent, [7])
			expect(result.ambiguities.map(({ field, candidates }) => [field, candidates])).toEqual([
				['value', ['7']],
			])
		})
	})

	describe('defaults', () => {
		it('fills an unresolved field from the default in the shape via the door', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [],
				shape: objectShape({ term: optionalShape(numberShape(), { default: 12 }) }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.entities).toEqual([
				{
					name: 'term',
					field: ['term'],
					value: 12,
					provenance: { category: 'default' },
					confidence: 1,
				},
			])
			expect(result.defaulted).toEqual([['term']])
		})

		it('lands a mapped default under its mapping with no field of its own', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'length', aliases: [], field: 'term' }],
				shape: objectShape({ term: optionalShape(numberShape(), { default: 12 }) }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.entities).toEqual([
				{ name: 'length', value: 12, provenance: { category: 'default' }, confidence: 1 },
			])
		})

		it('never overwrites an already-filled field', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'term', aliases: [], field: 'term' }],
				shape: objectShape({ term: optionalShape(numberShape(), { default: 12 }) }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'term', value: 24, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities).toEqual(fresh)
			expect(result.defaulted).toEqual([])
		})

		it('computes a field from a default the door has yet to fill', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [],
				computations: [
					{
						field: 'monthly',
						expression: createOperation('divide', createVariable('deductible'), createConstant(12)),
					},
				],
				shape: objectShape({
					deductible: optionalShape(numberShape(), { default: 600 }),
					monthly: numberShape(),
				}),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.ambiguities).toEqual([])
			expect(result.entities.find((entity) => entity.name === 'monthly')?.value).toBe(50)
			expect(result.entities.find((entity) => entity.name === 'deductible')?.value).toBe(600)
			expect(result.defaulted).toEqual([['deductible']])
		})

		it('prefers a computed value over a default on the same field', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'base', aliases: [], field: 'base' }],
				computations: [
					{
						field: 'double',
						expression: createOperation('multiply', createVariable('base'), createConstant(2)),
					},
				],
				shape: objectShape({
					base: numberShape(),
					double: optionalShape(numberShape(), { default: 7 }),
				}),
			})
			const fresh: readonly Entity[] = [
				{ name: 'base', value: 5, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities.find((entity) => entity.name === 'double')?.value).toBe(10)
			expect(result.defaulted).toEqual([])
		})
	})

	describe('the door', () => {
		it('replaces the read value with a repair and reports it', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'code', aliases: [], field: 'code' }],
				shape: objectShape({ code: stringShape() }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'code', value: 42, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities[0]?.value).toBe('42')
			expect(result.repairs.map((fault) => fault.path)).toEqual([['code']])
			expect(result.ambiguities).toEqual([])
		})

		it('turns a value the door refuses into a question carrying its fault', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'age', aliases: [], field: 'age' }],
				shape: objectShape({ age: numberShape({ max: 120 }) }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'age', value: 900, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.ambiguities).toHaveLength(1)
			expect(result.ambiguities[0]?.required).toBe(true)
			expect(result.ambiguities[0]?.fault?.reason).toBe('constraint')
		})

		it('still blocks on an optional field the door refuses', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'age', aliases: [], field: 'age' }],
				shape: objectShape({ age: optionalShape(numberShape({ max: 120 })) }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'age', value: 900, provenance: { category: 'extracted' }, confidence: 1 },
			]
			expect(clarifier.clarify(fresh, recipe, undefined, intent).ambiguities[0]?.required).toBe(
				true,
			)
		})

		it('fills no default on refusal and reports nothing filled', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'age', aliases: [], field: 'age' }],
				shape: objectShape({
					age: numberShape(),
					term: optionalShape(numberShape(), { default: 12 }),
				}),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.entities).toEqual([])
			expect(result.defaulted).toEqual([])
			expect(result.ambiguities.map((ambiguity) => ambiguity.field)).toEqual(['age'])
		})

		it('lands a nested field on its path unmapped', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'base', aliases: [], field: 'base' }],
				computations: [
					{
						field: ['terms', 'double'],
						expression: createOperation('multiply', createVariable('base'), createConstant(2)),
					},
				],
				shape: objectShape({
					base: numberShape(),
					terms: objectShape({
						double: numberShape(),
						rate: optionalShape(numberShape(), { default: 3 }),
					}),
				}),
			})
			const fresh: readonly Entity[] = [
				{ name: 'base', value: 5, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.ambiguities).toEqual([])
			expect(result.defaulted).toEqual([['terms', 'rate']])
			const rate = result.entities.find((entity) => entity.name === 'terms.rate')
			expect(rate?.field).toEqual(['terms', 'rate'])
			expect(rate?.value).toBe(3)
		})

		it('keeps an array value as an array through the door', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				shape: objectShape({ value: arrayShape(numberShape()) }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: [1, 2], provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities[0]?.value).toEqual([1, 2])
			expect(result.ambiguities).toEqual([])
		})
	})

	describe('computed fields', () => {
		it('resolves a computed field through resolveExpression against resolved bindings', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'deductible', aliases: [], field: 'deductible' }],
				computations: [
					{
						field: 'monthly',
						expression: createOperation('divide', createVariable('deductible'), createConstant(12)),
					},
				],
			})
			const fresh: readonly Entity[] = [
				{ name: 'deductible', value: 6000, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			const computed = result.entities.find((entity) => entity.name === 'monthly')
			expect(computed).toEqual({
				name: 'monthly',
				field: 'monthly',
				value: 500,
				provenance: { category: 'computed' },
				confidence: 0.9,
			})
		})

		it('binds each numeric element of an array-valued field under its index', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				computations: [
					{
						field: 'total',
						expression: createOperation(
							'add',
							createOperation('add', createVariable('value.0'), createVariable('value.1')),
							createVariable('value.2'),
						),
					},
				],
			})
			const fresh: readonly Entity[] = [
				{
					name: 'value',
					value: [10, 20, 30],
					provenance: { category: 'extracted', detail: 'collect' },
					confidence: 0.9,
				},
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities.find((entity) => entity.name === 'total')?.value).toBe(60)
		})

		it('leaves a computation over a non-numeric array element a gap', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				computations: [
					{
						field: 'total',
						expression: createOperation(
							'add',
							createVariable('value.0'),
							createVariable('value.1'),
						),
					},
				],
			})
			const fresh: readonly Entity[] = [
				{
					name: 'value',
					value: [10, 'twenty'],
					provenance: { category: 'extracted', detail: 'collect' },
					confidence: 0.9,
				},
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities.find((entity) => entity.name === 'total')).toBeUndefined()
		})

		it('resolves multi-step computed fields in dependency (topological) order', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				computations: [
					// 'yearly' depends on 'monthly', which depends on the fresh 'value'
					{
						field: 'yearly',
						expression: createOperation('multiply', createVariable('monthly'), createConstant(12)),
					},
					{
						field: 'monthly',
						expression: createOperation('divide', createVariable('value'), createConstant(12)),
					},
				],
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: 1200, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities.find((entity) => entity.name === 'monthly')?.value).toBe(100)
			expect(result.entities.find((entity) => entity.name === 'yearly')?.value).toBe(1200)
		})

		it('leaves the computed field a gap when an input variable is unresolved', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [],
				computations: [
					{
						field: 'monthly',
						expression: createOperation('divide', createVariable('deductible'), createConstant(12)),
					},
				],
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.entities.find((entity) => entity.name === 'monthly')).toBeUndefined()
		})

		it('leaves the computed field a gap on a divide-by-zero non-finite result', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				computations: [
					{
						field: 'ratio',
						expression: createOperation('divide', createVariable('value'), createConstant(0)),
					},
				],
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: 10, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities.find((entity) => entity.name === 'ratio')).toBeUndefined()
		})

		it('leaves every cyclic field a gap on a dependency cycle', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [],
				computations: [
					{
						field: 'a',
						expression: createOperation('add', createVariable('b'), createConstant(1)),
					},
					{
						field: 'b',
						expression: createOperation('add', createVariable('a'), createConstant(1)),
					},
				],
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.entities.find((entity) => entity.name === 'a')).toBeUndefined()
			expect(result.entities.find((entity) => entity.name === 'b')).toBeUndefined()
		})
	})

	describe('ambiguities', () => {
		it('raises an ambiguity for a required field left unresolved', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				shape: objectShape({ value: numberShape() }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.ambiguities).toEqual([
				{
					field: 'value',
					question: 'What is the value for value?',
					candidates: [],
					required: true,
					fault: { reason: 'missing', path: ['value'], expected: 'number' },
				},
			])
		})

		it('words the question from the description in the shape', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				shape: objectShape({ value: numberShape({ description: 'How much is it?' }) }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.ambiguities[0]?.question).toBe('How much is it?')
		})

		it('renders the question through the injected narrator, so a lexicon rewords it', () => {
			const clarifier = new Clarifier({
				narrator: new Narrator({
					lexicon: { frames: { 'ambiguity.entity': 'Which {{entity}}?' } },
				}),
			})
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				shape: objectShape({ value: numberShape() }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.ambiguities[0]?.question).toBe('Which value?')
		})

		it('never raises an ambiguity for an optional field left absent', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				shape: objectShape({ value: optionalShape(numberShape()) }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.ambiguities).toEqual([])
		})

		it('honors the configured floor — a below-floor entity still raises its ambiguity', () => {
			const clarifier = new Clarifier({ floor: 0.95 })
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				shape: objectShape({ value: numberShape() }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.7 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.ambiguities).toHaveLength(1)
			expect(Object.hasOwn(result.ambiguities[0] ?? {}, 'fault')).toBe(false)
		})

		it('asks on a below-floor entity even when the field is optional', () => {
			const clarifier = new Clarifier({ floor: 0.95 })
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				shape: objectShape({ value: optionalShape(numberShape()) }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.7 },
			]
			expect(clarifier.clarify(fresh, recipe, undefined, intent).ambiguities).toEqual([
				{
					field: 'value',
					question: 'What is the value for value?',
					candidates: [],
					required: true,
				},
			])
		})

		it('asks on a mapped field left to a default while an unclaimed number could be its value', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'term', aliases: [], field: 'term' }],
				shape: objectShape({ term: optionalShape(numberShape(), { default: 12 }) }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent, [24, 36])
			expect(result.ambiguities).toEqual([
				{
					field: 'term',
					question: 'Should term stay 12, or is it one of 24 or 36?',
					candidates: ['24', '36'],
					required: true,
				},
			])
		})

		it('asks on a required field with the unclaimed numbers as candidates', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'age', aliases: [], field: 'age' }],
				shape: objectShape({ age: numberShape() }),
			})
			const result = clarifier.clarify([], recipe, undefined, intent, [30])
			expect(result.ambiguities).toEqual([
				{
					field: 'age',
					question: 'What is the value for age?',
					candidates: ['30'],
					required: true,
					fault: { reason: 'missing', path: ['age'], expected: 'number' },
				},
			])
		})

		it('asks on a carried value too while an unclaimed number could replace it', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			})
			const prior = buildInterpretation({
				intent,
				entities: [
					{ name: 'value', value: 99, provenance: { category: 'extracted' }, confidence: 1 },
				],
			})
			const result = clarifier.clarify([], recipe, seedInterpretContext([prior]), intent, [7])
			expect(result.ambiguities.map((ambiguity) => ambiguity.candidates)).toEqual([['7']])
		})

		it('refuses to ask on a stated or computed value whatever is left over', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'value', aliases: [], field: 'value' },
					{ entity: 'double', aliases: [], field: 'double' },
				],
				computations: [
					{
						field: 'double',
						expression: createOperation('multiply', createVariable('value'), createConstant(2)),
					},
				],
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: 5, provenance: { category: 'extracted' }, confidence: 1 },
			]
			expect(clarifier.clarify(fresh, recipe, undefined, intent, [7]).ambiguities).toEqual([])
		})

		it('accepts the same entity as resolved under a low floor', () => {
			const clarifier = new Clarifier({ floor: 0.3 })
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'value', aliases: [], field: 'value' }],
				shape: objectShape({ value: numberShape() }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.7 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.ambiguities).toEqual([])
		})

		it('prefers glossary.questions over shape description, then ambiguity.entity with narrator label', () => {
			const narrator = new Narrator({
				glossary: {
					labels: { age: 'applicant age', zip: 'postal code' },
					questions: { age: 'How old is the applicant?' },
				},
			})
			const clarifier = new Clarifier({ narrator })
			const recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'age', aliases: [], field: 'age' },
					{ entity: 'rate', aliases: [], field: 'rate' },
					{ entity: 'zip', aliases: [], field: 'zip' },
				],
				shape: objectShape({
					age: numberShape({ description: 'Ignored schema description' }),
					rate: numberShape({ description: 'What rate applies?' }),
					zip: numberShape(),
				}),
			})
			const result = clarifier.clarify([], recipe, undefined, intent)
			expect(result.ambiguities.map((ambiguity) => ambiguity.question)).toEqual([
				'How old is the applicant?',
				'What rate applies?',
				'What is the value for postal code?',
			])
		})

		it('prefixes a non-missing fault with ambiguity.fault and quarantines the faulted entity out of entities', () => {
			const narrator = new Narrator({ glossary: { labels: { age: 'applicant age' } } })
			const clarifier = new Clarifier({ narrator })
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'age', aliases: [], field: 'age' }],
				shape: objectShape({ age: numberShape({ min: 18, max: 120 }) }),
			})
			const fresh: readonly Entity[] = [
				{ name: 'age', value: 200, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const result = clarifier.clarify(fresh, recipe, undefined, intent)
			expect(result.entities).toEqual(fresh)
			expect(result.ambiguities).toHaveLength(1)
			const ambiguity = result.ambiguities[0]
			expect(ambiguity?.fault?.reason).toBe('constraint')
			const fault = requireValue(ambiguity?.fault)
			expect(ambiguity?.question).toBe(
				narrator.line('ambiguity.fault', {
					fault: narrator.explain(fault),
					question: narrator.line('ambiguity.entity', {
						entity: 'age',
						label: narrator.label('age'),
					}),
				}),
			)
		})

		it('suppresses missing on a computed target when an input carries an active fault, and keeps it once inputs are clear', () => {
			const clarifier = new Clarifier()
			const recipe = buildInterpretRecipe({
				mappings: [{ entity: 'a', aliases: [], field: 'a' }],
				computations: [
					{
						field: 'b',
						expression: createOperation('divide', createVariable('a'), createConstant(0)),
					},
				],
				shape: objectShape({ a: numberShape(), b: numberShape() }),
			})
			const missingInput = clarifier.clarify([], recipe, undefined, intent)
			expect(missingInput.ambiguities.map((ambiguity) => ambiguity.field)).toEqual(['a'])

			const clearInput = clarifier.clarify(
				[{ name: 'a', value: 10, provenance: { category: 'extracted' }, confidence: 1 }],
				recipe,
				undefined,
				intent,
			)
			expect(clearInput.ambiguities.map((ambiguity) => ambiguity.field)).toEqual([['b']])
		})
	})

	it('refuses unknown keys, invalid floors, and non-record option bags with OPTIONS', () => {
		for (const bad of [{ extra: true }, 'bad', { floor: 2 }, { floor: -0.1 }, { narrator: {} }]) {
			const refused = captureError(() => Reflect.construct(Clarifier, [bad]))
			expect(isInterpretError(refused) && refused.code).toBe('OPTIONS')
		}
	})

	it('is deterministic across repeated calls', () => {
		const clarifier = new Clarifier()
		const recipe = buildInterpretRecipe({
			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			shape: objectShape({
				value: numberShape(),
				term: optionalShape(numberShape(), { default: 12 }),
			}),
		})
		const fresh: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
		]
		expect(clarifier.clarify(fresh, recipe, undefined, intent)).toEqual(
			clarifier.clarify(fresh, recipe, undefined, intent),
		)
	})
})

describe('Clarifier — what carries, and what a computation reads', () => {
	const computing = buildInterpretRecipe({
		id: 'computing',
		mappings: [
			{ entity: 'value', aliases: [], field: 'value' },
			{ entity: 'double', aliases: [], field: 'double' },
		],
		computations: [
			{
				field: 'double',
				expression: createOperation('multiply', createVariable('value'), createConstant(2)),
			},
		],
	})

	it('recomputes a computed value on the next turn without carrying it stale', () => {
		const clarifier = new Clarifier()
		const prior = buildInterpretation({
			intent,
			recipe: 'computing',
			entities: [
				{ name: 'value', value: 5, provenance: { category: 'extracted' }, confidence: 1 },
				{ name: 'double', value: 10, provenance: { category: 'computed' }, confidence: 0.9 },
			],
		})
		const fresh: readonly Entity[] = [
			{ name: 'value', value: 6, provenance: { category: 'extracted' }, confidence: 1 },
		]
		const result = clarifier.clarify(fresh, computing, seedInterpretContext([prior]), intent)
		const double = result.entities.find((entity) => entity.name === 'double')
		expect(double?.value).toBe(12)
		expect(double?.provenance.category).toBe('computed')
	})

	it('reads a default again on the next turn, rather than carrying it', () => {
		const clarifier = new Clarifier()
		const recipe = buildInterpretRecipe({
			mappings: [{ entity: 'term', aliases: [], field: 'term' }],
			shape: objectShape({ term: optionalShape(numberShape(), { default: 12 }) }),
		})
		const prior = buildInterpretation({
			intent,
			entities: [{ name: 'term', value: 12, provenance: { category: 'default' }, confidence: 1 }],
		})
		const result = clarifier.clarify([], recipe, seedInterpretContext([prior]), intent)
		expect(result.entities[0]?.provenance.category).toBe('default')
	})

	it('carries nothing from another recipe in the domain', () => {
		const clarifier = new Clarifier()
		const prior = buildInterpretation({
			intent,
			recipe: 'other',
			entities: [{ name: 'value', value: 9, provenance: { category: 'extracted' }, confidence: 1 }],
		})
		const result = clarifier.clarify([], computing, seedInterpretContext([prior]), intent)
		expect(result.entities.find((entity) => entity.name === 'value')).toBeUndefined()
	})

	it('reads no default inside an optional object that is absent, because the door fills none', () => {
		const clarifier = new Clarifier()
		const recipe = buildInterpretRecipe({
			mappings: [{ entity: 'amount', aliases: [], field: 'amount' }],
			computations: [
				{
					field: 'premium',
					expression: createOperation(
						'multiply',
						createVariable('terms.rate'),
						createVariable('amount'),
					),
				},
			],
			shape: objectShape({
				amount: numberShape(),
				terms: optionalShape(objectShape({ rate: optionalShape(numberShape(), { default: 5 }) })),
				premium: optionalShape(numberShape()),
			}),
		})
		const fresh: readonly Entity[] = [
			{ name: 'amount', value: 1000, provenance: { category: 'extracted' }, confidence: 1 },
		]
		const result = clarifier.clarify(fresh, recipe, undefined, intent)
		expect(result.entities.find((entity) => entity.name === 'premium')).toBeUndefined()
		expect(result.defaulted).toEqual([])
	})

	it('lands an unmapped entity on its own field, beside a mapping sharing its name', () => {
		const clarifier = new Clarifier()
		const recipe = buildInterpretRecipe({
			mappings: [{ entity: 'age', aliases: [], field: ['person', 'age'] }],
			computations: [{ field: 'age', expression: createConstant(40) }],
			shape: objectShape({
				person: optionalShape(objectShape({ age: numberShape() })),
				age: numberShape(),
			}),
		})
		const result = clarifier.clarify([], recipe, undefined, intent)
		expect(result.ambiguities).toEqual([])
		expect(result.entities[0]?.field).toBe('age')
	})

	it('keeps ambiguities on cyclic computations instead of suppressing all members of the cycle', () => {
		const clarifier = new Clarifier()
		const recipe = buildInterpretRecipe({
			computations: [
				{ field: 'x', expression: createOperation('add', createVariable('y'), createConstant(1)) },
				{ field: 'y', expression: createOperation('add', createVariable('x'), createConstant(1)) },
			],
			shape: objectShape({ x: numberShape(), y: numberShape() }),
		})
		const result = clarifier.clarify([], recipe, undefined, intent)
		expect(result.ambiguities.map((ambiguity) => ambiguity.field)).toEqual([['x'], ['y']])
	})

	it('formats 3+ unclaimed candidates through Narrator.choice and prefixes attributed refusals', () => {
		const narrator = new Narrator({
			glossary: {
				labels: { term: 'Term', value: 'Principal' },
				units: { value: 'money' },
				formats: { money: { style: 'currency', currency: 'USD' } },
			},
		})
		const clarifier = new Clarifier({ narrator })
		const defaulted = buildInterpretRecipe({
			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			shape: objectShape({ value: optionalShape(numberShape(), { default: 100 }) }),
		})
		const result = clarifier.clarify(
			[],
			defaulted,
			undefined,
			intent,
			[200, 300, 400],
			[{ text: '200', start: 0, end: 3, reason: 'after', word: 'days', field: 'value' }],
		)
		expect(result.ambiguities[0]?.question).toContain('$200.00, $300.00, or $400.00')
		expect(result.ambiguities[0]?.question).toContain('considered for Principal')
	})

	it('carries over prior entities across case-varying domain names', () => {
		const context = new InterpretContext({ history: 4 })
		context.add({
			text: 'hours 40',
			normalized: 'hours 40',
			intent: { action: 'calculate', domain: 'Shift', confidence: 1 },
			entities: [
				{ name: 'hours', value: 40, provenance: { category: 'extracted' }, confidence: 1 },
			],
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
		const clarifier = new Clarifier()
		const recipe = buildInterpretRecipe({
			domain: 'shift',
			mappings: [
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'rate', aliases: [], field: 'rate' },
			],
			shape: objectShape({ hours: numberShape(), rate: numberShape() }),
		})
		const carried = clarifier.clarify(
			[{ name: 'rate', value: 20, provenance: { category: 'extracted' }, confidence: 1 }],
			recipe,
			context,
			{ action: 'calculate', domain: 'shift', confidence: 1 },
		)
		expect(carried.entities.find((entity) => entity.name === 'hours')?.value).toBe(40)
		context.destroy()
	})

	it('contracts carried entities refused for dimension or part and orders questions by Strong Kleene gain', () => {
		const recipe = buildInterpretRecipe({
			mappings: [
				{
					entity: 'hours',
					aliases: [],
					field: 'hours',
					measure: { dimension: 'duration', unit: 'hour' },
				},
				{
					entity: 'people',
					aliases: [],
					field: 'people',
					measure: { dimension: 'count', unit: 'each', parts: ['child'] },
				},
				{ entity: 'extra', aliases: [], field: 'extra' },
			],
			computations: [],
			definition: createLogicalDefinition('order', 'Order', [
				createRule(
					'r1',
					[createAtom('hours', 'from', 1), createAtom('people', 'from', 1)],
					createAtom('ok', 'equals', true),
				),
			]),
			shape: objectShape({ hours: numberShape(), people: numberShape(), extra: numberShape() }),
		})
		const prior = buildInterpretation({
			intent,
			entities: [
				{
					name: 'hours',
					value: 8,
					provenance: { category: 'extracted' },
					confidence: 1,
					span: { start: 0, end: 7 },
				},
			],
		})
		const clarified = new Clarifier().clarify(
			[],
			recipe,
			seedInterpretContext([prior]),
			intent,
			[],
			[{ text: 'watts', start: 0, end: 5, reason: 'dimension', field: 'hours' }],
		)
		expect(clarified.entities.find((entity) => entity.name === 'hours')).toBeUndefined()
		expect(clarified.ambiguities.map((ambiguity) => ambiguity.field)).toEqual([
			'hours',
			'people',
			'extra',
		])
	})

	it('strips span from non-extracted entities while retaining extracted span', () => {
		const recipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'a', aliases: [], field: 'a' },
				{ entity: 'b', aliases: [], field: 'b' },
			],
			computations: [],
			shape: objectShape({ a: numberShape(), b: optionalShape(numberShape()) }),
		})
		const clarified = new Clarifier().clarify(
			[
				{
					name: 'a',
					value: 10,
					provenance: { category: 'extracted' },
					confidence: 1,
					span: { start: 0, end: 2 },
				},
				{
					name: 'b',
					value: 20,
					provenance: { category: 'proposed' },
					confidence: 1,
					span: { start: 5, end: 7 },
				},
			],
			recipe,
			undefined,
			intent,
		)
		expect(clarified.entities.find((entity) => entity.name === 'a')?.span).toEqual({
			start: 0,
			end: 2,
		})
		expect(clarified.entities.find((entity) => entity.name === 'b')?.span).toBeUndefined()
	})

	it('carries domain-scoped facts beyond context history cap using InterpretLedger and falls back for custom context implementations', () => {
		const recipe = buildInterpretRecipe({
			domain: 'arithmetic',
			mappings: [
				{ entity: 'a', aliases: [], field: 'a' },
				{ entity: 'b', aliases: [], field: 'b' },
			],
			computations: [],
			shape: objectShape({ a: numberShape(), b: numberShape() }),
		})
		const otherRecipe = buildInterpretRecipe({
			id: 'other',
			domain: 'physics',
			mappings: [{ entity: 'a', aliases: [], field: 'a' }],
			computations: [],
			shape: objectShape({ a: numberShape() }),
		})
		const physicsIntent: Intent = { action: 'calculate', domain: 'physics', confidence: 1 }

		const boundedContext = new InterpretContext({ history: 2 })
		boundedContext.add(
			buildInterpretation({
				recipe: recipe.id,
				intent,
				entities: [buildStatedEntity('a', 11)],
			}),
		)
		// Evict the turn holding `a = 11` from the bounded previous() ring buffer, plus add a different domain
		boundedContext.add(
			buildInterpretation({
				recipe: otherRecipe.id,
				intent: physicsIntent,
				entities: [buildStatedEntity('a', 99)],
			}),
		)
		boundedContext.add(
			buildInterpretation({
				recipe: otherRecipe.id,
				intent: physicsIntent,
				entities: [],
			}),
		)
		expect(boundedContext.previous()).toHaveLength(2)

		const carriedFromLedger = new Clarifier().clarify(
			[buildStatedEntity('b', 22)],
			recipe,
			boundedContext,
			intent,
		)
		const carriedA = carriedFromLedger.entities.find((entity) => entity.name === 'a')
		expect(carriedA?.value).toBe(11)
		expect(carriedA?.provenance).toEqual({ category: 'carried' })
		expect(carriedFromLedger.ambiguities).toEqual([])

		const priorForFallback = buildInterpretation({
			recipe: recipe.id,
			intent,
			entities: [buildStatedEntity('a', 33)],
		})
		const carriedFallback = new Clarifier().clarify(
			[buildStatedEntity('b', 44)],
			recipe,
			new (class {
				readonly emitter = boundedContext.emitter
				readonly session = undefined
				readonly subjects = boundedContext.subjects
				readonly definitions = boundedContext.definitions
				readonly ledger = createInterpretLedger()
				previous() {
					return [priorForFallback]
				}
				entities() {
					return priorForFallback.entities
				}
				snapshot() {
					return {
						history: 1,
						previous: [priorForFallback],
						subjects: boundedContext.subjects.snapshot(),
						definitions: boundedContext.definitions.snapshot(),
						ledger: this.ledger.snapshot(),
					}
				}
				add(): void {}
				clear(): void {}
				destroy(): void {}
			})(),
			intent,
		)
		expect(carriedFallback.entities.find((entity) => entity.name === 'a')?.value).toBe(33)
	})
})
