import type { Check, Deduction, Expression, Fact, ReasonRefusal } from '@orkestrel/reason'
import type {
	Account,
	AccountLine,
	Entity,
	Glossary,
	NarratorFormatter,
	NarratorOptions,
} from '@src/core'
import {
	arrayShape,
	FAULT_CONSTRAINTS,
	FAULT_KINDS,
	GUARD_DEPTH_LIMIT,
	integerShape,
	isFunction,
	isObject,
	isRecord,
	isString,
	nullableShape,
	numberShape,
	objectShape,
	optionalShape,
	preview,
	stringShape,
} from '@orkestrel/contract'
import { DISPOSITIONS, PROGRAM_EFFECTS, STATUSES } from '@orkestrel/program'
import { ELIGIBILITIES, QUALIFICATION_EFFECTS } from '@orkestrel/qualifier'
import {
	AGGREGATIONS,
	applyOperation,
	CHECK_STATES,
	collectConcluders,
	combineStates,
	COMPARISONS,
	createAtom,
	createCheck,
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
	createRule,
	createStaticFactor,
	createSymbolicDefinition,
	createSymbolicReasoner,
	createVariable,
	LOGICAL_OPERATORS,
	MATH_OPERATIONS,
	REASON_REFUSAL_CAUSES,
	resolveOperand,
} from '@orkestrel/reason'
import { FILL_PATTERN, fillTemplate } from '@orkestrel/template'
import {
	AGREEMENT_FRAMES,
	AGREEMENT_KEYS,
	AGREEMENT_NUMBERS,
	amendEntities,
	applyReplacements,
	assertInterpretation,
	assertRecipe,
	assignEntities,
	BOUND_RELATIONS,
	buildPairIndex,
	collectActiveCues,
	collectActiveLinks,
	collectAccountClaims,
	collectCarriedEntities,
	collectClaims,
	collectContestedFields,
	collectFieldStandings,
	extendRecipe,
	collectFrameSlots,
	collectMinimalReasons,
	collectReadbackPhrases,
	computeAmbiguityOrder,
	computeCheckMargin,
	computeQuantitySum,
	computeQuantityValue,
	computeRationalDecimal,
	computeScaledDecimal,
	computeTextSpan,
	COUNT_KEYS,
	COUNT_SLOTS,
	FIELD_STATUSES,
	findMinimalOperands,
	inferProseRelation,
	isAgreementKey,
	isAgreementNumber,
	isCountKey,
	isProseOptions,
	isProseRelation,
	matchesIntervalPair,
	normalizeNegation,
	PLURAL_RULES,
	PROSE_RELATIONS,
	QUANTITY_DIMENSIONS,
	QUANTITY_UNITS,
	quantityBoundShape,
	resolveAgreementNumber,
	resolveCountFrame,
	resolveFormatterOptions,
	scanReadbackMentions,
	settleMinimalExpression,
	supportsProseShorts,
	findNamedField,
	filterComputedFaults,
	isAccount,
	isGlossary,
	matchesAccountLines,
	mergeGlossary,
	mergeTable,
	projectAccount,
	projectAccountLine,
	collectWorkflowGaps,
	extractFamilyWorkflowSnapshot,
	isFamilyWorkflowSnapshot,
	scanNumbers,
	buildAccountLine,
	buildSubject,
	canonicalize,
	collectReferences,
	scopeNumbers,
	computeNumericHeaderColumns,
	extractDeclarationNumber,
	findDeclarationColumn,
	hasTableSentenceBreak,
	matchesDeclarationLabel,
	matchesPeriodBandRow,
	maskStrikethrough,
	maskTableFootnotes,
	normalizeDeclarationLabel,
	resolveDeclarationScanOptions,
	resolveInterpretLayoutOptions,
	resolveInterpretTurnOptions,
	resolveNormalizerOptions,
	splitDeclarationClauses,
	canonicalizeNode,
	classifyIntent,
	cloneAccountSource,
	cloneCheck,
	cloneEvidence,
	cloneFieldPath,
	cloneGlossaryGap,
	cloneRefusal,
	collapseWhitespace,
	collectAccountText,
	collectFactGaps,
	collectFamilyFindings,
	collectFaultFields,
	collectFieldGaps,
	collectFiniteNumbers,
	collectGaps,
	collectKeywordDomains,
	collectListJoins,
	collectQuoteMarks,
	collectSlots,
	collectNameGaps,
	collectReasons,
	collectRefusalGaps,
	collectRefusedParts,
	collectRequiredFields,
	collectShapeDefaults,
	collectUnitGaps,
	combineReadbackPolarity,
	createNarrator,
	createInterpretContext,
	CLAUSE_BREAK_PATTERN,
	DECLARATION_SHAPES,
	DEFAULT_LEXICON,
	NARRATOR_REGISTERS,
	NEGATION_PATTERN,
	NUMBER_PATTERN,
	PROSE_KEYS,
	READBACK_CLAUSE_SCOPE_PATTERN,
	REGISTER_LEXICONS,
	REGISTER_VARIANTS,
	resolveNumberScanOptions,
	scanRecipeShape,
	digestValue,
	extractNumbers,
	extractReadbackScopes,
	filterUniqueGaps,
	findConditionRules,
	findDecidingOperands,
	findEntityField,
	findAnchoredNumber,
	findLinkedNumbers,
	findPhraseSpans,
	findSpanOffset,
	findFactSentence,
	findFieldDescription,
	findGoalRule,
	findReceivedNumber,
	findRefusedValue,
	computeAnchorClaims,
	hasNegationBefore,
	matchesFieldNumber,
	matchesGroundedNumber,
	matchesTolerance,
	findSoleExpression,
	findSubjectKey,
	findUnclaimedNumbers,
	findWord,
	FRAME_SLOTS,
	isFrameName,
	LINK_KEYS,
	matchesArrayField,
	matchesChangedFactor,
	matchesChecks,
	matchesFilledField,
	matchesNestedRefusal,
	matchesNumericCheck,
	matchesNumericSource,
	matchesQuotedMember,
	matchesReceivedValue,
	matchesSubjectKeys,
	mergeLexicon,
	inheritIntent,
	isInterpretError,
	isLexiconInput,
	joinProseReasons,
	matchRecipe,
	normalizeLine,
	NUMBER_REFUSAL_REASONS,
	NUMBER_UNREADABLE_REASONS,
	punctuateSentence,
	refusalToSource,
	renderAccount,
	renderProse,
	renderName,
	renderCitedReasons,
	renderQuoted,
	renderReasons,
	renderRefusal,
	renderSubject,
	resolveAccountOptions,
	resolveExpression,
	resolveFormatters,
	resolveGlossary,
	resolveIntent,
	resolveInterpretContextOptions,
	resolveInterpretOptions,
	resolveLexicon,
	resolveLocale,
	resolveNarratorOptions,
	resolveProseOptions,
	resolveReadbackOptions,
	resolveRegister,
	resolveVariants,
	scanFrame,
	scanGlossary,
	scanLexicon,
	scanPredicate,
	scanSlots,
	scanVariants,
	scanWord,
	scanWords,
	scoreRecipe,
	selectFrames,
	setField,
	settleEntities,
	settleExpression,
	settleOperands,
	SubjectManager,
	tokenize,
	variablesOf,
	WORD_SLOTS,
} from '@src/core'
import {
	captureError,
	createHostileValues,
	createRecorder,
	invokeUnchecked,
	requireValue,
} from '@orkestrel/test'
import { createWorkflowRunner } from '@orkestrel/workflow'
import { describe, expect, it, onTestFinished } from 'vitest'
import {
	ABSENT_OPERAND_READINGS,
	buildCarriedEntity,
	buildInterpretation,
	buildInterpretRecipe,
	buildProposedEntity,
	buildRuleChain,
	buildStatedEntity,
	buildTermsRecipe,
	buildWorkshopGates,
	buildWorkshopRules,
	collectFamilyAccounts,
	collectFixtureAccounts,
	EVIDENCE_VALUES,
	EXTREME_NUMBERS,
	freezeFixture,
	InterpretFixtureValue,
	MERGED_GLOSSARY,
	OPEN_SHAPE,
	OPERATION_READINGS,
	parseQuotedMember,
	QUOTE_FRAMES,
	QUOTED_LISTS,
	TRANSFORM_READINGS,
	TRICKY_KEYS,
	UNBOUND_LINK_READINGS,
	NUMBER_LINK_READINGS,
	UNCOMPILABLE_SHAPE,
	UNSTATED_UNITS,
} from '../../setup.js'

// The interprets pure leaves — every function is referentially transparent
// (same inputs → same outputs, `.claude/rules/tests.md` § Test contract), so
// most tests double-invoke to
// pin run-twice determinism directly.

describe('buildPairIndex', () => {
	it('keys each pair by the word at the given side and collects the other words', () => {
		const pairs = new Set(['make_that', 'scratch_that', 'make_it'])
		expect(buildPairIndex(pairs, 0)).toEqual(
			new Map([
				['make', new Set(['that', 'it'])],
				['scratch', new Set(['that'])],
			]),
		)
		expect(buildPairIndex(pairs, 1)).toEqual(
			new Map([
				['that', new Set(['make', 'scratch'])],
				['it', new Set(['make'])],
			]),
		)
		expect(buildPairIndex(new Set(), 0)).toEqual(new Map())
	})
})

describe('applyReplacements / collapseWhitespace / tokenize', () => {
	it('`findSpanOffset` locates ordered starts and ends including equal edges', () => {
		const spans = [
			{ start: 1, end: 3 },
			{ start: 4, end: 6 },
		]
		expect(findSpanOffset(spans, 4)).toBe(1)
		expect(findSpanOffset(spans, 6, 'end')).toBe(1)
		expect(findSpanOffset(spans, 7, 'end')).toBe(2)
		expect(findSpanOffset([], 0)).toBe(0)
	})
	it('`findLinkedNumbers` preserves tied distances and forward-only colons', () => {
		const spans = [
			{ start: 0, end: 1 },
			{ start: 7, end: 8 },
		]
		expect(
			findLinkedNumbers('5 rate 7', { start: 2, end: 6 }, spans, { start: 0, end: 8 }),
		).toEqual([
			{ index: 0, gap: 1 },
			{ index: 1, gap: 1 },
		])
		expect(
			findLinkedNumbers(
				'5 rate: 7',
				{ start: 2, end: 6 },
				[
					{ start: 0, end: 1 },
					{ start: 8, end: 9 },
				],
				{ start: 0, end: 9 },
			),
		).toEqual([{ index: 1, gap: 2 }])
	})
	it('replaces whole-word matches only, case-insensitively, and folds typographic apostrophes', () => {
		expect(applyReplacements("can't stop", { "can't": 'cannot' })).toBe('cannot stop')
		expect(applyReplacements('can’t stop', { "can't": 'cannot' })).toBe('cannot stop')
		expect(applyReplacements('I’m ready', { "i'm": 'i am' })).toBe('i am ready')
		expect(applyReplacements('information', { in: 'IN' })).toBe('information')
		expect(applyReplacements('IN the room', { in: 'inside' })).toBe('inside the room')
	})

	it('matches a key holding regex metacharacters literally', () => {
		expect(applyReplacements('11 and 1+1', { '1+1': 'two' })).toBe('11 and two')
		expect(applyReplacements('egg and e.g', { 'e.g': 'for example' })).toBe('egg and for example')
	})

	it('collapses runs of whitespace and trims', () => {
		expect(collapseWhitespace('  a   b\t c ')).toBe('a b c')
		expect(collapseWhitespace('')).toBe('')
	})

	it('tokenizes lowercase, strips punctuation outside the numeric-safe allowlist', () => {
		expect(tokenize('The rate is 85%.')).toEqual(['the', 'rate', 'is', '85%.'])
		expect(tokenize('Hello, World!')).toEqual(['hello', 'world'])
		expect(tokenize('  ')).toEqual([])
	})
})

describe('extractNumbers', () => {
	it('extracts currency, thousands-comma, decimal, and percent forms', () => {
		expect(extractNumbers('income was $50,000, age 25')).toEqual([50000, 25])
		expect(extractNumbers('rate is 8.5%')).toEqual([8.5])
		expect(extractNumbers('no numbers here')).toEqual([])
	})

	it('extracts the plain-decimal-representable EXTREME_NUMBERS values (sign and exponent notation are out of contract)', () => {
		const plainDecimal = [0, 1, Number.MAX_SAFE_INTEGER, 0.1, 0.2, 0.3]
		for (const value of plainDecimal) {
			expect(EXTREME_NUMBERS).toContain(value)
			expect(extractNumbers(`value ${value}`)).toEqual([value])
		}
	})

	it('drops a leading minus sign — numbers-only extraction has no negation parsing', () => {
		expect(extractNumbers('delta is -1')).toEqual([1])
	})

	it('is deterministic across repeated calls', () => {
		const text = 'income was $50,000, age 25'
		expect(extractNumbers(text)).toEqual(extractNumbers(text))
	})
})

describe('assignEntities', () => {
	it.each(UNBOUND_LINK_READINGS)('refuses an unbound link in $text', ({ entity, text }) => {
		expect(
			assignEntities(scanNumbers(text), [{ entity, aliases: [], field: entity }], text, OPEN_SHAPE),
		).toEqual([])
	})
	it.each(NUMBER_LINK_READINGS)(
		'refuses before a numeric target and exposes both values in $text',
		({ entity, text, value, unclaimed }) => {
			const numbers = scanNumbers(text)
			const entities = assignEntities(
				numbers,
				[{ entity, aliases: [], field: entity }],
				text,
				OPEN_SHAPE,
			)
			expect(entities).toEqual([])
			expect(findUnclaimedNumbers(numbers, entities)).toEqual([value, unclaimed])
		},
	)
	it.each(['a', 'an', 'the'])('allows one %s article before an anchor head', (article) => {
		const text = `amount 50000 with ${article} annual income 120000`
		const mappings = [
			{ entity: 'amount', aliases: [], field: 'amount' },
			{ entity: 'income', aliases: ['annual income'], field: 'income' },
		]
		expect(
			assignEntities(scanNumbers(text), mappings, text, OPEN_SHAPE).map((found) => found.value),
		).toEqual([50000, 120000])
	})
	it('pins the known punctuation limit: a comma hides and up from the following-word test', () => {
		const text = 'amount 50000, and up'
		expect(
			assignEntities(
				scanNumbers(text),
				[{ entity: 'amount', aliases: [], field: 'amount' }],
				text,
				OPEN_SHAPE,
			).map((found) => found.value),
		).toEqual([50000])
	})
	it('keeps and inside the reader whole-number form', () => {
		const text = 'amount 50000 and a half'
		expect(
			assignEntities(
				scanNumbers(text),
				[{ entity: 'amount', aliases: [], field: 'amount' }],
				text,
				OPEN_SHAPE,
			).map((found) => found.value),
		).toEqual([50000.5])
	})
	it('asks because months follows the whole 3.5 reading', () => {
		const text = 'years 3 and a half months'
		const numbers = scanNumbers(text)
		expect(numbers.map((number) => number.value)).toEqual([3.5])
		expect(numbers.map((number) => number.unreadable)).toEqual([undefined])
		expect(
			assignEntities(numbers, [{ entity: 'years', aliases: [], field: 'years' }], text, OPEN_SHAPE),
		).toEqual([])
	})
	it.each(['or', 'but', 'plus', 'then', 'now'])(
		'keeps %s outside the following-word links',
		(word) => {
			const text = `amount 50000 ${word} 60000`
			expect(
				assignEntities(
					scanNumbers(text),
					[{ entity: 'amount', aliases: [], field: 'amount' }],
					text,
					OPEN_SHAPE,
				),
			).toEqual([])
		},
	)
	it.each(UNSTATED_UNITS)('refuses an unstated unit in $text', ({ entity, text }) => {
		expect(
			assignEntities(scanNumbers(text), [{ entity, aliases: [], field: entity }], text, OPEN_SHAPE),
		).toEqual([])
	})
	it('keeps declared anchor heads, a comma and the end eligible', () => {
		const mappings = [{ entity: 'years', aliases: ['year term'], field: 'years' }]
		for (const text of ['3 years', '3 year term', 'years 3, months', 'years 3']) {
			expect(
				assignEntities(scanNumbers(text), mappings, text, OPEN_SHAPE).map((entity) => entity.value),
			).toEqual([3])
		}
	})
	it.each(['is', 'are', 'of', 'at', 'to', 'a', 'an', 'the'])(
		'refuses a terminal %s link',
		(link) => {
			const text = `years 3 ${link}`
			expect(
				assignEntities(
					scanNumbers(text),
					[{ entity: 'years', aliases: [], field: 'years' }],
					text,
					OPEN_SHAPE,
				),
			).toEqual([])
		},
	)

	it('admits present-tense plural `are` links symmetrically while refusing past-tense `was` and `were`', () => {
		const mappings = [
			{ entity: 'fees', aliases: ['monthly fees'], field: 'fees' },
			{ entity: 'nights', aliases: [], field: 'nights' },
			{ entity: 'income', aliases: [], field: 'income' },
			{ entity: 'score', aliases: ['scores'], field: 'score' },
		]
		expect(
			assignEntities(
				scanNumbers('monthly fees are $25'),
				mappings,
				'monthly fees are $25',
				OPEN_SHAPE,
			).map((entity) => [entity.name, entity.value]),
		).toEqual([['fees', 25]])
		expect(
			assignEntities(
				scanNumbers('fees are staying 3 nights'),
				mappings,
				'fees are staying 3 nights',
				OPEN_SHAPE,
			).map((entity) => [entity.name, entity.value]),
		).toEqual([['nights', 3]])
		expect(
			assignEntities(
				scanNumbers('income was $50,000 and scores were 650'),
				mappings,
				'income was $50,000 and scores were 650',
				OPEN_SHAPE,
			),
		).toEqual([])
	})
	it('refuses array collection when any number carries an undeclared unit', () => {
		const mappings = [{ entity: 'values', aliases: [], field: 'values' }]
		const text = 'values 10, 20 months'
		expect(
			assignEntities(
				scanNumbers(text),
				mappings,
				text,
				objectShape({ values: arrayShape(numberShape()) }),
			),
		).toEqual([])
	})
	it.each(['a', 'an', 'the'])('links the article %s only after the anchor', (article) => {
		const mappings = [{ entity: 'term', aliases: ['year'], field: 'term' }]
		const before = `125000 ${article} year`
		expect(assignEntities(scanNumbers(before), mappings, before, OPEN_SHAPE)).toEqual([])
		const after = `year ${article} 25`
		expect(assignEntities(scanNumbers(after), mappings, after, OPEN_SHAPE)[0]?.value).toBe(25)
	})

	it('refuses to assign annual income to the mortgage term', () => {
		const text =
			"What's the monthly payment for borrowing $225,000 over 25 years at 4.5% if I earn $125,000 a year?"
		const mappings = [{ entity: 'term', aliases: ['year', 'years'], field: 'term' }]
		expect(assignEntities(scanNumbers(text), mappings, text, OPEN_SHAPE)).toEqual([])
	})

	it('collects every number onto a single array mapping, one included', () => {
		const mappings = [{ entity: 'readings', aliases: ['value', 'values'], field: 'readings' }]
		const shape = objectShape({ readings: arrayShape(numberShape()) })
		expect(
			assignEntities(
				scanNumbers('values 10 and values 20 and values 30'),
				mappings,
				'values 10 and values 20 and values 30',
				shape,
			),
		).toEqual([
			{
				name: 'readings',
				value: [10, 20, 30],
				provenance: { category: 'extracted', detail: 'collect' },
				confidence: 0.9,
			},
		])
		expect(assignEntities(scanNumbers('value 42'), mappings, 'value 42', shape)).toEqual([
			{
				name: 'readings',
				value: [42],
				provenance: { category: 'extracted', detail: 'collect' },
				confidence: 0.9,
			},
		])
	})

	it('refuses a link followed by a number word on a single scalar mapping', () => {
		const mappings = [{ entity: 'age', aliases: [], field: 'age' }]
		const shape = objectShape({ age: numberShape() })
		expect(assignEntities(scanNumbers('one 1 two 2'), mappings, 'one 1 two 2', shape)).toEqual([])
		expect(
			assignEntities(scanNumbers('age 25 and one 1'), mappings, 'age 25 and one 1', shape),
		).toEqual([])
	})

	it('lands a single number on an array field among many mappings as an array of one', () => {
		const mappings = [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'scores', aliases: [], field: 'scores' },
		]
		const shape = objectShape({ age: numberShape(), scores: arrayShape(numberShape()) })
		const entities = assignEntities(
			scanNumbers('age 25, scores 7'),
			mappings,
			'age 25, scores 7',
			shape,
		)
		expect(entities.find((entity) => entity.name === 'scores')?.value).toEqual([7])
		expect(entities.find((entity) => entity.name === 'age')?.value).toBe(25)
	})

	it('contests both adjacent numbers on a tied anchor', () => {
		const text = 'loan: amount 50000 income 120000 years'
		const mappings = [
			{ entity: 'amount', aliases: [], field: 'amount' },
			{ entity: 'income', aliases: [], field: 'income' },
			{ entity: 'years', aliases: [], field: 'years' },
		]
		expect(assignEntities(scanNumbers(text), mappings, text, OPEN_SHAPE)).toEqual([])
	})

	it('claims a multi-word alias only as an exact token sequence', () => {
		const mapping = [{ entity: 'copies', aliases: ['print run'], field: 'copies' }]
		expect(
			assignEntities(scanNumbers('print run 5000'), mapping, 'print run 5000', OPEN_SHAPE).map(
				(entity) => entity.value,
			),
		).toEqual([5000])
		expect(assignEntities(scanNumbers('run 5000'), mapping, 'run 5000', OPEN_SHAPE)).toEqual([])
		expect(assignEntities(scanNumbers('print 5000'), mapping, 'print 5000', OPEN_SHAPE)).toEqual([])
		expect(
			assignEntities(scanNumbers('run print 5000'), mapping, 'run print 5000', OPEN_SHAPE),
		).toEqual([])
		expect(
			assignEntities(scanNumbers('print runs 5000'), mapping, 'print runs 5000', OPEN_SHAPE),
		).toEqual([])
	})

	it('keeps the later overlapping anchor and the existing token boundaries', () => {
		const text = '7 interest rate 5'
		expect(
			assignEntities(
				scanNumbers(text),
				[{ entity: 'charge', aliases: ['rate', 'interest rate'], field: 'charge' }],
				text,
				OPEN_SHAPE,
			).map((entity) => entity.value),
		).toEqual([5])
		expect(
			assignEntities(
				scanNumbers('5 rate.'),
				[{ entity: 'rate', aliases: [], field: 'rate' }],
				'5 rate.',
				OPEN_SHAPE,
			).map((entity) => entity.value),
		).toEqual([5])
	})

	it('claims both rate and score across the and link', () => {
		const mappings = [
			{ entity: 'rate', aliases: ['value'], field: 'rate' },
			{ entity: 'score', aliases: ['credit score'], field: 'score' },
		]
		const entities = assignEntities(
			scanNumbers('the rate is 0.85 and the score is 720'),
			mappings,
			'the rate is 0.85 and the score is 720',
			OPEN_SHAPE,
		)
		const rate = entities.find((entity) => entity.name === 'rate')
		expect(rate?.value).toBe(0.85)
		expect(entities.find((entity) => entity.name === 'score')?.value).toBe(720)
	})

	it('assigns "score 85 near \'score\'" to the score field per the corpus pin', () => {
		const mappings = [{ entity: 'score', aliases: ['credit score'], field: 'score' }]
		const entities = assignEntities(
			scanNumbers('the score is 85'),
			mappings,
			'the score is 85',
			OPEN_SHAPE,
		)
		expect(entities).toEqual([
			{
				name: 'score',
				value: 85,
				provenance: { category: 'extracted', detail: 'keyword' },
				confidence: 1,
				span: { start: 13, end: 15 },
			},
		])
	})

	it('assigns "age…is 25" / "income was $50,000" across two mappings by keyword proximity', () => {
		const mappings = [
			{ entity: 'age', aliases: ['years old'], field: 'age' },
			{ entity: 'income', aliases: [], field: 'income' },
		]
		const entities = assignEntities(
			scanNumbers('age is 25, income was $50,000'),
			mappings,
			'age is 25, income was $50,000',
			OPEN_SHAPE,
		)
		expect(entities.find((entity) => entity.name === 'age')?.value).toBe(25)
		expect(entities.find((entity) => entity.name === 'income')).toBeUndefined()
	})

	it('refuses the number beside a literal metacharacter anchor via unbound then', () => {
		const mappings = [
			{ entity: 'net.pay', aliases: [], field: 'pay' },
			{ entity: 'other', aliases: [], field: 'other' },
		]
		const entities = assignEntities(
			scanNumbers('net.pay 100 then netxpay 200 other 5'),
			mappings,
			'net.pay 100 then netxpay 200 other 5',
			OPEN_SHAPE,
		)
		expect(entities.find((entity) => entity.name === 'net.pay')).toBeUndefined()
		expect(entities).toEqual([])
	})

	it('fills no field without an anchor because position is a guess', () => {
		const mappings = [
			{ entity: 'width', aliases: [], field: 'width' },
			{ entity: 'height', aliases: [], field: 'height' },
		]
		expect(
			assignEntities(scanNumbers('dimensions 4 8'), mappings, 'dimensions 4 8', OPEN_SHAPE),
		).toEqual([])
	})

	it('claims nothing across a clause or from a tie', () => {
		const mappings = [
			{ entity: 'rate', aliases: [], field: 'rate' },
			{ entity: 'term', aliases: [], field: 'term' },
		]
		expect(
			assignEntities(
				scanNumbers('the rate, then term 7'),
				mappings,
				'the rate, then term 7',
				OPEN_SHAPE,
			).map((entity) => entity.name),
		).toEqual(['term'])
		expect(assignEntities(scanNumbers('5 rate 7'), mappings, '5 rate 7', OPEN_SHAPE)).toEqual([])
		expect(
			assignEntities(scanNumbers('5  rate 7'), mappings, '5  rate 7', OPEN_SHAPE).map(
				(entity) => entity.value,
			),
		).toEqual([7])
	})

	it('refuses the nearest claim and the farther anchor on an unbound and link', () => {
		const mappings = [
			{ entity: 'rate', aliases: [], field: 'rate' },
			{ entity: 'term', aliases: [], field: 'term' },
		]
		const entities = assignEntities(
			scanNumbers('rate term 7 and more 900'),
			mappings,
			'rate term 7 and more 900',
			OPEN_SHAPE,
		)
		expect(entities).toEqual([])
	})

	it('assigns a number equally close to two anchors to neither', () => {
		const mappings = [
			{ entity: 'rate', aliases: [], field: 'rate' },
			{ entity: 'term', aliases: [], field: 'term' },
		]
		expect(assignEntities(scanNumbers('rate 7 term'), mappings, 'rate 7 term', OPEN_SHAPE)).toEqual(
			[],
		)
	})

	it('never claims the digits inside an anchor word', () => {
		const mappings = [{ entity: '401k', aliases: [], field: 'plan' }]
		expect(
			assignEntities(scanNumbers('401k balance'), mappings, '401k balance', OPEN_SHAPE),
		).toEqual([])
	})

	it('leaves a number unread by the extractor unshifted and unclaimed', () => {
		const mappings = [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'rate', aliases: [], field: 'rate' },
		]
		const huge = '9'.repeat(400)
		const entities = assignEntities(
			scanNumbers(`age ${huge}, rate 5`),
			mappings,
			`age ${huge}, rate 5`,
			OPEN_SHAPE,
		)
		expect(entities.map((entity) => [entity.name, entity.value])).toEqual([['rate', 5]])
		const injected = assignEntities(
			scanNumbers('age 25, rate 5').slice(0, 1),
			mappings,
			'age 25, rate 5',
			OPEN_SHAPE,
		)
		expect(injected.map((entity) => [entity.name, entity.value])).toEqual([['age', 25]])
	})

	it('keeps an anchor after a character whose length changes in lower case', () => {
		const mappings = [{ entity: 'age', aliases: [], field: 'age' }]
		const entities = assignEntities(
			scanNumbers('\u0130\u0130 age 30'),
			mappings,
			'\u0130\u0130 age 30',
			OPEN_SHAPE,
		)
		expect(entities[0]?.value).toBe(30)
	})

	it('claims no entity value via a fuzzy alias', () => {
		const mappings = [{ entity: 'amount', aliases: ['dollars'], field: 'amount' }]
		const secondMapping = [{ entity: 'other', aliases: ['euros'], field: 'other' }]
		const entities = assignEntities(
			scanNumbers('dollar 10, euro 20'),
			[...mappings, ...secondMapping],
			'dollar 10, euro 20',
			OPEN_SHAPE,
		)
		expect(entities).toEqual([])
	})

	it('fills only the mapping an anchor names, and leaves the other to ask', () => {
		const mappings = [
			{ entity: 'age', aliases: ['years old'], field: 'age' },
			{ entity: 'score', aliases: ['credit score'], field: 'score' },
		]
		const entities = assignEntities(
			scanNumbers('25 year old with score 720'),
			mappings,
			'25 year old with score 720',
			OPEN_SHAPE,
		)
		expect(entities.map((entity) => entity.name)).toEqual(['score'])
		expect(entities.map((entity) => entity.value)).toEqual([720])
	})

	it('is deterministic across repeated calls', () => {
		const mappings = [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'income', aliases: [], field: 'income' },
		]
		const text = 'age is 25, income was $50,000'
		expect(assignEntities(scanNumbers(text), mappings, text, OPEN_SHAPE)).toEqual(
			assignEntities(scanNumbers(text), mappings, text, OPEN_SHAPE),
		)
	})
})

