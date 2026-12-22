import type { WorkflowDefinition } from '@orkestrel/workflow'
import { createContract, GUARD_DEPTH_LIMIT, isRecord } from '@orkestrel/contract'
import { createProgram } from '@orkestrel/program'
import { createRater } from '@orkestrel/rater'
import {
	createAtom,
	createConstant,
	createDeduction,
	createDeductiveDefinition,
	createEquation,
	createFact,
	createFactorGroup,
	createFieldFactor,
	createLogicalDefinition,
	createOperation,
	createQuantitativeDefinition,
	createRule,
	createSymbolicDefinition,
	createVariable,
} from '@orkestrel/reason'
import {
	buildAccountLine,
	createInterpret,
	createInterpretContext,
	createInterpretLedger,
	interpretationContract,
	projectInterpretation,
	isInterpretContextSnapshot,
	isInterpretLedgerSnapshot,
	isRecordSnapshot,
	isAccount,
	isAccountCheck,
	isAccountLine,
	isAccountResult,
	isAccountSource,
	isAccountClaim,
	isAmendment,
	isEntityInput,
	isGlossaryGap,
	isNarrator,
	isReadbackBracket,
	isReadbackRole,
	isReadbackScope,
	isTextEdit,
	createNarrator,
	isAmbiguity,
	isBoundRelation,
	isComputedField,
	isDeclarationForm,
	isDeclarationScanOptions,
	isDocumentDeclaration,
	isInterpretLayoutOptions,
	isEntity,
	isEntityMeasure,
	isEntityRule,
	isEntityValue,
	isFamilyDerivation,
	isFamilyFinding,
	isFamilyLine,
	isFamilyLineResult,
	isFamilyNotice,
	isFamilySlot,
	isFamilyProgram,
	isFamilyProgramResult,
	isFamilyQualification,
	isFamilyQualificationResult,
	isFamilyRating,
	isFamilyRatingResult,
	isFamilyRuling,
	isFamilyWorksheet,
	isFamilyWorksheetFactor,
	isFamilyWorksheetGroup,
	isFamilyPhase,
	isFamilyPhaseSnapshot,
	isFamilyTask,
	isFamilyTaskFailure,
	isFamilyTaskResult,
	isFamilyTaskSnapshot,
	isFamilyWorkflow,
	isFamilyWorkflowFault,
	isFamilyWorkflowResult,
	isFamilyWorkflowSnapshot,
	isFieldRecord,
	isFieldStanding,
	isFieldStatus,
	isFrameName,
	isFramePool,
	isGlossary,
	isNarratorRegister,
	isNumberRefusal,
	isProseKey,
	isProseLayout,
	isProseOptions,
	isQuantityBound,
	isQuantityDimension,
	isReadbackResult,
	isReadbackScalar,
	isReadNumber,
	isIntent,
	isInterpretation,
	isLexiconInput,
	isProvenance,
	isRuleSense,
	isStageFailure,
	isStageRecord,
	isNumberScanOptions,
	isRecipe,
	isTextSpan,
	NARRATOR_REGISTERS,
	REGISTER_VARIANTS,
	entityShape,
	provenanceShape,
} from '@src/core'
import { createHostileValues, createRecorder, requireValue } from '@orkestrel/test'
import { createInMemoryWorkflowStorage, createWorkflowRunner } from '@orkestrel/workflow'
import { describe, expect, it, onTestFinished } from 'vitest'
import {
	buildFamilyProgram,
	buildInsuranceRecipe,
	buildInterpretation,
	buildInterpretRecipe,
	buildProposedEntity,
	createCorpusExtractor,
	FAMILY_BASE,
	FAMILY_PARTS,
	TRICKY_KEYS,
	REFUSAL_RECORDS,
} from '../../setup.js'

describe('proposed provenance boundary', () => {
	it.each([
		['proposed', true],
		['unknown', false],
	])('reads category %s consistently', (category, accepted) => {
		const provenance = { category }
		const entity = { name: 'value', value: 42, provenance, confidence: 1 }
		expect(isProvenance(provenance)).toBe(accepted)
		expect(createContract(provenanceShape).is(provenance)).toBe(accepted)
		expect(isEntity(entity)).toBe(accepted)
		expect(createContract(entityShape).is(entity)).toBe(accepted)
	})
})

describe('the words boundary', () => {
	it('`isFrameName` accepts a frame id and nothing inherited', () => {
		expect(isFrameName('rule.settled')).toBe(true)
		expect(isFrameName('result.quantitative')).toBe(false)
		expect(isFrameName(5)).toBe(false)
		for (const key of TRICKY_KEYS) expect(isFrameName(key)).toBe(false)
	})

	it('accepts valid lexicon and glossary values via `isLexiconInput` and `isGlossary`', () => {
		expect(isLexiconInput({})).toBe(true)
		expect(isLexiconInput({ rules: { met: 'applies' } })).toBe(true)
		expect(isLexiconInput({ rules: { meet: 'applies' } })).toBe(false)
		expect(isGlossary({ labels: {} })).toBe(true)
		expect(isGlossary({ labels: { cost: 'Cost' }, units: { cost: 'acre' } })).toBe(true)
		expect(isGlossary({})).toBe(false)
		expect(isGlossary({ labels: {}, names: {} })).toBe(false)
	})

	it('answers any value via `isLexiconInput` and `isGlossary`', () => {
		for (const value of [null, undefined, 5, 'words', [], ...createHostileValues()]) {
			expect(isGlossary(value)).toBe(false)
			expect(typeof isLexiconInput(value)).toBe('boolean')
		}
		expect(
			isGlossary({
				get labels(): never {
					throw new Error('hostile labels getter')
				},
			}),
		).toBe(false)
	})
})

describe('the account boundary', () => {
	const line = buildAccountLine({
		role: 'reason',
		state: 'unmet',
		decisive: true,
		text: 'Age is 16',
		source: {
			rule: 'adult',
			check: { field: ['person', 'age'], operator: 'from', value: 18 },
			result: {
				check: { field: ['person', 'age'], operator: 'from', value: 18 },
				state: 'unmet',
				actual: 16,
			},
		},
		gaps: [{ word: 'label', field: ['person', 'age'] }],
		lines: [buildAccountLine({ role: 'step', text: 'Adult' })],
	})

	it('accepts open records and real class instances, at every level', () => {
		expect(isAccountLine(line)).toBe(true)
		expect(isAccountLine(Object.create(line))).toBe(true)
		expect(isAccountLine({ ...line, foreign: true, lines: [{ ...line, foreign: 1 }] })).toBe(true)
		expect(isAccount({ id: 'a', name: 'A', lines: [], foreign: true })).toBe(true)
		expect(isAccount({ id: 'a', name: 'A', success: false, lines: [line, line] })).toBe(true)
		expect(isAccountSource({})).toBe(true)
		expect(isGlossaryGap({ word: 'name', part: 'rule', id: 'adult', foreign: 1 })).toBe(true)
	})

	it.each([
		['role', 'title'],
		['role', undefined],
		['state', 'open'],
		['decisive', 'yes'],
		['text', 5],
		['summary', undefined],
		['source', []],
		['source', null],
		['gaps', [{ word: 'label', field: [5] }]],
		['gaps', {}],
		['lines', {}],
		['lines', [5]],
		['lines', [[]]],
	])('refuses a line whose %s is %j, where it stands and nested', (key, value) => {
		const changed = { ...line, [key]: value }
		expect(isAccountLine(changed)).toBe(false)
		expect(isAccountLine({ ...line, lines: [changed] })).toBe(false)
		expect(isAccount({ id: 'a', name: 'A', lines: [line, changed] })).toBe(false)
	})

	it.each([
		'rule',
		'group',
		'factor',
		'equation',
		'deduction',
		'fact',
		'finding',
		'scope',
		'line',
		'pass',
		'phase',
		'task',
	])('reads a source’s %s as an id', (key) => {
		expect(isAccountSource({ [key]: 'a' })).toBe(true)
		expect(isAccountSource({ [key]: 5 })).toBe(false)
	})

	it('reads a source’s status, attempts, failure, and failed write', () => {
		const failure = { origin: 'handler', message: 'upload refused' }
		const durability = { checkpoint: 'attempt', message: 'disk full', task: 'compile', attempt: 1 }
		expect(
			[
				{ status: 'failed', attempts: 2, failure, durability },
				{ durability: { checkpoint: 'final', message: 'disk full' } },
				{ status: 5 },
				{ attempts: '2' },
				{ failure: { origin: 'handler' } },
				{ failure: { origin: 5, message: 'upload refused' } },
				{ durability: { checkpoint: 'final' } },
				{ durability: { ...durability, attempt: '1' } },
				{ durability: { ...durability, task: 5 } },
			].map((source) => isAccountSource(source)),
		).toEqual([true, true, false, false, false, false, false, false, false])
	})

	it('reads a source’s check, result, fault, and refusal, and leaves what they compared unread', () => {
		const check = { field: 'n', operator: 'like' }
		expect(isAccountSource({ check })).toBe(true)
		expect(isAccountSource({ check: { ...check, value: 1n } })).toBe(true)
		expect(isAccountSource({ check: { field: 'n', operator: 5 } })).toBe(false)
		expect(isAccountSource({ check: { operator: 'equals' } })).toBe(false)
		expect(isAccountSource({ result: { check, state: 'met' } })).toBe(true)
		expect(isAccountSource({ result: { check, state: 'met', actual: 1n } })).toBe(true)
		expect(isAccountSource({ result: { check, state: 'open' } })).toBe(false)
		expect(isAccountSource({ result: { check: { field: 'n' }, state: 'met' } })).toBe(false)
		expect(isAccountSource({ result: { field: 'n', state: 'met' } })).toBe(false)
		expect(isAccountSource({ refusal: { cause: 'source', field: 'n', actual: 1n } })).toBe(true)
		expect(isAccountSource({ refusal: { cause: 'tired' } })).toBe(false)
		expect(isAccountSource({ refusal: { cause: 'depth', depth: '10' } })).toBe(false)
		expect(isAccountSource({ fault: { reason: 'extra', path: ['n'] } })).toBe(true)
		expect(isAccountSource({ fault: { reason: 'invented', path: ['n'] } })).toBe(false)
	})

	it('refuses an account that misses a member, and a cycle, and answers any value', () => {
		expect(isAccount({ id: 'a', name: 'A' })).toBe(false)
		expect(isAccount({ id: 'a', lines: [] })).toBe(false)
		expect(isAccount({ name: 'A', lines: [] })).toBe(false)
		expect(isAccount({ id: 'a', name: 'A', success: 'yes', lines: [] })).toBe(false)
		const cycle: { lines: unknown[] } = { ...line, lines: [] }
		cycle.lines.push(cycle, cycle)
		expect(isAccountLine(cycle)).toBe(false)
		expect(isAccount({ id: 'a', name: 'A', lines: [cycle] })).toBe(false)
		for (const value of [null, undefined, 5, 'words', [], ...createHostileValues()]) {
			expect(isAccount(value)).toBe(false)
			expect(isAccountLine(value)).toBe(false)
			expect(isGlossaryGap(value)).toBe(false)
			expect(isAccountLine({ ...line, source: value })).toBe(isAccountSource(value))
		}
		for (const value of [null, undefined, 5, {}, [null], [[]]]) {
			expect(isAccount({ id: 'a', name: 'A', lines: value })).toBe(false)
		}
		expect(
			isAccountLine({
				...line,
				get lines(): never {
					throw new Error('hostile lines getter')
				},
			}),
		).toBe(false)
	})
})

