import type { ContractShape } from '@orkestrel/contract'
import type { ReasonResult } from '@orkestrel/reason'
import type {
	AccountDefinition,
	Entity,
	EntityCompilation,
	EntityRule,
	FamilyResult,
	NumberScanOptions,
	ReadNumber,
	ReadbackOptions,
	ReadbackResult,
	Recipe,
} from './types.js'
import { holds, isString, pickDefined } from '@orkestrel/contract'
import { formatField } from '@orkestrel/reason'
import { INTERPRET_TEXT_LIMIT } from './constants.js'
import {
	collapseWhitespace,
	findEntityField,
	findUnclaimedNumbers,
	resolveReadbackOptions,
	scopeNumbers,
} from './helpers.js'
import { isRecipe } from './validators.js'
import { EntityCompiler } from './EntityCompiler.js'
import { Narrator } from './Narrator.js'
import { NumberReader } from './NumberReader.js'
import { Clarifier } from './stages/Clarifier.js'
import { Normalizer } from './stages/Normalizer.js'

/**
 * Assigns exact reader occurrences to a matched recipe's entity mappings.
 *
 * @remarks
 * The rightmost exactly matching entity or alias token anchors each mapping; fuzzy aliases
 * claim nothing. Distinct numbers beside a field's retained anchor spans withhold every mapping
 * on that field with `conflict`, keeping earlier refusals and correction reasons.
 * Each mapping's selected anchor counts. Overlapping mentions keep the later start, then the
 * longer span at equal starts; a span with no linked number leaves its displaced span eligible.
 * Another field's longer declared anchor owns its words only within one clause.
 * Tied numbers are candidates; negated clauses contribute none. Each occurrence counts once,
 * equal values agree, and separate occurrences without values differ. Foreign numbers remain
 * candidates. A lone array mapping is exempt, even without a claim. Otherwise the rightmost
 * anchor remains selected without an earlier fallback. A number must sit beside its anchor
 * with only `is`, `of`, `at`, `to`, `=`,
 * or `:` between them. An article also links when the number follows the anchor.
 * Negation in the clause refuses every claim there. Equal-distance numbers or competing
 * anchors tied for a number leave it unclaimed. An unreadable occurrence never fills a field.
 * An anchor tied between numbers still contests both. A trailing colon permits only forward
 * claims. A backward claim refuses a preceding lone punctuation token, another number, or
 * the reader's hedge flag; `before` records that neighbor. Trailing sentence punctuation
 * on the previous number forms a boundary. A number's following neighbor must be the text's
 * end, a sentence end, a whole anchor, or a conditional link; otherwise scalar assignment and
 * array collection ask. A comma admits unless followed by a number. The links `is`, `of`, `at`,
 * `to`, `a`, `an`, `the`, `and`, and `with` require a declared whole anchor next, allowing one
 * article (`a`, `an`, or `the`); a numeric target refuses. Sentence punctuation must touch the
 * number and precede whitespace or the text's end. Other words, scripts, punctuation, and
 * adjacent numbers refuse with `after` and the immediate neighbor's preview in `word`.
 * When the text contains `sorry` (except `sorry to/for`), `hang on`, `used to be`, or
 * `was/were going to be`, suspect or changed occurrences ask without substituting a rival.
 * A sole array mapping collects values only after an anchor claims a number, and refuses
 * collection when any occurrence is unreadable or refused by that correction rule. Other array mappings receive
 * one anchored value. Unclaimed occurrences reach the clarifier as question candidates.
 * Runs after recipe selection; extraction remains recipe-agnostic.
 *
 * @param numbers - The occurrences from `scanNumbers(text)`, including their spans and flags
 * @param mappings - The matched recipe's entity mappings
 * @param text - The same text the occurrences index
 * @param shape - The recipe's shape, which says which field holds many
 * @returns The assigned entities, one per filled mapping
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { assignEntities, scanNumbers } from '@orkestrel/interpret'
 *
 * const shape = objectShape({ age: numberShape(), score: numberShape() })
 * const mappings = [
 * 	{ entity: 'age', aliases: ['years old'], field: 'age' },
 * 	{ entity: 'score', aliases: ['credit score'], field: 'score' },
 * ]
 * assignEntities(scanNumbers('age 25 with score 720'), mappings, 'age 25 with score 720', shape)
 * // [{ name: 'age', value: 25, ... }, { name: 'score', value: 720, ... }]
 * // `with` keeps age because the declared score anchor follows it.
 * ```
 */
export function assignEntities(
	numbers: readonly ReadNumber[],
	mappings: readonly EntityRule[],
	text: string,
	shape: ContractShape,
): readonly Entity[] {
	return compileEntities(numbers, mappings, text, shape).entities
}

