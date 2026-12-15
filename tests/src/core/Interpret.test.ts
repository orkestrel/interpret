import type {
	ClarifierInterface,
	ExtractorInterface,
	FormatterInterface,
	GeneratorInterface,
	InterpretEventMap,
	Interpretation,
	NormalizerInterface,
	NumberScanOptions,
} from '@src/core'
import {
	arrayShape,
	booleanShape,
	isRecord,
	isString,
	numberShape,
	objectShape,
	optionalShape,
	parseJSON,
	rawShape,
	seededRandom,
	stringShape,
} from '@orkestrel/contract'
import {
	createAtom,
	createConstant,
	createEquation,
	createLogicalDefinition,
	createOperation,
	createReason,
	createRule,
	createSymbolicDefinition,
	createSymbolicReasoner,
	createVariable,
} from '@orkestrel/reason'
import {
	createNarrator,
	createInterpret,
	createExtractor,
	createRecipeContract,
	digestValue,
	Interpret,
	Extractor,
	interpretationContract,
	INTERPRET_TEXT_LIMIT,
	InterpretContext,
	isInterpretation,
	isInterpretError,
	isRecipe,
	Normalizer,
	projectInterpretation,
	quantityBoundShape,
	renderAccount,
} from '@src/core'
import { captureError, createRecorders, invokeUnchecked, requireValue } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	buildInsuranceRecipe,
	LOAN_HISTORIES,
	WAIT_READINGS,
	UNSTATED_UNITS,
	UNBOUND_LINK_READINGS,
	NUMBER_LINK_READINGS,
	REFUSAL_READINGS,
	REVIEWER_LOAN_READINGS,
	buildInterpretRecipe,
	buildLoanRecipe,
	createCorpusExtractor,
	asRecord,
	createWeakInterpretExtractor,
	dropRecipeShapes,
	UNCOMPILABLE_SHAPE,
	createInterpretStageFailures,
	AMENDED_TURNS,
	buildCorpusInterpret,
	buildInterpretation,
	buildProposedEntity,
	buildStatedEntity,
	buildStatisticsRecipe,
	collectInterpretCorpusRecipes,
	composeInterpretation,
	CONTINUED_TURNS,
	CONTINUED_VALUES,
	DISTRACTING_TURNS,
	freezeFixture,
	seedInterpretContext,
	SUPPLIED_AMENDMENT,
	SUPPLIED_TURNS,
} from '../../setup.js'

// The `Interpret` orchestrator — registry, synchronous
// `[normalize, extract, clarify, format, generate]` pipeline,
// explicit NO_RECIPE / LOW_CONFIDENCE gates, visible stage-throw failures,
// reverse passthroughs, emitter, and DESTROYED teardown.

