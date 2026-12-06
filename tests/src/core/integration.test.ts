import type { InterpretEventMap, InterpretOptions } from '@src/core'
import {
	COMMON_FORMATS,
	createNarrator,
	DEFAULT_LEXICON,
	Extractor,
	Formatter,
	Interpret,
	Normalizer,
	NARRATOR_REGISTERS,
	renderAccount,
	renderProse,
	scanAccountNarration,
	scanGlossary,
	scanNumbers,
} from '@src/core'
import {
	createAtom,
	createFactorGroup,
	createFieldFactor,
	createLogicalDefinition,
	createLogicalReasoner,
	createOperation,
	createQuantitativeDefinition,
	createQuantitativeReasoner,
	createRule,
	createVariable,
} from '@orkestrel/reason'
import { createQualifier } from '@orkestrel/qualifier'
import { createProgram } from '@orkestrel/program'
import { numberShape, objectShape, optionalShape, stringShape } from '@orkestrel/contract'
import { captureError, createRecorders, requireValue } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	buildCorpusInterpret,
	buildFamilyRating,
	createCorpusExtractor,
	buildEligibilityRecipe,
	buildInsuranceRecipe,
	buildInterpretRecipe,
	buildLoanRecipe,
	buildReadbackCleanCorpus,
	buildReadbackLabelMutations,
	buildReadbackPolarityMutations,
	buildReadbackSwapMutations,
	buildStatisticsRecipe,
	FAMILY_RATINGS,
} from '../../setup.js'
import { createRater } from '@orkestrel/rater'

// The interprets integration corpus — the terrain-vocabulary redesign of scsr's
// 49-case suite (sync API; no-match is auditable-incomplete, never recipes[0];
// no durations): forward NL → subject/definition, cross-turn carry-over,
// multi-recipe best-match, add-after-miss, computed fields, the numeric
// corpus pins, full provenance, and determinism + digest-replay.

