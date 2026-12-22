import type {
	AuditFault,
	ContractShape,
	FaultConstraint,
	FaultKind,
	FieldPath,
	JSONValue,
	Result,
} from '@orkestrel/contract'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import type { LayoutDocument } from '@orkestrel/markdown'
import type {
	Aggregation,
	Check,
	CheckResult,
	CheckState,
	Comparison,
	Definition,
	FactorGroup,
	LogicalDefinition,
	MathOperation,
	QuantitativeDefinition,
	ReasonRefusal,
	ReasonRefusalCause,
	ReasonResult,
	Rule,
	RuleResult,
	Subject,
	SymbolicExpression,
} from '@orkestrel/reason'

// Interprets — a synchronous, deterministic bidirectional
// bridge between natural language and the reasons engine, plus the manager
// that owns the interpretation lifecycle. Forward: raw text is normalized,
// classified into an intent, matched against an added `Recipe`, mined
// for numeric entities, clarified (carry-over / defaults / computed fields),
// formatted into a refined prompt, then generated into a `Subject` +
// `Definition` pair ready for `Reason.reason`. Reverse: `Definition` /
// `Subject` / `ReasonResult`, and the family's definitions and results, are
// written in words from their evidence. Nothing here is an LLM,
// provider, or agent — the `prompt` a result carries is written for an external
// model, never consumed internally. Types are the source of truth, and every
// discriminant names its axis, never `kind` / `type`: `stage` splits pipeline
// phases, `category` splits provenance, `code` splits coded errors.

// === Vocabulary

/**
 * Names how one {@link FieldRecord} or {@link Entity} value was obtained.
 *
 * @remarks
 * `extracted` — mined from the raw text through keyword / alias
 * matching. `proposed` — supplied by a reader: each entity of an {@link Amendment}, or one a host
 * hands the stages after its own checks. `carried` — reused from a same-domain prior turn in an
 * {@link InterpretContextInterface}. `default` — filled from a
 * default in a {@link Recipe}'s `shape`. `computed` — derived by evaluating
 * a {@link ComputedField}'s expression. `subject` — already present on an
 * injected base subject, untouched by this interpretation.
 */
export type ProvenanceCategory =
	| 'extracted'
	| 'proposed'
	| 'carried'
	| 'default'
	| 'computed'
	| 'subject'

/**
 * Names the fixed pipeline phases an {@link InterpretInterface#interpret} run
 * produces one {@link StageRecord} for, in order.
 *
 * @remarks
 * Deliberately not named `Stage` — raters already owns that identifier for
 * its worksheet derivation axis (`'factor' | 'group' | 'total'`); the two are
 * unrelated concepts on the shared `@src/core` barrel.
 */
export type InterpretStage = 'normalize' | 'extract' | 'clarify' | 'format' | 'generate'

/**
 * Names the coded misuse or failure conditions thrown as an {@link InterpretError} or
 * carried on a {@link StageFailure}.
 *
 * @remarks
 * `NORMALIZE_FAILED` / `EXTRACT_FAILED` / `CLARIFY_FAILED` / `FORMAT_FAILED`
 * / `GENERATE_FAILED` — an injected stage implementation threw during that
 * phase. `NO_RECIPE` — no added {@link Recipe} scored at or above
 * the confidence floor (or the registry is empty). `LOW_CONFIDENCE` — a
 * recipe matched but the classified {@link Intent}'s confidence fell below
 * the floor. `DEFINITION` — a {@link Recipe} is malformed, or its `shape` does not stand or
 * does not declare a field it maps or computes. `LEXICON` — a {@link LexiconInput} is malformed,
 * or its locale is not one the host reads. `GLOSSARY` — a {@link Glossary} is malformed.
 * `INTERPRETATION` — a value handed back as an {@link Interpretation} is none. `VERSION` — an
 * interpretation names no recipe version the registry holds. `AMENDMENT` — an {@link Amendment}
 * is malformed, or it names one entity twice. `OPTIONS` — an options bag, value, or combination
 * is malformed.
 * `DESTROYED` — any use of a destroyed entity.
 * `TEXT_LIMIT` — raw text exceeds {@link INTERPRET_TEXT_LIMIT} UTF-16 units.
 */
export type InterpretErrorCode =
	| 'TEXT_LIMIT'
	| 'NORMALIZE_FAILED'
	| 'EXTRACT_FAILED'
	| 'CLARIFY_FAILED'
	| 'FORMAT_FAILED'
	| 'GENERATE_FAILED'
	| 'NO_RECIPE'
	| 'LOW_CONFIDENCE'
	| 'DEFINITION'
	| 'LEXICON'
	| 'GLOSSARY'
	| 'INTERPRETATION'
	| 'VERSION'
	| 'AMENDMENT'
	| 'OPTIONS'
	| 'DESTROYED'

// === Recipe data model — pure JSON-serializable, versionable, diffable, hashable

/**
 * Names a closed physical, financial, counting, or ratio quantity axis for unit checking and conversion.
 *
 * @example
 * ```ts
 * import type { QuantityDimension } from '@orkestrel/interpret'
 *
 * const dimension: QuantityDimension = 'duration'
 * ```
 */
export type QuantityDimension =
	| 'count'
	| 'ratio'
	| 'currency'
	| 'duration'
	| 'length'
	| 'mass'
	| 'volume'
	| 'temperature'

/**
 * Names a comparative endpoint or inclusive range relation carried by a {@link QuantityBound}.
 *
 * @example
 * ```ts
 * import type { BoundRelation } from '@orkestrel/interpret'
 *
 * const relation: BoundRelation = 'from'
 * ```
 */
export type BoundRelation = 'above' | 'below' | 'from' | 'to' | 'between'

/**
 * Represents a structured scalar comparison bound or inclusive interval extracted from text.
 *
 * @remarks
 * Lower relations (`'above'`, `'from'`) populate `minimum`; upper relations (`'below'`, `'to'`)
 * populate `maximum`; `'between'` populates both endpoints with `minimum <= maximum`.
 *
 * @example
 * ```ts
 * import type { QuantityBound } from '@orkestrel/interpret'
 *
 * const bound: QuantityBound = { relation: 'between', minimum: 10, maximum: 20 }
 * ```
 */
export interface QuantityBound {
	readonly relation: BoundRelation
	readonly minimum?: number
	readonly maximum?: number
}

/**
 * Defines one canonical measurement unit with its closed exact rational factor (and optional affine offset)
 * into a shared dimension base unit.
 *
 * @example
 * ```ts
 * import type { QuantityUnit } from '@orkestrel/interpret'
 *
 * const minute: QuantityUnit = {
 * 	unit: 'minute',
 * 	dimension: 'duration',
 * 	base: 'second',
 * 	numerator: 60n,
 * 	denominator: 1n,
 * }
 * ```
 */
export interface QuantityUnit {
	readonly unit: string
	readonly dimension: QuantityDimension
	readonly base: string
	readonly numerator: bigint
	readonly denominator: bigint
	readonly offset?: readonly [bigint, bigint]
}

/**
 * Pairs a finite numeric quantity with a unit token for exact compound-unit summation in {@link computeQuantitySum}.
 *
 * @example
 * ```ts
 * import type { QuantityPart } from '@orkestrel/interpret'
 *
 * const part: QuantityPart = { value: 30, unit: 'minutes' }
 * ```
 */
export interface QuantityPart {
	readonly value: number
	readonly unit: string
}

/**
 * Declares expected measurement dimension, canonical target unit, and optional constituent count parts
 * on an {@link EntityRule}.
 *
 * @remarks
 * `parts` names constituent sub-group nouns (for instance `'adults'`, `'children'`) and is valid only
 * when `dimension` is `'count'`.
 *
 * @example
 * ```ts
 * import type { EntityMeasure } from '@orkestrel/interpret'
 *
 * const measure: EntityMeasure = { dimension: 'duration', unit: 'hour' }
 * ```
 */
export interface EntityMeasure {
	readonly dimension: QuantityDimension
	readonly unit: string
	readonly parts?: readonly string[]
}

/**
 * Maps one typed scalar outcome (`string`, `number`, or `boolean`) to its literal alias phrases on an
 * {@link EntityRule}.
 *
 * @example
 * ```ts
 * import type { EntityValue } from '@orkestrel/interpret'
 *
 * const yes: EntityValue = { value: true, aliases: ['yes', 'confirmed'] }
 * ```
 */
export interface EntityValue {
	readonly value: string | number | boolean
	readonly aliases: readonly string[]
}

/**
 * Names the audit and dependency resolution status of one recipe field in {@link FieldStanding}.
 *
 * @example
 * ```ts
 * import type { FieldStatus } from '@orkestrel/interpret'
 *
 * const status: FieldStatus = 'missing'
 * ```
 */
export type FieldStatus =
	| 'settled'
	| 'defaulted'
	| 'optional'
	| 'blocked'
	| 'missing'
	| 'doubted'
	| 'faulted'

/**
 * Summarizes clarification resolution status and 3-valued Strong Kleene partition impact for one field.
 *
 * @example
 * ```ts
 * import type { FieldStanding } from '@orkestrel/interpret'
 *
 * const standing: FieldStanding = {
 * 	field: 'age',
 * 	status: 'missing',
 * 	required: true,
 * 	partitions: 2,
 * 	gain: 2,
 * }
 * ```
 */
export interface FieldStanding {
	readonly field: FieldPath
	readonly status: FieldStatus
	readonly required: boolean
	readonly partitions: number
	readonly gain: number
}

/**
 * Represents one entity-extraction rule inside a {@link Recipe}: which literal aliases
 * identify a value, which subject field it lands on, and optional measure or discrete value matching.
 *
 * @remarks
 * `aliases` are literal strings (no `RegExp` — recipes stay JSON), matched exactly,
 * case-insensitively, as in-order token sequences surrounding an extracted number. `measure` and
 * `values` are mutually exclusive: `measure` declares expected unit conversion and compound-quantity
 * checking, while `values` opts into closed boolean, number, or string alias extraction. Whether the
 * field is required is the {@link Recipe}'s `shape` to say.
 */
export interface EntityRule {
	readonly entity: string
	readonly aliases: readonly string[]
	readonly field: FieldPath
	readonly measure?: EntityMeasure
	readonly values?: readonly EntityValue[]
}

/**
 * Represents a declaratively computed field: evaluate `expression` against the entities
 * already resolved for this interpretation, and land the result on `field`.
 *
 * @remarks
 * Named `ComputedField` rather than a rule: `@orkestrel/reason` already owns
 * `Deduction` for fact derivation, a different concept. `expression` is a
 * reasons {@link SymbolicExpression} tree (pure JSON `Variable` / `Constant`
 * / `Operation`), evaluated by the pure `resolveExpression` helper rather
 * than a closure, so a `Recipe` stays JSON-serializable end to end. A
 * `ComputedField` declares no dependency list of its own — `variablesOf`
 * derives every dependency from the tree. A `Variable` names a resolved field,
 * or one numeric element of an array-valued field as `{field}.{index}`, so a
 * computation addressing each element in turn declares an aggregate over a
 * collection of known length; a collection whose length varies per turn has no
 * declarable aggregate, because `resolveExpression` returns `undefined` for an
 * unbound variable and abandons the whole expression. When a scalar field's
 * path formats to the same binding key as an array element's — the `FieldPath`
 * `['value', '0']` and the first element of `value` both format to `value.0` —
 * the entity resolved later overwrites the earlier binding.
 */
export interface ComputedField {
	readonly field: FieldPath
	readonly expression: SymbolicExpression
}

/**
 * Represents a named, versionable mapping specification: which intents it answers,
 * how to mine entities for it, its computed fields, the shape of what it produces, and
 * the reasons `Definition` it ultimately builds a `Subject` for.
 *
 * @remarks
 * `definition` is inline and already expressed in `@orkestrel/reason`
 * vocabulary (`reasoning` / `Check` / `terms` / `form` / `origin`). A
 * `Recipe` and its `Definition` are one authored record, and their ids stay
 * independent: nothing requires `recipe.id` to equal `definition.id`.
 * `intents` lists the `Intent.action` values this recipe answers, and `keywords` lists optional
 * domain terms used when resolving an incomplete intent. `shape` is the generated
 * subject's shape, read at the door after clarify and computations: it says which fields are
 * required, which are optional, and what an optional one defaults to. `numbers` opts this
 * recipe into attached units and signed literals when its text is scanned. It is the second tier
 * of the scan precedence `turn > recipe > orchestrator > extractor > none`: the turn's `numbers`
 * overrides it, and it overrides the orchestrator's and the extractor's. Omitted through all four
 * tiers, neither attached units nor signed literals are admitted.
 */
export interface Recipe {
	readonly id: string
	readonly name: string
	readonly domain: string
	readonly intents: readonly string[]
	readonly keywords?: readonly string[]
	readonly mappings: readonly EntityRule[]
	readonly computations: readonly ComputedField[]
	readonly definition: Definition
	readonly shape: ContractShape
	readonly numbers?: NumberScanOptions
}

/** Carries optional overrides merged over a {@link Recipe}. */
export interface RecipeExtension {
	readonly id?: string
	readonly name?: string
	readonly domain?: string
	readonly intents?: readonly string[]
	readonly keywords?: readonly string[]
	readonly mappings?: readonly EntityRule[]
	readonly computations?: readonly ComputedField[]
	readonly definition?: Definition
	readonly shape?: ContractShape
	readonly numbers?: NumberScanOptions
}

/** Represents one default a {@link Recipe}'s `shape` holds, by the field it fills. */
export interface ShapeDefault {
	readonly field: readonly string[]
	readonly value: JSONValue
}

// === Intent, entity, ambiguity, provenance

/**
 * Describes how one value landed — its origin category plus an optional strategy detail.
 *
 * @remarks
 * `detail` names the match an `extracted` value came from, and is `proposed` on a `carried` value
 * that a reader supplied on an earlier turn.
 */
export interface Provenance {
	readonly category: ProvenanceCategory
	readonly detail?: string
}

/**
 * Represents the classified action + domain for one interpretation, with a combined
 * confidence.
 *
 * @remarks
 * Produced by `classifyIntent` against caller-supplied `actions` / `domains`
 * vocabularies only — there is no built-in en-US worldview and no
 * auto-classification from an added recipe's own `domain` name. An axis
 * the vocabularies leave unmatched is absent (`undefined`), never an empty
 * string, so a reader tells "unclassified" from "classified as `''`".
 */
export interface Intent {
	readonly action?: string
	readonly domain?: string
	readonly confidence: number
}

/**
 * Represents one value assigned to a recipe mapping, with its provenance, confidence, and optional normalized span.
 *
 * @remarks
 * `field` is where a value no mapping names lands, as a default or a computed field does. `span` is
 * present in normalized coordinates only on `'extracted'` values and omitted on carried, defaulted,
 * proposed, or computed values.
 */
export interface Entity {
	readonly name: string
	readonly field?: FieldPath
	readonly value: unknown
	readonly provenance: Provenance
	readonly confidence: number
	readonly span?: TextSpan
}

/**
 * Represents an unresolved field surfaced as a human-readable question, never bare prose.
 *
 * @remarks
 * `fault` is what the door refused, when it refused: the question a caller asks can be derived
 * from it. A value read below the floor, a number no anchor claimed, and an unmatched intent
 * carry none. `candidates` lists the numbers no anchor claimed, which may hold the answer.
 */
export interface Ambiguity {
	readonly field: FieldPath
	readonly question: string
	readonly candidates: readonly string[]
	readonly required: boolean
	readonly fault?: AuditFault
}

