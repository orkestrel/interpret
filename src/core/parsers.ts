import type {
	EntityMeasure,
	InterpretContextSnapshot,
	InterpretLedgerSnapshot,
	QuantityUnit,
	ReadbackLiteral,
	Recipe,
} from './types.js'
import { isFiniteNumber, parseJSONAs } from '@orkestrel/contract'
import {
	QUANTITY_ALIASES,
	QUANTITY_UNITS,
	READBACK_CURRENCY_PREFIX,
	READBACK_LOCALIZED_DIGITS,
	READBACK_STANDARD_DIGITS,
} from './constants.js'
import { isInterpretContextSnapshot, isInterpretLedgerSnapshot, isRecipe } from './validators.js'

// The interprets coercer inventory — a `parse*` leaf returns `T | undefined`
// off-shape, never throwing, so JSON intake stays total at the boundary.

/**
 * Parses a JSON string into a `Recipe`, or `undefined` on invalid JSON or a
 * shape that fails `isRecipe`.
 *
 * @remarks
 * The module's sole JSON boundary — an `Interpretation` and the versioned
 * records are produced internally, never deserialized from untrusted JSON;
 * replay re-runs `interpret`, it does not deserialize a stored result. Intake
 * is total: an off-shape recipe returns `undefined` here, and a caller who
 * wants a throw raises its own error from that `undefined`.
 *
 * @param value - The JSON text to parse
 * @returns The parsed recipe, or `undefined`
 *
 * @example
 * ```ts
 * import { parseRecipe } from '@orkestrel/interpret'
 *
 * parseRecipe('not json') // undefined
 * ```
 */
export function parseRecipe(value: string): Recipe | undefined {
	return parseJSONAs(value, isRecipe)
}

/**
 * Parses a numeric literal token with optional currency, sign, percent, or trailing unit, honoring
 * comma-decimal locales before dot-decimal fallback.
 *
 * @param raw - The numeric token text to parse
 * @param commaDecimal - If `true`, tries comma-decimal grouping first; if `false`, reads dot-decimal only. Default: `false`
 * @returns The parsed numeric literal, or `undefined` when `raw` does not match a finite literal
 *
 * @example
 * ```ts
 * import { parseLiteralNumber } from '@orkestrel/interpret'
 *
 * parseLiteralNumber('$1,250.00') // { value: 1250, percent: false }
 * parseLiteralNumber('1.234,56', true) // { value: 1234.56, percent: false }
 * parseLiteralNumber('1,500', true) // { value: 1.5, percent: false }
 * ```
 */
export function parseLiteralNumber(raw: string, commaDecimal = false): ReadbackLiteral | undefined {
	const stdSlot = Symbol.for('@orkestrel/interpret:literalNumberStandard')
	const stdExisting: unknown = Reflect.get(parseLiteralNumber, stdSlot)
	const stdPattern =
		stdExisting instanceof RegExp
			? stdExisting
			: new RegExp(
					`^(?<leadingSign>[+-])?\\s*(?:${READBACK_CURRENCY_PREFIX}\\s*)?(?<innerSign>[+-])?\\s*(?<digits>${READBACK_STANDARD_DIGITS})\\s*(?<percentMark>%|\\bpercent\\b|\\bpct\\b)?(?:\\s+[a-z\\u0080-\\uffff./°]+|\\s*°[cf])?$`,
					'i',
				)
	if (!(stdExisting instanceof RegExp)) Reflect.set(parseLiteralNumber, stdSlot, stdPattern)

	if (commaDecimal) {
		const locSlot = Symbol.for('@orkestrel/interpret:literalNumberLocalized')
		const locExisting: unknown = Reflect.get(parseLiteralNumber, locSlot)
		const locPattern =
			locExisting instanceof RegExp
				? locExisting
				: new RegExp(
						`^(?<leadingSign>[+-])?\\s*(?:${READBACK_CURRENCY_PREFIX}\\s*)?(?<innerSign>[+-])?\\s*(?<digits>${READBACK_LOCALIZED_DIGITS})\\s*(?<percentMark>%|\\bpercent\\b|\\bpct\\b)?(?:\\s+[a-z\\u0080-\\uffff./°]+|\\s*°[cf])?$`,
						'i',
					)
		if (!(locExisting instanceof RegExp)) Reflect.set(parseLiteralNumber, locSlot, locPattern)
		const locMatch = locPattern.exec(raw)
		if (locMatch?.groups !== undefined) {
			const { leadingSign, innerSign, digits, percentMark } = locMatch.groups
			if (leadingSign !== undefined && innerSign !== undefined) return undefined
			if (digits !== undefined) {
				const magnitude = Number(digits.replace(/\./g, '').replace(',', '.'))
				if (isFiniteNumber(magnitude)) {
					const sign = leadingSign === '-' || innerSign === '-' ? -1 : 1
					return { value: sign * magnitude, percent: percentMark !== undefined }
				}
			}
		}
	}

	const stdMatch = stdPattern.exec(raw)
	if (stdMatch?.groups === undefined) return undefined
	const { leadingSign, innerSign, digits, percentMark } = stdMatch.groups
	if (leadingSign !== undefined && innerSign !== undefined) return undefined
	if (digits === undefined) return undefined
	const magnitude = Number(digits.replace(/,/g, ''))
	if (!isFiniteNumber(magnitude)) return undefined
	const sign = leadingSign === '-' || innerSign === '-' ? -1 : 1
	return { value: sign * magnitude, percent: percentMark !== undefined }
}