describe('the amendment boundary', () => {
	it('accepts an exact record of JSON values, and refuses every other', () => {
		expect(isEntityInput({ name: 'age', value: 25 })).toBe(true)
		expect(isEntityInput({ name: 'age', value: null })).toBe(true)
		expect(isAmendment({})).toBe(true)
		expect(isAmendment({ entities: [{ name: 'age', value: [1] }], removed: ['term'] })).toBe(true)
		for (const value of [undefined, Number.NaN, 1n, new Date(0), Math.max]) {
			expect(isEntityInput({ name: 'age', value })).toBe(false)
			expect(isAmendment({ entities: [{ name: 'age', value }] })).toBe(false)
		}
		expect(isEntityInput({ name: 'age' })).toBe(false)
		expect(isEntityInput({ name: 5, value: 1 })).toBe(false)
		expect(isEntityInput(buildProposedEntity('age', 25))).toBe(false)
		expect(isAmendment({ entities: {} })).toBe(false)
		expect(isAmendment({ removed: [5] })).toBe(false)
		expect(isAmendment({ remove: ['age'] })).toBe(false)
		for (const value of [null, undefined, 5, 'words', []]) expect(isAmendment(value)).toBe(false)
	})
})

// The family guards check what an account reads and admit the rest, over the parts of the invented
// workshop's program, and over every part of a result as its package documents it.
describe('the family boundary', () => {
	const definition = buildFamilyProgram()
	const rating = requireValue(definition.rating)
	const { result, rating: costly, line, group, factor, finding, slot } = FAMILY_PARTS

	// Each guard, a real value it admits, and for each member it reads a value it refuses there.
	const boundary: ReadonlyArray<{
		readonly name: string
		readonly guard: (value: unknown) => boolean
		readonly value: object
		readonly required: readonly string[]
		readonly refused: Readonly<Record<string, unknown>>
	}> = [
		{
			name: 'isFamilySlot',
			guard: isFamilySlot,
			value: slot,
			required: ['field'],
			refused: { field: 5 },
		},
		{
			name: 'isFamilyFinding',
			guard: isFamilyFinding,
			value: finding,
			required: ['id', 'effect', 'state', 'checks'],
			refused: {
				id: 5,
				effect: 5,
				state: 'open',
				pass: 5,
				rule: 5,
				scope: 5,
				message: 5,
				checks: [{ state: 'met' }],
			},
		},
		{
			name: 'isFamilyRuling',
			guard: isFamilyRuling,
			value: requireValue(definition.qualification.rulings?.[2]),
			required: ['id', 'pass', 'rule', 'effect'],
			refused: { id: 5, pass: 5, rule: 5, effect: 5, scope: 5, message: 5 },
		},
		{
			name: 'isFamilyQualification',
			guard: isFamilyQualification,
			value: definition.qualification,
			required: ['id', 'name', 'passes'],
			refused: {
				id: 5,
				name: 5,
				description: 5,
				passes: [{ reasoning: 'symbolic' }],
				rulings: [{ id: 'r' }],
			},
		},
		{
			name: 'isFamilyDerivation',
			guard: isFamilyDerivation,
			value: requireValue(result.qualification.derivations[0]),
			required: ['id', 'value', 'success', 'refusals', 'faults'],
			refused: {
				id: 5,
				value: '5',
				success: 'yes',
				refusals: [{ cause: 'tired' }],
				faults: [{ reason: 'other' }],
			},
		},
		{
			name: 'isFamilyQualificationResult',
			guard: isFamilyQualificationResult,
			value: result.qualification,
			required: [
				'id',
				'name',
				'eligibility',
				'scopes',
				'findings',
				'derivations',
				'success',
				'refusals',
				'faults',
			],
			refused: {
				id: 5,
				name: 5,
				eligibility: 5,
				scopes: { rent: 5 },
				findings: [{ id: 'f' }],
				derivations: [{ id: 'd' }],
				success: 'yes',
				refusals: [{ cause: 'tired' }],
				faults: [{ reason: 'other' }],
			},
		},
		{
			name: 'isFamilyLine',
			guard: isFamilyLine,
			value: requireValue(rating.lines[0]),
			required: ['id', 'name', 'rate'],
			refused: { id: 5, name: 5, description: 5, rate: { reasoning: 'logical' } },
		},
		{
			name: 'isFamilyRating',
			guard: isFamilyRating,
			value: rating,
			required: ['id', 'name', 'lines'],
			refused: { id: 5, name: 5, description: 5, lines: [{ id: 'l' }] },
		},
		{
			name: 'isFamilyWorksheetFactor',
			guard: isFamilyWorksheetFactor,
			value: factor,
			required: ['id', 'applied', 'fallback', 'checks'],
			refused: {
				id: 5,
				applied: 'yes',
				value: '5',
				raw: '5',
				fallback: 'no',
				checks: [{ state: 'met' }],
			},
		},
		{
			name: 'isFamilyWorksheetGroup',
			guard: isFamilyWorksheetGroup,
			value: group,
			required: ['id', 'applied', 'factors'],
			refused: { id: 5, applied: 'yes', value: '5', factors: [{ id: 'f' }] },
		},
		{
			name: 'isFamilyWorksheet',
			guard: isFamilyWorksheet,
			value: line.worksheet,
			required: ['value', 'groups', 'success', 'refusals', 'faults'],
			refused: {
				value: '5',
				groups: [{ id: 'g' }],
				success: 'yes',
				refusals: [{ cause: 'tired' }],
				faults: [{ reason: 'other' }],
			},
		},
		{
			name: 'isFamilyLineResult',
			guard: isFamilyLineResult,
			value: line,
			required: ['id', 'name', 'worksheet'],
			refused: { id: 5, name: 5, amount: '5', worksheet: {} },
		},
		{
			name: 'isFamilyRatingResult',
			guard: isFamilyRatingResult,
			value: costly,
			required: ['lines', 'success', 'refusals', 'faults'],
			refused: {
				lines: [{ id: 'l' }],
				total: '5',
				success: 'yes',
				refusals: [{ cause: 'tired' }],
				faults: [{ reason: 'other' }],
			},
		},
		{
			name: 'isFamilyNotice',
			guard: isFamilyNotice,
			value: requireValue(definition.notices?.[1]),
			required: ['id', 'message'],
			refused: { id: 5, message: 5, scope: 5 },
		},
		{
			name: 'isFamilyProgram',
			guard: isFamilyProgram,
			value: definition,
			required: ['id', 'name', 'qualification'],
			refused: {
				id: 5,
				name: 5,
				description: 5,
				qualification: {},
				rating: {},
				notices: [{ id: 'n' }],
				authority: { reasoning: 'quantitative' },
			},
		},
		{
			name: 'isFamilyProgramResult',
			guard: isFamilyProgramResult,
			value: result,
			required: [
				'id',
				'name',
				'eligibility',
				'status',
				'qualification',
				'determinations',
				'success',
				'refusals',
				'faults',
			],
			refused: {
				id: 5,
				name: 5,
				eligibility: 5,
				status: 5,
				disposition: 5,
				qualification: {},
				rating: {},
				determinations: [{ id: 'd' }],
				success: 'yes',
				refusals: [{ cause: 'tired' }],
				faults: [{ reason: 'other' }],
			},
		},
	]

	it.each(boundary)(
		'admits the real part for $name, whatever else it holds',
		({ guard, value }) => {
			expect(guard(value)).toBe(true)
			expect(guard({ ...value, extra: () => 'anything' })).toBe(true)
			expect(guard(Object.create(value))).toBe(true)
		},
	)

	it.each(boundary)('refuses each member $name reads', ({ guard, value, required, refused }) => {
		for (const [member, bad] of Object.entries(refused)) {
			expect([member, guard({ ...value, [member]: bad })]).toEqual([member, false])
		}
		for (const member of required) {
			const rest = Object.fromEntries(Object.entries(value).filter(([key]) => key !== member))
			expect([member, guard(rest)]).toEqual([member, false])
		}
		const optional = Object.keys(refused).filter((member) => !required.includes(member))
		const bare = Object.fromEntries(
			Object.entries(value).filter(([key]) => !optional.includes(key)),
		)
		expect(guard(bare)).toBe(true)
	})

	it.each(boundary)('answers any value for $name', ({ guard, value, refused }) => {
		for (const junk of [null, undefined, 5, 'words', [], ...createHostileValues()]) {
			expect(typeof guard(junk)).toBe('boolean')
		}
		for (const junk of [null, undefined, 5, 'words', []]) expect(guard(junk)).toBe(false)
		for (const member of Object.keys(refused)) {
			const hostile = Object.defineProperty({ ...value }, member, {
				enumerable: true,
				get: (): never => {
					throw new Error('hostile getter')
				},
			})
			expect(guard(hostile)).toBe(false)
		}
	})

	it('admits the parts of a real run', () => {
		const run = createProgram(definition).execute({
			...FAMILY_BASE,
			room: 'hall',
			guests: 50,
			staff: 22,
		})
		expect(isFamilyProgramResult(run)).toBe(true)
		expect(isFamilyQualificationResult(run.qualification)).toBe(true)
		expect(isFamilyRatingResult(createRater().rate(rating, { ...FAMILY_BASE, cost: 2000 }))).toBe(
			true,
		)
	})

	it('admits a JSON projection: null where a number was, and no value with no JSON form', () => {
		const derivation = requireValue(result.qualification.derivations[0])
		const projected: ReadonlyArray<readonly [(value: unknown) => boolean, unknown]> = [
			[isFamilySlot, { field: ['room'] }],
			[isFamilyFinding, { ...finding, message: [{ field: ['room'] }] }],
			[isFamilyDerivation, { ...derivation, value: null }],
			[isFamilyWorksheetFactor, { ...factor, value: null, raw: null, actual: undefined }],
			[isFamilyWorksheetGroup, { ...group, value: null }],
			[isFamilyWorksheetGroup, { ...group, value: undefined }],
			[isFamilyWorksheet, { ...line.worksheet, value: null }],
			[isFamilyLineResult, { ...line, amount: null }],
			[isFamilyRatingResult, { ...costly, total: null }],
		]
		for (const [guard, value] of projected) {
			expect(guard(value)).toBe(true)
			expect(guard(JSON.parse(JSON.stringify(value)))).toBe(true)
		}
		const unread = { check: { field: 'room', operator: 'equals' }, state: 'unread' }
		expect(isFamilyFinding({ ...finding, checks: [unread] })).toBe(true)
		expect(isFamilyProgramResult(JSON.parse(JSON.stringify(result)))).toBe(true)
	})

	it('leaves a scope record’s prototype and every key it names alone', () => {
		const { qualification } = result
		const scopes = Object.create(null, {
			['__proto__']: { value: 'eligible', enumerable: true },
			constructor: { value: 'referral', enumerable: true },
		})
		expect(isFamilyQualificationResult({ ...qualification, scopes })).toBe(true)
		expect(isFamilyQualificationResult({ ...qualification, scopes: [] })).toBe(false)
	})
})