describe('Interpret', () => {
	it('asks for conflicting microscope hours with the stated candidates', () => {
		const interpret = createInterpret({
			extractor: createExtractor({
				actions: { reserve: 'calculate' },
				domains: { arithmetic: ['laboratory'] },
			}),
			recipes: [
				buildInterpretRecipe({
					mappings: [{ entity: 'hours', aliases: [], field: 'hours' }],
					shape: objectShape({ hours: numberShape() }),
				}),
			],
		})
		const result = interpret.interpret(
			"Reserve the laboratory microscope for 97 hours. I've completed 38 hours of training on it, a supervisor will be present for 16 hours",
		)
		interpret.destroy()
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ field: 'hours', candidates: ['97', '38', '16'] }),
			]),
		)
	})
	it('asks for conflicting hours separated by normalized newlines', () => {
		const interpret = createInterpret({
			extractor: createExtractor({
				actions: { reserve: 'calculate' },
				domains: { arithmetic: ['lab'] },
			}),
			recipes: [
				buildInterpretRecipe({
					mappings: [{ entity: 'hours', aliases: [], field: 'hours' }],
					shape: objectShape({ hours: numberShape() }),
				}),
			],
		})
		const result = interpret.interpret('reserve lab\n97 hours\n38 hours\n16 hours')
		interpret.destroy()
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ field: 'hours', candidates: ['97', '38', '16'] }),
			]),
		)
	})
	it.each(REFUSAL_READINGS)(
		'records the first refusal in $text',
		({ text, names, items, collection }) => {
			const interpret = new Interpret({
				extractor: new Extractor({
					actions: Object.fromEntries(names.map((name) => [name, 'calculate'])),
					domains: { arithmetic: names },
				}),
				recipes: [
					buildInterpretRecipe({
						mappings: names.map((entity) => ({ entity, aliases: [], field: entity })),
						shape: objectShape(
							Object.fromEntries(
								names.map((name) => [
									name,
									collection === true ? arrayShape(numberShape()) : numberShape(),
								]),
							),
						),
						computations: [],
					}),
				],
			})
			const result = interpret.interpret(text)
			expect(result.refusals).toEqual(items.length === 0 ? undefined : { items, omitted: 0 })
			const projected = projectInterpretation(result)
			expect(interpretationContract.is(projected)).toBe(true)
			expect(interpretationContract.is(parseJSON(JSON.stringify(projected)))).toBe(true)
			expect(result.failures).toEqual([])
			for (const item of result.refusals?.items ?? [])
				expect(item.start).toBeLessThanOrEqual(item.end)
			interpret.destroy()
		},
	)
	it.each(REVIEWER_LOAN_READINGS)('keeps the reviewer refusal for $text', ({ text, field }) => {
		const interpret = new Interpret({
			extractor: createExtractor({ actions: { loan: 'apply' }, domains: { lending: ['loan'] } }),
			recipes: [
				buildInterpretRecipe({
					domain: 'lending',
					intents: ['apply'],
					computations: [],
					mappings: ['amount', 'income', 'years', 'collateral'].map((entity) => ({
						entity,
						aliases: [],
						field: entity,
					})),
					shape: objectShape({
						amount: numberShape(),
						income: numberShape(),
						years: numberShape(),
						collateral: optionalShape(numberShape()),
					}),
				}),
			],
		})
		const result = interpret.interpret(text)
		expect(result.failures).toEqual([])
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities.map((ambiguity) => ambiguity.field)).toContain(field)
		expect(result.entities.find((entity) => entity.name === field)).toBeUndefined()
		interpret.destroy()
	})
	it.each(['and', 'with'])('holds both amounts across the %s link', (link) => {
		const interpret = new Interpret({
			extractor: createCorpusExtractor(),
			recipes: [
				buildInterpretRecipe({
					mappings: [
						{ entity: 'amount', aliases: [], field: 'amount' },
						{ entity: 'income', aliases: [], field: 'income' },
					],
					shape: objectShape({ amount: numberShape(), income: numberShape() }),
					computations: [],
				}),
			],
		})
		const result = interpret.interpret(`calculate arithmetic amount 50000 ${link} income 120000`)
		expect(result.subject).toEqual({ amount: 50000, income: 120000 })
		expect(result.ambiguities).toEqual([])
		interpret.destroy()
	})
	it.each([...UNSTATED_UNITS, ...UNBOUND_LINK_READINGS, ...NUMBER_LINK_READINGS])(
		'asks and holds no value for $text',
		({ entity, text }) => {
			const interpret = new Interpret({
				extractor: createCorpusExtractor(),
				recipes: [
					buildInterpretRecipe({
						mappings: [{ entity, aliases: [], field: 'value' }],
						shape: objectShape({ value: numberShape() }),
						computations: [],
					}),
				],
			})
			const result = interpret.interpret(`calculate arithmetic ${text}`)
			expect(result.subject).toBeUndefined()
			expect(result.entities).toEqual([])
			expect(result.ambiguities.map((ambiguity) => ambiguity.field)).toContain('value')
			interpret.destroy()
		},
	)
	it('refuses oversized text at normalization with a coded failure and no subject', () => {
		const interpret = new Interpret()
		const result = interpret.interpret(' '.repeat(65_537))
		expect(result.subject).toBeUndefined()
		expect(result.failures.map((failure) => failure.code)).toEqual(['TEXT_LIMIT'])
		expect(result.stages[0]?.failed).toBe(true)
		interpret.destroy()
	})
	it.each(WAIT_READINGS)('reads the wait cue in $text', ({ text, entity, value }) => {
		const interpret = new Interpret({
			recipes: [
				buildInterpretRecipe({
					mappings: [{ entity, aliases: [], field: 'value' }],
					shape: objectShape({ value: numberShape() }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret(`calculate arithmetic ${text}`)
		expect(result.subject?.value).toBe(value)
		expect(result.entities.map((found) => found.value)).toEqual(value === undefined ? [] : [value])
		expect(result.ambiguities.length > 0).toBe(value === undefined)
		interpret.destroy()
	})
	it.each(LOAN_HISTORIES)(
		'reuses a loan interpreter with history $history',
		({ history, subject, questions, carried }) => {
			const interpret = new Interpret({
				...(history === undefined ? {} : { history }),
				extractor: createExtractor({ actions: { apply: 'apply' }, domains: { lending: ['loan'] } }),
				recipes: [
					buildInterpretRecipe({
						domain: 'lending',
						intents: ['apply'],
						computations: [],
						mappings: [
							{ entity: 'amount', aliases: [], field: 'amount' },
							{ entity: 'income', aliases: [], field: 'income' },
							{ entity: 'years', aliases: [], field: 'years' },
							{ entity: 'collateral', aliases: [], field: 'collateral' },
						],
						shape: objectShape({
							amount: numberShape(),
							income: numberShape(),
							years: numberShape(),
							collateral: optionalShape(numberShape()),
						}),
					}),
				],
			})
			expect(
				interpret.interpret(
					'apply for a loan: amount 500000, income 120000, years 5, collateral 50000',
				).subject,
			).toEqual({ amount: 500000, income: 120000, years: 5, collateral: 50000 })
			const second = interpret.interpret('apply for a loan: amount 50000, income 120000')
			expect(second.ambiguities.map((ambiguity) => ambiguity.field)).toEqual(questions)
			expect(second.subject).toEqual(subject)
			expect(Object.hasOwn(second, 'subject')).toBe(subject !== undefined)
			expect(
				second.entities
					.filter((entity) => entity.provenance.category === 'carried')
					.map((entity) => entity.name),
			).toEqual(carried)
			interpret.destroy()
		},
	)
	it('asks instead of claiming pages through a fuzzy age alias', () => {
		const interpret = new Interpret({
			recipes: [
				buildInterpretRecipe({
					mappings: [{ entity: 'pages', aliases: ['page'], field: 'value' }],
					shape: objectShape({ value: numberShape() }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic at age 6')
		expect(result.recipe).toBe('recipe-1')
		expect(result.subject).toBeUndefined()
		expect(result.entities).toEqual([])
		expect(result.ambiguities).not.toEqual([])
		const exact = interpret.interpret('calculate arithmetic at page 6')
		expect(exact.subject).toEqual({ value: 6 })
		expect(exact.ambiguities).toEqual([])
		interpret.destroy()
	})

	it('requires an exact alias before collecting an array', () => {
		const interpret = new Interpret({
			recipes: [
				buildInterpretRecipe({
					mappings: [{ entity: 'reading', aliases: ['value'], field: 'value' }],
					shape: objectShape({ value: arrayShape(numberShape()) }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic valu 42')
		expect(result.subject).toBeUndefined()
		expect(result.entities).toEqual([])
		expect(result.ambiguities).not.toEqual([])
		interpret.destroy()
	})

	it.each(['value 25 now', 'Sorry to ask, value 25 now'])(
		'asks over a trailing now, while punctuation keeps it an ordinary statement: %s',
		(text) => {
			const interpret = new Interpret({
				recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
				extractor: createCorpusExtractor(),
			})
			const result = interpret.interpret(`calculate arithmetic ${text}`)
			expect(result.subject).toBeUndefined()
			expect(result.entities).toEqual([])
			expect(result.ambiguities.map((ambiguity) => ambiguity.field)).toContain('value')
			const separated = interpret.interpret(
				`calculate arithmetic ${text.replace('25 now', '25, now')}`,
			)
			expect(separated.subject).toEqual({ value: 25 })
			expect(separated.ambiguities).toEqual([])
			interpret.destroy()
		},
	)

	it.each(['value 73, hang on, 71', 'value 73, used to be 71'])(
		'asks on the explicit correction: %s',
		(text) => {
			const interpret = new Interpret({
				recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
				extractor: createCorpusExtractor(),
			})
			const result = interpret.interpret(`calculate arithmetic ${text}`)
			expect(result.subject).toBeUndefined()
			expect(result.entities).toEqual([])
			expect(result.ambiguities).not.toEqual([])
			interpret.destroy()
		},
	)

	it.each([
		{ text: 'There are 73 panels — sorry, 71.', entity: 'panels' },
		{ text: "The panels were going to be 460 watts, and now they're 590.", entity: 'watts' },
	])('asks about the superseded $entity without substituting its rival', ({ text, entity }) => {
		const interpret = new Interpret({
			recipes: [
				buildInterpretRecipe({
					mappings: [{ entity, aliases: [], field: 'value' }],
					shape: objectShape({ value: numberShape() }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret(`calculate arithmetic ${text}`)
		expect(result.recipe).toBe('recipe-1')
		expect(result.subject).toBeUndefined()
		expect(result.entities).toEqual([])
		expect(result.ambiguities).not.toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('asks instead of collecting superseded array values', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: arrayShape(numberShape()) }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value 73, sorry, 71')
		expect(result.subject).toBeUndefined()
		expect(result.entities).toEqual([])
		expect(result.ambiguities).not.toEqual([])
		interpret.destroy()
	})

	it('asks rather than collecting an empty array from unreadable input', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: arrayShape(numberShape()) }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value 1.2M')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		interpret.destroy()
	})

	it('asks on an unclaimed number but retains a default beside a phone', () => {
		const interpret = new Interpret({
			recipes: [
				buildInterpretRecipe({
					shape: objectShape({ value: optionalShape(numberShape(), { default: 10 }) }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const asked = interpret.interpret('calculate arithmetic 42')
		expect(asked.subject).toBeUndefined()
		expect(asked.ambiguities[0]?.candidates).toEqual(['42'])
		const phone = interpret.interpret('calculate arithmetic call me at 5551234')
		expect(phone.subject).toEqual({ value: 10 })
		expect(phone.ambiguities).toEqual([])
		const undeclared = interpret.interpret('calculate arithmetic call 555-0142')
		expect(undeclared.subject).toBeUndefined()
		expect(undeclared.ambiguities[0]?.candidates).toEqual(['555-0142'])
		interpret.destroy()
	})

	it('requires an anchor before collecting an array mapping', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: arrayShape(numberShape()) }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic 42')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('refuses a negated anchored value', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value is not 20')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('refuses an intervening population phrase', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value for 20 people')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('refuses an intervening unknown fee phrase', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value unknown fee 20')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('assigns the exact shorthand value instead of its digit fragment', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value 50k')
		expect(result.subject).toEqual({ value: 50000 })
		expect(result.ambiguities).toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('assigns the exact monetary scale instead of its digit fragment', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value $1.2M')
		expect(result.subject).toEqual({ value: 1200000 })
		expect(result.ambiguities).toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('asks instead of assigning a range fragment', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value 3-4')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	it('asks instead of assigning an unreadable shorthand value', () => {
		const interpret = new Interpret({
			recipes: [buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate arithmetic value 1.2M')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		expect(result.failures).toEqual([])
		interpret.destroy()
	})

	describe('registry', () => {
		it('adds, looks up, lists, and removes recipes as plain data', () => {
			const interpret = new Interpret()
			const recipe = buildInterpretRecipe()
			interpret.add(recipe)
			expect(interpret.recipe('recipe-1')).toEqual(recipe)
			expect(interpret.recipes()).toEqual([recipe])
			expect(interpret.remove('recipe-1')).toBe(true)
			expect(interpret.recipe('recipe-1')).toBeUndefined()
			interpret.destroy()
		})

		it('removes a listed batch all-or-nothing, and every recipe with no argument', () => {
			const interpret = new Interpret()
			interpret.add(buildInterpretRecipe())
			interpret.add(buildInsuranceRecipe())
			expect(interpret.remove(['recipe-1', 'absent'])).toBe(false)
			expect(interpret.recipes()).toHaveLength(2)
			expect(interpret.remove(['recipe-1', 'insurance-auto'])).toBe(true)
			expect(interpret.recipes()).toEqual([])
			interpret.add(buildInterpretRecipe())
			expect(interpret.remove()).toBeUndefined()
			expect(interpret.recipes()).toEqual([])
			interpret.destroy()
		})

		it('emits add with the recipe id', () => {
			const interpret = new Interpret()
			const events = createRecorders<InterpretEventMap, 'add'>(interpret.emitter, ['add'])
			interpret.add(buildInterpretRecipe())
			expect(events.add.calls).toEqual([['recipe-1']])
			interpret.destroy()
		})
	})

	describe('pipeline', () => {
		it('runs the normalize/extract/clarify/format/generate stages in order and produces a complete result', () => {
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
			})
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.stages.map((stage) => stage.stage)).toEqual([
				'normalize',
				'extract',
				'clarify',
				'format',
				'generate',
			])
			expect(result.stages.every((stage) => !stage.failed)).toBe(true)
			expect(result.ambiguities).toEqual([])
			expect(result.failures).toEqual([])
			expect(result.subject).toMatchObject({ age: 25, accidents: 0, coverage: 'standard' })
			expect(result.text).toBe('calculate insurance age 25')
			expect(result.digest).toBe(
				digestValue({
					text: 'calculate insurance age 25',
					recipeId: 'insurance-auto',
					version: 1,
					subject: result.subject,
					definition: result.definition,
				}),
			)
			interpret.destroy()
		})

		it('stores no completeness flag, so a reader derives it from ambiguities and failures', () => {
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
			})
			const resolved = interpret.interpret('calculate insurance age 25')
			const unresolved = interpret.interpret('what is the meaning of life')

			expect(Object.hasOwn(resolved, 'complete')).toBe(false)
			expect(Object.hasOwn(unresolved, 'complete')).toBe(false)
			expect(resolved.ambiguities).toEqual([])
			expect(resolved.failures).toEqual([])
			expect(unresolved.failures).not.toEqual([])
			interpret.destroy()
		})

		it('records structured, non-blob per-stage input/output snapshots that chain across stages', () => {
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
			})
			const result = interpret.interpret('calculate insurance age 25')
			const normalize = result.stages[0]
			const extract = result.stages[1]
			expect(typeof normalize?.output).not.toBe('string')
			expect(normalize?.output).toEqual({ text: 'calculate insurance age 25', changes: [] })
			const normalizeOutput = normalize?.output
			if (!isRecord(normalizeOutput) || !isString(normalizeOutput.text)) {
				throw new Error('expected a NormalizeResult output')
			}
			expect(extract?.input).toBe(normalizeOutput.text)
			interpret.destroy()
		})

		it('emits interpret once and error zero on the happy path', () => {
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
			})
			const events = createRecorders<InterpretEventMap, 'interpret' | 'error'>(interpret.emitter, [
				'interpret',
				'error',
			])
			interpret.interpret('calculate insurance age 25')
			expect(events.interpret.count).toBe(1)
			expect(events.error.count).toBe(0)
			interpret.destroy()
		})
	})

	describe('nO_RECIPE gate', () => {
		it('yields an explicit incomplete result with a field:intent ambiguity, never a fallback recipe', () => {
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
			})
			const result = interpret.interpret('what is the meaning of life')
			expect(result.ambiguities).not.toEqual([])
			expect(result.subject).toBeUndefined()
			expect(result.definition).toBeUndefined()
			expect(result.entities).toEqual([])
			expect(result.confidence).toBe(0)
			expect(result.ambiguities[0]?.field).toBe('intent')
			expect(result.ambiguities[0]?.required).toBe(true)
			expect(result.ambiguities[0]?.candidates).toEqual(['insurance'])
			expect(result.failures[0]?.code).toBe('NO_RECIPE')
			expect(result.failures[0]?.message).toBe('No added recipe matched the classified intent')
			expect(result.digest).toBe(
				digestValue({
					text: 'what is the meaning of life',
					recipeId: undefined,
					version: undefined,
					subject: undefined,
					definition: undefined,
				}),
			)
			expect(result.stages).toHaveLength(5)
			interpret.destroy()
		})

		it('renders the gate question through the lexicon, so a caller rewords it', () => {
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
				narrator: { lexicon: { frames: { 'ambiguity.intent': 'Which domain?' } } },
			})
			const result = interpret.interpret('what is the meaning of life')
			expect(result.ambiguities[0]?.question).toBe('Which domain?')
			interpret.destroy()
		})

		it('fires NO_RECIPE even against a non-empty registry (no recipes[0] fallback)', () => {
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
			})
			const result = interpret.interpret('compute statistics 42')
			expect(result.ambiguities).not.toEqual([])
			expect(result.failures[0]?.code).toBe('NO_RECIPE')
			interpret.destroy()
		})
	})

	describe('lOW_CONFIDENCE gate', () => {
		it('honors the configured floor: a matched recipe with sub-floor intent is incomplete, entities still assigned', () => {
			const weakExtractor: ExtractorInterface = createWeakInterpretExtractor()
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: weakExtractor,
			})
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.ambiguities).not.toEqual([])
			expect(result.subject).toBeUndefined()
			expect(result.failures[0]?.code).toBe('LOW_CONFIDENCE')
			expect(result.ambiguities[0]?.field).toBe('intent')
			expect(result.entities.map((entity) => entity.name)).toContain('age')
			interpret.destroy()
		})
	})

	describe('stage failures', () => {
		it('marks a throwing stage on its record AND on failures, emits error, and stays visible-incomplete', () => {
			const throwingNormalizer: NormalizerInterface = createInterpretStageFailures().normalizer
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
				normalizer: throwingNormalizer,
			})
			const events = createRecorders<InterpretEventMap, 'interpret' | 'error'>(interpret.emitter, [
				'interpret',
				'error',
			])
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.stages[0]?.failed).toBe(true)
			expect(result.stages[0]?.error).toBe('boom')
			expect(result.stages).toHaveLength(5)
			expect(result.failures.map((failure) => failure.code)).toEqual(['NORMALIZE_FAILED'])
			expect(events.error.count).toBe(1)
			expect(events.interpret.count).toBe(1)
			interpret.destroy()
		})

		it('marks EXTRACT_FAILED on a throwing extractor', () => {
			const throwingExtractor: ExtractorInterface = createInterpretStageFailures().extractor
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: throwingExtractor,
			})
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.stages[1]?.failed).toBe(true)
			expect(result.stages[1]?.error).toBe('extract boom')
			expect(result.stages).toHaveLength(5)
			expect(result.failures.map((failure) => failure.code)).toEqual(['EXTRACT_FAILED'])
			interpret.destroy()
		})

		it('marks CLARIFY_FAILED on a throwing clarifier', () => {
			const throwingClarifier: ClarifierInterface = createInterpretStageFailures().clarifier
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
				clarifier: throwingClarifier,
			})
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.stages[2]?.failed).toBe(true)
			expect(result.stages[2]?.error).toBe('clarify boom')
			expect(result.stages).toHaveLength(5)
			expect(result.failures.map((failure) => failure.code)).toEqual(['CLARIFY_FAILED'])
			interpret.destroy()
		})

		it('marks FORMAT_FAILED on a throwing formatter', () => {
			const throwingFormatter: FormatterInterface = createInterpretStageFailures().formatter
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
				formatter: throwingFormatter,
			})
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.stages[3]?.failed).toBe(true)
			expect(result.stages[3]?.error).toBe('format boom')
			expect(result.stages).toHaveLength(5)
			expect(result.failures.map((failure) => failure.code)).toEqual(['FORMAT_FAILED'])
			interpret.destroy()
		})

		it('marks GENERATE_FAILED on a throwing generator', () => {
			const throwingGenerator: GeneratorInterface = createInterpretStageFailures().generator
			const interpret = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
				generator: throwingGenerator,
			})
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.stages[4]?.failed).toBe(true)
			expect(result.stages[4]?.error).toBe('generate boom')
			expect(result.stages).toHaveLength(5)
			expect(result.failures.map((failure) => failure.code)).toEqual(['GENERATE_FAILED'])
			interpret.destroy()
		})
	})

	describe('reverse direction', () => {
		it('delegates describe to its owned narrator', () => {
			const interpret = new Interpret()
			const definition = buildInterpretRecipe().definition
			expect(interpret.describe(definition)).toEqual(createNarrator().describe(definition))
			interpret.destroy()
		})

		it('delegates narrate to its owned narrator', () => {
			const interpret = new Interpret()
			const reason = createReason({ reasoners: [createSymbolicReasoner()] })
			const definition = createSymbolicDefinition('r', 'R', [
				createEquation('e1', createVariable('x'), createConstant(5), 'x'),
			])
			const result = reason.reason({}, definition)
			const account = interpret.narrate(definition, result)
			expect(account).toEqual(createNarrator().narrate(definition, result))
			expect(renderAccount(account)).toBe('x is 5\n  x = 5')
			reason.destroy()
			interpret.destroy()
		})

		it('honors the words supplied through the narrator option group', () => {
			const interpret = new Interpret({
				narrator: {
					lexicon: { frames: { 'result.solution': '{{label}} comes to {{value}}' } },
					glossary: { labels: { x: 'The total' } },
				},
			})
			const reason = createReason({ reasoners: [createSymbolicReasoner()] })
			const definition = createSymbolicDefinition('r', 'R', [
				createEquation('e1', createVariable('x'), createConstant(5), 'x'),
			])
			const account = interpret.narrate(definition, reason.reason({}, definition))
			expect(renderAccount(account)).toBe('The total comes to 5\n  The total = 5')
			reason.destroy()
			interpret.destroy()
		})

		it('refuses malformed words at construction', () => {
			const error = captureError(
				() => new Interpret({ narrator: { glossary: { labels: { x: '' } } } }),
			)
			expect(isInterpretError(error) && error.code).toBe('GLOSSARY')
		})

		it('exposes the shared narrator getter and refuses it after destroy', () => {
			const interpret = new Interpret({
				narrator: { glossary: { labels: { age: 'applicant age' } } },
			})
			expect(interpret.narrator.label('age')).toBe('applicant age')
			interpret.destroy()
			const error = captureError(() => interpret.narrator)
			expect(isInterpretError(error) && error.code).toBe('DESTROYED')
		})

		it('resolves missing domain from Recipe.keywords on a unique match without inventing action and leaves ambiguous hits unresolved', () => {
			const shipping = buildInterpretRecipe({
				id: 'shipping',
				domain: 'logistics',
				intents: ['dispatch'],
				keywords: ['parcel', 'freight'],
				mappings: [{ entity: 'weight', aliases: ['weight'], field: 'weight' }],
				shape: objectShape({ weight: numberShape() }),
			})
			const tariff = buildInterpretRecipe({
				id: 'tariff',
				domain: 'customs',
				intents: ['assess'],
				keywords: ['freight', 'duty'],
				mappings: [{ entity: 'weight', aliases: ['weight'], field: 'weight' }],
				shape: objectShape({ weight: numberShape() }),
			})
			const interpret = new Interpret({ recipes: [shipping, tariff] })
			const matched = interpret.interpret('dispatch parcel weight 5')
			expect(matched.recipe).toBe('shipping')
			expect(matched.intent.domain).toBe('logistics')
			expect(matched.intent.action).toBeUndefined()
			expect(matched.subject).toEqual({ weight: 5 })

			const ambiguous = interpret.interpret('freight weight 5')
			expect(ambiguous.recipe).toBeUndefined()
			expect(ambiguous.failures.some((item) => item.code === 'NO_RECIPE')).toBe(true)

			const missed = interpret.interpret('hello weight 5')
			expect(missed.recipe).toBeUndefined()
			expect(missed.failures.some((item) => item.code === 'NO_RECIPE')).toBe(true)
			interpret.destroy()
		})

		it('refuses malformed constructor and turn option bags with OPTIONS', () => {
			const context = new InterpretContext()
			for (const bad of [
				{ extra: true },
				'bad',
				{ floor: 2 },
				{ floor: -0.1 },
				{ history: -1 },
				{ history: Number.NaN },
				{ history: 1.5 },
				{ context, history: 4 },
			]) {
				const refused = captureError(() => Reflect.construct(Interpret, [bad]))
				expect(isInterpretError(refused) && refused.code).toBe('OPTIONS')
			}
			context.destroy()

			const interpret = new Interpret()
			for (const bad of [{ extra: true }, 'bad']) {
				const refused = captureError(() =>
					invokeUnchecked(interpret, interpret.interpret, ['hello', bad]),
				)
				expect(isInterpretError(refused) && refused.code).toBe('OPTIONS')
			}
			interpret.destroy()
		})
	})

	describe('teardown', () => {
		it('emits destroy once and throws DESTROYED afterwards, keeping the emitter getter alive', () => {
			const interpret = new Interpret()
			const events = createRecorders<InterpretEventMap, 'destroy'>(interpret.emitter, ['destroy'])
			interpret.destroy()
			interpret.destroy()
			expect(events.destroy.count).toBe(1)
			expect(interpret.emitter).toBeDefined()
			const error = captureError(() => interpret.interpret('x'))
			expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
		})

		it('leaves a caller-supplied context alive, and a second orchestrator keeps using it', () => {
			const context = new InterpretContext({ session: 'shared', history: 16 })
			const first = new Interpret({ context })
			const second = new Interpret({ context })
			first.destroy()
			expect(context.session).toBe('shared')
			expect(context.previous()).toEqual([])
			second.interpret('calculate arithmetic 42')
			expect(context.previous()).toHaveLength(1)
			second.destroy()
			expect(context.session).toBe('shared')
			context.destroy()
			const error = captureError(() => context.previous())
			expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
		})

		// The teardown of a context the orchestrator constructed itself has no
		// public observer: `Interpret` publishes no context accessor, so nothing
		// outside can read that context's state or subscribe to its emitter. The
		// supplied-context case above is the half a caller can drive, and it is the
		// half that matters — a shared context outliving one orchestrator.
	})
})