/**
 * Represents one audited field of the built subject — its resolved value, provenance,
 * and confidence.
 *
 * @remarks
 * Emitted for every field that lands in the generated subject, including
 * defaults and computed fields.
 */
export interface FieldRecord {
	readonly field: FieldPath
	readonly entity?: string
	readonly value: unknown
	readonly provenance: Provenance
	readonly confidence: number
}

/** Represents where something sits in a text: `start` inclusive, `end` exclusive. */
export interface TextSpan {
	readonly start: number
	readonly end: number
}

/** Represents a numeric span's input position in a prepared anchor lookup. */
export interface AnchorPosition extends TextSpan {
	readonly index: number
}

/** Represents a linked number and its distance from an anchor. */
export interface AnchorCandidate {
	readonly index: number
	readonly gap: number
}

/** Holds clause boundaries and ordered numeric spans for one compilation. */
export interface AnchorLookup {
	readonly text: string
	readonly numbers: readonly ReadNumber[]
	readonly starts: readonly AnchorPosition[]
	readonly ends: readonly AnchorPosition[]
	readonly breaks: readonly TextSpan[]
	readonly negations: readonly TextSpan[]
}

/** Represents a span's clause and nearest linked candidates, including ties. */
export interface AnchorProbe {
	readonly clause: TextSpan
	readonly negated: boolean
	readonly candidates: readonly AnchorCandidate[]
}

/** Holds a mapping's occurrences and its selected assignment anchor. */
export interface EntityAnchor {
	readonly mapping: EntityRule
	readonly position: number
	readonly end: number
	readonly confidence: number
	readonly detail: 'keyword' | 'alias'
	readonly anchors: readonly TextSpan[]
}

/**
 * Names the decision that first prevented a numeric occurrence from being assigned.
 *
 * @remarks
 * `after`: the next word, punctuation, or number fails neighbor admission.
 * `before`: a backward claim has preceding punctuation, another number, or a hedge flag.
 * `unreadable`: the selected occurrence has no exact value or has an unreadable mark.
 * `tie`: an anchor has equally near numbers, or a number has competing nearest anchors.
 * `conflict`: a field's retained anchor spans link to distinct numeric values.
 * `correction`: an explicit correction cue refuses a suspect or changed occurrence.
 * `negation`: the anchor's clause is negated, refusing its numeric occurrences.
 * `unanchored`: compilation ends without a claim or an earlier refusal for the occurrence.
 * `collection`: a sole array mapping refuses its entire collection after one member fails.
 * `dimension`: a unit or currency mismatch prevents conversion to the mapping's declared measure.
 * `part`: a compound or part-noun join conflicts with whole-entity binding for the declared measure.
 */
export type NumberRefusalReason =
	| 'before'
	| 'after'
	| 'unreadable'
	| 'tie'
	| 'conflict'
	| 'correction'
	| 'negation'
	| 'unanchored'
	| 'collection'
	| 'dimension'
	| 'part'

/**
 * Represents one refused numeric occurrence, its normalized position, and its first decision.
 *
 * @remarks
 * `text` and `word` use the contract's bounded `preview`, including string quotes.
 * Spans index `Interpretation.normalized`, or the text supplied to `compileEntities` after
 * `createNormalizer().normalize(text).text`. The compiler produces start at or before end;
 * the structural shape and guard accept any nonnegative integer pair, including reversed pairs.
 * `field` names the mapping available at that decision, not a guessed intended field.
 * It is absent for competing anchors and unanchored occurrences. `unreadable` is the reader's
 * existing detail when that check refuses. No offset map to the original input is supplied.
 */
export interface NumberRefusal extends TextSpan {
	readonly text: string
	readonly reason: NumberRefusalReason
	readonly unreadable?: NumberUnreadable
	readonly word?: string
	readonly field?: FieldPath
}

/** Represents bounded refusal records and the count omitted after the published cap. */
export interface NumberRefusals {
	readonly items: readonly NumberRefusal[]
	readonly omitted: number
}

/** Represents assigned entities and any bounded evidence of refused numeric occurrences. */
export interface EntityCompilation {
	readonly entities: readonly Entity[]
	readonly refusals?: NumberRefusals
}

/** Declares the entity compiler: numbers and mappings in, assigned entities and refusals out. */
export interface EntityCompilerInterface {
	/**
	 * Assigns each number to the mapping whose anchor claims it, and records a bounded refusal for
	 * each numeric occurrence a mapping's anchor check refuses.
	 *
	 * @param numbers - The occurrences read from `text`, with their spans and flags
	 * @param mappings - The entity rules to assign numbers and values by
	 * @param text - The text the numbers were read from
	 * @param shape - The recipe's shape, which says whether a field is a quantity bound
	 * @returns The assigned entities plus any bounded refusal evidence
	 */
	execute(
		numbers: readonly ReadNumber[],
		mappings: readonly EntityRule[],
		text: string,
		shape: ContractShape,
	): EntityCompilation
}

/** Represents the first refusal decision retained before bounded record construction. */
export interface NumberRefusalDecision {
	readonly reason: NumberRefusalReason
	readonly word?: string
	readonly field?: FieldPath
}

/** Observes the input occurrence index and the refusal decided by an anchor check. */
export type AnchorRefusalHandler = (index: number, reason: 'negation' | 'tie') => void

/**
 * Names why a number's value cannot be read exactly.
 *
 * @remarks
 * `undeclared` — a digit-holding token outside the declared numeric forms, including signed
 * literals, ordinals, compact dates, times, and unsupported suffixes. `fraction` — "½" or "half".
 * `foreign currency` — a currency word other than dollars. `grouping` — digits grouped
 * another way, "200.000" or "3 000 000". `spoken` — "twelve fifty".
 * `joined` — "two thousand and five hundred" joined
 * ambiguously. `frequency` — "twice a week". `loose` — "a couple". `range` — "12 to 18", "5 or 6".
 * `dimensions` — "20 x 30". `overflow` — past what a number holds exactly.
 * `precision` — scaling would change under six-decimal rounding. The `signed` and `shorthand`
 * literals remain in the public vocabulary; whole-token admission refuses those forms
 * as `undeclared`. Unsupported words after a number are checked at assignment.
 */
export type NumberUnreadable =
	| 'undeclared'
	| 'fraction'
	| 'foreign currency'
	| 'grouping'
	| 'signed'
	| 'shorthand'
	| 'spoken'
	| 'joined'
	| 'frequency'
	| 'loose'
	| 'range'
	| 'dimensions'
	| 'overflow'
	| 'precision'

/** Names what a number that belongs to no quantity is: a year, a date, a time, a reference, and so on. */
export type NumberForeign =
	| 'plan'
	| 'phone'
	| 'date'
	| 'time'
	| 'identifier'
	| 'ordinal'
	| 'list'
	| 'age'
	| 'past'
	| 'period'
	| 'reference'
	| 'zip'
	| 'address'
	| 'year'

/**
 * Represents one number read from a text, with its span and what the words around it say.
 *
 * @remarks
 * `value` is present only when digits or words read exactly; `unreadable` omits the value
 * instead of exposing a partial reading. `foreign` says it is no quantity. `money`, `percent`,
 * and `unit` say what it measures, `scaled` that a suffix multiplied it, and `word` that it was
 * written out. `hedged` says the writer marks it inexact, `suspect` that the sentence dates, corrects,
 * or negates it, `changed` that the sentence holds a change word, and `composite` that it needs
 * arithmetic. `loose`, `magnitude`, `weak`, `tail`, `yearish`, and `phone` are weaker readings
 * for a caller to weigh. `reference` names the word that introduced it as an identifier. `sentence`
 * and `segment` count where it sits.
 */
export interface ReadNumber extends TextSpan {
	readonly raw: string
	readonly value?: number
	readonly unreadable?: NumberUnreadable
	readonly foreign?: NumberForeign
	readonly money?: boolean
	readonly percent?: boolean
	readonly scaled?: boolean
	readonly word?: boolean
	readonly hedged?: boolean
	readonly suspect?: boolean
	readonly changed?: boolean
	readonly composite?: boolean
	readonly loose?: boolean
	readonly magnitude?: boolean
	readonly weak?: boolean
	readonly tail?: boolean
	readonly yearish?: boolean
	readonly phone?: boolean
	readonly reference?: string
	readonly unit?: string
	readonly dimension?: QuantityDimension
	readonly bound?: QuantityBound
	readonly sentence: number
	readonly segment: number
}

/** Names what one scanned token is to `NumberReader`: a number, a word, or a mark. */
export type ReaderTokenForm = 'number' | 'word' | 'mark'

/** Represents what the number reader's passes have marked on one token so far. */
export interface ReaderMarks extends Omit<ReadNumber, 'raw' | 'start'> {
	readonly index: number
	readonly glued?: boolean
}

/**
 * Configures optional attached-unit and signed-literal scanning in `scanNumbers`.
 *
 * @remarks
 * `units` declares non-whitespace, digit-free unit strings or symbols that `scanNumbers` admits
 * when attached directly to a numeric literal (such as `8.4m`, `21442kg`, `6.5°C`, or `8-hour`)
 * or separated by whitespace for shorthand tokens (`8.4 m`). Default: none.
 * `signed` admits leading `+` or `-` signs on numeric literals without a currency prefix (such as
 * `-0.8` or `+5`). Default: `false`.
 *
 * @example
 * ```ts
 * import type { NumberScanOptions } from '@orkestrel/interpret'
 *
 * const options: NumberScanOptions = { units: ['m', 'kg'], signed: true }
 * ```
 */
export interface NumberScanOptions {
	readonly units?: readonly string[]
	readonly signed?: boolean
}

/** Represents a written-out cardinal as far as it has been read. */
export interface CardinalResult {
	readonly value: number
	readonly part: number
	readonly next: number
	readonly last: string
	readonly ceiling?: number
	readonly unreadable?: NumberUnreadable
	readonly money: boolean
}

/** Represents the outcome of scaling decimal digits in exact base-10 arithmetic. */
export interface DecimalScaleResult {
	readonly value?: number
	readonly unreadable?: 'precision' | 'overflow'
}

/** Represents a written-out number, as the token it reads to and where the walk resumes. */
export interface WordNumberResult {
	readonly token: ReaderTokenInterface
	readonly next: number
}

/**
 * Represents the fields a {@link ReaderTokenInterface} is constructed from.
 *
 * @remarks
 * `index`, `sentence`, and `segment` are not input: each initializes to `0` on construction, and
 * the number reader's passes set them as they walk. A token given no `canon` reads its own on the
 * first access: a word folds to its canonical unit or singular, and any other form keeps `lower`.
 */
export interface ReaderTokenInput {
	readonly form: ReaderTokenForm
	readonly raw: string
	readonly lower: string
	readonly canon?: string
	readonly start: number
	readonly end: number
}

/** Declares one scanned token the number reader's passes mark as they walk a sentence. */
export interface ReaderTokenInterface {
	readonly form: ReaderTokenForm
	readonly raw: string
	readonly lower: string
	readonly canon: string
	readonly start: number
	readonly marks: ReaderMarks
	/**
	 * Adds marks to the token.
	 *
	 * @param marks - The marks to add, each replacing any it names
	 */
	mark(marks: Partial<ReaderMarks>): void
}

/** Declares the number reader: one text in, every number it holds out, exactly or not at all. */
export interface NumberReaderInterface {
	/**
	 * Reads every number in one text with its span, its exact value when one reads, and what the
	 * words around it say.
	 *
	 * @param text - The text to read, at most `INTERPRET_TEXT_LIMIT` UTF-16 units
	 * @param options - The attached units and signed literals to admit. Default: none of either
	 * @returns Every number read, in text order
	 * @throws {@link InterpretError} with `TEXT_LIMIT` when `text` exceeds `INTERPRET_TEXT_LIMIT` UTF-16 units
	 */
	read(text: string, options?: NumberScanOptions): readonly ReadNumber[]
}

/** Represents one normalization substitution applied to the raw text. */
export interface TextChange {
	readonly from: string
	readonly to: string
}

/** Pairs one normalized text span with its matching raw input span. */
export interface TextEdit {
	readonly raw: TextSpan
	readonly normalized: TextSpan
}

// === Per-stage record + failure marker

/**
 * Represents a structured input/output snapshot of one pipeline phase.
 *
 * @remarks
 * `input` / `output` are live structured values, never a stringified JSON
 * blob. No `duration` field — strict core reads no wall clock; the audit
 * story here is structural, not temporal.
 */
export interface StageRecord {
	readonly stage: InterpretStage
	readonly input: unknown
	readonly output: unknown
	readonly failed: boolean
	readonly error?: string
}

/** Represents a visible marker for a stage that threw, carrying its coded reason. */
export interface StageFailure {
	readonly stage: InterpretStage
	readonly code: InterpretErrorCode
	readonly message: string
}

// === Stage result shapes

/** Represents the `Normalizer` stage's output: the cleaned text, substitutions applied, and optional layout provenance. */
export interface NormalizeResult {
	readonly text: string
	readonly changes: readonly TextChange[]
	readonly edits?: readonly TextEdit[]
	readonly document?: LayoutDocument
	readonly interrupted?: boolean
}

/**
 * Represents the `Extractor` stage's output: intent classification plus exact reader values.
 *
 * @remarks
 * Recipe-agnostic by design — extraction never reads a `Recipe`, only the
 * text. Unreadable occurrences contribute no value; word forms do. `numbers`, not recipe-named entities; entity assignment is a
 * separate orchestrator step run only after a recipe has matched (see
 * `assignEntities` in `compilers.ts`).
 */
export interface ExtractResult {
	readonly intent: Intent
	readonly numbers: readonly number[]
	readonly occurrences?: readonly ReadNumber[]
}

/**
 * Represents the `Clarifier` stage's output: resolved entities plus any remaining ambiguities.
 *
 * @remarks
 * `repairs` and `defaulted` are what the door accepted and filled.
 */
export interface ClarifyResult {
	readonly entities: readonly Entity[]
	readonly ambiguities: readonly Ambiguity[]
	readonly repairs: readonly AuditFault[]
	readonly defaulted: readonly FieldPath[]
}

/** Represents the `Formatter` stage's output: the refined natural-language prompt. */
export interface FormatResult {
	readonly prompt: string
}

/** Represents the `Generator` stage's output: the built subject/definition pair plus its full field audit. */
export interface GenerateResult {
	readonly subject: Subject
	readonly definition: Definition
	readonly mappings: readonly FieldRecord[]
	readonly confidence: number
}

// === The result

/**
 * Represents the full, replayable outcome of one `interpret()` or `amend()` call.
 *
 * @remarks
 * `subject` / `definition` are absent on an incomplete `NO_RECIPE` /
 * `LOW_CONFIDENCE` result — there is never a fabricated fallback recipe. `subject`
 * is also absent while a required ambiguity is open, because a subject the door refused
 * is no subject. An interpretation is complete when `ambiguities` and `failures` are
 * both empty; no stored flag repeats that fact. `repairs` and `defaulted` are what
 * the door accepted and filled. `recipe` and `version` name the recipe matched, because a
 * `definition`'s id is independent of it. `stages` always holds one record per
 * phase, `[normalize, extract, clarify, format, generate]`,
 * in order. `digest` is `digestValue` over `{text, recipeId,
 * version, subject, definition}` — re-running the same original text
 * against the same recipe version reproduces the same digest (the replay
 * contract).
 * `refusals` is absent when compilation refused nothing, otherwise bounded by
 * `NUMBER_REFUSAL_LIMIT`, with additional occurrences counted in `omitted`.
 * These records do not enter the digest: two results can share a digest while their
 * refusal records differ. Positions address `normalized`, not the original `text`.
 * `numbers` is the {@link NumberScanOptions} this interpretation's text was scanned with, so
 * `amend` replays the same scan. It is absent when no scan tier applied (the turn, the matched
 * recipe, and the orchestrator all omitted `numbers`), and it does not enter the digest either.
 * When `layout` normalization runs, `document` holds the parsed `LayoutDocument` AST and `interrupted`
 * records whether any interrupted stacked block was encountered.
 */
