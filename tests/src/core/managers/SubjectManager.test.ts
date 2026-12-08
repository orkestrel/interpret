import type { SubjectManagerEventMap } from '@src/core'
import { isInterpretError, SubjectManager } from '@src/core'
import { describe, expect, it } from 'vitest'
import { captureError, createRecorders } from '@orkestrel/test'

// The `SubjectManager` registry — mints its OWN identity per subject (defect 7),
// content-hashed with content-derived version bumps, all-or-nothing batch
// remove, DESTROYED after teardown.

describe('SubjectManager', () => {
	it('mints a fresh id for every added subject — successive turns never overwrite', () => {
		const manager = new SubjectManager()
		const first = manager.add({ age: 25 })
		const second = manager.add({ age: 30 })
		expect(first.id).not.toBe(second.id)
		expect(manager.count).toBe(2)
		expect(manager.subject(first.id)?.subject).toEqual({ age: 25 })
		expect(manager.subject(second.id)?.subject).toEqual({ age: 30 })
	})

	it('honors an explicit id override and applies version semantics at that id', () => {
		const manager = new SubjectManager()
		expect(manager.add({ age: 25 }, { id: 'fixed' }).version).toBe(1)
		expect(manager.add({ age: 25 }, { id: 'fixed' }).version).toBe(1)
		expect(manager.add({ age: 40 }, { id: 'fixed' }).version).toBe(2)
		expect(manager.count).toBe(1)
	})

	it('seeds from options, minting an id per seed subject', () => {
		const manager = new SubjectManager({ subjects: [{ a: 1 }, { b: 2 }] })
		expect(manager.count).toBe(2)
		expect(manager.subjects().map((record) => record.subject)).toEqual([{ a: 1 }, { b: 2 }])
	})

	it('removes one, all-or-nothing batch, and all', () => {
		const manager = new SubjectManager()
		const a = manager.add({ v: 1 }, { id: 'a' })
		manager.add({ v: 2 }, { id: 'b' })
		manager.add({ v: 3 }, { id: 'c' })
		expect(manager.remove(a.id)).toBe(true)
		expect(manager.remove(['b', 'absent'])).toBe(false)
		expect(manager.count).toBe(2)
		expect(manager.remove(['b', 'c'])).toBe(true)
		expect(manager.count).toBe(0)
	})

	it('throws DESTROYED after destroy, idempotently', () => {
		const manager = new SubjectManager()
		manager.add({ v: 1 })
		manager.destroy()
		manager.destroy()
		const error = captureError(() => manager.subjects())
		expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
	})

	describe('emitter events', () => {
		it('fires add with the minted record id, once per add call', () => {
			const manager = new SubjectManager()
			const events = createRecorders<SubjectManagerEventMap, 'add'>(manager.emitter, ['add'])
			const first = manager.add({ age: 25 })
			const second = manager.add({ age: 30 })
			expect(events.add.calls).toEqual([[first.id], [second.id]])
		})

		it('fires remove with the record id for a single remove, and per id for a batch remove', () => {
			const manager = new SubjectManager()
			manager.add({ v: 1 }, { id: 'a' })
			manager.add({ v: 2 }, { id: 'b' })
			const events = createRecorders<SubjectManagerEventMap, 'remove'>(manager.emitter, ['remove'])
			manager.remove('a')
			expect(events.remove.calls).toEqual([['a']])
			manager.remove(['b'])
			expect(events.remove.calls).toEqual([['a'], ['b']])
		})

		it('fires destroy exactly once, and every method after destroy throws DESTROYED', () => {
			const manager = new SubjectManager()
			manager.add({ v: 1 })
			const events = createRecorders<SubjectManagerEventMap, 'destroy'>(manager.emitter, [
				'destroy',
			])
			manager.destroy()
			manager.destroy()
			expect(events.destroy.calls).toEqual([[]])
			const error = captureError(() => manager.add({ v: 2 }))
			expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
		})
	})

	describe('option hygiene', () => {
		it('refuses unknown keys, non-records, and throwing getters on construction with OPTIONS', () => {
			const unknown = captureError(() => {
				Reflect.construct(SubjectManager, [{ unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.construct(SubjectManager, [bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(
				() =>
					new SubjectManager(
						new Proxy(
							{ subjects: [] },
							{
								get: (_target, key) => {
									if (key === 'subjects') throw new Error('boom')
									return undefined
								},
							},
						),
					),
			)
			expect(isInterpretError(throwing) && throwing.code === 'OPTIONS').toBe(true)
		})

		it('reads constructor options at most once through a getter proxy', () => {
			const reads = { subjects: 0, on: 0, error: 0 }
			const on = {}
			const options = new Proxy(
				{ subjects: [{ age: 25 }], on, error: (): void => {} },
				{
					get: (target, key) => {
						if (key === 'subjects') {
							reads.subjects += 1
							return target.subjects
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
			const manager = new SubjectManager(options)
			expect(reads).toEqual({ subjects: 1, on: 1, error: 1 })
			expect(manager.count).toBe(1)
		})

		it('validates add record options with OPTIONS and single-read semantics', () => {
			const manager = new SubjectManager()

			const unknown = captureError(() => {
				Reflect.apply(manager.add, manager, [{ age: 25 }, { unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.apply(manager.add, manager, [{ age: 25 }, bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(() =>
				manager.add(
					{ age: 25 },
					new Proxy(
						{ id: 'x' },
						{
							get: (_target, key) => {
								if (key === 'id') throw new Error('boom')
								return undefined
							},
						},
					),
				),
			)
			expect(isInterpretError(throwing) && throwing.code === 'OPTIONS').toBe(true)

			const reads = { id: 0 }
			const record = manager.add(
				{ age: 25 },
				new Proxy(
					{ id: 'custom-subject' },
					{
						get: (target, key) => {
							if (key === 'id') {
								reads.id += 1
								return target.id
							}
							return undefined
						},
					},
				),
			)
			expect(reads.id).toBe(1)
			expect(record.id).toBe('custom-subject')
		})
	})

	it('indexes subjects by hash via locate(), round-trips snapshot(), and advances subject-{n} ids past restored records', () => {
		const manager = new SubjectManager()
		const first = manager.add({ age: 25 })
		const second = manager.add({ age: 25 })
		expect(first.id).toBe('subject-0')
		expect(second.id).toBe('subject-1')
		expect(manager.locate(first.hash)).toEqual([first, second])

		const restored = new SubjectManager({ snapshot: manager.snapshot() })
		expect(restored.count).toBe(2)
		const third = restored.add({ age: 30 })
		expect(third.id).toBe('subject-2')
		restored.destroy()
		manager.destroy()
	})
})
