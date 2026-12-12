import { Clarifier, matchRecipe, NARRATOR_REGISTERS, PROSE_LAYOUTS } from '@src/core'
import {
	appendMatrixConflict,
	buildMatrixSubjects,
	dropMatrixRow,
	executeScenarios,
	filterMatrixRows,
	replaceMatrixOutcome,
	replaceMatrixRow,
	replaceMatrixWhy,
	scanMatrix,
	scanMatrixCases,
	scanMatrixIdle,
	scanMatrixSilent,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	AGGREGATION_SUBJECTS,
	AGREEMENT_SUBJECTS,
	BOUND_SUBJECTS,
	CLARIFIER_SUBJECTS,
	CONTINUATION_SUBJECTS,
	DIRECTION_SUBJECTS,
	INTERPRET_LIFECYCLE_EVENTS,
	LIFECYCLE_STATES,
	LIFECYCLE_SUBJECTS,
	MATCHING_SUBJECTS,
	MEASURE_SUBJECTS,
	NEGATION_SUBJECTS,
	OPTIONS_SUBJECTS,
	PAIRING_SUBJECTS,
	PROSE_SUBJECTS,
	QUESTION_SUBJECTS,
	RANKING_SUBJECTS,
	READBACK_SUBJECTS,
	REGISTER_SUBJECTS,
	VERIFY_SUBJECTS,
	REVISION_SUBJECTS,
	SCALING_SUBJECTS,
	SCOPE_SUBJECTS,
	SENSE_SUBJECTS,
	WITNESS_SUBJECTS,
	buildAggregationCases,
	buildAgreementCases,
	buildBoundCases,
	buildClarifierCases,
	buildContinuationCases,
	buildCorpusInterpret,
	buildDirectionCases,
	buildInsuranceRecipe,
	buildLifecycleScenarios,
	buildMatchingCases,
	buildMeasureCases,
	buildNegationCases,
	buildOptionsCases,
	buildPairingCases,
	buildProseCases,
	buildQuestionCases,
	buildRankingCases,
	buildReadbackCases,
	buildRegisterCases,
	buildRevisionCases,
	buildScalingCases,
	buildScopeCases,
	buildSenseCases,
	buildVerifyCases,
	buildWitnessCases,
} from './setup.js'
import { readInterpretMatrix } from './setupServer.js'

const LIFECYCLE_MATRIX = readInterpretMatrix('lifecycle')
const MATCHING_MATRIX = readInterpretMatrix('matching')
const CONTINUATION_MATRIX = readInterpretMatrix('continuation')
const CLARIFIER_MATRIX = readInterpretMatrix('clarifier')
const OPTIONS_MATRIX = readInterpretMatrix('options')
const REGISTER_MATRIX = readInterpretMatrix('register')
const SENSE_MATRIX = readInterpretMatrix('sense')
const READBACK_MATRIX = readInterpretMatrix('readback')
const PROSE_MATRIX = readInterpretMatrix('prose')
const QUESTION_MATRIX = readInterpretMatrix('question')
const SCOPE_MATRIX = readInterpretMatrix('scope')
const DIRECTION_MATRIX = readInterpretMatrix('direction')
const REVISION_MATRIX = readInterpretMatrix('revision')
const SCALING_MATRIX = readInterpretMatrix('scaling')
const WITNESS_MATRIX = readInterpretMatrix('witness')
const NEGATION_MATRIX = readInterpretMatrix('negation')
const AGREEMENT_MATRIX = readInterpretMatrix('agreement')
const AGGREGATION_MATRIX = readInterpretMatrix('aggregation')
const MEASURE_MATRIX = readInterpretMatrix('measure')
const BOUND_MATRIX = readInterpretMatrix('bound')
const PAIRING_MATRIX = readInterpretMatrix('pairing')
const RANKING_MATRIX = readInterpretMatrix('ranking')
const VERIFY_MATRIX = readInterpretMatrix('verify')

