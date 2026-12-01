import { Clarifier, matchRecipe } from '@src/core'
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
	LIFECYCLE_EVENTS,
	LIFECYCLE_STATES,
	LIFECYCLE_SUBJECTS,
	MATCHING_SUBJECTS,
	buildClarifierCases,
	buildCorpusInterpret,
	buildInsuranceRecipe,
	buildLifecycleScenarios,
	buildMatchingCases,
} from './setup.js'
import { readInterpretMatrix } from './setupServer.js'

const LIFECYCLE_MATRIX = readInterpretMatrix('lifecycle')
const MATCHING_MATRIX = readInterpretMatrix('matching')
const CLARIFIER_MATRIX = readInterpretMatrix('clarifier')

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