export interface Interpretation {
	readonly refusals?: NumberRefusals
	readonly numbers?: NumberScanOptions
	readonly text: string
	readonly normalized: string
	readonly intent: Intent
	readonly recipe?: string
	readonly version?: number
	readonly entities: readonly Entity[]
	readonly subject?: Subject
	readonly definition?: Definition
	readonly mappings: readonly FieldRecord[]
	readonly ambiguities: readonly Ambiguity[]
	readonly repairs: readonly AuditFault[]
	readonly defaulted: readonly FieldPath[]
	readonly prompt: string
	readonly stages: readonly StageRecord[]
	readonly failures: readonly StageFailure[]
	readonly confidence: number
	readonly digest: string
	readonly document?: LayoutDocument
	readonly interrupted?: boolean
}

// === Continuing and building on an interpretation

/**
 * Represents the options for one `interpret()` call.
 *
 * @remarks
 * `previous` is the turn this one continues: carry-over and open-turn continuation read it alone,
 * in place of the context's history and whatever the `history` option says. `numbers` is the first
 * tier of the scan precedence `turn > recipe > orchestrator > extractor > none`: it scans this
 * turn ahead of the matched recipe's `numbers`, the orchestrator's `numbers`, and the extractor's
 * `numbers`. Omitted through all four tiers, neither attached units nor signed literals are
 * admitted.
 */
export interface InterpretTurnOptions {
	readonly previous?: Interpretation
	readonly numbers?: NumberScanOptions
	readonly layout?: boolean | InterpretLayoutOptions
}

/**
 * Represents one entity an {@link Amendment} supplies, by the name the recipe gives it.
 *
 * @remarks
 * `value` is any JSON value. A name the recipe maps, computes, or defaults lands on its field, and
 * any other name is a field of that name.
 */
export interface EntityInput {
	readonly name: string
	readonly value: unknown
}

/**
 * Represents what to change about an interpretation.
 *
 * @remarks
 * `entities` are added, or replace the entity of that name. `removed` lists the entity names
 * withdrawn.
 */
export interface Amendment {
	readonly entities?: readonly EntityInput[]
	readonly removed?: readonly string[]
}

// === Versioned, content-hashed records

/**
 * Represents a versioned, content-hashed {@link Recipe} as held by a
 * {@link RecipeManagerInterface}.
 *
 * @remarks
 * `version` bumps only when `hash` (derived from `recipe`'s content, not
 * `id`) actually changes — an identical re-add keeps the same version.
 */
export interface RecipeRecord {
	readonly id: string
	readonly recipe: Recipe
	readonly version: number
	readonly hash: string
}

/**
 * Represents a versioned, content-hashed {@link Subject} as held by a
 * {@link SubjectManagerInterface}.
 *
 * @remarks
 * `id` is the manager's own minted identity — never `definition.id` — so
 * successive turns never silently overwrite one shared subject.
 */
export interface SubjectRecord {
	readonly id: string
	readonly subject: Subject
	readonly version: number
	readonly hash: string
}

/** Represents a versioned, content-hashed {@link Definition} as held by a {@link DefinitionManagerInterface}. */
export interface DefinitionRecord {
	readonly id: string
	readonly definition: Definition
	readonly version: number
	readonly hash: string
}

// === Event maps

/**
 * Represents the push observation surface of an {@link InterpretInterface}.
 *
 * @remarks
 * `interpret` fires once per completed `interpret()` or `amend()` call, complete OR
 * incomplete — visibility is the point. `add` fires when a recipe is added,
 * carrying its id, and names the same act as the {@link RecordEventMap} row
 * the call forwards to. `error` fires with the raw thrown value when an
 * injected stage implementation throws. `destroy` fires once on teardown.
 * Listener isolation is the emitter's own — never routed onto this map.
 */
export type InterpretEventMap = {
	/** Fires when an `interpret()` or `amend()` call completes — carries the full result. */
	readonly interpret: readonly [result: Interpretation]
	/** Fires when a recipe is added — carries its id. */
	readonly add: readonly [recipeId: string]
	/** Fires when an injected stage implementation throws — carries the raw thrown value. */
	readonly error: readonly [error: unknown]
	/** Fires when the orchestrator is destroyed. */
	readonly destroy: readonly []
}

/**
 * Represents the push observation surface shared by every record registry — an id-keyed
 * collection, so `add` and `remove` are the events (never ordered-list
 * `append`/`prepend`).
 */
export type RecordEventMap = {
	/** Fires when a record is added — carries its record id. */
	readonly add: readonly [id: string]
	/** Fires when a record is removed — carries its record id. */
	readonly remove: readonly [id: string]
	/** Fires when the registry is destroyed. */
	readonly destroy: readonly []
}

/** Represents the push observation surface of a {@link RecipeManagerInterface}. */
export type RecipeManagerEventMap = RecordEventMap

/** Represents the push observation surface of a {@link SubjectManagerInterface}, whose `add` carries the own-minted record id. */
export type SubjectManagerEventMap = RecordEventMap

/** Represents the push observation surface of a {@link DefinitionManagerInterface}. */
export type DefinitionManagerEventMap = RecordEventMap

/**
 * Represents the push observation surface of an {@link InterpretContextInterface}.
 *
 * @remarks
 * An {@link Interpretation} carries no `id` of its own — `add` carries the
 * entry's `digest` instead, the closest content-derived identity it has.
 */
export type InterpretContextEventMap = {
	/** Fires when a completed interpretation is added to the history — carries its digest. */
	readonly add: readonly [digest: string]
	/** Fires when the history and both registries are cleared. */
	readonly clear: readonly []
	/** Fires when the context is destroyed. */
	readonly destroy: readonly []
}

// === Narrator — the general words, the domain's words, and the account

/** Represents the two wordings of one comparison: the words for holding and for failing. */
export interface ComparisonPhrase {
	readonly holds: string
	readonly fails: string
}

/**
 * Names every sentence frame a {@link Lexicon} holds.
 *
 * @remarks
 * `fact.*`, `fault.*`, `value.*`, `condition.*`, `reason.*`, `rule.*`, `result.*`,
 * `finding.*`, `worksheet.*`, `source.*`, `group.*`, `equation.*`, and `deduction.*` frame the
 * account, `proof.*` a proof's steps, `cause.*` why a run refused, and `refusal.*` a number
 * refusal. `subject.*`, `prompt.*`, and `ambiguity.*` frame the
 * forward direction.
 * `FRAME_SLOTS` lists the slots each frame offers.
 */
export type FrameName =
	| 'fact.equal'
	| 'fact.required'
	| 'fact.compared'
	| 'fact.listed'
	| 'fact.unread'
	| 'fact.stated'
	| 'fact.confidence'
	| 'fact.margin'
	| 'fault.type'
	| 'fault.missing'
	| 'fault.constraint'
	| 'fault.length'
	| 'refusal.unreadable'
	| 'refusal.field'
	| 'cause.run'
	| 'cause.part'
	| 'cause.entry'
	| 'cause.path'
	| 'cause.value'
	| 'cause.depth'
	| 'proof.step'
	| 'value.range'
	| 'value.minimum'
	| 'value.maximum'
	| 'value.quoted'
	| 'value.any'
	| 'condition.when'
	| 'condition.equal'
	| 'condition.compared'
	| 'condition.xor'
	| 'condition.group'
	| 'condition.not'
	| 'reason.rule'
	| 'reason.step'
	| 'reason.more'
	| 'rule.settled'
	| 'rule.because'
	| 'rule.condition'
	| 'result.refused'
	| 'result.partial'
	| 'result.because'
	| 'result.count'
	| 'result.applied'
	| 'result.value'
	| 'result.solution'
	| 'result.derived'
	| 'result.facts'
	| 'result.outcome'
	| 'result.decided'
	| 'result.disposition'
	| 'finding.effect'
	| 'finding.scope'
	| 'worksheet.group'
	| 'worksheet.factor'
	| 'worksheet.applied'
	| 'worksheet.unapplied'
	| 'worksheet.blocked'
	| 'worksheet.empty'
	| 'worksheet.raw'
	| 'worksheet.base'
	| 'worksheet.weight'
	| 'worksheet.bounds'
	| 'worksheet.total'
	| 'worksheet.fallback'
	| 'worksheet.changes'
	| 'worksheet.required'
	| 'worksheet.strict'
	| 'worksheet.precision'
	| 'source.static'
	| 'source.field'
	| 'source.lookup'
	| 'source.range'
	| 'source.entry'
	| 'source.band'
	| 'source.missed'
	| 'source.fallback'
	| 'source.read'
	| 'group.aggregation'
	| 'equation.target'
	| 'equation.form'
	| 'equation.group'
	| 'deduction.rule'
	| 'deduction.confidence'
	| 'workflow.order'
	| 'policy.bail'
	| 'policy.record'
	| 'phase.concurrency'
	| 'task.behavior'
	| 'task.empty'
	| 'task.retries'
	| 'task.timeout'
	| 'task.attempts'
	| 'task.failure'
	| 'status.override'
	| 'durability.missed'
	| 'durability.fault'
	| 'durability.task'
	| 'durability.attempt'
	| 'subject.fields'
	| 'subject.empty'
	| 'prompt.base'
	| 'prompt.entities'
	| 'prompt.defaults'
	| 'prompt.ambiguities'
	| 'ambiguity.entity'
	| 'ambiguity.fault'
	| 'ambiguity.default'
	| 'ambiguity.intent'
	| 'ambiguity.confidence'

/** Names a value a {@link Lexicon} words, as the `preview` of `@orkestrel/contract` names it. */
export type ReceivedKey = 'array' | 'object' | 'instance' | 'function'

/** Names an eligibility a {@link Lexicon} words, mirroring `Eligibility` of `@orkestrel/qualifier`. */
export type EligibilityKey = 'eligible' | 'ineligible' | 'referral'

/**
 * Names an effect a {@link Lexicon} words, mirroring `QualificationEffect` of
 * `@orkestrel/qualifier` and `ProgramEffect` of `@orkestrel/program`.
 */
export type EffectKey = 'restriction' | 'referral' | 'condition' | 'notice' | 'limit'

/** Names a status a {@link Lexicon} words, mirroring `Status` of `@orkestrel/program`. */
export type StatusKey =
	| 'ineligible'
	| 'referral'
	| 'incomplete'
	| 'conditional'
	| 'unrated'
	| 'eligible'

/** Names a disposition a {@link Lexicon} words, mirroring `Disposition` of `@orkestrel/program`. */
export type DispositionKey = 'approved' | 'denied' | 'submitted'

/**
 * Names a lifecycle status a {@link Lexicon} words, mirroring `LifecycleStatus` of
 * `@orkestrel/workflow`.
 */
export type LifecycleKey = 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'stopped'

/**
 * Names where a task's failure arose, as a {@link Lexicon} words it, mirroring `TaskFailureOrigin`
 * of `@orkestrel/workflow`.
 */
export type OriginKey = 'handler' | 'timeout' | 'recovery'

/**
 * Names the durability boundary whose write failed, as a {@link Lexicon} words it, mirroring
 * `WorkflowCheckpoint` of `@orkestrel/workflow`.
 */
export type CheckpointKey = 'initial' | 'attempt' | 'settlement' | 'change' | 'final'

/** Names whether a logical rule expresses a positive requirement or a breach condition. */
export type RuleSense = 'requirement' | 'breach'

/** Names the prose rendering layout for {@link renderProse}. */
export type ProseLayout = 'sentence' | 'paragraph'

/** Names each discourse connective key in {@link Lexicon#prose}. */
export type ProseKey = 'stop' | 'because' | 'also' | 'contrast' | 'lead' | 'pair' | 'last'

/** Names each read-back linking bridge table in {@link Lexicon#links}. */
export type LinkKey = 'copulas' | 'participles' | 'verbs'

/**
 * Names the grammatical number declared for a field label in {@link Glossary#agreements}.
 *
 * @example
 * ```ts
 * import type { AgreementNumber } from '@orkestrel/interpret'
 *
 * const agreement: AgreementNumber = 'plural'
 * ```
 */
export type AgreementNumber = 'singular' | 'plural'

/**
 * Names each inflected auxiliary verb slot offered in {@link Lexicon#agreements}.
 *
 * @example
 * ```ts
 * import type { AgreementKey } from '@orkestrel/interpret'
 *
 * const key: AgreementKey = 'be'
 * ```
 */
export type AgreementKey = 'be' | 'do'

/**
 * Names each count-bearing frame that selects plural-category templates in {@link Lexicon#counts}.
 *
 * @example
 * ```ts
 * import type { CountKey } from '@orkestrel/interpret'
 *
 * const key: CountKey = 'result.count'
 * ```
 */
export type CountKey =
	| 'result.count'
	| 'result.applied'
	| 'result.derived'
	| 'result.facts'
	| 'fact.listed'

/**
 * Names the structural discourse relation between a child line and its parent verdict in {@link renderProse}.
 *
 * @example
 * ```ts
 * import type { ProseRelation } from '@orkestrel/interpret'
 *
 * const relation: ProseRelation = 'support'
 * ```
 */
export type ProseRelation = 'support' | 'contrast' | 'addition'

/**
 * Represents the general words of one language, complete.
 *
 * @remarks
 * `checks` words a check's state, `rules` a rule's, and `verdicts` a definition's. `faults`
 * words what a field that was not read is, and `missing` is the word for a value nobody read.
 * `expected` words the kind of value a fault needed, `received` a value that has no text of
 * its own, `constraints` a bound on a value, and `lengths` a bound on a length. `operations` words
 * an equation's operation over its operands, and `transforms` a factor's. `refusals` words why a
 * number in a text was not taken, `unreadables` why it could not be read exactly, and `causes` why a
 * part of a run refused.
 * `eligibilities`, `effects`, `statuses`, `dispositions`, `lifecycles`, `origins`, and `checkpoints`
 * word what other packages decide; `phrase` reads them. `joins.reasons` stands between reasons,
 * `joins.last` before the last one,
 * `joins.steps` between a factor's steps, and `joins.terms` between a fact's terms and between the
 * parts a refusal stands in. `agreements` supplies singular and plural inflections for optional
 * auxiliary slots, and `counts` supplies plural frame templates keyed by `Intl.LDMLPluralRule`. `frames`
 * are `@orkestrel/template` templates whose slots `FRAME_SLOTS` lists, and `WORD_SLOTS` lists those
 * of `operations`, `transforms`, `constraints`, `lengths`, and `refusals`. `limits.list` is the
 * longest list a fact prints in full, a longer one being counted, and `limits.reasons` the most
 * reasons, rules that apply, or derived facts one sentence gives. A condition prints every member of
 * its list.
 */