describe("Interpret — the recipe's shape", () => {
	const shape = objectShape({
		age: numberShape({ description: 'How old are you?' }),
		term: optionalShape(numberShape(), { default: 12 }),
	})
	const recipe = buildInsuranceRecipe({
		mappings: [{ entity: 'age', aliases: [], field: 'age' }],
		computations: [],
		shape,
	})

	it('omits the subject while a required ambiguity is open, and keeps the definition', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance')
		expect(Object.hasOwn(result, 'subject')).toBe(false)
		expect(result.definition).toEqual(recipe.definition)
		expect(result.ambiguities[0]?.question).toBe('How old are you?')
		expect(result.ambiguities[0]?.fault).toEqual({
			reason: 'missing',
			path: ['age'],
			expected: 'number',
		})
		expect(result.digest).toBe(
			digestValue({
				text: 'calculate insurance',
				recipeId: recipe.id,
				version: 1,
				subject: undefined,
				definition: recipe.definition,
			}),
		)
		interpret.destroy()
	})

	it('records no subject for an open turn, and the next turn carries what it read', () => {
		const context = new InterpretContext({ history: 16 })
		const interpret = new Interpret({
			recipes: [
				buildInsuranceRecipe({
					mappings: [
						{ entity: 'age', aliases: [], field: 'age' },
						{ entity: 'score', aliases: [], field: 'score' },
					],
					computations: [],
					shape: objectShape({ age: numberShape(), score: numberShape() }),
				}),
			],
			extractor: createCorpusExtractor(),
			context,
		})
		const first = interpret.interpret('calculate insurance age 30')
		expect(Object.hasOwn(first, 'subject')).toBe(false)
		expect(context.subjects.count).toBe(0)
		const second = interpret.interpret('calculate insurance score 700')
		expect(second.subject).toEqual({ age: 30, score: 700 })
		expect(second.ambiguities).toEqual([])
		expect(context.subjects.count).toBe(1)
		interpret.destroy()
		context.destroy()
	})

	it('reports what the door filled and repaired', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance age 30')
		expect(result.subject).toEqual({ age: 30, term: 12 })
		expect(result.defaulted).toEqual([['term']])
		expect(result.repairs).toEqual([])
		expect(result.mappings.map((mapping) => mapping.provenance.category)).toEqual([
			'extracted',
			'default',
		])
		interpret.destroy()

		const repairing = new Interpret({
			recipes: [
				buildInsuranceRecipe({
					mappings: [{ entity: 'code', aliases: [], field: 'code' }],
					computations: [],
					shape: objectShape({ code: stringShape() }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const repaired = repairing.interpret('calculate insurance code 42')
		expect(repaired.subject).toEqual({ code: '42' })
		expect(repaired.repairs.map((fault) => fault.path)).toEqual([['code']])
		expect(repaired.entities[0]?.value).toBe('42')
		repairing.destroy()
	})

	it('leaves no subject for a value the shape refuses', () => {
		const interpret = new Interpret({
			recipes: [
				buildInsuranceRecipe({
					mappings: [{ entity: 'age', aliases: [], field: 'age' }],
					computations: [],
					shape: objectShape({ age: numberShape({ max: 120 }) }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate insurance age 900')
		expect(Object.hasOwn(result, 'subject')).toBe(false)
		expect(result.ambiguities[0]?.fault?.reason).toBe('constraint')
		interpret.destroy()
	})

	it('trusts a computed field no more than the least of what it read', () => {
		const interpret = new Interpret({
			history: 16,
			recipes: [
				buildInsuranceRecipe({
					mappings: [{ entity: 'age', aliases: [], field: 'age' }],
					computations: [
						{
							field: 'double',
							expression: createOperation('multiply', createVariable('age'), createConstant(2)),
						},
					],
					shape: objectShape({ age: numberShape(), double: numberShape() }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		interpret.interpret('calculate insurance age 30')
		const carried = interpret.interpret('calculate insurance')
		expect(carried.entities.find((entity) => entity.name === 'age')?.confidence).toBe(0.7)
		expect(carried.entities.find((entity) => entity.name === 'double')?.confidence).toBe(0.7)
		interpret.destroy()
	})

	it.each<[string, Record<string, unknown>, string]>([
		[
			'a mapped field it does not declare',
			{ mappings: [{ entity: 'x', aliases: [], field: 'x' }], computations: [] },
			'Field "x" is mapped, and the shape does not declare it',
		],
		[
			'a computed field it does not declare',
			{ mappings: [], computations: [{ field: 'y', expression: createConstant(1) }] },
			'Field "y" is computed, and the shape does not declare it',
		],
	])('refuses to add %s', (_name, overrides, message) => {
		const interpret = new Interpret()
		const bad = { ...recipe, ...overrides }
		const error = captureError(() => invokeUnchecked<unknown>(interpret, interpret.add, [bad]))
		expect(isInterpretError(error) ? error.code : undefined).toBe('DEFINITION')
		expect(isInterpretError(error) ? error.message : '').toContain(message)
		expect(interpret.recipes()).toEqual([])
		interpret.destroy()
	})

	it('refuses what is no recipe in add and the recipes option', () => {
		const interpret = new Interpret()
		const error = captureError(() =>
			invokeUnchecked<unknown>(interpret, interpret.add, [{ id: 'r' }]),
		)
		expect(isInterpretError(error) ? error.code : undefined).toBe('DEFINITION')
		interpret.destroy()
		const refused = captureError(
			() =>
				new Interpret({
					recipes: [
						{
							...recipe,
							shape: objectShape({ a: optionalShape(numberShape()) }),
							mappings: [{ entity: 'b', aliases: [], field: 'b' }],
						},
					],
				}),
		)
		expect(isInterpretError(refused) ? refused.code : undefined).toBe('DEFINITION')
	})

	it("refuses to add a default on a required key through the shape's own scan", () => {
		const interpret = new Interpret()
		const bad = {
			...recipe,
			shape: rawShape({
				type: 'object',
				properties: { a: { type: 'number', default: 3 } },
				required: ['a'],
			}),
		}
		expect(isRecipe(bad)).toBe(true)
		expect(captureError(() => interpret.add(bad))).toBeDefined()
		interpret.destroy()
	})
})

describe('Interpret — a result crossing a boundary', () => {
	it("passes its contract on an interpretation's projection, complete or not", () => {
		const interpret = new Interpret({
			recipes: [
				buildInsuranceRecipe({
					mappings: [{ entity: 'age', aliases: [], field: 'age' }],
					computations: [],
					shape: objectShape({
						age: numberShape(),
						term: optionalShape(numberShape(), { default: 12 }),
					}),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const complete = interpret.interpret('calculate insurance age 30')
		expect(complete.subject).toBeDefined()
		expect(interpretationContract.audit(projectInterpretation(complete))).toEqual([])
		const open = interpret.interpret('calculate insurance')
		expect(interpretationContract.audit(projectInterpretation(open))).toEqual([])
		const unmatched = interpret.interpret('nothing here')
		expect(interpretationContract.audit(projectInterpretation(unmatched))).toEqual([])
		interpret.destroy()
	})

	it('admits every contract-admitted recipe through the guard', () => {
		const contract = createRecipeContract()
		const recipe = buildInsuranceRecipe()
		expect(contract.is(recipe)).toBe(true)
		expect(isRecipe(recipe)).toBe(true)
		const { shape, ...shapeless } = recipe
		expect(shape.category).toBe('object')
		expect(contract.is(shapeless)).toBe(false)
		expect(isRecipe(shapeless)).toBe(false)
	})
})

describe('Interpret — which recipe was chosen', () => {
	it('names the recipe and its version on the result, whatever the definition is called', () => {
		const recipe = buildInsuranceRecipe({ id: 'chosen' })
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance age 25')
		expect(result.recipe).toBe('chosen')
		expect(result.version).toBe(1)
		expect(result.definition?.id).toBe('insurance-auto')
		interpret.destroy()
	})

	it('names none when nothing matched, and asks instead', () => {
		const interpret = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate something for me')
		expect(Object.hasOwn(result, 'recipe')).toBe(false)
		expect(result.failures[0]?.code).toBe('NO_RECIPE')
		expect(result.ambiguities[0]?.field).toBe('intent')
		interpret.destroy()
	})

	it('asks on a tie between recipes and never takes the first added', () => {
		const interpret = new Interpret({
			recipes: [buildInsuranceRecipe({ id: 'one' }), buildInsuranceRecipe({ id: 'two' })],
			extractor: createCorpusExtractor(),
		})
		const result = interpret.interpret('calculate insurance age 25')
		expect(Object.hasOwn(result, 'recipe')).toBe(false)
		expect(Object.hasOwn(result, 'definition')).toBe(false)
		expect(result.failures[0]?.code).toBe('NO_RECIPE')
		interpret.destroy()
	})
})

describe('Interpret — a number no anchor claimed', () => {
	const recipe = buildInsuranceRecipe({
		mappings: [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'accidents', aliases: [], field: 'accidents' },
		],
		computations: [],
		shape: objectShape({
			age: numberShape(),
			accidents: optionalShape(numberShape(), { default: 0 }),
		}),
	})

	it('fills nothing by position, and offers the number as a candidate', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance 25')
		expect(Object.hasOwn(result, 'subject')).toBe(false)
		expect(result.ambiguities.map((ambiguity) => ambiguity.candidates)).toEqual([['25'], ['25']])
		interpret.destroy()
	})

	it('keeps a default from standing while a leftover number could be its value', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance age 25, 3 of them')
		expect(Object.hasOwn(result, 'subject')).toBe(false)
		expect(result.ambiguities).toEqual([
			{
				field: 'age',
				question:
					'"25" was not taken, because "," follows it and makes it uncertain (considered for age). What is the value for age?',
				candidates: ['3'],
				required: true,
				fault: { reason: 'missing', path: ['age'], expected: 'number' },
			},
			{
				field: 'accidents',
				question: 'Should accidents stay 0, or is it one of 3?',
				candidates: ['3'],
				required: true,
			},
		])
		interpret.destroy()
	})

	it('lets a default stand when nothing is left over', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		expect(interpret.interpret('calculate insurance age 25').subject).toEqual({
			age: 25,
			accidents: 0,
		})
		interpret.destroy()
	})
})

describe('Interpret — what a refusal leaves behind', () => {
	const recipe = buildInsuranceRecipe({
		mappings: [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'score', aliases: [], field: 'score' },
		],
		computations: [],
		shape: objectShape({ age: numberShape(), score: numberShape() }),
	})

	it('builds nothing while a question is open, so no stage or mapping holds it', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance age 30')
		expect(Object.hasOwn(result, 'subject')).toBe(false)
		expect(result.mappings).toEqual([])
		expect(result.confidence).toBe(0)
		expect(result.stages.map((stage) => stage.stage)).toEqual([
			'normalize',
			'extract',
			'clarify',
			'format',
			'generate',
		])
		expect(result.stages[4]?.output).toBeUndefined()
		expect(JSON.stringify(projectInterpretation(result))).not.toContain('"subject"')
		expect(result.entities[0]?.value).toBe(30)
		interpret.destroy()
	})

	it('never reaches a throwing generator while a question is open', () => {
		const stages = createInterpretStageFailures()
		const interpret = new Interpret({
			recipes: [recipe],
			extractor: createCorpusExtractor(),
			generator: stages.generator,
		})
		const result = interpret.interpret('calculate insurance age 30')
		expect(result.failures).toEqual([])
		interpret.destroy()
	})
})

describe('Interpret — a number that belongs to no quantity', () => {
	const recipe = buildInsuranceRecipe({
		mappings: [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'accidents', aliases: [], field: 'accidents' },
		],
		computations: [],
		shape: objectShape({
			age: numberShape(),
			accidents: optionalShape(numberShape(), { default: 0 }),
		}),
	})

	it('lets a default stand beside a year or a phone number', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const dated = interpret.interpret('calculate insurance age 25, in 2019')
		expect(dated.subject).toEqual({ age: 25, accidents: 0 })
		const called = interpret.interpret('calculate insurance age 25, call me at 5551234')
		expect(called.subject).toEqual({ age: 25, accidents: 0 })
		expect(interpret.interpret('calculate insurance age 25, call 555-0142').subject).toBeUndefined()
		interpret.destroy()
	})

	it('offers no foreign number as a candidate', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance in 2019')
		expect(result.ambiguities.flatMap((ambiguity) => ambiguity.candidates)).toEqual([])
		interpret.destroy()
	})

	it('still asks over a number that could be a quantity', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const result = interpret.interpret('calculate insurance age 25, 3 of them')
		expect(result.ambiguities[0]?.candidates).toEqual(['3'])
		interpret.destroy()
	})

	it('lets an anchor claim a number the reader would call foreign', () => {
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		expect(interpret.interpret('calculate insurance age 25').subject?.age).toBe(25)
		interpret.destroy()
	})
})

describe('Interpret — a recipe that cannot work refuses when added', () => {
	it.each<[string, Partial<Parameters<typeof buildInsuranceRecipe>[0]>, string]>([
		[
			'a required field nothing fills',
			{ mappings: [], computations: [], shape: objectShape({ age: numberShape() }) },
			'Field "age" is required',
		],
		[
			'a computation reading nothing',
			{
				mappings: [],
				computations: [{ field: 'total', expression: createVariable('typo') }],
				shape: objectShape({ total: optionalShape(numberShape()) }),
			},
			'reads "typo"',
		],
		[
			'a shape that does not compile',
			{
				mappings: [],
				computations: [],
				shape: UNCOMPILABLE_SHAPE,
			},
			'Shape does not compile',
		],
	])('refuses a bad recipe with %s', (_name, overrides, message) => {
		const interpret = new Interpret()
		const error = captureError(() => interpret.add(buildInsuranceRecipe(overrides)))
		expect(isInterpretError(error) ? error.code : undefined).toBe('DEFINITION')
		expect(isInterpretError(error) ? error.message : '').toContain(message)
		interpret.destroy()
	})
})

describe('Interpret — boundaries of what crosses', () => {
	it('passes its contract on a result carrying a fault, repairs, and a failed stage', () => {
		const stages = createInterpretStageFailures()
		const interpret = new Interpret({
			recipes: [
				buildInsuranceRecipe({
					mappings: [
						{ entity: 'age', aliases: [], field: 'age' },
						{ entity: 'code', aliases: [], field: 'code' },
					],
					computations: [],
					shape: objectShape({ age: numberShape({ max: 120 }), code: stringShape() }),
				}),
			],
			extractor: createCorpusExtractor(),
		})
		const asked = interpret.interpret('calculate insurance age 900, code 7')
		expect(asked.ambiguities[0]?.fault).toBeDefined()
		expect(interpretationContract.audit(projectInterpretation(asked))).toEqual([])
		const repaired = interpret.interpret('calculate insurance age 40, code 7')
		expect(repaired.repairs).not.toEqual([])
		expect(interpretationContract.audit(projectInterpretation(repaired))).toEqual([])
		interpret.destroy()
		const failing = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
			clarifier: stages.clarifier,
		})
		const failed = failing.interpret('calculate insurance age 25')
		expect(failed.failures).not.toEqual([])
		expect(interpretationContract.audit(projectInterpretation(failed))).toEqual([])
		failing.destroy()
	})

	it('admits every recipe through the guard that the contract admits, setting a nested shape aside', () => {
		const contract = createRecipeContract()
		for (const seed of Array.from({ length: 40 }, (_, index) => index + 1)) {
			const generated = contract.generate(seededRandom(seed))
			expect(contract.is(generated)).toBe(true)
			const shapeless = asRecord(dropRecipeShapes(generated))
			expect(isRecipe({ ...shapeless, shape: objectShape({}) })).toBe(true)
		}
	})

	it('refuses a malformed nested shape in both contract and guard', () => {
		const contract = createRecipeContract()
		const recipe = asRecord(dropRecipeShapes(contract.generate(seededRandom(1))))
		for (const shape of [42, null, {}, { type: 'nonsense' }]) {
			expect(contract.is({ ...recipe, shape })).toBe(false)
			expect(isRecipe({ ...recipe, shape })).toBe(false)
		}
	})
})

describe('T28: a turn continued from one earlier interpretation', () => {
	it.each(CONTINUED_TURNS.flatMap((first) => [0, 8].map((history) => [first, history] as const)))(
		'reads what a context holding only %j gives, at history %i',
		(first, history) => {
			const options = {
				recipes: collectInterpretCorpusRecipes(),
				extractor: createCorpusExtractor(),
			}
			const interpret = new Interpret({ ...options, history })
			const previous = interpret.interpret(first)
			const stored: unknown = JSON.parse(JSON.stringify(projectInterpretation(previous)))
			if (!isInterpretation(stored)) throw new Error('The stored turn is no interpretation')
			const context = seedInterpretContext([previous])
			const seeded = new Interpret({ ...options, context })
			const carried: unknown[] = []
			for (const next of CONTINUED_TURNS) {
				for (const turn of DISTRACTING_TURNS) interpret.interpret(turn)
				const continued = interpret.interpret(next, { previous })
				context.clear()
				context.add(previous)
				expect(continued).toEqual(seeded.interpret(next))
				expect(interpret.interpret(next, { previous: stored })).toEqual(continued)
				carried.push(
					...continued.entities
						.filter((entity) => entity.provenance.category === 'carried')
						.map((entity) => entity.value),
				)
			}
			expect([...new Set(carried.map((value) => JSON.stringify(value)))]).toEqual(
				(CONTINUED_VALUES[first] ?? []).map((value) => JSON.stringify(value)),
			)
			interpret.destroy()
			seeded.destroy()
			context.destroy()
		},
	)

	it('reads the history when no previous turn is given, and records every turn in it', () => {
		const context = new InterpretContext({ history: 4 })
		const interpret = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
			context,
		})
		const first = interpret.interpret('calculate insurance age 25')
		interpret.interpret('calculate insurance age 40')
		expect(interpret.interpret('calculate insurance', {}).subject?.age).toBe(40)
		const continued = interpret.interpret('calculate insurance', { previous: first })
		expect(continued.subject?.age).toBe(25)
		expect(context.previous().at(-1)).toEqual(continued)
		expect(context.previous()).toHaveLength(4)
		interpret.destroy()
		context.destroy()
	})

	it('continues from a previous turn whose entity value is a function, without a clone error', () => {
		const interpret = buildCorpusInterpret()
		const first = interpret.interpret('calculate insurance age 25')
		const previous: Interpretation = {
			...first,
			entities: [
				...first.entities,
				{ name: 'handler', value: Number, provenance: { category: 'extracted' }, confidence: 1 },
				{
					name: 'nested',
					value: { callback: Number, list: ['a'] },
					provenance: { category: 'extracted' },
					confidence: 1,
				},
			],
		}
		const continued = interpret.interpret('calculate insurance', { previous })
		expect(continued.subject?.age).toBe(25)
		expect(previous.entities.find((entity) => entity.name === 'handler')?.value).toBe(Number)
		interpret.destroy()
	})

	it('refuses a previous turn that is no interpretation, and reads nothing', () => {
		const interpret = buildCorpusInterpret()
		const events = createRecorders<InterpretEventMap, 'interpret'>(interpret.emitter, ['interpret'])
		for (const previous of [null, 5, 'calculate', [], {}, { text: 'calculate insurance age 25' }]) {
			const error = captureError(() =>
				invokeUnchecked(interpret, interpret.interpret, ['calculate insurance', { previous }]),
			)
			expect(isInterpretError(error) && error.code).toBe('INTERPRETATION')
		}
		expect(events.interpret.count).toBe(0)
		interpret.destroy()
		const gone = captureError(() => interpret.interpret('calculate insurance', {}))
		expect(isInterpretError(gone) && gone.code).toBe('DESTROYED')
	})
})

describe('T29: an interpretation amended', () => {
	it.each(AMENDED_TURNS)(
		'equals clarify, format, and generate composed by hand: $name',
		({ recipe: build, earlier, text, amendment, stated, carried, unclaimed, open }) => {
			const recipe = build()
			const options = { recipes: [recipe], extractor: createCorpusExtractor() }
			const reader = new Interpret({ ...options, history: 1 })
			for (const textEarlier of earlier === undefined ? [] : [earlier]) {
				reader.interpret(textEarlier)
			}
			const source = freezeFixture(reader.interpret(text))
			const before = JSON.stringify(source)
			const context = new InterpretContext({ history: 4 })
			const interpret = new Interpret({ ...options, context })
			const events = createRecorders<InterpretEventMap, 'interpret'>(interpret.emitter, [
				'interpret',
			])
			const amended = interpret.amend(source, freezeFixture(structuredClone(amendment)))
			expect(amended).toEqual(composeInterpretation(source, recipe, stated, carried, unclaimed))
			expect(amended.ambiguities.map((ambiguity) => ambiguity.field)).toEqual(open)
			const supplied = (amendment.entities ?? []).map((entity) => entity.name)
			expect(
				amended.entities
					.filter((entity) => supplied.includes(entity.name))
					.map((entity) => entity.provenance),
			).toEqual(supplied.map(() => ({ category: 'proposed' })))
			expect(JSON.stringify(source)).toBe(before)
			expect(isInterpretation(amended)).toBe(true)
			expect(interpretationContract.audit(projectInterpretation(amended))).toEqual([])
			expect(events.interpret.calls).toEqual([[amended]])
			expect(context.previous()).toEqual([])
			expect([context.subjects.count, context.definitions.count]).toEqual([0, 0])
			interpret.destroy()
			reader.destroy()
		},
	)

	it('returns the interpretation unchanged for an empty amendment over the corpus', () => {
		const recipes = collectInterpretCorpusRecipes()
		const interpret = new Interpret({ recipes, extractor: createCorpusExtractor(), history: 1 })
		for (const first of CONTINUED_TURNS) {
			const previous = interpret.interpret(first)
			for (const next of CONTINUED_TURNS) {
				const read = interpret.interpret(next, { previous })
				for (const matched of read.recipe === undefined ? [] : [read]) {
					expect(interpret.amend(matched, {})).toEqual(matched)
					expect(interpret.amend(interpret.amend(matched, {}), {})).toEqual(matched)
				}
			}
		}
		interpret.destroy()
	})

	it('builds one amendment on another, and a withdrawn name stays withdrawn', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25 and accidents 4')
		const both = { entities: [{ name: 'coverage', value: 'gold' }], removed: ['accidents'] }
		const once = interpret.amend(read, both)
		expect(once.ambiguities.map(({ field, candidates }) => [field, candidates])).toEqual([
			['accidents', ['4']],
		])
		const twice = interpret.amend(once, { removed: ['age'] })
		expect(twice.entities.map((entity) => entity.name)).toEqual(['coverage', 'monthly'])
		expect(twice.ambiguities.map((ambiguity) => ambiguity.field)).toEqual(['age', 'accidents'])
		const done = interpret.amend(twice, {
			entities: [
				{ name: 'age', value: 31 },
				{ name: 'accidents', value: 2 },
			],
		})
		expect(done.subject).toEqual({
			age: 31,
			accidents: 2,
			coverage: 'gold',
			deductible: 500,
			monthly: 500 / 12,
		})
		expect([done.ambiguities, done.failures]).toEqual([[], []])
		expect(interpret.amend(done, {})).toEqual(done)
		expect(interpret.amend(done, { removed: ['age'] }).subject).toBeUndefined()
		expect(read.subject?.age).toBe(25)
		expect(new Set([read, once, done].map((turn) => turn.digest)).size).toBe(3)
		interpret.destroy()
	})

	it('reads what the text states again, whatever the interpretation claims it stated', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		const claimed = {
			...read,
			entities: [buildStatedEntity('age', 99), buildStatedEntity('accidents', 4)],
		}
		const amended = interpret.amend(claimed, {})
		expect(amended).toEqual(read)
		expect(interpret.amend({ ...read, subject: { age: 1 }, mappings: [] }, {})).toEqual(read)
		interpret.destroy()
	})

	it('keeps the refusals the text was read with, and weighs a number by who claims it', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance 25')
		expect(read.refusals?.items.map((item) => item.reason)).toEqual(['unanchored'])
		const answered = interpret.amend(read, { entities: [{ name: 'age', value: 25 }] })
		expect(answered.refusals).toEqual(read.refusals)
		expect(answered.subject).toMatchObject({ age: 25, accidents: 0, coverage: 'standard' })
		const other = interpret.amend(read, { entities: [{ name: 'age', value: 30 }] })
		expect(other.refusals).toEqual(read.refusals)
		expect(other.ambiguities.map((ambiguity) => ambiguity.candidates)).toEqual([['25'], ['25']])
		interpret.destroy()
	})

	it('owns what it was supplied, and shares no array with the amendment', () => {
		const interpret = buildCorpusInterpret([buildStatisticsRecipe()])
		const read = interpret.interpret('compute statistics value 10 and value 20')
		const value = [1, 2]
		const amended = interpret.amend(read, { entities: [{ name: 'value', value }] })
		value.push(3)
		expect(amended.subject).toEqual({ value: [1, 2] })
		interpret.destroy()
	})

	it('takes an interpretation that crossed a boundary', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		const stored: unknown = JSON.parse(JSON.stringify(projectInterpretation(read)))
		if (!isInterpretation(stored)) throw new Error('The stored turn is no interpretation')
		const amendment = { entities: [{ name: 'coverage', value: 'gold' }] }
		expect(interpret.amend(stored, amendment)).toEqual(interpret.amend(read, amendment))
		expect(interpret.amend({ ...stored, stages: [] }, {}).stages.slice(0, 2)).toEqual([
			{ stage: 'normalize', input: undefined, output: undefined, failed: false },
			{ stage: 'extract', input: undefined, output: undefined, failed: false },
		])
		interpret.destroy()
	})

	it('keeps a low-confidence reading gated with supplied values beside stated values', () => {
		const interpret = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createWeakInterpretExtractor(),
		})
		const read = interpret.interpret('calculate insurance age 25')
		const amended = interpret.amend(read, { entities: [{ name: 'coverage', value: 'gold' }] })
		expect(amended.failures.map((failure) => failure.code)).toEqual(['LOW_CONFIDENCE'])
		expect(amended.entities).toEqual([
			buildStatedEntity('age', 25, { start: 24, end: 26 }),
			buildProposedEntity('coverage', 'gold'),
		])
		expect(Object.hasOwn(amended, 'subject')).toBe(false)
		interpret.destroy()
	})

	it('records a throwing stage as a visible failure that a later amendment can pass', () => {
		const failures = createInterpretStageFailures()
		const options = { recipes: [buildInsuranceRecipe()], extractor: createCorpusExtractor() }
		const working = new Interpret(options)
		const read = working.interpret('calculate insurance age 25')
		for (const [stage, code] of [
			['clarifier', 'CLARIFY_FAILED'],
			['formatter', 'FORMAT_FAILED'],
			['generator', 'GENERATE_FAILED'],
		] as const) {
			const broken = new Interpret({ ...options, [stage]: failures[stage] })
			const events = createRecorders<InterpretEventMap, 'error' | 'interpret'>(broken.emitter, [
				'error',
				'interpret',
			])
			const failed = broken.amend(read, { entities: [{ name: 'age', value: 30 }] })
			expect(failed.failures.map((failure) => failure.code)).toEqual([code])
			expect(failed.stages.map((record) => record.stage)).toEqual([
				'normalize',
				'extract',
				'clarify',
				'format',
				'generate',
			])
			expect([events.error.count, events.interpret.count]).toEqual([1, 1])
			expect(working.amend(failed, {}).subject?.age).toBe(30)
			broken.destroy()
		}
		working.destroy()
	})

	it.each<[string, unknown]>([
		['null', null],
		['text', 'calculate insurance age 25'],
		['a list', []],
		['a partial record', { text: 'calculate insurance age 25' }],
		['an entity with no name', { ...buildInterpretation(), entities: [{ value: 25 }] }],
	])('refuses %s as no interpretation', (_label, value) => {
		const interpret = buildCorpusInterpret()
		const error = captureError(() => invokeUnchecked(interpret, interpret.amend, [value, {}]))
		expect(isInterpretError(error) && error.code).toBe('INTERPRETATION')
		interpret.destroy()
	})

	it('refuses an interpretation whose recipe version the registry does not hold', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		const unmatched = interpret.interpret('hello there')
		const strange = { ...read, recipe: 'a"b' }
		const errors = [
			captureError(() => interpret.amend(unmatched, {})),
			captureError(() => interpret.amend(strange, {})),
		]
		interpret.add(buildInsuranceRecipe({ name: 'Changed' }))
		errors.push(captureError(() => interpret.amend(read, {})))
		interpret.remove('insurance-auto')
		errors.push(captureError(() => interpret.amend(read, {})))
		interpret.destroy()
		errors.push(captureError(() => interpret.amend(read, {})))
		expect(errors.map((error) => (isInterpretError(error) ? error.code : error))).toEqual([
			'VERSION',
			'VERSION',
			'VERSION',
			'VERSION',
			'DESTROYED',
		])
		expect(errors.map((error) => (isInterpretError(error) ? error.message : error))).toEqual([
			'The interpretation matched no recipe, so there is none to amend it under',
			'Recipe "a\\"b" version 1 is not held; the registry holds no recipe of that id',
			'Recipe "insurance-auto" version 1 is not held; the registry holds version 2',
			'Recipe "insurance-auto" version 1 is not held; the registry holds no recipe of that id',
			'Interpret has been destroyed',
		])
	})

	it.each<[string, unknown, RegExp]>([
		['null', null, /object/],
		['an undeclared member', { remove: ['age'] }, /remove/],
		['an entity with no value', { entities: [{ name: 'age' }] }, /value/],
		[
			'an entity that brings its own provenance',
			{ entities: [{ name: 'age', value: 30, provenance: { category: 'extracted' } }] },
			/provenance/,
		],
		['a value JSON does not hold', { entities: [{ name: 'age', value: Number.NaN }] }, /value/],
		['a name that is no text', { removed: [5] }, /removed/],
		[
			'a name withdrawn and supplied',
			{ entities: [{ name: 'age', value: 3 }], removed: ['age'] },
			/"age" more than once/,
		],
		[
			'a name supplied twice',
			{
				entities: [
					{ name: 'age', value: 3 },
					{ name: 'age', value: 4 },
				],
			},
			/"age" more than once/,
		],
	])('refuses an amendment that is %s', (_label, amendment, message) => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		const error = captureError(() => invokeUnchecked(interpret, interpret.amend, [read, amendment]))
		expect(isInterpretError(error) && error.code).toBe('AMENDMENT')
		expect(isInterpretError(error) && error.message).toMatch(message)
		expect(isInterpretError(error) && Array.isArray(error.context?.faults)).toBe(true)
		interpret.destroy()
	})

	it('retains original turn values in history while excluding amended turn overrides', () => {
		const interpret = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
			history: 4,
		})
		const read = interpret.interpret('calculate insurance age 25 and accidents 2')
		const amended = interpret.amend(read, {
			entities: [{ name: 'age', value: 30 }],
			removed: ['accidents'],
		})
		expect(interpret.interpret('calculate insurance').subject).toMatchObject({
			age: 25,
			accidents: 2,
		})
		const continued = interpret.interpret('calculate insurance', { previous: amended })
		expect(continued.ambiguities).toEqual([])
		expect(continued.subject).toMatchObject({ age: 30, accidents: 0 })
		interpret.destroy()
	})

	it('keeps a carried value the door repaired, which is a repair no longer', () => {
		const recipe = buildInsuranceRecipe({
			mappings: [{ entity: 'plan', aliases: [], field: 'plan' }],
			computations: [],
			shape: objectShape({ plan: stringShape(), age: optionalShape(numberShape()) }),
		})
		const interpret = new Interpret({ recipes: [recipe], extractor: createCorpusExtractor() })
		const previous = buildInterpretation({
			recipe: recipe.id,
			entities: [buildStatedEntity('plan', 7)],
		})
		const read = interpret.interpret('calculate insurance', { previous })
		expect([read.subject, read.repairs.length]).toEqual([{ plan: '7' }, 1])
		expect(interpret.amend(read, {})).toMatchObject({ subject: { plan: '7' }, repairs: [] })
		interpret.destroy()
	})

	it('refuses a normalized text past the limit', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		const error = captureError(() =>
			interpret.amend({ ...read, normalized: 'a'.repeat(INTERPRET_TEXT_LIMIT + 1) }, {}),
		)
		expect(isInterpretError(error) && error.code).toBe('TEXT_LIMIT')
		interpret.destroy()
	})

	it('withdraws nothing for a name the interpretation does not hold', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		expect(interpret.amend(read, { removed: ['height'] })).toEqual(read)
		interpret.destroy()
	})
})