describe('classifyIntent', () => {
	it.each(['I need a table.', 'a table...', 'a table. thanks'])(
		'names a domain by its word before a sentence end in %s',
		(text) => {
			expect(classifyIntent(text, {}, { booking: ['table'] }).domain).toBe('booking')
		},
	)
	it('keeps two domains tied when one word carries the period', () => {
		expect(
			classifyIntent('a table. a room', {}, { booking: ['table'], hotel: ['room'] }).domain,
		).toBeUndefined()
	})
	it('reads no domain from a period inside a word', () => {
		expect(classifyIntent('a table.ok', {}, { booking: ['table'] }).domain).toBeUndefined()
	})
	it.each(['st.', 'p.m.', 'u.s.', 'no.'])(
		'keeps a declared keyword holding its own period: %s',
		(word) => {
			expect(classifyIntent(word, {}, { literal: [word] }).domain).toBe('literal')
		},
	)
	it('ties a dotted and an undotted keyword on one dotted word, and chooses neither', () => {
		const domains = { literal: ['st.'], plain: ['st'] }
		expect(classifyIntent('St.', {}, domains).domain).toBeUndefined()
	})
	it('names an action by its word before a sentence end', () => {
		expect(classifyIntent('cancel.', { cancel: 'cancel' }, {}).action).toBe('cancel')
	})
	it('keeps a declared action holding its own period', () => {
		expect(classifyIntent('st.', { 'st.': 'street' }, {}).action).toBe('street')
	})
	it('keeps two actions tied when one word carries the period', () => {
		const actions = { book: 'book', cancel: 'cancel' }
		expect(classifyIntent('book table. cancel.', actions, { booking: ['table'] })).toEqual({
			domain: 'booking',
			confidence: 0.5,
		})
	})
	it('computes average when both fire, half when one fires, and 0 when neither fires', () => {
		const actions = { calculate: 'compute' }
		const domains = { rating: ['rate'] }
		expect(classifyIntent('calculate my rate', actions, domains)).toEqual({
			action: 'compute',
			domain: 'rating',
			confidence: 1,
		})
		expect(classifyIntent('calculate something', actions, {})).toEqual({
			action: 'compute',
			confidence: 0.5,
		})
		expect(classifyIntent('the rate please', {}, domains)).toEqual({
			domain: 'rating',
			confidence: 0.5,
		})
		expect(classifyIntent('hello there', {}, {})).toEqual({ confidence: 0 })
	})

	it('leaves an unmatched axis absent rather than an empty string', () => {
		const unclassified = classifyIntent('hello there', {}, {})
		expect(unclassified.action).toBeUndefined()
		expect(unclassified.domain).toBeUndefined()
		expect(Object.hasOwn(unclassified, 'action')).toBe(false)
		expect(Object.hasOwn(unclassified, 'domain')).toBe(false)
		const halfClassified = classifyIntent('calculate something', { calculate: 'compute' }, {})
		expect(halfClassified.action).toBe('compute')
		expect(Object.hasOwn(halfClassified, 'domain')).toBe(false)
	})

	it('never auto-classifies from a domain name absent from the caller vocabulary', () => {
		expect(classifyIntent('arithmetic please', {}, {})).toEqual({ confidence: 0 })
	})

	it('is deterministic across repeated calls', () => {
		const actions = { calculate: 'compute' }
		const domains = { rating: ['rate'] }
		const text = 'calculate my rate'
		expect(classifyIntent(text, actions, domains)).toEqual(classifyIntent(text, actions, domains))
	})
})

describe('canonicalize / canonicalizeNode / digestValue', () => {
	it('`canonicalize` ignores key order for records', () => {
		expect(canonicalize({ b: 1, a: 2 })).toBe(canonicalize({ a: 2, b: 1 }))
	})

	it('`canonicalize` starts the leaf from an empty ancestor path', () => {
		const subject = { b: 1, a: 2 }
		expect(canonicalize(subject)).toBe('{"a":2,"b":1}')
		expect(canonicalize(subject)).toBe(canonicalizeNode(subject, new Set()))
	})

	it('`canonicalizeNode` renders a node already on the ancestor path as the cycle marker', () => {
		const subject = { age: 25 }
		expect(canonicalizeNode(subject, new Set([subject]))).toBe('"[cycle]"')
		const items = [1, 2]
		expect(canonicalizeNode(items, new Set([items]))).toBe('"[cycle]"')
	})

	it('`canonicalizeNode` keeps a sibling repeat of one object out of the cycle branch', () => {
		const shared = { a: 1 }
		expect(canonicalizeNode({ left: shared, right: shared }, new Set())).toBe(
			'{"left":{"a":1},"right":{"a":1}}',
		)
	})

	it('`digestValue` returns identical digests independent of key order', () => {
		const a = digestValue({ subject: { age: 25, income: 50000 }, recipe: 't1' })
		const b = digestValue({ recipe: 't1', subject: { income: 50000, age: 25 } })
		expect(a).toBe(b)
		expect(digestValue({ x: 1 })).toBe(digestValue({ x: 1 }))
	})

	it('`digestValue` differs for structurally different values', () => {
		expect(digestValue({ x: 1 })).not.toBe(digestValue({ x: 2 }))
	})

	it('`canonicalize` terminates on a self-referential record and renders the cycle marker', () => {
		const subject: Record<string, unknown> = { age: 25 }
		subject.self = subject
		expect(() => canonicalize(subject)).not.toThrow()
		expect(canonicalize(subject)).toContain('[cycle]')
	})

	it('`digestValue` terminates on a self-referential record and yields a stable digest', () => {
		const subject: Record<string, unknown> = { age: 25 }
		subject.self = subject
		const digest = new InterpretFixtureValue('')
		expect(() => {
			digest.value = digestValue(subject)
		}).not.toThrow()
		expect(digestValue(subject)).toBe(digest.value)
	})

	it('`subjectManager.add` terminates on a self-referential subject and stores a stable hash', () => {
		const subject: Record<string, unknown> = { age: 25 }
		subject.self = subject
		const manager = new SubjectManager()
		const record = new InterpretFixtureValue<ReturnType<typeof manager.add> | undefined>(undefined)
		expect(() => {
			record.value = manager.add(subject)
		}).not.toThrow()
		expect(record.value?.hash).toBe(digestValue(subject))
	})
})

describe('setField', () => {
	it('refuses an unsafe segment at a NESTED position and pollutes no prototype', () => {
		const first = setField({}, ['a', '__proto__'], { polluted: true })
		expect(first).toEqual({})
		expect(Reflect.get({}, 'polluted')).toBeUndefined()
		expect(Object.getOwnPropertyDescriptor(Object.prototype, 'polluted')).toBeUndefined()

		const second = setField({}, ['a', 'constructor', 'b'], true)
		expect(second).toEqual({})
		expect(Reflect.get({}, 'polluted')).toBeUndefined()
		expect(Object.getOwnPropertyDescriptor(Object.prototype, 'polluted')).toBeUndefined()
	})

	it('refuses each of __proto__, prototype, and constructor at the leading and the final segment', () => {
		const input = { a: 1 }
		for (const segment of ['__proto__', 'prototype', 'constructor']) {
			expect(setField(input, [segment, 'b'], 2)).toBe(input)
			expect(setField(input, ['a', segment], 2)).toBe(input)
			expect(setField(input, segment, 2)).toBe(input)
		}
		expect(input).toEqual({ a: 1 })
	})

	it('copies nested records on write while leaving input untouched and outputs reference-distinct', () => {
		const nested = { x: 1 }
		const input = { a: nested }
		const output = setField(input, ['a', 'y'], 2)

		expect(input).toEqual({ a: { x: 1 } })
		expect(input.a).toBe(nested)
		expect(output).not.toBe(input)
		expect(Reflect.get(output, 'a')).not.toBe(nested)
		expect(output).toEqual({ a: { x: 1, y: 2 } })
	})

	it('replaces a scalar or array at an intermediate segment with a fresh record', () => {
		expect(setField({ a: 5 }, ['a', 'b'], 1)).toEqual({ a: { b: 1 } })
		expect(setField({ a: [1, 2, 3] }, ['a', 'b'], 1)).toEqual({ a: { b: 1 } })
	})

	it('returns the input unchanged on an empty path', () => {
		const input = { a: 1 }
		expect(setField(input, [], 2)).toBe(input)
	})

	it('treats a plain string field identically to its single-element array form', () => {
		expect(setField({ age: 25 }, 'age', 30)).toEqual(setField({ age: 25 }, ['age'], 30))
		expect(setField({}, 'address', { city: 'Reno' })).toEqual(
			setField({}, ['address'], { city: 'Reno' }),
		)
	})
})

describe('scoreRecipe / matchRecipe', () => {
	it('scores domain + action match as their mean', () => {
		const recipe = buildInterpretRecipe()
		expect(scoreRecipe({ action: 'calculate', domain: 'arithmetic', confidence: 1 }, recipe)).toBe(
			1,
		)
		expect(scoreRecipe({ action: 'nope', domain: 'arithmetic', confidence: 1 }, recipe)).toBe(0.5)
		expect(scoreRecipe({ action: 'nope', domain: 'other', confidence: 1 }, recipe)).toBe(0)
	})

	it('scores an absent axis as no match on that half', () => {
		const recipe = buildInterpretRecipe()
		expect(scoreRecipe({ domain: 'arithmetic', confidence: 0.5 }, recipe)).toBe(0.5)
		expect(scoreRecipe({ action: 'calculate', confidence: 0.5 }, recipe)).toBe(0.5)
		expect(scoreRecipe({ confidence: 0 }, recipe)).toBe(0)
	})

	it('`matchRecipe` returns undefined on an empty registry without falling back', () => {
		expect(matchRecipe({ confidence: 0 }, [], 0.3)).toBeUndefined()
	})

	it('`matchRecipe` refuses an unclassified intent against a real recipe', () => {
		expect(matchRecipe({ confidence: 0 }, [buildInterpretRecipe()], 0.3)).toBeUndefined()
	})

	it('`matchRecipe` returns undefined when the best score is below floor', () => {
		const recipe = buildInterpretRecipe()
		expect(
			matchRecipe({ action: 'nope', domain: 'nope', confidence: 1 }, [recipe], 0.3),
		).toBeUndefined()
	})

	it('`matchRecipe` returns the best-scoring recipe at or above floor', () => {
		const recipe = buildInterpretRecipe()
		expect(
			matchRecipe({ action: 'calculate', domain: 'arithmetic', confidence: 1 }, [recipe], 0.3),
		).toBe(recipe)
	})
})

describe('variablesOf', () => {
	it('collects variable names in first-occurrence order, deduplicated', () => {
		const tree = createOperation(
			'add',
			createVariable('x'),
			createOperation('multiply', createVariable('y'), createVariable('x')),
		)
		expect(variablesOf(tree)).toEqual(['x', 'y'])
	})

	it('returns empty for a tree with no variables', () => {
		expect(variablesOf(createConstant(1))).toEqual([])
	})
})

describe('resolveExpression', () => {
	it('resolves a simple division (deductible/12)', () => {
		expect(
			resolveExpression(
				createOperation('divide', createVariable('deductible'), createConstant(12)),
				{
					deductible: 6000,
				},
			),
		).toBeCloseTo(500, 10)
	})

	it('turns divide-by-zero into undefined rather than NaN on the subject', () => {
		expect(
			resolveExpression(createOperation('divide', createConstant(1), createConstant(0)), {}),
		).toBeUndefined()
	})

	it('treats an unresolved input variable as a gap', () => {
		expect(resolveExpression(createVariable('missing'), {})).toBeUndefined()
		expect(
			resolveExpression(createOperation('add', createVariable('missing'), createConstant(1)), {}),
		).toBeUndefined()
	})

	it('ignores the absent right operand on unary operations round, ceil, floor, and abs', () => {
		expect(resolveExpression(createOperation('floor', createConstant(2.7)), {})).toBe(2)
		expect(resolveExpression(createOperation('abs', createConstant(-4)), {})).toBe(4)
	})

	it('is deterministic across repeated calls', () => {
		const tree = createOperation('divide', createVariable('deductible'), createConstant(12))
		expect(resolveExpression(tree, { deductible: 6000 })).toBe(
			resolveExpression(tree, { deductible: 6000 }),
		)
	})

	describe('eXTREME_NUMBERS through a computed expression', () => {
		it('returns every extreme value unchanged when adding 0', () => {
			for (const value of EXTREME_NUMBERS) {
				const tree = createOperation('add', createVariable('x'), createConstant(0))
				// `-0 + 0` is `+0` by IEEE-754 addition (not `Object.is`-equal to `-0`), so this
				// probes numeric EQUALITY, not bitwise identity — the one EXTREME_NUMBERS entry
				// that legitimately changes representation under `+0` addition.
				expect(resolveExpression(tree, { x: value })).toBe(value === 0 ? 0 : value)
			}
		})

		it('turns an overflowing multiply into a gap instead of Infinity', () => {
			const tree = createOperation(
				'multiply',
				createConstant(Number.MAX_VALUE),
				createConstant(Number.MAX_VALUE),
			)
			expect(resolveExpression(tree, {})).toBeUndefined()
		})

		it('keeps finite results when dividing the smallest extreme value by a huge constant', () => {
			const tree = createOperation(
				'divide',
				createConstant(Number.MIN_VALUE),
				createConstant(Number.MAX_VALUE),
			)
			const result = resolveExpression(tree, {})
			expect(result).toBeDefined()
			expect(Number.isFinite(result)).toBe(true)
		})

		it('preserves EPSILON across an add and subtract round trip through the tree', () => {
			const tree = createOperation(
				'subtract',
				createOperation('add', createVariable('base'), createConstant(Number.EPSILON)),
				createConstant(Number.EPSILON),
			)
			expect(resolveExpression(tree, { base: 1 })).toBeCloseTo(1, 15)
		})
	})

	describe('absent-operand parity with the engine (SymbolicReasoner)', () => {
		it('returns a gap for add with absent right in `resolveExpression` and refuses in engine', () => {
			const node = createOperation('add', createVariable('x'))
			const definition = createSymbolicDefinition(
				'd',
				'D',
				[createEquation('e1', createConstant(0), node, 'result')],
				{ variables: { x: 5 } },
			)
			expect(resolveExpression(node, { x: 5 })).toBeUndefined()
			expect(createSymbolicReasoner().reason({}, definition).success).toBe(false)
		})

		it('returns a gap for multiply with absent right rather than an identity', () => {
			const node = createOperation('multiply', createVariable('x'))
			expect(resolveExpression(node, { x: 5 })).toBeUndefined()
		})

		it('returns a gap for divide with absent right here and in the engine', () => {
			const node = createOperation('divide', createVariable('x'))
			const viaHelper = resolveExpression(node, { x: 5 })
			const definition = createSymbolicDefinition(
				'd',
				'D',
				[createEquation('e1', createConstant(0), node, 'result')],
				{
					variables: { x: 5 },
				},
			)
			const result = createSymbolicReasoner().reason({}, definition)
			expect(viaHelper).toBeUndefined()
			expect(result.success).toBe(false)
		})
	})
})

describe('renderSubject', () => {
	it('renders a subject with sorted fields, through a narrator', () => {
		const narrator = createNarrator()
		expect(renderSubject({ income: 50000, age: 25 }, narrator)).toBe('with age: 25, income: 50000')
		expect(renderSubject({}, narrator)).toBe('with no fields')
	})

	it('renders each field by its label and in its unit', () => {
		const narrator = createNarrator({
			glossary: { labels: { income: 'Annual income' }, units: { income: 'money' } },
			formatters: { money: (value) => `$${String(value)}` },
		})
		expect(renderSubject({ income: 50000 }, narrator)).toBe('with Annual income: $50000')
	})

	it('joins a list, keeps a string, omits an absent field, and stays on one line', () => {
		const narrator = createNarrator()
		expect(
			renderSubject({ tags: ['a', 'b'], name: 'Ada\nLovelace', gone: undefined }, narrator),
		).toBe('with name: Ada Lovelace, tags: a and b')
		expect(renderSubject({ gone: undefined }, narrator)).toBe('with no fields')
	})
})

describe('the words', () => {
	it('`findWord` reads an own key alone', () => {
		expect(findWord({ cost: 'Cost' }, 'cost')).toBe('Cost')
		expect(findWord({ cost: 'Cost' }, 'toString')).toBeUndefined()
		expect(findWord(undefined, 'cost')).toBeUndefined()
	})

	it('`scanWord` finds what is no word', () => {
		expect(scanWord('w', 'Cost')).toEqual([])
		expect(scanWord('w', 5)).toEqual(['w is not text'])
		expect(scanWord('w', undefined)).toEqual(['w is not text'])
		expect(scanWord('w', ' \t')).toEqual(['w is empty'])
		for (const text of ['a\nb', 'a\rb', 'a\vb', 'a\fb', 'a\u{85}b', 'a\u{2028}b', 'a\u{2029}b']) {
			expect(scanWord('w', text)).toEqual(['w holds a line break'])
		}
	})

	it('`scanWords` finds a table that is none, an unknown key, and a malformed word', () => {
		expect(scanWords(['rules'], { met: 'holds' }, ['met'])).toEqual([])
		expect(scanWords(['labels'], { anything: 'at all' })).toEqual([])
		expect(scanWords(['phrases', 'a b'], null)).toEqual(['phrases."a b" is not a table of words'])
		expect(scanWords(['rules'], { meet: 'holds', met: '' }, ['met', 'unmet'])).toEqual([
			'rules.meet is not one of met, unmet',
			'rules.met is empty',
		])
	})

	it('`scanFrame` finds each slot a frame does not offer, spaced, dotted, and unsafe ones too', () => {
		expect(scanFrame('rule.settled', '{{ name }} {{verdict}} \\{{raw}}')).toEqual([])
		expect(scanFrame('subject.empty', 'nothing')).toEqual([])
		expect(scanFrame('subject.empty', '{{name}}')).toEqual([
			'frames."subject.empty" names the slot "name", and it offers none',
		])
		expect(scanFrame('result.refused', '{{name.first}} {{__proto__}}')).toEqual([
			'frames."result.refused" names the slot "name.first", and it offers name',
			'frames."result.refused" names the slot "__proto__", and it offers name',
		])
	})

	it('`scanLexicon` admits any one word of any table, and the complete shipped lexicon', () => {
		expect(scanLexicon({})).toEqual([])
		expect(scanLexicon(DEFAULT_LEXICON)).toEqual([])
		expect(scanLexicon({ comparisons: { from: { fails: 'is below' } } })).toEqual([])
		expect(scanLexicon({ limits: { list: 0 } })).toEqual([])
	})

	it.each<readonly [unknown, string]>([
		[{ comparisons: 5 }, 'comparisons is not a table of words'],
		[
			{ comparisons: { over: { holds: 'x' } } },
			'comparisons.over is not one of equals, not, above, below, from, to, any, none, between, outside',
		],
		[{ comparisons: { from: { hold: 'x' } } }, 'comparisons.from.hold is not one of holds, fails'],
		[{ comparisons: { from: { holds: '' } } }, 'comparisons.from.holds is empty'],
		[{ checks: { read: 'x' } }, 'checks.read is not one of met, unmet, unread'],
		[{ rules: { met: 5 } }, 'rules.met is not text'],
		[{ verdicts: { won: 'x' } }, 'verdicts.won is not one of met, unmet, unread'],
		[{ joins: { first: 'x' } }, 'joins.first is not one of reasons, last, steps, terms'],
		[{ joins: { last: ' ' } }, 'joins.last is empty'],
		[
			{ aggregations: { mode: 'x' } },
			'aggregations.mode is not one of sum, product, average, minimum, maximum',
		],
		[
			{ faults: { late: 'x' } },
			'faults.late is not one of type, missing, constraint, variant, oneOf, extra, hidden',
		],
		[{ values: { yes: 'x' } }, 'values.yes is not one of true, false, null'],
		[{ frames: { 'rule.settled': '' } }, 'frames."rule.settled" is empty'],
		[
			{ frames: { 'rule.settled': '{{label}}' } },
			'frames."rule.settled" names the slot "label", and it offers name, verdict',
		],
		[{ limits: 3 }, 'limits is not a table of limits'],
		[{ limits: { rows: 3 } }, 'limits.rows is not one of list, reasons'],
		[{ limits: { reasons: 0 } }, 'limits.reasons is not a whole number from 1'],
		[{ limits: { list: -1 } }, 'limits.list is not a whole number from 0'],
		[{ limits: { list: 1.5 } }, 'limits.list is not a whole number from 0'],
		[{ missing: 'a\nb' }, 'missing holds a line break'],
		[
			{ labels: { cost: 'Cost' } },
			'labels is not one of comparisons, checks, rules, breaches, verdicts, aggregations, faults, expected, received, constraints, lengths, operations, transforms, refusals, neighbors, unreadables, causes, eligibilities, effects, statuses, dispositions, lifecycles, origins, checkpoints, values, joins, prose, agreements, counts, links, cues, frames, limits, missing',
		],
		[{ expected: { text: 'x' } }, `expected.text is not one of ${FAULT_KINDS.join(', ')}`],
		[{ received: { text: 'x' } }, 'received.text is not one of array, object, instance, function'],
		[{ received: { array: '' } }, 'received.array is empty'],
		[
			{ constraints: { least: 'x' } },
			`constraints.least is not one of ${FAULT_CONSTRAINTS.join(', ')}`,
		],
		[{ lengths: { over: 'x' } }, 'lengths.over is not one of min, max'],
		[{ lengths: { min: '{{size}}' } }, 'lengths.min names the slot "size", and it offers limit'],
		[
			{ constraints: { max: 'up to {{bound}}' } },
			'constraints.max names the slot "bound", and it offers limit',
		],
		[
			{ operations: { add: '{{left}} and {{operand}}' } },
			'operations.add names the slot "operand", and it offers left, right',
		],
		[
			{ operations: { modulo: '{{left}}' } },
			`operations.modulo is not one of ${MATH_OPERATIONS.join(', ')}`,
		],
		[
			{ transforms: { add: 'plus {{right}}' } },
			'transforms.add names the slot "right", and it offers operand',
		],
		[
			{ refusals: { unanchored: '{{value}}' } },
			'refusals.unanchored names the slot "value", and it offers text',
		],
		[{ refusals: [] }, 'refusals is not a table of words'],
		[{ operations: { add: ' ' } }, 'operations.add is empty'],
		[{ unreadables: { range: 'a\nb' } }, 'unreadables.range holds a line break'],
		[
			{ eligibilities: { maybe: 'x' } },
			'eligibilities.maybe is not one of eligible, ineligible, referral',
		],
		[
			{ effects: { bonus: 'x' } },
			'effects.bonus is not one of restriction, referral, condition, notice, limit',
		],
		[
			{ statuses: { open: 'x' } },
			'statuses.open is not one of ineligible, referral, incomplete, conditional, unrated, eligible',
		],
		[
			{ dispositions: { held: 'x' } },
			'dispositions.held is not one of approved, denied, submitted',
		],
		[
			{ lifecycles: { paused: 'x' } },
			'lifecycles.paused is not one of pending, running, completed, failed, skipped, stopped',
		],
		[{ origins: { crash: 'x' } }, 'origins.crash is not one of handler, timeout, recovery'],
		[
			{ checkpoints: { resume: 'x' } },
			'checkpoints.resume is not one of initial, attempt, settlement, change, final',
		],
		[{ lifecycles: { stopped: ' ' } }, 'lifecycles.stopped is empty'],
	])('`scanLexicon` refuses %j', (input, finding) => {
		expect(scanLexicon(input)).toEqual([finding])
	})

	it('answers whatever the input holds across `scanLexicon` and `scanGlossary`', () => {
		for (const value of [undefined, null, 5, 'words', [], ...createHostileValues()]) {
			const read = [scanLexicon(value), scanGlossary(value)]
			expect(read.flat().every((finding) => finding.length > 0)).toBe(true)
			expect(read[1]).not.toEqual([])
		}
		expect(scanLexicon({ missing: 5n })).toHaveLength(1)
		expect(scanGlossary({ labels: {}, units: undefined })).toHaveLength(1)
	})

	it('`scanGlossary` admits every table, and a unit with no format', () => {
		expect(
			scanGlossary({
				labels: { cost: 'Cost' },
				units: { cost: 'acre' },
				values: { score: 'count' },
				formats: { money: { style: 'currency', currency: 'USD' } },
				predicates: { parent: '{{ 1 }} is a parent of {{2}}', sum: 'adds {{terms}} at {{10}}' },
				scopes: { contents: 'Contents' },
				phrases: { status: { active: 'under way' } },
				templates: { greeting: 'Hello {{anyone}}' },
			}),
		).toEqual([])
	})

	it.each<readonly [unknown, string]>([
		[{}, 'labels is missing'],
		[{ labels: [] }, 'labels is not a table of words'],
		[{ labels: { cost: ' ' } }, 'labels.cost is empty'],
		[{ labels: {}, units: { cost: 5 } }, 'units.cost is not text'],
		[{ labels: {}, values: { cost: '' } }, 'values.cost is empty'],
		[{ labels: {}, formats: 5 }, 'formats is not a table of formats'],
		[
			{ labels: {}, formats: { money: 'USD' } },
			'formats.money is not a number format the host reads',
		],
		[
			{ labels: {}, formats: { money: { style: 'cash' } } },
			'formats.money is not a number format the host reads',
		],
		[{ labels: {}, phrases: 5 }, 'phrases is not a table of phrase tables'],
		[{ labels: {}, phrases: { status: 5 } }, 'phrases.status is not a table of words'],
		[{ labels: {}, phrases: { rules: {} } }, 'phrases.rules is a table of the lexicon'],
		[{ labels: {}, phrases: { missing: {} } }, 'phrases.missing is a table of the lexicon'],
		[{ labels: {}, templates: { greeting: '' } }, 'templates.greeting is empty'],
		[
			{ labels: {}, templates: { 'prompt.base': 'x' } },
			'templates."prompt.base" is a frame of the lexicon',
		],
		[
			{ labels: {}, words: {} },
			'words is not one of labels, shorts, leads, agreements, heads, questions, guides, senses, cues, units, values, formats, predicates, scopes, phrases, templates',
		],
		[{ labels: {}, predicates: 5 }, 'predicates is not a table of words'],
		[{ labels: {}, predicates: { parent: ' ' } }, 'predicates.parent is empty'],
		[{ labels: {}, predicates: { parent: 5 } }, 'predicates.parent is not text'],
		[
			{ labels: {}, predicates: { parent: '{{child}}' } },
			'predicates.parent names the slot "child", and it offers positions from 1, and terms',
		],
		[{ labels: {}, scopes: [] }, 'scopes is not a table of words'],
		[{ labels: {}, scopes: { contents: 'a\nb' } }, 'scopes.contents holds a line break'],
	])('`scanGlossary` refuses %j', (input, finding) => {
		expect(scanGlossary(input)).toEqual([finding])
	})

	it('`mergeLexicon` overrides one word and keeps every other, in a frozen copy', () => {
		const input = {
			comparisons: { from: { fails: 'is below' } },
			rules: { met: 'fires' },
			joins: { last: ' plus ' },
			limits: { list: 2 },
			missing: 'is unknown',
		}
		const merged = mergeLexicon(DEFAULT_LEXICON, input)
		expect(merged).toEqual({
			...DEFAULT_LEXICON,
			comparisons: {
				...DEFAULT_LEXICON.comparisons,
				from: { holds: 'is at least', fails: 'is below' },
			},
			rules: { met: 'fires', unmet: 'does not apply', unread: 'cannot be decided' },
			joins: { reasons: '; ', last: ' plus ', steps: ', then ', terms: ', ' },
			limits: { list: 2, reasons: 4 },
			missing: 'is unknown',
		})
		input.rules.met = 'changed'
		expect(merged.rules.met).toBe('fires')
		expect(Object.isFrozen(merged) && Object.isFrozen(merged.comparisons.from)).toBe(true)
	})

	it('`mergeLexicon` overrides one word of each table alone', () => {
		const input = {
			expected: { number: 'a figure' },
			received: { instance: 'a thing' },
			constraints: { min: 'no less than {{limit}}' },
			lengths: { max: 'at most {{limit}} parts' },
			operations: { add: '{{left}} plus {{right}}' },
			transforms: { abs: 'made positive' },
			refusals: { unanchored: '{{text}} stands alone' },
			unreadables: { range: 'it is one of two' },
			causes: { depth: 'ran out of passes' },
			eligibilities: { referral: 'under review' },
			effects: { limit: 'Cap' },
			statuses: { unrated: 'no price' },
			dispositions: { submitted: 'sent on' },
			lifecycles: { stopped: 'halted' },
			origins: { recovery: 'it was lost in a restart' },
			checkpoints: { final: 'last' },
			joins: { steps: ' and then ' },
		}
		const merged = mergeLexicon(DEFAULT_LEXICON, input)
		const tables = [
			'expected',
			'received',
			'constraints',
			'lengths',
			'operations',
			'transforms',
			'refusals',
			'unreadables',
			'causes',
			'eligibilities',
			'effects',
			'statuses',
			'dispositions',
			'lifecycles',
			'origins',
			'checkpoints',
			'joins',
		] as const
		expect(Object.keys(input)).toEqual(tables)
		for (const table of tables) {
			expect(merged[table]).toEqual({ ...DEFAULT_LEXICON[table], ...input[table] })
			expect(Object.isFrozen(merged[table])).toBe(true)
			const changed = Object.entries(merged[table]).filter(
				([key, word]) => new Map(Object.entries(DEFAULT_LEXICON[table])).get(key) !== word,
			)
			expect(changed).toEqual(Object.entries(input[table]))
		}
		expect(scanLexicon(input)).toEqual([])
	})

	it('`scanGlossary` refuses a phrase table under any name the lexicon owns', () => {
		for (const name of Object.keys(DEFAULT_LEXICON)) {
			expect(scanGlossary({ labels: {}, phrases: { [name]: { a: 'b' } } })).toEqual([
				`phrases.${name} is a table of the lexicon`,
			])
		}
	})

	it('`scanSlots` finds each slot a template is not offered', () => {
		expect(scanSlots('a', 'plain', [])).toEqual([])
		expect(scanSlots('a', '{{ x }} {{y}} {{z}}', ['x'])).toEqual([
			'a names the slot "y", and it offers x',
			'a names the slot "z", and it offers x',
		])
		expect(scanSlots('a', '{{x}}', [])).toEqual(['a names the slot "x", and it offers none'])
	})

	it('`collectSlots` reads each slot in order', () => {
		expect(collectSlots('plain { {x} }')).toEqual([])
		expect(collectSlots('{{ b }}{{a}} and {{b}}')).toEqual(['b', 'a', 'b'])
	})

	it('`scanPredicate` admits a position from 1 and terms, and finds every other slot', () => {
		expect(scanPredicate('parent', 'plain')).toEqual([])
		expect(scanPredicate('parent', '{{1}}{{2}}{{10}}{{terms}}')).toEqual([])
		expect(scanPredicate('a.b', '{{0}}{{01}}{{-1}}{{1.5}}{{1a}}{{term}}')).toEqual(
			['0', '01', '-1', '1.5', '1a', 'term'].map(
				(slot) =>
					`predicates."a.b" names the slot "${slot}", and it offers positions from 1, and terms`,
			),
		)
	})

	it('`resolveGlossary` owns its predicates and scopes', () => {
		const input = {
			labels: {},
			predicates: { parent: '{{1}} is a parent of {{2}}' },
			scopes: { contents: 'Contents' },
		}
		const glossary = resolveGlossary(input)
		input.predicates.parent = 'changed'
		input.scopes.contents = 'changed'
		expect(glossary.predicates).toEqual({ parent: '{{1}} is a parent of {{2}}' })
		expect(glossary.scopes).toEqual({ contents: 'Contents' })
	})

	it('words each added frame and the range a band is taken from', () => {
		expect(
			[
				'fact.stated',
				'fact.confidence',
				'result.facts',
				'worksheet.base',
				'value.any',
				'result.outcome',
				'result.decided',
				'result.disposition',
				'finding.effect',
				'finding.scope',
				'worksheet.fallback',
				'worksheet.changes',
				'worksheet.required',
				'worksheet.strict',
				'worksheet.precision',
				'source.range',
				'source.entry',
				'source.band',
				'equation.form',
				'equation.group',
				'deduction.rule',
				'deduction.confidence',
				'proof.step',
				'cause.run',
				'cause.part',
				'cause.entry',
				'cause.path',
				'cause.value',
				'cause.depth',
				'source.read',
			].map((id) => (isFrameName(id) ? DEFAULT_LEXICON.frames[id] : undefined)),
		).toEqual([
			'{{predicate}}({{terms}})',
			'{{fact}} (confidence {{confidence}})',
			'Facts derived: {{count}} ({{facts}})',
			'base: {{value}}, added to the rest',
			'any value',
			'{{name}}: {{outcome}}',
			'{{name}}: {{outcome}}, because {{reasons}}',
			'Decision: {{disposition}}',
			'{{effect}}: {{finding}}',
			'{{scope}}: {{outcome}}',
			'fallback: {{value}}',
			'changes: {{changes}}',
			'must apply',
			'applies only when all of its values apply',
			'decimal places: {{places}}',
			'set by the first range {{label}} falls in',
			'{{key}}: {{value}}',
			'{{range}}: {{value}}',
			'{{left}} = {{right}}',
			'({{expression}})',
			'{{conclusion}}, when {{premises}}',
			'confidence: {{confidence}}',
			'{{fact}}, through {{name}}',
			'the run {{cause}}',
			'{{part}} {{cause}}',
			'entry {{entry}}',
			'{{path}}: {{refusal}}',
			'{{label}}: {{actual}}',
			'passes allowed: {{depth}}',
			'{{source}}: {{fact}}',
		])
	})

	// T11. Each list is the one its package exports, but for the fault reasons.
	it('words every member of every closed vocabulary in one non-blank line', () => {
		const tables: ReadonlyArray<readonly [string, object, readonly string[]]> = [
			['comparisons', DEFAULT_LEXICON.comparisons, COMPARISONS],
			['checks', DEFAULT_LEXICON.checks, CHECK_STATES],
			['breaches', DEFAULT_LEXICON.breaches, CHECK_STATES],
			['rules', DEFAULT_LEXICON.rules, CHECK_STATES],
			['verdicts', DEFAULT_LEXICON.verdicts, CHECK_STATES],
			['aggregations', DEFAULT_LEXICON.aggregations, AGGREGATIONS],
			['operations', DEFAULT_LEXICON.operations, MATH_OPERATIONS],
			['transforms', DEFAULT_LEXICON.transforms, MATH_OPERATIONS],
			['expected', DEFAULT_LEXICON.expected, FAULT_KINDS],
			// `preview` of `@orkestrel/contract`, over a value of each kind it names by a word of its own.
			[
				'received',
				DEFAULT_LEXICON.received,
				[[], {}, new Map(), Math.max].map((value) => preview(value)),
			],
			['constraints', DEFAULT_LEXICON.constraints, FAULT_CONSTRAINTS],
			['lengths', DEFAULT_LEXICON.lengths, ['min', 'max']],
			// `AuditFault['reason']` of `@orkestrel/contract`, which exports no list of it.
			[
				'faults',
				DEFAULT_LEXICON.faults,
				['type', 'missing', 'constraint', 'variant', 'oneOf', 'extra', 'hidden'],
			],
			['refusals', DEFAULT_LEXICON.refusals, NUMBER_REFUSAL_REASONS],
			['neighbors', DEFAULT_LEXICON.neighbors, ['before', 'after']],
			['causes', DEFAULT_LEXICON.causes, REASON_REFUSAL_CAUSES],
			['unreadables', DEFAULT_LEXICON.unreadables, NUMBER_UNREADABLE_REASONS],
			['prose', DEFAULT_LEXICON.prose, PROSE_KEYS],
			['agreements', DEFAULT_LEXICON.agreements, AGREEMENT_KEYS],
			['counts', DEFAULT_LEXICON.counts, COUNT_KEYS],
			['links', DEFAULT_LEXICON.links, LINK_KEYS],
			['cues', DEFAULT_LEXICON.cues, [...CHECK_STATES, ...DISPOSITIONS]],
			['frames', DEFAULT_LEXICON.frames, Object.keys(FRAME_SLOTS)],
			['eligibilities', DEFAULT_LEXICON.eligibilities, ELIGIBILITIES],
			['effects', DEFAULT_LEXICON.effects, [...QUALIFICATION_EFFECTS, ...PROGRAM_EFFECTS]],
			['statuses', DEFAULT_LEXICON.statuses, STATUSES],
			['dispositions', DEFAULT_LEXICON.dispositions, DISPOSITIONS],
		]
		for (const [table, words, members] of tables) {
			expect([table, Object.keys(words).toSorted()]).toEqual([table, members.toSorted()])
		}
		const words = Object.entries(DEFAULT_LEXICON).flatMap(([table, held]) =>
			table === 'comparisons'
				? Object.values(DEFAULT_LEXICON.comparisons).flatMap(({ holds, fails }) => [holds, fails])
				: table === 'cues'
					? Object.values(DEFAULT_LEXICON.cues).flat()
					: table === 'links'
						? Object.values(DEFAULT_LEXICON.links).flat()
						: table === 'agreements'
							? Object.values(DEFAULT_LEXICON.agreements).flatMap((entry) => Object.values(entry))
							: table === 'counts'
								? Object.values(DEFAULT_LEXICON.counts).flatMap((entry) => Object.values(entry))
								: table === 'limits'
									? []
									: isString(held)
										? [held]
										: Object.values(held),
		)
		expect(words.length).toBeGreaterThan(150)
		expect(words.flatMap((word) => scanWord('word', word))).toEqual([])
		for (const [table, slots] of Object.entries(WORD_SLOTS)) {
			const held = tables.find(([name]) => name === table)?.[1] ?? {}
			expect(
				Object.entries(held).flatMap(([key, word]) =>
					scanSlots(`${table}.${key}`, String(word), slots),
				),
			).toEqual([])
		}
	})

	// T12. The English is written by hand, over operands whose order changes the value, and the value
	// is worked out from the English.
	it('describes an operation in words matching what the engine computes', () => {
		expect(OPERATION_READINGS.map(([operation]) => operation)).toEqual(MATH_OPERATIONS)
		for (const [operation, left, right, text, value] of OPERATION_READINGS) {
			const slots = { left: String(left), right: String(right) }
			expect(fillTemplate(DEFAULT_LEXICON.operations[operation], slots)).toBe(text)
			expect(applyOperation(operation, left, right)).toBe(value)
		}
		expect(TRANSFORM_READINGS.map(([operation]) => operation)).toEqual(MATH_OPERATIONS)
		for (const [operation, value, given, text, after] of TRANSFORM_READINGS) {
			const operand = resolveOperand(operation, given)
			const filled = fillTemplate(DEFAULT_LEXICON.transforms[operation], { operand })
			expect(filled).toBe(text)
			expect(applyOperation(operation, value, operand)).toBe(after)
		}
		// An operand left out is the one `resolveOperand` gives, so its words hold that number.
		for (const [operation, text, after] of ABSENT_OPERAND_READINGS) {
			const operand = resolveOperand(operation)
			expect(fillTemplate(DEFAULT_LEXICON.transforms[operation], { operand })).toBe(text)
			expect(applyOperation(operation, 7, operand)).toBe(after)
		}
	})

	it('`DEFAULT_LEXICON` words every frame with only the slots it offers', () => {
		expect(Object.keys(DEFAULT_LEXICON.frames).toSorted()).toEqual(
			Object.keys(FRAME_SLOTS).toSorted(),
		)
		expect(
			Object.entries(DEFAULT_LEXICON.frames).flatMap(([id, frame]) =>
				isFrameName(id) ? scanFrame(id, frame) : [id],
			),
		).toEqual([])
	})

	it('owns what stands and refuses the rest across `resolveLexicon`, `resolveGlossary`, and `resolveLocale`', () => {
		expect(resolveLexicon()).toEqual(DEFAULT_LEXICON)
		expect(resolveLexicon({ missing: 'is unknown' }).missing).toBe('is unknown')
		expect(resolveGlossary()).toEqual({ labels: {} })
		const labels = { cost: 'Cost' }
		const glossary = resolveGlossary({ labels })
		labels.cost = 'changed'
		expect(glossary.labels.cost).toBe('Cost')
		expect(resolveLocale()).toBe('en-US')
		expect(resolveLocale('fr-CA')).toBe('fr-CA')
		const refused = [
			captureError(() => resolveLexicon({ missing: '' })),
			captureError(() => resolveGlossary({ labels: { cost: '' } })),
			captureError(() => resolveLocale('')),
		]
		expect(refused.map((error) => isInterpretError(error) && error.code)).toEqual([
			'LEXICON',
			'GLOSSARY',
			'LEXICON',
		])
	})
})

