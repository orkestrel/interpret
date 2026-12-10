import type { InterpretContextEventMap } from '@src/core'
import {
	InterpretContext,
	InterpretLedger,
	isInterpretError,
	parseInterpretContextSnapshot,
} from '@src/core'
import { describe, expect, it } from 'vitest'
import { isArray, isRecord } from '@orkestrel/contract'
import { captureError, createRecorders } from '@orkestrel/test'
import {
	buildInterpretation,
	buildInterpretRecipe,
	buildUncloneableInterpretation,
	readEntityValue,
	UNCLONEABLE_TOKEN,
} from '../../setup.js'

// The `InterpretContext` — capped ring-buffer history (newest-last), flattened
// entity carry-over source, own subject/definition registries, clear vs.
// destroy, DESTROYED after teardown.

describe('InterpretContext', () => {
	it('exposes the session and its own subject/definition registries', () => {
		const context = new InterpretContext({ session: 's1' })
		expect(context.session).toBe('s1')
		expect(context.subjects.count).toBe(0)
		expect(context.definitions.count).toBe(0)
		expect(context.previous()).toEqual([])
		expect(context.entities()).toEqual([])
	})

	it('accumulates history newest-last and flattens entities across turns', () => {
		const context = new InterpretContext({ history: 16 })
		context.add(buildInterpretation({ text: 'first' }))
		context.add(
			buildInterpretation({
				text: 'second',
				entities: [
					{ name: 'score', value: 720, provenance: { category: 'extracted' }, confidence: 1 },
				],
			}),
		)
		expect(context.previous().map((result) => result.text)).toEqual(['first', 'second'])
		expect(context.entities().map((entity) => entity.name)).toEqual(['age', 'score'])
	})

	it('caps the ring buffer at the configured history, dropping the oldest', () => {
		const context = new InterpretContext({ history: 3 })
		for (const index of [0, 1, 2, 3, 4]) context.add(buildInterpretation({ text: `turn-${index}` }))
		expect(context.previous().map((result) => result.text)).toEqual(['turn-2', 'turn-3', 'turn-4'])
	})

	it('preserves carry-over reads within a window of 3 and drops what falls outside it', () => {
		const context = new InterpretContext({ history: 3 })
		context.add(
			buildInterpretation({
				text: 'turn-0',
				entities: [
					{ name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 },
				],
			}),
		)
		context.add(
			buildInterpretation({
				text: 'turn-1',
				entities: [
					{ name: 'income', value: 50000, provenance: { category: 'extracted' }, confidence: 1 },
				],
			}),
		)
		// Still within the cap=3 window (turn-0, turn-1, turn-2 all buffered) — a
		// carry-over read two turns back still finds the original `age` entity.
		expect(context.entities().map((entity) => entity.name)).toEqual(['age', 'income'])
		context.add(
			buildInterpretation({
				text: 'turn-2',
				entities: [
					{ name: 'score', value: 720, provenance: { category: 'extracted' }, confidence: 1 },
				],
			}),
		)
		expect(context.entities().map((entity) => entity.name)).toEqual(['age', 'income', 'score'])
		// A fourth turn evicts turn-0 — its `age` entity is no longer carry-over-readable.
		context.add(
			buildInterpretation({
				text: 'turn-3',
				entities: [
					{
						name: 'coverage',
						value: 'standard',
						provenance: { category: 'extracted' },
						confidence: 1,
					},
				],
			}),
		)
		expect(context.entities().map((entity) => entity.name)).toEqual(['income', 'score', 'coverage'])
	})

	it('resets history and registries on clear without tearing the context down', () => {
		const context = new InterpretContext({ session: 's1', history: 16 })
		context.add(buildInterpretation())
		context.subjects.add({ age: 25 })
		context.clear()
		expect(context.previous()).toEqual([])
		expect(context.subjects.count).toBe(0)
		expect(context.session).toBe('s1')
		context.add(buildInterpretation({ text: 'again' }))
		expect(context.previous()).toHaveLength(1)
	})

	it('throws DESTROYED after destroy, idempotently', () => {
		const context = new InterpretContext()
		context.add(buildInterpretation())
		context.destroy()
		context.destroy()
		const error = captureError(() => context.previous())
		expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
	})

	describe('values the host cannot clone', () => {
		it('adds, lists, and flattens a result whose entity values hold a function or a symbol', () => {
			const context = new InterpretContext({ history: 4 })
			context.add(buildUncloneableInterpretation())
			const entities = context.entities()
			expect(readEntityValue(entities, 'handler')).toBe(Number)
			expect(readEntityValue(entities, 'token')).toBe(UNCLONEABLE_TOKEN)
			const nested = readEntityValue(entities, 'nested')
			expect(isRecord(nested) && nested.callback).toBe(Number)
			expect(isRecord(nested) && nested.list).toEqual(['a'])
			expect(context.previous()[0]?.entities).toHaveLength(3)
			expect(context.previous()[0]?.subject).toEqual({
				age: 25,
				pick: Number,
				inner: { token: UNCLONEABLE_TOKEN, list: ['s'] },
			})
		})

		it('isolates the stored result from a write to the input or to a returned copy', () => {
			const input = buildUncloneableInterpretation()
			const context = new InterpretContext({ history: 4 })
			context.add(input)
			const inputNested = readEntityValue(input.entities, 'nested')
			if (!isRecord(inputNested)) throw new Error('Expected the input entity value to be a record')
			Reflect.set(inputNested, 'extra', true)
			const returned = readEntityValue(context.entities(), 'nested')
			expect(isRecord(returned) && returned.extra).toBeUndefined()
			if (!isRecord(returned)) throw new Error('Expected the returned entity value to be a record')
			Reflect.set(returned, 'extra', true)
			const again = readEntityValue(context.entities(), 'nested')
			expect(isRecord(again) && again.extra).toBeUndefined()
			const inner = context.previous()[0]?.subject?.inner
			if (!isRecord(inner)) throw new Error('Expected the subject member to be a record')
			Reflect.set(inner, 'extra', true)
			const reread = context.previous()[0]?.subject?.inner
			expect(isRecord(reread) && reread.extra).toBeUndefined()
		})

		it('snapshots to JSON and rebuilds a context that keeps the function and the symbol', () => {
			const context = new InterpretContext({ history: 4 })
			context.add(buildUncloneableInterpretation())
			const snapshot = context.snapshot()
			expect(() => JSON.stringify(snapshot)).not.toThrow()
			expect(JSON.stringify(context.snapshot())).toBe(JSON.stringify(snapshot))
			const restored = new InterpretContext({ snapshot })
			const entities = restored.entities()
			expect(readEntityValue(entities, 'handler')).toBe(Number)
			expect(readEntityValue(entities, 'token')).toBe(UNCLONEABLE_TOKEN)
			expect(restored.previous()).toHaveLength(1)
		})
	})

	describe('emitter events', () => {
		it('fires add with the entry digest, once per add call', () => {
			const context = new InterpretContext()
			const events = createRecorders<InterpretContextEventMap, 'add'>(context.emitter, ['add'])
			context.add(buildInterpretation({ digest: 'digest-1' }))
			context.add(buildInterpretation({ digest: 'digest-2' }))
			expect(events.add.calls).toEqual([['digest-1'], ['digest-2']])
		})

		it('fires clear with no payload on clear()', () => {
			const context = new InterpretContext()
			context.add(buildInterpretation())
			const events = createRecorders<InterpretContextEventMap, 'clear'>(context.emitter, ['clear'])
			context.clear()
			expect(events.clear.calls).toEqual([[]])
		})

		it('fires destroy exactly once, and every method after destroy throws DESTROYED', () => {
			const context = new InterpretContext()
			context.add(buildInterpretation())
			const events = createRecorders<InterpretContextEventMap, 'destroy'>(context.emitter, [
				'destroy',
			])
			context.destroy()
			context.destroy()
			expect(events.destroy.calls).toEqual([[]])
			const error = captureError(() => context.add(buildInterpretation()))
			expect(isInterpretError(error) && error.code === 'DESTROYED').toBe(true)
		})
	})

	describe('option hygiene', () => {
		it('refuses unknown keys, non-records, throwing getters, and invalid history with OPTIONS', () => {
			const unknown = captureError(() => {
				Reflect.construct(InterpretContext, [{ unknown: true }])
			})
			expect(isInterpretError(unknown) && unknown.code === 'OPTIONS').toBe(true)

			for (const bad of ['invalid', null, 42, ['a']]) {
				const nonRecord = captureError(() => {
					Reflect.construct(InterpretContext, [bad])
				})
				expect(isInterpretError(nonRecord) && nonRecord.code === 'OPTIONS').toBe(true)
			}

			const throwing = captureError(
				() =>
					new InterpretContext(
						new Proxy(
							{ history: 2 },
							{
								get: (_target, key) => {
									if (key === 'history') throw new Error('boom')
									return undefined
								},
							},
						),
					),
			)
			expect(isInterpretError(throwing) && throwing.code === 'OPTIONS').toBe(true)

			for (const history of [Number.NaN, -1, 1.5]) {
				const invalid = captureError(() => new InterpretContext({ history }))
				expect(isInterpretError(invalid) && invalid.code === 'OPTIONS').toBe(true)
			}
		})

		it('reads each option property at most once through a getter proxy', () => {
			const reads = { session: 0, history: 0, on: 0, error: 0 }
			const on = {}
			const options = new Proxy(
				{ session: 's1', history: 2, on, error: (): void => {} },
				{
					get: (target, key) => {
						if (key === 'session') {
							reads.session += 1
							return target.session
						}
						if (key === 'history') {
							reads.history += 1
							return target.history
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
			const context = new InterpretContext(options)
			expect(reads).toEqual({ session: 1, history: 1, on: 1, error: 1 })
			expect(context.session).toBe('s1')
			context.add(buildInterpretation({ text: 'a' }))
			context.add(buildInterpretation({ text: 'b' }))
			context.add(buildInterpretation({ text: 'c' }))
			expect(context.previous().map((entry) => entry.text)).toEqual(['b', 'c'])
		})
	})

	it('round-trips snapshot() through JSON and honors session and history option overrides', () => {
		const context = new InterpretContext({ session: 's1', history: 2 })
		context.add(buildInterpretation({ text: 'turn-1', digest: 'd1' }))
		context.add(buildInterpretation({ text: 'turn-2', digest: 'd2' }))
		context.subjects.add({ age: 25 })

		const raw = JSON.stringify(context.snapshot())
		const parsed = parseInterpretContextSnapshot(raw)
		expect(parsed).toBeDefined()
		const restored = new InterpretContext(parsed === undefined ? undefined : { snapshot: parsed })
		expect(restored.session).toBe('s1')
		expect(restored.previous().map((entry) => entry.text)).toEqual(['turn-1', 'turn-2'])
		expect(restored.subjects.count).toBe(1)

		const trimmed = new InterpretContext({
			session: 's2',
			history: 1,
			snapshot: context.snapshot(),
		})
		expect(trimmed.session).toBe('s2')
		expect(trimmed.previous().map((entry) => entry.text)).toEqual(['turn-2'])

		trimmed.destroy()
		restored.destroy()
		context.destroy()
	})

	it('holds its own copy of a result, so a caller changing either one changes neither', () => {
		const context = new InterpretContext({ history: 4 })
		const result = buildInterpretation({ text: 'first' })
		context.add(result)
		Reflect.set(result, 'text', 'tampered')
		expect(context.previous().map((entry) => entry.text)).toEqual(['first'])
		for (const handed of context.previous()) Reflect.set(handed, 'text', 'tampered')
		for (const handed of context.entities()) Reflect.set(handed, 'name', 'tampered')
		expect(context.previous().map((entry) => entry.text)).toEqual(['first'])
		expect(context.entities().map((entity) => entity.name)).toEqual(['age'])
		context.destroy()
	})

	it('holds its own copy of an entity field path, so a caller changing it changes neither the history nor the carry', () => {
		const context = new InterpretContext({ history: 4 })
		const recipe = buildInterpretRecipe({ id: 'tagging', domain: 'tagging', mappings: [] })
		const field = ['tags']
		context.add(
			buildInterpretation({
				recipe: 'tagging',
				intent: { action: 'calculate', domain: 'tagging', confidence: 1 },
				entities: [
					{
						name: 'tags',
						field,
						value: 1,
						provenance: { category: 'proposed' },
						confidence: 1,
					},
				],
			}),
		)
		field.push('x')
		expect(context.entities().map((entity) => entity.field)).toEqual([['tags']])
		expect(context.ledger.select(recipe).map((entity) => entity.field)).toEqual([['tags']])
		context.destroy()
	})

	// The context records its own stored copy, so only a ledger fed the caller's result directly
	// proves the ledger holds a copy of what it records and of what it hands back.
	it('holds its own copy of a recorded field path, so a caller changing the field or a selection changes neither a later selection nor the snapshot', () => {
		const ledger = new InterpretLedger()
		const recipe = buildInterpretRecipe({ id: 'tagging', domain: 'tagging', mappings: [] })
		const field = ['tags']
		const labels = ['a']
		const result = buildInterpretation({
			recipe: 'tagging',
			intent: { action: 'calculate', domain: 'tagging', confidence: 1 },
			entities: [
				{
					name: 'tags',
					field,
					value: { labels },
					provenance: { category: 'proposed' },
					confidence: 1,
				},
			],
		})
		ledger.record(result)
		field.push('x')
		labels.push('caller')
		const selected = ledger.select(recipe)
		expect(selected.map((entity) => entity.field)).toEqual([['tags']])
		for (const handed of selected) {
			Reflect.apply(Array.prototype.push, typeof handed.field === 'string' ? [] : handed.field, [
				'z',
			])
			if (!isRecord(handed.value) || !isArray(handed.value.labels)) {
				throw new TypeError('expected a record value carrying labels')
			}
			Reflect.apply(Array.prototype.push, handed.value.labels, ['selected'])
			Reflect.set(handed, 'value', 'tampered')
		}
		const again = ledger.select(recipe)
		expect(again.map((entity) => entity.field)).toEqual([['tags']])
		expect(again.map((entity) => entity.value)).toEqual([{ labels: ['a'] }])
		expect(again[0]).not.toBe(selected[0])
		expect(JSON.stringify(ledger.snapshot())).not.toContain('"z"')
		expect(JSON.stringify(ledger.snapshot())).not.toContain('"x"')
		expect(JSON.stringify(ledger.snapshot())).not.toContain('caller')
		expect(JSON.stringify(ledger.snapshot())).not.toContain('selected')
		ledger.clear()
	})
})
