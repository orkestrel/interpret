import type { ContractInterface } from '@orkestrel/contract'
import type {
	ClarifierInterface,
	ClarifierOptions,
	DefinitionManagerInterface,
	DefinitionManagerOptions,
	ExtractorInterface,
	ExtractorOptions,
	FamilyNarratorInterface,
	FamilyNarratorOptions,
	FormatterInterface,
	FormatterOptions,
	GeneratorInterface,
	InterpretContextInterface,
	InterpretContextOptions,
	InterpretInterface,
	InterpretLedgerInterface,
	InterpretLedgerOptions,
	InterpretOptions,
	NarratorInterface,
	NarratorOptions,
	NormalizerInterface,
	NormalizerOptions,
	SubjectManagerInterface,
	SubjectManagerOptions,
	RecipeManagerInterface,
	RecipeManagerOptions,
} from './types.js'
import { createContract } from '@orkestrel/contract'
import { FamilyNarrator } from './FamilyNarrator.js'
import { Interpret } from './Interpret.js'
import { Narrator } from './Narrator.js'
import { InterpretContext } from './InterpretContext.js'
import { InterpretLedger } from './InterpretLedger.js'
import { RecipeManager } from './managers/RecipeManager.js'
import { SubjectManager } from './managers/SubjectManager.js'
import { DefinitionManager } from './managers/DefinitionManager.js'
import { Clarifier } from './stages/Clarifier.js'
import { Extractor } from './stages/Extractor.js'
import { Formatter } from './stages/Formatter.js'
import { Generator } from './stages/Generator.js'
import { Normalizer } from './stages/Normalizer.js'
import { createRecipeShape } from './shapers.js'

/**
 * Creates an interpretation orchestrator, returning an {@link InterpretInterface}
 * seeded from {@link InterpretOptions}.
 *
 * @remarks
 * `interpret()` is genuinely synchronous and runs the fixed
 * pipeline `[normalize, extract, clarify, format, generate]`. Every stage
 * slot (`normalizer` / `extractor` / `clarifier` / `formatter` / `generator`)
 * is bring-your-own — a supplied implementation is used as-is, else the
 * built-in stage is constructed with its own defaults, so a caller who wants
 * a configured stage constructs that stage and supplies the instance.
 * `InterpretOptions` carries no per-stage option record; `floor` is the one
 * value threaded into a built-in stage, reaching the `Clarifier`.
 *
 * @param options - Optional recipes, context, stage implementations, the
 *   confidence floor, and emitter hooks
 * @returns A working {@link InterpretInterface}
 *
 * @example Interpret text against an added recipe
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { createExtractor, createInterpret } from '@orkestrel/interpret'
 * import {
 * 	createFactorGroup,
 * 	createFieldFactor,
 * 	createQuantitativeDefinition,
 * } from '@orkestrel/reason'
 *
 * const interpret = createInterpret({
 * 	extractor: createExtractor({
 * 		actions: { calculate: 'calculate' },
 * 		domains: { arithmetic: ['arithmetic'] },
 * 	}),
 * 	recipes: [
 * 		{
 * 			id: 't1',
 * 			name: 'Arithmetic',
 * 			domain: 'arithmetic',
 * 			intents: ['calculate'],
 * 			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
 * 			shape: objectShape({ value: numberShape() }),
 * 			computations: [],
 * 			definition: createQuantitativeDefinition('t1', 'Arithmetic', [
 * 				createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
 * 			]),
 * 		},
 * 	],
 * })
 *
 * const result = interpret.interpret('calculate arithmetic value 42')
 * result.subject // { value: 42 }
 * const batch = interpret.interpret(['calculate arithmetic value 42'])
 * batch.length // 1
 * result.ambiguities // []
 * result.failures // []
 *
 * interpret.emitter.on('interpret', (interpretation) => interpretation.digest)
 * interpret.describe(result.definition ?? createQuantitativeDefinition('t1', 'Arithmetic', []))
 * interpret.destroy()
 * ```
 */
export function createInterpret(options?: InterpretOptions): InterpretInterface {
	return new Interpret(options)
}