export interface Lexicon {
	readonly comparisons: Readonly<Record<Comparison, ComparisonPhrase>>
	readonly checks: Readonly<Record<CheckState, string>>
	readonly rules: Readonly<Record<CheckState, string>>
	readonly breaches: Readonly<Record<CheckState, string>>
	readonly verdicts: Readonly<Record<CheckState, string>>
	readonly aggregations: Readonly<Record<Aggregation, string>>
	readonly faults: Readonly<Record<AuditFault['reason'], string>>
	readonly expected: Readonly<Record<FaultKind, string>>
	readonly received: Readonly<Record<ReceivedKey, string>>
	readonly constraints: Readonly<Record<FaultConstraint, string>>
	readonly lengths: { readonly min: string; readonly max: string }
	readonly operations: Readonly<Record<MathOperation, string>>
	readonly transforms: Readonly<Record<MathOperation, string>>
	readonly refusals: Readonly<Record<NumberRefusalReason, string>>
	readonly neighbors: Readonly<Record<'before' | 'after', string>>
	readonly unreadables: Readonly<Record<NumberUnreadable, string>>
	readonly causes: Readonly<Record<ReasonRefusalCause, string>>
	readonly eligibilities: Readonly<Record<EligibilityKey, string>>
	readonly effects: Readonly<Record<EffectKey, string>>
	readonly statuses: Readonly<Record<StatusKey, string>>
	readonly dispositions: Readonly<Record<DispositionKey, string>>
	readonly lifecycles: Readonly<Record<LifecycleKey, string>>
	readonly origins: Readonly<Record<OriginKey, string>>
	readonly checkpoints: Readonly<Record<CheckpointKey, string>>
	readonly values: { readonly true: string; readonly false: string; readonly null: string }
	readonly joins: Readonly<Record<'reasons' | 'last' | 'steps' | 'terms', string>>
	readonly prose: Readonly<Record<ProseKey, string>>
	readonly agreements: Readonly<Record<AgreementKey, Readonly<Record<AgreementNumber, string>>>>
	readonly counts: Readonly<
		Record<CountKey, Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>>
	>
	readonly links: Readonly<Record<LinkKey, readonly string[]>>
	readonly cues: Readonly<Record<CheckState | DispositionKey, readonly string[]>>
	readonly frames: Readonly<Record<FrameName, string>>
	readonly limits: { readonly list: number; readonly reasons: number }
	readonly missing: string
}

/** Represents an override of any word of a {@link Lexicon}, each on its own. */
export interface LexiconInput {
	readonly comparisons?: Readonly<Partial<Record<Comparison, Readonly<Partial<ComparisonPhrase>>>>>
	readonly checks?: Readonly<Partial<Lexicon['checks']>>
	readonly rules?: Readonly<Partial<Lexicon['rules']>>
	readonly breaches?: Readonly<Partial<Lexicon['breaches']>>
	readonly verdicts?: Readonly<Partial<Lexicon['verdicts']>>
	readonly aggregations?: Readonly<Partial<Lexicon['aggregations']>>
	readonly faults?: Readonly<Partial<Lexicon['faults']>>
	readonly expected?: Readonly<Partial<Lexicon['expected']>>
	readonly received?: Readonly<Partial<Lexicon['received']>>
	readonly constraints?: Readonly<Partial<Lexicon['constraints']>>
	readonly lengths?: Readonly<Partial<Lexicon['lengths']>>
	readonly operations?: Readonly<Partial<Lexicon['operations']>>
	readonly transforms?: Readonly<Partial<Lexicon['transforms']>>
	readonly refusals?: Readonly<Partial<Lexicon['refusals']>>
	readonly neighbors?: Readonly<Partial<Lexicon['neighbors']>>
	readonly unreadables?: Readonly<Partial<Lexicon['unreadables']>>
	readonly causes?: Readonly<Partial<Lexicon['causes']>>
	readonly eligibilities?: Readonly<Partial<Lexicon['eligibilities']>>
	readonly effects?: Readonly<Partial<Lexicon['effects']>>
	readonly statuses?: Readonly<Partial<Lexicon['statuses']>>
	readonly dispositions?: Readonly<Partial<Lexicon['dispositions']>>
	readonly lifecycles?: Readonly<Partial<Lexicon['lifecycles']>>
	readonly origins?: Readonly<Partial<Lexicon['origins']>>
	readonly checkpoints?: Readonly<Partial<Lexicon['checkpoints']>>
	readonly values?: Readonly<Partial<Lexicon['values']>>
	readonly joins?: Readonly<Partial<Lexicon['joins']>>
	readonly prose?: Readonly<Partial<Lexicon['prose']>>
	readonly agreements?: Readonly<
		Partial<Record<AgreementKey, Readonly<Partial<Record<AgreementNumber, string>>>>>
	>
	readonly counts?: Readonly<Partial<Lexicon['counts']>>
	readonly links?: Readonly<Partial<Lexicon['links']>>
	readonly cues?: Readonly<Partial<Lexicon['cues']>>
	readonly frames?: Readonly<Partial<Lexicon['frames']>>
	readonly limits?: Readonly<Partial<Lexicon['limits']>>
	readonly missing?: string
}

/**
 * Represents the domain words a consumer supplies.
 *
 * @remarks
 * `labels` and `units` are keyed by `formatField` of the field's path, and `values` names a
 * definition's value's unit by the definition's id. `formats` holds a unit's
 * `Intl.NumberFormat` options and wins over a shipped format of the same name. `predicates` holds
 * a fact's sentence by its predicate, a template whose slots are `{{1}}`, `{{2}}`, and so on by
 * the term's position, and `{{terms}}`. `scopes` names a scope by its id, where no rating line of
 * that id supplies one. `phrases` and `templates` are the consumer's own tables and lines, under
 * names the lexicon does not own. `shorts`, `leads`, `agreements`, `heads`, `questions`, `guides`,
 * `senses`, and `cues` hold optional domain overrides for short labels, prose leads, field grammatical
 * numbers, sentence-initial head replacements, field questions, slot-free guides, rule senses, and
 * read-back polarity cues.
 */
export interface Glossary {
	readonly labels: Readonly<Record<string, string>>
	readonly shorts?: Readonly<Record<string, string>>
	readonly leads?: Readonly<Record<string, string>>
	readonly agreements?: Readonly<Record<string, AgreementNumber>>
	readonly heads?: Readonly<Record<string, string>>
	readonly questions?: Readonly<Record<string, string>>
	readonly guides?: Readonly<Record<string, string>>
	readonly senses?: Readonly<Record<string, RuleSense>>
	readonly cues?: Readonly<Partial<Record<CheckState, readonly string[]>>>
	readonly units?: Readonly<Record<string, string>>
	readonly values?: Readonly<Record<string, string>>
	readonly formats?: Readonly<Record<string, Intl.NumberFormatOptions>>
	readonly predicates?: Readonly<Record<string, string>>
	readonly scopes?: Readonly<Record<string, string>>
	readonly phrases?: Readonly<Record<string, Readonly<Record<string, string>>>>
	readonly templates?: Readonly<Record<string, string>>
}

/**
 * Represents one domain word a definition needs and the supplied words lack.
 *
 * @remarks
 * A `label` gap and a `unit` gap name a `field`, a `format` gap names a `unit`, and a `name`
 * gap names the `part` and the `id` that stands in for its name. A `predicate` gap's `id` is the
 * predicate.
 */
export interface GlossaryGap {
	readonly word: 'label' | 'unit' | 'format' | 'name' | 'predicate'
	readonly field?: FieldPath
	readonly unit?: string
	readonly part?:
		| 'definition'
		| 'rule'
		| 'group'
		| 'factor'
		| 'equation'
		| 'deduction'
		| 'pass'
		| 'line'
		| 'scope'
		| 'phase'
		| 'task'
	readonly id?: string
}

/** Represents one check that fixes a rule's state, beside what the engine read for it. */
export interface RuleReason {
	readonly check: Check
	readonly result: CheckResult
}

/**
 * Represents one expression settled against the checks its atoms read: its state, the checks
 * that fix it, and the position after its last check.
 */
export interface ExpressionResult {
	readonly state: CheckState
	readonly reasons: readonly RuleReason[]
	readonly end: number
}

/**
 * Represents what one logical account reads: the run's enabled rules and results by id, the
 * rules concluding each key, and the fields left unread.
 */
export interface AccountContext {
	readonly rules: ReadonlyMap<string, Rule>
	readonly results: ReadonlyMap<string, RuleResult>
	readonly concluders: ReadonlyMap<string, readonly Rule[]>
	readonly faults: readonly AuditFault[]
}

/**
 * Represents what one worksheet reads: the definition's groups by id, the fields left unread, why
 * its parts refused, whether the run answered, so that its numbers print, and the unit those numbers
 * are in.
 */
export interface WorksheetContext {
	readonly groups: ReadonlyMap<string, FactorGroup>
	readonly faults: readonly AuditFault[]
	readonly refusals: readonly ReasonRefusal[]
	readonly stated: boolean
	readonly unit: string | undefined
}

/**
 * Represents one part a refusal stands in: what it is, its id, and the name its definition gives it.
 *
 * @remarks
 * `name` is the id where no definition names the part, and `part` is absent where only its id is
 * known.
 */
export interface RefusedPart {
	readonly part?: NonNullable<GlossaryGap['part']>
	readonly id: string
	readonly name: string
}

/** Represents a worded part of an account's line, with the domain words it needed and lacked. */
export interface AccountText {
	readonly text: string
	readonly gaps: readonly GlossaryGap[]
}

/** Names what one {@link AccountLine} is in its account. */
export type AccountRole = 'verdict' | 'reason' | 'condition' | 'step'

/**
 * Names how much of an {@link Account} renders.
 *
 * @remarks
 * `line` — the verdict alone. `reasons` — the deciding lines too. `full` — every line.
 */
export type AccountDetail = 'line' | 'reasons' | 'full'

/**
 * Represents the data one {@link AccountLine} was written from.
 *
 * @remarks
 * `rule` is present exactly when the line states a rule's state or names a rule. Each string but
 * `status` is an id: of a rule, a group, a factor, an equation, a deduction, a fact, a finding, a
 * scope, a rating line, a pass, a workflow's phase, or a phase's task. `status` is the lifecycle
 * status a workflow, phase, or task line states, `attempts` the launches a task used, `failure` why
 * the task failed, and `durability` the run's write that failed.
 */
export interface AccountSource {
	readonly rule?: string
	readonly group?: string
	readonly factor?: string
	readonly equation?: string
	readonly deduction?: string
	readonly fact?: string
	readonly finding?: string
	readonly scope?: string
	readonly line?: string
	readonly pass?: string
	readonly phase?: string
	readonly task?: string
	readonly check?: Check
	readonly result?: CheckResult
	readonly fault?: AuditFault
	readonly refusal?: ReasonRefusal
	readonly status?: string
	readonly attempts?: number
	readonly failure?: FamilyTaskFailure
	readonly durability?: FamilyWorkflowFault
}

/**
 * Represents one written line of an {@link Account}, with the evidence behind it.
 *
 * @remarks
 * `text` states the outcome alone, and `summary` adds its reasons; `summary` is `text` when the
 * line has none. `decisive` is true when the line decides the line it stands under, or the
 * account's verdict at the top level. `gaps` lists the domain words the two needed and lacked.
 * `text` and `summary` are one line each. `source` and `gaps` are copies of the evidence.
 */
export interface AccountLine {
	readonly role: AccountRole
	readonly state?: CheckState
	readonly decisive: boolean
	readonly text: string
	readonly summary: string
	readonly source: AccountSource
	readonly gaps: readonly GlossaryGap[]
	readonly lines: readonly AccountLine[]
}

/** Represents the parts `buildAccountLine` builds an {@link AccountLine} from. */
export interface AccountLineInput {
	readonly role: AccountRole
	readonly state?: CheckState
	readonly decisive?: boolean
	readonly text: string
	readonly summary?: string
	readonly source?: AccountSource
	readonly gaps?: readonly GlossaryGap[]
	readonly lines?: readonly AccountLine[]
}

/** Represents a worded account of a definition, or of one of its results; a guide carries no `success`. */
export interface Account {
	readonly id: string
	readonly name: string
	readonly success?: boolean
	readonly lines: readonly AccountLine[]
}

/** Represents the options for `renderAccount`; `detail` defaults to `'reasons'`. */
export interface AccountOptions {
	readonly detail?: AccountDetail
}

/**
 * Represents the options for `renderProse`; `detail` defaults to `'reasons'`, `layout` defaults to
 * `'paragraph'`, `aggregated` defaults to `false`, and `shortened` defaults to `false`.
 */
export interface ProseOptions {
	readonly detail?: AccountDetail
	readonly layout?: ProseLayout
	readonly aggregated?: boolean
	readonly shortened?: boolean
}

/**
 * Represents a pure formatting function for one unit's numbers.
 *
 * @remarks
 * A `Narrator` calls this only for a number. When the function throws, or returns anything but
 * one line of text, the unit's format applies instead, and then the plain number.
 */
export type NarratorFormatter = (value: number) => string

/**
 * Names a shipped discourse register that a `Narrator` merges beneath any caller override.
 *
 * @remarks
 * `standard` matches `DEFAULT_LEXICON` with no frame rotation. `plain`, `concise`, and `clause`
 * select shipped lexicon overrides and deterministic frame-variant pools.
 *
 * @example
 * ```ts
 * import type { NarratorRegister } from '@orkestrel/interpret'
 *
 * const register: NarratorRegister = 'plain'
 * ```
 */
export type NarratorRegister = 'standard' | 'plain' | 'concise' | 'clause'

/**
 * Maps each overridden {@link FrameName} to a non-empty pool of frame templates rotated
 * deterministically by structural clause ordinal (`ordinal % pool.length`).
 *
 * @example
 * ```ts
 * import type { FramePool } from '@orkestrel/interpret'
 *
 * const pool: FramePool = {
 * 	'fact.equal': ['{{label}} is {{actual}}', '{{label}} equals {{actual}}'],
 * }
 * ```
 */
export type FramePool = Readonly<Partial<Record<FrameName, readonly string[]>>>

/**
 * Represents the options for `createNarrator` and the `Narrator` constructor.
 *
 * @remarks
 * `register` selects a shipped discourse register (`'standard'`, `'plain'`, `'concise'`, or
 * `'clause'`). Default: `'standard'`. `variants` supplies per-frame template pools rotated
 * deterministically by structural clause ordinal (`ordinal % pool.length`). Frame lookup follows
 * the explicit precedence `glossary.templates` > explicit `variants` > explicit `lexicon.frames`
 * > register `variants` > register `lexicon` > `DEFAULT_LEXICON`. `lexicon` overrides the shipped
 * general words one by one. `glossary` supplies the domain's words. `formatters` maps a unit to a
 * function that wins over the unit's format. `locale` carries number grouping and list joining.
 * Default: `'en-US'`. `minimal` selects minimal-cardinality deciding witnesses in settled expressions.
 * Default: `false`.
 */
export interface NarratorOptions {
	readonly lexicon?: LexiconInput
	readonly glossary?: Glossary
	readonly formatters?: Readonly<Record<string, NarratorFormatter>>
	readonly locale?: string
	readonly register?: NarratorRegister
	readonly variants?: FramePool
	readonly minimal?: boolean
}

/** Names the verdict polarity outcome of a read-back verification check. */
export type ReadbackPolarity = 'matched' | 'inverted' | 'missing' | 'ambiguous'

/**
 * Represents one field whose narrated value disagrees with its expected value, naming the sibling
 * field when two values trade places.
 */
export interface ReadbackSwap {
	readonly field: FieldPath
	readonly expected: number | string | boolean
	readonly actual: number | string | boolean
	readonly peer?: FieldPath
}