describe('the gaps', () => {
	it('`matchesNumericCheck` reads which checks print a number of their field', () => {
		for (const operator of ['above', 'below', 'from', 'to', 'between', 'outside'] as const) {
			expect(matchesNumericCheck({ field: 'n', operator, value: 'x' })).toBe(true)
		}
		expect(matchesNumericCheck({ field: 'n', operator: 'equals', value: 5 })).toBe(true)
		expect(matchesNumericCheck({ field: 'n', operator: 'not', value: 'x' })).toBe(false)
		expect(matchesNumericCheck({ field: 'n', operator: 'any', value: ['x', 5] })).toBe(true)
		expect(matchesNumericCheck({ field: 'n', operator: 'none', value: ['x'] })).toBe(false)
		expect(matchesNumericCheck({ field: 'n', operator: 'any', value: 5 })).toBe(false)
	})

	it('names what is missing across `collectFieldGaps`, `collectUnitGaps`, and `collectNameGaps`', () => {
		const formats = new Set(['count'])
		const glossary = { labels: { a: 'A' }, units: { a: 'count', b: 'acre', 'c.d': 'count' } }
		expect(collectFieldGaps('a', true, glossary, formats)).toEqual([])
		expect(collectFieldGaps('b', true, glossary, formats)).toEqual([
			{ word: 'label', field: 'b' },
			{ word: 'format', unit: 'acre' },
		])
		expect(collectFieldGaps(['c', 'd'], true, glossary, formats)).toEqual([
			{ word: 'label', field: ['c', 'd'] },
		])
		expect(collectFieldGaps('e', true, glossary, formats)).toEqual([
			{ word: 'label', field: 'e' },
			{ word: 'unit', field: 'e' },
		])
		expect(collectFieldGaps('e', false, glossary, formats)).toEqual([{ word: 'label', field: 'e' }])
		expect(collectUnitGaps(undefined, formats)).toEqual([])
		expect(collectUnitGaps('count', formats)).toEqual([])
		expect(collectUnitGaps('acre', formats)).toEqual([{ word: 'format', unit: 'acre' }])
		expect(collectNameGaps('group', { id: 'g', name: 'Group' })).toEqual([])
		expect(collectNameGaps('group', { id: 'g', name: 'g' })).toEqual([
			{ word: 'name', part: 'group', id: 'g' },
		])
		expect(collectNameGaps('factor', { id: 'f', name: ' ' })).toEqual([
			{ word: 'name', part: 'factor', id: 'f' },
		])
	})

	it('`filterUniqueGaps` keeps the first of each, two spellings of one path alike', () => {
		expect(
			filterUniqueGaps([
				{ word: 'label', field: ['a', 'b'] },
				{ word: 'unit', field: 'a.b' },
				{ word: 'label', field: 'a.b' },
				{ word: 'label', field: 'c' },
			]),
		).toEqual([
			{ word: 'label', field: ['a', 'b'] },
			{ word: 'unit', field: 'a.b' },
			{ word: 'label', field: 'c' },
		])
	})

	it('`collectGaps` reads each reasoning, and skips a disabled part and a concluded key', () => {
		const formats = new Set<string>()
		const logical = createLogicalDefinition('l', 'l', [
			createRule('r', [createAtom('a', 'above', 1)], createAtom('k', 'equals', true)),
			createRule('s', [createAtom('k', 'equals', true)], createAtom('m', 'equals', true), {
				name: 'Second',
			}),
			createRule('t', [createAtom('z', 'above', 1)], createAtom('n', 'equals', true), {
				enabled: false,
			}),
			createRule('u', [createAtom('k', 'equals', 'never')], createAtom('o', 'equals', true), {
				name: 'Fourth',
			}),
		])
		expect(collectGaps([logical, logical], { labels: {} }, formats)).toEqual([
			{ word: 'name', part: 'definition', id: 'l' },
			{ word: 'name', part: 'rule', id: 'r' },
			{ word: 'label', field: 'a' },
			{ word: 'unit', field: 'a' },
			{ word: 'label', field: 'k' },
		])
		const quantitative = createQuantitativeDefinition('q', 'Q', [
			createFactorGroup('g', 'sum', [
				createFieldFactor('f', ['x', 'y'], {
					checks: [{ field: 'c', operator: 'to', value: 5 }],
				}),
				createStaticFactor('off', 1, { enabled: false }),
			]),
		])
		expect(collectGaps([quantitative], { labels: {}, values: { q: 'acre' } }, formats)).toEqual([
			{ word: 'name', part: 'group', id: 'g' },
			{ word: 'name', part: 'factor', id: 'f' },
			{ word: 'label', field: ['x', 'y'] },
			{ word: 'unit', field: ['x', 'y'] },
			{ word: 'label', field: 'c' },
			{ word: 'unit', field: 'c' },
			{ word: 'format', unit: 'acre' },
		])
		const symbolic = createSymbolicDefinition(
			's',
			'S',
			[
				createEquation(
					'e',
					createVariable('x'),
					createOperation('add', createVariable('seeded'), createVariable('y')),
					'x',
				),
			],
			{ variables: { seeded: 1 } },
		)
		expect(collectGaps([symbolic], { labels: {} }, formats)).toEqual([
			{ word: 'name', part: 'equation', id: 'e' },
			{ word: 'label', field: 'x' },
			{ word: 'label', field: 'seeded' },
			{ word: 'label', field: 'y' },
		])
		const banded = createQuantitativeDefinition('b', 'B', [
			createFactorGroup(
				'g',
				'sum',
				[
					createRangeFactor('open', 'm', [{ value: 5 }], { name: 'Open' }),
					createRangeFactor('band', 'n', [{ bounds: { maximum: 5 }, value: 5 }], { name: 'Band' }),
				],
				{ name: 'Group' },
			),
		])
		expect(collectGaps([banded], { labels: {} }, formats)).toEqual([
			{ word: 'label', field: 'm' },
			{ word: 'label', field: 'n' },
			{ word: 'unit', field: 'n' },
		])
		const deductive = createDeductiveDefinition(
			'i',
			'I',
			[createFact('f', 'known', ['a'])],
			[
				createDeduction(
					'n',
					[createFact('p', 'read', ['?x']), createFact('h', 'has', ['tier', 5])],
					createFact('c', 'p', []),
				),
				createDeduction('off', [createFact('o', 'never', [])], createFact('q', 'never', []), {
					enabled: false,
				}),
			],
		)
		expect(collectGaps([deductive], { labels: {} }, formats)).toEqual([
			{ word: 'name', part: 'deduction', id: 'n' },
			{ word: 'predicate', id: 'known' },
			{ word: 'predicate', id: 'read' },
			{ word: 'label', field: 'tier' },
			{ word: 'unit', field: 'tier' },
			{ word: 'predicate', id: 'p' },
		])
	})

	it('`matchesNumericSource` reads which sources print a number of their field', () => {
		const sources = [
			createStaticFactor('s', 1),
			createFieldFactor('f', 'n'),
			createLookupFactor('l', 'n', { a: 1 }),
			createRangeFactor('o', 'n', [{ value: 1 }, { bounds: {}, value: 2 }]),
			createRangeFactor('r', 'n', [{ value: 1 }, { bounds: { minimum: 0 }, value: 2 }]),
			createRangeFactor('m', 'n', [{ bounds: { maximum: -1 }, value: 2 }]),
		].map(({ source }) => matchesNumericSource(source))
		expect(sources).toEqual([false, true, false, false, true, true])
	})

	it('`matchesChangedFactor` reads a change or a bound, and no empty list of changes', () => {
		expect(matchesChangedFactor(createStaticFactor('s', 1))).toBe(false)
		expect(matchesChangedFactor(createStaticFactor('s', 1, { transforms: [] }))).toBe(false)
		expect(
			matchesChangedFactor(createStaticFactor('s', 1, { transforms: [{ operation: 'abs' }] })),
		).toBe(true)
		expect(matchesChangedFactor(createStaticFactor('s', 1, { bounds: { maximum: 5 } }))).toBe(true)
	})

	it('`findSubjectKey` reads a key of a two-term has fact alone', () => {
		const facts = [
			createFact('f', 'has', ['tier', 'gold']),
			createFact('f', 'has', ['', 5]),
			createFact('f', 'has', ['?key', 'gold']),
			createFact('f', 'has', [5, 'gold']),
			createFact('f', 'has', ['tier']),
			createFact('f', 'has', ['tier', 'gold', 'since']),
			createFact('f', 'owns', ['tier', 'gold']),
		]
		const none = [undefined, undefined, undefined, undefined]
		expect(facts.map((fact) => findSubjectKey(fact, true))).toEqual([
			'tier',
			'',
			undefined,
			...none,
		])
		// A variable is read in a pattern alone, so a fact's `?` string is the key it states.
		expect(facts.map((fact) => findSubjectKey(fact, false))).toEqual(['tier', '', '?key', ...none])
	})

	it('`matchesSubjectKeys` holds where only a subject states a has fact, and nothing words one', () => {
		const pet = createFact('pet', 'has', ['alice', 'dog'])
		const read = createDeduction('i', [pet], createFact('c', 'owner', ['alice']))
		const concluded = createDeduction('i', [createFact('p', 'owner', ['?x'])], pet)
		const off = { ...concluded, enabled: false }
		const sole = createFact('sole', 'has', ['alice'])
		const worded = { has: '{{1}} has {{2}}' }
		const cases: ReadonlyArray<
			readonly [readonly Fact[], readonly Deduction[], Glossary['predicates'], boolean]
		> = [
			[[], [read, off], {}, true],
			[[sole], [read], {}, true],
			[[pet], [read], {}, false],
			[[], [concluded], {}, false],
			[[], [read], worded, false],
		]
		for (const [facts, deductions, predicates = {}, matched] of cases) {
			const definition = createDeductiveDefinition('d', 'D', facts, deductions)
			expect(matchesSubjectKeys(definition, { labels: {}, predicates })).toBe(matched)
		}
	})

	it('`findFactSentence` finds a sentence that names every term and no other', () => {
		const fact = createFact('f', 'p', ['a', 'b'])
		const sentences: ReadonlyArray<readonly [string, boolean]> = [
			['{{1}} over {{2}}', true],
			['{{ 2 }} under {{1}}, {{2}}', true],
			['of {{terms}}', true],
			['{{1}} of {{terms}}', true],
			['{{1}} alone', false],
			['plain', false],
			['{{1}} over {{2}} over {{3}}', false],
			['{{terms}} over {{3}}', false],
		]
		for (const [sentence, whole] of sentences) {
			expect(findFactSentence(fact, { p: sentence })).toBe(whole ? sentence : undefined)
		}
		const bare = createFact('f', 'p', [])
		expect(findFactSentence(bare, { p: 'it rains' })).toBe('it rains')
		expect(findFactSentence(bare, { p: 'of {{terms}}' })).toBeUndefined()
		expect(findFactSentence(fact, undefined)).toBeUndefined()
		for (const key of TRICKY_KEYS) {
			expect(findFactSentence(createFact('f', key, ['a']), {})).toBeUndefined()
		}
	})

	it('`collectFactGaps` names a missing sentence, or the words of a field of the subject', () => {
		const formats = new Set(['count'])
		const glossary = { labels: { tier: 'Tier' }, predicates: { p: '{{1}} is here' } }
		const whole = createFact('f', 'p', ['a'])
		expect(collectFactGaps(whole, undefined, glossary, formats)).toEqual([])
		const partly = createFact('f', 'p', ['a', 'b'])
		expect(collectFactGaps(partly, undefined, glossary, formats)).toEqual([
			{ word: 'predicate', id: 'p' },
		])
		const has = createFact('f', 'has', ['tier', 5])
		expect(collectFactGaps(has, 'tier', glossary, formats)).toEqual([
			{ word: 'unit', field: 'tier' },
		])
		expect(collectFactGaps(has, undefined, glossary, formats)).toEqual([
			{ word: 'predicate', id: 'has' },
		])
		const gold = createFact('f', 'has', ['tier', 'gold'])
		expect(collectFactGaps(gold, 'tier', glossary, formats)).toEqual([])
	})
})

