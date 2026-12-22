import type { ContractShape, FieldPath, Guard, JSONValue, OptionFault } from '@orkestrel/contract'
import type { EmitterErrorHandler, EmitterHooks } from '@orkestrel/emitter'
import type { MarkdownSource } from '@orkestrel/markdown'
import type {
	Check,
	CheckResult,
	CheckState,
	Definition,
	Expression,
	Fact,
	Factor,
	FactorSource,
	DeductiveDefinition,
	LogicalDefinition,
	LogicalOperator,
	ReasonRefusal,
	ReasonResult,
	Rule,
	RuleResult,
	Subject,
	SubjectAdmission,
	SymbolicExpression,
} from '@orkestrel/reason'
import type {
	Account,
	AccountDetail,
	AccountLine,
	AccountLineInput,
	AccountOptions,
	AccountSource,
	AccountText,
	AgreementNumber,
	Ambiguity,
	Amendment,
	AnchorCandidate,
	AnchorRefusalHandler,
	ClarifierInterface,
	ClarifierOptions,
	ClarifyResult,
	ComputedField,
	CountKey,
	DeclarationScanOptions,
	DefinitionManagerOptions,
	DefinitionRecord,
	Entity,
	EntityRule,
	ExpressionResult,
	ExtractorInterface,
	ExtractorOptions,
	FamilyFinding,
	FamilyNarratorOptions,
	FamilyResult,
	FamilyWorkflow,
	FamilyWorkflowResult,
	FamilyWorkflowSnapshot,
	FieldRecord,
	FieldStanding,
	FieldStatus,
	FormatterInterface,
	FormatterOptions,
	FrameName,
	FramePool,
	GeneratorInterface,
	Glossary,
	GlossaryGap,
	Intent,
	InterpretContextEventMap,
	InterpretContextInterface,
	InterpretContextOptions,
	InterpretEventMap,
	InterpretLayoutOptions,
	InterpretOptions,
	InterpretTurnOptions,
	Interpretation,
	Lexicon,
	LexiconInput,
	NarratorFormatter,
	NarratorInterface,
	NarratorOptions,
	NarratorRegister,
	NarratorVerifyOptions,
	NormalizerInterface,
	NormalizerOptions,
	NumberScanOptions,
	ProseOptions,
	ProseRelation,
	QuantityPart,
	QuantityUnit,
	AccountClaim,
	DecimalScaleResult,
	ReadbackAnchorClaim,
	ReadbackAnchorLink,
	ReadbackField,
	ReadbackMention,
	ReadbackOptions,
	ReadbackPhrase,
	ReadbackPolarity,
	ReadbackRole,
	ReadbackScope,
	Recipe,
	RecipeExtension,
	RecipeManagerOptions,
	RecipeRecord,
	RecordEventMap,
	RecordManagerOptions,
	RecordOptions,
	RecordSnapshot,
	RecordStamp,
	RefusedPart,
	ReadNumber,
	RuleReason,
	ShapeDefault,
	SubjectManagerOptions,
	StageRecord,
	SubjectRecord,
	TextEdit,
	TextSpan,
} from './types.js'
import {
	arrayOf,
	attempt,
	cloneJSONRecord,
	cloneJSONValue,
	createContract,
	defaultOption,
	errorToMessage,
	escapeRegExp,
	GUARD_DEPTH_LIMIT,
	isArray,
	isBoolean,
	isDate,
	isError,
	isFiniteNumber,
	isFunction,
	isMap,
	isNonNegativeInteger,
	isNumber,
	isObject,
	isRecord,
	isRegExp,
	isSet,
	isString,
	isSuccess,
	literalOf,
	objectOf,
	optionalOption,
	pickDefined,
	preview,
	renderPath,
	requiredOption,
	resolveField,
	resolveOptionFields,
	resolveOptions,
} from '@orkestrel/contract'
import {
	applyOperation,
	collectConcluders,
	collectVariables,
	combineStates,
	COMPARISONS,
	extractAtoms,
	extractConclusions,
	findFieldShape,
	formatField,
	isCheckState,
	isComparison,
	isDefinition,
	isFieldPath,
	nestRefusals,
	projectCheck,
	projectRefusal,
	projectValue,
	readClosedState,
	scanShape,
	scanSymbolicExpression,
	settleComparison,
	SUBJECT_PREDICATE,
} from '@orkestrel/reason'
import {
	DEFAULT_LOCALE,
	FILL_PATTERN,
	fillTemplate,
	UNSAFE_FIELD_SEGMENTS,
} from '@orkestrel/template'
import {
	ACCOUNT_ROLES,
	AGREEMENT_FRAMES,
	AGREEMENT_KEYS,
	AGREEMENT_NUMBERS,
	CLAUSE_BREAK_PATTERN,
	CONFIDENCE_ALIAS,
	CONFIDENCE_CARRIED,
	CONFIDENCE_DEFAULT,
	CONFIDENCE_EXACT,
	CONFIDENCE_PROPOSED,
	CONTESTED_REFUSAL_REASONS,
	COUNT_KEYS,
	DECLARATION_PERIOD_PATTERN,
	DECLARATION_SHAPES,
	DEFAULT_INTERPRET_FLOOR,
	DEFAULT_LEXICON,
	FRAME_SLOTS,
	LINK_KEYS,
	NARRATOR_REGISTERS,
	NEGATION_PATTERN,
	PLURAL_RULES,
	PROSE_LAYOUTS,
	READER_WORDS,
	WORD_SLOTS,
	NUMBER_PATTERN,
	READBACK_CLAUSE_SCOPE_PATTERN,
	READBACK_FORWARD_CUE_PATTERN,
	READBACK_NEGATION_WINDOW,
	READBACK_NUMBER_DEPTH,
	READBACK_TOLERANCE,
	REGISTER_LEXICONS,
	REGISTER_VARIANTS,
	SENTENCE_END_PATTERN,
	TABLE_FOOTNOTE_PATTERN,
	TEXT_BREAK_PATTERN,
} from './constants.js'
import { parseDecimalFraction, parseQuantityUnit } from './parsers.js'
import { InterpretError, isInterpretError } from './errors.js'
import { cloneFamilyWorkflowSnapshot } from './cloners.js'
import {
	isAccountSource,
	isAgreementKey,
	isAgreementNumber,
	isCountKey,
	isFamilyWorkflowSnapshot,
	isFrameName,
	isFramePool,
	isGlossary,
	isGlossaryGap,
	isInterpretContextSnapshot,
	isInterpretLayoutOptions,
	isInterpretation,
	isLexiconInput,
	isNarrator,
	isNarratorRegister,
	isNumberScanOptions,
	isRecipe,
	isRecordSnapshot,
	isRuleSense,
} from './validators.js'

// The interprets pure-leaf inventory — every function here is
// a referentially-transparent computation with no instance state, exported
// and independently unit-testable. Stateful orchestration (the fixed
// pipeline, entity assignment sequencing, recipe registration) lives on the
// `Interpret` orchestrator and its stage classes, never here.

// === Field paths — safe copy-on-write writes

/**
 * Writes a value at a (possibly nested) field path on a subject, copy-on-write.
 *
 * @remarks
 * Never mutates `subject` — every level a `field` array descends through is
 * freshly copied, so the input and every intermediate record stay untouched.
 * Prototype-pollution-safe: a `field` containing `__proto__`,
 * `prototype`, or `constructor` at any segment (checked against
 * `@orkestrel/template`'s `UNSAFE_FIELD_SEGMENTS`) is refused as a no-op, returning `subject`
 * unchanged. A non-record value already sitting at an intermediate segment is
 * replaced by a fresh record rather than descended into.
 *
 * @param subject - The subject to derive from
 * @param field - The (possibly nested) field path to write
 * @param value - The value to write
 * @returns A fresh subject with `value` written at `field`, or `subject`
 * unchanged when `field` carries an unsafe segment
 *
 * @example
 * ```ts
 * import { setField } from '@orkestrel/interpret'
 *
 * setField({ age: 25 }, 'age', 30)               // { age: 30 }
 * setField({}, ['address', 'city'], 'Reno')      // { address: { city: 'Reno' } }
 * setField({}, ['__proto__', 'polluted'], true)  // {} — refused, unchanged
 * ```
 */
export function setField(subject: Subject, field: FieldPath, value: unknown): Subject {
	const path = isArray(field) ? field : [field]
	if (path.length === 0) return subject
	if (path.some((segment) => UNSAFE_FIELD_SEGMENTS.includes(segment))) return subject
	const [key, ...rest] = path
	if (key === undefined) return subject
	if (rest.length === 0) return { ...subject, [key]: value }
	const child = subject[key]
	const nested = isRecord(child) ? child : {}
	return { ...subject, [key]: setField(nested, rest, value) }
}

// === Normalization

/**
 * Replaces every whole-word occurrence of a map's keys with their values.
 *
 * @remarks
 * Word-boundary safe (`in` never matches inside `information`) and
 * case-insensitive; each key is regex-escaped through `escapeRegExp` from
 * `@orkestrel/contract` before compiling, so a caller-supplied phrase
 * containing regex metacharacters is matched literally. Multiple keys apply in
 * `Object.entries` order — the `Normalizer` stage sequences its three maps
 * (contractions, abbreviations, corrections) with three separate calls.
 *
 * @param text - The text to substitute within
 * @param map - The `{ from: to }` substitution map
 * @returns `text` with every whole-word match replaced
 *
 * @example
 * ```ts
 * import { applyReplacements } from '@orkestrel/interpret'
 *
 * applyReplacements("can't stop", { "can't": 'cannot' }) // 'cannot stop'
 * applyReplacements('information', { in: 'IN' })          // 'information' — word-boundary safe
 * ```
 */
export function applyReplacements(text: string, map: Readonly<Record<string, string>>): string {
	const slot = Symbol.for('@orkestrel/interpret:replacementPatterns')
	const cache: unknown = Reflect.get(applyReplacements, slot)
	const patternCache = cache instanceof Map ? cache : new Map<string, RegExp>()
	if (!(cache instanceof Map)) Reflect.set(applyReplacements, slot, patternCache)
	return Object.entries(map).reduce((result, [from, to]) => {
		const existing: unknown = patternCache.get(from)
		const compiled =
			existing instanceof RegExp
				? existing
				: new RegExp(`\\b${escapeRegExp(from).replace(/['\u2019]/g, "['\\u2019]")}\\b`, 'gi')
		if (!(existing instanceof RegExp)) {
			if (patternCache.size >= 1024) patternCache.clear()
			patternCache.set(from, compiled)
		}
		return result.replace(compiled, to)
	}, text)
}

/**
 * Builds an index of `first_second` pairs keyed by the word at one side, holding the other words.
 *
 * @param pairs - The pairs, each two words joined by `_`
 * @param side - The word that keys the index: `0` for the first, `1` for the second
 * @returns The words paired with each key
 *
 * @example
 * ```ts
 * import { buildPairIndex } from '@orkestrel/interpret'
 *
 * buildPairIndex(new Set(['make_that']), 1).get('that') // Set { 'make' }
 * ```
 */
export function buildPairIndex(
	pairs: ReadonlySet<string>,
	side: 0 | 1,
): ReadonlyMap<string, ReadonlySet<string>> {
	const index = new Map<string, Set<string>>()
	for (const pair of pairs) {
		const cut = pair.indexOf('_')
		const first = pair.slice(0, cut)
		const second = pair.slice(cut + 1)
		const key = side === 0 ? first : second
		const others = index.get(key) ?? new Set<string>()
		others.add(side === 0 ? second : first)
		index.set(key, others)
	}
	return index
}

/**
 * Collapses every run of whitespace to a single space and trims the ends.
 *
 * @param text - The text to collapse
 * @returns The collapsed text
 *
 * @example
 * ```ts
 * import { collapseWhitespace } from '@orkestrel/interpret'
 *
 * collapseWhitespace('  a   b\t c ') // 'a b c'
 * ```
 */
export function collapseWhitespace(text: string): string {
	return text.replace(/\s+/g, ' ').trim()
}

// === Tokenization (internal plumbing shared by extraction & classification)

/**
 * Splits text into lowercase tokens, stripping punctuation outside a small
 * numeric/currency-safe allowlist.
 *
 * @remarks
 * Shared by `classifyIntent` and `assignEntities` — pure ECMAScript
 * (no locale-aware `Intl` segmentation), segmenting on Unicode letter and digit
 * boundaries (`\p{L}`, `\p{N}`).
 *
 * @param text - The text to tokenize
 * @returns The lowercase tokens, punctuation-stripped, empty tokens dropped
 *
 * @example
 * ```ts
 * import { tokenize } from '@orkestrel/interpret'
 *
 * tokenize('The rate is 85%.') // ['the', 'rate', 'is', '85%.']
 * ```
 */
export function tokenize(text: string): readonly string[] {
	return text
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s./%$\p{Sc}'-]/gu, ' ')
		.split(/\s+/)
		.filter((token) => token.length > 0)
}

// === Extraction

/**
 * Mines every numeric literal from text — optional leading `$`, thousands
 * commas, an optional decimal fraction, an optional trailing `%`.
 *
 * @remarks
 * Numbers-only: this is the module's entire extraction contract — no date,
 * text-entity, or negation parsing. Mining a domain's own entity vocabulary is
 * the caller's business, supplied through a `Recipe`.
 *
 * @param text - The text to scan
 * @returns Every extracted number, in left-to-right order
 *
 * @example
 * ```ts
 * import { extractNumbers } from '@orkestrel/interpret'
 *
 * extractNumbers('income was $50,000, age 25') // [50000, 25]
 * ```
 */
export function extractNumbers(text: string): readonly number[] {
	const slot = Symbol.for('@orkestrel/interpret:numberPattern')
	const cached: unknown = Reflect.get(extractNumbers, slot)
	const pattern =
		cached instanceof RegExp ? cached : new RegExp(NUMBER_PATTERN.source, NUMBER_PATTERN.flags)
	if (!(cached instanceof RegExp)) Reflect.set(extractNumbers, slot, pattern)
	return Iterator.from(text.matchAll(pattern))
		.flatMap((match) => {
			const raw = match[1]
			if (raw === undefined) return []
			const value = Number(raw.replace(/,/g, ''))
			return isFiniteNumber(value) ? [value] : []
		})
		.toArray()
}

/**
 * Finds the nearest directly linked number in an unnegated clause, refusing ties.
 *
 * @remarks
 * Closeness is the gap between the two spans, so a number before an anchor and one after it are
 * measured alike. Only whitespace, `is`, `of`, `at`, `to`, `=`, and `:` may link the spans.
 * Articles also link when the number follows the anchor. Negation in the clause, other
 * intervening text, and ties leave the field to ask. A colon immediately after the anchor
 * permits only a number following it, never a backward claim.
 *
 * @param text - The text
 * @param anchor - Where the anchor sits
 * @param numbers - Where each number sits
 * @param refused - Optional observer of the existing negation and equal-distance refusal decisions
 * @returns The index into `numbers` of the number claimed and how far it sits, or `undefined`
 *
 * @example
 * ```ts
 * import { findAnchoredNumber } from '@orkestrel/interpret'
 *
 * const five = { start: 5, end: 6 }
 * findAnchoredNumber('rate 5, term 7', { start: 0, end: 4 }, [five, { start: 13, end: 14 }]) // { index: 0, gap: 1 }
 * findAnchoredNumber('5 rate 7', { start: 2, end: 6 }, [{ start: 0, end: 1 }, { start: 7, end: 8 }]) // undefined, a tie
 * findAnchoredNumber('rate, term 7', { start: 0, end: 4 }, [{ start: 11, end: 12 }]) // undefined, another clause
 * findAnchoredNumber('401k', { start: 0, end: 4 }, [{ start: 0, end: 3 }]) // undefined, inside the anchor
 * ```
 */
export function findAnchoredNumber(
	text: string,
	anchor: TextSpan,
	numbers: readonly TextSpan[],
	refused?: AnchorRefusalHandler,
): { readonly index: number; readonly gap: number } | undefined {
	const slot = Symbol.for('@orkestrel/interpret:clauseBreakPattern')
	const cached: unknown = Reflect.get(findAnchoredNumber, slot)
	const pattern =
		cached instanceof RegExp
			? cached
			: new RegExp(CLAUSE_BREAK_PATTERN.source, CLAUSE_BREAK_PATTERN.flags)
	if (!(cached instanceof RegExp)) Reflect.set(findAnchoredNumber, slot, pattern)
	const breaks = [...text.matchAll(pattern)]
	const start = breaks.reduce(
		(at, found) => (found.index < anchor.start ? found.index + found[0].length : at),
		0,
	)
	const end = breaks.find((found) => found.index >= anchor.end)?.index ?? text.length
	if (/\b(?:not|no|never|neither|nor|cannot)\b|n['’]t\b/i.test(text.slice(start, end))) {
		if (refused !== undefined) {
			for (const [index, number] of numbers.entries()) {
				if (number.start >= start && number.start < end) refused(index, 'negation')
			}
		}
		return undefined
	}
	const gaps = findLinkedNumbers(text, anchor, numbers, { start, end })
	const [nearest, next] = gaps
	if (nearest === undefined) return undefined
	if (next?.gap === nearest.gap) {
		if (refused !== undefined) {
			for (const candidate of gaps) {
				if (candidate.gap === nearest.gap) refused(candidate.index, 'tie')
			}
		}
		return undefined
	}
	return nearest
}

/**
 * Finds the first span whose selected edge is at or beyond a position.
 *
 * @remarks
 * Spans must be ordered by the selected edge. The optional bounds delimit the search.
 *
 * @example
 * ```ts
 * import { findSpanOffset } from '@orkestrel/interpret'
 * findSpanOffset([{ start: 2, end: 3 }], 2) // 0
 * ```
 */
export function findSpanOffset(
	spans: readonly TextSpan[],
	position: number,
	edge: 'start' | 'end' = 'start',
	lower = 0,
	upper = spans.length,
): number {
	if (lower >= upper) return lower
	const middle = Math.floor((lower + upper) / 2)
	const span = spans[middle]
	return span !== undefined && span[edge] < position
		? findSpanOffset(spans, position, edge, middle + 1, upper)
		: findSpanOffset(spans, position, edge, lower, middle)
}

/**
 * Finds directly linked numeric spans ordered by distance within a supplied clause.
 *
 * @remarks
 * Clause negation and nearest-distance ties are decided by the caller.
 *
 * @example
 * ```ts
 * import { findLinkedNumbers } from '@orkestrel/interpret'
 * findLinkedNumbers('hours 5', { start: 0, end: 5 }, [{ start: 6, end: 7 }], { start: 0, end: 7 })
 * // [{ index: 0, gap: 1 }]
 * ```
 */
export function findLinkedNumbers(
	text: string,
	anchor: TextSpan,
	numbers: readonly TextSpan[],
	clause: TextSpan,
): readonly AnchorCandidate[] {
	return [...numbers.entries()]
		.filter(([, number]) => number.start >= clause.start && number.start < clause.end)
		.filter(([, number]) => text[anchor.end] !== ':' || number.start >= anchor.end)
		.filter(([, number]) => number.end <= anchor.start || number.start >= anchor.end)
		.filter(([, number]) =>
			/^(?:\s|=|:|\b(?:is|are|of|at|to|a|an|the)\b)*$/i.test(
				text.slice(Math.min(anchor.end, number.end), Math.max(anchor.start, number.start)),
			),
		)
		.filter(
			([, number]) =>
				number.start >= anchor.end ||
				!/\b(?:a|an|the)\b/i.test(text.slice(number.end, anchor.start)),
		)
		.map(([index, number]) => ({
			index,
			gap: Math.max(number.start - anchor.end, anchor.start - number.end, 0),
		}))
		.sort((left, right) => left.gap - right.gap)
}

// === Intent classification

/**
 * Classifies the action + domain intent of a text against caller-supplied
 * vocabularies.
 *
 * @remarks
 * `actions` maps a token to an action name — the one action the text's tokens
 * name wins, at `CONFIDENCE_EXACT`, and two different actions name none. `domains` maps a domain
 * name to its keyword list — the one domain the text's tokens name wins, also at
 * `CONFIDENCE_EXACT`, and two domains name neither. An
 * unmatched axis is left `undefined` rather than an empty string, so an
 * unclassified intent is visibly absent. Combined confidence (pinned): the
 * action and the domain both fire → their average; exactly one fires → its
 * value times `0.5`; neither → `0`. There is no built-in worldview and no
 * auto-classification from an added recipe's own `domain` name — a caller
 * must list a recipe's domain among `domains` for it to classify. No
 * `floor` parameter: the confidence floor gate lives at the orchestrator's
 * `matchRecipe` step, never inside classification itself.
 *
 * @param text - The (normalized) text to classify
 * @param actions - The caller's token → action-name vocabulary
 * @param domains - The caller's domain-name → keyword-list vocabulary
 * @returns The classified intent, each unmatched axis absent
 *
 * @example
 * ```ts
 * import { classifyIntent } from '@orkestrel/interpret'
 *
 * classifyIntent('calculate my rate', { calculate: 'compute' }, { rating: ['rate'] })
 * // { action: 'compute', domain: 'rating', confidence: 1 }
 * classifyIntent('hello', {}, {}) // { confidence: 0 } — neither axis matched
 * ```
 */
export function classifyIntent(
	text: string,
	actions: Readonly<Record<string, string>>,
	domains: Readonly<Record<string, readonly string[]>>,
): Intent {
	const tokens = tokenize(text)

	// Two words naming two things name neither, so a tie on either axis leaves that axis out.
	const named = new Set(
		tokens.flatMap((token) =>
			[token, token.replace(/\.+$/u, '')].flatMap((word) =>
				Object.hasOwn(actions, word) ? [actions[word]] : [],
			),
		),
	)
	const [action] = named.size === 1 ? named : []
	const actionConfidence = action === undefined ? 0 : CONFIDENCE_EXACT
	const domainsNamed = Object.entries(domains).filter(([, keywords]) => {
		const lowerKeywords = keywords.map((keyword) => keyword.toLowerCase())
		return tokens.some(
			(token) =>
				lowerKeywords.includes(token) || lowerKeywords.includes(token.replace(/\.+$/u, '')),
		)
	})
	const domain = domainsNamed.length === 1 ? domainsNamed[0]?.[0] : undefined
	const domainConfidence = domain === undefined ? 0 : CONFIDENCE_EXACT

	const confidence =
		actionConfidence > 0 && domainConfidence > 0
			? (actionConfidence + domainConfidence) / 2
			: Math.max(actionConfidence, domainConfidence) * 0.5

	return {
		...(action === undefined ? {} : { action }),
		...(domain === undefined ? {} : { domain }),
		confidence,
	}
}

// === Digest

/**
 * Renders one node of a value into its canonical, key-order-stable string,
 * against the object ancestors already on the recursion path.
 *
 * @remarks
 * The recursive leaf behind {@link canonicalize} and {@link digestValue}, and
 * the one place `ancestors` is a real parameter rather than a seeded default.
 * Record keys sort before serialization, so a re-ordered object canonicalizes
 * identically; arrays keep position order, because position is meaningful. A record key whose
 * value is `undefined` is omitted, as `JSON.stringify` omits it, so absence and an
 * `undefined` value digest alike; an array slot holding `undefined` stays `null`.
 * `ancestors` tracks the objects along the current recursion path rather than
 * a global "seen" set, so the same object reachable twice through non-cyclic
 * sibling branches still canonicalizes normally; a node already on the path
 * renders as the literal string `'[cycle]'` instead of recursing —
 * deterministic, never throws, never overflows the call stack. Seeding
 * `ancestors` with a node makes that node render as `'[cycle]'`, so a caller
 * digesting a whole value passes an empty set.
 *
 * @param value - The value to canonicalize
 * @param ancestors - The objects already on the current recursion path
 * @returns The canonical string form of `value`
 *
 * @example
 * ```ts
 * import { canonicalizeNode } from '@orkestrel/interpret'
 *
 * canonicalizeNode({ b: 1, a: 2 }, new Set()) // '{"a":2,"b":1}'
 * const cyclic = { name: 'root' }
 * canonicalizeNode(cyclic, new Set([cyclic])) // '"[cycle]"'
 * ```
 */
export function canonicalizeNode(value: unknown, ancestors: ReadonlySet<object>): string {
	if (isArray(value)) {
		if (ancestors.has(value)) return JSON.stringify('[cycle]')
		const nested = new Set(ancestors)
		nested.add(value)
		return `[${value.map((entry) => canonicalizeNode(entry, nested)).join(',')}]`
	}
	if (isRecord(value)) {
		if (ancestors.has(value)) return JSON.stringify('[cycle]')
		const nested = new Set(ancestors)
		nested.add(value)
		const keys = Object.keys(value)
			.filter((key) => value[key] !== undefined)
			.sort()
		return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalizeNode(value[key], nested)}`).join(',')}}`
	}
	if (typeof value === 'bigint') return JSON.stringify(`${String(value)}n`)
	return JSON.stringify(value) ?? 'null'
}

/**
 * Renders a value into a canonical, key-order-stable string — the pre-image
 * of `digestValue`.
 *
 * @remarks
 * The public entry point: it starts {@link canonicalizeNode} from an empty
 * ancestor path, so the whole value canonicalizes and only a genuine cycle
 * renders as `'[cycle]'`. Total and cycle-safe — it never throws and never
 * overflows the call stack.
 *
 * @param value - The value to canonicalize
 * @returns The canonical string form
 *
 * @example
 * ```ts
 * import { canonicalize } from '@orkestrel/interpret'
 *
 * canonicalize({ b: 1, a: 2 }) === canonicalize({ a: 2, b: 1 }) // true
 * ```
 */
export function canonicalize(value: unknown): string {
	return canonicalizeNode(value, new Set())
}

/**
 * Computes a canonical structural digest of a pure-JSON value — a
 * key-order-stable FNV-1a hash rendered as an 8-hex-digit string.
 *
 * @remarks
 * Pure ECMAScript, no host crypto — the same algorithm as the
 * app's `digest`, ported into core so `Interpretation.digest` and the
 * versioned managers can hash without leaving strict core.
 *
 * @param value - The value to digest
 * @returns The 8-character hex digest
 *
 * @example
 * ```ts
 * import { digestValue } from '@orkestrel/interpret'
 *
 * digestValue({ a: 1 }) === digestValue({ a: 1 }) // true — deterministic
 * ```
 */
export function digestValue(value: unknown): string {
	const canonical = canonicalizeNode(value, new Set())
	const hash = Array.prototype.keys
		.call(canonical)
		.reduce(
			(current, index) => Math.imul(current ^ canonical.charCodeAt(index), 0x01000193),
			0x811c9dc5,
		)
	return (hash >>> 0).toString(16).padStart(8, '0')
}

// === Recipe matching

/**
 * Scores how well a classified intent matches one recipe's domain + action.
 *
 * @remarks
 * An absent axis scores `0` for that half — an unclassified intent matches no
 * recipe on the axis it never carried.
 *
 * @param intent - The classified intent
 * @param recipe - The candidate recipe
 * @returns A score in `[0, 1]` — the mean of the domain match (`1`/`0`) and
 * the action match (`1`/`0`, `recipe.intents` containing `intent.action`)
 *
 * @example
 * ```ts
 * import { objectShape } from '@orkestrel/contract'
 * import { scoreRecipe } from '@orkestrel/interpret'
 *
 * scoreRecipe(
 * 	{ action: 'compute', domain: 'rating', confidence: 1 },
 * 	{ id: 't1', name: 'T', domain: 'rating', intents: ['compute'], mappings: [], shape: objectShape({}), computations: [], definition: { reasoning: 'symbolic', id: 't1', name: 'T', equations: [], variables: {} } },
 * ) // 1
 * ```
 */
export function scoreRecipe(intent: Intent, recipe: Recipe): number {
	const domain = intent.domain
	const action = intent.action
	const domainScore =
		domain !== undefined && recipe.domain.toLowerCase() === domain.toLowerCase() ? 1 : 0
	const actionScore =
		action !== undefined &&
		recipe.intents.some((candidate) => candidate.toLowerCase() === action.toLowerCase())
			? 1
			: 0
	return (domainScore + actionScore) / 2
}

/**
 * Finds the best-scoring added recipe for a classified intent, gated by a
 * confidence floor.
 *
 * @remarks
 * Explicit no-match, never an arbitrary fallback recipe: an empty registry, an intent with no
 * domain, no recipe holding that domain, a tie for the best score, and a best score strictly
 * below `floor` each return `undefined`, because a wrong recipe is the worst path: everything after it can look clean.
 *
 * @param intent - The classified intent
 * @param recipes - The added recipes to score
 * @param floor - The minimum score a match must clear
 * @returns The best-scoring recipe, or `undefined` on no qualifying match
 *
 * @example
 * ```ts
 * import { matchRecipe } from '@orkestrel/interpret'
 *
 * matchRecipe({ confidence: 0 }, [], 0.3) // undefined — empty registry
 * ```
 */
export function matchRecipe(
	intent: Intent,
	recipes: readonly Recipe[],
	floor: number,
): Recipe | undefined {
	// An action alone names no recipe, however few answer it today, and a domain names only its own.
	const { domain } = intent
	if (domain === undefined) return undefined
	const scored = recipes
		.filter((recipe) => recipe.domain.toLowerCase() === domain.toLowerCase())
		.map((recipe) => ({ recipe, score: scoreRecipe(intent, recipe) }))
	const best = Math.max(-1, ...scored.map((entry) => entry.score))
	const leaders = scored.filter((entry) => entry.score === best)
	return leaders.length === 1 && best >= floor ? leaders[0]?.recipe : undefined
}

/**
 * Collects the unique recipe domains whose explicit `Recipe.keywords` match `text` at identifier boundaries.
 *
 * @param text - Normalized input text
 * @param recipes - Registered recipes
 * @returns Matched domain strings in first-seen case-folded domain order
 */
export function collectKeywordDomains(text: string, recipes: readonly Recipe[]): readonly string[] {
	const collapsedText = collapseWhitespace(text).toLowerCase()
	if (collapsedText === '') return []
	const slot = Symbol.for('@orkestrel/interpret:keywordDomainPatterns')
	const cache: unknown = Reflect.get(collectKeywordDomains, slot)
	const patternCache = cache instanceof Map ? cache : new Map<string, RegExp>()
	if (!(cache instanceof Map)) Reflect.set(collectKeywordDomains, slot, patternCache)
	const seen = new Map<string, string>()
	for (const recipe of recipes) {
		const matched = (recipe.keywords ?? []).some((cue) => {
			const cleaned = collapseWhitespace(cue).toLowerCase()
			if (cleaned === '' || !collapsedText.includes(cleaned)) return false
			const existing: unknown = patternCache.get(cleaned)
			const compiled =
				existing instanceof RegExp
					? existing
					: new RegExp(`(?<![a-z0-9])${escapeRegExp(cleaned)}(?![a-z0-9])`)
			if (!(existing instanceof RegExp)) {
				if (patternCache.size >= 1024) patternCache.clear()
				patternCache.set(cleaned, compiled)
			}
			return compiled.test(collapsedText)
		})
		if (!matched) continue
		const folded = recipe.domain.toLowerCase()
		if (!seen.has(folded)) seen.set(folded, recipe.domain)
	}
	return [...seen.values()]
}

/**
 * Resolves an unresolved `domain` field on an extracted {@link Intent} using explicit
 * `Recipe.keywords` hits when a single recipe matches unambiguously.
 *
 * @param intent - The classified intent from an `Extractor`
 * @param text - Normalized input text
 * @param recipes - Registered recipes
 * @returns An updated intent when a unique keyword match settles a missing domain; otherwise `intent`
 */
export function resolveIntent(intent: Intent, text: string, recipes: readonly Recipe[]): Intent {
	if (intent.domain !== undefined) return intent
	const hitDomains = collectKeywordDomains(text, recipes)
	const nextDomain = hitDomains.length === 1 ? hitDomains[0] : undefined
	if (nextDomain === undefined) return intent
	return {
		...pickDefined({ action: intent.action, domain: nextDomain }),
		confidence: Math.max(intent.confidence, CONFIDENCE_ALIAS),
	}
}

/**
 * Inherits domain and absent action onto a domain-less intent from an open preceding interpretation.
 *
 * @remarks
 * Returns `intent` unchanged when `intent.domain` is already set or when `previous` is not an open
 * matched turn (`recipe` absent, `failures` non-empty, `subject` settled, or `intent.domain` absent).
 *
 * @param intent - Current turn intent resolved by extractor and `resolveIntent`
 * @param previous - Immediately preceding turn in explicit `previous` or active context history
 * @returns Inherited intent when continuation applies; otherwise `intent`
 */
export function inheritIntent(intent: Intent, previous: Interpretation): Intent {
	if (intent.domain !== undefined) return intent
	if (
		previous.recipe === undefined ||
		previous.failures.length > 0 ||
		previous.subject !== undefined ||
		previous.intent.domain === undefined
	) {
		return intent
	}
	return {
		...pickDefined({
			action: intent.action ?? previous.intent.action,
			domain: previous.intent.domain,
		}),
		confidence: Math.max(
			intent.confidence,
			Math.min(previous.intent.confidence, CONFIDENCE_CARRIED),
		),
	}
}

/**
 * Filters a clarifier fault list by suppressing `missing` faults on computed target fields when at
 * least one variable read by that computation carries an active fault in `faults`.
 *
 * @param faults - The door and missing-field faults collected for a turn
 * @param computations - The recipe's computed fields
 * @returns Filtered faults preserving input order
 */
export function filterComputedFaults<
	TFault extends { readonly field?: FieldPath; readonly path?: FieldPath; readonly reason: string },
>(faults: readonly TFault[], computations: readonly ComputedField[]): readonly TFault[] {
	if (faults.length === 0 || computations.length === 0) return faults
	const faultedKeys = new Set(
		faults
			.map((fault) => fault.field ?? fault.path)
			.filter((path): path is FieldPath => path !== undefined)
			.map(formatField),
	)
	const byTarget = new Map<string, readonly string[]>()
	for (const computation of computations) {
		byTarget.set(formatField(computation.field), variablesOf(computation.expression))
	}
	const reachable = new Set<string>()
	for (const fault of faults) {
		const targetPath = fault.field ?? fault.path
		if (targetPath === undefined) continue
		const key = formatField(targetPath)
		const inputs = byTarget.get(key)
		if (
			fault.reason !== 'missing' ||
			inputs === undefined ||
			!inputs.some((name) => faultedKeys.has(name))
		) {
			reachable.add(key)
		}
	}
	const suppressed = new Set<string>()
	for (const step of computations) {
		void step
		for (const fault of faults) {
			if (fault.reason !== 'missing') continue
			const targetPath = fault.field ?? fault.path
			if (targetPath === undefined) continue
			const key = formatField(targetPath)
			const inputs = byTarget.get(key)
			if (inputs !== undefined && inputs.some((name) => reachable.has(name))) {
				suppressed.add(key)
				reachable.add(key)
			}
		}
	}
	return faults.filter((fault) => {
		if (fault.reason !== 'missing') return true
		const targetPath = fault.field ?? fault.path
		return targetPath === undefined || !suppressed.has(formatField(targetPath))
	})
}

// === Computed fields

/**
 * Collects every variable name referenced by a symbolic expression tree, in
 * first-occurrence order.
 *
 * @param expression - The expression tree to scan
 * @returns The referenced variable names, deduplicated
 *
 * @example
 * ```ts
 * import { createConstant, createOperation, createVariable } from '@orkestrel/reason'
 * import { variablesOf } from '@orkestrel/interpret'
 *
 * variablesOf(createOperation('divide', createVariable('deductible'), createConstant(12))) // ['deductible']
 * ```
 */
export function variablesOf(expression: SymbolicExpression): readonly string[] {
	const names: string[] = []
	const seen = new Set<string>()
	const pending = [expression]
	while (pending.length > 0) {
		const node = pending.pop()
		if (node === undefined) continue
		if (node.form === 'variable') {
			if (!seen.has(node.name)) {
				seen.add(node.name)
				names.push(node.name)
			}
			continue
		}
		if (node.form === 'operation') {
			if (node.right !== undefined) pending.push(node.right)
			pending.push(node.left)
		}
	}
	return names
}

/**
 * Evaluates a symbolic expression tree against resolved bindings.
 *
 * @remarks
 * The critical leaf (design-pinned, engine-parity semantics): an absent
 * `right` operand on a binary operation has no answer, as the engine refuses it, and a
 * unary operation takes `0`, which it ignores. So a tree evaluates here only where it
 * evaluates inside the engine. Each arithmetic step delegates to the reasons
 * `applyOperation` pure function, mapping the node's `.operator` field onto
 * its `operator` parameter. An unresolved input variable, or a non-finite
 * result (`NaN` from a divide-by-zero, or an overflowing `±Infinity`),
 * becomes a gap — `undefined`, never landing on a subject.
 *
 * @param expression - The expression tree to evaluate
 * @param bindings - The resolved variable bindings
 * @returns The evaluated number, or `undefined` on an unresolved input or a
 * non-finite result
 *
 * @example
 * ```ts
 * import { createConstant, createOperation, createVariable } from '@orkestrel/reason'
 * import { resolveExpression } from '@orkestrel/interpret'
 *
 * resolveExpression(createOperation('divide', createVariable('deductible'), createConstant(12)), { deductible: 6000 }) // 500
 * resolveExpression(createOperation('divide', createConstant(1), createConstant(0)), {}) // undefined — NaN gap
 * resolveExpression(createVariable('missing'), {}) // undefined — unresolved input
 * ```
 */
export function resolveExpression(
	expression: SymbolicExpression,
	bindings: Readonly<Record<string, number>>,
): number | undefined {
	if (expression.form === 'constant') return expression.value
	if (expression.form === 'variable') {
		return Object.hasOwn(bindings, expression.name) ? bindings[expression.name] : undefined
	}

	const left = resolveExpression(expression.left, bindings)
	if (left === undefined) return undefined

	// An absent right side has an answer only on a unary operation, as the engine's own scan says.
	if (expression.right === undefined && scanSymbolicExpression(expression).length > 0) {
		return undefined
	}
	const right = expression.right === undefined ? 0 : resolveExpression(expression.right, bindings)
	if (right === undefined) return undefined

	const result = applyOperation(expression.operator, left, right)
	return isFiniteNumber(result) ? result : undefined
}

// === Reverse direction — structure to prose

/**
 * Renders a one-line description of a reasons `Subject` through an injected `Narrator`.
 *
 * @remarks
 * Each field renders through `narrator.label` and `narrator.value`, in key order. A field
 * holding `undefined` is absent and is omitted.
 *
 * @param subject - The subject to describe
 * @param narrator - The renderer of labels, values, and lines
 * @returns A one-line description, the lexicon's `'subject.empty'` line when empty
 *
 * @example
 * ```ts
 * import { createNarrator, renderSubject } from '@orkestrel/interpret'
 *
 * renderSubject({ age: 25, income: 50000 }, createNarrator()) // 'with age: 25, income: 50000'
 * ```
 */
export function renderSubject(subject: Subject, narrator: NarratorInterface): string {
	const keys = Object.keys(subject)
		.filter((key) => subject[key] !== undefined)
		.sort()
	if (keys.length === 0) return narrator.line('subject.empty', {})
	const parts = keys.map((key) => `${narrator.label(key)}: ${narrator.value(key, subject[key])}`)
	return normalizeLine(narrator.line('subject.fields', { fields: parts.join(', ') }))
}

// === The words: general and domain

/**
 * Finds a word under its own key of a table.
 *
 * @param words - The table to read, or `undefined` for none
 * @param key - The key to read
 * @returns The word, or `undefined` when the table holds no such own key
 *
 * @example
 * ```ts
 * import { findWord } from '@orkestrel/interpret'
 *
 * findWord({ cost: 'Cost' }, 'cost') // 'Cost'
 * findWord({ cost: 'Cost' }, 'toString') // undefined
 * ```
 */
export function findWord(
	words: Readonly<Record<string, string>> | undefined,
	key: string,
): string | undefined {
	return words !== undefined && Object.hasOwn(words, key) ? words[key] : undefined
}

/**
 * Scans one word of a lexicon or a glossary.
 *
 * @param path - The word's place, for the finding
 * @param value - The word to scan
 * @returns One finding when the word is no text, is blank, or holds a line break
 *
 * @example
 * ```ts
 * import { scanWord } from '@orkestrel/interpret'
 *
 * scanWord('labels.cost', 'Cost') // []
 * scanWord('labels.cost', ' ') // ['labels.cost is empty']
 * ```
 */
export function scanWord(path: string, value: unknown): readonly string[] {
	if (!isString(value)) return [`${path} is not text`]
	if (value.trim() === '') return [`${path} is empty`]
	return TEXT_BREAK_PATTERN.test(value) ? [`${path} holds a line break`] : []
}

/**
 * Scans a table of words.
 *
 * @param path - The table's path, for the findings
 * @param value - The table to scan
 * @param keys - The keys the table may hold; any key when absent
 * @returns One finding per unknown key and per malformed word
 *
 * @example
 * ```ts
 * import { scanWords } from '@orkestrel/interpret'
 *
 * scanWords(['rules'], { met: 'holds' }, ['met', 'unmet', 'unread']) // []
 * scanWords(['rules'], { meet: 'holds' }, ['met', 'unmet', 'unread'])
 * // ['rules.meet is not one of met, unmet, unread']
 * ```
 */
export function scanWords(
	path: readonly string[],
	value: unknown,
	keys?: readonly string[],
): readonly string[] {
	if (!isRecord(value)) return [`${renderPath(path)} is not a table of words`]
	return Object.entries(value).flatMap(([key, word]) => {
		const place = renderPath([...path, key])
		return keys === undefined || keys.includes(key)
			? scanWord(place, word)
			: [`${place} is not one of ${keys.join(', ')}`]
	})
}

/**
 * Collects every slot name admitted by a frame: required slots from `FRAME_SLOTS` plus optional
 * `{{be}}` and `{{do}}` agreement slots when `id` appears in `AGREEMENT_FRAMES`.
 *
 * @param id - The frame identifier
 * @returns The full list of admitted slot names
 *
 * @example
 * ```ts
 * import { collectFrameSlots } from '@orkestrel/interpret'
 *
 * collectFrameSlots('fact.equal').includes('be') // true
 * ```
 */
export function collectFrameSlots(id: FrameName): readonly string[] {
	return AGREEMENT_FRAMES.includes(id) ? [...FRAME_SLOTS[id], ...AGREEMENT_KEYS] : FRAME_SLOTS[id]
}

/**
 * Scans a frame for slots its id does not offer.
 *
 * @param id - The frame's id
 * @param frame - The frame's template
 * @returns One finding per slot `collectFrameSlots` does not list for the id
 *
 * @example
 * ```ts
 * import { scanFrame } from '@orkestrel/interpret'
 *
 * scanFrame('rule.settled', '{{name}} {{verdict}}') // []
 * scanFrame('result.refused', '{{name}}: {{value}}')
 * // ['frames."result.refused" names the slot "value", and it offers name']
 * ```
 */
export function scanFrame(id: FrameName, frame: string): readonly string[] {
	return scanSlots(renderPath(['frames', id]), frame, collectFrameSlots(id))
}

/**
 * Scans a template for slots it is not offered.
 *
 * @param path - The template's place, for the findings
 * @param template - The template to scan
 * @param slots - The slots it is offered
 * @returns One finding per slot that is not among them
 *
 * @example
 * ```ts
 * import { scanSlots } from '@orkestrel/interpret'
 *
 * scanSlots('operations.add', '{{left}} + {{right}}', ['left', 'right']) // []
 * scanSlots('operations.add', '{{left}} + {{top}}', ['left', 'right'])
 * // ['operations.add names the slot "top", and it offers left, right']
 * ```
 */
export function scanSlots(
	path: string,
	template: string,
	slots: readonly string[],
): readonly string[] {
	const offered = slots.join(', ') || 'none'
	return collectSlots(template)
		.filter((slot) => !slots.includes(slot))
		.map((slot) => `${path} names the slot ${preview(slot)}, and it offers ${offered}`)
}

/**
 * Collects the slots a template names, in order.
 *
 * @param template - The template to read
 * @returns Each slot's name, repeats included
 *
 * @example
 * ```ts
 * import { collectSlots } from '@orkestrel/interpret'
 *
 * collectSlots('{{1}} is a parent of {{2}}') // ['1', '2']
 * ```
 */
export function collectSlots(template: string): readonly string[] {
	const slot = Symbol.for('@orkestrel/interpret:fillPattern')
	const cached: unknown = Reflect.get(collectSlots, slot)
	const pattern =
		cached instanceof RegExp ? cached : new RegExp(FILL_PATTERN.source, FILL_PATTERN.flags)
	if (!(cached instanceof RegExp)) Reflect.set(collectSlots, slot, pattern)
	return [...template.matchAll(pattern)].flatMap(([, token]) =>
		token === undefined ? [] : [token.trim()],
	)
}

/**
 * Scans a predicate's sentence for slots it is not offered.
 *
 * @remarks
 * A sentence offers each term by its position, from 1, and `terms`.
 *
 * @param predicate - The predicate the sentence is for
 * @param sentence - The sentence's template
 * @returns One finding per slot that is neither a position nor `terms`
 *
 * @example
 * ```ts
 * import { scanPredicate } from '@orkestrel/interpret'
 *
 * scanPredicate('parent', '{{1}} is a parent of {{2}}') // []
 * scanPredicate('parent', '{{child}} has a parent')
 * // ['predicates.parent names the slot "child", and it offers positions from 1, and terms']
 * ```
 */
export function scanPredicate(predicate: string, sentence: string): readonly string[] {
	const path = renderPath(['predicates', predicate])
	return collectSlots(sentence)
		.filter((slot) => slot !== 'terms' && !/^[1-9]\d*$/.test(slot))
		.map(
			(slot) =>
				`${path} names the slot ${preview(slot)}, and it offers positions from 1, and terms`,
		)
}

/**
 * Scans an override of the general words.
 *
 * @remarks
 * Every word stands on its own: a table, a word, or a frame the lexicon does not hold is a
 * finding, as a blank word, a word with a line break, a frame naming a slot it does not offer,
 * and a limit that is no whole number it can keep are. Nothing the input holds throws.
 *
 * @param input - The override to scan
 * @returns One string per finding, empty when the override stands
 *
 * @example
 * ```ts
 * import { scanLexicon } from '@orkestrel/interpret'
 *
 * scanLexicon({ comparisons: { from: { fails: 'is below' } } }) // []
 * scanLexicon({ missing: '' }) // ['missing is empty']
 * ```
 */
export function scanLexicon(input: unknown): readonly string[] {
	const owned = attempt(() => cloneJSONRecord(input))
	if (!isSuccess(owned)) return [`The lexicon is not plain data: ${errorToMessage(owned.error)}`]
	return Object.entries(owned.value).flatMap(([table, words]) => {
		switch (table) {
			case 'comparisons':
				return isRecord(words)
					? Object.entries(words).flatMap(([comparison, phrase]) =>
							isComparison(comparison)
								? scanWords(['comparisons', comparison], phrase, ['holds', 'fails'])
								: [
										`${renderPath(['comparisons', comparison])} is not one of ${COMPARISONS.join(', ')}`,
									],
						)
					: ['comparisons is not a table of words']
			case 'checks':
			case 'rules':
			case 'breaches':
			case 'verdicts':
			case 'aggregations':
			case 'faults':
			case 'expected':
			case 'received':
			case 'unreadables':
			case 'causes':
			case 'eligibilities':
			case 'effects':
			case 'statuses':
			case 'dispositions':
			case 'lifecycles':
			case 'origins':
			case 'checkpoints':
			case 'values':
			case 'joins':
			case 'prose':
				return scanWords([table], words, Object.keys(DEFAULT_LEXICON[table]))
			case 'agreements':
				return isRecord(words)
					? Object.entries(words).flatMap(([agreementKey, entry]) =>
							isAgreementKey(agreementKey)
								? scanWords(['agreements', agreementKey], entry, AGREEMENT_NUMBERS)
								: [
										`${renderPath(['agreements', agreementKey])} is not one of ${AGREEMENT_KEYS.join(', ')}`,
									],
						)
					: ['agreements is not a table of words']
			case 'counts':
				return isRecord(words)
					? Object.entries(words).flatMap(([countKey, entry]) => {
							const place = renderPath(['counts', countKey])
							if (!isCountKey(countKey)) {
								return [`${place} is not one of ${COUNT_KEYS.join(', ')}`]
							}
							if (!isRecord(entry)) return [`${place} is not a table of count templates`]
							const offered = collectFrameSlots(countKey)
							return Object.entries(entry).flatMap(([category, template]) => {
								const categoryPlace = renderPath(['counts', countKey, category])
								if (!PLURAL_RULES.some((rule) => rule === category)) {
									return [`${categoryPlace} is not one of ${PLURAL_RULES.join(', ')}`]
								}
								const wordFindings = scanWord(categoryPlace, template)
								if (!isString(template)) return wordFindings
								return [...wordFindings, ...scanSlots(categoryPlace, template, offered)]
							})
						})
					: ['counts is not a table of counts']
			case 'constraints':
			case 'lengths':
			case 'operations':
			case 'transforms':
			case 'refusals':
			case 'neighbors':
				return [
					...scanWords([table], words, Object.keys(DEFAULT_LEXICON[table])),
					...Object.entries(isRecord(words) ? words : {}).flatMap(([key, word]) =>
						isString(word) && Object.hasOwn(DEFAULT_LEXICON[table], key)
							? scanSlots(renderPath([table, key]), word, WORD_SLOTS[table])
							: [],
					),
				]
			case 'links':
				return isRecord(words)
					? Object.entries(words).flatMap(([linkKey, list]) => {
							const place = renderPath(['links', linkKey])
							if (!LINK_KEYS.some((candidate) => candidate === linkKey)) {
								return [`${place} is not one of ${LINK_KEYS.join(', ')}`]
							}
							if (!isArray(list)) return [`${place} is not a list of link words`]
							return list.flatMap((entry, index) =>
								scanWord(renderPath(['links', linkKey, String(index)]), entry),
							)
						})
					: ['links is not a table of links']
			case 'cues':
				return scanCues(['cues'], words, [
					'met',
					'unmet',
					'unread',
					'approved',
					'denied',
					'submitted',
				])
			case 'frames':
				return [
					...scanWords(['frames'], words, Object.keys(FRAME_SLOTS)),
					...Object.entries(isRecord(words) ? words : {}).flatMap(([id, frame]) =>
						isFrameName(id) && isString(frame) ? scanFrame(id, frame) : [],
					),
				]
			case 'limits':
				return isRecord(words)
					? Object.entries(words).flatMap(([limit, value]) => {
							const place = renderPath(['limits', limit])
							if (limit !== 'list' && limit !== 'reasons') {
								return [`${place} is not one of list, reasons`]
							}
							const least = limit === 'list' ? 0 : 1
							return isNonNegativeInteger(value) && value >= least
								? []
								: [`${place} is not a whole number from ${String(least)}`]
						})
					: ['limits is not a table of limits']
			case 'missing':
				return scanWord('missing', words)
			default:
				return [`${renderPath([table])} is not one of ${Object.keys(DEFAULT_LEXICON).join(', ')}`]
		}
	})
}

/**
 * Scans a glossary of domain words.
 *
 * @remarks
 * A table the glossary does not hold, a blank word, a word with a line break, a format the host
 * refuses, a predicate's sentence with a slot it is not offered, and a phrase table or template
 * under a name the lexicon owns are findings. A unit with no format is none: it is a
 * {@link GlossaryGap}. Nothing the input holds throws.
 *
 * @param input - The glossary to scan
 * @returns One string per finding, empty when the glossary stands
 *
 * @example
 * ```ts
 * import { scanGlossary } from '@orkestrel/interpret'
 *
 * scanGlossary({ labels: { cost: 'Cost' } }) // []
 * scanGlossary({ labels: {}, templates: { 'rule.settled': '{{name}}' } })
 * // ['templates."rule.settled" is a frame of the lexicon']
 * ```
 */
export function scanGlossary(input: unknown): readonly string[] {
	const owned = attempt(() => cloneJSONRecord(input))
	if (!isSuccess(owned)) return [`The glossary is not plain data: ${errorToMessage(owned.error)}`]
	const glossary = owned.value
	const tables = Object.entries(glossary).flatMap(([table, words]) => {
		switch (table) {
			case 'labels':
			case 'shorts':
			case 'leads':
			case 'questions':
			case 'guides':
			case 'units':
			case 'values':
			case 'scopes':
				return scanWords([table], words)
			case 'senses':
				return isRecord(words)
					? Object.entries(words).flatMap(([id, sense]) =>
							isRuleSense(sense)
								? []
								: [`${renderPath(['senses', id])} is not one of requirement, breach`],
						)
					: ['senses is not a table of rule senses']
			case 'agreements':
				return isRecord(words)
					? Object.entries(words).flatMap(([id, number]) =>
							isAgreementNumber(number)
								? []
								: [
										`${renderPath(['agreements', id])} is not one of ${AGREEMENT_NUMBERS.join(', ')}`,
									],
						)
					: ['agreements is not a table of agreement numbers']
			case 'heads':
				return [
					...scanWords(['heads'], words),
					...(isRecord(words)
						? Object.entries(words).flatMap(([id, head]) => {
								if (!isString(head) || head.trim() === '' || TEXT_BREAK_PATTERN.test(head)) {
									return []
								}
								const label =
									isRecord(glossary.labels) && Object.hasOwn(glossary.labels, id)
										? glossary.labels[id]
										: undefined
								if (!isString(label) || label.trim() === '') {
									return [`${renderPath(['heads', id])} has no matching label`]
								}
								return findPhraseSpans(label, head.trim()).length > 0
									? []
									: [`${renderPath(['heads', id])} is not a whole-token run in its label`]
							})
						: []),
				]
			case 'cues':
				return scanCues(['cues'], words)
			case 'predicates':
				return [
					...scanWords([table], words),
					...Object.entries(isRecord(words) ? words : {}).flatMap(([predicate, sentence]) =>
						isString(sentence) ? scanPredicate(predicate, sentence) : [],
					),
				]
			case 'formats':
				return isRecord(words)
					? Object.entries(words).flatMap(([unit, format]) => {
							const read = attempt((): unknown =>
								Reflect.construct(Intl.NumberFormat, [DEFAULT_LOCALE, format]),
							)
							return isRecord(format) && isSuccess(read)
								? []
								: [`${renderPath(['formats', unit])} is not a number format the host reads`]
						})
					: ['formats is not a table of formats']
			case 'phrases':
				return isRecord(words)
					? Object.entries(words).flatMap(([name, phrases]) => [
							...(Object.hasOwn(DEFAULT_LEXICON, name)
								? [`${renderPath(['phrases', name])} is a table of the lexicon`]
								: []),
							...scanWords(['phrases', name], phrases),
						])
					: ['phrases is not a table of phrase tables']
			case 'templates':
				return [
					...scanWords(['templates'], words),
					...Object.keys(isRecord(words) ? words : {}).flatMap((id) =>
						isFrameName(id) ? [`${renderPath(['templates', id])} is a frame of the lexicon`] : [],
					),
				]
			default:
				return [
					`${renderPath([table])} is not one of labels, shorts, leads, agreements, heads, questions, guides, senses, cues, units, values, formats, predicates, scopes, phrases, templates`,
				]
		}
	})
	return Object.hasOwn(glossary, 'labels') ? tables : ['labels is missing', ...tables]
}

/**
 * Merges an override over a lexicon, word by word.
 *
 * @param base - The lexicon that supplies every word the override leaves out
 * @param input - The words to override, each on its own
 * @returns A fresh, frozen, complete lexicon
 *
 * @example
 * ```ts
 * import { DEFAULT_LEXICON, mergeLexicon } from '@orkestrel/interpret'
 *
 * const lexicon = mergeLexicon(DEFAULT_LEXICON, { comparisons: { from: { fails: 'is below' } } })
 * lexicon.comparisons.from // { holds: 'is at least', fails: 'is below' }
 * ```
 */
export function mergeLexicon(base: Lexicon, input: LexiconInput): Lexicon {
	const from = base.comparisons
	const over = input.comparisons
	return Object.freeze({
		comparisons: Object.freeze({
			equals: Object.freeze({ ...from.equals, ...over?.equals }),
			not: Object.freeze({ ...from.not, ...over?.not }),
			above: Object.freeze({ ...from.above, ...over?.above }),
			below: Object.freeze({ ...from.below, ...over?.below }),
			from: Object.freeze({ ...from.from, ...over?.from }),
			to: Object.freeze({ ...from.to, ...over?.to }),
			any: Object.freeze({ ...from.any, ...over?.any }),
			none: Object.freeze({ ...from.none, ...over?.none }),
			between: Object.freeze({ ...from.between, ...over?.between }),
			outside: Object.freeze({ ...from.outside, ...over?.outside }),
		}),
		checks: Object.freeze({ ...base.checks, ...input.checks }),
		rules: Object.freeze({ ...base.rules, ...input.rules }),
		breaches: Object.freeze({ ...base.breaches, ...input.breaches }),
		verdicts: Object.freeze({ ...base.verdicts, ...input.verdicts }),
		aggregations: Object.freeze({ ...base.aggregations, ...input.aggregations }),
		faults: Object.freeze({ ...base.faults, ...input.faults }),
		expected: Object.freeze({ ...base.expected, ...input.expected }),
		received: Object.freeze({ ...base.received, ...input.received }),
		constraints: Object.freeze({ ...base.constraints, ...input.constraints }),
		lengths: Object.freeze({ ...base.lengths, ...input.lengths }),
		operations: Object.freeze({ ...base.operations, ...input.operations }),
		transforms: Object.freeze({ ...base.transforms, ...input.transforms }),
		refusals: Object.freeze({ ...base.refusals, ...input.refusals }),
		neighbors: Object.freeze({ ...base.neighbors, ...input.neighbors }),
		unreadables: Object.freeze({ ...base.unreadables, ...input.unreadables }),
		causes: Object.freeze({ ...base.causes, ...input.causes }),
		eligibilities: Object.freeze({ ...base.eligibilities, ...input.eligibilities }),
		effects: Object.freeze({ ...base.effects, ...input.effects }),
		statuses: Object.freeze({ ...base.statuses, ...input.statuses }),
		dispositions: Object.freeze({ ...base.dispositions, ...input.dispositions }),
		lifecycles: Object.freeze({ ...base.lifecycles, ...input.lifecycles }),
		origins: Object.freeze({ ...base.origins, ...input.origins }),
		checkpoints: Object.freeze({ ...base.checkpoints, ...input.checkpoints }),
		values: Object.freeze({ ...base.values, ...input.values }),
		joins: Object.freeze({ ...base.joins, ...input.joins }),
		prose: Object.freeze({ ...base.prose, ...input.prose }),
		agreements: Object.freeze({
			be: Object.freeze({ ...base.agreements.be, ...input.agreements?.be }),
			do: Object.freeze({ ...base.agreements.do, ...input.agreements?.do }),
		}),
		counts: Object.freeze({
			'result.count': Object.freeze({
				...base.counts['result.count'],
				...input.counts?.['result.count'],
			}),
			'result.applied': Object.freeze({
				...base.counts['result.applied'],
				...input.counts?.['result.applied'],
			}),
			'result.derived': Object.freeze({
				...base.counts['result.derived'],
				...input.counts?.['result.derived'],
			}),
			'result.facts': Object.freeze({
				...base.counts['result.facts'],
				...input.counts?.['result.facts'],
			}),
			'fact.listed': Object.freeze({
				...base.counts['fact.listed'],
				...input.counts?.['fact.listed'],
			}),
		}),
		links: Object.freeze({
			copulas: Object.freeze([...(input.links?.copulas ?? base.links.copulas)]),
			participles: Object.freeze([...(input.links?.participles ?? base.links.participles)]),
			verbs: Object.freeze([...(input.links?.verbs ?? base.links.verbs)]),
		}),
		cues: Object.freeze({
			met: Object.freeze([...(input.cues?.met ?? base.cues.met)]),
			unmet: Object.freeze([...(input.cues?.unmet ?? base.cues.unmet)]),
			unread: Object.freeze([...(input.cues?.unread ?? base.cues.unread)]),
			approved: Object.freeze([...(input.cues?.approved ?? base.cues.approved)]),
			denied: Object.freeze([...(input.cues?.denied ?? base.cues.denied)]),
			submitted: Object.freeze([...(input.cues?.submitted ?? base.cues.submitted)]),
		}),
		frames: Object.freeze({ ...base.frames, ...input.frames }),
		limits: Object.freeze({ ...base.limits, ...input.limits }),
		missing: input.missing ?? base.missing,
	})
}

/** Scans a cue phrase table keyed by `keys` (defaults to `CheckState` keys: `met`, `unmet`, `unread`). */
export function scanCues(
	prefix: readonly string[],
	input: unknown,
	keys: readonly string[] = ['met', 'unmet', 'unread'],
): readonly string[] {
	if (!isRecord(input)) return [`${renderPath(prefix)} is not a table of cues`]
	return Object.entries(input).flatMap(([state, list]) => {
		if (!keys.includes(state)) {
			return [`${renderPath([...prefix, state])} is not one of ${keys.join(', ')}`]
		}
		if (!isArray(list)) return [`${renderPath([...prefix, state])} is not a list of cue words`]
		return list.flatMap((entry, index) =>
			scanWord(renderPath([...prefix, state, String(index)]), entry),
		)
	})
}

/**
 * Merges one table over another, entry by entry.
 *
 * @param base - The table that supplies every entry the incoming one leaves out
 * @param incoming - The table whose entries win
 * @returns A fresh, frozen table, or `undefined` when neither is given
 *
 * @example
 * ```ts
 * import { mergeTable } from '@orkestrel/interpret'
 *
 * mergeTable({ cost: 'Cost', age: 'Age' }, { cost: 'Price' }) // { cost: 'Price', age: 'Age' }
 * mergeTable() // undefined
 * ```
 */
export function mergeTable<T>(
	base?: Readonly<Record<string, T>>,
	incoming?: Readonly<Record<string, T>>,
): Readonly<Record<string, T>> | undefined {
	return base === undefined && incoming === undefined
		? undefined
		: Object.freeze({ ...base, ...incoming })
}

/**
 * Merges one glossary over another, word by word, so a domain's words build on earlier ones.
 *
 * @remarks
 * The incoming word wins in every table, and each other word stands. A unit's format is one word,
 * and so is each phrase of a phrase table.
 *
 * @param base - The glossary that supplies every word the incoming one leaves out
 * @param incoming - The glossary whose words win
 * @returns A fresh, frozen glossary that shares no table with either
 *
 * @example
 * ```ts
 * import { mergeGlossary } from '@orkestrel/interpret'
 *
 * mergeGlossary({ labels: { cost: 'Cost' } }, { labels: { age: 'Age' }, units: { age: 'year' } })
 * // { labels: { cost: 'Cost', age: 'Age' }, units: { age: 'year' } }
 * ```
 */
export function mergeGlossary(base: Glossary, incoming: Glossary): Glossary {
	const shorts = mergeTable(base.shorts, incoming.shorts)
	const leads = mergeTable(base.leads, incoming.leads)
	const agreements = mergeTable(base.agreements, incoming.agreements)
	const mergedLabels = Object.freeze({ ...base.labels, ...incoming.labels })
	const rawHeads = mergeTable(base.heads, incoming.heads)
	const headEntries =
		rawHeads === undefined
			? []
			: Object.entries(rawHeads).filter(([key, head]) => {
					const label = findWord(mergedLabels, key)
					return label !== undefined && findPhraseSpans(label, head).length > 0
				})
	const heads =
		headEntries.length === 0 ? undefined : Object.freeze(Object.fromEntries(headEntries))
	const questions = mergeTable(base.questions, incoming.questions)
	const guides = mergeTable(base.guides, incoming.guides)
	const senses = mergeTable(base.senses, incoming.senses)
	const cues =
		base.cues === undefined && incoming.cues === undefined
			? undefined
			: Object.freeze(
					Object.fromEntries(
						(['met', 'unmet', 'unread'] as const).flatMap((state) => {
							const merged = [
								...new Set([...(base.cues?.[state] ?? []), ...(incoming.cues?.[state] ?? [])]),
							]
							return merged.length === 0 ? [] : [[state, Object.freeze(merged)]]
						}),
					),
				)
	const units = mergeTable(base.units, incoming.units)
	const values = mergeTable(base.values, incoming.values)
	const formats = mergeTable(base.formats, incoming.formats)
	const predicates = mergeTable(base.predicates, incoming.predicates)
	const scopes = mergeTable(base.scopes, incoming.scopes)
	const phrases = mergeTable(base.phrases, incoming.phrases)
	const templates = mergeTable(base.templates, incoming.templates)
	const under = new Map(Object.entries(base.phrases ?? {}))
	const over = new Map(Object.entries(incoming.phrases ?? {}))
	return Object.freeze({
		labels: mergedLabels,
		...(shorts === undefined ? {} : { shorts }),
		...(leads === undefined ? {} : { leads }),
		...(agreements === undefined ? {} : { agreements }),
		...(heads === undefined ? {} : { heads }),
		...(questions === undefined ? {} : { questions }),
		...(guides === undefined ? {} : { guides }),
		...(senses === undefined ? {} : { senses }),
		...(cues === undefined ? {} : { cues }),
		...(units === undefined ? {} : { units }),
		...(values === undefined ? {} : { values }),
		...(formats === undefined
			? {}
			: {
					formats: Object.freeze(
						Object.fromEntries(
							Object.entries(formats).map(([unit, format]) => [unit, Object.freeze({ ...format })]),
						),
					),
				}),
		...(predicates === undefined ? {} : { predicates }),
		...(scopes === undefined ? {} : { scopes }),
		...(phrases === undefined
			? {}
			: {
					phrases: Object.freeze(
						Object.fromEntries(
							Object.entries(phrases).map(([name, words]) => [
								name,
								mergeTable(under.get(name), over.get(name)) ?? words,
							]),
						),
					),
				}),
		...(templates === undefined ? {} : { templates }),
	})
}

/**
 * Scans a frame-variant table for unknown frames, empty pools, malformed templates, unoffered
 * slots, omitted required slots, and frames that cannot rotate.
 *
 * @remarks
 * Every pool entry must be a single-line non-empty string that names every slot listed in
 * {@link FRAME_SLOTS} for its frame and names no slot outside that list. `'value.quoted'` is
 * refused because quote marks cannot rotate across ordinals; override `frames['value.quoted']` in
 * `lexicon` instead. Nothing the input holds throws.
 *
 * @param input - The frame-variant table to scan
 * @returns One string per finding, empty when the table stands
 *
 * @example
 * ```ts
 * import { scanVariants } from '@orkestrel/interpret'
 *
 * scanVariants({ 'fact.equal': ['{{label}} is {{actual}}'] }) // []
 * scanVariants({ 'fact.equal': ['{{label}}'] })
 * // ['variants."fact.equal".0 omits the required slot "actual"']
 * ```
 */
export function scanVariants(input: unknown): readonly string[] {
	const owned = attempt(() => cloneJSONRecord(input))
	if (!isSuccess(owned)) {
		return [`The frame variants are not plain data: ${errorToMessage(owned.error)}`]
	}
	return Object.entries(owned.value).flatMap(([id, pool]) => {
		const framePath = renderPath(['variants', id])
		if (!isFrameName(id)) return [`${framePath} is not a frame of the lexicon`]
		if (id === 'value.quoted') {
			return [
				`${framePath} does not support variant rotation; override frames."value.quoted" in lexicon instead`,
			]
		}
		if (!isArray(pool) || pool.length === 0) {
			return [`${framePath} is not a non-empty list of frames`]
		}
		const required = FRAME_SLOTS[id]
		const offered = collectFrameSlots(id)
		return pool.flatMap((frame, index) => {
			const place = renderPath(['variants', id, String(index)])
			const wordFindings = scanWord(place, frame)
			if (!isString(frame)) return wordFindings
			const unoffered = scanSlots(place, frame, offered)
			const present = new Set(collectSlots(frame))
			const omitted = required
				.filter((slot) => !present.has(slot))
				.map((slot) => `${place} omits the required slot ${preview(slot)}`)
			return [...wordFindings, ...unoffered, ...omitted]
		})
	})
}

/**
 * Resolves an optional discourse register name to a validated {@link NarratorRegister}, defaulting
 * to `'standard'`.
 *
 * @param register - The register name to validate; defaults to `'standard'` when omitted
 * @returns The validated register
 * @throws {@link InterpretError} `'LEXICON'` when `register` is not a shipped {@link NarratorRegister}
 *
 * @example
 * ```ts
 * import { resolveRegister } from '@orkestrel/interpret'
 *
 * resolveRegister() // 'standard'
 * resolveRegister('plain') // 'plain'
 * ```
 */
export function resolveRegister(register?: NarratorRegister): NarratorRegister {
	if (register === undefined) return 'standard'
	if (isNarratorRegister(register)) return register
	const finding = `register ${preview(register)} is not one of ${NARRATOR_REGISTERS.join(', ')}`
	throw new InterpretError('LEXICON', `Register is malformed: ${finding}`, { findings: [finding] })
}

/**
 * Resolves the general words from an optional override, a discourse register, and the shipped
 * words.
 *
 * @param input - The override; none when absent
 * @param register - The discourse register merged beneath `input`. Default: `'standard'`
 * @returns The complete lexicon, which owns its words
 * @throws {@link InterpretError} `'LEXICON'` when `register` is unknown or {@link scanLexicon} finds anything
 *
 * @example
 * ```ts
 * import { resolveLexicon } from '@orkestrel/interpret'
 *
 * resolveLexicon({ missing: 'is unknown' }).missing // 'is unknown'
 * resolveLexicon(undefined, 'concise').verdicts.met // 'passed'
 * ```
 */
export function resolveLexicon(input?: LexiconInput, register?: NarratorRegister): Lexicon {
	const preset = resolveRegister(register)
	const base =
		preset === 'standard'
			? DEFAULT_LEXICON
			: mergeLexicon(DEFAULT_LEXICON, REGISTER_LEXICONS[preset])
	if (input === undefined) return base
	const owned = attempt(() => cloneJSONValue(input))
	const read: unknown = isSuccess(owned) ? owned.value : input
	if (isSuccess(owned) && isLexiconInput(read)) return mergeLexicon(base, read)
	const findings = scanLexicon(read)
	throw new InterpretError('LEXICON', `Lexicon is malformed: ${findings.join(', ')}`, { findings })
}

/**
 * Resolves the deterministic frame-variant pools from an optional caller table, a discourse
 * register, and optional explicit lexicon frame overrides.
 *
 * @remarks
 * Any frame explicitly overridden in `overrides` suppresses the register's built-in pool for that
 * frame unless `input` explicitly provides a pool for it, preserving the precedence
 * explicit `variants` > explicit `lexicon.frames` > register `variants`.
 *
 * @param input - Caller frame-variant pools that replace the register's pool per frame
 * @param register - The discourse register whose pools sit beneath `input`. Default: `'standard'`
 * @param overrides - Explicit `lexicon.frames` entries that take precedence over register pools
 * @returns A frozen frame-variant table whose pools own their templates
 * @throws {@link InterpretError} `'LEXICON'` when `register` is unknown or {@link scanVariants} finds anything
 *
 * @example
 * ```ts
 * import { resolveVariants } from '@orkestrel/interpret'
 *
 * resolveVariants(undefined, 'standard') // {}
 * resolveVariants({ 'fact.equal': ['{{label}} is {{actual}}'] })['fact.equal'] // ['{{label}} is {{actual}}']
 * ```
 */
export function resolveVariants(
	input?: FramePool,
	register?: NarratorRegister,
	overrides?: LexiconInput['frames'],
): FramePool {
	const preset = resolveRegister(register)
	const rawBase = REGISTER_VARIANTS[preset]
	const base = isRecord(overrides)
		? Object.freeze(
				Object.fromEntries(Object.entries(rawBase).filter(([id]) => !Object.hasOwn(overrides, id))),
			)
		: rawBase
	if (input === undefined) return base
	const owned = attempt(() => cloneJSONValue(input))
	const read: unknown = isSuccess(owned) ? owned.value : input
	if (!isSuccess(owned) || !isFramePool(read)) {
		const findings = scanVariants(read)
		throw new InterpretError('LEXICON', `Frame variants are malformed: ${findings.join(', ')}`, {
			findings,
		})
	}
	const merged = Object.entries({ ...base, ...read }).flatMap<
		readonly [FrameName, readonly string[]]
	>(([id, pool]) => (isFrameName(id) && isArray(pool) ? [[id, Object.freeze([...pool])]] : []))
	return Object.freeze(Object.fromEntries(merged))
}

/**
 * Selects one template per frame from a {@link FramePool} deterministically by
 * `ordinal % pool.length`.
 *
 * @param variants - The frame-variant pools to select from
 * @param ordinal - The structural ordinal selecting each pool entry
 * @returns A frozen partial frame map assignable to `LexiconInput['frames']`
 *
 * @example
 * ```ts
 * import { selectFrames } from '@orkestrel/interpret'
 *
 * selectFrames({ 'fact.equal': ['{{label}} is {{actual}}', '{{label}}: {{actual}}'] }, 1)
 * // { 'fact.equal': '{{label}}: {{actual}}' }
 * ```
 */
export function selectFrames(
	variants: FramePool,
	ordinal: number,
): Readonly<Partial<Record<FrameName, string>>> {
	const index = isFiniteNumber(ordinal) ? Math.abs(Math.trunc(ordinal)) : 0
	const entries = Object.entries(variants).flatMap<readonly [FrameName, string]>(([id, pool]) => {
		if (!isFrameName(id) || !isArray(pool) || pool.length === 0) return []
		const selected = pool[index % pool.length]
		return isString(selected) ? [[id, selected]] : []
	})
	return Object.freeze(Object.fromEntries(entries))
}

/**
 * Resolves the domain's words from a glossary.
 *
 * @param input - The glossary; one with no word when absent
 * @returns The glossary, which owns its words
 * @throws {@link InterpretError} `'GLOSSARY'` when {@link scanGlossary} finds anything
 *
 * @example
 * ```ts
 * import { resolveGlossary } from '@orkestrel/interpret'
 *
 * resolveGlossary({ labels: { cost: 'Cost' } }).labels.cost // 'Cost'
 * resolveGlossary({ labels: { cost: '' } }) // throws InterpretError('GLOSSARY')
 * ```
 */
export function resolveGlossary(input?: Glossary): Glossary {
	const owned = attempt(() => cloneJSONValue(input ?? { labels: {} }))
	const read: unknown = isSuccess(owned) ? owned.value : input
	if (isSuccess(owned) && isGlossary(read)) return read
	const findings = scanGlossary(read)
	throw new InterpretError('GLOSSARY', `Glossary is malformed: ${findings.join(', ')}`, {
		findings,
	})
}

/**
 * Resolves the locale numbers and lists print in.
 *
 * @param locale - The language tag. Default: `'en-US'`
 * @returns The language tag
 * @throws {@link InterpretError} `'LEXICON'` when the host does not read the tag
 *
 * @example
 * ```ts
 * import { resolveLocale } from '@orkestrel/interpret'
 *
 * resolveLocale() // 'en-US'
 * resolveLocale('not a tag') // throws InterpretError('LEXICON')
 * ```
 */
export function resolveLocale(locale: string = DEFAULT_LOCALE): string {
	const read = attempt(() => Intl.getCanonicalLocales(locale))
	if (isSuccess(read) && read.value.length === 1) return locale
	const finding = `The locale ${preview(locale)} is not a language tag`
	throw new InterpretError('LEXICON', finding, { findings: [finding] })
}

/**
 * Resolves the number formatters a narrator calls, by unit.
 *
 * @param input - The formatters; none when absent. A member that is no function is left out
 * @returns The formatters, which a later change to the input leaves as they are
 * @throws {@link InterpretError} `'GLOSSARY'` when the input or a member cannot be read
 *
 * @example
 * ```ts
 * import { resolveFormatters } from '@orkestrel/interpret'
 *
 * resolveFormatters({ acre: (value) => `${String(value)} ac` }).get('acre')?.(5) // '5 ac'
 * ```
 */
export function resolveFormatters(
	input?: NarratorOptions['formatters'],
): ReadonlyMap<string, NarratorFormatter> {
	const read = attempt(
		() => new Map(Object.entries(input ?? {}).filter(([, formatter]) => isFunction(formatter))),
	)
	if (isSuccess(read)) return read.value
	const finding = 'formatters cannot be read'
	throw new InterpretError('GLOSSARY', `Narrator options are malformed: ${finding}`, {
		findings: [finding],
	})
}

/** Builds an {@link InterpretError} from an `@orkestrel/contract` {@link OptionFault}. */
export function buildOptionError(fault: OptionFault, words = false): InterpretError {
	const message =
		fault.reason === 'record'
			? 'Options must be a record'
			: fault.reason === 'read'
				? `${fault.key ?? 'options'} cannot be read`
				: fault.reason === 'unknown'
					? `Unknown option key ${preview(fault.key)}`
					: fault.reason === 'missing'
						? `Missing required option ${preview(fault.key)}`
						: `Invalid option ${preview(fault.key)}${fault.limit === undefined ? '' : ` (${fault.limit})`}`
	if (words) {
		if (fault.reason === 'read') {
			const key = fault.key
			if (key === 'glossary' || key === 'formatters') {
				const finding = `${key} cannot be read`
				return new InterpretError('GLOSSARY', `Narrator options are malformed: ${finding}`, {
					findings: [finding],
				})
			}
			if (
				key === undefined ||
				key === 'lexicon' ||
				key === 'locale' ||
				key === 'register' ||
				key === 'variants'
			) {
				const target = key ?? 'lexicon'
				const finding = `${target} cannot be read`
				return new InterpretError('LEXICON', `Narrator options are malformed: ${finding}`, {
					findings: [finding],
				})
			}
		}
		if (fault.reason === 'invalid') {
			const key = fault.key
			if (key === 'glossary' || key === 'formatters') {
				return new InterpretError('GLOSSARY', message, { findings: [message], faults: [fault] })
			}
			if (key === 'lexicon' || key === 'locale' || key === 'register' || key === 'variants') {
				return new InterpretError('LEXICON', message, { findings: [message], faults: [fault] })
			}
		}
	}
	return new InterpretError('OPTIONS', message, {
		faults: [fault],
		...(fault.cause === undefined ? {} : { cause: fault.cause }),
	})
}

/** Determines whether a value is a record of string values (`Record<string, string>`). */
export function matchesStringMap(value: unknown): value is Readonly<Record<string, string>> {
	return isRecord(value) && Object.values(value).every(isString)
}

/** Resolves and validates `InterpretOptions`, refusing invalid keys and `context` + `history` conflicts. */
export function resolveInterpretOptions(options?: InterpretOptions) {
	return resolveOptions(
		options,
		{
			recipes: optionalOption((value): value is readonly Recipe[] => isArray(value)),
			context: optionalOption(
				(value): value is InterpretContextInterface =>
					isObject(value) &&
					isFunction(Reflect.get(value, 'previous')) &&
					isFunction(Reflect.get(value, 'add')) &&
					isFunction(Reflect.get(value, 'clear')) &&
					isFunction(Reflect.get(value, 'destroy')),
			),
			normalizer: optionalOption(
				(value): value is NormalizerInterface =>
					isObject(value) && isFunction(Reflect.get(value, 'normalize')),
			),
			extractor: optionalOption(
				(value): value is ExtractorInterface =>
					isObject(value) && isFunction(Reflect.get(value, 'extract')),
			),
			clarifier: optionalOption(
				(value): value is ClarifierInterface =>
					isObject(value) && isFunction(Reflect.get(value, 'clarify')),
			),
			formatter: optionalOption(
				(value): value is FormatterInterface =>
					isObject(value) && isFunction(Reflect.get(value, 'format')),
			),
			generator: optionalOption(
				(value): value is GeneratorInterface =>
					isObject(value) && isFunction(Reflect.get(value, 'generate')),
			),
			floor: defaultOption(
				(value): value is number => isFiniteNumber(value) && value >= 0 && value <= 1,
				DEFAULT_INTERPRET_FLOOR,
			),
			history: optionalOption(isNonNegativeInteger),
			numbers: optionalOption(isNumberScanOptions),
			narrator: optionalOption((value): value is NarratorOptions => isRecord(value)),
			on: optionalOption((value): value is EmitterHooks<InterpretEventMap> => isRecord(value)),
			error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
			layout: optionalOption(
				(value): value is boolean | InterpretLayoutOptions =>
					isBoolean(value) || isInterpretLayoutOptions(value),
			),
		},
		{
			door: 'Interpret',
			refuse: (fault) => buildOptionError(fault),
			check: (resolved) => {
				if (resolved.context !== undefined && resolved.history !== undefined) {
					throw new InterpretError(
						'OPTIONS',
						'Invalid option "history" (cannot be combined with "context")',
						{
							faults: [
								{
									reason: 'invalid',
									path: ['history'],
									key: 'history',
									limit: 'cannot be combined with context',
									received: resolved.history,
								},
							],
						},
					)
				}
			},
		},
	)
}

/** Resolves and validates per-turn `InterpretTurnOptions`. */
export function resolveInterpretTurnOptions(options?: InterpretTurnOptions) {
	return resolveOptionFields(
		options,
		{
			previous: optionalOption((_value): _value is unknown => true),
			numbers: optionalOption(isNumberScanOptions),
			layout: optionalOption(
				(value): value is boolean | InterpretLayoutOptions =>
					isBoolean(value) || isInterpretLayoutOptions(value),
			),
		},
		{ door: 'Interpret.interpret', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `InterpretContextOptions`, rejecting invalid or `NaN` `history` values. */
export function resolveInterpretContextOptions(options?: InterpretContextOptions) {
	return resolveOptionFields(
		options,
		{
			session: optionalOption(isString),
			history: optionalOption(isNonNegativeInteger),
			snapshot: optionalOption(isInterpretContextSnapshot),
			on: optionalOption((value): value is EmitterHooks<InterpretContextEventMap> =>
				isRecord(value),
			),
			error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
		},
		{ door: 'InterpretContext', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves `NarratorOptions`, preserving `'LEXICON'` and `'GLOSSARY'` fault codes and single-read semantics. */
export function resolveNarratorOptions(options?: NarratorOptions) {
	return resolveOptionFields(
		options,
		{
			lexicon: optionalOption((_value): _value is unknown => true),
			glossary: optionalOption((_value): _value is unknown => true),
			formatters: optionalOption((_value): _value is unknown => true),
			locale: optionalOption((_value): _value is unknown => true),
			register: optionalOption((_value): _value is unknown => true),
			variants: optionalOption((_value): _value is unknown => true),
			minimal: optionalOption(isBoolean),
		},
		{ door: 'Narrator', refuse: (fault) => buildOptionError(fault, true) },
	)
}

/** Resolves and validates `NarratorVerifyOptions`. */
export function resolveNarratorVerifyOptions(options?: NarratorVerifyOptions) {
	return resolveOptionFields(
		options,
		{
			subject: optionalOption((value): value is Readonly<Record<string, unknown>> =>
				isRecord(value),
			),
			labels: defaultOption(isBoolean, true),
			strict: optionalOption(isBoolean),
			detail: optionalOption(
				literalOf(ACCOUNT_ROLES.length > 0 ? ['line', 'reasons', 'full'] : []),
			),
		},
		{ door: 'Narrator.verify', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `FamilyNarratorOptions`. */
export function resolveFamilyNarratorOptions(options?: FamilyNarratorOptions) {
	return resolveOptionFields(
		options,
		{
			lexicon: optionalOption(
				(value): value is Lexicon => isRecord(value) && Object.hasOwn(value, 'frames'),
			),
			glossary: optionalOption(
				(value): value is Glossary => isRecord(value) && Object.hasOwn(value, 'labels'),
			),
			locale: defaultOption(isString, DEFAULT_LOCALE),
			units: optionalOption((value): value is ReadonlySet<string> => {
				if (!(value instanceof Set)) return false
				for (const item of value) {
					if (!isString(item)) return false
				}
				return true
			}),
		},
		{ door: 'FamilyNarrator', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `NormalizerOptions` with `defaults` defaulting to `true`. */
export function resolveNormalizerOptions(options?: NormalizerOptions) {
	return resolveOptionFields(
		options,
		{
			contractions: optionalOption(matchesStringMap),
			abbreviations: optionalOption(matchesStringMap),
			corrections: optionalOption(matchesStringMap),
			defaults: defaultOption(isBoolean, true),
			layout: optionalOption(
				(value): value is boolean | InterpretLayoutOptions =>
					isBoolean(value) || isInterpretLayoutOptions(value),
			),
		},
		{ door: 'Normalizer', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `ExtractorOptions` with `defaults` defaulting to `true`. */
export function resolveExtractorOptions(options?: ExtractorOptions) {
	return resolveOptionFields(
		options,
		{
			actions: optionalOption(matchesStringMap),
			domains: optionalOption(
				(value): value is Readonly<Record<string, readonly string[]>> =>
					isRecord(value) &&
					Object.values(value).every((items) => isArray(items) && items.every(isString)),
			),
			defaults: defaultOption(isBoolean, true),
			numbers: optionalOption(isNumberScanOptions),
		},
		{ door: 'Extractor', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `ClarifierOptions`. */
export function resolveClarifierOptions(options?: ClarifierOptions) {
	return resolveOptionFields(
		options,
		{
			floor: defaultOption(
				(value): value is number => isFiniteNumber(value) && value >= 0 && value <= 1,
				DEFAULT_INTERPRET_FLOOR,
			),
			narrator: optionalOption(isNarrator),
		},
		{ door: 'Clarifier', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `FormatterOptions` with `defaults` defaulting to `true`. */
export function resolveFormatterOptions(options?: FormatterOptions) {
	return resolveOptionFields(
		options,
		{
			verbs: optionalOption(matchesStringMap),
			narrator: optionalOption(isNarrator),
			defaults: defaultOption(isBoolean, true),
			limit: optionalOption(
				(value): value is number =>
					isFiniteNumber(value) && Number.isSafeInteger(value) && value >= 1,
			),
		},
		{ door: 'Formatter', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `RecordManagerOptions`. */
export function resolveRecordManagerOptions<TRecord extends RecordStamp = RecordStamp>(
	options: RecordManagerOptions<TRecord>,
	recordGuard?: Guard<TRecord>,
) {
	return resolveOptionFields(
		options,
		{
			entity: requiredOption(isString),
			snapshot: optionalOption((value): value is RecordSnapshot<TRecord> =>
				isRecordSnapshot(value, recordGuard),
			),
			on: optionalOption((value): value is EmitterHooks<RecordEventMap> => isRecord(value)),
			error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
		},
		{ door: 'RecordManager', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `RecipeManagerOptions`. */
export function resolveRecipeManagerOptions(options?: RecipeManagerOptions) {
	return resolveOptionFields(
		options,
		{
			recipes: optionalOption(arrayOf(isRecipe)),
			snapshot: optionalOption((value): value is RecordSnapshot<RecipeRecord> =>
				isRecordSnapshot(
					value,
					(record): record is RecipeRecord =>
						isRecord(record) &&
						isRecipe(Reflect.get(record, 'recipe')) &&
						Reflect.get(record, 'hash') === digestValue(Reflect.get(record, 'recipe')),
				),
			),
			on: optionalOption((value): value is EmitterHooks<RecordEventMap> => isRecord(value)),
			error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
		},
		{ door: 'RecipeManager', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `SubjectManagerOptions`. */
export function resolveSubjectManagerOptions(options?: SubjectManagerOptions) {
	return resolveOptionFields(
		options,
		{
			subjects: optionalOption(arrayOf(isRecord)),
			snapshot: optionalOption((value): value is RecordSnapshot<SubjectRecord> =>
				isRecordSnapshot(
					value,
					(record): record is SubjectRecord =>
						isRecord(record) &&
						isRecord(Reflect.get(record, 'subject')) &&
						Reflect.get(record, 'hash') === digestValue(Reflect.get(record, 'subject')),
				),
			),
			on: optionalOption((value): value is EmitterHooks<RecordEventMap> => isRecord(value)),
			error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
		},
		{ door: 'SubjectManager', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `DefinitionManagerOptions`. */
export function resolveDefinitionManagerOptions(options?: DefinitionManagerOptions) {
	return resolveOptionFields(
		options,
		{
			definitions: optionalOption(arrayOf(isDefinition)),
			snapshot: optionalOption((value): value is RecordSnapshot<DefinitionRecord> =>
				isRecordSnapshot(
					value,
					(record): record is DefinitionRecord =>
						isRecord(record) &&
						isDefinition(Reflect.get(record, 'definition')) &&
						Reflect.get(record, 'hash') === digestValue(Reflect.get(record, 'definition')),
				),
			),
			on: optionalOption((value): value is EmitterHooks<RecordEventMap> => isRecord(value)),
			error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
		},
		{ door: 'DefinitionManager', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `RecordOptions`. */
export function resolveRecordOptions(options?: RecordOptions) {
	return resolveOptionFields(
		options,
		{ id: optionalOption(isString) },
		{ door: 'RecordOptions', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `AccountOptions`. */
export function resolveAccountOptions(options?: AccountOptions) {
	return resolveOptionFields(
		options,
		{
			detail: defaultOption(
				literalOf(ACCOUNT_ROLES.length > 0 ? ['line', 'reasons', 'full'] : []),
				'reasons',
			),
		},
		{ door: 'renderAccount', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `ProseOptions`. */
export function resolveProseOptions(options?: ProseOptions) {
	return resolveOptionFields(
		options,
		{
			detail: defaultOption(
				literalOf(ACCOUNT_ROLES.length > 0 ? ['line', 'reasons', 'full'] : []),
				'reasons',
			),
			layout: defaultOption(literalOf(PROSE_LAYOUTS), 'paragraph'),
			aggregated: defaultOption(isBoolean, false),
			shortened: defaultOption(isBoolean, false),
		},
		{ door: 'renderProse', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Checks whether a candidate string is a valid non-empty unit token without digits or whitespace. */
/**
 * Determines whether a value is a well-formed unit token for attached-unit scanning.
 *
 * @param value - The value to check
 * @returns True if `value` is a whitespace-free unit token without digits; false otherwise
 *
 * @example
 * ```ts
 * import { matchesScanUnit } from '@orkestrel/interpret'
 *
 * matchesScanUnit('kg') // true
 * matchesScanUnit('m2') // false
 * ```
 */
export function matchesScanUnit(value: unknown): value is string {
	if (!isString(value)) return false
	const trimmed = value.trim()
	if (!/^\S+$/u.test(trimmed) || /\d/u.test(trimmed)) return false
	return trimmed.toLowerCase().replace(/\.+$/u, '').length > 0
}

/** Resolves and validates `NumberScanOptions` for `scanNumbers`. */
export function resolveNumberScanOptions(options?: NumberScanOptions): {
	readonly units: ReadonlySet<string>
	readonly signed: boolean
} {
	const defaultsSlot = Symbol.for('@orkestrel/interpret:numberScanDefaults')
	const rawDefaults: unknown = Reflect.get(resolveNumberScanOptions, defaultsSlot)
	const cachedDefaults =
		rawDefaults instanceof Map
			? rawDefaults
			: new Map<boolean, { readonly units: ReadonlySet<string>; readonly signed: boolean }>()
	if (!(rawDefaults instanceof Map)) {
		const emptyUnits: ReadonlySet<string> = Object.freeze(new Set<string>())
		cachedDefaults.set(false, Object.freeze({ units: emptyUnits, signed: false }))
		cachedDefaults.set(true, Object.freeze({ units: emptyUnits, signed: true }))
		Reflect.set(resolveNumberScanOptions, defaultsSlot, cachedDefaults)
	}
	if (options === undefined) {
		const off: { readonly units: ReadonlySet<string>; readonly signed: boolean } | undefined =
			cachedDefaults.get(false)
		if (off !== undefined) return off
	}
	if (typeof options === 'object' && options !== null && !isArray(options)) {
		const proto: unknown = Reflect.getPrototypeOf(options)
		if (proto === Object.prototype || proto === null) {
			const keys = Object.keys(options)
			if (keys.length === 0) {
				const off: { readonly units: ReadonlySet<string>; readonly signed: boolean } | undefined =
					cachedDefaults.get(false)
				if (off !== undefined) return off
			}
			if (keys.length === 1 && keys[0] === 'signed') {
				const desc = Object.getOwnPropertyDescriptor(options, 'signed')
				if (
					desc !== undefined &&
					'value' in desc &&
					(typeof desc.value === 'boolean' || desc.value === undefined)
				) {
					const cached:
						| { readonly units: ReadonlySet<string>; readonly signed: boolean }
						| undefined = cachedDefaults.get(desc.value === true)
					if (cached !== undefined) return cached
				}
			}
		}
	}
	const raw = resolveOptionFields(
		options,
		{
			units: optionalOption(arrayOf(matchesScanUnit)),
			signed: defaultOption(isBoolean, false),
		},
		{ door: 'scanNumbers', refuse: (fault) => buildOptionError(fault, true) },
	)
	const normalized = (raw.units ?? []).map((item) => item.trim().toLowerCase().replace(/\.+$/u, ''))
	return Object.freeze({
		units: Object.freeze(new Set(normalized)),
		signed: raw.signed,
	})
}

/**
 * Resolves and validates optional `boolean | InterpretLayoutOptions` for `Normalizer` and `Interpret`.
 *
 * @param options - Caller layout toggle or option object
 * @returns Normalized {@link InterpretLayoutOptions} when enabled, or `undefined` when disabled
 *
 * @example
 * ```ts
 * import { resolveInterpretLayoutOptions } from '@orkestrel/interpret'
 *
 * resolveInterpretLayoutOptions(true) // {}
 * resolveInterpretLayoutOptions(false) // undefined
 * ```
 */
export function resolveInterpretLayoutOptions(
	options?: boolean | InterpretLayoutOptions,
): InterpretLayoutOptions | undefined {
	if (options === undefined || options === false) return undefined
	if (options === true) return Object.freeze({})
	return resolveOptionFields(
		options,
		{
			tab: optionalOption((value): value is number => isNonNegativeInteger(value) && value >= 1),
			interrupted: optionalOption(isBoolean),
		},
		{ door: 'InterpretLayout', refuse: (fault) => buildOptionError(fault) },
	)
}

/**
 * Resolves and validates `DeclarationScanOptions` for `scanDeclarations`.
 *
 * @param options - Caller declaration scan configuration
 * @returns Resolved numeric scan options, optional tab width, and interrupted admission flag
 *
 * @example
 * ```ts
 * import { resolveDeclarationScanOptions } from '@orkestrel/interpret'
 *
 * resolveDeclarationScanOptions({ units: ['kg'], signed: true }).interrupted // false
 * ```
 */
export function resolveDeclarationScanOptions(options?: DeclarationScanOptions): {
	readonly numbers: NumberScanOptions | undefined
	readonly tab: number | undefined
	readonly interrupted: boolean
} {
	const slot = Symbol.for('@orkestrel/interpret:declarationScanDefaults')
	const existing: unknown = Reflect.get(resolveDeclarationScanOptions, slot)
	const settled =
		existing instanceof Map
			? existing
			: new Map<string, ReturnType<typeof resolveDeclarationScanOptions>>(
					[false, true].flatMap((signed) =>
						[false, true].map((interrupted) => [
							`${signed} ${interrupted}`,
							Object.freeze({ numbers: Object.freeze({ signed }), tab: undefined, interrupted }),
						]),
					),
				)
	if (!(existing instanceof Map)) Reflect.set(resolveDeclarationScanOptions, slot, settled)
	// The shape most callers pass: a plain record of nothing but the two switches.
	const switches = attempt(() => {
		if (options === undefined) return 'false false'
		const proto: unknown = Reflect.getPrototypeOf(options)
		if (proto !== Object.prototype && proto !== null) return undefined
		if (!Reflect.ownKeys(options).every((key) => key === 'signed' || key === 'interrupted')) {
			return undefined
		}
		const values = ['signed', 'interrupted'].map((key) => {
			const field = Object.getOwnPropertyDescriptor(options, key)
			if (field === undefined) return false
			if (!('value' in field)) return undefined
			const value: unknown = Reflect.get(options, key)
			return value === undefined ? false : value
		})
		return values.every(isBoolean) ? values.join(' ') : undefined
	})
	const known: ReturnType<typeof resolveDeclarationScanOptions> | undefined =
		isSuccess(switches) && switches.value !== undefined ? settled.get(switches.value) : undefined
	if (known !== undefined) return known
	const raw = resolveOptionFields(
		options,
		{
			units: optionalOption(arrayOf(matchesScanUnit)),
			signed: defaultOption(isBoolean, false),
			tab: optionalOption((value): value is number => isNonNegativeInteger(value) && value >= 1),
			interrupted: defaultOption(isBoolean, false),
		},
		{ door: 'scanDeclarations', refuse: (fault) => buildOptionError(fault, true) },
	)
	// Frozen through, so `NumberReader` resolves these settings once for a whole document.
	const numbers = Object.freeze(
		pickDefined({
			units: raw.units === undefined ? undefined : Object.freeze([...raw.units]),
			signed: raw.signed,
		}),
	)
	return Object.freeze({ numbers, tab: raw.tab, interrupted: raw.interrupted })
}

/** Resolves and validates `ReadbackOptions` for `scanAccountNarration`. */
export function resolveReadbackOptions(options?: ReadbackOptions) {
	const raw = resolveOptionFields(
		options,
		{
			lexicon: optionalOption((_value): _value is unknown => true),
			glossary: optionalOption((_value): _value is unknown => true),
			formatters: optionalOption((_value): _value is unknown => true),
			locale: optionalOption((_value): _value is unknown => true),
			register: optionalOption((_value): _value is unknown => true),
			variants: optionalOption((_value): _value is unknown => true),
			minimal: optionalOption(isBoolean),
			subject: optionalOption((value): value is Readonly<Record<string, unknown>> =>
				isRecord(value),
			),
			labels: optionalOption(isBoolean),
			strict: optionalOption(isBoolean),
			detail: optionalOption(
				literalOf(ACCOUNT_ROLES.length > 0 ? ['line', 'reasons', 'full'] : []),
			),
		},
		{ door: 'scanAccountNarration', refuse: (fault) => buildOptionError(fault, true) },
	)
	if (raw.register !== undefined && !isNarratorRegister(raw.register)) {
		throw buildOptionError(
			{ reason: 'invalid', path: ['register'], key: 'register', received: raw.register },
			true,
		)
	}
	const register = raw.register === undefined ? undefined : resolveRegister(raw.register)
	if (raw.locale !== undefined && !isString(raw.locale)) {
		throw buildOptionError(
			{ reason: 'invalid', path: ['locale'], key: 'locale', received: raw.locale },
			true,
		)
	}
	const locale = raw.locale === undefined ? undefined : resolveLocale(raw.locale)
	const ownedLexicon =
		raw.lexicon === undefined ? undefined : attempt(() => cloneJSONValue(raw.lexicon))
	if (ownedLexicon !== undefined && !isSuccess(ownedLexicon)) {
		const finding = `The lexicon is not plain data: ${errorToMessage(ownedLexicon.error)}`
		throw new InterpretError('LEXICON', `Lexicon is malformed: ${finding}`, {
			findings: [finding],
		})
	}
	const clonedLexicon =
		ownedLexicon !== undefined && isSuccess(ownedLexicon) ? ownedLexicon.value : undefined
	const lexicon =
		clonedLexicon !== undefined && isLexiconInput(clonedLexicon) ? clonedLexicon : undefined
	if (clonedLexicon !== undefined && lexicon === undefined) {
		const findings = scanLexicon(clonedLexicon)
		throw new InterpretError('LEXICON', `Lexicon is malformed: ${findings.join(', ')}`, {
			findings,
		})
	}
	const ownedGlossary =
		raw.glossary === undefined ? undefined : attempt(() => cloneJSONValue(raw.glossary))
	const glossary =
		ownedGlossary !== undefined && isSuccess(ownedGlossary) && isGlossary(ownedGlossary.value)
			? ownedGlossary.value
			: undefined
	if (ownedGlossary !== undefined && glossary === undefined) {
		const candidate = isSuccess(ownedGlossary) ? ownedGlossary.value : raw.glossary
		const scanned = attempt(() => scanGlossary(candidate))
		const findings = isSuccess(scanned) ? scanned.value : ['glossary cannot be read']
		throw new InterpretError('GLOSSARY', `Glossary is malformed: ${findings.join(', ')}`, {
			findings,
		})
	}
	const ownedVariants =
		raw.variants === undefined ? undefined : attempt(() => cloneJSONValue(raw.variants))
	const variants =
		ownedVariants !== undefined && isSuccess(ownedVariants) && isFramePool(ownedVariants.value)
			? ownedVariants.value
			: undefined
	if (ownedVariants !== undefined && variants === undefined) {
		const candidate = isSuccess(ownedVariants) ? ownedVariants.value : raw.variants
		const scanned = attempt(() => scanVariants(candidate))
		const findings = isSuccess(scanned) ? scanned.value : ['variants cannot be read']
		throw new InterpretError('LEXICON', `Frame variants are malformed: ${findings.join(', ')}`, {
			findings,
		})
	}
	const readFormatters = attempt(() => {
		if (raw.formatters === undefined) return undefined
		if (!isObject(raw.formatters) || isArray(raw.formatters)) {
			throw new InterpretError(
				'GLOSSARY',
				'Narrator options are malformed: formatters is not a record',
				{ findings: ['formatters is not a record'] },
			)
		}
		return Object.fromEntries(
			Object.entries(raw.formatters).filter((entry): entry is [string, NarratorFormatter] =>
				isFunction(entry[1]),
			),
		)
	})
	if (!isSuccess(readFormatters)) {
		if (isInterpretError(readFormatters.error)) throw readFormatters.error
		const finding = 'formatters cannot be read'
		throw new InterpretError('GLOSSARY', `Narrator options are malformed: ${finding}`, {
			findings: [finding],
		})
	}
	const formatters = readFormatters.value
	return Object.freeze(
		pickDefined({
			lexicon,
			glossary,
			formatters,
			locale,
			register,
			variants,
			minimal: raw.minimal,
			subject: raw.subject,
			labels: raw.labels,
			strict: raw.strict,
			detail: raw.detail,
		}),
	)
}

// === The evidence an account owns: copies of a run's data

/**
 * Clones a field's path.
 *
 * @param field - The path
 * @returns The path, its segments in a fresh list
 *
 * @example
 * ```ts
 * import { cloneFieldPath } from '@orkestrel/interpret'
 *
 * cloneFieldPath(['seat', 'cost']) // ['seat', 'cost']
 * ```
 */
export function cloneFieldPath(field: FieldPath): FieldPath {
	return isString(field) ? field : [...field]
}

/**
 * Clones a value a check compared, so that no write to the copy reaches it.
 *
 * @remarks
 * A subject can hold anything, so a value the host cannot clone is projected to JSON, and one with
 * no JSON form is `undefined`.
 *
 * @param value - The value
 * @returns The value itself when it is a primitive, and otherwise its copy
 *
 * @example
 * ```ts
 * import { cloneEvidence } from '@orkestrel/interpret'
 *
 * cloneEvidence(['a', 'b']) // ['a', 'b']
 * cloneEvidence(Math.max) // undefined
 * ```
 */
export function cloneEvidence(value: unknown): unknown {
	if (!isObject(value) && !isFunction(value)) return value
	const copy = attempt((): unknown => structuredClone(value))
	return isSuccess(copy) ? copy.value : projectValue(value)
}

/**
 * Clones any value, deeply and safely, so that no write to the copy reaches the original.
 *
 * @remarks
 * The host clone runs first. A value it refuses (a function, a symbol, or a container holding
 * one) is copied by hand: an array, a `Date`, a `RegExp`, a `Map`, a `Set`, and a plain record
 * are rebuilt member by member, a cycle is tracked through `seen`, and a primitive, a function, a
 * symbol, or any other opaque object is kept by reference.
 *
 * @param value - The value
 * @param seen - The copies already made in this walk, by original. Default: a fresh map
 * @returns The copy of the value, or the value itself when it has no copy
 *
 * @example
 * ```ts
 * import { cloneUnknown } from '@orkestrel/interpret'
 *
 * const handler = (): number => 1
 * const copy = cloneUnknown({ handler, list: [1, 2] })
 * // { handler, list: [1, 2] }, with `handler` the same function and `list` a new array
 * ```
 */
export function cloneUnknown(
	value: unknown,
	seen: WeakMap<object, unknown> = new WeakMap(),
): unknown {
	if (!isObject(value)) return value
	const held = seen.get(value)
	if (held !== undefined) return held
	const copy = attempt((): unknown => structuredClone(value))
	if (isSuccess(copy)) return copy.value
	if (isArray(value)) {
		const items: unknown[] = []
		seen.set(value, items)
		for (const item of value) items.push(cloneUnknown(item, seen))
		return items
	}
	if (isDate(value)) return new Date(value.getTime())
	if (isRegExp(value)) return new RegExp(value.source, value.flags)
	if (isMap(value)) {
		const entries = new Map<unknown, unknown>()
		seen.set(value, entries)
		for (const [key, item] of value) entries.set(cloneUnknown(key, seen), cloneUnknown(item, seen))
		return entries
	}
	if (isSet(value)) {
		const members = new Set<unknown>()
		seen.set(value, members)
		for (const item of value) members.add(cloneUnknown(item, seen))
		return members
	}
	if (isRecord(value)) {
		const record: Record<string, unknown> = {}
		seen.set(value, record)
		for (const [key, item] of Object.entries(value)) {
			Object.defineProperty(record, key, {
				value: cloneUnknown(item, seen),
				enumerable: true,
				writable: true,
				configurable: true,
			})
		}
		return record
	}
	return value
}

/**
 * Clones an entity, keeping a value the host cannot clone by reference.
 *
 * @param entity - The entity
 * @returns A copy that shares no mutable object with it
 *
 * @example
 * ```ts
 * import { cloneEntity } from '@orkestrel/interpret'
 *
 * const handler = (): number => 1
 * cloneEntity({
 * 	name: 'seat',
 * 	value: handler,
 * 	provenance: { category: 'extracted' },
 * 	confidence: 1,
 * }).value === handler // true
 * ```
 */
export function cloneEntity(entity: Entity): Entity {
	const copy = attempt((): Entity => structuredClone(entity))
	if (isSuccess(copy)) return copy.value
	const { name, field, value, provenance, confidence, span } = entity
	return {
		name,
		...(field === undefined ? {} : { field: cloneFieldPath(field) }),
		value: cloneUnknown(value),
		provenance: { ...provenance },
		confidence,
		...(span === undefined ? {} : { span: { ...span } }),
	}
}

/**
 * Clones one audited field, keeping a value the host cannot clone by reference.
 *
 * @param record - The audited field
 * @returns A copy that shares no mutable object with it
 *
 * @example
 * ```ts
 * import { cloneFieldRecord } from '@orkestrel/interpret'
 *
 * const handler = (): number => 1
 * cloneFieldRecord({
 * 	field: 'seat',
 * 	value: handler,
 * 	provenance: { category: 'extracted' },
 * 	confidence: 1,
 * }).value === handler // true
 * ```
 */
export function cloneFieldRecord(record: FieldRecord): FieldRecord {
	const copy = attempt((): FieldRecord => structuredClone(record))
	if (isSuccess(copy)) return copy.value
	const { field, entity, value, provenance, confidence } = record
	return {
		field: cloneFieldPath(field),
		...(entity === undefined ? {} : { entity }),
		value: cloneUnknown(value),
		provenance: { ...provenance },
		confidence,
	}
}

/**
 * Clones a subject, keeping a value the host cannot clone by reference.
 *
 * @param subject - The subject
 * @returns A copy that shares no mutable object with it
 *
 * @example
 * ```ts
 * import { cloneSubject } from '@orkestrel/interpret'
 *
 * const handler = (): number => 1
 * cloneSubject({ seat: { pick: handler } }).seat // { pick: handler }, in a new record
 * ```
 */
export function cloneSubject(subject: Subject): Subject {
	const copy = attempt((): Subject => structuredClone(subject))
	if (isSuccess(copy)) return copy.value
	const seen = new WeakMap<object, unknown>()
	const held: Record<string, unknown> = {}
	for (const [key, value] of Object.entries(subject)) {
		Object.defineProperty(held, key, {
			value: cloneUnknown(value, seen),
			enumerable: true,
			writable: true,
			configurable: true,
		})
	}
	return held
}

/**
 * Clones one stage record, keeping a value the host cannot clone by reference.
 *
 * @param record - The stage record
 * @returns A copy that shares no mutable object with it
 *
 * @example
 * ```ts
 * import { cloneStageRecord } from '@orkestrel/interpret'
 *
 * cloneStageRecord({ stage: 'extract', input: 'text', output: [1], failed: false })
 * // { stage: 'extract', input: 'text', output: [1], failed: false }
 * ```
 */
export function cloneStageRecord(record: StageRecord): StageRecord {
	const copy = attempt((): StageRecord => structuredClone(record))
	if (isSuccess(copy)) return copy.value
	const { stage, input, output, failed, error } = record
	return {
		stage,
		input: cloneUnknown(input),
		output: cloneUnknown(output),
		failed,
		...(error === undefined ? {} : { error }),
	}
}

/**
 * Clones an interpretation, keeping a value the host cannot clone by reference.
 *
 * @remarks
 * Every field that holds a value of any type (an entity, an audited field, the subject, and a
 * stage's input and output) is cloned through its own helper, and every other field through
 * `cloneUnknown`.
 *
 * @param interpretation - The interpretation
 * @returns A copy that shares no mutable object with it
 *
 * @example
 * ```ts
 * import { cloneInterpretation } from '@orkestrel/interpret'
 * import type { Interpretation } from '@orkestrel/interpret'
 *
 * declare const result: Interpretation
 * cloneInterpretation(result).digest === result.digest // true
 * ```
 */
export function cloneInterpretation(interpretation: Interpretation): Interpretation {
	const copy = attempt((): Interpretation => structuredClone(interpretation))
	if (isSuccess(copy)) return copy.value
	const { entities, mappings, subject, stages, ...plain } = interpretation
	const seen = new WeakMap<object, unknown>()
	const held: Interpretation = {
		...interpretation,
		entities: entities.map(cloneEntity),
		mappings: mappings.map(cloneFieldRecord),
		stages: stages.map(cloneStageRecord),
		...(subject === undefined ? {} : { subject: cloneSubject(subject) }),
	}
	for (const [key, value] of Object.entries(plain)) {
		Reflect.set(held, key, cloneUnknown(value, seen))
	}
	return held
}

/**
 * Clones a versioned record, keeping a value the host cannot clone by reference.
 *
 * @param record - The record
 * @returns A copy that shares no mutable object with it
 *
 * @example
 * ```ts
 * import { cloneRecordStamp } from '@orkestrel/interpret'
 *
 * cloneRecordStamp({ id: 'a', version: 1, hash: 'h' }) // { id: 'a', version: 1, hash: 'h' }
 * ```
 */
export function cloneRecordStamp<TRecord extends RecordStamp>(record: TRecord): TRecord {
	const copy = attempt((): TRecord => structuredClone(record))
	if (isSuccess(copy)) return copy.value
	const held: TRecord = { ...record }
	for (const [key, value] of Object.entries(record)) Reflect.set(held, key, cloneUnknown(value))
	return held
}

/**
 * Clones the data a line was written from.
 *
 * @param source - The data
 * @returns A copy that shares no object with it
 *
 * @example
 * ```ts
 * import { cloneAccountSource } from '@orkestrel/interpret'
 *
 * cloneAccountSource({ rule: 'adult', check: { field: 'kind', operator: 'any', value: ['a'] } })
 * // { rule: 'adult', check: { field: 'kind', operator: 'any', value: ['a'] } }
 * ```
 */
export function cloneAccountSource(source: AccountSource): AccountSource {
	const { check, result, fault, refusal, failure, durability } = source
	return {
		...source,
		...(check === undefined ? {} : { check: cloneCheck(check) }),
		...(result === undefined
			? {}
			: {
					result: {
						...result,
						check: cloneCheck(result.check),
						actual: cloneEvidence(result.actual),
					},
				}),
		...(fault === undefined ? {} : { fault: structuredClone(fault) }),
		...(refusal === undefined ? {} : { refusal: cloneRefusal(refusal) }),
		...(failure === undefined
			? {}
			: { failure: { origin: failure.origin, message: failure.message } }),
		...(durability === undefined
			? {}
			: {
					durability: {
						checkpoint: durability.checkpoint,
						message: durability.message,
						...(durability.task === undefined ? {} : { task: durability.task }),
						...(durability.attempt === undefined ? {} : { attempt: durability.attempt }),
					},
				}),
	}
}

/**
 * Clones a check.
 *
 * @param check - The check
 * @returns A copy that shares no object with it
 *
 * @example
 * ```ts
 * import { cloneCheck } from '@orkestrel/interpret'
 *
 * cloneCheck({ field: 'kind', operator: 'any', value: ['a'] })
 * // { field: 'kind', operator: 'any', value: ['a'] }
 * ```
 */
export function cloneCheck(check: Check): Check {
	return { ...check, field: cloneFieldPath(check.field), value: cloneEvidence(check.value) }
}

/**
 * Clones a refusal.
 *
 * @param refusal - The refusal
 * @returns A copy that shares no object with it
 *
 * @example
 * ```ts
 * import { cloneRefusal } from '@orkestrel/interpret'
 *
 * cloneRefusal({ cause: 'unread', path: ['authority'], field: ['outcome', 'total'] })
 * // { cause: 'unread', path: ['authority'], field: ['outcome', 'total'] }
 * ```
 */
export function cloneRefusal(refusal: ReasonRefusal): ReasonRefusal {
	const { path, field, actual } = refusal
	return {
		...refusal,
		...(path === undefined ? {} : { path: [...path] }),
		...(field === undefined ? {} : { field: cloneFieldPath(field) }),
		...(actual === undefined ? {} : { actual: cloneEvidence(actual) }),
	}
}

/**
 * Clones a gap.
 *
 * @param gap - The gap
 * @returns A copy that shares no object with it
 *
 * @example
 * ```ts
 * import { cloneGlossaryGap } from '@orkestrel/interpret'
 *
 * cloneGlossaryGap({ word: 'label', field: ['seat', 'cost'] })
 * // { word: 'label', field: ['seat', 'cost'] }
 * ```
 */
export function cloneGlossaryGap(gap: GlossaryGap): GlossaryGap {
	return { ...gap, ...(gap.field === undefined ? {} : { field: cloneFieldPath(gap.field) }) }
}

// === The gaps: domain words a definition needs

/**
 * Determines whether a check compares its field as a number, so a number of that field prints.
 *
 * @param check - The check to read
 * @returns True if the comparison orders numbers or an expected value is one; false otherwise
 *
 * @example
 * ```ts
 * import { matchesNumericCheck } from '@orkestrel/interpret'
 *
 * matchesNumericCheck({ field: 'cost', operator: 'to', value: 1250 }) // true
 * matchesNumericCheck({ field: 'member', operator: 'equals', value: 'gold' }) // false
 * ```
 */
export function matchesNumericCheck(check: Check): boolean {
	switch (check.operator) {
		case 'equals':
		case 'not':
			return isNumber(check.value)
		case 'any':
		case 'none':
			return isArray(check.value) && check.value.some((entry) => isNumber(entry))
		default:
			return true
	}
}

/**
 * Determines whether a factor's source prints numbers of the field it reads: a field's own, or the
 * bounds of a range's bands.
 *
 * @param source - The source to read
 * @returns True if a number of the source's field prints; false otherwise
 *
 * @example
 * ```ts
 * import { matchesNumericSource } from '@orkestrel/interpret'
 *
 * matchesNumericSource({ origin: 'field', field: 'cost' }) // true
 * matchesNumericSource({ origin: 'range', field: 'cost', ranges: [{ value: 5 }] }) // false
 * ```
 */
export function matchesNumericSource(source: FactorSource): boolean {
	if (source.origin === 'field') return true
	return (
		source.origin === 'range' &&
		source.ranges.some(
			({ bounds }) => isFiniteNumber(bounds?.minimum) || isFiniteNumber(bounds?.maximum),
		)
	)
}

/**
 * Determines whether a factor changes the number its source gives it.
 *
 * @param factor - The factor to read
 * @returns True if the factor authors a change or a bound; false otherwise
 *
 * @example
 * ```ts
 * import { createStaticFactor } from '@orkestrel/reason'
 * import { matchesChangedFactor } from '@orkestrel/interpret'
 *
 * matchesChangedFactor(createStaticFactor('fee', 10, { transforms: [{ operation: 'round' }] })) // true
 * matchesChangedFactor(createStaticFactor('fee', 10, { transforms: [] })) // false
 * ```
 */
export function matchesChangedFactor(factor: Factor): boolean {
	return (factor.transforms ?? []).length > 0 || factor.bounds !== undefined
}

/**
 * Finds the subject's key a `has(key, value)` fact or pattern states a value of.
 *
 * @param fact - The fact or the pattern to read
 * @param pattern - If `true`, it is a deduction's premise or conclusion, whose `?` strings are
 * variables; if `false`, it is a fact, whose every term is a constant
 * @returns The key, or `undefined` when the fact has another predicate, another number of terms, or
 * a first term that is no key
 *
 * @example
 * ```ts
 * import { createFact } from '@orkestrel/reason'
 * import { findSubjectKey } from '@orkestrel/interpret'
 *
 * findSubjectKey(createFact('f', 'has', ['tier', 'gold']), true) // 'tier'
 * findSubjectKey(createFact('f', 'has', ['?key', 'gold']), true) // undefined
 * findSubjectKey(createFact('f', 'has', ['?key', 'gold']), false) // '?key'
 * ```
 */
export function findSubjectKey(fact: Fact, pattern: boolean): string | undefined {
	const [key] = fact.terms
	return fact.predicate === SUBJECT_PREDICATE &&
		fact.terms.length === 2 &&
		isString(key) &&
		!(pattern && key.startsWith('?'))
		? key
		: undefined
}

/**
 * Determines whether a definition's `has(key, value)` facts can only be its subject's fields.
 *
 * @remarks
 * A definition that states or concludes such a fact itself can mean anything by it, as a glossary
 * with a sentence for `has` can.
 *
 * @param definition - The definition to read
 * @param glossary - The domain words supplied
 * @returns True if only a subject gives the definition such a fact; false otherwise
 *
 * @example
 * ```ts
 * import { createFact, createDeductiveDefinition } from '@orkestrel/reason'
 * import { matchesSubjectKeys } from '@orkestrel/interpret'
 *
 * const pet = createFact('pet', 'has', ['alice', 'dog'])
 * matchesSubjectKeys(createDeductiveDefinition('pets', 'Pets', [pet], []), { labels: {} }) // false
 * matchesSubjectKeys(createDeductiveDefinition('pets', 'Pets', [], []), { labels: {} }) // true
 * ```
 */
export function matchesSubjectKeys(definition: DeductiveDefinition, glossary: Glossary): boolean {
	if (findWord(glossary.predicates, SUBJECT_PREDICATE) !== undefined) return false
	const concluded = definition.deductions
		.filter((deduction) => deduction.enabled !== false)
		.map((deduction) => deduction.conclusion)
	return ![...definition.facts, ...concluded].some(
		({ predicate, terms }) => predicate === SUBJECT_PREDICATE && terms.length === 2,
	)
}

/**
 * Finds the sentence a glossary gives a fact, where the sentence states the whole of it.
 *
 * @remarks
 * A sentence that leaves a term out would read alike for two facts, and one that names a position
 * past the last would print a blank.
 *
 * @param fact - The fact to find the sentence of
 * @param predicates - The sentences by predicate; none when absent
 * @returns The sentence, or `undefined` when the table holds none that names every term and no other
 *
 * @example
 * ```ts
 * import { createFact } from '@orkestrel/reason'
 * import { findFactSentence } from '@orkestrel/interpret'
 *
 * const fact = createFact('f', 'parent', ['alice', 'bob'])
 * findFactSentence(fact, { parent: '{{1}} is a parent of {{2}}' }) // '{{1}} is a parent of {{2}}'
 * findFactSentence(fact, { parent: '{{1}} is a parent' }) // undefined
 * ```
 */
export function findFactSentence(
	fact: Fact,
	predicates: Glossary['predicates'],
): string | undefined {
	const sentence = findWord(predicates, fact.predicate)
	if (sentence === undefined) return undefined
	const slots = new Set(collectSlots(sentence))
	const positions = fact.terms.map((_term, index) => String(index + 1))
	const past = [...slots].some((slot) => slot !== 'terms' && !positions.includes(slot))
	const listed = slots.has('terms') && positions.length > 0
	const whole = listed || (!slots.has('terms') && positions.every((slot) => slots.has(slot)))
	return whole && !past ? sentence : undefined
}

/**
 * Collects the gaps of the words of one fact or pattern.
 *
 * @param fact - The fact or the pattern the words are for
 * @param key - The subject's key it states a value of, as `findSubjectKey` finds it; absent for a
 * fact like any other
 * @param glossary - The domain words supplied
 * @param formats - The units that have a format
 * @returns The gaps of the field, or the gap of the predicate's sentence
 *
 * @example
 * ```ts
 * import { createFact } from '@orkestrel/reason'
 * import { collectFactGaps } from '@orkestrel/interpret'
 *
 * const fact = createFact('f', 'parent', ['alice', 'bob'])
 * collectFactGaps(fact, undefined, { labels: {} }, new Set()) // [{ word: 'predicate', id: 'parent' }]
 * ```
 */
export function collectFactGaps(
	fact: Fact,
	key: string | undefined,
	glossary: Glossary,
	formats: ReadonlySet<string>,
): readonly GlossaryGap[] {
	if (key !== undefined) {
		return collectFieldGaps(key, isNumber(fact.terms[1]), glossary, formats)
	}
	return findFactSentence(fact, glossary.predicates) === undefined
		? [{ word: 'predicate', id: fact.predicate }]
		: []
}

/**
 * Collects the gaps of one field's words.
 *
 * @param field - The field the words are for
 * @param numeric - If `true`, the field's numbers print and need a unit; if `false`, only a unit
 * the glossary names needs its format
 * @param glossary - The domain words supplied
 * @param formats - The units that have a format
 * @returns The field's gaps
 *
 * @example
 * ```ts
 * import { collectFieldGaps } from '@orkestrel/interpret'
 *
 * collectFieldGaps('cost', true, { labels: { cost: 'Cost' } }, new Set())
 * // [{ word: 'unit', field: 'cost' }]
 * ```
 */
export function collectFieldGaps(
	field: FieldPath,
	numeric: boolean,
	glossary: Glossary,
	formats: ReadonlySet<string>,
): readonly GlossaryGap[] {
	const key = formatField(field)
	const unit = findWord(glossary.units, key)
	const label: readonly GlossaryGap[] =
		findWord(glossary.labels, key) === undefined ? [{ word: 'label', field }] : []
	if (unit !== undefined) return [...label, ...collectUnitGaps(unit, formats)]
	return numeric ? [...label, { word: 'unit', field }] : label
}

/**
 * Collects the gap of one unit's format.
 *
 * @param unit - The unit a glossary names; none when absent
 * @param formats - The units that have a format
 * @returns One gap when the unit has no format
 *
 * @example
 * ```ts
 * import { collectUnitGaps } from '@orkestrel/interpret'
 *
 * collectUnitGaps('money', new Set()) // [{ word: 'format', unit: 'money' }]
 * ```
 */
export function collectUnitGaps(
	unit: string | undefined,
	formats: ReadonlySet<string>,
): readonly GlossaryGap[] {
	return unit === undefined || formats.has(unit) ? [] : [{ word: 'format', unit }]
}

/**
 * Collects the gap of one part's name.
 *
 * @param part - What the part is
 * @param named - The part's id and name
 * @returns One gap when the name is the id or is blank
 *
 * @example
 * ```ts
 * import { collectNameGaps } from '@orkestrel/interpret'
 *
 * collectNameGaps('rule', { id: 'adult', name: 'adult' })
 * // [{ word: 'name', part: 'rule', id: 'adult' }]
 * ```
 */
export function collectNameGaps(
	part: NonNullable<GlossaryGap['part']>,
	named: { readonly id: string; readonly name: string },
): readonly GlossaryGap[] {
	return named.name === named.id || named.name.trim() === ''
		? [{ word: 'name', part, id: named.id }]
		: []
}

/**
 * Filters gaps to one of each, in first-seen order.
 *
 * @param gaps - The gaps, repeats allowed
 * @returns Each gap once
 *
 * @example
 * ```ts
 * import { filterUniqueGaps } from '@orkestrel/interpret'
 *
 * filterUniqueGaps([{ word: 'unit', field: 'a' }, { word: 'unit', field: ['a'] }])
 * // [{ word: 'unit', field: 'a' }]
 * ```
 */
export function filterUniqueGaps(gaps: readonly GlossaryGap[]): readonly GlossaryGap[] {
	const keys = gaps.map((gap) =>
		canonicalize({ ...gap, field: gap.field === undefined ? undefined : formatField(gap.field) }),
	)
	const first = new Map([...keys.entries()].toReversed().map(([index, key]) => [key, index]))
	return gaps.filter((_gap, index) => first.get(keys[index] ?? '') === index)
}

/**
 * Collects every domain word some definitions need and the supplied words lack.
 *
 * @remarks
 * A disabled part needs no word, and a key an enabled rule concludes needs no label, because
 * the concluding rule's name prints in its place. A definition's value needs no unit, and a unit
 * the glossary names for it needs a format. Each variable an equation names needs a label, and each
 * predicate a fact, a premise, or a conclusion names needs a sentence.
 *
 * @param definitions - The definitions to read
 * @param glossary - The domain words supplied
 * @param formats - The units that have a format
 * @returns Each gap once
 *
 * @example
 * ```ts
 * import { createAtom, createLogicalDefinition, createRule } from '@orkestrel/reason'
 * import { collectGaps } from '@orkestrel/interpret'
 *
 * const rule = createRule('adult', [createAtom('age', 'from', 18)], createAtom('adult', 'equals', true), {
 * 	name: 'Adult applicant',
 * })
 * const definition = createLogicalDefinition('loan', 'Loan', [rule])
 * collectGaps([definition], { labels: { age: 'Age' } }, new Set())
 * // [{ word: 'unit', field: 'age' }]
 * ```
 */
export function collectGaps(
	definitions: readonly Definition[],
	glossary: Glossary,
	formats: ReadonlySet<string>,
): readonly GlossaryGap[] {
	return filterUniqueGaps(
		definitions.flatMap((definition): readonly GlossaryGap[] => {
			const name = collectNameGaps('definition', definition)
			switch (definition.reasoning) {
				case 'logical': {
					const rules = definition.rules.filter((rule) => rule.enabled !== false)
					const concluders = collectConcluders(rules)
					return [
						...name,
						...rules.flatMap((rule) => collectNameGaps('rule', rule)),
						...rules
							.flatMap((rule) => rule.premises.flatMap((premise) => extractAtoms(premise)))
							.filter(({ check }) => findConditionRules(check, concluders).length === 0)
							.flatMap(({ check }) =>
								collectFieldGaps(check.field, matchesNumericCheck(check), glossary, formats),
							),
					]
				}
				case 'quantitative': {
					const groups = definition.groups.filter((group) => group.enabled !== false)
					const factors = groups.flatMap((group) =>
						group.factors.filter((factor) => factor.enabled !== false),
					)
					return [
						...name,
						...groups.flatMap((group) => collectNameGaps('group', group)),
						...factors.flatMap((factor) => collectNameGaps('factor', factor)),
						...factors.flatMap(({ source }) =>
							source.origin === 'static'
								? []
								: collectFieldGaps(source.field, matchesNumericSource(source), glossary, formats),
						),
						...factors
							.flatMap((factor) => factor.checks ?? [])
							.flatMap((check) =>
								collectFieldGaps(check.field, matchesNumericCheck(check), glossary, formats),
							),
						...collectUnitGaps(findWord(glossary.values, definition.id), formats),
					]
				}
				case 'symbolic': {
					const targets = definition.equations.map((equation) => equation.target)
					const variables = definition.equations.flatMap(({ left, right }) => [
						...collectVariables(left),
						...collectVariables(right),
					])
					return [
						...name,
						...definition.equations.flatMap((equation) => collectNameGaps('equation', equation)),
						...[...targets, ...variables].flatMap((field) =>
							collectFieldGaps(field, false, glossary, formats),
						),
					]
				}
				case 'deductive': {
					const deductions = definition.deductions.filter(({ enabled }) => enabled !== false)
					const keyed = matchesSubjectKeys(definition, glossary)
					const patterns = deductions.flatMap(({ premises, conclusion }) => [
						...premises,
						conclusion,
					])
					return [
						...name,
						...deductions.flatMap((deduction) => collectNameGaps('deduction', deduction)),
						...definition.facts.flatMap((fact) =>
							collectFactGaps(
								fact,
								keyed ? findSubjectKey(fact, false) : undefined,
								glossary,
								formats,
							),
						),
						...patterns.flatMap((fact) =>
							collectFactGaps(
								fact,
								keyed ? findSubjectKey(fact, true) : undefined,
								glossary,
								formats,
							),
						),
					]
				}
			}
		}),
	).map((gap) => cloneGlossaryGap(gap))
}

// === The reasons: the checks that fix a rule's state

/**
 * Finds the operands that decide a connective's state.
 *
 * @remarks
 * While the operands named keep their states, no change to any other moves a settled connective.
 * The first unmet operand fixes an `and` and the first met one an `or`; without one, every
 * operand does. An unmet first operand or a met second one fixes an `implies`. An unread
 * connective names its unread operands alone: settling all of them, whichever way, settles it.
 *
 * @param operator - The connective
 * @param states - The operands' states, in order
 * @returns The deciding operands' positions, in order
 *
 * @example
 * ```ts
 * import { findDecidingOperands } from '@orkestrel/interpret'
 *
 * findDecidingOperands('and', ['met', 'unmet', 'unmet']) // [1]
 * findDecidingOperands('or', ['unmet', 'unmet']) // [0, 1]
 * ```
 */
export function findDecidingOperands(
	operator: LogicalOperator,
	states: readonly CheckState[],
): readonly number[] {
	const every = states.map((_state, index) => index)
	if (combineStates(operator, states) === 'unread') {
		return every.filter((index) => states[index] === 'unread')
	}
	switch (operator) {
		case 'and':
			return states.includes('unmet') ? [states.indexOf('unmet')] : every
		case 'or':
			return states.includes('met') ? [states.indexOf('met')] : every
		case 'implies':
			if (states[0] === 'unmet') return [0]
			return states[1] === 'met' ? [1] : every
		case 'xor':
		case 'not':
			return every
	}
}

/**
 * Finds the rule a logical definition's verdict is the outcome of.
 *
 * @remarks
 * A definition has a goal when it has one enabled rule, or when its last enabled rule reads a
 * key another enabled rule concludes. Otherwise its rules are independent, and the last one
 * decides nothing about the others.
 *
 * @param definition - The definition to read
 * @returns The goal rule, or `undefined` when the definition has none
 *
 * @example
 * ```ts
 * import { createAtom, createLogicalDefinition, createRule } from '@orkestrel/reason'
 * import { findGoalRule } from '@orkestrel/interpret'
 *
 * const adult = createRule('adult', [createAtom('age', 'from', 18)], createAtom('adult', 'equals', true))
 * const local = createRule('local', [createAtom('city', 'equals', 'Rome')], createAtom('local', 'equals', true))
 * const open = createRule('open', [createAtom('adult', 'equals', true)], createAtom('open', 'equals', true))
 * findGoalRule(createLogicalDefinition('d', 'D', [adult, open])) // open
 * findGoalRule(createLogicalDefinition('d', 'D', [adult, local])) // undefined
 * ```
 */
export function findGoalRule(definition: LogicalDefinition): Rule | undefined {
	const rules = definition.rules.filter((rule) => rule.enabled !== false)
	const last = rules.at(-1)
	if (last === undefined || rules.length === 1) return last
	const concluders = collectConcluders(rules)
	const reads = last.premises
		.flatMap((premise) => extractAtoms(premise))
		.flatMap((atom) => concluders.get(formatField(atom.check.field)) ?? [])
	return reads.some((rule) => rule !== last) ? last : undefined
}

/**
 * Finds the expression an `and` or an `or` over one operand stands for.
 *
 * @param expression - The expression to read
 * @returns The innermost expression that is no such connective
 *
 * @example
 * ```ts
 * import { createAtom, createCompound } from '@orkestrel/reason'
 * import { findSoleExpression } from '@orkestrel/interpret'
 *
 * const atom = createAtom('a', 'equals', 1)
 * findSoleExpression(createCompound('and', [createCompound('or', [atom])])) // atom
 * ```
 */
export function findSoleExpression(expression: Expression): Expression {
	if (expression.form === 'atom') return expression
	const [sole, ...rest] = expression.operands
	return sole !== undefined &&
		rest.length === 0 &&
		(expression.operator === 'and' || expression.operator === 'or')
		? findSoleExpression(sole)
		: expression
}

/**
 * Finds the rules a check on a conclusion key is a condition of.
 *
 * @remarks
 * A comparison that a key no rule concluded leaves unmet holds when one of these rules applies:
 * those whose concluded value meets it. One that such a key meets, `not` and `none`, holds when
 * none of these rules applies: those whose concluded value does not meet it.
 *
 * @param check - The check to read
 * @param concluders - The enabled rules concluding each key
 * @returns The rules, in authored order; empty when no rule's value bears on the check
 *
 * @example
 * ```ts
 * import { collectConcluders, createAtom, createRule } from '@orkestrel/reason'
 * import { findConditionRules } from '@orkestrel/interpret'
 *
 * const rule = createRule('adult', [createAtom('age', 'from', 18)], createAtom('adult', 'equals', true))
 * const check = { field: 'adult', operator: 'equals', value: true } as const
 * findConditionRules(check, collectConcluders([rule])) // [rule]
 * ```
 */
export function findConditionRules(
	check: Check,
	concluders: ReadonlyMap<string, readonly Rule[]>,
): readonly Rule[] {
	const key = formatField(check.field)
	const bearing = readClosedState(check.operator) === 'met' ? 'unmet' : 'met'
	return (concluders.get(key) ?? []).filter((rule) => {
		const settled = attempt(() =>
			settleComparison(extractConclusions(rule.conclusion)[key], check.operator, check.value),
		)
		return isSuccess(settled) && settled.value === bearing
	})
}

/**
 * Settles one expression against the checks its atoms read, in extraction order.
 *
 * @param expression - The expression to settle
 * @param checks - Every check, in the order `extractAtoms` gives the atoms
 * @param start - The position of the expression's first check. Default: `0`
 * @returns The state, the checks that fix it, and the position after its last check
 *
 * @example
 * ```ts
 * import { createAtom, createCheck, createCompound } from '@orkestrel/reason'
 * import { settleExpression } from '@orkestrel/interpret'
 *
 * const expression = createCompound('or', [createAtom('a', 'equals', 1), createAtom('b', 'equals', 1)])
 * const settled = settleExpression(expression, [
 * 	{ check: createCheck('a', 'equals', 1), state: 'unmet', actual: 2 },
 * 	{ check: createCheck('b', 'equals', 1), state: 'met', actual: 1 },
 * ])
 * settled.state // 'met'
 * settled.reasons.map((reason) => reason.check.field) // ['b']
 * ```
 */
export function settleExpression(
	expression: Expression,
	checks: readonly CheckResult[],
	start = 0,
): ExpressionResult {
	if (expression.form === 'atom') {
		const result = checks[start]
		return result === undefined
			? { state: 'unread', reasons: [], end: start + 1 }
			: { state: result.state, reasons: [{ check: expression.check, result }], end: start + 1 }
	}
	const operands = settleOperands(expression.operands, checks, start)
	const states = operands.map((operand) => operand.state)
	return {
		state: combineStates(expression.operator, states),
		reasons: findDecidingOperands(expression.operator, states).flatMap(
			(index) => operands[index]?.reasons ?? [],
		),
		end: operands.at(-1)?.end ?? start,
	}
}

/**
 * Settles expressions in order, each reading the checks after the one before it.
 *
 * @param operands - The expressions, in authored order
 * @param checks - Every check, in the order `extractAtoms` gives the atoms
 * @param start - The position of the first expression's first check. Default: `0`
 * @returns One result per expression
 *
 * @example
 * ```ts
 * import { createAtom } from '@orkestrel/reason'
 * import { settleOperands } from '@orkestrel/interpret'
 *
 * settleOperands([createAtom('a', 'equals', 1), createAtom('b', 'equals', 1)], [
 * 	{ check: createCheck('a', 'equals', 1), state: 'unmet', actual: 2 },
 * 	{ check: createCheck('b', 'equals', 1), state: 'met', actual: 1 },
 * ]).map((operand) => operand.state) // ['unmet', 'met']
 * ```
 */
export function settleOperands(
	operands: readonly Expression[],
	checks: readonly CheckResult[],
	start = 0,
): readonly ExpressionResult[] {
	const settled: ExpressionResult[] = []
	for (const operand of operands) {
		settled.push(settleExpression(operand, checks, settled.at(-1)?.end ?? start))
	}
	return settled
}

/**
 * Collects a rule's reasons: the checks that fix the state its result holds.
 *
 * @remarks
 * The rule's atoms pair with the result's checks in extraction order, and each premise is
 * settled again with `combineStates`. A result that does not pair, or whose states differ from
 * the settled ones, has no reason this rule can state. A check cited twice is collected once.
 *
 * @param rule - The rule
 * @param result - The rule's result
 * @returns The reasons, in authored order; empty when the result does not answer the rule
 *
 * @example
 * ```ts
 * import { createAtom, createRule } from '@orkestrel/reason'
 * import { collectReasons } from '@orkestrel/interpret'
 *
 * const rule = createRule('adult', [createAtom('age', 'from', 18)], createAtom('adult', 'equals', true))
 * collectReasons(rule, {
 * 	id: 'adult',
 * 	state: 'met',
 * 	premises: ['met'],
 * 	checks: [{ check: { field: 'age', operator: 'from', value: 18 }, state: 'met', actual: 30 }],
 * }).length // 1
 * ```
 */
export function collectReasons(rule: Rule, result: RuleResult): readonly RuleReason[] {
	const read = attempt(() => {
		const atoms = rule.premises.flatMap((premise) => extractAtoms(premise))
		const checks = atoms.map((atom) => atom.check)
		if (!matchesChecks(checks, result.checks)) return []
		const premises = settleOperands(rule.premises, result.checks)
		const states = premises.map((premise) => premise.state)
		const agreed =
			states.length === result.premises.length &&
			states.every((state, index) => state === result.premises[index]) &&
			combineStates('and', states) === result.state
		if (!agreed) return []
		const reasons = findDecidingOperands('and', states).flatMap(
			(index) => premises[index]?.reasons ?? [],
		)
		const keys = reasons.map((reason) => canonicalize(reason.check))
		return reasons.filter((_reason, index) => keys.indexOf(keys[index] ?? '') === index)
	})
	return isSuccess(read) ? read.value : []
}

/**
 * Finds the operand positions that minimally fix a connective's Strong Kleene state.
 *
 * @remarks
 * Mirrors {@link findDecidingOperands} except where a single settled operand fixes the connective:
 * for `and` (`unmet`), `or` (`met`), or `implies` (`unmet` antecedent alongside `met` consequent),
 * chooses the fixing operand citing the fewest distinct checks, breaking ties to the leftmost
 * authored position. Unread connectives still cite every unread operand (`T3`).
 *
 * @param operator - The logical connective
 * @param operands - The settled operand results, in authored order
 * @returns The selected operand positions, in authored order
 *
 * @example
 * ```ts
 * import { findMinimalOperands } from '@orkestrel/interpret'
 *
 * findMinimalOperands('or', [
 *   { state: 'met', reasons: [], end: 1 },
 *   { state: 'met', reasons: [], end: 2 },
 * ]) // [0]
 * ```
 */
export function findMinimalOperands(
	operator: LogicalOperator,
	operands: readonly ExpressionResult[],
): readonly number[] {
	const states = operands.map((operand) => operand.state)
	if (combineStates(operator, states) === 'unread') {
		return findDecidingOperands(operator, states)
	}
	if (operator === 'and' && states.includes('unmet')) {
		const bestIndex = operands.reduce<number | undefined>((best, operand, index) => {
			if (operand.state !== 'unmet') return best
			if (best === undefined) return index
			const size = new Set(operand.reasons.map((reason) => canonicalize(reason.check))).size
			const bestSize = new Set(
				(operands[best]?.reasons ?? []).map((reason) => canonicalize(reason.check)),
			).size
			return size < bestSize ? index : best
		}, undefined)
		return bestIndex === undefined ? [] : [bestIndex]
	}
	if (operator === 'or' && states.includes('met')) {
		const bestIndex = operands.reduce<number | undefined>((best, operand, index) => {
			if (operand.state !== 'met') return best
			if (best === undefined) return index
			const size = new Set(operand.reasons.map((reason) => canonicalize(reason.check))).size
			const bestSize = new Set(
				(operands[best]?.reasons ?? []).map((reason) => canonicalize(reason.check)),
			).size
			return size < bestSize ? index : best
		}, undefined)
		return bestIndex === undefined ? [] : [bestIndex]
	}
	if (operator === 'implies' && states[0] === 'unmet' && states[1] === 'met') {
		const leftCount = new Set(
			(operands[0]?.reasons ?? []).map((reason) => canonicalize(reason.check)),
		).size
		const rightCount = new Set(
			(operands[1]?.reasons ?? []).map((reason) => canonicalize(reason.check)),
		).size
		return leftCount <= rightCount ? [0] : [1]
	}
	return findDecidingOperands(operator, states)
}

/**
 * Settles one expression recursively using minimal-cardinality witness selection at each single-branch connective.
 *
 * @param expression - The expression to settle
 * @param checks - Every check, in the order `extractAtoms` gives the atoms
 * @param start - The position of the expression's first check. Default: `0`
 * @returns The settled state, minimal cited checks, and end offset
 *
 * @example
 * ```ts
 * import { settleMinimalExpression } from '@orkestrel/interpret'
 * import { createAtom } from '@orkestrel/reason'
 *
 * settleMinimalExpression(createAtom('age', 'from', 18), []).state // 'unread'
 * ```
 */
export function settleMinimalExpression(
	expression: Expression,
	checks: readonly CheckResult[],
	start = 0,
): ExpressionResult {
	if (expression.form === 'atom') {
		const result = checks[start]
		return result === undefined
			? { state: 'unread', reasons: [], end: start + 1 }
			: { state: result.state, reasons: [{ check: expression.check, result }], end: start + 1 }
	}
	const settled: ExpressionResult[] = []
	for (const operand of expression.operands) {
		settled.push(settleMinimalExpression(operand, checks, settled.at(-1)?.end ?? start))
	}
	const states = settled.map((operand) => operand.state)
	const rawReasons = findMinimalOperands(expression.operator, settled).flatMap(
		(index) => settled[index]?.reasons ?? [],
	)
	const seenReasonKeys = new Set<string>()
	const reasons = rawReasons.filter((reason) => {
		const key = canonicalize(reason.check)
		if (seenReasonKeys.has(key)) return false
		seenReasonKeys.add(key)
		return true
	})
	return {
		state: combineStates(expression.operator, states),
		reasons,
		end: settled.at(-1)?.end ?? start,
	}
}

/**
 * Collects a minimal-cardinality sufficient witness set of reasons for a settled rule result, with
 * ties broken in authored order.
 *
 * @param rule - The rule definition
 * @param result - The rule evaluation result
 * @returns The minimal cited reasons, preserving `T3` sufficiency
 *
 * @example
 * ```ts
 * import { collectMinimalReasons } from '@orkestrel/interpret'
 * import { createAtom, createLogicalDefinition, createLogicalReasoner, createRule } from '@orkestrel/reason'
 *
 * const rule = createRule('r', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true))
 * const res = createLogicalReasoner().reason({ age: 21 }, createLogicalDefinition('d', 'Decision', [rule]))
 * const first = 'rules' in res ? res.rules[0] : undefined
 * first === undefined ? 0 : collectMinimalReasons(rule, first).length // 1
 * ```
 */
export function collectMinimalReasons(rule: Rule, result: RuleResult): readonly RuleReason[] {
	const read = attempt(() => {
		const atoms = rule.premises.flatMap((premise) => extractAtoms(premise))
		const checks = atoms.map((atom) => atom.check)
		if (!matchesChecks(checks, result.checks)) return []
		const premises: ExpressionResult[] = []
		for (const premise of rule.premises) {
			premises.push(settleMinimalExpression(premise, result.checks, premises.at(-1)?.end ?? 0))
		}
		const states = premises.map((premise) => premise.state)
		const agreed =
			states.length === result.premises.length &&
			states.every((state, index) => state === result.premises[index]) &&
			combineStates('and', states) === result.state
		if (!agreed) return []
		const reasons = findMinimalOperands('and', premises).flatMap(
			(index) => premises[index]?.reasons ?? [],
		)
		const keys = reasons.map((reason) => canonicalize(reason.check))
		return reasons.filter((_reason, index) => keys.indexOf(keys[index] ?? '') === index)
	})
	return isSuccess(read) ? read.value : []
}

// === The account's text

/**
 * Normalizes text to one line: each run of line breaks becomes one space.
 *
 * @param text - The text to normalize
 * @returns The text on one line
 *
 * @example
 * ```ts
 * import { normalizeLine } from '@orkestrel/interpret'
 *
 * normalizeLine('one\r\ntwo') // 'one two'
 * ```
 */
export function normalizeLine(text: string): string {
	return text.split(TEXT_BREAK_PATTERN).join(' ')
}

/**
 * Builds an account's line: each text on one line, and each gap once.
 *
 * @remarks
 * An absent `summary` is the text, an absent `decisive` is `false`, and an absent collection is
 * empty. The line's `source` and `gaps` are copies.
 *
 * @param input - The line's parts
 * @returns The line
 *
 * @example
 * ```ts
 * import { buildAccountLine } from '@orkestrel/interpret'
 *
 * buildAccountLine({ role: 'step', text: 'a\nb' })
 * // { role: 'step', decisive: false, text: 'a b', summary: 'a b', source: {}, gaps: [], lines: [] }
 * ```
 */
export function buildAccountLine(input: AccountLineInput): AccountLine {
	return {
		role: input.role,
		...(input.state === undefined ? {} : { state: input.state }),
		decisive: input.decisive ?? false,
		text: normalizeLine(input.text),
		summary: normalizeLine(input.summary ?? input.text),
		source: cloneAccountSource(input.source ?? {}),
		gaps: filterUniqueGaps(input.gaps ?? []).map((gap) => cloneGlossaryGap(gap)),
		lines: input.lines ?? [],
	}
}

/**
 * Finds the number a fault received, where its preview is a number's text.
 *
 * @param received - The preview the fault holds
 * @returns The number, one that is not finite included, or `undefined` for any other preview
 *
 * @example
 * ```ts
 * import { findReceivedNumber } from '@orkestrel/interpret'
 *
 * findReceivedNumber('1.5') // 1.5
 * findReceivedNumber('"1.5"') // undefined
 * ```
 */
export function findReceivedNumber(received: string): number | undefined {
	const number = Number(received)
	return String(number) === received ? number : undefined
}

/**
 * Determines whether a fault's preview is of a value a reader can be told.
 *
 * @param received - The preview the fault holds
 * @returns False for an absent value and for a number that is not finite; true otherwise
 *
 * @example
 * ```ts
 * import { matchesReceivedValue } from '@orkestrel/interpret'
 *
 * matchesReceivedValue('5') // true
 * matchesReceivedValue('Infinity') // false
 * ```
 */
export function matchesReceivedValue(received: string): boolean {
	const number = findReceivedNumber(received)
	return received !== preview(undefined) && (number === undefined || isFiniteNumber(number))
}

/**
 * Collects the fields whose faults an account's lines name, their nested lines included.
 *
 * @param lines - The lines to read
 * @returns The display path of each field
 *
 * @example
 * ```ts
 * import { buildAccountLine, collectFaultFields } from '@orkestrel/interpret'
 *
 * const fault = { reason: 'missing', path: 'cost', expected: 'number' } as const
 * collectFaultFields([buildAccountLine({ role: 'reason', text: 'cost', source: { fault } })])
 * // a set holding 'cost'
 * ```
 */
export function collectFaultFields(lines: readonly AccountLine[]): ReadonlySet<string> {
	const pending = [...lines]
	for (const line of pending) pending.push(...line.lines)
	return new Set(
		pending.flatMap(({ source }) =>
			source.fault === undefined ? [] : [formatField(source.fault.path)],
		),
	)
}

/**
 * Collects the texts a list format puts between members.
 *
 * @remarks
 * A format can word a join by the member beside it, as Spanish does before an `o` or an `i`, so the
 * members' own list is read beside lists of other lengths and of those words.
 *
 * @param format - The list format
 * @param members - The members to join
 * @returns Each joining text once
 *
 * @example
 * ```ts
 * import { collectListJoins } from '@orkestrel/interpret'
 *
 * collectListJoins(new Intl.ListFormat('en', { type: 'disjunction' }), []) // [' or ', ', ', ', or ']
 * ```
 */
export function collectListJoins(
	format: Intl.ListFormat,
	members: readonly string[],
): readonly string[] {
	const lists = [members, ['a', 'a'], ['a', 'a', 'a'], ['a', 'a', 'a', 'a'], ['a', 'o'], ['a', 'i']]
	const joins = lists
		.flatMap((list) => format.formatToParts(list))
		.filter((part) => part.type === 'literal')
		.map((part) => part.value)
	return [...new Set(joins)]
}

/**
 * Collects the marks a quote's frame holds around its slot, in order.
 *
 * @param frame - The frame, with the slot `value`
 * @returns Each text around the slot, trimmed, an empty one left out
 *
 * @example
 * ```ts
 * import { collectQuoteMarks } from '@orkestrel/interpret'
 *
 * collectQuoteMarks('«{{value}}»') // ['«', '»']
 * ```
 */
export function collectQuoteMarks(frame: string): readonly string[] {
	const slot = '\u{0}'
	return fillTemplate(frame, { value: slot }, { missing: 'empty' })
		.split(slot)
		.map((mark) => mark.trim())
		.filter((mark) => mark !== '')
}

/**
 * Determines whether a member needs a quote to be told from its neighbors.
 *
 * @remarks
 * A space on each side of the member finds a joining text it would complete beside its neighbor.
 *
 * @param member - The member's text, unquoted
 * @param joins - The texts that stand between members
 * @param marks - The marks of the quote
 * @returns True if the member holds a joining text or a mark; false otherwise
 *
 * @example
 * ```ts
 * import { matchesQuotedMember } from '@orkestrel/interpret'
 *
 * matchesQuotedMember('salt or pepper', [' or '], ['"']) // true
 * matchesQuotedMember('salt', [' or '], ['"']) // false
 * ```
 */
export function matchesQuotedMember(
	member: string,
	joins: readonly string[],
	marks: readonly string[],
): boolean {
	return (
		joins.some((join) => ` ${member} `.includes(join)) ||
		marks.some((mark) => member.includes(mark))
	)
}

/**
 * Renders a text in a quote's frame, so that a reader finds where it ends.
 *
 * @remarks
 * Inside the quote, a backslash stands before each backslash and before each of the quote's own
 * marks, one that the text would complete beside the closing mark included.
 *
 * @param text - The text to quote
 * @param frame - The frame, with the slot `value`. Default: the shipped `value.quoted`
 * @returns The quoted text
 *
 * @example
 * ```ts
 * import { renderQuoted } from '@orkestrel/interpret'
 *
 * renderQuoted('say "hi"') // '"say \\"hi\\""'
 * renderQuoted('a', '«{{value}}»') // '«a»'
 * ```
 */
export function renderQuoted(
	text: string,
	frame: string = DEFAULT_LEXICON.frames['value.quoted'],
): string {
	const marks = collectQuoteMarks(frame)
	const closed = `${text}${marks.at(-1) ?? ''}`
	const value = Array.from({ length: text.length }, (_unit, index) => {
		const unit = text[index] ?? ''
		const marked = unit === '\\' || marks.some((mark) => closed.startsWith(mark, index))
		return marked ? `\\${unit}` : unit
	}).join('')
	return fillTemplate(frame, { value }, { missing: 'empty' })
}

/**
 * Determines whether results answer a list of checks, one for each in order.
 *
 * @remarks
 * Checks agree on their field's path, their operator, and their value, so a list that does not line
 * up, or is empty because nothing ran, answers nothing.
 *
 * @param checks - The checks, in order
 * @param results - The results to read
 * @returns True if each result is of the check in its place; false otherwise
 *
 * @example
 * ```ts
 * import { matchesChecks } from '@orkestrel/interpret'
 *
 * const check = { field: 'age', operator: 'from', value: 18 } as const
 * matchesChecks([check], [{ check, state: 'met', actual: 30 }]) // true
 * matchesChecks([check], []) // false
 * ```
 */
export function matchesChecks(checks: readonly Check[], results: readonly CheckResult[]): boolean {
	return (
		checks.length === results.length &&
		checks.every(({ field, operator, value }, index) => {
			const read = results[index]?.check
			return (
				read !== undefined &&
				formatField(read.field) === formatField(field) &&
				read.operator === operator &&
				canonicalize(read.value) === canonicalize(value)
			)
		})
	)
}

/**
 * Collects the parts a refusal names by id, outermost first, each under its definition's name.
 *
 * @remarks
 * Its `path` is the composing definition's to name, so each of its parts stands under its id. Its
 * `index` names no part.
 *
 * @param refusal - The refusal
 * @param definition - The definition whose parts it names. Default: none, and each id stands as its
 * part's name
 * @returns The parts
 *
 * @example
 * ```ts
 * import { createFactorGroup, createQuantitativeDefinition } from '@orkestrel/reason'
 * import { collectRefusedParts } from '@orkestrel/interpret'
 *
 * const group = createFactorGroup('rates', 'sum', [], { name: 'Rates' })
 * const definition = createQuantitativeDefinition('quote', 'Quote', [group])
 * collectRefusedParts({ cause: 'definition', group: 'rates' }, definition)
 * // [{ part: 'group', id: 'rates', name: 'Rates' }]
 * ```
 */
export function collectRefusedParts(
	refusal: ReasonRefusal,
	definition?: Definition,
): readonly RefusedPart[] {
	const groups = definition?.reasoning === 'quantitative' ? definition.groups : []
	const group = groups.find((entry) => entry.id === refusal.group)
	const factor = group?.factors.find((entry) => entry.id === refusal.factor)
	const rules = definition?.reasoning === 'logical' ? definition.rules : []
	const equations = definition?.reasoning === 'symbolic' ? definition.equations : []
	const deductions = definition?.reasoning === 'deductive' ? definition.deductions : []
	const parts = [
		{ part: 'group', id: refusal.group, found: group },
		{ part: 'factor', id: refusal.factor, found: factor },
		{ part: 'rule', id: refusal.rule, found: rules.find((entry) => entry.id === refusal.rule) },
		{
			part: 'equation',
			id: refusal.equation,
			found: equations.find((entry) => entry.id === refusal.equation),
		},
		{
			part: 'deduction',
			id: refusal.deduction,
			found: deductions.find((entry) => entry.id === refusal.deduction),
		},
	] as const
	return [
		...(refusal.path ?? []).map((id) => ({ id, name: id })),
		...parts.flatMap(({ part, id, found }) =>
			id === undefined ? [] : [{ part, id, name: found?.name ?? id }],
		),
	]
}

/**
 * Determines whether a composed run's refusal is one of a part's own, with the part opening its path.
 *
 * @param refusal - The composed run's refusal
 * @param part - The part's id
 * @param refusals - The part's own refusals
 * @returns True if the part gave the refusal; false otherwise
 *
 * @example
 * ```ts
 * import { matchesNestedRefusal } from '@orkestrel/interpret'
 *
 * const refusal = { cause: 'depth', path: ['rating', 'rent'], depth: 1 } as const
 * matchesNestedRefusal(refusal, 'rating', [{ cause: 'depth', path: ['rent'], depth: 1 }]) // true
 * matchesNestedRefusal(refusal, 'rating', [{ cause: 'depth', depth: 1 }]) // false
 * ```
 */
export function matchesNestedRefusal(
	refusal: ReasonRefusal,
	part: string,
	refusals: readonly ReasonRefusal[],
): boolean {
	const key = canonicalize(refusal)
	return nestRefusals(refusals, part).some((nested) => canonicalize(nested) === key)
}

/**
 * Projects a refusal to the data its line was written from.
 *
 * @param refusal - The refusal
 * @returns The refusal, beside the ids of the parts it names
 *
 * @example
 * ```ts
 * import { refusalToSource } from '@orkestrel/interpret'
 *
 * refusalToSource({ cause: 'conflict', rule: 'low', key: 'tier' })
 * // { rule: 'low', refusal: { cause: 'conflict', rule: 'low', key: 'tier' } }
 * ```
 */
export function refusalToSource(refusal: ReasonRefusal): AccountSource {
	const { rule, group, factor, equation, deduction } = refusal
	return {
		...(rule === undefined ? {} : { rule }),
		...(group === undefined ? {} : { group }),
		...(factor === undefined ? {} : { factor }),
		...(equation === undefined ? {} : { equation }),
		...(deduction === undefined ? {} : { deduction }),
		refusal,
	}
}

/**
 * Finds the value a refusal's sentence states beside its field or its key.
 *
 * @remarks
 * A `value` refusal's and an `operator` refusal's is the number that could not be used, so neither
 * is stated.
 *
 * @param refusal - The refusal
 * @returns The value, or `undefined` when the refusal holds none to state
 *
 * @example
 * ```ts
 * import { findRefusedValue } from '@orkestrel/interpret'
 *
 * findRefusedValue({ cause: 'source', field: 'room', actual: 'loft' }) // 'loft'
 * findRefusedValue({ cause: 'value', actual: Number.NaN }) // undefined
 * ```
 */
export function findRefusedValue(refusal: ReasonRefusal): unknown {
	const { cause, actual } = refusal
	return cause === 'value' || cause === 'operator' ? undefined : actual
}

/**
 * Collects the gaps of the field or the key a refusal's sentence names.
 *
 * @param refusal - The refusal
 * @param glossary - The domain words supplied
 * @param formats - The units that have a format
 * @returns The gaps; none when the sentence names no field and no key
 *
 * @example
 * ```ts
 * import { collectRefusalGaps } from '@orkestrel/interpret'
 *
 * collectRefusalGaps({ cause: 'supplied', key: 'adult' }, { labels: {} }, new Set())
 * // [{ word: 'label', field: 'adult' }]
 * ```
 */
export function collectRefusalGaps(
	refusal: ReasonRefusal,
	glossary: Glossary,
	formats: ReadonlySet<string>,
): readonly GlossaryGap[] {
	const place = refusal.field ?? refusal.key
	if (place === undefined) return []
	const actual = findRefusedValue(refusal)
	const gaps = collectFieldGaps(place, isNumber(actual), glossary, formats)
	return isNumber(actual) ? gaps : gaps.filter((gap) => gap.word === 'label')
}

/**
 * Renders why one part of a run refused, stating only what the refusal holds.
 *
 * @remarks
 * The part is the last of `parts`, or the entry its `index` counts to from one, and the parts before
 * it lead the sentence. A refusal that names none is the whole run's. Its field or its key prints
 * with the value it holds, an operator the engine does not recognize and a thrown error's message print
 * quoted, and a cap that is no finite number does not print.
 *
 * @param refusal - The refusal
 * @param parts - The names of the parts it stands in, outermost first
 * @param narrator - The narrator whose words print
 * @param plain - The format of a count
 * @returns The sentence
 *
 * @example
 * ```ts
 * import { createNarrator, renderRefusal } from '@orkestrel/interpret'
 *
 * const refusal = { cause: 'source', field: 'room', actual: 'loft' } as const
 * renderRefusal(refusal, ['Rates', 'Room rate'], createNarrator(), new Intl.NumberFormat('en-US'))
 * // 'Rates: Room rate has no entry for the value it read (room: loft)'
 * ```
 */
export function renderRefusal(
	refusal: ReasonRefusal,
	parts: readonly string[],
	narrator: NarratorInterface,
	plain: Intl.NumberFormat,
): string {
	const { index, operator, depth, message } = refusal
	const cause = narrator.phrase('causes', refusal.cause)
	const place = refusal.field ?? refusal.key
	const actual = findRefusedValue(refusal)
	const details = [
		...(place === undefined
			? []
			: [
					actual === undefined
						? narrator.label(place)
						: narrator.line('cause.value', {
								label: narrator.label(place),
								actual: narrator.value(place, actual),
							}),
				]),
		...(refusal.cause === 'operator' && operator !== undefined
			? [narrator.line('value.quoted', { value: operator })]
			: []),
		...(isFiniteNumber(depth)
			? [narrator.line('cause.depth', { depth: plain.format(depth) })]
			: []),
		...(message === undefined ? [] : [narrator.line('value.quoted', { value: message })]),
	]
	const entry = isFiniteNumber(index)
		? [narrator.line('cause.entry', { entry: plain.format(index + 1) })]
		: []
	const path = [...parts, ...entry]
	const part = path.at(-1)
	const outcome =
		part === undefined
			? narrator.line('cause.run', { cause })
			: narrator.line('cause.part', { part, cause })
	const sentence =
		details.length === 0
			? outcome
			: narrator.line('reason.step', {
					outcome,
					reasons: renderReasons(details, {
						reasons: narrator.phrase('joins', 'reasons'),
						last: narrator.phrase('joins', 'last'),
					}),
				})
	return path.length < 2
		? sentence
		: narrator.line('cause.path', {
				path: path.slice(0, -1).join(narrator.phrase('joins', 'terms')),
				refusal: sentence,
			})
}

/**
 * Renders reasons as one list, joined by a lexicon's words.
 *
 * @param reasons - The reasons, in order
 * @param joins - The words that stand between reasons, and before the last one
 * @returns The reasons as one text
 *
 * @example
 * ```ts
 * import { renderReasons } from '@orkestrel/interpret'
 *
 * renderReasons(['a', 'b', 'c'], { reasons: '; ', last: '; and ' }) // 'a; b; and c'
 * ```
 */
export function renderReasons(
	reasons: readonly string[],
	joins: Pick<Lexicon['joins'], 'reasons' | 'last'>,
): string {
	const last = reasons.at(-1) ?? ''
	return reasons.length < 2
		? last
		: `${reasons.slice(0, -1).join(joins.reasons)}${joins.last}${last}`
}

/**
 * Renders at most a lexicon's limit of reasons as one list, then how many more there are.
 *
 * @param reasons - The worded reasons, in order
 * @param lexicon - The words that join the reasons, and the most that print
 * @param more - Words how many reasons are left out; called only when one is
 * @returns The list as one text, with the gaps of the reasons that print
 *
 * @example
 * ```ts
 * import { DEFAULT_LEXICON, renderCitedReasons } from '@orkestrel/interpret'
 *
 * const reasons = ['a', 'b', 'c'].map((text) => ({ text, gaps: [] }))
 * const lexicon = { ...DEFAULT_LEXICON, limits: { list: 4, reasons: 2 } }
 * renderCitedReasons(reasons, lexicon, (count) => `${String(count)} more`).text
 * // 'a; b; and 1 more'
 * ```
 */
export function renderCitedReasons(
	reasons: readonly AccountText[],
	lexicon: Pick<Lexicon, 'joins' | 'limits'>,
	more: (count: number) => string,
): AccountText {
	const shown = reasons.slice(0, lexicon.limits.reasons)
	const left = reasons.length - shown.length
	const texts = shown.map((reason) => reason.text)
	return {
		text: renderReasons(left === 0 ? texts : [...texts, more(left)], lexicon.joins),
		gaps: shown.flatMap((reason) => reason.gaps),
	}
}

/**
 * Renders a part's name, or its id where it has none.
 *
 * @param named - The part's id and name
 * @param frame - The frame a blank id is quoted in, with the slot `value`. Default: the shipped
 * `value.quoted`
 * @returns The name as authored, the id where the name is blank, or the quoted id where both are
 *
 * @example
 * ```ts
 * import { renderName } from '@orkestrel/interpret'
 *
 * renderName({ id: 'adult', name: 'Adult applicant' }) // 'Adult applicant'
 * renderName({ id: 'adult', name: '' }) // 'adult'
 * ```
 */
export function renderName(
	named: { readonly id: string; readonly name: string },
	frame?: string,
): string {
	if (named.name.trim() !== '') return named.name
	return named.id.trim() === '' ? renderQuoted(named.id, frame) : named.id
}

/**
 * Collects an account's lines as text at one level of detail, each indented by its depth.
 *
 * @param lines - The lines to render
 * @param detail - How much to render
 * @param depth - The lines' depth, indenting two spaces a level
 * @returns One string per rendered line
 *
 * @example
 * ```ts
 * import { buildAccountLine, collectAccountText } from '@orkestrel/interpret'
 *
 * collectAccountText([buildAccountLine({ role: 'verdict', text: 'Loan holds' })], 'full', 1)
 * // ['  Loan holds']
 * ```
 */
export function collectAccountText(
	lines: readonly AccountLine[],
	detail: AccountDetail,
	depth = 0,
): readonly string[] {
	if (detail === 'line') {
		return lines.filter((line) => line.role === 'verdict').map((line) => line.summary)
	}
	return lines
		.filter((line) => detail === 'full' || line.decisive)
		.flatMap((line) => [
			`${'  '.repeat(depth)}${line.text}`,
			...collectAccountText(line.lines, detail, depth + 1),
		])
}

/**
 * Renders an account as text.
 *
 * @remarks
 * `detail` selects how much renders: `line` the verdict alone, `reasons` the deciding lines
 * too, and `full` every line. Default: `'reasons'`. A nested line indents two spaces a level.
 *
 * @param account - The account to render
 * @param options - Optional `detail`
 * @returns The text, one line per rendered line
 *
 * @example
 * ```ts
 * import { createFactorGroup, createQuantitativeDefinition, createQuantitativeReasoner, createStaticFactor } from '@orkestrel/reason'
 * import { createNarrator, renderAccount } from '@orkestrel/interpret'
 *
 * const definition = createQuantitativeDefinition('risk', 'Risk', [
 * 	createFactorGroup('drivers', 'sum', [createStaticFactor('floor', 10)]),
 * ])
 * const result = createQuantitativeReasoner().reason({}, definition)
 * renderAccount(createNarrator().narrate(definition, result), { detail: 'line' }) // 'Risk: 10'
 * ```
 */
export function renderAccount(account: Account, options?: AccountOptions): string {
	const resolved = resolveAccountOptions(options)
	return collectAccountText(account.lines, resolved.detail).join('\n')
}

/**
 * Terminates a non-empty sentence with `stop` unless it already ends in terminal punctuation.
 *
 * @param text - Sentence text to finalize
 * @param stop - Terminal punctuation string from `lexicon.prose.stop`
 * @returns Empty string when `text.trim()` is empty; otherwise the punctuated sentence
 */
export function punctuateSentence(text: string, stop: string): string {
	const trimmed = text.trim()
	return trimmed === '' ? '' : SENTENCE_END_PATTERN.test(trimmed) ? trimmed : `${trimmed}${stop}`
}

/**
 * Joins a prose head clause with its rendered reasons, starting a new `lead`-prefixed sentence when
 * the trimmed head already ends in sentence-terminating punctuation.
 *
 * @param head - Head clause text
 * @param because - Causal conjunction word (`lexicon.prose.because`)
 * @param reasons - Rendered reason clause list
 * @param lead - Sentence-opening connective (`lexicon.prose.lead`) used after a punctuated head when reasons start lowercase
 * @returns Joined clause or sentence pair preserving caller text casing and punctuation
 */
export function joinProseReasons(
	head: string,
	because: string,
	reasons: string,
	lead: string,
): string {
	const trimmedHead = head.trim()
	const trimmedReasons = reasons.trim()
	if (SENTENCE_END_PATTERN.test(trimmedHead)) {
		const opener = /^[a-z]/.test(trimmedReasons) ? `${lead} ${trimmedReasons}` : trimmedReasons
		return `${trimmedHead} ${opener}`
	}
	return `${trimmedHead} ${because} ${trimmedReasons}`
}

/**
 * Renders an {@link Account} as natural multi-sentence prose or paragraphs using the narrator's
 * discourse words (`prose`) and optional field `leads`, keeping supplied words case-exact (`T7`)
 * and collapsing single restated proof children without altering {@link Account#lines}.
 *
 * @param account - The account to realize as prose
 * @param narrator - The narrator supplying discourse words and field leads
 * @param options - Optional `detail`, `layout`, `aggregated`, and `shortened` settings
 * @returns Complete punctuated prose text
 */
export function renderProse(
	account: Account,
	narrator: NarratorInterface,
	options?: ProseOptions,
): string {
	const resolved = resolveProseOptions(options)
	if (account.lines.length === 0) return ''
	const isLine = resolved.detail === 'line'
	const full = resolved.detail === 'full'
	const stop = narrator.phrase('prose', 'stop', DEFAULT_LEXICON.prose.stop)
	const because = narrator.phrase('prose', 'because', DEFAULT_LEXICON.prose.because)
	const also = narrator.phrase('prose', 'also', DEFAULT_LEXICON.prose.also)
	const contrast = narrator.phrase('prose', 'contrast', DEFAULT_LEXICON.prose.contrast)
	const leadWord = narrator.phrase('prose', 'lead', DEFAULT_LEXICON.prose.lead)
	const pair = narrator.phrase('prose', 'pair', DEFAULT_LEXICON.prose.pair)
	const last = narrator.phrase('prose', 'last', DEFAULT_LEXICON.prose.last)
	const useShorts = resolved.shortened && supportsProseShorts(account, narrator)

	const rootLines = isLine
		? account.lines.filter((line) => line.role === 'verdict')
		: full
			? account.lines
			: account.lines.filter((line) => line.decisive)
	const hasSectionSiblings = !isLine && rootLines.some((sibling) => sibling.role !== 'verdict')
	const blocks = rootLines.map((verdict) => {
		const introduced = new Set<string>()
		const children = isLine
			? verdict.lines.filter((child) => child.decisive)
			: full
				? verdict.lines
				: verdict.lines.filter((item) => item.decisive)
		const soleRestated =
			children.length === 1 &&
			children[0] !== undefined &&
			children[0].text.startsWith(verdict.text) &&
			(full ? children[0].lines : children[0].lines.filter((item) => item.decisive)).length === 0
		if (soleRestated && children[0] !== undefined) {
			return punctuateSentence(children[0].text, stop)
		}
		if (children.length === 0) {
			const useVerdictText = isLine
				? verdict.summary === ''
				: verdict.summary === '' || (verdict.role === 'verdict' && hasSectionSiblings)
			return punctuateSentence(useVerdictText ? verdict.text : verdict.summary, stop)
		}
		const baseItems = children.map((child) => {
			const grand = full ? child.lines : child.lines.filter((item) => item.decisive)
			const target =
				grand.length === 1 && grand[0] !== undefined && grand[0].text.startsWith(child.text)
					? grand[0]
					: child
			const subchildren = full ? target.lines : target.lines.filter((item) => item.decisive)
			const subtexts = subchildren.map((sub) => {
				const chain: AccountLine[] = []
				const visited = new Set<AccountLine>()
				const stack: AccountLine[] = [sub]
				while (stack.length > 0) {
					const node = stack.pop()
					if (node === undefined || visited.has(node)) continue
					visited.add(node)
					chain.push(node)
					const nodeKids = full ? node.lines : node.lines.filter((item) => item.decisive)
					for (const kid of [...nodeKids].reverse()) stack.push(kid)
				}
				const rendered = new Map<AccountLine, string>()
				for (const node of chain.reverse()) {
					const nodeKids = full ? node.lines : node.lines.filter((item) => item.decisive)
					if (nodeKids.length === 0) {
						rendered.set(node, node.text)
					} else if (
						nodeKids.length === 1 &&
						nodeKids[0] !== undefined &&
						nodeKids[0].text.startsWith(node.text)
					) {
						rendered.set(node, rendered.get(nodeKids[0]) ?? nodeKids[0].text)
					} else {
						const parts = nodeKids.map((kid) => rendered.get(kid) ?? kid.text)
						const joined = renderReasons(parts, {
							reasons: ', ',
							last: parts.length === 2 ? ` ${pair} ` : `${last} `,
						})
						rendered.set(node, `${node.text} (${joined})`)
					}
				}
				return rendered.get(sub) ?? sub.text
			})
			const joinedSubtexts =
				subchildren.length === 0
					? ''
					: renderReasons(subtexts, {
							reasons: ', ',
							last: subtexts.length === 2 ? ` ${pair} ` : `${last} `,
						})
			const body =
				subchildren.length === 0
					? target.text
					: isLine
						? `${target.text} (${joinedSubtexts})`
						: joinProseReasons(target.text, because, joinedSubtexts, leadWord)
			const fault = target.source.fault ?? child.source.fault
			const rawPath = fault?.path
			const field =
				target.source.check?.field ??
				child.source.check?.field ??
				(rawPath !== undefined && isFieldPath(rawPath) ? rawPath : undefined)
			const fieldKey = field === undefined ? undefined : formatField(field)
			const hasLead = fieldKey !== undefined && narrator.phrase('leads', fieldKey, '') !== ''
			const check = target.source.check
			const checkResult = target.source.result
			const claim: AccountClaim | undefined =
				target.lines.length === 0 &&
				subchildren.length === 0 &&
				check !== undefined &&
				checkResult !== undefined &&
				(checkResult.state === 'met' || checkResult.state === 'unmet')
					? {
							field: check.field,
							comparison: check.operator,
							actual: checkResult.actual,
							expected: check.value,
							state: checkResult.state,
							decisive: child.decisive,
						}
					: undefined
			return {
				line: child,
				body,
				relation: inferProseRelation(child, verdict),
				field,
				fieldKey,
				hasLead,
				claim,
				coordinated: false,
			}
		})
		const fusedItems: typeof baseItems = []
		const fusedConsumed = new Set<number>()
		if (resolved.aggregated) {
			for (let index = 0; index < baseItems.length; index += 1) {
				if (fusedConsumed.has(index)) continue
				const current = baseItems[index]
				const next = baseItems[index + 1]
				if (
					current !== undefined &&
					next !== undefined &&
					!current.hasLead &&
					!next.hasLead &&
					current.relation === next.relation &&
					current.line.decisive === next.line.decisive &&
					current.field !== undefined &&
					current.fieldKey !== undefined &&
					current.claim !== undefined &&
					next.claim !== undefined
				) {
					const forwardPair = matchesIntervalPair(current.claim, next.claim)
					const reversePair = !forwardPair && matchesIntervalPair(next.claim, current.claim)
					if (forwardPair || reversePair) {
						const lower = forwardPair ? current.claim : next.claim
						const upper = forwardPair ? next.claim : current.claim
						if (isFiniteNumber(lower.expected) && isFiniteNumber(upper.expected)) {
							const agreement = narrator.phrase('agreements', current.fieldKey, 'singular')
							const be = narrator.phrase(agreement, 'be', DEFAULT_LEXICON.agreements.be.singular)
							const doVerb = narrator.phrase(
								agreement,
								'do',
								DEFAULT_LEXICON.agreements.do.singular,
							)
							const fusedBody = narrator.line('fact.compared', {
								label: narrator.label(current.field),
								actual: narrator.value(current.field, lower.actual),
								comparison: narrator.phrase('comparisons', 'between'),
								expected: narrator.line('value.range', {
									minimum: narrator.value(current.field, lower.expected),
									maximum: narrator.value(current.field, upper.expected),
								}),
								be,
								do: doVerb,
							})
							fusedItems.push({ ...current, body: fusedBody, claim: undefined, coordinated: true })
							fusedConsumed.add(index + 1)
							continue
						}
					}
				}
				if (current !== undefined) fusedItems.push(current)
			}
		} else {
			fusedItems.push(...baseItems)
		}
		const activeItems: typeof baseItems = []
		const activeConsumed = new Set<number>()
		if (resolved.aggregated) {
			for (let index = 0; index < fusedItems.length; index += 1) {
				if (activeConsumed.has(index)) continue
				const first = fusedItems[index]
				if (
					first === undefined ||
					first.hasLead ||
					first.coordinated ||
					first.claim === undefined ||
					first.field === undefined ||
					first.fieldKey === undefined ||
					first.claim.comparison === 'equals' ||
					first.claim.comparison === 'any' ||
					first.claim.comparison === 'none' ||
					first.claim.comparison === 'between' ||
					first.claim.comparison === 'outside' ||
					(first.claim.state === 'unmet' && isBoolean(first.claim.actual))
				) {
					if (first !== undefined) activeItems.push(first)
					continue
				}
				const group = [first]
				for (let offset = 1; offset <= 2; offset += 1) {
					const candidate = fusedItems[index + offset]
					if (
						candidate === undefined ||
						candidate.hasLead ||
						candidate.coordinated ||
						candidate.claim === undefined ||
						candidate.fieldKey !== first.fieldKey ||
						candidate.relation !== first.relation ||
						candidate.line.decisive !== first.line.decisive ||
						candidate.claim.state !== first.claim.state ||
						candidate.claim.comparison === 'equals' ||
						candidate.claim.comparison === 'any' ||
						candidate.claim.comparison === 'none' ||
						candidate.claim.comparison === 'between' ||
						candidate.claim.comparison === 'outside' ||
						(candidate.claim.state === 'unmet' && isBoolean(candidate.claim.actual)) ||
						canonicalize(candidate.claim.actual) !== canonicalize(first.claim.actual)
					) {
						break
					}
					group.push(candidate)
				}
				if (group.length < 2) {
					activeItems.push(first)
					continue
				}
				const labelText = narrator.label(first.field)
				const actualText = narrator.value(first.field, first.claim.actual)
				const normalizedActual = actualText.replace(/\s+/g, ' ')
				const splits = group.map((entry) => {
					if (!entry.body.startsWith(labelText) || actualText.length === 0) return undefined
					const afterLabel = entry.body.slice(labelText.length)
					const needles =
						normalizedActual === actualText ? [actualText] : [actualText, normalizedActual]
					const spans: Array<{ readonly start: number; readonly end: number }> = []
					for (const needle of needles) {
						const startsWithWord = /[\p{L}\p{N}]/u.test(needle[0] ?? '')
						const endsWithWord = /[\p{L}\p{N}]/u.test(needle[needle.length - 1] ?? '')
						const limit = afterLabel.length - needle.length
						for (let pos = 0; pos <= limit; pos += 1) {
							if (!afterLabel.startsWith(needle, pos)) continue
							const end = pos + needle.length
							const prevChar = pos > 0 ? (afterLabel[pos - 1] ?? '') : ''
							const nextChar = end < afterLabel.length ? (afterLabel[end] ?? '') : ''
							const leftOk = !startsWithWord || !/[\p{L}\p{N}]/u.test(prevChar)
							const rightOk = !endsWithWord || !/[\p{L}\p{N}]/u.test(nextChar)
							if (leftOk && rightOk) spans.push({ start: pos, end })
						}
						if (spans.length > 0) break
					}
					const matchedSpan =
						spans.find((span) => /^\s*[,;]/.test(afterLabel.slice(span.end))) ??
						spans.find((span) => /^\s+(?:which|and|that)\b/i.test(afterLabel.slice(span.end))) ??
						spans[0]
					if (matchedSpan === undefined) return undefined
					const splitAt = labelText.length + matchedSpan.end
					const remainder = entry.body.slice(splitAt)
					if (
						remainder.trim() === '' ||
						/^\s*(?:[,;]\s*(?:and\s+must\s+be|but\s+must\s+be|where\b)|\((?:expected|needs)\b)/i.test(
							remainder,
						)
					) {
						return undefined
					}
					return { prefix: entry.body.slice(0, splitAt), remainder }
				})
				const leadSplit = splits[0]
				if (leadSplit === undefined || splits.some((split) => split === undefined)) {
					activeItems.push(first)
					continue
				}
				const restRemainders = splits.slice(1).flatMap((split) => {
					if (split === undefined) return []
					return [
						split.remainder.replace(/^\s*[,;]\s*(?:which\s+|and\s+that\s+)?/i, '').trimStart(),
					]
				})
				const joined =
					restRemainders.length === 1
						? `${leadSplit.prefix}${leadSplit.remainder} ${pair} ${restRemainders[0] ?? ''}`
						: `${leadSplit.prefix}${leadSplit.remainder}, ${restRemainders[0] ?? ''}${last} ${restRemainders[1] ?? ''}`
				activeItems.push({ ...first, body: joined, claim: undefined, coordinated: true })
				for (let offset = 1; offset < group.length; offset += 1) {
					activeConsumed.add(index + offset)
				}
			}
		} else {
			activeItems.push(...fusedItems)
		}
		const shortItems = useShorts
			? activeItems.map((item) => {
					if (item.field === undefined || item.fieldKey === undefined || item.body.trim() === '') {
						return item
					}
					if (!introduced.has(item.fieldKey)) {
						introduced.add(item.fieldKey)
						return item
					}
					const labelText = narrator.label(item.field)
					const shortText = narrator.short(item.field)
					if (
						shortText.trim() === '' ||
						shortText.trim().toLowerCase() === labelText.trim().toLowerCase()
					) {
						return item
					}
					const startsWithBoundary =
						item.body.startsWith(labelText) &&
						(item.body.length === labelText.length ||
							!/[\p{L}\p{N}]/u.test(item.body[labelText.length] ?? '')) &&
						findPhraseSpans(item.body.slice(labelText.length), labelText).length === 0
					const fallbackSpans = startsWithBoundary ? [] : findPhraseSpans(item.body, labelText)
					const span = startsWithBoundary
						? { start: 0, end: labelText.length }
						: fallbackSpans.length === 1
							? fallbackSpans[0]
							: undefined
					if (span === undefined) return item
					const beforeQuotes = (item.body.slice(0, span.start).match(/"/g) ?? []).length
					if (beforeQuotes % 2 === 1) return item
					return {
						...item,
						body: `${item.body.slice(0, span.start)}${shortText}${item.body.slice(span.end)}`,
					}
				})
			: activeItems
		if (isLine) {
			const renderedReasons = renderReasons(
				shortItems.map((item) => item.body),
				{ reasons: ', ', last: shortItems.length === 2 ? ` ${pair} ` : `${last} ` },
			)
			return punctuateSentence(
				joinProseReasons(verdict.text, because, renderedReasons, leadWord),
				stop,
			)
		}
		const leadingSupportCount = shortItems.findIndex((item) => item.relation !== 'support')
		const candidateSupportLen = leadingSupportCount === -1 ? shortItems.length : leadingSupportCount
		const verdictTrimmed = verdict.text.trim()
		const canCheckSubordinate =
			candidateSupportLen >= 1 &&
			candidateSupportLen <= 3 &&
			!SENTENCE_END_PATTERN.test(verdictTrimmed) &&
			findPhraseSpans(verdictTrimmed, because).length === 0
		const supportSlice = canCheckSubordinate ? shortItems.slice(0, candidateSupportLen) : []
		const canSubordinate =
			supportSlice.length > 0 &&
			supportSlice.every((item) => {
				const trimmedBody = item.body.trim()
				return (
					!item.hasLead &&
					trimmedBody.length > 0 &&
					!SENTENCE_END_PATTERN.test(trimmedBody) &&
					!/[.!?]\s+/.test(trimmedBody) &&
					!trimmedBody.includes('; ') &&
					findPhraseSpans(trimmedBody, because).length === 0
				)
			})
		const subordinatedItems = canSubordinate ? supportSlice : []
		const standaloneItems = canSubordinate ? shortItems.slice(candidateSupportLen) : shortItems
		const rootSentence =
			subordinatedItems.length === 0
				? punctuateSentence(verdict.text, stop)
				: punctuateSentence(
						joinProseReasons(
							verdict.text,
							because,
							renderReasons(
								subordinatedItems.map((item) => item.body),
								{
									reasons: ', ',
									last: subordinatedItems.length === 2 ? ` ${pair} ` : `${last} `,
								},
							),
							leadWord,
						),
						stop,
					)
		const childSentences = standaloneItems.map((item, index) => {
			const leadPhrase =
				item.fieldKey === undefined ? '' : narrator.phrase('leads', item.fieldKey, '')
			const headPhrase =
				item.fieldKey === undefined ? '' : narrator.phrase('heads', item.fieldKey, '')
			const rawLabel = item.field === undefined ? '' : narrator.label(item.field)
			const headSpan =
				headPhrase !== '' && rawLabel !== ''
					? item.body.startsWith(rawLabel) &&
						(item.body.length === rawLabel.length ||
							!/[\p{L}\p{N}]/u.test(item.body[rawLabel.length] ?? ''))
						? { start: 0, end: rawLabel.length }
						: findPhraseSpans(item.body, rawLabel).find((span) => span.start === 0)
					: undefined
			const headBody =
				headSpan === undefined ? item.body : `${headPhrase}${item.body.slice(headSpan.end)}`
			const opened =
				item.relation === 'contrast'
					? `${contrast} ${item.body}`
					: leadPhrase !== ''
						? `${leadPhrase} ${item.body}`
						: /^[a-z]/.test(headBody)
							? `${index === 0 ? leadWord : also} ${headBody}`
							: headBody
			return punctuateSentence(opened, stop)
		})
		return [rootSentence, ...childSentences].filter((sentence) => sentence !== '').join(' ')
	})
	return blocks.filter((block) => block !== '').join(resolved.layout === 'sentence' ? ' ' : '\n\n')
}

// === An account as data another reader takes

/**
 * Determines whether every line, and every line nested under one, is an account's line.
 *
 * @remarks
 * Reads one level at a time, and a line standing in two places of a level once, so shared lines
 * cost no more than their number. A level past `GUARD_DEPTH_LIMIT` holds no line, so a cycle
 * answers false.
 *
 * @param lines - The lines of one level
 * @param depth - The level they stand at
 * @returns True if each line's own members conform at every level; false otherwise
 *
 * @example
 * ```ts
 * import { buildAccountLine, matchesAccountLines } from '@orkestrel/interpret'
 *
 * matchesAccountLines([buildAccountLine({ role: 'step', text: 'Loan holds' })]) // true
 * matchesAccountLines([{ role: 'step', text: 'Loan holds' }]) // false
 * ```
 */
export function matchesAccountLines(lines: readonly unknown[], depth = 1): boolean {
	const level: readonly unknown[] = [...new Set(lines)]
	if (level.length === 0) return true
	if (depth > GUARD_DEPTH_LIMIT) return false
	const read = arrayOf(
		objectOf(
			{
				role: literalOf(ACCOUNT_ROLES),
				state: isCheckState,
				decisive: isBoolean,
				text: isString,
				summary: isString,
				source: isAccountSource,
				gaps: arrayOf(isGlossaryGap),
				lines: arrayOf(isObject),
			},
			['state'],
		),
	)
	return (
		read(level) &&
		matchesAccountLines(
			level.flatMap((line) => line.lines),
			depth + 1,
		)
	)
}

/**
 * Projects an account's line, and every line under it, to JSON.
 *
 * @remarks
 * A check's `value` and an `actual` hold whatever the definition and the subject held, so
 * each is projected on its own budget, as `projectResult` of `@orkestrel/reason` does, and one
 * huge value cannot starve the evidence around it.
 *
 * @param line - The line
 * @returns Its JSON projection, with each value that has no JSON form omitted
 *
 * @example
 * ```ts
 * import { buildAccountLine, projectAccountLine } from '@orkestrel/interpret'
 *
 * const check = { field: 'age', operator: 'from', value: Number.NaN } as const
 * projectAccountLine(buildAccountLine({ role: 'step', text: 'Age', source: { check } }))
 * // its source is { check: { field: 'age', operator: 'from', value: null } }
 * ```
 */
export function projectAccountLine(line: AccountLine): JSONValue {
	const { check, result, refusal } = line.source
	const source = {
		...line.source,
		...(check === undefined ? {} : { check: { ...check, value: projectValue(check.value) } }),
		...(result === undefined ? {} : { result: projectCheck(result) }),
		...(refusal === undefined ? {} : { refusal: projectRefusal(refusal) }),
	}
	return {
		role: line.role,
		...(line.state === undefined ? {} : { state: line.state }),
		decisive: line.decisive,
		text: line.text,
		summary: line.summary,
		source: projectValue(source, new Set(), { left: Number.POSITIVE_INFINITY }) ?? {},
		gaps: projectValue(line.gaps) ?? [],
		lines: line.lines.map((inner) => projectAccountLine(inner)),
	}
}

/**
 * Projects an account to JSON, so it can cross a boundary.
 *
 * @remarks
 * A line's evidence holds arbitrary data, so what crosses is this projection: a non-finite number
 * as `null`, and a value with no JSON form omitted, as `projectValue` of `@orkestrel/reason` gives
 * it. Every line crosses, however deep it stands.
 *
 * @param account - The account
 * @returns Its JSON projection, which `accountContract` admits
 *
 * @example
 * ```ts
 * import { createLogicalDefinition, createLogicalReasoner } from '@orkestrel/reason'
 * import { accountContract, createNarrator, projectAccount } from '@orkestrel/interpret'
 *
 * const definition = createLogicalDefinition('loan', 'Loan', [])
 * const account = createNarrator().narrate(definition, createLogicalReasoner().reason({}, definition))
 * accountContract.is(projectAccount(account)) // true
 * ```
 */
export function projectAccount(account: Account): JSONValue {
	return {
		id: account.id,
		name: account.name,
		...(account.success === undefined ? {} : { success: account.success }),
		lines: account.lines.map((line) => projectAccountLine(line)),
	}
}

// === Building on an interpretation

/**
 * Amends what a text states: the entities clarify reads for an amended interpretation.
 *
 * @remarks
 * What the interpretation extracted is taken from the text's own assignment, never from the
 * interpretation, so only what both hold stands. What was proposed on it, or came from a base
 * subject, stands as it is. What it carried, computed, or defaulted is not stated, so clarify works
 * it out again. Each supplied entity follows, `proposed`, on the field the recipe gives its name.
 *
 * @param held - The interpretation's entities
 * @param assigned - What the text's anchors assign
 * @param amendment - The entities to supply and the names to withdraw
 * @param recipe - The recipe
 * @returns The stated entities, fresh
 *
 * @example
 * ```ts
 * import { amendEntities } from '@orkestrel/interpret'
 *
 * const age = { name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 }
 * amendEntities([age], [age], { entities: [{ name: 'term', value: 12 }] }, recipe)
 * // [age, { name: 'term', value: 12, provenance: { category: 'proposed' }, confidence: 1 }]
 * amendEntities([age], [age], { removed: ['age'] }, recipe) // []
 * ```
 */
export function amendEntities(
	held: readonly Entity[],
	assigned: readonly Entity[],
	amendment: Amendment,
	recipe: Recipe,
): readonly Entity[] {
	const supplied = amendment.entities ?? []
	const dropped = new Set([...(amendment.removed ?? []), ...supplied.map((entity) => entity.name)])
	const read = held.filter((entity) => entity.provenance.category === 'extracted')
	const standing = held.flatMap((entity) => {
		const { category } = entity.provenance
		if (dropped.has(entity.name)) return []
		if (category === 'proposed' || category === 'subject') return [entity]
		if (category !== 'extracted') return []
		const place = read.filter((other) => other.name === entity.name).indexOf(entity)
		return assigned.filter((other) => other.name === entity.name).slice(place, place + 1)
	})
	return [
		...standing,
		...supplied.map<Entity>((entity) => {
			const field = findNamedField(entity.name, recipe)
			return {
				name: entity.name,
				...(field === undefined ? {} : { field }),
				value: entity.value,
				provenance: { category: 'proposed' },
				confidence: CONFIDENCE_PROPOSED,
			}
		}),
	]
}

/**
 * Finds the field a recipe computes or defaults under a name no mapping holds.
 *
 * @param name - The entity's name
 * @param recipe - The recipe
 * @returns The field, or `undefined` when a mapping names it or nothing declares it
 *
 * @example
 * ```ts
 * import { findNamedField } from '@orkestrel/interpret'
 *
 * findNamedField('loan.term', recipe) // ['loan', 'term'], where the shape defaults it
 * ```
 */
export function findNamedField(name: string, recipe: Recipe): FieldPath | undefined {
	if (recipe.mappings.some((mapping) => mapping.entity === name)) return undefined
	return [...recipe.computations, ...collectShapeDefaults(recipe.shape)].find(
		(entry) => formatField(entry.field) === name,
	)?.field
}

/**
 * Collects the entities that claim a number of the text in an amended interpretation.
 *
 * @remarks
 * An anchor's claim holds while its entity's name is stated, whoever states it, so a corrected
 * value's old number is nobody else's, and a withdrawn one is free again. A proposed value claims
 * its own number, once.
 *
 * @param assigned - What the text's anchors assign
 * @param stated - What the amended interpretation states
 * @returns The entities `findUnclaimedNumbers` sets a number aside for
 *
 * @example
 * ```ts
 * import { collectClaims } from '@orkestrel/interpret'
 *
 * const age = { name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 }
 * const older = { name: 'age', value: 30, provenance: { category: 'proposed' }, confidence: 1 }
 * collectClaims([age], [older]) // [age, older]
 * collectClaims([age], []) // []
 * ```
 */
export function collectClaims(
	assigned: readonly Entity[],
	stated: readonly Entity[],
): readonly Entity[] {
	const names = new Set(stated.map((entity) => entity.name))
	const anchored = assigned.filter((entity) => names.has(entity.name))
	const proposed = stated.filter(
		(entity) =>
			entity.provenance.category === 'proposed' &&
			!anchored.some(
				(other) =>
					other.name === entity.name && canonicalize(other.value) === canonicalize(entity.value),
			),
	)
	return [...anchored, ...proposed]
}

// === The recipe's shape

/**
 * Finds the field an entity lands on.
 *
 * @remarks
 * An entity's own `field` wins, then the mapping that names it, then its name as one key.
 *
 * @param entity - The entity
 * @param mappings - The recipe's mappings
 * @returns The field path the entity's value lands on
 *
 * @example
 * ```ts
 * import { findEntityField } from '@orkestrel/interpret'
 *
 * const entity = { name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 }
 * findEntityField(entity, [{ entity: 'age', aliases: [], field: ['person', 'age'] }]) // ['person', 'age']
 * findEntityField(entity, []) // 'age'
 * ```
 */
export function findEntityField(entity: Entity, mappings: readonly EntityRule[]): FieldPath {
	if (entity.field !== undefined) return entity.field
	const mapping = mappings.find((candidate) => candidate.entity === entity.name)
	return mapping === undefined ? entity.name : mapping.field
}

/**
 * Builds a subject from entities, each on the field it lands on.
 *
 * @param entities - The entities
 * @param mappings - The recipe's mappings
 * @returns The subject
 *
 * @example
 * ```ts
 * import { buildSubject } from '@orkestrel/interpret'
 *
 * const entity = { name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 }
 * buildSubject([entity], []) // { age: 25 }
 * ```
 */
export function buildSubject(
	entities: readonly Entity[],
	mappings: readonly EntityRule[],
): Subject {
	return entities.reduce<Subject>(
		(subject, entity) => setField(subject, findEntityField(entity, mappings), entity.value),
		{},
	)
}

/**
 * Determines whether a shape's field holds an array, so a mapping onto it collects many.
 *
 * @param shape - The recipe's shape
 * @param field - The field path
 * @returns True if the field's shape is an array, or a nullable array
 *
 * @example
 * ```ts
 * import { arrayShape, numberShape, objectShape } from '@orkestrel/contract'
 * import { matchesArrayField } from '@orkestrel/interpret'
 *
 * const shape = objectShape({ values: arrayShape(numberShape()), age: numberShape() })
 * matchesArrayField(shape, 'values') // true
 * matchesArrayField(shape, 'age')    // false
 * ```
 */
export function matchesArrayField(shape: ContractShape, field: FieldPath): boolean {
	const read = findFieldShape(shape, field).shape
	return read?.category === 'nullable'
		? read.inner.category === 'array'
		: read?.category === 'array'
}

/**
 * Collects the words the entity names and aliases of `mappings` declare.
 *
 * @remarks
 * Each name and alias is tokenized, and every word it holds is collected. A number the reader
 * tied to one of these words as a reference names a field of the recipe, not a foreign value.
 *
 * @param mappings - The entity rules to read the declared names from
 * @returns The declared words, lowercased, in first-seen order
 *
 * @example
 * ```ts
 * import { collectReferences } from '@orkestrel/interpret'
 *
 * collectReferences([{ entity: 'Age', aliases: ['years old'], field: 'age' }]) // Set { 'age', 'years', 'old' }
 * ```
 */
export function collectReferences(mappings: readonly EntityRule[]): ReadonlySet<string> {
	const declared = new Set<string>()
	for (const mapping of mappings) {
		for (const token of [mapping.entity, ...mapping.aliases]) {
			for (const word of tokenize(token)) declared.add(word)
		}
	}
	return declared
}

/**
 * Drops the `reference` of each number whose reference one of `mappings` declares.
 *
 * @remarks
 * A reference the recipe's own names or aliases declare is not foreign to it, so the number is
 * returned without it; every other number is returned as read. The numbers are never mutated, and
 * the input is returned as is when no mapping declares a word.
 *
 * @param numbers - The numbers read from the text
 * @param mappings - The entity rules whose declared words are not foreign
 * @returns The numbers, without a reference the mappings declare
 *
 * @example
 * ```ts
 * import { scanNumbers, scopeNumbers } from '@orkestrel/interpret'
 *
 * scopeNumbers(scanNumbers('25 700'), [{ entity: 'age', aliases: [], field: 'age' }]).length // 2
 * ```
 */
export function scopeNumbers(
	numbers: readonly ReadNumber[],
	mappings: readonly EntityRule[],
): readonly ReadNumber[] {
	if (mappings.length === 0 || numbers.length === 0) return numbers
	const declared = collectReferences(mappings)
	if (declared.size === 0) return numbers
	return numbers.map((number) => {
		if (number.reference === undefined || !declared.has(number.reference.toLowerCase())) {
			return number
		}
		const { reference: _omittedReference, ...rest } = number
		return rest
	})
}

/**
 * Finds the numbers no entity claimed.
 *
 * @remarks
 * Each number claims one entity's value, so a number stated twice and read once leaves one
 * behind. An entity holding an array claims each of its elements. Foreign occurrences are
 * set aside. Unreadable occurrences contribute their text instead of an inferred value.
 *
 * @param numbers - The numbers read from the text
 * @param entities - The entities assigned from them
 * @returns The numbers left over, in the order read
 *
 * @example
 * ```ts
 * import { findUnclaimedNumbers, scanNumbers } from '@orkestrel/interpret'
 *
 * const entity = { name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 }
 * findUnclaimedNumbers(scanNumbers('25 700'), [entity]) // [700]
 * ```
 */
export function findUnclaimedNumbers(
	numbers: readonly ReadNumber[],
	entities: readonly Entity[],
): ReadonlyArray<number | string> {
	const claimedSpans = entities.flatMap((entity) =>
		entity.span === undefined ? [] : [entity.span],
	)
	const claimedValues = [
		...entities.flatMap<unknown>((entity) =>
			entity.span !== undefined ? [] : isArray(entity.value) ? [...entity.value] : [entity.value],
		),
	]
	return numbers.flatMap<number | string>((number) => {
		if (
			number.foreign !== undefined ||
			(number.reference !== undefined &&
				number.unreadable === undefined &&
				number.value !== undefined)
		) {
			return []
		}
		if (claimedSpans.some((span) => number.start >= span.start && number.end <= span.end)) {
			return []
		}
		if (number.unreadable !== undefined || number.value === undefined) return [number.raw]
		const at = claimedValues.indexOf(number.value)
		if (at < 0) return [number.value]
		claimedValues.splice(at, 1)
		return []
	})
}

/**
 * Finds the description a shape gives a field, which words the question for it.
 *
 * @param shape - The recipe's shape
 * @param field - The field path
 * @returns The field's description, or `undefined` when it has none
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { findFieldDescription } from '@orkestrel/interpret'
 *
 * const shape = objectShape({ age: numberShape({ description: 'How old are you?' }) })
 * findFieldDescription(shape, 'age') // 'How old are you?'
 * ```
 */
export function findFieldDescription(shape: ContractShape, field: FieldPath): string | undefined {
	const read = findFieldShape(shape, field).shape
	const leaf = read?.category === 'nullable' ? read.inner : read
	return leaf !== undefined && 'description' in leaf ? leaf.description : undefined
}

/**
 * Collects each default a shape holds, keyed by its field.
 *
 * @remarks
 * A computation may read a defaulted field and the door runs after computations, so given the
 * subject so far this answers what the door would fill: a default sits on an optional property
 * whose key is absent from an object that is present, so one inside an absent optional object
 * never fills. With no subject it answers every default the shape holds. What the door did fill
 * is its own `defaulted`, never this.
 *
 * @param shape - The recipe's shape
 * @param subject - The subject so far, or `undefined` for every default in the shape
 * @param path - The path walked so far
 * @returns Every default, outermost first
 *
 * @example
 * ```ts
 * import { numberShape, objectShape, optionalShape } from '@orkestrel/contract'
 * import { collectShapeDefaults } from '@orkestrel/interpret'
 *
 * const shape = objectShape({ term: optionalShape(numberShape(), { default: 12 }) })
 * collectShapeDefaults(shape, {}) // [{ field: ['term'], value: 12 }]
 * collectShapeDefaults(shape, { term: 24 }) // []
 * ```
 */
export function collectShapeDefaults(
	shape: ContractShape,
	subject?: unknown,
	path: readonly string[] = [],
): readonly ShapeDefault[] {
	if (shape.category === 'nullable' || shape.category === 'optional') {
		return collectShapeDefaults(shape.inner, subject, path)
	}
	if (shape.category !== 'object') return []
	return Object.entries(shape.properties).flatMap(([key, property]) => {
		const field = [...path, key]
		const own = isRecord(subject) && Object.hasOwn(subject, key) ? subject[key] : undefined
		if (property.category === 'optional' && property.default !== undefined && own === undefined) {
			return [{ field, value: property.default }]
		}
		if (subject === undefined) return collectShapeDefaults(property, undefined, field)
		return own === undefined ? [] : collectShapeDefaults(property, own, field)
	})
}

/**
 * Settles entities against what the door admitted.
 *
 * @remarks
 * A repaired value replaces the one read, and each filled default becomes an entity with
 * provenance `default`, so the entities and the subject say the same. A refusal changes nothing.
 *
 * @param entities - The resolved entities
 * @param mappings - The recipe's mappings
 * @param admission - What the door said
 * @returns The entities the subject is built from
 *
 * @example
 * ```ts
 * import { settleEntities } from '@orkestrel/interpret'
 *
 * settleEntities([], [], {
 * 	subject: { term: 12 },
 * 	faults: [],
 * 	repairs: [],
 * 	defaulted: ['term'],
 * 	refusals: [],
 * })[0]?.provenance // { category: 'default' }
 * ```
 */
export function settleEntities(
	entities: readonly Entity[],
	mappings: readonly EntityRule[],
	admission: SubjectAdmission,
): readonly Entity[] {
	const { subject } = admission
	if (subject === undefined) return entities
	const read = entities.map((entity) => {
		const value = resolveField(subject, findEntityField(entity, mappings))
		const { span: _omittedSpan, ...withoutSpan } = entity
		const normalizedEntity = entity.provenance.category === 'extracted' ? entity : withoutSpan
		return value === normalizedEntity.value ? normalizedEntity : { ...normalizedEntity, value }
	})
	const filled = admission.defaulted.map<Entity>((field) => {
		const key = formatField(field)
		const mapping = mappings.find((candidate) => formatField(candidate.field) === key)
		return {
			name: mapping?.entity ?? key,
			...(mapping === undefined ? { field } : {}),
			value: resolveField(subject, field),
			provenance: { category: 'default' },
			confidence: CONFIDENCE_DEFAULT,
		}
	})
	return [...read, ...filled]
}

/**
 * Describes what is wrong with a recipe's shape, against the recipe itself.
 *
 * @remarks
 * The shape must compile and stand, and it must declare every field a mapping or a computation
 * lands on. Every field it requires needs a mapping or a computation, and every variable a
 * computation reads needs a source. Each of these would otherwise reach the user as a question
 * nothing can answer, or fail every turn.
 *
 * @param recipe - The recipe
 * @returns One string per problem, empty when the recipe's shape stands
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { createLogicalDefinition } from '@orkestrel/reason'
 * import { scanRecipeShape } from '@orkestrel/interpret'
 *
 * scanRecipeShape({
 * 	id: 'r',
 * 	name: 'R',
 * 	domain: 'd',
 * 	intents: [],
 * 	mappings: [{ entity: 'agee', aliases: [], field: 'agee' }],
 * 	computations: [],
 * 	definition: createLogicalDefinition('r', 'R', []),
 * 	shape: objectShape({ age: numberShape() }),
 * }) // ['Field "agee" is mapped, and the shape does not declare it']
 * ```
 */
export function scanRecipeShape(recipe: Recipe): readonly string[] {
	const { shape } = recipe
	const compiled = attempt(() => createContract(shape))
	const mapped = recipe.mappings
		.filter((mapping) => !findFieldShape(shape, mapping.field).declared)
		.map(
			(mapping) =>
				`Field "${formatField(mapping.field)}" is mapped, and the shape does not declare it`,
		)
	const computed = recipe.computations
		.filter((computation) => !findFieldShape(shape, computation.field).declared)
		.map(
			(computation) =>
				`Field "${formatField(computation.field)}" is computed, and the shape does not declare it`,
		)
	const filled = [...recipe.mappings, ...recipe.computations].map((entry) =>
		formatField(entry.field),
	)
	const unfilled = collectRequiredFields(shape)
		.filter((field) => !matchesFilledField(field, filled))
		.map((field) => `Field "${field}" is required, and no mapping or computation fills it`)
	const known = [...filled, ...collectShapeDefaults(shape).map((entry) => formatField(entry.field))]
	const unbound = recipe.computations.flatMap((computation) =>
		variablesOf(computation.expression)
			.filter((name) => !matchesFilledField(name.replace(/\.\d+$/, ''), known))
			.map(
				(name) =>
					`Computation of "${formatField(computation.field)}" reads "${name}", which nothing fills`,
			),
	)
	const invalidMeasures = recipe.mappings.flatMap((mapping) => {
		const parts = mapping.measure?.parts
		if (parts === undefined) return []
		const key = formatField(mapping.field)
		const errors: string[] = []
		const cleaned = parts.map((part) => collapseWhitespace(part).toLowerCase())
		if (cleaned.some((part) => part.length === 0)) {
			errors.push(`Field "${key}" measure parts must not be blank`)
		}
		if (new Set(cleaned).size !== cleaned.length) {
			errors.push(`Field "${key}" measure parts must not repeat`)
		}
		return errors
	})
	const invalidValues = recipe.mappings.flatMap((mapping) => {
		if (mapping.values === undefined) return []
		const key = formatField(mapping.field)
		const errors: string[] = []
		const seenValues = new Set<string | number | boolean>()
		const seenAliases = new Set<string>()
		for (const entry of mapping.values) {
			if (seenValues.has(entry.value)) {
				errors.push(`Field "${key}" repeats discrete value ${preview(entry.value)}`)
			}
			seenValues.add(entry.value)
			for (const alias of entry.aliases) {
				const cleaned = collapseWhitespace(alias).toLowerCase()
				if (cleaned.length === 0) {
					errors.push(`Field "${key}" value alias must not be blank`)
				} else if (seenAliases.has(cleaned)) {
					errors.push(`Field "${key}" repeats value alias ${preview(alias)}`)
				} else {
					seenAliases.add(cleaned)
				}
			}
		}
		if (compiled.success) {
			const resolved = findFieldShape(shape, mapping.field)
			if (resolved.declared && resolved.shape !== undefined) {
				const optInner =
					resolved.shape.category === 'optional' ? resolved.shape.inner : resolved.shape
				const arrInner = optInner.category === 'array' ? optInner.items : optInner
				const nullInner = arrInner.category === 'optional' ? arrInner.inner : arrInner
				const inner = nullInner.category === 'nullable' ? nullInner.inner : nullInner
				const valueContract = attempt(() => createContract(inner))
				if (valueContract.success) {
					for (const entry of mapping.values) {
						if (!valueContract.value.is(entry.value)) {
							errors.push(`Field "${key}" value ${preview(entry.value)} does not match its shape`)
						}
					}
				}
			}
		}
		return errors
	})
	return [
		...scanShape(shape),
		...(compiled.success
			? []
			: [
					`Shape does not compile: ${isError(compiled.error) ? compiled.error.message : String(compiled.error)}`,
				]),
		...mapped,
		...computed,
		...unfilled,
		...unbound,
		...invalidMeasures,
		...invalidValues,
	]
}

/**
 * Lists the fields a shape requires, each as its dot-joined path.
 *
 * @remarks
 * An object's own required keys speak for it. One with none is a field of its own, because the door
 * still needs the key. Anything under an optional key is not required, and neither is a key of an
 * open object.
 *
 * @param shape - The shape
 * @param path - The path walked so far
 * @returns Every required field
 *
 * @example
 * ```ts
 * import { numberShape, objectShape, optionalShape } from '@orkestrel/contract'
 * import { collectRequiredFields } from '@orkestrel/interpret'
 *
 * collectRequiredFields(
 * 	objectShape({ age: numberShape(), term: optionalShape(numberShape()) }),
 * ) // ['age']
 * ```
 */
export function collectRequiredFields(
	shape: ContractShape,
	path: readonly string[] = [],
): readonly string[] {
	if (shape.category === 'nullable') return collectRequiredFields(shape.inner, path)
	if (shape.category !== 'object') return path.length === 0 ? [] : [path.join('.')]
	const inner = Object.entries(shape.properties).flatMap(([key, property]) =>
		property.category === 'optional' ? [] : collectRequiredFields(property, [...path, key]),
	)
	return inner.length > 0 || path.length === 0 ? inner : [path.join('.')]
}

/**
 * Determines whether a field is filled by one of the given fields: itself, an enclosing one, or one
 * inside it.
 *
 * @param field - The dot-joined field
 * @param filled - The dot-joined fields something fills
 * @returns True if the field has a source
 *
 * @example
 * ```ts
 * import { matchesFilledField } from '@orkestrel/interpret'
 *
 * matchesFilledField('terms', ['terms.rate'])  // true
 * matchesFilledField('terms.rate', ['terms'])  // true
 * matchesFilledField('terms', ['term'])        // false
 * ```
 */
export function matchesFilledField(field: string, filled: readonly string[]): boolean {
	return filled.some(
		(other) => other === field || other.startsWith(`${field}.`) || field.startsWith(`${other}.`),
	)
}

/**
 * Asserts a value is a recipe that stands.
 *
 * @param recipe - The value to check
 * @throws {@link InterpretError} `'DEFINITION'` on a malformed recipe or one whose shape does not stand
 *
 * @example
 * ```ts
 * import { assertRecipe } from '@orkestrel/interpret'
 *
 * assertRecipe({ id: 'r' }) // throws InterpretError('DEFINITION')
 * ```
 */
export function assertRecipe(recipe: unknown): asserts recipe is Recipe {
	if (!isRecipe(recipe)) throw new InterpretError('DEFINITION', 'Recipe is malformed')
	const errors = scanRecipeShape(recipe)
	if (errors.length > 0) {
		throw new InterpretError(
			'DEFINITION',
			`Recipe "${recipe.id}" is invalid: ${errors.join(', ')}`,
			{ errors },
		)
	}
}

/**
 * Asserts a value handed back as an interpretation is one.
 *
 * @param value - The value to check
 * @throws {@link InterpretError} `'INTERPRETATION'` on a value `isInterpretation` refuses
 *
 * @example
 * ```ts
 * import { assertInterpretation } from '@orkestrel/interpret'
 *
 * assertInterpretation({ text: 'age 25' }) // throws InterpretError('INTERPRETATION')
 * ```
 */
export function assertInterpretation(value: unknown): asserts value is Interpretation {
	if (!isInterpretation(value)) {
		throw new InterpretError(
			'INTERPRETATION',
			`Expected an interpretation, as interpret() or amend() returns one; received ${preview(value)}`,
		)
	}
}

/**
 * Projects an interpretation to JSON, so it can cross a boundary.
 *
 * @remarks
 * A stage record holds live values and a subject may hold a non-finite number, so what crosses
 * is this projection: non-finite as `null`, `undefined` omitted.
 *
 * @param result - The interpretation
 * @returns Its JSON projection, which `interpretationContract` admits
 *
 * @example
 * ```ts
 * import { createInterpret, interpretationContract, projectInterpretation } from '@orkestrel/interpret'
 *
 * const interpret = createInterpret()
 * interpretationContract.is(projectInterpretation(interpret.interpret('hello'))) // true
 * interpret.destroy()
 * ```
 */
export function projectInterpretation(result: Interpretation): JSONValue | undefined {
	return projectValue(result, new Set(), { left: Number.POSITIVE_INFINITY })
}

/**
 * Determines whether two finite numbers agree within {@link READBACK_TOLERANCE}, optionally
 * checking `left` against `right * 100` for percent-scaled readings.
 *
 * @param left - The observed finite number
 * @param right - The expected finite number
 * @param percent - If `true`, also accepts `left` within tolerance of `right * 100`; if `false`, compares directly. Default: `false`
 * @returns True if `left` matches `right` within tolerance; false otherwise
 *
 * @example
 * ```ts
 * import { matchesTolerance } from '@orkestrel/interpret'
 *
 * matchesTolerance(5, 0.05, true) // true
 * matchesTolerance(10, 10) // true
 * ```
 */
export function matchesTolerance(left: number, right: number, percent = false): boolean {
	return (
		Math.abs(left - right) <= READBACK_TOLERANCE ||
		(percent && Math.abs(left - right * 100) <= READBACK_TOLERANCE)
	)
}

/**
 * Collects every finite number reachable inside a value up to {@link READBACK_NUMBER_DEPTH},
 * visiting each object or array at most once to guard against cyclic or shared graphs.
 *
 * @param value - The value to inspect
 * @returns Every finite number reached
 *
 * @example
 * ```ts
 * import { collectFiniteNumbers } from '@orkestrel/interpret'
 *
 * collectFiniteNumbers({ a: 10, b: [20, Number.NaN] }) // [10, 20]
 * ```
 */
export function collectFiniteNumbers(value: unknown): readonly number[] {
	const stack: Array<{ readonly value: unknown; readonly depth: number }> = [{ value, depth: 0 }]
	const seen = new Set<unknown>()
	const numbers: number[] = []
	while (stack.length > 0) {
		const current = stack.pop()
		if (current === undefined || current.depth > READBACK_NUMBER_DEPTH) continue
		if (isFiniteNumber(current.value)) {
			numbers.push(current.value)
			continue
		}
		if (isArray(current.value)) {
			if (seen.has(current.value)) continue
			seen.add(current.value)
			for (let index = current.value.length - 1; index >= 0; index -= 1) {
				stack.push({ value: current.value[index], depth: current.depth + 1 })
			}
			continue
		}
		if (isRecord(current.value)) {
			if (seen.has(current.value)) continue
			seen.add(current.value)
			const children = Object.values(current.value)
			for (let index = children.length - 1; index >= 0; index -= 1) {
				stack.push({ value: children[index], depth: current.depth + 1 })
			}
		}
	}
	return numbers
}

/**
 * Determines whether a read number matches any grounded finite number within
 * {@link READBACK_TOLERANCE}, accounting for percent scaling.
 *
 * @param entry - The read number to test
 * @param grounded - The finite numbers grounded in the definition, result, account, or subject
 * @returns True if `entry` has no finite value or matches a grounded number; false otherwise
 *
 * @example
 * ```ts
 * import { matchesGroundedNumber } from '@orkestrel/interpret'
 *
 * matchesGroundedNumber({ raw: '5%', start: 0, end: 2, value: 5, percent: true, sentence: 0, segment: 0 }, [0.05]) // true
 * ```
 */
export function matchesGroundedNumber(entry: ReadNumber, grounded: readonly number[]): boolean {
	const value = entry.value
	if (value === undefined) return true
	return grounded.some((candidate) => matchesTolerance(value, candidate, entry.percent === true))
}

/**
 * Determines whether a read number matches any valid numeric or formatted value of a read-back
 * field within {@link READBACK_TOLERANCE}.
 *
 * @param entry - The read number to test
 * @param field - The field's valid values and formatted numbers
 * @returns True if `entry` matches the field's numeric values; false otherwise
 *
 * @example
 * ```ts
 * import { matchesFieldNumber } from '@orkestrel/interpret'
 *
 * matchesFieldNumber(
 * 	{ raw: '10%', start: 0, end: 3, value: 10, percent: true, sentence: 0, segment: 0 },
 * 	{ values: [0.1], numbers: [10] },
 * ) // true
 * ```
 */
export function matchesFieldNumber(
	entry: ReadNumber,
	field: Pick<ReadbackField, 'values' | 'numbers'>,
): boolean {
	const value = entry.value
	if (value === undefined) return false
	const numericValues = field.values.filter((candidate): candidate is number =>
		isFiniteNumber(candidate),
	)
	return (
		numericValues.some((candidate) => matchesTolerance(value, candidate, entry.percent === true)) ||
		field.numbers.some((candidate) => matchesTolerance(value, candidate))
	)
}

/**
 * Finds all Unicode whole-phrase spans of `phrase` inside `text`.
 *
 * @param text - The text to search
 * @param phrase - The phrase to locate on Unicode letter/digit boundaries
 * @returns Every matching span in `text`
 *
 * @example
 * ```ts
 * import { findPhraseSpans } from '@orkestrel/interpret'
 *
 * findPhraseSpans('Detail method details', 'detail') // [{ start: 0, end: 6 }]
 * ```
 */
export function findPhraseSpans(text: string, phrase: string): readonly TextSpan[] {
	const trimmed = phrase.trim()
	if (trimmed.length === 0 || text.length === 0) return []
	const words = [...trimmed.matchAll(/[\p{L}\p{N}]+/gu)].map((match) => match[0])
	if (words.length > 0 && words.every((word) => /^[\x20-\x7e]+$/.test(word))) {
		const lowerText = text.toLowerCase()
		if (words.some((word) => !lowerText.includes(word.toLowerCase()))) return []
	}
	const cacheSlot = Symbol.for('@orkestrel/interpret:phrasePatterns')
	const cacheRaw: unknown = Reflect.get(findPhraseSpans, cacheSlot)
	const patternCache = cacheRaw instanceof Map ? cacheRaw : new Map<string, RegExp>()
	if (!(cacheRaw instanceof Map)) Reflect.set(findPhraseSpans, cacheSlot, patternCache)
	const cacheKey = words.length > 0 ? `W:${words.join('\0')}` : `T:${trimmed}`
	const existing: unknown = patternCache.get(cacheKey)
	const pattern =
		existing instanceof RegExp
			? existing
			: words.length > 0
				? new RegExp(
						`(?<![\\p{L}\\p{N}])${words.map((word) => escapeRegExp(word)).join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`,
						'giu',
					)
				: new RegExp(escapeRegExp(trimmed), 'gi')
	if (!(existing instanceof RegExp)) {
		if (patternCache.size >= 1024) patternCache.clear()
		patternCache.set(cacheKey, pattern)
	}
	return [...text.matchAll(pattern)].map((match) => ({
		start: match.index,
		end: match.index + match[0].length,
	}))
}

/**
 * Computes one-to-one anchor-to-number bindings inside a clause using unique-candidate
 * propagation followed by shortest character gap.
 *
 * @typeParam TAnchor - Anchor metadata extending `TextSpan`
 * @param entries - Anchor candidate lists ordered by gap
 * @returns Computed anchor-to-number bindings
 *
 * @example
 * ```ts
 * import { computeAnchorClaims } from '@orkestrel/interpret'
 *
 * const number = { raw: '30', start: 7, end: 9, value: 30, sentence: 0, segment: 0 }
 * computeAnchorClaims([{ index: 0, anchor: { start: 0, end: 3 }, candidates: [{ index: 0, number, gap: 4 }] }]).length // 1
 * ```
 */
export function computeAnchorClaims<TAnchor extends TextSpan>(
	entries: ReadonlyArray<ReadbackAnchorLink<TAnchor>>,
): ReadonlyArray<ReadbackAnchorClaim<TAnchor>> {
	const steps = entries.reduce<
		ReadonlyArray<readonly [number, number, ReadbackAnchorClaim<TAnchor>]>
	>((resolved) => {
		const claimedAnchors = new Set(resolved.map((entry) => entry[0]))
		const claimedNumbers = new Set(resolved.map((entry) => entry[1]))
		const open = entries
			.filter((entry) => !claimedAnchors.has(entry.index))
			.map((entry) => ({
				...entry,
				candidates: entry.candidates.filter((candidate) => !claimedNumbers.has(candidate.index)),
			}))
			.filter((entry) => entry.candidates.length > 0)
		if (open.length === 0) return resolved
		const forced = open.find((entry) => entry.candidates.length === 1)
		const chosen =
			forced ??
			open.reduce((best, current) => {
				const bestGap = best.candidates[0]?.gap ?? Number.POSITIVE_INFINITY
				const currentGap = current.candidates[0]?.gap ?? Number.POSITIVE_INFINITY
				return currentGap < bestGap ? current : best
			})
		const top = chosen.candidates[0]
		if (top === undefined) return resolved
		return [...resolved, [chosen.index, top.index, { anchor: chosen.anchor, number: top.number }]]
	}, [])
	return steps.map((step) => step[2])
}

/**
 * Combines expected and rival polarity evidence into a {@link ReadbackPolarity} verdict.
 *
 * @param hasExpected - If `true`, the text states the expected verdict; if `false`, it does not
 * @param hasRival - If `true`, the text states a contradicting verdict; if `false`, it does not
 * @returns `'ambiguous'`, `'matched'`, `'inverted'`, or `'missing'`
 *
 * @example
 * ```ts
 * import { combineReadbackPolarity } from '@orkestrel/interpret'
 *
 * combineReadbackPolarity(true, false) // 'matched'
 * combineReadbackPolarity(true, true) // 'ambiguous'
 * combineReadbackPolarity(false, true) // 'inverted'
 * combineReadbackPolarity(false, false) // 'missing'
 * ```
 */
export function combineReadbackPolarity(hasExpected: boolean, hasRival: boolean): ReadbackPolarity {
	if (hasExpected && hasRival) return 'ambiguous'
	if (hasExpected) return 'matched'
	if (hasRival) return 'inverted'
	return 'missing'
}

/**
 * Determines whether a predicate-scoped negation immediately precedes `position` inside a clause
 * within {@link READBACK_NEGATION_WINDOW} words, ignoring leading prepositional phrases.
 *
 * @param clauseText - The clause text
 * @param position - The character offset of the phrase being tested
 * @returns True if a predicate negation applies at `position`; false otherwise
 *
 * @example
 * ```ts
 * import { hasNegationBefore } from '@orkestrel/interpret'
 *
 * hasNegationBefore('Loan review does not hold', 21) // true
 * hasNegationBefore('With no debt on file the loan holds', 30) // false
 * ```
 */
export function hasNegationBefore(clauseText: string, position: number): boolean {
	const prefix = clauseText.slice(0, position)
	const words = [...prefix.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)?/gu)].map((match) =>
		match[0].toLowerCase(),
	)
	const windowWords = words.slice(-READBACK_NEGATION_WINDOW)
	if (windowWords.length === 0) return false
	const windowText = windowWords.join(' ')
	if (/\bfails?\s+to\b/i.test(windowText)) return true
	const slot = Symbol.for('@orkestrel/interpret:negationPattern')
	const cached: unknown = Reflect.get(hasNegationBefore, slot)
	const cuePattern =
		cached instanceof RegExp ? cached : new RegExp(NEGATION_PATTERN.source, NEGATION_PATTERN.flags)
	if (!(cached instanceof RegExp)) Reflect.set(hasNegationBefore, slot, cuePattern)
	const cues = [...windowText.matchAll(cuePattern)].map((match) => match[0].toLowerCase())
	if (cues.length === 0) return false
	if (cues.some((cue) => cue !== 'no')) return true
	const lastWord = windowWords[windowWords.length - 1]
	if (lastWord === 'no') return true
	return /\b(?:is|are|was|were)\s+no\b/i.test(windowText)
}

/**
 * Collects every family finding carried by a qualification or program result.
 *
 * @param result - The reasoned or family result to inspect
 * @returns All findings on `result`, or an empty list for non-family results
 *
 * @example
 * ```ts
 * import { collectFamilyFindings } from '@orkestrel/interpret'
 *
 * collectFamilyFindings({
 * 	id: 'q',
 * 	name: 'Q',
 * 	success: true,
 * 	eligibility: 'eligible',
 * 	scopes: {},
 * 	findings: [],
 * 	derivations: [],
 * 	refusals: [],
 * 	faults: [],
 * }) // []
 * ```
 */
export function collectFamilyFindings(
	result: ReasonResult | FamilyResult,
): readonly FamilyFinding[] {
	if ('reasoning' in result) return []
	if ('findings' in result) return result.findings
	if ('qualification' in result) {
		return [...result.qualification.findings, ...result.determinations]
	}
	return []
}

/**
 * Extracts the snapshot of a workflow result, owned and admitted.
 *
 * @remarks
 * The `snapshot` method is called once, and the `cloneFamilyWorkflowSnapshot` function copies its
 * return, reading each member once, before the `isFamilyWorkflowSnapshot` guard checks the copy. A
 * member that throws as it is read gives the `undefined` value.
 *
 * @param result - The workflow result to read
 * @returns The owned copy of the snapshot, or the `undefined` value where the `snapshot` method
 * throws or returns a value the `isFamilyWorkflowSnapshot` guard refuses
 *
 * @example
 * ```ts
 * import { extractFamilyWorkflowSnapshot } from '@orkestrel/interpret'
 *
 * extractFamilyWorkflowSnapshot({
 * 	workflow: { snapshot: () => ({ phases: [] }) },
 * 	status: 'completed',
 * }) // { phases: [] }
 * ```
 */
export function extractFamilyWorkflowSnapshot(
	result: FamilyWorkflowResult,
): FamilyWorkflowSnapshot | undefined {
	const owned = attempt(() => cloneFamilyWorkflowSnapshot(result.workflow.snapshot()))
	if (!isSuccess(owned)) return undefined
	return isFamilyWorkflowSnapshot(owned.value) ? owned.value : undefined
}

/**
 * Collects the name gaps of a workflow definition: its own, each phase's, and each task's.
 *
 * @remarks
 * A workflow holds no field, so a name is the only word its account can lack.
 *
 * @param definition - The workflow definition to audit
 * @returns Each part whose name is its id or blank, in position order, repeats included
 *
 * @example
 * ```ts
 * import { collectWorkflowGaps } from '@orkestrel/interpret'
 *
 * collectWorkflowGaps({
 * 	id: 'release',
 * 	name: 'Release',
 * 	phases: [{ id: 'build', name: 'build', tasks: [] }],
 * }) // [{ word: 'name', part: 'phase', id: 'build' }]
 * ```
 */
export function collectWorkflowGaps(definition: FamilyWorkflow): readonly GlossaryGap[] {
	return [
		...collectNameGaps('definition', definition),
		...definition.phases.flatMap((phase) => [
			...collectNameGaps('phase', phase),
			...phase.tasks.flatMap((task) => collectNameGaps('task', task)),
		]),
	]
}

/**
 * Collects normalized active verdict, rule, refusal, and frame cue phrases from the resolved lexicon
 * and glossary.
 *
 * @param lexicon - The resolved lexicon in force
 * @param glossary - The resolved glossary in force
 * @returns Normalized cue phrase lists keyed by `CheckState`
 */
export function collectActiveCues(
	lexicon: Lexicon,
	glossary: Glossary,
): Readonly<Record<CheckState, readonly string[]>> {
	const buckets: Readonly<Record<CheckState, Set<string>>> = {
		met: new Set<string>(),
		unmet: new Set<string>(),
		unread: new Set<string>(),
	}
	const stateTables = [lexicon.cues, lexicon.verdicts, lexicon.rules, lexicon.checks]
	for (const state of ['met', 'unmet', 'unread'] as const) {
		const target = buckets[state]
		for (const table of stateTables) {
			const entry = table[state]
			const words = isArray(entry) ? entry : isString(entry) ? [entry] : []
			for (const word of words) {
				const cleaned = word.trim().toLowerCase()
				if (cleaned !== '') target.add(cleaned)
			}
		}
		for (const word of glossary.cues?.[state] ?? []) {
			const cleaned = word.trim().toLowerCase()
			if (cleaned !== '') target.add(cleaned)
		}
	}
	for (const word of [
		lexicon.eligibilities.eligible,
		lexicon.statuses.eligible,
		lexicon.statuses.conditional,
		lexicon.dispositions.approved,
		...lexicon.cues.approved,
	]) {
		const cleaned = word.trim().toLowerCase()
		if (cleaned !== '') buckets.met.add(cleaned)
	}
	for (const word of [
		lexicon.eligibilities.ineligible,
		lexicon.statuses.ineligible,
		lexicon.dispositions.denied,
		...lexicon.cues.denied,
	]) {
		const cleaned = word.trim().toLowerCase()
		if (cleaned !== '') buckets.unmet.add(cleaned)
	}
	for (const word of [
		lexicon.eligibilities.referral,
		lexicon.statuses.referral,
		lexicon.statuses.incomplete,
		lexicon.statuses.unrated,
		lexicon.dispositions.submitted,
		...lexicon.cues.submitted,
		lexicon.frames['result.refused'].replace(/\{\{[^}]+\}\}/g, '').replace(/\s+/g, ' '),
		lexicon.frames['result.partial'].replace(/\{\{[^}]+\}\}/g, '').replace(/\s+/g, ' '),
	]) {
		const cleaned = word.trim().toLowerCase()
		if (cleaned !== '') buckets.unread.add(cleaned)
	}
	return Object.freeze({
		met: Object.freeze([...buckets.met]),
		unmet: Object.freeze([...buckets.unmet]),
		unread: Object.freeze([...buckets.unread]),
	})
}

/**
 * Extracts normalized literal linking phrases between `{{label}}` and a value slot from active
 * `fact.*`, `result.solution`, and `source.*` lexicon frames.
 *
 * @param lexicon - The resolved lexicon in force
 * @returns Deduplicated literal link phrases extracted from active frames
 */
export function collectActiveLinks(lexicon: Lexicon): readonly string[] {
	const links = new Set<string>()
	for (const [id, frame] of Object.entries(lexicon.frames)) {
		if (!id.startsWith('fact.') && id !== 'result.solution' && !id.startsWith('source.')) continue
		for (const number of AGREEMENT_NUMBERS) {
			const expanded = frame
				.replaceAll('{{be}}', lexicon.agreements.be[number])
				.replaceAll('{{do}}', lexicon.agreements.do[number])
			const match = /\{\{label\}\}([^{]+)\{\{(?:actual|value)\}\}/.exec(expanded)
			const literal = match?.[1]?.trim().toLowerCase()
			if (literal !== undefined && literal !== '' && !READBACK_FORWARD_CUE_PATTERN.test(literal)) {
				links.add(literal)
			}
		}
	}
	return Object.freeze([...links])
}

/**
 * Extracts balanced pushdown syntactic scopes from normalized read-back text in linear time.
 *
 * @param text - Normalized read-back text
 * @returns Ordered top-level `'sentence'` scopes with nested `'heading'`, `'clause'`, and `'aside'` children
 *
 * @example
 * ```ts
 * import { extractReadbackScopes } from '@orkestrel/interpret'
 *
 * extractReadbackScopes('Loan passes, because Age is 25 (minimum 21).')[0]?.scopes.map((s) => s.role)
 * // ['nucleus', 'premise']
 * ```
 */
export function extractReadbackScopes(text: string): readonly ReadbackScope[] {
	if (text.trim().length === 0) return []
	const textLength = text.length
	const stack: Array<{
		readonly close: string
		readonly start: number
		readonly children: ReadbackScope[]
	}> = []
	const topAsides: ReadbackScope[] = []
	for (let index = 0; index < textLength; index += 1) {
		const ch = text.charAt(index)
		if (ch !== '(' && ch !== '[' && ch !== ')' && ch !== ']') continue
		const slashPositions: number[] = []
		for (let pos = index - 1; pos >= 0 && text.charCodeAt(pos) === 92; pos -= 1) {
			slashPositions.push(pos)
		}
		if (slashPositions.length % 2 === 1) continue
		if (ch === '(' || ch === '[') {
			stack.push({ close: ch === '(' ? ')' : ']', start: index, children: [] })
			continue
		}
		const matchIdx = stack.findLastIndex((frame) => frame.close === ch)
		if (matchIdx === -1) continue
		const dropped = stack.splice(matchIdx + 1)
		for (const unclosed of dropped) topAsides.push(...unclosed.children)
		const matched = stack.pop()
		if (matched === undefined) continue
		const aside: ReadbackScope = {
			start: matched.start,
			end: index + 1,
			bracket: 'aside',
			scopes: matched.children,
		}
		const parent = stack[stack.length - 1]
		if (parent === undefined) topAsides.push(aside)
		else parent.children.push(aside)
	}
	for (const unclosed of stack) topAsides.push(...unclosed.children)
	topAsides.sort((left, right) => left.start - right.start)
	const inAside = new Uint8Array(textLength)
	const asideStartAt = new Int32Array(textLength).fill(-1)
	for (let asideIdx = 0; asideIdx < topAsides.length; asideIdx += 1) {
		const aside = topAsides[asideIdx]
		if (aside === undefined) continue
		inAside.fill(1, aside.start, aside.end)
		asideStartAt[aside.start] = asideIdx
	}
	const sentenceBreaks: number[] = []
	for (let index = 0; index < textLength; index += 1) {
		if (inAside[index] !== 0) continue
		const ch = text.charAt(index)
		if (
			ch === '\n' ||
			ch === ';' ||
			ch === '!' ||
			ch === '?' ||
			(ch === '.' && !/\d/.test(text.charAt(index + 1)))
		) {
			sentenceBreaks.push(index)
		}
	}
	const starts = [0, ...sentenceBreaks.map((pos) => pos + 1)]
	const ends = [...sentenceBreaks, textLength]
	const clauseSlot = Symbol.for('@orkestrel/interpret:readbackClauseScopePattern')
	const cachedClause: unknown = Reflect.get(extractReadbackScopes, clauseSlot)
	const clauseScopePattern =
		cachedClause instanceof RegExp
			? cachedClause
			: new RegExp(READBACK_CLAUSE_SCOPE_PATTERN.source, READBACK_CLAUSE_SCOPE_PATTERN.flags)
	if (!(cachedClause instanceof RegExp)) {
		Reflect.set(extractReadbackScopes, clauseSlot, clauseScopePattern)
	}
	const leadPattern = /^(?:because|since|given\s+that|given|as|due\s+to|when|if|provided\s+that)\b/i
	const sentences: ReadbackScope[] = []
	for (let sentIdx = 0; sentIdx < starts.length; sentIdx += 1) {
		const rawStart = starts[sentIdx] ?? 0
		const rawEnd = ends[sentIdx] ?? textLength
		const slice = text.slice(rawStart, rawEnd)
		const leadTrim = slice.length - slice.trimStart().length
		const trailTrim = slice.length - slice.trimEnd().length
		const sentStart = rawStart + leadTrim
		const sentEnd = rawEnd - trailTrim
		if (sentStart >= sentEnd) continue
		const sentSlice = text.slice(sentStart, sentEnd)
		const firstMarkerMatch = [...sentSlice.matchAll(clauseScopePattern)].find(
			(entry) => inAside[sentStart + entry.index] === 0,
		)
		const firstMarkerPos =
			firstMarkerMatch === undefined ? sentEnd : sentStart + firstMarkerMatch.index
		const colonMatch = [...text.slice(sentStart, firstMarkerPos).matchAll(/:/g)].find((entry) => {
			const pos = sentStart + entry.index
			return inAside[pos] === 0 && !/\d:\d/.test(text.slice(Math.max(0, pos - 1), pos + 2))
		})
		const children: ReadbackScope[] = []
		const colon = colonMatch === undefined ? -1 : sentStart + colonMatch.index
		const hasHeading =
			colon !== -1 &&
			text.slice(sentStart, colon).trim().length > 0 &&
			text.slice(colon + 1, sentEnd).trim().length > 0
		if (hasHeading) {
			const hSlice = text.slice(sentStart, colon)
			const hStart = sentStart + (hSlice.length - hSlice.trimStart().length)
			const hEnd = colon - (hSlice.length - hSlice.trimEnd().length)
			const headingScopes: ReadbackScope[] = []
			for (let pos = hStart; pos < hEnd; pos += 1) {
				const asideIdx = asideStartAt[pos] ?? -1
				if (asideIdx === -1) continue
				const aside = topAsides[asideIdx]
				if (aside !== undefined && aside.end <= hEnd) headingScopes.push(aside)
			}
			children.push({
				start: hStart,
				end: hEnd,
				bracket: 'heading',
				role: 'nucleus',
				scopes: headingScopes,
			})
		}
		const bodyRawStart = hasHeading ? colon + 1 : sentStart
		const bodyRawSlice = text.slice(bodyRawStart, sentEnd)
		const bodyStart = bodyRawStart + (bodyRawSlice.length - bodyRawSlice.trimStart().length)
		const bodyEnd = sentEnd - (bodyRawSlice.length - bodyRawSlice.trimEnd().length)
		if (bodyStart < bodyEnd) {
			const bodyText = text.slice(bodyStart, bodyEnd)
			const rawSplits: Array<{ readonly offset: number; readonly role: ReadbackRole }> = []
			for (const match of bodyText.matchAll(clauseScopePattern)) {
				const abs = bodyStart + match.index
				if (inAside[abs] !== 0) continue
				const word = match[0].toLowerCase()
				const role: ReadbackRole = /^(?:when|if|provided)/i.test(word)
					? 'condition'
					: /^(?:but|however|whereas)/i.test(word)
						? 'nucleus'
						: 'premise'
				rawSplits.push({ offset: abs, role })
			}
			const clauseStarts: Array<{ readonly offset: number; readonly role: ReadbackRole }> = [
				{
					offset: bodyStart,
					role: rawSplits[0]?.offset === bodyStart ? rawSplits[0].role : 'nucleus',
				},
				...rawSplits.filter((entry) => entry.offset > bodyStart),
			]
			const commaExpanded: Array<{
				readonly start: number
				readonly end: number
				readonly role: ReadbackRole
			}> = []
			for (let idx = 0; idx < clauseStarts.length; idx += 1) {
				const cur = clauseStarts[idx]
				const nxt = clauseStarts[idx + 1]
				if (cur === undefined) continue
				const cEnd = nxt?.offset ?? bodyEnd
				const cSlice = text.slice(cur.offset, cEnd)
				const cStart = cur.offset + (cSlice.length - cSlice.trimStart().length)
				const trimmedEnd = cEnd - (cSlice.length - cSlice.trimEnd().length)
				if (cStart >= trimmedEnd) continue
				const startsSubordinate =
					idx === 0 &&
					(cur.role === 'premise' || cur.role === 'condition') &&
					leadPattern.test(text.slice(cStart, trimmedEnd))
				const commaMatch = startsSubordinate
					? [...text.slice(cStart, trimmedEnd).matchAll(/,/g)].find((entry) => {
							const pos = cStart + entry.index
							return (
								inAside[pos] === 0 &&
								!/^\s*(?:which|who|whom|whose|where)\b/i.test(text.slice(pos + 1, trimmedEnd))
							)
						})
					: undefined
				const commaPos = commaMatch === undefined ? -1 : cStart + commaMatch.index
				if (commaPos > cStart && commaPos + 1 < trimmedEnd) {
					const firstEnd =
						commaPos -
						(text.slice(cStart, commaPos).length - text.slice(cStart, commaPos).trimEnd().length)
					const secondRaw = text.slice(commaPos + 1, trimmedEnd)
					const secondStart = commaPos + 1 + (secondRaw.length - secondRaw.trimStart().length)
					if (cStart < firstEnd) {
						commaExpanded.push({ start: cStart, end: firstEnd, role: cur.role })
					}
					if (secondStart < trimmedEnd) {
						commaExpanded.push({ start: secondStart, end: trimmedEnd, role: 'nucleus' })
					}
				} else {
					commaExpanded.push({ start: cStart, end: trimmedEnd, role: cur.role })
				}
			}
			for (const entry of commaExpanded) {
				const clauseScopes: ReadbackScope[] = []
				for (let pos = entry.start; pos < entry.end; pos += 1) {
					const asideIdx = asideStartAt[pos] ?? -1
					if (asideIdx === -1) continue
					const aside = topAsides[asideIdx]
					if (aside !== undefined && aside.end <= entry.end) clauseScopes.push(aside)
				}
				children.push({
					start: entry.start,
					end: entry.end,
					bracket: 'clause',
					role: entry.role,
					scopes: clauseScopes,
				})
			}
		}
		sentences.push({ start: sentStart, end: sentEnd, bracket: 'sentence', scopes: children })
	}
	return sentences
}

/**
 * Collects unified phrase entries for account names, part names, field labels, and short labels.
 *
 * @param accountName - The narrated top-level account name
 * @param partNames - Child rule, group, factor, line, or scope names
 * @param fields - Aggregated field records for the narration
 * @param shorts - Optional `glossary.shorts` lookup table
 * @returns Deduplicated phrase entries in scan order
 *
 * @example
 * ```ts
 * import { collectReadbackPhrases } from '@orkestrel/interpret'
 *
 * collectReadbackPhrases('Loan', ['Adult'], [], { age: 'Age' }).length // 2
 * ```
 */
export function collectReadbackPhrases(
	accountName: string,
	partNames: readonly string[],
	fields: readonly ReadbackField[],
	shorts?: Readonly<Record<string, string>>,
): readonly ReadbackPhrase[] {
	const entries: ReadbackPhrase[] = []
	const seen = new Set<string>()
	const raw: ReadbackPhrase[] = [
		...(accountName.trim().length > 0 ? [{ text: accountName.trim(), id: accountName }] : []),
		...partNames
			.filter((part) => part.trim().length > 0)
			.map((part) => ({ text: part.trim(), id: part })),
		...fields.flatMap<ReadbackPhrase>((field) => {
			const list: ReadbackPhrase[] = []
			if (field.label.trim().length > 0) {
				list.push({ text: field.label.trim(), field: field.field })
			}
			const shortWord = findWord(shorts, field.key)
			if (shortWord !== undefined && shortWord.trim().length > 0) {
				list.push({ text: shortWord.trim(), field: field.field })
			}
			return list
		}),
	]
	for (const entry of raw) {
		const key = `${entry.text.toLowerCase()}|${entry.id ?? ''}|${entry.field === undefined ? '' : formatField(entry.field)}`
		if (seen.has(key)) continue
		seen.add(key)
		entries.push(Object.freeze(entry))
	}
	return Object.freeze(entries)
}

/**
 * Scans normalized read-back text for longest-match occurrences of phrase entries, dropping
 * mentions strictly contained inside longer matched spans.
 *
 * @param text - Normalized read-back text
 * @param phrases - Phrase entries to locate
 * @returns Non-contained mentions ordered by `start` ascending
 *
 * @example
 * ```ts
 * import { scanReadbackMentions } from '@orkestrel/interpret'
 *
 * scanReadbackMentions('Applicant age is 25', [
 * 	{ text: 'Applicant age', field: 'age' },
 * 	{ text: 'age', field: 'other' },
 * ]).map((m) => m.phrase.text) // ['Applicant age']
 * ```
 */
export function scanReadbackMentions(
	text: string,
	phrases: readonly ReadbackPhrase[],
): readonly ReadbackMention[] {
	if (text.length === 0 || phrases.length === 0) return []
	const fastCase = !/[^\u0020-\u007e\r\n\t]/.test(text)
	const tokenStarts: number[] = []
	const tokenEnds: number[] = []
	const tokenLowers: string[] = []
	const byWord = new Map<string, number[]>()
	if (fastCase) {
		for (const found of text.matchAll(/[\p{L}\p{N}]+/gu)) {
			const index = tokenLowers.length
			tokenStarts.push(found.index)
			tokenEnds.push(found.index + found[0].length)
			const lower = found[0].toLowerCase()
			tokenLowers.push(lower)
			const bucket = byWord.get(lower)
			if (bucket === undefined) byWord.set(lower, [index])
			else bucket.push(index)
		}
	}
	const raw: ReadbackMention[] = []
	for (const phrase of phrases) {
		const trimmed = phrase.text.trim()
		if (trimmed.length === 0) continue
		const words = [...trimmed.matchAll(/[\p{L}\p{N}]+/gu)].map((match) => match[0].toLowerCase())
		if (words.length === 0 || !fastCase || /[^\u0020-\u007e\r\n\t]/.test(trimmed)) {
			for (const span of findPhraseSpans(text, phrase.text)) {
				raw.push({ start: span.start, end: span.end, phrase })
			}
			continue
		}
		const firstWord = words[0]
		const positions = firstWord === undefined ? undefined : byWord.get(firstWord)
		if (positions === undefined) continue
		if (words.length === 1) {
			for (const pos of positions) {
				const start = tokenStarts[pos]
				const end = tokenEnds[pos]
				if (start !== undefined && end !== undefined) raw.push({ start, end, phrase })
			}
			continue
		}
		let nextPos = 0
		for (let idx = 0; idx < positions.length; idx += 1) {
			const pos = positions[idx]
			if (pos === undefined || pos < nextPos) continue
			const limit = words.length
			const matched = words.every((word, offset) => tokenLowers[pos + offset] === word)
			if (!matched) continue
			const start = tokenStarts[pos]
			const end = tokenEnds[pos + limit - 1]
			if (start !== undefined && end !== undefined) {
				raw.push({ start, end, phrase })
				nextPos = pos + limit
			}
		}
	}
	const sorted = raw.toSorted((left, right) => left.start - right.start || right.end - left.end)
	let prevMaxEnd = -1
	let groupStart = -1
	let groupMaxEnd = -1
	const kept: ReadbackMention[] = []
	for (let idx = 0; idx < sorted.length; idx += 1) {
		const mention = sorted[idx]
		if (mention === undefined) continue
		if (mention.start !== groupStart) {
			prevMaxEnd = Math.max(prevMaxEnd, groupMaxEnd)
			groupStart = mention.start
			groupMaxEnd = mention.end
		}
		if (mention.end > prevMaxEnd && mention.end === groupMaxEnd) {
			kept.push(mention)
		}
	}
	const seen = new Set<string>()
	const unique: ReadbackMention[] = []
	for (const mention of kept) {
		const key = `${mention.start}:${mention.end}:${mention.phrase.id ?? ''}:${mention.phrase.field === undefined ? '' : formatField(mention.phrase.field)}`
		if (seen.has(key)) continue
		seen.add(key)
		unique.push(mention)
	}
	return unique
}

/**
 * Derives typed truth propositions from an `Account` tree without mutating any line.
 *
 * @param account - The narrated account to inspect
 * @returns Structured claims collected in pre-order across all account lines
 *
 * @example
 * ```ts
 * import { buildAccountLine, collectAccountClaims } from '@orkestrel/interpret'
 *
 * collectAccountClaims({
 * 	id: 'a',
 * 	name: 'A',
 * 	lines: [buildAccountLine({ role: 'reason', text: 'Age', decisive: true, source: { check: { field: 'age', operator: 'from', value: 18 } } })],
 * }).length // 1
 * ```
 */
export function collectAccountClaims(account: Account): readonly AccountClaim[] {
	const claims: AccountClaim[] = []
	const stack: Array<{ readonly line: AccountLine; readonly decisive: boolean }> = account.lines
		.map((line) => ({ line, decisive: line.decisive }))
		.toReversed()
	while (stack.length > 0) {
		const current = stack.pop()
		if (current === undefined) continue
		const { line, decisive } = current
		const {
			check,
			result,
			rule,
			fault,
			refusal,
			factor,
			group,
			equation,
			deduction,
			fact,
			finding,
			line: familyLine,
			pass,
			scope,
		} = line.source
		if (check !== undefined) {
			const comparison = isComparison(check.operator) ? check.operator : undefined
			const state = result?.state ?? line.state
			claims.push({
				field: check.field,
				...(rule === undefined ? {} : { rule }),
				...(comparison === undefined ? {} : { comparison }),
				...(result !== undefined && 'actual' in result ? { actual: result.actual } : {}),
				expected: check.value,
				...(state === undefined ? {} : { state }),
				decisive,
			})
		} else if (rule !== undefined) {
			claims.push({
				rule,
				...(line.state === undefined ? {} : { state: line.state }),
				decisive,
			})
		} else if (fault !== undefined) {
			claims.push({ field: fault.path, decisive })
		} else if (refusal !== undefined) {
			if (refusal.field !== undefined) {
				claims.push({
					field: refusal.field,
					...(refusal.actual === undefined ? {} : { actual: refusal.actual }),
					decisive,
				})
			} else {
				const partId =
					refusal.group ?? refusal.factor ?? refusal.rule ?? refusal.equation ?? refusal.deduction
				if (partId !== undefined) {
					claims.push({
						rule: partId,
						...(refusal.actual === undefined ? {} : { actual: refusal.actual }),
						decisive,
					})
				}
			}
		} else {
			const partId =
				factor ?? group ?? equation ?? deduction ?? finding ?? familyLine ?? pass ?? scope ?? fact
			if (partId !== undefined) {
				claims.push({
					rule: partId,
					...(line.state === undefined ? {} : { state: line.state }),
					decisive,
				})
			}
		}
		for (let index = line.lines.length - 1; index >= 0; index -= 1) {
			const child = line.lines[index]
			if (child !== undefined) stack.push({ line: child, decisive: decisive && child.decisive })
		}
	}
	return claims
}

/**
 * Inverts a normalized text span back to raw character offsets through a `Normalizer` edit log.
 *
 * @param span - Normalized character span
 * @param edits - Ordered edit records emitted by `Normalizer.normalize`
 * @returns Raw character span corresponding to `span`
 *
 * @example
 * ```ts
 * import { computeTextSpan } from '@orkestrel/interpret'
 *
 * computeTextSpan({ start: 5, end: 7 }, [{ raw: { start: 0, end: 3 }, normalized: { start: 0, end: 4 } }])
 * // { start: 4, end: 6 }
 * ```
 */
export function computeTextSpan(span: TextSpan, edits: readonly TextEdit[]): TextSpan {
	const ordered = edits.toSorted((left, right) => left.normalized.start - right.normalized.start)
	const resolved = ordered.reduce<{
		readonly start: number | undefined
		readonly end: number | undefined
		readonly delta: number
	}>(
		(acc, edit) => ({
			start:
				acc.start !== undefined
					? acc.start
					: span.start < edit.normalized.start
						? span.start - acc.delta
						: span.start < edit.normalized.end
							? edit.raw.start
							: undefined,
			end:
				acc.end !== undefined
					? acc.end
					: span.end <= edit.normalized.start
						? span.end - acc.delta
						: span.end <= edit.normalized.end
							? edit.raw.end
							: undefined,
			delta:
				acc.delta + (edit.normalized.end - edit.normalized.start - (edit.raw.end - edit.raw.start)),
		}),
		{ start: undefined, end: undefined, delta: 0 },
	)
	const start = Math.max(0, resolved.start ?? span.start - resolved.delta)
	const end = Math.max(start, resolved.end ?? span.end - resolved.delta)
	return { start, end }
}

/**
 * Scales a non-negative decimal digit string by an integer scale factor in exact base-10
 * arithmetic.
 *
 * @param digits - Unsigned digit string, optionally carrying thousands commas and a fractional part
 * @param scale - Positive safe-integer multiplier
 * @returns Exact scaled value, or `{ unreadable: 'precision' | 'overflow' }`
 *
 * @example
 * ```ts
 * import { computeScaledDecimal } from '@orkestrel/interpret'
 *
 * computeScaledDecimal('2.05', 1_000_000) // { value: 2050000 }
 * computeScaledDecimal('0.0000000001', 1000) // { unreadable: 'precision' }
 * ```
 */
export function computeScaledDecimal(digits: string, scale: number): DecimalScaleResult {
	const power =
		scale === 1_000
			? 3
			: scale === 1_000_000
				? 6
				: scale === 1_000_000_000
					? 9
					: scale === 100
						? 2
						: 0
	// Up to 15 digits fit a safe integer, so a scale that clears every decimal needs no big integers.
	if (power > 0 && digits.length <= 15) {
		let mantissa = 0
		let run = 0
		let grouped = false
		let decimals = -1
		let plain = true
		for (let index = 0; index < digits.length; index += 1) {
			const code = digits.charCodeAt(index)
			if (code >= 48 && code <= 57) {
				mantissa = mantissa * 10 + code - 48
				if (decimals >= 0) decimals += 1
				else run += 1
			} else if (code === 44 && decimals < 0 && (grouped ? run === 3 : run > 0 && run <= 3)) {
				grouped = true
				run = 0
			} else if (code === 46 && decimals < 0 && (!grouped || run === 3)) decimals = 0
			else {
				plain = false
				break
			}
		}
		const closed = decimals < 0 ? (grouped ? run === 3 : run > 0) : decimals > 0
		const factor = 10 ** (power - Math.max(0, decimals))
		if (
			plain &&
			closed &&
			decimals <= power &&
			mantissa <= Math.floor(Number.MAX_SAFE_INTEGER / factor)
		) {
			return { value: mantissa * factor }
		}
	}
	const trimmedDigits = digits.trim()
	if (!/^(?:\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)$/.test(trimmedDigits)) {
		return { unreadable: 'precision' }
	}
	const cleaned = trimmedDigits.replace(/,/g, '')
	if (!isFiniteNumber(scale) || scale <= 0 || !Number.isSafeInteger(scale)) {
		return { unreadable: 'precision' }
	}
	const parts = cleaned.split('.')
	const wholePart = parts[0] === undefined || parts[0] === '' ? '0' : parts[0]
	const fracPart = parts[1] ?? ''
	const fracLength = fracPart.length
	const productText = (BigInt(`${wholePart}${fracPart}`) * BigInt(scale)).toString()
	if (productText === '0') return { value: 0 }
	const trailingMatch = /0+$/.exec(productText)
	const stripped = Math.min(fracLength, trailingMatch?.[0].length ?? 0)
	const trimmed = productText.slice(0, productText.length - stripped)
	const remainingDecimals = fracLength - stripped
	if (remainingDecimals > 6) return { unreadable: 'precision' }
	const wholeDigits =
		remainingDecimals === 0
			? trimmed
			: trimmed.length <= remainingDecimals
				? '0'
				: trimmed.slice(0, trimmed.length - remainingDecimals)
	if (BigInt(wholeDigits) > BigInt(Number.MAX_SAFE_INTEGER)) return { unreadable: 'overflow' }
	const formatted =
		remainingDecimals === 0
			? trimmed
			: trimmed.length <= remainingDecimals
				? `0.${'0'.repeat(remainingDecimals - trimmed.length)}${trimmed}`
				: `${trimmed.slice(0, trimmed.length - remainingDecimals)}.${trimmed.slice(trimmed.length - remainingDecimals)}`
	const value = Number(formatted)
	if (!isFiniteNumber(value) || value > Number.MAX_SAFE_INTEGER) return { unreadable: 'overflow' }
	if (remainingDecimals === 0) {
		return Number.isSafeInteger(value) && BigInt(value).toString() === formatted
			? { value }
			: { unreadable: 'overflow' }
	}
	return value.toFixed(remainingDecimals) === formatted ? { value } : { unreadable: 'precision' }
}

/**
 * Folds prior same-domain turns chronologically with AGM conflict contraction so contested fields
 * do not carry over across turns.
 *
 * @param turns - Chronological prior interpretations
 * @param recipe - Target recipe whose domain and mappings govern carry-over
 * @returns Carried entities ready for `Clarifier` settlement
 *
 * @example
 * ```ts
 * import { objectShape, numberShape } from '@orkestrel/contract'
 * import { createQuantitativeDefinition, createFactorGroup, createFieldFactor } from '@orkestrel/reason'
 * import { collectCarriedEntities } from '@orkestrel/interpret'
 *
 * const recipe = {
 * 	id: 'r1',
 * 	name: 'R',
 * 	domain: 'd',
 * 	intents: ['calculate'],
 * 	mappings: [{ entity: 'hours', aliases: [], field: 'hours' }],
 * 	computations: [],
 * 	shape: objectShape({ hours: numberShape() }),
 * 	definition: createQuantitativeDefinition('r1', 'R', [createFactorGroup('g', 'sum', [createFieldFactor('hours', 'hours')])]),
 * }
 * collectCarriedEntities([], recipe) // []
 * ```
 */
export function collectCarriedEntities(
	turns: readonly Interpretation[],
	recipe: Recipe,
): readonly Entity[] {
	const carriedByField = new Map<string, Entity>()
	const domainLower = recipe.domain.toLowerCase()
	for (const turn of turns) {
		if (turn.recipe !== undefined) {
			if (turn.recipe !== recipe.id) continue
		} else if (
			turn.intent.domain === undefined ||
			turn.intent.domain.toLowerCase() !== domainLower
		) {
			continue
		}
		const contested = new Set<string>()
		for (const refusal of turn.refusals?.items ?? []) {
			if (
				refusal.field !== undefined &&
				(refusal.reason === 'conflict' ||
					refusal.reason === 'correction' ||
					refusal.reason === 'negation' ||
					refusal.reason === 'tie' ||
					refusal.reason === 'dimension' ||
					refusal.reason === 'part')
			) {
				const key = formatField(refusal.field)
				contested.add(key)
				carriedByField.delete(key)
			}
		}
		for (const entity of turn.entities) {
			const { category, detail } = entity.provenance
			if (category !== 'extracted' && category !== 'proposed' && category !== 'carried') continue
			const supplied = category === 'proposed' || (category === 'carried' && detail === 'proposed')
			const mapping = recipe.mappings.find((candidate) => candidate.entity === entity.name)
			if (mapping === undefined && !supplied) continue
			const key =
				mapping !== undefined
					? formatField(mapping.field)
					: formatField(findEntityField(entity, recipe.mappings))
			if (category === 'carried' && contested.has(key)) continue
			carriedByField.set(key, {
				name: entity.name,
				...(mapping === undefined && entity.field !== undefined ? { field: entity.field } : {}),
				value: entity.value,
				provenance: { category: 'carried', ...(supplied ? { detail: 'proposed' } : {}) },
				confidence: CONFIDENCE_CARRIED,
			})
		}
	}
	const ordered: Entity[] = []
	const emitted = new Set<string>()
	for (const mapping of recipe.mappings) {
		const key = formatField(mapping.field)
		const candidate = carriedByField.get(key)
		if (candidate === undefined || candidate.name !== mapping.entity) continue
		ordered.push(candidate)
		emitted.add(key)
	}
	for (const [key, candidate] of carriedByField) {
		if (emitted.has(key)) continue
		ordered.push(candidate)
	}
	return ordered
}

/**
 * Computes the exact decimal absolute difference between a finite numeric actual value and an
 * ordered single-bound check target (`above`, `below`, `from`, `to`), returning `undefined` when
 * zero, non-finite, exponent-formatted, or for any other operator.
 *
 * @param check - The authored check predicate
 * @param result - The evaluated check result
 * @returns The strictly positive exact decimal margin, or `undefined` when suppressed
 *
 * @example
 * ```ts
 * import { computeCheckMargin } from '@orkestrel/interpret'
 * import { createCheck } from '@orkestrel/reason'
 *
 * const check = createCheck('age', 'from', 18)
 * computeCheckMargin(check, { check, state: 'met', actual: 25 }) // 7
 * ```
 */
export function computeCheckMargin(check: Check, result: CheckResult): number | undefined {
	if (
		(check.operator !== 'above' &&
			check.operator !== 'below' &&
			check.operator !== 'from' &&
			check.operator !== 'to') ||
		(result.state !== 'met' && result.state !== 'unmet') ||
		!isFiniteNumber(result.actual) ||
		!isFiniteNumber(check.value)
	) {
		return undefined
	}
	const leftText = String(result.actual)
	const rightText = String(check.value)
	if (/[eE]/.test(leftText) || /[eE]/.test(rightText)) return undefined
	const leftMatch = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(leftText)
	const rightMatch = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(rightText)
	if (leftMatch === null || rightMatch === null) return undefined
	const leftFrac = leftMatch[3] ?? ''
	const rightFrac = rightMatch[3] ?? ''
	const scale = Math.max(leftFrac.length, rightFrac.length)
	const leftSigned = `${leftMatch[1] ?? ''}${leftMatch[2] ?? '0'}${leftFrac.padEnd(scale, '0')}`
	const rightSigned = `${rightMatch[1] ?? ''}${rightMatch[2] ?? '0'}${rightFrac.padEnd(scale, '0')}`
	const delta = BigInt(leftSigned) - BigInt(rightSigned)
	if (delta === 0n) return undefined
	const absText = (delta < 0n ? -delta : delta).toString()
	if (scale === 0) {
		const value = Number(absText)
		return isFiniteNumber(value) &&
			value > 0 &&
			Number.isSafeInteger(value) &&
			BigInt(value).toString() === absText
			? value
			: undefined
	}
	const padded = absText.padStart(scale + 1, '0')
	const intPart = padded.slice(0, padded.length - scale)
	const fracPart = padded.slice(padded.length - scale).replace(/0+$/, '')
	const decimal = fracPart === '' ? intPart : `${intPart}.${fracPart}`
	const value = Number(decimal)
	if (!isFiniteNumber(value) || value <= 0 || /[eE]/.test(String(value))) return undefined
	if (fracPart === '') {
		return Number.isSafeInteger(value) && BigInt(value).toString() === decimal ? value : undefined
	}
	return fracPart.length <= 20 &&
		value
			.toFixed(fracPart.length)
			.replace(/(\.\d*?)0+$/, '$1')
			.replace(/\.$/, '') === decimal
		? value
		: undefined
}

/**
 * Normalizes nested negations inside a guide expression using Strong Kleene De Morgan laws,
 * leaving `xor` unexpanded and inverting ordered numeric atoms only when `shape` proves the field
 * is a required non-nullable number.
 *
 * @param expression - The source logical expression
 * @param shape - Optional contract shape typing the subject's fields
 * @returns An equivalent normalized expression in Strong Kleene three-valued logic
 *
 * @example
 * ```ts
 * import { normalizeNegation } from '@orkestrel/interpret'
 * import { createAtom, createCompound } from '@orkestrel/reason'
 *
 * normalizeNegation(createCompound('not', [createCompound('not', [createAtom('ok', 'equals', true)])]))
 * ```
 */
export function normalizeNegation(expression: Expression, shape?: ContractShape): Expression {
	const stack: Array<
		| {
				readonly phase: 'visit'
				readonly node: Expression
				readonly negated: boolean
				readonly depth: number
		  }
		| {
				readonly phase: 'build'
				readonly operator: LogicalOperator
				readonly count: number
		  }
		| { readonly phase: 'wrapNot' }
	> = [{ phase: 'visit', node: expression, negated: false, depth: 0 }]
	const results: Expression[] = []
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) continue
		if (frame.phase === 'wrapNot') {
			const inner = results.pop()
			if (inner !== undefined) {
				results.push({ form: 'compound', operator: 'not', operands: [inner] })
			}
			continue
		}
		if (frame.phase === 'build') {
			const children = results.splice(results.length - frame.count, frame.count)
			results.push({ form: 'compound', operator: frame.operator, operands: children })
			continue
		}
		const { node, negated, depth } = frame
		if (depth > GUARD_DEPTH_LIMIT) {
			results.push(negated ? { form: 'compound', operator: 'not', operands: [node] } : node)
			continue
		}
		if (node.form === 'atom') {
			if (!negated) {
				results.push(node)
				continue
			}
			const op = node.check.operator
			if (op === 'equals' || op === 'not' || op === 'any' || op === 'none') {
				const flipped =
					op === 'equals' ? 'not' : op === 'not' ? 'equals' : op === 'any' ? 'none' : 'any'
				results.push({ form: 'atom', check: { ...node.check, operator: flipped } })
				continue
			}
			const segments = isArray(node.check.field) ? node.check.field : [node.check.field]
			const leaf =
				shape === undefined
					? undefined
					: segments.reduce<ContractShape | undefined>((current, segment) => {
							if (current === undefined || current.category !== 'object') return undefined
							if (!Object.hasOwn(current.properties, segment)) return undefined
							const property = current.properties[segment]
							return property !== undefined && property.category !== 'optional'
								? property
								: undefined
						}, shape)
			const validBound =
				op === 'above' || op === 'below' || op === 'from' || op === 'to'
					? isFiniteNumber(node.check.value)
					: (op === 'between' || op === 'outside') &&
						isArray(node.check.value) &&
						node.check.value.length === 2 &&
						isFiniteNumber(node.check.value[0]) &&
						isFiniteNumber(node.check.value[1]) &&
						node.check.value[0] <= node.check.value[1]
			if (
				leaf?.category === 'number' &&
				validBound &&
				(op === 'above' ||
					op === 'to' ||
					op === 'below' ||
					op === 'from' ||
					op === 'between' ||
					op === 'outside')
			) {
				const flipped =
					op === 'above'
						? 'to'
						: op === 'to'
							? 'above'
							: op === 'below'
								? 'from'
								: op === 'from'
									? 'below'
									: op === 'between'
										? 'outside'
										: 'between'
				results.push({ form: 'atom', check: { ...node.check, operator: flipped } })
				continue
			}
			results.push({ form: 'compound', operator: 'not', operands: [node] })
			continue
		}
		const { operator, operands } = node
		if (operator === 'not' && operands.length === 1 && operands[0] !== undefined) {
			stack.push({ phase: 'visit', node: operands[0], negated: !negated, depth: depth + 1 })
			continue
		}
		if (
			(operator === 'and' || operator === 'or') &&
			operands.length === 1 &&
			operands[0] !== undefined
		) {
			stack.push({ phase: 'visit', node: operands[0], negated, depth: depth + 1 })
			continue
		}
		if (operator === 'and' || operator === 'or') {
			const nextOperator = negated ? (operator === 'and' ? 'or' : 'and') : operator
			stack.push({ phase: 'build', operator: nextOperator, count: operands.length })
			for (let index = operands.length - 1; index >= 0; index -= 1) {
				const operand = operands[index]
				if (operand !== undefined) {
					stack.push({ phase: 'visit', node: operand, negated, depth: depth + 1 })
				}
			}
			continue
		}
		if (operator === 'implies' && operands.length === 2) {
			const [left, right] = operands
			if (left !== undefined && right !== undefined) {
				if (negated) {
					stack.push({ phase: 'build', operator: 'and', count: 2 })
					stack.push({ phase: 'visit', node: right, negated: true, depth: depth + 1 })
					stack.push({ phase: 'visit', node: left, negated: false, depth: depth + 1 })
				} else {
					stack.push({ phase: 'build', operator: 'implies', count: 2 })
					stack.push({ phase: 'visit', node: right, negated: false, depth: depth + 1 })
					stack.push({ phase: 'visit', node: left, negated: false, depth: depth + 1 })
				}
				continue
			}
		}
		if (negated) stack.push({ phase: 'wrapNot' })
		stack.push({ phase: 'build', operator, count: operands.length })
		for (let index = operands.length - 1; index >= 0; index -= 1) {
			const operand = operands[index]
			if (operand !== undefined) {
				stack.push({ phase: 'visit', node: operand, negated: false, depth: depth + 1 })
			}
		}
	}
	return results[0] ?? expression
}

/**
 * Infers the structural discourse relation between a child line and its parent verdict line in
 * {@link renderProse}.
 *
 * @remarks
 * Every decisive child realizes `'support'` regardless of surface state match; `'contrast'` fires
 * only on non-decisive settled lines whose state opposes a settled parent verdict.
 *
 * @param line - The child account line
 * @param verdict - The enclosing parent verdict line
 * @returns The derived {@link ProseRelation}
 *
 * @example
 * ```ts
 * import { buildAccountLine, inferProseRelation } from '@orkestrel/interpret'
 *
 * const verdict = buildAccountLine({ role: 'verdict', state: 'met', decisive: true, text: 'Passes' })
 * const child = buildAccountLine({ role: 'reason', state: 'met', decisive: true, text: 'Meets age' })
 * inferProseRelation(child, verdict) // 'support'
 * ```
 */
export function inferProseRelation(line: AccountLine, verdict: AccountLine): ProseRelation {
	if (line.decisive) return 'support'
	if (
		(verdict.state === 'met' || verdict.state === 'unmet') &&
		(line.state === 'met' || line.state === 'unmet') &&
		verdict.state !== line.state
	) {
		return 'contrast'
	}
	return 'addition'
}

/**
 * Determines whether two bound claims form an inclusive `[minimum, maximum]` interval pair on one
 * field with identical actual values and `minimum <= maximum`.
 *
 * @param lower - The inclusive lower claim (`operator: 'from'`, `state: 'met'`)
 * @param upper - The inclusive upper claim (`operator: 'to'`, `state: 'met'`)
 * @returns True if both claims fuse safely into an inclusive range; false otherwise
 *
 * @example
 * ```ts
 * import { matchesIntervalPair } from '@orkestrel/interpret'
 *
 * matchesIntervalPair(
 *   { field: 'age', comparison: 'from', actual: 30, expected: 18, state: 'met', decisive: true },
 *   { field: 'age', comparison: 'to', actual: 30, expected: 65, state: 'met', decisive: true },
 * ) // true
 * ```
 */
export function matchesIntervalPair(lower: AccountClaim, upper: AccountClaim): boolean {
	return (
		lower.field !== undefined &&
		upper.field !== undefined &&
		formatField(lower.field) === formatField(upper.field) &&
		lower.state === 'met' &&
		upper.state === 'met' &&
		lower.comparison === 'from' &&
		upper.comparison === 'to' &&
		isFiniteNumber(lower.expected) &&
		isFiniteNumber(upper.expected) &&
		lower.expected <= upper.expected &&
		isFiniteNumber(lower.actual) &&
		Object.is(lower.actual, upper.actual)
	)
}

/**
 * Resolves the declared grammatical number for a field path from a glossary, defaulting to
 * `'singular'`.
 *
 * @param field - The field path
 * @param glossary - The domain glossary
 * @returns The declared {@link AgreementNumber} (`'singular'` or `'plural'`)
 *
 * @example
 * ```ts
 * import { resolveAgreementNumber } from '@orkestrel/interpret'
 *
 * resolveAgreementNumber('items', { labels: { items: 'Line items' }, agreements: { items: 'plural' } }) // 'plural'
 * ```
 */
export function resolveAgreementNumber(field: FieldPath, glossary: Glossary): AgreementNumber {
	return findWord(glossary.agreements, formatField(field)) === 'plural' ? 'plural' : 'singular'
}

/**
 * Resolves a count-bearing frame template from `lexicon.counts` through `Intl.PluralRules(locale)`,
 * falling back to `.other` and then `lexicon.frames[key]`.
 *
 * @param key - The {@link CountKey} identifying the frame
 * @param count - The numeric tally driving plural-rule selection
 * @param lexicon - The resolved lexicon in force
 * @param locale - BCP-47 locale tag
 * @returns The selected frame template string
 *
 * @example
 * ```ts
 * import { DEFAULT_LEXICON, resolveCountFrame } from '@orkestrel/interpret'
 *
 * resolveCountFrame('result.derived', 2, DEFAULT_LEXICON, 'en-US')
 * ```
 */
export function resolveCountFrame(
	key: CountKey,
	count: number,
	lexicon: Lexicon,
	locale: string,
): string {
	const table = lexicon.counts[key]
	const fallback = lexicon.frames[key]
	const rulesSlot = Symbol.for('@orkestrel/interpret:pluralRules')
	const rulesRaw: unknown = Reflect.get(resolveCountFrame, rulesSlot)
	const rulesCache = rulesRaw instanceof Map ? rulesRaw : new Map<string, Intl.PluralRules>()
	if (!(rulesRaw instanceof Map)) Reflect.set(resolveCountFrame, rulesSlot, rulesCache)
	const selected = attempt(() => {
		const cached: unknown = rulesCache.get(locale)
		if (cached instanceof Intl.PluralRules) return cached.select(count)
		const created = new Intl.PluralRules(locale)
		if (rulesCache.size >= 64) rulesCache.clear()
		rulesCache.set(locale, created)
		return created.select(count)
	})
	const category = isSuccess(selected) ? selected.value : 'other'
	return table[category] ?? table.other ?? fallback
}

/**
 * Determines whether declared short labels in an account are case-insensitively injective across
 * every field label, part name, and account name so `short()` substitution cannot introduce reference
 * collisions.
 *
 * @param account - The account to inspect
 * @param narrator - The narrator supplying labels, shorts, and heads
 * @returns True when every active short label is globally injective across the account; false otherwise
 *
 * @example
 * ```ts
 * import { createNarrator, supportsProseShorts } from '@orkestrel/interpret'
 *
 * const narrator = createNarrator({ glossary: { labels: { age: 'Applicant age' }, shorts: { age: 'age' } } })
 * supportsProseShorts({ id: 'd', name: 'Decision', lines: [] }, narrator) // true
 * ```
 */
export function supportsProseShorts(account: Account, narrator: NarratorInterface): boolean {
	const fieldsByKey = new Map<string, FieldPath>()
	const partNames = new Set<string>()
	const accountLower = account.name.trim().toLowerCase()
	if (accountLower !== '') partNames.add(accountLower)
	const statusStems = (['met', 'unmet', 'unread'] as const).flatMap((state) => [
		narrator.phrase('rules', state, ''),
		narrator.phrase('verdicts', state, ''),
		narrator.phrase('breaches', state, ''),
	])
	const cleanStems = [
		...new Set(statusStems.map((stem) => stem.trim().toLowerCase()).filter((stem) => stem !== '')),
	].toSorted((left, right) => right.length - left.length)
	const stack: AccountLine[] = [...account.lines]
	const visited = new Set<AccountLine>()
	while (stack.length > 0) {
		const line = stack.pop()
		if (line === undefined || visited.has(line)) continue
		visited.add(line)
		const candidateField =
			line.source.check?.field ??
			(line.source.fault !== undefined && isFieldPath(line.source.fault.path)
				? line.source.fault.path
				: line.source.refusal?.field)
		if (candidateField !== undefined) {
			const key = formatField(candidateField)
			if (!fieldsByKey.has(key)) fieldsByKey.set(key, candidateField)
		}
		if (
			line.source.rule !== undefined ||
			line.source.group !== undefined ||
			line.source.factor !== undefined ||
			line.source.equation !== undefined ||
			line.source.deduction !== undefined ||
			line.source.pass !== undefined ||
			line.source.line !== undefined ||
			line.source.scope !== undefined
		) {
			const trimmed = line.text.trim().toLowerCase()
			if (trimmed !== '') partNames.add(trimmed)
			const colonPart = trimmed.split(':')[0]?.trim()
			if (colonPart !== undefined && colonPart !== '') partNames.add(colonPart)
			const parenPart = trimmed.split('(')[0]?.trim()
			if (parenPart !== undefined && parenPart !== '') partNames.add(parenPart)
			for (const stem of cleanStems) {
				if (!trimmed.endsWith(` ${stem}`)) continue
				const beforeStem = trimmed.slice(0, trimmed.length - stem.length - 1).trim()
				const withoutCopula = beforeStem
					.replace(/\s+is$/i, '')
					.replace(/^(?:outcome\s+(?:under|for)|result\s+for)\s+/i, '')
					.trim()
				if (withoutCopula !== '') partNames.add(withoutCopula)
			}
		}
		for (const child of line.lines) stack.push(child)
	}
	const entries = [...fieldsByKey.entries()].map(([key, field]) => {
		const label = narrator.label(field).trim().toLowerCase()
		const shortWord = narrator.short(field).trim().toLowerCase()
		const head = narrator.phrase('heads', key, '').trim().toLowerCase()
		return { key, label, shortWord, head }
	})
	const seenShorts = new Set<string>()
	for (const entry of entries) {
		if (entry.shortWord === '' || seenShorts.has(entry.shortWord)) return false
		seenShorts.add(entry.shortWord)
		if (entry.shortWord === entry.label) continue
		if (partNames.has(entry.shortWord)) return false
		if (
			entries.some(
				(other) =>
					other.key !== entry.key &&
					(other.label === entry.shortWord ||
						other.shortWord === entry.shortWord ||
						(other.head !== '' && other.head === entry.shortWord)),
			)
		) {
			return false
		}
	}
	return true
}

/**
 * Converts an exact `BigInt` rational `numerator / denominator` into an exact JS number with at
 * most six fractional digits and safe JS integer magnitude, or returns `{ unreadable }`.
 *
 * @param numerator - Exact rational numerator
 * @param denominator - Exact non-zero rational denominator
 * @returns Exact scalar value within six decimal places, or `{ unreadable }` on precision or overflow
 *
 * @example
 * ```ts
 * import { computeRationalDecimal } from '@orkestrel/interpret'
 *
 * computeRationalDecimal(1n, 2n) // { value: 0.5 }
 * computeRationalDecimal(1n, 3n) // { unreadable: 'precision' }
 * ```
 */
export function computeRationalDecimal(numerator: bigint, denominator: bigint): DecimalScaleResult {
	if (denominator === 0n) return { unreadable: 'precision' }
	const normNum = denominator < 0n ? -numerator : numerator
	const normDen = denominator < 0n ? -denominator : denominator
	const scaledNum = 1_000_000n * normNum
	if (scaledNum % normDen !== 0n) return { unreadable: 'precision' }
	const scaled = scaledNum / normDen
	if (scaled === 0n) return { value: 0 }
	const absPadded = (scaled < 0n ? -scaled : scaled).toString().padStart(7, '0')
	const splitAt = absPadded.length - 6
	const formatted = computeScaledDecimal(
		`${absPadded.slice(0, splitAt)}.${absPadded.slice(splitAt)}`,
		1,
	)
	return formatted.value === undefined
		? formatted
		: { value: scaled < 0n ? -formatted.value : formatted.value }
}

/**
 * Converts a finite scalar `value` from `fromUnit` into `toUnit` using closed exact rational
 * factors (and affine offsets for temperature), admitting results with at most six fractional
 * digits and safe JS integer magnitude.
 *
 * @param value - The source scalar quantity
 * @param fromUnit - Source unit token or alias resolved by {@link parseQuantityUnit}
 * @param toUnit - Target unit token or alias resolved by {@link parseQuantityUnit}
 * @returns The converted scalar value, `{ unreadable }` on precision or overflow failure, or
 * `undefined` when units are unknown or belong to incompatible dimensions or bases
 *
 * @example
 * ```ts
 * import { computeQuantityValue } from '@orkestrel/interpret'
 *
 * computeQuantityValue(30, 'minutes', 'hour') // { value: 0.5 }
 * computeQuantityValue(20, 'minutes', 'hour') // { unreadable: 'precision' }
 * ```
 */
export function computeQuantityValue(
	value: number,
	fromUnit: string,
	toUnit: string,
): DecimalScaleResult | undefined {
	const from = parseQuantityUnit(fromUnit)
	const to = parseQuantityUnit(toUnit)
	if (from === undefined || to === undefined) return undefined
	if (from.dimension !== to.dimension || from.base !== to.base) return undefined
	if (from.offset === undefined && to.offset === undefined) {
		return computeQuantitySum([{ value, unit: fromUnit }], toUnit)
	}
	if (Number.isNaN(value)) return { unreadable: 'precision' }
	if (!Number.isFinite(value)) return { unreadable: 'overflow' }
	const fraction = parseDecimalFraction(String(value))
	if (fraction === undefined) {
		return { unreadable: Math.abs(value) >= 1 ? 'overflow' : 'precision' }
	}
	const [baseNum, baseDen] = fraction
	const [fromOffNum, fromOffDen] = from.offset ?? [0n, 1n]
	const shiftedInNum =
		from.offset === undefined ? baseNum : baseNum * fromOffDen + fromOffNum * baseDen
	const shiftedInDen = from.offset === undefined ? baseDen : baseDen * fromOffDen
	const scaledNum = shiftedInNum * from.numerator * to.denominator
	const scaledDen = shiftedInDen * from.denominator * to.numerator
	const [toOffNum, toOffDen] = to.offset ?? [0n, 1n]
	const rawNum = to.offset === undefined ? scaledNum : scaledNum * toOffDen - toOffNum * scaledDen
	const rawDen = to.offset === undefined ? scaledDen : scaledDen * toOffDen
	return computeRationalDecimal(rawNum, rawDen)
}

/**
 * Sums exact rational physical {@link QuantityPart} quantities sharing one non-affine base into `toUnit`,
 * admitting results with at most six fractional digits and safe integer magnitude.
 *
 * @param parts - Non-empty constituent quantities sharing `toUnit`'s dimension and base
 * @param toUnit - Target unit token or alias resolved by {@link parseQuantityUnit}
 * @returns The summed target scalar, `{ unreadable }` on precision or overflow failure, or
 * `undefined` on empty parts, affine temperature units, or incompatible dimensions or bases
 *
 * @example
 * ```ts
 * import { computeQuantitySum } from '@orkestrel/interpret'
 *
 * computeQuantitySum([{ value: 5, unit: 'hours' }, { value: 30, unit: 'minutes' }], 'hour') // { value: 5.5 }
 * ```
 */
export function computeQuantitySum(
	parts: readonly QuantityPart[],
	toUnit: string,
): DecimalScaleResult | undefined {
	if (parts.length === 0) return undefined
	const target = parseQuantityUnit(toUnit)
	if (target === undefined || target.offset !== undefined) return undefined
	const units: QuantityUnit[] = []
	for (const part of parts) {
		const unit = parseQuantityUnit(part.unit)
		if (
			unit === undefined ||
			unit.offset !== undefined ||
			unit.dimension !== target.dimension ||
			unit.base !== target.base
		) {
			return undefined
		}
		units.push(unit)
	}
	const resolvedParts: Array<{
		readonly unit: QuantityUnit
		readonly num: bigint
		readonly den: bigint
	}> = []
	for (let idx = 0; idx < parts.length; idx += 1) {
		const part = parts[idx]
		const unit = units[idx]
		if (part === undefined || unit === undefined) continue
		if (Number.isNaN(part.value)) return { unreadable: 'precision' }
		if (!Number.isFinite(part.value)) return { unreadable: 'overflow' }
		const fraction = parseDecimalFraction(String(part.value))
		if (fraction === undefined) {
			return { unreadable: Math.abs(part.value) >= 1 ? 'overflow' : 'precision' }
		}
		resolvedParts.push({ unit, num: fraction[0], den: fraction[1] })
	}
	const total = resolvedParts.reduce<{ readonly num: bigint; readonly den: bigint }>(
		(acc, part) => {
			const termNum = part.num * part.unit.numerator
			const termDen = part.den * part.unit.denominator
			if (acc.den === termDen) return { num: acc.num + termNum, den: acc.den }
			if (acc.den % termDen === 0n) {
				return { num: acc.num + termNum * (acc.den / termDen), den: acc.den }
			}
			if (termDen % acc.den === 0n) {
				return { num: acc.num * (termDen / acc.den) + termNum, den: termDen }
			}
			return { num: acc.num * termDen + termNum * acc.den, den: acc.den * termDen }
		},
		{ num: 0n, den: 1n },
	)
	return computeRationalDecimal(total.num * target.denominator, total.den * target.numerator)
}

/**
 * Computes each recipe field's {@link FieldStatus} and 3-valued Strong Kleene partition impact
 * (`partitions`, `gain`) against a {@link ClarifyResult} without altering stored result schemas.
 *
 * @param recipe - Recipe declaring mappings, computations, shape, and target definition
 * @param result - Clarification output whose resolved entities, defaults, and ambiguities anchor the state
 * @returns One {@link FieldStanding} record per recipe field in declaration order
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { createAtom, createLogicalDefinition, createRule } from '@orkestrel/reason'
 * import { collectFieldStandings } from '@orkestrel/interpret'
 *
 * const recipe = {
 * 	id: 'r',
 * 	name: 'R',
 * 	domain: 'd',
 * 	intents: ['check'],
 * 	mappings: [{ entity: 'age', aliases: [], field: 'age' }],
 * 	computations: [],
 * 	shape: objectShape({ age: numberShape() }),
 * 	definition: createLogicalDefinition('r', 'R', [createRule('ok', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true))]),
 * }
 * collectFieldStandings(recipe, { entities: [], ambiguities: [], repairs: [], defaulted: [] })[0]?.partitions // 2
 * ```
 */
export function collectFieldStandings(
	recipe: Recipe,
	result: ClarifyResult,
): readonly FieldStanding[] {
	const fieldMeta = new Map<string, FieldPath>()
	for (const mapping of recipe.mappings) {
		const key = formatField(mapping.field)
		if (!fieldMeta.has(key)) fieldMeta.set(key, mapping.field)
	}
	for (const computation of recipe.computations) {
		const key = formatField(computation.field)
		if (!fieldMeta.has(key)) fieldMeta.set(key, computation.field)
	}
	const shapeStack: Array<{ readonly node: ContractShape; readonly path: readonly string[] }> = [
		{ node: recipe.shape, path: [] },
	]
	while (shapeStack.length > 0) {
		const entry = shapeStack.pop()
		if (entry === undefined) continue
		const current =
			entry.node.category === 'optional' || entry.node.category === 'nullable'
				? entry.node.inner
				: entry.node
		if (current.category === 'object') {
			const keys = Object.keys(current.properties)
			if (keys.length === 0 && entry.path.length > 0) {
				const leaf: FieldPath = entry.path.length === 1 ? (entry.path[0] ?? entry.path) : entry.path
				const leafKey = formatField(leaf)
				if (!fieldMeta.has(leafKey)) fieldMeta.set(leafKey, leaf)
			} else {
				for (let idx = keys.length - 1; idx >= 0; idx -= 1) {
					const prop = keys[idx]
					if (prop === undefined) continue
					const child = current.properties[prop]
					if (child !== undefined) shapeStack.push({ node: child, path: [...entry.path, prop] })
				}
			}
			continue
		}
		if (entry.path.length > 0) {
			const leaf: FieldPath = entry.path.length === 1 ? (entry.path[0] ?? entry.path) : entry.path
			const leafKey = formatField(leaf)
			if (!fieldMeta.has(leafKey)) fieldMeta.set(leafKey, leaf)
		}
	}
	for (const ambiguity of result.ambiguities) {
		const key = formatField(ambiguity.field)
		if (!fieldMeta.has(key)) fieldMeta.set(key, ambiguity.field)
	}

	const requiredKeys = new Set(collectRequiredFields(recipe.shape))
	const defaultedKeys = new Set(result.defaulted.map((field) => formatField(field)))
	const ambiguityByField = new Map<string, Ambiguity>()
	for (const ambiguity of result.ambiguities) {
		const key = formatField(ambiguity.field)
		if (!ambiguityByField.has(key)) ambiguityByField.set(key, ambiguity)
	}
	const entityByField = new Map<string, Entity>()
	for (const entity of result.entities) {
		const key = formatField(findEntityField(entity, recipe.mappings))
		entityByField.set(key, entity)
	}
	const computedMap = new Map(
		recipe.computations.map((computation) => [formatField(computation.field), computation]),
	)
	const statusByField = new Map<string, FieldStatus>()
	for (const key of fieldMeta.keys()) {
		const ambiguity = ambiguityByField.get(key)
		if (ambiguity !== undefined) {
			statusByField.set(
				key,
				ambiguity.fault === undefined
					? 'doubted'
					: ambiguity.fault.reason === 'missing'
						? 'missing'
						: 'faulted',
			)
			continue
		}
		const entity = entityByField.get(key)
		if (computedMap.has(key) && entity === undefined) {
			statusByField.set(key, 'blocked')
			continue
		}
		if (entity !== undefined) {
			statusByField.set(
				key,
				entity.provenance.category === 'default' || defaultedKeys.has(key)
					? 'defaulted'
					: 'settled',
			)
			continue
		}
		if (defaultedKeys.has(key)) {
			statusByField.set(key, 'defaulted')
			continue
		}
		statusByField.set(key, requiredKeys.has(key) ? 'missing' : 'optional')
	}

	const knownKeys = new Set<string>()
	const settledEntities: Entity[] = []
	for (const entity of result.entities) {
		const key = formatField(findEntityField(entity, recipe.mappings))
		const status = statusByField.get(key)
		if (status === 'settled' || status === 'defaulted') {
			knownKeys.add(key)
			settledEntities.push(entity)
		}
	}
	const baseSubject = buildSubject(settledEntities, recipe.mappings)
	for (const [key, field] of fieldMeta) {
		if (
			!knownKeys.has(key) &&
			defaultedKeys.has(key) &&
			resolveField(baseSubject, field) !== undefined
		) {
			knownKeys.add(key)
		}
	}

	const enabledRules =
		recipe.definition.reasoning === 'logical'
			? recipe.definition.rules.filter((rule) => rule.enabled !== false)
			: []
	const concluders =
		recipe.definition.reasoning === 'logical'
			? collectConcluders(enabledRules)
			: new Map<string, readonly Rule[]>()
	const goalRule =
		recipe.definition.reasoning === 'logical' ? findGoalRule(recipe.definition) : undefined
	const rootRules =
		goalRule !== undefined
			? [goalRule]
			: enabledRules.filter((rule) => {
					const concluded = Object.keys(extractConclusions(rule.conclusion))
					return (
						concluded.length === 0 ||
						!enabledRules.some(
							(other) =>
								other.id !== rule.id &&
								other.premises.some((premise) =>
									extractAtoms(premise).some((atom) =>
										concluded.includes(formatField(atom.check.field)),
									),
								),
						)
					)
				})
	const lastEnabled = enabledRules.at(-1)
	const effectiveRootRules =
		rootRules.length > 0 ? rootRules : lastEnabled !== undefined ? [lastEnabled] : []

	const enabledGroups =
		recipe.definition.reasoning === 'quantitative'
			? recipe.definition.groups.filter((group) => group.enabled !== false)
			: []

	const orderedRules = enabledRules
		.map((rule, index) => ({ rule, index }))
		.sort(
			(left, right) =>
				(left.rule.priority ?? 0) - (right.rule.priority ?? 0) || left.index - right.index,
		)
	const baselineRuleStates = new Map<string, CheckState>()
	const baselineConclusions: Record<string, unknown> = {}
	for (let pass = 0; pass <= orderedRules.length; pass += 1) {
		const beforeBaseline = orderedRules
			.map((item) => baselineRuleStates.get(item.rule.id) ?? '')
			.join('|')
		for (let r = 0; r < orderedRules.length; r += 1) {
			const item = orderedRules[r]
			if (item === undefined) continue
			const rule = item.rule
			const premiseStates = rule.premises.map((premise) => {
				const atoms = extractAtoms(premise)
				const checkResults: CheckResult[] = atoms.map((atom) => {
					const cKey = formatField(atom.check.field)
					const directVal = resolveField(baseSubject, atom.check.field)
					const actual =
						directVal !== undefined
							? directVal
							: Object.hasOwn(baselineConclusions, cKey)
								? baselineConclusions[cKey]
								: undefined
					if (actual !== undefined) {
						return {
							check: atom.check,
							state: settleComparison(actual, atom.check.operator, atom.check.value),
							actual,
						}
					}
					const bearers = findConditionRules(atom.check, concluders)
					if (bearers.length === 0) {
						return {
							check: atom.check,
							state: settleComparison(undefined, atom.check.operator, atom.check.value),
							actual: undefined,
						}
					}
					if (bearers.every((bearer) => baselineRuleStates.get(bearer.id) === 'unmet')) {
						return {
							check: atom.check,
							state: readClosedState(atom.check.operator),
							actual: undefined,
						}
					}
					return { check: atom.check, state: 'unread', actual: undefined }
				})
				return settleExpression(premise, checkResults).state
			})
			const nextState: CheckState =
				premiseStates.length === 0 ? 'met' : combineStates('and', premiseStates)
			if (nextState === 'met') {
				for (const [conKey, conVal] of Object.entries(extractConclusions(rule.conclusion))) {
					if (!Object.hasOwn(baselineConclusions, conKey)) baselineConclusions[conKey] = conVal
				}
			}
			if (baselineRuleStates.get(rule.id) !== nextState) {
				baselineRuleStates.set(rule.id, nextState)
			}
		}
		if (
			orderedRules.map((item) => baselineRuleStates.get(item.rule.id) ?? '').join('|') ===
			beforeBaseline
		) {
			break
		}
	}
	const baselineRootStates = effectiveRootRules.map(
		(rule) => baselineRuleStates.get(rule.id) ?? 'unread',
	)
	const baselineRootState: CheckState =
		effectiveRootRules.length === 0 || baselineRootStates.some((state) => state === 'unread')
			? 'unread'
			: (baselineRootStates[0] ?? 'met')

	const standings: FieldStanding[] = []
	for (const [key, field] of fieldMeta) {
		const status = statusByField.get(key) ?? 'optional'
		const required = requiredKeys.has(key)
		if (knownKeys.has(key) && ambiguityByField.get(key) === undefined) {
			standings.push({ field, status, required, partitions: 0, gain: 0 })
			continue
		}

		// Collect target field plus computed fields unblocked solely by settling `key`.
		const reachedFields = new Set<string>([key])
		for (let pass = 0; pass < computedMap.size; pass += 1) {
			const unblocked: string[] = []
			for (const [compKey, computation] of computedMap) {
				if (reachedFields.has(compKey)) continue
				const vars = variablesOf(computation.expression)
				if (
					vars.some((name) => {
						const baseName = name.replace(/\.\d+$/u, '')
						return [...reachedFields].some((r) => baseName === r || baseName.startsWith(`${r}.`))
					}) &&
					vars.every((name) => {
						const baseName = name.replace(/\.\d+$/u, '')
						return (
							knownKeys.has(baseName) ||
							[...reachedFields].some((r) => baseName === r || baseName.startsWith(`${r}.`))
						)
					})
				) {
					unblocked.push(compKey)
				}
			}
			if (unblocked.length === 0) break
			for (const compKey of unblocked) reachedFields.add(compKey)
		}

		if (
			recipe.definition.reasoning === 'logical' ||
			recipe.definition.reasoning === 'quantitative'
		) {
			if (recipe.definition.reasoning === 'logical' && baselineRootState !== 'unread') {
				standings.push({ field, status, required, partitions: 0, gain: 0 })
				continue
			}
			const baselineRefused =
				recipe.definition.reasoning === 'quantitative' &&
				enabledGroups.some((group) =>
					group.factors
						.filter((factor) => factor.enabled !== false && factor.required === true)
						.some((factor) =>
							(factor.checks ?? []).some(
								(check) =>
									settleComparison(
										resolveField(baseSubject, check.field),
										check.operator,
										check.value,
									) === 'unmet',
							),
						),
				)
			if (baselineRefused) {
				standings.push({ field, status, required, partitions: 0, gain: 0 })
				continue
			}
			const activeFactors =
				recipe.definition.reasoning === 'quantitative'
					? enabledGroups.flatMap((group) =>
							group.factors
								.filter((factor) => factor.enabled !== false)
								.filter(
									(factor) =>
										!(factor.checks ?? []).some(
											(check) =>
												settleComparison(
													resolveField(baseSubject, check.field),
													check.operator,
													check.value,
												) === 'unmet',
										),
								),
						)
					: []
			const activeRules = enabledRules.filter(
				(rule) => (baselineRuleStates.get(rule.id) ?? 'unread') === 'unread',
			)
			const touchedChecks =
				recipe.definition.reasoning === 'logical'
					? activeRules
							.flatMap((rule) =>
								rule.premises.flatMap((premise) => extractAtoms(premise).map((atom) => atom.check)),
							)
							.filter((check) => {
								const cKey = formatField(check.field)
								return [...reachedFields].some((r) => cKey === r || cKey.startsWith(`${r}.`))
							})
					: activeFactors.flatMap((factor) =>
							(factor.checks ?? []).filter((check) => {
								const cKey = formatField(check.field)
								return [...reachedFields].some((r) => cKey === r || cKey.startsWith(`${r}.`))
							}),
						)
			if (touchedChecks.length === 0) {
				if (recipe.definition.reasoning === 'logical') {
					standings.push({ field, status, required, partitions: 0, gain: 0 })
					continue
				}
				const activeSourceReads = activeFactors.some((factor) => {
					if (factor.source.origin === 'static') return false
					const sKey = formatField(factor.source.field)
					return [...reachedFields].some((r) => sKey === r || sKey.startsWith(`${r}.`))
				})
				if (!activeSourceReads) {
					standings.push({ field, status, required, partitions: 0, gain: 0 })
					continue
				}
				const otherMissingPresent = activeFactors.some((factor) => {
					const checkMissing = (factor.checks ?? []).some((check) => {
						const cKey = formatField(check.field)
						return (
							!knownKeys.has(cKey) &&
							![...reachedFields].some((r) => cKey === r || cKey.startsWith(`${r}.`))
						)
					})
					if (checkMissing) return true
					if (factor.source.origin === 'static') return false
					const sKey = formatField(factor.source.field)
					return (
						!knownKeys.has(sKey) &&
						![...reachedFields].some((r) => sKey === r || sKey.startsWith(`${r}.`))
					)
				})
				standings.push({
					field,
					status,
					required,
					partitions: 1,
					gain: !otherMissingPresent ? 1 : 0,
				})
				continue
			}

			const checksByReachedField = new Map<string, Check[]>()
			for (const check of touchedChecks) {
				const cKey = formatField(check.field)
				const list = checksByReachedField.get(cKey) ?? []
				list.push(check)
				checksByReachedField.set(cKey, list)
			}
			const perFieldWitnesses: Array<{
				readonly fieldKey: string
				readonly values: readonly unknown[]
			}> = []
			for (const [fKey, fChecks] of checksByReachedField) {
				const rawCandidates: unknown[] = []
				const numBounds: number[] = []
				const hasBool = fChecks.some((check) => typeof check.value === 'boolean')
				const hasNonBoolLiteral = fChecks.some((check) => {
					if (typeof check.value === 'boolean') return false
					if (typeof check.value === 'number' && Number.isFinite(check.value)) return false
					if (Array.isArray(check.value)) {
						return check.value.some((item) => typeof item !== 'number' || !Number.isFinite(item))
					}
					return check.value !== undefined
				})
				for (const check of fChecks) {
					if (typeof check.value === 'boolean') {
						rawCandidates.push(true, false)
					} else if (typeof check.value === 'number' && Number.isFinite(check.value)) {
						numBounds.push(check.value)
					} else if (Array.isArray(check.value)) {
						for (const item of check.value) {
							if (typeof item === 'number' && Number.isFinite(item)) numBounds.push(item)
							else rawCandidates.push(item)
						}
					} else if (check.value !== undefined) {
						rawCandidates.push(check.value)
					}
				}
				if (hasBool && !hasNonBoolLiteral && numBounds.length === 0) {
					rawCandidates.push(true, false)
				}
				if (numBounds.length > 0) {
					const uniqueSorted = [...new Set(numBounds)].sort((a, b) => a - b)
					const first = uniqueSorted[0]
					if (first !== undefined) rawCandidates.push(first - 1)
					for (let idx = 0; idx < uniqueSorted.length; idx += 1) {
						const boundVal = uniqueSorted[idx]
						if (boundVal === undefined) continue
						rawCandidates.push(boundVal)
						const nextBound = uniqueSorted[idx + 1]
						if (nextBound !== undefined) rawCandidates.push((boundVal + nextBound) / 2)
					}
					const last = uniqueSorted[uniqueSorted.length - 1]
					if (last !== undefined) rawCandidates.push(last + 1)
				}
				if (hasNonBoolLiteral) rawCandidates.push('__orkestrel_other__')
				if (rawCandidates.length === 0) rawCandidates.push(0, '__orkestrel_other__')
				const sigSet = new Set<string>()
				const chosen: unknown[] = []
				for (const candidate of rawCandidates) {
					const sig = fChecks
						.map((check) => settleComparison(candidate, check.operator, check.value))
						.join('|')
					if (!sigSet.has(sig)) {
						sigSet.add(sig)
						chosen.push(candidate)
					}
				}
				perFieldWitnesses.push({ fieldKey: fKey, values: chosen })
			}
			const rows = perFieldWitnesses.reduce<ReadonlyArray<Record<string, unknown>>>(
				(currentRows, item) => {
					const nextRows: Array<Record<string, unknown>> = []
					for (const row of currentRows) {
						for (const val of item.values) {
							if (nextRows.length >= 64) break
							nextRows.push({ ...row, [item.fieldKey]: val })
						}
						if (nextRows.length >= 64) break
					}
					return nextRows
				},
				[{}],
			)
			const uniqueCombo = new Map<string, Record<string, unknown>>()
			for (const row of rows) {
				const sig = touchedChecks
					.map((check) =>
						settleComparison(row[formatField(check.field)], check.operator, check.value),
					)
					.join('|')
				if (!uniqueCombo.has(sig)) uniqueCombo.set(sig, row)
			}
			const scenarios: ReadonlyArray<Readonly<Record<string, unknown>>> = [...uniqueCombo.values()]

			if (recipe.definition.reasoning === 'logical') {
				const gain = scenarios.filter((assignment) => {
					const ruleStates = new Map<string, CheckState>()
					const conclusions: Record<string, unknown> = {}
					for (let pass = 0; pass <= orderedRules.length; pass += 1) {
						const beforeStates = orderedRules
							.map((item) => ruleStates.get(item.rule.id) ?? '')
							.join('|')
						for (let r = 0; r < orderedRules.length; r += 1) {
							const item = orderedRules[r]
							if (item === undefined) continue
							const rule = item.rule
							const premiseStates = rule.premises.map((premise) => {
								const atoms = extractAtoms(premise)
								const checkResults: CheckResult[] = atoms.map((atom) => {
									const cKey = formatField(atom.check.field)
									const directVal = Object.hasOwn(assignment, cKey)
										? assignment[cKey]
										: resolveField(baseSubject, atom.check.field)
									const actual =
										directVal !== undefined
											? directVal
											: Object.hasOwn(conclusions, cKey)
												? conclusions[cKey]
												: undefined
									if (actual !== undefined) {
										return {
											check: atom.check,
											state: settleComparison(actual, atom.check.operator, atom.check.value),
											actual,
										}
									}
									const bearers = findConditionRules(atom.check, concluders)
									if (bearers.length === 0) {
										return {
											check: atom.check,
											state: settleComparison(undefined, atom.check.operator, atom.check.value),
											actual: undefined,
										}
									}
									if (bearers.every((bearer) => ruleStates.get(bearer.id) === 'unmet')) {
										return {
											check: atom.check,
											state: readClosedState(atom.check.operator),
											actual: undefined,
										}
									}
									return { check: atom.check, state: 'unread', actual: undefined }
								})
								return settleExpression(premise, checkResults).state
							})
							const nextState: CheckState =
								premiseStates.length === 0 ? 'met' : combineStates('and', premiseStates)
							if (nextState === 'met') {
								for (const [conKey, conVal] of Object.entries(
									extractConclusions(rule.conclusion),
								)) {
									if (!Object.hasOwn(conclusions, conKey)) conclusions[conKey] = conVal
								}
							}
							if (ruleStates.get(rule.id) !== nextState) {
								ruleStates.set(rule.id, nextState)
							}
						}
						if (
							orderedRules.map((item) => ruleStates.get(item.rule.id) ?? '').join('|') ===
							beforeStates
						) {
							break
						}
					}
					const rootStates = effectiveRootRules.map((rule) => ruleStates.get(rule.id) ?? 'unread')
					const rootState: CheckState =
						effectiveRootRules.length === 0 || rootStates.some((state) => state === 'unread')
							? 'unread'
							: (rootStates[0] ?? 'met')
					return rootState !== 'unread'
				}).length
				standings.push({
					field,
					status,
					required,
					partitions: scenarios.length,
					gain,
				})
				continue
			}

			const gain = scenarios.reduce((count, scenario) => {
				const refutesRequired = activeFactors
					.filter((factor) => factor.required === true)
					.some((factor) =>
						(factor.checks ?? []).some((check) => {
							const cKey = formatField(check.field)
							const actual = Object.hasOwn(scenario, cKey)
								? scenario[cKey]
								: resolveField(baseSubject, check.field)
							return settleComparison(actual, check.operator, check.value) === 'unmet'
						}),
					)
				if (refutesRequired) return count + 1
				const leavesOtherUnread = activeFactors.some((factor) => {
					const states = (factor.checks ?? []).map((check) => {
						const cKey = formatField(check.field)
						const actual = Object.hasOwn(scenario, cKey)
							? scenario[cKey]
							: resolveField(baseSubject, check.field)
						return settleComparison(actual, check.operator, check.value)
					})
					if (states.some((state) => state === 'unmet')) return false
					if (states.some((state) => state === 'unread')) return true
					if (factor.source.origin === 'static') return false
					const sKey = formatField(factor.source.field)
					return (
						!knownKeys.has(sKey) &&
						![...reachedFields].some((r) => sKey === r || sKey.startsWith(`${r}.`))
					)
				})
				return leavesOtherUnread ? count : count + 1
			}, 0)
			standings.push({ field, status, required, partitions: scenarios.length, gain })
			continue
		}

		if (recipe.definition.reasoning === 'symbolic') {
			const solvedOrKnown = new Set(knownKeys)
			const { equations } = recipe.definition
			for (let pass = 0; pass < equations.length; pass += 1) {
				const resolvedTargets = equations
					.filter((equation) => {
						const targetBase = equation.target.replace(/\.\d+$/u, '')
						if (solvedOrKnown.has(targetBase)) return false
						const equationVars = [
							...new Set([...collectVariables(equation.left), ...collectVariables(equation.right)]),
						]
						const inputVars = equationVars.filter((name) => name !== equation.target)
						return inputVars.every((name) => {
							const baseName = name.replace(/\.\d+$/u, '')
							return solvedOrKnown.has(baseName)
						})
					})
					.map((equation) => equation.target.replace(/\.\d+$/u, ''))
				if (resolvedTargets.length === 0) break
				for (const target of resolvedTargets) solvedOrKnown.add(target)
			}
			const referencesField = equations.some((equation) => {
				const equationVars = [
					...new Set([...collectVariables(equation.left), ...collectVariables(equation.right)]),
				]
				return equationVars.some((name) => {
					const baseName = name.replace(/\.\d+$/u, '')
					return [...reachedFields].some((r) => baseName === r || baseName.startsWith(`${r}.`))
				})
			})
			const settlesEquation = equations.some((equation) => {
				if (solvedOrKnown.has(equation.target.replace(/\.\d+$/u, ''))) return false
				const equationVars = [
					...new Set([...collectVariables(equation.left), ...collectVariables(equation.right)]),
				]
				const inputVars = equationVars.filter((name) => name !== equation.target)
				const missingInputs = inputVars.filter(
					(name) => !solvedOrKnown.has(name.replace(/\.\d+$/u, '')),
				)
				return (
					missingInputs.length > 0 &&
					missingInputs.every((name) => {
						const baseName = name.replace(/\.\d+$/u, '')
						return [...reachedFields].some((r) => baseName === r || baseName.startsWith(`${r}.`))
					})
				)
			})
			standings.push({
				field,
				status,
				required,
				partitions: referencesField ? 1 : 0,
				gain: settlesEquation ? 1 : 0,
			})
			continue
		}

		// Deductive definition: inspect enabled deductions' subject `has(key, value)` premises.
		const enabledDeductions = recipe.definition.deductions.filter(
			(deduction) => deduction.enabled !== false,
		)
		const inspectsField = enabledDeductions.some((deduction) =>
			deduction.premises.some((fact) => {
				const subjKey = findSubjectKey(fact, true)
				return (
					subjKey !== undefined &&
					[...reachedFields].some((r) => subjKey === r || subjKey.startsWith(`${r}.`))
				)
			}),
		)
		const settlesPremise = enabledDeductions.some((deduction) => {
			const subjectKeys = deduction.premises.flatMap((fact) => {
				const subjKey = findSubjectKey(fact, true)
				return subjKey === undefined ? [] : [subjKey]
			})
			if (
				!subjectKeys.some((subjKey) =>
					[...reachedFields].some((r) => subjKey === r || subjKey.startsWith(`${r}.`)),
				)
			) {
				return false
			}
			const missingKeys = subjectKeys.filter((subjKey) => !knownKeys.has(subjKey))
			return (
				missingKeys.length > 0 &&
				missingKeys.every((subjKey) =>
					[...reachedFields].some((r) => subjKey === r || subjKey.startsWith(`${r}.`)),
				)
			)
		})
		standings.push({
			field,
			status,
			required,
			partitions: inspectsField ? 2 : 0,
			gain: settlesPremise ? 2 : 0,
		})
	}
	return standings
}

/**
 * Orders open clarification ambiguities deterministically by requirement, 3-valued Strong Kleene
 * partition gain (`decisive > short-circuiting > active > moot`), transitive computation fan-out,
 * fault severity, and authored order.
 *
 * @param ambiguities - Unresolved ambiguity prompts collected during clarification
 * @param recipe - Recipe supplying mappings, computations, shape, and target definition
 * @param entities - Entities already resolved in this clarification pass
 * @returns A freshly sorted array of ambiguities without mutating the input array
 *
 * @example
 * ```ts
 * import { booleanShape, numberShape, objectShape } from '@orkestrel/contract'
 * import { createAtom, createLogicalDefinition, createRule } from '@orkestrel/reason'
 * import { computeAmbiguityOrder } from '@orkestrel/interpret'
 *
 * const recipe = {
 * 	id: 'r',
 * 	name: 'R',
 * 	domain: 'd',
 * 	intents: ['check'],
 * 	mappings: [
 * 		{ entity: 'extra', aliases: [], field: 'extra' },
 * 		{ entity: 'age', aliases: [], field: 'age' },
 * 	],
 * 	computations: [],
 * 	shape: objectShape({ age: numberShape(), extra: booleanShape() }),
 * 	definition: createLogicalDefinition('r', 'R', [createRule('ok', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true))]),
 * }
 * computeAmbiguityOrder(
 * 	[
 * 		{ field: 'extra', question: 'Extra?', candidates: [], required: true },
 * 		{ field: 'age', question: 'Age?', candidates: [], required: true },
 * 	],
 * 	recipe,
 * 	[],
 * ).map((entry) => entry.field) // ['age', 'extra']
 * ```
 */
export function computeAmbiguityOrder(
	ambiguities: readonly Ambiguity[],
	recipe: Recipe,
	entities: readonly Entity[],
): readonly Ambiguity[] {
	if (ambiguities.length <= 1) return [...ambiguities]
	const standings = collectFieldStandings(recipe, {
		entities,
		ambiguities,
		repairs: [],
		defaulted: [],
	})
	const byField = new Map(standings.map((entry) => [formatField(entry.field), entry]))
	const scored = ambiguities.map((ambiguity, index) => {
		const key = formatField(ambiguity.field)
		const standing = byField.get(key)
		const partitions = standing?.partitions ?? 0
		const gain = standing?.gain ?? 0
		const tier =
			partitions > 0 && gain === partitions
				? 3
				: partitions > 0 && gain > 0
					? 2
					: partitions > 0
						? 1
						: 0
		const seenTargets = new Set<string>([key])
		for (let pass = 0; pass < recipe.computations.length; pass += 1) {
			const newlyReached = recipe.computations
				.map((computation) => ({
					compKey: formatField(computation.field),
					vars: variablesOf(computation.expression),
				}))
				.filter(
					({ compKey, vars }) =>
						!seenTargets.has(compKey) &&
						vars.some((name) => seenTargets.has(name.replace(/\.\d+$/u, ''))),
				)
				.map(({ compKey }) => compKey)
			if (newlyReached.length === 0) break
			for (const compKey of newlyReached) seenTargets.add(compKey)
		}
		const fanOut = seenTargets.size - 1
		const severity =
			ambiguity.fault === undefined ? 0 : ambiguity.fault.reason === 'missing' ? 1 : 2
		return { ambiguity, index, tier, partitions, gain, fanOut, severity }
	})
	return scored
		.sort((left, right) => {
			const reqDiff = (right.ambiguity.required ? 1 : 0) - (left.ambiguity.required ? 1 : 0)
			if (reqDiff !== 0) return reqDiff
			if (right.tier !== left.tier) return right.tier - left.tier
			if (left.tier === 2 && right.tier === 2) {
				const ratioDiff = right.gain * left.partitions - left.gain * right.partitions
				if (ratioDiff !== 0) return ratioDiff
			}
			if (right.fanOut !== left.fanOut) return right.fanOut - left.fanOut
			if (right.severity !== left.severity) return right.severity - left.severity
			return left.index - right.index
		})
		.map((item) => item.ambiguity)
}

/**
 * Collects unique contested field paths from an {@link Interpretation}'s refusals whose reasons sit in {@link CONTESTED_REFUSAL_REASONS}.
 *
 * @param result - The interpretation to inspect
 * @returns Unique contested field paths in first-seen order
 *
 * @example
 * ```ts
 * import { collectContestedFields } from '@orkestrel/interpret'
 *
 * collectContestedFields({ refusals: { items: [{ reason: 'conflict', field: 'age', text: '30', start: 0, end: 2 }], omitted: 0 } }) // ['age']
 * ```
 */
export function collectContestedFields(
	result: Pick<Interpretation, 'refusals'>,
): readonly FieldPath[] {
	const seen = new Set<string>()
	const fields: FieldPath[] = []
	for (const refusal of result.refusals?.items ?? []) {
		if (refusal.field === undefined) continue
		if (!CONTESTED_REFUSAL_REASONS.some((reason) => reason === refusal.reason)) continue
		const formatted = formatField(refusal.field)
		if (seen.has(formatted)) continue
		seen.add(formatted)
		fields.push(refusal.field)
	}
	return fields
}

/**
 * Extends a {@link Recipe} copy-on-write, replacing matching mappings by `entity` and computations by field path and appending new ones.
 *
 * @param base - The base recipe
 * @param changes - Partial field overrides and additional or replacement mappings and computations
 * @returns A fresh recipe with merged fields, mappings, and computations
 *
 * @example
 * ```ts
 * import { extendRecipe } from '@orkestrel/interpret'
 *
 * extendRecipe(recipe, { name: 'Extended' }).name // 'Extended'
 * ```
 */
export function extendRecipe(base: Recipe, changes: RecipeExtension): Recipe {
	const mappings = [...base.mappings]
	if (changes.mappings !== undefined) {
		const indexByEntity = new Map<string, number>()
		for (let i = 0; i < mappings.length; i += 1) {
			const entry = mappings[i]
			if (entry !== undefined) indexByEntity.set(entry.entity, i)
		}
		for (const incoming of changes.mappings) {
			const existing = indexByEntity.get(incoming.entity)
			if (existing !== undefined) {
				mappings[existing] = incoming
			} else {
				indexByEntity.set(incoming.entity, mappings.length)
				mappings.push(incoming)
			}
		}
	}
	const computations = [...base.computations]
	if (changes.computations !== undefined) {
		const indexByField = new Map<string, number>()
		for (let i = 0; i < computations.length; i += 1) {
			const entry = computations[i]
			if (entry !== undefined) indexByField.set(formatField(entry.field), i)
		}
		for (const incoming of changes.computations) {
			const key = formatField(incoming.field)
			const existing = indexByField.get(key)
			if (existing !== undefined) {
				computations[existing] = incoming
			} else {
				indexByField.set(key, computations.length)
				computations.push(incoming)
			}
		}
	}
	const keywords =
		changes.keywords !== undefined
			? [...changes.keywords]
			: base.keywords === undefined
				? undefined
				: [...base.keywords]
	const numbers = changes.numbers ?? base.numbers
	const optionals = pickDefined({
		keywords,
		numbers: numbers === undefined ? undefined : structuredClone(numbers),
	})
	return {
		id: changes.id ?? base.id,
		name: changes.name ?? base.name,
		domain: changes.domain ?? base.domain,
		intents: [...(changes.intents ?? base.intents)],
		...optionals,
		mappings,
		computations,
		definition: changes.definition ?? base.definition,
		shape: changes.shape ?? base.shape,
	}
}

/**
 * Normalizes a printed declaration label by stripping leading outline markers and trailing punctuation.
 *
 * @param text - Raw label text extracted from a document line or cell
 * @returns Normalized lowercase label string
 *
 * @example
 * ```ts
 * import { normalizeDeclarationLabel } from '@orkestrel/interpret'
 *
 * normalizeDeclarationLabel('5) Gross Weight:') // 'gross weight'
 * ```
 */
export function normalizeDeclarationLabel(text: string): string {
	if (DECLARATION_SHAPES.plain.test(text)) return text.toLowerCase()
	// A global pattern writes its `lastIndex`, so the published one is copied once and left alone.
	const slot = Symbol.for('@orkestrel/interpret:declarationSpace')
	const existing: unknown = Reflect.get(normalizeDeclarationLabel, slot)
	const space =
		existing instanceof RegExp
			? existing
			: new RegExp(DECLARATION_SHAPES.space.source, DECLARATION_SHAPES.space.flags)
	if (!(existing instanceof RegExp)) Reflect.set(normalizeDeclarationLabel, slot, space)
	const stripped = text
		.toLowerCase()
		.replace(space, ' ')
		.trim()
		.replace(DECLARATION_SHAPES.marker, '')
		.replace(DECLARATION_SHAPES.tail, '')
		.trim()
	const bracketMatch = DECLARATION_SHAPES.bracket.exec(stripped)
	return bracketMatch?.[1] === undefined ? stripped : bracketMatch[1].trim()
}

/**
 * Extracts a leading signed numeric literal and optional unit text from a single stacked value line.
 *
 * @param line - Candidate value line text
 * @returns Parsed `raw`, finite `value`, and optional `unit`, or `undefined` when no number matches
 *
 * @example
 * ```ts
 * import { extractDeclarationNumber } from '@orkestrel/interpret'
 *
 * extractDeclarationNumber('120 kg') // { raw: '120', value: 120, unit: 'kg' }
 * ```
 */
export function extractDeclarationNumber(
	line: string,
): { readonly raw: string; readonly value: number; readonly unit?: string } | undefined {
	const match = /^([+-]?\d[\d,]*(?:\.\d+)?)(?:\s+([A-Za-z%$°][A-Za-z%.\s/°'-]*))?$/u.exec(
		line.trim(),
	)
	if (match?.[1] === undefined) return undefined
	const value = Number(match[1].replace(/,/gu, ''))
	if (!Number.isFinite(value)) return undefined
	const unit = match[2]?.trim()
	return Object.freeze({
		raw: match[1],
		value,
		...(unit !== undefined && unit.length > 0 ? { unit } : {}),
	})
}

/**
 * Checks whether a line reads as a concise field label rather than a number, value, or prose sentence.
 *
 * @param line - Candidate label line or cell text
 * @returns True if the trimmed text shapes cleanly as a declaration label; false otherwise
 *
 * @example
 * ```ts
 * import { matchesDeclarationLabel } from '@orkestrel/interpret'
 *
 * matchesDeclarationLabel('Gross weight') // true
 * matchesDeclarationLabel('120 kg') // false
 * ```
 */
export function matchesDeclarationLabel(line: string): boolean {
	const trimmed = line.trim()
	if (extractDeclarationNumber(trimmed) !== undefined || trimmed.endsWith('.')) return false
	const normalized = normalizeDeclarationLabel(trimmed)
	return (
		normalized.length > 0 &&
		/^\p{L}[\p{L}\p{N} '’_/&(),–—-]{0,60}$/u.test(normalized) &&
		normalized.split(' ').length <= 6
	)
}

/**
 * Splits a single line into clause slices with exact raw UTF-16 offsets, keeping decimal points intact.
 *
 * @param line - Single line of text to segment
 * @param baseOffset - UTF-16 character offset added to every clause span. Default: `0`
 * @returns Immutable array of trimmed clauses carrying raw `start` and `end` UTF-16 offsets
 *
 * @example
 * ```ts
 * import { splitDeclarationClauses } from '@orkestrel/interpret'
 *
 * splitDeclarationClauses('Weight: 120 kg; Target: 100 kg').map((clause) => clause.text)
 * // ['Weight: 120 kg', 'Target: 100 kg']
 * ```
 */
export function splitDeclarationClauses(
	line: string,
	baseOffset: number = 0,
): ReadonlyArray<{ readonly text: string; readonly start: number; readonly end: number }> {
	const clauses: Array<{ readonly text: string; readonly start: number; readonly end: number }> = []
	// A global pattern writes its `lastIndex`, so the published one is copied once and left alone.
	const slot = Symbol.for('@orkestrel/interpret:declarationClause')
	const existing: unknown = Reflect.get(splitDeclarationClauses, slot)
	const re =
		existing instanceof RegExp
			? existing
			: new RegExp(DECLARATION_SHAPES.clause.source, DECLARATION_SHAPES.clause.flags)
	if (!(existing instanceof RegExp)) Reflect.set(splitDeclarationClauses, slot, re)
	re.lastIndex = 0
	const state = { cursor: 0 }
	for (let match = re.exec(line); match !== null; match = re.exec(line)) {
		const sliceEnd = match.index
		const rawSlice = line.slice(state.cursor, sliceEnd)
		const trimmed = rawSlice.trim()
		if (trimmed.length > 0) {
			const lead = rawSlice.length - rawSlice.trimStart().length
			const start = baseOffset + state.cursor + lead
			clauses.push(Object.freeze({ text: trimmed, start, end: start + trimmed.length }))
		}
		state.cursor = match.index + match[0].length
	}
	const tail = line.slice(state.cursor)
	const trimmedTail = tail.trim()
	if (trimmedTail.length > 0) {
		const lead = tail.length - tail.trimStart().length
		const start = baseOffset + state.cursor + lead
		clauses.push(Object.freeze({ text: trimmedTail, start, end: start + trimmedTail.length }))
	}
	return Object.freeze(clauses)
}

/**
 * Replaces single-line GFM strikethrough (`~~...~~`) spans with equal-length spaces so surviving
 * characters keep their exact original UTF-16 offsets.
 *
 * @remarks
 * Double-tilde runs adjacent to additional tildes (`~~~`) or escaped by an odd backslash run are
 * ignored, opening delimiters reject immediate following spaces/tabs, closing delimiters reject
 * immediate preceding spaces/tabs, and unclosed or multi-line tilde pairs are left untouched.
 *
 * @param text - The raw source string to scan
 * @returns Text of identical length with matched single-line strikethrough spans space-masked
 *
 * @example
 * ```ts
 * import { maskStrikethrough } from '@orkestrel/interpret'
 *
 * maskStrikethrough('Target: ~~100~~ 120') // 'Target:         120'
 * ```
 */
export function maskStrikethrough(text: string): string {
	if (!text.includes('~~')) return text
	const chunks: string[] = []
	const state = { index: 0, open: -1, lastCopied: 0 }
	while (state.index < text.length) {
		const code = text.charCodeAt(state.index)
		if (code === 10 || code === 13) {
			state.open = -1
			state.index += 1
			continue
		}
		if (code !== 126) {
			state.index += 1
			continue
		}
		const runEnd = { at: state.index + 1 }
		while (runEnd.at < text.length && text.charCodeAt(runEnd.at) === 126) {
			runEnd.at += 1
		}
		const runLen = runEnd.at - state.index
		const slashCheck = { count: 0, pos: state.index - 1 }
		while (slashCheck.pos >= 0 && text.charCodeAt(slashCheck.pos) === 92) {
			slashCheck.count += 1
			slashCheck.pos -= 1
		}
		if (runLen === 2 && slashCheck.count % 2 === 0) {
			const before = state.index > 0 ? text.charCodeAt(state.index - 1) : -1
			const after = runEnd.at < text.length ? text.charCodeAt(runEnd.at) : -1
			const canClose =
				state.open >= 0 &&
				state.index > state.open + 2 &&
				before !== 32 &&
				before !== 9 &&
				before !== 10 &&
				before !== 13
			if (canClose) {
				if (state.open > state.lastCopied) {
					chunks.push(text.slice(state.lastCopied, state.open))
				}
				chunks.push(' '.repeat(runEnd.at - state.open))
				state.lastCopied = runEnd.at
				state.open = -1
				state.index = runEnd.at
				continue
			}
			const canOpen =
				state.open < 0 && after >= 0 && after !== 32 && after !== 9 && after !== 10 && after !== 13
			if (canOpen) {
				state.open = state.index
			}
		}
		state.index = runEnd.at
	}
	if (chunks.length === 0) return text
	if (state.lastCopied < text.length) {
		chunks.push(text.slice(state.lastCopied))
	}
	return chunks.join('')
}

/**
 * Masks GFM strikethrough runs and bounded table footnote markers (`[^label]`) with equal-length
 * ASCII spaces so numeric scans ignore footnote indices while preserving exact UTF-16 character
 * offsets.
 *
 * @param text - Raw table cell text
 * @returns Text with strikethrough spans and footnote markers replaced by spaces of identical length
 *
 * @example
 * ```ts
 * maskTableFootnotes('308.4 [^1]') // '308.4     '
 * ```
 */
export function maskTableFootnotes(text: string): string {
	return maskStrikethrough(text).replace(TABLE_FOOTNOTE_PATTERN, (match) =>
		' '.repeat(match.length),
	)
}

/**
 * Reports whether a table header or cell contains a sentence boundary outside recognized months,
 * abbreviations, and single-letter dotted initials.
 *
 * @param text - Masked cell or header text
 * @returns True if an internal or trailing sentence terminator indicates prose rather than a label; false otherwise
 *
 * @example
 * ```ts
 * import { hasTableSentenceBreak } from '@orkestrel/interpret'
 *
 * hasTableSentenceBreak('Oct. 2026') // false
 * hasTableSentenceBreak('Summary value.') // true
 * ```
 */
export function hasTableSentenceBreak(text: string): boolean {
	return (
		/[?!]\s+\S/u.test(text) ||
		Array.from(text.matchAll(/(?:^|[^\p{L}])\.(?=\s+\S|$)|(\p{L}+)\.(?=\s+\S|$)/gu)).some(
			(match) => {
				const rawToken = match[1]
				if (rawToken === undefined) return true
				const token = rawToken.toLowerCase()
				return (
					token.length > 1 &&
					!READER_WORDS.months.has(token) &&
					!READER_WORDS.abbreviations.has(token) &&
					!READER_WORDS.columnAbbreviations.has(token)
				)
			},
		)
	)
}

/**
 * Computes zero-based header column indices whose text scans as a standalone numeric header token.
 *
 * @param header - Header row cell sources
 * @param scan - Number scanner bound to the active scan options
 * @returns Frozen sorted zero-based column indices holding standalone numeric header tokens
 *
 * @example
 * ```ts
 * import { computeNumericHeaderColumns } from '@orkestrel/interpret'
 *
 * computeNumericHeaderColumns([{ text: 'Item', segments: [] }], () => []) // []
 * ```
 */
export function computeNumericHeaderColumns(
	header: readonly MarkdownSource[],
	scan: (text: string) => readonly ReadNumber[],
): readonly number[] {
	const numeric: number[] = []
	for (let colIdx = 0; colIdx < header.length; colIdx += 1) {
		const hCell = header[colIdx]
		if (hCell === undefined) continue
		const hMasked = maskTableFootnotes(hCell.text)
		const hNums = scan(hMasked).filter(
			(item) =>
				item.value !== undefined && item.unreadable === undefined && item.foreign === undefined,
		)
		const hOnly = hNums.length === 1 ? hNums[0] : undefined
		if (hOnly === undefined) continue
		const hPre = hMasked.slice(0, hOnly.start)
		const hPost = hMasked.slice(hOnly.end)
		if (
			/^[([\s]*[$€£¥]?[([\s]*$/u.test(hPre) &&
			!/[.?!]\s+\S/u.test(hPost) &&
			hPost.trim().split(/\s+/).filter(Boolean).length <= 3
		) {
			numeric.push(colIdx)
		}
	}
	return Object.freeze(numeric)
}

/**
 * Reports whether a table body row re-declares period labels across at least two value columns.
 *
 * @param row - Body row cell sources from a parsed layout table
 * @returns True if `row` functions as an in-body period band rather than a numeric data row; false otherwise
 *
 * @example
 * ```ts
 * import { matchesPeriodBandRow } from '@orkestrel/interpret'
 *
 * matchesPeriodBandRow([
 * 	{ text: 'Section', segments: [] },
 * 	{ text: '2025', segments: [] },
 * 	{ text: '2026', segments: [] },
 * ]) // true
 * ```
 */
export function matchesPeriodBandRow(row: readonly MarkdownSource[]): boolean {
	if (row.length < 3) return false
	const lead = maskStrikethrough(row[0]?.text ?? '').trim()
	if (lead.length > 0 && extractDeclarationNumber(lead) !== undefined) return false
	const nonEmpty = row
		.slice(1)
		.map((cell) => maskStrikethrough(cell.text).trim())
		.filter((text) => text.length > 0)
	return (
		nonEmpty.length >= 2 &&
		nonEmpty.every((text) => DECLARATION_PERIOD_PATTERN.test(normalizeDeclarationLabel(text)))
	)
}

/**
 * Finds an unambiguous table column header source for a row-labeled cell at `index`.
 *
 * @param header - Header cell sources from a parsed table node
 * @param row - Body row cell sources being paired
 * @param index - Zero-based column index of the paired value cell
 * @param numeric - Zero-based header indices that themselves scan as standalone numeric values
 * @returns The matching header {@link MarkdownSource}, or `undefined` when ineligible or ambiguous
 *
 * @example
 * ```ts
 * import { findDeclarationColumn } from '@orkestrel/interpret'
 *
 * const col = findDeclarationColumn(
 * 	[
 * 		{ text: 'Crop', segments: [] },
 * 		{ text: '2023', segments: [] },
 * 		{ text: '2024', segments: [] },
 * 	],
 * 	[
 * 		{ text: 'Wheat', segments: [] },
 * 		{ text: '100', segments: [] },
 * 		{ text: '120', segments: [] },
 * 	],
 * 	1,
 * 	[1, 2],
 * )
 * col?.text // '2023'
 * ```
 */
export function findDeclarationColumn(
	header: readonly MarkdownSource[],
	row: readonly MarkdownSource[],
	index: number,
	numeric: readonly number[],
): MarkdownSource | undefined {
	if (header.length < 3 || row.length !== header.length || index < 0 || index >= header.length) {
		return undefined
	}
	const cell = header[index]
	if (cell === undefined) return undefined
	const masked = maskStrikethrough(cell.text).trim()
	if (masked.length === 0) return undefined
	const normalized = normalizeDeclarationLabel(masked)
	if (
		normalized.length === 0 ||
		normalized.length > 100 ||
		normalized.split(' ').length > 12 ||
		hasTableSentenceBreak(masked)
	) {
		return undefined
	}
	const isPeriod = DECLARATION_PERIOD_PATTERN.test(normalized)
	const hasLetter = /\p{L}/u.test(normalized)
	if (!hasLetter && !isPeriod) return undefined
	if (numeric.includes(index)) {
		if (!isPeriod) return undefined
		const hasNonPeriodNumeric = numeric.some(
			(idx) =>
				!DECLARATION_PERIOD_PATTERN.test(
					normalizeDeclarationLabel(maskStrikethrough(header[idx]?.text ?? '').trim()),
				),
		)
		if (hasNonPeriodNumeric) return undefined
	}
	return cell
}
