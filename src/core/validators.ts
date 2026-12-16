import type { Guard, Success } from '@orkestrel/contract'
import type { Check, CheckResult, Definition } from '@orkestrel/reason'
import type {
	Account,
	AccountClaim,
	AccountLine,
	AccountSource,
	AgreementKey,
	AgreementNumber,
	Ambiguity,
	Amendment,
	BoundRelation,
	ComputedField,
	CountKey,
	DeclarationForm,
	DeclarationScanOptions,
	DocumentDeclaration,
	Entity,
	EntityInput,
	EntityMeasure,
	EntityRule,
	EntityValue,
	FamilyDerivation,
	FamilyFinding,
	FamilyLine,
	FamilyLineResult,
	FamilyNotice,
	FamilySlot,
	FamilyProgram,
	FamilyProgramResult,
	FamilyQualification,
	FamilyQualificationResult,
	FamilyRating,
	FamilyRatingResult,
	FamilyRuling,
	FamilyWorksheet,
	FamilyWorksheetFactor,
	FamilyWorksheetGroup,
	FamilyPhase,
	FamilyPhaseSnapshot,
	FamilyTask,
	FamilyTaskFailure,
	FamilyTaskResult,
	FamilyTaskSnapshot,
	FamilyWorkflow,
	FamilyWorkflowFault,
	FamilyWorkflowResult,
	FamilyWorkflowSnapshot,
	FieldRecord,
	FieldStanding,
	FieldStatus,
	FrameName,
	FramePool,
	Glossary,
	GlossaryGap,
	Intent,
	InterpretContextSnapshot,
	InterpretLayoutOptions,
	InterpretLedgerSnapshot,
	Interpretation,
	LexiconInput,
	NarratorInterface,
	NarratorRegister,
	NumberRefusal,
	NumberRefusals,
	NumberScanOptions,
	ProseKey,
	ProseLayout,
	ProseOptions,
	ProseRelation,
	Provenance,
	QuantityBound,
	QuantityDimension,
	ReadbackBracket,
	ReadbackResult,
	ReadbackRole,
	ReadbackScope,
	Recipe,
	RecordSnapshot,
	RecordStamp,
	ReadNumber,
	RuleSense,
	StageFailure,
	StageRecord,
	TextEdit,
	TextSpan,
} from './types.js'
import {
	arrayOf,
	isArray,
	attempt,
	GUARD_DEPTH_LIMIT,
	holds,
	isAuditFault,
	isBoolean,
	isFiniteNumber,
	isFunction,
	isJSONValue,
	isNonEmptyString,
	isNumber,
	isNonNegativeInteger,
	isObject,
	isRecord,
	whereOf,
	isString,
	isSuccess,
	isFalse,
	isTrue,
	literalOf,
	nullableOf,
	objectOf,
	recordOf,
	unionOf,
} from '@orkestrel/contract'
import { isLayoutDocument } from '@orkestrel/markdown'
import {
	isCheckState,
	isComparison,
	isContractShape,
	isDefinition,
	isFieldPath,
	isLogicalDefinition,
	isQuantitativeDefinition,
	isReasonRefusal,
	isSymbolicExpression,
} from '@orkestrel/reason'
import {
	AGREEMENT_KEYS,
	AGREEMENT_NUMBERS,
	BOUND_RELATIONS,
	COUNT_KEYS,
	DECLARATION_FORMS,
	FIELD_STATUSES,
	FRAME_SLOTS,
	GAP_PARTS,
	GAP_WORDS,
	INTERPRET_ERROR_CODES,
	INTERPRET_STAGES,
	NARRATOR_REGISTERS,
	NUMBER_FOREIGN_KINDS,
	PROSE_KEYS,
	PROSE_LAYOUTS,
	PROSE_RELATIONS,
	PROVENANCE_CATEGORIES,
	QUANTITY_DIMENSIONS,
	QUANTITY_UNITS,
	READBACK_BRACKETS,
	READBACK_POLARITIES,
	READBACK_ROLES,
	RULE_SENSES,
	NUMBER_REFUSAL_LIMIT,
	NUMBER_REFUSAL_REASONS,
	NUMBER_UNREADABLE_REASONS,
} from './constants.js'
import {
	matchesAccountLines,
	resolveDeclarationScanOptions,
	resolveInterpretLayoutOptions,
	resolveNumberScanOptions,
	scanGlossary,
	scanLexicon,
	scanVariants,
} from './helpers.js'

// Every guard here is a total function — untrusted input (junk, custom
// prototypes, cyclic/deep nesting) returns `false`, never throws.
// Input-record guards are exact (`recordOf`): an extra key fails. Foreign
// result guards are open (`objectOf`): unknown members, class instances, and
// prototype accessors pass when the published members conform. `isRecipe`
// composes reasons' exported `isSymbolicExpression` (already recursive
// through `lazyOf`) and `isDefinition` rather than minting local duplicates —
// a second `isSymbolicExpression` would collide under the shared `@src/core`
// barrel's `export *` (TypeScript silently drops both conflicting star
// re-exports), breaking reasons' own guard and failing the guides-parity
// gate. `interprets` therefore owns no recursive expression guard of its own.

/**
 * Determines whether a value is an exact ordered {@link TextSpan} (`0 <= start <= end`).
 *
 * @param value - The value to test
 * @returns True if `value` is a non-negative integer span with `start <= end`; false otherwise
 *
 * @example
 * ```ts
 * import { isTextSpan } from '@orkestrel/interpret'
 *
 * isTextSpan({ start: 0, end: 5 }) // true
 * isTextSpan({ start: 5, end: 0 }) // false
 * ```
 */
export const isTextSpan: Guard<TextSpan> = whereOf(
	recordOf({ start: isNonNegativeInteger, end: isNonNegativeInteger }),
	(span): span is TextSpan => span.start <= span.end,
)

/**
 * Determines whether a value names one of the closed {@link QuantityDimension} axes.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link QuantityDimension}; false otherwise
 *
 * @example
 * ```ts
 * import { isQuantityDimension } from '@orkestrel/interpret'
 *
 * isQuantityDimension('duration') // true
 * isQuantityDimension('power')    // false
 * ```
 */
export const isQuantityDimension: Guard<QuantityDimension> = literalOf(QUANTITY_DIMENSIONS)

/**
 * Determines whether a value names one of the {@link BoundRelation} comparison labels.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link BoundRelation}; false otherwise
 *
 * @example
 * ```ts
 * import { isBoundRelation } from '@orkestrel/interpret'
 *
 * isBoundRelation('between') // true
 * isBoundRelation('outside') // false
 * ```
 */
export const isBoundRelation: Guard<BoundRelation> = literalOf(BOUND_RELATIONS)

/**
 * Determines whether a value is a coherent {@link QuantityBound} record for its `relation`.
 *
 * @param value - The value to test
 * @returns True if `value` carries valid finite endpoint(s) matching its `relation`; false otherwise
 *
 * @example
 * ```ts
 * import { isQuantityBound } from '@orkestrel/interpret'
 *
 * isQuantityBound({ relation: 'from', minimum: 18 })               // true
 * isQuantityBound({ relation: 'between', minimum: 20, maximum: 5 }) // false — reversed bounds
 * ```
 */
export const isQuantityBound: Guard<QuantityBound> = whereOf(
	recordOf(
		{
			relation: isBoundRelation,
			minimum: isFiniteNumber,
			maximum: isFiniteNumber,
		},
		['minimum', 'maximum'],
	),
	(bound): bound is QuantityBound => {
		if (bound.relation === 'above' || bound.relation === 'from') {
			return bound.minimum !== undefined && bound.maximum === undefined
		}
		if (bound.relation === 'below' || bound.relation === 'to') {
			return bound.maximum !== undefined && bound.minimum === undefined
		}
		return (
			bound.minimum !== undefined && bound.maximum !== undefined && bound.minimum <= bound.maximum
		)
	},
)

/**
 * Determines whether a value is a valid {@link EntityMeasure} record whose canonical unit belongs to
 * `dimension` and whose optional `parts` appear only on `'count'`.
 *
 * @remarks
 * Whitespace-only or duplicate case-insensitive `parts` are checked semantically by {@link scanRecipeShape}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed entity measure; false otherwise
 *
 * @example
 * ```ts
 * import { isEntityMeasure } from '@orkestrel/interpret'
 *
 * isEntityMeasure({ dimension: 'duration', unit: 'hour' }) // true
 * isEntityMeasure({ dimension: 'duration', unit: 'hour', parts: ['minutes'] }) // false
 * ```
 */
export const isEntityMeasure: Guard<EntityMeasure> = whereOf(
	recordOf(
		{
			dimension: isQuantityDimension,
			unit: isString,
			parts: arrayOf(isString),
		},
		['parts'],
	),
	(measure): measure is EntityMeasure => {
		if (!Object.hasOwn(QUANTITY_UNITS, measure.unit)) return false
		if (QUANTITY_UNITS[measure.unit]?.dimension !== measure.dimension) return false
		if (measure.parts === undefined) return true
		return (
			measure.dimension === 'count' &&
			measure.parts.length >= 1 &&
			measure.parts.every((part) => part.length > 0)
		)
	},
)