/**
 * Creates a text normalizer, returning a stateless {@link NormalizerInterface}.
 *
 * @param options - Optional contraction / abbreviation / correction maps,
 *   merged over the neutral built-in defaults
 * @returns A stateless {@link NormalizerInterface}
 *
 * @example
 * ```ts
 * import { createNormalizer } from '@orkestrel/interpret'
 *
 * createNormalizer().normalize("it's  cold") // { text: 'it is cold', changes: [{ from: "it's", to: 'it is' }] }
 * ```
 */
export function createNormalizer(options?: NormalizerOptions): NormalizerInterface {
	return new Normalizer(options)
}

/**
 * Creates a recipe-agnostic intent classifier and number extractor, returning a
 * stateless {@link ExtractorInterface}.
 *
 * @param options - Optional caller `actions` / `domains` vocabularies
 * @returns A stateless {@link ExtractorInterface}
 *
 * @example
 * ```ts
 * import { createExtractor } from '@orkestrel/interpret'
 *
 * const extractor = createExtractor({
 * 	actions: { calculate: 'calculate' },
 * 	domains: { arithmetic: ['arithmetic'] },
 * })
 * extractor.extract('calculate arithmetic 42').numbers // [42]
 * ```
 */
export function createExtractor(options?: ExtractorOptions): ExtractorInterface {
	return new Extractor(options)
}

/**
 * Creates a clarifier — carry-over, computed-field resolution, and the door's reading of
 * the recipe's shape against an assigned entity set — returning a {@link ClarifierInterface}.
 *
 * @param options - Optional confidence `floor` for raised ambiguities
 * @returns A stateless {@link ClarifierInterface}
 *
 * @example
 * ```ts
 * import { createClarifier } from '@orkestrel/interpret'
 *
 * const clarifier = createClarifier({ floor: 0.5 })
 * ```
 */
export function createClarifier(options?: ClarifierOptions): ClarifierInterface {
	return new Clarifier(options)
}

/**
 * Creates a prompt formatter, returning a stateless {@link FormatterInterface}.
 *
 * @param options - Optional caller intent-verb phrasing map
 * @returns A stateless {@link FormatterInterface}
 *
 * @example
 * ```ts
 * import { createFormatter } from '@orkestrel/interpret'
 *
 * const formatter = createFormatter({ verbs: { calculate: 'Calculate' } })
 * ```
 */
export function createFormatter(options?: FormatterOptions): FormatterInterface {
	return new Formatter(options)
}

/**
 * Creates a subject and definition generator, returning a stateless
 * {@link GeneratorInterface}.
 *
 * @returns A stateless {@link GeneratorInterface}
 *
 * @example
 * ```ts
 * import { createGenerator } from '@orkestrel/interpret'
 *
 * const generator = createGenerator()
 * ```
 */
export function createGenerator(): GeneratorInterface {
	return new Generator()
}

/**
 * Creates a recipe registry, returning a working {@link RecipeManagerInterface}.
 *
 * @param options - Optional initial seed collection
 * @returns A working {@link RecipeManagerInterface}
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { createFactorGroup, createFieldFactor, createQuantitativeDefinition } from '@orkestrel/reason'
 * import { createRecipeManager } from '@orkestrel/interpret'
 *
 * const recipes = createRecipeManager({
 * 	recipes: [{
 * 		id: 't1', name: 'Arithmetic', domain: 'arithmetic', intents: ['calculate'],
 * 		mappings: [{ entity: 'value', aliases: [], field: 'value' }], shape: objectShape({ value: numberShape() }), computations: [],
 * 		definition: createQuantitativeDefinition('t1', 'Arithmetic', [createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')])]),
 * 	}],
 * })
 * recipes.count // 1
 * ```
 */
export function createRecipeManager(options?: RecipeManagerOptions): RecipeManagerInterface {
	return new RecipeManager(options)
}

/**
 * Creates a subject registry, returning a working {@link SubjectManagerInterface}.
 *
 * @remarks
 * Mints its own record ids on `add` when none is supplied — a `Subject`
 * carries no `id` field of its own.
 *
 * @param options - Optional initial seed collection
 * @returns A working {@link SubjectManagerInterface}
 *
 * @example
 * ```ts
 * import { createSubjectManager } from '@orkestrel/interpret'
 *
 * const subjects = createSubjectManager({ subjects: [{ value: 1 }] })
 * subjects.count // 1
 * ```
 */
export function createSubjectManager(options?: SubjectManagerOptions): SubjectManagerInterface {
	return new SubjectManager(options)
}