describe('the reasons', () => {
	const a = createAtom('a', 'equals', 1)
	const b = createAtom('b', 'equals', 1)
	const one = createCheck('a', 'equals', 1)
	const two = createCheck('b', 'equals', 1)
	const checks = [
		{ check: one, state: 'met', actual: 1 },
		{ check: two, state: 'unmet', actual: 2 },
	] as const

	const held = { check: { field: 'a', operator: 'equals', value: 1 }, result: checks[0] }

	it('`matchesChecks` reads one result of each check, in order, by its field, operator, and value', () => {
		const nested = createCheck(['room', 'size'], 'any', [1, Number.NaN])
		const result = { check: nested, state: 'met', actual: 1 } as const
		expect(matchesChecks([], [])).toBe(true)
		expect(matchesChecks([one, two], checks)).toBe(true)
		expect(matchesChecks([nested], [result])).toBe(true)
		expect(matchesChecks([nested], [{ ...result, check: { ...nested, field: 'room.size' } }])).toBe(
			true,
		)
		expect(matchesChecks([nested], [{ ...result, check: { ...nested, value: [1, null] } }])).toBe(
			true,
		)
		expect(matchesChecks([one], checks)).toBe(false)
		expect(matchesChecks([one], [])).toBe(false)
		expect(matchesChecks([two, one], checks)).toBe(false)
		for (const changed of [{ field: 'c' }, { operator: 'not' }, { value: 2 }] as const) {
			const check = { ...one, ...changed }
			expect(matchesChecks([one], [{ check, state: 'met', actual: 1 }])).toBe(false)
		}
	})

	it('`settleOperands` gives each operand the checks of its own atoms', () => {
		const settled = settleOperands([createCompound('and', [a, b]), a], [...checks, checks[0]])
		expect(settled.map(({ state, end }) => [state, end])).toEqual([
			['unmet', 2],
			['met', 3],
		])
		expect(settleOperands([a, b], []).map(({ state }) => state)).toEqual(['unread', 'unread'])
		expect(settleOperands([], checks)).toEqual([])
	})

	it('`settleExpression` settles every connective, and reads an absent check as unread', () => {
		const states = LOGICAL_OPERATORS.map(
			(operator) => settleExpression(createCompound(operator, [a, b]), checks).state,
		)
		expect(states).toEqual(['unmet', 'met', 'unread', 'unmet', 'met'])
		expect(settleExpression(createCompound('not', [a]), checks).state).toBe('unmet')
		expect(settleExpression(a, [])).toEqual({ state: 'unread', reasons: [], end: 1 })
		expect(settleExpression(createCompound('and', []), checks, 1)).toEqual({
			state: 'unread',
			reasons: [],
			end: 1,
		})
	})

	it('`findConditionRules` finds the rules whose value bears on a check of their key', () => {
		const gold = createRule('gold', [a], createAtom('tier', 'equals', 'gold'))
		const tin = createRule('tin', [b], createAtom('tier', 'equals', 'tin'))
		const concluders = collectConcluders([gold, tin])
		const cases = [
			['equals', 'gold', [gold]],
			['equals', 'lead', []],
			['any', ['gold', 'tin'], [gold, tin]],
			['not', 'gold', [gold]],
			['none', ['gold', 'tin'], [gold, tin]],
			['above', 5, []],
		] as const
		for (const [operator, value, rules] of cases) {
			expect(findConditionRules({ field: 'tier', operator, value }, concluders)).toEqual(rules)
		}
		expect(
			findConditionRules({ field: 'other', operator: 'equals', value: 1 }, concluders),
		).toEqual([])
		const unknown: Check = JSON.parse('{"field":"tier","operator":"near","value":1}')
		expect(findConditionRules(unknown, concluders)).toEqual([])
	})

	it("`collectListJoins` reads a format's joining texts, by locale, type, and neighboring member", () => {
		const cases = [
			['en', 'conjunction', [], [' and ', ', ', ', and ']],
			['en', 'disjunction', ['a', 'b'], [' or ', ', ', ', or ']],
			['de', 'disjunction', [], [' oder ', ', ']],
			['ja', 'disjunction', [], ['または', '、', '、または']],
			['es', 'disjunction', ['siete', 'ocho'], [' u ', ' o ', ', ']],
			['es', 'disjunction', ['a u otro'], [' u ', ' o ', ', ']],
			['es', 'conjunction', [], [' e ', ' y ', ', ']],
		] as const
		for (const [locale, type, members, joins] of cases) {
			const read = collectListJoins(new Intl.ListFormat(locale, { type }), members)
			expect(read.toSorted()).toEqual(joins.toSorted())
		}
	})

	it('`cloneFieldPath` copies a list of segments, and keeps a string', () => {
		const path = ['seat', 'cost']
		const copy = cloneFieldPath(path)
		expect(copy).toEqual(path)
		expect(copy).not.toBe(path)
		expect(cloneFieldPath('seat.cost')).toBe('seat.cost')
	})

	it('`cloneEvidence` keeps a primitive, and copies every object, whatever it holds', () => {
		const mark = Symbol('mark')
		for (const value of [undefined, null, true, 'a', -0, Number.NaN, 12n, mark]) {
			expect(cloneEvidence(value)).toBe(value)
		}
		const kept = [
			['a', ['b']],
			[Number.NEGATIVE_INFINITY, undefined],
			{ a: { b: [1] } },
			new Date(0),
			new Map([['a', [1]]]),
		]
		for (const value of kept) {
			expect(cloneEvidence(value)).toEqual(value)
			expect(cloneEvidence(value)).not.toBe(value)
		}
		const list = [['inner']]
		const copy = cloneEvidence(list)
		list[0]?.push('later')
		expect(copy).toEqual([['inner']])
	})

	it('`cloneEvidence` projects what the host cannot clone, and never throws', () => {
		expect(cloneEvidence(Math.max)).toBe(undefined)
		expect(cloneEvidence({ a: 1, f: Math.max })).toEqual({ a: 1 })
		expect(cloneEvidence(new Proxy({ a: [1] }, {}))).toEqual({ a: [1] })
		for (const value of createHostileValues()) {
			const copy = cloneEvidence(value)
			expect(Object.is(copy, value) && (isObject(value) || isFunction(value))).toBe(false)
		}
	})

	it('`cloneAccountSource` copies the check, its list, the result, the fault, and the refusal', () => {
		const path = ['seat', 'kind']
		const list = ['a', 'b']
		const actual = { deep: [1] }
		const parts = ['pass']
		const fault = { reason: 'missing', path: ['seat', 'kind'], expected: 'number' } as const
		const check = { field: path, operator: 'any', value: list } as const
		const source = {
			rule: 'r',
			group: 'g',
			factor: 'f',
			check,
			result: { check, state: 'unmet', actual },
			fault,
			refusal: { cause: 'source', path: parts, field: path, actual },
		} as const
		const copy = cloneAccountSource(source)
		expect(copy).toEqual(source)
		list.push('c')
		path.push('later')
		actual.deep.push(2)
		parts.push('later')
		const kept = { field: ['seat', 'kind'], operator: 'any', value: ['a', 'b'] }
		expect(copy).toEqual({
			rule: 'r',
			group: 'g',
			factor: 'f',
			check: kept,
			result: { check: kept, state: 'unmet', actual: { deep: [1] } },
			fault: { reason: 'missing', path: ['seat', 'kind'], expected: 'number' },
			refusal: {
				cause: 'source',
				path: ['pass'],
				field: ['seat', 'kind'],
				actual: { deep: [1] },
			},
		})
		expect(copy.fault).not.toBe(fault)
		expect(cloneAccountSource({})).toEqual({})
	})

	it('`cloneAccountSource` copies a task’s failure and a run’s failed write, member for member', () => {
		const failure = { origin: 'handler', message: 'upload refused', stack: 'at upload' }
		const durability = { checkpoint: 'attempt', message: 'disk full', task: 'compile', attempt: 1 }
		const copy = cloneAccountSource({
			phase: 'ship',
			task: 'compile',
			status: 'failed',
			attempts: 2,
			failure,
			durability,
		})
		expect([copy, copy.failure === failure, copy.durability === durability]).toEqual([
			{
				phase: 'ship',
				task: 'compile',
				status: 'failed',
				attempts: 2,
				failure: { origin: 'handler', message: 'upload refused' },
				durability: { checkpoint: 'attempt', message: 'disk full', task: 'compile', attempt: 1 },
			},
			false,
			false,
		])
		expect(
			cloneAccountSource({ durability: { checkpoint: 'final', message: 'disk full' } }),
		).toEqual({
			durability: { checkpoint: 'final', message: 'disk full' },
		})
	})

	it('`extractFamilyWorkflowSnapshot` calls the `snapshot` method of a run once', async () => {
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
		// The run's own tree answers each call, and the recorder counts them.
		const extracted = extractFamilyWorkflowSnapshot({
			...result,
			workflow: {
				snapshot: () => {
					reads.handler()
					return result.workflow.snapshot()
				},
			},
		})
		expect([reads.count, isFamilyWorkflowSnapshot(extracted)]).toEqual([1, true])
	})

	it('`extractFamilyWorkflowSnapshot` returns no snapshot where the `snapshot` method throws', async () => {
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
		// No real tree throws from its snapshot method, so this result wraps a real run.
		const extracted = extractFamilyWorkflowSnapshot({
			...result,
			workflow: {
				snapshot: (): never => {
					throw new Error('tree torn down')
				},
			},
		})
		expect(extracted).toBeUndefined()
	})

	it('`extractFamilyWorkflowSnapshot` returns no snapshot whose `phases` member throws as it is read', async () => {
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
		const snapshot = result.workflow.snapshot()
		// Malformed data: the run's snapshot with a `phases` member that throws as it is read.
		const extracted = extractFamilyWorkflowSnapshot({
			...result,
			workflow: {
				snapshot: () => ({
					...snapshot,
					get phases(): never {
						throw new Error('phases unread')
					},
				}),
			},
		})
		expect([isFamilyWorkflowSnapshot(snapshot), extracted]).toEqual([true, undefined])
	})

	it('`extractFamilyWorkflowSnapshot` returns no snapshot of a shape the guard refuses', async () => {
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
		const snapshot = result.workflow.snapshot()
		// Malformed data: a proxy over each task of the run reads its `attempts` member as text.
		const extracted = extractFamilyWorkflowSnapshot({
			...result,
			workflow: {
				snapshot: () => ({
					...snapshot,
					phases: snapshot.phases.map((phase) => ({
						...phase,
						tasks: phase.tasks.map(
							(task) =>
								new Proxy(task, {
									get: (target, key) =>
										key === 'attempts' ? String(target.attempts) : Reflect.get(target, key),
								}),
						),
					})),
				}),
			},
		})
		expect([isFamilyWorkflowSnapshot(snapshot), extracted]).toEqual([true, undefined])
	})

	it('`extractFamilyWorkflowSnapshot` returns an owned copy that keeps a returned value by reference', async () => {
		const artifact = { path: 'dist/app.js' }
		const runner = createWorkflowRunner({ functions: { pass: () => artifact } })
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
		const foreign = result.workflow.snapshot()
		const extracted = requireValue(
			extractFamilyWorkflowSnapshot({ ...result, workflow: { snapshot: () => foreign } }),
		)
		const phase = requireValue(foreign.phases.find((entry) => entry.id === 'build'))
		const task = requireValue(phase.tasks.find((entry) => entry.id === 'compile'))
		const owned = requireValue(extracted.phases.find((entry) => entry.id === 'build'))
		const copied = requireValue(owned.tasks.find((entry) => entry.id === 'compile'))
		const values = [copied.result?.result, task.result?.result].flatMap((settled) =>
			settled?.success === true ? [settled.value] : [],
		)
		expect([
			extracted === foreign,
			owned === phase,
			copied === task,
			copied.result === task.result,
			values.length,
			new Set(values).size,
			'paused' in foreign,
			'paused' in extracted,
		]).toEqual([false, false, false, false, 2, 1, true, false])
	})

	it('`extractFamilyWorkflowSnapshot` reads each member once, so a getter that throws on a second read passes', async () => {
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
		const snapshot = result.workflow.snapshot()
		const reads = createRecorder<readonly []>()
		// Malformed data: each task's `attempts` member answers its first read and throws on the next.
		const extracted = extractFamilyWorkflowSnapshot({
			...result,
			workflow: {
				snapshot: () => ({
					...snapshot,
					phases: snapshot.phases.map((phase) => ({
						...phase,
						tasks: phase.tasks.map((task) => ({
							...task,
							get attempts(): number {
								reads.handler()
								if (reads.count > 1) throw new Error('attempts read twice')
								return task.attempts
							},
						})),
					})),
				}),
			},
		})
		expect([isFamilyWorkflowSnapshot(extracted), reads.count]).toEqual([true, 1])
	})

	it('`collectWorkflowGaps` names each part whose name is its id or blank, in position order', () => {
		expect(
			collectWorkflowGaps({
				id: 'release',
				name: 'release',
				phases: [
					{
						id: 'build',
						name: ' ',
						tasks: [
							{ id: 'compile', name: 'compile' },
							{ id: 'lint', name: 'Lint' },
						],
					},
					{ id: 'ship', name: 'Ship', tasks: [{ id: 'compile', name: '' }] },
				],
			}),
		).toEqual([
			{ word: 'name', part: 'definition', id: 'release' },
			{ word: 'name', part: 'phase', id: 'build' },
			{ word: 'name', part: 'task', id: 'compile' },
			{ word: 'name', part: 'task', id: 'compile' },
		])
	})

	it('copies what they hold and adds no member in `cloneCheck` and `cloneRefusal`', () => {
		const check = createCheck(['a', 'b'], 'any', [1])
		expect(cloneCheck(check)).toEqual(check)
		expect(cloneCheck(check).field).not.toBe(check.field)
		expect(cloneCheck(check).value).not.toBe(check.value)
		expect(Object.keys(cloneRefusal({ cause: 'silent' }))).toEqual(['cause'])
		const bare = { cause: 'value', actual: undefined } as const
		expect(cloneRefusal(bare)).toEqual(bare)
	})

	it('`cloneGlossaryGap` copies a gap and its path', () => {
		const path = ['seat', 'cost']
		const gap = { word: 'label', field: path } as const
		const copy = cloneGlossaryGap(gap)
		path.push('later')
		expect(copy).toEqual({ word: 'label', field: ['seat', 'cost'] })
		expect(cloneGlossaryGap({ word: 'format', unit: 'money' })).toEqual({
			word: 'format',
			unit: 'money',
		})
	})

	it('`resolveNarratorOptions` reads options once and maps unreadable keys and unknown keys to their codes', () => {
		const revoked = Proxy.revocable<NarratorOptions>({}, {})
		revoked.revoke()
		expect(resolveNarratorOptions(undefined)).toEqual({})
		expect(resolveNarratorOptions({ locale: 'de-DE' })).toEqual({ locale: 'de-DE' })
		const rootError = captureError(() => resolveNarratorOptions(revoked.proxy))
		expect(isInterpretError(rootError) && [rootError.code, rootError.message]).toEqual([
			'LEXICON',
			'Narrator options are malformed: lexicon cannot be read',
		])
		const throwingCodes = (
			['lexicon', 'locale', 'register', 'variants', 'glossary', 'formatters'] as const
		).map((key) => {
			const bag: Record<string, unknown> = {}
			Object.defineProperty(bag, key, {
				enumerable: true,
				get: () => {
					throw new Error('throwing getter')
				},
			})
			const error = captureError(() => resolveNarratorOptions(bag))
			return isInterpretError(error) ? [error.code, error.message] : undefined
		})
		expect(throwingCodes).toEqual([
			['LEXICON', 'Narrator options are malformed: lexicon cannot be read'],
			['LEXICON', 'Narrator options are malformed: locale cannot be read'],
			['LEXICON', 'Narrator options are malformed: register cannot be read'],
			['LEXICON', 'Narrator options are malformed: variants cannot be read'],
			['GLOSSARY', 'Narrator options are malformed: glossary cannot be read'],
			['GLOSSARY', 'Narrator options are malformed: formatters cannot be read'],
		])
		const unknownKey = captureError(() => resolveNarratorOptions(JSON.parse('{"unknownKey":true}')))
		expect(isInterpretError(unknownKey) && unknownKey.code).toBe('OPTIONS')
	})

	it('`resolveFormatters` keeps functions alone, owns them, and refuses an unreadable input', () => {
		const input: Record<string, NarratorFormatter> = { acre: String }
		Reflect.set(input, 'money', 5)
		const formatters = resolveFormatters(input)
		input.later = String
		expect([...formatters.keys()]).toEqual(['acre'])
		expect(resolveFormatters().size).toBe(0)
		const revoked = Proxy.revocable<Record<string, NarratorFormatter>>({}, {})
		revoked.revoke()
		const error = captureError(() => resolveFormatters(revoked.proxy))
		expect(isInterpretError(error) && [error.code, error.context]).toEqual([
			'GLOSSARY',
			{ findings: ['formatters cannot be read'] },
		])
	})

	it('`findGoalRule` finds the workshop approval, and no goal among independent gates', () => {
		expect(findGoalRule(buildWorkshopRules())?.id).toBe('approve')
		expect(findGoalRule(buildWorkshopGates())).toBe(undefined)
	})

	it('`findGoalRule` reads the enabled rules alone', () => {
		const first = createRule('first', [a], createAtom('one', 'equals', true))
		const apart = createRule('apart', [b], createAtom('two', 'equals', true))
		const goal = createRule(
			'goal',
			[b, createCompound('not', [createCompound('or', [a, createAtom('one', 'equals', true)])])],
			createAtom('three', 'equals', true),
		)
		const off = { enabled: false } as const
		const cases = [
			['one rule', [apart], apart],
			['a last rule that reads a concluded key', [first, apart, goal], goal],
			['a goal that is not last', [first, goal, apart], undefined],
			['a disabled last rule behind a goal', [first, goal, { ...apart, ...off }], goal],
			['a disabled last rule, the goal', [first, apart, { ...goal, ...off }], undefined],
			['one rule left enabled', [first, { ...goal, ...off }], first],
			['a concluder that is disabled', [{ ...first, ...off }, apart, goal], undefined],
			['every rule disabled', [{ ...first, ...off }], undefined],
			['no rule', [], undefined],
		] as const
		for (const [title, rules, found] of cases) {
			const definition = createLogicalDefinition('d', 'D', rules)
			expect([title, findGoalRule(definition)]).toEqual([title, found])
		}
	})

	it('`findGoalRule` reads a key by its display path, and no key a rule reads of itself', () => {
		const nested = createRule('nested', [a], createAtom(['seat', 'free'], 'equals', true))
		const reader = createRule(
			'reader',
			[createAtom('seat.free', 'equals', true)],
			createAtom('open', 'equals', true),
		)
		const selfish = createRule(
			'selfish',
			[createAtom('open', 'equals', true)],
			createAtom('open', 'equals', true),
		)
		expect(findGoalRule(createLogicalDefinition('d', 'D', [nested, reader]))).toBe(reader)
		expect(findGoalRule(createLogicalDefinition('d', 'D', [nested, selfish]))).toBe(undefined)
		expect(findGoalRule(createLogicalDefinition('d', 'D', [nested, reader, selfish]))).toBe(selfish)
	})

	it('`findSoleExpression` unwraps an and or an or over one operand, and nothing else', () => {
		const negated = createCompound('not', [a])
		const pair = createCompound('or', [a, b])
		expect(findSoleExpression(a)).toBe(a)
		expect(findSoleExpression(createCompound('and', [createCompound('or', [a])]))).toBe(a)
		expect(findSoleExpression(createCompound('and', [negated]))).toBe(negated)
		expect(findSoleExpression(negated)).toBe(negated)
		expect(findSoleExpression(pair)).toBe(pair)
		const empty = createCompound('and', [])
		expect(findSoleExpression(empty)).toBe(empty)
	})

	it('`findDecidingOperands` names unread operands alone for an unread state, and settling them settles it', () => {
		const states = ['met', 'unmet', 'unread'] as const
		const arities = { and: [1, 2, 3], or: [1, 2, 3], not: [1], implies: [2], xor: [2] } as const
		for (const operator of LOGICAL_OPERATORS) {
			for (const arity of arities[operator]) {
				const assignments = Array.from({ length: 3 ** arity }, (_, number) =>
					Array.from(
						{ length: arity },
						(_entry, index) => states[Math.floor(number / 3 ** index) % 3] ?? 'met',
					),
				)
				const open = assignments
					.filter((assignment) => combineStates(operator, assignment) === 'unread')
					.filter((assignment) => {
						const deciding = findDecidingOperands(operator, assignment)
						return (
							deciding.length === 0 ||
							deciding.some((index) => assignment[index] !== 'unread') ||
							assignments.some(
								(other) =>
									combineStates(operator, other) === 'unread' &&
									other.every((state, index) =>
										deciding.includes(index) ? state !== 'unread' : state === assignment[index],
									),
							)
						)
					})
				expect(open).toEqual([])
			}
		}
	})

	it('`findDecidingOperands` names operands that fix a settled state, over every assignment', () => {
		const states = ['met', 'unmet', 'unread'] as const
		const arities = { and: [1, 2, 3], or: [1, 2, 3], not: [1], implies: [2], xor: [2] } as const
		for (const operator of LOGICAL_OPERATORS) {
			for (const arity of arities[operator]) {
				const assignments = Array.from({ length: 3 ** arity }, (_, number) =>
					Array.from(
						{ length: arity },
						(_entry, index) => states[Math.floor(number / 3 ** index) % 3] ?? 'met',
					),
				)
				const moved = assignments
					.filter((assignment) => combineStates(operator, assignment) !== 'unread')
					.flatMap((assignment) => {
						const deciding = findDecidingOperands(operator, assignment)
						const state = combineStates(operator, assignment)
						return assignments
							.filter((other) => deciding.every((index) => other[index] === assignment[index]))
							.filter((other) => combineStates(operator, other) !== state)
					})
				expect(moved).toEqual([])
			}
		}
		expect(findDecidingOperands('and', ['met', 'unmet', 'unmet'])).toEqual([1])
		expect(findDecidingOperands('or', ['unmet', 'met', 'met'])).toEqual([1])
		expect(findDecidingOperands('implies', ['unmet', 'met'])).toEqual([0])
		expect(findDecidingOperands('implies', ['met', 'met'])).toEqual([1])
		expect(findDecidingOperands('xor', ['unread', 'met'])).toEqual([0])
	})

	it('`settleExpression` walks to the deciding atoms', () => {
		const tree = createCompound('not', [createCompound('or', [b, a])])
		expect(settleExpression(tree, [checks[1], checks[0]]).reasons).toEqual([held])
	})

	it('`collectReasons` collects a check cited twice once, and nothing for a result of another rule', () => {
		const rule = createRule('r', [createCompound('or', [a, b]), a], createAtom('x', 'equals', true))
		const result = {
			id: 'r',
			state: 'met',
			premises: ['met', 'met'],
			checks: [...checks, checks[0]],
		} as const
		expect(collectReasons(rule, result)).toEqual([held])
		expect(collectReasons(rule, { ...result, checks: [...checks] })).toEqual([])
		expect(collectReasons(rule, { ...result, checks: [checks[1], checks[0], checks[0]] })).toEqual(
			[],
		)
		expect(collectReasons(rule, { ...result, state: 'unmet' })).toEqual([])
		expect(collectReasons(rule, { ...result, premises: ['met', 'unmet'] })).toEqual([])
		expect(collectReasons(rule, { ...result, premises: ['met'] })).toEqual([])
	})

	it('`collectReasons` gives nothing for a tree too deep to walk', () => {
		const deep = Array.from({ length: 20000 }).reduce<Expression>(
			(inner) => createCompound('not', [inner]),
			a,
		)
		const rule = createRule('r', [deep], createAtom('x', 'equals', true))
		expect(
			collectReasons(rule, { id: 'r', state: 'met', premises: ['met'], checks: [checks[0]] }),
		).toEqual([])
	})
})

describe("the account's text", () => {
	const verdict = buildAccountLine({
		role: 'verdict',
		decisive: true,
		text: 'verdict',
		summary: 'verdict, because why',
		lines: [
			buildAccountLine({ role: 'reason', decisive: true, text: 'why' }),
			buildAccountLine({ role: 'step', text: 'aside' }),
		],
	})
	const step = buildAccountLine({
		role: 'step',
		text: 'step',
		lines: [buildAccountLine({ role: 'reason', decisive: true, text: 'under' })],
	})

	it('`normalizeLine` makes one space of each run of line breaks', () => {
		expect(normalizeLine('one\r\n\u{2028}two\vthree')).toBe('one two three')
		expect(normalizeLine('one  two')).toBe('one  two')
	})

	it('`buildAccountLine` fills what is absent, and keeps each gap once', () => {
		expect(buildAccountLine({ role: 'step', text: 'a\nb' })).toEqual({
			role: 'step',
			decisive: false,
			text: 'a b',
			summary: 'a b',
			source: {},
			gaps: [],
			lines: [],
		})
		expect(
			buildAccountLine({
				role: 'reason',
				state: 'met',
				decisive: true,
				text: 'a',
				summary: 'a\r\nb',
				source: { rule: 'r' },
				gaps: [
					{ word: 'unit', field: 'a' },
					{ word: 'unit', field: 'a' },
				],
				lines: [step],
			}),
		).toEqual({
			role: 'reason',
			state: 'met',
			decisive: true,
			text: 'a',
			summary: 'a b',
			source: { rule: 'r' },
			gaps: [{ word: 'unit', field: 'a' }],
			lines: [step],
		})
	})

	it('`findReceivedNumber` reads a number from its own preview alone, and one that is not finite too', () => {
		for (const number of [...EXTREME_NUMBERS, 1.5, -2, 1e21, 1e-7, Number.NaN]) {
			// A preview of `-0` is `0`.
			expect(findReceivedNumber(preview(number))).toBe(Object.is(number, -0) ? 0 : number)
		}
		for (const value of ['5', '', ' ', null, undefined, true, 5n, [], {}, new Map(), Math.max]) {
			expect(findReceivedNumber(preview(value))).toBeUndefined()
		}
		for (const text of ['', ' ', '05', '5 ', '1e3', '0x10', '+5']) {
			expect(findReceivedNumber(text)).toBeUndefined()
		}
	})

	it('`matchesReceivedValue` refuses an absent value and a number that is not finite alone', () => {
		const absent = [undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
		expect(absent.map((value) => matchesReceivedValue(preview(value)))).toEqual(
			absent.map(() => false),
		)
		const told = [0, -0, 1e21, 'NaN', 'undefined', 'Infinity', '', null, false, [], {}, new Map()]
		expect(told.map((value) => matchesReceivedValue(preview(value)))).toEqual(told.map(() => true))
	})

	it('`collectFaultFields` reads the faults of every line, nested ones too', () => {
		const fault = { reason: 'missing', path: ['a', 'b'], expected: 'number' } as const
		const inner = buildAccountLine({ role: 'reason', text: 'x', source: { fault } })
		const outer = buildAccountLine({ role: 'reason', text: 'y', lines: [step, inner] })
		expect(collectFaultFields([verdict, outer])).toEqual(new Set(['a.b']))
		expect(collectFaultFields([])).toEqual(new Set())
	})

	it('`renderReasons` joins reasons, with its own word before the last', () => {
		const joins = { reasons: '; ', last: '; and ' }
		expect(renderReasons([], joins)).toBe('')
		expect(renderReasons(['a'], joins)).toBe('a')
		expect(renderReasons(['a', 'b'], joins)).toBe('a; and b')
		expect(renderReasons(['a', 'b', 'c'], joins)).toBe('a; b; and c')
	})

	it('`renderCitedReasons` counts the reasons past the limit, and keeps the gaps of those it prints', () => {
		const reasons = ['a', 'b', 'c'].map((text) => ({
			text,
			gaps: [{ word: 'label', field: text } as const],
		}))
		const lexicon = { joins: DEFAULT_LEXICON.joins, limits: { list: 4, reasons: 2 } }
		expect(renderCitedReasons([], lexicon, (count) => `${String(count)} more`)).toEqual({
			text: '',
			gaps: [],
		})
		expect(
			renderCitedReasons(reasons.slice(0, 2), lexicon, (count) => `${String(count)} more`).text,
		).toBe('a; and b')
		expect(renderCitedReasons(reasons, lexicon, (count) => `${String(count)} more`)).toEqual({
			text: 'a; b; and 1 more',
			gaps: [
				{ word: 'label', field: 'a' },
				{ word: 'label', field: 'b' },
			],
		})
	})

	it('`renderName` prints the name, then the id, then the quoted id', () => {
		expect(renderName({ id: 'r', name: 'Rule' })).toBe('Rule')
		expect(renderName({ id: 'r', name: ' ' })).toBe('r')
		expect(renderName({ id: '', name: '' })).toBe('""')
		expect(renderName({ id: ' ', name: '' }, '«{{value}}»')).toBe('« »')
		expect(renderName({ id: 'r', name: '' }, '«{{value}}»')).toBe('r')
	})

	it('`collectQuoteMarks` reads the trimmed texts around the slot, and leaves an empty one out', () => {
		expect(collectQuoteMarks('"{{value}}"')).toEqual(['"', '"'])
		expect(collectQuoteMarks('« {{ value }} »')).toEqual(['«', '»'])
		expect(collectQuoteMarks('{{value}}')).toEqual([])
		expect(collectQuoteMarks('q:{{value}}')).toEqual(['q:'])
		expect(collectQuoteMarks('\\{{{{value}}}}')).toEqual(['{{', '}}'])
		expect(collectQuoteMarks('({{value}}|{{value}})')).toEqual(['(', '|', ')'])
	})

	it('`matchesQuotedMember` finds a joining text, one a neighbor would complete, and a mark', () => {
		const joins = [' or ', ', ']
		expect(matchesQuotedMember('a or b', joins, ['"'])).toBe(true)
		expect(matchesQuotedMember('or else', joins, ['"'])).toBe(true)
		expect(matchesQuotedMember('a,', joins, ['"'])).toBe(true)
		expect(matchesQuotedMember('a"', joins, ['"'])).toBe(true)
		expect(matchesQuotedMember('color\\', joins, ['"'])).toBe(false)
		expect(matchesQuotedMember('', joins, ['"'])).toBe(false)
	})

	it('`renderQuoted` writes a backslash before each backslash and mark, and one the close completes', () => {
		expect(renderQuoted('a')).toBe('"a"')
		expect(renderQuoted('')).toBe('""')
		expect(renderQuoted('a"\\"')).toBe('"a\\"\\\\\\""')
		expect(renderQuoted('a"', '«{{value}}»')).toBe('«a"»')
		expect(renderQuoted('«»', '«{{value}}»')).toBe('«\\«\\»»')
		expect(renderQuoted('a > b >> c>', '<<{{value}}>>')).toBe('<<a > b \\>> c\\>>>')
		expect(renderQuoted('{{value}}')).toBe('"{{value}}"')
		for (const [frame, open, close] of QUOTE_FRAMES) {
			for (const text of [...QUOTED_LISTS.flat(), 'a\nb', '\u{1F600}"', '>>>', '\\\\']) {
				const read = parseQuotedMember(`${renderQuoted(text, frame)}${close}`, open, close)
				expect([frame, read]).toEqual([frame, { member: text, rest: close }])
			}
		}
	})

	it('`renderAccount` prints the verdict, the deciding lines, or every line', () => {
		const account: Account = { id: 'd', name: 'D', lines: [verdict, step] }
		expect(renderAccount(account, { detail: 'line' })).toBe('verdict, because why')
		expect(renderAccount(account, { detail: 'reasons' })).toBe('verdict\n  why')
		expect(renderAccount(account)).toBe('verdict\n  why')
		expect(renderAccount(account, { detail: 'full' })).toBe(
			'verdict\n  why\n  aside\nstep\n  under',
		)
		expect(renderAccount({ ...account, lines: [] })).toBe('')
		expect(collectAccountText([step], 'full', 2)).toEqual(['    step', '      under'])
	})
})

describe("the recipe's shape", () => {
	const entity: Entity = {
		name: 'age',
		value: 25,
		provenance: { category: 'extracted' },
		confidence: 1,
	}

	it("`findEntityField` reads the entity's own field, then its mapping, then its name", () => {
		const mappings = [{ entity: 'age', aliases: [], field: ['person', 'age'] }]
		expect(findEntityField({ ...entity, field: ['x'] }, mappings)).toEqual(['x'])
		expect(findEntityField(entity, mappings)).toEqual(['person', 'age'])
		expect(findEntityField(entity, [])).toBe('age')
	})

	it('`buildSubject` lands each entity on its field', () => {
		expect(
			buildSubject([entity, { ...entity, name: 'rate', field: ['terms', 'rate'], value: 3 }], []),
		).toEqual({ age: 25, terms: { rate: 3 } })
	})

	it('`matchesArrayField` reads an array and a nullable array, and nothing else', () => {
		const shape = objectShape({
			a: arrayShape(numberShape()),
			b: nullableShape(arrayShape(numberShape())),
			c: optionalShape(arrayShape(numberShape())),
			d: numberShape(),
			e: nullableShape(numberShape()),
		})
		expect(matchesArrayField(shape, 'a')).toBe(true)
		expect(matchesArrayField(shape, 'b')).toBe(true)
		expect(matchesArrayField(shape, 'c')).toBe(true)
		expect(matchesArrayField(shape, 'd')).toBe(false)
		expect(matchesArrayField(shape, 'e')).toBe(false)
		expect(matchesArrayField(shape, 'absent')).toBe(false)
	})

	it('`findUnclaimedNumbers` takes one number per claim, and reads an array by element', () => {
		expect(findUnclaimedNumbers(scanNumbers('25, 700'), [entity])).toEqual([700])
		expect(findUnclaimedNumbers(scanNumbers('25 25'), [entity])).toEqual([25])
		expect(findUnclaimedNumbers(scanNumbers('1 2 3'), [{ ...entity, value: [1, 3] }])).toEqual([2])
		expect(findUnclaimedNumbers([], [entity])).toEqual([])
	})

	it('`findAnchoredNumber` claims the one number nearest in the clause', () => {
		const rate = { start: 0, end: 4 }
		const claimed = findAnchoredNumber('rate 5', rate, [{ start: 5, end: 6 }])
		expect(claimed).toEqual({ index: 0, gap: 1 })
		expect(findAnchoredNumber('401k', { start: 0, end: 4 }, [{ start: 0, end: 3 }])).toBeUndefined()
		expect(
			findAnchoredNumber('rate 5, term 7', rate, [
				{ start: 5, end: 6 },
				{ start: 13, end: 14 },
			])?.index,
		).toBe(0)
		expect(
			findAnchoredNumber('5 rate 7', { start: 2, end: 6 }, [
				{ start: 0, end: 1 },
				{ start: 7, end: 8 },
			]),
		).toBeUndefined()
		expect(findAnchoredNumber('rate, term 7', rate, [{ start: 11, end: 12 }])).toBeUndefined()
		expect(
			findAnchoredNumber('rate 5 and term 7', { start: 11, end: 15 }, [
				{ start: 5, end: 6 },
				{ start: 16, end: 17 },
			])?.index,
		).toBe(1)
		expect(findAnchoredNumber('rate 1,200 today', rate, [{ start: 5, end: 10 }])?.index).toBe(0)
		expect(findAnchoredNumber('rate 1.5 today', rate, [{ start: 5, end: 8 }])?.index).toBe(0)
		expect(findAnchoredNumber('rate: 6', rate, [{ start: 6, end: 7 }])?.index).toBe(0)
		expect(findAnchoredNumber('rate', rate, [])).toBeUndefined()
	})

	it('`findFieldDescription` reads through optional and nullable', () => {
		const shape = objectShape({
			a: numberShape({ description: 'A?' }),
			b: optionalShape(numberShape({ description: 'B?' })),
			c: nullableShape(numberShape({ description: 'C?' })),
			d: numberShape(),
		})
		expect(findFieldDescription(shape, 'a')).toBe('A?')
		expect(findFieldDescription(shape, 'b')).toBe('B?')
		expect(findFieldDescription(shape, 'c')).toBe('C?')
		expect(findFieldDescription(shape, 'd')).toBeUndefined()
		expect(findFieldDescription(shape, 'absent')).toBeUndefined()
	})

	it('`collectShapeDefaults` answers only what the door would fill given the subject so far', () => {
		const shape = objectShape({
			a: optionalShape(numberShape(), { default: 1 }),
			b: optionalShape(objectShape({ c: optionalShape(numberShape(), { default: 2 }) })),
			d: objectShape({ e: optionalShape(numberShape(), { default: 3 }) }),
		})
		expect(collectShapeDefaults(shape, {})).toEqual([{ field: ['a'], value: 1 }])
		expect(collectShapeDefaults(shape, { a: 9 })).toEqual([])
		expect(collectShapeDefaults(shape, { a: 9, b: {} })).toEqual([{ field: ['b', 'c'], value: 2 }])
		expect(collectShapeDefaults(shape, { a: 9, d: { e: 5 } })).toEqual([])
		expect(collectShapeDefaults(shape, { a: 9, d: {} })).toEqual([{ field: ['d', 'e'], value: 3 }])
		expect(collectShapeDefaults(shape, { a: undefined })).toEqual([{ field: ['a'], value: 1 }])
	})

	it('`collectShapeDefaults` walks objects and stops at a default', () => {
		const shape = objectShape({
			a: optionalShape(numberShape(), { default: 1 }),
			b: optionalShape(numberShape()),
			c: objectShape({ d: optionalShape(numberShape(), { default: 2 }) }),
			e: optionalShape(objectShape({ f: numberShape() }), { default: { f: 3 } }),
			g: nullableShape(objectShape({ h: optionalShape(numberShape(), { default: 4 }) })),
			i: arrayShape(numberShape()),
		})
		expect(collectShapeDefaults(shape)).toEqual([
			{ field: ['a'], value: 1 },
			{ field: ['c', 'd'], value: 2 },
			{ field: ['e'], value: { f: 3 } },
			{ field: ['g', 'h'], value: 4 },
		])
	})

	it('`settleEntities` takes the admitted value and adds what the door filled', () => {
		const settled = settleEntities(
			[{ ...entity, name: 'code', value: 42 }],
			[
				{ entity: 'code', aliases: [], field: 'code' },
				{ entity: 'length', aliases: [], field: 'term' },
			],
			{
				subject: { code: '42', term: 12, extra: { rate: 3 } },
				faults: [],
				repairs: [],
				defaulted: ['term', ['extra', 'rate']],
				refusals: [],
			},
		)
		expect(settled).toEqual([
			{ ...entity, name: 'code', value: '42' },
			{ name: 'length', value: 12, provenance: { category: 'default' }, confidence: 1 },
			{
				name: 'extra.rate',
				field: ['extra', 'rate'],
				value: 3,
				provenance: { category: 'default' },
				confidence: 1,
			},
		])
	})

	it('`settleEntities` leaves what a refusal saw alone', () => {
		const entities = [entity]
		expect(
			settleEntities(entities, [], {
				faults: [],
				repairs: [],
				defaulted: [],
				refusals: [{ cause: 'definition' }],
			}),
		).toBe(entities)
	})

	it('`settleEntities` keeps the entity itself when nothing changed', () => {
		const settled = settleEntities([entity], [], {
			subject: { age: 25 },
			faults: [],
			repairs: [],
			defaulted: [],
			refusals: [],
		})
		expect(settled[0]).toBe(entity)
	})

	it('`scanRecipeShape` reads the shape, what is mapped, and what is computed', () => {
		const recipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'age', aliases: [], field: 'age' },
				{ entity: 'agee', aliases: [], field: 'agee' },
			],
			computations: [{ field: 'total', expression: createConstant(1) }],
			shape: objectShape({ age: numberShape() }),
		})
		expect(scanRecipeShape(recipe)).toEqual([
			'Field "agee" is mapped, and the shape does not declare it',
			'Field "total" is computed, and the shape does not declare it',
		])
		expect(scanRecipeShape(buildInterpretRecipe({ shape: numberShape() }))).toEqual(
			expect.arrayContaining(['Shape must describe an object']),
		)
		expect(scanRecipeShape(buildInterpretRecipe())).toEqual([])
	})

	it('`assertRecipe` throws DEFINITION with what is wrong, and passes what stands', () => {
		expect(() => assertRecipe(buildInterpretRecipe())).not.toThrow()
		const malformed = captureError(() => assertRecipe({ id: 'r' }))
		expect(isInterpretError(malformed) ? malformed.code : undefined).toBe('DEFINITION')
		const invalid = captureError(() =>
			assertRecipe(buildInterpretRecipe({ shape: objectShape({ other: numberShape() }) })),
		)
		expect(isInterpretError(invalid) ? invalid.context : undefined).toEqual({
			errors: [
				'Field "value" is mapped, and the shape does not declare it',
				'Field "other" is required, and no mapping or computation fills it',
			],
		})
	})
})

