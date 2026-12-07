import type { Entity } from '@src/core'
import { Formatter, Narrator, Interpret, isInterpretError } from '@src/core'
import { objectShape, optionalShape, rawShape } from '@orkestrel/contract'
import { captureError } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import { buildInterpretRecipe, createCorpusExtractor, DEFAULT_RENDERINGS } from '../../../setup.js'

// The `Formatter` stage — prose shape: `{verb} {name}` + `with …` (non-
// default entities) + `(defaults: …)` + `needed: …` (ambiguities).

describe('Formatter', () => {
	it.each(DEFAULT_RENDERINGS)(
		'renders a real shape default for $rendered through Narrator.value without a format failure',
		({ value }) => {
			const interpret = new Interpret({
				extractor: createCorpusExtractor(),
				recipes: [
					buildInterpretRecipe({
						shape: objectShape({ value: optionalShape(rawShape({}), { default: value }) }),
						computations: [],
					}),
				],
			})
			const result = interpret.interpret('calculate arithmetic')
			expect(result.failures).toEqual([])
			expect(result.subject?.value).toEqual(value)
			expect(result.prompt).toContain(`value: ${interpret.narrator.value('value', value)}`)
			interpret.destroy()
		},
	)
	const intent = { action: 'calculate', domain: 'arithmetic', confidence: 1 }

	it('renders `{verb} {name}` alone when there is nothing else to say', () => {
		const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
		const recipe = buildInterpretRecipe()
		expect(formatter.format(intent, recipe, [], []).prompt).toBe('Calculate Arithmetic')
	})

	it('uses shipped display verbs by default and falls back to bare action when unmapped or defaults is false', () => {
		const recipe = buildInterpretRecipe()
		expect(new Formatter().format(intent, recipe, [], []).prompt).toBe('Calculate Arithmetic')
		expect(
			new Formatter().format(
				{ action: 'reprice', domain: 'arithmetic', confidence: 1 },
				recipe,
				[],
				[],
			).prompt,
		).toBe('reprice Arithmetic')
		expect(new Formatter({ defaults: false }).format(intent, recipe, [], []).prompt).toBe(
			'calculate Arithmetic',
		)
	})

	it('renders a clean recipe name with no leading space when the intent carries no action while preserving custom prompt.base spacing when action exists', () => {
		const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
		const recipe = buildInterpretRecipe()
		expect(formatter.format({ domain: 'arithmetic', confidence: 0.5 }, recipe, [], []).prompt).toBe(
			'Arithmetic',
		)

		const indented = new Formatter({
			verbs: { calculate: 'Calculate' },
			narrator: new Narrator({ lexicon: { frames: { 'prompt.base': '  {{verb}} {{name}}' } } }),
		})
		expect(indented.format(intent, recipe, [], []).prompt).toBe('  Calculate Arithmetic')
		expect(indented.format({ domain: 'arithmetic', confidence: 0.5 }, recipe, [], []).prompt).toBe(
			'Arithmetic',
		)
	})

	it('appends a `with {label}: {value}` clause for non-default entities', () => {
		const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
		]
		expect(formatter.format(intent, recipe, entities, []).prompt).toBe(
			'Calculate Arithmetic with value: 42',
		)
	})

	it('separates default-provenance entities into a `(defaults: …)` clause', () => {
		const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
			{ name: 'term', value: 12, provenance: { category: 'default' }, confidence: 1 },
		]
		expect(formatter.format(intent, recipe, entities, []).prompt).toBe(
			'Calculate Arithmetic with value: 42 (defaults: term: 12)',
		)
	})

	it('appends a `needed: …` clause listing every ambiguity question', () => {
		const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
		const recipe = buildInterpretRecipe()
		const ambiguities = [
			{ field: 'value', question: 'What is your value?', candidates: [], required: true },
		]
		expect(formatter.format(intent, recipe, [], ambiguities).prompt).toBe(
			'Calculate Arithmetic needed: What is your value?',
		)
	})

	it('composes all three clauses together', () => {
		const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
			{ name: 'term', value: 12, provenance: { category: 'default' }, confidence: 1 },
		]
		const ambiguities = [
			{ field: 'age', question: 'What is your age?', candidates: [], required: true },
		]
		expect(formatter.format(intent, recipe, entities, ambiguities).prompt).toBe(
			'Calculate Arithmetic with value: 42 (defaults: term: 12) needed: What is your age?',
		)
	})

	it('renders every clause through the injected narrator, so a lexicon rewords the prompt', () => {
		const formatter = new Formatter({
			verbs: { calculate: 'Calculate' },
			narrator: new Narrator({
				lexicon: {
					frames: {
						'prompt.base': '{{verb}} → {{name}}',
						'prompt.entities': ' [{{fields}}]',
						'prompt.defaults': ' <{{fields}}>',
						'prompt.ambiguities': ' ask {{questions}}',
					},
				},
			}),
		})
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
			{ name: 'term', value: 12, provenance: { category: 'default' }, confidence: 1 },
		]
		const ambiguities = [
			{ field: 'age', question: 'What is your age?', candidates: [], required: true },
		]
		expect(formatter.format(intent, recipe, entities, ambiguities).prompt).toBe(
			'Calculate → Arithmetic [value: 42] <term: 12> ask What is your age?',
		)
	})

	it('is deterministic across repeated calls', () => {
		const formatter = new Formatter({ verbs: { calculate: 'Calculate' } })
		const recipe = buildInterpretRecipe()
		const entities: readonly Entity[] = [
			{ name: 'value', value: 42, provenance: { category: 'extracted' }, confidence: 0.9 },
		]
		expect(formatter.format(intent, recipe, entities, [])).toEqual(
			formatter.format(intent, recipe, entities, []),
		)
	})

	it('formats entity labels and values through Narrator.label and Narrator.value and omits faulted fields', () => {
		const formatter = new Formatter({
			narrator: new Narrator({
				glossary: {
					labels: { fee: 'Nightly fee', note: 'Notes' },
					units: { fee: 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			}),
		})
		const recipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'fee', aliases: [], field: 'fee' },
				{ entity: 'age', aliases: [], field: 'age' },
			],
		})
		const entities: readonly Entity[] = [
			{ name: 'fee', value: 55, provenance: { category: 'extracted' }, confidence: 1 },
			{ name: 'age', value: 900, provenance: { category: 'extracted' }, confidence: 1 },
			{ name: 'note', value: null, provenance: { category: 'default' }, confidence: 1 },
		]
		const ambiguities = [
			{
				field: 'age',
				question: 'age must be at most 120, and 900 is not. What is the value for age?',
				candidates: [],
				required: true,
				fault: {
					reason: 'constraint',
					path: ['age'],
					expected: 'number',
					constraint: 'max',
					limit: 120,
					received: '900',
				} as const,
			},
		]
		expect(formatter.format(intent, recipe, entities, ambiguities).prompt).toBe(
			'Calculate Arithmetic with Nightly fee: $55.00 (defaults: Notes: none) needed: age must be at most 120, and 900 is not. What is the value for age?',
		)
	})

	it('punctuates prompt.ambiguities across plain, concise, and clause registers while preserving standard', () => {
		const recipe = buildInterpretRecipe()
		const ambiguities = [
			{ field: 'age', question: 'What is your age?', candidates: [], required: true },
		]
		const expectedByRegister = [
			['standard', 'Calculate Arithmetic needed: What is your age?'],
			['plain', 'Calculate Arithmetic. Needed: What is your age?'],
			['concise', 'Calculate Arithmetic; needed: What is your age?'],
			['clause', 'Calculate Arithmetic; still required: What is your age?'],
		] as const
		for (const [register, expected] of expectedByRegister) {
			const formatter = new Formatter({ narrator: new Narrator({ register }) })
			expect(formatter.format(intent, recipe, [], ambiguities).prompt).toBe(expected)
		}
	})

	it('caps rendered prompt questions under limit without altering omission parity', () => {
		const recipe = buildInterpretRecipe()
		const ambiguities = [
			{ field: 'a', question: 'First question?', candidates: [], required: true },
			{ field: 'b', question: 'Second question?', candidates: [], required: true },
			{ field: 'c', question: 'Third question?', candidates: [], required: true },
		]
		const full = new Formatter({ verbs: { calculate: 'Calculate' } })
		const capped = new Formatter({ verbs: { calculate: 'Calculate' }, limit: 2 })
		expect(full.format(intent, recipe, [], ambiguities).prompt).toBe(
			'Calculate Arithmetic needed: First question? Second question? Third question?',
		)
		expect(capped.format(intent, recipe, [], ambiguities).prompt).toBe(
			'Calculate Arithmetic needed: First question? Second question?',
		)
		expect(capped.format(intent, recipe, [], ambiguities.slice(0, 1)).prompt).toBe(
			full.format(intent, recipe, [], ambiguities.slice(0, 1)).prompt,
		)
	})

	it('refuses unknown keys and malformed options with OPTIONS', () => {
		for (const bad of [
			{ extra: 1 },
			'bad',
			{ defaults: 'false' },
			{ verbs: { a: 1 } },
			{ limit: 0 },
			{ limit: -2 },
			{ limit: 1.5 },
		]) {
			const error = captureError(() => Reflect.construct(Formatter, [bad]))
			expect(isInterpretError(error) && error.code).toBe('OPTIONS')
		}
	})
})