/**
 * Creates a definition registry, returning a working
 * {@link DefinitionManagerInterface}.
 *
 * @param options - Optional initial seed collection
 * @returns A working {@link DefinitionManagerInterface}
 *
 * @example
 * ```ts
 * import { createFactorGroup, createFieldFactor, createQuantitativeDefinition } from '@orkestrel/reason'
 * import { createDefinitionManager } from '@orkestrel/interpret'
 *
 * const definitions = createDefinitionManager({
 * 	definitions: [createQuantitativeDefinition('d1', 'D1', [createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')])])],
 * })
 * definitions.count // 1
 * ```
 */
export function createDefinitionManager(
	options?: DefinitionManagerOptions,
): DefinitionManagerInterface {
	return new DefinitionManager(options)
}

/**
 * Creates a cross-turn interpretation context, returning a working
 * {@link InterpretContextInterface}.
 *
 * @param options - Optional `session` label and `history` ring-buffer cap
 * @returns A working {@link InterpretContextInterface}
 *
 * @example
 * ```ts
 * import { createInterpretContext } from '@orkestrel/interpret'
 *
 * const context = createInterpretContext({ session: 'turn-1', history: 4 })
 * context.previous() // []
 * ```
 */
export function createInterpretContext(
	options?: InterpretContextOptions,
): InterpretContextInterface {
	return new InterpretContext(options)
}

/**
 * Creates a carry-over ledger, returning a working {@link InterpretLedgerInterface}.
 *
 * @param options - Optional snapshot to restore keyed state from
 * @returns A working {@link InterpretLedgerInterface}
 *
 * @example
 * ```ts
 * import { createInterpretLedger } from '@orkestrel/interpret'
 *
 * const ledger = createInterpretLedger()
 * ledger.count // 0
 * ```
 */
export function createInterpretLedger(options?: InterpretLedgerOptions): InterpretLedgerInterface {
	return new InterpretLedger(options)
}

/**
 * Creates a rendering engine over the general words and a domain's words, returning a stateless
 * {@link NarratorInterface}.
 *
 * @param options - Optional `lexicon` override, `glossary`, `formatters` map, and `locale`
 * @returns A stateless {@link NarratorInterface}
 * @throws {@link InterpretError} `'LEXICON'` or `'GLOSSARY'` when the words supplied are malformed
 *
 * @example
 * ```ts
 * import { createNarrator } from '@orkestrel/interpret'
 *
 * const narrator = createNarrator({ lexicon: { frames: { 'subject.empty': 'nothing here' } } })
 * narrator.line('subject.empty', {}) // 'nothing here'
 * ```
 */
export function createNarrator(options?: NarratorOptions): NarratorInterface {
	return new Narrator(options)
}

/**
 * Creates a writer of family documents over a narrator, returning a stateless
 * {@link FamilyNarratorInterface}.
 *
 * @remarks
 * A narrator hands its own family definitions to one, so a consumer builds one only to write
 * family documents and nothing else.
 *
 * @param narrator - The narrator whose words the documents use
 * @param options - Optional `lexicon`, `glossary`, `locale`, and `units` that narrator was built over
 * @returns A stateless {@link FamilyNarratorInterface}
 *
 * @example
 * ```ts
 * import { createFamilyNarrator, createNarrator } from '@orkestrel/interpret'
 *
 * const family = createFamilyNarrator(createNarrator())
 * family.audit([]) // []
 * ```
 */
export function createFamilyNarrator(
	narrator: NarratorInterface,
	options?: FamilyNarratorOptions,
): FamilyNarratorInterface {
	return new FamilyNarrator(narrator, options)
}

/**
 * Creates a `Recipe` as a contract. Cross it on `is`, never `parse`.
 *
 * @remarks
 * A function because a definition's shape is recursive and costs at import. `is` reads a nested
 * `shape` as any JSON value and the guard reads it as a shape, so a recipe crossing a boundary goes
 * through `isRecipe` as well.
 *
 * @returns The recipe's contract
 *
 * @example
 * ```ts
 * import { createRecipeContract } from '@orkestrel/interpret'
 *
 * createRecipeContract().is({ id: 'r' }) // false
 * ```
 */
export function createRecipeContract(): ContractInterface<unknown> {
	return createContract(createRecipeShape())
}