/**
 * Configures `NarratorInterface.verify`.
 *
 * @remarks
 * `subject` supplies additional known field values for swap detection and number grounding.
 * `labels` controls label verification: if `true`, every decisive field's glossary label must
 * appear; if `false`, skips label checks. Default: `true`.
 * `strict` enables causal-direction checking so reversed causal direction fails verification.
 * Default: `false`.
 * `detail` selects how much of the account must appear in the text: when `'full'`, every
 * account line is required, including non-decisive fields, rule states, and the applied-rule count.
 */
export interface NarratorVerifyOptions {
	readonly subject?: Subject
	readonly labels?: boolean
	readonly strict?: boolean
	readonly detail?: AccountDetail
}

/**
 * Configures `scanAccountNarration`.
 *
 * @remarks
 * `lexicon`, `glossary`, `formatters`, `locale`, `register`, `variants`, and `minimal` configure
 * the narrator wording used during verification. `subject` supplies additional known field values
 * for swap detection and number grounding. `labels` controls label verification: if `true`, every
 * decisive field's glossary label must appear; if `false`, skips label checks. Default: `true`.
 * `strict` enables causal-direction checking so reversed causal direction fails verification.
 * Default: `false`.
 * `detail` selects how much of the account must appear in the text: when `'full'`, every
 * account line is required, including non-decisive fields, rule states, and the applied-rule count.
 */
export interface ReadbackOptions extends NarratorVerifyOptions {
	readonly lexicon?: LexiconInput
	readonly glossary?: Glossary
	readonly formatters?: NarratorOptions['formatters']
	readonly locale?: string
	readonly register?: NarratorRegister
	readonly variants?: FramePool
	readonly minimal?: boolean
}

/** Names the structural container kind of a normalized read-back scope. */
export type ReadbackBracket = 'sentence' | 'clause' | 'aside' | 'heading'

/** Names the syntactic discourse role of a read-back scope relative to its parent. */
export type ReadbackRole = 'nucleus' | 'premise' | 'condition'

/** Represents one balanced syntactic scope node inside normalized read-back text. */
export interface ReadbackScope extends TextSpan {
	readonly bracket: ReadbackBracket
	readonly role?: ReadbackRole
	readonly scopes: readonly ReadbackScope[]
}

/** Represents one identifiable phrase entry (account name, part, field label, or short label) matched during read-back. */
export interface ReadbackPhrase {
	readonly text: string
	readonly field?: FieldPath
	readonly id?: string
}

/** Represents one longest-matched phrase occurrence in normalized read-back text. */
export interface ReadbackMention extends TextSpan {
	readonly phrase: ReadbackPhrase
}

/** Represents one structured truth proposition derived from an `Account` line's source. */
export interface AccountClaim {
	readonly field?: FieldPath
	readonly rule?: string
	readonly comparison?: Comparison
	readonly actual?: unknown
	readonly expected?: unknown
	readonly state?: CheckState
	readonly decisive: boolean
}

/** Represents one parsed numeric literal and whether it carried a percent sign. */
export interface ReadbackLiteral {
	readonly value: number
	readonly percent: boolean
}

/** Represents one field observation collected from an account, result, or subject for read-back. */
export interface ReadbackObservation {
	readonly field: FieldPath
	readonly expected?: number | string | boolean
	readonly required: {
		readonly value: boolean
		readonly label: boolean
	}
}

/** Represents one aggregated field record checked for swaps, missing values, and lost labels. */
export interface ReadbackField {
	readonly field: FieldPath
	readonly key: string
	readonly label: string
	readonly expected?: number | string | boolean
	readonly values: ReadonlyArray<number | string | boolean>
	readonly texts: readonly string[]
	readonly numbers: readonly number[]
	readonly required: {
		readonly value: boolean
		readonly label: boolean
	}
}

/** Represents one resolved anchor-to-number binding inside a read-back clause. */
export interface ReadbackAnchorClaim<TAnchor extends TextSpan = TextSpan> {
	readonly anchor: TAnchor
	readonly number: ReadNumber
}

/** Represents one anchor and its ordered candidate numbers inside a read-back clause. */
export interface ReadbackAnchorLink<TAnchor extends TextSpan = TextSpan> {
	readonly index: number
	readonly anchor: TAnchor
	readonly candidates: ReadonlyArray<{
		readonly index: number
		readonly number: ReadNumber
		readonly gap: number
	}>
}

/**
 * Represents the outcome of verifying a natural-language explanation against a definition and
 * its result.
 *
 * @remarks
 * `passed` is `true` when `polarity` is `'matched'`, `values.missing`, `values.swaps`, and
 * `values.unexpected` are empty, `labels` is empty, and `comparisons` is empty.
 * `values` holds missing decisive fields (and omitted rule ids under `detail: 'full'`), swapped
 * field values, and unexpected finite numbers.
 * `labels` lists decisive fields (or all fields under `detail: 'full'`) whose glossary label
 * tokens are absent, and `comparisons` lists fields whose comparator orientation contradicted the
 * definition.
 */
export interface ReadbackResult {
	readonly passed: boolean
	readonly polarity: ReadbackPolarity
	readonly values: {
		readonly missing: readonly FieldPath[]
		readonly swaps: readonly ReadbackSwap[]
		readonly unexpected: readonly number[]
	}
	readonly labels: readonly FieldPath[]
	readonly comparisons: readonly FieldPath[]
}

// === The family's definitions and results, as an account reads them

// A number is `null` in a result's JSON projection where it is not finite.

/**
 * Represents one slot of a message: the field its token names and the value read there, mirroring
 * `MessageSlot` of `@orkestrel/qualifier`.
 *
 * @remarks
 * `actual` is absent for a value nobody gave, and for one with no JSON form in a JSON projection.
 */
export interface FamilySlot {
	readonly field: FieldPath
	readonly actual?: unknown
}

/**
 * Represents a finding of `@orkestrel/qualifier` or a determination of `@orkestrel/program`, as an
 * account reads it.
 *
 * @remarks
 * `message` is the authored text split at its slots. `checks` is empty for a rule that never ran.
 */
export interface FamilyFinding {
	readonly id: string
	readonly effect: string
	readonly state: CheckState
	readonly pass?: string
	readonly rule?: string
	readonly scope?: string
	readonly message?: ReadonlyArray<string | FamilySlot>
	readonly checks: readonly CheckResult[]
}

/** Represents what one rule of a qualification's pass means, as an account reads it. */
export interface FamilyRuling {
	readonly id: string
	readonly pass: string
	readonly rule: string
	readonly effect: string
	readonly scope?: string
	readonly message?: string
}

/** Represents a qualification definition, as an account reads it. */
export interface FamilyQualification {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly passes: readonly Definition[]
	readonly rulings?: readonly FamilyRuling[]
}

/** Represents one number a qualification derived in a pass, as an account reads it. */
export interface FamilyDerivation {
	readonly id: string
	readonly value: number | null
	readonly success: boolean
	readonly refusals: readonly ReasonRefusal[]
	readonly faults: readonly AuditFault[]
}

/**
 * Represents a qualification's result, as an account reads it.
 *
 * @remarks
 * A pass's refusal opens its `path` with the pass's id.
 */
export interface FamilyQualificationResult {
	readonly id: string
	readonly name: string
	readonly eligibility: string
	readonly scopes: Readonly<Record<string, string>>
	readonly findings: readonly FamilyFinding[]
	readonly derivations: readonly FamilyDerivation[]
	readonly success: boolean
	readonly refusals: readonly ReasonRefusal[]
	readonly faults: readonly AuditFault[]
}

/** Represents one line of a rating definition, as an account reads it. */
export interface FamilyLine {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly rate: QuantitativeDefinition
}

/** Represents a rating definition, as an account reads it. */
export interface FamilyRating {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly lines: readonly FamilyLine[]
}

/**
 * Represents one factor of a rating's worksheet, as an account reads it.
 *
 * @remarks
 * `checks` is empty for a factor that never ran, and one that declares none.
 */
export interface FamilyWorksheetFactor {
	readonly id: string
	readonly applied: boolean
	readonly value?: number | null
	readonly raw?: number | null
	readonly actual?: unknown
	readonly fallback: boolean
	readonly checks: readonly CheckResult[]
}

/**
 * Represents one group of a rating's worksheet, as an account reads it.
 *
 * @remarks
 * `value` is absent for a disabled group, and for one that never ran.
 */
export interface FamilyWorksheetGroup {
	readonly id: string
	readonly applied: boolean
	readonly value?: number | null
	readonly factors: readonly FamilyWorksheetFactor[]
}

/** Represents the worksheet of one rating line, as an account reads it. */
export interface FamilyWorksheet {
	readonly value: number | null
	readonly groups: readonly FamilyWorksheetGroup[]
	readonly success: boolean
	readonly refusals: readonly ReasonRefusal[]
	readonly faults: readonly AuditFault[]
}

/** Represents one line of a rating's result, as an account reads it. */
export interface FamilyLineResult {
	readonly id: string
	readonly name: string
	readonly amount?: number | null
	readonly worksheet: FamilyWorksheet
}

/**
 * Represents a rating's result, as an account reads it.
 *
 * @remarks
 * A line's refusal opens its `path` with the line's id, and the total's has no `path`.
 */
export interface FamilyRatingResult {
	readonly lines: readonly FamilyLineResult[]
	readonly total?: number | null
	readonly success: boolean
	readonly refusals: readonly ReasonRefusal[]
	readonly faults: readonly AuditFault[]
}

/** Represents one notice a program gives, as an account reads it. */
export interface FamilyNotice {
	readonly id: string
	readonly message: string
	readonly scope?: string
}

/** Represents a program definition, as an account reads it. */
export interface FamilyProgram {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly qualification: FamilyQualification
	readonly rating?: FamilyRating
	readonly notices?: readonly FamilyNotice[]
	readonly authority?: LogicalDefinition
}

/**
 * Represents a program's result, as an account reads it.
 *
 * @remarks
 * A refusal opens its `path` with the part it stands in: `qualification`, `rating`, or `authority`.
 */
export interface FamilyProgramResult {
	readonly id: string
	readonly name: string
	readonly eligibility: string
	readonly status: string
	readonly disposition?: string
	readonly qualification: FamilyQualificationResult
	readonly rating?: FamilyRatingResult
	readonly determinations: readonly FamilyFinding[]
	readonly success: boolean
	readonly refusals: readonly ReasonRefusal[]
	readonly faults: readonly AuditFault[]
}

/**
 * Represents one task of a workflow's phase, as an account reads it, mirroring `TaskDefinition` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * `behavior` is absent for a task that runs nothing, `retries` counts the attempts allowed after the
 * first, and `timeout` is each attempt's deadline in milliseconds.
 */
export interface FamilyTask {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly behavior?: string
	readonly retries?: number
	readonly timeout?: number
}

/**
 * Represents one phase of a workflow, as an account reads it, mirroring `PhaseDefinition` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * Its tasks run at the same time, at most `concurrency` at once, and `bail` replaces the workflow's
 * for this phase.
 */
export interface FamilyPhase {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly tasks: readonly FamilyTask[]
	readonly concurrency?: number
	readonly bail?: boolean
}

/**
 * Represents a workflow definition, as an account reads it, mirroring `WorkflowDefinition` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * Its phases run in order. `bail` is true where a run stops at the first failed task, and false or
 * absent where it records the failure and goes on.
 */
export interface FamilyWorkflow {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly phases: readonly FamilyPhase[]
	readonly bail?: boolean
}

/**
 * Represents why a task failed, as an account reads it, mirroring `TaskFailure` of
 * `@orkestrel/workflow`.
 */
export interface FamilyTaskFailure {
	readonly origin: string
	readonly message: string
}

/**
 * Represents a task's recorded outcome, as an account reads it, mirroring `TaskResult` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * `result` is present for a completed task and a failed one.
 */
export interface FamilyTaskResult {
	readonly result?: Result<unknown, FamilyTaskFailure>
}

/**
 * Represents one task's state after a run, as an account reads it, mirroring `TaskSnapshot` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * `attempts` counts the launches the task used, and `retries` the attempts it was allowed after the
 * first.
 */
export interface FamilyTaskSnapshot {
	readonly id: string
	readonly name: string
	readonly status: string
	readonly attempts: number
	readonly retries?: number
	readonly result?: FamilyTaskResult
}

/**
 * Represents one phase's state after a run, as an account reads it, mirroring `PhaseSnapshot` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * `status` is derived from the tasks unless `override` holds a status set on the phase itself, and
 * `bail` is the policy the phase ran under.
 */
export interface FamilyPhaseSnapshot {
	readonly id: string
	readonly name: string
	readonly status: string
	readonly override?: string
	readonly bail: boolean
	readonly tasks: readonly FamilyTaskSnapshot[]
}

/**
 * Represents a workflow's state after a run, as an account reads it, mirroring `WorkflowSnapshot` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * `override` holds a status set on the workflow itself rather than derived from its phases.
 */
export interface FamilyWorkflowSnapshot {
	readonly override?: string
	readonly phases: readonly FamilyPhaseSnapshot[]
}

/**
 * Represents the first write a durable run failed, as an account reads it, mirroring
 * `WorkflowFault` of `@orkestrel/workflow`.
 *
 * @remarks
 * `task` is a task id without its phase's id, so two phases can hold the same task id. `attempt` is
 * present for the write of an attempt's start.
 */
export interface FamilyWorkflowFault {
	readonly checkpoint: string
	readonly message: string
	readonly task?: string
	readonly attempt?: number
}

/**
 * Represents the result of one workflow run, as an account reads it, mirroring `WorkflowResult` of
 * `@orkestrel/workflow`.
 *
 * @remarks
 * `workflow.snapshot()` is read once, for each phase's and task's state. `durable` and `fault` are
 * absent for a run without storage. `durable` is false where the final entry or snapshot did not
 * reach storage or the stored job was not removed, and `fault` names the first write that failed,
 * so a result can carry `durable: false` with a `final` fault.
 */
export interface FamilyWorkflowResult {
	readonly workflow: { snapshot(): FamilyWorkflowSnapshot }
	readonly status: string
	readonly durable?: boolean
	readonly fault?: FamilyWorkflowFault
}

/** Represents any family definition an account is written for. */
export type FamilyDefinition = FamilyQualification | FamilyRating | FamilyProgram | FamilyWorkflow

/** Represents any family result an account is written from. */
export type FamilyResult =
	| FamilyQualificationResult
	| FamilyRatingResult
	| FamilyProgramResult
	| FamilyWorkflowResult

/** Represents any definition a guide is written for. */
export type AccountDefinition = Definition | FamilyDefinition

/**
 * Represents the options for the `FamilyNarrator` constructor.
 *
 * @remarks
 * `lexicon`, `glossary`, and `locale` are those the narrator was built over, and `units` names
 * every unit that has a format or a formatter. Defaults: `DEFAULT_LEXICON`, a glossary with no
 * word, `'en-US'`, and the units of `DEFAULT_FORMATS`.
 */
export interface FamilyNarratorOptions {
	readonly lexicon?: Lexicon
	readonly glossary?: Glossary
	readonly locale?: string
	readonly units?: ReadonlySet<string>
}

// === Options records

/**
 * Represents the options for `createNormalizer` and the `Normalizer` constructor.
 *
 * @remarks
 * The maps apply in order — contractions → abbreviations → corrections —
 * before whitespace collapse. When `defaults` is not `false`, `contractions` merges over
 * `DEFAULT_CONTRACTIONS`; `abbreviations` and `corrections` carry no built-in
 * vocabulary, because an abbreviation or a misspelling set is domain worldview
 * rather than mechanism.
 */