describe('interpret lifecycle transition matrix', () => {
	it('passes structural soundness and formal transition checks across all states and events', () => {
		expect(LIFECYCLE_MATRIX.findings).toEqual([])
		expect(scanMatrix(LIFECYCLE_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(LIFECYCLE_MATRIX, 'from', LIFECYCLE_STATES)).toEqual([])
		expect(scanMatrixUnlisted(LIFECYCLE_MATRIX, 'event', INTERPRET_LIFECYCLE_EVENTS)).toEqual([])
		expect(
			scanMatrixTransitions(LIFECYCLE_MATRIX, {
				states: LIFECYCLE_STATES,
				events: INTERPRET_LIFECYCLE_EVENTS,
				initial: ['empty'],
				terminal: ['destroyed'],
				time: 'ruled',
			}),
		).toEqual([])
		expect(scanMatrixSilent(LIFECYCLE_MATRIX, LIFECYCLE_SUBJECTS, 'to', 'ruled')).toEqual([])
		expect(scanMatrixIdle(LIFECYCLE_MATRIX, LIFECYCLE_SUBJECTS, 'ruled')).toEqual([])
	})

	it('executes real Interpret lifecycle transition scenarios cleanly', async () => {
		const scenarios = buildLifecycleScenarios()
		const instances: Array<ReturnType<typeof buildCorpusInterpret>> = []
		try {
			await executeScenarios(scenarios, () => {
				const interpret = buildCorpusInterpret([])
				instances.push(interpret)
				return { interpret, recipe: buildInsuranceRecipe() }
			})
			expect(instances).toHaveLength(scenarios.length)
		} finally {
			for (const interpret of instances) interpret.destroy()
		}
	})

	it('rejects planted missing transitions, terminal leaks, and conflicting rules', () => {
		const options = {
			states: LIFECYCLE_STATES,
			events: INTERPRET_LIFECYCLE_EVENTS,
			initial: ['empty'],
			terminal: ['destroyed'],
			time: 'ruled',
		} as const
		expect(
			scanMatrixTransitions(dropMatrixRow(LIFECYCLE_MATRIX, 'lifecycle-7'), options).length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixTransitions(
				replaceMatrixOutcome(LIFECYCLE_MATRIX, 'lifecycle-11', 'to', 'seeded'),
				options,
			).length,
		).toBeGreaterThan(0)
		expect(
			scanMatrix(appendMatrixConflict(LIFECYCLE_MATRIX, 'lifecycle-1', 'to', 'destroyed')).length,
		).toBeGreaterThan(0)
	})
})

describe('recipe matching decision matrix', () => {
	it('passes structural soundness and matches matchRecipe across all 16 combinations', () => {
		expect(MATCHING_MATRIX.findings).toEqual([])
		expect(scanMatrix(MATCHING_MATRIX)).toEqual([])
		for (const column of ['hasDomain', 'hasRecipe', 'tiedBest', 'meetsFloor']) {
			expect(scanMatrixUnlisted(MATCHING_MATRIX, column, [false, true])).toEqual([])
		}
		const cases = buildMatchingCases(matchRecipe)
		expect(cases).toHaveLength(16)
		expect(scanMatrixCases(MATCHING_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(MATCHING_MATRIX, MATCHING_SUBJECTS, 'selection', 'ruled')).toEqual([])
		expect(scanMatrixIdle(MATCHING_MATRIX, MATCHING_SUBJECTS, 'ruled')).toEqual([])
		expect(
			scanMatrixSpoken(MATCHING_MATRIX, [
				[/\bfloor\b/i, ['meetsFloor']],
				[/\btied\b/i, ['tiedBest']],
			]),
		).toEqual([])
	})

	it('rejects planted gaps, wrong outcomes, ungrounded rationales, and filtered silence', () => {
		const cases = buildMatchingCases(matchRecipe)
		expect(
			scanMatrixCases(dropMatrixRow(MATCHING_MATRIX, 'matching-5'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(MATCHING_MATRIX, 'matching-4', 'selection', 'matched'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixSpoken(
				replaceMatrixWhy(MATCHING_MATRIX, 'matching-1', 'Exceeds floor without domain.'),
				[[/\bfloor\b/i, ['meetsFloor']]],
			).length,
		).toBeGreaterThan(0)
		const subset = filterMatrixRows(MATCHING_MATRIX, (row) => row.id === 'matching-1')
		expect(
			scanMatrixSilent(subset, MATCHING_SUBJECTS, 'selection', 'ruled').length,
		).toBeGreaterThan(0)
	})
})

describe('clarifier ambiguity decision matrix', () => {
	it('passes structural soundness and matches real Clarifier output across all 24 combinations', () => {
		expect(CLARIFIER_MATRIX.findings).toEqual([])
		expect(scanMatrix(CLARIFIER_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(CLARIFIER_MATRIX, 'fault', ['clear', 'missing', 'other'])).toEqual([])
		for (const column of ['underFloor', 'stated', 'hasUnclaimed']) {
			expect(scanMatrixUnlisted(CLARIFIER_MATRIX, column, [false, true])).toEqual([])
		}
		const cases = buildClarifierCases(new Clarifier({ floor: 0.5 }))
		expect(cases).toHaveLength(24)
		expect(scanMatrixCases(CLARIFIER_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(CLARIFIER_MATRIX, CLARIFIER_SUBJECTS, 'asks', 'ruled')).toEqual([])
		expect(scanMatrixSilent(CLARIFIER_MATRIX, CLARIFIER_SUBJECTS, 'candidates', 'ruled')).toEqual(
			[],
		)
		expect(scanMatrixIdle(CLARIFIER_MATRIX, CLARIFIER_SUBJECTS, 'ruled')).toEqual([])
		expect(
			scanMatrixSpoken(CLARIFIER_MATRIX, [
				[/\bunclaimed\b/i, ['hasUnclaimed']],
				[/\bfloor\b/i, ['underFloor']],
			]),
		).toEqual([])
	})

	it('rejects planted gaps, unreachable rows, and invalid multi-axis combinations', () => {
		const cases = buildClarifierCases(new Clarifier({ floor: 0.5 }))
		expect(
			scanMatrixCases(dropMatrixRow(CLARIFIER_MATRIX, 'clarifier-6'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixIdle(
				replaceMatrixRow(CLARIFIER_MATRIX, 'clarifier-2', (row) => ({
					...row,
					checks: [...row.checks, { field: 'stated', comparison: 'equals', value: true }],
				})),
				buildMatrixSubjects({
					fault: ['clear', 'missing', 'other'],
					underFloor: [false, true],
					stated: [false],
					hasUnclaimed: [false, true],
				}),
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('option resolution decision matrix', () => {
	it('passes structural soundness and matches every real option door outcome', () => {
		expect(OPTIONS_MATRIX.findings).toEqual([])
		expect(scanMatrix(OPTIONS_MATRIX)).toEqual([])
		const cases = buildOptionsCases()
		expect(cases).toHaveLength(11)
		expect(scanMatrixCases(OPTIONS_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(OPTIONS_MATRIX, OPTIONS_SUBJECTS, 'outcome', 'ruled')).toEqual([])
		expect(scanMatrixIdle(OPTIONS_MATRIX, OPTIONS_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted outcome or row regressions on option doors', () => {
		const cases = buildOptionsCases()
		expect(
			scanMatrixCases(dropMatrixRow(OPTIONS_MATRIX, 'options-6'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(OPTIONS_MATRIX, 'options-7', 'outcome', 'OPTIONS'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('register selection and variant precedence decision matrix', () => {
	it('passes structural soundness and matches Narrator across all 32 register combinations', () => {
		expect(REGISTER_MATRIX.findings).toEqual([])
		expect(scanMatrix(REGISTER_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(REGISTER_MATRIX, 'register', NARRATOR_REGISTERS)).toEqual([])
		expect(scanMatrixUnlisted(REGISTER_MATRIX, 'ordinal', [0, 1])).toEqual([])
		for (const column of ['lexiconOverride', 'variantsOverride']) {
			expect(scanMatrixUnlisted(REGISTER_MATRIX, column, ['absent', 'present'])).toEqual([])
		}
		const cases = buildRegisterCases()
		expect(cases).toHaveLength(32)
		expect(scanMatrixCases(REGISTER_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(REGISTER_MATRIX, REGISTER_SUBJECTS, 'source', 'ruled')).toEqual([])
		expect(scanMatrixIdle(REGISTER_MATRIX, REGISTER_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted register precedence or punctuation errors', () => {
		const cases = buildRegisterCases()
		expect(
			scanMatrixCases(dropMatrixRow(REGISTER_MATRIX, 'register-3'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(REGISTER_MATRIX, 'register-6', 'source', 'registerPool'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('narration sense, polarity, partial rating, and refusal context decision matrix', () => {
	it('passes structural soundness and matches Narrator and FamilyNarrator outputs', () => {
		expect(SENSE_MATRIX.findings).toEqual([])
		expect(scanMatrix(SENSE_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(SENSE_MATRIX, 'surface', [
				'rule',
				'verdict',
				'fact',
				'rating',
				'neighborRefusal',
				'reasonRefusal',
			]),
		).toEqual([])
		expect(
			scanMatrixUnlisted(SENSE_MATRIX, 'context', [
				'requirement',
				'breach',
				'breachNonStandard',
				'breachStandard',
				'positiveUnmet',
				'xorOrNegatedMet',
				'partial',
				'faulted',
				'withWord',
				'noWord',
				'withDef',
				'noDef',
			]),
		).toEqual([])
		const cases = buildSenseCases()
		expect(cases).toHaveLength(12)
		expect(scanMatrixCases(SENSE_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(SENSE_MATRIX, SENSE_SUBJECTS, 'frame', 'ruled')).toEqual([])
		expect(scanMatrixIdle(SENSE_MATRIX, SENSE_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted sense frame mismatches', () => {
		const cases = buildSenseCases()
		expect(
			scanMatrixCases(dropMatrixRow(SENSE_MATRIX, 'sense-5'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(SENSE_MATRIX, 'sense-3', 'frame', 'fact.equal'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('readback cues, link closure, and shorts decision matrix', () => {
	it('passes structural soundness and matches Narrator.verify across all 11 scenarios', () => {
		expect(READBACK_MATRIX.findings).toEqual([])
		expect(scanMatrix(READBACK_MATRIX)).toEqual([])
		const cases = buildReadbackCases()
		expect(cases).toHaveLength(11)
		expect(scanMatrixCases(READBACK_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(READBACK_MATRIX, READBACK_SUBJECTS, 'passed', 'ruled')).toEqual([])
		expect(scanMatrixIdle(READBACK_MATRIX, READBACK_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted readback pass/polarity regressions', () => {
		const cases = buildReadbackCases()
		expect(
			scanMatrixCases(dropMatrixRow(READBACK_MATRIX, 'readback-11'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(READBACK_MATRIX, 'readback-7', 'passed', 'pass'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('account prose realization decision matrix', () => {
	it('passes structural soundness and matches renderProse across all 16 combinations', () => {
		expect(PROSE_MATRIX.findings).toEqual([])
		expect(scanMatrix(PROSE_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(PROSE_MATRIX, 'detail', ['line', 'reasons', 'full'])).toEqual([])
		expect(scanMatrixUnlisted(PROSE_MATRIX, 'layout', PROSE_LAYOUTS)).toEqual([])
		expect(
			scanMatrixUnlisted(PROSE_MATRIX, 'children', [
				'folded',
				'unfolded',
				'ended',
				'multiLower',
				'section',
			]),
		).toEqual([])
		const cases = buildProseCases()
		expect(cases).toHaveLength(16)
		expect(scanMatrixCases(PROSE_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(PROSE_MATRIX, PROSE_SUBJECTS, 'separator', 'ruled')).toEqual([])
		expect(scanMatrixSilent(PROSE_MATRIX, PROSE_SUBJECTS, 'includesNonDecisive', 'ruled')).toEqual(
			[],
		)
		expect(scanMatrixIdle(PROSE_MATRIX, PROSE_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted prose separator or leaf-inclusion regressions', () => {
		const cases = buildProseCases()
		expect(
			scanMatrixCases(dropMatrixRow(PROSE_MATRIX, 'prose-12'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(PROSE_MATRIX, 'prose-11', 'includesNonDecisive', 'omitted'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('clarifier question selection decision matrix', () => {
	it('passes structural soundness and matches Clarifier question sources across all 11 scenarios', () => {
		expect(QUESTION_MATRIX.findings).toEqual([])
		expect(scanMatrix(QUESTION_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(QUESTION_MATRIX, 'fault', ['clear', 'missing', 'other'])).toEqual([])
		for (const column of ['suppressed', 'defaulted', 'hasQuestion', 'hasDescription']) {
			expect(scanMatrixUnlisted(QUESTION_MATRIX, column, [false, true])).toEqual([])
		}
		const cases = buildQuestionCases()
		expect(cases).toHaveLength(11)
		expect(scanMatrixCases(QUESTION_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(QUESTION_MATRIX, QUESTION_SUBJECTS, 'emitted', 'ruled')).toEqual([])
		expect(scanMatrixSilent(QUESTION_MATRIX, QUESTION_SUBJECTS, 'source', 'ruled')).toEqual([])
		expect(scanMatrixIdle(QUESTION_MATRIX, QUESTION_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted question source or suppression regressions', () => {
		const cases = buildQuestionCases()
		expect(
			scanMatrixCases(dropMatrixRow(QUESTION_MATRIX, 'question-1'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(QUESTION_MATRIX, 'question-5', 'source', 'description'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('open-turn continuation decision matrix', () => {
	it('passes structural soundness, M11 coverage, single-slot replies, verbal revision, and C10 subject gating across all 15 combinations', () => {
		expect(CONTINUATION_MATRIX.findings).toEqual([])
		expect(scanMatrix(CONTINUATION_MATRIX)).toEqual([])
		for (const column of ['namesDomain', 'keywordTie', 'actionConflict']) {
			expect(scanMatrixUnlisted(CONTINUATION_MATRIX, column, [false, true])).toEqual([])
		}
		expect(
			scanMatrixUnlisted(CONTINUATION_MATRIX, 'continued', [
				'absent',
				'unmatched',
				'failed',
				'unheld',
				'reversioned',
				'settled',
				'open',
			]),
		).toEqual([])
		expect(
			scanMatrixUnlisted(CONTINUATION_MATRIX, 'evidence', [
				'anchored',
				'singleReply',
				'multiReply',
				'cuedAnchored',
				'cuedBare',
				'ungrounded',
			]),
		).toEqual([])
		const cases = buildContinuationCases()
		expect(cases).toHaveLength(15)
		expect(scanMatrixCases(CONTINUATION_MATRIX, cases, 'ruled')).toEqual([])
		expect(
			scanMatrixSilent(CONTINUATION_MATRIX, CONTINUATION_SUBJECTS, 'outcome', 'ruled'),
		).toEqual([])
		expect(
			scanMatrixSilent(CONTINUATION_MATRIX, CONTINUATION_SUBJECTS, 'subjectAllowed', 'ruled'),
		).toEqual([])
		expect(scanMatrixIdle(CONTINUATION_MATRIX, CONTINUATION_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted missing continuation rows or outcome regressions', () => {
		const cases = buildContinuationCases()
		expect(
			scanMatrixCases(dropMatrixRow(CONTINUATION_MATRIX, 'continuation-11'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(dropMatrixRow(CONTINUATION_MATRIX, 'continuation-14'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(CONTINUATION_MATRIX, 'continuation-8', 'outcome', 'inherited'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('readback syntactic scope decision matrix (M12)', () => {
	it('passes structural soundness, M12 coverage, and aside isolation across all scenarios', () => {
		expect(SCOPE_MATRIX.findings).toEqual([])
		expect(scanMatrix(SCOPE_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(SCOPE_MATRIX, 'bracket', ['sentence', 'heading', 'clause', 'aside']),
		).toEqual([])
		expect(
			scanMatrixUnlisted(SCOPE_MATRIX, 'origin', ['account', 'part', 'label', 'short']),
		).toEqual([])
		expect(scanMatrixUnlisted(SCOPE_MATRIX, 'overlap', ['plain', 'contained'])).toEqual([])
		expect(scanMatrixUnlisted(SCOPE_MATRIX, 'truth', ['clean', 'swapped'])).toEqual([])
		const cases = buildScopeCases()
		expect(cases).toHaveLength(SCOPE_SUBJECTS.length)
		expect(scanMatrixCases(SCOPE_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(SCOPE_MATRIX, SCOPE_SUBJECTS, 'passed', 'ruled')).toEqual([])
		expect(scanMatrixSilent(SCOPE_MATRIX, SCOPE_SUBJECTS, 'isolated', 'ruled')).toEqual([])
		expect(scanMatrixIdle(SCOPE_MATRIX, SCOPE_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted scope regression mutations', () => {
		const cases = buildScopeCases()
		expect(
			scanMatrixCases(dropMatrixRow(SCOPE_MATRIX, 'scope-6'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(SCOPE_MATRIX, 'scope-2', 'passed', 'pass'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('comparator direction and strict verification decision matrix (M13)', () => {
	it('passes structural soundness, M13 coverage, and directional verification across strict modes', () => {
		expect(DIRECTION_MATRIX.findings).toEqual([])
		expect(scanMatrix(DIRECTION_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(DIRECTION_MATRIX, 'mutation', [
				'clean',
				'flip',
				'swappedOrder',
				'causalReversal',
				'unexpected',
			]),
		).toEqual([])
		expect(scanMatrixUnlisted(DIRECTION_MATRIX, 'strict', [false, true])).toEqual([])
		const cases = buildDirectionCases()
		expect(cases).toHaveLength(DIRECTION_SUBJECTS.length)
		expect(scanMatrixCases(DIRECTION_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(DIRECTION_MATRIX, DIRECTION_SUBJECTS, 'passed', 'ruled')).toEqual([])
		expect(scanMatrixSilent(DIRECTION_MATRIX, DIRECTION_SUBJECTS, 'reported', 'ruled')).toEqual([])
		expect(scanMatrixIdle(DIRECTION_MATRIX, DIRECTION_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted direction and strict verification regressions', () => {
		const cases = buildDirectionCases()
		expect(
			scanMatrixCases(dropMatrixRow(DIRECTION_MATRIX, 'direction-3'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(DIRECTION_MATRIX, 'direction-3', 'passed', 'pass'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('multi-turn belief contraction decision matrix (M14)', () => {
	it('passes structural soundness and M14 contraction semantics across all history sequences', () => {
		expect(REVISION_MATRIX.findings).toEqual([])
		expect(scanMatrix(REVISION_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(REVISION_MATRIX, 'history', [
				'stated',
				'restated',
				'conflict',
				'correction',
				'negation',
				'tie',
				'otherFieldRefusal',
				'amended',
			]),
		).toEqual([])
		const cases = buildRevisionCases()
		expect(cases).toHaveLength(REVISION_SUBJECTS.length)
		expect(scanMatrixCases(REVISION_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(REVISION_MATRIX, REVISION_SUBJECTS, 'carried', 'ruled')).toEqual([])
		expect(scanMatrixSilent(REVISION_MATRIX, REVISION_SUBJECTS, 'asked', 'ruled')).toEqual([])
		expect(scanMatrixIdle(REVISION_MATRIX, REVISION_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted belief contraction regressions', () => {
		const cases = buildRevisionCases()
		expect(
			scanMatrixCases(dropMatrixRow(REVISION_MATRIX, 'revision-3'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(REVISION_MATRIX, 'revision-3', 'carried', 'kept'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('exact scaling, cardinal DFA, and delimiter admission decision matrix (M15)', () => {
	it('passes structural soundness and M15 numeric/delimiter outcomes', () => {
		expect(SCALING_MATRIX.findings).toEqual([])
		expect(scanMatrix(SCALING_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(SCALING_MATRIX, 'construct', [
				'decimalScale',
				'precisionOverflow',
				'integerOverflow',
				'cardinalValid',
				'cardinalRepeatHundred',
				'cardinalAscendingScale',
				'keyColon',
				'parenthesized',
				'markdownBold',
				'unbalancedParen',
				'currencyColon',
				'hyphenModifier',
				'postAnchorHedge',
			]),
		).toEqual([])
		const cases = buildScalingCases()
		expect(cases).toHaveLength(SCALING_SUBJECTS.length)
		expect(scanMatrixCases(SCALING_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(SCALING_MATRIX, SCALING_SUBJECTS, 'outcome', 'ruled')).toEqual([])
		expect(scanMatrixSilent(SCALING_MATRIX, SCALING_SUBJECTS, 'unreadableCause', 'ruled')).toEqual(
			[],
		)
		expect(scanMatrixIdle(SCALING_MATRIX, SCALING_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted scaling or cardinal DFA regressions', () => {
		const cases = buildScalingCases()
		expect(
			scanMatrixCases(dropMatrixRow(SCALING_MATRIX, 'scaling-2'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(SCALING_MATRIX, 'scaling-4', 'unreadableCause', 'clear'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('minimal witness selection decision matrix (M16)', () => {
	it('passes structural soundness and M16 minimal-witness outcomes', () => {
		expect(WITNESS_MATRIX.findings).toEqual([])
		expect(scanMatrix(WITNESS_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(WITNESS_MATRIX, 'mode', ['default', 'minimal'])).toEqual([])
		expect(
			scanMatrixUnlisted(WITNESS_MATRIX, 'shape', [
				'orSmallRight',
				'orTie',
				'andSingleUnmet',
				'andSmallRight',
				'impliesSmallRight',
				'orAllUnread',
				'mixedMetUnread',
				'nestedXor',
			]),
		).toEqual([])
		const cases = buildWitnessCases()
		expect(cases).toHaveLength(WITNESS_SUBJECTS.length)
		expect(scanMatrixCases(WITNESS_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(WITNESS_MATRIX, WITNESS_SUBJECTS, 'selected', 'ruled')).toEqual([])
		expect(scanMatrixSilent(WITNESS_MATRIX, WITNESS_SUBJECTS, 'witnessValid', 'ruled')).toEqual([])
		expect(scanMatrixIdle(WITNESS_MATRIX, WITNESS_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted minimal witness selection regressions', () => {
		const cases = buildWitnessCases()
		expect(
			scanMatrixCases(dropMatrixRow(WITNESS_MATRIX, 'witness-2'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(WITNESS_MATRIX, 'witness-2', 'selected', 'firstBranch'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('Strong Kleene guide negation pushdown decision matrix (M17)', () => {
	it('passes structural soundness and M17 3-valued Strong Kleene outcomes', () => {
		expect(NEGATION_MATRIX.findings).toEqual([])
		expect(scanMatrix(NEGATION_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(NEGATION_MATRIX, 'register', ['standard', 'plain'])).toEqual([])
		expect(
			scanMatrixUnlisted(NEGATION_MATRIX, 'construct', [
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
			]),
		).toEqual([])
		const cases = buildNegationCases()
		expect(cases).toHaveLength(NEGATION_SUBJECTS.length)
		expect(scanMatrixCases(NEGATION_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(NEGATION_MATRIX, NEGATION_SUBJECTS, 'pushed', 'ruled')).toEqual([])
		expect(
			scanMatrixSilent(NEGATION_MATRIX, NEGATION_SUBJECTS, 'kleeneEquivalent', 'ruled'),
		).toEqual([])
		expect(scanMatrixIdle(NEGATION_MATRIX, NEGATION_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted negation pushdown regressions', () => {
		const cases = buildNegationCases()
		expect(
			scanMatrixCases(dropMatrixRow(NEGATION_MATRIX, 'negation-7'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(NEGATION_MATRIX, 'negation-7', 'pushed', 'keptNegated'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('grammatical agreement and count realization decision matrix (M18)', () => {
	it('passes structural soundness and M18 agreement and count outcomes', () => {
		expect(AGREEMENT_MATRIX.findings).toEqual([])
		expect(scanMatrix(AGREEMENT_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(AGREEMENT_MATRIX, 'register', [...NARRATOR_REGISTERS])).toEqual([])
		expect(
			scanMatrixUnlisted(AGREEMENT_MATRIX, 'kind', [
				'singularField',
				'pluralField',
				'countOne',
				'countMany',
				'pluralCustomComparison',
			]),
		).toEqual([])
		const cases = buildAgreementCases()
		expect(cases).toHaveLength(AGREEMENT_SUBJECTS.length)
		expect(scanMatrixCases(AGREEMENT_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(AGREEMENT_MATRIX, AGREEMENT_SUBJECTS, 'surfaceForm', 'ruled')).toEqual(
			[],
		)
		expect(scanMatrixSilent(AGREEMENT_MATRIX, AGREEMENT_SUBJECTS, 'verified', 'ruled')).toEqual([])
		expect(scanMatrixIdle(AGREEMENT_MATRIX, AGREEMENT_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted grammatical agreement regressions', () => {
		const cases = buildAgreementCases()
		expect(
			scanMatrixCases(dropMatrixRow(AGREEMENT_MATRIX, 'agreement-5'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(AGREEMENT_MATRIX, 'agreement-5', 'surfaceForm', 'singularCopula'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('prose aggregation, shortening, and margin realization decision matrix (M19)', () => {
	it('passes structural soundness and M19 realization and verification outcomes', () => {
		expect(AGGREGATION_MATRIX.findings).toEqual([])
		expect(scanMatrix(AGGREGATION_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(AGGREGATION_MATRIX, 'feature', [
				'defaultFlat',
				'intervalFusion',
				'intervalReversedBounds',
				'sharedSubjectPair',
				'sharedSubjectTriple',
				'shortenedInjective',
				'shortenedCollision',
				'headOpener',
				'becauseSubordination',
				'contrastNonDecisive',
				'marginPlain',
				'marginStandard',
				'marginZero',
				'marginPercent',
			]),
		).toEqual([])
		const cases = buildAggregationCases()
		expect(cases).toHaveLength(AGGREGATION_SUBJECTS.length)
		expect(scanMatrixCases(AGGREGATION_MATRIX, cases, 'ruled')).toEqual([])
		expect(
			scanMatrixSilent(AGGREGATION_MATRIX, AGGREGATION_SUBJECTS, 'realization', 'ruled'),
		).toEqual([])
		expect(scanMatrixSilent(AGGREGATION_MATRIX, AGGREGATION_SUBJECTS, 'verified', 'ruled')).toEqual(
			[],
		)
		expect(scanMatrixIdle(AGGREGATION_MATRIX, AGGREGATION_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted prose aggregation or margin verification regressions', () => {
		const cases = buildAggregationCases()
		expect(
			scanMatrixCases(dropMatrixRow(AGGREGATION_MATRIX, 'aggregation-2'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(AGGREGATION_MATRIX, 'aggregation-3', 'verified', 'pass'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('quantity measure, conversion, and Law G decision matrix (M20)', () => {
	it('passes structural soundness and M20 measure and compound outcomes', () => {
		expect(MEASURE_MATRIX.findings).toEqual([])
		expect(scanMatrix(MEASURE_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(MEASURE_MATRIX, 'scenario', [
				'unmeasuredParity',
				'sameUnitLength',
				'linearConvertLength',
				'linearConvertVolume',
				'affineTemperature',
				'exactSixDecimalRefused',
				'overflowConversion',
				'currencyIsolation',
				'crossFiberDuration',
				'outOfTableUnit',
				'compoundDescendingSum',
				'compoundNonDescending',
				'countPartsRefusal',
				'countNonPartAdmission',
			]),
		).toEqual([])
		const cases = buildMeasureCases()
		expect(cases).toHaveLength(MEASURE_SUBJECTS.length)
		expect(scanMatrixCases(MEASURE_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(MEASURE_MATRIX, MEASURE_SUBJECTS, 'outcome', 'ruled')).toEqual([])
		expect(scanMatrixSilent(MEASURE_MATRIX, MEASURE_SUBJECTS, 'valueMatch', 'ruled')).toEqual([])
		expect(scanMatrixIdle(MEASURE_MATRIX, MEASURE_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted measure or Law G outcome regressions', () => {
		const cases = buildMeasureCases()
		expect(
			scanMatrixCases(dropMatrixRow(MEASURE_MATRIX, 'measure-11'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(MEASURE_MATRIX, 'measure-13', 'outcome', 'bound'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('quantity bound and D25 target gating decision matrix (M21)', () => {
	it('passes structural soundness and M21 bound gating outcomes', () => {
		expect(BOUND_MATRIX.findings).toEqual([])
		expect(scanMatrix(BOUND_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(BOUND_MATRIX, 'target', [
				'boundShape',
				'measuredScalar',
				'unmeasuredScalar',
			]),
		).toEqual([])
		expect(
			scanMatrixUnlisted(BOUND_MATRIX, 'form', [
				'fromCue',
				'toCue',
				'aboveCue',
				'belowCue',
				'betweenRange',
				'commaAndUp',
				'reversedBetween',
				'orAlternative',
			]),
		).toEqual([])
		const cases = buildBoundCases()
		expect(cases).toHaveLength(BOUND_SUBJECTS.length)
		expect(scanMatrixCases(BOUND_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(BOUND_MATRIX, BOUND_SUBJECTS, 'outcome', 'ruled')).toEqual([])
		expect(scanMatrixSilent(BOUND_MATRIX, BOUND_SUBJECTS, 'relation', 'ruled')).toEqual([])
		expect(scanMatrixIdle(BOUND_MATRIX, BOUND_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted bound gating regressions', () => {
		const cases = buildBoundCases()
		expect(
			scanMatrixCases(dropMatrixRow(BOUND_MATRIX, 'bound-6'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(BOUND_MATRIX, 'bound-11', 'outcome', 'scalar'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('measured pairing, bounded repairs, and discrete values decision matrix (M22)', () => {
	it('passes structural soundness and M22 pairing, repair, and value outcomes', () => {
		expect(PAIRING_MATRIX.findings).toEqual([])
		expect(scanMatrix(PAIRING_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(PAIRING_MATRIX, 'feature', [
				'unmeasuredTiePreserved',
				'measuredForwardOrder',
				'unitSpanAbsorption',
				'pastPlanCorrection',
				'contrastInsteadOf',
				'contrastNotXY',
				'hesitantWaitRefused',
				'discreteBooleanPositive',
				'discreteBooleanNegated',
				'discreteInterrogative',
				'discreteEnumNegated',
				'discreteConflict',
			]),
		).toEqual([])
		const cases = buildPairingCases()
		expect(cases).toHaveLength(PAIRING_SUBJECTS.length)
		expect(scanMatrixCases(PAIRING_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(PAIRING_MATRIX, PAIRING_SUBJECTS, 'outcome', 'ruled')).toEqual([])
		expect(scanMatrixSilent(PAIRING_MATRIX, PAIRING_SUBJECTS, 'reason', 'ruled')).toEqual([])
		expect(scanMatrixIdle(PAIRING_MATRIX, PAIRING_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted pairing, correction, or discrete-value regressions', () => {
		const cases = buildPairingCases()
		expect(
			scanMatrixCases(dropMatrixRow(PAIRING_MATRIX, 'pairing-4'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(PAIRING_MATRIX, 'pairing-9', 'outcome', 'bound'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('Strong Kleene field standing, ambiguity ranking, and prompt limit decision matrix (M23)', () => {
	it('passes structural soundness and M23 standing, ranking, and formatter limit outcomes', () => {
		expect(RANKING_MATRIX.findings).toEqual([])
		expect(scanMatrix(RANKING_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(RANKING_MATRIX, 'scenario', [
				'logicalDecisiveFirst',
				'logicalShortCircuitMoot',
				'quantitativeRequiredCheck',
				'symbolicTransitiveComputed',
				'deductiveFactRequired',
				'statusSettled',
				'statusDefaulted',
				'statusOptional',
				'statusBlocked',
				'statusDoubted',
				'statusFaulted',
				'formatterLimit',
			]),
		).toEqual([])
		const cases = buildRankingCases()
		expect(cases).toHaveLength(RANKING_SUBJECTS.length)
		expect(scanMatrixCases(RANKING_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(RANKING_MATRIX, RANKING_SUBJECTS, 'ordering', 'ruled')).toEqual([])
		expect(scanMatrixSilent(RANKING_MATRIX, RANKING_SUBJECTS, 'standing', 'ruled')).toEqual([])
		expect(scanMatrixIdle(RANKING_MATRIX, RANKING_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted ranking or standing regressions', () => {
		const cases = buildRankingCases()
		expect(
			scanMatrixCases(dropMatrixRow(RANKING_MATRIX, 'ranking-1'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(RANKING_MATRIX, 'ranking-12', 'ordering', 'unchanged'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})

describe('four-mode read-back verification under Wave 4 scoping decision matrix (M24)', () => {
	it('passes structural soundness and M24 four-mode verify outcomes', () => {
		expect(VERIFY_MATRIX.findings).toEqual([])
		expect(scanMatrix(VERIFY_MATRIX)).toEqual([])
		expect(
			scanMatrixUnlisted(VERIFY_MATRIX, 'reasoning', [
				'quantitative',
				'logical',
				'symbolic',
				'deductive',
			]),
		).toEqual([])
		expect(scanMatrixUnlisted(VERIFY_MATRIX, 'detail', ['line', 'reasons'])).toEqual([])
		expect(
			scanMatrixUnlisted(VERIFY_MATRIX, 'control', [
				'clean',
				'reference',
				'titleWord',
				'missing',
				'swap',
			]),
		).toEqual([])
		const cases = buildVerifyCases()
		expect(cases).toHaveLength(VERIFY_SUBJECTS.length)
		expect(scanMatrixCases(VERIFY_MATRIX, cases, 'ruled')).toEqual([])
		expect(scanMatrixSilent(VERIFY_MATRIX, VERIFY_SUBJECTS, 'passed', 'ruled')).toEqual([])
		expect(scanMatrixSilent(VERIFY_MATRIX, VERIFY_SUBJECTS, 'polarity', 'ruled')).toEqual([])
		expect(scanMatrixIdle(VERIFY_MATRIX, VERIFY_SUBJECTS, 'ruled')).toEqual([])
	})

	it('rejects planted verification regressions', () => {
		const cases = buildVerifyCases()
		expect(
			scanMatrixCases(dropMatrixRow(VERIFY_MATRIX, 'verify-9'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(VERIFY_MATRIX, 'verify-14', 'passed', 'pass'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})
