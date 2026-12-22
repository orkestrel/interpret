// Base test setup — environment-agnostic helpers loaded first by every
// Vitest project (`setupFiles[0]`). Keep this file free of `node:*` and of
// `document` / `window` / Vue: DOM/Vue helpers live in `setupBrowser.ts`.
//
// Scoped to the `interprets` corpus this workspace ships today
// (`.claude/rules/tests.md` § Test contract): the interprets fixture builders
// and the reason-result narrower the suites actually import. Generic test
// infrastructure — recorders, recorder maps, error capture, unchecked
// invocation — comes from `@orkestrel/test`, which every suite imports
// directly. A dep-originating symbol (`@orkestrel/reason` /
// `@orkestrel/contract`) is imported from its OWN package here, never from
// `@src/core` — the barrel re-exports only local `interprets` modules
// (`.claude/rules/architecture.md` § Barrel exports).

import type { AuditFault, ContractShape, FieldPath, Guard } from '@orkestrel/contract'
import type { Disposition, ProgramDefinition, ProgramResult, Status } from '@orkestrel/program'
import type {
	Eligibility,
	Finding,
	QualificationDefinition,
	QualificationResult,
} from '@orkestrel/qualifier'
import type { RatingDefinition, RatingResult } from '@orkestrel/rater'
import type {
	Bounds,
	ChainStrategy,
	CheckResult,
	CheckState,
	Definition,
	EvaluatorInterface,
	Expression,
	FactorRange,
	DeductiveDefinition,
	LogicalDefinition,
	LogicalOperator,
	MathOperation,
	QuantitativeDefinition,
	ReasonerInterface,
	ReasonRefusal,
	ReasonResult,
	Subject,
	SymbolicDefinition,
	SymbolicExpression,
	SymbolicResult,
} from '@orkestrel/reason'
import type {
	Account,
	AccountLine,
	Amendment,
	ClarifierInterface,
	DocumentDeclaration,
	Entity,
	ExtractorInterface,
	ExtractResult,
	FamilyDerivation,
	FamilyFinding,
	FamilyLineResult,
	FamilyProgramResult,
	FamilyQualificationResult,
	FamilyRatingResult,
	FamilySlot,
	FamilyWorksheet,
	FamilyWorksheetFactor,
	FamilyWorksheetGroup,
	Glossary,
	Intent,
	Interpretation,
	LexiconInput,
	NarratorOptions,
	RecordStamp,
	Recipe,
	TextSpan,
} from '@src/core'
import {
	arrayOf,
	arrayShape,
	booleanShape,
	dateShape,
	functionShape,
	integerShape,
	isArray,
	isRecord,
	isString,
	jsonShape,
	literalShape,
	nullShape,
	numberShape,
	objectOf,
	objectShape,
	oneOfShape,
	optionalShape,
	seededRandom,
	shapeShape,
	stringShape,
	unionShape,
} from '@orkestrel/contract'
import {
	buildNotice,
	buildProgramDefinition,
	createProgram,
	isProgramResult,
} from '@orkestrel/program'
import {
	createQualificationDefinition,
	createQualifier,
	createRuling,
	isQualificationResult,
} from '@orkestrel/qualifier'
import {
	buildLineDefinition,
	buildRatingDefinition,
	createRater,
	isRatingResult,
} from '@orkestrel/rater'
import {
	createAtom,
	createCompound,
	createConstant,
	createEquation,
	createFact,
	createFactorGroup,
	createFieldFactor,
	createDeduction,
	createDeductiveDefinition,
	createDeductiveReasoner,
	createLogicalDefinition,
	createLogicalReasoner,
	createLookupFactor,
	createOperation,
	createQuantitativeDefinition,
	createQuantitativeReasoner,
	createRangeFactor,
	createReason,
	createRule,
	createStaticFactor,
	createSymbolicDefinition,
	createSymbolicReasoner,
	createVariable,
	extractAtoms,
	formatField,
	MATH_OPERATIONS,
} from '@orkestrel/reason'
import type { MatrixCase, MatrixSubject, StateScenario } from '@orkestrel/test'
import { parseLayout, walkLayoutNodes } from '@orkestrel/markdown'
import {
	BOUND_CUES,
	DECLARATION_PUNCTUATED_PATTERN,
	DECLARATION_ROTATED_PATTERN,
	DECLARATION_SHAPES,
	DECLARATION_WORDED_PATTERN,
	Extractor,
	Interpret,
	InterpretContext,
	INTERPRET_TEXT_LIMIT,
	isDocumentDeclaration,
	isInterpretError,
	maskStrikethrough,
	maskTableFootnotes,
	NUMBER_CANDIDATE_PATTERN,
	QUANTITY_ALIASES,
	READER_SCALES,
	READER_WORDS,
	RecordManager,
	scanDeclarations,
	scanInlineDeclarations,
	scanNumbers,
	splitDeclarationClauses,
} from '@src/core'
import { buildMatrixSubjects, captureError, invokeUnchecked } from '@orkestrel/test'
import { createContract } from '@orkestrel/contract'
import { projectValue } from '@orkestrel/reason'
import * as surface from '@src/core'
import record from './fixtures/clauses.json' with { type: 'json' }

/** Builds the standing shape/guard table from real interpretation outcomes. */
export function buildInterpretContractCases() {
	const interpret = buildCorpusInterpret()
	const positive = interpret.interpret('calculate insurance age 25')
	interpret.destroy()
	return {
		definitions: [
			{
				name: 'recipe',
				wire: surface.createRecipeContract(),
				guard: surface.isRecipe,
				positive: buildInsuranceRecipe(),
			},
			{
				name: 'entity rule',
				wire: createContract(surface.entityRuleShape),
				guard: surface.isEntityRule,
				positive: { entity: 'age', aliases: [], field: 'age' },
			},
			{
				name: 'number refusal',
				wire: createContract(surface.numberRefusalShape),
				guard: surface.isNumberRefusal,
				positive: { text: '3', start: 0, end: 1, reason: 'unanchored' },
			},
			{
				name: 'number refusals',
				wire: createContract(surface.numberRefusalsShape),
				guard: surface.isNumberRefusals,
				positive: { items: [], omitted: 0 },
			},
			{
				name: 'entity input',
				wire: createContract(surface.entityInputShape),
				guard: surface.isEntityInput,
				positive: { name: 'age', value: 25 },
			},
			{
				name: 'amendment',
				wire: surface.amendmentContract,
				guard: surface.isAmendment,
				positive: { entities: [{ name: 'age', value: 25 }], removed: ['term'] },
				negative: { remove: ['term'] },
			},
			{
				name: 'readback result',
				wire: surface.readbackResultContract,
				guard: surface.isReadbackResult,
				positive: {
					passed: true,
					polarity: 'matched',
					values: { missing: [], swaps: [], unexpected: [] },
					labels: [],
					comparisons: [],
				},
				negative: { passed: 'yes' },
			},
		].map((row) => ({ negative: {}, ...row, direction: 'is implies guard', project: undefined })),
		results: [
			{
				name: 'interpretation',
				wire: surface.interpretationContract,
				guard: surface.isInterpretation,
				positive,
				project: surface.projectInterpretation,
				direction: 'producer implies wire after projection',
				negative: {},
			},
		],
		numbers: [
			{
				name: 'read number',
				wire: createContract(surface.readNumberShape),
				positive: surface.scanNumbers('25')[0],
			},
			{
				name: 'read numbers',
				wire: surface.readNumbersContract,
				positive: surface.scanNumbers('25'),
			},
		].map((row) => ({
			...row,
			direction: 'producer implies wire after projection',
			project: projectValue,
			guard: undefined,
			negative: {},
		})),
		members: [
			{
				name: 'provenance',
				wire: createContract(surface.provenanceShape),
				guard: surface.isProvenance,
				positive: { category: 'extracted' },
			},
			{
				name: 'intent',
				wire: createContract(surface.intentShape),
				guard: surface.isIntent,
				positive: { confidence: 0 },
			},
			{
				name: 'entity',
				wire: createContract(surface.entityShape),
				guard: surface.isEntity,
				positive: { name: 'age', value: NaN, provenance: { category: 'extracted' }, confidence: 1 },
			},
			{
				name: 'field record',
				wire: createContract(surface.fieldRecordShape),
				guard: surface.isFieldRecord,
				positive: {
					field: 'age',
					value: NaN,
					provenance: { category: 'extracted' },
					confidence: 1,
				},
			},
			{
				name: 'ambiguity',
				wire: createContract(surface.ambiguityShape),
				guard: surface.isAmbiguity,
				positive: { field: 'age', question: 'Age?', candidates: [], required: true },
			},
			{
				name: 'stage record',
				wire: createContract(surface.stageRecordShape),
				guard: surface.isStageRecord,
				positive: { stage: 'normalize', failed: false },
			},
			{
				name: 'stage failure',
				wire: createContract(surface.stageFailureShape),
				guard: surface.isStageFailure,
				positive: { stage: 'format', code: 'FORMAT_FAILED', message: 'failed' },
			},
			{
				name: 'glossary gap',
				wire: createContract(surface.glossaryGapShape),
				guard: surface.isGlossaryGap,
				positive: { word: 'name', part: 'rule', id: 'adult' },
			},
			{
				name: 'account line',
				wire: createContract(surface.createAccountLineShape()),
				guard: surface.isAccountLine,
				positive: surface.buildAccountLine({
					role: 'reason',
					text: 'Age is not known',
					source: { check: { field: 'age', operator: 'from', value: NaN } },
				}),
			},
			{
				name: 'account',
				wire: surface.accountContract,
				guard: surface.isAccount,
				positive: {
					id: 'loan',
					name: 'Loan',
					lines: [surface.buildAccountLine({ role: 'verdict', text: 'Loan holds' })],
				},
			},
		].map((row) => ({
			...row,
			direction: 'producer implies wire after projection',
			project: projectValue,
			negative: { confidence: 'invalid' },
		})),
	}
}

/** Covers the JSON kinds a shape default can hold, including nested cloned objects. */
export const DEFAULT_RENDERINGS = [
	{ value: { nested: { enabled: true } }, rendered: 'object' },
	{ value: [{ enabled: true }], rendered: 'array' },
	{ value: 'plain text', rendered: 'plain text' },
	{ value: 42, rendered: '42' },
	{ value: true, rendered: 'true' },
	{ value: null, rendered: 'null' },
]

/** Holds the reviewer messages that must keep asking without an unstated value. */
export const REFUSAL_READINGS = [
	{
		text: '1 – 3 years',
		names: ['years'],
		items: [
			{ text: '"1"', start: 0, end: 1, reason: 'unanchored' },
			{ text: '"3"', start: 4, end: 5, reason: 'before', word: '"–"', field: 'years' },
		],
	},
	{
		text: 'amount 50000 income 120000',
		names: ['amount', 'income'],
		items: [
			{ text: '"50000"', start: 7, end: 12, reason: 'tie', field: 'income' },
			{ text: '"120000"', start: 20, end: 26, reason: 'tie', field: 'income' },
		],
	},
	{
		text: 'amount 3_000_000',
		names: ['amount'],
		items: [
			{
				text: '"3_000_000"',
				start: 7,
				end: 16,
				reason: 'unreadable',
				unreadable: 'undeclared',
				field: 'amount',
			},
		],
	},
	{
		text: 'years 3 months',
		names: ['years'],
		items: [{ text: '"3"', start: 6, end: 7, reason: 'after', word: '"months"', field: 'years' }],
	},
	{
		text: 'amount 3 000 000',
		names: ['amount'],
		items: [
			{
				text: '"3 000 000"',
				start: 7,
				end: 16,
				reason: 'unreadable',
				unreadable: 'grouping',
				field: 'amount',
			},
		],
	},
	{
		text: 'amount 50000 income 120000 years',
		names: ['amount', 'income', 'years'],
		items: [
			{ text: '"50000"', start: 7, end: 12, reason: 'tie', field: 'income' },
			{ text: '"120000"', start: 20, end: 26, reason: 'tie', field: 'income' },
		],
	},
	{
		text: 'value 25, sorry, 30',
		names: ['value'],
		items: [
			{ text: '"25"', start: 6, end: 8, reason: 'correction', field: 'value' },
			{ text: '"30"', start: 17, end: 19, reason: 'unanchored' },
		],
	},
	{
		text: 'not value 25',
		names: ['value'],
		items: [{ text: '"25"', start: 10, end: 12, reason: 'negation', field: 'value' }],
	},
	{
		text: 'value? 25',
		names: ['value'],
		items: [{ text: '"25"', start: 7, end: 9, reason: 'unanchored' }],
	},
	{ text: 'value 25', names: ['value'], items: [] },
	{
		text: 'values 10, 20 months',
		names: ['values'],
		collection: true,
		items: [
			{ text: '"10"', start: 7, end: 9, reason: 'after', word: '","', field: 'values' },
			{
				text: '"20"',
				start: 11,
				end: 13,
				reason: 'collection',
				field: 'values',
			},
		],
	},
]

export const REFUSAL_RECORDS = [
	{
		label: 'valid',
		record: {
			items: [
				{
					text: '"3"',
					start: 6,
					end: 7,
					reason: 'after',
					word: '"months"',
					field: 'years',
				},
			],
			omitted: 0,
		},
		valid: true,
	},
	{
		label: 'reversed span is structurally valid',
		record: { items: [{ text: '"3"', start: 7, end: 6, reason: 'unanchored' }], omitted: 0 },
		valid: true,
	},
	{
		label: 'unknown reason',
		record: { items: [{ text: '"3"', start: 6, end: 7, reason: 'invented' }], omitted: 0 },
		valid: false,
	},
	{ label: 'negative omitted', record: { items: [], omitted: -1 }, valid: false },
	{ label: 'fractional omitted', record: { items: [], omitted: 0.5 }, valid: false },
	{
		label: 'negative start',
		record: { items: [{ text: '"3"', start: -1, end: 7, reason: 'unanchored' }], omitted: 0 },
		valid: false,
	},
	{
		label: 'fractional end',
		record: { items: [{ text: '"3"', start: 6, end: 7.5, reason: 'unanchored' }], omitted: 0 },
		valid: false,
	},
	{
		label: 'over cap',
		record: {
			items: Array.from({ length: 33 }, () => ({
				text: '"3"',
				start: 6,
				end: 7,
				reason: 'unanchored',
			})),
			omitted: 0,
		},
		valid: false,
	},
]

/** Holds the mapping each refusal sentence's text is compiled against, keyed by its entity. */
export const REFUSAL_MAPPINGS = {
	rate: { entity: 'rate', aliases: [], field: 'rate' },
	years: { entity: 'years', aliases: [], field: ['plan', 'years'] },
	values: { entity: 'values', aliases: [], field: 'values' },
	hours: {
		entity: 'hours',
		aliases: [],
		field: 'rate',
		measure: { dimension: 'duration' as const, unit: 'hour' },
	},
	people: {
		entity: 'people',
		aliases: [],
		field: 'rate',
		measure: { dimension: 'count' as const, unit: 'each', parts: ['adults', 'children'] },
	},
} as const

/** Holds, for each refusal reason, a real text, its mappings, and its sentence, with `rate` worded. */
export const REFUSAL_SENTENCES = [
	[
		'before',
		'about 5 years',
		[REFUSAL_MAPPINGS.years],
		'"5" was not taken, because "about" comes before it and makes it uncertain (considered for plan.years)',
	],
	[
		'before',
		'the 5ish years',
		[REFUSAL_MAPPINGS.years],
		'"5ish" was not taken, because "the" comes before it and makes it uncertain (considered for plan.years)',
	],
	[
		'before',
		'1 – 3 years',
		[REFUSAL_MAPPINGS.years],
		'"3" was not taken, because "–" comes before it and makes it uncertain (considered for plan.years)',
	],
	[
		'after',
		'years 3 months',
		[REFUSAL_MAPPINGS.years],
		'"3" was not taken, because "months" follows it and makes it uncertain (considered for plan.years)',
	],
	[
		'unreadable',
		'rate 12 to 18',
		[REFUSAL_MAPPINGS.rate],
		'"12" was not taken, because it is part of a range or a choice (considered for the RATE)',
	],
	[
		'tie',
		'rate 5 rate 6',
		[REFUSAL_MAPPINGS.rate],
		'"5" was not taken, because it is not clear which number goes with which value (considered for the RATE)',
	],
	[
		'tie',
		'years 5 rate',
		[REFUSAL_MAPPINGS.years, REFUSAL_MAPPINGS.rate],
		'"5" was not taken, because it is not clear which number goes with which value',
	],
	[
		'conflict',
		'rate 5, rate 6',
		[REFUSAL_MAPPINGS.rate],
		'"5" was not taken, because the text gives more than one number for the same value (considered for the RATE)',
	],
	[
		'correction',
		'wait, rate 5, rate 6',
		[REFUSAL_MAPPINGS.rate],
		'"5" was not taken, because the text may be correcting or replacing it (considered for the RATE)',
	],
	[
		'negation',
		'I cannot pay rate 5',
		[REFUSAL_MAPPINGS.rate],
		'"5" was not taken, because the same part of the text holds a negation (considered for the RATE)',
	],
	[
		'unanchored',
		'7 apples',
		[REFUSAL_MAPPINGS.rate],
		'"7" was not taken, because it could not be tied to a value',
	],
	[
		'collection',
		'values 5 to 6',
		[REFUSAL_MAPPINGS.values],
		'"6" was not taken, because another number in the same list was not (considered for values)',
	],
	[
		'dimension',
		'hours 50 meters',
		[REFUSAL_MAPPINGS.hours],
		'"50" was not taken, because its unit does not match the expected measure (considered for the RATE)',
	],
	[
		'part',
		'people 2 adults and 2 children',
		[REFUSAL_MAPPINGS.people],
		'"2" was not taken, because it names only part of a combined quantity (considered for the RATE)',
	],
] as const

/** Holds, for each cause the reader produces, a real text, what it refuses there, and the words. */
export const UNREADABLE_SENTENCES = [
	['undeclared', 'rate 1.2m', '1.2m', 'it is not written as a plain number'],
	['fraction', 'rate half a cup', 'half', 'it is a fraction'],
	['foreign currency', 'rate 50 cents', '50 cents', 'it is in a currency unit other than dollars'],
	[
		'grouping',
		'rate 200.000',
		'200.000',
		'its digits are grouped in a way that could mean two numbers',
	],
	['shorthand', 'rate six figures', 'six figures', 'it is written in shorthand'],
	['spoken', 'rate twelve fifty', 'twelve fifty', 'it is written the way it is spoken'],
	[
		'joined',
		'rate two thousand and five hundred',
		'two thousand',
		'its words can be joined in more than one way',
	],
	['frequency', 'rate twice a week', 'twice', 'it says how often, not how many'],
	['loose', 'rate a couple', 'couple', 'it is not an exact amount'],
	['range', 'rate 12 to 18', '12', 'it is part of a range or a choice'],
	['dimensions', 'rate 20 x 30', '20', 'it is part of a set of dimensions'],
	['overflow', 'rate 9007199254740993', '9007199254740993', 'it is too large to hold exactly'],
	[
		'precision',
		'rate 1.1234567891k',
		'1.1234567891k',
		'it has more decimal places than can be kept',
	],
] as const

/** Holds the records `explain` admits as neither a number refusal nor an audit fault. */
export const MALFORMED_RECORDS: readonly unknown[] = [
	{ reason: 'type' },
	{ reason: 'type', path: ['a'], expected: 'number' },
	{ reason: 'unanchored', text: '5', start: -1, end: 0 },
	{ reason: 'other', text: '5', start: 0, end: 1 },
	{ reason: 'toString', text: '5', start: 0, end: 1 },
	{ reason: '__proto__', path: ['a'] },
]

/** Holds records whose own text is blank, broken over lines, or a slot, with each one's sentence. */
export const STRANGE_RECORDS: ReadonlyArray<readonly [record: unknown, text: string]> = [
	[
		{ text: ' ', start: 0, end: 1, reason: 'unanchored' },
		'" " was not taken, because it could not be tied to a value',
	],
	[
		{ text: 'a\nb {{text}}', start: 0, end: 1, reason: 'unanchored', field: ['c\nd'] },
		'a b {{text}} was not taken, because it could not be tied to a value (considered for c d)',
	],
	[
		{ reason: 'type', path: ['a\nb'], expected: 'number', received: 'c\u{2028}d' },
		'a b must be a number, and c d is not',
	],
	[
		{ reason: 'type', path: [], expected: 'number', received: ' ' },
		'"" must be a number, and " " is not',
	],
	[{ reason: 'extra', path: ['__proto__'] }, '__proto__ is not expected'],
	[
		{
			reason: 'constraint',
			path: ['a'],
			expected: 'number',
			constraint: 'min',
			received: '5',
		},
		'a must be at least not known, and 5 is not',
	],
	[
		{
			reason: 'constraint',
			path: ['a'],
			expected: 'number',
			constraint: 'max',
			limit: 5,
			received: 'Infinity',
		},
		'a is not known, and must be at most 5',
	],
	[
		{ reason: 'type', path: ['a'], expected: 'number', received: 'undefined' },
		'a is not known, and must be a number',
	],
]

/** Holds one shape of each kind a subject door's fault can expect, keyed by that kind. */
export const FAULT_SHAPES = {
	string: stringShape(),
	date: dateShape(),
	number: numberShape(),
	integer: integerShape(),
	boolean: booleanShape(),
	null: nullShape(),
	literal: literalShape(['a', 'b']),
	array: arrayShape(numberShape()),
	object: objectShape({}),
	json: jsonShape(),
	shape: shapeShape(),
	function: functionShape(),
}

/** Holds what each kind of `FAULT_SHAPES` is called. */
export const FAULT_WORDS: Readonly<Record<string, string>> = {
	string: 'text',
	date: 'a date',
	number: 'a number',
	integer: 'a whole number',
	boolean: 'true or false',
	null: 'none',
	literal: 'one of its allowed values',
	array: 'a list',
	object: 'a record',
	json: 'plain data',
	shape: 'a shape description',
	function: 'a function',
}

/** Holds a field's shape, a value outside it, and the sentence, with the field worded as money. */
export const FAULT_BOUNDS: ReadonlyArray<
	readonly [shape: ContractShape, value: unknown, text: string]
> = [
	[numberShape({ min: 1250 }), 5, 'the AMOUNT must be at least $1,250.00, and $5.00 is not'],
	[numberShape({ over: 5 }), 5, 'the AMOUNT must be more than $5.00, and $5.00 is not'],
	[numberShape({ max: 5 }), 9, 'the AMOUNT must be at most $5.00, and $9.00 is not'],
	[
		numberShape({ max: 5 }),
		1e21,
		'the AMOUNT must be at most $5.00, and $1,000,000,000,000,000,000,000.00 is not',
	],
	[numberShape({ under: 5 }), 5, 'the AMOUNT must be less than $5.00, and $5.00 is not'],
	// The money format rounds to cents, so a number it would not tell from the limit prints plain.
	[numberShape({ max: 5 }), 5.001, 'the AMOUNT must be at most $5.00, and 5.001 is not'],
	[integerShape(), 1.5, 'the AMOUNT must be a whole number, and $1.50 is not'],
	[integerShape(), 1.999, 'the AMOUNT must be a whole number, and 1.999 is not'],
	[
		stringShape({ pattern: /^a+$/ }),
		'b',
		'the AMOUNT must be in the expected form, and "b" is not',
	],
	[dateShape(), '2024-02-30', 'the AMOUNT must be a valid date, and "2024-02-30" is not'],
	[stringShape({ min: 1200 }), 'a', 'the AMOUNT must have a length of at least 1200'],
	[stringShape({ max: 3 }), 'abcd', 'the AMOUNT must have a length of at most 3'],
	[arrayShape(numberShape(), { min: 2 }), [1], 'the AMOUNT must have a length of at least 2'],
	[arrayShape(numberShape(), { max: 1 }), [1, 2], 'the AMOUNT must have a length of at most 1'],
]

/** Holds a field's shape, a value of another kind, and what a reader is told it got, the field worded as money. */
export const FAULT_RECEIPTS: ReadonlyArray<
	readonly [shape: ContractShape, value: unknown, received: string]
> = [
	[arrayShape(numberShape()), 5, '$5.00'],
	[booleanShape(), -0.5, '-$0.50'],
	[literalShape([1, 2]), 1250, '$1,250.00'],
	[numberShape(), true, 'true'],
	[stringShape(), false, 'false'],
	[numberShape(), null, 'none'],
	[numberShape(), [5], 'a list'],
	[numberShape(), {}, 'a record'],
	[numberShape(), new Map(), 'a special object'],
	[numberShape(), Math.max, 'a function'],
	[arrayShape(numberShape()), '5', '"5"'],
	[numberShape(), 'array', '"array"'],
	[numberShape(), 'null', '"null"'],
	[numberShape(), 'NaN', '"NaN"'],
	[numberShape(), 5n, '5n'],
	[numberShape(), Symbol('array'), 'Symbol(array)'],
]

/** Holds each value a fault's preview names that no reader can be told. */
export const FAULT_ABSENCES: readonly unknown[] = [
	Number.NaN,
	Number.POSITIVE_INFINITY,
	Number.NEGATIVE_INFINITY,
]

/** Holds a subject whose field `f` gives a fault that expects nothing, its shape, and the sentences. */
export const FAULT_PLAIN: ReadonlyArray<
	readonly [subject: Subject, shape: ContractShape, texts: readonly string[]]
> = [
	[
		{ f: 5 },
		objectShape({ f: oneOfShape(numberShape({ min: 1 }), integerShape()) }),
		['f is not in exactly one of the allowed forms'],
	],
	[
		{ f: 5 },
		objectShape({ f: unionShape(objectShape({ a: numberShape() }), nullShape()) }),
		['f is in none of the allowed forms'],
	],
	[{ f: 5 }, objectShape({}), ['f is not expected']],
	[
		Object.defineProperty({}, 'f', { value: 1, enumerable: false }),
		objectShape({ f: numberShape() }),
		['f is not known, and must be a number', 'f is hidden and cannot be read'],
	],
]

/** Holds each operation's operands, in an order that changes its value, its English, and its value. */
export const OPERATION_READINGS = [
	['add', 7, 2, '7 + 2', 9],
	['subtract', 7, 2, '7 - 2', 5],
	['multiply', 7, 2, '7 × 2', 14],
	['divide', 7, 2, '7 ÷ 2', 3.5],
	['percentage', 200, 10, '10% of 200', 20],
	['minimum', 7, 2, 'the lower of 7 and 2', 2],
	['maximum', 7, 2, 'the higher of 7 and 2', 7],
	['average', 7, 2, 'the average of 7 and 2', 4.5],
	['power', 7, 2, '7 to the power of 2', 49],
	['round', 7.6, 2, '7.6 rounded to a whole number', 8],
	['ceil', 7.2, 2, '7.2 rounded up to a whole number', 8],
	['floor', 7.8, 2, '7.8 rounded down to a whole number', 7],
	['abs', -7, 2, 'the absolute value of -7', 7],
] as const

/** Holds each operation as a change to a value: the value, its operand, its English, and the result. */
export const TRANSFORM_READINGS = [
	['add', 7, 2, 'plus 2', 9],
	['subtract', 7, 2, 'minus 2', 5],
	['multiply', 7, 2, 'times 2', 14],
	['divide', 7, 2, 'divided by 2', 3.5],
	['percentage', 200, 10, '10% of it', 20],
	['minimum', 7, 2, 'the lower of it and 2', 2],
	['maximum', 7, 2, 'the higher of it and 2', 7],
	['average', 7, 2, 'averaged with 2', 4.5],
	['power', 7, 2, 'to the power of 2', 49],
	['round', 7.6, undefined, 'rounded to a whole number', 8],
	['ceil', 7.2, undefined, 'rounded up to a whole number', 8],
	['floor', 7.8, undefined, 'rounded down to a whole number', 7],
	['abs', -7, undefined, 'without its sign', 7],
] as const

/** Holds each operation whose operand can be left out, its English then, and its result from 7. */
export const ABSENT_OPERAND_READINGS = [
	['add', 'plus 0', 7],
	['multiply', 'times 1', 7],
	['divide', 'divided by 1', 7],
	['power', 'to the power of 1', 7],
	['percentage', '0% of it', 0],
	['minimum', 'the lower of it and 0', 0],
	['average', 'averaged with 0', 3.5],
] as const

/** Holds the reviewer messages that must keep asking without an unstated value. */
export const REVIEWER_LOAN_READINGS = [
	...[
		'3 000 000',
		"3'000'000",
		'1 trillion',
		'three trillion',
		'1 quadrillion',
		'1 tn',
		'3 mln',
		'30 lakh',
		'3 crore',
	].map((amount) => ({
		text: `loan: amount ${amount}, income 120000, years 3, collateral 50000`,
		field: 'amount',
	})),
	{ text: 'loan: amount 50000, income 120000, years 3 months, collateral 50000', field: 'years' },
	{ text: 'loan: amount 50000, income 120000, years 3 weeks, collateral 50000', field: 'years' },
	{
		text: 'loan: amount 50000 per month, income 120000, years 3, collateral 50000',
		field: 'amount',
	},
	{ text: 'loan: amount 50000 income 120000 years', field: 'years' },
]

/** Pins the reviewer messages whose unit must not disappear from a claimed value. */
export const UNSTATED_UNITS = [
	{ entity: 'years', text: 'years 3 and a half months' },
	{ entity: 'years', text: 'years 3 months' },
	{ entity: 'years', text: 'years 3 weeks' },
	{ entity: 'amount', text: 'amount 50000 per month' },
]

/** Refuses conjunctions whose next target is not an anchor. */
export const UNBOUND_LINK_READINGS = [
	{ entity: 'amount', text: 'amount 50000 and up' },
	{ entity: 'amount', text: 'amount 50000 and more' },
	{ entity: 'amount', text: 'amount 50000 and change' },
	{ entity: 'amount', text: 'amount 50000 with interest' },
	{ entity: 'income', text: 'income 120000 and rising' },
	{ entity: 'term', text: 'rate term 7 and more 900' },
	{ entity: 'years', text: 'years 3 and' },
	{ entity: 'years', text: 'years 3 with' },
	{ entity: 'years', text: 'years 3 and the' },
	{ entity: 'amount', text: 'amount 50000 and a the income 120000' },
]

/** Refuses a link followed by a numeric occurrence instead of an anchor. */
export const NUMBER_LINK_READINGS = [
	{ entity: 'amount', text: 'amount 5 of 3000000', value: 5, unclaimed: 3000000 },
	{ entity: 'amount', text: 'amount 3 and 5', value: 3, unclaimed: 5 },
	{ entity: 'amount', text: 'amount 50000 and 60000', value: 50000, unclaimed: 60000 },
	{ entity: 'amount', text: 'amount 50000 with a 20000 deposit', value: 50000, unclaimed: 20000 },
	{ entity: 'years', text: 'years 3 and 6 months', value: 3, unclaimed: 6 },
	{ entity: 'amount', text: 'amount 50000 with six', value: 50000, unclaimed: 6 },
]

/** Holds one fixture value that a tested callback replaces. */
export class InterpretFixtureValue<T> {
	#value: T

	constructor(value: T) {
		this.#value = value
	}

	get value(): T {
		return this.#value
	}

	set value(value: T) {
		this.#value = value
	}
}

/** Represents a note stored by the real registry fixture. */
export interface InterpretNoteRecord extends RecordStamp {
	readonly note: string
}

/** Creates a note registry for the generic record manager suite. */
export function createInterpretNotes(): RecordManager<string, InterpretNoteRecord> {
	return new RecordManager<string, InterpretNoteRecord>({ entity: 'Note' })
}

/** Adds a note through the real record manager. */
export function addInterpretNote(
	manager: RecordManager<string, InterpretNoteRecord>,
	id: string,
	note: string,
): InterpretNoteRecord {
	return manager.add(id, note, (stamp, value) => ({
		id: stamp.id,
		note: value,
		version: stamp.version,
		hash: stamp.hash,
	}))
}

/** Builds an interpreter over the shared extraction vocabulary and recipes. */
export function buildCorpusInterpret(recipes = [buildInsuranceRecipe()]): Interpret {
	return new Interpret({ recipes, extractor: createCorpusExtractor() })
}

/** Builds a symbolic definition whose solved total exercises the result narrower. */
export function buildInterpretSolvedDefinition(): ReturnType<typeof createSymbolicDefinition> {
	return createSymbolicDefinition(
		'proof',
		'Proof',
		[
			createEquation(
				'e1',
				createConstant(0),
				createOperation('add', createVariable('x'), createConstant(1)),
				'total',
			),
		],
		{ variables: { x: 5 } },
	)
}

/** Collects the recipes used by the interpreter corpus. */
export function collectInterpretCorpusRecipes(): readonly Recipe[] {
	return [
		buildInterpretRecipe(),
		buildInsuranceRecipe(),
		buildEligibilityRecipe(),
		buildLoanRecipe(),
		buildStatisticsRecipe(),
	]
}

/** Creates an extractor result below the configured confidence gate. */
export function createWeakInterpretExtractor(): ExtractorInterface {
	return {
		extract(): ExtractResult {
			return {
				intent: { action: 'calculate', domain: 'insurance', confidence: 0.1 },
				numbers: [25],
			}
		},
	}
}

/** Creates stage boundary failures used by the orchestrator's error scenarios. */
export function createInterpretStageFailures() {
	return {
		normalizer: {
			normalize() {
				throw new Error('boom')
			},
		},
		extractor: {
			extract() {
				throw new Error('extract boom')
			},
		},
		clarifier: {
			clarify() {
				throw new Error('clarify boom')
			},
		},
		formatter: {
			format() {
				throw new Error('format boom')
			},
		},
		generator: {
			generate() {
				throw new Error('generate boom')
			},
		},
	}
}

/** Renders the unit prefix used by the narrator's keyed formatter fixture. */
export function renderInterpretUnit(value: unknown): string {
	return `unit:${String(value)}`
}

// ── Reason-result narrowing (environment-agnostic) ────────────────────────────

/**
 * Narrows a `reason()` return to a `SymbolicResult` — throws on a batch array
 * or a result of another reasoning, so assertions read the narrowed result
 * with no casts (`.claude/rules/patterns.md` § Validation and contracts).
 *
 * @param result - The single-or-batch return of a `reason()` call
 * @returns The result, narrowed to `SymbolicResult`
 */
export function expectSymbolic(result: ReasonResult | readonly ReasonResult[]): SymbolicResult {
	if (isArray<ReasonResult>(result)) throw new Error('Expected a single result, got a batch array')
	if (result.reasoning !== 'symbolic') {
		throw new Error(`Expected a symbolic result, got "${result.reasoning}"`)
	}
	return result
}

// ── Scale & edge-case fixtures (environment-agnostic) ─────────────────────────

/**
 * Lists the curated JavaScript numeric edge values the numeric-quirk tests probe — signed
 * zero, the safe-integer and representable-magnitude bounds, `EPSILON`, an overflow-scale
 * pair, and the classic `0.1 + 0.2 !== 0.3` floats. Every entry is FINITE; the non-finite
 * cases (`NaN` / `±Infinity`) are named explicitly at their own sites, never smuggled in
 * here. Frozen so a test can share it without risk of mutation.
 */
export const EXTREME_NUMBERS: readonly number[] = Object.freeze([
	0,
	-0,
	1,
	-1,
	Number.MAX_SAFE_INTEGER,
	Number.MIN_SAFE_INTEGER,
	Number.MAX_VALUE,
	Number.MIN_VALUE,
	Number.EPSILON,
	1e308,
	-1e308,
	0.1,
	0.2,
	0.3,
])

/**
 * Lists the curated adversarial / unicode object keys the field-path, subject-key, id, and
 * lookup-table tests probe — the `Object.prototype` / prototype-pollution names, an empty
 * key, a surrogate-pair (astral) key, and two precomposed accented keys (`é` LATIN SMALL
 * LETTER E WITH ACUTE, `Å` LATIN CAPITAL LETTER A WITH RING ABOVE) that are NFC-stable but
 * NFD-labile — decomposing either produces a key the table never wrote — plus a DOTTED key
 * (`'a.b'`) that proves a single-string `FieldPath` is ONE key, never dot-split. Frozen so a
 * test can share it without risk of mutation.
 */
export const TRICKY_KEYS: readonly string[] = Object.freeze([
	'__proto__',
	'constructor',
	'prototype',
	'toString',
	'hasOwnProperty',
	'',
	'\u{1F600}',
	'é',
	'Å',
	'a.b',
])

// ── Interprets fixtures (environment-agnostic) ────────────────────────────────

/** Holds a shape no builder would make, whose default breaks its own bound, so only compiling refuses it. */
export const UNCOMPILABLE_SHAPE: ContractShape = {
	category: 'object',
	properties: {
		a: { category: 'optional', inner: { category: 'number', min: 0 }, default: -5 },
	},
}

/** Holds a shape admitting any field, for a recipe whose test is about something else. */
export const OPEN_SHAPE = objectShape({}, { additionalProperties: true })

/**
 * Builds a small, neutral `Recipe` — a single `value` entity mapping onto a
 * one-factor quantitative definition — the shared fixture the `interprets`
 * validator, helper, stage, and orchestrator tests seed a registry with
 * instead of hand-writing the same literal repeatedly
 * (`.claude/rules/tests.md` § Test contract).
 *
 * @param overrides - Fields merged over the neutral defaults
 * @returns The built recipe
 */
export function buildInterpretRecipe(overrides?: Partial<Recipe>): Recipe {
	return {
		id: 'recipe-1',
		name: 'Arithmetic',
		domain: 'arithmetic',
		intents: ['calculate'],
		mappings: [{ entity: 'value', aliases: ['amount', 'number'], field: 'value' }],
		computations: [],
		definition: createQuantitativeDefinition('recipe-1', 'Arithmetic', [
			createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
		]),
		shape: OPEN_SHAPE,
		...overrides,
	}
}

/**
 * Lists the neutral caller ACTION vocabulary the interprets integration corpus wires
 * into its `Extractor` (`token → action-name`). The redesign has no built-in
 * worldview — every domain/action word a recipe answers
 * to must be supplied here, not baked into core.
 */
export const INTERPRET_ACTIONS: Readonly<Record<string, string>> = Object.freeze({
	calculate: 'calculate',
	check: 'check',
	validate: 'validate',
	compute: 'compute',
})

/**
 * Lists the neutral caller DOMAIN vocabulary the interprets integration corpus wires
 * into its `Extractor` (`domain-name → keyword-list`). A recipe's own `domain`
 * no longer auto-classifies — a caller MUST list each
 * recipe's domain keywords here for domain classification to fire.
 */
export const INTERPRET_DOMAINS: Readonly<Record<string, readonly string[]>> = Object.freeze({
	arithmetic: ['arithmetic'],
	insurance: ['insurance'],
	eligibility: ['eligibility', 'qualifies', 'qualify', 'eligible'],
	loan: ['loan'],
	statistics: ['statistics', 'stats'],
})

/**
 * Creates the corpus `Extractor` every suite that drives the interprets corpus
 * wires — the one assembly of `INTERPRET_ACTIONS` and `INTERPRET_DOMAINS`, so
 * the vocabulary pair cannot drift across the suites that consume it.
 *
 * @returns A fresh `Extractor` over the corpus action and domain vocabularies
 */
export function createCorpusExtractor(): ExtractorInterface {
	return new Extractor({ actions: INTERPRET_ACTIONS, domains: INTERPRET_DOMAINS })
}

/**
 * Builds the auto-insurance corpus recipe — the redesign's terrain-vocabulary
 * analog of scsr's `DEFAULT_TEMPLATES` insurance fixture: a required `age`
 * mapping, `accidents`/`coverage`/`deductible` defaults, and a declarative
 * `monthly = deductible / 12` computation (`createOperation('divide', …)` — the
 * closure-free `ComputedField` replacing scsr's `InferenceRule.compute`).
 *
 * @param overrides - Fields merged over the corpus defaults
 * @returns The built recipe
 */
export function buildInsuranceRecipe(overrides?: Partial<Recipe>): Recipe {
	return {
		id: 'insurance-auto',
		name: 'Auto Insurance',
		domain: 'insurance',
		intents: ['calculate'],
		mappings: [
			{ entity: 'age', aliases: ['years old', 'year old', 'years'], field: 'age' },
			{ entity: 'accidents', aliases: ['accident', 'incidents'], field: 'accidents' },
			{ entity: 'coverage', aliases: ['plan', 'policy'], field: 'coverage' },
		],
		computations: [
			{
				field: 'monthly',
				expression: createOperation('divide', createVariable('deductible'), createConstant(12)),
			},
		],
		definition: createQuantitativeDefinition('insurance-auto', 'Auto Insurance Rate', [
			createFactorGroup('age-group', 'product', [createStaticFactor('age-factor', 1)]),
		]),
		shape: objectShape({
			age: numberShape(),
			accidents: optionalShape(numberShape(), { default: 0 }),
			coverage: optionalShape(stringShape(), { default: 'standard' }),
			deductible: optionalShape(numberShape(), { default: 500 }),
			monthly: optionalShape(numberShape()),
		}),
		...overrides,
	}
}

/**
 * Builds the eligibility corpus recipe — two optional mappings (`age`,
 * `score`) whose aliases exercise fuzzy keyword-proximity assignment against a
 * complex sentence, over an (empty-rule) logical definition.
 *
 * @param overrides - Fields merged over the corpus defaults
 * @returns The built recipe
 */
export function buildEligibilityRecipe(overrides?: Partial<Recipe>): Recipe {
	return {
		id: 'eligibility',
		name: 'Eligibility',
		domain: 'eligibility',
		intents: ['check', 'validate'],
		mappings: [
			{ entity: 'age', aliases: ['years old', 'year old', 'years'], field: 'age' },
			{ entity: 'score', aliases: ['credit score', 'credit', 'rating'], field: 'score' },
		],
		computations: [],
		definition: createLogicalDefinition('eligibility', 'Eligibility', []),
		shape: objectShape({
			age: optionalShape(numberShape()),
			score: optionalShape(numberShape()),
		}),
		...overrides,
	}
}

/**
 * Builds the personal-loan corpus recipe — a distinct `loan` domain used to
 * pin multi-recipe best-match selection (the domain/action pair that scores
 * highest wins; no arbitrary `recipes[0]` fallback).
 *
 * @param overrides - Fields merged over the corpus defaults
 * @returns The built recipe
 */
export function buildLoanRecipe(overrides?: Partial<Recipe>): Recipe {
	return {
		id: 'loan-personal',
		name: 'Personal Loan',
		domain: 'loan',
		intents: ['calculate'],
		mappings: [{ entity: 'amount', aliases: [], field: 'amount' }],
		computations: [],
		definition: createQuantitativeDefinition('loan-personal', 'Personal Loan', [
			createFactorGroup('total', 'sum', [createFieldFactor('amount', 'amount')]),
		]),
		shape: objectShape({ amount: numberShape() }),
		...overrides,
	}
}

/**
 * Builds the statistics corpus recipe — a SINGLE `value` mapping onto an array field,
 * so extraction collects every number and the `Generator` keeps the array as it
 * stands. An aggregate over that array is a
 * `ComputedField` the caller declares through `overrides`.
 *
 * @param overrides - Fields merged over the corpus defaults
 * @returns The built recipe
 */
export function buildStatisticsRecipe(overrides?: Partial<Recipe>): Recipe {
	return {
		id: 'statistics',
		name: 'Statistics',
		domain: 'statistics',
		intents: ['compute'],
		mappings: [{ entity: 'value', aliases: [], field: 'value' }],
		computations: [],
		definition: createQuantitativeDefinition('statistics', 'Statistics', [
			createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
		]),
		shape: objectShape(
			{ value: arrayShape(numberShape()) },
			{ additionalProperties: numberShape() },
		),
		...overrides,
	}
}

/**
 * Builds a minimal, complete-shaped {@link Interpretation} literal — the fixture
 * the `InterpretContext` history/carry-over tests push without running the full
 * orchestrator (`.claude/rules/tests.md` § Test contract). Its single `age`
 * entity and `intent.domain`
 * drive same-domain carry-over reads.
 *
 * @param overrides - Fields merged over the neutral defaults
 * @returns The built interpretation
 */
export function buildInterpretation(overrides?: Partial<Interpretation>): Interpretation {
	return {
		text: 'calculate insurance age 25',
		normalized: 'calculate insurance age 25',
		intent: { action: 'calculate', domain: 'insurance', confidence: 1 },
		entities: [
			{
				name: 'age',
				value: 25,
				provenance: { category: 'extracted', detail: 'keyword' },
				confidence: 1,
			},
		],
		subject: { age: 25 },
		definition: createQuantitativeDefinition('insurance-auto', 'Auto Insurance', [
			createFactorGroup('total', 'sum', [createFieldFactor('age', 'age')]),
		]),
		mappings: [
			{
				field: 'age',
				entity: 'age',
				value: 25,
				provenance: { category: 'extracted' },
				confidence: 1,
			},
		],
		ambiguities: [],
		repairs: [],
		defaulted: [],
		prompt: 'Calculate Auto Insurance with age: 25',
		stages: [],
		failures: [],
		confidence: 1,
		digest: '00000000',
		...overrides,
	}
}

/** Names the symbol the uncloneable-interpretation fixture holds as an entity and a subject value. */
export const UNCLONEABLE_TOKEN: unique symbol = Symbol('k')

/**
 * Builds an {@link Interpretation} whose entity and subject values the host clone refuses: a
 * function, a symbol, and a container holding both.
 *
 * @returns The built interpretation
 */
export function buildUncloneableInterpretation(): Interpretation {
	return buildInterpretation({
		entities: [
			{ name: 'handler', value: Number, provenance: { category: 'extracted' }, confidence: 1 },
			{
				name: 'token',
				value: UNCLONEABLE_TOKEN,
				provenance: { category: 'extracted' },
				confidence: 1,
			},
			{
				name: 'nested',
				value: { callback: Number, list: ['a'] },
				provenance: { category: 'extracted' },
				confidence: 1,
			},
		],
		subject: { age: 25, pick: Number, inner: { token: UNCLONEABLE_TOKEN, list: ['s'] } },
	})
}

/**
 * Reads the value of the entity a name picks out.
 *
 * @param entities - The entities to search
 * @param name - The entity's name
 * @returns The value, or `undefined` when no entity bears the name
 */
export function readEntityValue(entities: readonly Entity[], name: string): unknown {
	return entities.find((entity) => entity.name === name)?.value
}

/**
 * Seeds a REAL {@link InterpretContext} with `previous` — one `.add(...)` call per
 * given {@link Interpretation}, through the class's own public API — the canonical
 * form the `Clarifier` carry-over scenarios seed a real context with
 * (`.claude/rules/tests.md` § Test contract: "Use real implementations and
 * small scenarios"). The real `InterpretContext` flattens
 * `previous`'s entities and exposes them the way the `Clarifier` reads them.
 *
 * @param previous - The prior interpretations to seed, in order
 * @returns A real `InterpretContext`, seeded with `previous`
 */
export function seedInterpretContext(previous: readonly Interpretation[]): InterpretContext {
	const context = new InterpretContext({ history: previous.length })
	for (const interpretation of previous) context.add(interpretation)
	return context
}

/** Pins whole numeric forms: an exact value or an unreadable result, never a part. */
export const WHOLE_NUMBER_FORMS: ReadonlyArray<readonly [string, number | undefined]> =
	Object.freeze([
		['3', 3],
		['3,000,000', 3000000],
		['3.5', 3.5],
		['.5', 0.5],
		['3k', 3000],
		['$3m', 3000000],
		['~3', undefined],
		['3+', undefined],
		['3 thousand', 3000],
		['three thousand', 3000],
		['3 million', 3000000],
		['three million', 3000000],
		['three hundred and five', 305],
		['three point five', 3.5],
		['six and a half', 6.5],
		['3 and a half', 3.5],
		['3 and a half months', 3.5],
		['3 million and a half', undefined],
		['$3m and a half', undefined],
		['three million and a half', undefined],
		['3 million and a quarter', undefined],
		['3k and a half', undefined],
		['0', 0],
		['3 000 000', undefined],
		["3'000'000", undefined],
		['3 000 000', undefined],
		['3 000 000', undefined],
		['3,00,000', undefined],
		['3.000.000', undefined],
		['3trillion', undefined],
		['3mln', undefined],
		['1/2', undefined],
		['3/4', undefined],
		['2½', undefined],
		['3-4', undefined],
		['3 to 4', undefined],
		['3 or 4', undefined],
		['v1.2.3', undefined],
		['2024-01-02', undefined],
		['3/14/2024', undefined],
		['3m', undefined],
		['1e3', undefined],
		['1e-3', undefined],
		['-3', undefined],
		['+3', undefined],
		['−3', undefined],
		['9007199254740993', undefined],
		['one thousand million', undefined],
		['3.4.5', undefined],
	])

/** Distinguishes correction waits from anticipation before an ordinary quantity. */
export const WAIT_READINGS = Object.freeze([
	{ text: '1,861,800 copies — wait, 1,451,900', entity: 'copies', value: undefined },
	{ text: '380 watts — wait, no, 540', entity: 'watts', value: undefined },
	{ text: "I can't wait to start, 5 panels", entity: 'panels', value: 5 },
])

/** Exercises isolated messages and explicitly retained turns on one interpreter. */
export const LOAN_HISTORIES = Object.freeze([
	{ history: undefined, subject: undefined, questions: ['years'], carried: [] },
	{
		history: 16,
		subject: { amount: 50000, income: 120000, years: 5, collateral: 50000 },
		questions: [],
		carried: ['years', 'collateral'],
	},
])

/** Supplies a class-instance error context. */
export class InterpretContextFixture {
	readonly id = 'context'
}

/** Pins the undeclared forms from the reader re-audit. */
export const UNDECLARED_TOKENS = Object.freeze([
	'3lakh',
	'3z',
	'3mn',
	'3T',
	'3_000_000',
	'3|000|000',
	'3:000:000',
	'3*10^6',
	'3^6',
	'3rd',
	'3EUR',
	'3万',
	'36months',
	'50000/month',
	'3/12',
	'3+',
	'100+',
	'.5.2',
	'~3',
	'3cr',
	'3hundred',
	'3xyz',
	'3mo',
	'50000eur',
	'$ 3xyz',
	...Array.from({ length: 32 }, (_, index) => {
		const seed = Math.floor(seededRandom(index + 13)() * 0x100000000)
		const digits = String((seed % 100000) + 1)
		const unknown = String.fromCodePoint(0x400 + (seed % 0x400))
		return [`${digits}${unknown}`, `${unknown}${digits}`, `${digits}_${digits}`]
	}).flat(),
])

/** Pins neighbors outside the declared ends, anchors, and conditional links. */
export const UNDECLARED_NEIGHBORS = Object.freeze([
	'valuers',
	'revalue',
	'for income',
	'per income',
	'with values',
	'and valuable',
	'.',
	'!',
	'?',
	';',
	'. 000 . 000',
	'of 3000000',
	'and 5',
	'and six',
	'with a 20000 deposit',
	'%million',
	'%foo',
	',000,000',
	'.5',
	'5',
	'00 000',
	', 000',
	'* 1000000',
	'1/2',
	'миллиона',
	'(million)',
	'- months',
	'a million',
	'a month',
	'of them',
	'at most',
	'to start',
	'is wrong',
	'百万',
	'éléments',
	'месяца',
	'ヶ月',
	'个月',
	'años',
	'/',
	'=',
	':',
	...'trillion quadrillion quintillion sextillion septillion octillion nonillion decillion undecillion duodecillion googol tn mln lakh lac crore arab kharab'.split(
		' ',
	),
	...Array.from({ length: 32 }, (_, index) => {
		const seed = Math.floor(seededRandom(index + 13)() * 0x100000000)
		return String.fromCodePoint(0x400 + (seed % 0x400))
	}),
])

/** Crosses the neighbor law with literal, spoken, money, scaled, and percent readings. */
export const NEIGHBOR_FORMS = Object.freeze(['3', 'three', '$3', '3k', '3%', '3 million'])

/** Pins lone punctuation and numeric predecessors before an anchored number. */
export const PRECEDING_NEIGHBORS = Object.freeze([
	'1 –',
	'1 -',
	'1 —',
	'1 ~',
	'1',
	'1 /',
	'<',
	'-',
	'10 ^',
	'150',
	'150\t',
	'150\uFEFF',
	'150\u2009',
	'2 *',
	'500 +',
	'$190,000 –',
])

/** Pins exact numeric readings the admission laws must retain. */
export const ADMITTED_NUMBERS = Object.freeze([
	['3,000,000', 3000000],
	['$1.2M', 1200000],
	['50k', 50000],
	['3 mn', 3000000],
	['3 and a half', 3.5],
	['3', 3],
	['.5', 0.5],
	['6.25%', 6.25],
	...Array.from({ length: 32 }, (_, index): ReadonlyArray<readonly [string, number]> => {
		const value = Math.floor(seededRandom(index + 13)() * 999) + 1
		return [
			[String(value), value],
			[`${value}.25`, value + 0.25],
			[`${value}%`, value],
			[`${value},000`, value * 1000],
			[`${value}k`, value * 1000],
			[`$${value}M`, value * 1e6],
			[`USD ${value}bn`, value * 1e9],
			[`${value}ish`, value],
		]
	}).flat(),
] as const)

/** Pins assignments the admission laws must retain. */
export const ADMITTED_CLAIMS = Object.freeze([
	['value 3.', [3]],
	['value 3. Next', [3]],
	['value 3 and a half', [3.5]],
	['amount 50000 and income 120000', [50000, 120000]],
	['amount 50000, income 120000', [50000, 120000]],
	['amount 50000 with an income 120000', [50000, 120000]],
	['value 25, now', [25]],
] as const)

/** Holds readings whose gap is a lone space unit of each class the whitespace test must know. */
export const SPACED_READINGS: readonly string[] = Object.freeze([
	'age 25',
	'age\t25',
	'age\u000b25',
	'age\u000c25',
	`age${String.fromCharCode(0x00a0)}25`,
	`age${String.fromCharCode(0x2003)}25`,
	`age${String.fromCharCode(0x3000, 0x3000)}25`,
	`age${String.fromCharCode(0xfeff)}25`,
	'age   25 and the 3',
	'',
])

/** Holds a short text whose lone `#` between the anchor and the number is neither a space nor an allowed word. */
export const BLOCKED_READING = 'age # 25'

/** Holds a clean reading with spaces at offsets 3 to 5, for a call nested in the blocked reading's compile. */
export const NESTED_READING = 'age   25'

/** Holds readings whose gap is 34 units of one non-ASCII space, past the compiler's 32-unit fallback slice. */
export const WIDE_GAP_READINGS: readonly string[] = Object.freeze(
	[0x00a0, 0x2003, 0x3000].map((code) => `age${String.fromCharCode(code).repeat(34)}25`),
)

/** Holds a text longer than every spaced reading, so a reused compiler meets a shorter text after it. */
export const SPACED_LONG_TEXT: string = Object.freeze([
	'the age is 25 and the score is 720 with an income of 120000 at the rate of 6%',
	'a note: 1 = one, 2 = two, 3 = three, then 4 of the 5 are at the 6',
]).join(`${String.fromCharCode(0x00a0)}\n`)

/** Holds readings that exercise the currency, digit, and word shapes at the start and middle of a text. */
export const STICKY_READINGS: readonly string[] = Object.freeze([
	'$75k at 6%',
	'USD 1,200 and €50 then £.25',
	'twelve thousand five hundred',
	"it's three o'clock at 3.5",
	'.5 and $.25 and US$3',
	'age 25',
])

/** Supplies a callable error context. */
export function createCallableInterpretContext(): (() => void) & { readonly id: string } {
	return Object.assign(() => {}, { id: 'context' })
}

/**
 * Narrows a value generated from a contract to a record, for spreading in a lockstep test.
 *
 * @param value - The generated value
 * @returns The value as a record, or an empty one
 */
export function asRecord(value: unknown): Readonly<Record<string, unknown>> {
	return isRecord(value) ? value : {}
}

/**
 * Removes the `shape` a recipe and its definition hold.
 *
 * @remarks
 * A contract reads a nested `shape` as any JSON value and the guard reads it as a shape, so the
 * lockstep between them holds with those set aside.
 *
 * @param value - The generated value
 * @returns The value with no `shape` key on it or on its definition
 */
export function dropRecipeShapes(value: unknown): unknown {
	if (!isRecord(value)) return value
	const { shape: _shape, ...rest } = value
	if (!isRecord(rest.definition)) return rest
	const { shape: _definitionShape, ...definition } = rest.definition
	return { ...rest, definition }
}

// ── Workshop writing fixtures (environment-agnostic) ──────────────────────────
// An invented community workshop that lends a room for an activity. The definitions, subjects,
// and expectations here are what the writing side's suites run against the real `reason`
// engine; each expectation is written from reason's documented semantics and proved against the
// engine in `tests/setup.test.ts`.

/** Lists the invented activities the workshop will not lend a room for. */
export const WORKSHOP_RESTRICTED: readonly string[] = Object.freeze([
	'kiln firing',
	'torch welding',
	'axe throwing',
	'fire dancing',
	'blade forging',
	'glass blowing',
	'resin casting',
	'acid etching',
	'lead casting',
	'pyrotechnics',
	'chainsaw carving',
	'rope climbing',
	'stilt walking',
	'ice sculpting',
	'solvent painting',
	'ember smoking',
	'anvil striking',
	'lathe turning',
	'saw milling',
	'laser cutting',
	'plasma cutting',
	'bow shooting',
	'sling testing',
	'rocket building',
	'steam pressing',
	'boiler tending',
	'vat dyeing',
	'tar melting',
	'pitch boiling',
	'wax melting',
	'forge welding',
	'flint knapping',
	'cauldron stirring',
	'lantern burning',
	'spark testing',
	'powder mixing',
	'torch juggling',
	'cable swinging',
	'drum roasting',
	'crucible pouring',
])

/** Represents one booking subject with the state each workshop rule is expected to settle on. */
export interface WorkshopCase {
	readonly subject: Subject
	readonly success: boolean
	readonly states: Readonly<Record<string, CheckState>>
	readonly faults: readonly string[]
}

/** Represents one scoring subject with the success and value the engine is expected to return. */
export interface WorkshopScoreCase {
	readonly subject: Subject
	readonly success: boolean
	readonly value: number
}

/** Represents one floor subject with the success and solutions the engine is expected to return. */
export interface WorkshopAreaCase {
	readonly subject: Subject
	readonly success: boolean
	readonly solutions: Readonly<Record<string, number>>
}

/**
 * Builds the workshop booking rules: eight rules whose premises cover a listed comparison, a
 * nested path, a range, an `or`, a `not`, an `implies`, an `xor`, and a rule that reads three
 * conclusions of the others, each with an authored name and description.
 *
 * @returns A fresh logical definition with id `workshop`
 */
export function buildWorkshopRules(): LogicalDefinition {
	return createLogicalDefinition(
		'workshop',
		'Workshop booking',
		[
			createRule(
				'restricted',
				[createAtom('activity', 'any', [...WORKSHOP_RESTRICTED])],
				createAtom('restricted', 'equals', true),
				{
					name: 'Restricted activity',
					description: 'The workshop never lends a room for an activity on its restricted list.',
				},
			),
			createRule(
				'overcap',
				[createAtom(['terms', 'excess'], 'above', 0)],
				createAtom('overcap', 'equals', true),
				{
					name: 'Over capacity',
					description: 'A booking that asks for more places than the room holds is over capacity.',
				},
			),
			createRule(
				'hours',
				[createAtom('start', 'between', [8, 18])],
				createAtom('open', 'equals', true),
				{
					name: 'Opening hours',
					description: 'A booking must start while the workshop is open.',
				},
			),
			createRule(
				'trusted',
				[
					createCompound('or', [
						createAtom('member', 'equals', 'gold'),
						createAtom('score', 'from', 700),
					]),
				],
				createAtom('trusted', 'equals', true),
				{
					name: 'Trusted booker',
					description: 'A gold member, or a booker with a good score, is trusted.',
				},
			),
			createRule(
				'quiet',
				[createCompound('not', [createAtom('noise', 'above', 40)])],
				createAtom('quiet', 'equals', true),
				{
					name: 'Quiet activity',
					description: 'An activity that stays at or under the noise limit is quiet.',
				},
			),
			createRule(
				'paired',
				[
					createCompound('implies', [
						createAtom('tools', 'equals', true),
						createAtom('trained', 'equals', true),
					]),
				],
				createAtom('paired', 'equals', true),
				{
					name: 'Tools with training',
					description: 'A booking that brings tools needs a trained supervisor.',
				},
			),
			createRule(
				'single',
				[
					createCompound('xor', [
						createAtom('morning', 'equals', true),
						createAtom('evening', 'equals', true),
					]),
				],
				createAtom('single', 'equals', true),
				{
					name: 'One session',
					description: 'A booking takes the morning or the evening, never both.',
				},
			),
			createRule(
				'approve',
				[
					createAtom('trusted', 'equals', true),
					createAtom('quiet', 'equals', true),
					createCompound('not', [createAtom('restricted', 'equals', true)]),
					createAtom('cost', 'to', 1250),
				],
				createAtom('approved', 'equals', true),
				{
					name: 'Approval',
					description:
						'A trusted, quiet booking of an unrestricted activity within budget is approved.',
				},
			),
		],
		{ description: 'Decides whether a community workshop lends a room for an activity.' },
	)
}

/** Holds the booking every workshop subject varies: every rule that can hold does. */
export const WORKSHOP_BASE: Subject = {
	activity: 'pottery',
	terms: { excess: 0 },
	start: 10,
	member: 'gold',
	score: 750,
	noise: 30,
	tools: true,
	trained: true,
	morning: true,
	evening: false,
	cost: 1000,
}

/** Holds the states every rule settles on for the base booking. */
export const WORKSHOP_HELD: Readonly<Record<string, CheckState>> = {
	restricted: 'unmet',
	overcap: 'unmet',
	hours: 'met',
	trusted: 'met',
	quiet: 'met',
	paired: 'met',
	single: 'met',
	approve: 'met',
}

/**
 * Names the booking subjects of the workshop rules, each with the states reason's semantics give
 * every rule. `held` is the booking whose approving rules hold and whose two flagging rules
 * (`restricted`, `overcap`) do not, because `approve` reads `not(restricted)` and so cannot hold
 * beside a met `restricted`.
 */
export const WORKSHOP_SUBJECTS: Readonly<Record<string, WorkshopCase>> = {
	held: { subject: WORKSHOP_BASE, success: true, states: WORKSHOP_HELD, faults: [] },
	restricted: {
		subject: { ...WORKSHOP_BASE, activity: 'torch welding' },
		success: true,
		states: { ...WORKSHOP_HELD, restricted: 'met', approve: 'unmet' },
		faults: [],
	},
	overcap: {
		subject: { ...WORKSHOP_BASE, terms: { excess: 4 } },
		success: true,
		states: { ...WORKSHOP_HELD, overcap: 'met' },
		faults: [],
	},
	late: {
		subject: { ...WORKSHOP_BASE, start: 20 },
		success: true,
		states: { ...WORKSHOP_HELD, hours: 'unmet' },
		faults: [],
	},
	loud: {
		subject: { ...WORKSHOP_BASE, noise: 55 },
		success: true,
		states: { ...WORKSHOP_HELD, quiet: 'unmet', approve: 'unmet' },
		faults: [],
	},
	second: {
		subject: { ...WORKSHOP_BASE, member: 'silver', score: 750 },
		success: true,
		states: WORKSHOP_HELD,
		faults: [],
	},
	neither: {
		subject: { ...WORKSHOP_BASE, member: 'silver', score: 400 },
		success: true,
		states: { ...WORKSHOP_HELD, trusted: 'unmet', approve: 'unmet' },
		faults: [],
	},
	vacuous: {
		subject: { ...WORKSHOP_BASE, tools: false, trained: false },
		success: true,
		states: WORKSHOP_HELD,
		faults: [],
	},
	unpaired: {
		subject: { ...WORKSHOP_BASE, tools: true, trained: false },
		success: true,
		states: { ...WORKSHOP_HELD, paired: 'unmet' },
		faults: [],
	},
	double: {
		subject: { ...WORKSHOP_BASE, morning: true, evening: true },
		success: true,
		states: { ...WORKSHOP_HELD, single: 'unmet' },
		faults: [],
	},
	nocost: {
		subject: Object.fromEntries(
			Object.entries(WORKSHOP_BASE).filter(([field]) => field !== 'cost'),
		),
		success: false,
		states: { ...WORKSHOP_HELD, approve: 'unread' },
		faults: ['cost'],
	},
	nonoise: {
		subject: Object.fromEntries(
			Object.entries(WORKSHOP_BASE).filter(([field]) => field !== 'noise'),
		),
		success: false,
		states: { ...WORKSHOP_HELD, quiet: 'unread', approve: 'unread' },
		faults: ['noise'],
	},
}

/**
 * Builds the booking gates: five independent rules, none of which reads what another concludes,
 * so the definition has no goal. Each has an authored name and description.
 *
 * @returns A fresh logical definition with id `gates`
 */
export function buildWorkshopGates(): LogicalDefinition {
	return createLogicalDefinition(
		'gates',
		'Booking gates',
		[
			createRule('early', [createAtom('start', 'below', 10)], createAtom('early', 'equals', true), {
				name: 'Early start',
				description: 'Someone opens the workshop for an early booking.',
			}),
			createRule('noisy', [createAtom('noise', 'above', 40)], createAtom('noisy', 'equals', true), {
				name: 'Loud activity',
				description: 'The neighbors hear about a loud activity.',
			}),
			createRule(
				'costly',
				[createAtom('cost', 'above', 1250)],
				createAtom('costly', 'equals', true),
				{ name: 'High cost', description: 'The treasurer signs a booking with a high cost.' },
			),
			createRule(
				'visitor',
				[createAtom('member', 'equals', 'guest')],
				createAtom('visitor', 'equals', true),
				{ name: 'Visiting booker', description: 'A member stays with a visiting booker.' },
			),
			createRule(
				'crowded',
				[createAtom('guests', 'above', 30)],
				createAtom('crowded', 'equals', true),
				{ name: 'Large party', description: 'A large party takes the hall.' },
			),
		],
		{ description: 'Lists what a booking needs from the workshop.' },
	)
}

/** Holds the booking every gates subject varies: no rule applies. */
export const WORKSHOP_CALM: Subject = {
	start: 12,
	noise: 30,
	cost: 1000,
	member: 'gold',
	guests: 8,
}

/**
 * Names the gates subjects: no rule applies, the last alone applies, others apply and the last
 * does not, all five apply, and two whose missing field leaves a rule unread, the last one and
 * the first.
 */
export const WORKSHOP_GATES: Readonly<Record<string, WorkshopCase>> = {
	calm: {
		subject: WORKSHOP_CALM,
		success: true,
		states: {
			early: 'unmet',
			noisy: 'unmet',
			costly: 'unmet',
			visitor: 'unmet',
			crowded: 'unmet',
		},
		faults: [],
	},
	crowd: {
		subject: { ...WORKSHOP_CALM, guests: 31 },
		success: true,
		states: {
			early: 'unmet',
			noisy: 'unmet',
			costly: 'unmet',
			visitor: 'unmet',
			crowded: 'met',
		},
		faults: [],
	},
	dawn: {
		subject: { ...WORKSHOP_CALM, start: 9, noise: 40.5 },
		success: true,
		states: {
			early: 'met',
			noisy: 'met',
			costly: 'unmet',
			visitor: 'unmet',
			crowded: 'unmet',
		},
		faults: [],
	},
	festival: {
		subject: { start: 9, noise: 55, cost: 2000, member: 'guest', guests: 40 },
		success: true,
		states: { early: 'met', noisy: 'met', costly: 'met', visitor: 'met', crowded: 'met' },
		faults: [],
	},
	noguests: {
		subject: { start: 9, noise: 30, cost: 1000, member: 'gold' },
		success: false,
		states: {
			early: 'met',
			noisy: 'unmet',
			costly: 'unmet',
			visitor: 'unmet',
			crowded: 'unread',
		},
		faults: ['guests'],
	},
	nostart: {
		subject: { noise: 30, cost: 1000, member: 'gold', guests: 40 },
		success: false,
		states: {
			early: 'unread',
			noisy: 'unmet',
			costly: 'unmet',
			visitor: 'unmet',
			crowded: 'met',
		},
		faults: ['start'],
	},
}

/**
 * Builds the booking score: a `sum` group of fees with a field factor, a static factor, and a
 * static factor gated by a membership check, and a `maximum` group whose lookup table has no
 * entry for the `garage` room and no fallback.
 *
 * @returns A fresh quantitative definition with id `score`
 */
export function buildWorkshopScore(): QuantitativeDefinition {
	return createQuantitativeDefinition('score', 'Booking score', [
		createFactorGroup(
			'fees',
			'sum',
			[
				createFieldFactor('base', 'cost', { name: 'Base fee' }),
				createStaticFactor('service', 10, { name: 'Service charge' }),
				createStaticFactor('discount', 25, {
					name: 'Gold bonus',
					checks: [{ field: 'member', operator: 'equals', value: 'gold' }],
				}),
			],
			{ name: 'Fees' },
		),
		createFactorGroup(
			'space',
			'maximum',
			[
				createLookupFactor(
					'room',
					'room',
					{ hall: 30, studio: 20, loft: 15 },
					{ name: 'Room rate' },
				),
			],
			{ name: 'Space' },
		),
	])
}

/**
 * Names the scoring subjects of the booking score. A refused run still returns the `value` it
 * computed, which is no answer: `nocost` leaves the base fee unread and `garage` leaves the
 * `space` group with no value.
 */
export const WORKSHOP_SCORES: Readonly<Record<string, WorkshopScoreCase>> = {
	gold: { subject: { cost: 100, member: 'gold', room: 'hall' }, success: true, value: 165 },
	silver: { subject: { cost: 100, member: 'silver', room: 'studio' }, success: true, value: 130 },
	nocost: { subject: { member: 'gold', room: 'hall' }, success: false, value: 65 },
	garage: { subject: { cost: 100, member: 'gold', room: 'garage' }, success: false, value: 135 },
}

/**
 * Builds the booking fees: a `sum` group with a transformed field factor, a range factor with a
 * fallback, and a required gated factor; a `product` group with a static factor and a lookup
 * factor with a fallback; and a strict `average` group with a gated factor.
 *
 * @returns A fresh quantitative definition with id `fees`
 */
export function buildWorkshopFees(): QuantitativeDefinition {
	return createQuantitativeDefinition(
		'fees',
		'Booking fees',
		[
			createFactorGroup(
				'hire',
				'sum',
				[
					createFieldFactor('rate', ['terms', 'rate'], {
						name: 'Room rate',
						description: 'The hourly rate, for a session of two hours.',
						transforms: [{ operation: 'multiply', operand: 2 }],
					}),
					createRangeFactor(
						'crowd',
						'guests',
						[
							{ bounds: { maximum: 10 }, value: 5 },
							{ bounds: { minimum: 11, maximum: 30 }, value: 12 },
						],
						{
							name: 'Crowd charge',
							fallback: 40,
							transforms: [{ operation: 'multiply', operand: 3 }],
						},
					),
					createStaticFactor('deposit', 50, {
						name: 'Deposit',
						checks: [{ field: 'cost', operator: 'to', value: 1250 }],
						required: true,
					}),
				],
				{ name: 'Hire', description: 'What the room itself costs.' },
			),
			createFactorGroup(
				'share',
				'product',
				[
					createStaticFactor('discount', 0.9, { name: 'Discount' }),
					createLookupFactor(
						'season',
						'season',
						{ peak: 1.5, low: 0.75 },
						{ name: 'Season', fallback: 1 },
					),
				],
				{ name: 'Share' },
			),
			createFactorGroup(
				'extras',
				'average',
				[
					createStaticFactor('tools', 10, {
						name: 'Tool hire',
						checks: [
							{ field: 'tools', operator: 'equals', value: true },
							{ field: 'noise', operator: 'to', value: 40 },
						],
					}),
					createStaticFactor('towels', 20, { name: 'Towels' }),
				],
				{ name: 'Extras', strict: true },
			),
		],
		{ description: 'Prices one booking.' },
	)
}

/**
 * Names the fee subjects: one that takes every entry, one that takes both fallbacks and fails
 * the strict group's gate, one whose required factor is gated out, and one whose range reads no
 * number.
 */
export const WORKSHOP_FEES: Readonly<Record<string, WorkshopScoreCase>> = {
	peak: {
		subject: {
			terms: { rate: 20 },
			guests: 8,
			cost: 1000,
			season: 'peak',
			tools: true,
			noise: 30,
		},
		success: true,
		value: 121.35,
	},
	spare: {
		subject: { terms: { rate: 20 }, guests: 50, cost: 1000, season: 'spring', tools: false },
		success: true,
		value: 210.9,
	},
	costly: {
		subject: {
			terms: { rate: 20 },
			guests: 8,
			cost: 2000,
			season: 'peak',
			tools: true,
			noise: 30,
		},
		success: false,
		value: 71.35,
	},
	crowd: {
		subject: {
			terms: { rate: 20 },
			guests: 'many',
			cost: 1000,
			season: 'peak',
			tools: true,
			noise: 30,
		},
		success: false,
		value: 106.35,
	},
}

/**
 * Builds the floor area: one equation that solves `area` as `width` times `depth`.
 *
 * @returns A fresh symbolic definition with id `area`
 */
export function buildWorkshopArea(): SymbolicDefinition {
	return createSymbolicDefinition('area', 'Floor area', [
		createEquation(
			'area',
			createVariable('area'),
			createOperation('multiply', createVariable('width'), createVariable('depth')),
			'area',
			{ name: 'Floor area', description: 'The floor area is the width times the depth.' },
		),
	])
}

/** Names the floor subjects: one the equation solves and one that leaves `depth` unbound. */
export const WORKSHOP_AREA: Readonly<Record<string, WorkshopAreaCase>> = {
	solved: { subject: { width: 4, depth: 5 }, success: true, solutions: { area: 20 } },
	refused: { subject: { width: 4 }, success: false, solutions: {} },
}

/**
 * Builds the booking facts: a chain of three deductions over a depth of 1, so a forward run
 * derives every step and still hits the cap.
 *
 * @returns A fresh deductive definition with id `facts`
 */
export function buildWorkshopFacts(): DeductiveDefinition {
	return createDeductiveDefinition(
		'facts',
		'Booking facts',
		[createFact('booked', 'booked', ['hall'])],
		[
			createDeduction(
				'staffing',
				[createFact('staffing-premise', 'booked', ['?room'])],
				createFact('staffing-conclusion', 'staffed', ['?room']),
				{ name: 'Staffing' },
			),
			createDeduction(
				'cleaning',
				[createFact('cleaning-premise', 'staffed', ['?room'])],
				createFact('cleaning-conclusion', 'cleaned', ['?room']),
				{ name: 'Cleaning' },
			),
			createDeduction(
				'closing',
				[createFact('closing-premise', 'cleaned', ['?room'])],
				createFact('closing-conclusion', 'closed', ['?room']),
				{ name: 'Closing' },
			),
		],
		{ depth: 1 },
	)
}

/**
 * Builds the workshop quote: a strict group with a base and bounds that holds a weighted lookup with
 * a fallback, a range with overlapping bands, an open one, changes, and bounds, and a required gated
 * factor; a `maximum` group of one open band; and a base, bounds, and a precision of its own.
 *
 * @returns A fresh quantitative definition with id `quote`
 */
export function buildWorkshopQuote(): QuantitativeDefinition {
	return createQuantitativeDefinition(
		'quote',
		'Workshop quote',
		[
			createFactorGroup(
				'hire',
				'sum',
				[
					createLookupFactor(
						'material',
						'material',
						{ oak: 12.5, pine: 8 },
						{ name: 'Material rate', fallback: 6, weight: 2 },
					),
					createRangeFactor(
						'session',
						'hours',
						[
							{ bounds: { maximum: 4 }, value: 30 },
							{ bounds: { minimum: 3, maximum: 8 }, value: 50 },
							{ value: 75 },
						],
						{
							name: 'Session charge',
							transforms: [
								{ operation: 'percentage', operand: 90 },
								{ operation: 'add', operand: 0.4 },
								{ operation: 'ceil' },
							],
							bounds: { minimum: 28, maximum: 60 },
						},
					),
					createStaticFactor('deposit', 50, {
						name: 'Deposit',
						checks: [{ field: 'cost', operator: 'to', value: 1250 }],
						required: true,
					}),
				],
				{ name: 'Hire', base: 5, bounds: { maximum: 500 }, strict: true },
			),
			createFactorGroup(
				'crowd',
				'maximum',
				[
					createRangeFactor('crowd', 'guests', [{ bounds: { minimum: 20 }, value: 15.125 }], {
						name: 'Crowd charge',
						fallback: 0,
					}),
				],
				{ name: 'Crowd' },
			),
		],
		{ description: 'Quotes one booking.', base: 10, bounds: { minimum: 25 }, precision: 2 },
	)
}

/**
 * Names the quote subjects: one that takes the first of two bands that hold it, one that takes the
 * fallbacks and the open band, and one whose required factor is gated out, which leaves the strict
 * group and its base out of the total the refused run still computes.
 */
export const WORKSHOP_QUOTES: Readonly<Record<string, WorkshopScoreCase>> = {
	oak: {
		subject: { material: 'oak', hours: 3, cost: 1000, guests: 25 },
		success: true,
		value: 133.13,
	},
	ash: {
		subject: { material: 'ash', hours: 10, cost: 1000, guests: 5 },
		success: true,
		value: 137,
	},
	costly: {
		subject: { material: 'oak', hours: 3, cost: 2000, guests: 25 },
		success: false,
		value: 25.13,
	},
}

/**
 * Builds the workshop charge: a three-level equation over a seeded variable and a negative constant,
 * and an equation over what the first one solves, rounded to two places.
 *
 * @returns A fresh symbolic definition with id `charge`
 */
export function buildWorkshopCharge(): SymbolicDefinition {
	return createSymbolicDefinition(
		'charge',
		'Workshop charge',
		[
			createEquation(
				'charge',
				createVariable('charge'),
				createOperation(
					'maximum',
					createOperation(
						'divide',
						createOperation('multiply', createVariable('width'), createVariable('depth')),
						createConstant(2),
					),
					createOperation('subtract', createVariable('minimum'), createConstant(-2)),
				),
				'charge',
				{ name: 'Charge', description: 'The charge grows with the floor and has a least value.' },
			),
			createEquation(
				'deposit',
				createVariable('deposit'),
				createOperation('percentage', createVariable('charge'), createConstant(12.5)),
				'deposit',
				{ name: 'Deposit' },
			),
		],
		{ variables: { minimum: 12 }, precision: 2 },
	)
}

/** Names the charge subjects: one the floor decides, one the least charge decides, and one unread. */
export const WORKSHOP_CHARGES: Readonly<Record<string, WorkshopAreaCase>> = {
	floor: {
		subject: { width: 9, depth: 5 },
		success: true,
		solutions: { charge: 22.5, deposit: 2.81 },
	},
	least: {
		subject: { width: 4, depth: 5 },
		success: true,
		solutions: { charge: 14, deposit: 1.75 },
	},
	refused: { subject: { width: 4 }, success: false, solutions: {} },
}

/**
 * Builds the workshop kin: two parents, one less than certain, a deduction over both, and one that
 * also reads the subject's `member`.
 *
 * @param strategy - How the definition's runs reason. Default: `'forward'`
 * @returns A fresh deductive definition with id `kin`
 */
export function buildWorkshopKin(strategy: ChainStrategy = 'forward'): DeductiveDefinition {
	return createDeductiveDefinition(
		'kin',
		'Workshop kin',
		[
			createFact('ab', 'parent', ['alice', 'bob']),
			createFact('bc', 'parent', ['bob', 'cara'], 0.9),
		],
		[
			createDeduction(
				'grandparent',
				[createFact('first', 'parent', ['?x', '?y']), createFact('second', 'parent', ['?y', '?z'])],
				createFact('grandparent-conclusion', 'grandparent', ['?x', '?z']),
				{ name: 'Grandparents', description: 'A parent of a parent.', confidence: 0.95 },
			),
			createDeduction(
				'welcome',
				[
					createFact('elder', 'grandparent', ['?x', '?z']),
					createFact('member', 'has', ['member', 'gold']),
				],
				createFact('welcome-conclusion', 'welcome', ['?x']),
				{ name: 'Welcome' },
			),
		],
		{ strategy },
	)
}

/**
 * Holds the domain words the workshop definitions need, keyed by `formatField`, so the array path
 * `['terms', 'excess']` is `terms.excess`. The `member` label keeps its odd casing on purpose, as
 * the `welcome` sentence does.
 */
export const WORKSHOP_GLOSSARY: {
	readonly labels: Readonly<Record<string, string>>
	readonly units: Readonly<Record<string, string>>
	readonly values: Readonly<Record<string, string>>
	readonly formats: Readonly<Record<string, Intl.NumberFormatOptions>>
	readonly predicates: Readonly<Record<string, string>>
} = {
	labels: {
		activity: 'activity',
		'terms.excess': 'places over capacity',
		'terms.rate': 'hourly rate',
		guests: 'guest count',
		season: 'season',
		start: 'start hour',
		member: 'wOrkshop tier',
		score: 'booking score',
		noise: 'noise level',
		tools: 'tools brought',
		trained: 'trained supervisor',
		morning: 'morning session',
		evening: 'evening session',
		cost: 'cost',
		room: 'room',
		width: 'width',
		depth: 'depth',
		area: 'floor area',
		trusted: 'trusted booker',
		quiet: 'quiet activity',
		restricted: 'restricted activity',
		material: 'material',
		hours: 'hours booked',
		charge: 'charge',
		deposit: 'deposit',
		minimum: 'least fee',
	},
	units: {
		cost: 'money',
		'terms.excess': 'money',
		'terms.rate': 'money',
		noise: 'decibel',
		start: 'plain',
		score: 'count',
		guests: 'count',
		hours: 'count',
		charge: 'money',
		deposit: 'money',
	},
	values: { score: 'count', fees: 'money', quote: 'money' },
	formats: {
		money: { style: 'currency', currency: 'USD' },
		decibel: { maximumFractionDigits: 1 },
	},
	predicates: {
		booked: '{{1}} is booked',
		staffed: '{{1}} is staffed',
		cleaned: '{{1}} is cleaned',
		closed: '{{1}} is closed',
		parent: '{{1}} is a parent of {{2}}',
		grandparent: '{{1}} is a grandparent of {{2}}',
		welcome: '{{1}} is wELCOME',
	},
}

/** Represents one connective with one operand count it allows. */
export type WorkshopShape = readonly [LogicalOperator, number]

/** Lists the connectives with each operand count they allow: `not` one, the rest two, and `and`/`or` three too. */
export const WORKSHOP_SHAPES: readonly [WorkshopShape, ...WorkshopShape[]] = [
	['not', 1],
	['implies', 2],
	['xor', 2],
	['and', 2],
	['and', 3],
	['or', 2],
	['or', 3],
]

/** Names the three fields the expression trees read, each as `field equals true`. */
export const WORKSHOP_TREE_FIELDS: readonly [string, ...string[]] = ['a', 'b', 'c']

/** Holds the seed the depth-3 expression trees are drawn under. */
export const WORKSHOP_TREE_SEED = 20260101

/** Holds how many depth-3 expression trees are drawn. */
export const WORKSHOP_TREE_DRAWS = 200

/**
 * Collects the display path of every atom an expression reads, in extraction order.
 *
 * @param expression - The expression to read
 * @returns One display path per atom
 */
export function collectExpressionFields(expression: Expression): readonly string[] {
	return extractAtoms(expression).map((atom) => formatField(atom.check.field))
}

/**
 * Collects the connective of every compound in an expression, outermost first.
 *
 * @param expression - The expression to read
 * @returns One connective per compound, repeats included
 */
export function collectConnectives(expression: Expression): readonly LogicalOperator[] {
	return expression.form === 'atom'
		? []
		: [expression.operator, ...expression.operands.flatMap(collectConnectives)]
}

/**
 * Measures how many connectives deep an expression nests.
 *
 * @param expression - The expression to measure
 * @returns Zero for an atom, otherwise one more than the deepest operand
 */
export function measureDepth(expression: Expression): number {
	return expression.form === 'atom' ? 0 : 1 + Math.max(...expression.operands.map(measureDepth))
}

/**
 * Lists the ordered operand tuples of one size over a pool, none reading a field twice.
 *
 * @param pool - The expressions an operand is drawn from
 * @param size - The operand count
 * @returns Every ordered tuple of that size whose operands read disjoint fields
 */
export function listOperandTuples(
	pool: readonly Expression[],
	size: number,
): ReadonlyArray<readonly Expression[]> {
	if (size === 0) return [[]]
	return listOperandTuples(pool, size - 1).flatMap((tuple) => {
		const used = new Set(tuple.flatMap(collectExpressionFields))
		return pool
			.filter((operand) => !collectExpressionFields(operand).some((field) => used.has(field)))
			.map((operand) => [...tuple, operand])
	})
}

/**
 * Combines a pool of expressions under every connective at every arity it allows, keeping the
 * compounds that hold at least one operand of `deep`.
 *
 * @param pool - The expressions an operand is drawn from
 * @param deep - The members of the pool a compound must hold at least one of
 * @returns Every such compound, no field read twice in one
 */
export function combineExpressions(
	pool: readonly Expression[],
	deep: readonly Expression[],
): readonly Expression[] {
	return WORKSHOP_SHAPES.flatMap(([operator, size]) =>
		listOperandTuples(pool, size)
			.filter((tuple) => tuple.some((operand) => deep.includes(operand)))
			.map((tuple) => createCompound(operator, tuple)),
	)
}

/**
 * Picks one member of a non-empty list from a random source.
 *
 * @param list - The members to pick from
 * @param next - The random source, returning values in `[0, 1)`
 * @returns The picked member
 */
export function pickMember<T>(list: readonly [T, ...T[]], next: () => number): T {
	return list[Math.floor(next() * list.length)] ?? list[0]
}

/**
 * Draws an expression of exactly the given depth over the tree fields, reading a field more than
 * once where the depth needs it.
 *
 * @param next - The random source, returning values in `[0, 1)`
 * @param depth - The number of connectives the deepest path nests
 * @returns The drawn expression
 */
export function drawExpression(next: () => number, depth: number): Expression {
	if (depth === 0) return createAtom(pickMember(WORKSHOP_TREE_FIELDS, next), 'equals', true)
	const [operator, size] = pickMember(WORKSHOP_SHAPES, next)
	return createCompound(
		operator,
		Array.from({ length: size }, (_, index) =>
			drawExpression(next, index === 0 ? depth - 1 : Math.floor(next() * depth)),
		),
	)
}

/**
 * Builds the expression trees the writing side's pairing is proved on: every tree of depth 1 and
 * 2 that reads each of three atoms at most once, then the seeded draws of depth 3, each wrapped
 * as a one-rule definition whose rule has an authored name.
 *
 * @returns The definitions, depth 1 first, then depth 2, then the draws
 */
export function buildExpressionTrees(): readonly LogicalDefinition[] {
	const atoms = WORKSHOP_TREE_FIELDS.map((field) => createAtom(field, 'equals', true))
	const first = combineExpressions(atoms, atoms)
	const second = combineExpressions([...atoms, ...first], first)
	const next = seededRandom(WORKSHOP_TREE_SEED)
	const third = Array.from({ length: WORKSHOP_TREE_DRAWS }, () => drawExpression(next, 3))
	return [...first, ...second, ...third].map((expression, index) =>
		createLogicalDefinition(`tree${String(index)}`, `Tree ${String(index)}`, [
			createRule('rule', [expression], createAtom('out', 'equals', true), {
				name: `Tree rule ${String(index)}`,
			}),
		]),
	)
}

/**
 * Collects every assignment of `a`, `b`, and `c` to `true`, `false`, or absent.
 *
 * @returns The subjects, with an absent field left off the subject
 */
export function collectTreeSubjects(): readonly Subject[] {
	const readings = [true, false, undefined]
	return Array.from({ length: readings.length ** WORKSHOP_TREE_FIELDS.length }, (_, number) =>
		Object.fromEntries(
			WORKSHOP_TREE_FIELDS.flatMap((field, index) => {
				const reading = readings[Math.floor(number / readings.length ** index) % readings.length]
				return reading === undefined ? [] : [[field, reading]]
			}),
		),
	)
}

/** Lists the operations that read no right side. */
export const SYMBOLIC_UNARY: readonly MathOperation[] = ['round', 'ceil', 'floor', 'abs']

/** Lists the leaves the symbolic trees are built of: two variables, a constant, and a negative one. */
export const SYMBOLIC_LEAVES: readonly [SymbolicExpression, ...SymbolicExpression[]] = [
	createVariable('a'),
	createVariable('b'),
	createConstant(2.5),
	createConstant(-3),
]

/**
 * Builds one operation over two operands, the second left out where the operation reads none.
 *
 * @param operator - The operation
 * @param left - The first operand
 * @param right - The second operand
 * @returns The operation
 */
export function buildSymbolicNode(
	operator: MathOperation,
	left: SymbolicExpression,
	right: SymbolicExpression,
): SymbolicExpression {
	return SYMBOLIC_UNARY.includes(operator)
		? createOperation(operator, left)
		: createOperation(operator, left, right)
}

/**
 * Measures how many operations deep a symbolic tree nests.
 *
 * @param tree - The tree to measure
 * @returns Zero for a leaf, otherwise one more than the deeper operand
 */
export function measureTree(tree: SymbolicExpression): number {
	if (tree.form !== 'operation') return 0
	const right = tree.right === undefined ? 0 : measureTree(tree.right)
	return 1 + Math.max(measureTree(tree.left), right)
}

/**
 * Draws a symbolic tree of exactly the given depth.
 *
 * @param next - The random source, returning values in `[0, 1)`
 * @param depth - The number of operations the deepest path nests
 * @returns The drawn tree
 */
export function drawSymbolicTree(next: () => number, depth: number): SymbolicExpression {
	if (depth === 0) return pickMember(SYMBOLIC_LEAVES, next)
	const operator = pickMember(MATH_OPERATIONS, next)
	const deep = drawSymbolicTree(next, depth - 1)
	const other = drawSymbolicTree(next, Math.floor(next() * depth))
	return SYMBOLIC_UNARY.includes(operator) || next() < 0.5
		? buildSymbolicNode(operator, deep, other)
		: buildSymbolicNode(operator, other, deep)
}

/**
 * Builds the trees an equation's text is proved on: each leaf, every operation over every pair of
 * leaves, every operation inside every operation on each side, and the seeded draws of depth 3.
 *
 * @returns The trees, shallowest first
 */
export function buildSymbolicTrees(): readonly SymbolicExpression[] {
	const [a, b] = [createVariable('a'), createVariable('b')]
	const first = MATH_OPERATIONS.flatMap((operator) =>
		SYMBOLIC_LEAVES.flatMap((left) =>
			SYMBOLIC_UNARY.includes(operator)
				? [createOperation(operator, left)]
				: SYMBOLIC_LEAVES.map((right) => createOperation(operator, left, right)),
		),
	)
	const second = MATH_OPERATIONS.flatMap((operator) =>
		MATH_OPERATIONS.flatMap((inner) => {
			const nested = buildSymbolicNode(inner, a, b)
			return SYMBOLIC_UNARY.includes(operator)
				? [createOperation(operator, nested)]
				: [createOperation(operator, nested, a), createOperation(operator, a, nested)]
		}),
	)
	const next = seededRandom(WORKSHOP_TREE_SEED)
	const third = Array.from({ length: WORKSHOP_TREE_DRAWS }, () => drawSymbolicTree(next, 3))
	return [...SYMBOLIC_LEAVES, ...first, ...second, ...third]
}

/** Holds each operation's English as an equation prints it, the operands captured, the left one first unless it says so. */
export const SIDE_READINGS: ReadonlyArray<
	readonly [operator: MathOperation, pattern: RegExp, swapped?: true]
> = [
	['add', /^(.+) \+ (.+)$/u],
	['subtract', /^(.+) - (.+)$/u],
	['multiply', /^(.+) × (.+)$/u],
	['divide', /^(.+) ÷ (.+)$/u],
	['percentage', /^(.+)% of (.+)$/u, true],
	['minimum', /^the lower of (.+) and (.+)$/u],
	['maximum', /^the higher of (.+) and (.+)$/u],
	['average', /^the average of (.+) and (.+)$/u],
	['power', /^(.+) to the power of (.+)$/u],
	['round', /^(.+) rounded to a whole number$/u],
	['ceil', /^(.+) rounded up to a whole number$/u],
	['floor', /^(.+) rounded down to a whole number$/u],
	['abs', /^the absolute value of (.+)$/u],
]

/**
 * Splits a text at its outermost parentheses, each group standing as `§` and its position.
 *
 * @param text - The text to split
 * @returns The text with a mark for each group, and the groups' own texts in order
 */
export function splitGroups(text: string): {
	readonly flat: string
	readonly groups: readonly string[]
} {
	const depths = [...text].map((_mark, index) => {
		const before = [...text.slice(0, index + 1)]
		return (
			before.filter((mark) => mark === '(').length - before.filter((mark) => mark === ')').length
		)
	})
	const marks = [...text]
	const opens = marks.flatMap((mark, index) => (mark === '(' && depths[index] === 1 ? [index] : []))
	const closes = marks.flatMap((mark, index) =>
		mark === ')' && depths[index] === 0 ? [index] : [],
	)
	const groups = opens.map((open, index) => text.slice(open + 1, closes[index]))
	const outside = [0, ...closes.map((close) => close + 1)].map((start, index) =>
		text.slice(start, opens[index]),
	)
	return {
		flat: outside
			.map((part, index) => (index < groups.length ? `${part}§${String(index)}` : part))
			.join(''),
		groups,
	}
}

/**
 * Parses one side of an equation's text back into its tree, sharing nothing with what wrote it.
 *
 * @param text - The side's text
 * @param names - Each variable's name by its label
 * @returns The tree, or `undefined` when the text has no reading or more than one
 */
export function parseSide(
	text: string,
	names: ReadonlyMap<string, string>,
): SymbolicExpression | undefined {
	const { flat, groups } = splitGroups(text)
	const whole = /^§(\d+)$/u.exec(flat)?.[1]
	if (whole !== undefined) return parseSide(groups[Number(whole)] ?? '', names)
	const readings = SIDE_READINGS.filter(([, pattern]) => pattern.test(flat))
	if (readings.length > 1) return undefined
	const [reading] = readings
	if (reading === undefined) {
		const name = names.get(flat)
		if (name !== undefined) return createVariable(name)
		return /^-?\d+(?:\.\d+)?$/u.test(flat) ? createConstant(Number(flat)) : undefined
	}
	const [operator, pattern, swapped] = reading
	const parts = [...(pattern.exec(flat) ?? [])].slice(1).map((part) => {
		const mark = /^§(\d+)$/u.exec(part)?.[1]
		return parseSide(mark === undefined ? part : `(${groups[Number(mark)] ?? ''})`, names)
	})
	const [left, right] = swapped === true ? parts.toReversed() : parts
	if (left === undefined) return undefined
	if (SYMBOLIC_UNARY.includes(operator)) return createOperation(operator, left)
	return right === undefined ? undefined : createOperation(operator, left, right)
}

/** Holds each change's English as a worksheet prints it, with the arithmetic the English states. */
export const CHANGE_READINGS: ReadonlyArray<
	readonly [pattern: RegExp, compute: (value: number, operand: number) => number]
> = [
	[/^plus (.+)$/u, (value, operand) => value + operand],
	[/^minus (.+)$/u, (value, operand) => value - operand],
	[/^times (.+)$/u, (value, operand) => value * operand],
	[/^divided by (.+)$/u, (value, operand) => value / operand],
	[/^(.+)% of it$/u, (value, operand) => (value * operand) / 100],
	[/^the lower of it and (.+)$/u, (value, operand) => (value < operand ? value : operand)],
	[/^the higher of it and (.+)$/u, (value, operand) => (value > operand ? value : operand)],
	[/^averaged with (.+)$/u, (value, operand) => (value + operand) / 2],
	[/^to the power of (.+)$/u, (value, operand) => value ** operand],
	[/^rounded to a whole number$/u, (value) => Math.floor(value + 0.5)],
	[/^rounded up to a whole number$/u, (value) => -Math.floor(-value)],
	[/^rounded down to a whole number$/u, (value) => -Math.ceil(-value)],
	[/^without its sign$/u, (value) => (value < 0 ? -value : value)],
]

/**
 * Computes what a worksheet's changes line says a number becomes.
 *
 * @param raw - The number before its changes
 * @param changes - The changes, joined by `, then `
 * @returns The number after them, or `NaN` when a change has no reading or more than one
 */
export function computeChanges(raw: number, changes: string): number {
	return changes.split(', then ').reduce((value, change) => {
		const readings = CHANGE_READINGS.filter(([pattern]) => pattern.test(change))
		const [reading] = readings
		if (reading === undefined || readings.length > 1) return Number.NaN
		const [pattern, compute] = reading
		return compute(value, Number(pattern.exec(change)?.[1]))
	}, raw)
}

/**
 * Parses a range's text into its inclusive ends.
 *
 * @param text - The range as a band or a bounds line prints it, its numbers plain
 * @returns The ends, an open one absent, or `undefined` when the text is no range
 */
export function parseWordedRange(text: string): Bounds | undefined {
	if (text === 'any value') return {}
	const least = /^at least (.+)$/u.exec(text)?.[1]
	if (least !== undefined) return { minimum: Number(least) }
	const most = /^at most (.+)$/u.exec(text)?.[1]
	if (most !== undefined) return { maximum: Number(most) }
	const ends = /^(.+) to (.+)$/u.exec(text)
	return ends === null ? undefined : { minimum: Number(ends[1]), maximum: Number(ends[2]) }
}

/**
 * Parses a quoted member at the start of a text, sharing nothing with what wrote it.
 *
 * @param text - The text to read
 * @param open - The mark that opens a member
 * @param close - The mark that closes one; a backslash stands before each one inside it
 * @returns The member and the text after it, or `undefined` when no closed member opens the text
 */
export function parseQuotedMember(
	text: string,
	open: string,
	close: string,
): { readonly member: string; readonly rest: string } | undefined {
	if (!text.startsWith(open)) return undefined
	const body = text.slice(open.length)
	const inner = close.replace(/[$()*+.?[\\\]^{|}]/gu, '\\$&')
	const read = new RegExp(`^((?:\\\\[\\s\\S]|(?!${inner})[^\\\\])*)${inner}`, 'u').exec(body)
	if (read === null) return undefined
	return {
		member: (read[1] ?? '').replace(/\\([\s\S])/gu, '$1'),
		rest: body.slice(read[0].length),
	}
}

/**
 * Parses a list's text back into its members, sharing nothing with what wrote it.
 *
 * @remarks
 * A list is quoted whole, or split at its joining texts where no member needed a quote. A blank
 * member is quoted in either.
 *
 * @param text - The list's text
 * @param joins - The texts the locale puts between members, longest first
 * @param open - The mark that opens a quoted member
 * @param close - The mark that closes one
 * @returns The members
 */
export function parseListText(
	text: string,
	joins: readonly string[],
	open: string,
	close: string,
): readonly string[] {
	const quoted = parseQuotedMember(text, open, close)
	const join = joins.find((entry) => quoted?.rest.startsWith(entry) === true)
	if (quoted !== undefined && quoted.rest === '') return [quoted.member]
	if (quoted !== undefined && join !== undefined) {
		return [quoted.member, ...parseListText(quoted.rest.slice(join.length), joins, open, close)]
	}
	const cuts = joins
		.map((entry) => ({ entry, at: text.indexOf(entry) }))
		.filter(({ at }) => at >= 0)
		.toSorted((a, b) => a.at - b.at || b.entry.length - a.entry.length)
	const [cut] = cuts
	if (cut === undefined) return [text]
	return [
		text.slice(0, cut.at),
		...parseListText(text.slice(cut.at + cut.entry.length), joins, open, close),
	]
}

/** Lists members a list must stay readable with: held marks, joining texts, backslashes, and blanks. */
export const QUOTED_LISTS: ReadonlyArray<readonly string[]> = [
	['"a', 'b"'],
	['a or b'],
	['a', 'b'],
	['x", "y'],
	['x', 'y'],
	['x", "y', 'z'],
	['x" or "y'],
	['bob', 'q", "r'],
	['a\\', 'b'],
	['a\\', 'b"'],
	['a\\"', 'b"'],
	['\\', '"'],
	['\\"'],
	['"'],
	['""', 'a'],
	['', 'a'],
	['', '"'],
	['a, b', 'c\\'],
	['a u otro'],
	['a', 'otro'],
	['siete u ocho', 'x'],
	['a e hijo'],
	['a oder b', 'c"'],
	['a、b', 'c"'],
	['aまたはb', 'c'],
	['»a', 'b«'],
	['a>', '<b'],
	["it's", "x', 'y"],
]

/** Lists the shipped quote and reworded ones, each with the marks that open and close a member. */
export const QUOTE_FRAMES: ReadonlyArray<readonly [frame: string, open: string, close: string]> = [
	['"{{value}}"', '"', '"'],
	['«{{value}}»', '«', '»'],
	["'{{value}}'", "'", "'"],
	['<<{{value}}>>', '<<', '>>'],
]

/** Lists the bands a drawn table is built of: two-sided, open on each side, open on both, and inverted. */
export const TABLE_BANDS: readonly [
	Pick<FactorRange, 'bounds'>,
	...Array<Pick<FactorRange, 'bounds'>>,
] = [
	{ bounds: { minimum: 0, maximum: 4 } },
	{ bounds: { minimum: 3, maximum: 8 } },
	{ bounds: { minimum: 6 } },
	{ bounds: { maximum: 2 } },
	{ bounds: { minimum: 5, maximum: 5 } },
	{ bounds: { minimum: 9, maximum: 1 } },
	{ bounds: {} },
	{},
]

/**
 * Builds the range factors the guide's table is proved on: seeded draws of up to four bands, some
 * with a fallback, each as a definition of its one factor over the field `n`.
 *
 * @returns The definitions
 */
export function buildBandTables(): readonly QuantitativeDefinition[] {
	const next = seededRandom(WORKSHOP_TREE_SEED)
	return Array.from({ length: WORKSHOP_TREE_DRAWS }, (_, number) => {
		const bands = Array.from({ length: 1 + Math.floor(next() * 4) }, (__, index) => ({
			...pickMember(TABLE_BANDS, next),
			value: 10 * (index + 1) + next(),
		}))
		return createQuantitativeDefinition(`table${String(number)}`, 'Table', [
			createFactorGroup('group', 'sum', [
				createRangeFactor('band', 'n', bands, next() < 0.5 ? { fallback: 99.5 } : {}),
			]),
		])
	})
}

// ── Family fixtures (environment-agnostic) ───────────────────────────────────
// The invented workshop's qualification, rating, and program over the real
// `@orkestrel/qualifier`, `@orkestrel/rater`, and `@orkestrel/program`. Each expectation is
// written from the packages' documented semantics and proved against the engine that owns it in
// `tests/setup.test.ts`.

/** Lists the invented activities the family workshop will not lend a room for. */
export const FAMILY_RESTRICTED: readonly string[] = Object.freeze([
	'torch welding',
	'axe throwing',
	'glass blowing',
])

/** Holds the booking every family subject varies: every ruling is unmet and every line rates. */
export const FAMILY_BASE: Subject = {
	activity: 'pottery',
	guests: 8,
	staff: 2,
	start: 10,
	noise: 30,
	tools: true,
	trained: true,
	member: 'gold',
	score: 750,
	room: 'studio',
	cost: 1000,
}

/** Holds the state each family ruling settles on for the base booking: every one unmet. */
export const FAMILY_UNMET: Readonly<Record<string, CheckState>> = {
	restricted: 'unmet',
	crowded: 'unmet',
	afterhours: 'unmet',
	noisy: 'unmet',
	untrained: 'unmet',
	visitor: 'unmet',
	unstaffed: 'unmet',
	perk: 'unmet',
}

/** Holds the scope eligibilities of a booking no met scoped ruling names: none, so every scope is open. */
export const FAMILY_OPEN: Readonly<Record<string, Eligibility>> = {}

/**
 * Copies a subject without one field, so the rules and lines that read it cannot.
 *
 * @param subject - The subject to copy
 * @param field - The field to leave out
 * @returns A fresh subject with no such field
 */
export function buildFamilyWithout(subject: Subject, field: string): Subject {
	return Object.fromEntries(Object.entries(subject).filter(([name]) => name !== field))
}

/**
 * Builds the family qualification: a quantitative `load` pass whose number the logical `gates`
 * pass reads, and eight named rules, each with a ruling. The rulings cover each effect, two
 * scopes (`rent` and `deposit`, which are also the rating's line ids), a message with a
 * `{{activity}}` slot, a rule description with a `{{guests}}` slot, and a rule under a `not` over
 * an `or`, an `or`, an `implies`, and an `xor`. No `shape` is declared.
 *
 * @returns A fresh qualification definition with id `qualification`
 */
export function buildFamilyQualification(): QualificationDefinition {
	const load = createQuantitativeDefinition(
		'load',
		'Booking load',
		[
			createFactorGroup(
				'amount',
				'sum',
				[
					createFieldFactor('guests', 'guests', { name: 'Guests' }),
					createFieldFactor('staff', 'staff', {
						name: 'Staff',
						transforms: [{ operation: 'multiply', operand: -2 }],
					}),
				],
				{ name: 'Amount' },
			),
		],
		{ description: 'Counts the guests a booking brings beyond what its staff can hold.' },
	)
	const gates = createLogicalDefinition(
		'gates',
		'Booking gates',
		[
			createRule(
				'restricted',
				[createAtom('activity', 'any', [...FAMILY_RESTRICTED])],
				createAtom('restricted', 'equals', true),
				{
					name: 'Restricted activity',
					description: 'The workshop never lends a room for an activity on its restricted list.',
				},
			),
			createRule(
				'crowded',
				[createAtom(['qualification', 'load'], 'above', 10)],
				createAtom('crowded', 'equals', true),
				{
					name: 'Crowded booking',
					description: 'A party of {{guests}} needs more hands than the room has.',
				},
			),
			createRule(
				'afterhours',
				[createAtom('start', 'above', 18)],
				createAtom('afterhours', 'equals', true),
				{ name: 'After hours', description: 'A booking that starts after the workshop closes.' },
			),
			createRule('noisy', [createAtom('noise', 'above', 40)], createAtom('noisy', 'equals', true), {
				name: 'Loud activity',
				description: 'The neighbors hear about a loud activity.',
			}),
			createRule(
				'untrained',
				[
					createCompound('not', [
						createCompound('or', [
							createAtom('trained', 'equals', true),
							createAtom('tools', 'equals', false),
						]),
					]),
				],
				createAtom('untrained', 'equals', true),
				{
					name: 'Tools without training',
					description: 'A booking that brings tools and no trained supervisor.',
				},
			),
			createRule(
				'visitor',
				[
					createCompound('or', [
						createAtom('member', 'equals', 'guest'),
						createAtom('score', 'below', 400),
					]),
				],
				createAtom('visitor', 'equals', true),
				{
					name: 'Visiting booker',
					description: 'A guest, or a booker with a low score, is a visitor.',
				},
			),
			createRule(
				'unstaffed',
				[
					createCompound('implies', [
						createAtom('guests', 'above', 0),
						createAtom('staff', 'below', 1),
					]),
				],
				createAtom('unstaffed', 'equals', true),
				{
					name: 'Guests without staff',
					description: 'Guests arrive and no staff member is there to meet them.',
				},
			),
			createRule(
				'perk',
				[
					createCompound('xor', [
						createAtom('member', 'equals', 'gold'),
						createAtom('tools', 'equals', true),
					]),
				],
				createAtom('perk', 'equals', true),
				{
					name: 'Bench slot',
					description: 'A gold member or a booking with tools, never both, takes the bench slot.',
				},
			),
		],
		{ description: 'Lists what the workshop checks in a booking.' },
	)
	return createQualificationDefinition('qualification', 'Booking qualification', [load, gates], {
		description: 'Decides whether the workshop takes a booking.',
		rulings: [
			createRuling('restricted', 'gates', 'restricted', 'restriction', {
				message: 'The workshop does not lend a room for {{activity}}.',
			}),
			createRuling('crowded', 'gates', 'crowded', 'referral'),
			createRuling('afterhours', 'gates', 'afterhours', 'restriction', {
				scope: 'rent',
				message: 'The room cannot be rented after 18:00.',
			}),
			createRuling('noisy', 'gates', 'noisy', 'condition', {
				scope: 'rent',
				message: 'Neighbours must be told.',
			}),
			createRuling('untrained', 'gates', 'untrained', 'referral', {
				scope: 'deposit',
				message: 'A person must review the deposit.',
			}),
			createRuling('visitor', 'gates', 'visitor', 'condition'),
			createRuling('unstaffed', 'gates', 'unstaffed', 'restriction', { scope: 'deposit' }),
			createRuling('perk', 'gates', 'perk', 'condition', { message: 'The bench slot is held.' }),
		],
	})
}

/**
 * Names the booking subjects of the family qualification, each with the eligibility, each scope's
 * eligibility, each finding's state, the messages of the findings that are met, whether the run
 * succeeds, the inputs it could not read, and the `load` it derives. A scope appears only
 * where a met scoped ruling names it, and a missing scope is `eligible`. `unread` leaves
 * `noisy` unread, and `refused` fails the `load` pass, so `crowded` and `unstaffed` read nothing.
 * No `shape` is declared, so no subject is refused at a door.
 */
export const FAMILY_SUBJECTS: Readonly<
	Record<
		string,
		{
			readonly subject: Subject
			readonly eligibility: Eligibility
			readonly scopes: Readonly<Record<string, Eligibility>>
			readonly states: Readonly<Record<string, CheckState>>
			readonly messages: Readonly<Record<string, string>>
			readonly success: boolean
			readonly faults: readonly string[]
			readonly load?: number
		}
	>
> = {
	standing: {
		subject: FAMILY_BASE,
		eligibility: 'eligible',
		scopes: FAMILY_OPEN,
		states: FAMILY_UNMET,
		messages: {},
		success: true,
		faults: [],
		load: 4,
	},
	restricted: {
		subject: { ...FAMILY_BASE, activity: 'torch welding' },
		eligibility: 'ineligible',
		scopes: FAMILY_OPEN,
		states: { ...FAMILY_UNMET, restricted: 'met' },
		messages: { restricted: 'The workshop does not lend a room for torch welding.' },
		success: true,
		faults: [],
		load: 4,
	},
	referred: {
		subject: { ...FAMILY_BASE, guests: 20 },
		eligibility: 'referral',
		scopes: FAMILY_OPEN,
		states: { ...FAMILY_UNMET, crowded: 'met' },
		messages: {},
		success: true,
		faults: [],
		load: 16,
	},
	loud: {
		subject: { ...FAMILY_BASE, noise: 55 },
		eligibility: 'eligible',
		scopes: { rent: 'eligible' },
		states: { ...FAMILY_UNMET, noisy: 'met' },
		messages: { noisy: 'Neighbours must be told.' },
		success: true,
		faults: [],
		load: 4,
	},
	late: {
		subject: { ...FAMILY_BASE, start: 20 },
		eligibility: 'eligible',
		scopes: { rent: 'ineligible' },
		states: { ...FAMILY_UNMET, afterhours: 'met' },
		messages: { afterhours: 'The room cannot be rented after 18:00.' },
		success: true,
		faults: [],
		load: 4,
	},
	untrained: {
		subject: { ...FAMILY_BASE, trained: false },
		eligibility: 'eligible',
		scopes: { deposit: 'referral' },
		states: { ...FAMILY_UNMET, untrained: 'met' },
		messages: { untrained: 'A person must review the deposit.' },
		success: true,
		faults: [],
		load: 4,
	},
	unstaffed: {
		subject: { ...FAMILY_BASE, staff: 0 },
		eligibility: 'eligible',
		scopes: { deposit: 'ineligible' },
		states: { ...FAMILY_UNMET, unstaffed: 'met' },
		messages: {},
		success: true,
		faults: [],
		load: 8,
	},
	visitor: {
		subject: { ...FAMILY_BASE, member: 'guest', tools: false },
		eligibility: 'eligible',
		scopes: FAMILY_OPEN,
		states: { ...FAMILY_UNMET, visitor: 'met' },
		messages: {},
		success: true,
		faults: [],
		load: 4,
	},
	perk: {
		subject: { ...FAMILY_BASE, member: 'silver' },
		eligibility: 'eligible',
		scopes: FAMILY_OPEN,
		states: { ...FAMILY_UNMET, perk: 'met' },
		messages: { perk: 'The bench slot is held.' },
		success: true,
		faults: [],
		load: 4,
	},
	unread: {
		subject: buildFamilyWithout(FAMILY_BASE, 'noise'),
		eligibility: 'referral',
		scopes: FAMILY_OPEN,
		states: { ...FAMILY_UNMET, noisy: 'unread' },
		messages: {},
		success: false,
		faults: ['noise'],
		load: 4,
	},
	refused: {
		subject: buildFamilyWithout(FAMILY_BASE, 'guests'),
		eligibility: 'referral',
		scopes: FAMILY_OPEN,
		states: { ...FAMILY_UNMET, crowded: 'unread', unstaffed: 'unread' },
		messages: {},
		success: false,
		faults: ['guests'],
	},
}

/**
 * Builds the family rating: a lookup line whose `fallback` equals its `studio` entry, a line with
 * transforms and bounds, and a line whose required factor a booking over the cost limit fails.
 * The line ids are the scopes the qualification names.
 *
 * @returns A fresh rating definition with id `rating`
 */
export function buildFamilyRating(): RatingDefinition {
	return buildRatingDefinition(
		'rating',
		'Booking rating',
		[
			buildLineDefinition(
				'rent',
				'Room rent',
				createQuantitativeDefinition('rentRate', 'Room rate', [
					createFactorGroup(
						'hire',
						'sum',
						[
							createLookupFactor(
								'room',
								'room',
								{ hall: 120, studio: 80, loft: 60 },
								{ name: 'Room rate', fallback: 80 },
							),
						],
						{ name: 'Hire' },
					),
				]),
				{ description: 'What the room costs for the booking.' },
			),
			buildLineDefinition(
				'fee',
				'Guest fee',
				createQuantitativeDefinition('feeRate', 'Guest rate', [
					createFactorGroup(
						'heads',
						'sum',
						[
							createFieldFactor('guests', 'guests', {
								name: 'Per guest',
								transforms: [
									{ operation: 'multiply', operand: 2 },
									{ operation: 'add', operand: 10 },
								],
								bounds: { minimum: 20, maximum: 100 },
							}),
						],
						{ name: 'Heads' },
					),
				]),
			),
			buildLineDefinition(
				'deposit',
				'Deposit',
				createQuantitativeDefinition('depositRate', 'Deposit rate', [
					createFactorGroup(
						'hold',
						'sum',
						[
							createStaticFactor('deposit', 50, {
								name: 'Deposit',
								checks: [{ field: 'cost', operator: 'to', value: 1250 }],
								required: true,
							}),
						],
						{ name: 'Hold' },
					),
				]),
			),
		],
		{ description: 'Prices one booking.' },
	)
}

/**
 * Names the rating subjects, each with the amount of every line that rates, the inputs it could
 * not read, and the total. A line that cannot rate has no key in `amounts`, and a total is absent
 * while any line fails. `attic` takes the lookup's fallback, which equals the `studio` entry.
 */
export const FAMILY_RATINGS: Readonly<
	Record<
		string,
		{
			readonly subject: Subject
			readonly success: boolean
			readonly amounts: Readonly<Record<string, number>>
			readonly faults: readonly string[]
			readonly total?: number
		}
	>
> = {
	standing: {
		subject: FAMILY_BASE,
		success: true,
		amounts: { rent: 80, fee: 26, deposit: 50 },
		faults: [],
		total: 156,
	},
	attic: {
		subject: { ...FAMILY_BASE, room: 'attic' },
		success: true,
		amounts: { rent: 80, fee: 26, deposit: 50 },
		faults: [],
		total: 156,
	},
	hall: {
		subject: { ...FAMILY_BASE, room: 'hall', guests: 50 },
		success: true,
		amounts: { rent: 120, fee: 100, deposit: 50 },
		faults: [],
		total: 270,
	},
	small: {
		subject: { ...FAMILY_BASE, room: 'loft', guests: 1 },
		success: true,
		amounts: { rent: 60, fee: 20, deposit: 50 },
		faults: [],
		total: 130,
	},
	costly: {
		subject: { ...FAMILY_BASE, cost: 2000 },
		success: false,
		amounts: { rent: 80, fee: 26 },
		faults: [],
	},
	noroom: {
		subject: buildFamilyWithout(FAMILY_BASE, 'room'),
		success: false,
		amounts: { fee: 26, deposit: 50 },
		faults: ['room'],
	},
}

/**
 * Builds the family program over the family qualification and rating: two notices (`closing`, and
 * `due` under the `rent` scope with a `{{room}}` slot), an authority whose `heavy` rule is a limit
 * on a rated total above 200, and no shape.
 *
 * @returns A fresh program definition with id `program`
 */
export function buildFamilyProgram(): ProgramDefinition {
	return buildProgramDefinition(
		'program',
		'Booking program',
		buildFamilyQualification(),
		buildFamilyRating(),
		{
			description: 'Takes a booking from qualification to a decision.',
			notices: [
				buildNotice('closing', 'The workshop closes at 18:00.'),
				buildNotice('due', 'Rent for {{room}} is due on arrival.', { scope: 'rent' }),
			],
			authority: createLogicalDefinition(
				'authority',
				'Booking authority',
				[
					createRule(
						'heavy',
						[
							createCompound('and', [
								createAtom(['outcome', 'rated'], 'equals', true),
								createAtom(['outcome', 'total'], 'above', 200),
							]),
						],
						createAtom('limited', 'equals', true),
						{
							name: 'Heavy booking',
							description: 'A rated total above 200 needs a manual decision.',
						},
					),
				],
				{ description: 'Decides what the workshop does with a rated booking.' },
			),
		},
	)
}

/**
 * Names the program subjects, each with the eligibility, status, disposition, determinations, success,
 * rated total, and inputs it could not read. An absent `disposition` is expected where the key is
 * missing. All six statuses are reached: `standing` and `heavy` are `eligible`, `denied` is
 * `ineligible`, `submitted` and `reviewed` are `referral`, `loud` and `late` are `conditional`,
 * `costly` is `unrated`, and `unread` is `incomplete`. `heavy` has a limit and so no disposition,
 * `reviewed` has a scoped referral and so a disposition with a `referral` status, and `unread` and
 * `costly` fail and decide nothing.
 */
export const FAMILY_PROGRAMS: Readonly<
	Record<
		string,
		{
			readonly subject: Subject
			readonly eligibility: Eligibility
			readonly status: Status
			readonly disposition?: Disposition
			readonly determinations: ReadonlyArray<{
				readonly id: string
				readonly effect: 'notice' | 'limit'
				readonly scope?: string
				readonly message: string
			}>
			readonly success: boolean
			readonly faults: readonly string[]
			readonly total?: number
		}
	>
> = {
	standing: {
		subject: FAMILY_BASE,
		eligibility: 'eligible',
		status: 'eligible',
		disposition: 'approved',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: true,
		faults: [],
		total: 156,
	},
	denied: {
		subject: { ...FAMILY_BASE, activity: 'torch welding' },
		eligibility: 'ineligible',
		status: 'ineligible',
		disposition: 'denied',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: true,
		faults: [],
	},
	submitted: {
		subject: { ...FAMILY_BASE, guests: 20 },
		eligibility: 'referral',
		status: 'referral',
		disposition: 'submitted',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: true,
		faults: [],
	},
	reviewed: {
		subject: { ...FAMILY_BASE, trained: false },
		eligibility: 'eligible',
		status: 'referral',
		disposition: 'approved',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: true,
		faults: [],
		total: 106,
	},
	loud: {
		subject: { ...FAMILY_BASE, noise: 55 },
		eligibility: 'eligible',
		status: 'conditional',
		disposition: 'approved',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: true,
		faults: [],
		total: 156,
	},
	late: {
		subject: { ...FAMILY_BASE, start: 20 },
		eligibility: 'eligible',
		status: 'conditional',
		disposition: 'approved',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: true,
		faults: [],
		total: 76,
	},
	costly: {
		subject: { ...FAMILY_BASE, cost: 2000 },
		eligibility: 'eligible',
		status: 'unrated',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: false,
		faults: [],
	},
	unread: {
		subject: buildFamilyWithout(FAMILY_BASE, 'noise'),
		eligibility: 'referral',
		status: 'incomplete',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for studio is due on arrival.',
			},
		],
		success: false,
		faults: ['noise'],
	},
	heavy: {
		subject: { ...FAMILY_BASE, room: 'hall', guests: 50, staff: 22 },
		eligibility: 'eligible',
		status: 'eligible',
		determinations: [
			{ id: 'closing', effect: 'notice', message: 'The workshop closes at 18:00.' },
			{
				id: 'due',
				effect: 'notice',
				scope: 'rent',
				message: 'Rent for hall is due on arrival.',
			},
			{
				id: 'heavy',
				effect: 'limit',
				message: 'A rated total above 200 needs a manual decision.',
			},
		],
		success: true,
		faults: [],
		total: 270,
	},
}

/**
 * Holds the domain words the family definitions need, keyed by `formatField`: a label and a unit
 * for every field the qualification, rating, and authority read, the `load` the first pass derives
 * as `qualification.load`, and the authority's `outcome.rated` and `outcome.total`; a unit for the
 * rating and each line's rate under its definition id; and a name for the `rent` scope. The
 * `deposit` scope has no entry, because the rating line of that id names it.
 */
export const FAMILY_GLOSSARY: {
	readonly labels: Readonly<Record<string, string>>
	readonly units: Readonly<Record<string, string>>
	readonly values: Readonly<Record<string, string>>
	readonly formats: Readonly<Record<string, Intl.NumberFormatOptions>>
	readonly scopes: Readonly<Record<string, string>>
} = {
	labels: {
		activity: 'activity',
		guests: 'guest count',
		staff: 'staff on hand',
		start: 'start hour',
		noise: 'noise level',
		tools: 'tools brought',
		trained: 'trained supervisor',
		member: 'workshop tier',
		score: 'booking score',
		room: 'room',
		cost: 'cost',
		'qualification.load': 'booking load',
		'outcome.rated': 'booking rated',
		'outcome.total': 'rated total',
	},
	units: {
		guests: 'count',
		staff: 'count',
		start: 'plain',
		noise: 'decibel',
		score: 'count',
		cost: 'money',
		'qualification.load': 'count',
		'outcome.total': 'money',
	},
	values: {
		rating: 'money',
		rentRate: 'money',
		feeRate: 'money',
		depositRate: 'money',
	},
	formats: {
		money: { style: 'currency', currency: 'USD' },
		decibel: { maximumFractionDigits: 1 },
	},
	scopes: { rent: 'room rent' },
}

/**
 * Qualifies every depth 1, 2, and 3 expression tree against each subject, each tree as a one-ruling
 * qualification whose ruling is a restriction on the tree's one rule. Each definition is frozen, so
 * the qualifier validates it one time however many subjects it meets.
 *
 * @param subjects - The subjects to qualify, every assignment of the trees' three fields when omitted
 * @returns Per tree and subject, the frozen tree, the subject, and the qualifier's own finding
 */
export function collectFamilyFindings(
	subjects: readonly Subject[] = collectTreeSubjects(),
): ReadonlyArray<{
	readonly tree: LogicalDefinition
	readonly subject: Subject
	readonly finding: Finding
}> {
	const qualifier = createQualifier()
	const findings = buildExpressionTrees().flatMap((tree) => {
		const definition = freezeFixture(
			createQualificationDefinition(`qualify-${tree.id}`, tree.name, [tree], {
				rulings: [createRuling('ruling', tree.id, 'rule', 'restriction')],
			}),
		)
		return subjects.flatMap((subject) => {
			const [finding] = qualifier.qualify(subject, definition).findings
			return finding === undefined ? [] : [{ tree, subject, finding }]
		})
	})
	qualifier.destroy()
	return findings
}

/** Names the members a result's list of text sits under that `FAMILY_WORDED` replaces entry by entry. */
export const FAMILY_WORDED_LISTS: readonly string[] = ['trace']

/** Names the members of a worksheet step that `FAMILY_WORDED` replaces, the rest being data. */
export const FAMILY_WORDED_STEPS: readonly string[] = ['name']

/**
 * Names the members `FAMILY_WORDED` leaves alone: the subject's own values, and a refusal's
 * `message`, which is a thrown error's own.
 */
export const FAMILY_KEPT_KEYS: readonly string[] = ['actual', 'expected', 'message']

/**
 * Replaces the worded members of a result's member with other text of the same shape and count.
 *
 * @param key - The member's name
 * @param member - The member's value
 * @param path - The member's path, which the replacement text names
 * @returns The member, reworded where it is worded
 */
export function buildFamilyMember(key: string, member: unknown, path: string): unknown {
	if (FAMILY_KEPT_KEYS.includes(key)) return member
	if (FAMILY_WORDED_LISTS.includes(key) && isArray(member)) {
		return member.map((entry, index) =>
			typeof entry === 'string' ? `reworded ${path}.${String(index)}` : entry,
		)
	}
	if (key === 'steps' && isArray(member)) {
		return member.map((step, index) =>
			isRecord(step)
				? Object.fromEntries(
						Object.entries(step).map(([name, value]) => [
							name,
							FAMILY_WORDED_STEPS.includes(name) && typeof value === 'string'
								? `reworded ${path}.${String(index)}.${name}`
								: value,
						]),
					)
				: step,
		)
	}
	return buildFamilyWording(member, path)
}

/**
 * Replaces every worded member of a result, at any depth, with other text of the same shape and
 * count: each text of a `trace` list, and the `name` of each worksheet step. A subject's own
 * `actual` and `expected` values stay, and so do a message's parts and a thrown error's message.
 *
 * @param value - The result, or a part of one
 * @param path - Where the value sits, which the replacement text names
 * @returns A fresh value of the same shape, with the worded members reworded
 */
export function buildFamilyWording(value: unknown, path = ''): unknown {
	if (isArray(value)) {
		return value.map((entry, index) => buildFamilyWording(entry, `${path}.${String(index)}`))
	}
	if (!isRecord(value)) return value
	return Object.fromEntries(
		Object.entries(value).map(([key, member]) => [
			key,
			buildFamilyMember(key, member, `${path}.${key}`),
		]),
	)
}

/**
 * Rewords a qualification result.
 *
 * @param result - The result to reword
 * @returns A fresh result with every worded member replaced
 */
export function buildFamilyWordedQualification(result: QualificationResult): QualificationResult {
	const worded = buildFamilyWording(result)
	if (!isQualificationResult(worded)) throw new Error('Expected a reworded qualification result')
	return worded
}

/**
 * Rewords a rating result.
 *
 * @param result - The result to reword
 * @returns A fresh result with every worded member replaced
 */
export function buildFamilyWordedRating(result: RatingResult): RatingResult {
	const worded = buildFamilyWording(result)
	if (!isRatingResult(worded)) throw new Error('Expected a reworded rating result')
	return worded
}

/**
 * Rewords a program result.
 *
 * @param result - The result to reword
 * @returns A fresh result with every worded member replaced
 */
export function buildFamilyWordedProgram(result: ProgramResult): ProgramResult {
	const worded = buildFamilyWording(result)
	if (!isProgramResult(worded)) throw new Error('Expected a reworded program result')
	return worded
}

/** Holds the reworders of the three results: each replaces every worded member and no other. */
export const FAMILY_WORDED = {
	qualification: buildFamilyWordedQualification,
	rating: buildFamilyWordedRating,
	program: buildFamilyWordedProgram,
}

/**
 * Collects every leaf of a value with the path that reaches it, so two values can be compared
 * leaf by leaf.
 *
 * @param value - The value to read
 * @param path - Where the value sits
 * @returns One pair per scalar leaf, in order
 */
export function collectFamilyLeaves(
	value: unknown,
	path = '',
): ReadonlyArray<readonly [string, unknown]> {
	if (isArray(value)) {
		return value.flatMap((entry, index) => collectFamilyLeaves(entry, `${path}.${String(index)}`))
	}
	if (isRecord(value)) {
		return Object.entries(value).flatMap(([key, member]) =>
			collectFamilyLeaves(member, `${path}.${key}`),
		)
	}
	return [[path, value]]
}

/** Matches the path of a leaf that `FAMILY_WORDED` replaces: a trace entry, or a step's name. */
export const FAMILY_WORDED_PATH = /\.trace\.\d+$|\.steps\.\d+\.name$/

/** Joins a message's parts, each slot as the value it holds. */
export function renderFamilyMessage(message: ReadonlyArray<string | FamilySlot>): string {
	return message.map((part) => (typeof part === 'string' ? part : String(part.actual))).join('')
}

/** Collects every text and summary of an account's lines, at any depth. */
export function collectWrittenTexts(account: Account): readonly string[] {
	const lines = [...account.lines]
	for (const line of lines) lines.push(...line.lines)
	return lines.flatMap(({ text, summary }) => [text, summary])
}

/** Creates a reasoner that answers as another does, with members of its answer replaced. */
export function createAnsweringReasoner(
	reasoner: ReasonerInterface,
	answer: object,
): ReasonerInterface {
	return {
		id: reasoner.id,
		reasoning: reasoner.reasoning,
		supports: (definition) => reasoner.supports(definition),
		validate: (definition) => reasoner.validate(definition),
		reason: (subject, definition) =>
			invokeUnchecked<ReasonResult>(Object, Object.assign, [
				{},
				reasoner.reason(subject, definition),
				answer,
			]),
	}
}

/**
 * Lists the distinct texts of a list, sorted.
 *
 * @param values - The texts to read
 * @returns Each text once, in sorted order
 */
export function collectFamilyUnique(values: readonly string[]): readonly string[] {
	return [...new Set(values)].toSorted()
}

/**
 * Lists the effects of the rulings that carry a scope, or of those that carry none, sorted.
 *
 * @param rulings - The rulings to read
 * @param scoped - If `true`, the rulings with a scope; if `false`, those without
 * @returns One effect per ruling, repeats included
 */
export function collectFamilyEffects(
	rulings: ReadonlyArray<{ readonly scope?: string; readonly effect: string }>,
	scoped: boolean,
): readonly string[] {
	return rulings
		.filter((ruling) => (ruling.scope !== undefined) === scoped)
		.map((ruling) => ruling.effect)
		.toSorted()
}

/**
 * Collects the connective of every compound in the premises of one rule, found by id.
 *
 * @param passes - The logical passes to search
 * @param id - The rule's id
 * @returns The connectives outermost first, or none when no pass holds the rule
 */
export function collectFamilyConnectives(
	passes: readonly LogicalDefinition[],
	id: string,
): readonly LogicalOperator[] {
	return passes.flatMap((pass) =>
		pass.rules
			.filter((rule) => rule.id === id)
			.flatMap((rule) => rule.premises.flatMap(collectConnectives)),
	)
}

/**
 * Collects the display path of every field a quantitative definition reads: each factor's source
 * and each of its checks. A logical definition reads through its atoms, so it yields none here.
 *
 * @param definition - The definition to read
 * @returns One display path per read, in order
 */
export function collectFamilySources(definition: Definition): readonly string[] {
	return definition.reasoning === 'quantitative'
		? definition.groups
				.flatMap((group) => group.factors)
				.flatMap((factor) => [
					...(factor.source.origin === 'static' ? [] : [formatField(factor.source.field)]),
					...(factor.checks ?? []).map((check) => formatField(check.field)),
				])
		: []
}

// ── Continuing and building on earlier work ───────────────────────────────────

/**
 * Freezes a value and everything it reaches, so a write anywhere under it throws.
 *
 * @param value - The value to freeze
 * @returns The same value, frozen
 */
export function freezeFixture<T>(value: T): T {
	if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value
	Object.freeze(value)
	for (const member of Object.values(value)) freezeFixture(member)
	return value
}

/** Lists the turns a continuation is read over: each corpus recipe stated, left open, and unmatched. */
export const CONTINUED_TURNS: readonly string[] = Object.freeze([
	'calculate insurance age 25',
	'calculate insurance accidents 2',
	'calculate insurance 25',
	'calculate insurance',
	'check eligibility score 720',
	'check eligibility',
	'calculate loan amount 5000',
	'calculate loan',
	'compute statistics value 10 and value 20',
	'compute statistics',
	'calculate arithmetic value 42',
	'calculate arithmetic',
	'hello there',
])

/** Holds the values each continued turn gives the turns after it; a turn named in none gives none. */
export const CONTINUED_VALUES: Readonly<Record<string, readonly unknown[]>> = {
	'calculate insurance age 25': [25],
	'calculate insurance accidents 2': [2],
	'check eligibility score 720': [720],
	'calculate loan amount 5000': [5000],
	'compute statistics value 10 and value 20': [[10, 20]],
	'calculate arithmetic value 42': [42],
}

/** Lists the turns a history holds beside a continuation, whose values it must not carry. */
export const DISTRACTING_TURNS: readonly string[] = Object.freeze([
	'calculate insurance age 99 and accidents 7',
	'check eligibility score 11 and age 12',
	'calculate loan amount 1',
	'compute statistics value 7',
	'calculate arithmetic value 8',
])

/** Holds a recipe whose shape defaults a nested field that no mapping names, and computes another. */
export function buildTermsRecipe(): Recipe {
	return buildInsuranceRecipe({
		mappings: [{ entity: 'age', aliases: [], field: 'age' }],
		computations: [
			{
				field: ['terms', 'total'],
				expression: createOperation('multiply', createVariable('terms.months'), createConstant(2)),
			},
		],
		shape: objectShape({
			age: numberShape(),
			terms: optionalShape(
				objectShape({
					months: optionalShape(numberShape(), { default: 12 }),
					total: optionalShape(numberShape()),
				}),
				{ default: { months: 12 } },
			),
		}),
	})
}

/** Builds an entity a text states, as an exact anchor assigns it. */
export function buildStatedEntity(name: string, value: unknown, span?: TextSpan): Entity {
	return {
		name,
		value,
		provenance: { category: 'extracted', detail: 'keyword' },
		confidence: 1,
		...(span === undefined ? {} : { span }),
	}
}

/** Builds an entity an amendment supplies, as the amended interpretation holds it. */
export function buildProposedEntity(name: string, value: unknown, field?: FieldPath): Entity {
	return {
		name,
		...(field === undefined ? {} : { field }),
		value,
		provenance: { category: 'proposed' },
		confidence: 1,
	}
}

/** Builds an entity a turn carried from the one before it. */
export function buildCarriedEntity(name: string, value: unknown): Entity {
	return { name, value, provenance: { category: 'carried' }, confidence: 0.7 }
}

/** Builds an entity a turn carried that an amendment of an earlier turn supplied. */
export function buildSuppliedEntity(name: string, value: unknown, field?: FieldPath): Entity {
	return {
		name,
		...(field === undefined ? {} : { field }),
		value,
		provenance: { category: 'carried', detail: 'proposed' },
		confidence: 0.7,
	}
}

/** Holds the amendment the supplied turns continue from: a mapped, a defaulted, and a computed name. */
export const SUPPLIED_AMENDMENT: Amendment = {
	entities: [
		{ name: 'accidents', value: 3 },
		{ name: 'deductible', value: 1200 },
		{ name: 'monthly', value: 55 },
	],
}

/**
 * Lists the turns continued from {@link SUPPLIED_AMENDMENT}, each with the entities it and the turn
 * after it carry, its questions with their candidates, and the subject of the turn after it.
 */
export const SUPPLIED_TURNS: ReadonlyArray<{
	readonly name: string
	readonly text: string
	readonly carried: readonly Entity[]
	readonly open: ReadonlyArray<readonly [field: FieldPath, candidates: readonly string[]]>
	readonly again: readonly Entity[]
	readonly accidents: number
}> = [
	{
		name: 'restates nothing',
		text: 'calculate insurance',
		carried: [
			buildCarriedEntity('age', 25),
			buildSuppliedEntity('accidents', 3),
			buildSuppliedEntity('deductible', 1200, ['deductible']),
			buildSuppliedEntity('monthly', 55, 'monthly'),
		],
		open: [],
		again: [
			buildCarriedEntity('age', 25),
			buildSuppliedEntity('accidents', 3),
			buildSuppliedEntity('deductible', 1200, ['deductible']),
			buildSuppliedEntity('monthly', 55, 'monthly'),
		],
		accidents: 3,
	},
	{
		name: 'restates a supplied value',
		text: 'calculate insurance accidents 1',
		carried: [
			buildCarriedEntity('age', 25),
			buildSuppliedEntity('deductible', 1200, ['deductible']),
			buildSuppliedEntity('monthly', 55, 'monthly'),
		],
		open: [],
		again: [
			buildCarriedEntity('age', 25),
			buildCarriedEntity('accidents', 1),
			buildSuppliedEntity('deductible', 1200, ['deductible']),
			buildSuppliedEntity('monthly', 55, 'monthly'),
		],
		accidents: 1,
	},
	{
		name: 'holds an unclaimed number',
		text: 'calculate insurance 7',
		carried: [
			buildCarriedEntity('age', 25),
			buildSuppliedEntity('accidents', 3),
			buildSuppliedEntity('deductible', 1200, ['deductible']),
			buildSuppliedEntity('monthly', 55, 'monthly'),
		],
		open: [
			['age', ['7']],
			['accidents', ['7']],
			['coverage', ['7']],
		],
		again: [
			buildCarriedEntity('age', 25),
			buildSuppliedEntity('accidents', 3),
			buildSuppliedEntity('deductible', 1200, ['deductible']),
			buildSuppliedEntity('monthly', 55, 'monthly'),
		],
		accidents: 3,
	},
]

/**
 * Lists the amendments, each with what clarify must be handed: the entities stated, the entities
 * left to carry, and the numbers nobody claims, all written out by hand.
 */
export const AMENDED_TURNS: ReadonlyArray<{
	readonly name: string
	readonly recipe: () => Recipe
	readonly earlier?: string
	readonly text: string
	readonly amendment: Amendment
	readonly stated: readonly Entity[]
	readonly carried: readonly Entity[]
	readonly unclaimed: ReadonlyArray<number | string>
	readonly open: readonly FieldPath[]
}> = [
	{
		name: 'nothing',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25',
		amendment: {},
		stated: [buildStatedEntity('age', 25, { start: 24, end: 26 })],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a value replaced, whose number stays claimed',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25 and accidents 2',
		amendment: { entities: [{ name: 'accidents', value: 3 }] },
		stated: [
			buildStatedEntity('age', 25, { start: 24, end: 26 }),
			buildProposedEntity('accidents', 3),
		],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a value confirmed',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25',
		amendment: { entities: [{ name: 'age', value: 25 }] },
		stated: [buildProposedEntity('age', 25)],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a defaulted value added',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25',
		amendment: { entities: [{ name: 'coverage', value: 'gold' }] },
		stated: [
			buildStatedEntity('age', 25, { start: 24, end: 26 }),
			buildProposedEntity('coverage', 'gold'),
		],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a value withdrawn, whose number is free again',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25 and accidents 2',
		amendment: { removed: ['accidents'] },
		stated: [buildStatedEntity('age', 25, { start: 24, end: 26 })],
		carried: [],
		unclaimed: [2],
		open: ['accidents', 'coverage'],
	},
	{
		name: 'a value withdrawn, whose number the reader sets aside as a person’s age',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25',
		amendment: { removed: ['age'] },
		stated: [],
		carried: [],
		unclaimed: [],
		open: ['age'],
	},
	{
		name: 'a value withdrawn beside one that claims an equal number',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25 and accidents 3 and coverage 3',
		amendment: { entities: [{ name: 'accidents', value: 3 }], removed: ['coverage'] },
		stated: [
			buildStatedEntity('age', 25, { start: 24, end: 26 }),
			buildProposedEntity('accidents', 3),
		],
		carried: [],
		unclaimed: [3],
		open: ['coverage'],
	},
	{
		name: 'an open question answered by a number no anchor claimed',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance 25',
		amendment: { entities: [{ name: 'age', value: 25 }] },
		stated: [buildProposedEntity('age', 25)],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'an open question answered by another number',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance 25',
		amendment: { entities: [{ name: 'age', value: 30 }] },
		stated: [buildProposedEntity('age', 30)],
		carried: [],
		unclaimed: [25],
		open: ['accidents', 'coverage'],
	},
	{
		name: 'a default withdrawn, which the door fills again',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25',
		amendment: { removed: ['coverage'] },
		stated: [buildStatedEntity('age', 25, { start: 24, end: 26 })],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a computed value replaced on the field the recipe computes',
		recipe: buildTermsRecipe,
		text: 'calculate insurance age 25',
		amendment: { entities: [{ name: 'terms.total', value: 5 }] },
		stated: [
			buildStatedEntity('age', 25, { start: 24, end: 26 }),
			buildProposedEntity('terms.total', 5, ['terms', 'total']),
		],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a value the shape refuses',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25',
		amendment: { entities: [{ name: 'age', value: ['25'] }] },
		stated: [buildProposedEntity('age', ['25'])],
		carried: [],
		unclaimed: [],
		open: ['age'],
	},
	{
		name: 'a value under a name the recipe gives nothing',
		recipe: buildInsuranceRecipe,
		text: 'calculate insurance age 25',
		amendment: { entities: [{ name: 'colour', value: 'red' }] },
		stated: [
			buildStatedEntity('age', 25, { start: 24, end: 26 }),
			buildProposedEntity('colour', 'red'),
		],
		carried: [],
		unclaimed: [],
		open: [['colour']],
	},
	{
		name: 'a value beside one the turn carried',
		recipe: buildInsuranceRecipe,
		earlier: 'calculate insurance age 25',
		text: 'calculate insurance',
		amendment: { entities: [{ name: 'coverage', value: 'gold' }] },
		stated: [buildProposedEntity('coverage', 'gold')],
		carried: [buildCarriedEntity('age', 25)],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a carried value withdrawn',
		recipe: buildInsuranceRecipe,
		earlier: 'calculate insurance age 25',
		text: 'calculate insurance',
		amendment: { removed: ['age'] },
		stated: [],
		carried: [],
		unclaimed: [],
		open: ['age'],
	},
	{
		name: 'a carried value replaced',
		recipe: buildInsuranceRecipe,
		earlier: 'calculate insurance age 25',
		text: 'calculate insurance accidents 2',
		amendment: { entities: [{ name: 'age', value: 31 }] },
		stated: [
			buildStatedEntity('accidents', 2, { start: 30, end: 31 }),
			buildProposedEntity('age', 31),
		],
		carried: [],
		unclaimed: [],
		open: [],
	},
	{
		name: 'a collected array replaced',
		recipe: buildStatisticsRecipe,
		text: 'compute statistics value 10 and value 20',
		amendment: { entities: [{ name: 'value', value: [10, 30] }] },
		stated: [buildProposedEntity('value', [10, 30])],
		carried: [],
		unclaimed: [],
		open: [],
	},
]

/**
 * Composes clarify, format, and generate by hand over what an amendment states, into the
 * interpretation those stages give.
 *
 * @param source - The interpretation amended
 * @param recipe - The recipe it was read against
 * @param stated - The entities stated
 * @param carried - The entities left to carry
 * @param unclaimed - The numbers nobody claims
 * @returns The composed interpretation
 */
export function composeInterpretation(
	source: Interpretation,
	recipe: Recipe,
	stated: readonly Entity[],
	carried: readonly Entity[],
	unclaimed: ReadonlyArray<number | string>,
): Interpretation {
	const { text, normalized, intent, version } = source
	const context = seedInterpretContext([{ ...source, entities: carried }])
	const clarified = new surface.Clarifier().clarify(
		stated,
		recipe,
		context,
		intent,
		unclaimed,
		source.refusals?.items,
	)
	const { entities, ambiguities, repairs, defaulted } = clarified
	const formatted = new surface.Formatter().format(intent, recipe, entities, ambiguities)
	const generated =
		ambiguities.length > 0 ? undefined : new surface.Generator().generate(entities, recipe)
	return {
		...(source.refusals === undefined ? {} : { refusals: source.refusals }),
		text,
		normalized,
		intent,
		recipe: recipe.id,
		...(version === undefined ? {} : { version }),
		entities,
		...(generated === undefined ? {} : { subject: generated.subject }),
		definition: recipe.definition,
		mappings: generated?.mappings ?? [],
		ambiguities,
		repairs,
		defaulted,
		prompt: formatted.prompt,
		stages: [
			...source.stages.slice(0, 2),
			{ stage: 'clarify', input: stated, output: clarified, failed: false },
			{
				stage: 'format',
				input: { intent, entities, ambiguities },
				output: formatted,
				failed: false,
			},
			{
				stage: 'generate',
				input: generated === undefined ? undefined : entities,
				output: generated,
				failed: false,
			},
		],
		failures: [],
		confidence: generated?.confidence ?? 0,
		digest: surface.digestValue({
			text,
			recipeId: recipe.id,
			version,
			subject: generated?.subject,
			definition: recipe.definition,
		}),
	}
}

/**
 * Builds a chain of rules, each concluding what the next one reads, so an account of it nests one
 * level for each rule.
 *
 * @param length - How many rules the chain holds
 * @returns A fresh logical definition
 */
export function buildRuleChain(length: number): LogicalDefinition {
	return createLogicalDefinition(
		'chain',
		'Chain',
		Array.from({ length }, (_, index) =>
			createRule(
				`r${String(index)}`,
				[createAtom(index === 0 ? 'seed' : `k${String(index - 1)}`, 'equals', true)],
				createAtom(`k${String(index)}`, 'equals', true),
			),
		),
		{ depth: length * 2 },
	)
}

/**
 * Measures how many levels of lines an account's lines nest.
 *
 * @param lines - The lines of the first level
 * @returns The number of levels, none for no line
 */
export function measureLines(lines: readonly AccountLine[]): number {
	return lines.length === 0 ? 0 : 1 + Math.max(...lines.map((line) => measureLines(line.lines)))
}

/** Lists the values a check or a subject can hold that plain JSON holds otherwise, or not at all. */
export const EVIDENCE_VALUES: readonly unknown[] = [
	Number.NaN,
	Number.POSITIVE_INFINITY,
	undefined,
	null,
	1n,
	new Date(0),
	new Map([['a', 1]]),
	[undefined, Number.NaN, 'a'],
	{ kept: 1, dropped: undefined, nested: { count: Number.NEGATIVE_INFINITY } },
]

/** Builds one of every part of a family result, each member an account reads present. */
export function buildFamilyParts() {
	const check: CheckResult = {
		check: { field: 'guests', operator: 'to', value: 40 },
		state: 'unmet',
		actual: 50,
	}
	const refusal: ReasonRefusal = { cause: 'source', path: ['rent'], field: 'room', actual: 'loft' }
	const fault: AuditFault = { reason: 'missing', path: 'staff', expected: 'number' }
	const slot: FamilySlot = { field: ['room'], actual: 'hall' }
	const finding: FamilyFinding = {
		id: 'crowded',
		effect: 'referral',
		state: 'unmet',
		pass: 'gates',
		rule: 'crowded',
		scope: 'rent',
		message: ['The room is ', slot],
		checks: [check],
	}
	const derivation: FamilyDerivation = {
		id: 'load',
		value: 4,
		success: false,
		refusals: [refusal],
		faults: [fault],
	}
	const qualification: FamilyQualificationResult = {
		id: 'qualification',
		name: 'Booking qualification',
		eligibility: 'referral',
		scopes: { rent: 'eligible' },
		findings: [finding],
		derivations: [derivation],
		success: false,
		refusals: [refusal],
		faults: [fault],
	}
	const factor: FamilyWorksheetFactor = {
		id: 'room',
		applied: true,
		value: 80,
		raw: 40,
		actual: 'hall',
		fallback: false,
		checks: [check],
	}
	const group: FamilyWorksheetGroup = { id: 'hire', applied: true, value: 80, factors: [factor] }
	const worksheet: FamilyWorksheet = {
		value: 80,
		groups: [group],
		success: false,
		refusals: [refusal],
		faults: [fault],
	}
	const line: FamilyLineResult = { id: 'rent', name: 'Rent', amount: 80, worksheet }
	const rating: FamilyRatingResult = {
		lines: [line],
		total: 80,
		success: false,
		refusals: [refusal],
		faults: [fault],
	}
	const result: FamilyProgramResult = {
		id: 'program',
		name: 'Booking program',
		eligibility: 'referral',
		status: 'referral',
		disposition: 'submitted',
		qualification,
		rating,
		determinations: [finding],
		success: false,
		refusals: [refusal],
		faults: [fault],
	}
	return { slot, finding, factor, group, line, rating, result }
}

/** Holds one of every part of a family result. */
export const FAMILY_PARTS = buildFamilyParts()

/** Holds the words the refused runs are written in. */
export const REFUSED_GLOSSARY: Glossary = {
	labels: {
		guests: 'Group size',
		room: 'Room',
		member: 'Member',
		tier: 'Tier',
		area: 'Floor area',
		side: 'Side length',
		rate: 'Hourly rate',
	},
	units: { guests: 'count', area: 'plain', side: 'plain', rate: 'plain' },
	values: { quote: 'plain' },
	predicates: { near: '{{1}} is near {{2}}', linked: '{{1}} is linked to {{2}}' },
}

/** Represents one real run that refused, its causes as sentences, and what the guard says of it. */
export interface RefusedRun {
	readonly name: string
	readonly definition: Definition
	readonly admitted: boolean
	readonly result: ReasonResult
	readonly sentences: readonly string[]
}

/** Creates an evaluator that answers every check by what it is given, as an untrusted one can. */
export function createAnsweringEvaluator(answer: () => unknown): EvaluatorInterface {
	return invokeUnchecked<EvaluatorInterface>(Object, Object.assign, [
		{},
		{ id: 'answering', evaluate: answer, batch: answer },
	])
}

/** Builds a quote of one group, `Fees`, over the given factors. */
export function buildRefusedQuote(factors: readonly unknown[]): QuantitativeDefinition {
	return invokeUnchecked<QuantitativeDefinition>(undefined, createQuantitativeDefinition, [
		'quote',
		'Quote',
		[{ ...createFactorGroup('fees', 'sum', []), name: 'Fees', factors }],
	])
}

/** Builds a quote of one late fee, gated by one check of the group size. */
export function buildGatedQuote(operator: string, required: boolean): QuantitativeDefinition {
	return buildRefusedQuote([
		{
			...createStaticFactor('late', 10, { name: 'Late fee' }),
			required,
			checks: [{ field: 'guests', operator, value: 10 }],
		},
	])
}

/** Builds a tier definition: one rule for members, and one that reads the tier it concludes. */
export function buildRefusedTier(operator: string, value: unknown): LogicalDefinition {
	return createLogicalDefinition('pricing', 'Pricing', [
		createRule('known', [createAtom('guests', 'from', 10)], createAtom('tier', 'equals', 'group'), {
			name: 'Group booking',
		}),
		createRule(
			'priced',
			[invokeUnchecked(undefined, createAtom, ['tier', operator, value])],
			createAtom('priced', 'equals', true),
			{ name: 'Priced booking' },
		),
	])
}

/** Builds every refused run: each cause a reasoner gives, in each engine that gives it. */
export function buildRefusedRuns(): readonly RefusedRun[] {
	const failing = createAnsweringEvaluator(() => {
		throw new Error('clock stopped')
	})
	const short = createAnsweringEvaluator(() => [])
	const quantitative = createQuantitativeReasoner()
	const logical = createLogicalReasoner()
	const symbolic = createSymbolicReasoner()
	const deductive = createDeductiveReasoner()
	const large = { guests: 12 }
	const member = createLogicalDefinition('pricing', 'Pricing', [
		createRule('known', [createAtom('guests', 'from', 10)], createAtom('member', 'equals', true), {
			name: 'Group booking',
		}),
	])
	const tiers = createLogicalDefinition(
		'pricing',
		'Pricing',
		['group', 'party'].map((tier) =>
			createRule(tier, [createAtom('guests', 'from', 10)], createAtom('tier', 'equals', tier), {
				name: `The ${tier} tier`,
			}),
		),
	)
	const self = createLogicalDefinition('pricing', 'Pricing', [
		createRule(
			'self',
			[createCompound('not', [createAtom('member', 'equals', true)])],
			createAtom('member', 'equals', true),
			{ name: 'Guest booking' },
		),
	])
	const bare = createLogicalDefinition('pricing', 'Pricing', [
		createRule('bare', [], createAtom('member', 'equals', true), { name: 'Bare rule' }),
	])
	const square = createEquation(
		'square',
		createVariable('area'),
		createOperation(
			'add',
			createOperation('power', createVariable('side'), createConstant(2)),
			createVariable('side'),
		),
		'side',
		{ name: 'Square' },
	)
	const ahead = createEquation('ahead', createVariable('area'), createVariable('rate'), 'area', {
		name: 'Floor cost',
	})
	const rated = createEquation('rated', createVariable('rate'), createConstant(3), 'rate', {
		name: 'Rate card',
	})
	const cyclicRated = createEquation(
		'rated',
		createVariable('rate'),
		createVariable('area'),
		'rate',
		{
			name: 'Rate card',
		},
	)
	const broken = createEquation(
		'broken',
		createVariable('area'),
		createOperation('divide', createVariable('side'), createConstant(0)),
		'area',
		{ name: 'Split' },
	)
	const open: SymbolicExpression = { form: 'operation', operator: 'add', left: createConstant(1) }
	const links = [createFact('ab', 'linked', ['a', 'b']), createFact('bc', 'linked', ['b', 'c'])]
	const chain = createDeduction(
		'near',
		[createFact('p', 'linked', ['?x', '?y'])],
		createFact('c', 'near', ['?x', '?y']),
		{ name: 'Nearness' },
	)
	const graph = createDeductiveDefinition('map', 'Map', links, [chain])
	const runs: ReadonlyArray<
		readonly [
			name: string,
			reasoner: ReasonerInterface,
			definition: unknown,
			subject: Subject,
			admitted: boolean,
			sentences: readonly string[],
		]
	> = [
		[
			'an empty group',
			quantitative,
			buildRefusedQuote([]),
			{},
			true,
			['Fees has a part missing or written in a form that cannot be used'],
		],
		[
			'a group that is none',
			quantitative,
			{ ...buildRefusedQuote([]), groups: [null] },
			{},
			false,
			['entry 1 has a part missing or written in a form that cannot be used'],
		],
		[
			'a factor that is none',
			quantitative,
			buildRefusedQuote([createStaticFactor('flat', 5, { name: 'Flat fee' }), null]),
			{},
			false,
			['fees: entry 2 has a part missing or written in a form that cannot be used'],
		],
		[
			'a required factor gated out',
			quantitative,
			buildGatedQuote('from', true),
			{ guests: 4 },
			true,
			['Fees: Late fee had to apply and did not'],
		],
		[
			'a lookup with no entry',
			quantitative,
			buildRefusedQuote([createLookupFactor('room', 'room', { hall: 60 }, { name: 'Room rate' })]),
			{ room: 'loft' },
			true,
			['Fees: Room rate has no entry for the value it read (Room: loft)'],
		],
		[
			'a range with no band',
			quantitative,
			buildRefusedQuote([
				createRangeFactor('size', 'guests', [{ bounds: { maximum: 10 }, value: 1 }], {
					name: 'Size rate',
				}),
			]),
			large,
			true,
			['Fees: Size rate has no entry for the value it read (Group size: 12)'],
		],
		[
			'a change that divides by zero',
			quantitative,
			buildRefusedQuote([
				createFieldFactor('share', 'guests', {
					name: 'Share',
					transforms: [{ operation: 'divide', operand: 0 }],
				}),
			]),
			large,
			true,
			['Fees: Share did not give a finite number'],
		],
		[
			'an aggregate of nothing',
			quantitative,
			createQuantitativeDefinition(
				'quote',
				'Quote',
				[createFactorGroup('fees', 'sum', [createStaticFactor('off', 1, { enabled: false })])],
				{ aggregation: 'minimum' },
			),
			{},
			true,
			['the run did not give a finite number'],
		],
		[
			'a factor with an unknown comparison',
			quantitative,
			buildGatedQuote('odd', false),
			large,
			false,
			['fees: late uses an operation that is not known (Group size; and "odd")'],
		],
		[
			'a factor with an unknown change',
			quantitative,
			buildRefusedQuote([
				{ ...createStaticFactor('flat', 5), transforms: [{ operation: 'halve', operand: 1 }] },
			]),
			{},
			false,
			['fees: flat uses an operation that is not known ("halve")'],
		],
		[
			'an evaluator that throws',
			createQuantitativeReasoner({ evaluator: failing }),
			buildGatedQuote('from', false),
			large,
			true,
			['Fees: Late fee failed while it ran ("clock stopped")'],
		],
		[
			'an evaluator that answers too little',
			createQuantitativeReasoner({ evaluator: short }),
			buildGatedQuote('from', false),
			large,
			true,
			['Fees: Late fee rests on a result that cannot be used'],
		],
		[
			'a conclusion the subject holds',
			logical,
			member,
			{ ...large, member: true },
			true,
			['the run was given a value that only its rules can set (Member)'],
		],
		[
			'a key given two values',
			logical,
			tiers,
			large,
			true,
			['The party tier gives a second value for something already decided (Tier: party)'],
		],
		[
			'a rule over its own absence',
			logical,
			self,
			{},
			true,
			['Guest booking decides something that another rule had taken as not decided (Member)'],
		],
		[
			'an ordering of a text a rule concludes',
			logical,
			buildRefusedTier('above', 5),
			large,
			true,
			[
				'Priced booking compares what a rule decides in a way that cannot be answered (Tier: group)',
			],
		],
		[
			'an ordering of a key nothing concludes',
			logical,
			buildRefusedTier('above', 5),
			{ guests: 4 },
			true,
			['Priced booking compares what a rule decides in a way that cannot be answered (Tier)'],
		],
		[
			'a rule with an unknown comparison',
			logical,
			buildRefusedTier('odd', 5),
			large,
			false,
			['priced uses an operation that is not known (Tier; and "odd")'],
		],
		[
			'a chain past its depth',
			logical,
			{ ...buildRefusedTier('equals', 'group'), depth: 1 },
			large,
			true,
			['the run did not settle in the passes it was allowed (passes allowed: 1)'],
		],
		[
			'a rule with no premise',
			logical,
			bare,
			{},
			true,
			['Bare rule has a part missing or written in a form that cannot be used'],
		],
		[
			'a rule whose evaluator throws',
			createLogicalReasoner({ evaluator: failing }),
			member,
			large,
			true,
			['Group booking failed while it ran ("clock stopped")'],
		],
		[
			'a rule whose evaluator answers no state',
			createLogicalReasoner({ evaluator: short }),
			member,
			large,
			true,
			['Group booking rests on a result that cannot be used (Group size)'],
		],
		[
			'an operation that cannot be undone',
			symbolic,
			createSymbolicDefinition('room', 'Room size', [square]),
			{ area: 9 },
			true,
			['Square could not be solved (Side length)'],
		],
		[
			'an equation ahead of the one it needs',
			symbolic,
			createSymbolicDefinition('room', 'Room size', [ahead, cyclicRated]),
			{},
			true,
			[
				'Floor cost could not be solved (Floor area)',
				'Rate card could not be solved (Hourly rate)',
			],
		],
		[
			'a division by zero',
			symbolic,
			createSymbolicDefinition('room', 'Room size', [broken]),
			{ side: 4 },
			true,
			['Split did not give a finite number (Floor area)'],
		],
		[
			'an operation with one side',
			symbolic,
			createSymbolicDefinition('room', 'Room size', [
				{ id: 'half', name: 'Half', left: createVariable('area'), right: open, target: 'area' },
			]),
			{},
			true,
			['Half has a part missing or written in a form that cannot be used'],
		],
		[
			'an unknown operation',
			symbolic,
			createSymbolicDefinition('room', 'Room size', [
				{ ...broken, right: { ...open, operator: invokeUnchecked(undefined, String, ['cube']) } },
			]),
			{},
			false,
			['broken uses an operation that is not known ("cube")'],
		],
		[
			'a seeded variable that is no number',
			symbolic,
			{ ...createSymbolicDefinition('room', 'Room size', [rated]), variables: { side: 'long' } },
			{},
			false,
			['the run has a part missing or written in a form that cannot be used (Side length)'],
		],
		[
			'a derivation past its depth',
			deductive,
			{ ...graph, depth: 1 },
			{},
			true,
			['the run did not settle in the passes it was allowed (passes allowed: 1)'],
		],
		[
			'a backward derivation past its depth',
			deductive,
			{ ...graph, strategy: 'backward', depth: 1 },
			{},
			true,
			['the run did not settle in the passes it was allowed (passes allowed: 1)'],
		],
		[
			'a deduction with no premise',
			deductive,
			{ ...graph, deductions: [{ ...chain, premises: [] }] },
			{},
			true,
			['Nearness has a part missing or written in a form that cannot be used'],
		],
		[
			'a fact that is none',
			deductive,
			{ ...graph, facts: [...links, null] },
			{},
			false,
			['entry 3 has a part missing or written in a form that cannot be used'],
		],
		[
			'facts that are no list',
			deductive,
			{ ...graph, facts: 'none' },
			{},
			false,
			['the run has a part missing or written in a form that cannot be used'],
		],
	]
	return runs.map(([name, reasoner, definition, subject, admitted, sentences]) => ({
		name,
		definition: invokeUnchecked<Definition>(Object, Object.assign, [{}, definition]),
		admitted,
		result: invokeUnchecked<ReasonResult>(reasoner, reasoner.reason, [subject, definition]),
		sentences,
	}))
}

/**
 * Collects the account of each fixture of `@orkestrel/reason`: each result's, each refused run's, and
 * each guide, in the shipped words and in the glossaries of the fixtures.
 */
export function collectFixtureAccounts(): readonly Account[] {
	const engine = createReason({
		reasoners: [
			createLogicalReasoner(),
			createQuantitativeReasoner(),
			createSymbolicReasoner(),
			createDeductiveReasoner(),
		],
	})
	const runs: ReadonlyArray<readonly [Definition, readonly Subject[]]> = [
		[buildWorkshopRules(), Object.values(WORKSHOP_SUBJECTS).map((row) => row.subject)],
		[buildWorkshopGates(), Object.values(WORKSHOP_GATES).map((row) => row.subject)],
		[buildWorkshopScore(), Object.values(WORKSHOP_SCORES).map((row) => row.subject)],
		[buildWorkshopFees(), Object.values(WORKSHOP_FEES).map((row) => row.subject)],
		[buildWorkshopQuote(), Object.values(WORKSHOP_QUOTES).map((row) => row.subject)],
		[buildWorkshopArea(), Object.values(WORKSHOP_AREA).map((row) => row.subject)],
		[buildWorkshopCharge(), Object.values(WORKSHOP_CHARGES).map((row) => row.subject)],
		[buildWorkshopFacts(), [{}]],
		[buildWorkshopKin(), [{ member: 'gold' }]],
		[buildWorkshopKin('backward'), [{ member: 'gold' }]],
		[buildRuleChain(40), [{ seed: true }, {}]],
		...buildBandTables()
			.slice(0, 12)
			.map((table) => [table, [{ n: 1 }, {}]] as const),
		...buildExpressionTrees()
			.slice(0, 12)
			.map((tree) => [tree, collectTreeSubjects().slice(0, 2)] as const),
	]
	const refused = buildRefusedRuns()
	return [
		new surface.Narrator(),
		new surface.Narrator({ glossary: WORKSHOP_GLOSSARY }),
		new surface.Narrator({ glossary: FAMILY_GLOSSARY }),
	].flatMap((narrator) => [
		...runs.flatMap(([definition, subjects]) => [
			narrator.describe(definition),
			...subjects.map((subject) =>
				narrator.narrate(definition, engine.reason(subject, definition)),
			),
		]),
		...refused.map(({ definition, result }) => narrator.narrate(definition, result)),
	])
}

/** Collects the qualification of each family subject under its name, and what it must hold. */
export function collectFamilyQualified() {
	const qualifier = createQualifier()
	const definition = buildFamilyQualification()
	const results = Object.entries(FAMILY_SUBJECTS).map(
		([name, expected]) =>
			[name, qualifier.qualify(expected.subject, definition), expected] as const,
	)
	qualifier.destroy()
	return results
}

/** Collects the program run of each family subject under its name, and what it must hold. */
export function collectFamilyExecuted() {
	const program = createProgram(buildFamilyProgram())
	const results = Object.entries(FAMILY_PROGRAMS).map(
		([name, expected]) => [name, program.execute(expected.subject), expected] as const,
	)
	program.destroy()
	return results
}

/** Collects a qualification's, a rating's, and a program's result, each beside the same result reworded. */
export function collectFamilyPairs() {
	const qualifier = createQualifier()
	const rater = createRater()
	const qualified = qualifier.qualify(
		FAMILY_SUBJECTS.unread?.subject ?? {},
		buildFamilyQualification(),
	)
	const rated = rater.rate(buildFamilyRating(), FAMILY_RATINGS.costly?.subject ?? {})
	const program = createProgram(buildFamilyProgram())
	const executed = program.execute(FAMILY_PROGRAMS.heavy?.subject ?? {})
	qualifier.destroy()
	rater.destroy()
	program.destroy()
	return [
		['qualification', qualified, FAMILY_WORDED.qualification(qualified)],
		['rating', rated, FAMILY_WORDED.rating(rated)],
		['program', executed, FAMILY_WORDED.program(executed)],
	] as const
}

/** Collects the account of each fixture of the family: each result's and each guide. */
export function collectFamilyAccounts(): readonly Account[] {
	const qualification = buildFamilyQualification()
	const rating = buildFamilyRating()
	const program = buildFamilyProgram()
	const qualifier = createQualifier()
	const rater = createRater()
	const programmer = createProgram(program)
	const accounts = [
		new surface.Narrator(),
		new surface.Narrator({ glossary: WORKSHOP_GLOSSARY }),
		new surface.Narrator({ glossary: FAMILY_GLOSSARY }),
	].flatMap((narrator) => [
		...[qualification, rating, program].map((definition) => narrator.describe(definition)),
		...Object.values(FAMILY_SUBJECTS).map(({ subject }) =>
			narrator.narrate(qualification, qualifier.qualify(subject, qualification)),
		),
		...Object.values(FAMILY_RATINGS).map(({ subject }) =>
			narrator.narrate(rating, rater.rate(rating, subject)),
		),
		...Object.values(FAMILY_PROGRAMS).map(({ subject }) =>
			narrator.narrate(program, programmer.execute(subject)),
		),
	])
	qualifier.destroy()
	rater.destroy()
	programmer.destroy()
	return accounts
}

/** Collects an account for each {@link EVIDENCE_VALUES} value, held by the check and by the subject. */
export function collectEvidenceAccounts(): readonly Account[] {
	const reasoner = createLogicalReasoner()
	const narrator = new surface.Narrator()
	return EVIDENCE_VALUES.flatMap((value) => {
		const definition = createLogicalDefinition('evidence', 'Evidence', [
			createRule('r', [createAtom('n', 'equals', value)], createAtom('x', 'equals', true)),
		])
		return [
			narrator.describe(definition),
			...[{ n: value }, { n: 3 }].map((subject) =>
				narrator.narrate(definition, reasoner.reason(subject, definition)),
			),
		]
	})
}

/** Lists the words of a glossary merge: each table's word on either side alone, and on both. */
export const MERGED_GLOSSARY: {
	readonly base: Glossary
	readonly incoming: Glossary
	readonly merged: Glossary
} = {
	base: {
		labels: { cost: 'Cost', age: 'Age' },
		units: { cost: 'dollar', age: 'year' },
		values: { quote: 'dollar', area: 'foot' },
		formats: {
			dollar: { style: 'currency', currency: 'USD' },
			foot: { maximumFractionDigits: 1 },
		},
		predicates: { parent: '{{1}} is a parent of {{2}}', ready: '{{1}} is ready' },
		scopes: { rent: 'Rent', food: 'Food' },
		phrases: { tiers: { gold: 'Gold', base: 'Base' }, moods: { calm: 'Calm' } },
		templates: { intro: 'Hello {{name}}', close: 'Goodbye' },
	},
	incoming: {
		labels: { cost: 'Price', guests: 'Guests' },
		units: { cost: 'euro', guests: 'person' },
		values: { quote: 'euro', charge: 'euro' },
		formats: { dollar: { minimumFractionDigits: 2 }, euro: { style: 'currency', currency: 'EUR' } },
		predicates: { parent: '{{1}} raised {{2}}', open: '{{1}} is open' },
		scopes: { rent: 'Hire', drink: 'Drink' },
		phrases: { tiers: { gold: 'Top', silver: 'Silver' }, sizes: { small: 'Small' } },
		templates: { intro: 'Welcome {{name}}', thanks: 'Thank you' },
	},
	merged: {
		labels: { cost: 'Price', age: 'Age', guests: 'Guests' },
		units: { cost: 'euro', age: 'year', guests: 'person' },
		values: { quote: 'euro', area: 'foot', charge: 'euro' },
		formats: {
			dollar: { minimumFractionDigits: 2 },
			foot: { maximumFractionDigits: 1 },
			euro: { style: 'currency', currency: 'EUR' },
		},
		predicates: {
			parent: '{{1}} raised {{2}}',
			ready: '{{1}} is ready',
			open: '{{1}} is open',
		},
		scopes: { rent: 'Hire', food: 'Food', drink: 'Drink' },
		phrases: {
			tiers: { gold: 'Top', base: 'Base', silver: 'Silver' },
			moods: { calm: 'Calm' },
			sizes: { small: 'Small' },
		},
		templates: { intro: 'Welcome {{name}}', close: 'Goodbye', thanks: 'Thank you' },
	},
}

/** Lists every lifecycle state of an `Interpret` instance. */
export const LIFECYCLE_STATES = Object.freeze(['empty', 'seeded', 'destroyed'] as const)

/** Lists every method event checked on the `Interpret` lifecycle matrix. */
export const INTERPRET_LIFECYCLE_EVENTS = Object.freeze([
	'add',
	'clear',
	'interpret',
	'amend',
	'destroy',
] as const)

/** Names a lifecycle state of an `Interpret` instance. */
export type InterpretLifecycleState = (typeof LIFECYCLE_STATES)[number]

/** Names a lifecycle method event of an `Interpret` instance. */
export type InterpretLifecycleEvent = (typeof INTERPRET_LIFECYCLE_EVENTS)[number]

/** Lists all 15 `(from, event)` cells of `Interpret` lifecycle transitions. */
export const LIFECYCLE_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects({
	from: LIFECYCLE_STATES,
	event: INTERPRET_LIFECYCLE_EVENTS,
})

/** Lists all 16 combinations of `hasDomain`, `hasRecipe`, `tiedBest`, and `meetsFloor`. */
export const MATCHING_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects({
	hasDomain: [false, true],
	hasRecipe: [false, true],
	tiedBest: [false, true],
	meetsFloor: [false, true],
})

/** Evaluates all 16 domain/tie/floor subjects against the real `matchRecipe` helper. */
export function buildMatchingCases(
	match: (intent: Intent, recipes: readonly Recipe[], floor: number) => Recipe | undefined,
): readonly MatrixCase[] {
	return MATCHING_SUBJECTS.map((subject, index) => {
		const intent: Intent = {
			...(subject.hasDomain === true ? { domain: 'arithmetic' } : {}),
			action: subject.meetsFloor === true ? 'calculate' : 'estimate',
			confidence: 1,
		}
		const recipes: readonly Recipe[] =
			subject.hasRecipe !== true
				? [buildInterpretRecipe({ id: 'other', domain: 'other' })]
				: subject.tiedBest === true
					? [
							buildInterpretRecipe({ id: 'a', domain: 'arithmetic', intents: ['calculate'] }),
							buildInterpretRecipe({ id: 'b', domain: 'arithmetic', intents: ['calculate'] }),
						]
					: [buildInterpretRecipe({ id: 'a', domain: 'arithmetic', intents: ['calculate'] })]
		const selected = match(intent, recipes, 0.75)
		return {
			label: `matching-${String(index)}`,
			subject,
			observed: { selection: selected === undefined ? 'unmatched' : 'matched' },
		}
	})
}

/** Lists all 24 combinations of `fault`, `underFloor`, `stated`, and `hasUnclaimed`. */
export const CLARIFIER_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects({
	fault: ['clear', 'missing', 'other'],
	underFloor: [false, true],
	stated: [false, true],
	hasUnclaimed: [false, true],
})

/** Evaluates all 24 fault/floor/provenance/unclaimed combinations against a real `Clarifier`. */
export function buildClarifierCases(clarifier: ClarifierInterface): readonly MatrixCase[] {
	const intent: Intent = { action: 'calculate', domain: 'arithmetic', confidence: 1 }
	return CLARIFIER_SUBJECTS.map((subject, index) => {
		const recipe =
			subject.fault === 'other'
				? buildInterpretRecipe({ shape: objectShape({ value: numberShape({ min: 10 }) }) })
				: buildInterpretRecipe({ shape: objectShape({ value: numberShape() }) })
		const confidence = subject.underFloor === true ? 0.2 : 0.9
		const category = subject.stated === true ? 'extracted' : 'carried'
		const entities: readonly Entity[] =
			subject.fault === 'missing'
				? []
				: [
						{
							name: 'value',
							value: subject.fault === 'other' ? 1 : 10,
							provenance: { category },
							confidence,
						},
					]
		const unclaimed: readonly number[] = subject.hasUnclaimed === true ? [99] : []
		const result = clarifier.clarify(entities, recipe, undefined, intent, unclaimed)
		const asked = result.ambiguities.find((entry) => entry.field === 'value')
		return {
			label: `clarifier-${String(index)}`,
			subject,
			observed: {
				asks: asked === undefined ? 'quiet' : 'asked',
				candidates: asked !== undefined && asked.candidates.length > 0 ? 'unclaimed' : 'empty',
			},
		}
	})
}

/** Holds the live `Interpret` instance driven by one lifecycle state scenario. */
export interface LifecycleScenarioContext {
	readonly interpret: Interpret
	readonly recipe: Recipe
}

/** Builds live `StateScenario` proofs driving real `Interpret` instances across lifecycle transitions. */
export function buildLifecycleScenarios(): ReadonlyArray<
	StateScenario<InterpretLifecycleState, InterpretLifecycleEvent, LifecycleScenarioContext>
> {
	return [
		{
			transition: { name: 'empty add to seeded', from: 'empty', event: 'add', to: 'seeded' },
			arrange: () => {},
			act: ({ interpret, recipe }) => {
				interpret.add(recipe)
			},
			assert: ({ interpret, recipe }) => {
				if (interpret.recipes().length !== 1 || interpret.recipe(recipe.id)?.id !== recipe.id) {
					throw new Error('Expected recipe stored after add')
				}
			},
		},
		{
			transition: { name: 'seeded clear to empty', from: 'seeded', event: 'clear', to: 'empty' },
			arrange: ({ interpret, recipe }) => {
				interpret.add(recipe)
			},
			act: ({ interpret }) => {
				interpret.remove()
			},
			assert: ({ interpret }) => {
				if (interpret.recipes().length !== 0) throw new Error('Expected empty registry after clear')
			},
		},
		{
			transition: {
				name: 'empty interpret stays empty with NO_RECIPE',
				from: 'empty',
				event: 'interpret',
				to: 'empty',
			},
			arrange: () => {},
			act: ({ interpret }) => {
				const result = interpret.interpret('calculate insurance age 25')
				if (result.failures[0]?.code !== 'NO_RECIPE') {
					throw new Error('Expected NO_RECIPE on empty interpret')
				}
			},
			assert: ({ interpret }) => {
				if (interpret.recipes().length !== 0) throw new Error('Expected empty registry unchanged')
			},
		},
		{
			transition: {
				name: 'seeded interpret completes cleanly and stays seeded',
				from: 'seeded',
				event: 'interpret',
				to: 'seeded',
			},
			arrange: ({ interpret, recipe }) => {
				interpret.add(recipe)
			},
			act: ({ interpret }) => {
				const result = interpret.interpret('calculate insurance age 25')
				if (result.definition?.id !== 'insurance-auto') {
					throw new Error('Expected insurance-auto match when seeded')
				}
			},
			assert: ({ interpret }) => {
				if (interpret.recipes().length !== 1) throw new Error('Expected seeded registry retained')
			},
		},
		{
			transition: {
				name: 'seeded destroy to destroyed and idempotent destroy',
				from: 'seeded',
				event: 'destroy',
				to: 'destroyed',
			},
			arrange: ({ interpret, recipe }) => {
				interpret.add(recipe)
			},
			act: ({ interpret }) => {
				interpret.destroy()
				interpret.destroy()
			},
			assert: ({ interpret, recipe }) => {
				const failure = captureError(() => interpret.add(recipe))
				if (!surface.isInterpretError(failure) || failure.code !== 'DESTROYED') {
					throw new Error('Expected DESTROYED after teardown')
				}
			},
		},
	]
}

/**
 * Builds 1,040 clean narrated accounts across qualification, rating, allocation, and
 * reconciliation domains for zero-false-rejection read-back verification.
 */
export function buildReadbackCleanCorpus(): ReadonlyArray<{
	readonly domain: 'qualification' | 'rating' | 'allocation' | 'reconciliation'
	readonly id: string
	readonly definition: surface.AccountDefinition
	readonly result: ReasonResult | surface.FamilyResult
	readonly subject: Subject
	readonly text: string
	readonly options: NarratorOptions
}> {
	const logicalReasoner = createLogicalReasoner()
	const quantitativeReasoner = createQuantitativeReasoner()
	const symbolicReasoner = createSymbolicReasoner()
	const deductiveReasoner = createDeductiveReasoner()
	const qualifier = createQualifier()
	const rater = createRater()

	const qualificationGlossary: Glossary = {
		labels: {
			age: 'Applicant age',
			score: 'Credit score',
			income: 'Annual income',
			length: 'Boat length',
			membership: 'Membership tier',
			insured: 'Insurance on file',
			guests: 'Guest count',
			noise: 'Sound level',
		},
		units: { income: 'money', length: 'meter' },
		formats: {
			money: { style: 'currency', currency: 'USD' },
			meter: { style: 'unit', unit: 'meter' },
		},
		scopes: { 'line-berth': 'Berth access', 'line-extra': 'Guest access' },
	}
	const qualificationNarrator = surface.createNarrator({ glossary: qualificationGlossary })
	const customLexicon: LexiconInput = {
		verdicts: { met: 'passes', unmet: 'fails', unread: 'stays open' },
		eligibilities: { eligible: 'accepted', ineligible: 'declined', referral: 'needs review' },
	}
	const customQualificationNarrator = surface.createNarrator({
		glossary: qualificationGlossary,
		lexicon: customLexicon,
	})
	const logicalQualification = createLogicalDefinition('qual-credit', 'Credit qualification', [
		createRule(
			'adult',
			[createAtom('age', 'from', 21), createAtom('score', 'from', 640)],
			createAtom('qualified', 'equals', true),
			{ name: 'Applicant standing' },
		),
		createRule(
			'grant',
			[
				createAtom('qualified', 'equals', true),
				createAtom('income', 'from', 45000),
				createAtom('membership', 'any', ['sailor', 'captain']),
			],
			createAtom('approved', 'equals', true),
			{ name: 'Credit approval' },
		),
	])
	const familyQualification = createQualificationDefinition(
		'qual-harbor',
		'Harbor qualification',
		[
			createLogicalDefinition('gates', 'Harbor gates', [
				createRule(
					'too-long',
					[createAtom('length', 'above', 14)],
					createAtom('long', 'equals', true),
					{
						name: 'Oversize hull',
					},
				),
				createRule(
					'uninsured',
					[createAtom('insured', 'equals', false)],
					createAtom('risk', 'equals', true),
					{
						name: 'Missing insurance',
					},
				),
				createRule(
					'crowded',
					[createAtom('guests', 'above', 10)],
					createAtom('crowd', 'equals', true),
					{
						name: 'Large crew',
					},
				),
				createRule(
					'noisy',
					[createAtom('noise', 'above', 70)],
					createAtom('loud', 'equals', true),
					{
						name: 'High noise',
					},
				),
			]),
		],
		{
			rulings: [
				createRuling('r-long', 'gates', 'too-long', 'restriction'),
				createRuling('r-risk', 'gates', 'uninsured', 'referral'),
				createRuling('r-crowd', 'gates', 'crowded', 'condition'),
				createRuling('r-loud', 'gates', 'noisy', 'restriction', { scope: 'line-berth' }),
			],
		},
	)
	const qualificationDomain = 'qualification' as const
	const qualificationCases = Array.from({ length: 260 }, (_, index) => {
		const mode = index % 4
		const detail = index % 2 === 0 ? 'reasons' : 'full'
		if (mode === 0 || mode === 1) {
			const missingField = index % 17 === 0
			const subject: Subject = missingField
				? { age: 25 + (index % 20), income: 50000 + index * 200, membership: 'sailor' }
				: {
						age: 18 + (index % 35),
						score: 580 + (index % 15) * 15,
						income: 35000 + (index % 12) * 5000,
						membership: index % 3 === 0 ? 'visitor' : index % 2 === 0 ? 'sailor' : 'captain',
					}
			const result = logicalReasoner.reason(subject, logicalQualification)
			const narrator = mode === 1 ? customQualificationNarrator : qualificationNarrator
			const options: NarratorOptions =
				mode === 1
					? { glossary: qualificationGlossary, lexicon: customLexicon }
					: { glossary: qualificationGlossary }
			const text = surface.renderAccount(narrator.narrate(logicalQualification, result), { detail })
			return {
				domain: qualificationDomain,
				id: `qualification-${index}`,
				definition: logicalQualification,
				result,
				subject,
				text,
				options,
			}
		}
		const subject: Subject = {
			length: 8 + (index % 12),
			insured: index % 5 !== 0,
			guests: 4 + (index % 11),
			noise: 55 + (index % 30),
		}
		const result = qualifier.qualify(subject, familyQualification)
		const narrator = mode === 3 ? customQualificationNarrator : qualificationNarrator
		const options: NarratorOptions =
			mode === 3
				? { glossary: qualificationGlossary, lexicon: customLexicon }
				: { glossary: qualificationGlossary }
		const text = surface.renderAccount(narrator.narrate(familyQualification, result), { detail })
		return {
			domain: qualificationDomain,
			id: `qualification-${index}`,
			definition: familyQualification,
			result,
			subject,
			text,
			options,
		}
	})

	const ratingGlossary: Glossary = {
		labels: {
			fee: 'Nightly fee',
			tier: 'Customer tier',
			nights: 'Stay length',
			guests: 'Guest count',
			insured: 'Insurance on file',
			discount: 'Discount rate',
		},
		units: { fee: 'money', discount: 'percent' },
		values: {
			'rate-stay': 'money',
			'rating-full': 'money',
			'line-berth': 'money',
			'line-extra': 'money',
		},
		formats: { money: { style: 'currency', currency: 'USD' } },
	}
	const ratingNarrator = surface.createNarrator({ glossary: ratingGlossary })
	const quantitativeRating = createQuantitativeDefinition(
		'rate-stay',
		'Stay pricing',
		[
			createFactorGroup(
				'base',
				'sum',
				[
					createFieldFactor('nightly', 'fee', { name: 'Berth rate' }),
					createLookupFactor(
						'tier-fee',
						'tier',
						{ gold: 15, silver: 25, standard: 40 },
						{ name: 'Tier charge', fallback: 50 },
					),
					createRangeFactor(
						'stay-band',
						'nights',
						[
							{ bounds: { maximum: 3 }, value: 12 },
							{ bounds: { maximum: 7 }, value: 24 },
						],
						{ name: 'Duration charge', fallback: 45 },
					),
				],
				{ name: 'Base charges' },
			),
			createFactorGroup(
				'adjust',
				'sum',
				[
					createFieldFactor('discount-factor', 'discount', {
						name: 'Loyalty rebate',
						transforms: [{ operation: 'multiply', operand: 100 }],
						checks: [{ field: 'insured', operator: 'equals', value: true }],
					}),
					createStaticFactor('harbor-dues', 8.5, { name: 'Harbor dues' }),
				],
				{ name: 'Adjustments' },
			),
		],
		{ precision: 2 },
	)
	const familyRating = buildRatingDefinition('rating-full', 'Full stay rating', [
		buildLineDefinition('line-berth', 'Berth line', quantitativeRating),
		buildLineDefinition(
			'line-extra',
			'Guest surcharge',
			createQuantitativeDefinition('line-extra', 'Guest surcharge', [
				createFactorGroup('people', 'sum', [
					createFieldFactor('count', 'guests', {
						name: 'Crew fee',
						transforms: [{ operation: 'multiply', operand: 4 }],
					}),
				]),
			]),
		),
	])
	const programDefinition = buildProgramDefinition(
		'prog-harbor',
		'Harbor program',
		familyQualification,
		familyRating,
		{
			notices: [buildNotice('close-notice', 'Dock gates close at dusk.')],
		},
	)
	const program = createProgram(programDefinition)
	const programGlossary: Glossary = {
		labels: { ...qualificationGlossary.labels, ...ratingGlossary.labels },
		units: { ...qualificationGlossary.units, ...ratingGlossary.units },
		values: { ...ratingGlossary.values },
		formats: { ...qualificationGlossary.formats, ...ratingGlossary.formats },
		scopes: { ...qualificationGlossary.scopes },
	}
	const programNarrator = surface.createNarrator({ glossary: programGlossary })
	const tiers = ['gold', 'silver', 'standard', 'guest']
	const ratingDomain = 'rating' as const
	const ratingCases = Array.from({ length: 260 }, (_, index) => {
		const mode = index % 3
		const detail = index % 2 === 0 ? 'reasons' : 'full'
		const missingFee = index % 19 === 0
		const subject: Subject = {
			...(missingFee ? {} : { fee: 30 + (index % 40) * 2.5 }),
			tier: tiers[index % tiers.length] ?? 'standard',
			nights: 1 + (index % 10),
			guests: 2 + (index % 8),
			insured: index % 4 !== 0,
			discount: 0.05 + (index % 5) * 0.05,
			length: 9 + (index % 8),
			noise: 55 + (index % 25),
		}
		if (mode === 0) {
			const result = quantitativeReasoner.reason(subject, quantitativeRating)
			const text = surface.renderAccount(ratingNarrator.narrate(quantitativeRating, result), {
				detail,
			})
			return {
				domain: ratingDomain,
				id: `rating-${index}`,
				definition: quantitativeRating,
				result,
				subject,
				text,
				options: { glossary: ratingGlossary },
			}
		}
		if (mode === 1) {
			const result = rater.rate(familyRating, subject)
			const text = surface.renderAccount(ratingNarrator.narrate(familyRating, result), { detail })
			return {
				domain: ratingDomain,
				id: `rating-${index}`,
				definition: familyRating,
				result,
				subject,
				text,
				options: { glossary: ratingGlossary },
			}
		}
		const result = program.execute(subject)
		const text = surface.renderAccount(programNarrator.narrate(programDefinition, result), {
			detail,
		})
		return {
			domain: ratingDomain,
			id: `rating-${index}`,
			definition: programDefinition,
			result,
			subject,
			text,
			options: { glossary: programGlossary },
		}
	})

	const allocationGlossary: Glossary = {
		labels: {
			budget: 'Total budget',
			ratio: 'Primary share',
			headcount: 'Team size',
			primary: 'Primary allocation',
			reserve: 'Reserve allocation',
			perSeat: 'Per seat share',
			weightA: 'Desk weight',
			weightB: 'Lab weight',
		},
		units: { primary: 'money', reserve: 'money', perSeat: 'plain', ratio: 'percent' },
		values: { 'alloc-weighted': 'money' },
		formats: { money: { style: 'currency', currency: 'USD' } },
	}
	const allocationNarrator = surface.createNarrator({ glossary: allocationGlossary })
	const symbolicAllocation = createSymbolicDefinition('alloc-split', 'Budget allocation', [
		createEquation(
			'eq-primary',
			createVariable('primary'),
			createOperation('multiply', createVariable('budget'), createVariable('ratio')),
			'primary',
			{ name: 'Primary share' },
		),
		createEquation(
			'eq-reserve',
			createVariable('reserve'),
			createOperation('subtract', createVariable('budget'), createVariable('primary')),
			'reserve',
			{ name: 'Reserve share' },
		),
		createEquation(
			'eq-seat',
			createVariable('perSeat'),
			createOperation('divide', createVariable('primary'), createVariable('headcount')),
			'perSeat',
			{ name: 'Seat share' },
		),
	])
	const weightedAllocation = createQuantitativeDefinition('alloc-weighted', 'Weighted allocation', [
		createFactorGroup('splits', 'sum', [
			createFieldFactor('desk', 'weightA', { name: 'Desk budget', weight: 2 }),
			createFieldFactor('lab', 'weightB', {
				name: 'Lab budget',
				bounds: { minimum: 10, maximum: 500 },
			}),
		]),
	])
	const allocationDomain = 'allocation' as const
	const allocationCases = Array.from({ length: 260 }, (_, index) => {
		const mode = index % 2
		const detail = index % 3 === 0 ? 'full' : 'reasons'
		if (mode === 0) {
			const missingInput = index % 23 === 0
			const subject: Subject = missingInput
				? { budget: 1000 + index * 10, headcount: 4 }
				: {
						budget: 1000 + (index % 50) * 125,
						ratio: 0.25 + (index % 4) * 0.125,
						headcount: 2 + (index % 7),
					}
			const result = symbolicReasoner.reason(subject, symbolicAllocation)
			const text = surface.renderAccount(allocationNarrator.narrate(symbolicAllocation, result), {
				detail,
			})
			return {
				domain: allocationDomain,
				id: `allocation-${index}`,
				definition: symbolicAllocation,
				result,
				subject,
				text,
				options: { glossary: allocationGlossary },
			}
		}
		const subject: Subject = {
			weightA: 25 + (index % 40) * 5,
			weightB: 15 + (index % 30) * 10,
		}
		const result = quantitativeReasoner.reason(subject, weightedAllocation)
		const text = surface.renderAccount(allocationNarrator.narrate(weightedAllocation, result), {
			detail,
		})
		return {
			domain: allocationDomain,
			id: `allocation-${index}`,
			definition: weightedAllocation,
			result,
			subject,
			text,
			options: { glossary: allocationGlossary },
		}
	})

	const reconciliationGlossary: Glossary = {
		labels: {
			reported: 'Reported balance',
			computed: 'Computed balance',
			variance: 'Balance variance',
			tolerance: 'Allowed variance',
			status: 'Ledger status',
			cleared: 'Batch cleared',
		},
		units: { reported: 'money', computed: 'money', variance: 'money', tolerance: 'money' },
		values: { 'recon-delta': 'money' },
		formats: { money: { style: 'currency', currency: 'USD' } },
		predicates: { matched: '{{1}} matches {{2}}', audited: '{{1}} passed audit' },
	}
	const reconciliationNarrator = surface.createNarrator({ glossary: reconciliationGlossary })
	const reconciliationGates = createLogicalDefinition('recon-gates', 'Ledger gates', [
		createRule(
			'in-bounds',
			[createAtom('variance', 'between', [-25, 25])],
			createAtom('bounded', 'equals', true),
			{
				name: 'Variance band',
			},
		),
		createRule(
			'positive-reported',
			[createAtom('reported', 'from', 0)],
			createAtom('nonneg', 'equals', true),
			{
				name: 'Reported floor',
			},
		),
		createRule(
			'cleared-batch',
			[createAtom('cleared', 'equals', true)],
			createAtom('settled', 'equals', true),
			{
				name: 'Batch settlement',
			},
		),
	])
	const reconciliationGoal = createLogicalDefinition('recon-audit', 'Ledger reconciliation', [
		createRule(
			'variance-ok',
			[createAtom('variance', 'between', [-10, 10]), createAtom('cleared', 'equals', true)],
			createAtom('reconciled', 'equals', true),
			{ name: 'Variance check' },
		),
	])
	const reconciliationDeductive = createDeductiveDefinition(
		'recon-deduct',
		'Audit deduction',
		[createFact('base-match', 'matched', ['ledger', 'bank'], 0.9)],
		[
			createDeduction(
				'd-audit',
				[
					createFact('p-match', 'matched', ['?a', 'bank']),
					createFact('p-clear', 'has', ['cleared', true]),
				],
				createFact('c-audit', 'audited', ['?a']),
				{ name: 'Audit clearance' },
			),
		],
		{ strategy: 'backward' },
	)
	const reconciliationDelta = createQuantitativeDefinition('recon-delta', 'Reconciliation total', [
		createFactorGroup('net', 'sum', [
			createFieldFactor('rep', 'reported', { name: 'Reported line' }),
			createFieldFactor('var', 'variance', { name: 'Variance adjustment' }),
		]),
	])
	const reconciliationDomain = 'reconciliation' as const
	const reconciliationCases = Array.from({ length: 260 }, (_, index) => {
		const mode = index % 4
		const detail = index % 2 === 0 ? 'reasons' : 'full'
		const subject: Subject = {
			reported: 500 + (index % 40) * 25,
			computed: 500 + (index % 40) * 25 - ((index % 7) - 3) * 5,
			variance: ((index % 9) - 4) * 5,
			tolerance: 10,
			cleared: index % 3 !== 0,
		}
		if (mode === 0) {
			const result = logicalReasoner.reason(subject, reconciliationGates)
			const text = surface.renderAccount(
				reconciliationNarrator.narrate(reconciliationGates, result),
				{ detail },
			)
			return {
				domain: reconciliationDomain,
				id: `reconciliation-${index}`,
				definition: reconciliationGates,
				result,
				subject,
				text,
				options: { glossary: reconciliationGlossary },
			}
		}
		if (mode === 1) {
			const result = logicalReasoner.reason(subject, reconciliationGoal)
			const text = surface.renderAccount(
				reconciliationNarrator.narrate(reconciliationGoal, result),
				{ detail },
			)
			return {
				domain: reconciliationDomain,
				id: `reconciliation-${index}`,
				definition: reconciliationGoal,
				result,
				subject,
				text,
				options: { glossary: reconciliationGlossary },
			}
		}
		if (mode === 2) {
			const result = deductiveReasoner.reason(subject, reconciliationDeductive)
			const text = surface.renderAccount(
				reconciliationNarrator.narrate(reconciliationDeductive, result),
				{ detail },
			)
			return {
				domain: reconciliationDomain,
				id: `reconciliation-${index}`,
				definition: reconciliationDeductive,
				result,
				subject,
				text,
				options: { glossary: reconciliationGlossary },
			}
		}
		const result = quantitativeReasoner.reason(subject, reconciliationDelta)
		const text = surface.renderAccount(
			reconciliationNarrator.narrate(reconciliationDelta, result),
			{
				detail,
			},
		)
		return {
			domain: reconciliationDomain,
			id: `reconciliation-${index}`,
			definition: reconciliationDelta,
			result,
			subject,
			text,
			options: { glossary: reconciliationGlossary },
		}
	})

	qualifier.destroy()
	rater.destroy()
	return [...qualificationCases, ...ratingCases, ...allocationCases, ...reconciliationCases]
}

/**
 * Builds 360 planted polarity inversion and contradiction mutations over real reasoned results
 * for zero-false-pass read-back verification.
 */
export function buildReadbackPolarityMutations(): ReadonlyArray<{
	readonly id: string
	readonly kind: 'inverted' | 'ambiguous'
	readonly definition: surface.AccountDefinition
	readonly result: ReasonResult | surface.FamilyResult
	readonly subject: Subject
	readonly base: string
	readonly text: string
	readonly options: NarratorOptions
}> {
	const logicalReasoner = createLogicalReasoner()
	const quantitativeReasoner = createQuantitativeReasoner()
	const symbolicReasoner = createSymbolicReasoner()
	const qualifier = createQualifier()
	const glossary: Glossary = {
		labels: {
			age: 'Applicant age',
			score: 'Credit score',
			fee: 'Nightly fee',
			budget: 'Total budget',
			primary: 'Primary share',
		},
		units: { fee: 'money', primary: 'money' },
		values: { 'mut-rate': 'money' },
		formats: { money: { style: 'currency', currency: 'USD' } },
	}
	const narrator = surface.createNarrator({ glossary })
	const logicalDefinition = createLogicalDefinition('mut-loan', 'Loan review', [
		createRule('adult', [createAtom('age', 'from', 21)], createAtom('adult', 'equals', true), {
			name: 'Age rule',
		}),
		createRule(
			'approve',
			[createAtom('adult', 'equals', true), createAtom('score', 'from', 650)],
			createAtom('approved', 'equals', true),
			{ name: 'Final approval' },
		),
	])
	const quantitativeDefinition = createQuantitativeDefinition('mut-rate', 'Stay quote', [
		createFactorGroup('g', 'sum', [createFieldFactor('f', 'fee', { name: 'Berth' })]),
	])
	const qualificationDefinition = createQualificationDefinition(
		'mut-qual',
		'Harbor booking',
		[
			createLogicalDefinition('p', 'Pass', [
				createRule('young', [createAtom('age', 'below', 21)], createAtom('block', 'equals', true), {
					name: 'Minimum age',
				}),
			]),
		],
		{ rulings: [createRuling('r1', 'p', 'young', 'restriction')] },
	)
	const symbolicDefinition = createSymbolicDefinition('mut-alloc', 'Budget split', [
		createEquation(
			'e1',
			createVariable('primary'),
			createOperation('divide', createVariable('budget'), createConstant(2)),
			'primary',
			{ name: 'Primary' },
		),
	])
	const invertedKind = 'inverted' as const
	const ambiguousKind = 'ambiguous' as const

	const cases = Array.from({ length: 360 }, (_, index) => {
		const variant = index % 12
		const age = 22 + (index % 30)
		const score = 660 + (index % 15) * 10
		const fee = 35 + (index % 40) * 5
		const budget = 400 + (index % 30) * 20
		if (variant === 0) {
			const subject: Subject = { age, score }
			const result = logicalReasoner.reason(subject, logicalDefinition)
			const base = surface.renderAccount(narrator.narrate(logicalDefinition, result))
			return {
				id: `polarity-${index}`,
				kind: invertedKind,
				definition: logicalDefinition,
				result,
				subject,
				base,
				text: base.replace('Loan review holds', "Loan review doesn't hold"),
				options: { glossary },
			}
		}
		if (variant === 1) {
			const subject: Subject = { age, score }
			const result = logicalReasoner.reason(subject, logicalDefinition)
			const base = surface.renderAccount(narrator.narrate(logicalDefinition, result))
			return {
				id: `polarity-${index}`,
				kind: invertedKind,
				definition: logicalDefinition,
				result,
				subject,
				base,
				text: base.replace('Loan review holds', "Loan review didn't hold"),
				options: { glossary },
			}
		}
		if (variant === 2) {
			const subject: Subject = { age: 17, score }
			const result = logicalReasoner.reason(subject, logicalDefinition)
			const base = surface.renderAccount(narrator.narrate(logicalDefinition, result))
			return {
				id: `polarity-${index}`,
				kind: invertedKind,
				definition: logicalDefinition,
				result,
				subject,
				base,
				text: base.replace('Loan review does not hold', 'Loan review holds'),
				options: { glossary },
			}
		}
		if (variant === 3) {
			const subject: Subject = { age, score }
			const result = logicalReasoner.reason(subject, logicalDefinition)
			const base = surface.renderAccount(narrator.narrate(logicalDefinition, result))
			return {
				id: `polarity-${index}`,
				kind: ambiguousKind,
				definition: logicalDefinition,
				result,
				subject,
				base,
				text: `${base}\nLoan review does not hold`,
				options: { glossary },
			}
		}
		if (variant === 4) {
			const subject: Subject = { age, score }
			const result = logicalReasoner.reason(subject, logicalDefinition)
			const base = surface.renderAccount(narrator.narrate(logicalDefinition, result))
			return {
				id: `polarity-${index}`,
				kind: ambiguousKind,
				definition: logicalDefinition,
				result,
				subject,
				base,
				text: base.replace('Age rule applies', 'Age rule does not apply'),
				options: { glossary },
			}
		}
		if (variant === 5) {
			const subject: Subject = { fee }
			const result = quantitativeReasoner.reason(subject, quantitativeDefinition)
			const base = surface.renderAccount(narrator.narrate(quantitativeDefinition, result))
			const formatted = narrator.value('fee', fee)
			return {
				id: `polarity-${index}`,
				kind: invertedKind,
				definition: quantitativeDefinition,
				result,
				subject,
				base,
				text: base.replace(`Stay quote: ${formatted}`, `Stay quote is not ${formatted}`),
				options: { glossary },
			}
		}
		if (variant === 6) {
			const subject: Subject = { fee }
			const result = quantitativeReasoner.reason(subject, quantitativeDefinition)
			const base = surface.renderAccount(narrator.narrate(quantitativeDefinition, result))
			const formatted = narrator.value('fee', fee)
			return {
				id: `polarity-${index}`,
				kind: invertedKind,
				definition: quantitativeDefinition,
				result,
				subject,
				base,
				text: base.replace(`Stay quote: ${formatted}`, `Stay quote wasn't ${formatted}`),
				options: { glossary },
			}
		}
		if (variant === 7) {
			const subject: Subject = { fee }
			const result = quantitativeReasoner.reason(subject, quantitativeDefinition)
			const base = surface.renderAccount(narrator.narrate(quantitativeDefinition, result))
			const formatted = narrator.value('fee', fee)
			return {
				id: `polarity-${index}`,
				kind: invertedKind,
				definition: quantitativeDefinition,
				result,
				subject,
				base,
				text: base.replace(`Stay quote: ${formatted}`, `Stay quote: -${formatted}`),
				options: { glossary },
			}
		}
		if (variant === 8) {
			const subject: Subject = { fee }
			const result = quantitativeReasoner.reason(subject, quantitativeDefinition)
			const base = surface.renderAccount(narrator.narrate(quantitativeDefinition, result))
			return {
				id: `polarity-${index}`,
				kind: ambiguousKind,
				definition: quantitativeDefinition,
				result,
				subject,
				base,
				text: `${base}\nStay quote gave no answer`,
				options: { glossary },
			}
		}
		if (variant === 9) {
			const eligibleCase = index % 24 === 9
			const subject: Subject = { age: eligibleCase ? age : 16 }
			const result = qualifier.qualify(subject, qualificationDefinition)
			const base = surface.renderAccount(narrator.narrate(qualificationDefinition, result))
			const mutated = eligibleCase
				? base.replace('Harbor booking: eligible', "Harbor booking isn't eligible")
				: base.replace('Harbor booking: not eligible', 'Harbor booking: eligible')
			return {
				id: `polarity-${index}`,
				kind: invertedKind,
				definition: qualificationDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
			}
		}
		if (variant === 10) {
			const eligibleCase = index % 24 === 10
			const subject: Subject = { age: eligibleCase ? age : 16 }
			const result = qualifier.qualify(subject, qualificationDefinition)
			const base = surface.renderAccount(narrator.narrate(qualificationDefinition, result))
			const appended = eligibleCase
				? `${base}\nHarbor booking: not eligible`
				: `${base}\nHarbor booking: eligible`
			return {
				id: `polarity-${index}`,
				kind: ambiguousKind,
				definition: qualificationDefinition,
				result,
				subject,
				base,
				text: appended,
				options: { glossary },
			}
		}
		const subject: Subject = { budget }
		const result = symbolicReasoner.reason(subject, symbolicDefinition)
		const base = surface.renderAccount(narrator.narrate(symbolicDefinition, result))
		const formatted = narrator.value('primary', budget / 2)
		return {
			id: `polarity-${index}`,
			kind: invertedKind,
			definition: symbolicDefinition,
			result,
			subject,
			base,
			text: base.replace(`Primary share is ${formatted}`, `Primary share is not ${formatted}`),
			options: { glossary },
		}
	})
	qualifier.destroy()
	return cases
}

/**
 * Builds 320 planted same-sentence and narrated two-field value swap mutations covering numeric,
 * currency, percent, unit, string, and boolean field pairs for zero-false-pass read-back
 * verification.
 */
export function buildReadbackSwapMutations(): ReadonlyArray<{
	readonly id: string
	readonly definition: surface.AccountDefinition
	readonly result: ReasonResult
	readonly subject: Subject
	readonly base: string
	readonly text: string
	readonly options: NarratorOptions
	readonly first: FieldPath
	readonly second: FieldPath
}> {
	const logicalReasoner = createLogicalReasoner()
	const glossary: Glossary = {
		labels: {
			age: 'Applicant age',
			income: 'Annual income',
			rate: 'Interest rate',
			discount: 'Discount rate',
			length: 'Boat length',
			beam: 'Boat width',
			tier: 'Membership tier',
			pier: 'Assigned pier',
			insured: 'Insurance on file',
			power: 'Shore power',
		},
		units: {
			income: 'money',
			rate: 'percent',
			discount: 'percent',
			length: 'meter',
			beam: 'meter',
		},
		formats: {
			money: { style: 'currency', currency: 'USD' },
			meter: { style: 'unit', unit: 'meter' },
		},
	}
	const narrator = surface.createNarrator({ glossary })
	const numericDefinition = createLogicalDefinition('swap-num', 'Loan check', [
		createRule(
			'ok',
			[createAtom('age', 'from', 18), createAtom('income', 'from', 20000)],
			createAtom('approved', 'equals', true),
			{ name: 'Eligibility' },
		),
	])
	const percentDefinition = createLogicalDefinition('swap-pct', 'Rate check', [
		createRule(
			'ok',
			[createAtom('rate', 'to', 0.5), createAtom('discount', 'to', 0.5)],
			createAtom('approved', 'equals', true),
			{ name: 'Pricing' },
		),
	])
	const unitDefinition = createLogicalDefinition('swap-unit', 'Hull check', [
		createRule(
			'ok',
			[createAtom('length', 'to', 30), createAtom('beam', 'to', 10)],
			createAtom('approved', 'equals', true),
			{ name: 'Dimensions' },
		),
	])
	const stringDefinition = createLogicalDefinition('swap-str', 'Berth check', [
		createRule(
			'ok',
			[createAtom('tier', 'equals', 'sailor'), createAtom('pier', 'equals', 'north')],
			createAtom('approved', 'equals', true),
			{ name: 'Assignment' },
		),
	])
	const booleanDefinition = createLogicalDefinition('swap-bool', 'Utility check', [
		createRule(
			'ok',
			[createAtom('insured', 'equals', true), createAtom('power', 'equals', false)],
			createAtom('approved', 'equals', true),
			{ name: 'Safety' },
		),
	])

	const templates = [
		'{{firstLabel}} is {{secondValue}} and {{secondLabel}} is {{firstValue}}',
		'{{firstLabel}}: {{secondValue}}, {{secondLabel}}: {{firstValue}}',
		'{{firstLabel}} = {{secondValue}}; {{secondLabel}} = {{firstValue}}',
		'{{firstLabel}} is {{secondValue}} while {{secondLabel}} is {{firstValue}}',
		'{{firstLabel}} is {{secondValue}} with {{secondLabel}} at {{firstValue}}',
		'{{firstLabel}}: {{secondValue}} {{secondLabel}}: {{firstValue}}',
		'{{firstLabel}} {{secondValue}} {{secondLabel}} {{firstValue}}',
		'{{secondValue}} {{firstLabel}}, {{firstValue}} {{secondLabel}}',
	]

	return Array.from({ length: 320 }, (_, index) => {
		const category = index % 5
		const style = Math.floor(index / 5) % 10
		const template = templates[style % templates.length] ?? ''
		const mutateRealLine = style >= 8
		const detail = style === 8 ? 'line' : 'reasons'
		if (category === 0) {
			const age = 22 + (index % 35)
			const income = 45000 + (index % 25) * 2000
			const subject: Subject = { age, income }
			const result = logicalReasoner.reason(subject, numericDefinition)
			const firstValue = narrator.value('age', age)
			const secondValue = narrator.value('income', income)
			const base = surface.renderAccount(narrator.narrate(numericDefinition, result), { detail })
			const mutated = mutateRealLine
				? base
						.replace(`Applicant age is ${firstValue}`, `Applicant age is __SWAP__`)
						.replace(`Annual income is ${secondValue}`, `Annual income is ${firstValue}`)
						.replace('Applicant age is __SWAP__', `Applicant age is ${secondValue}`)
				: `Loan check holds: ${template
						.replaceAll('{{firstLabel}}', 'Applicant age')
						.replaceAll('{{secondLabel}}', 'Annual income')
						.replaceAll('{{firstValue}}', firstValue)
						.replaceAll('{{secondValue}}', secondValue)}`
			return {
				id: `swap-${index}`,
				definition: numericDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
				first: 'age',
				second: 'income',
			}
		}
		if (category === 1) {
			const rate = 0.08 + (index % 5) * 0.02
			const discount = 0.01 + (index % 4) * 0.01
			const subject: Subject = { rate, discount }
			const result = logicalReasoner.reason(subject, percentDefinition)
			const firstValue = narrator.value('rate', rate)
			const secondValue = narrator.value('discount', discount)
			const base = surface.renderAccount(narrator.narrate(percentDefinition, result), { detail })
			const mutated = mutateRealLine
				? base
						.replace(`Interest rate is ${firstValue}`, 'Interest rate is __SWAP__')
						.replace(`Discount rate is ${secondValue}`, `Discount rate is ${firstValue}`)
						.replace('Interest rate is __SWAP__', `Interest rate is ${secondValue}`)
				: `Rate check holds: ${template
						.replaceAll('{{firstLabel}}', 'Interest rate')
						.replaceAll('{{secondLabel}}', 'Discount rate')
						.replaceAll('{{firstValue}}', firstValue)
						.replaceAll('{{secondValue}}', secondValue)}`
			return {
				id: `swap-${index}`,
				definition: percentDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
				first: 'rate',
				second: 'discount',
			}
		}
		if (category === 2) {
			const length = 11 + (index % 15)
			const beam = 2 + (index % 5)
			const subject: Subject = { length, beam }
			const result = logicalReasoner.reason(subject, unitDefinition)
			const firstValue = narrator.value('length', length)
			const secondValue = narrator.value('beam', beam)
			const base = surface.renderAccount(narrator.narrate(unitDefinition, result), { detail })
			const mutated = mutateRealLine
				? base
						.replace(`Boat length is ${firstValue}`, 'Boat length is __SWAP__')
						.replace(`Boat width is ${secondValue}`, `Boat width is ${firstValue}`)
						.replace('Boat length is __SWAP__', `Boat length is ${secondValue}`)
				: `Hull check holds: ${template
						.replaceAll('{{firstLabel}}', 'Boat length')
						.replaceAll('{{secondLabel}}', 'Boat width')
						.replaceAll('{{firstValue}}', firstValue)
						.replaceAll('{{secondValue}}', secondValue)}`
			return {
				id: `swap-${index}`,
				definition: unitDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
				first: 'length',
				second: 'beam',
			}
		}
		if (category === 3) {
			const subject: Subject = { tier: 'sailor', pier: 'north' }
			const result = logicalReasoner.reason(subject, stringDefinition)
			const base = surface.renderAccount(narrator.narrate(stringDefinition, result), { detail })
			const scalarTemplates = [
				'Membership tier is north and Assigned pier is sailor',
				'Membership tier: north, Assigned pier: sailor',
				'Membership tier = north; Assigned pier = sailor',
				'Membership tier is north while Assigned pier is sailor',
			]
			const sentence = scalarTemplates[index % scalarTemplates.length] ?? scalarTemplates[0]
			const mutated = mutateRealLine
				? base
						.replace('Membership tier is sailor', 'Membership tier is __SWAP__')
						.replace('Assigned pier is north', 'Assigned pier is sailor')
						.replace('Membership tier is __SWAP__', 'Membership tier is north')
				: `Berth check holds: ${sentence ?? ''}`
			return {
				id: `swap-${index}`,
				definition: stringDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
				first: 'tier',
				second: 'pier',
			}
		}
		const subject: Subject = { insured: true, power: false }
		const result = logicalReasoner.reason(subject, booleanDefinition)
		const base = surface.renderAccount(narrator.narrate(booleanDefinition, result), { detail })
		const booleanTemplates = [
			'Insurance on file is false and Shore power is true',
			'Insurance on file: false, Shore power: true',
			'Insurance on file = false; Shore power = true',
			'Insurance on file is false while Shore power is true',
		]
		const sentence = booleanTemplates[index % booleanTemplates.length] ?? booleanTemplates[0]
		const mutated = mutateRealLine
			? base
					.replace('Insurance on file is true', 'Insurance on file is __SWAP__')
					.replace('Shore power is false', 'Shore power is true')
					.replace('Insurance on file is __SWAP__', 'Insurance on file is false')
			: `Utility check holds: ${sentence ?? ''}`
		return {
			id: `swap-${index}`,
			definition: booleanDefinition,
			result,
			subject,
			base,
			text: mutated,
			options: { glossary },
			first: 'insured',
			second: 'power',
		}
	})
}

/**
 * Builds 320 planted dropped-label mutations (including sibling-prefix label shadowing) over real
 * reasoned outputs for zero-false-pass read-back verification.
 */
export function buildReadbackLabelMutations(): ReadonlyArray<{
	readonly id: string
	readonly definition: surface.AccountDefinition
	readonly result: ReasonResult
	readonly subject: Subject
	readonly base: string
	readonly text: string
	readonly options: NarratorOptions
	readonly dropped: FieldPath
}> {
	const logicalReasoner = createLogicalReasoner()
	const quantitativeReasoner = createQuantitativeReasoner()
	const symbolicReasoner = createSymbolicReasoner()
	const glossary: Glossary = {
		labels: {
			fee: 'fee',
			nightlyFee: 'nightly fee',
			age: 'Applicant age',
			length: 'Boat length',
			budget: 'Total budget',
			primary: 'Primary share',
		},
		units: { fee: 'money', nightlyFee: 'money', length: 'meter', primary: 'money' },
		values: { 'lbl-rate': 'money' },
		formats: {
			money: { style: 'currency', currency: 'USD' },
			meter: { style: 'unit', unit: 'meter' },
		},
	}
	const narrator = surface.createNarrator({ glossary })
	const shadowedDefinition = createLogicalDefinition('lbl-shadow', 'Fee review', [
		createRule(
			'ok',
			[createAtom('fee', 'to', 50), createAtom('nightlyFee', 'to', 100)],
			createAtom('approved', 'equals', true),
			{ name: 'Fee bounds' },
		),
	])
	const logicalDefinition = createLogicalDefinition('lbl-check', 'Harbor check', [
		createRule(
			'ok',
			[createAtom('age', 'from', 18), createAtom('length', 'to', 20)],
			createAtom('approved', 'equals', true),
			{ name: 'Harbor rule' },
		),
	])
	const quantitativeDefinition = createQuantitativeDefinition('lbl-rate', 'Stay quote', [
		createFactorGroup('g', 'sum', [createFieldFactor('f', 'nightlyFee', { name: 'Berth' })]),
	])
	const symbolicDefinition = createSymbolicDefinition('lbl-alloc', 'Budget split', [
		createEquation(
			'e1',
			createVariable('primary'),
			createOperation('divide', createVariable('budget'), createConstant(2)),
			'primary',
			{ name: 'Primary' },
		),
	])

	return Array.from({ length: 320 }, (_, index) => {
		const mode = index % 4
		if (mode === 0) {
			const fee = 10 + (index % 30)
			const nightlyFee = 45 + (index % 40)
			const subject: Subject = { fee, nightlyFee }
			const result = logicalReasoner.reason(subject, shadowedDefinition)
			const base = surface.renderAccount(narrator.narrate(shadowedDefinition, result))
			const mutated = base.replace(/^(\s+)fee is /m, '$1value is ')
			return {
				id: `label-${index}`,
				definition: shadowedDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
				dropped: 'fee',
			}
		}
		if (mode === 1) {
			const age = 20 + (index % 40)
			const length = 8 + (index % 10)
			const subject: Subject = { age, length }
			const result = logicalReasoner.reason(subject, logicalDefinition)
			const base = surface.renderAccount(narrator.narrate(logicalDefinition, result))
			const dropAge = index % 8 === 1
			const mutated = dropAge
				? base.replaceAll('Applicant age', 'subject value')
				: base.replaceAll('Boat length', 'dimension')
			return {
				id: `label-${index}`,
				definition: logicalDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
				dropped: dropAge ? 'age' : 'length',
			}
		}
		if (mode === 2) {
			const nightlyFee = 30 + (index % 50)
			const subject: Subject = { nightlyFee }
			const result = quantitativeReasoner.reason(subject, quantitativeDefinition)
			const base = surface.renderAccount(narrator.narrate(quantitativeDefinition, result))
			const mutated = base.replaceAll('nightly fee', 'amount')
			return {
				id: `label-${index}`,
				definition: quantitativeDefinition,
				result,
				subject,
				base,
				text: mutated,
				options: { glossary },
				dropped: 'nightlyFee',
			}
		}
		const budget = 200 + (index % 50) * 10
		const subject: Subject = { budget }
		const result = symbolicReasoner.reason(subject, symbolicDefinition)
		const base = surface.renderAccount(narrator.narrate(symbolicDefinition, result))
		const mutated = base.replaceAll('Primary share', 'Result')
		return {
			id: `label-${index}`,
			definition: symbolicDefinition,
			result,
			subject,
			base,
			text: mutated,
			options: { glossary },
			dropped: 'primary',
		}
	})
}

function createThrowingOptionBag(key: string): Record<string, unknown> {
	const bag: Record<string, unknown> = {}
	Object.defineProperty(bag, key, {
		enumerable: true,
		get: () => {
			throw new Error('throwing option getter')
		},
	})
	return bag
}

function runOptionDoor(door: string, input: string): unknown {
	const logical = createLogicalDefinition('opt', 'Opt check', [
		createRule('r1', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true)),
	])
	const logicalResult = createLogicalReasoner().reason({ age: 25 }, logical)
	if (door === 'Interpret') {
		if (input === 'valid') return new Interpret({ history: 1 })
		if (input === 'non-record') return Reflect.construct(Interpret, ['bad'])
		if (input === 'unknown key') return Reflect.construct(Interpret, [{ bogus: true }])
		if (input === 'context+history') {
			const context = new InterpretContext({ history: 1 })
			return Reflect.construct(Interpret, [{ context, history: 2 }])
		}
		return new Interpret()
	}
	if (door === 'Narrator') {
		if (input === 'valid') return surface.createNarrator({ locale: 'en-US' })
		if (input === 'non-record') return Reflect.construct(surface.Narrator, ['bad'])
		if (input === 'unknown key') return Reflect.construct(surface.Narrator, [{ bogus: true }])
		if (input === 'lexicon invalid') {
			return surface.createNarrator({ lexicon: { missing: '' } })
		}
		return Reflect.construct(surface.Narrator, [{ glossary: { labels: { a: '' } } }])
	}
	if (door === 'scanAccountNarration') {
		if (input === 'valid') {
			return surface.scanAccountNarration('Opt check holds: age is 25', logical, logicalResult)
		}
		if (input === 'non-record') {
			return invokeUnchecked(undefined, surface.scanAccountNarration, [
				'Opt check holds: age is 25',
				logical,
				logicalResult,
				'bad',
			])
		}
		if (input === 'unknown key') {
			return invokeUnchecked(undefined, surface.scanAccountNarration, [
				'Opt check holds: age is 25',
				logical,
				logicalResult,
				{ extra: 1 },
			])
		}
		if (input === 'lexicon invalid') {
			return invokeUnchecked(undefined, surface.scanAccountNarration, [
				'Opt check holds: age is 25',
				logical,
				logicalResult,
				{ register: 'unknown-register' },
			])
		}
		if (input === 'glossary invalid') {
			return surface.scanAccountNarration('Opt check holds: age is 25', logical, logicalResult, {
				glossary: { labels: { age: '' } },
			})
		}
		return invokeUnchecked(undefined, surface.scanAccountNarration, [
			'Opt check holds: age is 25',
			logical,
			logicalResult,
			{ labels: 'no' },
		])
	}
	if (input === 'valid') return new InterpretContext({ history: 1 })
	if (input === 'non-record') return Reflect.construct(InterpretContext, ['bad'])
	if (input === 'unknown key') return Reflect.construct(InterpretContext, [{ bogus: true }])
	if (input === 'invalid value') return Reflect.construct(InterpretContext, [{ history: -1 }])
	return Reflect.construct(InterpretContext, [createThrowingOptionBag('session')])
}

function measureOptionDoorOutcome(door: string, input: string): string {
	const trapped = captureError(() => runOptionDoor(door, input))
	if (trapped === undefined) return 'accepted'
	return surface.isInterpretError(trapped) ? trapped.code : 'UNKNOWN'
}

/** Lists all condition combinations covered by the `options` decision matrix. */
export const OPTIONS_SUBJECTS: readonly MatrixSubject[] = [
	{ door: 'standard', input: 'valid' },
	{ door: 'standard', input: 'non-record' },
	{ door: 'standard', input: 'unknown key' },
	{ door: 'standard', input: 'invalid value' },
	{ door: 'standard', input: 'getter throw' },
	{ door: 'Interpret', input: 'context+history' },
	{ door: 'Narrator', input: 'lexicon invalid' },
	{ door: 'Narrator', input: 'glossary invalid' },
	{ door: 'scanAccountNarration', input: 'lexicon invalid' },
	{ door: 'scanAccountNarration', input: 'glossary invalid' },
	{ door: 'scanAccountNarration', input: 'non-word fault' },
]

/** Evaluates all option-resolution doors and fault classes against real constructors and functions. */
export function buildOptionsCases(): readonly MatrixCase[] {
	return OPTIONS_SUBJECTS.map((subject, index) => ({
		label: `options-${String(index + 1)}`,
		subject,
		observed: {
			outcome: measureOptionDoorOutcome(String(subject.door), String(subject.input)),
		},
	}))
}

/** Lists all 32 `(register, lexiconOverride, variantsOverride, ordinal)` combinations. */
export const REGISTER_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects({
	register: surface.NARRATOR_REGISTERS,
	lexiconOverride: ['absent', 'present'],
	variantsOverride: ['absent', 'present'],
	ordinal: [0, 1],
})

function hasCoherentPoolPunctuation(pool: surface.FramePool): boolean {
	for (const templates of Object.values(pool)) {
		if (templates === undefined || templates.length === 0) continue
		const hasSemicolon = templates.map((template) => template.includes(';'))
		if (templates.some((template) => template.includes('—'))) return false
		if (new Set(hasSemicolon).size > 1) return false
	}
	return true
}

/** Evaluates register resolution, precedence, and punctuation coherence against real `Narrator` instances. */
export function buildRegisterCases(): readonly MatrixCase[] {
	return REGISTER_SUBJECTS.map((subject, index) => {
		const register = surface.isNarratorRegister(subject.register) ? subject.register : 'standard'
		const lexiconOverride = subject.lexiconOverride === 'present'
		const variantsOverride = subject.variantsOverride === 'present'
		const ordinal = subject.ordinal === 1 ? 1 : 0
		const narrator = surface.createNarrator({
			register,
			glossary: { labels: { a: 'Alpha', b: 'Beta' } },
			...(lexiconOverride
				? { lexicon: { frames: { 'fact.equal': '{{label}} via {{actual}}' } } }
				: {}),
			...(variantsOverride
				? { variants: { 'fact.equal': ['{{label}} by0 {{actual}}', '{{label}} by1 {{actual}}'] } }
				: {}),
		})
		const def = createLogicalDefinition('reg', 'Register check', [
			createRule(
				'r1',
				[createAtom('a', 'equals', 10), createAtom('b', 'equals', 20)],
				createAtom('ok', 'equals', true),
			),
		])
		const res = createLogicalReasoner().reason({ a: 10, b: 20 }, def)
		const rendered = narrator.narrate(def, res).lines[0]?.lines[ordinal]?.text ?? ''
		const source = variantsOverride
			? rendered.includes(`by${String(ordinal)}`)
				? 'variants'
				: 'unexpected'
			: lexiconOverride
				? rendered.includes('via')
					? 'lexicon'
					: 'unexpected'
				: Object.hasOwn(surface.REGISTER_VARIANTS[register], 'fact.equal')
					? 'registerPool'
					: 'defaultLexicon'
		const coherent = hasCoherentPoolPunctuation(surface.REGISTER_VARIANTS[register])
			? 'coherent'
			: 'incoherent'
		return {
			label: `register-${String(index + 1)}`,
			subject,
			observed: { source, punctuation: coherent },
		}
	})
}

/** Lists all 12 `(surface, context)` pairs covered by the `sense` decision matrix. */
export const SENSE_SUBJECTS: readonly MatrixSubject[] = [
	{ surface: 'rule', context: 'requirement' },
	{ surface: 'rule', context: 'breach' },
	{ surface: 'verdict', context: 'breachNonStandard' },
	{ surface: 'verdict', context: 'breachStandard' },
	{ surface: 'fact', context: 'positiveUnmet' },
	{ surface: 'fact', context: 'xorOrNegatedMet' },
	{ surface: 'rating', context: 'partial' },
	{ surface: 'rating', context: 'faulted' },
	{ surface: 'neighborRefusal', context: 'withWord' },
	{ surface: 'neighborRefusal', context: 'noWord' },
	{ surface: 'reasonRefusal', context: 'withDef' },
	{ surface: 'reasonRefusal', context: 'noDef' },
]

function measureSenseFrame(
	logicalReasoner: ReturnType<typeof createLogicalReasoner>,
	surfaceName: string,
	contextName: string,
): string {
	if (surfaceName === 'rule' || surfaceName === 'verdict') {
		const definition = createLogicalDefinition('sense', 'Review', [
			createRule('r1', [createAtom('late', 'equals', true)], createAtom('hit', 'equals', true), {
				name: 'Late check',
			}),
			createRule('goal', [createAtom('hit', 'not', true)], createAtom('ok', 'equals', true), {
				name: 'Final',
			}),
		])
		const subject = surfaceName === 'verdict' ? { late: false } : { late: true }
		const result = logicalReasoner.reason(subject, definition)
		const register = contextName === 'breachStandard' ? 'standard' : 'plain'
		const senses =
			surfaceName === 'verdict'
				? ({ goal: 'breach' } as const)
				: contextName === 'breach'
					? ({ r1: 'breach' } as const)
					: undefined
		const narrator = surface.createNarrator({
			register,
			glossary: {
				labels: { late: 'After hours' },
				...(senses === undefined ? {} : { senses }),
			},
		})
		const rendered = surface.renderAccount(narrator.narrate(definition, result))
		if (surfaceName === 'verdict') {
			if (contextName === 'breachStandard') {
				return rendered.includes('triggered') ? 'lexicon.breaches' : 'lexicon.verdicts'
			}
			const conciseUnmet = surface.createNarrator({
				register: 'concise',
				glossary: { labels: { late: 'After hours' }, senses: { goal: 'breach' } },
			})
			const conciseRes = logicalReasoner.reason({ late: true }, definition)
			const conciseText = surface.renderAccount(conciseUnmet.narrate(definition, conciseRes))
			const clauseNarrator = surface.createNarrator({
				register: 'clause',
				glossary: { labels: { late: 'After hours' }, senses: { goal: 'breach' } },
			})
			const clauseText = surface.renderAccount(clauseNarrator.narrate(definition, conciseRes))
			const settledOk = narrator.verify(rendered, definition, result, { subject }).passed
			const cycleDef = createLogicalDefinition('sense', 'Final', [
				createRule('goal', [createAtom('hit', 'equals', true)], createAtom('hit', 'equals', true)),
			])
			const cycleRes = logicalReasoner.reason({}, cycleDef)
			const refusedOk = !narrator.verify('Final is triggered', cycleDef, cycleRes).passed
			return rendered.includes('is triggered') &&
				conciseText.includes('clear') &&
				clauseText.includes('not triggered') &&
				settledOk &&
				refusedOk
				? 'lexicon.breaches'
				: 'mismatch'
		}
		return rendered.includes('is triggered') ? 'lexicon.breaches' : 'lexicon.rules'
	}
	if (surfaceName === 'fact') {
		const definition = createLogicalDefinition('bools', 'Session check', [
			createRule(
				'r1',
				contextName === 'positiveUnmet'
					? [createAtom('age', 'from', 18), createAtom('evening', 'equals', true)]
					: [
							createCompound('xor', [
								createAtom('age', 'from', 18),
								createAtom('evening', 'equals', true),
							]),
						],
				createAtom('ok', 'equals', true),
				{ name: 'Session' },
			),
		])
		const result = logicalReasoner.reason({ age: 25, evening: false }, definition)
		const narrator = surface.createNarrator({
			glossary: { labels: { age: 'Age', evening: 'Evening' } },
		})
		const rendered = surface.renderAccount(narrator.narrate(definition, result))
		return rendered.includes(', and must be true') ? 'fact.required' : 'fact.equal'
	}
	if (surfaceName === 'rating') {
		const rating = buildFamilyRating()
		const rater = createRater()
		const ratingSubject =
			contextName === 'partial'
				? requireSetupValue(FAMILY_RATINGS.costly).subject
				: requireSetupValue(FAMILY_RATINGS.noroom).subject
		const result = rater.rate(rating, ratingSubject)
		rater.destroy()
		const rendered = surface.renderAccount(surface.createNarrator().narrate(rating, result), {
			detail: 'line',
		})
		return rendered.startsWith('No total for') ? 'result.partial' : 'result.refused'
	}
	if (surfaceName === 'neighborRefusal') {
		const narrator = surface.createNarrator()
		const text = narrator.explain({
			text: '"5"',
			start: 0,
			end: 1,
			reason: 'before',
			...(contextName === 'withWord' ? { word: 'about' } : {}),
		})
		return text.includes('"about" comes before it') ? 'lexicon.neighbors' : 'lexicon.refusals'
	}
	if (surfaceName === 'reasonRefusal') {
		const quote = createQuantitativeDefinition('quote', 'Booking quote', [
			createFactorGroup('hold', 'sum', [createStaticFactor('deposit', 50, { name: 'Deposit' })], {
				name: 'Hold',
			}),
		])
		const refusal: ReasonRefusal = { cause: 'required', group: 'hold', factor: 'deposit' }
		const narrator = surface.createNarrator()
		const text =
			contextName === 'withDef' ? narrator.explain(refusal, quote) : narrator.explain(refusal)
		return text.includes('Hold: Deposit') ? 'namedParts' : 'rawIds'
	}
	return 'unknown'
}

/** Evaluates rule senses, boolean polarity, partial ratings, neighbor refusals, and refusal definitions. */
export function buildSenseCases(): readonly MatrixCase[] {
	const logicalReasoner = createLogicalReasoner()
	return SENSE_SUBJECTS.map((subject, index) => ({
		label: `sense-${String(index + 1)}`,
		subject,
		observed: {
			frame: measureSenseFrame(logicalReasoner, String(subject.surface), String(subject.context)),
		},
	}))
}

function requireSetupValue<TValue>(value: TValue | undefined): TValue {
	if (value === undefined) throw new Error('Expected test fixture value')
	return value
}

/** Lists all 11 scenarios covered by the `readback` decision matrix. */
export const READBACK_SUBJECTS: readonly MatrixSubject[] = [
	{ channel: 'polarity', source: 'lexiconCues', truth: 'clean' },
	{ channel: 'polarity', source: 'lexiconCues', truth: 'inverted' },
	{ channel: 'polarity', source: 'glossaryCues', truth: 'clean' },
	{ channel: 'polarity', source: 'glossaryCues', truth: 'inverted' },
	{ channel: 'subrule', source: 'breachRule', truth: 'contradicted' },
	{ channel: 'numericLink', source: 'frameLink', truth: 'clean' },
	{ channel: 'numericLink', source: 'frameLink', truth: 'swapped' },
	{ channel: 'numericLink', source: 'participialBridge', truth: 'clean' },
	{ channel: 'numericLink', source: 'participialBridge', truth: 'swapped' },
	{ channel: 'shortLabel', source: 'glossaryShort', truth: 'clean' },
	{ channel: 'control', source: 'collisionLabel', truth: 'clean' },
]

function verifyReadbackSubject(
	entry: MatrixSubject,
	reasoner: ReturnType<typeof createLogicalReasoner>,
	loan: LogicalDefinition,
	metResult: ReasonResult,
	subject: Subject,
) {
	const channel = String(entry.channel)
	const source = String(entry.source)
	const truth = String(entry.truth)
	if (source === 'lexiconCues') {
		const narrator = surface.createNarrator({
			glossary: { labels: { age: 'Age', score: 'Score' } },
			lexicon: { cues: { met: ['sanctioned'], unmet: ['barred'] } },
		})
		const text =
			truth === 'clean'
				? 'Loan review is sanctioned: Age is 25 and Score is 720'
				: 'Loan review is barred: Age is 25 and Score is 720'
		return narrator.verify(text, loan, metResult, { subject })
	}
	if (source === 'glossaryCues') {
		const narrator = surface.createNarrator({
			glossary: {
				labels: { age: 'Age', score: 'Score' },
				cues: { met: ['greenlit'], unmet: ['vetoed'] },
			},
		})
		const text =
			truth === 'clean'
				? 'Loan review is greenlit: Age is 25 and Score is 720'
				: 'Loan review is vetoed: Age is 25 and Score is 720'
		return narrator.verify(text, loan, metResult, { subject })
	}
	if (channel === 'subrule') {
		const breachDef = createLogicalDefinition('rev', 'Review', [
			createRule('br', [createAtom('late', 'equals', true)], createAtom('hit', 'equals', true), {
				name: 'Late fee breach',
			}),
			createRule('goal', [createAtom('hit', 'not', true)], createAtom('ok', 'equals', true), {
				name: 'Grant',
			}),
		])
		const breachRes = reasoner.reason({ late: true }, breachDef)
		const narrator = surface.createNarrator({
			register: 'plain',
			glossary: { labels: { late: 'Late arrival' }, senses: { br: 'breach' } },
		})
		return narrator.verify(
			'Review does not pass because Late fee breach is not triggered and Late arrival is true',
			breachDef,
			breachRes,
			{ subject: { late: true } },
		)
	}
	if (source === 'frameLink') {
		const narrator = surface.createNarrator({
			glossary: { labels: { age: 'Age', score: 'Score' } },
			lexicon: { frames: { 'fact.equal': '{{label}} settles at {{actual}}' } },
		})
		const text =
			truth === 'clean'
				? 'Loan review holds: Age settles at 25 and Score settles at 720'
				: 'Loan review holds: Age settles at 720 and Score settles at 25'
		return narrator.verify(text, loan, metResult, { subject })
	}
	if (source === 'participialBridge') {
		const narrator = surface.createNarrator({
			glossary: { labels: { age: 'Age', score: 'Score' } },
		})
		const text =
			truth === 'clean'
				? 'Loan review holds: Age reaches 25 while Score stands at 720'
				: 'Loan review holds: Age reaches 720 while Score stands at 25'
		return narrator.verify(text, loan, metResult, { subject })
	}
	if (source === 'glossaryShort') {
		const narrator = surface.createNarrator({
			glossary: {
				labels: { age: 'Applicant age', score: 'Applicant credit score' },
				shorts: { age: 'Age', score: 'Score' },
			},
		})
		return narrator.verify('Loan review holds: Age is 25 and Score is 720', loan, metResult, {
			subject,
		})
	}
	const clearedDef = createLogicalDefinition('clr', 'Batch review', [
		createRule('r1', [createAtom('cleared', 'equals', true)], createAtom('ok', 'equals', true), {
			name: 'Clear check',
		}),
	])
	const clearedRes = reasoner.reason({ cleared: false }, clearedDef)
	const narrator = surface.createNarrator({
		glossary: { labels: { cleared: 'Batch cleared' }, cues: { met: ['cleared'] } },
	})
	const text = surface.renderAccount(narrator.narrate(clearedDef, clearedRes))
	return narrator.verify(text, clearedDef, clearedRes, { subject: { cleared: false } })
}

/** Evaluates read-back cue compilation, subrule contradictions, numeric links, and shorts through `Narrator.verify`. */
export function buildReadbackCases(): readonly MatrixCase[] {
	const reasoner = createLogicalReasoner()
	const loan = createLogicalDefinition('loan', 'Loan review', [
		createRule('age-rule', [createAtom('age', 'from', 21)], createAtom('adult', 'equals', true), {
			name: 'Age rule',
		}),
		createRule(
			'grant',
			[createAtom('adult', 'equals', true), createAtom('score', 'from', 640)],
			createAtom('approved', 'equals', true),
			{ name: 'Final grant' },
		),
	])
	const subject = { age: 25, score: 720 }
	const metResult = reasoner.reason(subject, loan)
	return READBACK_SUBJECTS.map((entry, index) => {
		const verified = verifyReadbackSubject(entry, reasoner, loan, metResult, subject)
		return {
			label: `readback-${String(index + 1)}`,
			subject: entry,
			observed: { passed: verified.passed ? 'pass' : 'reject', polarity: verified.polarity },
		}
	})
}

/** Lists all 16 `(detail, layout, children)` combinations covered by `prose.md`. */
export const PROSE_SUBJECTS: readonly MatrixSubject[] = [
	...buildMatrixSubjects({
		detail: ['line', 'reasons', 'full'],
		layout: surface.PROSE_LAYOUTS,
		children: ['folded', 'unfolded'],
	}),
	{ detail: 'line', layout: 'sentence', children: 'ended' },
	{ detail: 'reasons', layout: 'paragraph', children: 'ended' },
	{ detail: 'reasons', layout: 'paragraph', children: 'multiLower' },
	{ detail: 'reasons', layout: 'paragraph', children: 'section' },
]

/** Evaluates `renderProse` across detail, layout, punctuated heads, lowercase openers, and section siblings. */
export function buildProseCases(): readonly MatrixCase[] {
	const narrator = surface.createNarrator()
	const foldedAccount: Account = {
		id: 'prose-folded',
		name: 'Prose folded',
		lines: [
			surface.buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Pass one holds',
				summary: 'Pass one holds: Age is 25',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: true,
						text: 'Pass one holds: Age is 25',
					}),
				],
			}),
			surface.buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Pass two holds',
				summary: 'Pass two holds: Score is 720',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: true,
						text: 'Pass two holds: Score is 720',
					}),
				],
			}),
		],
	}
	const unfoldedAccount: Account = {
		id: 'prose-unfolded',
		name: 'Prose unfolded',
		lines: [
			surface.buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Pass one holds',
				summary: 'Pass one holds, because Income check holds',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: true,
						text: 'Income check holds',
					}),
					surface.buildAccountLine({
						role: 'step',
						state: 'met',
						decisive: false,
						text: 'Residence verified',
					}),
				],
			}),
			surface.buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Pass two holds',
				summary: 'Pass two holds, because Score check holds',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: true,
						text: 'Score check holds',
					}),
				],
			}),
		],
	}
	const endedAccount: Account = {
		id: 'prose-ended',
		name: 'Prose ended',
		lines: [
			surface.buildAccountLine({
				role: 'verdict',
				state: 'unread',
				decisive: true,
				text: 'Referral: Vessel review.',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'unread',
						decisive: true,
						text: 'vessel length check.',
						lines: [
							surface.buildAccountLine({
								role: 'reason',
								state: 'unread',
								decisive: true,
								text: 'length is 18 meters',
							}),
						],
					}),
				],
			}),
			surface.buildAccountLine({
				role: 'verdict',
				state: 'unread',
				decisive: true,
				text: 'Safety alert!',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'unread',
						decisive: true,
						text: 'lifejackets required?',
						lines: [
							surface.buildAccountLine({
								role: 'reason',
								state: 'unread',
								decisive: true,
								text: 'vest count is 2',
							}),
						],
					}),
				],
			}),
		],
	}
	const multiLowerAccount: Account = {
		id: 'prose-multi-lower',
		name: 'Prose multi-lower',
		lines: [
			surface.buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Tier review holds',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: true,
						text: 'dti is 0.35',
					}),
					surface.buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: true,
						text: 'tier is B2',
					}),
				],
			}),
			surface.buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Reserve check holds',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: true,
						text: 'reserves exceed minimum',
					}),
				],
			}),
		],
	}
	const sectionAccount: Account = {
		id: 'prose-section',
		name: 'Prose section',
		lines: [
			surface.buildAccountLine({
				role: 'verdict',
				state: 'unread',
				decisive: true,
				text: 'Booking program: referral',
				summary: 'Booking program: referral, because Referral: Harbor master reviews vessels.',
			}),
			surface.buildAccountLine({
				role: 'condition',
				state: 'unread',
				decisive: true,
				text: 'Referral: Harbor master reviews vessels.',
				lines: [
					surface.buildAccountLine({
						role: 'reason',
						state: 'unread',
						decisive: true,
						text: 'vessel length is 18 meters',
					}),
				],
			}),
		],
	}
	return PROSE_SUBJECTS.map((subject, index) => {
		const detail =
			subject.detail === 'line' || subject.detail === 'reasons' || subject.detail === 'full'
				? subject.detail
				: 'reasons'
		const layout = subject.layout === 'sentence' ? 'sentence' : 'paragraph'
		const children = typeof subject.children === 'string' ? subject.children : 'unfolded'
		const account =
			children === 'folded'
				? foldedAccount
				: children === 'ended'
					? endedAccount
					: children === 'multiLower'
						? multiLowerAccount
						: children === 'section'
							? sectionAccount
							: unfoldedAccount
		const prose = surface.renderProse(account, narrator, { detail, layout })
		const preservesFacts =
			children === 'folded'
				? prose.includes('Pass one holds: Age is 25') &&
					prose.includes('Pass two holds: Score is 720') &&
					!prose.includes('Pass one holds. Pass one holds')
				: children === 'ended'
					? detail === 'line'
						? prose.includes('Referral: Vessel review. Here, vessel length check.') &&
							prose.includes('Safety alert! Here, lifejackets required?') &&
							!prose.includes('because')
						: prose.includes('vessel length check. Here, length is 18 meters.') &&
							prose.includes('lifejackets required? Here, vest count is 2.') &&
							!prose.includes('because')
					: children === 'multiLower'
						? prose.includes('Tier review holds because dti is 0.35 and tier is B2.') &&
							prose.includes('Reserve check holds because reserves exceed minimum.')
						: children === 'section'
							? prose.split('Referral: Harbor master reviews vessels.').length === 2 &&
								prose.includes('Booking program: referral.') &&
								prose.includes('Here, vessel length is 18 meters.')
							: prose.includes('Income check holds') && prose.includes('Score check holds')
		const separator = prose.includes('\n\n')
			? 'paragraph'
			: prose.includes(' ')
				? 'space'
				: 'single'
		const includesNonDecisive = prose.includes('Residence verified') ? 'included' : 'omitted'
		return {
			label: `prose-${String(index + 1)}`,
			subject,
			observed: {
				preservesFacts: preservesFacts ? 'preserved' : 'missing',
				separator,
				includesNonDecisive,
			},
		}
	})
}

/** Lists all 15 policy scenarios covered by the `continuation` decision matrix. */
export const CONTINUATION_SUBJECTS: readonly MatrixSubject[] = [
	{
		namesDomain: true,
		continued: 'open',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'open',
		evidence: 'anchored',
		keywordTie: true,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'absent',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'unmatched',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'failed',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'unheld',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'reversioned',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'settled',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'open',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: true,
	},
	{
		namesDomain: false,
		continued: 'open',
		evidence: 'ungrounded',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'open',
		evidence: 'singleReply',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'open',
		evidence: 'multiReply',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'open',
		evidence: 'anchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'settled',
		evidence: 'cuedAnchored',
		keywordTie: false,
		actionConflict: false,
	},
	{
		namesDomain: false,
		continued: 'settled',
		evidence: 'cuedBare',
		keywordTie: false,
		actionConflict: false,
	},
]

function seedContinuationTurn(
	continuedState: string,
	interpret: InstanceType<typeof surface.Interpret>,
	loanRecipe: Recipe,
): Interpretation | undefined {
	if (continuedState === 'unmatched') return interpret.interpret('hello there')
	if (continuedState === 'failed') {
		const highFloor = new surface.Interpret({
			recipes: [loanRecipe],
			history: 2,
			floor: 0.9,
		})
		try {
			const seededOpen = highFloor.interpret('check loan credit score 720')
			return highFloor.interpret('credit score 720', { previous: seededOpen })
		} finally {
			highFloor.destroy()
		}
	}
	if (continuedState === 'unheld') {
		const open = interpret.interpret('check loan credit score 720')
		interpret.remove(loanRecipe.id)
		return open
	}
	if (continuedState === 'reversioned') {
		const open = interpret.interpret('check loan credit score 720')
		interpret.add({ ...loanRecipe, name: 'Loan v2' })
		return open
	}
	if (continuedState === 'settled') {
		return interpret.interpret('check loan credit score 720 and down payment is 60000')
	}
	if (continuedState === 'open') {
		return interpret.interpret('check loan credit score 720')
	}
	return undefined
}

function measureContinuationSubject(
	entry: MatrixSubject,
): Readonly<Record<string, string | boolean>> {
	const loanRecipe = buildLoanRecipe({
		intents: ['check', 'evaluate'],
		keywords: ['loan', 'mortgage', 'sharedCue'],
		mappings: [
			{ entity: 'score', aliases: ['credit score'], field: 'score' },
			{ entity: 'downPayment', aliases: ['down payment'], field: 'downPayment' },
		],
		shape: objectShape({
			score: numberShape({ min: 300 }),
			downPayment: numberShape({ min: 0 }),
		}),
	})
	const shippingRecipe = buildInsuranceRecipe({
		id: 'shipping',
		name: 'Shipping quote',
		domain: 'shipping',
		keywords: ['freight', 'sharedCue'],
	})
	const interpret = new surface.Interpret({
		recipes: [loanRecipe, shippingRecipe],
		history: 4,
	})
	try {
		const continuedState = typeof entry.continued === 'string' ? entry.continued : 'open'
		const evidence = typeof entry.evidence === 'string' ? entry.evidence : 'ungrounded'
		const previous =
			continuedState === 'open' && evidence === 'multiReply'
				? interpret.interpret('check loan credit score 100')
				: seedContinuationTurn(continuedState, interpret, loanRecipe)

		const namesDomain = entry.namesDomain === true
		const keywordTie = entry.keywordTie === true
		const actionConflict = entry.actionConflict === true

		const followUp = namesDomain
			? 'loan credit score 720 and down payment is 60000'
			: keywordTie
				? 'sharedCue down payment is 60000'
				: actionConflict
					? 'remove down payment is 60000'
					: evidence === 'anchored'
						? 'down payment is 60000'
						: evidence === 'singleReply'
							? '$60,000'
							: evidence === 'multiReply'
								? '500'
								: evidence === 'cuedAnchored'
									? 'actually change down payment to 80000'
									: evidence === 'cuedBare'
										? 'actually change to 80000'
										: 'hello there'

		const turn =
			previous === undefined
				? interpret.interpret(followUp)
				: interpret.interpret(followUp, { previous })
		const hasNoRecipe = turn.failures.some((failure) => failure.code === 'NO_RECIPE')
		const outcome = hasNoRecipe
			? 'noRecipe'
			: turn.intent.confidence >= surface.CONFIDENCE_EXACT || namesDomain
				? 'own'
				: 'inherited'
		return {
			outcome,
			subjectAllowed: turn.subject === undefined ? 'no' : 'yes',
		}
	} finally {
		interpret.destroy()
	}
}

/** Evaluates open-turn continuation policy rules against `Interpret` across all `continuation.md` cells. */
export function buildContinuationCases(): readonly MatrixCase[] {
	return CONTINUATION_SUBJECTS.map((subject, index) => ({
		label: `continuation-${String(index + 1)}`,
		subject,
		observed: measureContinuationSubject(subject),
	}))
}

/** Lists all 11 conditions covered by the `question` decision matrix. */
export const QUESTION_SUBJECTS: readonly MatrixSubject[] = [
	{
		fault: 'missing',
		suppressed: true,
		defaulted: false,
		hasQuestion: false,
		hasDescription: false,
	},
	{
		fault: 'missing',
		suppressed: false,
		defaulted: false,
		hasQuestion: true,
		hasDescription: true,
	},
	{
		fault: 'missing',
		suppressed: false,
		defaulted: false,
		hasQuestion: false,
		hasDescription: true,
	},
	{
		fault: 'missing',
		suppressed: false,
		defaulted: false,
		hasQuestion: false,
		hasDescription: false,
	},
	{ fault: 'other', suppressed: false, defaulted: false, hasQuestion: true, hasDescription: true },
	{ fault: 'other', suppressed: false, defaulted: false, hasQuestion: false, hasDescription: true },
	{
		fault: 'other',
		suppressed: false,
		defaulted: false,
		hasQuestion: false,
		hasDescription: false,
	},
	{ fault: 'clear', suppressed: false, defaulted: true, hasQuestion: false, hasDescription: false },
	{ fault: 'clear', suppressed: false, defaulted: false, hasQuestion: true, hasDescription: true },
	{ fault: 'clear', suppressed: false, defaulted: false, hasQuestion: false, hasDescription: true },
	{
		fault: 'clear',
		suppressed: false,
		defaulted: false,
		hasQuestion: false,
		hasDescription: false,
	},
]

function measureQuestionSubject(subject: MatrixSubject, intent: Intent) {
	const fault = String(subject.fault)
	const suppressed = subject.suppressed === true
	const defaulted = subject.defaulted === true
	const hasQuestion = subject.hasQuestion === true
	const hasDescription = subject.hasDescription === true
	const narrator = surface.createNarrator({
		glossary: {
			labels: { a: 'Input A', b: 'Target B' },
			...(hasQuestion
				? { questions: { a: 'Custom question for A?', b: 'Custom question for B?' } }
				: {}),
		},
	})
	const clarifier = new surface.Clarifier({ narrator })
	if (suppressed) {
		const recipe = buildInterpretRecipe({
			mappings: [{ entity: 'a', aliases: [], field: 'a' }],
			computations: [
				{ field: 'b', expression: createOperation('add', createVariable('a'), createConstant(1)) },
			],
			shape: objectShape({ a: numberShape({ min: 1 }), b: numberShape() }),
		})
		const clarified = clarifier.clarify(
			[{ name: 'a', value: 0, provenance: { category: 'extracted' }, confidence: 1 }],
			recipe,
			undefined,
			intent,
		)
		const targetAmbiguity = clarified.ambiguities.find((item) => formatField(item.field) === 'b')
		return {
			emitted: targetAmbiguity === undefined ? 'suppressed' : 'asked',
			source: 'omitted',
			prefixed: 'plain',
		}
	}
	const fieldShape =
		fault === 'other'
			? numberShape({
					min: 10,
					...(hasDescription ? { description: 'Described number at least 10' } : {}),
				})
			: defaulted
				? optionalShape(
						numberShape(hasDescription ? { description: 'Described number' } : undefined),
						{ default: 12 },
					)
				: numberShape(hasDescription ? { description: 'Described number' } : undefined)
	const recipe = buildInterpretRecipe({
		mappings: [{ entity: 'a', aliases: [], field: 'a' }],
		shape: objectShape({ a: fieldShape }),
	})
	const entities: readonly Entity[] =
		fault === 'other'
			? [{ name: 'a', value: 5, provenance: { category: 'extracted' }, confidence: 1 }]
			: fault === 'clear' && defaulted
				? [{ name: 'a', value: 12, provenance: { category: 'default' }, confidence: 1 }]
				: fault === 'clear'
					? [{ name: 'a', value: 15, provenance: { category: 'carried' }, confidence: 0.9 }]
					: []
	const unclaimed = fault === 'clear' ? [99] : []
	const clarified = clarifier.clarify(entities, recipe, undefined, intent, unclaimed)
	const ambiguity = requireSetupValue(
		clarified.ambiguities.find((item) => formatField(item.field) === 'a'),
	)
	const source = defaulted
		? 'default'
		: hasQuestion
			? 'glossary'
			: hasDescription
				? 'description'
				: 'entity'
	const prefixed = ambiguity.question.includes('at least 10') ? 'prefixed' : 'plain'
	return { emitted: 'asked', source, prefixed }
}

/** Evaluates `Clarifier` question source ordering, fault prefixing, and computed suppression. */
export function buildQuestionCases(): readonly MatrixCase[] {
	const intent: Intent = { action: 'calculate', domain: 'arithmetic', confidence: 1 }
	return QUESTION_SUBJECTS.map((subject, index) => ({
		label: `question-${String(index + 1)}`,
		subject,
		observed: measureQuestionSubject(subject, intent),
	}))
}

/** Lists all 8 syntactic-scope and longest-match scenarios covered by `scope.md` (`M12`). */
export const SCOPE_SUBJECTS: readonly MatrixSubject[] = [
	{ bracket: 'aside', origin: 'label', overlap: 'plain', truth: 'clean' },
	{ bracket: 'aside', origin: 'label', overlap: 'plain', truth: 'swapped' },
	{ bracket: 'heading', origin: 'part', overlap: 'plain', truth: 'clean' },
	{ bracket: 'heading', origin: 'part', overlap: 'plain', truth: 'swapped' },
	{ bracket: 'clause', origin: 'short', overlap: 'plain', truth: 'clean' },
	{ bracket: 'clause', origin: 'short', overlap: 'plain', truth: 'swapped' },
	{ bracket: 'sentence', origin: 'account', overlap: 'contained', truth: 'clean' },
	{ bracket: 'sentence', origin: 'label', overlap: 'contained', truth: 'swapped' },
]

/** Evaluates read-back scope isolation, heading state binding, mention containment, and short swaps. */
export function buildScopeCases(): readonly MatrixCase[] {
	const reasoner = createLogicalReasoner()
	const baseDef = createLogicalDefinition('loan', 'Loan review', [
		createRule('age-rule', [createAtom('age', 'from', 21)], createAtom('adult', 'equals', true), {
			name: 'Age rule',
		}),
		createRule(
			'grant',
			[createAtom('adult', 'equals', true), createAtom('score', 'from', 640)],
			createAtom('approved', 'equals', true),
			{ name: 'Final grant' },
		),
	])
	const subject = { age: 25, score: 720 }
	const metResult = reasoner.reason(subject, baseDef)
	return SCOPE_SUBJECTS.map((entry, index) => {
		const bracket = String(entry.bracket)
		const origin = String(entry.origin)
		const clean = entry.truth === 'clean'
		const narrator =
			origin === 'short'
				? surface.createNarrator({
						glossary: {
							labels: { age: 'Applicant age', score: 'Applicant credit score' },
							shorts: { age: 'Age', score: 'Score' },
						},
					})
				: origin === 'label' && entry.overlap === 'contained'
					? surface.createNarrator({
							glossary: {
								labels: { age: 'Applicant age', score: 'Applicant credit score' },
								shorts: { age: 'age', score: 'score' },
							},
						})
					: surface.createNarrator({
							glossary: { labels: { age: 'Age', score: 'Score' } },
						})
		const def =
			origin === 'account'
				? createLogicalDefinition('age-review', 'Age review', baseDef.rules)
				: baseDef
		const res = origin === 'account' ? reasoner.reason(subject, def) : metResult
		const text =
			bracket === 'aside'
				? clean
					? 'Loan review holds (batch 25): Score is 720 and Age is 25'
					: 'Loan review holds: Age is 25 (Score is 25) and Score is 720'
				: bracket === 'heading'
					? clean
						? 'Loan review holds. Age rule: applies. Age is 25 and Score is 720'
						: 'Loan review holds. Age rule: does not apply. Age is 25 and Score is 720'
					: bracket === 'clause'
						? clean
							? 'Loan review holds: Age is 25 and Score is 720'
							: 'Loan review holds: Age is 720 and Score is 25'
						: origin === 'account'
							? 'Age review holds: Age is 25 and Score is 720'
							: 'Loan review holds: Applicant credit score is 25 and Applicant age is 720'
		const verified = narrator.verify(text, def, res, { subject })
		const scopes = surface.extractReadbackScopes(text)
		const hasAside = scopes.some((sent) =>
			sent.scopes.some((child) => child.scopes.some((inner) => inner.bracket === 'aside')),
		)
		const peerSwapMissing =
			origin === 'short' &&
			!clean &&
			(verified.values.swaps.length !== 2 ||
				verified.values.swaps.some((swap) => swap.peer === undefined))
		return {
			label: `scope-${String(index + 1)}`,
			subject: entry,
			observed: {
				passed: peerSwapMissing ? 'missingPeers' : verified.passed ? 'pass' : 'reject',
				isolated: hasAside ? 'yes' : 'no',
			},
		}
	})
}

/** Lists all directional comparison and `strict` combinations covered by `direction.md` (`M13`). */
export const DIRECTION_SUBJECTS: readonly MatrixSubject[] = [
	...(['above', 'below', 'from', 'to', 'between', 'outside'] as const).flatMap((comparison) =>
		(['holds', 'fails'] as const).flatMap((polarity) =>
			(['clean', 'flip'] as const).flatMap((mutation) =>
				[false, true].map((strict) => ({ comparison, polarity, mutation, strict })),
			),
		),
	),
	...(['above', 'below', 'from', 'to'] as const).flatMap((comparison) =>
		(['holds', 'fails'] as const).flatMap((polarity) =>
			[false, true].map((strict) => ({ comparison, polarity, mutation: 'swappedOrder', strict })),
		),
	),
	{ comparison: 'structure', polarity: 'holds', mutation: 'causalReversal', strict: false },
	{ comparison: 'structure', polarity: 'holds', mutation: 'causalReversal', strict: true },
	{ comparison: 'structure', polarity: 'holds', mutation: 'unexpected', strict: false },
	{ comparison: 'structure', polarity: 'holds', mutation: 'unexpected', strict: true },
]

/** Evaluates comparator direction verification, swapped order tolerance, causal order, and `strict`. */
export function buildDirectionCases(): readonly MatrixCase[] {
	const reasoner = createLogicalReasoner()
	const quantifierByOp: Readonly<
		Record<
			'above' | 'below' | 'from' | 'to' | 'between' | 'outside',
			{
				readonly bound: number | readonly [number, number]
				readonly pass: number
				readonly fail: number
			}
		>
	> = {
		above: { bound: 20, pass: 30, fail: 10 },
		below: { bound: 30, pass: 20, fail: 40 },
		from: { bound: 20, pass: 25, fail: 15 },
		to: { bound: 30, pass: 25, fail: 40 },
		between: { bound: [18, 30], pass: 25, fail: 40 },
		outside: { bound: [18, 30], pass: 40, fail: 25 },
	}
	const flippedWording = {
		above: { holds: 'is less than', fails: 'is more than' },
		below: { holds: 'is more than', fails: 'is less than' },
		from: { holds: 'is less than', fails: 'is at least' },
		to: { holds: 'is more than', fails: 'is at most' },
		between: { holds: 'is outside the range', fails: 'is in the range' },
		outside: { holds: 'is in the range', fails: 'is outside the range' },
	}
	return DIRECTION_SUBJECTS.map((entry, index) => {
		const comparison = String(entry.comparison)
		const polarity = String(entry.polarity)
		const mutation = String(entry.mutation)
		const strict = entry.strict === true
		const narrator = surface.createNarrator({
			glossary: { labels: { age: 'Age' } },
		})
		if (comparison === 'structure') {
			const def = createLogicalDefinition('loan', 'Loan review', [
				createRule('r1', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true), {
					name: 'Age check',
				}),
			])
			const subject = { age: 25 }
			const result = reasoner.reason(subject, def)
			const text =
				mutation === 'causalReversal'
					? 'Age check applies and Age is 25 because Loan review holds'
					: 'Loan review holds: Age is 25 (batch 999)'
			const verified = narrator.verify(text, def, result, { subject, strict })
			const reported =
				verified.comparisons.length > 0
					? 'comparisons'
					: verified.polarity === 'ambiguous'
						? 'ambiguous'
						: verified.values.unexpected.length > 0
							? 'unexpected'
							: 'clear'
			return {
				label: `direction-${String(index + 1)}`,
				subject: entry,
				observed: { passed: verified.passed ? 'pass' : 'reject', reported },
			}
		}
		const op =
			comparison === 'above' ||
			comparison === 'below' ||
			comparison === 'from' ||
			comparison === 'to' ||
			comparison === 'between' ||
			comparison === 'outside'
				? comparison
				: 'above'
		const spec = quantifierByOp[op]
		const holds = polarity === 'holds'
		const age = holds ? spec.pass : spec.fail
		const check = isArray(spec.bound)
			? createAtom('age', op === 'outside' ? 'outside' : 'between', [...spec.bound])
			: createAtom(
					'age',
					op === 'above' || op === 'below' || op === 'from' || op === 'to' ? op : 'above',
					spec.bound,
				)
		const def = createLogicalDefinition('cmp', 'Check review', [
			createRule('r1', [check], createAtom('ok', 'equals', true), { name: 'Age check' }),
		])
		const subject = { age }
		const result = reasoner.reason(subject, def)
		const cleanText = surface.renderAccount(narrator.narrate(def, result))
		const verdictWord = holds ? 'Check review holds' : 'Check review does not hold'
		const boundText = isArray(spec.bound)
			? `${String(spec.bound[0])} and ${String(spec.bound[1])}`
			: String(spec.bound)
		const swappedPhrasing: Readonly<
			Record<string, { readonly holds: string; readonly fails: string }>
		> = {
			above: { holds: '20 is below 30', fails: '20 is above 10' },
			below: { holds: '30 is above 20', fails: '30 is below 40' },
			from: { holds: '20 is at most 25', fails: '20 is above 15' },
			to: { holds: '30 is at least 25', fails: '30 is below 40' },
		}
		const text =
			mutation === 'swappedOrder'
				? `${verdictWord}: for Age, ${holds ? (swappedPhrasing[op]?.holds ?? '30 is above 20') : (swappedPhrasing[op]?.fails ?? '30 is below 40')}`
				: mutation === 'flip'
					? `${verdictWord}: Age is ${String(age)}, which ${holds ? flippedWording[op].holds : flippedWording[op].fails} ${boundText}`
					: cleanText
		const verified = narrator.verify(text, def, result, { subject, strict })
		const reported =
			verified.comparisons.length > 0
				? 'comparisons'
				: verified.polarity === 'ambiguous'
					? 'ambiguous'
					: verified.values.unexpected.length > 0
						? 'unexpected'
						: 'clear'
		return {
			label: `direction-${String(index + 1)}`,
			subject: entry,
			observed: { passed: verified.passed ? 'pass' : 'reject', reported },
		}
	})
}

/** Lists all 8 history scenarios covered by `revision.md` (`M14`). */
export const REVISION_SUBJECTS: readonly MatrixSubject[] = [
	{ history: 'stated' },
	{ history: 'restated' },
	{ history: 'conflict' },
	{ history: 'correction' },
	{ history: 'negation' },
	{ history: 'tie' },
	{ history: 'otherFieldRefusal' },
	{ history: 'amended' },
]

/** Evaluates multi-turn carry-over contraction across clean restatement, refusals, and amendment. */
export function buildRevisionCases(): readonly MatrixCase[] {
	const recipe: surface.Recipe = {
		id: 'shift-check',
		name: 'Shift check',
		domain: 'shift',
		intents: ['check'],
		mappings: [
			{ entity: 'hours', aliases: [], field: 'hours' },
			{ entity: 'rate', aliases: [], field: 'rate' },
		],
		computations: [],
		definition: createLogicalDefinition('shift', 'Shift', [
			createRule(
				'ok',
				[createAtom('hours', 'from', 1), createAtom('rate', 'from', 1)],
				createAtom('valid', 'equals', true),
			),
		]),
		shape: objectShape({ hours: numberShape(), rate: numberShape() }),
	}
	return REVISION_SUBJECTS.map((entry, index) => {
		const history = String(entry.history)
		const interpret = new surface.Interpret({
			recipes: [recipe],
			history: 6,
			extractor: new surface.Extractor({
				actions: { check: 'check' },
				domains: { shift: ['shift'] },
				defaults: false,
			}),
		})
		try {
			const turn1 = interpret.interpret('check shift hours 40')
			const turn2 =
				history === 'stated'
					? turn1
					: history === 'restated'
						? interpret.interpret('check shift hours 35')
						: history === 'conflict'
							? interpret.interpret('check shift hours 30 and hours 50')
							: history === 'correction'
								? interpret.interpret('check shift wait. changed hours 30')
								: history === 'negation'
									? interpret.interpret('check shift not hours 30')
									: history === 'tie'
										? interpret.interpret('check shift 30 hours 50')
										: history === 'otherFieldRefusal'
											? interpret.interpret('check shift rate 15 and rate 25')
											: interpret.interpret('check shift hours 30 and hours 50')
			const amended =
				history === 'amended'
					? interpret.amend(turn2, { entities: [{ name: 'hours', value: 35 }] })
					: undefined
			const followUp =
				amended === undefined
					? interpret.interpret('check shift rate 20')
					: interpret.interpret('check shift rate 20', { previous: amended })
			const carriedEntity = followUp.entities.find(
				(entity) => entity.name === 'hours' && entity.provenance.category === 'carried',
			)
			const expectedKept = history === 'restated' || history === 'amended' ? 35 : 40
			const hoursCarried = carriedEntity !== undefined && carriedEntity.value === expectedKept
			const hoursAsked = followUp.ambiguities.some((item) => formatField(item.field) === 'hours')
			return {
				label: `revision-${String(index + 1)}`,
				subject: entry,
				observed: {
					carried: hoursCarried ? 'kept' : 'retracted',
					asked: hoursAsked ? 'asked' : 'quiet',
				},
			}
		} finally {
			interpret.destroy()
		}
	})
}

/** Lists all 13 numeric/delimiter constructs covered by `scaling.md` (`M15`). */
export const SCALING_SUBJECTS: readonly MatrixSubject[] = [
	{ construct: 'decimalScale' },
	{ construct: 'precisionOverflow' },
	{ construct: 'integerOverflow' },
	{ construct: 'cardinalValid' },
	{ construct: 'cardinalRepeatHundred' },
	{ construct: 'cardinalAscendingScale' },
	{ construct: 'keyColon' },
	{ construct: 'parenthesized' },
	{ construct: 'markdownBold' },
	{ construct: 'unbalancedParen' },
	{ construct: 'currencyColon' },
	{ construct: 'hyphenModifier' },
	{ construct: 'postAnchorHedge' },
]

/** Evaluates exact scaling, cardinal grammar, delimiter stripping, and refused hedges/modifiers. */
export function buildScalingCases(): readonly MatrixCase[] {
	const shape = objectShape({
		amount: optionalShape(numberShape()),
		years: optionalShape(numberShape()),
	})
	const mappings: readonly surface.EntityRule[] = [
		{ entity: 'amount', aliases: [], field: 'amount' },
		{ entity: 'years', aliases: [], field: 'years' },
	]
	const inputs: Readonly<Record<string, string>> = {
		decimalScale: 'amount $2.05 million',
		precisionOverflow: 'amount 0.0000000001 thousand',
		integerOverflow: 'amount 9007199254740.9915 thousand',
		cardinalValid: 'amount two hundred fifty thousand',
		cardinalRepeatHundred: 'amount five hundred hundred',
		cardinalAscendingScale: 'amount two thousand three thousand',
		keyColon: 'amount:50000',
		parenthesized: '(amount 50000, years 3)',
		markdownBold: 'amount **50000**',
		unbalancedParen: 'amount 50000)',
		currencyColon: 'amount:$50000',
		hyphenModifier: 'amount 6-battery',
		postAnchorHedge: 'amount 50000ish',
	}
	const expectedAmount: Readonly<Record<string, number>> = {
		decimalScale: 2_050_000,
		cardinalValid: 250_000,
		keyColon: 50_000,
		parenthesized: 50_000,
		markdownBold: 50_000,
	}
	return SCALING_SUBJECTS.map((entry, index) => {
		const construct = String(entry.construct)
		const text = requireSetupValue(inputs[construct])
		const numbers = surface.scanNumbers(text)
		const compiled = surface.compileEntities(numbers, mappings, text, shape)
		const unreadableCause = numbers.find((n) => n.unreadable !== undefined)?.unreadable ?? 'clear'
		const amountEntity = compiled.entities.find((entity) => entity.name === 'amount')
		const yearsEntity = compiled.entities.find((entity) => entity.name === 'years')
		const boundOk =
			amountEntity !== undefined &&
			amountEntity.value === expectedAmount[construct] &&
			(construct !== 'parenthesized' || yearsEntity?.value === 3)
		const hedgeRefusedOk =
			construct !== 'postAnchorHedge' ||
			(numbers[0]?.hedged === true &&
				compiled.refusals?.items[0]?.reason === 'after' &&
				compiled.refusals.items[0].word === '"ish"')
		const outcome = boundOk
			? 'bound'
			: amountEntity !== undefined
				? 'wrongValue'
				: unreadableCause !== 'clear'
					? 'unreadable'
					: hedgeRefusedOk
						? 'refused'
						: 'missingRefusal'
		return {
			label: `scaling-${String(index + 1)}`,
			subject: entry,
			observed: { outcome, unreadableCause },
		}
	})
}

function measureReducedRuleState(
	rule: ReturnType<typeof createRule>,
	reasonChecks: readonly surface.RuleReason[],
	subject: Subject,
): CheckState | undefined {
	const reduced: Record<string, unknown> = {}
	for (const entry of reasonChecks) {
		const field = entry.check.field
		if (typeof field === 'string' && Object.hasOwn(subject, field)) {
			reduced[field] = subject[field]
		}
	}
	const def = createLogicalDefinition('reduced', 'Reduced', [rule])
	const res = createLogicalReasoner().reason(reduced, def)
	return 'rules' in res ? res.rules[0]?.state : undefined
}

/** Lists all 16 minimal-witness combinations covered by `witness.md` (`M16`). */
export const WITNESS_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects({
	mode: ['default', 'minimal'],
	shape: [
		'orSmallRight',
		'orTie',
		'andSingleUnmet',
		'andSmallRight',
		'impliesSmallRight',
		'orAllUnread',
		'mixedMetUnread',
		'nestedXor',
	],
})

/** Evaluates `M16` minimal-witness vs default reason selection and `T3` sufficiency. */
export function buildWitnessCases(): readonly MatrixCase[] {
	const reasoner = createLogicalReasoner()
	const atomA = createAtom('a', 'from', 10)
	const atomB = createAtom('b', 'from', 10)
	const atomC = createAtom('c', 'from', 10)
	const rules: Readonly<Record<string, ReturnType<typeof createRule>>> = {
		orSmallRight: createRule(
			'r',
			[createCompound('or', [createCompound('and', [atomA, atomB]), atomC])],
			createAtom('out', 'equals', true),
		),
		orTie: createRule(
			'r',
			[createCompound('or', [atomA, atomC])],
			createAtom('out', 'equals', true),
		),
		andSingleUnmet: createRule('r', [atomA, atomB], createAtom('out', 'equals', true)),
		andSmallRight: createRule(
			'r',
			[createCompound('and', [createCompound('or', [atomA, atomB]), atomC])],
			createAtom('out', 'equals', true),
		),
		impliesSmallRight: createRule(
			'r',
			[createCompound('implies', [createCompound('or', [atomA, atomB]), atomC])],
			createAtom('out', 'equals', true),
		),
		orAllUnread: createRule(
			'r',
			[createCompound('or', [atomA, atomB])],
			createAtom('out', 'equals', true),
		),
		mixedMetUnread: createRule('r', [atomA, atomB], createAtom('out', 'equals', true)),
		nestedXor: createRule(
			'r',
			[createCompound('xor', [atomA, atomB])],
			createAtom('out', 'equals', true),
		),
	}
	const subjects: Readonly<Record<string, Subject>> = {
		orSmallRight: { a: 20, b: 20, c: 20 },
		orTie: { a: 20, c: 20 },
		andSingleUnmet: { a: 20, b: 5 },
		andSmallRight: { a: 5, b: 5, c: 5 },
		impliesSmallRight: { a: 5, b: 5, c: 20 },
		orAllUnread: {},
		mixedMetUnread: { a: 20 },
		nestedXor: { a: 20, b: 5 },
	}
	return WITNESS_SUBJECTS.map((entry, index) => {
		const mode = String(entry.mode)
		const shapeKey = String(entry.shape)
		const rule = requireSetupValue(rules[shapeKey])
		const subject = requireSetupValue(subjects[shapeKey])
		const result = reasoner.reason(subject, createLogicalDefinition('d', 'Decision', [rule]))
		const ruleResult = requireSetupValue('rules' in result ? result.rules[0] : undefined)
		const reasons =
			mode === 'minimal'
				? surface.collectMinimalReasons(rule, ruleResult)
				: surface.collectReasons(rule, ruleResult)
		const fields = reasons.map((reason) => formatField(reason.check.field))
		const selected =
			shapeKey === 'orSmallRight' ||
			shapeKey === 'andSmallRight' ||
			shapeKey === 'impliesSmallRight'
				? fields.length === 1 && fields[0] === 'c'
					? 'smallerBranch'
					: fields.length === 2 && fields.includes('a') && fields.includes('b')
						? 'firstBranch'
						: 'otherBranch'
				: shapeKey === 'orTie'
					? fields.length === 1 && fields[0] === 'a'
						? 'firstBranch'
						: 'otherBranch'
					: shapeKey === 'andSingleUnmet'
						? fields.length === 1 && fields[0] === 'b'
							? 'firstBranch'
							: 'otherBranch'
						: shapeKey === 'orAllUnread'
							? fields.length === 2
								? 'allUnread'
								: 'subset'
							: shapeKey === 'mixedMetUnread'
								? fields.length === 1 && fields[0] === 'b'
									? 'allUnread'
									: 'subset'
								: fields.length === 2
									? 'allBranches'
									: 'subset'
		const reevaluated = measureReducedRuleState(rule, reasons, subject)
		const witnessValid = reasons.length > 0 && reevaluated === ruleResult.state ? 'holds' : 'fails'
		return {
			label: `witness-${String(index + 1)}`,
			subject: entry,
			observed: { selected, witnessValid },
		}
	})
}

/** Lists all 22 Strong Kleene negation pushdown cases covered by `negation.md` (`M17`). */
export const NEGATION_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects({
	register: ['standard', 'plain'],
	construct: [
		'notAnd',
		'notOr',
		'doubleNot',
		'notXor',
		'notAtomDirect',
		'notTypedOrdered',
		'notUntypedOrdered',
		'notNullableOrdered',
		'notEquals',
		'notAny',
		'notBetweenTyped',
	],
})

/** Evaluates `M17` guide negation pushdown and exhaustive 3-valued Strong Kleene parity. */
export function buildNegationCases(): readonly MatrixCase[] {
	const reasoner = createLogicalReasoner()
	const flagAtom = createAtom('flag', 'equals', true)
	const okAtom = createAtom('ok', 'equals', true)
	const ageFromAtom = createAtom('age', 'from', 21)
	const tierEqualsAtom = createAtom('tier', 'equals', 'gold')
	const tierAnyAtom = createAtom('tier', 'any', ['gold'])
	const ageBetweenAtom = createAtom('age', 'between', [18, 65])
	const boolShape = objectShape({ flag: booleanShape(), ok: booleanShape() })
	const typedAgeShape = objectShape({ age: numberShape(), flag: booleanShape() })
	const nullableAgeShape = objectShape({
		age: optionalShape(unionShape(numberShape(), nullShape())),
		flag: booleanShape(),
	})
	const tierShape = objectShape({ tier: stringShape(), flag: booleanShape() })
	const specs: Readonly<
		Record<string, { readonly expr: Expression; readonly shape?: ContractShape }>
	> = {
		notAnd: {
			expr: createCompound('not', [createCompound('and', [flagAtom, okAtom])]),
			shape: boolShape,
		},
		notOr: {
			expr: createCompound('not', [createCompound('or', [flagAtom, okAtom])]),
			shape: boolShape,
		},
		doubleNot: {
			expr: createCompound('not', [
				createCompound('not', [createCompound('and', [flagAtom, okAtom])]),
			]),
			shape: boolShape,
		},
		notXor: {
			expr: createCompound('not', [createCompound('xor', [flagAtom, okAtom])]),
			shape: boolShape,
		},
		notAtomDirect: { expr: createCompound('not', [flagAtom]), shape: boolShape },
		notTypedOrdered: {
			expr: createCompound('not', [createCompound('and', [ageFromAtom, flagAtom])]),
			shape: typedAgeShape,
		},
		notUntypedOrdered: {
			expr: createCompound('not', [createCompound('and', [ageFromAtom, flagAtom])]),
		},
		notNullableOrdered: {
			expr: createCompound('not', [createCompound('and', [ageFromAtom, flagAtom])]),
			shape: nullableAgeShape,
		},
		notEquals: {
			expr: createCompound('not', [createCompound('and', [tierEqualsAtom, flagAtom])]),
			shape: tierShape,
		},
		notAny: {
			expr: createCompound('not', [createCompound('and', [tierAnyAtom, flagAtom])]),
			shape: tierShape,
		},
		notBetweenTyped: {
			expr: createCompound('not', [createCompound('and', [ageBetweenAtom, flagAtom])]),
			shape: typedAgeShape,
		},
	}
	const boolGrid = [true, false, undefined] as const
	const typedNums = [15, 21, 30, 70] as const
	const nullableNums = [15, 21, 30, 70, undefined, null, 'unknown'] as const
	const tierGrid = ['gold', 'silver', undefined] as const
	return NEGATION_SUBJECTS.map((entry, index) => {
		const register = String(entry.register)
		const construct = String(entry.construct)
		const spec = requireSetupValue(specs[construct])
		const def = createLogicalDefinition(
			'neg',
			'Negation rule',
			[createRule('r', [spec.expr], createAtom('out', 'equals', true), { name: 'Check' })],
			spec.shape === undefined ? undefined : { shape: spec.shape },
		)
		const narrator = new surface.Narrator({
			register: register === 'standard' ? 'standard' : 'plain',
			glossary: { labels: { age: 'Age', flag: 'Flag', ok: 'Ready', tier: 'Tier' } },
		})
		const text = surface.renderAccount(narrator.describe(def))
		const pushed =
			register === 'standard'
				? construct === 'notAtomDirect'
					? text.includes('Flag is not true')
						? 'preserved'
						: 'other'
					: construct === 'doubleNot'
						? !text.includes('not (') && text.includes('Flag is true and Ready is true')
							? 'preserved'
							: 'other'
						: text.includes('not (')
							? 'preserved'
							: 'other'
				: construct === 'notAtomDirect'
					? text.includes('Flag is not true')
						? 'preserved'
						: 'other'
					: construct === 'notAnd'
						? !text.includes('not (') && text.includes('Flag is not true or Ready is not true')
							? 'deMorgan'
							: 'keptNegated'
						: construct === 'notOr'
							? !text.includes('not (') && text.includes('Flag is not true and Ready is not true')
								? 'deMorgan'
								: 'keptNegated'
							: construct === 'doubleNot'
								? !text.includes('not (') && text.includes('Flag is true and Ready is true')
									? 'cancelled'
									: 'other'
								: construct === 'notXor' ||
									  construct === 'notUntypedOrdered' ||
									  construct === 'notNullableOrdered'
									? text.includes('not (')
										? 'keptNegated'
										: 'dualOperator'
									: construct === 'notTypedOrdered'
										? text.includes('Age is under 21')
											? 'dualOperator'
											: 'keptNegated'
										: construct === 'notEquals'
											? text.includes('Tier is not gold')
												? 'dualOperator'
												: 'keptNegated'
											: construct === 'notAny'
												? text.includes('is not one of')
													? 'dualOperator'
													: 'keptNegated'
												: text.includes('is outside the range 18 to 65')
													? 'dualOperator'
													: 'keptNegated'
		const normalized = surface.normalizeNegation(spec.expr, spec.shape)
		const evalOrigDef = createLogicalDefinition('neg-eval', 'Negation eval', [
			createRule('r', [spec.expr], createAtom('out', 'equals', true), { name: 'Check' }),
		])
		const evalNormDef = createLogicalDefinition('norm-eval', 'Normalized eval', [
			createRule('r', [normalized], createAtom('out', 'equals', true), { name: 'Check' }),
		])
		const sampleSubjects: Subject[] = []
		if (construct === 'notTypedOrdered' || construct === 'notBetweenTyped') {
			for (const age of typedNums) {
				for (const flag of boolGrid) {
					const row: Record<string, unknown> = { age }
					if (flag !== undefined) row.flag = flag
					sampleSubjects.push(row)
				}
			}
		} else if (construct === 'notUntypedOrdered' || construct === 'notNullableOrdered') {
			for (const age of nullableNums) {
				for (const flag of boolGrid) {
					const row: Record<string, unknown> = {}
					if (age !== undefined) row.age = age
					if (flag !== undefined) row.flag = flag
					sampleSubjects.push(row)
				}
			}
		} else if (construct === 'notEquals' || construct === 'notAny') {
			for (const tier of tierGrid) {
				for (const flag of boolGrid) {
					const row: Record<string, unknown> = {}
					if (tier !== undefined) row.tier = tier
					if (flag !== undefined) row.flag = flag
					sampleSubjects.push(row)
				}
			}
		} else {
			for (const flag of boolGrid) {
				for (const ok of boolGrid) {
					const row: Record<string, unknown> = {}
					if (flag !== undefined) row.flag = flag
					if (ok !== undefined) row.ok = ok
					sampleSubjects.push(row)
				}
			}
		}
		const equivalent = sampleSubjects.every((sample) => {
			const origRes = reasoner.reason(sample, evalOrigDef)
			const normRes = reasoner.reason(sample, evalNormDef)
			const origState = 'rules' in origRes ? origRes.rules[0]?.state : undefined
			const normState = 'rules' in normRes ? normRes.rules[0]?.state : undefined
			return origState !== undefined && origState === normState
		})
		return {
			label: `negation-${String(index + 1)}`,
			subject: entry,
			observed: { pushed, kleeneEquivalent: equivalent ? 'holds' : 'fails' },
		}
	})
}

/** Lists all 20 agreement and count combinations covered by `agreement.md` (`M18`). */
export const AGREEMENT_SUBJECTS: readonly MatrixSubject[] = buildMatrixSubjects({
	register: ['standard', 'plain', 'concise', 'clause'],
	kind: ['singularField', 'pluralField', 'countOne', 'countMany', 'pluralCustomComparison'],
})

/** Evaluates `M18` declared grammatical agreement, count frames, and `T7` comparison preservation. */
export function buildAgreementCases(): readonly MatrixCase[] {
	const logicalReasoner = createLogicalReasoner()
	const deductiveReasoner = createDeductiveReasoner()
	const singularDef = createLogicalDefinition('singular', 'Single check', [
		createRule('r', [createAtom('tier', 'equals', 'gold')], createAtom('ok', 'equals', true)),
	])
	const pluralDef = createLogicalDefinition('plural', 'Item check', [
		createRule('r', [createAtom('items', 'equals', 3)], createAtom('ok', 'equals', true)),
	])
	const customDef = createLogicalDefinition('custom', 'Minimum check', [
		createRule('r', [createAtom('items', 'from', 2)], createAtom('ok', 'equals', true)),
	])
	const dedOneDef = createDeductiveDefinition(
		'd1',
		'One derivation',
		[createFact('f-income', 'verified', ['income'], 1)],
		[
			createDeduction(
				'd-score',
				[createFact('p-income', 'verified', ['income'])],
				createFact('c-score', 'qualified', ['score']),
				{ name: 'Score derived' },
			),
		],
		{ strategy: 'forward' },
	)
	const dedManyDef = createDeductiveDefinition(
		'd2',
		'Two derivations',
		[createFact('f-income', 'verified', ['income'], 1)],
		[
			createDeduction(
				'd-score',
				[createFact('p-income', 'verified', ['income'])],
				createFact('c-score', 'qualified', ['score']),
				{ name: 'Score derived' },
			),
			createDeduction(
				'd-tier',
				[createFact('p-income-2', 'verified', ['income'])],
				createFact('c-tier', 'tier', ['prime']),
				{ name: 'Tier derived' },
			),
		],
		{ strategy: 'forward' },
	)
	const glossary: Glossary = {
		labels: { tier: 'Customer tier', items: 'Line items', income: 'Income', score: 'Score' },
		agreements: { items: 'plural' },
	}
	return AGREEMENT_SUBJECTS.map((entry, index) => {
		const register = String(entry.register)
		const kind = String(entry.kind)
		const typedRegister =
			register === 'standard' || register === 'plain' || register === 'concise'
				? register
				: 'clause'
		const def: surface.AccountDefinition =
			kind === 'singularField'
				? singularDef
				: kind === 'pluralField'
					? pluralDef
					: kind === 'pluralCustomComparison'
						? customDef
						: kind === 'countOne'
							? dedOneDef
							: dedManyDef
		const subject: Subject =
			kind === 'singularField'
				? { tier: 'gold' }
				: kind === 'pluralField'
					? { items: 3 }
					: kind === 'pluralCustomComparison'
						? { items: 5 }
						: { income: 60000 }
		const result =
			'rules' in def ? logicalReasoner.reason(subject, def) : deductiveReasoner.reason(subject, def)
		const options: NarratorOptions =
			kind === 'pluralCustomComparison'
				? {
						register: typedRegister,
						glossary,
						lexicon: { comparisons: { from: { holds: 'meets floor' } } },
					}
				: { register: typedRegister, glossary }
		const narrator = new surface.Narrator(options)
		const account = narrator.narrate(def, result)
		const text = surface.renderAccount(account, { detail: 'full' })
		const check = narrator.verify(text, def, result, { subject })
		const surfaceForm =
			typedRegister === 'standard'
				? (
						kind === 'singularField'
							? text.includes('Customer tier is gold')
							: kind === 'pluralField'
								? text.includes('Line items is 3')
								: kind === 'countOne'
									? text.includes('Facts derived: 1')
									: kind === 'countMany'
										? text.includes('Facts derived: 2')
										: text.includes('Line items is 5, which meets floor 2')
					)
					? 'literalStandard'
					: 'other'
				: kind === 'singularField'
					? typedRegister === 'concise'
						? text.includes('Customer tier: gold')
							? 'colonPreserved'
							: 'other'
						: text.includes('Customer tier is ')
							? 'singularCopula'
							: 'other'
					: kind === 'pluralField'
						? typedRegister === 'concise'
							? text.includes('Line items: 3')
								? 'colonPreserved'
								: 'other'
							: text.includes('Line items are ')
								? 'pluralCopula'
								: 'other'
						: kind === 'countOne'
							? /\b1 fact\b/.test(text)
								? 'singularCount'
								: 'other'
							: kind === 'countMany'
								? /\b2 facts\b/.test(text)
									? 'pluralCount'
									: 'other'
								: (
											typedRegister === 'concise'
												? text.includes('Line items: 5, meets floor 2')
												: (text.includes('Line items are recorded as 5') ||
														text.includes('Line items are 5')) &&
													!text.includes('stands at') &&
													text.includes('meets floor 2')
									  )
									? 'comparisonPreserved'
									: 'other'
		return {
			label: `agreement-${String(index + 1)}`,
			subject: entry,
			observed: { surfaceForm, verified: check.passed ? 'pass' : 'fail' },
		}
	})
}

/** Lists all 14 prose aggregation, shortening, head, and margin combinations (`aggregation.md`, `M19`). */
export const AGGREGATION_SUBJECTS: readonly MatrixSubject[] = [
	{ feature: 'defaultFlat' },
	{ feature: 'intervalFusion' },
	{ feature: 'intervalReversedBounds' },
	{ feature: 'sharedSubjectPair' },
	{ feature: 'sharedSubjectTriple' },
	{ feature: 'shortenedInjective' },
	{ feature: 'shortenedCollision' },
	{ feature: 'headOpener' },
	{ feature: 'becauseSubordination' },
	{ feature: 'contrastNonDecisive' },
	{ feature: 'marginPlain' },
	{ feature: 'marginStandard' },
	{ feature: 'marginZero' },
	{ feature: 'marginPercent' },
]

/** Evaluates `M19` prose aggregation, shortening, heads, RST connectives, and margin verification. */
export function buildAggregationCases(): readonly MatrixCase[] {
	const reasoner = createLogicalReasoner()
	return AGGREGATION_SUBJECTS.map((entry, index) => {
		const feature = String(entry.feature)
		if (
			feature === 'defaultFlat' ||
			feature === 'intervalFusion' ||
			feature === 'intervalReversedBounds'
		) {
			const def = createLogicalDefinition('age-band', 'Age band', [
				createRule(
					'band',
					[createAtom('age', 'from', 18), createAtom('age', 'to', 65)],
					createAtom('ok', 'equals', true),
				),
			])
			const subject = { age: 30 }
			const res = reasoner.reason(subject, def)
			const narrator = new surface.Narrator({
				register: 'plain',
				glossary: { labels: { age: 'Applicant age' } },
			})
			const account = narrator.narrate(def, res)
			const prose =
				feature === 'defaultFlat'
					? surface.renderProse(account, narrator, { aggregated: false })
					: surface.renderProse(account, narrator, { aggregated: true })
			const text =
				feature === 'intervalReversedBounds'
					? 'Age band passes because Applicant age is 30, which is in the range 65 to 18.'
					: prose
			const check = narrator.verify(text, def, res, { subject })
			const realization =
				feature === 'defaultFlat'
					? text.includes('at least 18') && text.includes('at most 65')
						? 'separate'
						: 'other'
					: text.includes('in the range 18 to 65') || text.includes('in the range 65 to 18')
						? 'betweenFused'
						: 'other'
			return {
				label: `aggregation-${String(index + 1)}`,
				subject: entry,
				observed: { realization, verified: check.passed ? 'pass' : 'fail' },
			}
		}
		if (feature === 'sharedSubjectPair' || feature === 'sharedSubjectTriple') {
			const checks =
				feature === 'sharedSubjectPair'
					? [createAtom('score', 'above', 600), createAtom('score', 'below', 800)]
					: [
							createAtom('score', 'from', 600),
							createAtom('score', 'not', 650),
							createAtom('score', 'below', 800),
						]
			const def = createLogicalDefinition('score-check', 'Score check', [
				createRule('r', checks, createAtom('ok', 'equals', true)),
			])
			const subject = { score: 700 }
			const res = reasoner.reason(subject, def)
			const narrator = new surface.Narrator({
				glossary: { labels: { score: 'Credit score' } },
			})
			const prose = surface.renderProse(narrator.narrate(def, res), narrator, { aggregated: true })
			const check = narrator.verify(prose, def, res, { subject })
			const countOccurrences = prose.split('Credit score').length - 1
			const coordinated =
				countOccurrences === 1 &&
				(feature === 'sharedSubjectPair'
					? prose.includes('is more than 600 and is less than 800')
					: prose.includes('is at least 600, is not 650, and is less than 800'))
			return {
				label: `aggregation-${String(index + 1)}`,
				subject: entry,
				observed: {
					realization: coordinated ? 'coordinated' : 'separate',
					verified: check.passed ? 'pass' : 'fail',
				},
			}
		}
		if (feature === 'shortenedInjective' || feature === 'shortenedCollision') {
			const def = createLogicalDefinition('review', 'Review', [
				createRule(
					'r',
					feature === 'shortenedCollision'
						? [
								createAtom('age', 'from', 21),
								createAtom('age', 'to', 65),
								createAtom('years', 'from', 1),
							]
						: [createAtom('age', 'from', 21), createAtom('age', 'to', 65)],
					createAtom('ok', 'equals', true),
				),
			])
			const subject = feature === 'shortenedCollision' ? { age: 30, years: 5 } : { age: 30 }
			const res = reasoner.reason(subject, def)
			const glossary: Glossary =
				feature === 'shortenedInjective'
					? { labels: { age: 'Applicant age' }, shorts: { age: 'age' } }
					: {
							labels: { age: 'Applicant age', years: 'Applicant years' },
							shorts: { age: 'applicant', years: 'applicant' },
						}
			const narrator = new surface.Narrator({ glossary })
			const prose = surface.renderProse(narrator.narrate(def, res), narrator, { shortened: true })
			const check = narrator.verify(prose, def, res, { subject })
			const occ = prose.split('Applicant age').length - 1
			const realization =
				feature === 'shortenedInjective'
					? occ === 1 && /\bage\b/.test(prose)
						? 'shortened'
						: 'separate'
					: occ === 2 && prose.includes('Applicant years') && !/\bapplicant\b/.test(prose)
						? 'separate'
						: 'shortened'
			return {
				label: `aggregation-${String(index + 1)}`,
				subject: entry,
				observed: { realization, verified: check.passed ? 'pass' : 'fail' },
			}
		}
		if (feature === 'headOpener') {
			const def = createLogicalDefinition('head-check', 'Head check', [
				createRule(
					'goal',
					[
						createAtom('score', 'from', 600),
						createAtom('a', 'from', 1),
						createAtom('b', 'from', 1),
						createAtom('c', 'from', 1),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Head check' },
				),
			])
			const subject = { score: 650, a: 2, b: 2, c: 2 }
			const res = reasoner.reason(subject, def)
			const narrator = new surface.Narrator({
				glossary: {
					labels: { score: 'applicant credit score', a: 'Alpha', b: 'Beta', c: 'Gamma' },
					heads: { score: 'Credit score' },
				},
			})
			const prose = surface.renderProse(narrator.narrate(def, res), narrator)
			const check = narrator.verify(prose, def, res, { subject })
			const realization =
				prose.includes('Head check holds. Credit score is 650') &&
				!prose.includes('applicant credit score')
					? 'headReplaced'
					: 'separate'
			return {
				label: `aggregation-${String(index + 1)}`,
				subject: entry,
				observed: { realization, verified: check.passed ? 'pass' : 'fail' },
			}
		}
		if (feature === 'becauseSubordination' || feature === 'contrastNonDecisive') {
			const def =
				feature === 'becauseSubordination'
					? createLogicalDefinition('sub', 'Tier check', [
							createRule(
								'r',
								[createAtom('dti', 'to', 0.4), createAtom('tier', 'equals', 'B2')],
								createAtom('ok', 'equals', true),
							),
						])
					: createLogicalDefinition('contrast', 'Waiver check', [
							createRule(
								'r',
								[
									createCompound('or', [
										createAtom('age', 'from', 21),
										createAtom('score', 'from', 700),
									]),
								],
								createAtom('ok', 'equals', true),
							),
						])
			const subject =
				feature === 'becauseSubordination' ? { dti: 0.35, tier: 'B2' } : { age: 25, score: 580 }
			const res = reasoner.reason(subject, def)
			const narrator = new surface.Narrator({
				glossary: {
					labels: { dti: 'dti', tier: 'tier', age: 'Applicant age', score: 'Credit score' },
				},
			})
			const account: Account =
				feature === 'contrastNonDecisive'
					? {
							id: 'contrast',
							name: 'Waiver check',
							success: true,
							lines: [
								surface.buildAccountLine({
									role: 'verdict',
									state: 'met',
									decisive: true,
									text: 'Waiver check holds',
									lines: [
										surface.buildAccountLine({
											role: 'reason',
											state: 'met',
											decisive: true,
											text: 'Applicant age is 25, which is at least 21',
										}),
										surface.buildAccountLine({
											role: 'reason',
											state: 'unmet',
											decisive: false,
											text: 'Credit score is 580, which is less than 700',
										}),
									],
								}),
							],
						}
					: narrator.narrate(def, res)
			const prose = surface.renderProse(account, narrator, {
				detail: feature === 'contrastNonDecisive' ? 'full' : 'reasons',
			})
			const check = narrator.verify(prose, def, res, { subject })
			const realization =
				feature === 'becauseSubordination'
					? prose.includes(
							'Tier check holds because dti is 0.35, which is at most 0.4 and tier is B2.',
						)
						? 'subordinated'
						: 'separate'
					: prose.includes('However, Credit score is 580, which is less than 700.')
						? 'contrasted'
						: 'separate'
			return {
				label: `aggregation-${String(index + 1)}`,
				subject: entry,
				observed: { realization, verified: check.passed ? 'pass' : 'fail' },
			}
		}
		const marginRule = createLogicalDefinition('margin', 'Margin check', [
			createRule('r', [createAtom('age', 'from', 21)], createAtom('ok', 'equals', true)),
		])
		const subject =
			feature === 'marginZero'
				? { age: 21 }
				: feature === 'marginPercent'
					? { age: 0.35 }
					: { age: 25 }
		const marginDef =
			feature === 'marginPercent'
				? createLogicalDefinition('pct', 'Percent check', [
						createRule('r', [createAtom('rate', 'to', 0.4)], createAtom('ok', 'equals', true)),
					])
				: marginRule
		const activeSubject = feature === 'marginPercent' ? { rate: 0.35 } : subject
		const res = reasoner.reason(activeSubject, marginDef)
		const narrator = new surface.Narrator({
			register: feature === 'marginStandard' ? 'standard' : 'plain',
			glossary:
				feature === 'marginPercent'
					? {
							labels: { rate: 'Rate' },
							units: { rate: 'percent' },
							formats: { percent: { style: 'percent' } },
						}
					: { labels: { age: 'Applicant age' } },
		})
		const text = surface.renderAccount(narrator.narrate(marginDef, res))
		const check = narrator.verify(text, marginDef, res, { subject: activeSubject })
		const realization = text.includes('(a difference of') ? 'marginShown' : 'marginOmitted'
		return {
			label: `aggregation-${String(index + 1)}`,
			subject: entry,
			observed: { realization, verified: check.passed ? 'pass' : 'fail' },
		}
	})
}

/** Lists all 14 measure and compound scenarios covered by `measure.md` (`M20`). */
export const MEASURE_SUBJECTS: readonly MatrixSubject[] = [
	{ scenario: 'unmeasuredParity' },
	{ scenario: 'sameUnitLength' },
	{ scenario: 'linearConvertLength' },
	{ scenario: 'linearConvertVolume' },
	{ scenario: 'affineTemperature' },
	{ scenario: 'exactSixDecimalRefused' },
	{ scenario: 'overflowConversion' },
	{ scenario: 'currencyIsolation' },
	{ scenario: 'crossFiberDuration' },
	{ scenario: 'outOfTableUnit' },
	{ scenario: 'compoundDescendingSum' },
	{ scenario: 'compoundNonDescending' },
	{ scenario: 'countPartsRefusal' },
	{ scenario: 'countNonPartAdmission' },
]

/** Evaluates `M20` unit conversion, decimal bounds, isolation, and Law G compounds. */
export function buildMeasureCases(): readonly MatrixCase[] {
	const parts = ['adult', 'adults', 'child', 'children']
	const specs: Readonly<
		Record<
			string,
			{
				readonly text: string
				readonly mappings: readonly surface.EntityRule[]
				readonly shape: ContractShape
				readonly expected?: number
			}
		>
	> = {
		unmeasuredParity: {
			text: 'amount 50000, and up',
			mappings: [{ entity: 'amount', aliases: [], field: 'amount' }],
			shape: objectShape({ amount: numberShape() }),
			expected: 50000,
		},
		sameUnitLength: {
			text: 'length 12 meters',
			mappings: [
				{
					entity: 'length',
					aliases: [],
					field: 'length',
					measure: { dimension: 'length', unit: 'meter' },
				},
			],
			shape: objectShape({ length: numberShape() }),
			expected: 12,
		},
		linearConvertLength: {
			text: 'length 2.5 kilometers',
			mappings: [
				{
					entity: 'length',
					aliases: [],
					field: 'length',
					measure: { dimension: 'length', unit: 'meter' },
				},
			],
			shape: objectShape({ length: numberShape() }),
			expected: 2500,
		},
		linearConvertVolume: {
			text: 'tank 1000 gallons',
			mappings: [
				{
					entity: 'tank',
					aliases: [],
					field: 'tank',
					measure: { dimension: 'volume', unit: 'liter' },
				},
			],
			shape: objectShape({ tank: numberShape() }),
			expected: 3785.411784,
		},
		affineTemperature: {
			text: 'temp 68 °F',
			mappings: [
				{
					entity: 'temp',
					aliases: [],
					field: 'temp',
					measure: { dimension: 'temperature', unit: 'celsius' },
				},
			],
			shape: objectShape({ temp: numberShape() }),
			expected: 20,
		},
		exactSixDecimalRefused: {
			text: 'temp 100 °F',
			mappings: [
				{
					entity: 'temp',
					aliases: [],
					field: 'temp',
					measure: { dimension: 'temperature', unit: 'celsius' },
				},
			],
			shape: objectShape({ temp: numberShape() }),
		},
		overflowConversion: {
			text: 'mass 9007199254740991 kilograms',
			mappings: [
				{
					entity: 'mass',
					aliases: [],
					field: 'mass',
					measure: { dimension: 'mass', unit: 'gram' },
				},
			],
			shape: objectShape({ mass: numberShape() }),
		},
		currencyIsolation: {
			text: 'amount 500 EUR',
			mappings: [
				{
					entity: 'amount',
					aliases: [],
					field: 'amount',
					measure: { dimension: 'currency', unit: 'usd' },
				},
			],
			shape: objectShape({ amount: numberShape() }),
		},
		crossFiberDuration: {
			text: 'days 3 months',
			mappings: [
				{
					entity: 'days',
					aliases: [],
					field: 'days',
					measure: { dimension: 'duration', unit: 'day' },
				},
			],
			shape: objectShape({ days: numberShape() }),
		},
		outOfTableUnit: {
			text: 'panels 440 watts',
			mappings: [
				{
					entity: 'panels',
					aliases: [],
					field: 'panels',
					measure: { dimension: 'count', unit: 'each' },
				},
			],
			shape: objectShape({ panels: numberShape() }),
		},
		compoundDescendingSum: {
			text: 'hours 5 hours and 30 minutes',
			mappings: [
				{
					entity: 'hours',
					aliases: [],
					field: 'hours',
					measure: { dimension: 'duration', unit: 'hour' },
				},
			],
			shape: objectShape({ hours: numberShape() }),
			expected: 5.5,
		},
		compoundNonDescending: {
			text: 'duration 5 hours and 7 hours',
			mappings: [
				{
					entity: 'duration',
					aliases: [],
					field: 'duration',
					measure: { dimension: 'duration', unit: 'hour' },
				},
			],
			shape: objectShape({ duration: numberShape() }),
		},
		countPartsRefusal: {
			text: 'people 2 adults and 2 children',
			mappings: [
				{
					entity: 'people',
					aliases: ['adults'],
					field: 'people',
					measure: { dimension: 'count', unit: 'each', parts },
				},
			],
			shape: objectShape({ people: numberShape() }),
		},
		countNonPartAdmission: {
			text: 'Three people and two beds',
			mappings: [
				{
					entity: 'people',
					aliases: ['adults'],
					field: 'people',
					measure: { dimension: 'count', unit: 'each', parts },
				},
			],
			shape: objectShape({ people: numberShape() }),
			expected: 3,
		},
	}
	return MEASURE_SUBJECTS.map((entry, index) => {
		const scenario = String(entry.scenario)
		const spec = requireSetupValue(specs[scenario])
		const compiled = surface.compileEntities(
			surface.scanNumbers(spec.text),
			spec.mappings,
			spec.text,
			spec.shape,
		)
		const firstEntity = compiled.entities[0]
		const refusal = compiled.refusals?.items[0]
		const outcome =
			firstEntity !== undefined
				? scenario === 'linearConvertLength' ||
					scenario === 'linearConvertVolume' ||
					scenario === 'affineTemperature'
					? 'converted'
					: scenario === 'compoundDescendingSum'
						? 'summed'
						: 'bound'
				: refusal?.unreadable === 'precision'
					? 'precision'
					: refusal?.unreadable === 'overflow'
						? 'overflow'
						: refusal?.reason === 'dimension' || refusal?.reason === 'part'
							? refusal.reason
							: 'other'
		const valueMatch =
			firstEntity !== undefined &&
			spec.expected !== undefined &&
			firstEntity.value === spec.expected
				? 'exact'
				: 'absent'
		return {
			label: `measure-${String(index + 1)}`,
			subject: entry,
			observed: { outcome, valueMatch },
		}
	})
}

/** Lists all 12 bound-target gating scenarios covered by `bound.md` (`M21`). */
export const BOUND_SUBJECTS: readonly MatrixSubject[] = [
	{ target: 'boundShape', form: 'fromCue' },
	{ target: 'boundShape', form: 'toCue' },
	{ target: 'boundShape', form: 'aboveCue' },
	{ target: 'boundShape', form: 'belowCue' },
	{ target: 'boundShape', form: 'betweenRange' },
	{ target: 'boundShape', form: 'commaAndUp' },
	{ target: 'boundShape', form: 'reversedBetween' },
	{ target: 'boundShape', form: 'orAlternative' },
	{ target: 'measuredScalar', form: 'fromCue' },
	{ target: 'measuredScalar', form: 'betweenRange' },
	{ target: 'measuredScalar', form: 'commaAndUp' },
	{ target: 'unmeasuredScalar', form: 'commaAndUp' },
]

/** Evaluates `M21` bound cue parsing and `D25` scalar-vs-bound target admission. */
export function buildBoundCases(): readonly MatrixCase[] {
	const forms: Readonly<Record<string, string>> = {
		fromCue: 'amount at least 50000',
		toCue: 'amount at most 50000',
		aboveCue: 'amount over 50000',
		belowCue: 'amount under 50000',
		betweenRange: 'amount between 10000 and 50000',
		commaAndUp: 'amount 50000, and up',
		reversedBetween: 'amount between 50000 and 10000',
		orAlternative: 'amount 50000 or 60000',
	}
	return BOUND_SUBJECTS.map((entry, index) => {
		const target = String(entry.target)
		const form = String(entry.form)
		const text = requireSetupValue(forms[form])
		const mappings: readonly surface.EntityRule[] =
			target === 'unmeasuredScalar'
				? [{ entity: 'amount', aliases: [], field: 'amount' }]
				: [
						{
							entity: 'amount',
							aliases: [],
							field: 'amount',
							measure: { dimension: 'currency', unit: 'usd' },
						},
					]
		const shape =
			target === 'boundShape'
				? objectShape({ amount: surface.quantityBoundShape })
				: objectShape({ amount: numberShape() })
		const compiled = surface.compileEntities(surface.scanNumbers(text), mappings, text, shape)
		const value = compiled.entities[0]?.value
		const outcome = surface.isQuantityBound(value)
			? 'bound'
			: typeof value === 'number'
				? 'scalar'
				: 'refused'
		const relation = surface.isQuantityBound(value) ? value.relation : 'absent'
		return {
			label: `bound-${String(index + 1)}`,
			subject: entry,
			observed: { outcome, relation },
		}
	})
}

/** Lists all 12 pairing, repair, and discrete-value scenarios covered by `pairing.md` (`M22`). */
export const PAIRING_SUBJECTS: readonly MatrixSubject[] = [
	{ feature: 'unmeasuredTiePreserved' },
	{ feature: 'measuredForwardOrder' },
	{ feature: 'unitSpanAbsorption' },
	{ feature: 'pastPlanCorrection' },
	{ feature: 'contrastInsteadOf' },
	{ feature: 'contrastNotXY' },
	{ feature: 'hesitantWaitRefused' },
	{ feature: 'discreteBooleanPositive' },
	{ feature: 'discreteBooleanNegated' },
	{ feature: 'discreteInterrogative' },
	{ feature: 'discreteEnumNegated' },
	{ feature: 'discreteConflict' },
]

/** Evaluates `M22` non-crossing measured pairing, `D22`/`D24` repairs, and discrete `values`. */
export function buildPairingCases(): readonly MatrixCase[] {
	const panelMapping: readonly surface.EntityRule[] = [
		{
			entity: 'panels',
			aliases: ['panel'],
			field: 'panels',
			measure: { dimension: 'count', unit: 'each' },
		},
	]
	const panelShape = objectShape({ panels: numberShape() })
	const boolMapping: readonly surface.EntityRule[] = [
		{
			entity: 'clearance',
			aliases: ['clearance'],
			field: 'clearance',
			values: [
				{ value: true, aliases: ['yes', 'granted'] },
				{ value: false, aliases: ['no', 'denied'] },
			],
		},
	]
	const boolShape = objectShape({ clearance: booleanShape() })
	const enumMapping: readonly surface.EntityRule[] = [
		{
			entity: 'tier',
			aliases: ['tier'],
			field: 'tier',
			values: [
				{ value: 'gold', aliases: ['gold'] },
				{ value: 'silver', aliases: ['silver'] },
			],
		},
	]
	const enumShape = objectShape({ tier: stringShape() })
	const specs: Readonly<
		Record<
			string,
			{
				readonly text: string
				readonly mappings: readonly surface.EntityRule[]
				readonly shape: ContractShape
			}
		>
	> = {
		unmeasuredTiePreserved: {
			text: 'amount 50000 income 120000',
			mappings: [
				{ entity: 'amount', aliases: [], field: 'amount' },
				{ entity: 'income', aliases: [], field: 'income' },
			],
			shape: objectShape({ amount: numberShape(), income: numberShape() }),
		},
		measuredForwardOrder: {
			text: 'width 10 height 20',
			mappings: [
				{
					entity: 'width',
					aliases: [],
					field: 'width',
					measure: { dimension: 'length', unit: 'meter' },
				},
				{
					entity: 'height',
					aliases: [],
					field: 'height',
					measure: { dimension: 'length', unit: 'meter' },
				},
			],
			shape: objectShape({ width: numberShape(), height: numberShape() }),
		},
		unitSpanAbsorption: {
			text: '3.5 hours of training',
			mappings: [
				{
					entity: 'hours',
					aliases: ['hour'],
					field: 'hours',
					measure: { dimension: 'duration', unit: 'hour' },
				},
				{
					entity: 'training',
					aliases: [],
					field: 'training',
					measure: { dimension: 'duration', unit: 'hour' },
				},
			],
			shape: objectShape({
				hours: optionalShape(numberShape()),
				training: optionalShape(numberShape()),
			}),
		},
		pastPlanCorrection: {
			text: '17 panels, though we first planned 31 panels',
			mappings: panelMapping,
			shape: panelShape,
		},
		contrastInsteadOf: {
			text: '17 panels instead of 31 panels',
			mappings: panelMapping,
			shape: panelShape,
		},
		contrastNotXY: {
			text: 'not 31 panels, 17 panels',
			mappings: panelMapping,
			shape: panelShape,
		},
		hesitantWaitRefused: {
			text: 'wait, 31 panels',
			mappings: panelMapping,
			shape: panelShape,
		},
		discreteBooleanPositive: {
			text: 'clearance granted',
			mappings: boolMapping,
			shape: boolShape,
		},
		discreteBooleanNegated: {
			text: 'clearance not granted',
			mappings: boolMapping,
			shape: boolShape,
		},
		discreteInterrogative: {
			text: 'is clearance granted?',
			mappings: boolMapping,
			shape: boolShape,
		},
		discreteEnumNegated: {
			text: 'tier not gold',
			mappings: enumMapping,
			shape: enumShape,
		},
		discreteConflict: {
			text: 'tier gold and tier silver',
			mappings: enumMapping,
			shape: enumShape,
		},
	}
	return PAIRING_SUBJECTS.map((entry, index) => {
		const feature = String(entry.feature)
		const spec = requireSetupValue(specs[feature])
		const result = surface.compileEntities(
			surface.scanNumbers(spec.text),
			spec.mappings,
			spec.text,
			spec.shape,
		)
		const expectedBound =
			feature === 'measuredForwardOrder'
				? result.entities.find((e) => e.name === 'width')?.value === 10 &&
					result.entities.find((e) => e.name === 'height')?.value === 20
				: feature === 'unitSpanAbsorption'
					? result.entities.find((e) => e.name === 'training')?.value === 3.5 &&
						result.entities.find((e) => e.name === 'hours') === undefined
					: feature === 'pastPlanCorrection' ||
						  feature === 'contrastInsteadOf' ||
						  feature === 'contrastNotXY'
						? result.entities.find((e) => e.name === 'panels')?.value === 17
						: feature === 'discreteBooleanPositive'
							? result.entities.find((e) => e.name === 'clearance')?.value === true
							: feature === 'discreteBooleanNegated'
								? result.entities.find((e) => e.name === 'clearance')?.value === false
								: false
		const outcome =
			feature === 'unmeasuredTiePreserved'
				? result.entities.length === 0
					? 'refused'
					: 'bound'
				: feature === 'discreteBooleanNegated'
					? expectedBound
						? 'flipped'
						: 'refused'
					: expectedBound
						? 'bound'
						: 'refused'
		const reason = result.refusals?.items[0]?.reason ?? 'clear'
		return {
			label: `pairing-${String(index + 1)}`,
			subject: entry,
			observed: { outcome, reason },
		}
	})
}

/** Lists all 12 ranking, standing, and prompt-limit scenarios covered by `ranking.md` (`M23`). */
export const RANKING_SUBJECTS: readonly MatrixSubject[] = [
	{ scenario: 'logicalDecisiveFirst' },
	{ scenario: 'logicalShortCircuitMoot' },
	{ scenario: 'quantitativeRequiredCheck' },
	{ scenario: 'symbolicTransitiveComputed' },
	{ scenario: 'deductiveFactRequired' },
	{ scenario: 'statusSettled' },
	{ scenario: 'statusDefaulted' },
	{ scenario: 'statusOptional' },
	{ scenario: 'statusBlocked' },
	{ scenario: 'statusDoubted' },
	{ scenario: 'statusFaulted' },
	{ scenario: 'formatterLimit' },
]

/** Evaluates `M23` Strong Kleene field standing, ambiguity ordering, and `FormatterOptions.limit`. */
export function buildRankingCases(): readonly MatrixCase[] {
	return RANKING_SUBJECTS.map((entry, index) => {
		const scenario = String(entry.scenario)
		if (scenario === 'logicalDecisiveFirst') {
			const recipe: Recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'a', aliases: [], field: 'a' },
					{ entity: 'b', aliases: [], field: 'b' },
					{ entity: 'c', aliases: [], field: 'c' },
				],
				computations: [],
				shape: objectShape({ a: numberShape(), b: numberShape(), c: numberShape() }),
				definition: createLogicalDefinition('decisive', 'Decisive', [
					createRule(
						'r',
						[
							createCompound('and', [
								createCompound('or', [createAtom('a', 'from', 10), createAtom('b', 'from', 10)]),
								createAtom('c', 'from', 10),
							]),
						],
						createAtom('ok', 'equals', true),
					),
				]),
			})
			const ordered = surface.computeAmbiguityOrder(
				[
					{
						field: 'a',
						question: 'A?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['a'], expected: 'number' },
					},
					{
						field: 'c',
						question: 'C?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['c'], expected: 'number' },
					},
				],
				recipe,
				[],
			)
			const standings = surface.collectFieldStandings(recipe, {
				entities: [],
				ambiguities: ordered,
				repairs: [],
				defaulted: [],
			})
			return {
				label: `ranking-${String(index + 1)}`,
				subject: entry,
				observed: {
					ordering: formatField(ordered[0]?.field ?? '') === 'c' ? 'matched' : 'unchanged',
					standing: standings.find((item) => item.field === 'c')?.status ?? 'optional',
				},
			}
		}
		if (scenario === 'logicalShortCircuitMoot') {
			const recipe: Recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'a', aliases: [], field: 'a' },
					{ entity: 'b', aliases: [], field: 'b' },
					{ entity: 'c', aliases: [], field: 'c' },
				],
				computations: [],
				shape: objectShape({ a: numberShape(), b: numberShape(), c: numberShape() }),
				definition: createLogicalDefinition('moot', 'Moot', [
					createRule(
						'r1',
						[createCompound('or', [createAtom('a', 'from', 10), createAtom('b', 'from', 10)])],
						createAtom('p1', 'equals', true),
					),
					createRule('r2', [createAtom('c', 'from', 10)], createAtom('ok', 'equals', true)),
				]),
			})
			const entities: readonly Entity[] = [
				{ name: 'a', value: 20, provenance: { category: 'extracted' }, confidence: 1 },
			]
			const ordered = surface.computeAmbiguityOrder(
				[
					{
						field: 'b',
						question: 'B?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['b'], expected: 'number' },
					},
					{
						field: 'c',
						question: 'C?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['c'], expected: 'number' },
					},
				],
				recipe,
				entities,
			)
			const standings = surface.collectFieldStandings(recipe, {
				entities,
				ambiguities: ordered,
				repairs: [],
				defaulted: [],
			})
			return {
				label: `ranking-${String(index + 1)}`,
				subject: entry,
				observed: {
					ordering: formatField(ordered[0]?.field ?? '') === 'c' ? 'matched' : 'unchanged',
					standing: standings.find((item) => item.field === 'b')?.status ?? 'optional',
				},
			}
		}
		if (scenario === 'quantitativeRequiredCheck') {
			const recipe: Recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'eligible', aliases: [], field: 'eligible' },
					{ entity: 'note', aliases: [], field: 'note' },
				],
				computations: [],
				shape: objectShape({ eligible: booleanShape(), note: numberShape() }),
				definition: createQuantitativeDefinition('q1', 'Quote', [
					createFactorGroup('g', 'sum', [
						createStaticFactor('s', 10, {
							checks: [{ field: 'eligible', operator: 'equals', value: true }],
							required: true,
						}),
					]),
				]),
			})
			const ordered = surface.computeAmbiguityOrder(
				[
					{
						field: 'note',
						question: 'Note?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['note'], expected: 'number' },
					},
					{
						field: 'eligible',
						question: 'Eligible?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['eligible'], expected: 'boolean' },
					},
				],
				recipe,
				[],
			)
			const standings = surface.collectFieldStandings(recipe, {
				entities: [],
				ambiguities: ordered,
				repairs: [],
				defaulted: [],
			})
			return {
				label: `ranking-${String(index + 1)}`,
				subject: entry,
				observed: {
					ordering: formatField(ordered[0]?.field ?? '') === 'eligible' ? 'matched' : 'unchanged',
					standing: standings.find((item) => item.field === 'eligible')?.status ?? 'optional',
				},
			}
		}
		if (scenario === 'symbolicTransitiveComputed') {
			const recipe: Recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'hours', aliases: [], field: 'hours' },
					{ entity: 'note', aliases: [], field: 'note' },
				],
				computations: [
					{
						field: 'baseRate',
						expression: createOperation('add', createVariable('hours'), createConstant(1)),
					},
				],
				shape: objectShape({ hours: numberShape(), baseRate: numberShape(), note: numberShape() }),
				definition: createSymbolicDefinition('s1', 'Solve', [
					createEquation(
						'eq',
						createVariable('total'),
						createOperation('multiply', createVariable('baseRate'), createConstant(2)),
						'total',
					),
				]),
			})
			const ordered = surface.computeAmbiguityOrder(
				[
					{
						field: 'note',
						question: 'Note?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['note'], expected: 'number' },
					},
					{
						field: 'hours',
						question: 'Hours?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['hours'], expected: 'number' },
					},
				],
				recipe,
				[],
			)
			const standings = surface.collectFieldStandings(recipe, {
				entities: [],
				ambiguities: ordered,
				repairs: [],
				defaulted: [],
			})
			return {
				label: `ranking-${String(index + 1)}`,
				subject: entry,
				observed: {
					ordering: formatField(ordered[0]?.field ?? '') === 'hours' ? 'matched' : 'unchanged',
					standing: standings.find((item) => item.field === 'hours')?.status ?? 'optional',
				},
			}
		}
		if (scenario === 'deductiveFactRequired') {
			const recipe: Recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'clearance', aliases: [], field: 'clearance' },
					{ entity: 'note', aliases: [], field: 'note' },
				],
				computations: [],
				shape: objectShape({ clearance: stringShape(), note: numberShape() }),
				definition: createDeductiveDefinition(
					'd1',
					'Deductive',
					[],
					[
						createDeduction(
							'rule',
							[createFact('p', 'has', ['clearance', 'gold'])],
							createFact('c', 'tier', ['gold']),
						),
					],
				),
			})
			const ordered = surface.computeAmbiguityOrder(
				[
					{
						field: 'note',
						question: 'Note?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['note'], expected: 'number' },
					},
					{
						field: 'clearance',
						question: 'Clearance?',
						candidates: [],
						required: true,
						fault: { reason: 'missing', path: ['clearance'], expected: 'string' },
					},
				],
				recipe,
				[],
			)
			const standings = surface.collectFieldStandings(recipe, {
				entities: [],
				ambiguities: ordered,
				repairs: [],
				defaulted: [],
			})
			return {
				label: `ranking-${String(index + 1)}`,
				subject: entry,
				observed: {
					ordering: formatField(ordered[0]?.field ?? '') === 'clearance' ? 'matched' : 'unchanged',
					standing: standings.find((item) => item.field === 'clearance')?.status ?? 'optional',
				},
			}
		}
		if (scenario === 'formatterLimit') {
			const recipe = buildInterpretRecipe({
				mappings: [
					{ entity: 'a', aliases: [], field: 'a' },
					{ entity: 'b', aliases: [], field: 'b' },
				],
				shape: objectShape({ a: numberShape(), b: numberShape() }),
			})
			const engine = surface.createInterpret({
				extractor: surface.createExtractor({
					actions: { calculate: 'calculate' },
					domains: { arithmetic: ['arithmetic'] },
				}),
				formatter: new surface.Formatter({ limit: 1 }),
				recipes: [recipe],
			})
			try {
				const result = engine.interpret('calculate arithmetic')
				const standings = surface.collectFieldStandings(recipe, {
					entities: result.entities,
					ambiguities: result.ambiguities,
					repairs: result.repairs,
					defaulted: result.defaulted,
				})
				const capped =
					result.ambiguities.length === 2 && (result.prompt.match(/\?/g) ?? []).length === 1
				return {
					label: `ranking-${String(index + 1)}`,
					subject: entry,
					observed: {
						ordering: capped ? 'capped' : 'unchanged',
						standing: standings.find((item) => item.field === 'a')?.status ?? 'optional',
					},
				}
			} finally {
				engine.destroy()
			}
		}
		const statusRecipe: Recipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'a', aliases: [], field: 'a' },
				{ entity: 'b', aliases: [], field: 'b' },
				{ entity: 'c', aliases: [], field: 'c' },
				{ entity: 'f', aliases: [], field: 'f' },
			],
			computations: [
				{
					field: 'blockedOut',
					expression: createOperation('add', createVariable('f'), createConstant(1)),
				},
			],
			shape: objectShape({
				a: numberShape(),
				b: optionalShape(numberShape(), { default: 5 }),
				c: optionalShape(numberShape()),
				f: numberShape({ min: 10 }),
				blockedOut: numberShape(),
			}),
			definition: createLogicalDefinition('st', 'Statuses', []),
		})
		const clarifyEntities: readonly Entity[] =
			scenario === 'statusFaulted'
				? [{ name: 'f', value: 2, provenance: { category: 'extracted' }, confidence: 1 }]
				: scenario === 'statusBlocked'
					? [{ name: 'a', value: 12, provenance: { category: 'extracted' }, confidence: 1 }]
					: [
							{ name: 'a', value: 12, provenance: { category: 'extracted' }, confidence: 1 },
							{ name: 'f', value: 15, provenance: { category: 'extracted' }, confidence: 1 },
						]
		const unclaimed = scenario === 'statusDoubted' ? [99] : []
		const clarified = new surface.Clarifier().clarify(
			clarifyEntities,
			statusRecipe,
			undefined,
			{ action: 'calculate', domain: 'arithmetic', confidence: 1 },
			unclaimed,
		)
		const standings = surface.collectFieldStandings(statusRecipe, clarified)
		const targetKey =
			scenario === 'statusSettled'
				? 'a'
				: scenario === 'statusDefaulted'
					? 'b'
					: scenario === 'statusOptional'
						? 'c'
						: scenario === 'statusBlocked'
							? 'blockedOut'
							: scenario === 'statusDoubted'
								? 'b'
								: 'f'
		return {
			label: `ranking-${String(index + 1)}`,
			subject: entry,
			observed: {
				ordering: 'unchanged',
				standing: standings.find((item) => item.field === targetKey)?.status ?? 'optional',
			},
		}
	})
}

/** Lists four-mode read-back verification subjects across detail modes and Wave 4 scoping controls. */
export const VERIFY_SUBJECTS: readonly MatrixSubject[] = (
	['quantitative', 'logical', 'symbolic', 'deductive'] as const
).flatMap((reasoning) =>
	(['line', 'reasons'] as const).flatMap((detail) =>
		(['clean', 'reference', 'titleWord', 'missing', 'swap'] as const).map((control) => ({
			reasoning,
			detail,
			control,
		})),
	),
)

/** Evaluates `Narrator.verify` across all four definition kinds, detail modes, and Wave 4 controls. */
export function buildVerifyCases(): readonly MatrixCase[] {
	const narrator = surface.createNarrator({
		glossary: {
			labels: { width: 'width', depth: 'depth', area: 'floor area', approved: 'approved' },
			predicates: { hall: 'hall quota', allowed: 'allowed quota' },
		},
	})
	return VERIFY_SUBJECTS.map((entry, index) => {
		const reasoning = String(entry.reasoning)
		const detail = entry.detail === 'line' ? 'line' : 'reasons'
		const control = String(entry.control)
		const isTitleWord = control === 'titleWord'
		const quantDef = createQuantitativeDefinition(
			'q-plan',
			isTitleWord ? 'Plan Two' : 'Plan review',
			[
				createFactorGroup(
					'g1',
					'sum',
					[createFieldFactor('f1', 'width', { name: isTitleWord ? 'Rule Two' : 'Width charge' })],
					{ name: isTitleWord ? 'Group Two' : 'Base group' },
				),
			],
		)
		const logicDef = createLogicalDefinition('l-plan', isTitleWord ? 'Plan Two' : 'Loan review', [
			createRule('r1', [createAtom('width', 'from', 18)], createAtom('approved', 'equals', true), {
				name: isTitleWord ? 'Rule Two' : 'Width check',
			}),
		])
		const symDef = createSymbolicDefinition('s-plan', isTitleWord ? 'Plan Two' : 'Floor area', [
			createEquation(
				'area',
				createVariable('area'),
				createOperation('multiply', createVariable('width'), createVariable('depth')),
				'area',
				{ name: isTitleWord ? 'Rule Two' : 'Floor area' },
			),
		])
		const dedDef = createDeductiveDefinition(
			'd-plan',
			isTitleWord ? 'Plan Two' : 'Venue quotas',
			[createFact('seed', 'hall', ['north', 10])],
			[
				createDeduction(
					'd1',
					[createFact('p1', 'hall', ['?zone', '?limit'])],
					createFact('c1', 'allowed', ['?zone', '?limit']),
					{ name: isTitleWord ? 'Rule Two' : 'Allowed step' },
				),
			],
		)
		const fixture: {
			readonly def: Definition
			readonly res: ReasonResult
			readonly subject: Subject
			readonly swapNum: string
		} =
			reasoning === 'quantitative'
				? {
						def: quantDef,
						res: createQuantitativeReasoner().reason({ width: 20 }, quantDef),
						subject: { width: 20 },
						swapNum: '20',
					}
				: reasoning === 'logical'
					? {
							def: logicDef,
							res: createLogicalReasoner().reason({ width: 25 }, logicDef),
							subject: { width: 25 },
							swapNum: '25',
						}
					: reasoning === 'symbolic'
						? {
								def: symDef,
								res: createSymbolicReasoner().reason({ width: 4, depth: 5 }, symDef),
								subject: { width: 4, depth: 5 },
								swapNum: '20',
							}
						: {
								def: dedDef,
								res: createDeductiveReasoner().reason({}, dedDef),
								subject: {},
								swapNum: '10',
							}
		const cleanProse = surface.renderProse(narrator.narrate(fixture.def, fixture.res), narrator, {
			detail,
			layout: 'sentence',
		})
		const text =
			control === 'reference'
				? `Per Section 2, Step 1: ${cleanProse}`
				: control === 'missing'
					? `${fixture.def.name}.`
					: control === 'swap'
						? cleanProse.replaceAll(fixture.swapNum, '99')
						: cleanProse
		const verified = narrator.verify(text, fixture.def, fixture.res, {
			subject: fixture.subject,
			detail,
		})
		return {
			label: `verify-${String(index + 1)}`,
			subject: entry,
			observed: {
				passed: verified.passed ? 'pass' : 'reject',
				polarity: verified.polarity,
			},
		}
	})
}

// ── Scan oracle ───────────────────────────────────────────────────────────────

/** Names each scan function the oracle reads a text through. */
export type ScanDoor = 'numbers' | 'inline' | 'declarations' | 'layout'

/** Names each kind of input the oracle pins one digest for. */
export type ScanLoad =
	| 'prose'
	| 'tables'
	| 'figures'
	| 'code'
	| 'scripts'
	| 'malformed'
	| 'whitespace'
	| 'vocabulary'
	| 'units'
	| 'refusals'

/** Holds one unchecked call of a scan function. */
export interface ScanCall {
	readonly door: ScanDoor
	readonly args: readonly unknown[]
}

/**
 * Holds the declarations an inline scan returned for each corpus clause it declares in.
 *
 * @remarks
 * `declared` holds whole declarations. `digested` holds the `computeLineDigest` of the rendered
 * declarations instead, for loads that repeat a few templates.
 */
export interface ScanRecord {
	readonly declared: ReadonlyArray<{
		readonly clause: string
		readonly declarations: readonly DocumentDeclaration[]
	}>
	readonly digested: ReadonlyArray<{ readonly clause: string; readonly digest: string }>
}

/** Lists the topics the generated scan texts name. */
export const SCAN_TOPICS = Object.freeze([
	'algebraic topology',
	'financial auditing',
	'hydrology modeling',
	'maritime logistics',
	'thermodynamic cycles',
	"the crew's own ledger",
] as const)

/** Lists the outcomes the generated scan texts name. */
export const SCAN_OUTCOMES = Object.freeze([
	'steady throughput',
	'bounded variance',
	'lossless compression',
	'strict provenance',
	'balanced sharding',
] as const)

/** Lists sentences whose words flag, scale, pair, or label the numbers beside them. */
export const SCAN_STATEMENTS = Object.freeze([
	'We met on March 5 at 3 pm and paid 40 hours a week for 2 weeks.',
	'Actually the fee was 1,200 dollars, not 1,500; make that 1,250 bucks.',
	'Sorry, the weight stands at 120 kg but it used to be 95 kg.',
	'Sorry for the delay, sorry to say it is about 12 miles, maybe 14.',
	'She is 34 and he turned 60, while the 5 year old slept.',
	'Call me at 5550142 or 555-0142 about order 77120 and invoice # 9.',
	'Twice a week we ran three and a half miles, half a million steps in all.',
	'Budget: $1.5M; Deposit = 250 usd / Rate: 6.5% | Term - 30 years.',
	'It costs at least $75k, up to 90 thousand, or more than 2 hundred and 5 grand.',
	'Between 5 and 10 people came, 3 to 4 kg each, in a 12 x 14 foot room.',
	'We moved to 1600 Pennsylvania Avenue, Springfield IL 62704 in 1998.',
	'Doc no. 12 shows approx. 7 sq. ft. per tile. Next came 8 vs. 9.',
	'I think we worked out 45 minutes ago, then worked 6 hours, five of them alone.',
	'The balance reads 1.234 or 1 234 567, a couple of dozen short, six figures at most.',
	'Twenty-five percent of one hundred and five is twenty six point two five.',
	'Revenue reached 12 million and 4, up from 9 last month, 3 weeks ago, or so.',
	'Growth: +4 -5 points; drift -0.8 m and -0 kg, 10% off, 5 per cent on $3%.',
	'The deposit is 500 (security deposit), 42 -- Tare weight, 18 kg :: Net load.',
	'**12** units, `7.5` kg, *3* boxes, [4] and (5): see page 6.',
	'The set lists none of them, and nothing here states a figure.',
] as const)

/** Lists the texts whose number words and marks the vocabulary draws set between words. */
export const SCAN_NUMERALS = Object.freeze([
	'5',
	'12',
	'2019',
	'10001',
	'60901234',
	'1,200',
	'1.234',
	'.5',
	'-0.8',
	'+4',
	'-0',
	'6%',
	'$75k',
	'€40',
	'us$9',
	'3m',
	'12kg',
	'7-kg',
	'(1)',
	'a_9',
	'rate=4',
	'one',
	'two',
	'twenty',
	'half',
	'a hundred',
] as const)

/** Lists the texts the vocabulary draws join their words with. */
export const SCAN_JOINTS = Object.freeze([
	' ',
	' ',
	' ',
	' ',
	', ',
	'. ',
	'; ',
	': ',
	'\n',
	'-',
	' / ',
	"'s ",
	'',
] as const)

/** Lists the characters the malformed draws are built from. */
export const SCAN_MARKS = Object.freeze([
	'0',
	...'155aZks()[]**``.,;:=-+$€%\'"/|~#@ \n\t',
	'\r',
	'\u00a0',
	'\u202f',
	'\u2013',
	'\u2019',
	'\u00e9',
	'\u65e5',
	'\ud83d',
	'\udc00',
	' ',
	' ',
] as const)

/** Lists texts with unpaired brackets, wrappers, signs, or line ends, and wrapped words with digits. */
export const SCAN_DAMAGE = Object.freeze([
	'((5 (6)) [7) (8] )9( [10]]',
	'(1) item\r\n(2) item\r\n  [3] item\r\n(4)   12 kg\r\n1. first\r\n2) second',
	"**12 *13** `14 ``15`` **it's 16** *don't* `a'b 17` **(18)** (**19**) *20*.",
	'*$21*, `22%`; **23kg**) `24`] *25 26* ***27*** **28-kg**',
	'\ud800 5 \udc005\ud800 kg5\udc00 a\ud83db 6',
	'$$5 $ 6 $.7 us$ 8 usage 9 c$10 a$ 11 C$a€12 £1,23 ¥5.',
	'1,2,3 1,234,56 1..2 .5. 5.. 1.2.3 5e10 0x1f 1/2 3:4 5% % 6%% 7 %8',
	"5' 6\" '7' \"8\" ''9'' it's' 10's o'clock 11 o'clock '' ' 12",
	'- 5 -- 6 --7 8- 9 -10- a-11 12-b +-13 1-2-3 five-six seven-8',
	'| 5 | | 6\n| --- |\n|7|8|\n||9|',
	'Weight\n\n120\nkg\n---\nHeight:\n:12\n= 5\n5 =\n: ',
	'~~100~~ 120 ~~5 6~~ ~7~ Target: ~~8~~',
	'*a5*',
	'`k9`',
	'**a5kg**',
	"(*b7*), **it's5** `x2`.",
	'',
	' ',
	'\n',
	'5',
] as const)

/** Lists every code point `\s` matches, written out so no pattern under test states them. */
export const SCAN_SPACES: readonly number[] = Object.freeze([
	0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005,
	0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
])

/** Lists code points beside the `\s` set that `\s` does not match. */
export const SCAN_GAPS: readonly number[] = Object.freeze([
	0x08, 0x0e, 0x1c, 0x1f, 0x7f, 0x85, 0x9f, 0xa1, 0x167f, 0x1681, 0x180e, 0x1fff, 0x200b, 0x2027,
	0x202a, 0x2030, 0x205e, 0x2060, 0x2fff, 0x3001, 0xfefe, 0xff00,
])

/** Holds the frozen settings the scan calls that declare options pass. */
export const SCAN_OPTIONS = Object.freeze({
	units: Object.freeze(['kg', 'box', 'm', 'mile']),
	signed: true,
})

/** Lists the scan calls whose input or options each function refuses. */
export const SCAN_REFUSALS: readonly ScanCall[] = Object.freeze([
	...[{ units: 'kg' }, { units: [5] }, { signed: 'yes' }, { extra: true }, 5, 'kg', []].flatMap(
		(options): readonly ScanCall[] => [
			{ door: 'numbers', args: ['Weight: 5 kg', options] },
			{ door: 'inline', args: ['Weight: 5 kg', options] },
			{ door: 'declarations', args: ['Weight: 5 kg', options] },
		],
	),
	...[
		123,
		undefined,
		[],
		{},
		{ structure: 'document' },
		{ structure: 'document', children: [{ structure: 'paragraph' }] },
		{ structure: 'section', children: [] },
	].map((input): ScanCall => ({ door: 'declarations', args: [input] })),
	{ door: 'numbers', args: [`${' '.repeat(INTERPRET_TEXT_LIMIT)}5`] },
	{ door: 'inline', args: [`${' '.repeat(INTERPRET_TEXT_LIMIT)}5`] },
	{ door: 'declarations', args: [`Weight 5 ${'kg '.repeat(INTERPRET_TEXT_LIMIT / 3)}`] },
])

/**
 * Scans the parsed layout of a text, the way a caller holding a document does.
 *
 * @param text - The text to parse and scan
 * @returns The declarations found in the parsed document
 */
export function scanLayoutText(text: string): ReturnType<typeof scanDeclarations> {
	return scanDeclarations(parseLayout(text))
}

/** Maps each scan door to the function it calls. */
export const SCAN_DOORS: Readonly<Record<ScanDoor, unknown>> = Object.freeze({
	numbers: scanNumbers,
	inline: scanInlineDeclarations,
	declarations: scanDeclarations,
	layout: scanLayoutText,
})

/**
 * Builds the calls that read one text through every scan door and option set.
 *
 * @param text - The text to read
 * @returns One call per door and option set, in a fixed order
 */
export function buildScanCalls(text: string): readonly ScanCall[] {
	return [
		{ door: 'numbers', args: [text] },
		{ door: 'numbers', args: [text, { signed: true }] },
		{ door: 'numbers', args: [text, SCAN_OPTIONS] },
		{ door: 'inline', args: [text] },
		{ door: 'declarations', args: [text] },
		{ door: 'declarations', args: [text, SCAN_OPTIONS] },
		{ door: 'layout', args: [text] },
	]
}

/**
 * Collects each document beside its own lines and declaration clauses, without repeats.
 *
 * @param documents - The documents to take apart
 * @returns The distinct texts, in order of first appearance
 */
export function collectScanTexts(documents: readonly string[]): readonly string[] {
	return [
		...new Set(
			documents.flatMap((document) => {
				const lines = document.split('\n')
				return [
					document,
					...lines,
					...lines.flatMap((line) => splitDeclarationClauses(line).map((clause) => clause.text)),
				]
			}),
		),
	]
}

/**
 * Collects each distinct clause the inline declaration scan can reach in a list of texts, from the
 * text itself and from each string `scanDeclarations` hands that scan.
 *
 * @remarks
 * `scanDeclarations` hands over masked paragraphs and entries, each clause of a masked pair value,
 * and masked table cells; the scan then masks and splits what it receives again. Every cell of
 * every row counts, under both masks. Lines that hold no number candidate are left out, as the scan
 * leaves them out. The pieces of a line the scan reads whole, as `value -- label` or
 * `value | label`, stay in: under the default tab width the list can be too long, never too short.
 *
 * @param texts - The texts to take apart
 * @returns The distinct clauses, in order of first appearance
 */
export function collectScanClauses(texts: readonly string[]): readonly string[] {
	const sources = texts.flatMap((text) => {
		const handed: string[] = []
		walkLayoutNodes(parseLayout(text), (node) => {
			if (node.structure === 'paragraph') handed.push(maskStrikethrough(node.source.text))
			else if (node.structure === 'entry') handed.push(maskStrikethrough(node.content.text))
			else if (node.structure === 'pair')
				handed.push(
					...splitDeclarationClauses(maskStrikethrough(node.value.text)).map(
						(clause) => clause.text,
					),
				)
			else if (node.structure === 'table')
				handed.push(
					...[node.header, ...node.rows]
						.flat()
						.flatMap((cell) => [maskTableFootnotes(cell.text), maskStrikethrough(cell.text)]),
				)
		})
		return [text, ...handed]
	})
	return [
		...new Set(
			[...new Set(sources)].flatMap((source) =>
				maskStrikethrough(source)
					.split('\n')
					.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
					.filter((line) => NUMBER_CANDIDATE_PATTERN.test(line))
					.flatMap((line) => splitDeclarationClauses(line).map((clause) => clause.text)),
			),
		),
	]
}

/**
 * Checks whether a label pattern of the inline scan matches a clause, as a whole
 * `value -- label` or `value | label` line or beside any of its numbers.
 *
 * @remarks
 * Masks struck text as the scan does, then tests the patterns the scan binds a label through and
 * nothing it narrows them by: each prefix opens at the start of the previous number, before the
 * point the scan cuts it, and unreadable numbers count. Where the masked text holds no line break
 * and `splitDeclarationClauses` leaves it whole, a refusal means that the scan declares nothing in
 * it, under no options or `SCAN_OPTIONS`.
 *
 * @param clause - The clause to read
 * @returns True when a line pattern, or a prefix or suffix of a number, matches; false otherwise
 */
export function matchesScanLabel(clause: string): boolean {
	const masked = maskStrikethrough(clause)
	if (DECLARATION_ROTATED_PATTERN.test(masked) || DECLARATION_SHAPES.pipe.test(masked)) return true
	return [undefined, SCAN_OPTIONS].some((options) =>
		scanNumbers(masked, options).some((number, index, numbers) => {
			const prefix = masked.slice(numbers[index - 1]?.start ?? 0, number.start)
			const suffix = masked.slice(number.end)
			return (
				DECLARATION_PUNCTUATED_PATTERN.test(prefix) ||
				DECLARATION_WORDED_PATTERN.test(prefix) ||
				DECLARATION_SHAPES.colon.test(suffix) ||
				DECLARATION_SHAPES.paren.test(suffix)
			)
		}),
	)
}

/** Narrows an unknown value to {@link ScanRecord}. */
export const isScanRecord: Guard<ScanRecord> = objectOf({
	declared: arrayOf(objectOf({ clause: isString, declarations: arrayOf(isDocumentDeclaration) })),
	digested: arrayOf(objectOf({ clause: isString, digest: isString })),
})

/**
 * Returns a parsed value as a {@link ScanRecord}, and refuses any other shape.
 *
 * @param value - The parsed value. Default: `tests/fixtures/clauses.json`, recorded under
 * `SCAN_OPTIONS` from commit 611b902, whose scan holds no clause gate
 * @returns The same value, narrowed
 * @throws An error when the value is not a well-formed record
 */
export function requireScanRecord(value: unknown = record): ScanRecord {
	if (!isScanRecord(value)) throw new Error('The value is not a scan record')
	return value
}

/**
 * Collects each distinct entry of the reader's lists, scales, cues, and unit spellings, then writes
 * its `_` as a space.
 *
 * @returns One word per entry, in list order; entries that differ only by `_` and a space repeat
 */
export function collectScanWords(): readonly string[] {
	return [
		...new Set([
			...Object.values(READER_WORDS).flatMap((list) =>
				list instanceof Set ? [...list] : Object.entries(list).flat(),
			),
			...Object.values(READER_SCALES).flatMap((scale) => Object.keys(scale)),
			...Object.values(BOUND_CUES).flat(),
			...Object.keys(QUANTITY_ALIASES),
		]),
	].map((word) => String(word).replaceAll('_', ' '))
}

/** Builds prose that mixes digit-coded words, digit-free sentences, and flagged numbers. */
export function buildScanProse(): readonly string[] {
	const next = seededRandom(101)
	return Array.from({ length: 4 }, (_, index) =>
		Array.from(Array(24).keys(), (count) => {
			const share = next()
			if (share < 0.4) {
				const code = Math.floor(next() * 0x100000000).toString(36)
				return `Cohort k_${code} verified ${pickMember(SCAN_TOPICS, next)} attaining ${pickMember(SCAN_OUTCOMES, next)} across run r_${String(index)}_${String(count)}.`
			}
			return share < 0.65
				? `The review of ${pickMember(SCAN_TOPICS, next)} didn't change, and ${pickMember(SCAN_OUTCOMES, next)} was noted at once.`
				: pickMember(SCAN_STATEMENTS, next)
		}).join(' '),
	)
}

/** Builds Markdown documents of tables, lists, labeled blocks, and code fences. */
export function buildScanTables(): readonly string[] {
	const next = seededRandom(202)
	return Array.from({ length: 3 }, (_, index) =>
		[
			`# Report ${String(index)} on ${pickMember(SCAN_TOPICS, next)}`,
			'',
			pickMember(SCAN_STATEMENTS, next),
			'',
			'| Subject | Value | Share | 2026 | Unit |',
			'| --- | ---: | ---: | --- | --- |',
			...Array.from(
				{ length: 8 },
				() =>
					`| ${pickMember(SCAN_TOPICS, next)} | ${(next() * 1000).toFixed(2)} | ${String(Math.floor(next() * 90) + 10)}% | $${String(Math.floor(next() * 9000))}[^1] | ${pickMember(['kg', 'miles', 'usd', ''], next)} |`,
			),
			'',
			'| Metric | Reading |',
			'| --- | --- |',
			...Array.from(
				{ length: 5 },
				() =>
					`| ${pickMember(SCAN_OUTCOMES, next)} | ~~${String(Math.floor(next() * 90))}~~ ${String(Math.floor(next() * 90))} ${pickMember(['hours', 'kg', '%', 'dollars'], next)} |`,
			),
			'',
			'Weight',
			`${String(Math.floor(next() * 500))} kg`,
			'',
			`${String(Math.floor(next() * 50))} -- Tare weight`,
			'',
			...Array.from(
				Array(5).keys(),
				(item) =>
					`${String(item + 1)}. ${pickMember(SCAN_OUTCOMES, next)}: ${(next() * 100).toFixed(1)} percent`,
			),
			'',
			'```ts',
			`const total${String(index)} = left * 31 + right`,
			'```',
			'',
			`Rate: ${(next() * 9).toFixed(2)}%`,
			`Term: ${String(Math.floor(next() * 30) + 1)} years; Fee: $${(next() * 900).toFixed(2)}`,
		].join('\n'),
	)
}

/** Builds financial sentences and contact lines holding currency, percent marks, and ids. */
export function buildScanFigures(): readonly string[] {
	const next = seededRandom(303)
	return Array.from({ length: 3 }, (_, index) =>
		[
			`Statement ${String(index)}.`,
			...Array.from(
				{ length: 8 },
				() =>
					`In fiscal ${String(2000 + Math.floor(next() * 26))}, revenue of $${(next() * 9000 + 100).toFixed(2)} million rose ${(next() * 40 + 1).toFixed(1)}% while margin held at ${(next() * 30).toFixed(1)} percent and headcount reached ${String(Math.floor(next() * 90000) + 1000)} across ${String(Math.floor(next() * 40) + 2)} regions, a ratio of ${String(Math.floor(next() * 9) + 1)}:${String(Math.floor(next() * 9) + 1)} at 3.5e${String(Math.floor(next() * 6))} units and ${(next() * 100).toFixed(3)} kg per ${String(Math.floor(next() * 12) + 1)} h.`,
			),
			...Array.from(
				{ length: 4 },
				() =>
					`Contact user${String(Math.floor(next() * 100000))}@example.org or +1 (555) ${String(Math.floor(next() * 900) + 100)}-${String(Math.floor(next() * 9000) + 1000)} about order ${String(Math.floor(next() * 1e9))}; card 4111 1111 1111 ${String(Math.floor(next() * 9000) + 1000)}; €${String(Math.floor(next() * 900))}, £${(next() * 90).toFixed(2)} and ${String(Math.floor(next() * 90))} francs pending.`,
			),
		].join(' '),
	)
}

/** Builds source code whose identifiers, literals, and comments hold digits. */
export function buildScanCode(): readonly string[] {
	const next = seededRandom(404)
	return Array.from({ length: 2 }, (_, index) =>
		Array.from(Array(5).keys(), (block) =>
			[
				`/** Computes one ${pickMember(SCAN_OUTCOMES, next)} figure. */`,
				`export function scanItem${String(index)}x${String(block)}(input: readonly number[], scale = ${String(Math.floor(next() * 90) + 1)}): number {`,
				'\tfor (let index = 0; index < input.length; index++) {',
				`\t\ttotal += (input[index] ?? 0) * scale + ${String(Math.floor(next() * 1000))} // ${pickMember(SCAN_TOPICS, next)}`,
				'\t}',
				`\treturn { width: ${String(Math.floor(next() * 100))}, 'max-height': '${String(Math.floor(next() * 100))}px', ratio: total / 0x${Math.floor(next() * 65536).toString(16)} }`,
				'}',
			].join('\n'),
		).join('\n\n'),
	)
}

/** Builds text in several scripts, with typographic marks beside its numbers. */
export function buildScanScripts(): readonly string[] {
	const next = seededRandom(505)
	return Array.from({ length: 3 }, (_, index) =>
		[
			`Note ${String(index)}:`,
			...Array.from(
				{ length: 14 },
				() =>
					`${pickMember(['Café naïve résumé façade', '日本語のテキスト処理、重さ：12キロ。', '한국어 문장 분리와 정규화', 'Ελληνικά μαθηματικά σύμβολα', 'Русский текст: 45 кг', 'العربية ٣٤ نص', 'ｗｉｄｅ　５５ 桁', '🙂 5 🙃'], next)} — ${pickMember(SCAN_TOPICS, next)} № ${String(Math.floor(next() * 10000))} “it’s ${String(Math.floor(next() * 90))}\u00a0kg” ${String(Math.floor(next() * 9) + 1)}\u202f${String(Math.floor(next() * 900) + 100)} ${String(Math.floor(next() * 40))}–${String(Math.floor(next() * 40) + 40)} −${String(Math.floor(next() * 40))}°C ${pickMember(SCAN_OUTCOMES, next)}.`,
			),
		].join(pickMember([' ', '\n'], next)),
	)
}

/** Builds damaged texts: unpaired marks, cut statements, and random draws of marks. */
export function buildScanMalformed(): readonly string[] {
	const next = seededRandom(606)
	const whole = [...SCAN_STATEMENTS, ...SCAN_DAMAGE].join(' ')
	return [
		...SCAN_DAMAGE,
		SCAN_DAMAGE.join('\n'),
		SCAN_DAMAGE.join('\r\n'),
		...Array.from({ length: Math.floor(whole.length / 7) }, (_, index) =>
			whole.slice(Math.max(0, index * 7 - 60), index * 7),
		),
		...Array.from({ length: 900 }, () =>
			Array.from({ length: 4 + Math.floor(next() * 36) }, () => pickMember(SCAN_MARKS, next)).join(
				'',
			),
		),
		'Weight: 5 kg\n'.repeat(Math.ceil(INTERPRET_TEXT_LIMIT / 13) + 1),
	]
}

/** Builds texts that set each `\s` character and each near neighbor beside numbers and words. */
export function buildScanWhitespace(): readonly string[] {
	return [...SCAN_SPACES, ...SCAN_GAPS]
		.map((code) => String.fromCharCode(code))
		.flatMap((space) => [
			`5${space}6${space}${space}kg${space}7`,
			`Weight:${space}12${space}kg${space}(net${space}load)${space}`,
			`Rate${space}45${space}%${space}of${space}9%${space}`,
			`1${space}234${space}567${space}and${space}a${space}half`,
			`(1)${space}item${space}(2)${space}2.${space}`,
			`${space}7.${space}Then${space}approx.${space}8.${space}twenty-${space}one${space}-${space}4`,
		])
}

/** Builds texts that set every word the reader knows beside numbers, alone and in random order. */
export function buildScanVocabulary(): readonly string[] {
	const next = seededRandom(707)
	const [first = '', ...rest] = collectScanWords()
	return [
		...[first, ...rest].map(
			(word) =>
				`${word} 5 ${word}. ${word.charAt(0).toUpperCase()}${word.slice(1)} 1200 ${word.toUpperCase()} 7 or 8 ${word}'s, 9 a ${word}`,
		),
		...Array.from({ length: 900 }, () =>
			Array.from({ length: 4 + Math.floor(next() * 24) }, () => {
				const token =
					next() < 0.35 ? pickMember(SCAN_NUMERALS, next) : pickMember([first, ...rest], next)
				return `${next() < 0.1 ? token.toUpperCase() : token}${pickMember(SCAN_JOINTS, next)}`
			}).join(''),
		),
	]
}

/** Builds texts that set every UTF-16 code unit between digits and between letters. */
export function buildScanUnits(): readonly string[] {
	return Array.from({ length: 64 }, (_, block) =>
		Array.from(Array(1024).keys(), (offset) => {
			const unit = String.fromCharCode(block * 1024 + offset)
			return `5${unit}5 a${unit}b`
		}).join('\n'),
	)
}

/** Maps each load of texts to the builder that draws it. */
export const SCAN_TEXTS: Readonly<Record<Exclude<ScanLoad, 'refusals'>, () => readonly string[]>> =
	Object.freeze({
		prose: () => collectScanTexts(buildScanProse()),
		tables: () => collectScanTexts(buildScanTables()),
		figures: () => collectScanTexts(buildScanFigures()),
		code: () => collectScanTexts(buildScanCode()),
		scripts: () => collectScanTexts(buildScanScripts()),
		malformed: buildScanMalformed,
		whitespace: buildScanWhitespace,
		vocabulary: buildScanVocabulary,
		units: buildScanUnits,
	})

/**
 * Builds the ordered scan calls of one load.
 *
 * @param load - The kind of input to build
 * @returns The same calls on every run
 */
export function buildScanLoad(load: ScanLoad): readonly ScanCall[] {
	if (load === 'refusals') return SCAN_REFUSALS
	const calls = SCAN_TEXTS[load]().flatMap((text) => buildScanCalls(text))
	// The declaration doors reach each unit through the number door, at many times its cost.
	return load === 'units' ? calls.filter((call) => call.door === 'numbers') : calls
}

/**
 * Renders a value so any observable difference changes the text: key order, own keys that hold
 * `undefined`, `-0`, and whether each record is frozen.
 *
 * @param value - The value to render
 * @returns One line of text
 */
export function renderScanValue(value: unknown): string {
	if (typeof value === 'string') return JSON.stringify(value)
	if (Object.is(value, -0)) return '-0'
	if (typeof value !== 'object' || value === null) return String(value)
	const state = Object.isFrozen(value) ? 'frozen' : 'open'
	return isArray(value)
		? `${state}[${value.map((member) => renderScanValue(member)).join(',')}]`
		: `${state}{${Reflect.ownKeys(value)
				.map((key) => `${String(key)}:${renderScanValue(Reflect.get(value, key))}`)
				.join(',')}}`
}

/**
 * Renders what one scan call returns, or the code of the `InterpretError` it throws.
 *
 * @param call - The call to run
 * @returns One line naming the door and its reading
 * @throws Any other error the call throws
 */
export function renderScanCall(call: ScanCall): string {
	try {
		return `${call.door} ${renderScanValue(invokeUnchecked<unknown>(undefined, SCAN_DOORS[call.door], call.args))}`
	} catch (error) {
		if (isInterpretError(error)) return `${call.door} throws ${error.code}`
		throw error
	}
}

/**
 * Renders the inputs of one load without reading them.
 *
 * @param load - The kind of input to render
 * @returns One line per text, or one line per call for `refusals`
 */
export function renderScanCorpus(load: ScanLoad): readonly string[] {
	const inputs = load === 'refusals' ? SCAN_REFUSALS : SCAN_TEXTS[load]()
	return inputs.map((input) => renderScanValue(input))
}

/**
 * Computes the SHA-256 digest of a list of lines, in order.
 *
 * @param lines - The rendered lines, none holding a raw newline or an unpaired surrogate
 * @returns The digest in lowercase hexadecimal
 */
export async function computeLineDigest(lines: readonly string[]): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(lines.join('\n')))
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Computes the SHA-256 digest of every reading a list of scan calls returns, in order.
 *
 * @param calls - The calls to run
 * @returns The digest in lowercase hexadecimal
 */
export async function computeScanDigest(calls: readonly ScanCall[]): Promise<string> {
	return computeLineDigest(calls.map((call) => renderScanCall(call)))
}