/**
 * Determines whether a value is a structurally valid {@link EntityValue} entry carrying at least
 * one non-empty alias.
 *
 * @remarks
 * Whitespace-only aliases and duplicates across entries are checked semantically by {@link scanRecipeShape}.
 *
 * @param value - The value to test
 * @returns True if `value` is a valid discrete value entry; false otherwise
 *
 * @example
 * ```ts
 * import { isEntityValue } from '@orkestrel/interpret'
 *
 * isEntityValue({ value: true, aliases: ['yes', 'yep'] }) // true
 * isEntityValue({ value: true, aliases: [] })             // false
 * ```
 */
export const isEntityValue: Guard<EntityValue> = whereOf(
	recordOf({
		value: unionOf(isString, isFiniteNumber, isBoolean),
		aliases: arrayOf(isString),
	}),
	(entry): entry is EntityValue =>
		entry.aliases.length >= 1 && entry.aliases.every((alias) => alias.length > 0),
)

/**
 * Determines whether a value names one of the closed {@link FieldStatus} states.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link FieldStatus}; false otherwise
 *
 * @example
 * ```ts
 * import { isFieldStatus } from '@orkestrel/interpret'
 *
 * isFieldStatus('settled') // true
 * isFieldStatus('unknown') // false
 * ```
 */
export const isFieldStatus: Guard<FieldStatus> = literalOf(FIELD_STATUSES)

/**
 * Determines whether a value is a structurally valid {@link FieldStanding} summary record
 * (`0 <= gain <= partitions`).
 *
 * @param value - The value to test
 * @returns True if `value` conforms to {@link FieldStanding}; false otherwise
 *
 * @example
 * ```ts
 * import { isFieldStanding } from '@orkestrel/interpret'
 *
 * isFieldStanding({ field: 'age', status: 'missing', required: true, partitions: 2, gain: 2 }) // true
 * isFieldStanding({ field: 'age', status: 'missing', required: true, partitions: 1, gain: 2 }) // false
 * ```
 */
export const isFieldStanding: Guard<FieldStanding> = whereOf(
	recordOf({
		field: isFieldPath,
		status: isFieldStatus,
		required: isBoolean,
		partitions: isNonNegativeInteger,
		gain: isNonNegativeInteger,
	}),
	(standing): standing is FieldStanding => standing.gain <= standing.partitions,
)

/**
 * Determines whether a value is an exact {@link EntityRule} input
 * record — a literal alias-phrase extraction rule pointing at a subject
 * field, with optional mutually exclusive `measure` or non-empty `values` rules.
 *
 * @remarks
 * Duplicate `values` entries, blank-trimmed aliases, or duplicate aliases across entries are checked
 * semantically by {@link scanRecipeShape}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed entity rule; false otherwise
 *
 * @example
 * ```ts
 * import { isEntityRule } from '@orkestrel/interpret'
 *
 * isEntityRule({ entity: 'age', aliases: ['years old'], field: 'age' }) // true
 * isEntityRule({ entity: 'age', aliases: [/\d+/], field: 'age' })      // false — RegExp alias
 * ```
 */
export const isEntityRule: Guard<EntityRule> = whereOf(
	recordOf(
		{
			entity: isString,
			aliases: arrayOf(isString),
			field: isFieldPath,
			measure: isEntityMeasure,
			values: arrayOf(isEntityValue),
		},
		['measure', 'values'],
	),
	(rule): rule is EntityRule =>
		!(rule.measure !== undefined && rule.values !== undefined) &&
		(rule.values === undefined || rule.values.length >= 1),
)

/**
 * Determines whether a value is an exact {@link ComputedField} input record —
 * a declaratively computed field carrying a reasons
 * {@link SymbolicExpression} tree.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed computed field; false otherwise
 *
 * @example
 * ```ts
 * import { createConstant, createOperation, createVariable } from '@orkestrel/reason'
 * import { isComputedField } from '@orkestrel/interpret'
 *
 * isComputedField({
 * 	field: 'monthly',
 * 	expression: createOperation('divide', createVariable('deductible'), createConstant(12)),
 * }) // true
 * isComputedField({ field: 'monthly', expression: { form: 'variable' } }) // false — name missing
 * ```
 */
export const isComputedField: Guard<ComputedField> = recordOf({
	field: isFieldPath,
	expression: isSymbolicExpression,
})

/**
 * Determines whether a value is exact {@link NumberScanOptions}: only `units` and `signed`,
 * each of the form `scanNumbers` accepts.
 *
 * @remarks
 * It asks `resolveNumberScanOptions`, so it shares that resolver's unit rule: each unit is one
 * trimmed word that holds no digit and is more than dots. It never throws.
 *
 * @param value - The value to test
 * @returns True if `scanNumbers` accepts `value` as options; false otherwise
 *
 * @example
 * ```ts
 * import { isNumberScanOptions } from '@orkestrel/interpret'
 *
 * isNumberScanOptions({ units: ['m'], signed: true }) // true
 * isNumberScanOptions({ units: ['m2'] }) // false — a unit holds no digit
 * ```
 */
export function isNumberScanOptions(value: unknown): value is NumberScanOptions {
	return isRecord(value) && attempt(() => resolveNumberScanOptions(value)).success
}

/**
 * Determines whether a value is an exact {@link Recipe} input record — a
 * named, versionable interpretation recipe.
 *
 * @remarks
 * `definition` is validated with reasons' `isDefinition` — a `Recipe`'s
 * definition is already expressed in terrain reasons vocabulary, so no
 * parallel interprets-owned definition guard exists. Each computation's
 * `expression` is validated with reasons' `isSymbolicExpression`, already
 * recursive through `lazyOf`, so this module mints no expression guard of its
 * own.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed recipe; false otherwise
 *
 * @example
 * ```ts
 * import { objectShape } from '@orkestrel/contract'
 * import { createFactorGroup, createFieldFactor, createQuantitativeDefinition } from '@orkestrel/reason'
 * import { isRecipe } from '@orkestrel/interpret'
 *
 * isRecipe({
 * 	id: 't1',
 * 	name: 'Arithmetic',
 * 	domain: 'arithmetic',
 * 	intents: ['calculate'],
 * 	mappings: [],
 * 	shape: objectShape({}),
 * 	computations: [],
 * 	definition: createQuantitativeDefinition('t1', 'Arithmetic', [
 * 		createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
 * 	]),
 * }) // true
 * isRecipe({ id: 't1' }) // false — most fields missing
 * ```
 */
export const isRecipe: Guard<Recipe> = recordOf(
	{
		id: isNonEmptyString,
		name: isNonEmptyString,
		domain: isNonEmptyString,
		intents: arrayOf(isString),
		keywords: arrayOf(isString),
		mappings: arrayOf(isEntityRule),
		computations: arrayOf(isComputedField),
		definition: isDefinition,
		shape: isContractShape,
		numbers: isNumberScanOptions,
	},
	['keywords', 'numbers'],
)

/**
 * Determines whether a value is an exact {@link ReadNumber} record with ordered non-negative integer offsets.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed read-number record with `start <= end`; false otherwise
 *
 * @example
 * ```ts
 * import { isReadNumber } from '@orkestrel/interpret'
 *
 * isReadNumber({ raw: '25', start: 0, end: 2, value: 25, sentence: 0, segment: 0 }) // true
 * isReadNumber({ raw: '25', start: 2, end: 0, sentence: 0, segment: 0 }) // false
 * ```
 */
export const isReadNumber: Guard<ReadNumber> = whereOf(
	recordOf(
		{
			raw: isString,
			start: isNonNegativeInteger,
			end: isNonNegativeInteger,
			value: isFiniteNumber,
			unreadable: literalOf(NUMBER_UNREADABLE_REASONS),
			foreign: literalOf(NUMBER_FOREIGN_KINDS),
			money: isBoolean,
			percent: isBoolean,
			scaled: isBoolean,
			word: isBoolean,
			hedged: isBoolean,
			suspect: isBoolean,
			changed: isBoolean,
			composite: isBoolean,
			loose: isBoolean,
			magnitude: isBoolean,
			weak: isBoolean,
			tail: isBoolean,
			yearish: isBoolean,
			phone: isBoolean,
			reference: isString,
			unit: isString,
			dimension: isQuantityDimension,
			bound: isQuantityBound,
			sentence: isNonNegativeInteger,
			segment: isNonNegativeInteger,
		},
		[
			'value',
			'unreadable',
			'foreign',
			'money',
			'percent',
			'scaled',
			'word',
			'hedged',
			'suspect',
			'changed',
			'composite',
			'loose',
			'magnitude',
			'weak',
			'tail',
			'yearish',
			'phone',
			'reference',
			'unit',
			'dimension',
			'bound',
		],
	),
	(entry): entry is ReadNumber => entry.start <= entry.end,
)

