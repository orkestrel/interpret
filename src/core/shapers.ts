import type { ContractShape } from '@orkestrel/contract'
import {
	arrayShape,
	auditFaultShape,
	booleanShape,
	jsonShape,
	literalShape,
	numberShape,
	objectShape,
	optionalShape,
	recordShape,
	shapeShape,
	stringShape,
	unionShape,
} from '@orkestrel/contract'
import {
	CHECK_STATES,
	checkResultShape,
	createDefinitionShape,
	createSymbolicExpressionShape,
	fieldPathShape,
	reasonRefusalShape,
} from '@orkestrel/reason'
import {
	ACCOUNT_ROLES,
	ACCOUNT_SHAPE_DEPTH,
	DECLARATION_FORMS,
	FIELD_STATUSES,
	GAP_PARTS,
	GAP_WORDS,
	INTERPRET_ERROR_CODES,
	INTERPRET_STAGES,
	NUMBER_FOREIGN_KINDS,
	NUMBER_UNREADABLE_REASONS,
	NUMBER_REFUSAL_REASONS,
	NUMBER_REFUSAL_LIMIT,
	PROVENANCE_CATEGORIES,
	QUANTITY_DIMENSIONS,
	QUANTITY_UNITS,
	READBACK_POLARITIES,
} from './constants.js'

// A recipe, an interpretation, an amendment, and an account as shapes, so they reach an LLM, a tool,
// and MCP as JSON Schema. An interpretation and an account are shaped in their JSON projections,
// where a non-finite number is `null`.

/** Describes an ordered non-negative integer {@link TextSpan}. */
export const textSpanShape: ContractShape = objectShape({
	start: numberShape({ min: 0, integer: true }),
	end: numberShape({ min: 0, integer: true }),
})

/** Describes a structured {@link QuantityBound}. */
export const quantityBoundShape: ContractShape = unionShape(
	objectShape({ relation: literalShape(['above', 'from']), minimum: numberShape() }),
	objectShape({ relation: literalShape(['below', 'to']), maximum: numberShape() }),
	objectShape({
		relation: literalShape(['between']),
		minimum: numberShape(),
		maximum: numberShape(),
	}),
)

/** Describes an {@link EntityMeasure}. */
export const entityMeasureShape: ContractShape = unionShape(
	...QUANTITY_DIMENSIONS.map((dimension) => {
		const units = Object.values(QUANTITY_UNITS)
			.filter((entry) => entry.dimension === dimension)
			.map((entry) => entry.unit)
		return dimension === 'count'
			? objectShape({
					dimension: literalShape([dimension]),
					unit: literalShape(units),
					parts: optionalShape(arrayShape(stringShape({ min: 1 }), { min: 1 })),
				})
			: objectShape({
					dimension: literalShape([dimension]),
					unit: literalShape(units),
				})
	}),
)

/** Describes an {@link EntityValue}. */
export const entityValueShape: ContractShape = objectShape({
	value: unionShape(stringShape(), numberShape(), booleanShape()),
	aliases: arrayShape(stringShape({ min: 1 }), { min: 1 }),
})

/** Describes a {@link FieldStanding}. */
export const fieldStandingShape: ContractShape = objectShape({
	field: fieldPathShape,
	status: literalShape(FIELD_STATUSES),
	required: booleanShape(),
	partitions: numberShape({ min: 0, integer: true }),
	gain: numberShape({ min: 0, integer: true }),
})