// The workflow guards check what an account reads and admit the rest, over a real run of
// `@orkestrel/workflow` and the definition it ran.
describe('the workflow boundary', () => {
	const definition: WorkflowDefinition = {
		id: 'release',
		name: 'Release',
		description: 'Builds and ships one version.',
		bail: false,
		phases: [
			{
				id: 'build',
				name: 'Build',
				description: 'Compiles the sources.',
				concurrency: 2,
				bail: true,
				tasks: [
					{
						id: 'compile',
						name: 'Compile',
						description: 'Runs the compiler.',
						behavior: 'pass',
						retries: 1,
						timeout: 500,
					},
					{ id: 'lint', name: 'Lint', behavior: 'fail' },
				],
			},
		],
	}

	it.each<{
		readonly label: string
		readonly guard: (value: unknown) => boolean
		readonly part:
			| 'task'
			| 'phase'
			| 'workflow'
			| 'failure'
			| 'outcome'
			| 'taskSnapshot'
			| 'phaseSnapshot'
			| 'snapshot'
			| 'fault'
			| 'result'
		readonly required: readonly string[]
		readonly refused: Readonly<Record<string, unknown>>
	}>([
		{
			label: 'isFamilyTask',
			guard: isFamilyTask,
			part: 'task',
			required: ['id', 'name'],
			refused: { id: 5, name: 5, description: 5, behavior: 5, retries: '1', timeout: '500' },
		},
		{
			label: 'isFamilyPhase',
			guard: isFamilyPhase,
			part: 'phase',
			required: ['id', 'name', 'tasks'],
			refused: {
				id: 5,
				name: 5,
				description: 5,
				tasks: [{ id: 't' }],
				concurrency: '2',
				bail: 'yes',
			},
		},
		{
			label: 'isFamilyWorkflow',
			guard: isFamilyWorkflow,
			part: 'workflow',
			required: ['id', 'name', 'phases'],
			refused: { id: 5, name: 5, description: 5, phases: [{ id: 'p' }], bail: 'yes' },
		},
		{
			label: 'isFamilyTaskFailure',
			guard: isFamilyTaskFailure,
			part: 'failure',
			required: ['origin', 'message'],
			refused: { origin: 5, message: 5 },
		},
		{
			label: 'isFamilyTaskResult',
			guard: isFamilyTaskResult,
			part: 'outcome',
			required: [],
			refused: { result: { success: false, error: { origin: 'handler' } } },
		},
		{
			label: 'isFamilyTaskSnapshot',
			guard: isFamilyTaskSnapshot,
			part: 'taskSnapshot',
			required: ['id', 'name', 'status', 'attempts'],
			refused: {
				id: 5,
				name: 5,
				status: 5,
				attempts: '1',
				retries: '1',
				result: { result: { success: 'no' } },
			},
		},
		{
			label: 'isFamilyPhaseSnapshot',
			guard: isFamilyPhaseSnapshot,
			part: 'phaseSnapshot',
			required: ['id', 'name', 'status', 'bail', 'tasks'],
			refused: { id: 5, name: 5, status: 5, override: 5, bail: 'yes', tasks: [{ id: 't' }] },
		},
		{
			label: 'isFamilyWorkflowSnapshot',
			guard: isFamilyWorkflowSnapshot,
			part: 'snapshot',
			required: ['phases'],
			refused: { override: 5, phases: [{ id: 'p' }] },
		},
		{
			label: 'isFamilyWorkflowFault',
			guard: isFamilyWorkflowFault,
			part: 'fault',
			required: ['checkpoint', 'message'],
			refused: { checkpoint: 5, message: 5, task: 5, attempt: '1' },
		},
		{
			label: 'isFamilyWorkflowResult',
			guard: isFamilyWorkflowResult,
			part: 'result',
			required: ['workflow', 'status'],
			refused: {
				workflow: { snapshot: 'not a function' },
				status: 5,
				durable: 'yes',
				fault: { checkpoint: 'final' },
			},
		},
	])(
		'`$label` admits its part of a real run, whatever else it holds, and refuses each member it reads',
		async ({ guard, part, required, refused }) => {
			const inner = createInMemoryWorkflowStorage()
			const runner = createWorkflowRunner({
				storage: {
					...inner,
					journal: {
						save: (entry) =>
							entry.event === 'complete'
								? Promise.reject(new Error('disk full'))
								: inner.journal.save(entry),
						load: (run, after) => inner.journal.load(run, after),
						remove: (run) => inner.journal.remove(run),
						clear: () => inner.journal.clear(),
					},
				},
				functions: {
					pass: () => 'passed',
					fail: () => {
						throw new Error('lint refused')
					},
				},
			})
			const plain = createWorkflowRunner({
				functions: {
					pass: () => 'passed',
					fail: () => {
						throw new Error('lint refused')
					},
				},
			})
			onTestFinished(() => runner.destroy())
			onTestFinished(() => plain.destroy())
			const faulted = await runner.execute(definition)
			const result = await plain.execute(definition)
			const snapshot = result.workflow.snapshot()
			const built = requireValue(snapshot.phases.find((entry) => entry.id === 'build'))
			const failed = requireValue(built.tasks.find((task) => task.status === 'failed'))
			const outcome = requireValue(failed.result)
			const failure = requireValue(outcome.result)
			const error = requireValue(
				[failure]
					.flatMap((settled) => (settled.success ? [] : [settled.error]))
					.find((entry) => entry.origin === 'handler'),
			)
			const phase = requireValue(definition.phases.find((entry) => entry.id === 'build'))
			const parts: Readonly<Record<typeof part, object>> = {
				task: requireValue(phase.tasks.find((task) => task.id === 'compile')),
				phase,
				workflow: definition,
				failure: error,
				outcome,
				taskSnapshot: failed,
				phaseSnapshot: built,
				snapshot,
				fault: requireValue(faulted.fault),
				result: faulted,
			}
			const value = parts[part]
			expect([faulted.fault?.checkpoint, failure.success]).toEqual(['settlement', false])
			expect([guard(value), guard({ ...value, extra: () => 'anything' })]).toEqual([true, true])
			expect(guard(Object.create(value))).toBe(true)
			for (const [member, bad] of Object.entries(refused)) {
				expect([member, guard({ ...value, [member]: bad })]).toEqual([member, false])
				const hostile = Object.defineProperty({ ...value }, member, {
					enumerable: true,
					get: (): never => {
						throw new Error('hostile getter')
					},
				})
				expect([member, guard(hostile)]).toEqual([member, false])
			}
			for (const member of required) {
				const rest = Object.fromEntries(Object.entries(value).filter(([key]) => key !== member))
				expect([member, guard(rest)]).toEqual([member, false])
			}
			const optional = Object.keys(refused).filter((member) => !required.includes(member))
			const bare = Object.fromEntries(
				Object.entries(value).filter(([key]) => !optional.includes(key)),
			)
			expect(guard(bare)).toBe(true)
			for (const junk of createHostileValues()) expect(typeof guard(junk)).toBe('boolean')
			for (const junk of [null, undefined, 5, 'words', []]) expect(guard(junk)).toBe(false)
		},
	)

	it('admits a task result that holds no outcome, and a success whose value it never reads', () => {
		expect([
			isFamilyTaskResult({}),
			isFamilyTaskResult({ result: { success: true } }),
			isFamilyTaskResult({ result: { success: true, value: 1n } }),
			isFamilyTaskResult({ result: { success: 'yes', value: 1 } }),
			isFamilyTaskResult({
				result: { success: false, error: { origin: 'timeout', message: 'late' } },
			}),
		]).toEqual([true, true, true, false, true])
	})

	it('reads that the `workflow.snapshot` member of a result is a function and never calls it', async () => {
		const runner = createWorkflowRunner({ functions: { pass: () => 'passed' } })
		onTestFinished(() => runner.destroy())
		const result = await runner.execute({
			id: 'release',
			name: 'Release',
			phases: [
				{
					id: 'build',
					name: 'Build',
					tasks: [{ id: 'compile', name: 'Compile', behavior: 'pass' }],
				},
			],
		})
		const reads = createRecorder<readonly []>()
		const admitted = isFamilyWorkflowResult({
			...result,
			workflow: {
				snapshot: () => {
					reads.handler()
					return result.workflow.snapshot()
				},
			},
		})
		expect([admitted, reads.count, isFamilyWorkflowResult({ ...result, workflow: {} })]).toEqual([
			true,
			0,
			false,
		])
	})
})