/**
 * Determines whether a value is an open {@link Provenance} result record.
 *
 * @remarks
 * `category` is checked against `PROVENANCE_CATEGORIES` and the optional
 * `detail` against `isString`; an unknown member passes, because a foreign
 * engine's return is not this package's to narrow.
 *
 * @param value - The value to test
 * @returns True if the published provenance members conform; false otherwise
 *
 * @example
 * ```ts
 * import { isProvenance } from '@orkestrel/interpret'
 *
 * isProvenance({ category: 'extracted', detail: 'alias', metadata: true }) // true
 * isProvenance({ category: 'external' })                                  // false
 * ```
 */
export const isProvenance: Guard<Provenance> = objectOf(
	{
		category: literalOf(PROVENANCE_CATEGORIES),
		detail: isString,
	},
	['detail'],
)

/**
 * Determines whether a value is an open {@link Intent} result record.
 *
 * @param value - The value to test
 * @returns True if the published intent members conform; false otherwise
 *
 * @remarks
 * `action` and `domain` are optional, because `classifyIntent` leaves an
 * unmatched axis absent — an intent carrying neither still conforms.
 *
 * @example
 * ```ts
 * import { isIntent } from '@orkestrel/interpret'
 *
 * isIntent({ action: 'calculate', domain: 'arithmetic', confidence: 1, metadata: true }) // true
 * isIntent({ confidence: 0 })                                                            // true
 * isIntent({ action: 'calculate', domain: 'arithmetic', confidence: 'high' })             // false
 * ```
 */
export const isIntent: Guard<Intent> = objectOf(
	{ action: isString, domain: isString, confidence: isNumber },
	['action', 'domain'],
)

/**
 * Determines whether a value is an open {@link Entity} result record.
 *
 * @remarks
 * `value` is not checked because its published type is `unknown`, and because
 * `objectOf` reads members rather than own keys, an absent `value` also passes.
 *
 * @param value - The value to test
 * @returns True if every checked entity member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isEntity } from '@orkestrel/interpret'
 *
 * isEntity({ name: 'age', value: 25, provenance: { category: 'extracted' }, confidence: 1 }) // true
 * isEntity({ name: 'age', provenance: { category: 'external' }, confidence: 1 })             // false
 * ```
 */
export const isEntity: Guard<Entity> = whereOf(
	objectOf(
		{
			name: isString,
			field: isFieldPath,
			provenance: isProvenance,
			confidence: isNumber,
			span: isTextSpan,
		},
		['field', 'span'],
	),
	(_candidate): _candidate is Entity => true,
)

/**
 * Determines whether a value is an open {@link FieldRecord} result record.
 *
 * @remarks
 * `value` is not checked because its published type is `unknown`, and because
 * `objectOf` reads members rather than own keys, an absent `value` also passes.
 *
 * @param value - The value to test
 * @returns True if every checked field-record member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFieldRecord } from '@orkestrel/interpret'
 *
 * isFieldRecord({ field: 'age', provenance: { category: 'extracted' }, confidence: 1 }) // true
 * isFieldRecord({ field: [1], provenance: { category: 'extracted' }, confidence: 1 })   // false
 * ```
 */
export const isFieldRecord: Guard<FieldRecord> = whereOf(
	objectOf(
		{
			field: isFieldPath,
			entity: isString,
			provenance: isProvenance,
			confidence: isNumber,
		},
		['entity'],
	),
	(_candidate): _candidate is FieldRecord => true,
)

/**
 * Determines whether a value is an open {@link Ambiguity} result record.
 *
 * @remarks
 * `field`, `question`, the string `candidates` list, `required`, and an optional
 * `fault` are each checked; an unknown member passes.
 *
 * @param value - The value to test
 * @returns True if the published ambiguity members conform; false otherwise
 *
 * @example
 * ```ts
 * import { isAmbiguity } from '@orkestrel/interpret'
 *
 * isAmbiguity({ field: 'age', question: 'Which age?', candidates: ['25'], required: true }) // true
 * isAmbiguity({ field: 'age', question: 'Which age?', candidates: [25], required: true })   // false
 * ```
 */
export const isAmbiguity: Guard<Ambiguity> = objectOf(
	{
		field: isFieldPath,
		question: isString,
		candidates: arrayOf(isString),
		required: isBoolean,
		fault: isAuditFault,
	},
	['fault'],
)

/**
 * Determines whether a value is an open {@link StageRecord} result record.
 *
 * @remarks
 * `input` and `output` are not checked because their published type is
 * `unknown`, and because `objectOf` reads members rather than own keys, an
 * absent `input` or `output` also passes.
 *
 * @param value - The value to test
 * @returns True if every checked stage-record member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isStageRecord } from '@orkestrel/interpret'
 *
 * isStageRecord({ stage: 'normalize', input: 'raw', output: 'clean', failed: false }) // true
 * isStageRecord({ stage: 'publish', failed: false })                                  // false
 * ```
 */
export const isStageRecord: Guard<StageRecord> = whereOf(
	objectOf(
		{
			stage: literalOf(INTERPRET_STAGES),
			failed: isBoolean,
			error: isString,
		},
		['error'],
	),
	(_candidate): _candidate is StageRecord => true,
)

/**
 * Determines whether a value is an open {@link StageFailure} result record.
 *
 * @remarks
 * `stage` is checked against `INTERPRET_STAGES`, `code` against
 * `INTERPRET_ERROR_CODES`, and `message` against `isString`; an unknown member
 * passes.
 *
 * @param value - The value to test
 * @returns True if the published stage-failure members conform; false otherwise
 *
 * @example
 * ```ts
 * import { isStageFailure } from '@orkestrel/interpret'
 *
 * isStageFailure({ stage: 'format', code: 'FORMAT_FAILED', message: 'failed' }) // true
 * isStageFailure({ stage: 'format', code: 'UNKNOWN', message: 'failed' })       // false
 * ```
 */
export const isStageFailure: Guard<StageFailure> = objectOf({
	stage: literalOf(INTERPRET_STAGES),
	code: literalOf(INTERPRET_ERROR_CODES),
	message: isString,
})

/**
 * Determines whether a value is a structurally valid refusal record.
 *
 * @remarks
 * Positions are nonnegative integers; this guard does not compare their order.
 * @param value - The value to test
 * @returns Whether the record conforms to `numberRefusalShape`
 * @example
 * ```ts
 * import { isNumberRefusal } from '@orkestrel/interpret'
 * isNumberRefusal({ text: '"3"', start: 6, end: 7, reason: 'unanchored' }) // true
 * ```
 */
export const isNumberRefusal: Guard<NumberRefusal> = recordOf(
	{
		text: isString,
		start: isNonNegativeInteger,
		end: isNonNegativeInteger,
		reason: literalOf(NUMBER_REFUSAL_REASONS),
		unreadable: literalOf(NUMBER_UNREADABLE_REASONS),
		word: isString,
		field: isFieldPath,
	},
	['unreadable', 'word', 'field'],
)

/**
 * Determines whether a value holds bounded refusal items and a valid omitted count.
 *
 * @param value - The value to test
 * @returns Whether the record conforms to `numberRefusalsShape`
 * @example
 * ```ts
 * import { isNumberRefusals } from '@orkestrel/interpret'
 * isNumberRefusals({ items: [], omitted: -1 }) // false
 * ```
 */
export const isNumberRefusals: Guard<NumberRefusals> = recordOf({
	items: whereOf(arrayOf(isNumberRefusal), (items) => items.length <= NUMBER_REFUSAL_LIMIT),
	omitted: isNonNegativeInteger,
})

/**
 * Determines whether a value is an open {@link Interpretation} result record.
 *
 * @remarks
 * `subject` and `definition` receive shallow open-object checks. `Subject` is
 * an unconstrained foreign record, while `Definition` is a large foreign
 * discriminated union whose available `isDefinition` guard is exact. A deep
 * check would narrow the published result contract or repeat that dependency's
 * full union. Both members therefore admit any non-array object, including a
 * class instance, and reject primitives and arrays.
 *
 * @param value - The value to test
 * @returns True if every checked interpretation member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { createInterpret, isInterpretation } from '@orkestrel/interpret'
 *
 * isInterpretation(createInterpret().interpret('unmatched text')) // true
 * isInterpretation({ text: 'incomplete' })                         // false
 * ```
 */
