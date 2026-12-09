import type { RecipeManagerEventMap } from '@src/core'
import { isInterpretError, RecipeManager } from '@src/core'
import { describe, expect, it } from 'vitest'
import { captureError, createRecorders } from '@orkestrel/test'
import { buildInterpretRecipe } from '../../../setup.js'

// The `RecipeManager` registry — versioned/hashed records, content-derived
// version bumps (identical re-add keeps its version), all-or-nothing batch
// remove, and DESTROYED after teardown.

describe('RecipeManager', () => {
	it('adds a recipe as a versioned, content-hashed record keyed by its id', () => {
		const manager = new RecipeManager()
		const record = manager.add(buildInterpretRecipe())
		expect(record.id).toBe('recipe-1')
		expect(record.recipe).toEqual(buildInterpretRecipe())
		expect(record.version).toBe(1)
		expect(record.hash.length).toBeGreaterThan(0)
		expect(manager.count).toBe(1)
		expect(manager.has('recipe-1')).toBe(true)
		expect(manager.recipe('recipe-1')).toEqual(record)
	})

	it('seeds from options and lists records in insertion order', () => {
		const manager = new RecipeManager({
			recipes: [buildInterpretRecipe({ id: 'a' }), buildInterpretRecipe({ id: 'b' })],
		})
		expect(manager.count).toBe(2)
		expect(manager.recipes().map((record) => record.id)).toEqual(['a', 'b'])
	})

	it('keeps the version on an identical re-add — bumps only on a content change', () => {
		const manager = new RecipeManager()
		manager.add(buildInterpretRecipe())
		expect(manager.add(buildInterpretRecipe()).version).toBe(1)
		const changed = manager.add(buildInterpretRecipe({ name: 'Renamed' }))
		expect(changed.version).toBe(2)
		expect(manager.add(buildInterpretRecipe({ name: 'Renamed' })).version).toBe(2)
	})

	it('derives the hash from content alone — the same data hashes identically across ids', () => {
		const manager = new RecipeManager()
		const first = manager.add(buildInterpretRecipe({ id: 'x' }), { id: 'slot-a' })
		const second = manager.add(buildInterpretRecipe({ id: 'x' }), { id: 'slot-b' })
		expect(first.id).toBe('slot-a')
		expect(second.id).toBe('slot-b')
		expect(first.hash).toBe(second.hash)
	})

	it('removes one, all-or-nothing batch, and all', () => {
		const manager = new RecipeManager({
			recipes: [
				buildInterpretRecipe({ id: 'a' }),
				buildInterpretRecipe({ id: 'b' }),
				buildInterpretRecipe({ id: 'c' }),
			],
		})
		expect(manager.remove('a')).toBe(true)
		expect(manager.remove('missing')).toBe(false)
		expect(manager.remove(['b', 'absent'])).toBe(false)
		expect(manager.count).toBe(2)
		expect(manager.remove(['b', 'c'])).toBe(true)
		expect(manager.count).toBe(0)
	})

	it('clears the registry when called with no argument', () => {
		const manager = new RecipeManager({ recipes: [buildInterpretRecipe()] })
		manager.remove()
		expect(manager.count).toBe(0)
	})

	it('throws DESTROYED after destroy, idempotently', () => {
		const manager = new RecipeManager({ recipes: [buildInterpretRecipe()] })
		manager.destroy()
		manager.destroy()
		const error = captureError(() => manager.count)
		expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
	})

	describe('emitter events', () => {
		it('fires add with the record id, once per add call', () => {
			const manager = new RecipeManager()
			const events = createRecorders<RecipeManagerEventMap, 'add'>(manager.emitter, ['add'])
			manager.add(buildInterpretRecipe({ id: 'a' }))
			manager.add(buildInterpretRecipe({ id: 'b' }))
			expect(events.add.calls).toEqual([['a'], ['b']])
		})

		it('fires remove with the record id for a single remove, and per id for a batch remove', () => {
			const manager = new RecipeManager({
				recipes: [buildInterpretRecipe({ id: 'a' }), buildInterpretRecipe({ id: 'b' })],
			})
			const events = createRecorders<RecipeManagerEventMap, 'remove'>(manager.emitter, ['remove'])
			manager.remove('a')
			expect(events.remove.calls).toEqual([['a']])
			manager.remove(['b'])
			expect(events.remove.calls).toEqual([['a'], ['b']])
		})

		it('fires remove for every record when remove() clears the whole registry, never on a failed batch', () => {
			const manager = new RecipeManager({
				recipes: [buildInterpretRecipe({ id: 'a' }), buildInterpretRecipe({ id: 'b' })],
			})
			const events = createRecorders<RecipeManagerEventMap, 'remove'>(manager.emitter, ['remove'])
			expect(manager.remove(['a', 'missing'])).toBe(false)
			expect(events.remove.count).toBe(0)
			manager.remove()
			expect(events.remove.calls).toEqual([['a'], ['b']])
		})

		it('fires destroy exactly once, and every method after destroy throws DESTROYED', () => {
			const manager = new RecipeManager({ recipes: [buildInterpretRecipe()] })
			const events = createRecorders<RecipeManagerEventMap, 'destroy'>(manager.emitter, ['destroy'])
			manager.destroy()
			manager.destroy()
			expect(events.destroy.calls).toEqual([[]])
			const error = captureError(() => manager.add(buildInterpretRecipe()))
			expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
			expect(isInterpretError(error) && error.message).toBe('Recipe manager has been destroyed')
		})
	})

	describe('option hygiene', () => {
		it('refuses unknown keys, non-records, and throwing getters on construction with OPTIONS', () => {
			const unknown = captureError(() => {
				Reflect.construct(RecipeManager, [{ unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.construct(RecipeManager, [bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(
				() =>
					new RecipeManager(
						new Proxy(
							{ recipes: [] },
							{
								get: (_target, key) => {
									if (key === 'recipes') throw new Error('boom')
									return undefined
								},
							},
						),
					),
			)
			expect(isInterpretError(throwing) && throwing.code === 'OPTIONS').toBe(true)
		})

		it('reads constructor options at most once through a getter proxy', () => {
			const reads = { recipes: 0, on: 0, error: 0 }
			const recipe = buildInterpretRecipe()
			const on = {}
			const options = new Proxy(
				{ recipes: [recipe], on, error: (): void => {} },
				{
					get: (target, key) => {
						if (key === 'recipes') {
							reads.recipes += 1
							return target.recipes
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
			const manager = new RecipeManager(options)
			expect(reads).toEqual({ recipes: 1, on: 1, error: 1 })
			expect(manager.count).toBe(1)
		})

		it('validates add record options with OPTIONS and single-read semantics', () => {
			const manager = new RecipeManager()
			const recipe = buildInterpretRecipe()

			const unknown = captureError(() => {
				Reflect.apply(manager.add, manager, [recipe, { unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.apply(manager.add, manager, [recipe, bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(() =>
				manager.add(
					recipe,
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
				recipe,
				new Proxy(
					{ id: 'custom-slot' },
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
			expect(record.id).toBe('custom-slot')
		})
	})

	it('indexes recipes by hash via locate() and round-trips through snapshot()', () => {
		const manager = new RecipeManager()
		const first = manager.add(buildInterpretRecipe({ id: 'r1' }))
		const second = manager.add(buildInterpretRecipe({ id: 'r1' }), { id: 'r1-alias' })
		expect(manager.locate(first.hash)).toEqual([first, second])

		const snap = manager.snapshot()
		const restored = new RecipeManager({ snapshot: snap })
		expect(restored.count).toBe(2)
		expect(restored.locate(first.hash)).toEqual([first, second])
		expect(restored.recipe('r1')).toEqual(first)
		restored.destroy()
		manager.destroy()
	})

	it('keeps a held recipe true to its hash when a caller changes the one it was handed', () => {
		const manager = new RecipeManager()
		const record = manager.add(buildInterpretRecipe({ id: 'r1' }))
		Reflect.set(record.recipe, 'name', 'tampered')
		Reflect.set(manager.recipe('r1')?.recipe ?? {}, 'name', 'tampered')
		expect(manager.recipe('r1')?.recipe.name).toBe('Arithmetic')
		expect(manager.locate(record.hash)).toEqual([
			{ ...record, recipe: buildInterpretRecipe({ id: 'r1' }) },
		])
		manager.destroy()
	})

	it('refuses a seed that is no recipe, and a snapshot record whose hash is not its recipe', () => {
		const seed = captureError(() => Reflect.construct(RecipeManager, [{ recipes: [{ id: 'x' }] }]))
		expect(isInterpretError(seed) && seed.code).toBe('OPTIONS')
		const manager = new RecipeManager({ recipes: [buildInterpretRecipe({ id: 'r1' })] })
		const snap = manager.snapshot()
		const forged = {
			...snap,
			records: snap.records.map((record) => ({ ...record, hash: 'forged00' })),
		}
		const hydrated = captureError(() => Reflect.construct(RecipeManager, [{ snapshot: forged }]))
		expect(isInterpretError(hydrated) && hydrated.code).toBe('OPTIONS')
		manager.destroy()
	})
})