/** Describes a number `scanNumbers` read with non-negative integer positions and indices. */
export const readNumberShape: ContractShape = objectShape({
	raw: stringShape(),
	start: numberShape({ min: 0, integer: true }),
	end: numberShape({ min: 0, integer: true }),
	value: optionalShape(numberShape()),
	unreadable: optionalShape(literalShape(NUMBER_UNREADABLE_REASONS)),
	foreign: optionalShape(literalShape(NUMBER_FOREIGN_KINDS)),
	money: optionalShape(booleanShape()),
	percent: optionalShape(booleanShape()),
	scaled: optionalShape(booleanShape()),
	word: optionalShape(booleanShape()),
	hedged: optionalShape(booleanShape()),
	suspect: optionalShape(booleanShape()),
	changed: optionalShape(booleanShape()),
	composite: optionalShape(booleanShape()),
	loose: optionalShape(booleanShape()),
	magnitude: optionalShape(booleanShape()),
	weak: optionalShape(booleanShape()),
	tail: optionalShape(booleanShape()),
	yearish: optionalShape(booleanShape()),
	phone: optionalShape(booleanShape()),
	reference: optionalShape(stringShape()),
	unit: optionalShape(stringShape()),
	dimension: optionalShape(literalShape(QUANTITY_DIMENSIONS)),
	bound: optionalShape(quantityBoundShape),
	sentence: numberShape({ min: 0, integer: true }),
	segment: numberShape({ min: 0, integer: true }),
})

/** Describes one refusal record with structurally valid, unordered nonnegative integer positions. */
export const numberRefusalShape: ContractShape = objectShape({
	text: stringShape(),
	start: numberShape({ min: 0, integer: true }),
	end: numberShape({ min: 0, integer: true }),
	reason: literalShape(NUMBER_REFUSAL_REASONS),
	unreadable: optionalShape(literalShape(NUMBER_UNREADABLE_REASONS)),
	word: optionalShape(stringShape()),
	field: optionalShape(fieldPathShape),
})

/** Describes bounded refusal items and a nonnegative integer omitted count. */
export const numberRefusalsShape: ContractShape = objectShape({
	items: arrayShape(numberRefusalShape, { max: NUMBER_REFUSAL_LIMIT }),
	omitted: numberShape({ min: 0, integer: true }),
})

/** Describes an `EntityRule`. */
export const entityRuleShape: ContractShape = unionShape(
	objectShape({
		entity: stringShape(),
		aliases: arrayShape(stringShape()),
		field: fieldPathShape,
	}),
	objectShape({
		entity: stringShape(),
		aliases: arrayShape(stringShape()),
		field: fieldPathShape,
		measure: entityMeasureShape,
	}),
	objectShape({
		entity: stringShape(),
		aliases: arrayShape(stringShape()),
		field: fieldPathShape,
		values: arrayShape(entityValueShape, { min: 1 }),
	}),
)

/**
 * Creates the shape of a `Recipe`.
 *
 * @remarks
 * A function because a definition's shape is recursive and costs at import.
 *
 * @returns The recipe's shape
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { createRecipeShape } from '@orkestrel/interpret'
 *
 * createContract(createRecipeShape()).is({ id: 'r' }) // false
 * ```
 */
export function createRecipeShape(): ContractShape {
	return objectShape({
		id: stringShape({ min: 1 }),
		name: stringShape({ min: 1 }),
		domain: stringShape({ min: 1 }),
		intents: arrayShape(stringShape()),
		keywords: optionalShape(arrayShape(stringShape())),
		mappings: arrayShape(entityRuleShape),
		computations: arrayShape(
			objectShape({ field: fieldPathShape, expression: createSymbolicExpressionShape() }),
		),
		definition: createDefinitionShape(),
		shape: shapeShape(),
	})
}

/** Describes a `Provenance`. */
export const provenanceShape: ContractShape = objectShape({
	category: literalShape(PROVENANCE_CATEGORIES),
	detail: optionalShape(stringShape()),
})

/** Describes an `Intent`. */
export const intentShape: ContractShape = objectShape({
	action: optionalShape(stringShape()),
	domain: optionalShape(stringShape()),
	confidence: numberShape(),
})

/** Describes an `Entity` in its JSON projection. */
export const entityShape: ContractShape = objectShape({
	name: stringShape(),
	field: optionalShape(fieldPathShape),
	value: optionalShape(jsonShape()),
	provenance: provenanceShape,
	confidence: numberShape(),
	span: optionalShape(textSpanShape),
})

