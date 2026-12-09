import type { DefinitionManagerEventMap } from '@src/core'
import { createSymbolicDefinition } from '@orkestrel/reason'
import { DefinitionManager, isInterpretError } from '@src/core'
import { describe, expect, it } from 'vitest'
import { captureError, createRecorders } from '@orkestrel/test'

// The `DefinitionManager` registry — versioned/hashed records keyed by the
// definition id, content-derived version bumps, all-or-nothing batch remove,
// DESTROYED after teardown.

describe('DefinitionManager', () => {
	it('adds a definition keyed by its own id as a versioned, hashed record', () => {
		const manager = new DefinitionManager()
		const record = manager.add(createSymbolicDefinition('rate', 'Rate', []))
		expect(record.id).toBe('rate')
		expect(record.version).toBe(1)
		expect(manager.definition('rate')).toEqual(record)
	})

	it('keeps the version on an identical re-add — bumps only on a content change', () => {
		const manager = new DefinitionManager()
		manager.add(createSymbolicDefinition('rate', 'Rate', []))
		expect(manager.add(createSymbolicDefinition('rate', 'Rate', [])).version).toBe(1)
		expect(manager.add(createSymbolicDefinition('rate', 'Renamed', [])).version).toBe(2)
	})

	it('seeds from options and lists in insertion order', () => {
		const manager = new DefinitionManager({
			definitions: [createSymbolicDefinition('a', 'A', []), createSymbolicDefinition('b', 'B', [])],
		})
		expect(manager.definitions().map((record) => record.id)).toEqual(['a', 'b'])
	})

	it('removes one, all-or-nothing batch, and all', () => {
		const manager = new DefinitionManager({
			definitions: [
				createSymbolicDefinition('a', 'A', []),
				createSymbolicDefinition('b', 'B', []),
				createSymbolicDefinition('c', 'C', []),
			],
		})
		expect(manager.remove('a')).toBe(true)
		expect(manager.remove(['b', 'absent'])).toBe(false)
		expect(manager.count).toBe(2)
		manager.remove()
		expect(manager.count).toBe(0)
	})

	it('throws DESTROYED after destroy, idempotently', () => {
		const manager = new DefinitionManager()
		manager.destroy()
		manager.destroy()
		const error = captureError(() => manager.has('rate'))
		expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
	})

	describe('emitter events', () => {
		it('fires add with the record id, once per add call', () => {
			const manager = new DefinitionManager()
			const events = createRecorders<DefinitionManagerEventMap, 'add'>(manager.emitter, ['add'])
			manager.add(createSymbolicDefinition('a', 'A', []))
			manager.add(createSymbolicDefinition('b', 'B', []))
			expect(events.add.calls).toEqual([['a'], ['b']])
		})

		it('fires remove with the record id for a single remove, and per id for a batch remove', () => {
			const manager = new DefinitionManager({
				definitions: [
					createSymbolicDefinition('a', 'A', []),
					createSymbolicDefinition('b', 'B', []),
				],
			})
			const events = createRecorders<DefinitionManagerEventMap, 'remove'>(manager.emitter, [
				'remove',
			])
			manager.remove('a')
			expect(events.remove.calls).toEqual([['a']])
			manager.remove(['b'])
			expect(events.remove.calls).toEqual([['a'], ['b']])
		})

		it('fires destroy exactly once, and every method after destroy throws DESTROYED', () => {
			const manager = new DefinitionManager()
			const events = createRecorders<DefinitionManagerEventMap, 'destroy'>(manager.emitter, [
				'destroy',
			])
			manager.destroy()
			manager.destroy()
			expect(events.destroy.calls).toEqual([[]])
			const error = captureError(() => manager.add(createSymbolicDefinition('c', 'C', [])))
			expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
		})
	})

	describe('option hygiene', () => {
		it('refuses unknown keys, non-records, and throwing getters on construction with OPTIONS', () => {
			const unknown = captureError(() => {
				Reflect.construct(DefinitionManager, [{ unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.construct(DefinitionManager, [bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(
				() =>
					new DefinitionManager(
						new Proxy(
							{ definitions: [] },
							{
								get: (_target, key) => {
									if (key === 'definitions') throw new Error('boom')
									return undefined
								},
							},
						),
					),
			)
			expect(isInterpretError(throwing) && throwing.code === 'OPTIONS').toBe(true)
		})

		it('reads constructor options at most once through a getter proxy', () => {
			const reads = { definitions: 0, on: 0, error: 0 }
			const on = {}
			const options = new Proxy(
				{ definitions: [createSymbolicDefinition('a', 'A', [])], on, error: (): void => {} },
				{
					get: (target, key) => {
						if (key === 'definitions') {
							reads.definitions += 1
							return target.definitions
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
			const manager = new DefinitionManager(options)
			expect(reads).toEqual({ definitions: 1, on: 1, error: 1 })
			expect(manager.count).toBe(1)
		})

		it('validates add record options with OPTIONS and single-read semantics', () => {
			const manager = new DefinitionManager()
			const definition = createSymbolicDefinition('a', 'A', [])

			const unknown = captureError(() => {
				Reflect.apply(manager.add, manager, [definition, { unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.apply(manager.add, manager, [definition, bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(() =>
				manager.add(
					definition,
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
				definition,
				new Proxy(
					{ id: 'custom-definition' },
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
			expect(record.id).toBe('custom-definition')
		})
	})

	it('indexes definitions by hash via locate() and round-trips through snapshot()', () => {
		const manager = new DefinitionManager()
		const def = createSymbolicDefinition('rate', 'Rate', [])
		const first = manager.add(def)
		const second = manager.add(def, { id: 'rate-copy' })
		expect(manager.locate(first.hash)).toEqual([first, second])

		const restored = new DefinitionManager({ snapshot: manager.snapshot() })
		expect(restored.count).toBe(2)
		expect(restored.definition('rate')).toEqual(first)
		expect(restored.locate(first.hash)).toEqual([first, second])
		restored.destroy()
		manager.destroy()
	})
})
