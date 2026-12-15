import {
	admitValue,
	arrayShape,
	booleanShape,
	createContract,
	isRecord,
	numberShape,
	objectShape,
	optionalShape,
	seededRandom,
	stringShape,
} from '@orkestrel/contract'
import { createLogicalDefinition, createLogicalReasoner, projectValue } from '@orkestrel/reason'
import {
	ACCOUNT_SHAPE_DEPTH,
	accountContract,
	amendmentContract,
	buildAccountLine,
	createAccountLineShape,
	createNarrator,
	documentDeclarationContract,
	documentDeclarationsContract,
	entityMeasureShape,
	entityRuleShape,
	entityValueShape,
	fieldStandingShape,
	interpretationContract,
	isAccount,
	isAccountLine,
	isAmendment,
	isEntityMeasure,
	isEntityRule,
	isEntityValue,
	isFieldStanding,
	isQuantityBound,
	isReadbackResult,
	isReadNumber,
	isTextSpan,
	projectAccount,
	projectAccountLine,
	projectInterpretation,
	quantityBoundShape,
	readbackResultContract,
	readbackResultShape,
	readNumberShape,
	readNumbersContract,
	renderAccount,
	scanAccountNarration,
	scanNumbers,
	scanRecipeShape,
	textSpanShape,
} from '@src/core'
import { createHostileValues } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	buildCorpusInterpret,
	buildInterpretContractCases,
	buildInterpretRecipe,
	buildRuleChain,
	collectEvidenceAccounts,
	collectFamilyAccounts,
	collectFixtureAccounts,
	measureLines,
	REFUSAL_READINGS,
} from '../../setup.js'