export const isInterpretation: Guard<Interpretation> = objectOf(
	{
		text: isString,
		refusals: isNumberRefusals,
		numbers: isNumberScanOptions,
		normalized: isString,
		intent: isIntent,
		recipe: isString,
		version: isNumber,
		entities: arrayOf(isEntity),
		subject: objectOf({}),
		definition: whereOf(objectOf({}), (_candidate): _candidate is Definition => true),
		mappings: arrayOf(isFieldRecord),
		ambiguities: arrayOf(isAmbiguity),
		repairs: arrayOf(isAuditFault),
		defaulted: arrayOf(isFieldPath),
		prompt: isString,
		stages: arrayOf(isStageRecord),
		failures: arrayOf(isStageFailure),
		confidence: isNumber,
		digest: isString,
		document: isLayoutDocument,
		interrupted: isBoolean,
	},
	['recipe', 'version', 'subject', 'definition', 'refusals', 'numbers', 'document', 'interrupted'],
)

/**
 * Determines whether a value names one of the {@link DeclarationForm} categories.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link DeclarationForm}; false otherwise
 *
 * @example
 * ```ts
 * import { isDeclarationForm } from '@orkestrel/interpret'
 *
 * isDeclarationForm('stacked') // true
 * isDeclarationForm('other') // false
 * ```
 */
export const isDeclarationForm: Guard<DeclarationForm> = literalOf(DECLARATION_FORMS)

/**
 * Determines whether a value is a well-formed {@link InterpretLayoutOptions} record.
 *
 * @param value - The value to test
 * @returns True if `value` is a valid {@link InterpretLayoutOptions}; false otherwise
 *
 * @example
 * ```ts
 * import { isInterpretLayoutOptions } from '@orkestrel/interpret'
 *
 * isInterpretLayoutOptions({ tab: 4, interrupted: false }) // true
 * isInterpretLayoutOptions({ tab: 0 }) // false
 * ```
 */
export function isInterpretLayoutOptions(value: unknown): value is InterpretLayoutOptions {
	return isRecord(value) && attempt(() => resolveInterpretLayoutOptions(value)).success
}

/**
 * Determines whether a value is a well-formed {@link DeclarationScanOptions} record.
 *
 * @param value - The value to test
 * @returns True if `value` is a valid {@link DeclarationScanOptions}; false otherwise
 *
 * @example
 * ```ts
 * import { isDeclarationScanOptions } from '@orkestrel/interpret'
 *
 * isDeclarationScanOptions({ units: ['hour'], signed: true, tab: 4 }) // true
 * isDeclarationScanOptions({ tab: 0 }) // false
 * ```
 */
export function isDeclarationScanOptions(value: unknown): value is DeclarationScanOptions {
	return isRecord(value) && attempt(() => resolveDeclarationScanOptions(value)).success
}

/**
 * Determines whether a value is a well-formed {@link DocumentDeclaration} record.
 *
 * @param value - The value to test
 * @returns True if `value` conforms to {@link DocumentDeclaration}; false otherwise
 *
 * @example
 * ```ts
 * import { isDocumentDeclaration } from '@orkestrel/interpret'
 *
 * isDocumentDeclaration({
 * 	form: 'inline',
 * 	label: 'rate',
 * 	value: 5,
 * 	interrupted: false,
 * 	span: { start: 0, end: 7 },
 * 	key: { start: 0, end: 4 },
 * 	reading: { raw: '5', start: 6, end: 7, value: 5, sentence: 0, segment: 0 },
 * }) // true
 * ```
 */
export const isDocumentDeclaration: Guard<DocumentDeclaration> = objectOf(
	{
		form: isDeclarationForm,
		label: isString,
		column: objectOf({ label: isString, key: isTextSpan }),
		value: isFiniteNumber,
		unit: isString,
		dimension: isQuantityDimension,
		interrupted: isBoolean,
		span: isTextSpan,
		key: isTextSpan,
		reading: isReadNumber,
	},
	['column', 'unit', 'dimension'],
)

/**
 * Determines whether a value names a frame of a {@link Lexicon}.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link FrameName}; false otherwise
 *
 * @example
 * ```ts
 * import { isFrameName } from '@orkestrel/interpret'
 *
 * isFrameName('rule.settled') // true
 * isFrameName('toString') // false
 * ```
 */
export function isFrameName(value: unknown): value is FrameName {
	return isString(value) && Object.hasOwn(FRAME_SLOTS, value)
}

/**
 * Determines whether a value is an override of the general words that {@link scanLexicon} finds
 * nothing in.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LexiconInput}; false otherwise
 *
 * @example
 * ```ts
 * import { isLexiconInput } from '@orkestrel/interpret'
 *
 * isLexiconInput({ rules: { met: 'applies' } }) // true
 * isLexiconInput({ rules: { meet: 'applies' } }) // false
 * ```
 */
export function isLexiconInput(value: unknown): value is LexiconInput {
	return holds(() => scanLexicon(value).length === 0)
}

/**
 * Determines whether a value names a shipped {@link NarratorRegister}.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link NarratorRegister}; false otherwise
 *
 * @example
 * ```ts
 * import { isNarratorRegister } from '@orkestrel/interpret'
 *
 * isNarratorRegister('plain') // true
 * isNarratorRegister('casual') // false
 * ```
 */
export const isNarratorRegister: Guard<NarratorRegister> = literalOf(NARRATOR_REGISTERS)

/**
 * Determines whether a value is a {@link RuleSense} literal (`'requirement'` or `'breach'`).
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link RuleSense}; false otherwise
 */
export const isRuleSense: Guard<RuleSense> = literalOf(RULE_SENSES)

/**
 * Determines whether a value is a {@link ProseLayout} literal (`'sentence'` or `'paragraph'`).
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link ProseLayout}; false otherwise
 */
export const isProseLayout: Guard<ProseLayout> = literalOf(PROSE_LAYOUTS)

/**
 * Determines whether a value is a {@link ProseKey} literal.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link ProseKey}; false otherwise
 */
export const isProseKey: Guard<ProseKey> = literalOf(PROSE_KEYS)

/**
 * Determines whether a value is an {@link AgreementNumber} literal (`'singular'` or `'plural'`).
 *
 * @param value - The value to test
 * @returns True if `value` is an {@link AgreementNumber}; false otherwise
 *
 * @example
 * ```ts
 * import { isAgreementNumber } from '@orkestrel/interpret'
 *
 * isAgreementNumber('plural') // true
 * ```
 */
export const isAgreementNumber: Guard<AgreementNumber> = literalOf(AGREEMENT_NUMBERS)

/**
 * Determines whether a value is an {@link AgreementKey} literal (`'be'` or `'do'`).
 *
 * @param value - The value to test
 * @returns True if `value` is an {@link AgreementKey}; false otherwise
 *
 * @example
 * ```ts
 * import { isAgreementKey } from '@orkestrel/interpret'
 *
 * isAgreementKey('be') // true
 * ```
 */
export const isAgreementKey: Guard<AgreementKey> = literalOf(AGREEMENT_KEYS)

/**
 * Determines whether a value is a {@link CountKey} literal.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link CountKey}; false otherwise
 *
 * @example
 * ```ts
 * import { isCountKey } from '@orkestrel/interpret'
 *
 * isCountKey('result.count') // true
 * ```
 */
export const isCountKey: Guard<CountKey> = literalOf(COUNT_KEYS)

/**
 * Determines whether a value is a {@link ProseRelation} literal (`'support'`, `'contrast'`, or `'addition'`).
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link ProseRelation}; false otherwise
 *
 * @example
 * ```ts
 * import { isProseRelation } from '@orkestrel/interpret'
 *
 * isProseRelation('contrast') // true
 * ```
 */
export const isProseRelation: Guard<ProseRelation> = literalOf(PROSE_RELATIONS)

/**
 * Determines whether a value is a well-formed {@link ProseOptions} record.
 *
 * @param value - The value to test
 * @returns True if `value` conforms to {@link ProseOptions}; false otherwise
 */
export const isProseOptions: Guard<ProseOptions> = recordOf(
	{
		detail: literalOf(['line', 'reasons', 'full']),
		layout: isProseLayout,
		aggregated: isBoolean,
		shortened: isBoolean,
	},
	['detail', 'layout', 'aggregated', 'shortened'],
)

/**
 * Determines whether a value is a frame-variant table that {@link scanVariants} finds nothing in.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link FramePool}; false otherwise
 *
 * @example
 * ```ts
 * import { isFramePool } from '@orkestrel/interpret'
 *
 * isFramePool({ 'fact.equal': ['{{label}} is {{actual}}'] }) // true
 * isFramePool({ 'fact.equal': [] }) // false
 * ```
 */
export function isFramePool(value: unknown): value is FramePool {
	return holds(() => scanVariants(value).length === 0)
}

/**
 * Determines whether a value is a glossary that {@link scanGlossary} finds nothing in.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link Glossary}; false otherwise
 *
 * @example
 * ```ts
 * import { isGlossary } from '@orkestrel/interpret'
 *
 * isGlossary({ labels: { cost: 'Cost' } }) // true
 * isGlossary({ labels: { cost: '' } }) // false
 * ```
 */