/**
 * Resolves a unit token or symbol into a closed {@link QuantityUnit}, optionally using the
 * mapping's declared {@link EntityMeasure} to disambiguate single-letter or polysemous abbreviations.
 *
 * @param word - The unit token, plural word, symbol, or abbreviation to parse
 * @param measure - Optional mapping measure used to resolve ambiguous forms (`pound`, `m`, `s`, `g`, `l`, `c`, `f`, `k`)
 * @returns The matching canonical {@link QuantityUnit}, or `undefined` when unknown or context-less ambiguous
 *
 * @example
 * ```ts
 * import { parseQuantityUnit } from '@orkestrel/interpret'
 *
 * parseQuantityUnit('hrs')?.unit // 'hour'
 * parseQuantityUnit('m', { dimension: 'duration', unit: 'hour' })?.unit // 'minute'
 * parseQuantityUnit('m') // undefined
 * ```
 */
export function parseQuantityUnit(word: string, measure?: EntityMeasure): QuantityUnit | undefined {
	if (measure === undefined && Object.hasOwn(QUANTITY_ALIASES, word)) return QUANTITY_ALIASES[word]
	const trimmed = word.trim().toLowerCase()
	const cut = { at: trimmed.length }
	while (cut.at > 0 && trimmed.charCodeAt(cut.at - 1) === 46) cut.at -= 1
	if (cut.at === 0) return undefined
	const cleaned = cut.at === trimmed.length ? trimmed : trimmed.slice(0, cut.at)

	if (measure !== undefined) {
		if (measure.dimension === 'length' && trimmed === 'in.') return QUANTITY_UNITS.inch
		if (
			measure.dimension === 'currency' &&
			measure.unit === 'gbp' &&
			(cleaned === 'pound' || cleaned === 'pounds')
		) {
			return QUANTITY_UNITS.gbp
		}
		if (measure.dimension === 'length' && cleaned === 'm') return QUANTITY_UNITS.meter
		if (measure.dimension === 'duration' && cleaned === 'm') return QUANTITY_UNITS.minute
		if (measure.dimension === 'duration' && cleaned === 's') return QUANTITY_UNITS.second
		if (measure.dimension === 'mass' && cleaned === 'g') return QUANTITY_UNITS.gram
		if (measure.dimension === 'volume' && cleaned === 'l') return QUANTITY_UNITS.liter
		if (measure.dimension === 'temperature' && cleaned === 'c') return QUANTITY_UNITS.celsius
		if (measure.dimension === 'temperature' && cleaned === 'f') return QUANTITY_UNITS.fahrenheit
		if (measure.dimension === 'temperature' && cleaned === 'k') return QUANTITY_UNITS.kelvin
	}

	return Object.hasOwn(QUANTITY_ALIASES, cleaned) ? QUANTITY_ALIASES[cleaned] : undefined
}

/**
 * Parses a finite decimal or scientific-notation numeric string into an exact `[numerator, denominator]`
 * `BigInt` pair when within `10^-40`..`10^40`, or returns `undefined` otherwise.
 *
 * @param raw - Numeric string representation (for example `String(value)`)
 * @returns Exact reduced power-of-ten `[numerator, denominator]` pair, or `undefined` off-shape
 *
 * @example
 * ```ts
 * import { parseDecimalFraction } from '@orkestrel/interpret'
 *
 * parseDecimalFraction('1.25') // [125n, 100n]
 * parseDecimalFraction('not-a-number') // undefined
 * ```
 */
export function parseDecimalFraction(raw: string): readonly [bigint, bigint] | undefined {
	const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(raw.trim())
	if (match === null) return undefined
	const digitsBig = BigInt(`${match[2] ?? '0'}${match[3] ?? ''}`)
	if (digitsBig === 0n) return [0n, 1n]
	const fracLength = match[3]?.length ?? 0
	const exponent = match[4] === undefined ? 0 : Number(match[4])
	if (!isFiniteNumber(exponent)) return undefined
	const shift = exponent - fracLength
	if (Math.abs(shift) > 40) return undefined
	const signed = match[1] === '-' ? -digitsBig : digitsBig
	return shift >= 0 ? [signed * 10n ** BigInt(shift), 1n] : [signed, 10n ** BigInt(-shift)]
}

/**
 * Parses a JSON string into an {@link InterpretLedgerSnapshot}, failing safe to `undefined`.
 *
 * @param json - The JSON text to parse
 * @returns An {@link InterpretLedgerSnapshot}, or `undefined` when malformed
 *
 * @example
 * ```ts
 * import { createInterpretLedger, parseInterpretLedgerSnapshot } from '@orkestrel/interpret'
 *
 * parseInterpretLedgerSnapshot(JSON.stringify(createInterpretLedger().snapshot())) // snapshot object
 * parseInterpretLedgerSnapshot('{}') // undefined
 * ```
 */
export function parseInterpretLedgerSnapshot(json: string): InterpretLedgerSnapshot | undefined {
	return parseJSONAs(json, isInterpretLedgerSnapshot)
}

/**
 * Parses a JSON string into an {@link InterpretContextSnapshot}, failing safe to `undefined`.
 *
 * @param json - The JSON text to parse
 * @returns An {@link InterpretContextSnapshot}, or `undefined` when malformed
 *
 * @example
 * ```ts
 * import { createInterpretContext, parseInterpretContextSnapshot } from '@orkestrel/interpret'
 *
 * parseInterpretContextSnapshot(JSON.stringify(createInterpretContext().snapshot())) // snapshot object
 * parseInterpretContextSnapshot('{}') // undefined
 * ```
 */
export function parseInterpretContextSnapshot(json: string): InterpretContextSnapshot | undefined {
	return parseJSONAs(json, isInterpretContextSnapshot)
}
