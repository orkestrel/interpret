import type { InterpretEventMap } from '@src/core'
import {
	createFactorGroup,
	createFieldFactor,
	createQuantitativeDefinition,
} from '@orkestrel/reason'
import {
	Clarifier,
	createClarifier,
	createDefinitionManager,
	createExtractor,
	createFamilyNarrator,
	createFormatter,
	createGenerator,
	createInterpret,
	createInterpretContext,
	createNormalizer,
	createSubjectManager,
	createRecipeManager,
	DEFAULT_INTERPRET_FLOOR,
	DEFAULT_INTERPRET_HISTORY,
	DefinitionManager,
	createNarrator,
	Extractor,
	FamilyNarrator,
	Formatter,
	Generator,
	Interpret,
	InterpretContext,
	InterpretError,
	isInterpretError,
	Normalizer,
	SubjectManager,
	RecipeManager,
} from '@src/core'
import { captureError, createRecorder, createRecorders } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	buildFamilyQualification,
	buildInterpretRecipe,
	buildInterpretation,
	INTERPRET_ACTIONS,
	INTERPRET_DOMAINS,
} from '../../setup.js'

// This file also verifies the aggregate `@src/core` barrel drops nothing for
// `interprets`: a representative sample of the module's exports resolves in
// BOTH type space (the `import type` block above — a compile-time check) and
// value space (the runtime assertions below).

describe('interprets barrel — value-space sample resolves', () => {
	it('defines every sampled export', () => {
		expect(createInterpret).toBeDefined()
		expect(createNormalizer).toBeDefined()
		expect(createExtractor).toBeDefined()
		expect(createClarifier).toBeDefined()
		expect(createFormatter).toBeDefined()
		expect(createGenerator).toBeDefined()
		expect(createRecipeManager).toBeDefined()
		expect(createSubjectManager).toBeDefined()
		expect(createDefinitionManager).toBeDefined()
		expect(createInterpretContext).toBeDefined()
		expect(isInterpretError).toBeDefined()
		expect(InterpretError).toBeDefined()
		expect(DEFAULT_INTERPRET_FLOOR).toBeDefined()

		expect(DEFAULT_INTERPRET_HISTORY).toBeDefined()
		expect(Interpret).toBeDefined()
		expect(Normalizer).toBeDefined()
		expect(Extractor).toBeDefined()
		expect(Clarifier).toBeDefined()
		expect(Formatter).toBeDefined()
		expect(Generator).toBeDefined()
		expect(RecipeManager).toBeDefined()
		expect(SubjectManager).toBeDefined()
		expect(DefinitionManager).toBeDefined()
		expect(InterpretContext).toBeDefined()
	})
})

describe('createInterpret', () => {
	it('wires a working orchestrator that interprets against an added recipe', () => {
		const interpret = createInterpret({
			recipes: [buildInterpretRecipe()],
			extractor: createExtractor({ actions: INTERPRET_ACTIONS, domains: INTERPRET_DOMAINS }),
		})
		const result = interpret.interpret('calculate arithmetic value 42')
		expect(result.ambiguities).toEqual([])
		expect(result.failures).toEqual([])
		expect(result.subject).toEqual({ value: 42 })
		expect(interpret.recipes()).toHaveLength(1)
	})

	it('honors construction hooks through emitter events', () => {
		const interpretEvents = createRecorder<InterpretEventMap['interpret']>()
		const interpret = createInterpret({
			recipes: [buildInterpretRecipe()],
			extractor: createExtractor({ actions: INTERPRET_ACTIONS, domains: INTERPRET_DOMAINS }),
			on: { interpret: interpretEvents.handler },
		})
		const events = createRecorders<InterpretEventMap, 'interpret' | 'add' | 'destroy'>(
			interpret.emitter,
			['interpret', 'add', 'destroy'],
		)
		interpret.interpret('calculate arithmetic value 42')
		expect(interpretEvents.count).toBe(1)
		expect(events.interpret.count).toBe(1)
		interpret.destroy()
		expect(events.destroy.count).toBe(1)
	})
})

describe('createNormalizer', () => {
	it('wires a working normalizer honoring the neutral built-in contractions', () => {
		const normalizer = createNormalizer()
		expect(normalizer.normalize("it's cold").text).toBe('it is cold')
	})

	it('merges caller options over the neutral defaults', () => {
		const normalizer = createNormalizer({ corrections: { teh: 'the' } })
		expect(normalizer.normalize('teh value').text).toBe('the value')
	})
})

describe('createExtractor', () => {
	it('wires a working extractor honoring caller vocabulary', () => {
		const extractor = createExtractor({ actions: INTERPRET_ACTIONS, domains: INTERPRET_DOMAINS })
		const result = extractor.extract('calculate arithmetic 42')
		expect(result.intent).toEqual({ action: 'calculate', domain: 'arithmetic', confidence: 1 })
		expect(result.numbers).toEqual([42])
	})
})

