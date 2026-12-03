import type { ReadbackLiteral, Recipe } from './types.js'
import { isFiniteNumber, parseJSONAs } from '@orkestrel/contract'
import {
	READBACK_CURRENCY_PREFIX,
	READBACK_LOCALIZED_DIGITS,
	READBACK_STANDARD_DIGITS,
} from './constants.js'
import { isRecipe } from './validators.js'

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
	const standardFormat = { digits: READBACK_STANDARD_DIGITS, group: /,/g }
	const localizedFormat = { digits: READBACK_LOCALIZED_DIGITS, group: /\./g, decimal: ',' }
	const formats: ReadonlyArray<{
		readonly digits: string
		readonly group: RegExp
		readonly decimal?: string
	}> = commaDecimal ? [localizedFormat, standardFormat] : [standardFormat]
	for (const format of formats) {
		const pattern = new RegExp(
			`^(?<leadingSign>[+-])?\\s*(?:${READBACK_CURRENCY_PREFIX}\\s*)?(?<innerSign>[+-])?\\s*(?<digits>${format.digits})\\s*(?<percentMark>%|\\bpercent\\b|\\bpct\\b)?(?:\\s+[a-z\\u0080-\\uffff./°]+)?$`,
			'i',
		)
		const match = pattern.exec(raw)
		if (match?.groups === undefined) continue
		const { leadingSign, innerSign, digits, percentMark } = match.groups
		if (leadingSign !== undefined && innerSign !== undefined) return undefined
		if (digits === undefined) continue
		const stripped = digits.replace(format.group, '')
		const normalizedDigits =
			format.decimal === undefined ? stripped : stripped.replace(format.decimal, '.')
		const magnitude = Number(normalizedDigits)
		if (!isFiniteNumber(magnitude)) continue
		const sign = leadingSign === '-' || innerSign === '-' ? -1 : 1
		return { value: sign * magnitude, percent: percentMark !== undefined }
	}
	return undefined
}