describe('choosing a recipe asks rather than picks', () => {
	const actions = { calculate: 'compute', check: 'verify', constructor: 'build' }
	const domains = { rating: ['rate'], lending: ['loan'] }

	it('`classifyIntent` names no domain when two are named, and no action when two are named', () => {
		expect(classifyIntent('calculate the rate of a loan', actions, domains)).toEqual({
			action: 'compute',
			confidence: 0.5,
		})
		expect(classifyIntent('calculate the loan rate rate', actions, domains)).toEqual({
			action: 'compute',
			confidence: 0.5,
		})
		expect(classifyIntent('calculate and check the rate', actions, domains)).toEqual({
			domain: 'rating',
			confidence: 0.5,
		})
	})

	it("`classifyIntent` reads only a vocabulary's own keys", () => {
		expect(classifyIntent('tostring please', {}, {})).toEqual({ confidence: 0 })
		expect(classifyIntent('constructor', {}, {})).toEqual({ confidence: 0 })
		expect(classifyIntent('constructor', actions, {})).toEqual({ action: 'build', confidence: 0.5 })
	})

	it('`matchRecipe` refuses an action alone, however few recipes answer it', () => {
		const recipe = buildInterpretRecipe()
		expect(matchRecipe({ action: 'calculate', confidence: 0.5 }, [recipe], 0.3)).toBeUndefined()
	})

	it('`matchRecipe` refuses a domain no recipe holds, whatever action matches', () => {
		const recipe = buildInterpretRecipe({ domain: 'claims', intents: ['compute'] })
		const intent = { action: 'compute', domain: 'rating', confidence: 1 }
		expect(matchRecipe(intent, [recipe], 0.3)).toBeUndefined()
	})

	it('`matchRecipe` takes a domain alone when one recipe holds it', () => {
		const recipe = buildInterpretRecipe()
		expect(matchRecipe({ domain: 'arithmetic', confidence: 0.5 }, [recipe], 0.3)).toBe(recipe)
	})

	it('`matchRecipe` refuses a tie for the best score', () => {
		const first = buildInterpretRecipe({ id: 'first' })
		const second = buildInterpretRecipe({ id: 'second' })
		const intent = { action: 'calculate', domain: 'arithmetic', confidence: 1 }
		expect(matchRecipe(intent, [first, second], 0.3)).toBeUndefined()
		const elsewhere = buildInterpretRecipe({ id: 'third', intents: ['other'] })
		expect(matchRecipe(intent, [first, elsewhere], 0.3)).toBe(first)
	})
})

describe('a recipe that cannot work', () => {
	it('`scanRecipeShape` names a required field nothing fills', () => {
		const recipe = buildInterpretRecipe({
			mappings: [],
			shape: objectShape({ age: numberShape(), terms: objectShape({ rate: numberShape() }) }),
		})
		expect(scanRecipeShape(recipe)).toEqual([
			'Field "age" is required, and no mapping or computation fills it',
			'Field "terms.rate" is required, and no mapping or computation fills it',
		])
	})

	it('`scanRecipeShape` takes a mapping above or below a required field', () => {
		const below = buildInterpretRecipe({
			mappings: [{ entity: 'rate', aliases: [], field: ['terms', 'rate'] }],
			shape: objectShape({ terms: objectShape({ rate: numberShape() }) }),
		})
		const above = buildInterpretRecipe({
			mappings: [{ entity: 'terms', aliases: [], field: 'terms' }],
			shape: objectShape({ terms: objectShape({ rate: numberShape() }) }),
		})
		expect(scanRecipeShape(below)).toEqual([])
		expect(scanRecipeShape(above)).toEqual([])
	})

	it('`scanRecipeShape` names a variable nothing fills, and takes an element of a field', () => {
		const typo = buildInterpretRecipe({
			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			computations: [{ field: 'total', expression: createVariable('valuee') }],
		})
		expect(scanRecipeShape(typo)).toEqual([
			'Computation of "total" reads "valuee", which nothing fills',
		])
		const element = buildInterpretRecipe({
			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			computations: [{ field: 'total', expression: createVariable('value.0') }],
		})
		expect(scanRecipeShape(element)).toEqual([])
		const defaulted = buildInterpretRecipe({
			mappings: [],
			computations: [{ field: 'total', expression: createVariable('rate') }],
			shape: objectShape({
				rate: optionalShape(numberShape(), { default: 2 }),
				total: numberShape(),
			}),
		})
		expect(scanRecipeShape(defaulted)).toEqual([])
	})

	it('`scanRecipeShape` names a shape that does not compile', () => {
		const recipe = buildInterpretRecipe({ mappings: [], shape: UNCOMPILABLE_SHAPE })
		const errors = scanRecipeShape(recipe)
		expect(errors).toHaveLength(1)
		expect(errors[0]).toContain('Shape does not compile')
	})

	it('`collectRequiredFields` reads through nullable, and leaves optional and open keys out', () => {
		expect(
			collectRequiredFields(
				objectShape({
					a: numberShape(),
					b: optionalShape(numberShape()),
					c: nullableShape(numberShape()),
					d: objectShape({ e: optionalShape(numberShape()) }),
				}),
			),
		).toEqual(['a', 'c', 'd'])
		expect(collectRequiredFields(OPEN_SHAPE)).toEqual([])
	})

	it('`matchesFilledField` takes the field, one above it, or one inside it, and never a near name', () => {
		expect(matchesFilledField('a', ['a'])).toBe(true)
		expect(matchesFilledField('a.b', ['a'])).toBe(true)
		expect(matchesFilledField('a', ['a.b'])).toBe(true)
		expect(matchesFilledField('a', ['ab'])).toBe(false)
		expect(matchesFilledField('a', [])).toBe(false)
	})
})

describe('reading what a text holds beside a recipe', () => {
	it('`resolveExpression` reads no bound name from the prototype', () => {
		expect(resolveExpression(createVariable('constructor'), {})).toBeUndefined()
		expect(resolveExpression(createVariable('toString'), {})).toBeUndefined()
	})

	it('`digestValue` reads a bigint rather than throwing', () => {
		expect(digestValue({ a: 1n })).toBe(digestValue({ a: 1n }))
		expect(digestValue({ a: 1n })).not.toBe(digestValue({ a: 2n }))
	})

	it('`findUnclaimedNumbers` sets aside what belongs to no quantity', () => {
		expect(findUnclaimedNumbers(scanNumbers('in 2019, 40 hours'), [])).toEqual([40])
		expect(findUnclaimedNumbers(scanNumbers('call me at 5551234 about 40 hours'), [])).toEqual([40])
		expect(findUnclaimedNumbers(scanNumbers('call 555-0142 about 40 hours'), [])).toEqual([
			'555-0142',
			40,
		])
	})
})

describe('building on an interpretation', () => {
	const recipe = buildTermsRecipe()

	it('`amendEntities` keeps what the text and the interpretation both state, then what is supplied', () => {
		const held = [
			buildStatedEntity('age', 99),
			buildStatedEntity('gone', 1),
			buildProposedEntity('plan', 'gold'),
			{ ...buildStatedEntity('base', 2), provenance: { category: 'subject' } as const },
			buildCarriedEntity('score', 700),
			{ ...buildStatedEntity('term', 12), provenance: { category: 'default' } as const },
			{ ...buildStatedEntity('sum', 24), provenance: { category: 'computed' } as const },
		]
		const assigned = [buildStatedEntity('age', 25), buildStatedEntity('fresh', 3)]
		expect(amendEntities(held, assigned, {}, recipe)).toEqual([
			buildStatedEntity('age', 25),
			buildProposedEntity('plan', 'gold'),
			held[3],
		])
		expect(
			amendEntities(
				held,
				assigned,
				{ entities: [{ name: 'plan', value: 'base' }], removed: ['age', 'base'] },
				recipe,
			),
		).toEqual([buildProposedEntity('plan', 'base')])
	})

	it('`amendEntities` takes each of two values stated under one name in turn', () => {
		const assigned = [buildStatedEntity('age', 1), buildStatedEntity('age', 2)]
		expect(amendEntities(assigned, assigned, {}, recipe)).toEqual(assigned)
		expect(amendEntities(assigned.slice(0, 1), assigned, {}, recipe)).toEqual([assigned[0]])
	})

	it('`findNamedField` finds what the recipe computes or defaults, and no mapped or other name', () => {
		expect(findNamedField('terms.total', recipe)).toEqual(['terms', 'total'])
		expect(findNamedField('terms', recipe)).toEqual(['terms'])
		expect(findNamedField('age', recipe)).toBeUndefined()
		expect(findNamedField('colour', recipe)).toBeUndefined()
		for (const key of TRICKY_KEYS) expect(findNamedField(key, recipe)).toBeUndefined()
	})

	it('`collectClaims` keeps an anchor’s claim while its name stands, and adds each proposed value once', () => {
		const age = buildStatedEntity('age', 25)
		const term = buildStatedEntity('term', 12)
		const older = buildProposedEntity('age', 30)
		const same = buildProposedEntity('age', 25)
		const plan = buildProposedEntity('plan', 25)
		expect(collectClaims([age, term], [age, term])).toEqual([age, term])
		expect(collectClaims([age, term], [age])).toEqual([age])
		expect(collectClaims([age], [older])).toEqual([age, older])
		expect(collectClaims([age], [same])).toEqual([age])
		expect(collectClaims([age], [age, plan])).toEqual([age, plan])
		expect(collectClaims([], [plan])).toEqual([plan])
		expect(
			collectClaims([buildStatedEntity('list', [1, 2])], [buildProposedEntity('list', [1, 2])]),
		).toEqual([buildStatedEntity('list', [1, 2])])
	})

	it('`assertInterpretation` refuses what is none, and names what it received', () => {
		expect(() => assertInterpretation(buildInterpretation())).not.toThrow()
		for (const value of [null, 'text', [], {}, ...createHostileValues()]) {
			const error = captureError(() => assertInterpretation(value))
			expect(isInterpretError(error) && error.code).toBe('INTERPRETATION')
		}
		const error = captureError(() => assertInterpretation({}))
		expect(isInterpretError(error) && error.message).toBe(
			'Expected an interpretation, as interpret() or amend() returns one; received object',
		)
	})
})

describe('T31: a glossary merged over another', () => {
	const { base, incoming, merged } = MERGED_GLOSSARY

	it('lets the incoming word win, one word at a time, in every table', () => {
		const result = mergeGlossary(base, incoming)
		expect(result).toEqual(merged)
		const tables = [
			'labels',
			'units',
			'values',
			'formats',
			'predicates',
			'scopes',
			'phrases',
			'templates',
		] as const
		expect(Object.keys(result).toSorted()).toEqual(tables.toSorted())
		for (const table of tables) {
			const under = new Set(Object.keys(base[table] ?? {}))
			const over = new Set(Object.keys(incoming[table] ?? {}))
			expect([under.isSubsetOf(over), over.isSubsetOf(under)]).toEqual([false, false])
			expect(under.intersection(over).size).toBeGreaterThan(0)
			expect(result[table]).not.toEqual(base[table])
			expect(result[table]).not.toEqual(incoming[table])
		}
		expect([base, incoming, result].map(isGlossary)).toEqual([true, true, true])
	})

	it('mutates neither, shares no table with either, and is frozen throughout', () => {
		const under = structuredClone(base)
		const over = structuredClone(incoming)
		const result = mergeGlossary(under, over)
		expect([under, over]).toEqual([base, incoming])
		expect(
			mergeGlossary(freezeFixture(structuredClone(base)), freezeFixture(structuredClone(incoming))),
		).toEqual(merged)
		for (const source of [under, over]) {
			Object.assign(source.labels, { cost: 'changed', age: 'changed', guests: 'changed' })
			Object.assign(source.formats?.foot ?? {}, { maximumFractionDigits: 9 })
			Object.assign(source.formats?.euro ?? {}, { currency: 'GBP' })
			Object.assign(source.phrases?.tiers ?? {}, { gold: 'changed', base: 'changed' })
			Object.assign(source.phrases?.moods ?? {}, { calm: 'changed' })
			Object.assign(source.phrases?.sizes ?? {}, { small: 'changed' })
			Object.assign(source.templates ?? {}, { intro: 'changed', close: 'changed' })
		}
		expect(result).toEqual(merged)
		expect(
			[result, ...Object.values(result), ...Object.values(result.phrases ?? {})].every((table) =>
				Object.isFrozen(table),
			),
		).toBe(true)
		expect(Object.values(result.formats ?? {}).every((format) => Object.isFrozen(format))).toBe(
			true,
		)
	})

	it('leaves out a table neither holds, and takes one that either holds alone', () => {
		expect(mergeGlossary({ labels: {} }, { labels: {} })).toEqual({ labels: {} })
		expect(mergeGlossary({ labels: {} }, incoming)).toEqual(incoming)
		expect(mergeGlossary(base, { labels: {} })).toEqual(base)
		expect(mergeTable()).toBeUndefined()
		expect(mergeTable({ a: 1 })).toEqual({ a: 1 })
		expect(mergeTable(undefined, { a: 2 })).toEqual({ a: 2 })
	})

	it('merges a word under any key as that key alone', () => {
		for (const key of TRICKY_KEYS) {
			const words = Object.fromEntries([[key, 'Incoming']])
			const under = { labels: Object.fromEntries([[key, 'Base']]), phrases: { table: words } }
			const result = mergeGlossary(under, {
				labels: words,
				phrases: Object.fromEntries([[key, { calm: 'Calm' }]]),
			})
			expect(Object.entries(result.labels)).toEqual([[key, 'Incoming']])
			expect(Object.entries(result.phrases ?? {})).toEqual([
				['table', words],
				[key, { calm: 'Calm' }],
			])
			expect(Object.getPrototypeOf(result.labels)).toBe(Object.prototype)
		}
	})
})

describe('a refusal’s words', () => {
	const refusal = {
		cause: 'source',
		path: ['base'],
		group: 'rates',
		factor: 'room',
		field: ['booking', 'room'],
		actual: 'loft',
	} as const
	const factor = createLookupFactor('room', 'room', {}, { name: 'Room rate' })
	const definition = createQuantitativeDefinition('quote', 'Quote', [
		createFactorGroup('rates', 'sum', [factor], { name: 'Rates' }),
	])
	const narrator = createNarrator()
	const plain = new Intl.NumberFormat('en-US', { useGrouping: false })

	it('`collectRefusedParts` names each part as its definition does, and by its id where none does', () => {
		expect(collectRefusedParts(refusal, definition)).toEqual([
			{ id: 'base', name: 'base' },
			{ part: 'group', id: 'rates', name: 'Rates' },
			{ part: 'factor', id: 'room', name: 'Room rate' },
		])
		const bare = [
			{ id: 'base', name: 'base' },
			{ part: 'group', id: 'rates', name: 'rates' },
			{ part: 'factor', id: 'room', name: 'room' },
		]
		expect(collectRefusedParts(refusal)).toEqual(bare)
		expect(collectRefusedParts(refusal, createLogicalDefinition('l', 'L', []))).toEqual(bare)
		const rule = createRule('r', [], createAtom('x', 'equals', true), { name: 'R' })
		const equation = createEquation('e', createVariable('x'), createConstant(1), 'x', { name: 'E' })
		const deduction = createDeduction('d', [], createFact('c', 'p', []), { name: 'D' })
		expect([
			collectRefusedParts({ cause: 'order', rule: 'r' }, createLogicalDefinition('l', 'L', [rule])),
			collectRefusedParts(
				{ cause: 'unsolved', equation: 'e' },
				createSymbolicDefinition('s', 'S', [equation]),
			),
			collectRefusedParts(
				{ cause: 'thrown', deduction: 'd' },
				createDeductiveDefinition('d', 'D', [], [deduction]),
			),
			collectRefusedParts({ cause: 'definition', index: 2 }, definition),
		]).toEqual([
			[{ part: 'rule', id: 'r', name: 'R' }],
			[{ part: 'equation', id: 'e', name: 'E' }],
			[{ part: 'deduction', id: 'd', name: 'D' }],
			[],
		])
	})

	it('`refusalToSource` holds the refusal beside the ids of its parts', () => {
		expect(refusalToSource(refusal)).toEqual({ group: 'rates', factor: 'room', refusal })
		const parts = { rule: 'r', equation: 'e', deduction: 'd' } as const
		expect(refusalToSource({ cause: 'thrown', ...parts })).toEqual({
			...parts,
			refusal: { cause: 'thrown', ...parts },
		})
		expect(refusalToSource({ cause: 'depth', depth: 1 })).toEqual({
			refusal: { cause: 'depth', depth: 1 },
		})
	})

	it('`findRefusedValue` states no number that could not be used', () => {
		const stated = REASON_REFUSAL_CAUSES.filter(
			(cause) => findRefusedValue({ cause, actual: 5 }) === 5,
		)
		expect(REASON_REFUSAL_CAUSES.filter((cause) => !stated.includes(cause))).toEqual([
			'value',
			'operator',
		])
		expect(findRefusedValue({ cause: 'source' })).toBeUndefined()
	})

	it('`collectRefusalGaps` asks the words of the field or the key the sentence prints', () => {
		const formats = new Set(['count'])
		const label = { word: 'label', field: 'n' }
		const cases: ReadonlyArray<readonly [ReasonRefusal, readonly unknown[]]> = [
			[{ cause: 'source', field: 'n', actual: 5 }, [label, { word: 'unit', field: 'n' }]],
			[{ cause: 'source', field: 'n', actual: 'a' }, [label]],
			[{ cause: 'conflict', key: 'n', actual: 5 }, [label, { word: 'unit', field: 'n' }]],
			[{ cause: 'value', key: 'n', actual: 5 }, [label]],
			[{ cause: 'supplied', key: 'n' }, [label]],
			[{ cause: 'depth', depth: 5 }, []],
		]
		for (const [held, gaps] of cases) {
			expect(collectRefusalGaps(held, { labels: {} }, formats)).toEqual(gaps)
			const worded = { labels: { n: 'N' }, units: { n: 'count' } }
			expect(collectRefusalGaps(held, worded, formats)).toEqual([])
		}
	})

	it('`renderRefusal` names the parts, the entry, and what the refusal holds, and nothing more', () => {
		const cases: ReadonlyArray<readonly [ReasonRefusal, readonly string[], string]> = [
			[
				refusal,
				['Base', 'Rates', 'Room rate'],
				'Base, Rates: Room rate has no entry for the value it read (booking.room: loft)',
			],
			[refusal, [], 'the run has no entry for the value it read (booking.room: loft)'],
			[{ cause: 'silent' }, ['Base'], 'Base failed and gave no reason'],
			[
				{ cause: 'definition', index: 1 },
				['Rates'],
				'Rates: entry 2 has a part missing or written in a form that cannot be used',
			],
			[
				{ cause: 'definition', index: 999 },
				[],
				'entry 1000 has a part missing or written in a form that cannot be used',
			],
			[
				{ cause: 'definition', index: Number.NaN },
				[],
				'the run has a part missing or written in a form that cannot be used',
			],
			[
				{ cause: 'depth', depth: 5000 },
				[],
				'the run did not settle in the passes it was allowed (passes allowed: 5000)',
			],
			[
				{ cause: 'depth', depth: Number.POSITIVE_INFINITY },
				[],
				'the run did not settle in the passes it was allowed',
			],
			[
				{ cause: 'operator', field: 'n', operator: 'odd', actual: Number.NaN },
				['R'],
				'R uses an operation that is not known (n; and "odd")',
			],
			// Every other cause's operator is one the engine knows, so it is no reason.
			[
				{ cause: 'comparison', key: 'n', operator: 'above', actual: null },
				['R'],
				'R compares what a rule decides in a way that cannot be answered (n: none)',
			],
			[{ cause: 'unsolved', key: 'n', operator: 'power' }, ['E'], 'E could not be solved (n)'],
			[
				{ cause: 'value', key: 'n', actual: Number.NaN },
				['E'],
				'E did not give a finite number (n)',
			],
			[{ cause: 'value', actual: null }, ['E'], 'E did not give a finite number'],
			[{ cause: 'thrown', message: 'no "way"' }, ['R'], 'R failed while it ran ("no "way"")'],
			[{ cause: 'thrown', message: '' }, ['R'], 'R failed while it ran ("")'],
			[
				{ cause: 'unread', field: ['outcome', 'total'] },
				['Limits', 'Big'],
				'Limits: Big could not read a value that the run itself supplies (outcome.total)',
			],
		]
		for (const [held, parts, text] of cases) {
			expect(renderRefusal(held, parts, narrator, plain)).toBe(text)
		}
	})

	it('`matchesNestedRefusal` finds a part’s own refusal under its path, and no other', () => {
		const own = { cause: 'source', path: ['rent'], actual: [1] } as const
		const nested = { ...own, path: ['rating', 'rent'] }
		expect(matchesNestedRefusal(nested, 'rating', [{ cause: 'depth' }, own])).toBe(true)
		expect(matchesNestedRefusal({ cause: 'depth', path: ['a'] }, 'a', [{ cause: 'depth' }])).toBe(
			true,
		)
		expect(matchesNestedRefusal(nested, 'qualification', [own])).toBe(false)
		expect(matchesNestedRefusal({ ...nested, actual: [2] }, 'rating', [own])).toBe(false)
		expect(matchesNestedRefusal({ cause: 'depth' }, 'rating', [{ cause: 'depth' }])).toBe(false)
		expect(matchesNestedRefusal(nested, 'rating', [])).toBe(false)
	})
})

describe('T30: an account projected', () => {
	const accounts = collectFixtureAccounts()

	it('is a family account’s own JSON where its evidence is plain', () => {
		const family = collectFamilyAccounts()
		expect(family.length + accounts.length).toBeGreaterThan(400)
		for (const account of family) {
			expect(projectAccount(account)).toEqual(JSON.parse(JSON.stringify(account)))
		}
	})

	it('is the account’s own JSON where its evidence is plain, at any depth', () => {
		expect(accounts.length).toBeGreaterThan(300)
		for (const account of accounts) {
			expect(projectAccount(account)).toEqual(JSON.parse(JSON.stringify(account)))
		}
		const chain = buildRuleChain(300)
		const account = createNarrator().narrate(
			chain,
			createLogicalReasoner().reason({ seed: true }, chain),
		)
		expect(projectAccount(account)).toEqual(JSON.parse(JSON.stringify(account)))
	})

	it('holds a non-finite number as null, and omits what JSON does not hold', () => {
		const projected = EVIDENCE_VALUES.map((value) =>
			projectAccountLine(
				buildAccountLine({
					role: 'reason',
					text: 'n',
					source: {
						check: { field: 'n', operator: 'equals', value },
						result: {
							check: { field: 'n', operator: 'equals', value },
							state: 'unread',
							actual: value,
						},
						refusal: { cause: 'source', actual: value },
					},
				}),
			),
		)
		expect(
			projected.map((line) => (isRecord(line) && isRecord(line.source) ? line.source : line)),
		).toEqual(
			[
				{ value: null },
				{ value: null },
				{},
				{ value: null },
				{},
				{},
				{},
				{ value: [null, null, 'a'] },
				{ value: { kept: 1, nested: { count: null } } },
			].map((held) => ({
				check: { field: 'n', operator: 'equals', ...held },
				result: {
					check: { field: 'n', operator: 'equals', ...held },
					state: 'unread',
					...('value' in held ? { actual: held.value } : {}),
				},
				refusal: { cause: 'source', ...('value' in held ? { actual: held.value } : {}) },
			})),
		)
	})

	it('spends one budget on each value, so a vast one starves no line around it', () => {
		const vast = Array.from({ length: 40 }).reduce<unknown>((inner) => [inner, inner], 1)
		const line = buildAccountLine({
			role: 'reason',
			text: 'n',
			source: { check: { field: 'n', operator: 'equals', value: vast } },
			lines: [buildAccountLine({ role: 'step', text: 'kept' })],
		})
		const account = { id: 'a', name: 'A', lines: [line, line] }
		expect(isAccount(projectAccount(account))).toBe(true)
		expect(isAccount(account)).toBe(true)
	})
})

describe('matchesAccountLines', () => {
	it('reads each level once, refuses a cycle, and stops past the guard’s depth', () => {
		const leaf = buildAccountLine({ role: 'step', text: 'leaf' })
		const shared = Array.from({ length: 60 }).reduce<AccountLine>(
			(inner) => ({ ...leaf, lines: [inner, inner] }),
			leaf,
		)
		expect(matchesAccountLines([shared])).toBe(true)
		expect(matchesAccountLines([])).toBe(true)
		const cycle: { lines: unknown[] } = { ...leaf, lines: [] }
		cycle.lines.push(cycle, cycle)
		expect(matchesAccountLines([cycle])).toBe(false)
		const deep = Array.from({ length: GUARD_DEPTH_LIMIT - 1 }).reduce<AccountLine>(
			(inner) => ({ ...leaf, lines: [inner] }),
			leaf,
		)
		expect(matchesAccountLines([deep])).toBe(true)
		expect(matchesAccountLines([{ ...leaf, lines: [deep] }])).toBe(false)
		expect(matchesAccountLines([{ ...leaf, lines: [{ ...leaf, role: 'other' }] }])).toBe(false)
	})
})

describe('read-back helpers', () => {
	it('compares finite numbers within tolerance including optional percent scaling', () => {
		expect(matchesTolerance(10, 10)).toBe(true)
		expect(matchesTolerance(10, 10 + 1e-10)).toBe(true)
		expect(matchesTolerance(10, 10.01)).toBe(false)
		expect(matchesTolerance(5, 0.05, true)).toBe(true)
		expect(matchesTolerance(5, 0.05, false)).toBe(false)
	})

	it('collects finite numbers without exponential or infinite walks on shared or cyclic graphs', () => {
		const shared = { amount: 42 }
		expect(collectFiniteNumbers({ first: shared, second: shared, bad: Number.NaN })).toEqual([42])
		const cyclic: Record<string, unknown> = { value: 7 }
		cyclic.self = cyclic
		expect(collectFiniteNumbers(cyclic)).toEqual([7])
		const dag = Array.from({ length: 10 }).reduce<unknown>((inner) => [inner, inner], [3])
		expect(collectFiniteNumbers(dag)).toEqual([3])
	})

	it('matches grounded and field numbers within tolerance including percent scaling', () => {
		const percentEntry = {
			raw: '5%',
			start: 0,
			end: 2,
			value: 5,
			percent: true,
			sentence: 0,
			segment: 0,
		}
		expect(matchesGroundedNumber(percentEntry, [0.05])).toBe(true)
		expect(matchesGroundedNumber(percentEntry, [0.1])).toBe(false)
		expect(matchesGroundedNumber({ raw: 'x', start: 0, end: 1, sentence: 0, segment: 0 }, [])).toBe(
			true,
		)
		expect(matchesFieldNumber(percentEntry, { values: [0.05], numbers: [5] })).toBe(true)
		expect(matchesFieldNumber(percentEntry, { values: [0.2], numbers: [20] })).toBe(false)
	})

	it('extracts pushdown read-back scopes and locates whole-phrase Unicode spans on word boundaries', () => {
		const text = 'Age is 30 (minimum 18). Cost is $900.00; Status: open'
		const scopes = extractReadbackScopes(text)
		expect(scopes.map((scope) => text.slice(scope.start, scope.end))).toEqual([
			'Age is 30 (minimum 18)',
			'Cost is $900.00',
			'Status: open',
		])
		expect(scopes[0]?.scopes[0]?.scopes.map((aside) => text.slice(aside.start, aside.end))).toEqual(
			['(minimum 18)'],
		)
		expect(findPhraseSpans('Detail method details methodology', 'detail')).toEqual([
			{ start: 0, end: 6 },
		])
		expect(findPhraseSpans('Detail method details methodology', 'method')).toEqual([
			{ start: 7, end: 13 },
		])
		expect(findPhraseSpans('Bootslänge ist 12,5', 'Bootslänge')).toEqual([{ start: 0, end: 10 }])
	})

	it('computes anchor-to-number bindings by unique propagation and shortest distance', () => {
		const firstNumber = { raw: '10', start: 5, end: 7, value: 10, sentence: 0, segment: 0 }
		const secondNumber = { raw: '20', start: 15, end: 17, value: 20, sentence: 0, segment: 0 }
		const claims = computeAnchorClaims([
			{
				index: 0,
				anchor: { start: 0, end: 3 },
				candidates: [
					{ index: 0, number: firstNumber, gap: 2 },
					{ index: 1, number: secondNumber, gap: 12 },
				],
			},
			{
				index: 1,
				anchor: { start: 10, end: 13 },
				candidates: [{ index: 1, number: secondNumber, gap: 2 }],
			},
		])
		expect(claims.map((claim) => [claim.anchor.start, claim.number.value])).toEqual([
			[10, 20],
			[0, 10],
		])
	})

	it('combines polarity flags and scopes predicate negations without tripping on leading phrases', () => {
		expect(combineReadbackPolarity(true, false)).toBe('matched')
		expect(combineReadbackPolarity(true, true)).toBe('ambiguous')
		expect(combineReadbackPolarity(false, true)).toBe('inverted')
		expect(combineReadbackPolarity(false, false)).toBe('missing')
		expect(hasNegationBefore('Loan review does not hold', 21)).toBe(true)
		expect(hasNegationBefore('Loan review fails to hold', 21)).toBe(true)
		expect(hasNegationBefore('Stay quote is not $40.00', 18)).toBe(true)
		expect(hasNegationBefore('With no debt on file the loan holds', 30)).toBe(false)
		expect(hasNegationBefore('With no debt it holds', 16)).toBe(false)
		expect(hasNegationBefore('Stay quote gave no answer', 19)).toBe(true)
	})

	it('collects findings from qualification and program results and returns empty for reason results', () => {
		const definition = createLogicalDefinition('d', 'D', [])
		const reasonResult = createLogicalReasoner().reason({}, definition)
		expect(collectFamilyFindings(reasonResult)).toEqual([])
		expect(
			collectFamilyFindings({
				id: 'q',
				name: 'Q',
				success: true,
				eligibility: 'eligible',
				scopes: {},
				findings: [],
				derivations: [],
				refusals: [],
				faults: [],
			}),
		).toEqual([])
	})
})