describe('refusal result boundary', () => {
	it.each(REFUSAL_RECORDS)('agrees on $label', ({ record, valid }) => {
		const interpret = createInterpret()
		const result = { ...interpret.interpret('unmatched'), refusals: record }
		const projected = projectInterpretation(interpret.interpret('unmatched'))
		if (!isRecord(projected)) throw new Error('Expected a projected result record')
		expect(isInterpretation(result)).toBe(valid)
		expect(interpretationContract.is({ ...projected, refusals: record })).toBe(valid)
		interpret.destroy()
	})
})

// The interprets validators — deep TOTAL guards
// (`.claude/rules/patterns.md` § Validation and contracts): adversarial
// junk (cycles, hostile prototypes, wrong shapes) returns `false`, never
// throws. Input record guards are exact; foreign-result guards are open.

const ADVERSARIAL: readonly unknown[] = [
	null,
	undefined,
	42,
	3.14,
	true,
	false,
	'junk',
	Symbol('s'),
	10n,
	() => 1,
	new Date(),
	new Map(),
	[],
	[1, 2, 3],
]

describe('isEntityRule', () => {
	it('accepts a well-formed mapping', () => {
		expect(isEntityRule({ entity: 'age', aliases: ['years old'], field: 'age' })).toBe(true)
		expect(isEntityRule({ entity: 'age', aliases: [], field: ['nested', 'age'] })).toBe(true)
	})

	it('rejects a RegExp alias, a missing field, and an extra key', () => {
		expect(isEntityRule({ entity: 'age', aliases: [/\d+/], field: 'age' })).toBe(false)
		expect(isEntityRule({ entity: 'age', aliases: [] })).toBe(false)
		expect(isEntityRule({ entity: 'age', aliases: [], field: 'age', extra: true })).toBe(false)
		expect(isEntityRule({ entity: 'age', aliases: [], field: 'age', required: true })).toBe(false)
	})

	it('rejects adversarial junk', () => {
		for (const value of ADVERSARIAL) expect(isEntityRule(value)).toBe(false)
	})

	it('rejects every tricky-key record probe used as a mapping shape', () => {
		for (const key of TRICKY_KEYS) {
			expect(isEntityRule({ [key]: 'x', aliases: [], field: 'a' })).toBe(false)
		}
	})

	it('accepts a Object.create(null) mapping with no stray own key', () => {
		const clean: Record<string, unknown> = Object.create(null)
		clean.entity = 'age'
		clean.aliases = []
		clean.field = 'age'
		expect(isEntityRule(clean)).toBe(true)
	})

	it('rejects a recipe with an empty id, name, or domain', () => {
		expect(isRecipe(buildInterpretRecipe({ id: '' }))).toBe(false)
		expect(isRecipe(buildInterpretRecipe({ name: '' }))).toBe(false)
		expect(isRecipe(buildInterpretRecipe({ domain: '' }))).toBe(false)
	})

	it('rejects a hostile-prototype record carrying a stray OWN __proto__ key', () => {
		const hostile: Record<string, unknown> = Object.create(null)
		hostile.entity = 'age'
		hostile.aliases = []
		hostile.field = 'age'
		hostile.__proto__ = 5
		expect(Object.hasOwn(hostile, '__proto__')).toBe(true)
		expect(isEntityRule(hostile)).toBe(false)
	})
})

describe('isComputedField', () => {
	it('accepts a well-formed computed field composing a symbolic expression', () => {
		expect(
			isComputedField({
				field: 'monthly',
				expression: createOperation('divide', createVariable('deductible'), createConstant(12)),
			}),
		).toBe(true)
	})

	it('rejects a malformed expression tree and a missing field', () => {
		expect(isComputedField({ field: 'monthly', expression: { form: 'variable' } })).toBe(false)
		expect(isComputedField({ expression: createConstant(1) })).toBe(false)
	})

	it('rejects adversarial junk, including a cyclic expression', () => {
		for (const value of ADVERSARIAL) expect(isComputedField(value)).toBe(false)
		const cyclic: Record<string, unknown> = { field: 'x' }
		cyclic.expression = cyclic
		expect(isComputedField(cyclic)).toBe(false)
	})
})

describe('isRecipe', () => {
	it('accepts a well-formed recipe built by the shared fixture', () => {
		expect(isRecipe(buildInterpretRecipe())).toBe(true)
	})

	it('accepts a recipe with computations populated', () => {
		const recipe = buildInterpretRecipe({
			computations: [
				{
					field: 'monthly',
					expression: createOperation('divide', createVariable('value'), createConstant(12)),
				},
			],
		})
		expect(isRecipe(recipe)).toBe(true)
	})

	it('rejects a recipe whose definition fails isDefinition', () => {
		const bad = { ...buildInterpretRecipe(), definition: { reasoning: 'quantum' } }
		expect(isRecipe(bad)).toBe(false)
	})

	it('rejects a recipe whose shape is no contract shape, and one with no shape', () => {
		expect(isRecipe({ ...buildInterpretRecipe(), shape: { category: 'quantum' } })).toBe(false)
		const { shape, ...shapeless } = buildInterpretRecipe()
		expect(shape.category).toBe('object')
		expect(isRecipe(shapeless)).toBe(false)
	})

	it('rejects a recipe still carrying defaults', () => {
		expect(isRecipe({ ...buildInterpretRecipe(), defaults: [] })).toBe(false)
	})

	it('rejects a recipe missing most fields, and one with an extra key', () => {
		expect(isRecipe({ id: 't1' })).toBe(false)
		const extra = { ...buildInterpretRecipe(), extra: true }
		expect(isRecipe(extra)).toBe(false)
	})

	it('rejects adversarial junk, including a cyclic recipe', () => {
		for (const value of ADVERSARIAL) expect(isRecipe(value)).toBe(false)
		const cyclic: Record<string, unknown> = { id: 't1' }
		cyclic.self = cyclic
		expect(isRecipe(cyclic)).toBe(false)
	})

	it('round-trips against a definition built with reasons factories', () => {
		const definition = createQuantitativeDefinition('t2', 'Two', [
			createFactorGroup('g', 'sum', [createFieldFactor('v', 'value')]),
		])
		const recipe = buildInterpretRecipe({ id: 't2', name: 'Two', definition })
		expect(isRecipe(recipe)).toBe(true)
	})

	it('rejects a recipe with an empty id, name, or domain', () => {
		expect(isRecipe(buildInterpretRecipe({ id: '' }))).toBe(false)
		expect(isRecipe(buildInterpretRecipe({ name: '' }))).toBe(false)
		expect(isRecipe(buildInterpretRecipe({ domain: '' }))).toBe(false)
	})

	it('rejects a hostile-prototype record carrying a stray OWN __proto__ key', () => {
		const base = buildInterpretRecipe()
		const hostile: Record<string, unknown> = Object.create(null)
		hostile.id = base.id
		hostile.name = base.name
		hostile.domain = base.domain
		hostile.intents = base.intents
		hostile.mappings = base.mappings
		hostile.computations = base.computations
		hostile.definition = base.definition
		hostile.shape = base.shape
		hostile.__proto__ = { polluted: true }
		expect(Object.hasOwn(hostile, '__proto__')).toBe(true)
		expect(isRecipe(hostile)).toBe(false)
	})
})

describe('isProvenance', () => {
	it('accepts open records and real class instances', () => {
		expect(isProvenance({ category: 'extracted', detail: 'alias', extra: true })).toBe(true)
		expect(
			isProvenance(
				Object.assign(
					new (class {
						get metadata(): boolean {
							return true
						}
					})(),
					{
						category: 'computed',
						detail: 'formula',
						extra: true,
					},
				),
			),
		).toBe(true)
	})

	it('checks category and the optional detail member', () => {
		expect(isProvenance({ category: 'subject' })).toBe(true)
		expect(isProvenance({ category: 'subject', detail: undefined })).toBe(true)
		expect(isProvenance({ category: 'external' })).toBe(false)
		expect(isProvenance({ category: 'subject', detail: 1 })).toBe(false)
	})

	it('refuses arrays', () => {
		expect(isProvenance([])).toBe(false)
	})
})

