import type { Guard } from '@orkestrel/contract'
import type { EmitterInterface } from '@orkestrel/emitter'
import type {
	RecordEventMap,
	RecordFunction,
	RecordManagerInterface,
	RecordManagerOptions,
	RecordSnapshot,
	RecordStamp,
} from '../types.js'
import { isString, pickDefined } from '@orkestrel/contract'
import { Emitter } from '@orkestrel/emitter'
import { InterpretError } from '../errors.js'
import { cloneRecordStamp, digestValue, resolveRecordManagerOptions } from '../helpers.js'

/**
 * Implements the shared registry engine behind every record manager in this module — it
 * owns the `Map`, the content-hash and version rule, the batch `remove`
 * overloads, and teardown.
 *
 * @remarks
 * Generic over the value it holds and the record it mints, so
 * {@link RecipeManager}, {@link SubjectManager}, and
 * {@link DefinitionManager} each compose one instance rather than repeating
 * the same registry. A concrete manager keeps only what actually differs: its
 * accessor noun pair, its id source, and the {@link RecordFunction} that names
 * its record's value field. `add` derives `hash` from the value's content
 * (id-independent) and bumps `version` only when that hash changes at a reused
 * id, so an identical re-add keeps its version. The batch `remove(ids)` form
 * is all-or-nothing — any id absent from the registry leaves the collection
 * untouched and returns `false`. `destroy()` is idempotent, and every method
 * afterwards throws `InterpretError('DESTROYED', …)` naming the configured
 * `entity`. `add` and snapshot load copy values in, and `record`, `records`, `locate`, and
 * `snapshot` return copies, so a caller never shares a mutable record with the registry.
 *
 * @example
 * ```ts
 * import { RecordManager } from '@orkestrel/interpret'
 *
 * interface NoteRecord {
 * 	readonly id: string
 * 	readonly note: string
 * 	readonly version: number
 * 	readonly hash: string
 * }
 *
 * const notes = new RecordManager<string, NoteRecord>({ entity: 'Note' })
 * const record = notes.add('n1', 'first', (stamp, value) => ({
 * 	id: stamp.id,
 * 	note: value,
 * 	version: stamp.version,
 * 	hash: stamp.hash,
 * }))
 * record.version // 1
 * notes.count // 1
 * ```
 */
export class RecordManager<TValue, TRecord extends RecordStamp> implements RecordManagerInterface<
	TValue,
	TRecord
> {
	readonly #records = new Map<string, TRecord>()
	readonly #hashes = new Map<string, Map<string, TRecord>>()
	readonly #emitter: Emitter<RecordEventMap>
	readonly #entity: string
	#destroyed = false

	constructor(options: RecordManagerOptions<TRecord>, guard?: Guard<TRecord>) {
		const resolved = resolveRecordManagerOptions(options, guard)
		this.#entity = resolved.entity
		this.#emitter = new Emitter<RecordEventMap>(
			pickDefined({ on: resolved.on, error: resolved.error }),
		)
		if (resolved.snapshot !== undefined) {
			if (resolved.snapshot.entity !== this.#entity) {
				throw new InterpretError(
					'OPTIONS',
					`Snapshot entity '${resolved.snapshot.entity}' does not match '${this.#entity}'`,
				)
			}
			for (const record of resolved.snapshot.records) {
				const cloned = cloneRecordStamp(record)
				this.#records.set(cloned.id, cloned)
				this.#index(cloned)
			}
		}
	}

	get emitter(): EmitterInterface<RecordEventMap> {
		return this.#emitter
	}

	get count(): number {
		this.#ensureAlive()
		return this.#records.size
	}

	has(id: string): boolean {
		this.#ensureAlive()
		return this.#records.has(id)
	}

	record(id: string): TRecord | undefined {
		this.#ensureAlive()
		const held = this.#records.get(id)
		return held === undefined ? undefined : cloneRecordStamp(held)
	}

	records(): readonly TRecord[] {
		this.#ensureAlive()
		return [...this.#records.values()].map(cloneRecordStamp)
	}

	locate(hash: string): readonly TRecord[] {
		this.#ensureAlive()
		return [...(this.#hashes.get(hash)?.values() ?? [])].map(cloneRecordStamp)
	}

	snapshot(): RecordSnapshot<TRecord> {
		this.#ensureAlive()
		return {
			entity: this.#entity,
			records: [...this.#records.values()].map(cloneRecordStamp),
		}
	}

	add(id: string, value: TValue, build: RecordFunction<TValue, TRecord>): TRecord {
		this.#ensureAlive()
		const hash = digestValue(value)
		const existing = this.#records.get(id)
		const version =
			existing === undefined ? 1 : existing.hash === hash ? existing.version : existing.version + 1
		if (existing !== undefined && existing.hash !== hash) this.#unindex(existing)
		const held = cloneRecordStamp(build({ id, version, hash }, value))
		this.#records.set(id, held)
		this.#index(held)
		this.#emitter.emit('add', id)
		return cloneRecordStamp(held)
	}

	// Array overload first; the batch form is all-or-nothing.
	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	remove(target?: string | readonly string[]): boolean | void {
		this.#ensureAlive()
		if (target === undefined) {
			for (const id of this.#records.keys()) this.#emitter.emit('remove', id)
			this.#records.clear()
			this.#hashes.clear()
			return
		}
		if (isString(target)) {
			const existing = this.#records.get(target)
			const removed = this.#records.delete(target)
			if (removed && existing !== undefined) {
				this.#unindex(existing)
				this.#emitter.emit('remove', target)
			}
			return removed
		}
		for (const id of target) if (!this.#records.has(id)) return false
		for (const id of target) {
			const existing = this.#records.get(id)
			this.#records.delete(id)
			if (existing !== undefined) this.#unindex(existing)
			this.#emitter.emit('remove', id)
		}
		return true
	}

	destroy(): void {
		if (this.#destroyed) return
		this.#records.clear()
		this.#hashes.clear()
		this.#destroyed = true
		this.#emitter.emit('destroy')
		this.#emitter.destroy()
	}

	#index(record: TRecord): void {
		const bucket = this.#hashes.get(record.hash)
		if (bucket !== undefined) {
			bucket.set(record.id, record)
			return
		}
		const created = new Map<string, TRecord>()
		created.set(record.id, record)
		this.#hashes.set(record.hash, created)
	}

	#unindex(record: TRecord): void {
		const bucket = this.#hashes.get(record.hash)
		if (bucket === undefined) return
		bucket.delete(record.id)
		if (bucket.size === 0) this.#hashes.delete(record.hash)
	}

	#ensureAlive(): void {
		if (this.#destroyed) {
			throw new InterpretError('DESTROYED', `${this.#entity} manager has been destroyed`)
		}
	}
}
