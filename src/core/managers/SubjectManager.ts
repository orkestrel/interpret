import type { EmitterInterface } from '@orkestrel/emitter'
import type { Subject } from '@orkestrel/reason'
import type {
	RecordOptions,
	RecordSnapshot,
	SubjectManagerEventMap,
	SubjectManagerInterface,
	SubjectManagerOptions,
	SubjectRecord,
} from '../types.js'
import { isString, pickDefined } from '@orkestrel/contract'
import { resolveRecordOptions, resolveSubjectManagerOptions } from '../helpers.js'
import { RecordManager } from './RecordManager.js'

/**
 * Implements the subject registry — a self-owning, versioned and content-hashed
 * record-holder that mints its own record identity for every {@link Subject}
 * (a `Subject` carries no `id` field of its own).
 *
 * @remarks
 * Each `add` mints a fresh `subject-{n}` id (deterministic per instance, no
 * host randomness) unless the caller overrides it through
 * `RecordOptions.id`, so successive same-domain turns never overwrite one
 * shared subject. A composed {@link RecordManager} owns the collection, the
 * content-derived `hash` (id-independent), and the version rule, so `version`
 * bumps only when the hash changes at a reused id and the batch `remove(ids)`
 * form stays all-or-nothing. `destroy()` is idempotent and every method
 * afterwards throws `InterpretError('DESTROYED', …)`.
 *
 * @example
 * ```ts
 * import { SubjectManager } from '@orkestrel/interpret'
 *
 * const manager = new SubjectManager()
 * const first = manager.add({ age: 25 })
 * const second = manager.add({ age: 30 })
 * first.id !== second.id // true — each subject gets its own identity
 * ```
 */
export class SubjectManager implements SubjectManagerInterface {
	readonly #records: RecordManager<Subject, SubjectRecord>
	#counter = 0

	constructor(options?: SubjectManagerOptions) {
		const resolved = resolveSubjectManagerOptions(options)
		this.#records = new RecordManager<Subject, SubjectRecord>({
			entity: 'Subject',
			...pickDefined({
				snapshot: resolved.snapshot,
				on: resolved.on,
				error: resolved.error,
			}),
		})
		for (const record of this.#records.records()) {
			const match = /^subject-(\d+)$/.exec(record.id)
			if (match !== null) {
				const next = Number(match[1]) + 1
				if (next > this.#counter) this.#counter = next
			}
		}
		for (const subject of resolved.subjects ?? []) this.add(subject)
	}

	get emitter(): EmitterInterface<SubjectManagerEventMap> {
		return this.#records.emitter
	}

	get count(): number {
		return this.#records.count
	}

	has(id: string): boolean {
		return this.#records.has(id)
	}

	subject(id: string): SubjectRecord | undefined {
		return this.#records.record(id)
	}

	subjects(): readonly SubjectRecord[] {
		return this.#records.records()
	}

	locate(hash: string): readonly SubjectRecord[] {
		return this.#records.locate(hash)
	}

	snapshot(): RecordSnapshot<SubjectRecord> {
		return this.#records.snapshot()
	}

	add(subject: Subject, options?: RecordOptions): SubjectRecord {
		const resolved = resolveRecordOptions(options)
		return this.#records.add(resolved.id ?? this.#mint(), subject, (stamp, value) => ({
			id: stamp.id,
			subject: value,
			version: stamp.version,
			hash: stamp.hash,
		}))
	}

	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	remove(target?: string | readonly string[]): boolean | void {
		if (target === undefined) return this.#records.remove()
		if (isString(target)) return this.#records.remove(target)
		return this.#records.remove(target)
	}

	destroy(): void {
		this.#records.destroy()
	}

	// The own-minted record identity — deterministic per instance, never host
	// randomness, so a replayed sequence of adds reproduces the same ids.
	#mint(): string {
		const id = `subject-${this.#counter}`
		this.#counter += 1
		return id
	}
}