describe('isIntent', () => {
	it('accepts open records, real class instances, and every number', () => {
		expect(
			isIntent({ action: 'calculate', domain: 'arithmetic', confidence: Number.NaN, extra: true }),
		).toBe(true)
		expect(
			isIntent(
				Object.assign(
					new (class {
						get metadata(): boolean {
							return true
						}
					})(),
					{
						action: 'calculate',
						domain: 'arithmetic',
						confidence: Number.POSITIVE_INFINITY,
					},
				),
			),
		).toBe(true)
	})

	it('accepts an unclassified intent carrying neither axis', () => {
		expect(isIntent({ confidence: 0 })).toBe(true)
		expect(isIntent({ action: 'calculate', confidence: 0.5 })).toBe(true)
		expect(isIntent({ domain: 'arithmetic', confidence: 0.5 })).toBe(true)
	})

	it('rejects each wrongly typed member and arrays', () => {
		expect(isIntent({ action: 1, domain: 'arithmetic', confidence: 1 })).toBe(false)
		expect(isIntent({ action: 'calculate', domain: 1, confidence: 1 })).toBe(false)
		expect(isIntent({ action: 'calculate', domain: 'arithmetic', confidence: 'high' })).toBe(false)
		expect(isIntent({})).toBe(false)
		expect(isIntent([])).toBe(false)
	})
})

describe('isEntity', () => {
	it('accepts open records, real class instances, and does not inspect unknown value', () => {
		expect(
			isEntity({
				name: 'value',
				provenance: { category: 'extracted' },
				confidence: 1,
				extra: true,
			}),
		).toBe(true)
		expect(
			isEntity(
				Object.assign(
					new (class {
						get metadata(): boolean {
							return true
						}
					})(),
					{
						name: 'value',
						value: new Proxy({}, {}),
						provenance: { category: 'default' },
						confidence: Number.NaN,
					},
				),
			),
		).toBe(true)
	})

	it('rejects each checked member and arrays', () => {
		expect(isEntity({ name: 1, provenance: { category: 'extracted' }, confidence: 1 })).toBe(false)
		expect(isEntity({ name: 'value', provenance: { category: 'external' }, confidence: 1 })).toBe(
			false,
		)
		expect(
			isEntity({ name: 'value', provenance: { category: 'extracted' }, confidence: 'high' }),
		).toBe(false)
		expect(isEntity([])).toBe(false)
	})
})

describe('isFieldRecord', () => {
	it('accepts open records, real class instances, field paths, and unchecked value', () => {
		expect(
			isFieldRecord({
				field: ['nested', 'value'],
				provenance: { category: 'computed' },
				confidence: 1,
				extra: true,
			}),
		).toBe(true)
		expect(
			isFieldRecord(
				Object.assign(
					new (class {
						get metadata(): boolean {
							return true
						}
					})(),
					{
						field: 'value',
						entity: 'amount',
						value: Symbol('opaque'),
						provenance: { category: 'extracted' },
						confidence: Number.NEGATIVE_INFINITY,
					},
				),
			),
		).toBe(true)
	})

	it('checks field, provenance, confidence, and optional entity', () => {
		const mapping = { field: 'value', provenance: { category: 'extracted' }, confidence: 1 }
		expect(isFieldRecord(mapping)).toBe(true)
		expect(isFieldRecord({ ...mapping, entity: undefined })).toBe(true)
		expect(isFieldRecord({ ...mapping, field: [1] })).toBe(false)
		expect(isFieldRecord({ ...mapping, provenance: { category: 'external' } })).toBe(false)
		expect(isFieldRecord({ ...mapping, confidence: 'high' })).toBe(false)
		expect(isFieldRecord({ ...mapping, entity: 1 })).toBe(false)
		expect(isFieldRecord([])).toBe(false)
	})
})

describe('isAmbiguity', () => {
	it('accepts open records and real class instances', () => {
		const ambiguity = {
			field: 'value',
			question: 'Which value?',
			candidates: ['one', 'two'],
			required: true,
		}
		expect(isAmbiguity({ ...ambiguity, extra: true })).toBe(true)
		expect(
			isAmbiguity(
				Object.assign(
					new (class {
						get metadata(): boolean {
							return true
						}
					})(),
					ambiguity,
				),
			),
		).toBe(true)
	})

	it('rejects each wrongly typed member and arrays', () => {
		const ambiguity = {
			field: 'value',
			question: 'Which value?',
			candidates: ['one'],
			required: true,
		}
		expect(isAmbiguity({ ...ambiguity, field: [1] })).toBe(false)
		expect(isAmbiguity({ ...ambiguity, question: 1 })).toBe(false)
		expect(isAmbiguity({ ...ambiguity, candidates: [1] })).toBe(false)
		expect(isAmbiguity({ ...ambiguity, required: 'yes' })).toBe(false)
		expect(isAmbiguity([])).toBe(false)
	})
})

describe('isStageRecord', () => {
	it('accepts open records, real class instances, and does not inspect unknown snapshots', () => {
		expect(isStageRecord({ stage: 'extract', failed: false, extra: true })).toBe(true)
		expect(
			isStageRecord(
				Object.assign(
					new (class {
						get metadata(): boolean {
							return true
						}
					})(),
					{
						stage: 'generate',
						input: Symbol('input'),
						output: new Proxy({}, {}),
						failed: true,
						error: 'failed',
					},
				),
			),
		).toBe(true)
	})

	it('checks stage, failed, and optional error', () => {
		const record = { stage: 'normalize', failed: false }
		expect(isStageRecord(record)).toBe(true)
		expect(isStageRecord({ ...record, error: undefined })).toBe(true)
		expect(isStageRecord({ ...record, stage: 'publish' })).toBe(false)
		expect(isStageRecord({ ...record, failed: 'no' })).toBe(false)
		expect(isStageRecord({ ...record, error: 1 })).toBe(false)
		expect(isStageRecord([])).toBe(false)
	})
})

describe('isStageFailure', () => {
	it('accepts open records and real class instances', () => {
		const failure = { stage: 'format', code: 'FORMAT_FAILED', message: 'format failed' }
		expect(isStageFailure({ ...failure, extra: true })).toBe(true)
		expect(
			isStageFailure(
				Object.assign(
					new (class {
						get metadata(): boolean {
							return true
						}
					})(),
					failure,
				),
			),
		).toBe(true)
	})

	it('rejects each wrongly typed or out-of-domain member and arrays', () => {
		const failure = { stage: 'format', code: 'FORMAT_FAILED', message: 'format failed' }
		expect(isStageFailure({ ...failure, stage: 'publish' })).toBe(false)
		expect(isStageFailure({ ...failure, code: 'UNKNOWN' })).toBe(false)
		expect(isStageFailure({ ...failure, message: 1 })).toBe(false)
		expect(isStageFailure([])).toBe(false)
	})
})

describe('isInterpretation', () => {
	it('accepts every checked member, extra members, and shallow open subject/definition objects', () => {
		const interpretation = {
			text: 'calculate arithmetic 42',
			normalized: 'calculate arithmetic 42',
			intent: { action: 'calculate', domain: 'arithmetic', confidence: 1 },
			entities: [
				{
					name: 'value',
					value: 42,
					provenance: { category: 'extracted' },
					confidence: 1,
				},
			],
			subject: {},
			definition: {},
			mappings: [
				{
					field: 'value',
					entity: 'value',
					value: 42,
					provenance: { category: 'extracted' },
					confidence: 1,
				},
			],
			ambiguities: [],
			repairs: [],
			defaulted: [],
			prompt: 'Calculate Arithmetic',
			stages: [{ stage: 'normalize', input: 'raw', output: 'normalized', failed: false }],
			failures: [],
			confidence: Number.NaN,
			digest: 'abc123',
			extra: true,
		}
		expect(isInterpretation(interpretation)).toBe(true)

		const { text, ...members } = interpretation
		const instance = Object.assign(
			new (class {
				get text(): string {
					return text
				}
			})(),
			members,
		)
		expect(isInterpretation(instance)).toBe(true)
	})

	it('checks every required member', () => {
		const interpretation = {
			text: 'calculate arithmetic 42',
			normalized: 'calculate arithmetic 42',
			intent: { action: 'calculate', domain: 'arithmetic', confidence: 1 },
			entities: [],
			mappings: [],
			ambiguities: [],
			repairs: [],
			defaulted: [],
			prompt: 'Calculate Arithmetic',
			stages: [],
			failures: [],
			confidence: 1,
			digest: 'abc123',
		}
		expect(isInterpretation({ ...interpretation, text: 1 })).toBe(false)
		expect(isInterpretation({ ...interpretation, normalized: 1 })).toBe(false)
		expect(isInterpretation({ ...interpretation, intent: {} })).toBe(false)
		expect(isInterpretation({ ...interpretation, entities: [{}] })).toBe(false)
		expect(isInterpretation({ ...interpretation, mappings: [{}] })).toBe(false)
		expect(isInterpretation({ ...interpretation, ambiguities: [{}] })).toBe(false)
		expect(isInterpretation({ ...interpretation, prompt: 1 })).toBe(false)
		expect(isInterpretation({ ...interpretation, stages: [{}] })).toBe(false)
		expect(isInterpretation({ ...interpretation, failures: [{}] })).toBe(false)
		expect(isInterpretation({ ...interpretation, confidence: 'high' })).toBe(false)
		expect(isInterpretation({ ...interpretation, digest: 1 })).toBe(false)
		expect(isInterpretation([])).toBe(false)
	})

	it('checks optional subject and definition only as open non-array objects', () => {
		const interpretation = {
			text: 'text',
			normalized: 'text',
			intent: { confidence: 0 },
			entities: [],
			mappings: [],
			ambiguities: [],
			repairs: [],
			defaulted: [],
			prompt: '',
			stages: [],
			failures: [],
			confidence: 0,
			digest: 'digest',
		}
		expect(isInterpretation(interpretation)).toBe(true)
		expect(isInterpretation({ ...interpretation, subject: undefined, definition: undefined })).toBe(
			true,
		)
		expect(isInterpretation({ ...interpretation, subject: [] })).toBe(false)
		expect(isInterpretation({ ...interpretation, definition: 'invalid' })).toBe(false)
	})

	it('accepts a real createInterpret result', () => {
		const interpret = createInterpret()
		try {
			const result = interpret.interpret('unmatched text')
			expect(isInterpretation(result)).toBe(true)
		} finally {
			interpret.destroy()
		}
	})

	it('accepts a real result from the complete branch, subject and definition populated', () => {
		// The preceding NO_RECIPE round trip never reaches the branch that builds
		// `subject`, `definition`, `entities`, and `mappings`. This vector is
		// proven to complete in Interpret.test.ts, and the empty-ambiguity and
		// populated-subject assertions pin that the populated branch was actually
		// reached — a guard pass on the refusal branch would not count.
		const interpret = createInterpret({
			recipes: [buildInsuranceRecipe()],
			extractor: createCorpusExtractor(),
		})
		try {
			const result = interpret.interpret('calculate insurance age 25')
			expect(result.ambiguities).toEqual([])
			expect(result.subject).toBeDefined()
			expect(isInterpretation(result)).toBe(true)
		} finally {
			interpret.destroy()
		}
	})

	it('rejects an input-family Recipe that is accepted by its exact input guard', () => {
		const recipe = buildInterpretRecipe()
		expect(isRecipe(recipe)).toBe(true)
		expect(isInterpretation(recipe)).toBe(false)
	})
})