export interface NormalizerOptions {
	readonly contractions?: Readonly<Record<string, string>>
	readonly abbreviations?: Readonly<Record<string, string>>
	readonly corrections?: Readonly<Record<string, string>>
	readonly defaults?: boolean
	readonly layout?: boolean | InterpretLayoutOptions
}

/**
 * Represents the options for `createExtractor` and the `Extractor` constructor.
 *
 * @remarks
 * `actions` and `domains` extend shipped defaults (`DEFAULT_ACTIONS`) when `defaults` is not
 * `false`. Passing `defaults: false` disables built-in action verbs. The confidence floor gate is
 * the orchestrator's `matchRecipe` step, never the classifier itself. `numbers` is the fourth tier
 * of the scan precedence `turn > recipe > orchestrator > extractor > none`: the stage scans
 * `extract` text with these {@link NumberScanOptions}. A supplied `Extractor({ numbers })`
 * supplies this tier whenever the turn, the recipe, and the orchestrator omit `numbers`, while
 * `Interpret` rescans whenever a higher tier overrides the extractor's occurrences. Omitted
 * through all four tiers, neither attached units nor signed literals are admitted.
 */
export interface ExtractorOptions {
	readonly actions?: Readonly<Record<string, string>>
	readonly domains?: Readonly<Record<string, readonly string[]>>
	readonly defaults?: boolean
	readonly numbers?: NumberScanOptions
}

/**
 * Represents the options for `createClarifier` and the `Clarifier` constructor.
 *
 * @remarks
 * `floor` is the confidence axis honored when raising ambiguities — the
 * configured value, never a hardcoded constant. `narrator` supplies the
 * wording seam: every {@link Ambiguity} question renders through
 * `narrator.line('ambiguity.entity', …)`, so a caller rewords the question by
 * overriding that frame in a {@link LexiconInput}. A fresh `Narrator` over
 * `DEFAULT_LEXICON` is constructed when omitted.
 */
export interface ClarifierOptions {
	readonly floor?: number
	readonly narrator?: NarratorInterface
}

/**
 * Represents the options for `createFormatter` and the `Formatter` constructor.
 *
 * @remarks
 * `verbs` maps an `Intent.action` to its display verb, merging over `DEFAULT_VERBS` when
 * `defaults` is not `false`. `narrator` supplies the rest of the wording seam: every prompt
 * clause renders through `narrator.line('prompt.…', …)`, so a caller rewords the clause assembly
 * by overriding those frames in a {@link LexiconInput}. A fresh `Narrator` over
 * `DEFAULT_LEXICON` is constructed when omitted. `limit` optionally caps the count of clarification
 * questions rendered into `prompt` without removing entries from `Interpretation.ambiguities`.
 */
export interface FormatterOptions {
	readonly verbs?: Readonly<Record<string, string>>
	readonly narrator?: NarratorInterface
	readonly defaults?: boolean
	readonly limit?: number
}

/** Describes a serializable snapshot of a {@link RecordManagerInterface}. */
export interface RecordSnapshot<TRecord extends RecordStamp = RecordStamp> {
	readonly entity: string
	readonly records: readonly TRecord[]
}

/** Represents the options for `createRecipeManager` and the `RecipeManager` constructor — the initial seed collection or snapshot. */
export interface RecipeManagerOptions {
	readonly recipes?: readonly Recipe[]
	readonly snapshot?: RecordSnapshot<RecipeRecord>
	readonly on?: EmitterHooks<RecipeManagerEventMap>
	readonly error?: EmitterErrorHandler
}

/** Represents the options for `createSubjectManager` and the `SubjectManager` constructor — the initial seed collection or snapshot. */
export interface SubjectManagerOptions {
	readonly subjects?: readonly Subject[]
	readonly snapshot?: RecordSnapshot<SubjectRecord>
	readonly on?: EmitterHooks<SubjectManagerEventMap>
	readonly error?: EmitterErrorHandler
}

/** Represents the options for `createDefinitionManager` and the `DefinitionManager` constructor — the initial seed collection or snapshot. */
export interface DefinitionManagerOptions {
	readonly definitions?: readonly Definition[]
	readonly snapshot?: RecordSnapshot<DefinitionRecord>
	readonly on?: EmitterHooks<DefinitionManagerEventMap>
	readonly error?: EmitterErrorHandler
}

/**
 * Represents the identity, version, and content hash a {@link RecordManagerInterface}
 * derives for one record before its concrete shape is built.
 *
 * @remarks
 * `hash` is derived from the held value's content alone (id-independent), and
 * `version` bumps only when that hash changes at a reused id — so an
 * identical re-add keeps its version. Every record type in this module
 * (`RecipeRecord` / `SubjectRecord` / `DefinitionRecord`) carries `id`,
 * `version`, and `hash` plus its own value field.
 */
export interface RecordStamp {
	readonly id: string
	readonly version: number
	readonly hash: string
}

/**
 * Builds one concrete record from the {@link RecordStamp} its registry derived
 * and the value that record holds.
 *
 * @remarks
 * The one place a concrete manager decides its record's own value field, so
 * `RecipeManager` names it `recipe`, `SubjectManager` names it `subject`,
 * and `DefinitionManager` names it `definition` while every registry shares
 * one engine.
 */
export type RecordFunction<TValue, TRecord extends RecordStamp> = (
	stamp: RecordStamp,
	value: TValue,
) => TRecord

/**
 * Represents the options for the `RecordManager` constructor.
 *
 * @remarks
 * `entity` names what the registry holds, and is the only wording the engine
 * emits: a call after `destroy()` throws
 * `InterpretError('DESTROYED', '{entity} manager has been destroyed')`.
 */
export interface RecordManagerOptions<TRecord extends RecordStamp = RecordStamp> {
	readonly entity: string
	readonly snapshot?: RecordSnapshot<TRecord>
	readonly on?: EmitterHooks<RecordEventMap>
	readonly error?: EmitterErrorHandler
}

/**
 * Represents the shared registry engine every record manager composes — the `Map`, the
 * content-hash and version rule, the batch `remove` overloads, and teardown.
 *
 * @remarks
 * Generic over the value it holds and the record it mints, so one
 * implementation serves `RecipeManagerInterface`,
 * `SubjectManagerInterface`, and `DefinitionManagerInterface`. Each concrete
 * manager keeps its own accessor noun pair, its own id source, and its own
 * {@link RecordFunction}; everything else lives here. `remove`'s batch form is
 * all-or-nothing: any missing id in the list leaves the collection untouched
 * and returns `false`. `destroy()` is idempotent and tears the emitter down
 * last; every method afterwards throws `InterpretError('DESTROYED', …)`.
 */
export interface RecordManagerInterface<TValue, TRecord extends RecordStamp> {
	readonly emitter: EmitterInterface<RecordEventMap>
	readonly count: number
	/**
	 * Reports whether a record with the given id is held.
	 *
	 * @param id - The record id to look for
	 * @returns True if a record with that id is held; false otherwise
	 */
	has(id: string): boolean
	/**
	 * Looks up one held record by id — the singular accessor.
	 *
	 * @param id - The record id to look up
	 * @returns A copy of the held record, or `undefined` when none carries that id
	 */
	record(id: string): TRecord | undefined
	/**
	 * Lists every held record — the plural accessor.
	 *
	 * @returns A copy of every held record, in insertion order
	 */
	records(): readonly TRecord[]
	/**
	 * Returns every held record matching the given content hash.
	 *
	 * @param hash - The content hash to match
	 * @returns A copy of every held record carrying `hash`, in insertion order
	 */
	locate(hash: string): readonly TRecord[]
	/**
	 * Returns a serializable snapshot of the held records and entity label.
	 *
	 * @returns A fresh {@link RecordSnapshot}
	 */
	snapshot(): RecordSnapshot<TRecord>
	/**
	 * Stamps a value with its id, version, and content hash, builds the record, holds it, and
	 * emits `add`.
	 *
	 * @param id - The record id to hold the value under
	 * @param value - The value the record holds
	 * @param build - The function building the concrete record from its stamp and its value
	 * @returns A copy of the stamped record the registry holds
	 */
	add(id: string, value: TValue, build: RecordFunction<TValue, TRecord>): TRecord
	/**
	 * Removes the listed records by id, one record by id, or every record, and emits `remove`
	 * per removed id.
	 *
	 * @param ids - The record ids to remove, all-or-nothing; omit the argument to remove every record
	 * @returns True if every listed id was held; false otherwise
	 */
	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	/**
	 * Tears the record registry down idempotently — clears the collection, emits
	 * `destroy`, then destroys the emitter last.
	 */
	destroy(): void
}

/**
 * Represents the per-call options for the record a manager's `add` mints.
 *
 * @remarks
 * `id` overrides the minted record id. `RecipeManagerInterface#add` /
 * `DefinitionManagerInterface#add` default to the added value's own `id`
 * field when omitted; `SubjectManagerInterface#add` mints a fresh id when
 * omitted, because a `Subject` carries no `id` field of its own.
 */
export interface RecordOptions {
	readonly id?: string
}

/** Describes one serialized entry inside an {@link InterpretLedgerSnapshot}. */
export interface InterpretLedgerEntry {
	readonly sequence: number
	readonly key: string
	readonly field?: string
	readonly entity?: Entity
	readonly contested?: readonly string[]
}

/** Describes a serializable snapshot of an {@link InterpretLedgerInterface}. */
export interface InterpretLedgerSnapshot {
	readonly sequence: number
	readonly entries: readonly InterpretLedgerEntry[]
}

/** Represents the options for `createInterpretLedger` and the `InterpretLedger` constructor. */
export interface InterpretLedgerOptions {
	readonly snapshot?: InterpretLedgerSnapshot
}

/** Defines the per-`(domain, recipe)` carry-over ledger for an {@link InterpretContextInterface}. */
export interface InterpretLedgerInterface {
	readonly count: number
	/**
	 * Records one completed turn into the keyed `(domain, recipe)` ledger bucket with AGM contraction over contested fields.
	 *
	 * @param result - The completed interpretation to index
	 */
	record(result: Interpretation): void
	/**
	 * Selects carried entities applicable to `recipe` in deterministic mapping-first order.
	 *
	 * @param recipe - The target recipe governing domain, id, and mapping rules
	 * @returns Newly built carried entities, with a structured clone of each value and a copied field path where no mapping names the entity, ready for `Clarifier` settlement
	 */
	select(recipe: Recipe): readonly Entity[]
	/**
	 * Returns a serializable snapshot of the ledger state.
	 *
	 * @returns A fresh {@link InterpretLedgerSnapshot}
	 */
	snapshot(): InterpretLedgerSnapshot
	/** Clears all accumulated keyed state across every domain and recipe bucket. */
	clear(): void
}

/** Describes a serializable snapshot of an {@link InterpretContextInterface}. */
export interface InterpretContextSnapshot {
	readonly session?: string
	readonly history: number
	readonly previous: readonly Interpretation[]
	readonly subjects: RecordSnapshot<SubjectRecord>
	readonly definitions: RecordSnapshot<DefinitionRecord>
	readonly ledger: InterpretLedgerSnapshot
}

/** Represents the options for `createInterpretContext` and the `InterpretContext` constructor. */
export interface InterpretContextOptions {
	readonly session?: string
	/** Caps retained turns; defaults to `snapshot.history` or 0, disabling carry from the history. */
	readonly history?: number
	readonly snapshot?: InterpretContextSnapshot
	readonly on?: EmitterHooks<InterpretContextEventMap>
	readonly error?: EmitterErrorHandler
}

/**
 * Represents the options for `createInterpret` and the `Interpret` constructor.
 *
 * @remarks
 * `recipes` seeds the registry. `context` supplies a shared
 * {@link InterpretContextInterface} (a fresh one is constructed when
 * omitted); a supplied context stays the caller's to tear down, and
 * `destroy()` leaves it alive for the other orchestrators sharing it. Each
 * stage slot is bring-your-own — a supplied implementation is
 * used as-is, else the built-in stage is constructed with its own defaults,
 * so a caller who wants a configured stage constructs that stage and supplies
 * the instance. There are no per-stage option keys here: `floor` is the one
 * value threaded into a built-in stage, reaching the `Clarifier`.
 * `floor` sets the intent confidence floor (default `DEFAULT_INTERPRET_FLOOR`).
 * `history` caps an internally constructed context's `previous()` ring buffer (default 0,
 * no carry from it). Configure a supplied context's history on that context. `narrator` groups the
 * wording settings the orchestrator builds its own {@link NarratorInterface}
 * from, keeping them clear of the `formatter` stage slot beside them. `on` —
 * initial event listeners. `error` — the emitter's listener-error handler. `numbers` is the
 * {@link NumberScanOptions} the orchestrator scans with when neither the turn nor the matched
 * recipe sets `numbers`. It is the third tier of the scan precedence
 * `turn > recipe > orchestrator > extractor > none`. A supplied `Extractor({ numbers })` supplies
 * the fourth tier whenever the turn, the recipe, and the orchestrator omit `numbers`, while
 * `Interpret` rescans whenever a higher tier overrides the extractor's occurrences. Omitted
 * through all four tiers, neither attached units nor signed literals are admitted.
 */
export interface InterpretOptions {
	readonly recipes?: readonly Recipe[]
	readonly context?: InterpretContextInterface
	readonly normalizer?: NormalizerInterface
	readonly extractor?: ExtractorInterface
	readonly clarifier?: ClarifierInterface
	readonly formatter?: FormatterInterface
	readonly generator?: GeneratorInterface
	readonly floor?: number
	readonly history?: number
	readonly numbers?: NumberScanOptions
	readonly narrator?: NarratorOptions
	readonly on?: EmitterHooks<InterpretEventMap>
	readonly error?: EmitterErrorHandler
	readonly layout?: boolean | InterpretLayoutOptions
}

// === Class interfaces — an exact bijection with the implementing class

/** Represents the `Normalizer` stage contract: raw text in, cleaned text + applied changes out. */
export interface NormalizerInterface {
	/**
	 * Applies the contraction, abbreviation, and correction substitutions in order, then
	 * collapses whitespace.
	 *
	 * @param text - The raw text to clean
	 * @returns The cleaned text plus every substitution applied
	 * @throws {@link InterpretError} with `TEXT_LIMIT` from the built-in normalizer when raw text exceeds {@link INTERPRET_TEXT_LIMIT} UTF-16 units.
	 */
	normalize(text: string): NormalizeResult
}

/** Represents the `Extractor` stage contract: recipe-agnostic intent classification and exact reader values. */
export interface ExtractorInterface {
	/**
	 * Classifies the intent and returns exact values from the number reader.
	 *
	 * @param text - The text to read
	 * @returns The classified intent plus readable digit and word values, omitting unreadable occurrences
	 */
	extract(text: string): ExtractResult
}

/**
 * Represents the `Clarifier` stage contract: resolve carry-over and computed
 * fields against a set of already-assigned entities, surfacing ambiguities
 * for anything required that stays unresolved.
 */
export interface ClarifierInterface {
	/**
	 * Resolves carry-over and computed fields, admits the result through the recipe's shape,
	 * and surfaces an {@link Ambiguity} for everything the door refused, every value read below
	 * the floor, and every mapped field left to a default or a prior turn while a number nobody
	 * claimed could be its value, with its question from the shape's `description` or the
	 * narrator's `ambiguity.entity` line.
	 *
	 * @remarks
	 * A computation addresses one numeric element of an array-valued field as
	 * `{field}.{index}`, so only a collection of known length has a declarable aggregate.
	 *
	 * @param entities - The entities extraction already assigned
	 * @param recipe - The matched recipe supplying the mappings, computations, and shape
	 * @param context - The cross-turn context carry-over reads from, or `undefined` for none
	 * @param intent - The classified intent, whose domain gates carry-over
	 * @param unclaimed - The numbers read that no mapping's anchor claimed, none when omitted
	 * @param refusals - Number binding refusals from extraction to prefix relevant clarification questions
	 * @returns The resolved entities plus every remaining ambiguity
	 */
	clarify(
		entities: readonly Entity[],
		recipe: Recipe,
		context: InterpretContextInterface | undefined,
		intent: Intent,
		unclaimed?: ReadonlyArray<number | string>,
		refusals?: readonly NumberRefusal[],
	): ClarifyResult
}