/** Describes an `Ambiguity`. */
export const ambiguityShape: ContractShape = objectShape({
	field: fieldPathShape,
	question: stringShape(),
	candidates: arrayShape(stringShape()),
	required: booleanShape(),
	fault: optionalShape(auditFaultShape()),
})

/** Describes a `FieldRecord` in its JSON projection. */
export const fieldRecordShape: ContractShape = objectShape({
	field: fieldPathShape,
	entity: optionalShape(stringShape()),
	value: optionalShape(jsonShape()),
	provenance: provenanceShape,
	confidence: numberShape(),
})

/** Describes a `StageRecord` in its JSON projection. */
export const stageRecordShape: ContractShape = objectShape({
	stage: literalShape(INTERPRET_STAGES),
	input: optionalShape(jsonShape()),
	output: optionalShape(jsonShape()),
	failed: booleanShape(),
	error: optionalShape(stringShape()),
})

/** Describes a `GlossaryGap`. */
export const glossaryGapShape: ContractShape = objectShape({
	word: literalShape(GAP_WORDS),
	field: optionalShape(fieldPathShape),
	unit: optionalShape(stringShape()),
	part: optionalShape(literalShape(GAP_PARTS)),
	id: optionalShape(stringShape()),
})

/**
 * Describes an `AccountSource` in its JSON projection.
 *
 * @remarks
 * A check's `value` and an `actual` are arbitrary data, so each is what `projectAccount` projects
 * of it: a non-finite number as `null`, and a value with no JSON form absent. A check's `operator`
 * is any string, because a run that refuses an unknown one carries it as authored.
 */
export const accountSourceShape: ContractShape = objectShape({
	rule: optionalShape(stringShape()),
	group: optionalShape(stringShape()),
	factor: optionalShape(stringShape()),
	equation: optionalShape(stringShape()),
	deduction: optionalShape(stringShape()),
	fact: optionalShape(stringShape()),
	finding: optionalShape(stringShape()),
	scope: optionalShape(stringShape()),
	line: optionalShape(stringShape()),
	pass: optionalShape(stringShape()),
	phase: optionalShape(stringShape()),
	task: optionalShape(stringShape()),
	check: optionalShape(
		objectShape({
			field: fieldPathShape,
			operator: stringShape(),
			value: optionalShape(jsonShape()),
		}),
	),
	result: optionalShape(checkResultShape),
	fault: optionalShape(auditFaultShape()),
	refusal: optionalShape(reasonRefusalShape),
	status: optionalShape(stringShape()),
	attempts: optionalShape(numberShape()),
	failure: optionalShape(objectShape({ origin: stringShape(), message: stringShape() })),
	durability: optionalShape(
		objectShape({
			checkpoint: stringShape(),
			message: stringShape(),
			task: optionalShape(stringShape()),
			attempt: optionalShape(numberShape()),
		}),
	),
})

/**
 * Creates the shape of an `AccountLine` in its JSON projection, spelling out `depth` levels of lines.
 *
 * @remarks
 * A line at the last level holds any JSON values under `lines`, because a shape refuses cycles and
 * an account nests as deep as its rules chain. `isAccountLine` reads every level.
 *
 * @param depth - How many levels to spell out. Default: `ACCOUNT_SHAPE_DEPTH`
 * @returns The line's shape
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { buildAccountLine, createAccountLineShape } from '@orkestrel/interpret'
 *
 * const line = createContract(createAccountLineShape(1))
 * line.is(buildAccountLine({ role: 'step', text: 'Loan holds' })) // true
 * line.is({ role: 'step' }) // false
 * ```
 */
export function createAccountLineShape(depth: number = ACCOUNT_SHAPE_DEPTH): ContractShape {
	return objectShape({
		role: literalShape(ACCOUNT_ROLES),
		state: optionalShape(literalShape(CHECK_STATES)),
		decisive: booleanShape(),
		text: stringShape(),
		summary: stringShape(),
		source: accountSourceShape,
		gaps: arrayShape(glossaryGapShape),
		lines: arrayShape(depth <= 1 ? jsonShape() : createAccountLineShape(depth - 1)),
	})
}