describe('T32: a value supplied on a turn carried to the next', () => {
	it.each(SUPPLIED_TURNS)(
		'asks of it as of any carried value, over a text that $name',
		({ text, open }) => {
			const interpret = buildCorpusInterpret()
			const read = interpret.interpret('calculate insurance age 25')
			const previous = interpret.amend(read, SUPPLIED_AMENDMENT)
			const next = interpret.interpret(text, { previous })
			expect(next.ambiguities.map(({ field, candidates }) => [field, candidates])).toEqual(open)
			interpret.destroy()
		},
	)

	it.each(SUPPLIED_TURNS)(
		'returns the continued turn unchanged on an empty amendment over a text that $name',
		({ text }) => {
			const interpret = buildCorpusInterpret()
			const read = interpret.interpret('calculate insurance age 25')
			const previous = interpret.amend(read, SUPPLIED_AMENDMENT)
			const next = interpret.interpret(text, { previous })
			expect(interpret.amend(next, {})).toEqual(next)
			const later = interpret.interpret('calculate insurance', { previous: next })
			expect(interpret.amend(later, {})).toEqual(later)
			interpret.destroy()
		},
	)

	it.each(SUPPLIED_TURNS)(
		'carries it on its own field, and once more with its detail, over a text that $name',
		({ text, carried, open, again, accidents }) => {
			const interpret = buildCorpusInterpret()
			const read = interpret.interpret('calculate insurance age 25')
			const previous = interpret.amend(read, SUPPLIED_AMENDMENT)
			const next = interpret.interpret(text, { previous })
			expect(next.entities.filter((entity) => entity.provenance.category === 'carried')).toEqual(
				carried,
			)
			expect(next.entities.filter((entity) => entity.provenance.category === 'proposed')).toEqual(
				[],
			)
			expect(next.subject).toEqual(
				open.length > 0
					? undefined
					: { age: 25, accidents, coverage: 'standard', deductible: 1200, monthly: 55 },
			)
			expect(interpretationContract.audit(projectInterpretation(next))).toEqual([])

			const later = interpret.interpret('calculate insurance', { previous: next })
			expect(later.entities.filter((entity) => entity.provenance.category === 'carried')).toEqual(
				again,
			)
			expect(later.subject).toEqual({
				age: 25,
				accidents,
				coverage: 'standard',
				deductible: 1200,
				monthly: 55,
			})
			interpret.destroy()
		},
	)

	it('asks no more for a required value that was supplied', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance')
		expect(read.ambiguities.map((ambiguity) => ambiguity.field)).toEqual(['age'])
		const previous = interpret.amend(read, { entities: [{ name: 'age', value: 30 }] })
		const next = interpret.interpret('calculate insurance', { previous })
		expect(next.ambiguities).toEqual([])
		expect(next.subject?.age).toBe(30)
		interpret.destroy()
	})

	it('carries the same from a history that holds the amended turn, and from a stored one', () => {
		const reader = buildCorpusInterpret()
		const read = reader.interpret('calculate insurance age 25')
		const previous = reader.amend(read, SUPPLIED_AMENDMENT)
		const stored: unknown = JSON.parse(JSON.stringify(projectInterpretation(previous)))
		if (!isInterpretation(stored)) throw new Error('The stored turn is no interpretation')
		for (const { text } of SUPPLIED_TURNS) {
			const context = seedInterpretContext([read, previous])
			const seeded = new Interpret({
				recipes: [buildInsuranceRecipe()],
				extractor: createCorpusExtractor(),
				context,
			})
			const continued = reader.interpret(text, { previous })
			expect(seeded.interpret(text)).toEqual(continued)
			expect(reader.interpret(text, { previous: stored })).toEqual(continued)
			seeded.destroy()
			context.destroy()
		}
		reader.destroy()
	})

	it('lets a later amendment replace or withdraw a supplied value it carried', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		const previous = interpret.amend(read, SUPPLIED_AMENDMENT)
		const next = interpret.interpret('calculate insurance', { previous })
		const changed = interpret.amend(next, {
			entities: [{ name: 'accidents', value: 5 }],
			removed: ['monthly'],
		})
		expect(changed.subject).toMatchObject({ accidents: 5, deductible: 1200, monthly: 100 })
		expect(interpret.interpret('calculate insurance', { previous: changed }).subject).toEqual({
			age: 25,
			accidents: 5,
			coverage: 'standard',
			deductible: 1200,
			monthly: 100,
		})
		interpret.destroy()
	})

	it('continues open turns with anchored entities or standalone open scalar replies while enforcing C10 guards', () => {
		const mortgage = buildLoanRecipe({
			id: 'mortgage',
			name: 'Mortgage Reserve Check',
			domain: 'loan',
			intents: ['check', 'evaluate'],
			keywords: ['mortgage', 'sharedTerm'],
			mappings: [
				{ entity: 'income', aliases: ['annual income'], field: 'income' },
				{ entity: 'dti', aliases: ['debt ratio'], field: 'dti' },
				{ entity: 'downPayment', aliases: ['down payment'], field: 'downPayment' },
			],
			shape: objectShape({
				income: numberShape({ min: 0 }),
				dti: numberShape({ min: 0, max: 1 }),
				downPayment: numberShape({ min: 0 }),
			}),
		})
		const shipping = buildInsuranceRecipe({
			id: 'shipping',
			name: 'Shipping Quote',
			domain: 'shipping',
			intents: ['quote'],
			keywords: ['freight', 'sharedTerm'],
		})
		const interpret = new Interpret({
			recipes: [mortgage, shipping],
			history: 6,
		})

		const t1 = interpret.interpret('check mortgage annual income is $120,000')
		expect(t1.subject).toBeUndefined()

		const t2 = interpret.interpret('debt ratio is 0.35', { previous: t1 })
		expect(t2.recipe).toBe('mortgage')
		expect(t2.subject).toBeUndefined()
		expect(t2.intent).toEqual({ action: 'check', domain: 'loan', confidence: 0.7 })

		const t3 = interpret.interpret('down payment is $60,000', { previous: t2 })
		expect(t3.subject).toEqual({ income: 120000, dti: 0.35, downPayment: 60000 })
		expect(t3.prompt).toBe(
			'Check Mortgage Reserve Check with downPayment: 60000, income: 120000, dti: 0.35',
		)

		const replySettled = interpret.interpret('$60,000', { previous: t2 })
		expect(replySettled.recipe).toBe('mortgage')
		expect(replySettled.subject).toEqual({ income: 120000, dti: 0.35, downPayment: 60000 })
		expect(replySettled.entities.find((entry) => entry.name === 'downPayment')?.provenance).toEqual(
			{
				category: 'extracted',
				detail: 'reply',
			},
		)

		const bare = interpret.interpret('0.35', { previous: t1 })
		expect(bare.recipe).toBe('mortgage')
		expect(bare.subject).toBeUndefined()
		expect(bare.ambiguities[0]?.candidates).toEqual(['0.35'])
		const amendedFromBare = interpret.amend(bare, {
			entities: [
				{ name: 'dti', value: 0.35 },
				{ name: 'downPayment', value: 60000 },
			],
		})
		expect(amendedFromBare.subject).toEqual({ income: 120000, dti: 0.35, downPayment: 60000 })

		const stored: unknown = JSON.parse(JSON.stringify(projectInterpretation(t2)))
		if (!isInterpretation(stored)) throw new Error('The stored turn is no interpretation')
		const fromStored = interpret.interpret('down payment is $60,000', { previous: stored })
		expect(fromStored.subject).toEqual(t3.subject)
		expect(fromStored.digest).toBe(t3.digest)

		expect(interpret.interpret('freight age 25', { previous: t1 }).recipe).toBe('shipping')
		expect(
			interpret.interpret('sharedTerm down payment is $60,000', { previous: t2 }).failures[0]?.code,
		).toBe('NO_RECIPE')
		expect(
			interpret.interpret('quote down payment is $60,000', { previous: t2 }).failures[0]?.code,
		).toBe('NO_RECIPE')
		expect(interpret.interpret('hello there', { previous: t2 }).failures[0]?.code).toBe('NO_RECIPE')
		expect(interpret.interpret('down payment is $80,000', { previous: t3 }).failures[0]?.code).toBe(
			'NO_RECIPE',
		)

		const highFloor = new Interpret({ recipes: [mortgage], floor: 0.8 })
		const openLowFloor = highFloor.interpret('check mortgage annual income is $120,000')
		const gated = highFloor.interpret('down payment is $60,000', { previous: openLowFloor })
		expect(gated.recipe).toBe('mortgage')
		expect(gated.failures[0]?.code).toBe('LOW_CONFIDENCE')
		highFloor.destroy()

		interpret.add({ ...mortgage, name: 'Mortgage v2' })
		expect(interpret.interpret('down payment is $60,000', { previous: t2 }).failures[0]?.code).toBe(
			'NO_RECIPE',
		)

		interpret.remove('mortgage')
		expect(interpret.interpret('down payment is $60,000', { previous: t2 }).failures[0]?.code).toBe(
			'NO_RECIPE',
		)
		interpret.destroy()
	})

	it('carries a name the shape refuses too, so the question stands until it is withdrawn', () => {
		const interpret = buildCorpusInterpret()
		const read = interpret.interpret('calculate insurance age 25')
		const previous = interpret.amend(read, { entities: [{ name: 'colour', value: 'red' }] })
		const next = interpret.interpret('calculate insurance', { previous })
		expect(next.ambiguities.map((ambiguity) => ambiguity.field)).toEqual([['colour']])
		expect(interpret.amend(next, { removed: ['colour'] }).ambiguities).toEqual([])
		interpret.destroy()
	})

	it('contracts contested prior fields across 3-turn continuation (conflict removes prior value)', () => {
		const shift = buildInsuranceRecipe({
			id: 'shift',
			domain: 'shift',
			intents: ['check'],
			mappings: [
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'rate', aliases: [], field: 'rate' },
			],
			computations: [],
			definition: createSymbolicDefinition('shift', 'Shift', []),
			shape: objectShape({ hours: numberShape(), rate: numberShape() }),
		})
		const interpret = new Interpret({
			recipes: [shift],
			history: 6,
			extractor: new Extractor({
				actions: { check: 'check' },
				domains: { shift: ['shift'] },
				defaults: false,
			}),
		})
		const turn1 = interpret.interpret('check shift hours 40')
		expect(turn1.entities.find((entity) => entity.name === 'hours')?.value).toBe(40)
		const turn2 = interpret.interpret('check shift hours 30 and hours 50')
		expect(turn2.refusals?.items[0]?.reason).toBe('conflict')
		const turn3 = interpret.interpret('check shift')
		expect(turn3.entities.some((entity) => entity.name === 'hours')).toBe(false)
		expect(turn3.ambiguities.some((ambiguity) => ambiguity.field === 'hours')).toBe(true)
		interpret.destroy()
	})

	it('supports Wave 3C single-slot bound and discrete replies, explicit-cue settled verbal revision, amend invariance, and carry span stripping', () => {
		const recipe = buildLoanRecipe({
			intents: ['check'],
			keywords: ['loan'],
			mappings: [
				{
					entity: 'amount',
					aliases: [],
					field: 'amount',
					measure: { dimension: 'currency', unit: 'usd' },
				},
				{
					entity: 'clearance',
					aliases: [],
					field: 'clearance',
					values: [
						{ value: true, aliases: ['yes', 'granted'] },
						{ value: false, aliases: ['no', 'denied'] },
					],
				},
				{
					entity: 'cap',
					aliases: [],
					field: 'cap',
					measure: { dimension: 'currency', unit: 'usd' },
				},
			],
			computations: [],
			definition: createSymbolicDefinition('loan', 'Loan', []),
			shape: objectShape({
				amount: numberShape(),
				clearance: booleanShape(),
				cap: quantityBoundShape,
			}),
		})
		const interpret = new Interpret({ recipes: [recipe], history: 6 })
		const t1 = interpret.interpret('check loan amount 50000')
		expect(t1.entities[0]?.span).toEqual({ start: 18, end: 23 })

		const t2 = interpret.interpret('granted', { previous: t1 })
		expect(t2.entities.find((entity) => entity.name === 'clearance')).toMatchObject({
			value: true,
			provenance: { category: 'extracted', detail: 'value' },
			span: { start: 0, end: 7 },
		})
		expect(interpret.amend(t2, {})).toEqual(t2)

		const t3 = interpret.interpret('at most 100000', { previous: t2 })
		expect(t3.entities.find((entity) => entity.name === 'cap')).toMatchObject({
			value: { relation: 'to', maximum: 100000 },
			provenance: { category: 'extracted', detail: 'reply' },
			span: { start: 8, end: 14 },
		})
		expect(t3.subject).toEqual({
			amount: 50000,
			clearance: true,
			cap: { relation: 'to', maximum: 100000 },
		})
		expect(t3.entities.find((entity) => entity.name === 'cap')?.provenance).toEqual({
			category: 'extracted',
			detail: 'reply',
		})
		expect(t3.entities.find((entity) => entity.name === 'clearance')?.span).toBeUndefined()
		expect(interpret.amend(t3, {})).toEqual(t3)

		expect(interpret.interpret('amount 60000', { previous: t3 }).failures[0]?.code).toBe(
			'NO_RECIPE',
		)
		expect(
			interpret.interpret('actually change to 60000', { previous: t3 }).failures[0]?.code,
		).toBe('NO_RECIPE')

		const revised = interpret.interpret('actually change amount to 60000', { previous: t3 })
		expect(revised.subject).toEqual({
			amount: 60000,
			clearance: true,
			cap: { relation: 'to', maximum: 100000 },
		})
		expect(revised.entities.find((entity) => entity.name === 'amount')).toMatchObject({
			value: 60000,
			provenance: { category: 'extracted', detail: 'revision' },
			span: { start: 26, end: 31 },
		})
		expect(interpret.amend(revised, {})).toEqual(revised)

		const madeThat = interpret.interpret('make that amount 70000', { previous: t3 })
		expect(madeThat.subject).toEqual({
			amount: 70000,
			clearance: true,
			cap: { relation: 'to', maximum: 100000 },
		})
		expect(madeThat.entities.find((entity) => entity.name === 'amount')?.provenance).toEqual({
			category: 'extracted',
			detail: 'revision',
		})
		expect(interpret.amend(madeThat, {})).toEqual(madeThat)
		interpret.destroy()
	})

	it('resolves context-only single-slot units, guards amend forgery, disambiguates multi-bool replies, and avoids spurious unclaimed enum numbers', () => {
		const recipe = {
			id: 'grant',
			name: 'Grant',
			domain: 'grant',
			intents: ['check'],
			mappings: [
				{
					entity: 'duration',
					aliases: [],
					field: 'duration',
					measure: { dimension: 'duration' as const, unit: 'hour' },
				},
				{
					entity: 'reach',
					aliases: [],
					field: 'reach',
					measure: { dimension: 'length' as const, unit: 'meter' },
				},
				{
					entity: 'insured',
					aliases: ['insured'],
					field: 'insured',
					values: [
						{ value: true, aliases: ['yes'] },
						{ value: false, aliases: ['no'] },
					],
				},
				{
					entity: 'married',
					aliases: ['married'],
					field: 'married',
					values: [
						{ value: true, aliases: ['yes'] },
						{ value: false, aliases: ['no'] },
					],
				},
				{
					entity: 'plan',
					aliases: ['plan'],
					field: 'plan',
					values: [
						{ value: 99, aliases: ['one'] },
						{ value: 200, aliases: ['two'] },
					],
				},
				{ entity: 'bonus', aliases: [], field: 'bonus' },
			],
			computations: [],
			definition: createLogicalDefinition('grant', 'Grant', [
				createRule('ok', [createAtom('duration', 'from', 0)], createAtom('ok', 'equals', true)),
			]),
			shape: objectShape({
				duration: numberShape(),
				reach: quantityBoundShape,
				insured: optionalShape(booleanShape()),
				married: optionalShape(booleanShape()),
				plan: optionalShape(numberShape()),
				bonus: optionalShape(numberShape(), { default: 5 }),
			}),
		}
		const engine = new Interpret({
			recipes: [recipe],
			history: 6,
			extractor: createExtractor({ actions: { check: 'check' }, domains: { grant: ['grant'] } }),
		})
		const t1 = engine.interpret('check grant duration 1800 s')
		expect(t1.entities.find((e) => e.name === 'duration')).toMatchObject({
			value: 0.5,
			span: { start: 21, end: 27 },
		})

		const t2 = engine.interpret('at most 10 in.', { previous: t1 })
		expect(t2.entities.find((e) => e.name === 'reach')).toMatchObject({
			value: { relation: 'to', maximum: 0.254 },
			provenance: { category: 'extracted', detail: 'reply' },
			span: { start: 8, end: 14 },
		})

		const twoOpenBool = new Interpret({
			extractor: createExtractor({ actions: { check: 'check' }, domains: { bools: ['bools'] } }),
			recipes: [
				{
					id: 'bools',
					name: 'Bools',
					domain: 'bools',
					intents: ['check'],
					mappings: [
						{
							entity: 'insured',
							aliases: ['insured'],
							field: 'insured',
							values: [
								{ value: true, aliases: ['yes'] },
								{ value: false, aliases: ['no'] },
							],
						},
						{
							entity: 'married',
							aliases: ['married'],
							field: 'married',
							values: [
								{ value: true, aliases: ['yes'] },
								{ value: false, aliases: ['no'] },
							],
						},
					],
					computations: [],
					definition: createLogicalDefinition('bools', 'Bools', []),
					shape: objectShape({ insured: booleanShape(), married: booleanShape() }),
				},
			],
			history: 6,
		})
		const openBoth = twoOpenBool.interpret('check bools')
		expect(twoOpenBool.interpret('yes', { previous: openBoth }).failures[0]?.code).toBe('NO_RECIPE')
		const oneSolved = twoOpenBool.interpret('check bools insured yes')
		const repliedOne = twoOpenBool.interpret('yes', { previous: oneSolved })
		expect(repliedOne.subject).toEqual({ insured: true, married: true })
		expect(repliedOne.entities.find((e) => e.name === 'married')?.provenance).toEqual({
			category: 'extracted',
			detail: 'reply',
		})

		const forgeEngine = new Interpret({
			recipes: [recipe],
			history: 6,
			extractor: createExtractor({ actions: { check: 'check' }, domains: { grant: ['grant'] } }),
		})
		const forgedTurn1 = forgeEngine.interpret('wait, grant duration 60 minutes')
		expect(forgedTurn1.entities).toEqual([])
		const forgedRev = forgeEngine.amend(
			{
				...forgedTurn1,
				entities: [
					{
						name: 'duration',
						value: 99,
						provenance: { category: 'extracted', detail: 'revision' },
						confidence: 1,
					},
				],
			},
			{},
		)
		expect(forgedRev.entities).toEqual([])
		forgeEngine.destroy()

		const planOne = engine.interpret('check grant duration 2 hours, reach at most 5 meters, one')
		expect(planOne.subject).toMatchObject({
			duration: 2,
			reach: { relation: 'to', maximum: 5 },
			plan: 99,
			bonus: 5,
		})

		const twoNumOpen = new Interpret({
			recipes: [
				buildInterpretRecipe({
					id: 'loan',
					domain: 'loans',
					intents: ['check'],
					mappings: [
						{ entity: 'a', aliases: [], field: 'a' },
						{ entity: 'b', aliases: [], field: 'b' },
					],
					shape: objectShape({ a: numberShape(), b: numberShape() }),
				}),
			],
			extractor: createExtractor({ actions: { check: 'check' }, domains: { loans: ['loan'] } }),
			history: 4,
		})
		const askLoan = twoNumOpen.interpret('check loan')
		const ambiguousReply = twoNumOpen.interpret('500', { previous: askLoan })
		expect(ambiguousReply.entities).toEqual([])
		expect(ambiguousReply.ambiguities).toHaveLength(2)
		const forgedReplyTurn = twoNumOpen.amend(
			{
				...ambiguousReply,
				recipe: 'loan',
				version: 1,
				intent: { action: 'check', domain: 'loans', confidence: 0.7 },
				entities: [
					{
						name: 'a',
						value: 999,
						provenance: { category: 'extracted', detail: 'reply' },
						confidence: 1,
					},
				],
			},
			{},
		)
		expect(forgedReplyTurn.entities).toEqual([])

		engine.destroy()
		twoOpenBool.destroy()
		twoNumOpen.destroy()
	})
})

