import type { WorkflowDefinition } from '@orkestrel/workflow'
import { createRecorder, requireValue } from '@orkestrel/test'
import { createWorkflow, createWorkflowRunner } from '@orkestrel/workflow'
import {
	cloneFamilyPhaseSnapshot,
	cloneFamilyTaskResult,
	cloneFamilyTaskSnapshot,
	cloneFamilyWorkflowSnapshot,
} from '@src/core'
import { describe, expect, it, onTestFinished } from 'vitest'

// A release of two phases whose parts hold descriptions and a concurrency, which no copy keeps.
const RELEASE: WorkflowDefinition = {
	id: 'release',
	name: 'Release',
	description: 'Builds and ships one version.',
	phases: [
		{
			id: 'build',
			name: 'Build',
			description: 'Compiles the sources.',
			tasks: [
				{ id: 'compile', name: 'Compile', behavior: 'compile', retries: 1 },
				{ id: 'lint', name: 'Lint', behavior: 'lint' },
			],
		},
		{
			id: 'ship',
			name: 'Ship',
			description: 'Publishes the build.',
			concurrency: 1,
			tasks: [{ id: 'upload', name: 'Upload', behavior: 'upload' }],
		},
	],
}

describe('the owned workflow snapshot', () => {
	it('`cloneFamilyWorkflowSnapshot` copies the members an account reads from a real snapshot and drops every other', async () => {
		const artifact = { path: 'dist/app.js' }
		const tree = createWorkflow(RELEASE)
		const runner = createWorkflowRunner({
			functions: {
				compile: () => {
					tree.phase('ship')?.skip()
					return artifact
				},
				lint: () => {
					throw new Error('lint broke')
				},
				upload: () => 'uploaded',
			},
		})
		onTestFinished(() => runner.destroy())
		const snapshot = (await runner.execute(tree)).workflow.snapshot()
		expect([
			['paused', 'created', 'description'].map((key) => key in snapshot),
			cloneFamilyWorkflowSnapshot(snapshot),
		]).toEqual([
			[true, true, true],
			{
				phases: [
					{
						id: 'build',
						name: 'Build',
						status: 'failed',
						bail: false,
						tasks: [
							{
								id: 'compile',
								name: 'Compile',
								status: 'completed',
								attempts: 1,
								retries: 1,
								result: { result: { success: true, value: artifact } },
							},
							{
								id: 'lint',
								name: 'Lint',
								status: 'failed',
								attempts: 1,
								result: {
									result: { success: false, error: { origin: 'handler', message: 'lint broke' } },
								},
							},
						],
					},
					{
						id: 'ship',
						name: 'Ship',
						status: 'skipped',
						override: 'skipped',
						bail: false,
						tasks: [{ id: 'upload', name: 'Upload', status: 'skipped', attempts: 0 }],
					},
				],
			},
		])
	})

	it('`cloneFamilyWorkflowSnapshot` returns a malformed value as it stands', () => {
		// Malformed data: a `phases` member that is no list, and a snapshot that is no object.
		expect([
			cloneFamilyWorkflowSnapshot({ phases: 'build' }),
			cloneFamilyWorkflowSnapshot(7),
		]).toEqual([{ phases: 'build' }, 7])
	})

	it('`cloneFamilyPhaseSnapshot` copies the members an account reads from a real phase and drops every other', async () => {
		const tree = createWorkflow(RELEASE)
		const runner = createWorkflowRunner({
			functions: {
				compile: () => {
					tree.phase('ship')?.skip()
					return 'built'
				},
				lint: () => 'linted',
				upload: () => 'uploaded',
			},
		})
		onTestFinished(() => runner.destroy())
		const { phases } = (await runner.execute(tree)).workflow.snapshot()
		const ship = requireValue(phases.find((phase) => phase.id === 'ship'))
		expect([
			['description', 'concurrency'].map((key) => key in ship),
			cloneFamilyPhaseSnapshot(ship),
		]).toEqual([
			[true, true],
			{
				id: 'ship',
				name: 'Ship',
				status: 'skipped',
				override: 'skipped',
				bail: false,
				tasks: [{ id: 'upload', name: 'Upload', status: 'skipped', attempts: 0 }],
			},
		])
	})

	it('`cloneFamilyPhaseSnapshot` returns a malformed value as it stands', () => {
		// Malformed data: a phase that is no object.
		expect(cloneFamilyPhaseSnapshot(null)).toBeNull()
	})

	it('`cloneFamilyTaskSnapshot` copies the members an account reads from a real task and drops every other', async () => {
		const runner = createWorkflowRunner({
			functions: { compile: () => 'built', lint: () => 'linted', upload: () => 'uploaded' },
		})
		onTestFinished(() => runner.destroy())
		const { phases } = (await runner.execute(RELEASE)).workflow.snapshot()
		const build = requireValue(phases.find((phase) => phase.id === 'build'))
		const compile = requireValue(build.tasks.find((task) => task.id === 'compile'))
		expect([
			['behavior', 'metadata'].map((key) => key in compile),
			cloneFamilyTaskSnapshot(compile),
		]).toEqual([
			[true, true],
			{
				id: 'compile',
				name: 'Compile',
				status: 'completed',
				attempts: 1,
				retries: 1,
				result: { result: { success: true, value: 'built' } },
			},
		])
	})

	it('`cloneFamilyTaskSnapshot` returns a malformed value as it stands', () => {
		// Malformed data: a task that is no object.
		expect(cloneFamilyTaskSnapshot(7)).toBe(7)
	})

	it('`cloneFamilyTaskResult` copies the value of a real success and the origin and message of a real failure', async () => {
		const artifact = { path: 'dist/app.js' }
		const runner = createWorkflowRunner({
			functions: {
				compile: () => artifact,
				lint: () => {
					throw new Error('lint broke')
				},
				upload: () => 'uploaded',
			},
		})
		onTestFinished(() => runner.destroy())
		const { phases } = (await runner.execute(RELEASE)).workflow.snapshot()
		const build = requireValue(phases.find((phase) => phase.id === 'build'))
		const compile = requireValue(build.tasks.find((task) => task.id === 'compile'))
		const lint = requireValue(build.tasks.find((task) => task.id === 'lint'))
		expect([
			'timestamp' in requireValue(compile.result),
			cloneFamilyTaskResult(compile.result),
			cloneFamilyTaskResult(lint.result),
		]).toEqual([
			true,
			{ result: { success: true, value: artifact } },
			{ result: { success: false, error: { origin: 'handler', message: 'lint broke' } } },
		])
	})

	it('`cloneFamilyTaskResult` returns a malformed value as it stands and an absent outcome as no member', () => {
		// Malformed data: an error that is no object, a result with no outcome, and no result at all.
		expect([
			cloneFamilyTaskResult({ result: { success: false, error: 'broke' } }),
			cloneFamilyTaskResult({ timestamp: 1 }),
			cloneFamilyTaskResult(undefined),
		]).toEqual([{ result: { success: false, error: 'broke' } }, {}, undefined])
	})

	it('tests each member for presence once, so a member that answers present and then absent gives the copy of one test', async () => {
		const runner = createWorkflowRunner({
			functions: {
				compile: () => 'built',
				lint: () => {
					throw new Error('lint broke')
				},
				upload: () => 'uploaded',
			},
		})
		onTestFinished(() => runner.destroy())
		const snapshot = (await runner.execute(RELEASE)).workflow.snapshot()
		const build = requireValue(snapshot.phases.find((phase) => phase.id === 'build'))
		const lint = requireValue(build.tasks.find((task) => task.id === 'lint'))
		const holder = requireValue(lint.result)
		// Malformed data: each proxy answers its member present on the first test and absent after.
		const rows = [
			{ key: 'phases', target: snapshot, clone: cloneFamilyWorkflowSnapshot, holder: undefined },
			{ key: 'tasks', target: build, clone: cloneFamilyPhaseSnapshot, holder: undefined },
			{ key: 'error', target: requireValue(holder.result), clone: cloneFamilyTaskResult, holder },
		].map(({ key, target, clone, holder: held }) => {
			const asked = createRecorder<[key: string | symbol]>()
			const flickering = new Proxy(target, {
				has: (inner, name) => {
					asked.handler(name)
					return name === key
						? asked.calls.filter(([entry]) => entry === key).length === 1
						: Reflect.has(inner, name)
				},
			})
			return {
				flickered: clone(held === undefined ? flickering : { ...held, result: flickering }),
				plain: clone(held === undefined ? target : { ...held, result: target }),
			}
		})
		expect(rows.map((row) => row.flickered)).toEqual(rows.map((row) => row.plain))
	})
})