export function isGlossary(value: unknown): value is Glossary {
	return holds(() => scanGlossary(value).length === 0)
}

// An account is this package's result, so its guards are open. A line's evidence is arbitrary data,
// so a check's `value` and a result's `actual` go unread, and either may be absent in JSON.

/**
 * Determines whether a value is an open {@link GlossaryGap} record.
 *
 * @param value - The value to test
 * @returns True if the published gap members conform; false otherwise
 *
 * @example
 * ```ts
 * import { isGlossaryGap } from '@orkestrel/interpret'
 *
 * isGlossaryGap({ word: 'label', field: 'cost' }) // true
 * isGlossaryGap({ word: 'plural', field: 'cost' }) // false
 * ```
 */
export const isGlossaryGap: Guard<GlossaryGap> = objectOf(
	{
		word: literalOf(GAP_WORDS),
		field: isFieldPath,
		unit: isString,
		part: literalOf(GAP_PARTS),
		id: isString,
	},
	['field', 'unit', 'part', 'id'],
)

/**
 * Determines whether a value is an open check record, in memory or in its JSON projection.
 *
 * @remarks
 * `operator` is any string, because a run that refuses an unknown one carries it as authored.
 * `value` is not checked, because its published type is `unknown`, and an absent one passes, because
 * a value with no JSON form is omitted from JSON.
 *
 * @param value - The value to test
 * @returns True if the field and the operator conform; false otherwise
 *
 * @example
 * ```ts
 * import { isAccountCheck } from '@orkestrel/interpret'
 *
 * isAccountCheck({ field: 'age', operator: 'from', value: 18 }) // true
 * isAccountCheck({ field: 'age' }) // false
 * ```
 */
export const isAccountCheck: Guard<Check> = whereOf(
	objectOf({
		field: isFieldPath,
		operator: isString,
	}),
	(_candidate): _candidate is Check => true,
)

/**
 * Determines whether a value is an open check result, in memory or in its JSON projection.
 *
 * @remarks
 * Unlike the `isCheckResult` guard of `@orkestrel/reason`, it admits an absent `actual`, because a
 * value with no JSON form is omitted from JSON.
 *
 * @param value - The value to test
 * @returns True if the check and the state conform; false otherwise
 *
 * @example
 * ```ts
 * import { isAccountResult } from '@orkestrel/interpret'
 *
 * isAccountResult({ check: { field: 'age', operator: 'from', value: 18 }, state: 'unread' }) // true
 * isAccountResult({ check: { field: 'age', operator: 'from', value: 18 } }) // false
 * ```
 */
export const isAccountResult: Guard<CheckResult> = whereOf(
	objectOf({
		check: isAccountCheck,
		state: isCheckState,
	}),
	(_candidate): _candidate is CheckResult => true,
)

/**
 * Determines whether a value is a {@link FamilyTaskFailure}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyTaskFailure } from '@orkestrel/interpret'
 *
 * isFamilyTaskFailure({ origin: 'handler', message: 'upload refused' }) // true
 * isFamilyTaskFailure({ origin: 'handler' }) // false
 * ```
 */
export const isFamilyTaskFailure: Guard<FamilyTaskFailure> = objectOf({
	origin: isString,
	message: isString,
})

/**
 * Determines whether a value is a {@link FamilyWorkflowFault}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyWorkflowFault } from '@orkestrel/interpret'
 *
 * isFamilyWorkflowFault({ checkpoint: 'attempt', message: 'disk full', task: 'compile', attempt: 1 }) // true
 * isFamilyWorkflowFault({ checkpoint: 'final' }) // false
 * ```
 */
export const isFamilyWorkflowFault: Guard<FamilyWorkflowFault> = objectOf(
	{ checkpoint: isString, message: isString, task: isString, attempt: isNumber },
	['task', 'attempt'],
)

/**
 * Determines whether a value is an open {@link AccountSource} record.
 *
 * @param value - The value to test
 * @returns True if every checked source member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isAccountSource } from '@orkestrel/interpret'
 *
 * isAccountSource({ rule: 'adult', check: { field: 'age', operator: 'from', value: 18 } }) // true
 * isAccountSource({ rule: 18 }) // false
 * ```
 */
export const isAccountSource: Guard<AccountSource> = objectOf(
	{
		rule: isString,
		group: isString,
		factor: isString,
		equation: isString,
		deduction: isString,
		fact: isString,
		finding: isString,
		scope: isString,
		line: isString,
		pass: isString,
		phase: isString,
		task: isString,
		check: isAccountCheck,
		result: isAccountResult,
		fault: isAuditFault,
		refusal: isReasonRefusal,
		status: isString,
		attempts: isNumber,
		failure: isFamilyTaskFailure,
		durability: isFamilyWorkflowFault,
	},
	[
		'rule',
		'group',
		'factor',
		'equation',
		'deduction',
		'fact',
		'finding',
		'scope',
		'line',
		'pass',
		'phase',
		'task',
		'check',
		'result',
		'fault',
		'refusal',
		'status',
		'attempts',
		'failure',
		'durability',
	],
)

/**
 * Determines whether a value is an open {@link AccountLine} record, and every line under it is too.
 *
 * @remarks
 * A line nested deeper than `GUARD_DEPTH_LIMIT` levels, and so a line under itself, is refused.
 *
 * @param value - The value to test
 * @returns True if every line's published members conform; false otherwise
 *
 * @example
 * ```ts
 * import { buildAccountLine, isAccountLine } from '@orkestrel/interpret'
 *
 * isAccountLine(buildAccountLine({ role: 'step', text: 'Loan holds' })) // true
 * isAccountLine({ role: 'step', text: 'Loan holds' }) // false
 * ```
 */
export function isAccountLine(value: unknown): value is AccountLine {
	return holds(() => matchesAccountLines([value]))
}

/**
 * Determines whether a value is an open {@link Account} record, in memory or in its JSON projection.
 *
 * @param value - The value to test
 * @returns True if the published account members conform and every line is an {@link AccountLine};
 * false otherwise
 *
 * @example
 * ```ts
 * import { buildAccountLine, isAccount } from '@orkestrel/interpret'
 *
 * const line = buildAccountLine({ role: 'verdict', text: 'Loan holds' })
 * isAccount({ id: 'loan', name: 'Loan', success: true, lines: [line] }) // true
 * isAccount({ id: 'loan', name: 'Loan' }) // false
 * ```
 */
export const isAccount: Guard<Account> = whereOf(
	objectOf({ id: isString, name: isString, success: isBoolean, lines: arrayOf(isObject) }, [
		'success',
	]),
	(account): account is Account => matchesAccountLines([account].flatMap((read) => read.lines)),
)

/**
 * Determines whether a value is a finite number, boolean, or non-blank string scalar for read-back.
 *
 * @param value - The value to test
 * @returns True if `value` is a finite number, boolean, or non-blank string; false otherwise
 *
 * @example
 * ```ts
 * import { isReadbackScalar } from '@orkestrel/interpret'
 *
 * isReadbackScalar(42) // true
 * isReadbackScalar('  ') // false
 * isReadbackScalar(Number.NaN) // false
 * ```
 */
export function isReadbackScalar(value: unknown): value is number | string | boolean {
	return isFiniteNumber(value) || isBoolean(value) || (isString(value) && value.trim() !== '')
}

/**
 * Determines whether a value is an exact {@link ReadbackResult} record.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed read-back result; false otherwise
 *
 * @example
 * ```ts
 * import { isReadbackResult } from '@orkestrel/interpret'
 *
 * isReadbackResult({
 * 	passed: true,
 * 	polarity: 'matched',
 * 	values: { missing: [], swaps: [], unexpected: [] },
 * 	labels: [],
 * 	comparisons: [],
 * }) // true
 * isReadbackResult({ passed: true }) // false
 * ```
 */
export const isReadbackResult: Guard<ReadbackResult> = recordOf({
	passed: isBoolean,
	polarity: literalOf(READBACK_POLARITIES),
	values: recordOf({
		missing: arrayOf(isFieldPath),
		swaps: arrayOf(
			recordOf(
				{
					field: isFieldPath,
					expected: unionOf(isFiniteNumber, isString, isBoolean),
					actual: unionOf(isFiniteNumber, isString, isBoolean),
					peer: isFieldPath,
				},
				['peer'],
			),
		),
		unexpected: arrayOf(isFiniteNumber),
	}),
	labels: arrayOf(isFieldPath),
	comparisons: arrayOf(isFieldPath),
})

/**
 * Determines whether a value is a {@link ReadbackBracket} literal.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link ReadbackBracket}; false otherwise
 *
 * @example
 * ```ts
 * import { isReadbackBracket } from '@orkestrel/interpret'
 *
 * isReadbackBracket('aside') // true
 * isReadbackBracket('paragraph') // false
 * ```
 */
export const isReadbackBracket: Guard<ReadbackBracket> = literalOf(READBACK_BRACKETS)