describe('standing guard contract table', () => {
	const table = buildInterpretContractCases()
	const accounts = [...collectFixtureAccounts(), ...collectEvidenceAccounts()]
	it('declares direction and projection on canonical positives and negative controls', () => {
		for (const row of table.definitions) {
			expect(row.direction).toBe('is implies guard')
			expect(row.project).toBeUndefined()
			expect(row.wire.is(row.positive)).toBe(true)
			expect(row.guard(row.positive)).toBe(true)
			expect(row.wire.is(row.negative)).toBe(false)
			expect(row.guard(row.negative)).toBe(false)
		}
		for (const row of table.numbers) {
			expect(row.direction).toBe('producer implies wire after projection')
			expect(row.guard).toBeUndefined()
			expect(row.wire.is(row.project(row.positive))).toBe(true)
			expect(row.wire.is(row.negative)).toBe(false)
		}
		for (const row of [
			...table.results.map((entry) => ({ ...entry, projected: entry.project(entry.positive) })),
			...table.members.map((entry) => ({ ...entry, projected: entry.project(entry.positive) })),
		]) {
			expect(row.direction).toBe('producer implies wire after projection')
			expect(row.guard(row.positive)).toBe(true)
			expect(row.wire.is(row.projected)).toBe(true)
			expect(row.wire.is(row.negative)).toBe(false)
			expect(row.guard(row.negative)).toBe(false)
			expect(row.guard({ ...row.positive, foreign: true })).toBe(true)
		}
	})
	it.each(table.definitions)(
		'implies the guard for generated admissions of $name without discards',
		(row) => {
			const outcomes = Array.from({ length: 100 }, (_, seed) => {
				const value = row.wire.generate(seededRandom(seed))
				return { seed, admitted: row.wire.is(value), guarded: row.guard(value) }
			})
			expect(outcomes.filter((entry) => !entry.admitted)).toEqual([])
			expect(outcomes.filter((entry) => !entry.guarded)).toEqual([])
		},
	)
	it('sends producer refusals and number readings across their wire contracts', () => {
		const interpret = buildCorpusInterpret()
		try {
			for (const row of REFUSAL_READINGS) {
				const result = interpret.interpret(row.text)
				expect(interpretationContract.is(projectInterpretation(result))).toBe(true)
				const numbers = scanNumbers(row.text)
				expect(readNumbersContract.is(projectValue(numbers))).toBe(true)
				for (const number of numbers) {
					expect(isReadNumber(number)).toBe(true)
					expect(createContract(readNumberShape).is(projectValue(number))).toBe(true)
				}
			}
		} finally {
			interpret.destroy()
		}
	})
	it('refuses non-record subject and definition roots and malformed refusals', () => {
		const row = table.results[0]
		if (row === undefined) throw new Error('Missing interpretation row')
		const projected = row.project(row.positive)
		if (!isRecord(projected)) throw new Error('Expected projected record')
		for (const field of ['subject', 'definition', 'refusals']) {
			for (const value of [42, null, [], 'text']) {
				expect(row.wire.is({ ...projected, [field]: value })).toBe(false)
			}
		}
	})
	// In parts, so that no case nears the timeout on a busy host.
	it.each(Array.from({ length: 10 }, (_, part) => part))(
		'passes the guard and contract round trip for every account interpret writes, part %i',
		(part) => {
			for (const account of accounts.filter((_, index) => index % 10 === part)) {
				expect(isAccount(account)).toBe(true)
				const read: unknown = JSON.parse(JSON.stringify(projectAccount(account)))
				expect(accountContract.audit(read)).toEqual([])
				const admitted = admitValue(accountContract, read)
				const value: unknown = admitted.success ? admitted.value : admitted.error
				if (!isAccount(value)) throw new Error(`Account ${account.id} did not survive`)
				expect(value).toEqual(read)
				for (const detail of ['line', 'reasons', 'full'] as const) {
					expect(renderAccount(value, { detail })).toBe(renderAccount(account, { detail }))
				}
			}
		},
	)
	it('passes its guard and contract round trip for every family account', () => {
		const family = collectFamilyAccounts()
		expect(family.length + accounts.length).toBeGreaterThan(400)
		for (const account of family) {
			expect(isAccount(account)).toBe(true)
			const read: unknown = JSON.parse(JSON.stringify(projectAccount(account)))
			expect(accountContract.audit(read)).toEqual([])
			expect(isAccount(read)).toBe(true)
		}
		expect(Math.max(...family.map((entry) => measureLines(entry.lines)))).toBe(ACCOUNT_SHAPE_DEPTH)
	})
	it('reads accounts holding a line of every role', () => {
		expect(accounts.length).toBeGreaterThan(300)
		expect(new Set(accounts.flatMap((account) => account.lines.map((line) => line.role)))).toEqual(
			new Set(['verdict', 'reason', 'condition', 'step']),
		)
	})
	it('refuses an account that misses a member, misnames one, or adds one', () => {
		const [account] = accounts
		const projected = account === undefined ? undefined : projectAccount(account)
		if (!isRecord(projected) || !Array.isArray(projected.lines)) throw new Error('No account')
		const [line, ...rest] = projected.lines
		for (const changed of [
			{ ...line, role: 'title' },
			{ ...line, state: 'open' },
			{ ...line, text: 5 },
			{ ...line, source: { rule: 5 } },
			{ ...line, source: { check: { field: 'n', operator: 5 } } },
			{ ...line, source: { result: { check: { field: 'n', operator: 'equals' }, state: 'open' } } },
			{ ...line, source: { result: { state: 'met' } } },
			{ ...line, source: { refusal: { cause: 'tired' } } },
			{ ...line, source: { refusal: { cause: 'depth', depth: 'deep' } } },
			{ ...line, source: { fault: { reason: 'invented', path: [] } } },
			{ ...line, gaps: [{ word: 'plural' }] },
			{ ...line, gaps: [{ word: 'name', part: 'chapter' }] },
			{ ...line, lines: [{}] },
			{ ...line, lines: undefined },
		]) {
			const altered = { ...projected, lines: [changed, ...rest] }
			expect([accountContract.is(altered), isAccount(altered)]).toEqual([false, false])
		}
		for (const key of ['id', 'name', 'lines']) {
			const { [key]: _dropped, ...partial } = projected
			expect([accountContract.is(partial), isAccount(partial)]).toEqual([false, false])
		}
		expect(accountContract.is({ ...projected, extra: 1 })).toBe(false)
		expect(isAccount({ ...projected, extra: 1 })).toBe(true)
	})
	it('spells out the lines of every account and any JSON under a deeper one', () => {
		const chain = buildRuleChain(40)
		const account = createNarrator().narrate(
			chain,
			createLogicalReasoner().reason({ seed: true }, chain),
		)
		expect(measureLines(account.lines)).toBe(41)
		expect(accountContract.is(projectAccount(account))).toBe(true)
		const written = accounts.filter((entry) => entry.id !== 'chain')
		const depth = Math.max(...written.map((entry) => measureLines(entry.lines)))
		expect(depth).toBeLessThanOrEqual(ACCOUNT_SHAPE_DEPTH)
		const one = createContract(createAccountLineShape(1))
		const two = createContract(createAccountLineShape(2))
		const line = projectAccountLine(
			buildAccountLine({
				role: 'step',
				text: 'a',
				lines: [buildAccountLine({ role: 'step', text: 'b' })],
			}),
		)
		if (!isRecord(line)) throw new Error('Expected projected record')
		expect([one.is(line), two.is(line)]).toEqual([true, true])
		const broken = { ...line, lines: [{ role: 'step' }] }
		expect([one.is(broken), two.is(broken), isAccountLine(broken)]).toEqual([true, false, false])
	})
	it('agrees between the amendment contract and guard', () => {
		const samples: readonly unknown[] = [
			{},
			{ entities: [], removed: [] },
			{ entities: [{ name: 'age', value: null }] },
			{ entities: [{ name: '', value: { nested: [1, 'a', true] } }], removed: [''] },
			{ entities: undefined },
			{ entities: [{ name: 'age' }] },
			{ entities: [{ name: 'age', value: undefined }] },
			{ entities: [{ name: 'age', value: Number.NaN }] },
			{ entities: [{ name: 'age', value: 1, field: 'age' }] },
			{ entities: { age: 1 } },
			{ removed: 'age' },
			{ remove: [] },
			[],
			null,
			...createHostileValues(),
		]
		const verdicts = samples.map((sample) => [amendmentContract.is(sample), isAmendment(sample)])
		expect(verdicts.filter(([is, guarded]) => is !== guarded)).toEqual([])
		expect(verdicts.slice(0, 14).map(([is]) => is)).toEqual([
			...[true, true, true, true],
			...Array.from({ length: 10 }, () => false),
		])
	})
	it('preserves hinted audit faults and refuses unknown fault reasons', () => {
		const row = table.results[0]
		if (row === undefined) throw new Error('Missing interpretation row')
		const projected = row.project(row.positive)
		if (!isRecord(projected)) throw new Error('Expected projected record')
		const fault = { reason: 'variant', path: ['x'], variants: 2, key: 'kind', expected: ['a', 'b'] }
		expect(row.wire.is({ ...projected, repairs: [fault] })).toBe(true)
		expect(row.wire.is({ ...projected, repairs: [{ reason: 'invented', path: [] }] })).toBe(false)
	})
})