/** Represents the `Formatter` stage contract: render the refined natural-language prompt for a matched recipe. */
export interface FormatterInterface {
	/**
	 * Renders the refined natural-language prompt for a matched recipe, clause by clause
	 * through the narrator's `prompt.*` lines.
	 *
	 * @param intent - The classified intent supplying the display verb
	 * @param recipe - The matched recipe supplying the prompt's name
	 * @param entities - The resolved entities rendered as the prompt's fields
	 * @param ambiguities - The unresolved fields rendered as the prompt's questions
	 * @returns The refined natural-language prompt
	 */
	format(
		intent: Intent,
		recipe: Recipe,
		entities: readonly Entity[],
		ambiguities: readonly Ambiguity[],
	): FormatResult
}

/**
 * Represents the `Generator` stage contract: build the final subject/definition pair plus
 * its field audit.
 *
 * @remarks
 * Every field the built subject carries comes from an entity the caller's own
 * {@link Recipe} declared — a mapping, a default, or a
 * {@link ComputedField}. The stage derives no field of its own, so a subject
 * never gains a sibling the recipe author did not ask for.
 */
export interface GeneratorInterface {
	/**
	 * Builds the final subject and definition pair plus its complete field audit, deriving no
	 * field the recipe did not declare.
	 *
	 * @param entities - The fully resolved entities the subject is built from
	 * @param recipe - The matched recipe supplying the mappings and the definition
	 * @returns The built subject and definition, every field mapping, and the mean confidence
	 */
	generate(entities: readonly Entity[], recipe: Recipe): GenerateResult
}

/**
 * Represents the `Narrator` contract — a stateless rendering engine over the general words, the
 * domain's words, and the evidence of a reasons run.
 *
 * @remarks
 * The lookups `phrase`, `label`, `value`, and `line` answer without throwing, and so does
 * `explain`, whose answer is one line. Each lookup reads own keys, so a key such as `toString` or `__proto__` misses, and gives a supplied text that is not blank as
 * it is, its line breaks included. `describe`, `narrate`, and `audit` read a definition and a
 * result as the `isDefinition` and `isReasonResult` guards of `@orkestrel/reason` admit them, and
 * throw nothing of their own; an accessor that throws, throws through them. They read a family
 * definition and its result as the `isFamily*` guards admit them. A missing domain word
 * prints the field's path or the part's id and travels as a {@link GlossaryGap}. An account owns
 * what it holds, its `id` and `name` are as authored, the id standing for a blank name, and each
 * line's `text` and `summary` are one line.
 */
export interface NarratorInterface {
	/**
	 * Looks up a phrase in the glossary's tables, then in the lexicon's tables by name.
	 *
	 * @remarks
	 * A comparison reads its holding wording.
	 *
	 * @param table - The phrase table to read
	 * @param key - The phrase key within that table
	 * @param fallback - The phrase to render when the lookup misses. Default: `key`
	 * @returns The looked-up phrase, or the fallback
	 */
	phrase(table: string, key: string, fallback?: string): string
	/**
	 * Renders a field's label from the glossary, falling back to the field's path.
	 *
	 * @param field - The field path to label
	 * @returns The field's label
	 */
	label(field: FieldPath): string
	/**
	 * Returns a field's short label from the glossary, falling back to {@link NarratorInterface#label}.
	 *
	 * @param field - The field path to label
	 * @returns The field's short label
	 */
	short(field: FieldPath): string
	/**
	 * Renders a value of a field, a number in the field's unit.
	 *
	 * @remarks
	 * A formatter wins over a format, and a glossary format over a shipped one. A list joins by
	 * the locale, each member quoted where one holds a joining text or a mark of the quote. `true`,
	 * `false`, and `null` use the lexicon's words, and a string prints as it stands unless it is
	 * blank. A record, a list inside a list, and an empty list print the lexicon's `received` word for
	 * their kind. An absent value and `NaN` print the lexicon's `missing` word.
	 *
	 * @param field - The field path the value belongs to
	 * @param raw - The value to render
	 * @returns The rendered value
	 */
	value(field: FieldPath, raw: unknown): string
	/**
	 * Formats candidate values for a field in the field's unit and joins them as a localized disjunction.
	 *
	 * @param field - The field path the candidate values belong to
	 * @param values - The candidate values to format and disjoin
	 * @returns The locale-formatted disjunction string
	 */
	choice(field: FieldPath, values: readonly unknown[]): string
	/**
	 * Fills a glossary template or a lexicon frame with values, falling back to an empty string
	 * when neither carries the id.
	 *
	 * @param id - The template or frame to fill
	 * @param values - The values the slots resolve against
	 * @returns The filled line, or an empty string
	 */
	line(id: string, values: Readonly<Record<string, unknown>>): string
	/**
	 * Writes the guide to a definition: each enabled part's name, description, and condition.
	 *
	 * @remarks
	 * A lookup's entries, a range's bands, and each base, bound, change, weight, fallback, and
	 * precision a number is set by print at `full` detail alone. An equation prints its own text, and
	 * a deduction its conclusion and its premises.
	 *
	 * @param definition - The definition to describe
	 * @returns The guide's account, with no `success`
	 */
	describe(definition: AccountDefinition): Account
	/**
	 * Writes a result's verdict with the evidence that decided it.
	 *
	 * @remarks
	 * A logical result's verdict is its goal rule's outcome, as `findGoalRule` finds it, and a
	 * definition without a goal counts the rules that apply. A quantitative result is written as a
	 * worksheet of its groups and factors, with an authored precision that moved its value, and a
	 * symbolic one as each solution with the last equation of its target. A deductive result states
	 * each fact it derived, with a confidence below 1. One with a proof states the fact it proved and
	 * the proof's steps. A result whose `success` is false states no value, count, fact, or solution:
	 * its verdict names each field that was not read and the cause of each refusal. A logical result
	 * that holds a refusal states its causes alone, and no rule, and so does a refused result of a
	 * definition `isDefinition` does not admit.
	 *
	 * A qualification's verdict is its eligibility, a rating's its total, and a program's its status.
	 * A qualification that holds a refusal states its causes alone, and a program over such a
	 * qualification states no status. A finding's message prints only where the finding is met, each
	 * slot as its field's value, and a program's limits only where no refusal stands in its authority.
	 *
	 * A workflow run's verdict is its status. Its account states the status of each phase and of each
	 * task, each task's attempts and last failure, and the run's failed write. It states no duration,
	 * wall-clock time, order the run did not follow, earlier attempt's failure, value a task returned,
	 * refused definition, paused mark, or resumed mark.
	 *
	 * @param definition - The definition the result answers
	 * @param result - The result to narrate
	 * @returns The result's account
	 */
	narrate(definition: Definition, result: ReasonResult): Account
	// A qualification and its result, as `@orkestrel/qualifier` gives them.
	narrate(definition: FamilyQualification, result: FamilyQualificationResult): Account
	// A rating and its result, as `@orkestrel/rater` gives them.
	narrate(definition: FamilyRating, result: FamilyRatingResult): Account
	// A program and its result, as `@orkestrel/program` gives them.
	narrate(definition: FamilyProgram, result: FamilyProgramResult): Account
	// A workflow and the result of one run, as `@orkestrel/workflow` gives them.
	narrate(definition: FamilyWorkflow, result: FamilyWorkflowResult): Account
	// Any pair, where a result of another kind reads as no answer.
	narrate(definition: AccountDefinition, result: ReasonResult | FamilyResult): Account
	/**
	 * Writes why one value was not taken, or why one part of a run refused, as one line.
	 *
	 * @remarks
	 * A fault reads as it does on an account's line, and a run's refusal does with each part named by
	 * its id, because no definition names it here. A record that is no fault, number refusal, or run's
	 * refusal, as `isAuditFault`, `isNumberRefusal`, and the `isReasonRefusal` guard of
	 * `@orkestrel/reason` admit them, reads as the `missing` word.
	 *
	 * @param fault - The fault a subject door or a reasoner reported
	 * @returns The sentence
	 */
	explain(fault: AuditFault): string
	// A number refusal, as `Interpretation.refusals` holds one.
	explain(refusal: NumberRefusal): string
	// A run's refusal, as a result's `refusals` holds one; pass `definition` to name parts from domain words.
	explain(refusal: ReasonRefusal, definition?: AccountDefinition): string
	/**
	 * Lists every domain word the definitions need and the supplied words lack.
	 *
	 * @param definitions - The definitions to read
	 * @returns Each gap once
	 */
	audit(definitions: readonly AccountDefinition[]): readonly GlossaryGap[]
	/**
	 * Verifies a natural-language explanation against a definition and its result, reporting verdict
	 * polarity, missing values, swapped field values, unexpected numbers, and lost field labels.
	 *
	 * @remarks
	 * `options.subject` supplies supplementary known field values for swap detection and number
	 * grounding. `options.labels` controls label verification: if `true`, every decisive field's
	 * glossary label must appear; if `false`, skips label checks. Default: `true`.
	 * `options.strict` enables causal-direction checking (`false` by default).
	 * `options.detail` selects `'line'`, `'reasons'`, or `'full'`; when `'full'`, every account line,
	 * rule state, and applied-rule count line is required. Default: `'reasons'`.
	 *
	 * @param text - The natural-language text to check
	 * @param definition - The definition the result answers
	 * @param result - The reasoned or family result the text explains
	 * @param options - Optional subject record and label verification switch
	 * @returns The verification result
	 * @throws {@link InterpretError} Thrown when `text` exceeds {@link INTERPRET_TEXT_LIMIT} UTF-16 units (`TEXT_LIMIT`)
	 */
	verify(
		text: string,
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		options?: NarratorVerifyOptions,
	): ReadbackResult
}

/**
 * Represents the `FamilyNarrator` contract — the guide, the result, and the audit of a
 * qualification, a rating, a program, and a workflow, over a narrator's words.
 *
 * @remarks
 * A definition and a result are read as the `isFamily*` guards admit them.
 */
export interface FamilyNarratorInterface {
	/**
	 * Writes the guide to a family definition.
	 *
	 * @param definition - The definition to describe
	 * @returns The guide's account, with no `success`
	 */
	describe(definition: FamilyDefinition): Account
	/**
	 * Writes a family result's verdict with the evidence that decided it.
	 *
	 * @remarks
	 * A result of another kind of definition reads as no answer.
	 *
	 * @param definition - The definition the result answers
	 * @param result - The result to narrate
	 * @returns The result's account
	 */
	narrate(definition: FamilyDefinition, result: FamilyResult): Account
	/**
	 * Lists every domain word the definitions need and the supplied words lack.
	 *
	 * @param definitions - The definitions to read
	 * @returns Each gap once
	 */
	audit(definitions: readonly FamilyDefinition[]): readonly GlossaryGap[]
}

/**
 * Represents the recipe registry — a self-owning, versioned/hashed record-holder with
 * the singular/plural accessor pair and the batch `remove` overloads.
 *
 * @remarks
 * `count` is the registry's lone tally. `remove`'s batch form is
 * all-or-nothing: any missing id in the list leaves the collection untouched
 * and returns `false`.
 */
export interface RecipeManagerInterface {
	readonly emitter: EmitterInterface<RecipeManagerEventMap>
	readonly count: number
	/**
	 * Reports whether a recipe with the given id has been added.
	 *
	 * @param id - The record id to look for
	 * @returns True if a recipe with that id has been added; false otherwise
	 */
	has(id: string): boolean
	/**
	 * Looks up one added recipe record by id — the singular accessor.
	 *
	 * @param id - The record id to look up
	 * @returns A copy of the added recipe record, or `undefined` when none carries that id
	 */
	recipe(id: string): RecipeRecord | undefined
	/**
	 * Lists every added recipe record — the plural accessor.
	 *
	 * @returns Copies of every added recipe record, in insertion order
	 */
	recipes(): readonly RecipeRecord[]
	/**
	 * Returns every added recipe record matching the given content hash.
	 *
	 * @param hash - The content hash to match
	 * @returns Copies of every held recipe record carrying `hash`, in insertion order
	 */
	locate(hash: string): readonly RecipeRecord[]
	/**
	 * Returns a serializable snapshot of the recipe registry.
	 *
	 * @returns A fresh {@link RecordSnapshot} over recipe records
	 */
	snapshot(): RecordSnapshot<RecipeRecord>
	/**
	 * Adds, or re-adds, one recipe from its data, and emits `add`.
	 *
	 * @param recipe - The recipe data to hold
	 * @param options - The record id overriding `recipe.id`. Default: `recipe.id`
	 * @returns A copy of the versioned, content-hashed record the registry holds
	 */
	add(recipe: Recipe, options?: RecordOptions): RecipeRecord
	/**
	 * Removes the listed recipes by id, one recipe by id, or every recipe, and emits
	 * `remove` per removed id.
	 *
	 * @param ids - The record ids to remove, all-or-nothing; omit the argument to remove every recipe
	 * @returns True if every listed id was added; false otherwise
	 */
	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	/**
	 * Tears the recipe registry down idempotently — clears the collection, emits
	 * `destroy`, then destroys the emitter last.
	 */
	destroy(): void
}

/**
 * Represents the subject registry — a self-owning, versioned/hashed record-holder
 * that mints its own record ids (a `Subject` carries none).
 */
export interface SubjectManagerInterface {
	readonly emitter: EmitterInterface<SubjectManagerEventMap>
	readonly count: number
	/**
	 * Reports whether a subject with the given id has been added.
	 *
	 * @param id - The record id to look for
	 * @returns True if a subject with that id has been added; false otherwise
	 */
	has(id: string): boolean
	/**
	 * Looks up one added subject record by id — the singular accessor.
	 *
	 * @param id - The record id to look up
	 * @returns A copy of the added subject record, or `undefined` when none carries that id
	 */
	subject(id: string): SubjectRecord | undefined
	/**
	 * Lists every added subject record — the plural accessor.
	 *
	 * @returns Copies of every added subject record, in insertion order
	 */
	subjects(): readonly SubjectRecord[]
	/**
	 * Returns every added subject record matching the given content hash.
	 *
	 * @param hash - The content hash to match
	 * @returns Copies of every held subject record carrying `hash`, in insertion order
	 */
	locate(hash: string): readonly SubjectRecord[]
	/**
	 * Returns a serializable snapshot of the subject registry.
	 *
	 * @returns A fresh {@link RecordSnapshot} over subject records
	 */
	snapshot(): RecordSnapshot<SubjectRecord>
	/**
	 * Adds one subject, minting a fresh record id when the caller supplies none, and emits
	 * `add`.
	 *
	 * @param subject - The subject to hold
	 * @param options - The record id overriding the minted one. Default: a freshly minted id
	 * @returns A copy of the versioned, content-hashed record the registry holds
	 */
	add(subject: Subject, options?: RecordOptions): SubjectRecord
	/**
	 * Removes the listed subjects by id, one subject by id, or every subject, and emits
	 * `remove` per removed id.
	 *
	 * @param ids - The record ids to remove, all-or-nothing; omit the argument to remove every subject
	 * @returns True if every listed id was added; false otherwise
	 */
	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	/**
	 * Tears the subject registry down idempotently — clears the collection, emits
	 * `destroy`, then destroys the emitter last.
	 */
	destroy(): void
}

