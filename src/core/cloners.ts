import { isArray, isObject } from '@orkestrel/contract'

/**
 * Clones the members of a workflow snapshot that an account reads, reading each member once.
 *
 * @remarks
 * Each phase, task, and task result is rebuilt as a plain record of the members the
 * `isFamilyWorkflowSnapshot` guard checks, and a member the source lacks stays absent. A success's
 * `value` member is kept by reference and never inspected. A value that is no object is returned as
 * it stands. A getter that throws propagates its error.
 *
 * @param value - The value a workflow's `snapshot` method returned
 * @returns The plain copy, or the `value` parameter itself where it is no object
 *
 * @example
 * ```ts
 * import { cloneFamilyWorkflowSnapshot } from '@orkestrel/interpret'
 *
 * cloneFamilyWorkflowSnapshot({ phases: [], paused: false }) // { phases: [] }
 * ```
 */
export function cloneFamilyWorkflowSnapshot(value: unknown): unknown {
	if (!isObject(value)) return value
	const members = 'override' in value ? { override: value.override } : {}
	if (!('phases' in value)) return members
	const phases = value.phases
	return {
		...members,
		phases: isArray(phases)
			? Array.from(phases, (phase: unknown) => cloneFamilyPhaseSnapshot(phase))
			: phases,
	}
}

/**
 * Clones the members of a phase's snapshot that an account reads, reading each member once.
 *
 * @remarks
 * Each task is rebuilt by the `cloneFamilyTaskSnapshot` function, and a member the source lacks
 * stays absent. A value that is no object is returned as it stands. A getter that throws propagates
 * its error.
 *
 * @param value - One member of a workflow snapshot's `phases` list
 * @returns The plain copy, or the `value` parameter itself where it is no object
 *
 * @example
 * ```ts
 * import { cloneFamilyPhaseSnapshot } from '@orkestrel/interpret'
 *
 * cloneFamilyPhaseSnapshot({ id: 'build', name: 'Build', status: 'completed', bail: false, tasks: [], metadata: {} })
 * // { id: 'build', name: 'Build', status: 'completed', bail: false, tasks: [] }
 * ```
 */
export function cloneFamilyPhaseSnapshot(value: unknown): unknown {
	if (!isObject(value)) return value
	const members = {
		...('id' in value ? { id: value.id } : {}),
		...('name' in value ? { name: value.name } : {}),
		...('status' in value ? { status: value.status } : {}),
		...('override' in value ? { override: value.override } : {}),
		...('bail' in value ? { bail: value.bail } : {}),
	}
	if (!('tasks' in value)) return members
	const tasks = value.tasks
	return {
		...members,
		tasks: isArray(tasks)
			? Array.from(tasks, (task: unknown) => cloneFamilyTaskSnapshot(task))
			: tasks,
	}
}

/**
 * Clones the members of a task's snapshot that an account reads, reading each member once.
 *
 * @remarks
 * The `result` member is rebuilt by the `cloneFamilyTaskResult` function, and a member the source
 * lacks stays absent. A value that is no object is returned as it stands. A getter that throws
 * propagates its error.
 *
 * @param value - One member of a phase snapshot's `tasks` list
 * @returns The plain copy, or the `value` parameter itself where it is no object
 *
 * @example
 * ```ts
 * import { cloneFamilyTaskSnapshot } from '@orkestrel/interpret'
 *
 * cloneFamilyTaskSnapshot({ id: 'compile', name: 'Compile', status: 'pending', attempts: 0, metadata: {} })
 * // { id: 'compile', name: 'Compile', status: 'pending', attempts: 0 }
 * ```
 */
export function cloneFamilyTaskSnapshot(value: unknown): unknown {
	if (!isObject(value)) return value
	return {
		...('id' in value ? { id: value.id } : {}),
		...('name' in value ? { name: value.name } : {}),
		...('status' in value ? { status: value.status } : {}),
		...('attempts' in value ? { attempts: value.attempts } : {}),
		...('retries' in value ? { retries: value.retries } : {}),
		...('result' in value ? { result: cloneFamilyTaskResult(value.result) } : {}),
	}
}

/**
 * Clones the members of a task's recorded outcome that an account reads, reading each member once.
 *
 * @remarks
 * A success's `value` member is kept by reference and never inspected, and a failure's `error`
 * member is rebuilt from its `origin` and `message` members. A value that is no object is returned
 * as it stands.
 *
 * @param value - The `result` member of a task's snapshot
 * @returns The plain copy, or the `value` parameter itself where it is no object
 *
 * @example
 * ```ts
 * import { cloneFamilyTaskResult } from '@orkestrel/interpret'
 *
 * cloneFamilyTaskResult({ result: { success: true, value: 'built' }, timestamp: 1 })
 * // { result: { success: true, value: 'built' } }
 * ```
 */
export function cloneFamilyTaskResult(value: unknown): unknown {
	if (!isObject(value)) return value
	if (!('result' in value)) return {}
	const outcome = value.result
	if (!isObject(outcome)) return { result: outcome }
	const members = {
		...('success' in outcome ? { success: outcome.success } : {}),
		...('value' in outcome ? { value: outcome.value } : {}),
	}
	if (!('error' in outcome)) return { result: members }
	const error = outcome.error
	if (!isObject(error)) return { result: { ...members, error } }
	return {
		result: {
			...members,
			error: {
				...('origin' in error ? { origin: error.origin } : {}),
				...('message' in error ? { message: error.message } : {}),
			},
		},
	}
}