describe('interprets integration', () => {
	it('interprets natural language forward to a structured subject and definition', () => {
		const interpret = buildCorpusInterpret()
		const result = interpret.interpret('calculate insurance age 25')
		expect(result.intent).toEqual({ action: 'calculate', domain: 'insurance', confidence: 1 })
		expect(result.definition?.id).toBe('insurance-auto')
		expect(result.subject).toMatchObject({ age: 25, accidents: 0, coverage: 'standard' })
		expect(result.ambiguities).toEqual([])
		expect(result.failures).toEqual([])
		expect(result.prompt.length).toBeGreaterThan(0)
		interpret.destroy()
	})

	it('carries entities across same-domain turns when a field is missing', () => {
		const interpret = new Interpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
			history: 16,
		})
		interpret.interpret('calculate insurance age 25')
		const second = interpret.interpret('calculate insurance')
		expect(second.subject?.age).toBe(25)
		const carried = second.entities.find((entity) => entity.name === 'age')
		expect(carried?.provenance.category).toBe('carried')
		interpret.destroy()
	})

	it('selects the best-matching recipe among several — never an arbitrary fallback', () => {
		const interpret = buildCorpusInterpret([buildInsuranceRecipe(), buildLoanRecipe()])
		expect(interpret.interpret('calculate insurance age 25').definition?.id).toBe('insurance-auto')
		expect(interpret.interpret('calculate loan 5000').definition?.id).toBe('loan-personal')
		interpret.destroy()
	})

	it('add-after-miss: an unmatched turn is incomplete, a later add completes it', () => {
		const interpret = buildCorpusInterpret([])
		const first = interpret.interpret('calculate insurance age 25')
		expect(first.failures.map((failure) => failure.code)).toEqual(['NO_RECIPE'])
		interpret.add(buildInsuranceRecipe())
		const second = interpret.interpret('calculate insurance age 25')
		expect(second.ambiguities).toEqual([])
		expect(second.failures).toEqual([])
		expect(second.definition?.id).toBe('insurance-auto')
		interpret.destroy()
	})

	it('resolves a declaratively computed field (monthly = deductible / 12)', () => {
		const interpret = buildCorpusInterpret()
		const result = interpret.interpret('calculate insurance age 25')
		expect(result.subject?.monthly).toBeCloseTo(500 / 12, 5)
		interpret.destroy()
	})

	it('prevents an age claim when negation appears in the clause', () => {
		const interpret = buildCorpusInterpret()
		const result = interpret.interpret('calculate insurance age 25 no accidents')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		const accidents = result.entities.find((entity) => entity.name === 'accidents')
		expect(accidents).toBeUndefined()
		interpret.destroy()
	})

	it('keeps a complex sentence asking when words intervene between terms', () => {
		const interpret = buildCorpusInterpret([buildEligibilityRecipe()])
		const result = interpret.interpret('check if a 25 year old with a 720 credit score qualifies')
		expect(result.subject).toBeUndefined()
		expect(result.ambiguities).not.toEqual([])
		interpret.destroy()
	})

	it('parses "$50,000" to 50000 and lands it on its anchored field', () => {
		const interpret = buildCorpusInterpret([
			buildInterpretRecipe({ mappings: [{ entity: 'income', aliases: [], field: 'income' }] }),
		])
		const result = interpret.interpret('calculate arithmetic income is $50,000')
		expect(result.subject?.income).toBe(50000)
		interpret.destroy()
	})

	it('keeps the collected array on a statistics turn and derives no field of its own', () => {
		const interpret = buildCorpusInterpret([buildStatisticsRecipe()])
		expect(interpret.interpret('compute statistics value 42').subject?.value).toEqual([42])
		expect(interpret.interpret('compute statistics value 10 20 30').subject).toBeUndefined()
		expect(interpret.interpret('compute statistics value 10 and 20 and 30').subject).toBeUndefined()
		const many = interpret.interpret('compute statistics value 10 and value 20 and value 30')
		expect(many.subject).toEqual({ value: [10, 20, 30] })
		interpret.destroy()
	})

	it('aggregates the collected array by element through a declared computation', () => {
		const interpret = buildCorpusInterpret([
			buildStatisticsRecipe({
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
			}),
		])
		expect(interpret.interpret('compute statistics value 10 20 30').subject).toBeUndefined()
		expect(interpret.interpret('compute statistics value 10 and 20 and 30').subject).toBeUndefined()
		const result = interpret.interpret('compute statistics value 10 and value 20 and value 30')
		expect(result.subject).toEqual({ value: [10, 20, 30], total: 60 })
		const computed = result.mappings.find((mapping) => mapping.field === 'total')
		expect(computed?.provenance.category).toBe('computed')
		interpret.destroy()
	})

	it('carries a FieldRecord on every built subject field', () => {
		const interpret = buildCorpusInterpret()
		const result = interpret.interpret('calculate insurance age 25')
		const subjectFields = Object.keys(result.subject ?? {}).sort()
		const mappingFields = result.mappings.map((mapping) => String(mapping.field)).sort()
		expect(mappingFields).toEqual(subjectFields)
		expect(subjectFields).toContain('monthly')
		interpret.destroy()
	})

	it('emits interpret once and error zero times on a happy turn', () => {
		const interpret = buildCorpusInterpret()
		const events = createRecorders<InterpretEventMap, 'interpret' | 'error'>(interpret.emitter, [
			'interpret',
			'error',
		])
		interpret.interpret('calculate insurance age 25')
		expect(events.interpret.count).toBe(1)
		expect(events.error.count).toBe(0)
		interpret.destroy()
	})

	it('reproduces the same digest for the same text and recipe version', () => {
		const first = buildCorpusInterpret().interpret('calculate insurance age 25')
		const second = buildCorpusInterpret().interpret('calculate insurance age 25')
		expect(second.digest).toBe(first.digest)
	})

	it('bumps the version and changes the digest when recipe content changes', () => {
		const interpret = buildCorpusInterpret()
		const before = interpret.interpret('calculate insurance age 25').digest
		interpret.add(buildInsuranceRecipe({ name: 'Renamed' }))
		const after = interpret.interpret('calculate insurance age 25').digest
		expect(after).not.toBe(before)
		interpret.destroy()
	})

	it('yields identical structure across repeated runs on a fresh turn', () => {
		const one = buildCorpusInterpret().interpret('compute statistics 10 20 30')
		const two = buildCorpusInterpret().interpret('compute statistics 10 20 30')
		expect(two.subject).toEqual(one.subject)
		expect(two.mappings).toEqual(one.mappings)
		expect(two.digest).toBe(one.digest)
	})

	it('connects forward natural defaults, Recipe.keywords, Clarifier questions, Formatter rendering, and Interpret.narrator end to end', () => {
		const recipe = buildInterpretRecipe({
			id: 'shipping',
			name: 'Shipping quote',
			domain: 'logistics',
			intents: ['calculate', 'quote'],
			keywords: ['freight', 'parcel'],
			mappings: [
				{ entity: 'weight', aliases: ['kg'], field: 'weight' },
				{ entity: 'tier', aliases: [], field: 'tier' },
			],
			shape: objectShape({
				weight: numberShape({ min: 1 }),
				tier: optionalShape(stringShape(), { default: 'standard' }),
			}),
		})
		const options: InterpretOptions = {
			recipes: [recipe],
			narrator: {
				register: 'plain',
				glossary: {
					labels: { weight: 'Package weight', tier: 'Shipping tier' },
					units: { weight: 'kilogram' },
					formats: { kilogram: COMMON_FORMATS.kilogram },
					questions: { weight: 'How heavy is the parcel in kilograms?' },
				},
			},
		}
		expect(scanGlossary({ labels: {}, formats: COMMON_FORMATS })).toEqual([])
		const interpret = new Interpret(options)
		expect(interpret.narrator.value('weight', 5)).toBe('5 kilograms')

		const ok = interpret.interpret("I'm quoting parcel weight 5")
		expect(ok.intent.domain).toBe('logistics')
		expect(ok.subject).toEqual({ weight: 5, tier: 'standard' })
		expect(ok.prompt).toContain('Shipping quote')
		expect(ok.prompt).toContain('Package weight:')

		const badWeight = interpret.interpret('quote parcel weight 0')
		expect(badWeight.ambiguities).toHaveLength(1)
		expect(badWeight.ambiguities[0]?.question).toContain('Package weight')
		expect(badWeight.ambiguities[0]?.question).toContain('How heavy is the parcel in kilograms?')
		expect(badWeight.prompt).not.toContain('Package weight: 0')

		const withDefaultsOff = new Normalizer({ defaults: false }).normalize("I'm ready").text
		expect(withDefaultsOff).toBe("I'm ready")
		expect(new Normalizer().normalize("I'm ready").text).toBe('i am ready')
		expect(new Extractor({ defaults: false }).extract('quote this').intent.action).toBeUndefined()
		expect(
			new Formatter({ defaults: false }).format({ action: 'quote', confidence: 1 }, recipe, [], [])
				.prompt,
		).toBe('quote Shipping quote')
		interpret.destroy()
	})

	it('realizes natural reverse prose, breaches, partial ratings, neighbor refusals, and named explain paths', () => {
		const interpret = new Interpret({
			narrator: {
				register: 'plain',
				glossary: {
					labels: { late: 'After hours', evening: 'Evening session' },
					leads: { evening: 'For evening coverage,' },
					senses: { lateRule: 'breach' },
				},
			},
		})
		const def = createLogicalDefinition('policy', 'Policy check', [
			createRule(
				'lateRule',
				[createAtom('late', 'equals', true)],
				createAtom('hit', 'equals', true),
				{
					name: 'Late fee breach',
				},
			),
			createRule(
				'okRule',
				[createAtom('hit', 'not', true), createAtom('evening', 'equals', true)],
				createAtom('ok', 'equals', true),
				{ name: 'Coverage gate' },
			),
		])
		const res = createLogicalReasoner().reason({ late: false, evening: false }, def)
		const account = interpret.narrate(def, res)
		const outline = renderAccount(account, { detail: 'full' })
		expect(outline).toContain('Late fee breach is not triggered')
		expect(outline).toContain('Evening session is false, but must be true')
		const prose = renderProse(account, interpret.narrator, { detail: 'full', layout: 'paragraph' })
		expect(prose).toContain('For evening coverage, Evening session is false, but must be true.')

		const rating = buildFamilyRating()
		const rater = createRater()
		const partial = rater.rate(rating, requireValue(FAMILY_RATINGS.costly).subject)
		rater.destroy()
		expect(renderAccount(interpret.narrate(rating, partial), { detail: 'line' })).toContain(
			'No total for',
		)
		expect(
			interpret.narrator.explain({
				text: '"5"',
				start: 0,
				end: 1,
				reason: 'before',
				word: 'about',
			}),
		).toBe('"5" was not read, because "about" precedes it')
		const refused = captureError(() => Reflect.construct(Interpret, ['bad']))
		expect(refused).toBeDefined()
		interpret.destroy()
	})

	it('passes seeded M10/D23 differential checks with zero new false number claims', () => {
		const nonAgeCases = [
			'i am going to explain the rate tomorrow',
			'he is here with she is ready',
			"he's waiting for 2 documents",
			'calculate insurance age 25',
		]
		for (const sample of nonAgeCases) {
			const normalized = new Normalizer().normalize(sample).text
			const numbers = scanNumbers(normalized)
			const ageLabeled = numbers.filter(
				(entry) => entry.raw.includes('he is') || entry.raw.includes('i am'),
			)
			expect(ageLabeled).toEqual([])
		}
	})

	it('promotes all verified D31 cues into DEFAULT_LEXICON.cues', () => {
		for (const cue of ['granted', 'cleared', 'confirmed', 'permitted']) {
			expect(DEFAULT_LEXICON.cues.met).toContain(cue)
		}
		for (const cue of ['barred', 'excluded', 'breached', 'exceeded', 'violated']) {
			expect(DEFAULT_LEXICON.cues.unmet).toContain(cue)
		}
	})

	const cleanCorpus = buildReadbackCleanCorpus()
	it.each(['qualification', 'rating', 'allocation', 'reconciliation'] as const)(
		'keeps 0% false rejection across 260 %s accounts with promoted D31 cues (including Batch cleared)',
		(domain) => {
			const subset = cleanCorpus.filter((entry) => entry.domain === domain)
			const uniqueOptions = [...new Set(subset.map((entry) => entry.options))]
			const byOptions = new Map(uniqueOptions.map((options) => [options, createNarrator(options)]))
			const bad = subset.filter(
				(entry) =>
					!byOptions
						.get(entry.options)
						?.verify(entry.text, entry.definition, entry.result, { subject: entry.subject }).passed,
			)
			expect(bad).toEqual([])
		},
	)

	it('keeps 0% false pass across swap, polarity, and label mutations with D31 cues active', () => {
		const swaps = buildReadbackSwapMutations()
		const polarity = buildReadbackPolarityMutations()
		const labels = buildReadbackLabelMutations()
		const rows = [...swaps, ...polarity, ...labels]
		const uniqueOptions = [...new Set(rows.map((entry) => entry.options))]
		const byOptions = new Map(uniqueOptions.map((options) => [options, createNarrator(options)]))
		const leaked = rows.filter(
			(entry) =>
				byOptions
					.get(entry.options)
					?.verify(entry.text, entry.definition, entry.result, { subject: entry.subject }).passed,
		)
		expect(leaked).toEqual([])
	})

	it.each(NARRATOR_REGISTERS)(
		'narrates and renders prose across the %s register on all corpus definitions with no blank output, unexpanded slots, or doubled punctuation',
		(register) => {
			const findings = cleanCorpus.flatMap<string>((entry) => {
				const narrator = createNarrator({ ...entry.options, register })
				const account = narrator.narrate(entry.definition, entry.result)
				const outputs = [
					renderAccount(account, { detail: 'line' }),
					renderAccount(account, { detail: 'reasons' }),
					renderAccount(account, { detail: 'full' }),
					renderProse(account, narrator, { detail: 'line', layout: 'sentence' }),
					renderProse(account, narrator, { detail: 'reasons', layout: 'paragraph' }),
					renderProse(account, narrator, { detail: 'full', layout: 'paragraph' }),
				]
				return outputs.flatMap((text, index) => {
					const trimmed = text.trim()
					const empty = trimmed === ''
					const unexpanded = /\{\{|\}\}/.test(trimmed)
					const doubled = /,,|\.\.(?!\.)|,\s*,|;\s*;|\t| {2,}/.test(trimmed.replace(/^ +/gm, ''))
					return empty || unexpanded || doubled ? [`${entry.id}:${register}:${String(index)}`] : []
				})
			})
			expect(findings).toEqual([])
		},
		20_000,
	)

	it.each(NARRATOR_REGISTERS)(
		'verifies renderProse across all 1,040 corpus accounts in %s register at 0.0% false rejection',
		(register) => {
			const uniqueOptions = [...new Set(cleanCorpus.map((entry) => entry.options))]
			const byOptions = new Map(
				uniqueOptions.map((options) => [options, createNarrator({ ...options, register })]),
			)
			const rejected = cleanCorpus.flatMap((entry) => {
				const narrator = requireValue(byOptions.get(entry.options))
				const account = narrator.narrate(entry.definition, entry.result)
				return (['reasons', 'full'] as const).flatMap((detail) => {
					const prose = renderProse(account, narrator, { detail, layout: 'paragraph' })
					const receipt = narrator.verify(prose, entry.definition, entry.result, {
						subject: entry.subject,
					})
					return receipt.passed ? [] : [`${entry.id}:${register}:${detail}:${receipt.polarity}`]
				})
			})
			expect(rejected).toEqual([])
		},
		45_000,
	)

	it.each(NARRATOR_REGISTERS)(
		'rejects swap, polarity, and label mutations rendered alongside renderProse in %s register at 0.0% false pass',
		(register) => {
			const swaps = buildReadbackSwapMutations()
			const polarity = buildReadbackPolarityMutations()
			const labels = buildReadbackLabelMutations()
			const rows = [...swaps, ...polarity, ...labels]
			const uniqueOptions = [...new Set(rows.map((entry) => entry.options))]
			const byOptions = new Map(
				uniqueOptions.map((options) => [options, createNarrator({ ...options, register })]),
			)
			const leaked = rows.filter(
				(entry) =>
					byOptions
						.get(entry.options)
						?.verify(entry.text, entry.definition, entry.result, { subject: entry.subject }).passed,
			)
			expect(leaked).toEqual([])

			const swapDef = createLogicalDefinition('prose-swap', 'Loan review', [
				createRule(
					'age-rule',
					[createAtom('age', 'from', 18), createAtom('score', 'from', 640)],
					createAtom('approved', 'equals', true),
					{ name: 'Eligibility rule' },
				),
			])
			const swapSubject = { age: 25, score: 720 }
			const swapResult = createLogicalReasoner().reason(swapSubject, swapDef)
			const regNarrator = createNarrator({
				register,
				glossary: { labels: { age: 'Applicant age', score: 'Credit score' } },
			})
			const renderedProse = renderProse(regNarrator.narrate(swapDef, swapResult), regNarrator, {
				detail: 'reasons',
			})
			const swappedProse = renderedProse
				.replace('25', '__SWAP__')
				.replace('720', '25')
				.replace('__SWAP__', '720')
			expect(
				regNarrator.verify(swappedProse, swapDef, swapResult, { subject: swapSubject }).passed,
			).toBe(false)
			const flippedResult = createLogicalReasoner().reason({ age: 16, score: 500 }, swapDef)
			expect(
				regNarrator.verify(renderedProse, swapDef, flippedResult, {
					subject: { age: 16, score: 500 },
				}).passed,
			).toBe(false)
			const droppedLabelProse = renderedProse.replaceAll('Applicant age', 'Applicant record')
			expect(
				regNarrator.verify(droppedLabelProse, swapDef, swapResult, { subject: swapSubject }).passed,
			).toBe(false)

			const quantDef = createQuantitativeDefinition('stay-fee', 'Stay quote', [
				createFactorGroup('base', 'sum', [createFieldFactor('n', 'fee', { name: 'Nightly fee' })]),
			])
			const quantSubject = { fee: 100 }
			const quantResult = createQuantitativeReasoner().reason(quantSubject, quantDef)
			const quantNarrator = createNarrator({
				register,
				glossary: {
					labels: { fee: 'Nightly fee' },
					units: { fee: 'money' },
					values: { 'stay-fee': 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			const quantProse = renderProse(quantNarrator.narrate(quantDef, quantResult), quantNarrator, {
				detail: 'reasons',
			})
			expect(
				quantNarrator.verify(quantProse, quantDef, quantResult, { subject: quantSubject }).passed,
			).toBe(true)
			expect(
				quantNarrator.verify(quantProse.replaceAll('$100.00', '$200.00'), quantDef, quantResult, {
					subject: quantSubject,
				}).passed,
			).toBe(false)
		},
		25_000,
	)

	it.each(NARRATOR_REGISTERS)(
		'completes full multi-turn forward -> program reasoner -> renderProse -> verify roundtrip in %s register',
		(register) => {
			const qualification = createQualifier()
			const rater = createRater()
			const qualDef = {
				id: 'harbor',
				name: 'Harbor Berth',
				passes: [
					createLogicalDefinition('gates', 'Harbor Berth', [
						createRule(
							'too-long',
							[createAtom('length', 'above', 15)],
							createAtom('oversized', 'equals', true),
							{ name: 'Oversized vessel' },
						),
						createRule('ok', [createAtom('age', 'from', 18)], createAtom('adult', 'equals', true), {
							name: 'Adult skipper',
						}),
					]),
				],
				rulings: [{ id: 'r1', pass: 'gates', rule: 'too-long', effect: 'referral' as const }],
			}
			const programDef = {
				id: 'harbor-program',
				name: 'Harbor Booking',
				qualification: qualDef,
			}
			const loanDef = createLogicalDefinition('mortgage-pre', 'Mortgage Pre-Check', [
				createRule(
					'dti-ok',
					[createAtom('dti', 'to', 0.43), createAtom('score', 'from', 620)],
					createAtom('eligible', 'equals', true),
					{ name: 'Underwriting gate' },
				),
			])
			const recipe = buildLoanRecipe({
				id: 'mortgage-pre',
				name: 'Mortgage Pre-Check',
				domain: 'loan',
				intents: ['check'],
				keywords: ['mortgage'],
				mappings: [
					{ entity: 'dti', aliases: ['dti', 'debt ratio'], field: 'dti' },
					{ entity: 'score', aliases: ['credit score', 'score'], field: 'score' },
				],
				shape: objectShape({
					dti: numberShape({ min: 0, max: 1 }),
					score: numberShape({ min: 300, max: 850 }),
				}),
				definition: loanDef,
			})
			const interpret = new Interpret({
				recipes: [recipe],
				history: 4,
				narrator: {
					register,
					glossary: {
						labels: {
							dti: 'Debt-to-income ratio',
							score: 'Credit score',
							length: 'Vessel length',
							age: 'Skipper age',
						},
					},
				},
			})

			const t1 = interpret.interpret('check mortgage credit score 720')
			expect(t1.subject).toBeUndefined()
			const t2 = interpret.interpret('debt ratio is 0.55', { previous: t1 })
			expect(t2.subject).toEqual({ score: 720, dti: 0.55 })

			const unmetResult = createLogicalReasoner().reason(requireValue(t2.subject), loanDef)
			const account = interpret.narrate(loanDef, unmetResult)
			const prose = renderProse(account, interpret.narrator, {
				detail: 'reasons',
				layout: 'paragraph',
			})
			expect(
				scanAccountNarration(prose, loanDef, unmetResult, {
					register,
					glossary: {
						labels: {
							dti: 'Debt-to-income ratio',
							score: 'Credit score',
							length: 'Vessel length',
							age: 'Skipper age',
						},
					},
					subject: requireValue(t2.subject),
				}).passed,
			).toBe(true)
			const verified = interpret.narrator.verify(prose, loanDef, unmetResult, {
				subject: requireValue(t2.subject),
			})
			expect(verified.passed).toBe(true)

			const inverted = createLogicalReasoner().reason({ dti: 0.35, score: 720 }, loanDef)
			expect(
				interpret.narrator.verify(prose, loanDef, inverted, {
					subject: { dti: 0.35, score: 720 },
				}).passed,
			).toBe(false)

			const program = createProgram(programDef)
			const progResult = program.execute({ length: 18, age: 25 })
			const progAccount = interpret.narrator.narrate(programDef, progResult)
			const progProse = renderProse(progAccount, interpret.narrator, {
				detail: 'reasons',
				layout: 'paragraph',
			})
			expect(progProse.split('Oversized vessel').length).toBeLessThanOrEqual(2)
			expect(progProse).not.toContain('. because')

			interpret.destroy()
			program.destroy()
			qualification.destroy()
			rater.destroy()
		},
	)
})