describe('readbackResultContract', () => {
	it('implies isReadbackResult across 100 generated admissions and rejects extra members', () => {
		const compiled = createContract(readbackResultShape)
		const outcomes = Array.from({ length: 100 }, (_, seed) => {
			const value = readbackResultContract.generate(seededRandom(seed))
			return {
				seed,
				contractAdmitted: readbackResultContract.is(value),
				shapeAdmitted: compiled.is(value),
				guarded: isReadbackResult(value),
			}
		})
		expect(
			outcomes.filter((entry) => !entry.contractAdmitted || !entry.shapeAdmitted || !entry.guarded),
		).toEqual([])
		const base = {
			passed: true,
			polarity: 'matched',
			values: { missing: [], swaps: [], unexpected: [] },
			labels: [],
		}
		expect(readbackResultContract.is({ ...base, extra: true })).toBe(false)
		expect(isReadbackResult({ ...base, extra: true })).toBe(false)
	})

	it('admits live scanAccountNarration outputs across JSON round trip', () => {
		const definition = buildRuleChain(2)
		const result = createLogicalReasoner().reason({ seed: true }, definition)
		const text = renderAccount(createNarrator().narrate(definition, result))
		const verified = scanAccountNarration(text, definition, result)
		const roundTripped: unknown = JSON.parse(JSON.stringify(verified))
		expect(readbackResultContract.audit(roundTripped)).toEqual([])
		expect(isReadbackResult(roundTripped)).toBe(true)
	})
})