/**
 * Determines whether a value is a {@link ReadbackRole} literal.
 *
 * @param value - The value to test
 * @returns True if `value` is a {@link ReadbackRole}; false otherwise
 *
 * @example
 * ```ts
 * import { isReadbackRole } from '@orkestrel/interpret'
 *
 * isReadbackRole('premise') // true
 * isReadbackRole('other') // false
 * ```
 */
export const isReadbackRole: Guard<ReadbackRole> = literalOf(READBACK_ROLES)

/**
 * Determines whether a value is a depth-bounded {@link ReadbackScope} tree.
 *
 * @param value - The value to test
 * @returns True if `value` and its nested scopes conform to {@link ReadbackScope}; false otherwise
 *
 * @example
 * ```ts
 * import { isReadbackScope } from '@orkestrel/interpret'
 *
 * isReadbackScope({ start: 0, end: 10, bracket: 'sentence', scopes: [] }) // true
 * isReadbackScope({ start: 5, end: 2, bracket: 'sentence', scopes: [] }) // false
 * ```
 */
export function isReadbackScope(value: unknown): value is ReadbackScope {
	return holds(() => {
		const nodeGuard = whereOf(
			recordOf(
				{
					start: isNonNegativeInteger,
					end: isNonNegativeInteger,
					bracket: isReadbackBracket,
					role: isReadbackRole,
					scopes: arrayOf(isObject),
				},
				['role'],
			),
			(candidate): candidate is ReadbackScope => candidate.start <= candidate.end,
		)
		const levels: unknown[][] = [[value]]
		for (let depth = 1; depth <= GUARD_DEPTH_LIMIT; depth += 1) {
			const level = levels[depth - 1]
			if (level === undefined || level.length === 0) return true
			const next: unknown[] = []
			const seen = new Set<unknown>()
			for (let index = 0; index < level.length; index += 1) {
				const node = level[index]
				if (seen.has(node)) continue
				seen.add(node)
				if (!nodeGuard(node)) return false
				const children: unknown = Reflect.get(node, 'scopes')
				if (!Array.isArray(children)) return false
				for (let childIndex = 0; childIndex < children.length; childIndex += 1) {
					next.push(children[childIndex])
				}
			}
			if (next.length === 0) return true
			levels.push(next)
		}
		return false
	})
}

/**
 * Determines whether a value is an exact {@link TextEdit} span-mapping record.
 *
 * @param value - The value to test
 * @returns True if `value` carries ordered raw and normalized spans; false otherwise
 *
 * @example
 * ```ts
 * import { isTextEdit } from '@orkestrel/interpret'
 *
 * isTextEdit({ raw: { start: 0, end: 5 }, normalized: { start: 0, end: 6 } }) // true
 * isTextEdit({ raw: { start: 5, end: 0 }, normalized: { start: 0, end: 1 } }) // false
 * ```
 */
export const isTextEdit: Guard<TextEdit> = recordOf({
	raw: isTextSpan,
	normalized: isTextSpan,
})

/**
 * Determines whether a value is an exact {@link AccountClaim} proposition record.
 *
 * @param value - The value to test
 * @returns True if `value` conforms to {@link AccountClaim}; false otherwise
 *
 * @example
 * ```ts
 * import { isAccountClaim } from '@orkestrel/interpret'
 *
 * isAccountClaim({ field: 'age', comparison: 'from', actual: 25, expected: 18, state: 'met', decisive: true }) // true
 * isAccountClaim({ decisive: 'yes' }) // false
 * ```
 */
export const isAccountClaim: Guard<AccountClaim> = recordOf(
	{
		field: isFieldPath,
		rule: isString,
		comparison: isComparison,
		actual: (_candidate): _candidate is unknown => true,
		expected: (_candidate): _candidate is unknown => true,
		state: isCheckState,
		decisive: isBoolean,
	},
	['field', 'rule', 'comparison', 'actual', 'expected', 'state'],
)

/**
 * Determines whether a value implements {@link NarratorInterface}.
 *
 * @param value - The value to test
 * @returns True if `value` exposes every narrator method; false otherwise
 *
 * @example
 * ```ts
 * import { createNarrator, isNarrator } from '@orkestrel/interpret'
 *
 * isNarrator(createNarrator()) // true
 * isNarrator({}) // false
 * ```
 */
export function isNarrator(value: unknown): value is NarratorInterface {
	const checked = attempt(
		() =>
			!isArray(value) &&
			(isObject(value) || isFunction(value)) &&
			isFunction(Reflect.get(value, 'label')) &&
			isFunction(Reflect.get(value, 'short')) &&
			isFunction(Reflect.get(value, 'value')) &&
			isFunction(Reflect.get(value, 'choice')) &&
			isFunction(Reflect.get(value, 'line')) &&
			isFunction(Reflect.get(value, 'phrase')) &&
			isFunction(Reflect.get(value, 'describe')) &&
			isFunction(Reflect.get(value, 'narrate')) &&
			isFunction(Reflect.get(value, 'explain')) &&
			isFunction(Reflect.get(value, 'audit')) &&
			isFunction(Reflect.get(value, 'verify')),
	)
	return isSuccess(checked) && checked.value
}

/**
 * Determines whether a value is an exact {@link EntityInput} record, whose value is JSON.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed entity input; false otherwise
 *
 * @example
 * ```ts
 * import { isEntityInput } from '@orkestrel/interpret'
 *
 * isEntityInput({ name: 'age', value: 25 }) // true
 * isEntityInput({ name: 'age', value: 25, provenance: { category: 'extracted' } }) // false
 * ```
 */
export const isEntityInput: Guard<EntityInput> = recordOf({ name: isString, value: isJSONValue })

/**
 * Determines whether a value is an exact {@link Amendment} input record.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed amendment; false otherwise
 *
 * @example
 * ```ts
 * import { isAmendment } from '@orkestrel/interpret'
 *
 * isAmendment({ entities: [{ name: 'age', value: 25 }], removed: ['term'] }) // true
 * isAmendment({ remove: ['term'] }) // false
 * ```
 */
export const isAmendment: Guard<Amendment> = recordOf(
	{ entities: arrayOf(isEntityInput), removed: arrayOf(isString) },
	['entities', 'removed'],
)

// The family guards check the members an account reads and admit every other member. A pass, a
// rate, and an authority are definitions of `@orkestrel/reason`, so its guards admit them.

/**
 * Determines whether a value is a {@link FamilySlot}, whatever other members it holds.
 *
 * @remarks
 * `actual` is not checked, because its published type is `unknown`, and an absent one passes.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilySlot } from '@orkestrel/interpret'
 *
 * isFamilySlot({ field: ['outcome', 'total'], actual: 250 }) // true
 * isFamilySlot({ actual: 250 }) // false
 * ```
 */
export const isFamilySlot: Guard<FamilySlot> = objectOf({ field: isFieldPath })

/**
 * Determines whether a value is a {@link FamilyFinding}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyFinding } from '@orkestrel/interpret'
 *
 * isFamilyFinding({ id: 'noisy', effect: 'condition', state: 'met', checks: [] }) // true
 * isFamilyFinding({ id: 'noisy', effect: 'condition', state: 'met' }) // false
 * ```
 */
export const isFamilyFinding: Guard<FamilyFinding> = objectOf(
	{
		id: isString,
		effect: isString,
		state: isCheckState,
		pass: isString,
		rule: isString,
		scope: isString,
		message: arrayOf(unionOf(isString, isFamilySlot)),
		checks: arrayOf(isAccountResult),
	},
	['pass', 'rule', 'scope', 'message'],
)

/**
 * Determines whether a value is a {@link FamilyRuling}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyRuling } from '@orkestrel/interpret'
 *
 * isFamilyRuling({ id: 'noisy', pass: 'gates', rule: 'noisy', effect: 'condition' }) // true
 * isFamilyRuling({ id: 'noisy', pass: 'gates', rule: 'noisy' }) // false
 * ```
 */
export const isFamilyRuling: Guard<FamilyRuling> = objectOf(
	{
		id: isString,
		pass: isString,
		rule: isString,
		effect: isString,
		scope: isString,
		message: isString,
	},
	['scope', 'message'],
)

/**
 * Determines whether a value is a {@link FamilyQualification}, whatever other members it holds.
 *
 * @remarks
 * Each pass is checked with `isDefinition`, which admits no
 * undeclared member.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyQualification } from '@orkestrel/interpret'
 *
 * isFamilyQualification({ id: 'q', name: 'Booking', passes: [], metadata: {} }) // true
 * isFamilyQualification({ id: 'q', name: 'Booking' }) // false
 * ```
 */
export const isFamilyQualification: Guard<FamilyQualification> = objectOf(
	{
		id: isString,
		name: isString,
		description: isString,
		passes: arrayOf(isDefinition),
		rulings: arrayOf(isFamilyRuling),
	},
	['description', 'rulings'],
)