/** Represents the definition registry — a self-owning, versioned/hashed record-holder. */
export interface DefinitionManagerInterface {
	readonly emitter: EmitterInterface<DefinitionManagerEventMap>
	readonly count: number
	/**
	 * Reports whether a definition with the given id has been added.
	 *
	 * @param id - The record id to look for
	 * @returns True if a definition with that id has been added; false otherwise
	 */
	has(id: string): boolean
	/**
	 * Looks up one added definition record by id — the singular accessor.
	 *
	 * @param id - The record id to look up
	 * @returns A copy of the added definition record, or `undefined` when none carries that id
	 */
	definition(id: string): DefinitionRecord | undefined
	/**
	 * Lists every added definition record — the plural accessor.
	 *
	 * @returns Copies of every added definition record, in insertion order
	 */
	definitions(): readonly DefinitionRecord[]
	/**
	 * Returns every added definition record matching the given content hash.
	 *
	 * @param hash - The content hash to match
	 * @returns Copies of every held definition record carrying `hash`, in insertion order
	 */
	locate(hash: string): readonly DefinitionRecord[]
	/**
	 * Returns a serializable snapshot of the definition registry.
	 *
	 * @returns A fresh {@link RecordSnapshot} over definition records
	 */
	snapshot(): RecordSnapshot<DefinitionRecord>
	/**
	 * Adds, or re-adds, one definition, and emits `add`.
	 *
	 * @param definition - The definition to hold
	 * @param options - The record id overriding `definition.id`. Default: `definition.id`
	 * @returns A copy of the versioned, content-hashed record the registry holds
	 */
	add(definition: Definition, options?: RecordOptions): DefinitionRecord
	/**
	 * Removes the listed definitions by id, one definition by id, or every definition, and
	 * emits `remove` per removed id.
	 *
	 * @param ids - The record ids to remove, all-or-nothing; omit the argument to remove every definition
	 * @returns True if every listed id was added; false otherwise
	 */
	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	/**
	 * Tears the definition registry down idempotently — clears the collection, emits
	 * `destroy`, then destroys the emitter last.
	 */
	destroy(): void
}

/**
 * Represents the cross-turn interpretation context: a capped, replayable history plus the
 * subject/definition registries carry-over reads from.
 *
 * @remarks
 * `previous()` returns the ring buffer most recent last, capped at the
 * configured `history` (default 0, no carry from it). `entities()`
 * flattens every entity recorded across the buffered history, most recent
 * last — the read carry-over consults. `add` pushes one completed
 * {@link Interpretation}, dropping the oldest entry after the cap is reached.
 */
export interface InterpretContextInterface {
	readonly emitter: EmitterInterface<InterpretContextEventMap>
	readonly session: string | undefined
	readonly subjects: SubjectManagerInterface
	readonly definitions: DefinitionManagerInterface
	readonly ledger: InterpretLedgerInterface
	/**
	 * Lists the buffered history, most recent last, capped at `history`.
	 *
	 * @returns Copies of every buffered interpretation, most recent last
	 */
	previous(): readonly Interpretation[]
	/**
	 * Flattens every entity recorded across the buffered history, most recent last.
	 *
	 * @returns Copies of every entity across the buffered history, most recent last
	 */
	entities(): readonly Entity[]
	/**
	 * Pushes one completed {@link Interpretation}, dropping the oldest entry past the cap.
	 *
	 * @param result - The completed interpretation to buffer
	 */
	add(result: Interpretation): void
	/**
	 * Resets the history, the subject registry, and the definition registry without
	 * destroying the context.
	 */
	clear(): void
	/**
	 * Returns a serializable snapshot of the context's configuration, history, registries, and ledger.
	 *
	 * @returns A fresh {@link InterpretContextSnapshot}
	 */
	snapshot(): InterpretContextSnapshot
	/**
	 * Tears the context down idempotently — the subject registry, then the definition
	 * registry, then the emitter last.
	 */
	destroy(): void
}

/**
 * Represents the interpretation orchestrator — the sole public entry point, mirroring
 * `reasons`' `Reason` orchestrator shape.
 *
 * @remarks
 * `interpret` and `amend` are genuinely synchronous — each returns its
 * {@link Interpretation} directly, never a `Promise`. `add` / `remove` /
 * `recipe` / `recipes` name the same acts as the
 * {@link RecipeManagerInterface} they delegate to, and expose plain
 * {@link Recipe} data rather than the richer versioned record — which is why
 * `add` returns `void` where `RecipeManagerInterface#add` returns the record
 * it minted. `remove` carries the same batch overloads as that delegate, so
 * the shared verb promises no form the orchestrator lacks. `describe` /
 * `narrate` are the reverse direction: a definition and a result, written in
 * words from their evidence. After `destroy()` every method and getter
 * except `emitter` and `destroy` itself throws
 * `InterpretError('DESTROYED', …)`; `destroy()` is idempotent, tears down the
 * recipe registry and the context it constructed itself — never a `context`
 * the caller supplied, which outlives this orchestrator — and tears the
 * emitter down last.
 */
export interface InterpretInterface {
	readonly emitter: EmitterInterface<InterpretEventMap>
	readonly narrator: NarratorInterface
	/**
	 * Runs the `[normalize, extract, clarify, format, generate]` pipeline over an ordered list
	 * of raw texts, returning one full or visibly incomplete result per element.
	 *
	 * @param texts - The raw texts to interpret in order
	 * @param options - Optional `previous`, the turn this batch continues from, and optional `numbers`, the scan options for every text
	 * @returns Fresh interpretations in input order
	 * @throws {@link InterpretError} `'DESTROYED'` when destroyed, `'OPTIONS'` when `texts` or `options` is malformed, or `'INTERPRETATION'` when `previous` is no interpretation
	 */
	interpret(texts: readonly string[], options?: InterpretTurnOptions): readonly Interpretation[]
	/**
	 * Runs the `[normalize, extract, clarify, format, generate]` pipeline over raw text,
	 * returning a complete or a visibly incomplete result.
	 *
	 * @param text - The raw text to interpret
	 * @param options - Optional `previous`, the turn this one continues, and optional `numbers`, the scan options for this turn
	 * @returns The full, replayable outcome of the run
	 * @throws {@link InterpretError} `'INTERPRETATION'` when `previous` is no interpretation
	 */
	interpret(text: string, options?: InterpretTurnOptions): Interpretation
	/**
	 * Reruns clarify, format, and generate over an interpretation's own text, intent, and recipe
	 * version, with entities supplied or withdrawn.
	 *
	 * @remarks
	 * The interpretation is read and never changed, and the context's history is neither read nor
	 * changed, so a turn that reads the history still carries what was read; name the amended
	 * interpretation as `previous` to continue from it. What the text states is read again from
	 * `normalized`, and each value the interpretation carried, and each one proposed on it, stands
	 * unless the amendment replaces or withdraws it. A withdrawn name
	 * stays withdrawn in a later amendment, and its default or its computation is worked out again.
	 * Every supplied entity is `proposed`. `refusals` stay what the text's anchors refused, and a
	 * number is left unclaimed when no standing entity's anchor claimed it and no proposed value is it.
	 * The text is scanned with `interpretation.numbers ?? recipe.numbers ?? orchestrator.numbers`,
	 * and with the extractor's or the default scan when none of those is set. The returned
	 * interpretation carries the turn, recipe, or orchestrator {@link NumberScanOptions} that scan
	 * used as its `numbers`, and its `numbers` is absent when the extractor's or the default scan applied.
	 *
	 * @param interpretation - The interpretation to build on
	 * @param amendment - The entities to supply and the names to withdraw
	 * @returns A fresh interpretation, complete or visibly incomplete
	 * @throws {@link InterpretError} `'INTERPRETATION'` when the interpretation is none, `'VERSION'`
	 * when the registry does not hold its recipe version, `'AMENDMENT'` when the amendment is
	 * malformed or names one entity twice, and `'TEXT_LIMIT'` when its `normalized` text exceeds
	 * {@link INTERPRET_TEXT_LIMIT} UTF-16 units
	 */
	amend(interpretation: Interpretation, amendment: Amendment): Interpretation
	/**
	 * Adds one recipe, and emits `add`.
	 *
	 * @param recipe - The recipe data to add
	 */
	add(recipe: Recipe): void
	/**
	 * Removes the listed recipes by id, one recipe by id, or every recipe.
	 *
	 * @param ids - The recipe ids to remove, all-or-nothing; omit the argument to remove every recipe
	 * @returns True if every listed id was added; false otherwise
	 */
	remove(ids: readonly string[]): boolean
	remove(id: string): boolean
	remove(): void
	/**
	 * Looks up one added recipe's plain data by id.
	 *
	 * @param id - The recipe id to look up
	 * @returns The recipe's plain data, or `undefined` when none carries that id
	 */
	recipe(id: string): Recipe | undefined
	/**
	 * Lists every added recipe's plain data.
	 *
	 * @returns Every added recipe's plain data, in insertion order
	 */
	recipes(): readonly Recipe[]
	/**
	 * Writes the guide to a definition: each enabled part's name, description, and condition.
	 *
	 * @param definition - The definition to describe
	 * @returns The guide's account, with no `success`
	 */
	describe(definition: AccountDefinition): Account
	/**
	 * Writes a result's verdict with the evidence that decided it.
	 *
	 * @remarks
	 * A workflow run's verdict is its status. Its account states the status of each phase and of each
	 * task, each task's attempts and last failure, and the run's failed write. It states no duration,
	 * wall-clock time, order the run did not follow, earlier attempt's failure, value a task returned,
	 * refused definition, paused mark, or resumed mark.
	 *
	 * @param definition - The definition the result answers
	 * @param result - The result to narrate
	 * @returns The result's account
	 */
	narrate(definition: Definition, result: ReasonResult): Account
	// A qualification and its result, as `@orkestrel/qualifier` gives them.
	narrate(definition: FamilyQualification, result: FamilyQualificationResult): Account
	// A rating and its result, as `@orkestrel/rater` gives them.
	narrate(definition: FamilyRating, result: FamilyRatingResult): Account
	// A program and its result, as `@orkestrel/program` gives them.
	narrate(definition: FamilyProgram, result: FamilyProgramResult): Account
	// A workflow and the result of one run, as `@orkestrel/workflow` gives them.
	narrate(definition: FamilyWorkflow, result: FamilyWorkflowResult): Account
	// Any pair, where a result of another kind reads as no answer.
	narrate(definition: AccountDefinition, result: ReasonResult | FamilyResult): Account
	/**
	 * Tears the orchestrator down idempotently — the recipe registry, the context it
	 * constructed itself, then the emitter last.
	 */
	destroy(): void
}

// === Plain-text / PDF document layout pre-stage and declaration contracts (D3)

/** Names the source block shape from which a {@link DocumentDeclaration} was scanned. */
export type DeclarationForm = 'stacked' | 'card' | 'table' | 'rotated' | 'inline'

/**
 * Configures the opt-in `@orkestrel/markdown` layout pre-stage inside `Normalizer` and
 * `Interpret` before `collapseWhitespace`.
 *
 * @remarks
 * `tab` passes the column tab-stop width to `parseLayoutProvenance` (default 4).
 * `interrupted` controls the interrupted stacked-block rule: defaults `false` (fail-closed on
 * stacked label blocks spanning an interjected prose note); `true` admits those entries while
 * propagating `interrupted: true` on the scanned declarations and stage/interpretation results.
 */
export interface InterpretLayoutOptions {
	readonly tab?: number
	readonly interrupted?: boolean
}

/**
 * Configures `scanDeclarations`, extending {@link NumberScanOptions} with layout tab width and
 * `interrupted` stacked-block admission controls.
 */
export interface DeclarationScanOptions {
	readonly units?: readonly string[]
	readonly signed?: boolean
	readonly tab?: number
	readonly interrupted?: boolean
}

/**
 * Represents the table column header a {@link DocumentDeclaration} or {@link DocumentBinding}
 * was read under, preserving normalized header text and raw source span.
 *
 * @example
 * ```ts
 * import type { DeclarationColumn } from '@orkestrel/interpret'
 *
 * const col: DeclarationColumn = { label: '2024', key: { start: 10, end: 14 } }
 * ```
 */
export interface DeclarationColumn {
	/** Holds the normalized lowercased header text. */
	readonly label: string
	/** Holds the half-open raw UTF-16 span enclosing the raw header text. */
	readonly key: TextSpan
}

/**
 * Represents one label-bound numeric declaration scanned from a `stacked`, `card`, `table`,
 * `rotated` (`value -- label`), or `inline` structure with exact raw UTF-16 provenance.
 */
export interface DocumentDeclaration {
	/** Holds the structural block form that bound the label to its reading. */
	readonly form: DeclarationForm
	/** Holds the normalized lowercased label text. */
	readonly label: string
	/**
	 * Holds the table column header when a body row supplies its own label and the header is
	 * unambiguous; absent otherwise. `span` never encloses it.
	 */
	readonly column?: DeclarationColumn
	/** Holds the exact finite numeric value from `reading`. */
	readonly value: number
	/** Holds the canonical resolved unit when present. */
	readonly unit?: string
	/** Holds the resolved physical quantity dimension when present. */
	readonly dimension?: QuantityDimension
	/** Holds `true` when sourced from an interrupted `LayoutStacked` block; `false` otherwise. */
	readonly interrupted: boolean
	/** Holds the half-open raw UTF-16 span enclosing the whole declaration. */
	readonly span: TextSpan
	/** Holds the half-open raw UTF-16 span enclosing the raw label text. */
	readonly key: TextSpan
	/** Holds the underlying `ReadNumber` carrying value offsets and flags. */
	readonly reading: ReadNumber
}

/**
 * Represents one schema-declared discrete outcome bound to a label in a `stacked`, `card`,
 * `table`, `rotated`, or `inline` structure with exact raw UTF-16 provenance.
 *
 * @example
 * ```ts
 * import type { DocumentBinding } from '@orkestrel/interpret'
 *
 * const binding: DocumentBinding = {
 * 	form: 'stacked',
 * 	entity: 'status',
 * 	label: 'status',
 * 	value: 'active',
 * 	interrupted: false,
 * 	span: { start: 0, end: 14 },
 * 	key: { start: 0, end: 6 },
 * 	match: { start: 8, end: 14 },
 * }
 * ```
 */
export interface DocumentBinding {
	/** Holds the structural block form that bound the label to its value. */
	readonly form: DeclarationForm
	/** Holds the `entity` of the rule that matched. */
	readonly entity: string
	/** Holds the normalized lowercased label text. */
	readonly label: string
	/** Holds the column header when a table row supplies its own label; absent otherwise. */
	readonly column?: DeclarationColumn
	/** Holds the typed discrete outcome matched from {@link EntityValue}. */
	readonly value: EntityValue['value']
	/** Holds `true` when sourced from an interrupted `LayoutStacked` block; `false` otherwise. */
	readonly interrupted: boolean
	/** Holds the half-open raw UTF-16 span enclosing the whole binding. */
	readonly span: TextSpan
	/** Holds the half-open raw UTF-16 span enclosing the raw label text. */
	readonly key: TextSpan
	/** Holds the half-open raw UTF-16 span enclosing the matched value text. */
	readonly match: TextSpan
}