describe('Wave 3C contracts, shapes, and scanRecipeShape validation', () => {
	it('maintains wire.is implies guard across 100 generated seeds for closed Wave 3C wire shapes and validates relational cross-field guards', () => {
		const pairs = [
			{ name: 'entityMeasureShape', shape: entityMeasureShape, guard: isEntityMeasure },
			{ name: 'entityValueShape', shape: entityValueShape, guard: isEntityValue },
			{ name: 'entityRuleShape', shape: entityRuleShape, guard: isEntityRule },
		] as const
		for (const pair of pairs) {
			const contract = createContract(pair.shape)
			const misses = Array.from({ length: 100 }, (_, seed) => {
				const value = contract.generate(seededRandom(seed))
				return { seed, admitted: contract.is(value), guarded: pair.guard(value) }
			}).filter((entry) => !entry.admitted || !entry.guarded)
			expect({ name: pair.name, misses }).toEqual({ name: pair.name, misses: [] })
		}

		const spanContract = createContract(textSpanShape)
		expect(spanContract.is({ start: 2, end: 5 }) && isTextSpan({ start: 2, end: 5 })).toBe(true)
		expect(isTextSpan({ start: 5, end: 2 })).toBe(false)

		const boundContract = createContract(quantityBoundShape)
		expect(
			boundContract.is({ relation: 'between', minimum: 5, maximum: 20 }) &&
				isQuantityBound({ relation: 'between', minimum: 5, maximum: 20 }),
		).toBe(true)
		expect(isQuantityBound({ relation: 'between', minimum: 20, maximum: 5 })).toBe(false)

		const standingContract = createContract(fieldStandingShape)
		const validStanding = {
			field: 'age',
			status: 'missing',
			required: true,
			partitions: 4,
			gain: 2,
		} as const
		expect(standingContract.is(validStanding) && isFieldStanding(validStanding)).toBe(true)
		expect(isFieldStanding({ ...validStanding, gain: 5 })).toBe(false)

		const readNumberContract = createContract(readNumberShape)
		const relationalReadNumbers = [
			...scanNumbers('$75k at 6%'),
			...scanNumbers('about 40 hours'),
			...scanNumbers('twelve fifty'),
			...scanNumbers('in 2019'),
			{
				raw: 'between 10 and 20',
				start: 0,
				end: 17,
				value: 10,
				bound: { relation: 'between', minimum: 10, maximum: 20 } as const,
				sentence: 0,
				segment: 0,
			},
			{
				raw: '42',
				start: 0,
				end: 2,
				value: 42,
				money: true,
				percent: false,
				scaled: false,
				word: false,
				hedged: false,
				suspect: false,
				changed: false,
				composite: false,
				loose: false,
				magnitude: false,
				weak: false,
				tail: false,
				yearish: false,
				phone: false,
				reference: 'acct',
				unit: 'usd',
				dimension: 'currency' as const,
				bound: { relation: 'from', minimum: 10 } as const,
				sentence: 0,
				segment: 0,
			},
		]
		for (const candidate of relationalReadNumbers) {
			const projected = projectValue(candidate)
			expect(isReadNumber(candidate)).toBe(true)
			expect(readNumberContract.is(projected)).toBe(true)
			expect(!isReadNumber(projected) || readNumberContract.is(projected)).toBe(true)
		}
		expect(isReadNumber({ raw: '25', start: 5, end: 2, sentence: 0, segment: 0 })).toBe(false)
		expect(
			isReadNumber({
				raw: '10',
				start: 0,
				end: 2,
				bound: { relation: 'between', minimum: 20, maximum: 5 },
				sentence: 0,
				segment: 0,
			}),
		).toBe(false)
		expect(readNumberContract.is({ raw: '25', start: -1, end: 2, sentence: 0, segment: 0 })).toBe(
			false,
		)
		expect(readNumberContract.is({ raw: '25', start: 0, end: 2, sentence: 1.5, segment: 0 })).toBe(
			false,
		)
	})

	it('rejects blank or duplicate measure.parts, values, and off-shape entry values in scanRecipeShape', () => {
		const baseDef = createLogicalDefinition('r', 'Recipe', [])
		expect(
			scanRecipeShape(
				buildInterpretRecipe({
					mappings: [
						{
							entity: 'people',
							aliases: [],
							field: 'people',
							measure: { dimension: 'count', unit: 'each', parts: ['  ', 'child', 'CHILD'] },
						},
					],
					computations: [],
					definition: baseDef,
					shape: objectShape({ people: numberShape() }),
				}),
			).length,
		).toBeGreaterThanOrEqual(2)

		expect(
			scanRecipeShape(
				buildInterpretRecipe({
					mappings: [
						{
							entity: 'tier',
							aliases: [],
							field: 'tier',
							values: [
								{ value: 'gold', aliases: ['gold', 'prime'] },
								{ value: 'gold', aliases: ['PRIME', '   '] },
							],
						},
					],
					computations: [],
					definition: baseDef,
					shape: objectShape({ tier: stringShape() }),
				}),
			).length,
		).toBeGreaterThanOrEqual(2)

		expect(
			scanRecipeShape(
				buildInterpretRecipe({
					mappings: [
						{
							entity: 'ok',
							aliases: [],
							field: 'ok',
							values: [{ value: 'not-a-boolean', aliases: ['yes'] }],
						},
					],
					computations: [],
					definition: baseDef,
					shape: objectShape({ ok: booleanShape() }),
				}),
			).length,
		).toBe(1)

		expect(
			scanRecipeShape(
				buildInterpretRecipe({
					mappings: [
						{
							entity: 'tags',
							aliases: [],
							field: 'tags',
							values: [{ value: 'vip', aliases: ['vip'] }],
						},
						{
							entity: 'notes',
							aliases: [],
							field: 'notes',
							values: [{ value: 'urgent', aliases: ['urgent'] }],
						},
					],
					computations: [],
					definition: baseDef,
					shape: objectShape({
						tags: arrayShape(stringShape()),
						notes: optionalShape(arrayShape(stringShape())),
					}),
				}),
			),
		).toEqual([])

		expect(
			scanRecipeShape(
				buildInterpretRecipe({
					mappings: [
						{
							entity: 'tier',
							aliases: [],
							field: 'tier',
							values: [
								{ value: 'gold', aliases: ['gold  plus'] },
								{ value: 'silver', aliases: ['gold plus'] },
							],
						},
					],
					computations: [],
					definition: baseDef,
					shape: objectShape({ tier: stringShape() }),
				}),
			).length,
		).toBe(1)

		expect(
			scanRecipeShape(
				buildInterpretRecipe({
					mappings: [
						{
							entity: 'people',
							aliases: [],
							field: 'people',
							measure: { dimension: 'count', unit: 'each', parts: ['adult  guest', 'adult guest'] },
						},
					],
					computations: [],
					definition: baseDef,
					shape: objectShape({ people: numberShape() }),
				}),
			).length,
		).toBe(1)
	})

	it('admits DocumentDeclaration arrays and interrupted Interpretation wire round-trips', () => {
		const declaration = {
			form: 'stacked' as const,
			label: 'gross weight',
			value: 120,
			unit: 'kg',
			dimension: 'mass' as const,
			interrupted: true,
			span: { start: 0, end: 18 },
			key: { start: 0, end: 12 },
			reading: {
				raw: '120 kg',
				start: 13,
				end: 18,
				value: 120,
				unit: 'kg',
				dimension: 'mass' as const,
				sentence: 0,
				segment: 0,
			},
		}
		expect(documentDeclarationContract.is(declaration)).toBe(true)
		expect(documentDeclarationsContract.is([declaration])).toBe(true)
		expect(documentDeclarationContract.is({ ...declaration, form: 'other' })).toBe(false)

		const interpret = buildCorpusInterpret()
		try {
			const base = projectInterpretation(interpret.interpret('age is 25'))
			if (!isRecord(base)) {
				throw new Error('Expected Interpretation projection record.')
			}
			expect(interpretationContract.is({ ...base, interrupted: true })).toBe(true)
			expect(interpretationContract.is({ ...base, interrupted: 'yes' })).toBe(false)
			expect(
				interpretationContract.is({ ...base, document: { structure: 'document', children: [] } }),
			).toBe(true)
			expect(
				interpretationContract.is({ ...base, document: { structure: 'other', children: [] } }),
			).toBe(false)
		} finally {
			interpret.destroy()
		}
	})
})