describe('isReadbackScalar', () => {
	it('accepts finite numbers, booleans, and non-blank strings and rejects other values', () => {
		expect(isReadbackScalar(0)).toBe(true)
		expect(isReadbackScalar(-42.5)).toBe(true)
		expect(isReadbackScalar(true)).toBe(true)
		expect(isReadbackScalar(false)).toBe(true)
		expect(isReadbackScalar('north')).toBe(true)
		expect(isReadbackScalar('   ')).toBe(false)
		expect(isReadbackScalar('')).toBe(false)
		expect(isReadbackScalar(Number.NaN)).toBe(false)
		expect(isReadbackScalar(Number.POSITIVE_INFINITY)).toBe(false)
		expect(isReadbackScalar(null)).toBe(false)
		expect(isReadbackScalar({})).toBe(false)
	})
})

describe('isReadbackResult', () => {
	it('accepts exact read-back results with optional peer fields and rejects extra members or class instances', () => {
		const valid = {
			passed: false,
			polarity: 'inverted',
			values: {
				missing: ['age', ['nested', 'score']],
				swaps: [
					{ field: 'age', expected: 30, actual: 900, peer: 'cost' },
					{ field: 'active', expected: true, actual: false },
				],
				unexpected: [42, -1.5],
			},
			labels: ['age'],
			comparisons: [],
		}
		expect(isReadbackResult(valid)).toBe(true)
		expect(isReadbackResult({ ...valid, foreign: true })).toBe(false)
		expect(
			isReadbackResult({
				...valid,
				values: { ...valid.values, extra: true },
			}),
		).toBe(false)
		expect(
			isReadbackResult({
				...valid,
				values: {
					...valid.values,
					swaps: [{ field: 'age', expected: 30, actual: 900, extra: 1 }],
				},
			}),
		).toBe(false)
		expect(
			isReadbackResult(
				Object.assign(
					new (class {
						get note(): string {
							return 'instance'
						}
					})(),
					valid,
				),
			),
		).toBe(false)
	})

	it('rejects invalid polarity, non-finite numbers, missing nested members, and untrusted values', () => {
		const base = {
			passed: true,
			polarity: 'matched',
			values: { missing: [], swaps: [], unexpected: [] },
			labels: [],
			comparisons: [],
		}
		expect(isReadbackResult({ ...base, polarity: 'unknown' })).toBe(false)
		expect(
			isReadbackResult({ ...base, values: { missing: [], swaps: [], unexpected: [Number.NaN] } }),
		).toBe(false)
		expect(
			isReadbackResult({
				...base,
				values: {
					missing: [],
					swaps: [{ field: 'age', expected: Number.POSITIVE_INFINITY, actual: 1 }],
					unexpected: [],
				},
			}),
		).toBe(false)
		expect(isReadbackResult({ ...base, values: {} })).toBe(false)
		expect(isReadbackResult({ ...base, labels: [1] })).toBe(false)
		for (const value of createHostileValues()) {
			expect(isReadbackResult(value)).toBe(false)
		}
		expect(
			isReadbackResult({
				get passed(): never {
					throw new Error('untrusted getter')
				},
			}),
		).toBe(false)
	})
})

describe('result guard totality', () => {
	it('keeps every result guard total under hostile inputs', () => {
		for (const guard of [
			isProvenance,
			isIntent,
			isEntity,
			isFieldRecord,
			isAmbiguity,
			isStageRecord,
			isStageFailure,
			isInterpretation,
		]) {
			for (const [index, value] of createHostileValues().entries()) {
				expect(() => guard(value), `${guard.name} hostile value ${index}`).not.toThrow()
				expect(guard(value), `${guard.name} hostile value ${index}`).toBe(false)
			}
		}

		expect(
			isProvenance({
				get category(): never {
					throw new Error('hostile provenance getter')
				},
			}),
		).toBe(false)
		expect(
			isIntent({
				get action(): never {
					throw new Error('hostile intent getter')
				},
			}),
		).toBe(false)
		expect(
			isEntity({
				get name(): never {
					throw new Error('hostile entity getter')
				},
			}),
		).toBe(false)
		expect(
			isFieldRecord({
				get field(): never {
					throw new Error('hostile field-record getter')
				},
			}),
		).toBe(false)
		expect(
			isAmbiguity({
				get field(): never {
					throw new Error('hostile ambiguity getter')
				},
			}),
		).toBe(false)
		expect(
			isStageRecord({
				get stage(): never {
					throw new Error('hostile stage-record getter')
				},
			}),
		).toBe(false)
		expect(
			isStageFailure({
				get stage(): never {
					throw new Error('hostile stage-failure getter')
				},
			}),
		).toBe(false)
		expect(
			isInterpretation({
				get text(): never {
					throw new Error('hostile interpretation getter')
				},
			}),
		).toBe(false)
	})
})

describe('isNarratorRegister', () => {
	it('accepts every shipped NarratorRegister and refuses unknown or non-string values', () => {
		for (const register of NARRATOR_REGISTERS) {
			expect(isNarratorRegister(register)).toBe(true)
		}
		expect(isNarratorRegister('casual')).toBe(false)
		expect(isNarratorRegister('')).toBe(false)
		expect(isNarratorRegister(undefined)).toBe(false)
		expect(isNarratorRegister(42)).toBe(false)
	})
})

describe('isFramePool', () => {
	it('accepts shipped REGISTER_VARIANTS and valid custom pools while refusing malformed inputs', () => {
		for (const register of NARRATOR_REGISTERS) {
			expect(isFramePool(REGISTER_VARIANTS[register])).toBe(true)
		}
		expect(isFramePool({ 'fact.equal': ['{{label}} is {{actual}}'] })).toBe(true)
		expect(isFramePool({ 'fact.equal': [] })).toBe(false)
		expect(isFramePool({ 'fact.equal': '{{label}} is {{actual}}' })).toBe(false)
		expect(isFramePool({ 'fact.equal': ['{{label}}\n{{actual}}'] })).toBe(false)
		expect(isFramePool({ 'fact.equal': [42] })).toBe(false)
		expect(isFramePool({ 'fact.equal': ['{{label}}'] })).toBe(false)
		expect(isFramePool({ 'fact.equal': ['{{label}} {{actual}} {{extra}}'] })).toBe(false)
		expect(isFramePool({ 'value.quoted': ['"{{value}}"'] })).toBe(false)
		expect(isFramePool({ 'unknown.frame': ['value'] })).toBe(false)
		expect(isFramePool(JSON.parse('{"__proto__":["{{label}} is {{actual}}"]}'))).toBe(false)
		expect(isFramePool(null)).toBe(false)
		expect(
			isFramePool({
				get 'fact.equal'(): never {
					throw new Error('throwing variant getter')
				},
			}),
		).toBe(false)
	})
})

describe('prose and sense validators', () => {
	it('accepts RuleSense, ProseLayout, ProseKey, and ProseOptions and rejects extra keys', () => {
		expect(isRuleSense('requirement')).toBe(true)
		expect(isRuleSense('breach')).toBe(true)
		expect(isRuleSense('other')).toBe(false)
		expect(isProseLayout('sentence')).toBe(true)
		expect(isProseLayout('paragraph')).toBe(true)
		expect(isProseLayout('outline')).toBe(false)
		expect(isProseKey('because')).toBe(true)
		expect(isProseKey('unknown')).toBe(false)
		expect(isProseOptions({})).toBe(true)
		expect(isProseOptions({ detail: 'line', layout: 'sentence' })).toBe(true)
		expect(isProseOptions({ detail: 'bad' })).toBe(false)
		expect(isProseOptions({ layout: 'paragraph', extra: true })).toBe(false)
	})

	it('accepts Recipe with optional keywords and rejects malformed keywords', () => {
		const valid = buildInterpretRecipe({ keywords: ['mortgage', 'home'] })
		expect(isRecipe(valid)).toBe(true)
		expect(isRecipe({ ...valid, keywords: 'mortgage' })).toBe(false)
		expect(isRecipe({ ...valid, keywords: [42] })).toBe(false)
	})
})