/** Describes an `Account` in its JSON projection, which `projectAccount` gives. */
export const accountShape: ContractShape = objectShape({
	id: stringShape(),
	name: stringShape(),
	success: optionalShape(booleanShape()),
	lines: arrayShape(createAccountLineShape()),
})

/** Describes a `ReadbackResult`. */
export const readbackResultShape: ContractShape = objectShape({
	passed: booleanShape(),
	polarity: literalShape(READBACK_POLARITIES),
	values: objectShape({
		missing: arrayShape(fieldPathShape),
		swaps: arrayShape(
			objectShape({
				field: fieldPathShape,
				expected: unionShape(numberShape(), stringShape(), booleanShape()),
				actual: unionShape(numberShape(), stringShape(), booleanShape()),
				peer: optionalShape(fieldPathShape),
			}),
		),
		unexpected: arrayShape(numberShape()),
	}),
	labels: arrayShape(fieldPathShape),
	comparisons: arrayShape(fieldPathShape),
})

/** Describes an `EntityInput`. */
export const entityInputShape: ContractShape = objectShape({
	name: stringShape(),
	value: jsonShape(),
})

/** Describes an `Amendment`. */
export const amendmentShape: ContractShape = objectShape({
	entities: optionalShape(arrayShape(entityInputShape)),
	removed: optionalShape(arrayShape(stringShape())),
})

/** Describes a `StageFailure`. */
export const stageFailureShape: ContractShape = objectShape({
	stage: literalShape(INTERPRET_STAGES),
	code: literalShape(INTERPRET_ERROR_CODES),
	message: stringShape(),
})

/** Describes an `Interpretation` in its JSON projection. */
export const interpretationShape: ContractShape = objectShape({
	refusals: optionalShape(numberRefusalsShape),
	text: stringShape(),
	normalized: stringShape(),
	intent: intentShape,
	recipe: optionalShape(stringShape()),
	version: optionalShape(numberShape()),
	entities: arrayShape(entityShape),
	subject: optionalShape(recordShape(jsonShape())),
	definition: optionalShape(recordShape(jsonShape())),
	mappings: arrayShape(fieldRecordShape),
	ambiguities: arrayShape(ambiguityShape),
	repairs: arrayShape(auditFaultShape()),
	defaulted: arrayShape(fieldPathShape),
	prompt: stringShape(),
	stages: arrayShape(stageRecordShape),
	failures: arrayShape(stageFailureShape),
	confidence: numberShape(),
	digest: stringShape(),
	document: optionalShape(
		objectShape({
			structure: literalShape(['document']),
			children: arrayShape(jsonShape()),
		}),
	),
	interrupted: optionalShape(booleanShape()),
})

/** Describes {@link InterpretLayoutOptions} for pre-stage normalization and interpretation. */
export const interpretLayoutOptionsShape: ContractShape = objectShape({
	tab: optionalShape(numberShape({ min: 1, integer: true })),
	interrupted: optionalShape(booleanShape()),
})

/** Describes {@link DeclarationScanOptions} for declaration extraction. */
export const declarationScanOptionsShape: ContractShape = objectShape({
	units: optionalShape(arrayShape(stringShape({ min: 1 }))),
	signed: optionalShape(booleanShape()),
	tab: optionalShape(numberShape({ min: 1, integer: true })),
	interrupted: optionalShape(booleanShape()),
})

/** Describes one {@link DocumentDeclaration} in its JSON projection. */
export const documentDeclarationShape: ContractShape = objectShape({
	form: literalShape(DECLARATION_FORMS),
	label: stringShape(),
	column: optionalShape(
		objectShape({
			label: stringShape(),
			key: textSpanShape,
		}),
	),
	value: numberShape(),
	unit: optionalShape(stringShape()),
	dimension: optionalShape(literalShape(QUANTITY_DIMENSIONS)),
	interrupted: booleanShape(),
	span: textSpanShape,
	key: textSpanShape,
	reading: readNumberShape,
})