/**
 * Determines whether a value is a {@link FamilyDerivation}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyDerivation } from '@orkestrel/interpret'
 *
 * isFamilyDerivation({ id: 'load', value: 4, success: true, refusals: [], faults: [] }) // true
 * isFamilyDerivation({ id: 'load', success: true }) // false
 * ```
 */
export const isFamilyDerivation: Guard<FamilyDerivation> = objectOf({
	id: isString,
	value: nullableOf(isNumber),
	success: isBoolean,
	refusals: arrayOf(isReasonRefusal),
	faults: arrayOf(isAuditFault),
})

/**
 * Determines whether a value is a {@link FamilyQualificationResult}, whatever other members it
 * holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyQualificationResult } from '@orkestrel/interpret'
 *
 * isFamilyQualificationResult({
 * 	id: 'q',
 * 	name: 'Booking',
 * 	eligibility: 'eligible',
 * 	scopes: {},
 * 	findings: [],
 * 	derivations: [],
 * 	success: true,
 * 	refusals: [],
 * 	faults: [],
 * }) // true
 * isFamilyQualificationResult({ id: 'q' }) // false
 * ```
 */
export const isFamilyQualificationResult: Guard<FamilyQualificationResult> = objectOf({
	id: isString,
	name: isString,
	eligibility: isString,
	scopes: whereOf(objectOf({}), (scopes): scopes is Readonly<Record<string, string>> =>
		Object.getOwnPropertyNames(scopes).every((scope) => isString(Reflect.get(scopes, scope))),
	),
	findings: arrayOf(isFamilyFinding),
	derivations: arrayOf(isFamilyDerivation),
	success: isBoolean,
	refusals: arrayOf(isReasonRefusal),
	faults: arrayOf(isAuditFault),
})

/**
 * Determines whether a value is a {@link FamilyLine}, whatever other members it holds.
 *
 * @remarks
 * The rate is checked with `isQuantitativeDefinition`, which admits no undeclared member.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { createQuantitativeDefinition } from '@orkestrel/reason'
 * import { isFamilyLine } from '@orkestrel/interpret'
 *
 * isFamilyLine({ id: 'rent', name: 'Rent', rate: createQuantitativeDefinition('r', 'R', []) }) // true
 * isFamilyLine({ id: 'rent', name: 'Rent' }) // false
 * ```
 */
export const isFamilyLine: Guard<FamilyLine> = objectOf(
	{ id: isString, name: isString, description: isString, rate: isQuantitativeDefinition },
	['description'],
)

/**
 * Determines whether a value is a {@link FamilyRating}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyRating } from '@orkestrel/interpret'
 *
 * isFamilyRating({ id: 'r', name: 'Prices', lines: [], metadata: null }) // true
 * isFamilyRating({ id: 'r', name: 'Prices' }) // false
 * ```
 */
export const isFamilyRating: Guard<FamilyRating> = objectOf(
	{ id: isString, name: isString, description: isString, lines: arrayOf(isFamilyLine) },
	['description'],
)

/**
 * Determines whether a value is a {@link FamilyWorksheetFactor}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyWorksheetFactor } from '@orkestrel/interpret'
 *
 * isFamilyWorksheetFactor({ id: 'room', applied: true, value: 80, fallback: false, checks: [] }) // true
 * isFamilyWorksheetFactor({ id: 'room', applied: true }) // false
 * ```
 */
export const isFamilyWorksheetFactor: Guard<FamilyWorksheetFactor> = objectOf(
	{
		id: isString,
		applied: isBoolean,
		value: nullableOf(isNumber),
		raw: nullableOf(isNumber),
		fallback: isBoolean,
		checks: arrayOf(isAccountResult),
	},
	['value', 'raw'],
)

/**
 * Determines whether a value is a {@link FamilyWorksheetGroup}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyWorksheetGroup } from '@orkestrel/interpret'
 *
 * isFamilyWorksheetGroup({ id: 'hire', applied: true, value: 80, factors: [] }) // true
 * isFamilyWorksheetGroup({ id: 'hire', applied: true, value: 80 }) // false
 * ```
 */
export const isFamilyWorksheetGroup: Guard<FamilyWorksheetGroup> = objectOf(
	{
		id: isString,
		applied: isBoolean,
		value: nullableOf(isNumber),
		factors: arrayOf(isFamilyWorksheetFactor),
	},
	['value'],
)

/**
 * Determines whether a value is a {@link FamilyWorksheet}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyWorksheet } from '@orkestrel/interpret'
 *
 * isFamilyWorksheet({ value: 80, groups: [], success: true, refusals: [], faults: [] }) // true
 * isFamilyWorksheet({ value: 80, groups: [], success: true }) // false
 * ```
 */
export const isFamilyWorksheet: Guard<FamilyWorksheet> = objectOf({
	value: nullableOf(isNumber),
	groups: arrayOf(isFamilyWorksheetGroup),
	success: isBoolean,
	refusals: arrayOf(isReasonRefusal),
	faults: arrayOf(isAuditFault),
})

/**
 * Determines whether a value is a {@link FamilyLineResult}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyLineResult } from '@orkestrel/interpret'
 *
 * const worksheet = { value: 80, groups: [], success: true, refusals: [], faults: [] }
 * isFamilyLineResult({ id: 'rent', name: 'Rent', amount: 80, worksheet }) // true
 * isFamilyLineResult({ id: 'rent', name: 'Rent', amount: '80', worksheet }) // false
 * ```
 */
export const isFamilyLineResult: Guard<FamilyLineResult> = objectOf(
	{ id: isString, name: isString, amount: nullableOf(isNumber), worksheet: isFamilyWorksheet },
	['amount'],
)

/**
 * Determines whether a value is a {@link FamilyRatingResult}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyRatingResult } from '@orkestrel/interpret'
 *
 * isFamilyRatingResult({ lines: [], success: true, refusals: [], faults: [] }) // true
 * isFamilyRatingResult({ lines: [], success: true }) // false
 * ```
 */
export const isFamilyRatingResult: Guard<FamilyRatingResult> = objectOf(
	{
		lines: arrayOf(isFamilyLineResult),
		total: nullableOf(isNumber),
		success: isBoolean,
		refusals: arrayOf(isReasonRefusal),
		faults: arrayOf(isAuditFault),
	},
	['total'],
)

/**
 * Determines whether a value is a {@link FamilyNotice}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyNotice } from '@orkestrel/interpret'
 *
 * isFamilyNotice({ id: 'close', message: 'The workshop closes at 18:00.' }) // true
 * isFamilyNotice({ id: 'close' }) // false
 * ```
 */
export const isFamilyNotice: Guard<FamilyNotice> = objectOf(
	{ id: isString, message: isString, scope: isString },
	['scope'],
)

/**
 * Determines whether a value is a {@link FamilyProgram}, whatever other members it holds.
 *
 * @remarks
 * The authority is checked with `isLogicalDefinition`, which admits no undeclared member.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyProgram } from '@orkestrel/interpret'
 *
 * const qualification = { id: 'q', name: 'Booking', passes: [] }
 * isFamilyProgram({ id: 'p', name: 'Program', qualification }) // true
 * isFamilyProgram({ id: 'p', name: 'Program' }) // false
 * ```
 */
export const isFamilyProgram: Guard<FamilyProgram> = objectOf(
	{
		id: isString,
		name: isString,
		description: isString,
		qualification: isFamilyQualification,
		rating: isFamilyRating,
		notices: arrayOf(isFamilyNotice),
		authority: isLogicalDefinition,
	},
	['description', 'rating', 'notices', 'authority'],
)

/**
 * Determines whether a value is a {@link FamilyProgramResult}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyProgramResult } from '@orkestrel/interpret'
 *
 * isFamilyProgramResult({
 * 	id: 'p',
 * 	name: 'Program',
 * 	eligibility: 'eligible',
 * 	status: 'eligible',
 * 	qualification: {
 * 		id: 'q',
 * 		name: 'Booking',
 * 		eligibility: 'eligible',
 * 		scopes: {},
 * 		findings: [],
 * 		derivations: [],
 * 		success: true,
 * 		refusals: [],
 * 		faults: [],
 * 	},
 * 	determinations: [],
 * 	success: true,
 * 	refusals: [],
 * 	faults: [],
 * }) // true
 * isFamilyProgramResult({ id: 'p' }) // false
 * ```
 */
export const isFamilyProgramResult: Guard<FamilyProgramResult> = objectOf(
	{
		id: isString,
		name: isString,
		eligibility: isString,
		status: isString,
		disposition: isString,
		qualification: isFamilyQualificationResult,
		rating: isFamilyRatingResult,
		determinations: arrayOf(isFamilyFinding),
		success: isBoolean,
		refusals: arrayOf(isReasonRefusal),
		faults: arrayOf(isAuditFault),
	},
	['disposition', 'rating'],
)