describe('createClarifier', () => {
	it('wires a working clarifier honoring the configured floor', () => {
		const clarifier = createClarifier({ floor: 0.5 })
		const recipe = buildInterpretRecipe()
		const result = clarifier.clarify([], recipe, undefined, {
			action: 'calculate',
			domain: 'arithmetic',
			confidence: 1,
		})
		expect(result.ambiguities).toEqual([])
	})
})

describe('createFormatter', () => {
	it('wires a working formatter honoring caller verb phrasing', () => {
		const formatter = createFormatter({ verbs: { calculate: 'Calculate' } })
		const result = formatter.format(
			{ action: 'calculate', domain: 'arithmetic', confidence: 1 },
			buildInterpretRecipe(),
			[],
			[],
		)
		expect(result.prompt).toContain('Calculate')
	})
})

describe('createGenerator', () => {
	it('wires a working generator that builds a subject from entities', () => {
		const generator = createGenerator()
		const result = generator.generate(
			[
				{
					name: 'value',
					value: 42,
					provenance: { category: 'extracted', detail: 'keyword' },
					confidence: 1,
				},
			],
			buildInterpretRecipe(),
		)
		expect(result.subject).toEqual({ value: 42 })
		expect(result.mappings).toHaveLength(1)
	})
})

describe('createRecipeManager', () => {
	it('wires a working registry seeded from options', () => {
		const manager = createRecipeManager({ recipes: [buildInterpretRecipe()] })
		expect(manager.count).toBe(1)
		expect(manager.has('recipe-1')).toBe(true)
	})

	it('honors a custom id through add options', () => {
		const manager = createRecipeManager()
		const record = manager.add(buildInterpretRecipe(), { id: 'custom-id' })
		expect(record.id).toBe('custom-id')
		expect(manager.has('custom-id')).toBe(true)
		expect(manager.has('recipe-1')).toBe(false)
	})
})

describe('createSubjectManager', () => {
	it('wires a working registry seeded from options', () => {
		const manager = createSubjectManager({ subjects: [{ value: 1 }] })
		expect(manager.count).toBe(1)
	})

	it('honors a custom id through add options', () => {
		const manager = createSubjectManager()
		const record = manager.add({ value: 1 }, { id: 'custom-subject' })
		expect(record.id).toBe('custom-subject')
		expect(manager.has('custom-subject')).toBe(true)
	})
})

describe('createDefinitionManager', () => {
	const definition = createQuantitativeDefinition('d1', 'D1', [
		createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
	])

	it('wires a working registry seeded from options', () => {
		const manager = createDefinitionManager({ definitions: [definition] })
		expect(manager.count).toBe(1)
		expect(manager.has('d1')).toBe(true)
	})

	it('honors a custom id through add options', () => {
		const manager = createDefinitionManager()
		const record = manager.add(definition, { id: 'custom-definition' })
		expect(record.id).toBe('custom-definition')
		expect(manager.has('custom-definition')).toBe(true)
		expect(manager.has('d1')).toBe(false)
	})
})

describe('createFamilyNarrator', () => {
	it('builds a family narrator over the narrator and the options it is given', () => {
		const glossary = { labels: {}, scopes: { deposit: 'Held sum' } }
		const narrator = createNarrator({ glossary })
		const definition = buildFamilyQualification()
		const family = createFamilyNarrator(narrator, { glossary })
		expect(family).toBeInstanceOf(FamilyNarrator)
		expect(family.describe(definition)).toEqual(narrator.describe(definition))
		expect(JSON.stringify(family.describe(definition))).toContain('Held sum')
		expect(JSON.stringify(createFamilyNarrator(narrator).describe(definition))).not.toContain(
			'Held sum',
		)
	})
})

describe('createInterpretContext', () => {
	it('wires a working context honoring session and history options', () => {
		const context = createInterpretContext({ session: 'turn-1', history: 2 })
		expect(context.session).toBe('turn-1')
		expect(context.previous()).toEqual([])
		context.add(buildInterpretation())
		context.add(buildInterpretation())
		context.add(buildInterpretation())
		expect(context.previous()).toHaveLength(2)
	})
})