describe('scanVariants', () => {
	it('freezes and validates every shipped register lexicon and variant pool', () => {
		expect(Object.isFrozen(NARRATOR_REGISTERS)).toBe(true)
		expect(Object.isFrozen(REGISTER_LEXICONS)).toBe(true)
		expect(Object.isFrozen(REGISTER_VARIANTS)).toBe(true)
		for (const register of NARRATOR_REGISTERS) {
			expect(Object.isFrozen(REGISTER_LEXICONS[register])).toBe(true)
			expect(Object.isFrozen(REGISTER_VARIANTS[register])).toBe(true)
			expect(scanLexicon(REGISTER_LEXICONS[register])).toEqual([])
			expect(scanVariants(REGISTER_VARIANTS[register])).toEqual([])
		}
	})

	it('reports non-records, unknown frames, empty pools, unoffered slots, omitted slots, and non-rotatable frames', () => {
		expect(scanVariants('not-a-record')).toEqual([
			'The frame variants are not plain data: cloneJSONRecord: value is not a plain record',
		])
		expect(scanVariants({ 'unknown.frame': ['text'] })).toEqual([
			'variants."unknown.frame" is not a frame of the lexicon',
		])
		expect(scanVariants({ 'value.quoted': ['"{{value}}"'] })).toEqual([
			'variants."value.quoted" does not support variant rotation; override frames."value.quoted" in lexicon instead',
		])
		expect(scanVariants({ 'fact.equal': [] })).toEqual([
			'variants."fact.equal" is not a non-empty list of frames',
		])
		expect(scanVariants({ 'fact.equal': '{{label}} is {{actual}}' })).toEqual([
			'variants."fact.equal" is not a non-empty list of frames',
		])
		expect(scanVariants({ 'fact.equal': ['{{label}}\n{{actual}}'] })).toEqual([
			'variants."fact.equal".0 holds a line break',
		])
		expect(scanVariants({ 'fact.equal': [42] })).toEqual(['variants."fact.equal".0 is not text'])
		expect(scanVariants({ 'fact.equal': ['{{label}}'] })).toEqual([
			'variants."fact.equal".0 omits the required slot "actual"',
		])
		expect(scanVariants({ 'fact.compared': ['{{label}} {{actual}} {{comparison}}'] })).toEqual([
			'variants."fact.compared".0 omits the required slot "expected"',
		])
		expect(scanVariants({ 'result.outcome': ['{{name}}'] })).toEqual([
			'variants."result.outcome".0 omits the required slot "outcome"',
		])
		expect(scanVariants({ 'rule.settled': ['{{name}} {{verdict}} {{rule}}'] })).toEqual([
			'variants."rule.settled".0 names the slot "rule", and it offers name, verdict',
		])
		const protoInput: unknown = JSON.parse('{"__proto__":["{{label}} is {{actual}}"]}')
		expect(scanVariants(protoInput)).toEqual(['variants.__proto__ is not a frame of the lexicon'])
		expect(scanVariants({ constructor: ['{{label}} is {{actual}}'] })).toEqual([
			'variants.constructor is not a frame of the lexicon',
		])
	})
})

describe('resolveRegister', () => {
	it('defaults omitted register to standard, accepts shipped registers, and rejects unknown names', () => {
		expect(resolveRegister()).toBe('standard')
		for (const register of NARRATOR_REGISTERS) {
			expect(resolveRegister(register)).toBe(register)
		}
		const error = captureError(() => invokeUnchecked(undefined, resolveRegister, ['casual']))
		expect(isInterpretError(error) && error.code === 'LEXICON').toBe(true)
		expect(isInterpretError(error) && error.context).toEqual({
			findings: ['register "casual" is not one of standard, plain, concise, clause'],
		})
	})
})

describe('resolveVariants', () => {
	it('resolves lexicons and frame variants across registers, respects overrides precedence, and rejects invalid inputs', () => {
		expect(resolveLexicon()).toBe(DEFAULT_LEXICON)
		expect(resolveLexicon(undefined, 'standard')).toBe(DEFAULT_LEXICON)
		expect(resolveLexicon(undefined, 'plain').verdicts.met).toBe('passes')
		expect(resolveLexicon({ verdicts: { met: 'ok' } }, 'plain').verdicts.met).toBe('ok')
		expect(resolveLexicon({ verdicts: { met: 'ok' } }, 'plain').rules.met).toBe('is met')
		expect(resolveVariants()).toEqual({})
		expect(resolveVariants(undefined, 'standard')).toEqual({})
		expect(resolveVariants(undefined, 'concise')['fact.equal']).toEqual(
			REGISTER_VARIANTS.concise['fact.equal'],
		)
		const overridden = resolveVariants(undefined, 'concise', {
			'fact.equal': '{{label}} -> {{actual}}',
		})
		expect(overridden['fact.equal']).toBeUndefined()
		expect(overridden['rule.settled']).toEqual(REGISTER_VARIANTS.concise['rule.settled'])

		const customOverLexicon = resolveVariants(
			{ 'fact.equal': ['{{label}} => {{actual}}'] },
			'concise',
			{ 'fact.equal': '{{label}} -> {{actual}}' },
		)
		expect(customOverLexicon['fact.equal']).toEqual(['{{label}} => {{actual}}'])
		expect(customOverLexicon['rule.settled']).toEqual(REGISTER_VARIANTS.concise['rule.settled'])

		expect(() => invokeUnchecked(undefined, resolveLexicon, [undefined, 'unknown'])).toThrow(
			/Register is malformed/,
		)
		expect(() => invokeUnchecked(undefined, resolveVariants, [undefined, 'unknown'])).toThrow(
			/Register is malformed/,
		)
		expect(() =>
			invokeUnchecked(undefined, resolveVariants, [{ 'fact.equal': ['{{label}}'] }]),
		).toThrow(/Frame variants are malformed/)
		expect(() =>
			invokeUnchecked(undefined, resolveVariants, [{ 'value.quoted': ['"{{value}}"'] }]),
		).toThrow(/Frame variants are malformed/)
	})
})

describe('selectFrames', () => {
	it('selects frame templates deterministically by ordinal modulo pool length', () => {
		const pool = {
			'fact.equal': ['{{label}} is {{actual}}', '{{label}}: {{actual}}', '{{label}} = {{actual}}'],
			'rule.settled': ['{{name}} {{verdict}}', '{{verdict}}: {{name}}'],
		} as const
		expect(selectFrames(pool, 0)).toEqual({
			'fact.equal': '{{label}} is {{actual}}',
			'rule.settled': '{{name}} {{verdict}}',
		})
		expect(selectFrames(pool, 1)).toEqual({
			'fact.equal': '{{label}}: {{actual}}',
			'rule.settled': '{{verdict}}: {{name}}',
		})
		expect(selectFrames(pool, 2)).toEqual({
			'fact.equal': '{{label}} = {{actual}}',
			'rule.settled': '{{name}} {{verdict}}',
		})
		expect(selectFrames(pool, 3)).toEqual({
			'fact.equal': '{{label}} is {{actual}}',
			'rule.settled': '{{verdict}}: {{name}}',
		})
		expect(selectFrames(pool, 6)).toEqual(selectFrames(pool, 0))
		expect(selectFrames(pool, -1)).toEqual(selectFrames(pool, 1))
		expect(selectFrames(pool, Number.NaN)).toEqual(selectFrames(pool, 0))
	})
})