/**
 * Determines whether a value is a {@link FamilyTask}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyTask } from '@orkestrel/interpret'
 *
 * isFamilyTask({ id: 'compile', name: 'Compile', behavior: 'compile', retries: 1 }) // true
 * isFamilyTask({ id: 'compile', name: 'Compile', retries: '1' }) // false
 * ```
 */
export const isFamilyTask: Guard<FamilyTask> = objectOf(
	{
		id: isString,
		name: isString,
		description: isString,
		behavior: isString,
		retries: isNumber,
		timeout: isNumber,
	},
	['description', 'behavior', 'retries', 'timeout'],
)

/**
 * Determines whether a value is a {@link FamilyPhase}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyPhase } from '@orkestrel/interpret'
 *
 * isFamilyPhase({ id: 'build', name: 'Build', tasks: [], concurrency: 2 }) // true
 * isFamilyPhase({ id: 'build', name: 'Build' }) // false
 * ```
 */
export const isFamilyPhase: Guard<FamilyPhase> = objectOf(
	{
		id: isString,
		name: isString,
		description: isString,
		tasks: arrayOf(isFamilyTask),
		concurrency: isNumber,
		bail: isBoolean,
	},
	['description', 'concurrency', 'bail'],
)

/**
 * Determines whether a value is a {@link FamilyWorkflow}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyWorkflow } from '@orkestrel/interpret'
 *
 * isFamilyWorkflow({ id: 'release', name: 'Release', phases: [], bail: true }) // true
 * isFamilyWorkflow({ id: 'release', name: 'Release' }) // false
 * ```
 */
export const isFamilyWorkflow: Guard<FamilyWorkflow> = objectOf(
	{
		id: isString,
		name: isString,
		description: isString,
		phases: arrayOf(isFamilyPhase),
		bail: isBoolean,
	},
	['description', 'bail'],
)

/**
 * Determines whether a value is a {@link FamilyTaskResult}, whatever other members it holds.
 *
 * @remarks
 * A success's `value` member is never read, so it is not checked.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyTaskResult } from '@orkestrel/interpret'
 *
 * isFamilyTaskResult({ result: { success: false, error: { origin: 'timeout', message: 'late' } } }) // true
 * isFamilyTaskResult({ result: { success: false } }) // false
 * ```
 */
export const isFamilyTaskResult: Guard<FamilyTaskResult> = objectOf(
	{
		result: unionOf(
			whereOf(objectOf({ success: isTrue }), (_candidate): _candidate is Success<unknown> => true),
			objectOf({ success: isFalse, error: isFamilyTaskFailure }),
		),
	},
	['result'],
)

/**
 * Determines whether a value is a {@link FamilyTaskSnapshot}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyTaskSnapshot } from '@orkestrel/interpret'
 *
 * isFamilyTaskSnapshot({ id: 'compile', name: 'Compile', status: 'pending', attempts: 0 }) // true
 * isFamilyTaskSnapshot({ id: 'compile', name: 'Compile', status: 'pending' }) // false
 * ```
 */
export const isFamilyTaskSnapshot: Guard<FamilyTaskSnapshot> = objectOf(
	{
		id: isString,
		name: isString,
		status: isString,
		attempts: isNumber,
		retries: isNumber,
		result: isFamilyTaskResult,
	},
	['retries', 'result'],
)

/**
 * Determines whether a value is a {@link FamilyPhaseSnapshot}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyPhaseSnapshot } from '@orkestrel/interpret'
 *
 * isFamilyPhaseSnapshot({ id: 'build', name: 'Build', status: 'skipped', override: 'skipped', bail: false, tasks: [] }) // true
 * isFamilyPhaseSnapshot({ id: 'build', name: 'Build', status: 'skipped', tasks: [] }) // false
 * ```
 */
export const isFamilyPhaseSnapshot: Guard<FamilyPhaseSnapshot> = objectOf(
	{
		id: isString,
		name: isString,
		status: isString,
		override: isString,
		bail: isBoolean,
		tasks: arrayOf(isFamilyTaskSnapshot),
	},
	['override'],
)

/**
 * Determines whether a value is a {@link FamilyWorkflowSnapshot}, whatever other members it holds.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyWorkflowSnapshot } from '@orkestrel/interpret'
 *
 * isFamilyWorkflowSnapshot({ override: 'stopped', phases: [] }) // true
 * isFamilyWorkflowSnapshot({ override: 'stopped' }) // false
 * ```
 */
export const isFamilyWorkflowSnapshot: Guard<FamilyWorkflowSnapshot> = objectOf(
	{ override: isString, phases: arrayOf(isFamilyPhaseSnapshot) },
	['override'],
)

/**
 * Determines whether a value is a {@link FamilyWorkflowResult}, whatever other members it holds.
 *
 * @remarks
 * The `workflow.snapshot` member is checked to be a function and is never called.
 *
 * @param value - The value to test
 * @returns True if every member an account reads conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isFamilyWorkflowResult } from '@orkestrel/interpret'
 *
 * const workflow = { snapshot: () => ({ phases: [] }) }
 * isFamilyWorkflowResult({ workflow, status: 'completed', durable: true }) // true
 * isFamilyWorkflowResult({ workflow: {}, status: 'completed' }) // false
 * ```
 */
export const isFamilyWorkflowResult: Guard<FamilyWorkflowResult> = objectOf(
	{
		workflow: whereOf(
			objectOf({ snapshot: isFunction }),
			(_candidate): _candidate is FamilyWorkflowResult['workflow'] => true,
		),
		status: isString,
		durable: isBoolean,
		fault: isFamilyWorkflowFault,
	},
	['durable', 'fault'],
)

/**
 * Determines whether a value is an exact {@link RecordSnapshot} record, optionally validating each element with `guard`.
 *
 * @param value - The value to test
 * @param guard - Optional element guard applied to every entry in `records`
 * @returns True if `value` is a well-formed record snapshot; false otherwise
 *
 * @example
 * ```ts
 * import { isRecordSnapshot } from '@orkestrel/interpret'
 *
 * isRecordSnapshot({ entity: 'Recipe', records: [] }) // true
 * isRecordSnapshot({}) // false
 * ```
 */
export function isRecordSnapshot<TRecord extends RecordStamp = RecordStamp>(
	value: unknown,
	guard?: Guard<TRecord>,
): value is RecordSnapshot<TRecord> {
	const stampGuard: Guard<RecordStamp> = objectOf({
		id: isNonEmptyString,
		version: (entry): entry is number => isNonNegativeInteger(entry) && entry >= 1,
		hash: isString,
	})
	const entryGuard = guard === undefined ? stampGuard : whereOf(stampGuard, guard)
	return recordOf({
		entity: isNonEmptyString,
		records: arrayOf(entryGuard),
	})(value)
}

/**
 * Determines whether a value is an exact {@link InterpretLedgerSnapshot} record.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed ledger snapshot; false otherwise
 *
 * @example
 * ```ts
 * import { createInterpretLedger, isInterpretLedgerSnapshot } from '@orkestrel/interpret'
 *
 * isInterpretLedgerSnapshot(createInterpretLedger().snapshot()) // true
 * isInterpretLedgerSnapshot({}) // false
 * ```
 */
export const isInterpretLedgerSnapshot: Guard<InterpretLedgerSnapshot> = recordOf({
	sequence: isNonNegativeInteger,
	entries: arrayOf(
		recordOf(
			{
				sequence: isNonNegativeInteger,
				key: isNonEmptyString,
				field: isString,
				entity: isEntity,
				contested: arrayOf(isString),
			},
			['field', 'entity', 'contested'],
		),
	),
})

/**
 * Determines whether a value is an exact {@link InterpretContextSnapshot} record.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed interpretation context snapshot; false otherwise
 *
 * @example
 * ```ts
 * import { createInterpretContext, isInterpretContextSnapshot } from '@orkestrel/interpret'
 *
 * isInterpretContextSnapshot(createInterpretContext().snapshot()) // true
 * isInterpretContextSnapshot({}) // false
 * ```
 */
export const isInterpretContextSnapshot: Guard<InterpretContextSnapshot> = recordOf(
	{
		session: isString,
		history: isNonNegativeInteger,
		previous: arrayOf(isInterpretation),
		subjects: recordOf({
			entity: literalOf('Subject'),
			records: arrayOf(
				recordOf({
					id: isNonEmptyString,
					subject: isRecord,
					version: (entry): entry is number => isNonNegativeInteger(entry) && entry >= 1,
					hash: isString,
				}),
			),
		}),
		definitions: recordOf({
			entity: literalOf('Definition'),
			records: arrayOf(
				recordOf({
					id: isNonEmptyString,
					definition: isDefinition,
					version: (entry): entry is number => isNonNegativeInteger(entry) && entry >= 1,
					hash: isString,
				}),
			),
		}),
		ledger: isInterpretLedgerSnapshot,
	},
	['session'],
)
