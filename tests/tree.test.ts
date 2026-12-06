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
	CLARIFIER_SUBJECTS,
	CONTINUATION_SUBJECTS,
	LIFECYCLE_EVENTS,
	LIFECYCLE_STATES,
	LIFECYCLE_SUBJECTS,
	MATCHING_SUBJECTS,
	OPTIONS_SUBJECTS,
	PROSE_SUBJECTS,
	QUESTION_SUBJECTS,
	READBACK_SUBJECTS,
	REGISTER_SUBJECTS,
	SENSE_SUBJECTS,
	buildClarifierCases,
	buildContinuationCases,
	buildCorpusInterpret,
	buildInsuranceRecipe,
	buildLifecycleScenarios,
	buildMatchingCases,
	buildOptionsCases,
	buildProseCases,
	buildQuestionCases,
	buildReadbackCases,
	buildRegisterCases,
	buildSenseCases,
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

describe('interpret lifecycle transition matrix', () => {
	it('passes structural soundness and formal transition checks across all states and events', () => {
		expect(LIFECYCLE_MATRIX.findings).toEqual([])
		expect(scanMatrix(LIFECYCLE_MATRIX)).toEqual([])
		expect(scanMatrixUnlisted(LIFECYCLE_MATRIX, 'from', LIFECYCLE_STATES)).toEqual([])
		expect(scanMatrixUnlisted(LIFECYCLE_MATRIX, 'event', LIFECYCLE_EVENTS)).toEqual([])
		expect(
			scanMatrixTransitions(LIFECYCLE_MATRIX, {
				states: LIFECYCLE_STATES,
				events: LIFECYCLE_EVENTS,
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
			events: LIFECYCLE_EVENTS,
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
		const cases = buildSenseCases()
		expect(cases).toHaveLength(10)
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
	it('passes structural soundness, M11 coverage, and C10 subject gating across all 12 combinations', () => {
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
			scanMatrixUnlisted(CONTINUATION_MATRIX, 'evidence', ['anchored', 'bareNumber', 'ungrounded']),
		).toEqual([])
		const cases = buildContinuationCases()
		expect(cases).toHaveLength(12)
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
			scanMatrixCases(
				replaceMatrixOutcome(CONTINUATION_MATRIX, 'continuation-8', 'outcome', 'inherited'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})