describe('factory option hygiene', () => {
	it('enforces OPTIONS and single-read semantics on manager and context factories', () => {
		for (const factory of [
			createInterpretContext,
			createRecipeManager,
			createSubjectManager,
			createDefinitionManager,
		]) {
			const unknown = captureError(() => {
				Reflect.apply(factory, undefined, [{ unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.apply(factory, undefined, [bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}
		}

		for (const history of [Number.NaN, -1, 1.5]) {
			const invalid = captureError(() => createInterpretContext({ history }))
			expect(isInterpretError(invalid) && invalid.code === 'OPTIONS').toBe(true)
		}

		const contextReads = { session: 0, history: 0 }
		const context = createInterpretContext(
			new Proxy(
				{ session: 's1', history: 2 },
				{
					get: (target, key) => {
						if (key === 'session') {
							contextReads.session += 1
							return target.session
						}
						if (key === 'history') {
							contextReads.history += 1
							return target.history
						}
						return undefined
					},
				},
			),
		)
		expect(contextReads).toEqual({ session: 1, history: 1 })
		expect(context.session).toBe('s1')

		const recipeReads = { recipes: 0 }
		const recipes = createRecipeManager(
			new Proxy(
				{ recipes: [buildInterpretRecipe()] },
				{
					get: (target, key) => {
						if (key === 'recipes') {
							recipeReads.recipes += 1
							return target.recipes
						}
						return undefined
					},
				},
			),
		)
		expect(recipeReads.recipes).toBe(1)
		expect(recipes.count).toBe(1)

		const subjectReads = { subjects: 0 }
		const subjects = createSubjectManager(
			new Proxy(
				{ subjects: [{ value: 1 }] },
				{
					get: (target, key) => {
						if (key === 'subjects') {
							subjectReads.subjects += 1
							return target.subjects
						}
						return undefined
					},
				},
			),
		)
		expect(subjectReads.subjects).toBe(1)
		expect(subjects.count).toBe(1)

		const definitionReads = { definitions: 0 }
		const definition = createQuantitativeDefinition('d1', 'D1', [
			createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
		])
		const definitions = createDefinitionManager(
			new Proxy(
				{ definitions: [definition] },
				{
					get: (target, key) => {
						if (key === 'definitions') {
							definitionReads.definitions += 1
							return target.definitions
						}
						return undefined
					},
				},
			),
		)
		expect(definitionReads.definitions).toBe(1)
		expect(definitions.count).toBe(1)
	})

	it('enforces OPTIONS, context+history, and single-read semantics on createInterpret and stage factories', () => {
		const unknown = captureError(() => {
			Reflect.apply(createInterpret, undefined, [{ unknown: true }])
		})
		expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

		for (const bad of ['invalid', null, 42, ['a']]) {
			const nonRecord = captureError(() => {
				Reflect.apply(createInterpret, undefined, [bad])
			})
			expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
		}

		const throwing = captureError(() =>
			createInterpret(
				new Proxy(
					{ floor: 0.5 },
					{
						get: (_target, key) => {
							if (key === 'floor') throw new Error('boom')
							return undefined
						},
					},
				),
			),
		)
		expect(isInterpretError(throwing) && throwing.code === 'OPTIONS').toBe(true)

		for (const history of [Number.NaN, -1, 1.5]) {
			const invalid = captureError(() => createInterpret({ history }))
			expect(isInterpretError(invalid) && invalid.code === 'OPTIONS').toBe(true)
		}

		const conflict = captureError(() =>
			createInterpret({ context: createInterpretContext(), history: 4 }),
		)
		expect(isInterpretError(conflict) && conflict.code === 'OPTIONS').toBe(true)

		const interpretReads = { floor: 0, history: 0 }
		const interpret = createInterpret(
			new Proxy(
				{ floor: 0.4, history: 2 },
				{
					get: (target, key) => {
						if (key === 'floor') {
							interpretReads.floor += 1
							return target.floor
						}
						if (key === 'history') {
							interpretReads.history += 1
							return target.history
						}
						return undefined
					},
				},
			),
		)
		expect(interpretReads).toEqual({ floor: 1, history: 1 })
		interpret.destroy()

		for (const stage of [createNormalizer, createExtractor, createClarifier, createFormatter]) {
			const stageUnknown = captureError(() => {
				Reflect.apply(stage, undefined, [{ unknown: true }])
			})
			expect(isInterpretError(stageUnknown) && stageUnknown.code === 'OPTIONS').toBe(true)

			const stageNonRecord = captureError(() => {
				Reflect.apply(stage, undefined, ['invalid'])
			})
			expect(isInterpretError(stageNonRecord) && stageNonRecord.code === 'OPTIONS').toBe(true)
		}

		const narrator = createNarrator()
		const familyUnknown = captureError(() => {
			Reflect.apply(createFamilyNarrator, undefined, [narrator, { unknown: true }])
		})
		expect(isInterpretError(familyUnknown) && familyUnknown.code === 'OPTIONS').toBe(true)
	})

	it('preserves OPTIONS, LEXICON, and GLOSSARY domains on createNarrator', () => {
		const unknown = captureError(() => {
			Reflect.apply(createNarrator, undefined, [{ unknown: true }])
		})
		expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

		const nonRecord = captureError(() => {
			Reflect.apply(createNarrator, undefined, ['invalid'])
		})
		expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)

		const throwingLexicon = captureError(() =>
			createNarrator(
				new Proxy(
					{ locale: 'en-US' },
					{
						get: (_target, key) => {
							if (key === 'locale') throw new Error('boom')
							return undefined
						},
					},
				),
			),
		)
		expect(isInterpretError(throwingLexicon) && throwingLexicon.code === 'LEXICON').toBe(true)

		const throwingGlossary = captureError(() =>
			createNarrator(
				new Proxy(
					{ glossary: { labels: {} } },
					{
						get: (_target, key) => {
							if (key === 'glossary') throw new Error('boom')
							return undefined
						},
					},
				),
			),
		)
		expect(isInterpretError(throwingGlossary) && throwingGlossary.code === 'GLOSSARY').toBe(true)
	})
})
