import type { EmitterInterface } from '@orkestrel/emitter'
import type {
	DefinitionManagerInterface,
	Entity,
	InterpretContextEventMap,
	InterpretContextInterface,
	InterpretContextOptions,
	InterpretContextSnapshot,
	InterpretLedgerInterface,
	Interpretation,
	SubjectManagerInterface,
} from './types.js'
import { pickDefined } from '@orkestrel/contract'
import { Emitter } from '@orkestrel/emitter'
import { DEFAULT_INTERPRET_HISTORY } from './constants.js'
import { InterpretError } from './errors.js'
import { cloneEntity, cloneInterpretation, resolveInterpretContextOptions } from './helpers.js'
import { DefinitionManager } from './managers/DefinitionManager.js'
import { InterpretLedger } from './InterpretLedger.js'
import { SubjectManager } from './managers/SubjectManager.js'

/**
 * Implements the cross-turn interpretation context — a capped, replayable history of
 * completed {@link Interpretation}s plus the subject and definition registries
 * carry-over reads from.
 *
 * @remarks
 * `previous()` is a capped ring buffer (most recent last, oldest dropped after the
 * `history` cap is reached — 0 by default, so carry from the history requires an explicit
 * positive cap), never an unbounded array.
 * `entities()` flattens every entity across the buffered history, most recent
 * last. `Clarifier` consults `previous()` for same-domain carry-over. `add` pushes
 * one result and trims to the cap; `clear` resets the history, the subject
 * registry, and the definition registry without tearing the context down;
 * `destroy()` is idempotent and every method afterwards throws
 * `InterpretError('DESTROYED', …)`. `add` copies the result in and `previous`, `entities`, and
 * `snapshot` return copies, so a caller never shares a mutable record with the context.
 *
 * @example
 * ```ts
 * import { InterpretContext } from '@orkestrel/interpret'
 *
 * const context = new InterpretContext({ session: 's1', history: 8 })
 * context.session // 's1'
 * context.previous() // []
 * ```
 */
export class InterpretContext implements InterpretContextInterface {
	readonly #session: string | undefined
	readonly #subjects: SubjectManagerInterface
	readonly #definitions: DefinitionManagerInterface
	readonly #history: number
	readonly #previous: Interpretation[] = []
	readonly #ledger: InterpretLedger
	readonly #emitter: Emitter<InterpretContextEventMap>
	#destroyed = false

	constructor(options?: InterpretContextOptions) {
		const resolved = resolveInterpretContextOptions(options)
		this.#session = resolved.session ?? resolved.snapshot?.session
		this.#history = resolved.history ?? resolved.snapshot?.history ?? DEFAULT_INTERPRET_HISTORY
		this.#subjects = new SubjectManager(pickDefined({ snapshot: resolved.snapshot?.subjects }))
		this.#definitions = new DefinitionManager(
			pickDefined({ snapshot: resolved.snapshot?.definitions }),
		)
		this.#ledger = new InterpretLedger(pickDefined({ snapshot: resolved.snapshot?.ledger }))
		if (resolved.snapshot !== undefined) {
			for (const entry of resolved.snapshot.previous) {
				this.#previous.push(cloneInterpretation(entry))
			}
			while (this.#previous.length > this.#history) this.#previous.shift()
		}
		this.#emitter = new Emitter<InterpretContextEventMap>(
			pickDefined({ on: resolved.on, error: resolved.error }),
		)
	}

	get emitter(): EmitterInterface<InterpretContextEventMap> {
		return this.#emitter
	}

	get session(): string | undefined {
		this.#ensureAlive()
		return this.#session
	}

	get subjects(): SubjectManagerInterface {
		this.#ensureAlive()
		return this.#subjects
	}

	get definitions(): DefinitionManagerInterface {
		this.#ensureAlive()
		return this.#definitions
	}

	get ledger(): InterpretLedgerInterface {
		this.#ensureAlive()
		return this.#ledger
	}

	previous(): readonly Interpretation[] {
		this.#ensureAlive()
		return this.#previous.map(cloneInterpretation)
	}

	entities(): readonly Entity[] {
		this.#ensureAlive()
		return this.#previous.flatMap((result) => result.entities.map(cloneEntity))
	}

	add(result: Interpretation): void {
		this.#ensureAlive()
		const stored = cloneInterpretation(result)
		this.#previous.push(stored)
		while (this.#previous.length > this.#history) this.#previous.shift()
		if (this.#history > 0) this.#ledger.record(stored)
		this.#emitter.emit('add', result.digest)
	}

	clear(): void {
		this.#ensureAlive()
		this.#previous.length = 0
		this.#ledger.clear()
		this.#subjects.remove()
		this.#definitions.remove()
		this.#emitter.emit('clear')
	}

	snapshot(): InterpretContextSnapshot {
		this.#ensureAlive()
		return {
			...pickDefined({ session: this.#session }),
			history: this.#history,
			previous: this.#previous.map(cloneInterpretation),
			subjects: this.#subjects.snapshot(),
			definitions: this.#definitions.snapshot(),
			ledger: this.#ledger.snapshot(),
		}
	}

	destroy(): void {
		if (this.#destroyed) return
		this.#previous.length = 0
		this.#ledger.clear()
		this.#subjects.destroy()
		this.#definitions.destroy()
		this.#destroyed = true
		this.#emitter.emit('destroy')
		this.#emitter.destroy()
	}

	#ensureAlive(): void {
		if (this.#destroyed)
			throw new InterpretError('DESTROYED', 'Interpret context has been destroyed')
	}
}
