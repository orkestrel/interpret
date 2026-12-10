import type { RecordEventMap, RecordStamp } from '@src/core'
import { isInterpretError, RecordManager } from '@src/core'
import { addInterpretNote, createInterpretNotes } from '../../../setup.js'
import { describe, expect, it } from 'vitest'
import { captureError, createRecorders, requireValue } from '@orkestrel/test'

// The shared registry engine every record manager composes — content-hashed
// records, content-derived version bumps, all-or-nothing batch remove, and a
// DESTROYED throw naming the configured entity.

describe('RecordManager', () => {
	it('mints a versioned, content-hashed record and holds it under its id', () => {
		const notes = createInterpretNotes()
		const record = addInterpretNote(notes, 'n1', 'first')
		expect(record).toEqual({ id: 'n1', note: 'first', version: 1, hash: record.hash })
		expect(record.hash.length).toBeGreaterThan(0)
		expect(notes.count).toBe(1)
		expect(notes.has('n1')).toBe(true)
		expect(notes.record('n1')).toEqual(record)
		expect(notes.records()).toEqual([record])
	})

	it('keeps the version on an identical re-add and bumps it on a content change', () => {
		const notes = createInterpretNotes()
		addInterpretNote(notes, 'n1', 'first')
		expect(addInterpretNote(notes, 'n1', 'first').version).toBe(1)
		expect(addInterpretNote(notes, 'n1', 'second').version).toBe(2)
		expect(addInterpretNote(notes, 'n1', 'second').version).toBe(2)
		expect(notes.count).toBe(1)
	})

	it('derives the hash from the value alone — the same value hashes identically across ids', () => {
		const notes = createInterpretNotes()
		expect(addInterpretNote(notes, 'a', 'same').hash).toBe(
			addInterpretNote(notes, 'b', 'same').hash,
		)
	})

	it('removes one, all-or-nothing batch, and all', () => {
		const notes = createInterpretNotes()
		addInterpretNote(notes, 'a', '1')
		addInterpretNote(notes, 'b', '2')
		addInterpretNote(notes, 'c', '3')
		expect(notes.remove('a')).toBe(true)
		expect(notes.remove('missing')).toBe(false)
		expect(notes.remove(['b', 'absent'])).toBe(false)
		expect(notes.count).toBe(2)
		expect(notes.remove(['b', 'c'])).toBe(true)
		expect(notes.count).toBe(0)
	})

	it('clears the collection when called with no argument', () => {
		const notes = createInterpretNotes()
		addInterpretNote(notes, 'a', '1')
		notes.remove()
		expect(notes.count).toBe(0)
	})

	it('names the configured entity in its DESTROYED throw, idempotently', () => {
		const notes = createInterpretNotes()
		notes.destroy()
		notes.destroy()
		const error = captureError(() => notes.count)
		expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
		expect(isInterpretError(error) && error.message).toBe('Note manager has been destroyed')
	})

	it('fires add per add, remove per removed id, and destroy once — never on a failed batch', () => {
		const notes = createInterpretNotes()
		const events = createRecorders<RecordEventMap, 'add' | 'remove' | 'destroy'>(notes.emitter, [
			'add',
			'remove',
			'destroy',
		])
		addInterpretNote(notes, 'a', '1')
		addInterpretNote(notes, 'b', '2')
		expect(events.add.calls).toEqual([['a'], ['b']])
		expect(notes.remove(['a', 'missing'])).toBe(false)
		expect(events.remove.count).toBe(0)
		notes.remove()
		expect(events.remove.calls).toEqual([['a'], ['b']])
		notes.destroy()
		notes.destroy()
		expect(events.destroy.calls).toEqual([[]])
	})

	describe('records the host cannot clone', () => {
		it('holds, returns, and snapshots a record carrying a function, a symbol, and mutable lists', () => {
			const token = Symbol('k')
			const tags = ['a']
			const manager = new RecordManager<
				string,
				RecordStamp & {
					readonly note: string
					readonly handler: unknown
					readonly token: symbol
					readonly tags: string[]
				}
			>({ entity: 'Wide' })
			const added = manager.add('w1', 'first', (stamp, value) => ({
				id: stamp.id,
				note: value,
				version: stamp.version,
				hash: stamp.hash,
				handler: Number,
				token,
				tags,
			}))
			expect(added.handler).toBe(Number)
			expect(added.token).toBe(token)
			expect(added.tags).toEqual(['a'])
			expect(added.tags).not.toBe(tags)
			tags.push('b')
			added.tags.push('c')
			const held = requireValue(manager.record('w1'))
			expect(held.tags).toEqual(['a'])
			expect(held.handler).toBe(Number)
			expect(held.token).toBe(token)
			held.tags.push('d')
			expect(requireValue(manager.records()[0]).tags).toEqual(['a'])
			expect(manager.locate(held.hash).map((record) => record.tags)).toEqual([['a']])
			const snapshot = manager.snapshot()
			expect(() => JSON.stringify(snapshot)).not.toThrow()
			requireValue(snapshot.records[0]).tags.push('e')
			expect(requireValue(manager.record('w1')).tags).toEqual(['a'])
		})

		it('rebuilds a manager from a snapshot that carries a function', () => {
			const source = new RecordManager<
				string,
				RecordStamp & { readonly note: string; readonly handler: unknown }
			>({ entity: 'Wide' })
			source.add('w1', 'first', (stamp, value) => ({
				id: stamp.id,
				note: value,
				version: stamp.version,
				hash: stamp.hash,
				handler: Number,
			}))
			const restored = new RecordManager<
				string,
				RecordStamp & { readonly note: string; readonly handler: unknown }
			>({ entity: 'Wide', snapshot: source.snapshot() })
			expect(restored.count).toBe(1)
			expect(requireValue(restored.record('w1')).handler).toBe(Number)
		})
	})

	describe('option hygiene', () => {
		it('refuses unknown keys, missing entity, non-records, and throwing getters with OPTIONS', () => {
			const unknown = captureError(() => {
				Reflect.construct(RecordManager, [{ entity: 'Note', unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			const missing = captureError(() => {
				Reflect.construct(RecordManager, [{}])
			})
			expect(isInterpretError(missing) && missing.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a'], undefined]) {
				const nonRecord = captureError(() => {
					Reflect.construct(RecordManager, [bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(
				() =>
					new RecordManager(
						new Proxy(
							{ entity: 'Note' },
							{
								get: (_target, key) => {
									if (key === 'entity') throw new Error('boom')
									return undefined
								},
							},
						),
					),
			)
			expect(isInterpretError(throwing) && throwing.code === 'OPTIONS').toBe(true)
		})

		it('reads each option property at most once through a getter proxy', () => {
			const reads = { entity: 0, on: 0, error: 0 }
			const on = {}
			const options = new Proxy(
				{ entity: 'Note', on, error: (): void => {} },
				{
					get: (target, key) => {
						if (key === 'entity') {
							reads.entity += 1
							return target.entity
						}
						if (key === 'on') {
							reads.on += 1
							return target.on
						}
						if (key === 'error') {
							reads.error += 1
							return target.error
						}
						return undefined
					},
				},
			)
			const notes = new RecordManager(options)
			expect(reads).toEqual({ entity: 1, on: 1, error: 1 })
			notes.destroy()
			const error = captureError(() => notes.count)
			expect(isInterpretError(error) && error.message).toBe('Note manager has been destroyed')
		})
	})

	it('indexes records by content hash on locate(), updates on overwrite/remove, and restores via snapshot()', () => {
		const notes = createInterpretNotes()
		const a = addInterpretNote(notes, 'a', 'shared')
		const b = addInterpretNote(notes, 'b', 'shared')
		expect(notes.locate(a.hash)).toEqual([a, b])

		const bUpdated = addInterpretNote(notes, 'b', 'changed')
		expect(notes.locate(a.hash)).toEqual([a])
		expect(notes.locate(bUpdated.hash)).toEqual([bUpdated])

		const snap = notes.snapshot()
		expect(snap).toEqual({ entity: 'Note', records: [a, bUpdated] })

		const restored = new RecordManager<
			string,
			{ id: string; note: string; version: number; hash: string }
		>({
			entity: 'Note',
			snapshot: snap,
		})
		expect(restored.count).toBe(2)
		expect(restored.locate(a.hash)).toEqual([a])

		const wrongEntity = captureError(() => new RecordManager({ entity: 'Other', snapshot: snap }))
		expect(isInterpretError(wrongEntity) && wrongEntity.code === 'OPTIONS').toBe(true)

		restored.destroy()
		notes.destroy()
	})

	it('keeps locate() true to the content after a caller changes a record it was handed', () => {
		const notes = createInterpretNotes()
		const added = addInterpretNote(notes, 'n1', 'first')
		const { hash } = added
		for (const handed of [added, requireValue(notes.record('n1')), ...notes.records()]) {
			Reflect.set(handed, 'note', 'tampered')
			Reflect.set(handed, 'hash', 'forged00')
		}
		for (const handed of notes.locate(hash)) Reflect.set(handed, 'note', 'tampered')
		expect(notes.record('n1')).toEqual({ id: 'n1', note: 'first', version: 1, hash })
		expect(notes.locate(hash)).toEqual([{ id: 'n1', note: 'first', version: 1, hash }])
		expect(notes.locate('forged00')).toEqual([])
		expect(notes.snapshot().records).toEqual([{ id: 'n1', note: 'first', version: 1, hash }])
		notes.destroy()
	})
})