describe('T30: batch interpret and Wave 4 unclaimed reference settlement', () => {
	it('evaluates batch arrays synchronously, rejects non-strings or sparse holes before mutating, honors previous, and enforces mid-batch destroy', () => {
		const context = new InterpretContext({ history: 4 })
		const corpusEngine = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
			context,
		})
		const events = createRecorders<InterpretEventMap, 'interpret'>(corpusEngine.emitter, [
			'interpret',
		])

		expect(corpusEngine.interpret([])).toEqual([])
		expect(events.interpret.count).toBe(0)

		const mixedErr = captureError(() =>
			invokeUnchecked(corpusEngine, corpusEngine.interpret, [
				['calculate insurance age 30 and accidents 1', 123],
			]),
		)
		expect(isInterpretError(mixedErr) && mixedErr.code).toBe('OPTIONS')
		expect(context.previous()).toEqual([])
		expect(events.interpret.count).toBe(0)

		const sparse: string[] = ['calculate insurance age 30 and accidents 1']
		sparse.length = 2
		const sparseErr = captureError(() =>
			invokeUnchecked(corpusEngine, corpusEngine.interpret, [sparse]),
		)
		expect(isInterpretError(sparseErr) && sparseErr.code).toBe('OPTIONS')
		expect(context.previous()).toEqual([])
		expect(events.interpret.count).toBe(0)

		const batch = corpusEngine.interpret([
			'calculate insurance age 30 and accidents 1',
			'calculate insurance age 45 and accidents 2',
		])
		expect(batch).toHaveLength(2)
		expect(batch[0]?.subject).toMatchObject({ age: 30, accidents: 1 })
		expect(batch[1]?.subject).toMatchObject({ age: 45, accidents: 2 })
		expect(events.interpret.count).toBe(2)

		const sharedBatchContext = new InterpretContext({ history: 4 })
		const destroyDuringBatch = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
			context: sharedBatchContext,
		})
		destroyDuringBatch.emitter.on('interpret', () => {
			destroyDuringBatch.destroy()
		})
		const midDestroy = captureError(() =>
			destroyDuringBatch.interpret([
				'calculate insurance age 30 and accidents 1',
				'x'.repeat(INTERPRET_TEXT_LIMIT + 1),
			]),
		)
		expect(isInterpretError(midDestroy) && midDestroy.code).toBe('DESTROYED')
		expect(sharedBatchContext.previous()).toHaveLength(1)

		const boolRecipe = buildInterpretRecipe({
			id: 'bools',
			domain: 'bools',
			intents: ['check'],
			mappings: [
				{
					entity: 'insured',
					aliases: ['insured'],
					field: 'insured',
					values: [
						{ value: true, aliases: ['yes'] },
						{ value: false, aliases: ['no'] },
					],
				},
				{
					entity: 'married',
					aliases: ['married'],
					field: 'married',
					values: [
						{ value: true, aliases: ['yes'] },
						{ value: false, aliases: ['no'] },
					],
				},
			],
			shape: objectShape({ insured: booleanShape(), married: booleanShape() }),
		})
		const replyEngine = createInterpret({
			recipes: [boolRecipe],
			extractor: createExtractor({ actions: { check: 'check' }, domains: { bools: ['bools'] } }),
		})
		const staleContextTurn = replyEngine.interpret('check bools insured no, married no')
		expect(staleContextTurn.subject).toEqual({ insured: false, married: false })
		const openBool = replyEngine.interpret('check bools')
		const [firstStep, secondStep] = replyEngine.interpret(['check bools insured yes', 'no'], {
			previous: openBool,
		})
		expect(firstStep?.subject).toBeUndefined()
		expect(secondStep?.subject).toEqual({ insured: true, married: false })

		replyEngine.destroy()
		corpusEngine.destroy()
	})

	it('suppresses readable reference distractors while retaining unreadable phone distractors and declared step fields', () => {
		const corpusEngine = buildCorpusInterpret()
		const withRef = corpusEngine.interpret(
			'calculate insurance age 30 and accidents 0. Per Section 2, Step 1, Chapter 3.',
		)
		expect(withRef.subject).toMatchObject({ age: 30, accidents: 0 })
		expect(withRef.ambiguities).toEqual([])

		const withPhone = corpusEngine.interpret(
			'calculate insurance age 30 and accidents 0, call 555-0142',
		)
		expect(withPhone.subject).toBeUndefined()
		expect(withPhone.ambiguities[0]?.candidates).toEqual(['555-0142'])

		const steppedRecipe = buildInterpretRecipe({
			id: 'stepped',
			domain: 'arithmetic',
			intents: ['calculate'],
			mappings: [
				{ entity: 'value', aliases: [], field: 'value' },
				{ entity: 'step', aliases: [], field: 'step' },
			],
			shape: objectShape({ value: numberShape(), step: numberShape() }),
		})
		const steppedEngine = createInterpret({
			recipes: [steppedRecipe],
			extractor: createExtractor({
				actions: { calculate: 'calculate' },
				domains: { arithmetic: ['arithmetic'] },
			}),
		})
		const stepped = steppedEngine.interpret('calculate arithmetic value 42, step 3')
		expect(stepped.subject).toEqual({ value: 42, step: 3 })
		expect(stepped.ambiguities).toEqual([])

		const tiedStep = steppedEngine.interpret('calculate arithmetic value 42, step 2 or step 5')
		expect(tiedStep.subject).toBeUndefined()
		expect(tiedStep.ambiguities[0]?.candidates).toEqual(['2', '5'])

		const negatedStep = steppedEngine.interpret('calculate arithmetic value 42, not step 2')
		expect(negatedStep.subject).toBeUndefined()
		expect(negatedStep.ambiguities[0]?.candidates).toEqual(['2'])

		steppedEngine.destroy()
		corpusEngine.destroy()

		const alphaShared = buildInterpretRecipe({
			id: 'shared',
			domain: 'alpha',
			intents: ['calculate'],
			mappings: [
				{ entity: 'value', aliases: [], field: 'value' },
				{ entity: 'step', aliases: [], field: 'step' },
			],
			shape: objectShape({ value: numberShape(), step: numberShape() }),
		})
		const betaShared = buildInterpretRecipe({
			id: 'shared',
			domain: 'beta',
			intents: ['calculate'],
			mappings: [
				{ entity: 'value', aliases: [], field: 'value' },
				{ entity: 'step', aliases: [], field: 'step' },
			],
			shape: objectShape({ value: numberShape(), step: numberShape() }),
		})
		const ledgerEngine = createInterpret({
			history: 4,
			recipes: [alphaShared],
			extractor: createExtractor({
				actions: { calculate: 'calculate' },
				domains: { alpha: ['alpha'], beta: ['beta'] },
			}),
		})
		const alphaTurn = ledgerEngine.interpret('calculate alpha value 42, step 3')
		expect(alphaTurn.subject).toEqual({ value: 42, step: 3 })
		expect(ledgerEngine.remove('shared')).toBe(true)
		ledgerEngine.add(betaShared)
		const betaTurn = ledgerEngine.interpret('calculate beta value 42')
		expect(betaTurn.entities.map((entity) => entity.name)).toEqual(['value'])
		expect(betaTurn.subject).toBeUndefined()
		expect(betaTurn.ambiguities[0]?.field).toBe('step')
		ledgerEngine.destroy()

		const normalizeCalls: string[] = []
		const innerNormalizer = new Normalizer()
		const destroyZeroEngine = createInterpret({
			recipes: [steppedRecipe],
			normalizer: {
				normalize(value) {
					normalizeCalls.push(value)
					return innerNormalizer.normalize(value)
				},
			},
			extractor: createExtractor({
				actions: { calculate: 'calculate' },
				domains: { arithmetic: ['arithmetic'] },
			}),
		})
		const getterInputs: string[] = ['']
		Object.defineProperty(getterInputs, 0, {
			get() {
				destroyZeroEngine.destroy()
				return 'calculate arithmetic value 42, step 1'
			},
		})
		const zeroError = captureError(() => destroyZeroEngine.interpret(getterInputs))
		expect(isInterpretError(zeroError) && zeroError.code === 'DESTROYED').toBe(true)
		expect(normalizeCalls).toEqual([])
	})
})

