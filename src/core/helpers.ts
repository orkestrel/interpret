import type { ContractShape, FieldPath, JSONValue, OptionFault } from '@orkestrel/contract'
import type { EmitterErrorHandler, EmitterHooks } from '@orkestrel/emitter'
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
	Amendment,
	AnchorCandidate,
	AnchorRefusalHandler,
	ClarifierInterface,
	ClarifierOptions,
	ComputedField,
	DefinitionManagerOptions,
	Entity,
	EntityRule,
	ExpressionResult,
	ExtractorInterface,
	ExtractorOptions,
	FamilyFinding,
	FamilyNarratorOptions,
	FamilyResult,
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
	ProseOptions,
	ReadbackAnchorClaim,
	ReadbackAnchorLink,
	ReadbackClause,
	ReadbackField,
	ReadbackOptions,
	ReadbackPolarity,
	Recipe,
	RecipeManagerOptions,
	RecordEventMap,
	RecordManagerOptions,
	RecordOptions,
	RefusedPart,
	ReadNumber,
	RuleReason,
	ShapeDefault,
	SubjectManagerOptions,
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
	isError,
	isFiniteNumber,
	isFunction,
	isNonNegativeInteger,
	isNumber,
	isObject,
	isRecord,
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
	CLAUSE_BREAK_PATTERN,
	CONFIDENCE_ALIAS,
	CONFIDENCE_CARRIED,
	CONFIDENCE_DEFAULT,
	CONFIDENCE_EXACT,
	CONFIDENCE_PROPOSED,
	DEFAULT_INTERPRET_FLOOR,
	DEFAULT_INTERPRET_HISTORY,
	DEFAULT_LEXICON,
	FRAME_SLOTS,
	NARRATOR_REGISTERS,
	NEGATION_PATTERN,
	PROSE_LAYOUTS,
	WORD_SLOTS,
	NUMBER_PATTERN,
	READBACK_FORWARD_CUE_PATTERN,
	READBACK_NEGATION_WINDOW,
	READBACK_NUMBER_DEPTH,
	READBACK_TOLERANCE,
	REGISTER_LEXICONS,
	REGISTER_VARIANTS,
	SENTENCE_END_PATTERN,
	TEXT_BREAK_PATTERN,
} from './constants.js'
import { InterpretError, isInterpretError } from './errors.js'
import {
	isAccountSource,
	isFrameName,
	isFramePool,
	isGlossary,
	isGlossaryGap,
	isInterpretation,
	isLexiconInput,
	isNarratorRegister,
	isRecipe,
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
	return Object.entries(map).reduce((result, [from, to]) => {
		const pattern = new RegExp(
			`\\b${escapeRegExp(from).replace(/['\u2019]/g, "['\\u2019]")}\\b`,
			'gi',
		)
		return result.replace(pattern, to)
	}, text)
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
 * (no locale-aware `Intl` segmentation), so multi-byte / astral text tokenizes
 * on ASCII word boundaries only.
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
		.replace(/[^a-z0-9\s./%$'-]/g, ' ')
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
	const pattern = new RegExp(NUMBER_PATTERN.source, NUMBER_PATTERN.flags)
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
	const breaks = [
		...text.matchAll(new RegExp(CLAUSE_BREAK_PATTERN.source, CLAUSE_BREAK_PATTERN.flags)),
	]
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
 * identically; arrays keep position order, because position is meaningful.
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
		const keys = Object.keys(value).sort()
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
	const seen = new Map<string, string>()
	for (const recipe of recipes) {
		const matched = (recipe.keywords ?? []).some((cue) => {
			const cleaned = collapseWhitespace(cue).toLowerCase()
			return (
				cleaned !== '' &&
				new RegExp(`(?<![a-z0-9])${escapeRegExp(cleaned)}(?![a-z0-9])`).test(collapsedText)
			)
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
 * Scans a frame for slots its id does not offer.
 *
 * @param id - The frame's id
 * @param frame - The frame's template
 * @returns One finding per slot `FRAME_SLOTS` does not list for the id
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
	return scanSlots(renderPath(['frames', id]), frame, FRAME_SLOTS[id])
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
	return [...template.matchAll(new RegExp(FILL_PATTERN.source, FILL_PATTERN.flags))].flatMap(
		([, token]) => (token === undefined ? [] : [token.trim()]),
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
			case 'values':
			case 'joins':
			case 'prose':
				return scanWords([table], words, Object.keys(DEFAULT_LEXICON[table]))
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
			case 'cues':
				return scanCues(['cues'], words)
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
					`${renderPath([table])} is not one of labels, shorts, leads, questions, guides, senses, cues, units, values, formats, predicates, scopes, phrases, templates`,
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
		values: Object.freeze({ ...base.values, ...input.values }),
		joins: Object.freeze({ ...base.joins, ...input.joins }),
		prose: Object.freeze({ ...base.prose, ...input.prose }),
		cues: Object.freeze({
			met: Object.freeze([...(input.cues?.met ?? base.cues.met)]),
			unmet: Object.freeze([...(input.cues?.unmet ?? base.cues.unmet)]),
			unread: Object.freeze([...(input.cues?.unread ?? base.cues.unread)]),
		}),
		frames: Object.freeze({ ...base.frames, ...input.frames }),
		limits: Object.freeze({ ...base.limits, ...input.limits }),
		missing: input.missing ?? base.missing,
	})
}

/** Scans a cue phrase table keyed by `CheckState` (`met`, `unmet`, `unread`). */
export function scanCues(prefix: readonly string[], input: unknown): readonly string[] {
	if (!isRecord(input)) return [`${renderPath(prefix)} is not a table of cues`]
	return Object.entries(input).flatMap(([state, list]) => {
		if (!isCheckState(state)) {
			return [`${renderPath([...prefix, state])} is not one of met, unmet, unread`]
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
		labels: Object.freeze({ ...base.labels, ...incoming.labels }),
		...(shorts === undefined ? {} : { shorts }),
		...(leads === undefined ? {} : { leads }),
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
		return pool.flatMap((frame, index) => {
			const place = renderPath(['variants', id, String(index)])
			const wordFindings = scanWord(place, frame)
			if (!isString(frame)) return wordFindings
			const unoffered = scanSlots(place, frame, required)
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
			narrator: optionalOption((value): value is NarratorOptions => isRecord(value)),
			on: optionalOption((value): value is EmitterHooks<InterpretEventMap> => isRecord(value)),
			error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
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
		{ previous: optionalOption((_value): _value is unknown => true) },
		{ door: 'Interpret.interpret', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `InterpretContextOptions`, rejecting invalid or `NaN` `history` values. */
export function resolveInterpretContextOptions(options?: InterpretContextOptions) {
	return resolveOptionFields(
		options,
		{
			session: optionalOption(isString),
			history: defaultOption(isNonNegativeInteger, DEFAULT_INTERPRET_HISTORY),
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
			narrator: optionalOption(
				(value): value is NarratorInterface =>
					isObject(value) &&
					isFunction(Reflect.get(value, 'phrase')) &&
					isFunction(Reflect.get(value, 'label')) &&
					isFunction(Reflect.get(value, 'short')) &&
					isFunction(Reflect.get(value, 'value')) &&
					isFunction(Reflect.get(value, 'line')) &&
					isFunction(Reflect.get(value, 'describe')) &&
					isFunction(Reflect.get(value, 'narrate')) &&
					isFunction(Reflect.get(value, 'explain')) &&
					isFunction(Reflect.get(value, 'audit')) &&
					isFunction(Reflect.get(value, 'verify')),
			),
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
			narrator: optionalOption(
				(value): value is NarratorInterface =>
					isObject(value) &&
					isFunction(Reflect.get(value, 'phrase')) &&
					isFunction(Reflect.get(value, 'label')) &&
					isFunction(Reflect.get(value, 'short')) &&
					isFunction(Reflect.get(value, 'value')) &&
					isFunction(Reflect.get(value, 'line')) &&
					isFunction(Reflect.get(value, 'describe')) &&
					isFunction(Reflect.get(value, 'narrate')) &&
					isFunction(Reflect.get(value, 'explain')) &&
					isFunction(Reflect.get(value, 'audit')) &&
					isFunction(Reflect.get(value, 'verify')),
			),
			defaults: defaultOption(isBoolean, true),
		},
		{ door: 'Formatter', refuse: (fault) => buildOptionError(fault) },
	)
}

/** Resolves and validates `RecordManagerOptions`. */
export function resolveRecordManagerOptions(options: RecordManagerOptions) {
	return resolveOptionFields(
		options,
		{
			entity: requiredOption(isString),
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
			recipes: optionalOption((value): value is readonly Recipe[] => isArray(value)),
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
			subjects: optionalOption((value): value is readonly Subject[] => isArray(value)),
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
			definitions: optionalOption((value): value is readonly Definition[] => isArray(value)),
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
		},
		{ door: 'renderProse', refuse: (fault) => buildOptionError(fault) },
	)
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
			subject: optionalOption((value): value is Readonly<Record<string, unknown>> =>
				isRecord(value),
			),
			labels: optionalOption(isBoolean),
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
			subject: raw.subject,
			labels: raw.labels,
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
	const { check, result, fault, refusal } = source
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
 * with the value it holds, an operator the engine does not know and a thrown error's message print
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
 * @param options - Optional `detail` and `layout` settings
 * @returns Complete punctuated prose text
 */
export function renderProse(
	account: Account,
	narrator: NarratorInterface,
	options?: ProseOptions,
): string {
	const resolved = resolveProseOptions(options)
	if (account.lines.length === 0) return ''
	const full = resolved.detail === 'full'
	const stop = narrator.phrase('prose', 'stop', DEFAULT_LEXICON.prose.stop)
	const because = narrator.phrase('prose', 'because', DEFAULT_LEXICON.prose.because)
	const also = narrator.phrase('prose', 'also', DEFAULT_LEXICON.prose.also)
	const contrast = narrator.phrase('prose', 'contrast', DEFAULT_LEXICON.prose.contrast)
	const leadWord = narrator.phrase('prose', 'lead', DEFAULT_LEXICON.prose.lead)
	const pair = narrator.phrase('prose', 'pair', DEFAULT_LEXICON.prose.pair)
	const last = narrator.phrase('prose', 'last', DEFAULT_LEXICON.prose.last)

	if (resolved.detail === 'line') {
		return account.lines
			.filter((line) => line.role === 'verdict')
			.map((verdict) => {
				const children = verdict.lines.filter((child) => child.decisive)
				const renderedReasons =
					children.length === 0
						? ''
						: renderReasons(
								children.map((child) => child.text),
								{
									reasons: ', ',
									last: children.length === 2 ? ` ${pair} ` : `${last} `,
								},
							)
				const body =
					children.length === 1 &&
					children[0] !== undefined &&
					children[0].text.startsWith(verdict.text)
						? children[0].text
						: children.length === 0
							? verdict.summary === ''
								? verdict.text
								: verdict.summary
							: joinProseReasons(verdict.text, because, renderedReasons, leadWord)
				return punctuateSentence(body, stop)
			})
			.filter((sentence) => sentence !== '')
			.join(resolved.layout === 'sentence' ? ' ' : '\n\n')
	}

	const rootLines = full ? account.lines : account.lines.filter((line) => line.decisive)
	const hasSectionSiblings = rootLines.some((sibling) => sibling.role !== 'verdict')
	const blocks = rootLines.map((verdict) => {
		const children = full ? verdict.lines : verdict.lines.filter((item) => item.decisive)
		const soleRestated =
			children.length === 1 &&
			children[0] !== undefined &&
			children[0].text.startsWith(verdict.text) &&
			(full ? children[0].lines : children[0].lines.filter((item) => item.decisive)).length === 0
		if (soleRestated && children[0] !== undefined) {
			return punctuateSentence(children[0].text, stop)
		}
		if (children.length === 0) {
			const useVerdictText =
				verdict.summary === '' || (verdict.role === 'verdict' && hasSectionSiblings)
			return punctuateSentence(useVerdictText ? verdict.text : verdict.summary, stop)
		}
		const childSentences = children.map((child, index) => {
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
			const body =
				subchildren.length === 0
					? target.text
					: joinProseReasons(
							target.text,
							because,
							renderReasons(subtexts, {
								reasons: ', ',
								last: subtexts.length === 2 ? ` ${pair} ` : `${last} `,
							}),
							leadWord,
						)
			const opposed =
				verdict.state !== undefined && child.state !== undefined && verdict.state !== child.state
			const fault = child.source.fault
			const rawPath = fault?.path
			const field =
				child.source.check?.field ??
				(rawPath !== undefined && isFieldPath(rawPath) ? rawPath : undefined)
			const leadPhrase = field === undefined ? '' : narrator.phrase('leads', formatField(field), '')
			const opened = opposed
				? `${contrast} ${body}`
				: leadPhrase !== ''
					? `${leadPhrase} ${body}`
					: /^[a-z]/.test(body)
						? `${index === 0 ? leadWord : also} ${body}`
						: body
			return punctuateSentence(opened, stop)
		})
		const rootSentence = punctuateSentence(verdict.text, stop)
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
	const claimed = [
		...entities.flatMap<unknown>((entity) =>
			isArray(entity.value) ? [...entity.value] : [entity.value],
		),
	]
	return numbers.flatMap<number | string>((number) => {
		if (number.foreign !== undefined) return []
		if (number.unreadable !== undefined || number.value === undefined) return [number.raw]
		const at = claimed.indexOf(number.value)
		if (at < 0) return [number.value]
		claimed.splice(at, 1)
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
		return value === entity.value ? entity : { ...entity, value }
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
 * Splits normalized read-back text into non-empty clauses using {@link CLAUSE_BREAK_PATTERN}.
 *
 * @param text - Normalized text to split
 * @returns Non-empty clauses with their original start and end offsets
 *
 * @example
 * ```ts
 * import { splitReadbackClauses } from '@orkestrel/interpret'
 *
 * splitReadbackClauses('Age is 30 and Cost is $900.00').map((clause) => clause.text.trim())
 * // ['Age is 30', 'Cost is $900.00']
 * ```
 */
export function splitReadbackClauses(text: string): readonly ReadbackClause[] {
	const breaks = [
		...text.matchAll(new RegExp(CLAUSE_BREAK_PATTERN.source, CLAUSE_BREAK_PATTERN.flags)),
	]
	const starts = [0, ...breaks.map((found) => found.index + found[0].length)]
	const ends = [...breaks.map((found) => found.index), text.length]
	return starts.flatMap((start, index) => {
		const end = ends[index] ?? text.length
		const slice = text.slice(start, end)
		return slice.trim().length === 0 ? [] : [{ text: slice, start, end }]
	})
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
	const pattern =
		words.length > 0
			? new RegExp(
					`(?<![\\p{L}\\p{N}])${words.map((word) => escapeRegExp(word)).join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`,
					'giu',
				)
			: new RegExp(escapeRegExp(trimmed), 'gi')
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
	const cuePattern = new RegExp(NEGATION_PATTERN.source, NEGATION_PATTERN.flags)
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
	const stateTables = [
		lexicon.cues,
		lexicon.verdicts,
		lexicon.rules,
		lexicon.breaches,
		lexicon.checks,
	]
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
	]) {
		const cleaned = word.trim().toLowerCase()
		if (cleaned !== '') buckets.met.add(cleaned)
	}
	for (const word of [
		lexicon.eligibilities.ineligible,
		lexicon.statuses.ineligible,
		lexicon.dispositions.denied,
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
		const match = /\{\{label\}\}([^{]+)\{\{(?:actual|value)\}\}/.exec(frame)
		const literal = match?.[1]?.trim().toLowerCase()
		if (literal !== undefined && literal !== '' && !READBACK_FORWARD_CUE_PATTERN.test(literal)) {
			links.add(literal)
		}
	}
	return Object.freeze([...links])
}