describe('natural-language U2b helpers', () => {
	it('extends and validates new Lexicon and Glossary tables without mutation', () => {
		const mergedLexicon = mergeLexicon(DEFAULT_LEXICON, {
			breaches: { unmet: 'did not trigger' },
			prose: { contrast: 'On the other hand,' },
			cues: { met: ['approved'] },
		})
		expect(mergedLexicon.breaches.unmet).toBe('did not trigger')
		expect(mergedLexicon.prose.contrast).toBe('On the other hand,')
		expect(mergedLexicon.cues.met).toEqual(['approved'])
		expect(scanLexicon({ neighbors: { before: '{{text}} {{extra}}' } })).not.toEqual([])
		expect(scanLexicon({ prose: { unknown: '.' } })).not.toEqual([])

		const g1: Glossary = {
			labels: { age: 'Applicant age' },
			shorts: { age: 'Age' },
			senses: { 'cap-rule': 'breach' },
			cues: { met: ['accepted'], unmet: ['barred'] },
		}
		const g2: Glossary = {
			labels: { score: 'Credit score' },
			leads: { score: 'By score,' },
			questions: { score: 'What credit score?' },
			guides: { 'cap-rule': 'Checks total insured value against cap.' },
			cues: { met: ['accepted', 'granted'] },
		}
		expect(scanGlossary(g1)).toEqual([])
		expect(scanGlossary(g2)).toEqual([])
		expect(scanGlossary({ labels: {}, senses: { r1: 'invalid' } })).not.toEqual([])
		const merged = mergeGlossary(g1, g2)
		expect(merged.shorts?.age).toBe('Age')
		expect(merged.leads?.score).toBe('By score,')
		expect(merged.questions?.score).toBe('What credit score?')
		expect(merged.guides?.['cap-rule']).toBe('Checks total insured value against cap.')
		expect(merged.senses?.['cap-rule']).toBe('breach')
		expect(merged.cues?.met).toEqual(['accepted', 'granted'])
		expect(merged.cues?.unmet).toEqual(['barred'])
	})

	it('resolves missing domains through resolveIntent only when unique without inventing action', () => {
		const mortgage = buildInterpretRecipe({
			id: 'mortgage',
			domain: 'mortgage',
			intents: ['quote', 'check'],
			keywords: ['mortgage', 'home loan'],
		})
		const auto = buildInterpretRecipe({
			id: 'auto',
			domain: 'auto',
			intents: ['quote'],
			keywords: ['vehicle', 'car'],
		})
		const resolved = resolveIntent({ confidence: 0.2 }, 'quote a mortgage for 300000', [
			mortgage,
			auto,
		])
		expect(resolved).toEqual({ domain: 'mortgage', confidence: 0.9 })

		const preservedAction = resolveIntent({ action: 'quote', confidence: 0.2 }, 'home loan quote', [
			mortgage,
			auto,
		])
		expect(preservedAction).toEqual({ action: 'quote', domain: 'mortgage', confidence: 0.9 })

		const tied = resolveIntent({ confidence: 0.2 }, 'mortgage vehicle', [mortgage, auto])
		expect(tied).toEqual({ confidence: 0.2 })

		expect(collectKeywordDomains('quote a   home   loan for 300000', [mortgage, auto])).toEqual([
			'mortgage',
		])
		expect(
			resolveIntent({ confidence: 0.2 }, 'quote a   home   loan, please!', [mortgage, auto]),
		).toEqual({ domain: 'mortgage', confidence: 0.9 })
		expect(resolveIntent({ confidence: 0.2 }, 'two mortgages', [mortgage, auto])).toEqual({
			confidence: 0.2,
		})
		const metacharRecipe = buildInterpretRecipe({
			id: 'cplus',
			domain: 'tech',
			keywords: ['c++ (v2)'],
		})
		expect(resolveIntent({ confidence: 0.2 }, 'evaluate c++ (v2) now', [metacharRecipe])).toEqual({
			domain: 'tech',
			confidence: 0.9,
		})
	})

	it('`inheritIntent` inherits only from open prior turns and caps carried confidence at 0.7', () => {
		const { subject: _dropSubject, ...openBase } = buildInterpretation({
			recipe: 'loan',
			intent: { action: 'check', domain: 'loan', confidence: 1 },
			failures: [],
		})
		const openPrevious = openBase
		expect(inheritIntent({ confidence: 0 }, openPrevious)).toEqual({
			action: 'check',
			domain: 'loan',
			confidence: 0.7,
		})
		expect(inheritIntent({ action: 'evaluate', confidence: 0.5 }, openPrevious)).toEqual({
			action: 'evaluate',
			domain: 'loan',
			confidence: 0.7,
		})
		expect(inheritIntent({ domain: 'auto', confidence: 0.5 }, openPrevious)).toEqual({
			domain: 'auto',
			confidence: 0.5,
		})
		const settledPrevious = buildInterpretation({
			recipe: 'loan',
			intent: { action: 'check', domain: 'loan', confidence: 1 },
			failures: [],
			subject: { age: 30 },
		})
		expect(inheritIntent({ confidence: 0 }, settledPrevious)).toEqual({ confidence: 0 })
		const { subject: _dropFailedSubject, ...failedPrevious } = buildInterpretation({
			recipe: 'loan',
			intent: { action: 'check', domain: 'loan', confidence: 1 },
			failures: [{ stage: 'extract', code: 'LOW_CONFIDENCE', message: 'too low' }],
		})
		expect(inheritIntent({ confidence: 0 }, failedPrevious)).toEqual({ confidence: 0 })
	})

	it('filters computed missing faults only from grounded causes while preserving cyclic computations', () => {
		const computations = [
			{
				field: 'monthly',
				expression: createOperation('divide', createVariable('income'), createConstant(12)),
			},
		]
		const bothFaulted = filterComputedFaults(
			[
				{ field: 'income', reason: 'missing' },
				{ field: 'monthly', reason: 'missing' },
			],
			computations,
		)
		expect(bothFaulted).toEqual([{ field: 'income', reason: 'missing' }])

		const onlyTargetFaulted = filterComputedFaults(
			[{ field: 'monthly', reason: 'missing' }],
			computations,
		)
		expect(onlyTargetFaulted).toEqual([{ field: 'monthly', reason: 'missing' }])

		const selfCycle = filterComputedFaults(
			[{ field: 'x', reason: 'missing' }],
			[{ field: 'x', expression: createOperation('add', createVariable('x'), createConstant(1)) }],
		)
		expect(selfCycle).toEqual([{ field: 'x', reason: 'missing' }])

		const mutualCycle = filterComputedFaults(
			[
				{ field: 'x', reason: 'missing' },
				{ field: 'y', reason: 'missing' },
			],
			[
				{ field: 'x', expression: createOperation('add', createVariable('y'), createConstant(1)) },
				{ field: 'y', expression: createOperation('add', createVariable('x'), createConstant(1)) },
			],
		)
		expect(mutualCycle).toEqual([
			{ field: 'x', reason: 'missing' },
			{ field: 'y', reason: 'missing' },
		])
	})

	it('compiles active read-back cues and active frame links', () => {
		const cues = collectActiveCues(DEFAULT_LEXICON, {
			labels: { age: 'Age' },
			cues: { met: ['cleared'] },
		})
		expect(cues.met).toContain('holds')
		expect(cues.met).toContain('cleared')
		expect(cues.unread).toContain('no total for')

		const customLexicon = mergeLexicon(DEFAULT_LEXICON, {
			frames: { 'fact.equal': '{{label}} resolves to {{actual}}' },
		})
		expect(collectActiveLinks(customLexicon)).toContain('resolves to')
	})

	it('enforces resolveOptions bounds and conflict rules across option doors', () => {
		expect(resolveAccountOptions()).toEqual({ detail: 'reasons' })
		expect(resolveProseOptions()).toEqual({
			detail: 'reasons',
			layout: 'paragraph',
			aggregated: false,
			shortened: false,
		})
		const nanHistory = captureError(() => resolveInterpretContextOptions({ history: Number.NaN }))
		expect(isInterpretError(nanHistory) && nanHistory.code).toBe('OPTIONS')
		const realContext = createInterpretContext()
		const conflict = captureError(() =>
			resolveInterpretOptions({ context: realContext, history: 4 }),
		)
		realContext.destroy()
		expect(isInterpretError(conflict) && conflict.code).toBe('OPTIONS')
		const readback = resolveReadbackOptions({
			register: 'plain',
			lexicon: { missing: 'not supplied' },
		})
		expect(readback.lexicon).toEqual({ missing: 'not supplied' })
		expect(readback.variants).toBeUndefined()
	})

	it('applies glossary leads to fault.path, preserves line summary, and excludes non-decisive roots from reasons prose', () => {
		const narrator = createNarrator({
			glossary: { labels: {}, leads: { score: 'For credit score,' } },
		})
		const faultLine = buildAccountLine({
			role: 'step',
			text: 'score must be at least 640',
			decisive: true,
			source: {
				fault: {
					reason: 'constraint',
					path: ['score'],
					expected: 'number',
					constraint: 'min',
					limit: 640,
					received: '500',
				},
			},
		})
		const account = {
			id: 'loan',
			name: 'Loan',
			kind: 'quantitative' as const,
			decisive: 'fail',
			lines: [
				buildAccountLine({
					role: 'verdict',
					decisive: true,
					text: 'Loan gave no answer',
					summary: 'Loan gave no answer, because score was invalid',
					lines: [faultLine],
				}),
				buildAccountLine({
					role: 'condition',
					decisive: false,
					text: '1 factor checked',
				}),
			],
		}
		expect(renderProse(account, narrator, { detail: 'reasons' })).toBe(
			'Loan gave no answer. For credit score, score must be at least 640.',
		)
		expect(renderProse(account, narrator, { detail: 'full' })).toContain('1 factor checked.')

		const summaryOnly = {
			id: 'loan',
			name: 'Loan',
			kind: 'quantitative' as const,
			decisive: 'fail',
			lines: [
				buildAccountLine({
					role: 'verdict',
					decisive: true,
					text: 'No total for Loan',
					summary: 'No total for Loan, because Deposit had to apply and did not',
					lines: [buildAccountLine({ role: 'step', decisive: false, text: 'Fee is $10' })],
				}),
			],
		}
		expect(renderProse(summaryOnly, narrator, { detail: 'line' })).toBe(
			'No total for Loan, because Deposit had to apply and did not.',
		)
		expect(renderProse(summaryOnly, narrator, { detail: 'reasons' })).toBe(
			'No total for Loan, because Deposit had to apply and did not.',
		)

		const berthDef = createLogicalDefinition('berth', 'Berth request', [
			createRule(
				'member',
				[createAtom('membership', 'any', ['sailor', 'captain'])],
				createAtom('known', 'equals', true),
				{ name: 'Known member' },
			),
			createRule('size', [createAtom('length', 'to', 12)], createAtom('fits', 'equals', true), {
				name: 'Boat size',
			}),
			createRule(
				'berth-goal',
				[
					createAtom('known', 'equals', true),
					createAtom('fits', 'equals', true),
					createAtom('fee', 'to', 40),
				],
				createAtom('approved', 'equals', true),
				{ name: 'Berth approval' },
			),
		])
		const berthSubject = { membership: 'sailor', length: 9, fee: 35 }
		const berthRes = createLogicalReasoner().reason(berthSubject, berthDef)
		const berthNarrator = createNarrator({
			glossary: {
				labels: { membership: 'membership', length: 'boat length', fee: 'nightly fee' },
				units: { length: 'meters', fee: 'money' },
				formats: {
					meters: { style: 'unit', unit: 'meter', unitDisplay: 'short' },
					money: { style: 'currency', currency: 'USD' },
				},
			},
		})
		const berthLineProse = renderProse(berthNarrator.narrate(berthDef, berthRes), berthNarrator, {
			detail: 'line',
		})
		expect(berthLineProse).toContain(
			'Known member applies (membership is sailor, which is one of sailor or captain)',
		)
		expect(berthLineProse).toContain(
			'Boat size applies (boat length is 9 m, which is at most 12 m)',
		)
		expect(berthLineProse).not.toMatch(/Known member applies because/)
		expect(
			berthNarrator.verify(berthLineProse, berthDef, berthRes, { subject: berthSubject }).passed,
		).toBe(true)

		expect(punctuateSentence('  hello  ', '.')).toBe('hello.')
		expect(punctuateSentence('hello?', '.')).toBe('hello?')
		expect(punctuateSentence('   ', '.')).toBe('')
		expect(
			joinProseReasons(
				'Referral: Harbor master reviews.',
				'because',
				'length is 18 meters',
				'Here,',
			),
		).toBe('Referral: Harbor master reviews. Here, length is 18 meters')
		expect(joinProseReasons('Harbor review holds!', 'because', 'Age is 25', 'Here,')).toBe(
			'Harbor review holds! Age is 25',
		)
	})

	it('covers Wave 3A scope, phrase, claim, span, decimal scaling, and contraction helpers', () => {
		const scopes = extractReadbackScopes(
			'Review: Loan holds, because Age is 25 (minimum 18). Reserve holds when Score is 720.',
		)
		expect(scopes).toHaveLength(2)
		expect(scopes[0]?.scopes.map((child) => child.bracket)).toEqual(['heading', 'clause', 'clause'])
		expect(scopes[0]?.scopes[2]?.scopes.map((aside) => aside.bracket)).toEqual(['aside'])

		const phrases = collectReadbackPhrases(
			'Loan review',
			['Age rule'],
			[
				{
					field: 'age',
					key: 'age',
					label: 'Applicant age',
					values: [25],
					texts: ['25'],
					numbers: [25],
					required: { value: true, label: true },
				},
			],
			{ age: 'Age' },
		)
		const mentions = scanReadbackMentions(
			'Loan review holds: Applicant age is 25 and Age rule applies',
			phrases,
		)
		expect(mentions.map((mention) => mention.phrase.text)).toEqual([
			'Loan review',
			'Applicant age',
			'Age rule',
		])

		const account: Account = {
			id: 'loan',
			name: 'Loan',
			lines: [
				buildAccountLine({
					role: 'reason',
					state: 'met',
					decisive: true,
					text: 'Age is 25',
					source: {
						rule: 'adult',
						check: { field: 'age', operator: 'from', value: 18 },
						result: {
							check: { field: 'age', operator: 'from', value: 18 },
							state: 'met',
							actual: 25,
						},
					},
				}),
			],
		}
		expect(collectAccountClaims(account)).toEqual([
			{
				field: 'age',
				rule: 'adult',
				comparison: 'from',
				actual: 25,
				expected: 18,
				state: 'met',
				decisive: true,
			},
		])

		expect(
			computeTextSpan({ start: 6, end: 11 }, [
				{ raw: { start: 0, end: 3 }, normalized: { start: 0, end: 4 } },
			]),
		).toEqual({ start: 5, end: 10 })

		for (let whole = 0; whole <= 9; whole += 1) {
			for (let cents = 1; cents <= 99; cents += 1) {
				const i = whole * 100 + cents
				const text = `${String(whole)}.${String(cents).padStart(2, '0')}`
				expect(computeScaledDecimal(text, 1_000_000)).toEqual({ value: i * 10_000 })
			}
		}
		expect(computeScaledDecimal('0.0000000001', 1000)).toEqual({ unreadable: 'precision' })
		expect(computeScaledDecimal('999999999999', 1_000_000)).toEqual({ unreadable: 'overflow' })

		const merged = mergeLexicon(DEFAULT_LEXICON, { links: { verbs: ['tracks at'] } })
		expect(merged.links.verbs).toEqual(['tracks at'])
		expect(merged.links.copulas).toEqual(DEFAULT_LEXICON.links.copulas)

		const recipe = {
			id: 'shift',
			name: 'Shift',
			domain: 'shift',
			intents: ['check'],
			mappings: [
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'rate', aliases: [], field: 'rate' },
			],
			computations: [],
			definition: createLogicalDefinition('shift', 'Shift', []),
			shape: objectShape({ hours: numberShape(), rate: numberShape() }),
		}
		const carried = collectCarriedEntities(
			[
				buildInterpretation({
					text: 'hours 40 rate 20',
					normalized: 'hours 40 rate 20',
					intent: { action: 'check', domain: 'shift', confidence: 1 },
					entities: [
						{ name: 'hours', value: 40, provenance: { category: 'extracted' }, confidence: 1 },
						{ name: 'rate', value: 20, provenance: { category: 'extracted' }, confidence: 1 },
					],
				}),
				buildInterpretation({
					text: 'hours 30 and hours 50',
					normalized: 'hours 30 and hours 50',
					intent: { action: 'check', domain: 'shift', confidence: 1 },
					entities: [],
					refusals: {
						items: [{ text: '30', start: 6, end: 8, reason: 'conflict', field: 'hours' }],
						omitted: 0,
					},
				}),
			],
			recipe,
		)
		expect(carried.map((entity) => entity.name)).toEqual(['rate'])

		const escaped = extractReadbackScopes('Loan review holds \\(age 25\\). Next sentence.')
		expect(escaped.length).toBe(2)
		const unclosed = extractReadbackScopes('Note (unclosed. Loan holds. Age is 25.')
		expect(unclosed.length).toBe(3)
		const mismatched = extractReadbackScopes('Loan [outer (inner] holds. Age is 25.')
		expect(mismatched.length).toBe(2)
		const givenScope = extractReadbackScopes('Loan passes, given Age: 25')
		expect(givenScope[0]?.scopes.map((scope) => scope.bracket)).toEqual(['clause', 'clause'])
		const asScope = extractReadbackScopes('Loan passes, as Age: 25')
		expect(asScope[0]?.scopes.map((scope) => scope.bracket)).toEqual(['clause', 'clause'])
		const recordedAsScope = extractReadbackScopes('Status is recorded as denied')
		expect(recordedAsScope[0]?.scopes.length).toBe(1)

		const longStart = performance.now()
		const longScopes = extractReadbackScopes(`${'(a) because '.repeat(4000)}end.`)
		expect(performance.now() - longStart).toBeLessThan(150)
		expect(longScopes.length).toBe(1)

		expect(computeScaledDecimal('1,2', 1000)).toEqual({ unreadable: 'precision' })
		expect(computeScaledDecimal(',,,5,,,', 10)).toEqual({ unreadable: 'precision' })
		expect(computeScaledDecimal('1,.5', 10)).toEqual({ unreadable: 'precision' })
		expect(computeScaledDecimal('9007199254740991.5', 1)).toEqual({ unreadable: 'overflow' })
		expect(computeScaledDecimal('9007199254740991.1', 1)).toEqual({ unreadable: 'precision' })
		expect(computeScaledDecimal('9007199254740.999999', 1)).toEqual({ unreadable: 'precision' })

		const filtered = collectCarriedEntities(
			[
				buildInterpretation({
					text: 'hours 40',
					normalized: 'hours 40',
					intent: { action: 'check', domain: 'shift', confidence: 1 },
					entities: [
						{ name: 'hours', value: 40, provenance: { category: 'extracted' }, confidence: 1 },
					],
				}),
				buildInterpretation({
					text: 'hours 99',
					normalized: 'hours 99',
					intent: { action: 'check', confidence: 1 },
					entities: [
						{ name: 'hours', value: 99, provenance: { category: 'extracted' }, confidence: 1 },
					],
					refusals: {
						items: [{ text: '99', start: 6, end: 8, reason: 'conflict', field: 'hours' }],
						omitted: 0,
					},
				}),
			],
			recipe,
		)
		expect(filtered.map((entity) => [entity.name, entity.value])).toEqual([['hours', 40]])

		const quantDef = createQuantitativeDefinition('q', 'Fee', [
			createFactorGroup('g', 'sum', [createFieldFactor('amt', 'amount')]),
		])
		const symDef = createSymbolicDefinition('s', 'Double', [
			createEquation(
				'dbl',
				createVariable('total'),
				createOperation('multiply', createVariable('amount'), createConstant(2)),
				'total',
			),
		])
		const dedDef = createDeductiveDefinition(
			'd',
			'Eligibility',
			[createFact('f1', 'adult', ['person'])],
			[
				createDeduction(
					'ok',
					[createFact('f2', 'adult', ['person'])],
					createFact('f3', 'eligible', ['person']),
				),
			],
		)
		const nrr = createNarrator({ glossary: { labels: { amount: 'Amount', total: 'Total' } } })
		expect(
			collectAccountClaims(
				nrr.narrate(quantDef, createQuantitativeReasoner().reason({ amount: 10 }, quantDef)),
			).length,
		).toBeGreaterThan(0)
		expect(
			collectAccountClaims(
				nrr.narrate(symDef, createSymbolicReasoner().reason({ amount: 5 }, symDef)),
			).length,
		).toBeGreaterThan(0)
		expect(
			collectAccountClaims(nrr.narrate(dedDef, createDeductiveReasoner().reason({}, dedDef)))
				.length,
		).toBeGreaterThan(0)
	})

	it('separates scanGlossary and scanLexicon cues/links and omits breaches from collectActiveCues', () => {
		expect(
			scanGlossary({ labels: { a: 'A' }, links: { verbs: ['totals'] } }).length,
		).toBeGreaterThan(0)
		expect(isGlossary({ labels: { a: 'A' }, links: { verbs: ['totals'] } })).toBe(false)
		expect(
			scanGlossary({
				labels: { a: 'A' },
				cues: { approved: ['yes'], denied: ['no'], submitted: ['sent'] },
			}).length,
		).toBeGreaterThan(0)
		expect(
			isGlossary({
				labels: { a: 'A' },
				cues: { approved: ['yes'], denied: ['no'], submitted: ['sent'] },
			}),
		).toBe(false)
		expect(
			scanGlossary({ labels: { a: 'A' }, cues: { met: ['passes'], unmet: ['fails'] } }),
		).toEqual([])
		expect(isGlossary({ labels: { a: 'A' }, cues: { met: ['passes'], unmet: ['fails'] } })).toBe(
			true,
		)

		const validLexiconInput = {
			links: { verbs: ['totals'] },
			cues: {
				met: ['ok'],
				unmet: ['no'],
				unread: ['missing'],
				approved: ['yes'],
				denied: ['no'],
				submitted: ['sent'],
			},
		}
		expect(scanLexicon(validLexiconInput)).toEqual([])
		expect(isLexiconInput(validLexiconInput)).toBe(true)

		const conciseCues = collectActiveCues(
			mergeLexicon(DEFAULT_LEXICON, REGISTER_LEXICONS.concise),
			{ labels: { age: 'Age' } },
		)
		expect(conciseCues.unmet).not.toContain('clear')
		expect(conciseCues.met).not.toContain('triggered')
	})

	describe('minimal witness, margins, NNF, and agreement helpers', () => {
		it('validates AgreementNumber, AgreementKey, CountKey, ProseRelation, and ProseOptions', () => {
			expect(AGREEMENT_NUMBERS).toEqual(['singular', 'plural'])
			expect(AGREEMENT_KEYS).toEqual(['be', 'do'])
			expect(COUNT_KEYS).toEqual([
				'result.count',
				'result.applied',
				'result.derived',
				'result.facts',
				'fact.listed',
			])
			expect(PLURAL_RULES).toEqual(['zero', 'one', 'two', 'few', 'many', 'other'])
			expect(PROSE_RELATIONS).toEqual(['support', 'contrast', 'addition'])
			expect(COUNT_SLOTS['result.count']).toBe('met')
			expect(AGREEMENT_FRAMES.includes('fact.equal')).toBe(true)

			expect(AGREEMENT_NUMBERS.every((value) => isAgreementNumber(value))).toBe(true)
			expect(AGREEMENT_KEYS.every((value) => isAgreementKey(value))).toBe(true)
			expect(COUNT_KEYS.every((value) => isCountKey(value))).toBe(true)
			expect(PROSE_RELATIONS.every((value) => isProseRelation(value))).toBe(true)
			expect(isAgreementNumber('dual')).toBe(false)
			expect(isAgreementKey('have')).toBe(false)
			expect(isCountKey('fact.margin')).toBe(false)
			expect(isProseRelation('elaboration')).toBe(false)

			for (const hostile of createHostileValues()) {
				expect(isAgreementNumber(hostile)).toBe(false)
				expect(isAgreementKey(hostile)).toBe(false)
				expect(isCountKey(hostile)).toBe(false)
				expect(isProseRelation(hostile)).toBe(false)
			}

			expect(isProseOptions({ aggregated: true, shortened: true })).toBe(true)
			expect(isProseOptions({ aggregated: 'yes' })).toBe(false)
			expect(isProseOptions({ shortened: 1 })).toBe(false)
			expect(collectFrameSlots('fact.margin')).toEqual(['fact', 'margin'])
			expect(collectFrameSlots('fact.equal')).toEqual(['label', 'actual', 'be', 'do'])
			expect(collectFrameSlots('result.partial')).toEqual(['name'])
		})

		it('scans and merges Lexicon.agreements/counts and Glossary.agreements/heads safely (T31)', () => {
			expect(
				scanLexicon({
					agreements: { be: { singular: 'is', plural: 'are' } },
					counts: { 'result.count': { one: '{{met}} of {{total}} rule for {{name}}' } },
				}),
			).toEqual([])
			expect(scanLexicon({ agreements: { have: { singular: 'has' } } }).length).toBeGreaterThan(0)
			expect(scanLexicon({ agreements: { be: { singular: '' } } }).length).toBeGreaterThan(0)
			expect(scanLexicon({ counts: { unknown: { one: 'x' } } }).length).toBeGreaterThan(0)
			expect(
				scanLexicon({ counts: { 'result.count': { many: '{{met}} of {{total}} {{extra}}' } } })
					.length,
			).toBeGreaterThan(0)

			expect(
				scanGlossary({
					labels: { items: 'line items', score: 'applicant credit score' },
					agreements: { items: 'plural' },
					heads: { items: 'Line items', score: 'Credit score' },
				}),
			).toEqual([])
			expect(
				scanGlossary({ labels: { items: 'items' }, agreements: { items: 'dual' } }).length,
			).toBeGreaterThan(0)
			expect(
				scanGlossary({ labels: { items: 'line items' }, heads: { items: 'total' } }).length,
			).toBeGreaterThan(0)
			expect(
				scanGlossary({ labels: { items: 'line items' }, heads: { items: 'line item' } }).length,
			).toBeGreaterThan(0)

			const base: Glossary = {
				labels: { items: 'line items', fee: 'application fee' },
				agreements: { items: 'plural', fee: 'singular' },
				heads: { items: 'Line items', fee: 'Application fee' },
			}
			const incoming: Glossary = {
				labels: { fee: 'review charge', tier: 'customer tier' },
				agreements: { tier: 'singular' },
				heads: { tier: 'Customer tier' },
			}
			const merged = mergeGlossary(base, incoming)
			expect(isGlossary(merged)).toBe(true)
			expect(merged.agreements).toEqual({ items: 'plural', fee: 'singular', tier: 'singular' })
			expect(merged.heads).toEqual({ items: 'Line items', tier: 'Customer tier' })
			expect(Object.isFrozen(merged.agreements)).toBe(true)
			expect(Object.isFrozen(merged.heads)).toBe(true)
		})

		it('selects minimal sufficient operands and breaks ties left across connectives (T3)', () => {
			const c1 = { check: createCheck('a', 'from', 10), state: 'met' as const, actual: 20 }
			const c2 = { check: createCheck('b', 'from', 10), state: 'met' as const, actual: 20 }
			const c3 = { check: createCheck('c', 'from', 10), state: 'met' as const, actual: 20 }
			expect(
				findMinimalOperands('or', [
					{
						state: 'met',
						reasons: [
							{ check: c1.check, result: c1 },
							{ check: c2.check, result: c2 },
						],
						end: 2,
					},
					{ state: 'met', reasons: [{ check: c3.check, result: c3 }], end: 3 },
				]),
			).toEqual([1])
			expect(
				findMinimalOperands('or', [
					{ state: 'met', reasons: [{ check: c1.check, result: c1 }], end: 1 },
					{ state: 'met', reasons: [{ check: c2.check, result: c2 }], end: 2 },
				]),
			).toEqual([0])
			expect(
				findMinimalOperands('implies', [
					{
						state: 'unmet',
						reasons: [
							{ check: c1.check, result: c1 },
							{ check: c2.check, result: c2 },
						],
						end: 2,
					},
					{ state: 'met', reasons: [{ check: c3.check, result: c3 }], end: 3 },
				]),
			).toEqual([1])
			expect(
				findMinimalOperands('or', [
					{ state: 'unread', reasons: [{ check: c1.check, result: c1 }], end: 1 },
					{ state: 'unread', reasons: [{ check: c2.check, result: c2 }], end: 2 },
				]),
			).toEqual([0, 1])

			const expr = createCompound('or', [
				createCompound('and', [createAtom('a', 'from', 10), createAtom('b', 'from', 10)]),
				createAtom('c', 'from', 10),
			])
			const settled = settleMinimalExpression(expr, [c1, c2, c3])
			expect(settled.state).toBe('met')
			expect(settled.reasons.map((reason) => reason.check.field)).toEqual(['c'])

			const rule = createRule('r', [expr], createAtom('ok', 'equals', true))
			const result = {
				id: 'r',
				state: 'met' as const,
				premises: ['met' as const],
				checks: [c1, c2, c3],
			}
			expect(collectMinimalReasons(rule, result).map((reason) => reason.check.field)).toEqual(['c'])
			expect(collectMinimalReasons(rule, { ...result, state: 'unmet' })).toEqual([])

			expect(
				isInterpretError(
					captureError(() => resolveNarratorOptions(JSON.parse('{"minimal":"yes"}'))),
				),
			).toBe(true)
			expect(
				isInterpretError(captureError(() => resolveReadbackOptions(JSON.parse('{"minimal":1}')))),
			).toBe(true)
			expect(
				isInterpretError(
					captureError(() => resolveProseOptions(JSON.parse('{"aggregated":"yes"}'))),
				),
			).toBe(true)
			expect(
				isInterpretError(captureError(() => resolveProseOptions(JSON.parse('{"shortened":1}')))),
			).toBe(true)
		})

		it('computes exact decimal check margins and suppresses non-ordered or zero bounds', () => {
			expect(
				computeCheckMargin(createCheck('rate', 'above', 0.1), {
					check: createCheck('rate', 'above', 0.1),
					state: 'met',
					actual: 0.3,
				}),
			).toBe(0.2)
			expect(
				computeCheckMargin(createCheck('score', 'to', 99.9), {
					check: createCheck('score', 'to', 99.9),
					state: 'unmet',
					actual: 100.05,
				}),
			).toBe(0.15)
			expect(
				computeCheckMargin(createCheck('age', 'from', 21), {
					check: createCheck('age', 'from', 21),
					state: 'met',
					actual: 21,
				}),
			).toBeUndefined()
			expect(
				computeCheckMargin(createCheck('age', 'equals', 21), {
					check: createCheck('age', 'equals', 21),
					state: 'unmet',
					actual: 25,
				}),
			).toBeUndefined()
			expect(
				computeCheckMargin(createCheck('age', 'from', 21), {
					check: createCheck('age', 'from', 21),
					state: 'unread',
					actual: 25,
				}),
			).toBeUndefined()
			expect(
				computeCheckMargin(createCheck('big', 'above', 1e-8), {
					check: createCheck('big', 'above', 1e-8),
					state: 'met',
					actual: 1,
				}),
			).toBeUndefined()
		})

		it('normalizes negations with Strong Kleene three-valued fidelity', () => {
			const strictShape = objectShape({
				age: integerShape(),
				flag: optionalShape(numberShape()),
			})
			const nullableOrdered = objectShape({
				age: nullableShape(numberShape()),
			})
			const negatedImplies = normalizeNegation(
				createCompound('not', [
					createCompound('implies', [
						createAtom('flag', 'equals', true),
						createAtom('age', 'from', 21),
					]),
				]),
				strictShape,
			)
			expect(negatedImplies).toEqual(
				createCompound('and', [createAtom('flag', 'equals', true), createAtom('age', 'below', 21)]),
			)
			expect(
				normalizeNegation(
					createCompound('not', [
						createCompound('xor', [createAtom('a', 'equals', 1), createAtom('b', 'equals', 2)]),
					]),
				),
			).toEqual(
				createCompound('not', [
					createCompound('xor', [createAtom('a', 'equals', 1), createAtom('b', 'equals', 2)]),
				]),
			)
			expect(
				normalizeNegation(createCompound('not', [createAtom('age', 'from', 21)]), nullableOrdered),
			).toEqual(createCompound('not', [createAtom('age', 'from', 21)]))
			expect(
				normalizeNegation(
					createCompound('not', [createAtom('age', 'between', [65, 18])]),
					strictShape,
				),
			).toEqual(createCompound('not', [createAtom('age', 'between', [65, 18])]))

			const reasoner = createLogicalReasoner()
			const combo = createCompound('not', [
				createCompound('or', [
					createCompound('and', [
						createAtom('age', 'between', [18, 65]),
						createAtom('tier', 'any', ['gold']),
					]),
					createCompound('not', [createAtom('code', 'equals', 'A')]),
				]),
			])
			const typedCombo = normalizeNegation(
				combo,
				objectShape({ age: numberShape(), tier: stringShape(), code: stringShape() }),
			)
			const origDef = createLogicalDefinition('o', 'O', [
				createRule('r', [combo], createAtom('out', 'equals', true)),
			])
			const normDef = createLogicalDefinition('n', 'N', [
				createRule('r', [typedCombo], createAtom('out', 'equals', true)),
			])
			const assignments = [10, 30, 80].flatMap((age) =>
				['gold', 'silver', undefined].flatMap((tier) =>
					['A', 'B', undefined].map((code) => ({ age, tier, code })),
				),
			)
			const outcomes = assignments.map((subject) => ({
				orig: reasoner.reason(subject, origDef),
				norm: reasoner.reason(subject, normDef),
			}))
			expect(
				outcomes.every(
					({ orig, norm }) =>
						'rules' in orig &&
						'rules' in norm &&
						orig.rules[0]?.state !== undefined &&
						orig.rules[0].state === norm.rules[0]?.state,
				),
			).toBe(true)
		})

		it('resolves agreement, counts, prose relations, interval pairs, and short injectivity cleanly', () => {
			expect(
				resolveAgreementNumber('items', {
					labels: { items: 'Items' },
					agreements: { items: 'plural' },
				}),
			).toBe('plural')
			expect(resolveAgreementNumber('age', { labels: { age: 'Age' } })).toBe('singular')

			const merged = mergeLexicon(DEFAULT_LEXICON, REGISTER_LEXICONS.plain)
			expect(resolveCountFrame('result.derived', 1, merged, 'en-US')).toBe(
				'{{count}} fact was derived',
			)
			expect(resolveCountFrame('result.derived', 2, merged, 'en-US')).toBe(
				'{{count}} facts were derived',
			)
			expect(resolveCountFrame('result.count', 1, DEFAULT_LEXICON, 'invalid-locale-tag')).toBe(
				DEFAULT_LEXICON.frames['result.count'],
			)

			const metVerdict = buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Ok',
			})
			expect(
				inferProseRelation(
					buildAccountLine({ role: 'reason', state: 'unmet', decisive: true, text: 'r' }),
					metVerdict,
				),
			).toBe('support')
			expect(
				inferProseRelation(
					buildAccountLine({ role: 'reason', state: 'unmet', decisive: false, text: 'r' }),
					metVerdict,
				),
			).toBe('contrast')
			expect(
				inferProseRelation(
					buildAccountLine({ role: 'reason', state: 'met', decisive: false, text: 'r' }),
					metVerdict,
				),
			).toBe('addition')

			expect(
				matchesIntervalPair(
					{
						field: 'age',
						comparison: 'from',
						actual: 25,
						expected: 18,
						state: 'met',
						decisive: true,
					},
					{
						field: 'age',
						comparison: 'to',
						actual: 25,
						expected: 65,
						state: 'met',
						decisive: true,
					},
				),
			).toBe(true)
			expect(
				matchesIntervalPair(
					{
						field: 'age',
						comparison: 'from',
						actual: 25,
						expected: 65,
						state: 'met',
						decisive: true,
					},
					{
						field: 'age',
						comparison: 'to',
						actual: 25,
						expected: 18,
						state: 'met',
						decisive: true,
					},
				),
			).toBe(false)
			expect(
				matchesIntervalPair(
					{
						field: 'age',
						comparison: 'from',
						actual: 25,
						expected: 18,
						state: 'met',
						decisive: true,
					},
					{
						field: 'age',
						comparison: 'to',
						actual: 26,
						expected: 65,
						state: 'met',
						decisive: true,
					},
				),
			).toBe(false)

			const sampleAccount: Account = {
				id: 'loan',
				name: 'Loan',
				success: true,
				lines: [
					buildAccountLine({
						role: 'verdict',
						state: 'met',
						decisive: true,
						text: 'Loan holds',
						lines: [
							buildAccountLine({
								role: 'reason',
								state: 'met',
								decisive: true,
								text: 'Applicant age is 25',
								source: { check: createCheck('age', 'from', 18) },
							}),
							buildAccountLine({
								role: 'reason',
								state: 'met',
								decisive: true,
								text: 'Credit score is 720',
								source: { check: createCheck('score', 'from', 640) },
							}),
						],
					}),
				],
			}
			expect(
				supportsProseShorts(
					sampleAccount,
					createNarrator({
						glossary: {
							labels: { age: 'Applicant age', score: 'Credit score' },
							shorts: { age: 'age', score: 'score' },
						},
					}),
				),
			).toBe(true)
			expect(
				supportsProseShorts(
					sampleAccount,
					createNarrator({
						glossary: {
							labels: { age: 'Applicant age', score: 'Credit score' },
							shorts: { age: 'value', score: 'value' },
						},
					}),
				),
			).toBe(false)
			expect(
				supportsProseShorts(
					sampleAccount,
					createNarrator({
						glossary: {
							labels: { age: 'Applicant age', score: 'Credit score' },
							shorts: { age: 'Loan' },
						},
					}),
				),
			).toBe(false)
		})

		it('keeps scope, minimal witness, decimal margin, relation, negation, and short checks sound', () => {
			const trailingScopes = extractReadbackScopes(
				'Review holds, because Applicant age is 25, extra detail.',
			)
			expect(trailingScopes[0]?.scopes.map((entry) => entry.role)).toEqual(['nucleus', 'premise'])
			const frontedScopes = extractReadbackScopes('If Applicant age is at least 21, Review passes.')
			expect(frontedScopes[0]?.scopes.map((entry) => entry.role)).toEqual(['condition', 'nucleus'])

			const reasoner = createLogicalReasoner()
			const ageAtom = createAtom('age', 'from', 21)
			const tierAtom = createAtom('tier', 'equals', 'gold')
			const codeAtom = createAtom('code', 'equals', 'A')
			const scoreAtom = createAtom('score', 'from', 600)
			const dedupExpr = createCompound('or', [
				createCompound('and', [ageAtom, ageAtom, ageAtom]),
				createCompound('and', [tierAtom, codeAtom]),
			])
			const dupRule = createRule('r', [dedupExpr], createAtom('ok', 'equals', true))
			const dupDef = createLogicalDefinition('dup', 'Dup', [dupRule])
			const dupRes = reasoner.reason({ age: 25, tier: 'gold', code: 'A' }, dupDef)
			const dupRuleRes = 'rules' in dupRes ? dupRes.rules[0] : undefined
			expect(dupRuleRes).toBeDefined()
			expect(
				dupRuleRes === undefined
					? []
					: settleMinimalExpression(dedupExpr, dupRuleRes.checks).reasons.map(
							(reason) => reason.check.field,
						),
			).toEqual(['age'])
			expect(
				dupRuleRes === undefined
					? []
					: collectMinimalReasons(dupRule, dupRuleRes).map((reason) => reason.check.field),
			).toEqual(['age'])

			const tieExpr = createCompound('or', [createCompound('and', [ageAtom, ageAtom]), scoreAtom])
			const tieDef = createLogicalDefinition('tie', 'Tie', [
				createRule('r', [tieExpr], createAtom('ok', 'equals', true)),
			])
			const tieRes = reasoner.reason({ age: 25, score: 650 }, tieDef)
			const tieRuleRes = 'rules' in tieRes ? tieRes.rules[0] : undefined
			expect(
				tieRuleRes === undefined
					? []
					: settleMinimalExpression(tieExpr, tieRuleRes.checks).reasons.map(
							(reason) => reason.check.field,
						),
			).toEqual(['age'])

			const unsafeCheckMax = createCheck('n', 'above', -2)
			const unsafeCheckLarge = createCheck('n', 'above', -1)
			const safeCheck = createCheck('n', 'above', 10)
			expect(
				computeCheckMargin(unsafeCheckMax, {
					check: unsafeCheckMax,
					state: 'met',
					actual: Number.MAX_SAFE_INTEGER,
				}),
			).toBeUndefined()
			expect(
				computeCheckMargin(unsafeCheckLarge, {
					check: unsafeCheckLarge,
					state: 'met',
					actual: 1e16,
				}),
			).toBeUndefined()
			expect(computeCheckMargin(safeCheck, { check: safeCheck, state: 'met', actual: 15 })).toBe(5)
			const cancelTen = createCheck('n', 'above', 0.5)
			const cancelHundred = createCheck('n', 'from', 0.25)
			expect(computeCheckMargin(cancelTen, { check: cancelTen, state: 'met', actual: 10.5 })).toBe(
				10,
			)
			expect(
				computeCheckMargin(cancelHundred, { check: cancelHundred, state: 'met', actual: 100.25 }),
			).toBe(100)

			const nonDecisiveClaims = collectAccountClaims({
				id: 'd',
				name: 'Decision',
				lines: [
					buildAccountLine({
						role: 'reason',
						state: 'met',
						decisive: false,
						source: { rule: 'aux' },
						text: 'aux is met',
						lines: [
							buildAccountLine({
								role: 'reason',
								state: 'met',
								decisive: true,
								source: {
									check: safeCheck,
									result: { check: safeCheck, state: 'met', actual: 15 },
								},
								text: 'n is 15',
							}),
						],
					}),
				],
			})
			expect(nonDecisiveClaims.map((claim) => claim.decisive)).toEqual([false, false])

			const metParent = buildAccountLine({
				role: 'verdict',
				state: 'met',
				decisive: true,
				text: 'Ok',
			})
			const unreadParent = buildAccountLine({
				role: 'verdict',
				state: 'unread',
				decisive: false,
				text: 'Pending',
			})
			expect(
				inferProseRelation(
					buildAccountLine({ role: 'reason', state: 'unread', decisive: false, text: 'r' }),
					metParent,
				),
			).toBe('addition')
			expect(
				inferProseRelation(
					buildAccountLine({ role: 'reason', state: 'unmet', decisive: false, text: 'r' }),
					unreadParent,
				),
			).toBe('addition')
			expect(
				inferProseRelation(
					buildAccountLine({ role: 'reason', state: 'unmet', decisive: false, text: 'r' }),
					metParent,
				),
			).toBe('contrast')
			expect(
				inferProseRelation(
					buildAccountLine({ role: 'reason', state: 'met', decisive: true, text: 'r' }),
					metParent,
				),
			).toBe('support')

			const nanBound = createCompound('not', [createAtom('score', 'from', Number.NaN)])
			expect(normalizeNegation(nanBound, objectShape({ score: numberShape() }))).toEqual(nanBound)

			const mergedGlossary = mergeGlossary(
				{ labels: { score: 'applicant credit score' }, heads: { score: 'Credit score' } },
				{ labels: { age: 'applicant age' }, heads: { age: 'Age', unknown: 'Bad' } },
			)
			expect(mergedGlossary.labels).toEqual({
				score: 'applicant credit score',
				age: 'applicant age',
			})
			expect(mergedGlossary.heads).toEqual({ score: 'Credit score', age: 'Age' })

			const collisionDef = createLogicalDefinition('c', 'Decision', [
				createRule(
					'r',
					[createAtom('age', 'from', 21), createAtom('age', 'to', 65)],
					createAtom('ok', 'equals', true),
					{ name: 'Score' },
				),
			])
			const collisionRes = reasoner.reason({ age: 30 }, collisionDef)
			expect(
				NARRATOR_REGISTERS.map((register) => {
					const narrator = createNarrator({
						register,
						glossary: { labels: { age: 'Applicant age' }, shorts: { age: 'Score' } },
					})
					return supportsProseShorts(narrator.narrate(collisionDef, collisionRes), narrator)
				}),
			).toEqual([false, false, false, false])
		})
	})

	it('computes exact rational conversions and sums in computeQuantityValue and computeQuantitySum', () => {
		expect(QUANTITY_DIMENSIONS).toHaveLength(8)
		expect(BOUND_RELATIONS).toHaveLength(5)
		expect(FIELD_STATUSES).toHaveLength(7)
		expect(Object.keys(QUANTITY_UNITS)).toHaveLength(37)

		expect(computeRationalDecimal(1n, 2n)).toEqual({ value: 0.5 })
		expect(computeRationalDecimal(0n, 1n)).toEqual({ value: 0 })
		expect(computeRationalDecimal(0n, -5n)).toEqual({ value: 0 })
		expect(Object.is(computeRationalDecimal(-0n, 1n).value, -0)).toBe(false)
		expect(computeRationalDecimal(-BigInt(Number.MAX_SAFE_INTEGER), 1n)).toEqual({
			value: -Number.MAX_SAFE_INTEGER,
		})
		expect(computeRationalDecimal(BigInt(Number.MAX_SAFE_INTEGER) + 1n, 1n)).toEqual({
			unreadable: 'overflow',
		})
		expect(computeRationalDecimal(-(BigInt(Number.MAX_SAFE_INTEGER) + 1n), 1n)).toEqual({
			unreadable: 'overflow',
		})
		expect(computeRationalDecimal(1n, 3n)).toEqual({ unreadable: 'precision' })
		expect(computeRationalDecimal(1n, 0n)).toEqual({ unreadable: 'precision' })
		expect(computeRationalDecimal(473176473n, 125000n)).toEqual({ value: 3785.411784 })

		expect(computeQuantityValue(2.5, 'kilometer', 'meter')).toEqual({ value: 2500 })
		expect(computeQuantityValue(1000, 'gallon', 'liter')).toEqual({ value: 3785.411784 })
		expect(computeQuantityValue(32, 'fahrenheit', 'celsius')).toEqual({ value: 0 })
		expect(computeQuantityValue(-40, 'fahrenheit', 'celsius')).toEqual({ value: -40 })
		expect(computeQuantityValue(68, 'fahrenheit', 'celsius')).toEqual({ value: 20 })
		expect(computeQuantityValue(212, 'fahrenheit', 'celsius')).toEqual({ value: 100 })
		expect(computeQuantityValue(0, 'celsius', 'kelvin')).toEqual({ value: 273.15 })
		expect(computeQuantityValue(100, 'fahrenheit', 'celsius')).toEqual({ unreadable: 'precision' })
		expect(computeQuantityValue(20, 'minute', 'hour')).toEqual({ unreadable: 'precision' })
		expect(computeQuantityValue(Number.MAX_SAFE_INTEGER, 'kilogram', 'gram')).toEqual({
			unreadable: 'overflow',
		})
		expect(computeQuantityValue(10, 'usd', 'eur')).toBeUndefined()
		expect(computeQuantityValue(3, 'month', 'day')).toBeUndefined()
		expect(computeQuantityValue(3, 'unknown', 'meter')).toBeUndefined()

		expect(
			computeQuantitySum(
				[
					{ value: 5, unit: 'hour' },
					{ value: 30, unit: 'minute' },
				],
				'hour',
			),
		).toEqual({ value: 5.5 })
		expect(
			computeQuantitySum(
				[
					{ value: 5, unit: 'year' },
					{ value: 3, unit: 'month' },
				],
				'year',
			),
		).toEqual({ value: 5.25 })
		expect(
			computeQuantitySum(
				[
					{ value: 5, unit: 'foot' },
					{ value: 6, unit: 'inch' },
				],
				'foot',
			),
		).toEqual({ value: 5.5 })
		expect(
			computeQuantitySum(
				[
					{ value: 2, unit: 'pound' },
					{ value: 8, unit: 'ounce' },
				],
				'pound',
			),
		).toEqual({ value: 2.5 })
		expect(
			computeQuantitySum(
				[
					{ value: 0.1, unit: 'meter' },
					{ value: 0.2, unit: 'meter' },
				],
				'meter',
			),
		).toEqual({ value: 0.3 })
		expect(
			computeQuantitySum(
				[
					{ value: 10, unit: 'celsius' },
					{ value: 5, unit: 'celsius' },
				],
				'celsius',
			),
		).toBeUndefined()
		expect(
			computeQuantitySum(
				[
					{ value: 1, unit: 'month' },
					{ value: 2, unit: 'day' },
				],
				'hour',
			),
		).toBeUndefined()
		expect(computeQuantitySum([{ value: Number.NaN, unit: 'hour' }], 'hour')).toEqual({
			unreadable: 'precision',
		})
	})

	it('ranks ambiguities, contracts dimension/part refusals on carry, strips entity spans, and validates limit', () => {
		expect(resolveFormatterOptions({ limit: 2 }).limit).toBe(2)
		for (const badLimit of [0, -1, 1.5, Number.NaN, '2']) {
			const error = captureError(() =>
				Reflect.apply(resolveFormatterOptions, undefined, [{ limit: badLimit }]),
			)
			expect(isInterpretError(error) && error.code).toBe('OPTIONS')
		}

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
					measure: { dimension: 'count', unit: 'each', parts: ['adult'] },
				},
				{
					entity: 'rate',
					aliases: [],
					field: 'rate',
					measure: { dimension: 'currency', unit: 'usd' },
				},
			],
			computations: [],
			definition: createLogicalDefinition('r', 'Rules', [
				createRule(
					'g',
					[createAtom('hours', 'from', 1), createAtom('people', 'from', 1)],
					createAtom('ok', 'equals', true),
				),
			]),
			shape: objectShape({ hours: numberShape(), people: numberShape(), rate: numberShape() }),
		})
		const carried = collectCarriedEntities(
			[
				buildInterpretation({
					recipe: recipe.id,
					intent: { action: 'calculate', domain: recipe.domain, confidence: 1 },
					entities: [
						{
							name: 'hours',
							value: 4,
							provenance: { category: 'extracted' },
							confidence: 1,
							span: { start: 0, end: 7 },
						},
						{
							name: 'people',
							value: 2,
							provenance: { category: 'extracted' },
							confidence: 1,
							span: { start: 8, end: 16 },
						},
						{
							name: 'rate',
							value: 50,
							provenance: { category: 'extracted' },
							confidence: 1,
							span: { start: 17, end: 24 },
						},
					],
				}),
				buildInterpretation({
					recipe: recipe.id,
					intent: { action: 'calculate', domain: recipe.domain, confidence: 1 },
					refusals: {
						items: [
							{ text: 'watts', start: 0, end: 5, reason: 'dimension', field: 'hours' },
							{ text: '2', start: 6, end: 7, reason: 'part', field: 'people' },
						],
						omitted: 0,
					},
				}),
			],
			recipe,
		)
		expect(carried).toEqual([
			{ name: 'rate', value: 50, provenance: { category: 'carried' }, confidence: 0.7 },
		])
		expect(carried[0]?.span).toBeUndefined()

		const standings = collectFieldStandings(recipe, {
			entities: carried,
			ambiguities: [
				{
					field: 'people',
					question: 'People?',
					candidates: [],
					required: true,
					fault: { reason: 'missing', path: ['people'], expected: 'number' },
				},
				{
					field: 'hours',
					question: 'Hours?',
					candidates: [],
					required: true,
					fault: { reason: 'missing', path: ['hours'], expected: 'number' },
				},
			],
			repairs: [],
			defaulted: [],
		})
		expect(standings.find((item) => item.field === 'rate')?.status).toBe('settled')
		expect(standings.find((item) => item.field === 'hours')?.status).toBe('missing')
		const ordered = computeAmbiguityOrder(
			[
				{
					field: 'hours',
					question: 'Hours?',
					candidates: [],
					required: true,
					fault: { reason: 'missing', path: ['hours'], expected: 'number' },
				},
			],
			recipe,
			carried,
		)
		expect(ordered).toHaveLength(1)
	})

	it('enforces order-independent sum incompatibilities, moot tier-0 partitions, child-path checks, and symbolic fixed points', () => {
		expect(
			computeQuantitySum(
				[
					{ value: Number.NaN, unit: 'hour' },
					{ value: 1, unit: 'meter' },
				],
				'hour',
			),
		).toBeUndefined()
		expect(
			computeQuantitySum(
				[
					{ value: 1, unit: 'meter' },
					{ value: Number.NaN, unit: 'hour' },
				],
				'hour',
			),
		).toBeUndefined()
		expect(
			computeQuantitySum(
				[
					{ value: Number.POSITIVE_INFINITY, unit: 'hour' },
					{ value: 1, unit: 'meter' },
				],
				'hour',
			),
		).toBeUndefined()

		const decidedOrRecipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'a', aliases: [], field: 'a' },
				{ entity: 'b', aliases: [], field: 'b' },
				{ entity: 'c', aliases: [], field: 'c' },
				{ entity: 'd', aliases: [], field: 'd' },
			],
			computations: [],
			definition: createLogicalDefinition('multi', 'Multi', [
				createRule(
					'r1',
					[createCompound('or', [createAtom('a', 'from', 10), createAtom('b', 'from', 10)])],
					createAtom('r1ok', 'equals', true),
				),
				createRule(
					'r2',
					[createCompound('and', [createAtom('c', 'from', 10), createAtom('d', 'from', 10)])],
					createAtom('r2ok', 'equals', true),
				),
			]),
			shape: objectShape({
				a: numberShape(),
				b: numberShape(),
				c: numberShape(),
				d: numberShape(),
			}),
		})
		const decidedDisjunctRecipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'a', aliases: [], field: 'a' },
				{ entity: 'b', aliases: [], field: 'b' },
				{ entity: 'extra', aliases: [], field: 'extra' },
			],
			computations: [],
			definition: createLogicalDefinition('or-moot', 'OrMoot', [
				createRule(
					'r1',
					[createCompound('or', [createAtom('a', 'from', 10), createAtom('b', 'from', 10)])],
					createAtom('ok', 'equals', true),
				),
			]),
			shape: objectShape({ a: numberShape(), b: numberShape(), extra: numberShape() }),
		})
		expect(decidedOrRecipe.mappings).toHaveLength(4)
		const mootStandings = collectFieldStandings(decidedDisjunctRecipe, {
			entities: [{ name: 'a', value: 20, provenance: { category: 'extracted' }, confidence: 1 }],
			ambiguities: [
				{ field: 'b', question: 'B?', candidates: [], required: true },
				{
					field: 'extra',
					question: 'Extra?',
					candidates: [],
					required: true,
					fault: {
						reason: 'constraint',
						path: ['extra'],
						expected: 'number',
						constraint: 'min',
						received: '1',
					},
				},
			],
			repairs: [],
			defaulted: [],
		})
		expect(mootStandings.find((entry) => entry.field === 'b')).toMatchObject({
			partitions: 0,
			gain: 0,
		})
		expect(
			computeAmbiguityOrder(
				[
					{ field: 'b', question: 'B?', candidates: [], required: true },
					{
						field: 'extra',
						question: 'Extra?',
						candidates: [],
						required: true,
						fault: {
							reason: 'constraint',
							path: ['extra'],
							expected: 'number',
							constraint: 'min',
							received: '1',
						},
					},
				],
				decidedDisjunctRecipe,
				[{ name: 'a', value: 20, provenance: { category: 'extracted' }, confidence: 1 }],
			).map((entry) => entry.field),
		).toEqual(['extra', 'b'])

		expect(
			collectFieldStandings(decidedOrRecipe, {
				entities: [{ name: 'a', value: 20, provenance: { category: 'extracted' }, confidence: 1 }],
				ambiguities: [
					{ field: 'b', question: 'B?', candidates: [], required: true },
					{ field: 'c', question: 'C?', candidates: [], required: true },
					{ field: 'd', question: 'D?', candidates: [], required: true },
				],
				repairs: [],
				defaulted: [],
			}).find((entry) => entry.field === 'b'),
		).toMatchObject({ partitions: 0, gain: 0 })

		const refusedQuantRecipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'a', aliases: [], field: 'a' },
				{ entity: 'b', aliases: [], field: 'b' },
			],
			computations: [],
			definition: createQuantitativeDefinition('q-moot', 'QMoot', [
				createFactorGroup('g', 'sum', [
					createFieldFactor('f1', 'a', {
						required: true,
						checks: [{ field: 'a', operator: 'from', value: 10 }],
					}),
					createFieldFactor('f2', 'b', {
						checks: [{ field: 'b', operator: 'from', value: 10 }],
					}),
				]),
			]),
			shape: objectShape({ a: numberShape(), b: numberShape() }),
		})
		const refusedQuantStandings = collectFieldStandings(refusedQuantRecipe, {
			entities: [{ name: 'a', value: 5, provenance: { category: 'extracted' }, confidence: 1 }],
			ambiguities: [{ field: 'b', question: 'B?', candidates: [], required: true }],
			repairs: [],
			defaulted: [],
		})
		expect(refusedQuantStandings.find((entry) => entry.field === 'b')).toMatchObject({
			partitions: 0,
			gain: 0,
		})

		const boundPathRecipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'extra', aliases: [], field: 'extra' },
				{ entity: 'cap', aliases: [], field: 'cap' },
			],
			computations: [],
			definition: createLogicalDefinition('cap', 'Cap', [
				createRule(
					'ok',
					[createAtom('cap.maximum', 'to', 100000)],
					createAtom('ok', 'equals', true),
				),
			]),
			shape: objectShape({ extra: numberShape(), cap: quantityBoundShape }),
		})
		const capStandings = collectFieldStandings(boundPathRecipe, {
			entities: [],
			ambiguities: [
				{ field: 'extra', question: 'Extra?', candidates: [], required: true },
				{ field: 'cap', question: 'Cap?', candidates: [], required: true },
			],
			repairs: [],
			defaulted: [],
		})
		expect(capStandings.find((entry) => entry.field === 'cap')?.gain).toBeGreaterThan(0)

		const symbolicFixedPointRecipe = buildInterpretRecipe({
			mappings: [
				{ entity: 'x', aliases: [], field: 'x' },
				{ entity: 'a', aliases: [], field: 'a' },
				{ entity: 'idle', aliases: [], field: 'idle' },
			],
			computations: [],
			definition: createSymbolicDefinition('sym', 'Sym', [
				createEquation(
					'ew',
					createVariable('w'),
					createOperation('add', createVariable('y'), createVariable('a')),
					'w',
				),
				createEquation(
					'ey',
					createVariable('y'),
					createOperation('multiply', createVariable('x'), createConstant(2)),
					'y',
				),
			]),
			shape: objectShape({ x: numberShape(), a: numberShape(), idle: numberShape() }),
		})
		const symStandings = collectFieldStandings(symbolicFixedPointRecipe, {
			entities: [{ name: 'x', value: 5, provenance: { category: 'extracted' }, confidence: 1 }],
			ambiguities: [
				{ field: 'idle', question: 'Idle?', candidates: [], required: true },
				{ field: 'a', question: 'A?', candidates: [], required: true },
			],
			repairs: [],
			defaulted: [],
		})
		expect(symStandings.find((entry) => entry.field === 'a')).toMatchObject({
			partitions: 1,
			gain: 1,
		})
	})

	it('matches Unicode case-folding equivalents outside the narrow fold-edge table in scanReadbackMentions', () => {
		const greek = scanReadbackMentions('λόγοσ ready', [{ text: 'ΛΌΓΟΣ', field: 'word' }])
		expect(greek.map((entry) => entry.phrase.text)).toEqual(['ΛΌΓΟΣ'])

		const micro = scanReadbackMentions('dose µm holds', [{ text: 'μm', field: 'unit' }])
		expect(micro.map((entry) => entry.phrase.text)).toEqual(['μm'])
	})

	it('collects unique contested field paths from refusals in collectContestedFields', () => {
		expect(
			collectContestedFields({
				refusals: {
					items: [
						{ text: '25', start: 0, end: 2, reason: 'conflict', field: 'age' },
						{ text: '30', start: 5, end: 7, reason: 'correction', field: ['applicant', 'age'] },
						{ text: '35', start: 8, end: 10, reason: 'tie', field: 'age' },
						{ text: 'bad', start: 12, end: 15, reason: 'unanchored', field: 'ignored' },
					],
					omitted: 0,
				},
			}),
		).toEqual(['age', ['applicant', 'age']])
		expect(collectContestedFields({})).toEqual([])
	})

	it('extends a recipe copy-on-write replacing matching mappings and computations in extendRecipe', () => {
		const base = buildInterpretRecipe({
			keywords: ['base'],
			mappings: [{ entity: 'age', aliases: ['age'], field: 'age' }],
			computations: [
				{
					field: 'doubleAge',
					expression: createOperation('multiply', createVariable('age'), createConstant(2)),
				},
			],
		})
		const extended = extendRecipe(base, {
			name: 'Extended',
			keywords: ['extra'],
			mappings: [
				{ entity: 'age', aliases: ['years'], field: 'age' },
				{ entity: 'score', aliases: ['score'], field: 'score' },
			],
			computations: [
				{
					field: 'doubleAge',
					expression: createOperation('multiply', createVariable('age'), createConstant(3)),
				},
				{
					field: 'total',
					expression: createOperation('add', createVariable('doubleAge'), createVariable('score')),
				},
			],
		})
		expect(base.name).toBe('Arithmetic')
		expect(base.mappings).toHaveLength(1)
		expect(extended.name).toBe('Extended')
		expect(extended.keywords).toEqual(['extra'])
		expect(extended.mappings).toEqual([
			{ entity: 'age', aliases: ['years'], field: 'age' },
			{ entity: 'score', aliases: ['score'], field: 'score' },
		])
		expect(extended.computations.map((entry) => entry.field)).toEqual(['doubleAge', 'total'])
	})

	it('carries a recipe numbers option, and lets an extension replace it whole', () => {
		const base = buildInterpretRecipe({ numbers: { units: ['m'], signed: true } })
		expect(extendRecipe(base, { name: 'Renamed' }).numbers).toEqual({ units: ['m'], signed: true })
		expect(extendRecipe(base, { numbers: { signed: false } }).numbers).toEqual({ signed: false })
		expect(Object.hasOwn(extendRecipe(buildInterpretRecipe(), {}), 'numbers')).toBe(false)
	})

	it('holds its own copy of the numbers option it carries or replaces', () => {
		const base = buildInterpretRecipe({ numbers: { units: ['m'], signed: true } })
		const carried = extendRecipe(base, {})
		Reflect.apply(Array.prototype.push, requireValue(carried.numbers?.units), ['kg'])
		expect(base.numbers?.units).toEqual(['m'])
		const replacement = { units: ['m'] }
		const replaced = extendRecipe(base, { numbers: replacement })
		Reflect.apply(Array.prototype.push, requireValue(replaced.numbers?.units), ['kg'])
		expect(replacement.units).toEqual(['m'])
	})
})