// The scan options chain `turn > recipe > orchestrator > extractor > none`: the first tier that
// sets `numbers` scans the text whole, and the result records it unless the extractor's or the
// default scan applied.
describe('Interpret — the numbers a text is scanned with', () => {
	interface NumbersTier {
		readonly tier: string
		readonly orchestrator?: NumberScanOptions
		readonly extractor?: NumberScanOptions
		readonly recipe?: NumberScanOptions
		readonly turn?: NumberScanOptions
		readonly admitted: boolean
		readonly recorded: NumberScanOptions | undefined
	}
	const SIGNED: NumberScanOptions = { units: ['m'], signed: true }
	const UNSIGNED: NumberScanOptions = { units: ['m'] }
	const TEXT = 'calculate drift -0.8 m'
	const vocabulary = { actions: { calculate: 'calculate' }, domains: { drift: ['drift'] } }
	const drift = buildInterpretRecipe({
		id: 'drift',
		domain: 'drift',
		mappings: [{ entity: 'drift', aliases: [], field: 'drift' }],
		shape: objectShape({ drift: numberShape() }),
		definition: createLogicalDefinition('drift', 'Drift', []),
	})

	it.each<NumbersTier>([
		{ tier: 'none', admitted: false, recorded: undefined },
		{ tier: 'orchestrator', orchestrator: SIGNED, admitted: true, recorded: SIGNED },
		{ tier: 'recipe', recipe: SIGNED, admitted: true, recorded: SIGNED },
		{ tier: 'turn', turn: SIGNED, admitted: true, recorded: SIGNED },
		{ tier: 'extractor', extractor: SIGNED, admitted: true, recorded: undefined },
		{
			tier: 'recipe over orchestrator and extractor',
			orchestrator: UNSIGNED,
			extractor: UNSIGNED,
			recipe: SIGNED,
			admitted: true,
			recorded: SIGNED,
		},
		{
			tier: 'turn over recipe, orchestrator, and extractor',
			orchestrator: UNSIGNED,
			extractor: UNSIGNED,
			recipe: UNSIGNED,
			turn: SIGNED,
			admitted: true,
			recorded: SIGNED,
		},
		{
			tier: 'orchestrator over extractor',
			orchestrator: UNSIGNED,
			extractor: SIGNED,
			admitted: false,
			recorded: UNSIGNED,
		},
		{
			tier: 'recipe over orchestrator, replacing it whole',
			orchestrator: SIGNED,
			recipe: UNSIGNED,
			admitted: false,
			recorded: UNSIGNED,
		},
		{
			tier: 'turn over recipe, replacing it whole',
			recipe: SIGNED,
			turn: UNSIGNED,
			admitted: false,
			recorded: UNSIGNED,
		},
	])('reads $tier', ({ orchestrator, extractor, recipe, turn, admitted, recorded }) => {
		const interpret = new Interpret({
			recipes: [{ ...drift, ...(recipe === undefined ? {} : { numbers: recipe }) }],
			extractor: new Extractor({
				...vocabulary,
				...(extractor === undefined ? {} : { numbers: extractor }),
			}),
			...(orchestrator === undefined ? {} : { numbers: orchestrator }),
		})
		const result = interpret.interpret(TEXT, turn === undefined ? undefined : { numbers: turn })
		interpret.destroy()
		expect(result.subject).toEqual(admitted ? { drift: -0.8 } : undefined)
		expect(result.numbers).toEqual(recorded)
		expect(Object.hasOwn(result, 'numbers')).toBe(recorded !== undefined)
		expect(isInterpretation(result)).toBe(true)
	})

	it('builds the same extractor from the orchestrator numbers when it supplies none', () => {
		const interpret = new Interpret({
			recipes: [drift],
			numbers: SIGNED,
		})
		const result = interpret.interpret('drift -0.8 m')
		interpret.destroy()
		expect(result.recipe).toBeUndefined()
		const matched = new Interpret({
			recipes: [drift],
			extractor: createExtractor(vocabulary),
			numbers: SIGNED,
		})
		expect(matched.interpret(TEXT).subject).toEqual({ drift: -0.8 })
		matched.destroy()
	})

	it('records numbers outside the digest, so the same reading digests the same', () => {
		const recorded = new Interpret({ recipes: [drift], extractor: createExtractor(vocabulary) })
		const withTurn = recorded.interpret(TEXT, { numbers: SIGNED })
		const withRecipe = new Interpret({
			recipes: [{ ...drift, numbers: UNSIGNED }],
			extractor: createExtractor(vocabulary),
		}).interpret(TEXT, { numbers: SIGNED })
		recorded.destroy()
		expect(withTurn.digest).toBe(withRecipe.digest)
		expect(withTurn.digest).toBe(
			digestValue({
				text: withTurn.text,
				recipeId: withTurn.recipe,
				version: withTurn.version,
				subject: withTurn.subject,
				definition: withTurn.definition,
			}),
		)
	})

	it.each([
		{ source: 'a turn', turn: SIGNED, recipe: undefined, orchestrator: undefined },
		{ source: 'a recipe', turn: undefined, recipe: SIGNED, orchestrator: undefined },
		{ source: 'the orchestrator', turn: undefined, recipe: undefined, orchestrator: SIGNED },
	])('amends a text scanned by $source with the same scan', ({ turn, recipe, orchestrator }) => {
		const interpret = new Interpret({
			recipes: [{ ...drift, ...(recipe === undefined ? {} : { numbers: recipe }) }],
			extractor: createExtractor(vocabulary),
			...(orchestrator === undefined ? {} : { numbers: orchestrator }),
		})
		const read = interpret.interpret(TEXT, turn === undefined ? undefined : { numbers: turn })
		expect(read.subject).toEqual({ drift: -0.8 })
		const amended = interpret.amend(read, {})
		expect(amended.subject).toEqual({ drift: -0.8 })
		expect(amended.numbers).toEqual(SIGNED)
		expect(amended).toEqual(read)
		const stored: unknown = JSON.parse(JSON.stringify(projectInterpretation(read)))
		expect(isInterpretation(stored) && interpret.amend(stored, {})).toEqual(read)
		interpret.destroy()
	})

	it('holds its own copy of the orchestrator numbers, so neither the options nor a result changes a later scan', () => {
		const options: NumberScanOptions = { units: ['m'], signed: true }
		const interpret = new Interpret({
			recipes: [drift],
			extractor: createExtractor(vocabulary),
			numbers: options,
		})
		Reflect.apply(Array.prototype.push, options.units ?? [], ['kg'])
		expect(interpret.interpret('calculate drift -0.8kg').subject).toBeUndefined()
		const first = interpret.interpret(TEXT)
		expect(first.numbers).toEqual(SIGNED)
		Reflect.apply(Array.prototype.push, requireValue(first.numbers).units, ['kg'])
		expect(interpret.interpret('calculate drift -0.8kg').subject).toBeUndefined()
		const second = interpret.interpret(TEXT)
		expect(second.numbers).toEqual(SIGNED)
		expect(interpret.amend(second, {}).numbers).toEqual(SIGNED)
		Reflect.apply(Array.prototype.push, requireValue(second.numbers).units, ['kg'])
		expect(interpret.amend(interpret.interpret(TEXT), {}).numbers).toEqual(SIGNED)
		interpret.destroy()
	})

	it('holds its own copy of a turn numbers, so neither the options nor a result changes the amend replay', () => {
		const options: NumberScanOptions = { units: ['m'], signed: true }
		const interpret = new Interpret({
			recipes: [drift],
			extractor: createExtractor(vocabulary),
		})
		const read = interpret.interpret(TEXT, { numbers: options })
		Reflect.apply(Array.prototype.push, options.units ?? [], ['kg'])
		expect(read.numbers).toEqual(SIGNED)
		expect(interpret.amend(read, {}).numbers).toEqual(SIGNED)
		Reflect.apply(Array.prototype.push, requireValue(read.numbers).units, ['kg'])
		expect(options.units).toEqual(['m', 'kg'])
		expect(interpret.interpret(TEXT, { numbers: options }).numbers).toEqual({
			units: ['m', 'kg'],
			signed: true,
		})
		interpret.destroy()
	})

	it('amends a text the extractor scanned without recording numbers', () => {
		const interpret = new Interpret({
			recipes: [drift],
			extractor: new Extractor({ ...vocabulary, numbers: SIGNED }),
		})
		const read = interpret.interpret(TEXT)
		expect(read.subject).toEqual({ drift: -0.8 })
		const amended = interpret.amend(read, {})
		expect(amended.subject).toEqual({ drift: -0.8 })
		expect(Object.hasOwn(amended, 'numbers')).toBe(false)
		interpret.destroy()
	})

	describe('a continued turn', () => {
		const offset = buildInterpretRecipe({
			id: 'drift',
			domain: 'drift',
			mappings: [{ entity: 'offset', aliases: [], field: 'offset' }],
			shape: objectShape({ offset: numberShape() }),
			definition: createLogicalDefinition('drift', 'Drift', []),
		})
		const SOURCES = [
			{ source: 'a turn', turn: SIGNED, recipe: undefined, orchestrator: undefined },
			{ source: 'a recipe', turn: undefined, recipe: SIGNED, orchestrator: undefined },
			{ source: 'the orchestrator', turn: undefined, recipe: undefined, orchestrator: SIGNED },
		]

		it.each(SOURCES)(
			'reads a verbal revision with the scan of $source and records it',
			({ turn, recipe, orchestrator }) => {
				const interpret = new Interpret({
					recipes: [{ ...offset, ...(recipe === undefined ? {} : { numbers: recipe }) }],
					extractor: createExtractor(vocabulary),
					...(orchestrator === undefined ? {} : { numbers: orchestrator }),
				})
				const options = turn === undefined ? undefined : { numbers: turn }
				const first = interpret.interpret('calculate drift offset -0.8 m', options)
				expect(first.subject).toEqual({ offset: -0.8 })
				const revised = interpret.interpret('actually change offset to -0.4 m', {
					previous: first,
					...options,
				})
				expect(revised.subject).toEqual({ offset: -0.4 })
				expect(revised.entities.find((entity) => entity.name === 'offset')?.provenance).toEqual({
					category: 'extracted',
					detail: 'revision',
				})
				expect(revised.numbers).toEqual(SIGNED)
				interpret.destroy()
			},
		)

		it.each(SOURCES)(
			'reads an open-turn reply with the scan of $source and records it',
			({ turn, recipe, orchestrator }) => {
				const interpret = new Interpret({
					recipes: [{ ...offset, ...(recipe === undefined ? {} : { numbers: recipe }) }],
					extractor: createExtractor(vocabulary),
					...(orchestrator === undefined ? {} : { numbers: orchestrator }),
				})
				const options = turn === undefined ? undefined : { numbers: turn }
				const open = interpret.interpret('calculate drift', options)
				expect(open.subject).toBeUndefined()
				const reply = interpret.interpret('offset -0.4 m', { previous: open, ...options })
				expect(reply.subject).toEqual({ offset: -0.4 })
				expect(reply.numbers).toEqual(SIGNED)
				interpret.destroy()
			},
		)

		it('reuses the occurrences of the extractor it built, on a stated turn and on a continued one', () => {
			const loan = buildLoanRecipe({
				intents: ['check'],
				keywords: ['loan'],
				mappings: [{ entity: 'amount', aliases: [], field: 'amount' }],
				computations: [],
				definition: createSymbolicDefinition('loan', 'Loan', []),
				shape: objectShape({ amount: numberShape() }),
			})
			const interpret = new Interpret({ recipes: [loan], numbers: SIGNED })
			const stated = interpret.interpret('check loan amount -0.8 m')
			expect(stated.subject).toEqual({ amount: -0.8 })
			expect(stated.numbers).toEqual(SIGNED)
			const open = interpret.interpret('check loan')
			expect(open.subject).toBeUndefined()
			const continued = interpret.interpret('amount -0.4 m', { previous: open })
			expect(continued.subject).toEqual({ amount: -0.4 })
			expect(continued.numbers).toEqual(SIGNED)
			interpret.destroy()
		})
	})

	it('refuses numbers no scan accepts, on the orchestrator and on a turn', () => {
		const orchestrator = captureError(() => new Interpret({ numbers: { units: ['m2'] } }))
		expect(isInterpretError(orchestrator) && orchestrator.code).toBe('OPTIONS')
		const interpret = new Interpret()
		const turn = captureError(() =>
			invokeUnchecked(interpret, interpret.interpret, ['text', { numbers: { signed: 1 } }]),
		)
		expect(isInterpretError(turn) && turn.code).toBe('OPTIONS')
		interpret.destroy()
	})
})