/**
 * Compiles exact reader occurrences into entities and bounded refusal evidence.
 *
 * @remarks
 * Uses the same decisions as `assignEntities`, which returns only this result's entities.
 * Each unclaimed occurrence keeps its first recorded decision; a claimed occurrence keeps none.
 * Records follow input occurrence order. Only `NUMBER_REFUSAL_LIMIT` records are constructed,
 * with the rest counted in `omitted`; `refusals` is absent when there are none.
 * Text and neighboring words use the contract's `preview`. Positions address normalized text:
 * callers composing stages obtain it through `createNormalizer().normalize(text).text`.
 * No diagnosis beyond the decisions made by assignment is inferred.
 *
 * @param numbers - The occurrences read from the normalized text
 * @param mappings - The matched recipe's mappings
 * @param text - The normalized text indexed by the occurrences
 * @param shape - The recipe's subject shape
 * @returns The assigned entities and any bounded refusal records
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { compileEntities, createNormalizer, scanNumbers } from '@orkestrel/interpret'
 *
 * const text = createNormalizer().normalize('years 3 months').text
 * const result = compileEntities(scanNumbers(text), [{ entity: 'years', aliases: [], field: 'years' }], text, objectShape({ years: numberShape() }))
 * result.entities // []
 * result.refusals?.items[0]?.reason // 'after'
 * result.refusals?.items[0]?.start // 6
 * ```
 */
export function compileEntities(
	numbers: readonly ReadNumber[],
	mappings: readonly EntityRule[],
	text: string,
	shape: ContractShape,
): EntityCompilation {
	return new EntityCompiler().execute(numbers, mappings, text, shape)
}

/**
 * Reads every number in a text exactly, or says why it cannot.
 *
 * @remarks
 * A digit-holding nonspace token must match a declared numeric form whole, less trailing
 * sentence punctuation; otherwise it carries `unreadable: 'undeclared'` and no value.
 * Declared digits, shorthand, and word forms read to a value, and each number carries its span and what
 * the words around it say. It never assigns a number to a field: read this beside a recipe, and a
 * check that a proposed value appears here is exact where `extractNumbers` reads digits only.
 * Fractions join plain numbers only; a fraction after a scaled number is unreadable.
 *
 * @param text - The text to read
 * @param options - Optional attached-unit and signed-literal scanning settings
 * @returns Every number, in the order written
 * @throws {@link InterpretError} with `OPTIONS` on malformed options or `TEXT_LIMIT` above {@link INTERPRET_TEXT_LIMIT} UTF-16 units.
 *
 * @example
 * ```ts
 * import { scanNumbers } from '@orkestrel/interpret'
 *
 * scanNumbers('$75k at 6%').map((number) => number.value) // [75000, 6]
 * scanNumbers('twelve fifty')[0]?.unreadable               // 'spoken'
 * scanNumbers('call 555-0142')[0]?.unreadable              // 'undeclared'
 * scanNumbers('8.4m and -0.8', { units: ['m'], signed: true }).map((number) => number.value) // [8.4, -0.8]
 * ```
 */
export function scanNumbers(text: string, options?: NumberScanOptions): readonly ReadNumber[] {
	return new NumberReader().read(text, options)
}

/**
 * Scans a natural-language explanation against a definition and its result, reporting verdict
 * polarity, missing values, swapped field values, unexpected numbers, and lost field labels.
 *
 * @remarks
 * Constructs a `Narrator` from `options.lexicon`, `options.glossary`, `options.formatters`,
 * `options.locale`, `options.register`, and `options.variants`, then verifies `text` with
 * `options.subject` and `options.labels`.
 *
 * @param text - The natural-language text to verify
 * @param definition - The definition the result answers
 * @param result - The reasoned or family result the text explains
 * @param options - Optional wording, formatter, subject, and label verification settings
 * @returns The verification result
 * @throws {@link InterpretError} Thrown when `options.lexicon`, `options.locale`, `options.register`, or `options.variants` is invalid (`LEXICON`), `options.glossary` or `options.formatters` is invalid (`GLOSSARY`), or `text` exceeds {@link INTERPRET_TEXT_LIMIT} UTF-16 units (`TEXT_LIMIT`)
 *
 * @example
 * ```ts
 * import { createAtom, createLogicalDefinition, createLogicalReasoner, createRule } from '@orkestrel/reason'
 * import { createNarrator, renderAccount, scanAccountNarration } from '@orkestrel/interpret'
 *
 * const definition = createLogicalDefinition('loan', 'Loan', [
 * 	createRule('adult', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true), {
 * 		name: 'Adult',
 * 	}),
 * ])
 * const result = createLogicalReasoner().reason({ age: 25 }, definition)
 * const text = renderAccount(createNarrator().narrate(definition, result))
 * scanAccountNarration(text, definition, result).passed // true
 * ```
 */