describe('canonicalizeNode and undefined values', () => {
	it('omits a record key holding undefined, as JSON does, and keeps an array slot', () => {
		expect(canonicalize({ b: 1, a: undefined })).toBe('{"b":1}')
		expect(canonicalize({ b: 1, a: undefined })).toBe(canonicalize({ b: 1 }))
		expect(digestValue({ subject: undefined, text: 'x' })).toBe(digestValue({ text: 'x' }))
		expect(canonicalize([undefined, 1])).toBe('[null,1]')
		expect(canonicalize({ list: [undefined] })).toBe('{"list":[null]}')
		expect(canonicalize({ a: null })).toBe('{"a":null}')
		expect(canonicalize(-0)).toBe('0')
		expect(canonicalize(Number.NaN)).toBe('null')
	})
})

describe('collectReferences and scopeNumbers', () => {
	it('drops a reference a mapping declares and keeps every other', () => {
		const mappings = [{ entity: 'Age', aliases: ['years old'], field: 'age' }]
		expect([...collectReferences(mappings)].toSorted()).toEqual(['age', 'old', 'years'])
		const numbers = [
			{ raw: '25', start: 0, end: 2, value: 25, sentence: 0, segment: 0, reference: 'age' },
			{ raw: '7', start: 3, end: 4, value: 7, sentence: 0, segment: 0, reference: 'room' },
		]
		const scoped = scopeNumbers(numbers, mappings)
		expect(scoped.map((number) => number.reference)).toEqual([undefined, 'room'])
		expect(numbers[0]?.reference).toBe('age')
		expect(scopeNumbers(numbers, [])).toBe(numbers)
	})
})

describe('layout option resolvers and declaration helpers (D3)', () => {
	it('resolves layout options cleanly and rejects invalid keys or bounds', () => {
		expect(resolveInterpretLayoutOptions()).toBeUndefined()
		expect(resolveInterpretLayoutOptions(false)).toBeUndefined()
		expect(resolveInterpretLayoutOptions(true)).toEqual({})
		expect(resolveInterpretLayoutOptions({ tab: 2, interrupted: true })).toEqual({
			tab: 2,
			interrupted: true,
		})
		expect(resolveDeclarationScanOptions({ units: ['kg'], signed: true, tab: 4 })).toEqual({
			numbers: { units: ['kg'], signed: true },
			tab: 4,
			interrupted: false,
		})
		const switches = { signed: true, interrupted: true }
		expect(resolveDeclarationScanOptions(switches)).toEqual({
			numbers: { signed: true },
			tab: undefined,
			interrupted: true,
		})
		expect(resolveDeclarationScanOptions({ ...switches })).toBe(
			resolveDeclarationScanOptions(switches),
		)
		expect(resolveDeclarationScanOptions({})).toBe(resolveDeclarationScanOptions())
		const bare: { signed?: boolean } = Object.create(null)
		bare.signed = true
		for (const options of [{ signed: true }, bare]) {
			expect(resolveDeclarationScanOptions(options)).toEqual({
				numbers: { signed: true },
				tab: undefined,
				interrupted: false,
			})
		}
		for (const options of [
			{ signed: 1 },
			{ interrupted: 'yes' },
			{ signed: true, other: 1 },
			Object.defineProperty({}, 'hidden', { value: 1 }),
			Object.defineProperty({}, 'signed', { get: () => 1, enumerable: true }),
		]) {
			expect(() => Reflect.apply(resolveDeclarationScanOptions, undefined, [options])).toThrow(
				/option/u,
			)
		}
		expect(resolveNormalizerOptions({ layout: { tab: 4 } }).layout).toEqual({ tab: 4 })
		expect(resolveInterpretOptions({ layout: true }).layout).toBe(true)
		expect(resolveInterpretTurnOptions({ layout: { interrupted: true } }).layout).toEqual({
			interrupted: true,
		})
		expect(() => resolveNormalizerOptions({ layout: { tab: 0 } })).toThrow(
			/Invalid option "layout"/u,
		)
		expect(() =>
			Reflect.apply(resolveInterpretTurnOptions, undefined, [{ layout: { extra: 1 } }]),
		).toThrow(/Invalid option "layout"/u)
		expect(() => resolveInterpretLayoutOptions({ tab: 0 })).toThrow(/Invalid option "tab"/u)
	})

	it('normalizes labels, extracts stacked number lines, matches labels, and splits clauses with UTF-16 spans', () => {
		expect(normalizeDeclarationLabel(' (a) Gross Weight: ')).toBe('gross weight')
		expect(normalizeDeclarationLabel('• Net   Value -')).toBe('net value')
		expect(extractDeclarationNumber('  1,250.5 kg  ')).toEqual({
			raw: '1,250.5',
			value: 1250.5,
			unit: 'kg',
		})
		expect(extractDeclarationNumber('prose text')).toBeUndefined()
		expect(matchesDeclarationLabel('Gross weight')).toBe(true)
		expect(matchesDeclarationLabel('120 kg')).toBe(false)
		expect(matchesDeclarationLabel('Ends with period.')).toBe(false)

		const line = '  A: 8.4 m; B = 12 kg | C: 5. Next.'
		const clauses = splitDeclarationClauses(line, 10)
		expect(clauses).toEqual([
			{ text: 'A: 8.4 m', start: 12, end: 20 },
			{ text: 'B = 12 kg', start: 22, end: 31 },
			{ text: 'C: 5', start: 34, end: 38 },
			{ text: 'Next', start: 40, end: 44 },
		])
	})

	it('splits clauses and normalizes labels without writing the published global patterns', () => {
		Object.freeze(DECLARATION_SHAPES.clause)
		Object.freeze(DECLARATION_SHAPES.space)
		for (const round of [1, 2]) {
			expect(
				splitDeclarationClauses(`A: ${round}; B: 2 | C: 3. Next`).map((clause) => clause.text),
			).toEqual([`A: ${round}`, 'B: 2', 'C: 3', 'Next'])
			expect(normalizeDeclarationLabel('  (a)  Gross \t Weight: ')).toBe('gross weight')
		}
		expect(DECLARATION_SHAPES.clause.lastIndex).toBe(0)
		expect(DECLARATION_SHAPES.space.lastIndex).toBe(0)
	})

	it('scales a short decimal by a power of ten to the same reading as the long arithmetic', () => {
		const readings = [
			['2.05', 1_000_000, { value: 2_050_000 }],
			['1,234.5', 1_000, { value: 1_234_500 }],
			['.5', 1_000, { value: 500 }],
			['0', 1_000, { value: 0 }],
			['0.000', 100, { value: 0 }],
			['0007', 100, { value: 700 }],
			['1.2345', 1_000, { value: 1234.5 }],
			['9007199.254740991', 1_000_000_000, { value: Number.MAX_SAFE_INTEGER }],
			['9007199.254740992', 1_000_000_000, { unreadable: 'overflow' }],
			['9007199254740.99', 1_000, { value: 9_007_199_254_740_990 }],
			['9007199254741', 1_000, { unreadable: 'overflow' }],
			[' 5 ', 1_000, { value: 5_000 }],
			['', 1_000, { unreadable: 'precision' }],
			['.', 1_000, { unreadable: 'precision' }],
			['5.', 1_000, { unreadable: 'precision' }],
			[',123', 1_000, { unreadable: 'precision' }],
			['1,23', 1_000, { unreadable: 'precision' }],
			['1234,567', 1_000, { unreadable: 'precision' }],
			['1,234567', 1_000, { unreadable: 'precision' }],
			['1,23.5', 1_000, { unreadable: 'precision' }],
			['1.2.3', 1_000, { unreadable: 'precision' }],
			['1.2,345', 1_000, { unreadable: 'precision' }],
			['-5', 1_000, { unreadable: 'precision' }],
		] as const
		for (const [digits, scale, expected] of readings) {
			expect([digits, computeScaledDecimal(digits, scale)]).toEqual([digits, expected])
		}
	})

	it('masks single-line strikethrough spans with equal-length spaces while leaving single tildes, fences, and unclosed runs intact', () => {
		expect(maskStrikethrough('Target: 100')).toBe('Target: 100')
		expect(maskStrikethrough('~~Target: 100~~')).toBe('               ')
		expect(maskStrikethrough('Target: ~~100~~ 120')).toBe('Target:         120')
		expect(maskStrikethrough('Approx ~100 units\n~~~\ncode 1\n~~~')).toBe(
			'Approx ~100 units\n~~~\ncode 1\n~~~',
		)
		expect(maskStrikethrough('Unclosed ~~100 and ~~multi\nline~~ tail')).toBe(
			'Unclosed ~~100 and ~~multi\nline~~ tail',
		)
		expect(maskStrikethrough('\\~~100\\~~')).toBe('\\~~100\\~~')
		expect(maskStrikethrough('\\\\~~100~~')).toBe('\\\\       ')
		expect(maskStrikethrough('Spaced ~~ 100 ~~ stays')).toBe('Spaced ~~ 100 ~~ stays')
	})

	it('masks table footnote markers with equal-length spaces without touching brackets or exponents', () => {
		expect(maskTableFootnotes('308.4 [^1]')).toBe('308.4     ')
		expect(maskTableFootnotes('~~100~~ [^ab]')).toBe('             ')
		expect(maskTableFootnotes('Value [1] + x^2')).toBe('Value [1] + x^2')
	})

	it('resolves table column headers only on unambiguous multi-column matches', () => {
		const header = [
			{ text: 'Crop', segments: [] },
			{ text: '2023', segments: [] },
			{ text: 'North', segments: [] },
		]
		const row = [
			{ text: 'Wheat', segments: [] },
			{ text: '100', segments: [] },
			{ text: '120', segments: [] },
		]
		expect(findDeclarationColumn(header, row, 1, [1])?.text).toBe('2023')
		expect(findDeclarationColumn(header, row, 2, [1])?.text).toBe('North')
		expect(
			findDeclarationColumn(
				[
					{ text: 'Batch', segments: [] },
					{ text: '2023', segments: [] },
					{ text: '120 kg', segments: [] },
				],
				row,
				1,
				[1, 2],
			),
		).toBeUndefined()

		const multiPeriodHeader = [
			{ text: 'Crop', segments: [] },
			{ text: '2023', segments: [] },
			{ text: '2024', segments: [] },
		]
		expect(findDeclarationColumn(multiPeriodHeader, row, 1, [1, 2])?.text).toBe('2023')
		expect(findDeclarationColumn(multiPeriodHeader, row, 2, [1, 2])?.text).toBe('2024')

		const twoCol = [
			{ text: 'Metric', segments: [] },
			{ text: 'Value', segments: [] },
		]
		expect(findDeclarationColumn(twoCol, row.slice(0, 2), 1, [])).toBeUndefined()
		expect(findDeclarationColumn(multiPeriodHeader, row.slice(0, 2), 1, [1, 2])).toBeUndefined()
		expect(
			findDeclarationColumn(
				[
					{ text: 'Crop', segments: [] },
					{ text: '~~2023~~', segments: [] },
					{ text: '   ', segments: [] },
				],
				row,
				1,
				[],
			),
		).toBeUndefined()
		expect(
			findDeclarationColumn(
				[
					{ text: 'Weight', segments: [] },
					{ text: '120 kg', segments: [] },
					{ text: '130 kg', segments: [] },
				],
				row,
				1,
				[1, 2],
			),
		).toBeUndefined()

		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'Relative weight Oct. 2026', segments: [] },
					{ text: 'Percent change Nov. 2025- Nov. 2026', segments: [] },
					{ text: 'U.S. Avg. Index', segments: [] },
					{ text: 'Est.', segments: [] },
				],
				[
					{ text: 'Core', segments: [] },
					{ text: '10', segments: [] },
					{ text: '20', segments: [] },
					{ text: '30', segments: [] },
					{ text: '40', segments: [] },
				],
				1,
				[],
			)?.text,
		).toBe('Relative weight Oct. 2026')
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'Relative weight Oct. 2026', segments: [] },
					{ text: 'Percent change Nov. 2025- Nov. 2026', segments: [] },
					{ text: 'U.S. Avg. Index', segments: [] },
					{ text: 'Est.', segments: [] },
				],
				[
					{ text: 'Core', segments: [] },
					{ text: '10', segments: [] },
					{ text: '20', segments: [] },
					{ text: '30', segments: [] },
					{ text: '40', segments: [] },
				],
				2,
				[],
			)?.text,
		).toBe('Percent change Nov. 2025- Nov. 2026')
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'U.S. Avg. Index', segments: [] },
					{ text: 'Est.', segments: [] },
				],
				row,
				1,
				[],
			)?.text,
		).toBe('U.S. Avg. Index')
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'U.S. Avg. Index', segments: [] },
					{ text: 'Est.', segments: [] },
				],
				row,
				2,
				[],
			)?.text,
		).toBe('Est.')
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'Total value. See note', segments: [] },
					{ text: 'Total value.', segments: [] },
					{ text: 'Amount? Check', segments: [] },
				],
				[
					{ text: 'Core', segments: [] },
					{ text: '10', segments: [] },
					{ text: '20', segments: [] },
					{ text: '30', segments: [] },
				],
				1,
				[],
			),
		).toBeUndefined()
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'Total value. See note', segments: [] },
					{ text: 'Total value.', segments: [] },
					{ text: 'Amount? Check', segments: [] },
				],
				[
					{ text: 'Core', segments: [] },
					{ text: '10', segments: [] },
					{ text: '20', segments: [] },
					{ text: '30', segments: [] },
				],
				2,
				[],
			),
		).toBeUndefined()
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'Total value. See note', segments: [] },
					{ text: 'Total value.', segments: [] },
					{ text: 'Amount? Check', segments: [] },
				],
				[
					{ text: 'Core', segments: [] },
					{ text: '10', segments: [] },
					{ text: '20', segments: [] },
					{ text: '30', segments: [] },
				],
				3,
				[],
			),
		).toBeUndefined()
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'Total (net).', segments: [] },
					{ text: 'Step 1. See note', segments: [] },
				],
				row,
				1,
				[],
			),
		).toBeUndefined()
		expect(
			findDeclarationColumn(
				[
					{ text: 'Item', segments: [] },
					{ text: 'Total (net).', segments: [] },
					{ text: 'Step 1. See note', segments: [] },
				],
				row,
				2,
				[],
			),
		).toBeUndefined()

		expect(hasTableSentenceBreak('Oct. 2026')).toBe(false)
		expect(hasTableSentenceBreak('Total value.')).toBe(true)
		const numericCols = computeNumericHeaderColumns(
			[
				{ text: 'Item', segments: [] },
				{ text: '2025', segments: [] },
				{ text: 'North', segments: [] },
			],
			(text) => scanNumbers(text),
		)
		expect(Object.isFrozen(numericCols)).toBe(true)
		expect(numericCols).toEqual([1])
		expect(
			matchesPeriodBandRow([
				{ text: 'Section', segments: [] },
				{ text: 'September 2021', segments: [] },
				{ text: 'September 2022', segments: [] },
			]),
		).toBe(true)
		expect(
			matchesPeriodBandRow([
				{ text: '2025', segments: [] },
				{ text: '100', segments: [] },
				{ text: '200', segments: [] },
			]),
		).toBe(false)
	})

	it('isolates cached regex scans, PluralRules cache, and resolveNumberScanOptions fast-path', () => {
		NUMBER_PATTERN.lastIndex = 99
		CLAUSE_BREAK_PATTERN.lastIndex = 99
		FILL_PATTERN.lastIndex = 99
		NEGATION_PATTERN.lastIndex = 99
		READBACK_CLAUSE_SCOPE_PATTERN.lastIndex = 99
		try {
			expect(extractNumbers('Income $50,000 and rate 6%')).toEqual([50000, 6])
			expect(
				findAnchoredNumber('rate 5, term 7', { start: 0, end: 4 }, [
					{ start: 5, end: 6 },
					{ start: 13, end: 14 },
				]),
			).toEqual({ index: 0, gap: 1 })
			expect(collectSlots('{{1}} is a parent of {{2}}')).toEqual(['1', '2'])
			expect(hasNegationBefore('Loan review does not hold', 21)).toBe(true)
			expect(
				extractReadbackScopes('Loan passes, because Age is 25 (minimum 21).')[0]?.scopes.map(
					(s) => s.role,
				),
			).toEqual(['nucleus', 'premise'])
		} finally {
			NUMBER_PATTERN.lastIndex = 0
			CLAUSE_BREAK_PATTERN.lastIndex = 0
			FILL_PATTERN.lastIndex = 0
			NEGATION_PATTERN.lastIndex = 0
			READBACK_CLAUSE_SCOPE_PATTERN.lastIndex = 0
		}

		expect(resolveCountFrame('result.derived', 1, DEFAULT_LEXICON, 'en-US')).toBe(
			resolveCountFrame('result.derived', 1, DEFAULT_LEXICON, 'en-US'),
		)
		expect(resolveCountFrame('result.derived', 2, DEFAULT_LEXICON, 'invalid_locale_tag!')).toBe(
			DEFAULT_LEXICON.counts['result.derived'].other ?? DEFAULT_LEXICON.frames['result.derived'],
		)

		const defaultOff = resolveNumberScanOptions(undefined)
		expect(Object.isFrozen(defaultOff)).toBe(true)
		expect(defaultOff.signed).toBe(false)
		expect(defaultOff.units.size).toBe(0)
		expect(resolveNumberScanOptions({})).toBe(defaultOff)
		expect(resolveNumberScanOptions({ signed: false })).toBe(defaultOff)
		expect(invokeUnchecked(undefined, resolveNumberScanOptions, [{ signed: undefined }])).toBe(
			defaultOff,
		)
		const defaultOn = resolveNumberScanOptions({ signed: true })
		expect(defaultOn.signed).toBe(true)
		expect(defaultOn.units.size).toBe(0)
		expect(resolveNumberScanOptions({ signed: true })).toBe(defaultOn)

		expect(
			captureError(() => invokeUnchecked(undefined, resolveNumberScanOptions, [{ extra: true }])),
		).toMatchObject({ code: 'OPTIONS' })
		expect(
			captureError(() => invokeUnchecked(undefined, resolveNumberScanOptions, [{ signed: 'yes' }])),
		).toMatchObject({ code: 'OPTIONS' })
		const getterOpts = Object.defineProperty({}, 'signed', {
			enumerable: true,
			get: () => true,
		})
		expect(resolveNumberScanOptions(getterOpts).signed).toBe(true)
	})
})