describe('Wave 3A structural and interface guards', () => {
	it('validates ReadbackBracket, ReadbackRole, and depth-bounded ReadbackScope totals', () => {
		expect(isReadbackBracket('sentence')).toBe(true)
		expect(isReadbackBracket('heading')).toBe(true)
		expect(isReadbackBracket('aside')).toBe(true)
		expect(isReadbackBracket('clause')).toBe(true)
		expect(isReadbackBracket('paragraph')).toBe(false)
		expect(isReadbackRole('nucleus')).toBe(true)
		expect(isReadbackRole('premise')).toBe(true)
		expect(isReadbackRole('condition')).toBe(true)
		expect(isReadbackRole('other')).toBe(false)

		const validScope = {
			start: 0,
			end: 10,
			bracket: 'sentence',
			role: 'nucleus',
			scopes: [{ start: 1, end: 5, bracket: 'aside', scopes: [] }],
		}
		expect(isReadbackScope(validScope)).toBe(true)
		expect(
			isReadbackScope({
				...validScope,
				scopes: [{ start: 5, end: 2, bracket: 'aside', scopes: [] }],
			}),
		).toBe(false)

		const root: Record<string, unknown> = { start: 0, end: 10, bracket: 'sentence', scopes: [] }
		const deep = Array.from({ length: GUARD_DEPTH_LIMIT + 1 }).reduce<Record<string, unknown>>(
			(child) => ({ start: 0, end: 10, bracket: 'clause', scopes: [child] }),
			root,
		)
		expect(isReadbackScope(deep)).toBe(false)
		for (const hostile of [...ADVERSARIAL, ...createHostileValues()]) {
			expect(isReadbackScope(hostile)).toBe(false)
		}
	})

	it('validates TextEdit, AccountClaim, and Narrator totally', () => {
		expect(isTextEdit({ raw: { start: 0, end: 3 }, normalized: { start: 0, end: 4 } })).toBe(true)
		expect(isTextEdit({ raw: { start: 3, end: 1 }, normalized: { start: 0, end: 1 } })).toBe(false)
		expect(
			isAccountClaim({
				field: ['loan', 'age'],
				comparison: 'from',
				expected: 21,
				actual: 25,
				state: 'met',
				decisive: true,
			}),
		).toBe(true)
		expect(isAccountClaim({ decisive: 'yes' })).toBe(false)

		const narrator = createNarrator()
		expect(isNarrator(narrator)).toBe(true)
		expect(isNarrator({})).toBe(false)
		for (const hostile of [...ADVERSARIAL, ...createHostileValues()]) {
			expect(isTextEdit(hostile)).toBe(false)
			expect(isAccountClaim(hostile)).toBe(false)
			expect(isNarrator(hostile)).toBe(false)
		}

		const secondReadThrowsReads: number[] = []
		const secondReadThrows = { start: 0, end: 5, bracket: 'sentence' }
		Object.defineProperty(secondReadThrows, 'scopes', {
			get: () => {
				secondReadThrowsReads.push(1)
				if (secondReadThrowsReads.length > 1) throw new Error('second read throws')
				return []
			},
		})
		expect(isReadbackScope(secondReadThrows)).toBe(false)
		const secondReadNullReads: number[] = []
		const secondReadNull = { start: 0, end: 5, bracket: 'sentence' }
		Object.defineProperty(secondReadNull, 'scopes', {
			get: () => {
				secondReadNullReads.push(1)
				return secondReadNullReads.length > 1 ? null : []
			},
		})
		expect(isReadbackScope(secondReadNull)).toBe(false)
		const badIteratorArray: unknown[] = []
		Object.defineProperty(badIteratorArray, Symbol.iterator, {
			value: () => {
				throw new Error('iterator throws')
			},
		})
		expect(() =>
			isReadbackScope({
				start: 0,
				end: 5,
				bracket: 'sentence',
				scopes: badIteratorArray,
			}),
		).not.toThrow()
		expect(
			isReadbackScope({
				start: 0,
				end: 5,
				bracket: 'sentence',
				scopes: badIteratorArray,
			}),
		).toBe(true)
		const wideChildren = Array.from({ length: 200_000 }, (_unused, index) => ({
			start: index,
			end: index + 1,
			bracket: 'aside',
			scopes: [],
		}))
		expect(
			isReadbackScope({
				start: 0,
				end: 200_000,
				bracket: 'sentence',
				scopes: wideChildren,
			}),
		).toBe(true)
	})

	it('validates Wave 3C span, measure, value, bound, refusal, and standing guards totally', () => {
		expect(isTextSpan({ start: 0, end: 5 })).toBe(true)
		expect(isTextSpan({ start: -1, end: 5 })).toBe(false)
		expect(isQuantityDimension('duration')).toBe(true)
		expect(isQuantityDimension('power')).toBe(false)
		expect(isBoundRelation('from')).toBe(true)
		expect(isBoundRelation('near')).toBe(false)
		expect(isQuantityBound({ relation: 'from', minimum: 10 })).toBe(true)
		expect(isQuantityBound({ relation: 'to', maximum: 20 })).toBe(true)
		expect(isQuantityBound({ relation: 'between', minimum: 10, maximum: 20 })).toBe(true)
		expect(isQuantityBound({ relation: 'between', minimum: 10 })).toBe(false)
		expect(isQuantityBound({ relation: 'from', minimum: 10, maximum: 20 })).toBe(false)
		expect(isEntityMeasure({ dimension: 'duration', unit: 'hour' })).toBe(true)
		expect(isEntityMeasure({ dimension: 'count', unit: 'each', parts: ['adult', 'child'] })).toBe(
			true,
		)
		expect(isEntityMeasure({ dimension: 'duration', unit: 'hour', parts: ['extra'] })).toBe(false)
		expect(isEntityMeasure({ dimension: 'length', unit: 'hour' })).toBe(false)
		expect(isEntityValue({ value: true, aliases: ['yes', 'granted'] })).toBe(true)
		expect(isEntityValue({ value: true, aliases: [] })).toBe(false)
		expect(isFieldStatus('blocked')).toBe(true)
		expect(isFieldStatus('open')).toBe(false)
		expect(
			isFieldStanding({ field: 'age', status: 'missing', required: true, partitions: 2, gain: 1 }),
		).toBe(true)
		expect(
			isFieldStanding({ field: 'age', status: 'missing', required: true, partitions: -1, gain: 0 }),
		).toBe(false)

		expect(
			isEntityRule({
				entity: 'hours',
				aliases: [],
				field: 'hours',
				measure: { dimension: 'duration', unit: 'hour' },
			}),
		).toBe(true)
		expect(
			isEntityRule({
				entity: 'clearance',
				aliases: [],
				field: 'clearance',
				values: [{ value: true, aliases: ['yes'] }],
			}),
		).toBe(true)
		expect(
			isEntityRule({
				entity: 'bad',
				aliases: [],
				field: 'bad',
				measure: { dimension: 'count', unit: 'each' },
				values: [{ value: true, aliases: ['yes'] }],
			}),
		).toBe(false)

		expect(
			isEntity({
				name: 'hours',
				value: 5,
				provenance: { category: 'extracted' },
				confidence: 1,
				span: { start: 0, end: 7 },
			}),
		).toBe(true)
		expect(
			isEntity({
				name: 'hours',
				value: 5,
				provenance: { category: 'extracted' },
				confidence: 1,
				span: { start: -1, end: 7 },
			}),
		).toBe(false)

		expect(isNumberRefusal({ text: 'watts', start: 0, end: 5, reason: 'dimension' })).toBe(true)
		expect(isNumberRefusal({ text: '2', start: 0, end: 1, reason: 'part' })).toBe(true)

		for (const hostile of [...ADVERSARIAL, ...createHostileValues()]) {
			expect(isTextSpan(hostile)).toBe(false)
			expect(isQuantityDimension(hostile)).toBe(false)
			expect(isBoundRelation(hostile)).toBe(false)
			expect(isQuantityBound(hostile)).toBe(false)
			expect(isEntityMeasure(hostile)).toBe(false)
			expect(isEntityValue(hostile)).toBe(false)
			expect(isFieldStatus(hostile)).toBe(false)
			expect(isFieldStanding(hostile)).toBe(false)
		}
	})
})

describe('isReadNumber', () => {
	it('accepts valid read numbers with optional bound, unreadable, foreign, and boolean flags', () => {
		const base = { raw: '25', start: 0, end: 2, sentence: 0, segment: 0 }
		expect(isReadNumber(base)).toBe(true)
		expect(
			isReadNumber({
				...base,
				value: 25,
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
				dimension: 'currency',
				bound: { relation: 'between', minimum: 10, maximum: 50 },
			}),
		).toBe(true)
		expect(isReadNumber({ ...base, unreadable: 'range' })).toBe(true)
		expect(isReadNumber({ ...base, foreign: 'year' })).toBe(true)
	})

	it('rejects reversed spans, negative or fractional offsets, extra keys, invalid bounds, and hostile inputs', () => {
		const base = { raw: '25', start: 0, end: 2, sentence: 0, segment: 0 }
		expect(isReadNumber({ ...base, start: 3, end: 2 })).toBe(false)
		expect(isReadNumber({ ...base, start: -1 })).toBe(false)
		expect(isReadNumber({ ...base, end: 2.5 })).toBe(false)
		expect(isReadNumber({ ...base, sentence: -1 })).toBe(false)
		expect(isReadNumber({ ...base, segment: 1.5 })).toBe(false)
		expect(isReadNumber({ ...base, value: Number.NaN })).toBe(false)
		expect(isReadNumber({ ...base, unreadable: 'invented' })).toBe(false)
		expect(isReadNumber({ ...base, foreign: 'invented' })).toBe(false)
		expect(isReadNumber({ ...base, bound: { relation: 'between', minimum: 20, maximum: 5 } })).toBe(
			false,
		)
		expect(isReadNumber({ ...base, extra: true })).toBe(false)
		const withNonEnum = { ...base }
		Object.defineProperty(withNonEnum, 'hidden', { value: 1, enumerable: false })
		expect(isReadNumber(withNonEnum)).toBe(false)
		for (const hostile of [...ADVERSARIAL, ...createHostileValues()]) {
			expect(isReadNumber(hostile)).toBe(false)
		}
	})
})