describe('Interpret (layout pre-stage & multi-page D3)', () => {
	it('keeps flat mode 100% compatible by default and toggles layout per orchestrator or turn', () => {
		const loan = buildLoanRecipe({
			intents: ['check'],
			keywords: ['loan'],
			mappings: [
				{ entity: 'age', aliases: [], field: 'age' },
				{ entity: 'amount', aliases: [], field: 'amount' },
			],
			definition: createLogicalDefinition('loan-layout', 'Loan Layout', []),
			shape: objectShape({ age: numberShape(), amount: numberShape() }),
		})
		const extractor = createExtractor({ actions: { check: 'check' }, domains: { loan: ['loan'] } })
		const flat = new Interpret({ recipes: [loan], extractor })
		const flatResult = flat.interpret('check loan age: 30, amount: 1000')
		expect(flatResult.document).toBeUndefined()
		expect(flatResult.interrupted).toBeUndefined()
		expect(flatResult.subject).toEqual({ age: 30, amount: 1000 })
		const turned = flat.interpret('check loan\n\nAge\n30\n\n5000 -- Amount', { layout: true })
		expect(turned.document?.structure).toBe('document')
		expect(turned.subject).toEqual({ age: 30, amount: 5000 })
		expect(isInterpretation(turned)).toBe(true)
		expect(interpretationContract.is(projectInterpretation(turned))).toBe(true)
		flat.destroy()

		const configured = new Interpret({ recipes: [loan], extractor, layout: true })
		const overrideOff = configured.interpret('check loan age: 30, amount: 1000', { layout: false })
		expect(overrideOff.document).toBeUndefined()
		expect(overrideOff.subject).toEqual({ age: 30, amount: 1000 })
		configured.destroy()
	})

	it('interprets > 65_536 UTF-16 multi-page layout documents and preserves document/interrupted across amend', () => {
		const loan = buildLoanRecipe({
			intents: ['check'],
			keywords: ['loan'],
			mappings: [
				{ entity: 'age', aliases: [], field: 'age' },
				{ entity: 'amount', aliases: [], field: 'amount' },
			],
			definition: createLogicalDefinition('loan-layout', 'Loan Layout', []),
			shape: objectShape({ age: numberShape(), amount: numberShape() }),
		})
		const extractor = createExtractor({ actions: { check: 'check' }, domains: { loan: ['loan'] } })
		const filler = 'Standard loan terms commentary without numeric figures.\n\n'.repeat(1200)
		const docText = [
			'check loan',
			'',
			filler,
			'5) Age: 35',
			'',
			'Amount',
			'Credit Note',
			'Manual underwriter commentary ends here.',
			'',
			'2500',
			'700',
		].join('\n')
		expect(docText.length).toBeGreaterThan(INTERPRET_TEXT_LIMIT)

		const interpret = new Interpret({ recipes: [loan], extractor, layout: true })
		try {
			const closed = interpret.interpret(docText)
			expect(closed.document?.structure).toBe('document')
			expect(closed.interrupted).toBe(true)
			expect(closed.failures).toEqual([])
			expect(closed.subject).toBeUndefined()

			const amended = interpret.amend(closed, { entities: [{ name: 'amount', value: 2500 }] })
			expect(amended.document?.structure).toBe('document')
			expect(amended.interrupted).toBe(true)
			expect(amended.subject).toEqual({ age: 35, amount: 2500 })
			expect(isInterpretation(amended)).toBe(true)
			expect(interpretationContract.is(projectInterpretation(amended))).toBe(true)
		} finally {
			interpret.destroy()
		}
	})
})