export function scanAccountNarration(
	text: string,
	definition: AccountDefinition,
	result: ReasonResult | FamilyResult,
	options?: ReadbackOptions,
): ReadbackResult {
	const resolved = resolveReadbackOptions(options)
	const narratorOptions = pickDefined({
		lexicon: resolved.lexicon,
		glossary: resolved.glossary,
		formatters: resolved.formatters,
		locale: resolved.locale,
		register: resolved.register,
		variants: resolved.variants,
		minimal: resolved.minimal,
	})
	const verifyOptions = pickDefined({
		subject: resolved.subject,
		labels: resolved.labels,
		strict: resolved.strict,
		detail: resolved.detail,
	})
	const narrator = new Narrator(narratorOptions)
	return narrator.verify(text, definition, result, verifyOptions)
}

/**
 * Determines whether a structured key-value text supplies a clean, unambiguous subject for a recipe.
 *
 * @param text - The structured key-value text to inspect
 * @param recipe - The target recipe
 * @returns True if every clause binds a distinct mapped field cleanly with no refusals, ambiguities, or repairs; false otherwise
 *
 * @example
 * ```ts
 * import { numberShape, objectShape } from '@orkestrel/contract'
 * import { createLogicalDefinition } from '@orkestrel/reason'
 * import { matchesCleanSubject } from '@orkestrel/interpret'
 *
 * const recipe = {
 * 	id: 'loan',
 * 	name: 'Loan',
 * 	domain: 'loans',
 * 	intents: ['check'],
 * 	mappings: [{ entity: 'age', aliases: [], field: 'age' }],
 * 	computations: [],
 * 	definition: createLogicalDefinition('loan', 'Loan', []),
 * 	shape: objectShape({ age: numberShape() }),
 * }
 * matchesCleanSubject('age: 25', recipe) // true
 * matchesCleanSubject('age is maybe 25?', recipe) // false
 * ```
 */
export function matchesCleanSubject(text: string, recipe: Recipe): boolean {
	return holds(() => {
		if (!isString(text) || !isRecipe(recipe)) return false
		if (text.trim() === '' || text.length > INTERPRET_TEXT_LIMIT) return false
		const clauses = text
			.split(/\r?\n|;|,(?!\d{3}(?:\D|$))/u)
			.map((part) => part.trim())
			.filter((part) => part.length > 0)
		if (clauses.length === 0) return false

		const anchorMap = new Map<string, string>()
		const ambiguousKeys = new Set<string>()
		for (const mapping of recipe.mappings) {
			const fieldKey = formatField(mapping.field)
			for (const candidate of [mapping.entity, fieldKey, ...mapping.aliases]) {
				const key = collapseWhitespace(candidate).toLowerCase()
				if (key === '') continue
				const existing = anchorMap.get(key)
				if (existing !== undefined && existing !== fieldKey) ambiguousKeys.add(key)
				else anchorMap.set(key, fieldKey)
			}
		}

		const seenFields = new Set<string>()
		for (const clause of clauses) {
			const match = /^([^:=]+?)\s*[:=]\s*(.+)$/u.exec(clause)
			const rawKey = match?.[1]
			const rawTail = match?.[2]
			if (rawKey === undefined || rawTail === undefined) return false
			const key = collapseWhitespace(rawKey).toLowerCase()
			if (ambiguousKeys.has(key)) return false
			const fieldKey = anchorMap.get(key)
			if (fieldKey === undefined || seenFields.has(fieldKey)) return false
			seenFields.add(fieldKey)
			const rawValue = rawTail.trim()
			if (rawValue.length === 0 || /[?!]|\.\s/u.test(rawValue)) return false
		}

		const normalized = new Normalizer().normalize(text).text
		const numbers = scanNumbers(normalized, recipe.numbers)
		if (
			!numbers.every(
				(entry) =>
					entry.value !== undefined &&
					entry.unreadable === undefined &&
					entry.foreign === undefined &&
					entry.hedged !== true &&
					entry.suspect !== true &&
					entry.changed !== true &&
					entry.composite !== true,
			)
		) {
			return false
		}

		const compiled = compileEntities(numbers, recipe.mappings, normalized, recipe.shape)
		if (compiled.refusals !== undefined || compiled.entities.length === 0) return false

		const compiledFields = new Set(
			compiled.entities.map((entity) => formatField(findEntityField(entity, recipe.mappings))),
		)
		for (const fieldKey of seenFields) {
			if (!compiledFields.has(fieldKey)) return false
		}

		const clarified = new Clarifier().clarify(
			compiled.entities,
			recipe,
			undefined,
			{ confidence: 1 },
			findUnclaimedNumbers(scopeNumbers(numbers, recipe.mappings), compiled.entities),
			compiled.refusals,
		)
		return clarified.ambiguities.length === 0 && clarified.repairs.length === 0
	})
}