describe('Checkpoint A structural invariants', () => {
	it('leaves unknown payload getters unread on Entity, FieldRecord, StageRecord, Check, and CheckResult', () => {
		const entityRecord = {
			name: 'income',
			provenance: { category: 'extracted' },
			confidence: 1,
		}
		const fieldRecord = {
			field: 'income',
			provenance: { category: 'extracted' },
			confidence: 1,
		}
		const stageRecord = {
			stage: 'extract',
			failed: false,
		}
		const checkRecord = { field: 'age', operator: 'from' }
		const resultRecord = { check: { field: 'age', operator: 'from' }, state: 'met' }
		for (const [target, key] of [
			[entityRecord, 'value'],
			[fieldRecord, 'value'],
			[stageRecord, 'input'],
			[stageRecord, 'output'],
			[checkRecord, 'value'],
			[resultRecord, 'actual'],
		] as const) {
			Object.defineProperty(target, key, {
				enumerable: true,
				get(): never {
					throw new Error('must not evaluate opaque unknown value')
				},
			})
		}
		expect(isEntity(entityRecord)).toBe(true)
		expect(isFieldRecord(fieldRecord)).toBe(true)
		expect(isStageRecord(stageRecord)).toBe(true)
		expect(isAccountCheck(checkRecord)).toBe(true)
		expect(isAccountResult(resultRecord)).toBe(true)
	})

	it('accepts four-mode FamilyQualification definitions covering logical, quantitative, symbolic, and deductive passes', () => {
		const logicalPass = createLogicalDefinition('log', 'Logical', [
			createRule('r1', [createAtom('age', 'from', 18)], createAtom('eligible', 'equals', true)),
		])
		const quantitativePass = createQuantitativeDefinition('quant', 'Quantitative', [
			createFactorGroup('base', 'sum', [createFieldFactor('f1', 'income')]),
		])
		const symbolicPass = createSymbolicDefinition('sym', 'Symbolic', [
			createEquation(
				'e1',
				createVariable('adjusted'),
				createOperation('add', createVariable('income'), createConstant(100)),
				'adjusted',
			),
		])
		const deductivePass = createDeductiveDefinition(
			'ded',
			'Deductive',
			[createFact('f1', 'member', ['alice'])],
			[
				createDeduction(
					'd1',
					[createFact('p1', 'member', ['?who'])],
					createFact('c1', 'approved', ['?who']),
				),
			],
		)
		expect(
			isFamilyQualification({
				id: 'four-mode',
				name: 'Four Mode Qualification',
				passes: [logicalPass, quantitativePass, symbolicPass, deductivePass],
			}),
		).toBe(true)
		expect(
			isFamilyQualification({
				id: 'four-mode-bad',
				name: 'Bad',
				passes: [{ reasoning: 'symbolic' }],
			}),
		).toBe(false)

		expect(isReadbackScope({ start: 0, end: 5, bracket: 'sentence', scopes: [], extra: 1 })).toBe(
			false,
		)
		expect(isReadbackScope({ start: 0, end: 5, bracket: 'sentence' })).toBe(false)
		expect(isReadbackScope({ start: 0, end: 5, bracket: 'sentence', scopes: [123] })).toBe(false)
		expect(
			isReadbackScope({ start: 0, end: 5, bracket: 'sentence', role: undefined, scopes: [] }),
		).toBe(false)
	})

	it('validates RecordSnapshot, InterpretLedgerSnapshot, and InterpretContextSnapshot', () => {
		expect(
			isRecordSnapshot({ entity: 'Note', records: [{ id: 'n1', version: 1, hash: 'h1' }] }),
		).toBe(true)
		expect(
			isRecordSnapshot({ entity: 'Note', records: [{ id: 'n1', version: 0, hash: 'h1' }] }),
		).toBe(false)
		expect(
			isRecordSnapshot(
				{ entity: 'Note', records: [{ id: 'n1', version: 1, hash: 'h1' }] },
				(entry): entry is { id: string; version: number; hash: string; extra: boolean } =>
					isRecord(entry) && 'extra' in entry,
			),
		).toBe(false)

		const ledger = createInterpretLedger()
		expect(isInterpretLedgerSnapshot(ledger.snapshot())).toBe(true)
		expect(isInterpretLedgerSnapshot({ sequence: 0, entries: [], extra: true })).toBe(false)

		const context = createInterpretContext({ session: 's1', history: 2 })
		expect(isInterpretContextSnapshot(context.snapshot())).toBe(true)
		expect(isInterpretContextSnapshot({ ...context.snapshot(), extra: true })).toBe(false)
		context.destroy()
	})
})

describe('isNumberScanOptions', () => {
	it.each([
		[{}, true],
		[{ signed: true }, true],
		[{ units: ['m', 'kg'], signed: false }, true],
		[{ units: ['m2'] }, false],
		[{ units: [''] }, false],
		[{ units: 'm' }, false],
		[{ signed: 'yes' }, false],
		[{ signed: true, other: 1 }, false],
		[undefined, false],
		[[], false],
		['m', false],
	])('judges %j as %s', (value, expected) => {
		expect(isNumberScanOptions(value)).toBe(expected)
	})

	it('lets a recipe and an interpretation hold numbers and refuses a malformed one', () => {
		expect(isRecipe(buildInterpretRecipe({ numbers: { units: ['m'], signed: true } }))).toBe(true)
		expect(isRecipe({ ...buildInterpretRecipe(), numbers: { signed: 1 } })).toBe(false)
		const held = { ...buildInterpretation(), numbers: { signed: true } }
		expect(isInterpretation(held)).toBe(true)
		expect(isInterpretation({ ...held, numbers: { units: [1] } })).toBe(false)
		expect(isInterpretation({ ...held, interrupted: true })).toBe(true)
		expect(isInterpretation({ ...held, interrupted: 'yes' })).toBe(false)
		expect(isInterpretation({ ...held, document: { structure: 'document', children: [] } })).toBe(
			true,
		)
		expect(isInterpretation({ ...held, document: { structure: 'paragraph' } })).toBe(false)
	})
})

describe('document structure guards (D3)', () => {
	it.each([
		['stacked', true],
		['card', true],
		['table', true],
		['rotated', true],
		['inline', true],
		['other', false],
		[42, false],
	])('judges isDeclarationForm(%j) as %s', (value, expected) => {
		expect(isDeclarationForm(value)).toBe(expected)
	})

	it.each([
		[{}, true],
		[{ tab: 4, interrupted: false }, true],
		[{ tab: 2 }, true],
		[{ interrupted: true }, true],
		[{ tab: 0 }, false],
		[{ tab: -1 }, false],
		[{ tab: 1.5 }, false],
		[{ interrupted: 'yes' }, false],
		[{ extra: 1 }, false],
		[true, false],
		[undefined, false],
	])('judges isInterpretLayoutOptions(%j) as %s', (value, expected) => {
		expect(isInterpretLayoutOptions(value)).toBe(expected)
	})

	it.each([
		[{}, true],
		[{ units: ['hour', 'kg'], signed: true, tab: 4, interrupted: true }, true],
		[{ units: ['m2'] }, false],
		[{ tab: 0 }, false],
		[{ interrupted: 'no' }, false],
		[{ extra: 1 }, false],
		[null, false],
	])('judges isDeclarationScanOptions(%j) as %s', (value, expected) => {
		expect(isDeclarationScanOptions(value)).toBe(expected)
	})

	it('refuses proxy options whose get trap throws', () => {
		const options = new Proxy(
			{ signed: true },
			{
				get() {
					throw new Error('x')
				},
			},
		)
		expect(isDeclarationScanOptions(options)).toBe(false)
	})

	it('validates DocumentDeclaration and returns false on hostile values', () => {
		const valid = {
			form: 'inline' as const,
			label: 'weight',
			value: 120,
			unit: 'kg',
			dimension: 'mass' as const,
			interrupted: false,
			span: { start: 0, end: 14 },
			key: { start: 0, end: 6 },
			reading: {
				raw: '120 kg',
				start: 8,
				end: 14,
				value: 120,
				unit: 'kg',
				sentence: 0,
				segment: 0,
			},
		}
		expect(isDocumentDeclaration(valid)).toBe(true)
		expect(
			isDocumentDeclaration({
				...valid,
				form: 'table',
				column: { label: '2024', key: { start: 10, end: 14 } },
			}),
		).toBe(true)
		expect(
			isDocumentDeclaration({
				...valid,
				form: 'table',
				column: { label: 42, key: { start: 10, end: 14 } },
			}),
		).toBe(false)
		expect(
			isDocumentDeclaration({
				...valid,
				form: 'table',
				column: { label: '2024', key: { start: -1, end: 4 } },
			}),
		).toBe(false)
		expect(isDocumentDeclaration({ ...valid, form: 'bogus' })).toBe(false)
		expect(isDocumentDeclaration({ ...valid, interrupted: 'no' })).toBe(false)
		for (const hostile of createHostileValues()) {
			expect(typeof isInterpretLayoutOptions(hostile)).toBe('boolean')
			expect(typeof isDeclarationScanOptions(hostile)).toBe('boolean')
			expect(isDocumentDeclaration(hostile)).toBe(false)
		}
	})
})
