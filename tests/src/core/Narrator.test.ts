import type {
	Bounds,
	Definition,
	DeductiveResult,
	LogicalResult,
	Subject,
	SymbolicExpression,
	SymbolicResult,
} from '@orkestrel/reason'
import type { WorkflowDefinition } from '@orkestrel/workflow'
import type {
	AccountLine,
	FamilyProgram,
	FamilyProgramResult,
	FamilyQualification,
	FamilyQualificationResult,
	FamilyRating,
	FamilyRatingResult,
	Glossary,
	GlossaryGap,
	NarratorFormatter,
	NarratorOptions,
} from '@src/core'
import {
	arrayShape,
	integerShape,
	isArray,
	isBoolean,
	isNumber,
	isObject,
	nullShape,
	numberShape,
	objectShape,
	optionalShape,
	seededRandom,
	stringShape,
	undefinedShape,
	unionShape,
} from '@orkestrel/contract'
import { createQualificationDefinition, createQualifier, createRuling } from '@orkestrel/qualifier'
import {
	AGGREGATIONS,
	COMPARISONS,
	createAtom,
	createCheck,
	createCompound,
	createConstant,
	createEquation,
	createFact,
	createFactorGroup,
	createFieldFactor,
	createDeduction,
	createDeductiveDefinition,
	createDeductiveReasoner,
	createLogicalDefinition,
	createLogicalReasoner,
	createLookupFactor,
	createOperation,
	createQuantitativeDefinition,
	createQuantitativeReasoner,
	createRangeFactor,
	createReason,
	createRule,
	createStaticFactor,
	createSubjectDoor,
	createSymbolicDefinition,
	createSymbolicReasoner,
	createVariable,
	formatField,
	isDefinition,
	isDeductiveResult,
	isLogicalResult,
	isQuantitativeResult,
	MATH_OPERATIONS,
	REASON_REFUSAL_CAUSES,
} from '@orkestrel/reason'
import { captureError, createHostileValues, requireValue } from '@orkestrel/test'
import { createLifecycle, createWorkflowRunner } from '@orkestrel/workflow'
import {
	canonicalize,
	COMMON_FORMATS,
	compileEntities,
	DEFAULT_LEXICON,
	FamilyNarrator,
	isInterpretError,
	Narrator,
	NARRATOR_REGISTERS,
	NUMBER_REFUSAL_REASONS,
	NUMBER_UNREADABLE_REASONS,
	renderAccount,
	renderProse,
	renderSubject,
	scanAccountNarration,
	scanNumbers,
} from '@src/core'
import { describe, expect, it, onTestFinished } from 'vitest'
import {
	ABSENT_OPERAND_READINGS,
	buildBandTables,
	buildExpressionTrees,
	buildFamilyRating,
	buildGatedQuote,
	buildRefusedQuote,
	buildRefusedRuns,
	buildSymbolicTrees,
	buildWorkshopArea,
	buildWorkshopCharge,
	buildWorkshopFacts,
	buildWorkshopFees,
	buildWorkshopGates,
	buildWorkshopKin,
	buildWorkshopQuote,
	buildWorkshopRules,
	buildWorkshopScore,
	collectFixtureAccounts,
	collectTreeSubjects,
	computeChanges,
	FAULT_ABSENCES,
	FAULT_BOUNDS,
	FAULT_PLAIN,
	FAULT_RECEIPTS,
	FAULT_SHAPES,
	FAULT_WORDS,
	MALFORMED_RECORDS,
	parseWordedRange,
	parseListText,
	parseSide,
	pickMember,
	QUOTE_FRAMES,
	QUOTED_LISTS,
	REFUSED_GLOSSARY,
	REFUSAL_MAPPINGS,
	REFUSAL_SENTENCES,
	renderInterpretUnit,
	STRANGE_RECORDS,
	TRANSFORM_READINGS,
	TRICKY_KEYS,
	UNREADABLE_SENTENCES,
	WORKSHOP_AREA,
	WORKSHOP_BASE,
	WORKSHOP_CHARGES,
	WORKSHOP_FEES,
	WORKSHOP_GATES,
	WORKSHOP_GLOSSARY,
	WORKSHOP_QUOTES,
	WORKSHOP_RESTRICTED,
	WORKSHOP_SCORES,
	WORKSHOP_SUBJECTS,
	WORKSHOP_TREE_SEED,
} from '../../setup.js'

// The `Narrator` writes a reasons run as a worded account. Every account here is written from the
// real engine's result, and every expectation is a literal or a fact of the fixture.

const REASON = createReason({
	reasoners: [
		createLogicalReasoner(),
		createQuantitativeReasoner(),
		createSymbolicReasoner(),
		createDeductiveReasoner(),
	],
})

// The words for each state, of a rule and of a definition, written out so that no test reads the
// lexicon.
const RULE_WORDS = {
	met: 'applies',
	unmet: 'does not apply',
	unread: 'cannot be decided',
} as const
const VERDICT_WORDS = {
	met: 'holds',
	unmet: 'does not hold',
	unread: 'cannot be decided',
} as const

// Values no field may hold sensibly, for the totality sweeps.
const STRANGE_VALUES: readonly unknown[] = [
	...createHostileValues(),
	Number.NaN,
	Number.POSITIVE_INFINITY,
	Number.NEGATIVE_INFINITY,
	-0,
	undefined,
	null,
	true,
	false,
	'',
	' ',
	'one\ntwo',
	'one\r\ntwo',
	'one\u{2028}two\u{2029}three\u{85}four',
	Symbol('mark'),
	12n,
	Math.max,
	new Map([['a', 1]]),
	[],
	[Number.NaN, undefined, '', [1]],
	{ a: 1 },
]

// Every generated tree under every assignment: the engine's state, beside the words and the cited
// checks of the rule's line, or of the verdict's where the verdict states the rule's reasons.
const SHIPPED = new Narrator()
const TREE_READINGS = buildExpressionTrees().map((definition) =>
	collectTreeSubjects().map((subject) => {
		const result = REASON.reason(subject, definition)
		if (!isLogicalResult(result)) throw new Error('Expected a logical result')
		const { lines } = SHIPPED.narrate(definition, result)
		const line = lines.find((entry) => entry.role === 'reason')
		const cited = lines.find((entry) => entry.role === 'verdict')?.lines ?? []
		return {
			subject,
			name: requireValue(definition.rules[0]).name,
			title: definition.name,
			state: requireValue(result.rules[0]).state,
			text: line?.text ?? '',
			summary: line?.summary ?? '',
			verdict: lines[0]?.summary ?? '',
			cited: cited.flatMap((entry) => entry.source.check?.field ?? []),
			states: cited.map((entry) => entry.state),
		}
	}),
)

// What no written text may hold: a missing value's name, a line break, or an empty slot.
const BLANK_TEXT =
	/undefined|NaN|∞|[\n\v\f\r\x85\p{Zl}\p{Zp}]|^\s*$|\s$|\bis ,|\bis $|which is\s*(?:,|$)|, because\s*(?:,|$)|\(\s*\)|:\s*$|\b(?:when|by|from|at|if|then|either|or|and|be|than|of|have)\s*(?:,|$)|\bnot\s*,|\band {2}is not|\bfor\s*\)|^\s*:/u

const WORKSHOP_HELD_LINE =
	'Workshop booking holds, because Trusted booker applies (wOrkshop tier is gold); Quiet activity applies (noise level is 30, which is not more than 40); Restricted activity does not apply (activity is pottery, which is not one of the 40 listed); and cost is $1,000.00, which is at most $1,250.00'

const WORKSHOP_HELD_FULL = [
	'Workshop booking holds',
	'  Trusted booker applies',
	'    wOrkshop tier is gold',
	'  Quiet activity applies',
	'    noise level is 30, which is not more than 40',
	'  Restricted activity does not apply',
	'    activity is pottery, which is not one of the 40 listed',
	'  cost is $1,000.00, which is at most $1,250.00',
	'Rules of Workshop booking that apply: 6 of 8',
	'Opening hours applies',
	'  start hour is 10, which is in the range 8 to 18',
	'Trusted booker applies',
	'Quiet activity applies',
	'Tools with training applies',
	'  trained supervisor is true',
	'One session applies',
	'  morning session is true',
	'  evening session is false',
	'Approval applies',
	'Restricted activity does not apply',
	'Over capacity does not apply',
	'  places over capacity is $0.00, which is not more than $0.00',
]

describe('Narrator', () => {
	describe('phrase', () => {
		it('reads the glossary tables, then the lexicon tables by name, then the fallback and the key', () => {
			const narrator = new Narrator({
				glossary: { labels: {}, phrases: { status: { active: 'under way' } } },
			})
			expect(narrator.phrase('status', 'active')).toBe('under way')
			expect(narrator.phrase('comparisons', 'from')).toBe('is at least')
			expect(narrator.phrase('checks', 'unread')).toBe('not known')
			expect(narrator.phrase('rules', 'unmet')).toBe('does not apply')
			expect(narrator.phrase('verdicts', 'unmet')).toBe('does not hold')
			expect(narrator.phrase('joins', 'reasons')).toBe('; ')
			expect(narrator.phrase('connectives', 'or')).toBe('or')
			expect(narrator.phrase('aggregations', 'maximum')).toBe('Highest')
			expect(narrator.phrase('faults', 'missing')).toBe('not known')
			expect(narrator.phrase('values', 'null')).toBe('none')
			expect(narrator.phrase('expected', 'integer')).toBe('a whole number')
			expect(narrator.phrase('received', 'instance')).toBe('a special object')
			expect(narrator.phrase('constraints', 'over')).toBe('more than {{limit}}')
			expect(narrator.phrase('lengths', 'min')).toBe('a length of at least {{limit}}')
			expect(narrator.phrase('operations', 'percentage')).toBe('{{right}}% of {{left}}')
			expect(narrator.phrase('transforms', 'round')).toBe('rounded to a whole number')
			expect(narrator.phrase('refusals', 'collection')).toBe(
				'{{text}} was not taken, because another number in the same list was not',
			)
			expect(narrator.phrase('unreadables', 'foreign currency')).toBe(
				'it is in a currency unit other than dollars',
			)
			expect(narrator.phrase('eligibilities', 'referral')).toBe('referred for review')
			expect(narrator.phrase('effects', 'notice')).toBe('Notice')
			expect(narrator.phrase('statuses', 'unrated')).toBe('not fully rated')
			expect(narrator.phrase('dispositions', 'submitted')).toBe('submitted for review')
			expect(narrator.phrase('joins', 'steps')).toBe(', then ')
			expect(narrator.phrase('frames', 'rule.settled')).toBe('{{name}} {{verdict}}')
			expect(narrator.phrase('status', 'closed', 'fallback')).toBe('fallback')
			expect(narrator.phrase('status', 'closed')).toBe('closed')
			expect(narrator.phrase('missing', 'active')).toBe('active')
			expect(narrator.phrase('limits', 'list')).toBe('list')
		})

		it('reads own keys alone', () => {
			const narrator = new Narrator({
				glossary: { labels: {}, phrases: { status: { active: 'under way' } } },
			})
			for (const key of TRICKY_KEYS) {
				expect(narrator.phrase(key, 'active', 'fallback')).toBe('fallback')
				expect(narrator.phrase('status', key, 'fallback')).toBe('fallback')
				expect(narrator.phrase('rules', key, 'fallback')).toBe('fallback')
				expect(narrator.phrase(key, key)).toBe(key)
			}
		})
	})

	describe('label', () => {
		it('renders the label keyed by the path, and the path without one', () => {
			const narrator = new Narrator({
				glossary: { labels: { age: 'Age', 'address.city': 'City' } },
			})
			expect(narrator.label('age')).toBe('Age')
			expect(narrator.label(['address', 'city'])).toBe('City')
			expect(narrator.label('income')).toBe('income')
			expect(narrator.label(['nested', 'path'])).toBe('nested.path')
		})

		it('reads own keys alone, and quotes a blank path', () => {
			const narrator = new Narrator({ glossary: { labels: { age: 'Age' } } })
			for (const key of TRICKY_KEYS.filter((entry) => entry !== '')) {
				expect(narrator.label(key)).toBe(key)
			}
			expect(narrator.label('')).toBe('""')
			expect(narrator.label([])).toBe('""')
		})
	})

	describe('line', () => {
		it('fills a glossary template, then a lexicon frame, and is empty for an unknown id', () => {
			const narrator = new Narrator({
				glossary: { labels: {}, templates: { greeting: 'Hello {{name}}, you are {{age}}' } },
			})
			expect(narrator.line('greeting', { name: 'Ada', age: 30 })).toBe('Hello Ada, you are 30')
			expect(narrator.line('rule.settled', { name: 'Ada', verdict: 'holds' })).toBe('Ada holds')
			expect(narrator.line('missing', {})).toBe('')
		})

		it('answers an empty string when a value cannot be written', () => {
			const narrator = new Narrator({ glossary: { labels: {}, templates: { note: '{{x}}' } } })
			expect(narrator.line('note', { x: Object.create(null) })).toBe('')
		})

		it('reads own keys alone', () => {
			const narrator = new Narrator()
			for (const key of TRICKY_KEYS) expect(narrator.line(key, {})).toBe('')
		})
	})

	describe('value', () => {
		it('formats a number in its field unit, and ungrouped without one', () => {
			const narrator = new Narrator({
				glossary: {
					labels: {},
					units: { cost: 'money', share: 'percent', visits: 'count', year: 'plain', size: 'acre' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			expect(narrator.value('cost', 1250)).toBe('$1,250.00')
			expect(narrator.value('share', 0.22222)).toBe('22.22%')
			expect(narrator.value('visits', 50000)).toBe('50,000')
			expect(narrator.value('year', 2026)).toBe('2026')
			expect(narrator.value('size', 1234.5)).toBe('1234.5')
			expect(narrator.value('other', 1234567.125)).toBe('1234567.125')
			expect(narrator.value('other', 0.1 + 0.2)).toBe('0.30000000000000004')
		})

		it('prefers a formatter to a format, and a glossary format to a shipped one', () => {
			const narrator = new Narrator({
				glossary: {
					labels: {},
					units: { cost: 'money', visits: 'count' },
					formats: {
						money: { style: 'currency', currency: 'USD' },
						count: { minimumIntegerDigits: 4, useGrouping: false },
					},
				},
				formatters: { money: renderInterpretUnit },
			})
			expect(narrator.value('cost', 5)).toBe('unit:5')
			expect(narrator.value('visits', 7)).toBe('0007')
		})

		it.each<readonly [string, () => unknown]>([
			[
				'throws',
				() => {
					throw new Error('refused')
				},
			],
			['returns no text', () => 5],
			['returns blank text', () => ' '],
			['returns a line break', () => 'a\nb'],
		])('falls back to the format when the formatter %s', (_title, formatter) => {
			const formatters = {}
			Reflect.set(formatters, 'count', formatter)
			Reflect.set(formatters, 'acre', formatter)
			const narrator = new Narrator({
				glossary: { labels: {}, units: { cost: 'count', size: 'acre' } },
				formatters,
			})
			expect(narrator.value('cost', 4200)).toBe('4,200')
			expect(narrator.value('size', 4200)).toBe('4200')
		})

		it('words true, false, and null, keeps a string, and joins a list by the locale', () => {
			const narrator = new Narrator({
				lexicon: { values: { true: 'yes' } },
				glossary: { labels: {}, units: { cost: 'count' } },
			})
			expect(narrator.value('x', true)).toBe('yes')
			expect(narrator.value('x', false)).toBe('false')
			expect(narrator.value('x', null)).toBe('none')
			expect(narrator.value('x', ' gOLD  ')).toBe(' gOLD  ')
			expect(narrator.value('cost', [1000, 2000])).toBe('1,000 and 2,000')
			expect(narrator.value('x', ['a', 'b', 'c'])).toBe('a, b, and c')
			expect(narrator.value('x', [['a'], 'b'])).toBe('a list and b')
		})

		it('prints a value with no text of its own as the lexicon’s word for its kind, in a slot and in a fact', () => {
			const narrator = new Narrator()
			const spanish = new Narrator({
				lexicon: {
					received: {
						array: 'una lista',
						object: 'un registro',
						instance: 'un objeto',
						function: 'una función',
					},
				},
			})
			const values = [
				[{ a: 1 }, 'a record', 'un registro', 'a record'],
				[[{ a: 1 }, { b: 2 }], 'a record and a record', 'un registro and un registro', 'a list'],
				[[['a'], 'b'], 'a list and b', 'una lista and b', 'a list'],
				[[{ a: 1 }, []], 'a record and a list', 'un registro and una lista', 'a list'],
				[[], 'a list', 'una lista', 'a list'],
			] as const
			expect(narrator.value('x', new Map())).toBe('a special object')
			expect(spanish.value('x', String)).toBe('una función')
			for (const [raw, text, worded, term] of values) {
				expect(narrator.value('x', raw)).toBe(text)
				expect(spanish.value('x', raw)).toBe(worded)
				expect(narrator.explain({ cause: 'source', field: 'x', actual: raw })).toBe(
					`the run has no entry for the value it read (x: ${text})`,
				)
				const facts = createDeductiveDefinition(
					'f',
					'F',
					[createFact('a', 'holds', ['tide', raw])],
					[
						createDeduction(
							'd',
							[createFact('p', 'holds', ['?x', '?y'])],
							createFact('c', 'keeps', ['?x', '?y']),
						),
					],
				)
				const derived = createDeductiveReasoner().reason({}, facts)
				expect(renderAccount(narrator.narrate(facts, derived)).split('\n')).toEqual([
					'Facts derived: 1',
					`keeps(tide, ${term})`,
				])
			}
		})

		it('previews anything else, and never prints an absent value as a word of code', () => {
			const narrator = new Narrator()
			expect(narrator.value('x', undefined)).toBe('not known')
			expect(narrator.value('x', Number.NaN)).toBe('not known')
			expect(narrator.value('x', Number.POSITIVE_INFINITY)).toBe('not known')
			expect(narrator.value('x', Number.NEGATIVE_INFINITY)).toBe('not known')
			expect(narrator.value('x', '')).toBe('""')
			expect(narrator.value('x', ' ')).toBe('" "')
			expect(narrator.value('x', 12n)).toBe('12n')
		})

		it('carries grouping and list joining in the locale', () => {
			const narrator = new Narrator({
				glossary: { labels: {}, units: { visits: 'count' } },
				locale: 'de-DE',
			})
			expect(narrator.value('visits', 1234.5)).toBe('1.234,5')
			expect(narrator.value('other', 1234.5)).toBe('1234,5')
			expect(narrator.value('x', ['a', 'b'])).toBe('a und b')
		})

		it('reads own keys alone', () => {
			const narrator = new Narrator({ formatters: { money: renderInterpretUnit } })
			for (const key of TRICKY_KEYS) expect(narrator.value(key, 7)).toBe('7')
		})
	})

	describe('construction', () => {
		it.each<readonly [string, NarratorOptions, 'LEXICON' | 'GLOSSARY', string]>([
			[
				'a frame naming a slot its id does not offer',
				{ lexicon: { frames: { 'result.refused': '{{name}} at {{value}}' } } },
				'LEXICON',
				'frames."result.refused" names the slot "value", and it offers name',
			],
			['an empty word', { lexicon: { missing: ' ' } }, 'LEXICON', 'missing is empty'],
			[
				'a word with a line break',
				{ lexicon: { rules: { met: 'ho\nlds' } } },
				'LEXICON',
				'rules.met holds a line break',
			],
			[
				'a locale the host does not read',
				{ locale: 'not a tag' },
				'LEXICON',
				'The locale "not a tag" is not a language tag',
			],
			[
				'an empty label',
				{ glossary: { labels: { cost: '' } } },
				'GLOSSARY',
				'labels.cost is empty',
			],
			[
				'a label with a line break',
				{ glossary: { labels: { cost: 'a\rb' } } },
				'GLOSSARY',
				'labels.cost holds a line break',
			],
			[
				'a phrase table the lexicon owns',
				{ glossary: { labels: {}, phrases: { comparisons: { from: 'over' } } } },
				'GLOSSARY',
				'phrases.comparisons is a table of the lexicon',
			],
			[
				'a template the lexicon owns',
				{ glossary: { labels: {}, templates: { 'rule.because': '{{name}}' } } },
				'GLOSSARY',
				'templates."rule.because" is a frame of the lexicon',
			],
			[
				'a format the host refuses',
				{ glossary: { labels: {}, formats: { money: { style: 'currency' } } } },
				'GLOSSARY',
				'formats.money is not a number format the host reads',
			],
		])('refuses %s', (_title, options, code, finding) => {
			const error = captureError(() => new Narrator(options))
			if (!isInterpretError(error)) throw new Error('Expected an InterpretError')
			expect(error.code).toBe(code)
			expect(error.message).toContain(finding)
			expect(error.context).toEqual({ findings: [finding] })
		})

		it('accepts a unit with no format, and ignores a formatter that is no function', () => {
			const options: NarratorOptions = JSON.parse(
				'{"glossary":{"labels":{},"units":{"size":"acre"}},"formatters":{"acre":5}}',
			)
			const narrator = new Narrator(options)
			expect(narrator.value('size', 42)).toBe('42')
		})

		it('refuses words that are no plain data, whatever they are', () => {
			for (const value of createHostileValues()) {
				const options: NarratorOptions = JSON.parse('{}')
				Object.defineProperty(options, 'glossary', { value })
				const error = captureError(() => new Narrator(options))
				expect(isInterpretError(error) && error.code).toBe('GLOSSARY')
			}
		})

		it('refuses options it cannot read, under the code of the words they hold', () => {
			const revoked = Proxy.revocable<NarratorOptions>({}, {})
			revoked.revoke()
			const formatters = Proxy.revocable<Record<string, NarratorFormatter>>({}, {})
			formatters.revoke()
			const members = { count: renderInterpretUnit }
			Object.defineProperty(members, 'money', {
				enumerable: true,
				get: () => {
					throw new Error('refused')
				},
			})
			const keys = ['lexicon', 'glossary', 'formatters', 'locale', 'register', 'variants'] as const
			const throwing = keys.map((key): readonly [string, NarratorOptions, string] => {
				const options: NarratorOptions = {}
				Object.defineProperty(options, key, {
					enumerable: true,
					get: () => {
						throw new Error('refused')
					},
				})
				return [key, options, `${key} cannot be read`]
			})
			const cases: ReadonlyArray<readonly [string, NarratorOptions, string]> = [
				['lexicon', revoked.proxy, 'lexicon cannot be read'],
				['formatters', { formatters: formatters.proxy }, 'formatters cannot be read'],
				['formatters', { formatters: members }, 'formatters cannot be read'],
				...throwing,
			]
			for (const [key, options, finding] of cases) {
				const error = captureError(() => new Narrator(options))
				if (!isInterpretError(error)) throw new Error('Expected an InterpretError')
				expect(error.code).toBe(
					key === 'lexicon' || key === 'locale' || key === 'register' || key === 'variants'
						? 'LEXICON'
						: 'GLOSSARY',
				)
				expect(error.context).toEqual({ findings: [finding] })
			}
		})

		it('owns its words, so a later change to the caller changes nothing', () => {
			const labels: Record<string, string> = { cost: 'Cost' }
			const frames: Record<string, string> = { 'rule.settled': '{{name}}: {{verdict}}' }
			const money: Intl.NumberFormatOptions = { style: 'currency', currency: 'USD' }
			const formatters: Record<string, NarratorFormatter> = { acre: renderInterpretUnit }
			const narrator = new Narrator({
				lexicon: { frames },
				glossary: { labels, units: { cost: 'money', size: 'acre' }, formats: { money } },
				formatters,
			})
			labels.cost = 'Price'
			frames['rule.settled'] = 'changed'
			money.currency = 'EUR'
			formatters.acre = String
			expect(narrator.label('cost')).toBe('Cost')
			expect(narrator.line('rule.settled', { name: 'A', verdict: 'holds' })).toBe('A: holds')
			expect(narrator.value('cost', 5)).toBe('$5.00')
			expect(narrator.value('size', 5)).toBe('unit:5')
		})

		it('stores and retrieves words under keys drawn from TRICKY_KEYS', () => {
			const [tableKey, phraseKey, templateKey, unitKey] = TRICKY_KEYS
			const narrator = new Narrator({
				glossary: {
					labels: {},
					units: { size: requireValue(unitKey) },
					phrases: { [requireValue(tableKey)]: { [requireValue(phraseKey)]: 'stored' } },
					templates: { [requireValue(templateKey)]: 'template {{x}}' },
				},
				formatters: { [requireValue(unitKey)]: renderInterpretUnit },
			})
			expect(narrator.phrase(requireValue(tableKey), requireValue(phraseKey))).toBe('stored')
			expect(narrator.line(requireValue(templateKey), { x: 1 })).toBe('template 1')
			expect(narrator.value('size', 5)).toBe('unit:5')
		})
	})

	describe('the guide', () => {
		it('writes each rule with its description and its condition, and carries no success', () => {
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).describe(buildWorkshopRules())
			expect('success' in account).toBe(false)
			const texts = renderAccount(account, { detail: 'full' }).split('\n')
			expect(texts).toEqual([
				'Workshop booking',
				'  Decides whether a community workshop lends a room for an activity.',
				'Restricted activity',
				'  The workshop never lends a room for an activity on its restricted list.',
				`  applies when activity is one of ${WORKSHOP_RESTRICTED.slice(0, -1).join(', ')}, or ${requireValue(WORKSHOP_RESTRICTED.at(-1))}`,
				'Over capacity',
				'  A booking that asks for more places than the room holds is over capacity.',
				'  applies when places over capacity is more than $0.00',
				'Opening hours',
				'  A booking must start while the workshop is open.',
				'  applies when start hour is in the range 8 to 18',
				'Trusted booker',
				'  A gold member, or a booker with a good score, is trusted.',
				'  applies when wOrkshop tier is gold or booking score is at least 700',
				'Quiet activity',
				'  An activity that stays at or under the noise limit is quiet.',
				'  applies when noise level is not more than 40',
				'Tools with training',
				'  A booking that brings tools needs a trained supervisor.',
				'  applies when tools brought is not true or trained supervisor is true',
				'One session',
				'  A booking takes the morning or the evening, never both.',
				'  applies when either morning session is true or evening session is true, but not both',
				'Approval',
				'  A trusted, quiet booking of an unrestricted activity within budget is approved.',
				'  applies when Trusted booker applies, Quiet activity applies, Restricted activity does not apply, and cost is at most $1,250.00',
			])
			expect(renderAccount(account).split('\n')).toEqual(
				texts.filter((text) => !/^ {2}.*\.$/.test(text)),
			)
			expect(renderAccount(account, { detail: 'line' })).toBe('Workshop booking')
			const approval = account.lines.find((line) => line.source.rule === 'approve')
			expect(approval?.text).toBe('Approval')
			expect(approval?.summary).toBe(
				'Approval applies when Trusted booker applies, Quiet activity applies, Restricted activity does not apply, and cost is at most $1,250.00',
			)
		})

		it('writes each group with its aggregation, and each factor with its source and gate', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const account = narrator.describe(buildWorkshopFees())
			const deposit = account.lines[1]?.lines.find((line) => line.source.factor === 'deposit')
			expect(deposit?.summary).toBe('Deposit applies when cost is at most $1,250.00')
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'Booking fees',
				'  Prices one booking.',
				'  Total of the values that apply',
				'Hire',
				'  What the room itself costs.',
				'  Total of the values that apply',
				'  Room rate',
				'    The hourly rate, for a session of two hours.',
				'    taken from hourly rate',
				'    changes: times 2',
				'  Crowd charge',
				'    set by the first range guest count falls in',
				'      at most 10: 5',
				'      11 to 30: 12',
				'      fallback: 40',
				'    changes: times 3',
				'  Deposit',
				'    fixed at $50.00',
				'    must apply',
				'    applies when cost is at most $1,250.00',
				'Share',
				'  Product of the values that apply',
				'  Discount',
				'    fixed at 0.9',
				'  Season',
				'    looked up by season',
				'      peak: 1.5',
				'      low: 0.75',
				'      fallback: 1',
				'Extras',
				'  Average of the values that apply',
				'  applies only when all of its values apply',
				'  Tool hire',
				'    fixed at $10.00',
				'    applies when tools brought is true and noise level is at most 40',
				'  Towels',
				'    fixed at $20.00',
			])
		})

		it('writes every setting a score authors at full detail, and none at any other', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const account = narrator.describe(buildWorkshopQuote())
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'Workshop quote',
				'  Quotes one booking.',
				'  Total of the values that apply',
				'  base: $10.00, added to the rest',
				'  bounds: at least $25.00',
				'  decimal places: 2',
				'Hire',
				'  Total of the values that apply',
				'  base: $5.00, added to the rest',
				'  bounds: at most $500.00',
				'  applies only when all of its values apply',
				'  Material rate',
				'    looked up by material',
				'      oak: $12.50',
				'      pine: $8.00',
				'      fallback: $6.00',
				'    weight: 2',
				'  Session charge',
				'    set by the first range hours booked falls in',
				'      at most 4: 30',
				'      3 to 8: 50',
				'      any value: 75',
				'    changes: 90% of it, then plus 0.4, then rounded up to a whole number',
				'    bounds: $28.00 to $60.00',
				'  Deposit',
				'    fixed at $50.00',
				'    must apply',
				'    applies when cost is at most $1,250.00',
				'Crowd',
				'  Highest of the values that apply',
				'  Crowd charge',
				'    set by the first range guest count falls in',
				'      at least 20: $15.13',
				'      fallback: $0.00',
			])
			expect(renderAccount(account).split('\n')).toEqual([
				'Workshop quote',
				'  Total of the values that apply',
				'Hire',
				'  Total of the values that apply',
				'  Material rate',
				'    looked up by material',
				'  Session charge',
				'    set by the first range hours booked falls in',
				'  Deposit',
				'    fixed at $50.00',
				'    applies when cost is at most $1,250.00',
				'Crowd',
				'  Highest of the values that apply',
				'  Crowd charge',
				'    set by the first range guest count falls in',
			])
			expect(renderAccount(account, { detail: 'line' })).toBe('Workshop quote')
		})

		it('writes no setting that is the engine default, no weight the aggregation ignores, and no fallback a source cannot take', () => {
			const definition = createQuantitativeDefinition(
				'd',
				'D',
				[
					createFactorGroup(
						'g',
						'maximum',
						[
							createStaticFactor('s', 1, { name: 'S', weight: 5, fallback: 9, transforms: [] }),
							createFieldFactor('f', 'n', { name: 'F', fallback: 9, required: false }),
						],
						{ name: 'G', base: 0, bounds: {}, strict: false },
					),
				],
				{ base: 0, precision: 1.5 },
			)
			expect(
				renderAccount(new Narrator().describe(definition), { detail: 'full' }).split('\n'),
			).toEqual([
				'D',
				'  Total of the values that apply',
				'G',
				'  Highest of the values that apply',
				'  S',
				'    fixed at 1',
				'  F',
				'    taken from n',
			])
		})

		it('writes each equation with its own text and its target', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			expect(
				renderAccount(narrator.describe(buildWorkshopArea()), { detail: 'full' }).split('\n'),
			).toEqual([
				'Floor area',
				'Floor area',
				'  The floor area is the width times the depth.',
				'  floor area = width × depth',
				'  solves for floor area',
			])
			expect(
				renderAccount(narrator.describe(buildWorkshopCharge()), { detail: 'full' }).split('\n'),
			).toEqual([
				'Workshop charge',
				'  decimal places: 2',
				'Charge',
				'  The charge grows with the floor and has a least value.',
				'  charge = the higher of ((width × depth) ÷ 2) and (least fee - (-2))',
				'  solves for charge',
				'Deposit',
				'  deposit = 12.5% of charge',
				'  solves for deposit',
			])
		})

		it('writes each deduction with its conclusion, its premises, and its confidence below 1', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			expect(renderAccount(narrator.describe(buildWorkshopFacts()), { detail: 'full' })).toBe(
				[
					'Booking facts',
					'Staffing',
					'  ?room is staffed, when ?room is booked',
					'Cleaning',
					'  ?room is cleaned, when ?room is staffed',
					'Closing',
					'  ?room is closed, when ?room is cleaned',
				].join('\n'),
			)
			const guide = narrator.describe(buildWorkshopKin())
			expect(renderAccount(guide, { detail: 'full' }).split('\n')).toEqual([
				'Workshop kin',
				'Grandparents',
				'  A parent of a parent.',
				'  ?x is a grandparent of ?z, when ?x is a parent of ?y and ?y is a parent of ?z',
				'  confidence: 95%',
				'Welcome',
				'  ?x is wELCOME, when ?x is a grandparent of ?z and wOrkshop tier is gold',
			])
			expect(guide.lines[1]?.lines.map(({ source }) => source)).toEqual([
				{},
				{ deduction: 'grandparent' },
				{ deduction: 'grandparent' },
			])
		})

		it('states no conclusion of a deduction with no premises, because the engine concludes none', () => {
			const deductions = [
				createDeduction('i', [], createFact('c', 'ready', ['hall']), { name: 'I' }),
			]
			const narrator = new Narrator({
				glossary: { labels: {}, predicates: { ready: '{{1}} is ready' } },
			})
			for (const strategy of ['forward', 'backward'] as const) {
				const definition = createDeductiveDefinition('d', 'D', [], deductions, { strategy })
				expect(createDeductiveReasoner().reason({}, definition)).toMatchObject({
					success: false,
					derived: [],
				})
				expect(renderAccount(narrator.describe(definition))).toBe('D\nI')
			}
		})

		it('words every connective, under not, and nested', () => {
			const a = createAtom('a', 'equals', 'x')
			const b = createAtom('b', 'above', 2)
			const c = createAtom('c', 'not', 'z')
			const cases = [
				[a, 'a is x'],
				[createCompound('not', [a]), 'a is not x'],
				[createCompound('not', [c]), 'c is z'],
				[createCompound('not', [b]), 'b is not more than 2'],
				[createCompound('and', [a, b, c]), 'a is x, b is more than 2, and c is not z'],
				[createCompound('or', [a, b]), 'a is x or b is more than 2'],
				[createCompound('implies', [a, b]), 'a is not x or b is more than 2'],
				[createCompound('xor', [a, b]), 'either a is x or b is more than 2, but not both'],
				[
					createCompound('not', [createCompound('and', [a, b])]),
					'not (a is x and b is more than 2)',
				],
				[createCompound('not', [createCompound('or', [a, b])]), 'not (a is x or b is more than 2)'],
				[
					createCompound('not', [createCompound('implies', [a, b])]),
					'a is x and b is not more than 2',
				],
				[
					createCompound('not', [
						createCompound('implies', [
							createCompound('or', [a, b]),
							createCompound('and', [b, c]),
						]),
					]),
					'(a is x or b is more than 2) and not (b is more than 2 and c is not z)',
				],
				[
					createCompound('or', [createCompound('not', [createCompound('implies', [a, b])]), c]),
					'(a is x and b is not more than 2) or c is not z',
				],
				[
					createCompound('implies', [createCompound('not', [a]), createCompound('or', [b, c])]),
					'a is x or (b is more than 2 or c is not z)',
				],
				[
					createCompound('implies', [createCompound('implies', [a, b]), c]),
					'(a is x and b is not more than 2) or c is not z',
				],
				[
					createCompound('not', [createCompound('xor', [a, b])]),
					'not (either a is x or b is more than 2, but not both)',
				],
				[createCompound('not', [createCompound('not', [a])]), 'a is x'],
				[
					createCompound('not', [createCompound('not', [createCompound('or', [a, b])])]),
					'a is x or b is more than 2',
				],
				[
					createCompound('and', [createCompound('or', [a, b]), c]),
					'(a is x or b is more than 2) and c is not z',
				],
				[
					createCompound('or', [createCompound('not', [createCompound('and', [a, b])]), c]),
					'not (a is x and b is more than 2) or c is not z',
				],
				[
					createCompound('implies', [createCompound('and', [a, b]), createCompound('not', [c])]),
					'not (a is x and b is more than 2) or c is z',
				],
				[
					createCompound('xor', [createCompound('implies', [a, b]), c]),
					'either (a is not x or b is more than 2) or c is not z, but not both',
				],
				[createCompound('and', [createCompound('or', [a])]), 'a is x'],
				[createCompound('not', [createCompound('and', [a])]), 'a is not x'],
			] as const
			for (const [premise, condition] of cases) {
				const definition = createLogicalDefinition('d', 'D', [
					createRule('r', [premise], createAtom('x', 'equals', true), { name: 'Rule' }),
				])
				expect(renderAccount(new Narrator().describe(definition))).toBe(
					`D\nRule\n  applies when ${condition}`,
				)
			}
			const several = createLogicalDefinition('d', 'D', [
				createRule('r', [createCompound('or', [a, b]), c], createAtom('x', 'equals', true), {
					name: 'Rule',
				}),
			])
			expect(renderAccount(new Narrator().describe(several))).toBe(
				'D\nRule\n  applies when (a is x or b is more than 2) and c is not z',
			)
		})

		// Each condition's words are read as a truth table over the four assignments of two checks,
		// written out by hand, and held to the state the engine gives the rule.
		it.each([
			['implies', false, 'a is not true or b is true', ['met', 'unmet', 'met', 'met']],
			['implies', true, 'a is true and b is not true', ['unmet', 'met', 'unmet', 'unmet']],
			[
				'xor',
				false,
				'either a is true or b is true, but not both',
				['unmet', 'met', 'met', 'unmet'],
			],
			[
				'xor',
				true,
				'not (either a is true or b is true, but not both)',
				['met', 'unmet', 'unmet', 'met'],
			],
		] as const)(
			'words %s (under not: %s) as what makes the rule apply',
			(operator, negated, condition, states) => {
				const plain = createCompound(operator, [
					createAtom('a', 'equals', true),
					createAtom('b', 'equals', true),
				])
				const definition = createLogicalDefinition('d', 'D', [
					createRule(
						'r',
						[negated ? createCompound('not', [plain]) : plain],
						createAtom('x', 'equals', true),
						{ name: 'Rule' },
					),
				])
				expect(requireValue(new Narrator().describe(definition).lines[1]).summary).toBe(
					`Rule applies when ${condition}`,
				)
				const assignments = [
					[true, true],
					[true, false],
					[false, true],
					[false, false],
				] as const
				const read = assignments.map(([a, b]) => {
					const result = REASON.reason({ a, b }, definition)
					if (!isLogicalResult(result)) throw new Error('Expected a logical result')
					return result.conclusion
				})
				expect(read).toEqual(states)
			},
		)

		it('words a condition for every generated tree', () => {
			const wrong = buildExpressionTrees().flatMap((definition) => {
				const rule = requireValue(definition.rules[0])
				const text = requireValue(SHIPPED.describe(definition).lines[1]).summary
				const opening = `${rule.name} applies when `
				return text.startsWith(opening) && text.length > opening.length ? [] : [definition.id]
			})
			expect(wrong).toEqual([])
		})

		it('prints every member of a list in a condition, whatever the limit', () => {
			const definition = createLogicalDefinition('d', 'D', [
				createRule(
					'region',
					[createAtom('region', 'any', ['north', 'south', 'east', 'west', 'central'])],
					createAtom('region.ok', 'equals', true),
					{ name: 'Served region' },
				),
				createRule(
					'code',
					[createAtom('code', 'none', [1, 2, 3, 4, 5, 6])],
					createAtom('code.ok', 'equals', true),
					{ name: 'Allowed code' },
				),
				createRule(
					'empty',
					[createAtom('code', 'any', [])],
					createAtom('empty.ok', 'equals', true),
					{ name: 'Empty list' },
				),
				createRule(
					'nothing',
					[createAtom('code', 'any', [null])],
					createAtom('nothing.ok', 'equals', true),
					{ name: 'Null list' },
				),
			])
			const expected = [
				'D',
				'Served region',
				'  applies when Region is one of north, south, east, west, or central',
				'Allowed code',
				'  applies when Code is not one of 1, 2, 3, 4, 5, or 6',
				'Empty list',
				'  applies when Code is one of []',
				'Null list',
				'  applies when Code is one of none',
			]
			const glossary = { labels: { region: 'Region', code: 'Code' } }
			for (const list of [0, 4, 30]) {
				const narrator = new Narrator({ glossary, lexicon: { limits: { list } } })
				expect(
					renderAccount(narrator.describe(definition), { detail: 'full' }).split('\n'),
				).toEqual(expected)
			}
			const guide = new Narrator({ glossary: WORKSHOP_GLOSSARY }).describe(buildWorkshopRules())
			expect(WORKSHOP_RESTRICTED.filter((name) => !guide.lines[1]?.summary.includes(name))).toEqual(
				[],
			)
		})

		it("quotes a list's members where one holds a joining text, and no other list", () => {
			const cases = [
				[['Paris, France', 'Rome, Italy'], '"Paris, France" or "Rome, Italy"'],
				[['Paris, France', 'Rome'], '"Paris, France" or "Rome"'],
				[['Paris', 'Rome', 'Oslo'], 'Paris, Rome, or Oslo'],
				[['salt and pepper', 'sugar'], 'salt and pepper or sugar'],
				[['salt or pepper', 'sugar'], '"salt or pepper" or "sugar"'],
				[['Paris, Rome'], '"Paris, Rome"'],
				[['Paris'], 'Paris'],
				[['or else', 'sugar'], '"or else" or "sugar"'],
				[['color', 'anchor'], 'color or anchor'],
				[['a, b', 5, true, null, ''], '"a, b", "5", "true", "none", or ""'],
				[['a', ''], 'a or ""'],
				[[], '[]'],
			] as const
			for (const [list, text] of cases) {
				const definition = createLogicalDefinition('d', 'D', [
					createRule('r', [createAtom('place', 'any', list)], createAtom('x', 'equals', true), {
						name: 'R',
					}),
				])
				const guide = new Narrator({ glossary: { labels: { place: 'Place' } } }).describe(
					definition,
				)
				expect(guide.lines[1]?.summary).toBe(`R applies when Place is one of ${text}`)
				expect(guide.lines[1]?.lines[0]?.text).toBe(`applies when Place is one of ${text}`)
			}
			expect(new Narrator().value('place', ['Paris, France', 'Rome'])).toBe(
				'"Paris, France" and "Rome"',
			)
			expect(new Narrator().value('place', ['salt or pepper', 'sugar'])).toBe(
				'salt or pepper and sugar',
			)
			const marked = new Narrator({ lexicon: { frames: { 'value.quoted': '«{{value}}»' } } })
			expect(marked.value('place', ['a, b', 'c'])).toBe('«a, b» and «c»')
			expect(marked.value('place', ['a', ''])).toBe('a and «»')
			expect(marked.value('place', ' ')).toBe('« »')
			expect(marked.label('')).toBe('«»')
			expect(marked.explain({ text: ' ', start: 0, end: 1, reason: 'unanchored' })).toBe(
				'« » was not taken, because it could not be tied to a value',
			)
			const unnamed = createLogicalDefinition('', '', [
				createRule('', [createAtom('a', 'equals', 'b')], createAtom('x', 'equals', true), {
					name: ' ',
				}),
			])
			expect(marked.describe(unnamed).lines.map((line) => line.text)).toEqual(['«»', '«»'])
			const read = createLogicalReasoner().reason({ a: 'b' }, unnamed)
			expect([marked.describe(unnamed).name, marked.narrate(unnamed, read).name]).toEqual([
				'«»',
				'«»',
			])
		})

		it('quotes every member where one holds a mark of the quote, and writes a backslash before each mark and backslash', () => {
			const cases = [
				[['"a', 'b"'], '"\\"a" and "b\\""'],
				[['x", "y'], '"x\\", \\"y"'],
				[['a\\', 'b"'], '"a\\\\" and "b\\""'],
				[['a\\', 'b'], 'a\\ and b'],
				[['', '"'], '"" and "\\""'],
				[['say "hi"', 5], '"say \\"hi\\"" and "5"'],
			] as const
			for (const [list, text] of cases) {
				expect(new Narrator().value('place', list)).toBe(text)
			}
			const marked = new Narrator({ lexicon: { frames: { 'value.quoted': '«{{value}}»' } } })
			expect(marked.value('place', ['a"', 'b'])).toBe('a" and b')
			expect(marked.value('place', ['a»', 'b"'])).toBe('«a\\»» and «b"»')
			const doubled = new Narrator({ lexicon: { frames: { 'value.quoted': '<<{{value}}>>' } } })
			expect(doubled.value('place', ['a >> b', 'c>'])).toBe('<<a \\>> b>> and <<c\\>>>')
		})

		it('reads each list back to its members, in four languages, under four quotes, in a fact, a condition, and a value', () => {
			// Each locale's joining texts, written out by hand, longest first.
			const locales = [
				['en-US', [', or ', ' or ', ', '], [', and ', ' and ', ', ']],
				['de-DE', [' oder ', ', '], [' und ', ', ']],
				['es-ES', [' o ', ' u ', ', '], [' y ', ' e ', ', ']],
				['ja-JP', ['、または', 'または', '、'], ['、']],
			] as const
			const misread = locales.flatMap(([locale, either, every]) =>
				QUOTE_FRAMES.flatMap(([frame, open, close]) => {
					const narrator = new Narrator({
						locale,
						lexicon: { frames: { 'value.quoted': frame }, limits: { list: 40 } },
					})
					const texts = QUOTED_LISTS.map((list) => {
						const rule = createRule(
							'r',
							[createAtom('kind', 'any', list)],
							createAtom('x', 'equals', true),
							{ name: 'R' },
						)
						const definition = createLogicalDefinition('d', 'D', [rule])
						const account = narrator.narrate(definition, REASON.reason({ kind: 'z' }, definition))
						const condition = narrator.describe(definition).lines[1]?.lines[0]?.text ?? ''
						const fact = account.lines[0]?.lines[0]?.text ?? ''
						return [condition, fact].map((text) => text.split(/ is (?:not )?one of /u).at(-1) ?? '')
					})
					const values = QUOTED_LISTS.map((list) => narrator.value('kind', list))
					expect(new Set(texts.map(([condition]) => condition)).size).toBe(QUOTED_LISTS.length)
					expect(new Set(values).size).toBe(QUOTED_LISTS.length)
					return QUOTED_LISTS.flatMap((list, index) => {
						const read = [
							...(texts[index] ?? []).map((text) => parseListText(text, either, open, close)),
							parseListText(values[index] ?? '', every, open, close),
						]
						return read.every((members) => canonicalize(members) === canonicalize(list))
							? []
							: [[locale, frame, list, read]]
					})
				}),
			)
			expect(misread).toEqual([])
		})

		it('keeps every member recoverable, whatever the length, the operator, the locale, or the document', () => {
			// Each locale's joining texts, written out by hand, longest first.
			const locales = [
				['en-US', /, or | or |, /u, ', '],
				['de-DE', / oder |, /u, ' oder '],
				['es-ES', / o | u |, /u, ' o '],
				['ja-JP', /、または|または|、/u, '、'],
			] as const
			for (const [locale, joins, join] of locales) {
				const narrator = new Narrator({ locale, lexicon: { limits: { list: 40 } } })
				for (const length of [1, 2, 3, 40]) {
					const plain = Array.from({ length }, (_, index) => `m${String(index)}`)
					const held = plain.map((member, index) => (index === 0 ? `${member}${join}x` : member))
					for (const operator of ['any', 'none'] as const) {
						for (const members of [plain, held]) {
							const atom = createAtom('kind', operator, members)
							const definition = createLogicalDefinition('d', 'D', [
								createRule('r', [atom], createAtom('x', 'equals', true), { name: 'R' }),
								createRule('s', [createCompound('not', [atom])], createAtom('y', 'equals', true), {
									name: 'S',
								}),
							])
							const result = REASON.reason({ kind: 'z' }, definition)
							const guide = narrator.describe(definition)
							const account = narrator.narrate(definition, result)
							const texts = [
								...guide.lines.slice(1).map((line) => line.lines[0]?.text ?? ''),
								...account.lines.slice(1).map((line) => line.lines[0]?.text ?? ''),
							]
							expect(texts).toHaveLength(4)
							for (const text of texts) {
								const list = text.split(/ is (?:not )?one of /u).at(-1) ?? ''
								const quoted = [...list.matchAll(/"([^"]*)"/gu)].map((match) => match[1])
								expect(quoted.length > 0).toBe(members === held)
								expect(members === held ? quoted : list.split(joins)).toEqual(members)
							}
						}
					}
				}
			}
		})

		it('joins a list as a disjunction, grouped where it stands inside another condition', () => {
			const region = createAtom('region', 'any', ['north', 'south'])
			const lone = createAtom('region', 'none', ['north'])
			const code = createAtom('code', 'equals', 5)
			const cases = [
				[[region], 'region is one of north or south'],
				[[createCompound('not', [region])], 'region is not one of north or south'],
				[[region, code], '(region is one of north or south) and code is 5'],
				[[createCompound('or', [region, code])], '(region is one of north or south) or code is 5'],
				[
					[createCompound('or', [createCompound('not', [region]), code])],
					'(region is not one of north or south) or code is 5',
				],
				[[createCompound('or', [lone, code])], 'region is not one of north or code is 5'],
			] as const
			for (const [premises, condition] of cases) {
				const definition = createLogicalDefinition('d', 'D', [
					createRule('r', premises, createAtom('x', 'equals', true), { name: 'R' }),
				])
				expect(new Narrator().describe(definition).lines[1]?.summary).toBe(
					`R applies when ${condition}`,
				)
			}
		})

		it('words every comparison holding and failing', () => {
			const cases = [
				['equals', 5, 'n is 5', 'n is not 5'],
				['not', 5, 'n is not 5', 'n is 5'],
				['above', 5, 'n is more than 5', 'n is not more than 5'],
				['below', 5, 'n is less than 5', 'n is not less than 5'],
				['from', 5, 'n is at least 5', 'n is less than 5'],
				['to', 5, 'n is at most 5', 'n is more than 5'],
				['any', [5, 7], 'n is one of 5 or 7', 'n is not one of 5 or 7'],
				['none', [5, 7], 'n is not one of 5 or 7', 'n is one of 5 or 7'],
				['between', [5, 7], 'n is in the range 5 to 7', 'n is outside the range 5 to 7'],
				['outside', [5, 7], 'n is outside the range 5 to 7', 'n is in the range 5 to 7'],
				[
					'any',
					[1, 2, 3, 4, 5],
					'n is one of 1, 2, 3, 4, or 5',
					'n is not one of 1, 2, 3, 4, or 5',
				],
				[
					'none',
					[1, 2, 3, 4, 5],
					'n is not one of 1, 2, 3, 4, or 5',
					'n is one of 1, 2, 3, 4, or 5',
				],
				['any', [], 'n is one of []', 'n is not one of []'],
			] as const
			for (const [operator, expected, holds, fails] of cases) {
				const atom = createAtom('n', operator, expected)
				const definition = createLogicalDefinition('d', 'D', [
					createRule('r', [atom], createAtom('x', 'equals', true), { name: 'R' }),
					createRule('s', [createCompound('not', [atom])], createAtom('y', 'equals', true), {
						name: 'S',
					}),
				])
				expect(renderAccount(new Narrator().describe(definition)).split('\n')).toEqual([
					'D',
					'R',
					`  applies when ${holds}`,
					'S',
					`  applies when ${fails}`,
				])
			}
		})

		it('words a derived key as the rules that bear on it', () => {
			const definition = createLogicalDefinition('d', 'D', [
				createRule('gold', [createAtom('a', 'equals', 1)], createAtom('tier', 'equals', 'gold'), {
					name: 'Gold',
				}),
				createRule('gilt', [createAtom('b', 'equals', 1)], createAtom('tier', 'equals', 'gold'), {
					name: 'Gilt',
				}),
				createRule('tin', [createAtom('c', 'equals', 1)], createAtom('tier', 'equals', 'tin'), {
					name: 'Tin',
				}),
				createRule('r1', [createAtom('tier', 'equals', 'tin')], createAtom('x1', 'equals', true), {
					name: 'R1',
				}),
				createRule('r2', [createAtom('tier', 'equals', 'gold')], createAtom('x2', 'equals', true), {
					name: 'R2',
				}),
				createRule('r3', [createAtom('tier', 'not', 'gold')], createAtom('x3', 'equals', true), {
					name: 'R3',
				}),
				createRule(
					'r4',
					[createCompound('not', [createAtom('tier', 'any', ['gold', 'tin'])])],
					createAtom('x4', 'equals', true),
					{ name: 'R4' },
				),
				createRule('r5', [createAtom('tier', 'equals', 'lead')], createAtom('x5', 'equals', true), {
					name: 'R5',
				}),
				createRule(
					'r6',
					[createAtom('tier', 'equals', 'gold'), createAtom('a', 'equals', 1)],
					createAtom('x6', 'equals', true),
					{ name: 'R6' },
				),
			])
			const summaries = new Narrator().describe(definition).lines.map((line) => line.summary)
			expect(summaries.slice(4)).toEqual([
				'R1 applies when Tin applies',
				'R2 applies when Gold applies or Gilt applies',
				'R3 applies when Gold does not apply and Gilt does not apply',
				'R4 applies when Gold does not apply, Gilt does not apply, and Tin does not apply',
				'R5 applies when tier is lead',
				'R6 applies when (Gold applies or Gilt applies) and a is 1',
			])
		})

		it('leaves a disabled rule out, and prints an id where a name is blank', () => {
			const definition = createLogicalDefinition('loan', '', [
				createRule('adult', [createAtom('age', 'from', 18)], createAtom('adult', 'equals', true), {
					name: ' ',
				}),
				createRule('off', [createAtom('age', 'from', 18)], createAtom('off', 'equals', true), {
					name: 'Off',
					enabled: false,
				}),
			])
			const account = new Narrator().describe(definition)
			expect(account.name).toBe('loan')
			expect(renderAccount(account, { detail: 'full' })).toBe(
				'loan\nadult\n  applies when age is at least 18',
			)
			expect(account.lines.flatMap((line) => line.gaps)).toEqual([
				{ word: 'name', part: 'definition', id: 'loan' },
				{ word: 'name', part: 'rule', id: 'adult' },
				{ word: 'label', field: 'age' },
				{ word: 'unit', field: 'age' },
			])
		})
	})

	describe('narrate', () => {
		it('writes the verdict, the count, and each rule, at three levels of detail', () => {
			const definition = buildWorkshopRules()
			const held = requireValue(WORKSHOP_SUBJECTS.held)
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(
				definition,
				REASON.reason(held.subject, definition),
			)
			expect(account).toMatchObject({ id: 'workshop', name: 'Workshop booking', success: true })
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual(WORKSHOP_HELD_FULL)
			expect(renderAccount(account, { detail: 'reasons' }).split('\n')).toEqual(
				WORKSHOP_HELD_FULL.slice(0, 8),
			)
			expect(renderAccount(account)).toBe(renderAccount(account, { detail: 'reasons' }))
			expect(renderAccount(account, { detail: 'line' })).toBe(WORKSHOP_HELD_LINE)
			const approval = account.lines.findLast((line) => line.source.rule === 'approve')
			expect(approval?.summary).toBe(
				WORKSHOP_HELD_LINE.replace('Workshop booking holds', 'Approval applies'),
			)
		})

		it('prints no fact twice, at any detail', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const rules = buildWorkshopRules()
			const gates = buildWorkshopGates()
			const runs = [
				...Object.values(WORKSHOP_SUBJECTS).map(({ subject }) => [rules, subject] as const),
				...Object.values(WORKSHOP_GATES).map(({ subject }) => [gates, subject] as const),
			]
			for (const [definition, subject] of runs) {
				const account = narrator.narrate(definition, REASON.reason(subject, definition))
				const facts = renderAccount(account, { detail: 'full' })
					.split('\n')
					.filter((text) => / is /.test(text))
					.map((text) => text.trim())
				expect(facts).toEqual([...new Set(facts)])
			}
		})

		it('cites the facts that decided a rule that does not apply', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const definition = buildWorkshopRules()
			const loud = requireValue(WORKSHOP_SUBJECTS.loud)
			const neither = requireValue(WORKSHOP_SUBJECTS.neither)
			const accounts = [loud, neither].map(({ subject }) =>
				narrator.narrate(definition, REASON.reason(subject, definition)),
			)
			expect(accounts.map((account) => renderAccount(account, { detail: 'line' }))).toEqual([
				'Workshop booking does not hold, because Quiet activity does not apply (noise level is 55, which is more than 40)',
				'Workshop booking does not hold, because Trusted booker does not apply (wOrkshop tier is silver, which is not gold; and booking score is 400, which is less than 700)',
			])
			expect(accounts.map((account) => renderAccount(account).split('\n'))).toEqual([
				[
					'Workshop booking does not hold',
					'  Quiet activity does not apply',
					'    noise level is 55, which is more than 40',
				],
				[
					'Workshop booking does not hold',
					'  Trusted booker does not apply',
					'    wOrkshop tier is silver, which is not gold',
					'    booking score is 400, which is less than 700',
				],
			])
		})

		it('gives at most the limit of reasons, then how many more', () => {
			const definition = createLogicalDefinition('d', 'D', [
				createRule(
					'r',
					['a', 'b', 'c', 'd', 'e'].map((field) => createAtom(field, 'above', 0)),
					createAtom('x', 'equals', true),
				),
			])
			const result = REASON.reason({ a: 1, b: 2, c: 3, d: 4, e: 5 }, definition)
			const accounts = [1, 2, 5].map((reasons) =>
				new Narrator({
					lexicon: {
						limits: { reasons },
						joins: { reasons: ' / ', last: ' + ' },
						frames: { 'reason.more': '{{count}} others' },
						comparisons: { above: { holds: 'tops' } },
					},
				}).narrate(definition, result),
			)
			expect(accounts.map((account) => account.lines[0]?.summary)).toEqual([
				'D holds, because a is 1, which tops 0 + 4 others',
				'D holds, because a is 1, which tops 0 / b is 2, which tops 0 + 3 others',
				'D holds, because a is 1, which tops 0 / b is 2, which tops 0 / c is 3, which tops 0 / d is 4, which tops 0 + e is 5, which tops 0',
			])
			expect(accounts.map((account) => account.lines[0]?.lines.length)).toEqual([5, 5, 5])
		})

		it('prints a short list in full, and counts one past the limit and one that is empty', () => {
			const narrator = new Narrator({ lexicon: { limits: { list: 2 } } })
			const definition = createLogicalDefinition('list', 'List', [
				createRule(
					'two',
					[createAtom('kind', 'any', ['a', 'b'])],
					createAtom('x', 'equals', true),
					{
						name: 'Two',
					},
				),
				createRule(
					'three',
					[createAtom('kind', 'none', ['a', 'b', 'c'])],
					createAtom('y', 'equals', true),
					{ name: 'Three' },
				),
			])
			const texts = renderAccount(
				narrator.narrate(definition, REASON.reason({ kind: 'z' }, definition)),
				{ detail: 'full' },
			).split('\n')
			expect(texts).toEqual([
				'Rules of List that apply: 1 of 2',
				'Three applies',
				'  kind is z, which is not one of the 3 listed',
				'Two does not apply',
				'  kind is z, which is not one of a or b',
			])
		})

		it('writes every comparison both ways', () => {
			const narrator = new Narrator()
			const facts = [
				['equals', 5, 5, 'n is 5'],
				['equals', 5, 6, 'n is 6, which is not 5'],
				['not', 5, 6, 'n is 6, which is not 5'],
				['not', 5, 5, 'n is 5'],
				['above', 5, 6, 'n is 6, which is more than 5'],
				['above', 5, 5, 'n is 5, which is not more than 5'],
				['below', 5, 4, 'n is 4, which is less than 5'],
				['below', 5, 5, 'n is 5, which is not less than 5'],
				['from', 5, 5, 'n is 5, which is at least 5'],
				['from', 5, 4, 'n is 4, which is less than 5'],
				['to', 5, 5, 'n is 5, which is at most 5'],
				['to', 5, 6, 'n is 6, which is more than 5'],
				['any', [5, 7], 5, 'n is 5, which is one of 5 or 7'],
				['any', [5, 7], 6, 'n is 6, which is not one of 5 or 7'],
				['none', [5, 7], 6, 'n is 6, which is not one of 5 or 7'],
				['none', [5, 7], 5, 'n is 5, which is one of 5 or 7'],
				['between', [5, 7], 5, 'n is 5, which is in the range 5 to 7'],
				['between', [5, 7], 8, 'n is 8, which is outside the range 5 to 7'],
				['outside', [5, 7], 8, 'n is 8, which is outside the range 5 to 7'],
				['outside', [5, 7], 5, 'n is 5, which is in the range 5 to 7'],
			] as const
			for (const [operator, expected, actual, text] of facts) {
				const definition = createLogicalDefinition('d', 'D', [
					createRule('r', [createAtom('n', operator, expected)], createAtom('x', 'equals', true)),
				])
				const account = narrator.narrate(definition, REASON.reason({ n: actual }, definition))
				expect(account.lines[0]?.lines.map((line) => line.text)).toEqual([text])
			}
			expect([...new Set(facts.map(([operator]) => operator))]).toEqual([...COMPARISONS])
		})

		it('states a boolean and a null by what they are', () => {
			const definition = createLogicalDefinition('d', 'D', [
				createRule(
					'r',
					[
						createCompound('or', [
							createAtom('paid', 'equals', true),
							createAtom('owner', 'not', null),
						]),
					],
					createAtom('x', 'equals', true),
				),
			])
			const account = new Narrator().narrate(
				definition,
				REASON.reason({ paid: false, owner: null }, definition),
			)
			expect(account.lines[0]?.summary).toBe(
				'D does not hold, because paid is false, and must be true; and owner is none',
			)
		})

		it('chases each derived key once, so a cycle of rules ends', () => {
			const definition = createLogicalDefinition('loop', 'Loop', [
				createRule('p', [createAtom('q', 'equals', true)], createAtom('p', 'equals', true), {
					name: 'First rule',
				}),
				createRule('q', [createAtom('p', 'equals', true)], createAtom('q', 'equals', true), {
					name: 'Second rule',
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({}, definition))
			expect(renderAccount(account).split('\n')).toEqual([
				'Loop does not hold',
				'  First rule does not apply',
				'    Second rule does not apply',
			])
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'Loop does not hold, because First rule does not apply (Second rule does not apply)',
			)
		})

		it('cites the rule that concluded a key, and every rule when none did', () => {
			const definition = createLogicalDefinition('either', 'Either', [
				createRule('a', [createAtom('a', 'equals', 1)], createAtom('ok', 'equals', true), {
					name: 'By a',
				}),
				createRule('b', [createAtom('b', 'equals', 1)], createAtom('ok', 'equals', true), {
					name: 'By b',
				}),
				createRule('c', [createAtom('ok', 'equals', true)], createAtom('done', 'equals', true), {
					name: 'Done',
				}),
			])
			const narrator = new Narrator()
			expect(
				narrator.narrate(definition, REASON.reason({ a: 2, b: 1 }, definition)).lines[0]?.summary,
			).toBe('Either holds, because By b applies (b is 1)')
			expect(
				narrator.narrate(definition, REASON.reason({ a: 2, b: 2 }, definition)).lines[0]?.summary,
			).toBe(
				'Either does not hold, because By a does not apply (a is 2, which is not 1); and By b does not apply (b is 2, which is not 1)',
			)
		})

		it('grows with the rules of a chain, not with their square', () => {
			const definition = createLogicalDefinition(
				'chain',
				'Chain',
				Array.from({ length: 200 }, (_, index) =>
					createRule(
						`r${String(index)}`,
						[createAtom(index === 0 ? 'seed' : `k${String(index - 1)}`, 'equals', true)],
						createAtom(`k${String(index)}`, 'equals', true),
					),
				),
				{ depth: 500 },
			)
			const account = new Narrator().narrate(definition, REASON.reason({ seed: true }, definition))
			expect(account.success).toBe(true)
			expect(renderAccount(account, { detail: 'full' }).split('\n').length).toBe(402)
			expect(renderAccount(account).split('\n').length).toBe(201)
			expect(account.lines[0]?.summary).toBe('Chain holds, because r198 applies (r197 applies)')
		})

		it('prints a rule without reasons when its result does not answer it', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('r', [createAtom('age', 'from', 18)], createAtom('x', 'equals', true), {
					name: 'Adult',
				}),
			])
			const result = REASON.reason({ age: 30 }, definition)
			if (!isLogicalResult(result)) throw new Error('Expected a logical result')
			const [rule] = result.rules
			const narrator = new Narrator()
			const altered: readonly LogicalResult[] = [
				{ ...result, conclusion: 'unmet', rules: [{ ...requireValue(rule), state: 'unmet' }] },
				{ ...result, rules: [{ ...requireValue(rule), premises: ['unmet'] }] },
				{ ...result, rules: [{ ...requireValue(rule), checks: [] }] },
				{
					...result,
					rules: [
						{
							...requireValue(rule),
							checks: [{ check: createCheck('other', 'from', 18), state: 'met', actual: 30 }],
						},
					],
				},
			]
			expect(altered.map((entry) => renderAccount(narrator.narrate(definition, entry)))).toEqual([
				'Loan does not hold',
				'Loan holds',
				'Loan holds',
				'Loan holds',
			])
		})

		it('prints a rule id and its gap when the definition holds no such rule', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('r', [createAtom('age', 'from', 18)], createAtom('x', 'equals', true)),
			])
			const other = createLogicalDefinition('e', 'Other', [])
			const account = new Narrator().narrate(other, REASON.reason({ age: 30 }, definition))
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'Rules of Other that apply: 1 of 1',
				'r applies',
			])
			expect(account.lines[0]?.summary).toBe('Rules of Other that apply: 1 of 1 (r)')
			expect(account.lines[0]?.gaps).toEqual([{ word: 'name', part: 'rule', id: 'r' }])
			expect(account.lines[1]?.gaps).toEqual([{ word: 'name', part: 'rule', id: 'r' }])
		})

		it('counts no rule when no rule is enabled', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('r', [createAtom('age', 'from', 18)], createAtom('x', 'equals', true), {
					enabled: false,
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({ age: 30 }, definition))
			expect(renderAccount(account, { detail: 'full' })).toBe('Rules of Loan that apply: 0 of 0')
			expect(renderAccount(account, { detail: 'line' })).toBe('Rules of Loan that apply: 0 of 0')
		})

		it('counts independent rules, names those that apply, and gives their facts as its reasons', () => {
			const definition = buildWorkshopGates()
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const dawn = requireValue(WORKSHOP_GATES.dawn)
			const account = narrator.narrate(definition, REASON.reason(dawn.subject, definition))
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'Rules of Booking gates that apply: 2 of 5 (Early start and Loud activity)',
			)
			expect(renderAccount(account).split('\n')).toEqual([
				'Rules of Booking gates that apply: 2 of 5',
				'Early start applies',
				'  start hour is 9, which is less than 10',
				'Loud activity applies',
				'  noise level is 40.5, which is more than 40',
			])
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'Rules of Booking gates that apply: 2 of 5',
				'Early start applies',
				'  start hour is 9, which is less than 10',
				'Loud activity applies',
				'  noise level is 40.5, which is more than 40',
				'High cost does not apply',
				'  cost is $1,000.00, which is not more than $1,250.00',
				'Visiting booker does not apply',
				'  wOrkshop tier is gold, which is not guest',
				'Large party does not apply',
				'  guest count is 8, which is not more than 30',
			])
			expect(account.lines[0]).toEqual({
				role: 'verdict',
				decisive: true,
				text: 'Rules of Booking gates that apply: 2 of 5',
				summary: 'Rules of Booking gates that apply: 2 of 5 (Early start and Loud activity)',
				source: {},
				gaps: [],
				lines: [],
			})
		})

		it('bounds the names a gates verdict gives, and says how many more', () => {
			const definition = buildWorkshopGates()
			const festival = requireValue(WORKSHOP_GATES.festival)
			const result = REASON.reason(festival.subject, definition)
			const lines = [undefined, 1, 5].map((reasons) =>
				renderAccount(
					new Narrator({
						glossary: WORKSHOP_GLOSSARY,
						...(reasons === undefined ? {} : { lexicon: { limits: { reasons } } }),
					}).narrate(definition, result),
					{ detail: 'line' },
				),
			)
			expect(lines).toEqual([
				'Rules of Booking gates that apply: 5 of 5 (Early start, Loud activity, High cost, Visiting booker, and 1 more)',
				'Rules of Booking gates that apply: 5 of 5 (Early start and 4 more)',
				'Rules of Booking gates that apply: 5 of 5 (Early start, Loud activity, High cost, Visiting booker, and Large party)',
			])
		})

		it('decides by the goal where the last enabled rule reads what another concludes', () => {
			const early = createRule(
				'early',
				[createAtom('start', 'below', 10)],
				createAtom('early', 'equals', true),
				{ name: 'Early' },
			)
			const staffed = createRule(
				'staffed',
				[createCompound('not', [createAtom('early', 'equals', true)])],
				createAtom('staffed', 'equals', true),
				{ name: 'Staffed' },
			)
			const loud = createRule(
				'loud',
				[createAtom('noise', 'above', 40)],
				createAtom('loud', 'equals', true),
				{ name: 'Loud' },
			)
			const narrator = new Narrator()
			const subject = { start: 9, noise: 50 }
			const texts = [
				[early, staffed],
				[early, staffed, loud],
				[early, staffed, { ...loud, enabled: false }],
				[early, { ...loud, enabled: false }],
				[{ ...early, enabled: false }, loud, staffed],
			].map((rules) => {
				const definition = createLogicalDefinition('d', 'Day', rules)
				return renderAccount(narrator.narrate(definition, REASON.reason(subject, definition)), {
					detail: 'line',
				})
			})
			expect(texts).toEqual([
				'Day does not hold, because Early applies (start is 9, which is less than 10)',
				'Rules of Day that apply: 2 of 3 (Early and Loud)',
				'Day does not hold, because Early applies (start is 9, which is less than 10)',
				'Day holds, because start is 9, which is less than 10',
				'Day gave no answer, because Staffed cannot be decided (early is not known, and must be true or false)',
			])
		})

		it('writes a value, each solution, and a count of facts as verdicts', () => {
			const narrator = new Narrator({
				glossary: {
					...WORKSHOP_GLOSSARY,
					values: { score: 'money' },
					units: { ...WORKSHOP_GLOSSARY.units, width: 'count' },
				},
			})
			const score = buildWorkshopScore()
			const gold = requireValue(WORKSHOP_SCORES.gold)
			expect(
				renderAccount(narrator.narrate(score, REASON.reason(gold.subject, score)), {
					detail: 'line',
				}),
			).toBe('Booking score: $165.00')
			const pair = createSymbolicDefinition('pair', 'Pair', [
				createEquation('w', createVariable('width'), createConstant(1200), 'width'),
				createEquation('d', createVariable('depth'), createConstant(10), 'depth'),
			])
			const solved = narrator.narrate(pair, REASON.reason({}, pair))
			expect(renderAccount(solved)).toBe(
				'width is 1,200\n  width = 1200\ndepth is 10\n  depth = 10',
			)
			expect(renderAccount(solved, { detail: 'line' })).toBe('width is 1,200\ndepth is 10')
			expect(solved.lines.map(({ source, lines }) => [source, lines[0]?.source])).toEqual([
				[{ equation: 'w' }, { equation: 'w' }],
				[{ equation: 'd' }, { equation: 'd' }],
			])
			const facts = createDeductiveDefinition(
				'facts',
				'Facts',
				[createFact('f', 'human', ['ada'])],
				[
					createDeduction(
						'mortal',
						[createFact('p', 'human', ['?x'])],
						createFact('c', 'mortal', ['?x']),
					),
				],
			)
			const derived = narrator.narrate(facts, REASON.reason({}, facts))
			expect(renderAccount(derived)).toBe('Facts derived: 1\nmortal(ada)')
			expect(renderAccount(derived, { detail: 'line' })).toBe('Facts derived: 1 (mortal(ada))')
		})

		it('nests the last equation of a target, and none a result has no equation of', () => {
			const narrator = new Narrator()
			const twice = createSymbolicDefinition('s', 'S', [
				createEquation('first', createVariable('x'), createConstant(1), 'x'),
				createEquation('last', createVariable('x'), createConstant(2), 'x'),
			])
			const result = REASON.reason({}, twice)
			expect(renderAccount(narrator.narrate(twice, result))).toBe('x is 2\n  x = 2')
			const other = createSymbolicDefinition('s', 'S', [])
			expect(renderAccount(narrator.narrate(other, result))).toBe('x is 2')
			expect(renderAccount(narrator.narrate(buildWorkshopFacts(), result))).toBe(
				'Booking facts gave no answer',
			)
		})

		it('writes a charge as its solutions, each with its own equation', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const charge = buildWorkshopCharge()
			const least = requireValue(WORKSHOP_CHARGES.least)
			expect(
				renderAccount(narrator.narrate(charge, REASON.reason(least.subject, charge))).split('\n'),
			).toEqual([
				'charge is $14.00',
				'  charge = the higher of ((width × depth) ÷ 2) and (least fee - (-2))',
				'deposit is $1.75',
				'  deposit = 12.5% of charge',
			])
		})

		it('prints a verdict for a symbolic result with no solution', () => {
			const result: SymbolicResult = {
				reasoning: 'symbolic',
				solutions: {},
				bindings: {},
				success: true,
				trace: [],
				refusals: [],
				faults: [],
				repairs: [],
				defaulted: [],
			}
			expect(
				renderAccount(new Narrator().narrate(createSymbolicDefinition('e', 'Empty', []), result)),
			).toBe('Empty gave no answer')
		})

		it('is deterministic across repeated calls', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const definition = buildWorkshopRules()
			const result = REASON.reason(WORKSHOP_BASE, definition)
			expect(narrator.narrate(definition, result)).toEqual(narrator.narrate(definition, result))
		})
	})

	describe('ownership', () => {
		const path = ['seat', 'free']
		// Validate stays off; nested objects inside subject and rules exercise deep ownership.
		const engine = createReason({
			validate: false,
			reasoners: [createLogicalReasoner(), createQuantitativeReasoner(), createSymbolicReasoner()],
		})
		const logical = createLogicalDefinition('d', 'D', [
			createRule(
				'first',
				[createAtom(path, 'any', ['a', 'b', 'c']), createAtom(['kind', 'flag'], 'equals', true)],
				createAtom('one', 'equals', true),
			),
			createRule(
				'second',
				[createAtom('one', 'equals', true), createAtom(['seat', 'cost'], 'above', 5)],
				createAtom('two', 'equals', true),
			),
		])
		const sheet = createQuantitativeDefinition('q', 'Q', [
			createFactorGroup('g', 'sum', [
				createFieldFactor('f', ['seat', 'cost']),
				createStaticFactor('s', 1, {
					checks: [{ field: path, operator: 'any', value: ['a', 'b'] }],
				}),
			]),
		])
		const solved = createSymbolicDefinition('s', 'S', [
			createEquation('e', createVariable('x'), createVariable('y'), 'x'),
		])
		const subject = { seat: { free: 'z', cost: 9 }, kind: { flag: true, deep: [1] } }
		const runs = [
			[logical, subject],
			[logical, { seat: { free: 'a', cost: 9 }, kind: { flag: true, deep: [1] } }],
			[logical, { seat: { free: 'a', cost: 'x' } }],
			[sheet, subject],
			[sheet, {}],
			[solved, {}],
		] as const

		it('shares no object between two accounts, or with the definition, the result, or the subject', () => {
			const narrator = new Narrator()
			for (const [definition, given] of runs) {
				const result = engine.reason(given, definition)
				const roots: readonly object[] = [
					definition,
					result,
					given,
					narrator.narrate(definition, result),
					narrator.narrate(definition, result),
					narrator.describe(definition),
					narrator.describe(definition),
					narrator.audit([definition]),
					narrator.audit([definition]),
				]
				const reached = roots.map((root) => {
					const nodes: object[] = [root]
					for (const node of nodes) nodes.push(...Object.values(node).filter(isObject))
					return new Set(nodes)
				})
				const shared = reached.slice(3).flatMap((nodes, index) =>
					reached
						.filter((others) => others !== nodes)
						.flatMap((others) => [...others].filter((node) => nodes.has(node)))
						.map((node) => [index, node]),
				)
				expect(shared).toEqual([])
			}
		})

		it('keeps the evidence of a line as it was, and a later account, whatever a caller writes to it', () => {
			const narrator = new Narrator()
			const result = engine.reason(subject, logical)
			const before = JSON.stringify(narrator.narrate(logical, result))
			const account = narrator.narrate(logical, result)
			const nodes: object[] = [account]
			for (const node of nodes) nodes.push(...Object.values(node).filter(isObject))
			for (const node of nodes) Reflect.deleteProperty(node, isArray(node) ? 0 : 'value')
			for (const node of nodes) Reflect.set(node, 'field', 'changed')
			expect(JSON.stringify(narrator.narrate(logical, result))).toBe(before)
			const line = narrator.narrate(logical, engine.reason(subject, logical)).lines[0]?.lines[0]
			expect(line?.lines[0]?.source).toEqual({
				check: { field: ['seat', 'free'], operator: 'any', value: ['a', 'b', 'c'] },
				result: {
					check: { field: ['seat', 'free'], operator: 'any', value: ['a', 'b', 'c'] },
					state: 'unmet',
					actual: 'z',
				},
			})
		})
	})

	describe('t1: a refused result states no value and names what it did not read', () => {
		it('names the missing field of a logical run, and counts nothing', () => {
			const definition = buildWorkshopRules()
			const nocost = requireValue(WORKSHOP_SUBJECTS.nocost)
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(
				definition,
				REASON.reason(nocost.subject, definition),
			)
			expect(account.success).toBe(false)
			const texts = renderAccount(account, { detail: 'full' }).split('\n')
			expect(texts.filter((text) => text.includes('that apply'))).toEqual([])
			expect(texts.at(-1)).toBe('Approval cannot be decided')
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'Workshop booking cannot be decided, because cost is not known, and must be a number',
			)
			expect(renderAccount(account)).toBe(
				'Workshop booking cannot be decided\n  cost is not known, and must be a number',
			)
		})

		it('names a field left unread through a derived key', () => {
			const definition = buildWorkshopRules()
			const nonoise = requireValue(WORKSHOP_SUBJECTS.nonoise)
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(
				definition,
				REASON.reason(nonoise.subject, definition),
			)
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'Workshop booking cannot be decided, because Quiet activity cannot be decided (noise level is not known, and must be a number)',
			)
			expect(renderAccount(account).split('\n')).toEqual([
				'Workshop booking cannot be decided',
				'  Quiet activity cannot be decided',
				'    noise level is not known, and must be a number',
			])
		})

		it('names every rule left unread when the last one was settled', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('a', [createAtom('income', 'above', 1)], createAtom('a', 'equals', true), {
					name: 'Income',
				}),
				createRule('b', [createAtom('debt', 'below', 9)], createAtom('b', 'equals', true), {
					name: 'Debt',
				}),
				createRule('c', [createAtom('age', 'from', 18)], createAtom('c', 'equals', true), {
					name: 'Age',
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({ age: 30 }, definition))
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'Loan gave no answer, because Income cannot be decided (income is not known, and must be a number); and Debt cannot be decided (debt is not known, and must be a number)',
			)
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'Loan gave no answer',
				'  Income cannot be decided',
				'    income is not known, and must be a number',
				'  Debt cannot be decided',
				'    debt is not known, and must be a number',
				'Age applies',
				'  age is 30, which is at least 18',
				'Income cannot be decided',
				'Debt cannot be decided',
			])
		})

		it('refuses a run without a goal, and names each rule left unread with its field', () => {
			const definition = buildWorkshopGates()
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const accounts = [WORKSHOP_GATES.noguests, WORKSHOP_GATES.nostart].map((entry) =>
				narrator.narrate(definition, REASON.reason(requireValue(entry).subject, definition)),
			)
			expect(accounts.map((account) => renderAccount(account, { detail: 'line' }))).toEqual([
				'Booking gates gave no answer, because Large party cannot be decided (guest count is not known, and must be a number)',
				'Booking gates gave no answer, because Early start cannot be decided (start hour is not known, and must be a number)',
			])
			expect(accounts.map((account) => renderAccount(account).split('\n'))).toEqual([
				[
					'Booking gates gave no answer',
					'  Large party cannot be decided',
					'    guest count is not known, and must be a number',
				],
				[
					'Booking gates gave no answer',
					'  Early start cannot be decided',
					'    start hour is not known, and must be a number',
				],
			])
			expect(renderAccount(requireValue(accounts[0]), { detail: 'full' }).split('\n')).toEqual([
				'Booking gates gave no answer',
				'  Large party cannot be decided',
				'    guest count is not known, and must be a number',
				'Early start applies',
				'  start hour is 9, which is less than 10',
				'Loud activity does not apply',
				'  noise level is 30, which is not more than 40',
				'High cost does not apply',
				'  cost is $1,000.00, which is not more than $1,250.00',
				'Visiting booker does not apply',
				'  wOrkshop tier is gold, which is not guest',
				'Large party cannot be decided',
			])
		})

		it('states a rule left unread beside a goal left unread', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('a', [createAtom('income', 'above', 1)], createAtom('a', 'equals', true), {
					name: 'Income',
				}),
				createRule('b', [createAtom('debt', 'below', 9)], createAtom('b', 'equals', true), {
					name: 'Debt',
				}),
				createRule('c', [createAtom('b', 'equals', true)], createAtom('c', 'equals', true), {
					name: 'Grant',
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({}, definition))
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'Loan cannot be decided, because Debt cannot be decided (debt is not known, and must be a number)',
			)
			expect(renderAccount(account).split('\n')).toEqual([
				'Loan cannot be decided',
				'  Debt cannot be decided',
				'    debt is not known, and must be a number',
				'Income cannot be decided',
				'  income is not known, and must be a number',
			])
		})

		it('gives no verdict of a goal settled beside a rule left unread', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('a', [createAtom('income', 'above', 1)], createAtom('a', 'equals', true), {
					name: 'Income',
				}),
				createRule('b', [createAtom('debt', 'below', 9)], createAtom('b', 'equals', true), {
					name: 'Debt',
				}),
				createRule('c', [createAtom('b', 'equals', true)], createAtom('c', 'equals', true), {
					name: 'Grant',
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({ debt: 1 }, definition))
			expect(renderAccount(account).split('\n')).toEqual([
				'Loan gave no answer',
				'  Income cannot be decided',
				'    income is not known, and must be a number',
			])
		})

		it('names two independent rules left unread', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('a', [createAtom('income', 'above', 1)], createAtom('a', 'equals', true), {
					name: 'Income',
				}),
				createRule('b', [createAtom('debt', 'below', 9)], createAtom('b', 'equals', true), {
					name: 'Debt',
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({}, definition))
			expect(renderAccount(account).split('\n')).toEqual([
				'Loan gave no answer',
				'  Income cannot be decided',
				'    income is not known, and must be a number',
				'  Debt cannot be decided',
				'    debt is not known, and must be a number',
			])
		})

		it('states nothing a run derived where its errors hold more than its faults', () => {
			const flip = createRule(
				'r1',
				[createAtom('loop', 'not', true)],
				createAtom('loop', 'equals', true),
				{ name: 'Flip rule' },
			)
			const seat = createRule(
				'r2',
				[createAtom('loop', 'equals', true)],
				createAtom('seat', 'equals', true),
				{ name: 'Seat rule' },
			)
			const chain = ['seed', 'k1', 'k2'].map((field, index) =>
				createRule(
					`c${String(index)}`,
					[createAtom(field, 'equals', true)],
					createAtom(`k${String(index + 1)}`, 'equals', true),
					{ name: `Rule ${String(index)}` },
				),
			)
			const gold = createRule(
				'gold',
				[createAtom('age', 'from', 18)],
				createAtom('tier', 'equals', 'gold'),
				{ name: 'Gold rule' },
			)
			const tin = createRule(
				'tin',
				[createAtom('age', 'from', 21)],
				createAtom('tier', 'equals', 'tin'),
				{ name: 'Tin rule' },
			)
			const high = createRule(
				'high',
				[createAtom('tier', 'above', 5)],
				createAtom('high', 'equals', true),
				{ name: 'High rule' },
			)
			const cases = [
				[
					'a negative cycle',
					[flip, seat],
					{},
					{ age: 30 },
					'Flip rule decides something that another rule had taken as not decided (loop)',
				],
				[
					'a depth cap',
					chain,
					{ depth: 1 },
					{ seed: true },
					'the run did not settle in the passes it was allowed (passes allowed: 1)',
				],
				[
					'a supplied conclusion key',
					[gold, high],
					{},
					{ age: 30, tier: 'gold' },
					'the run was given a value that only its rules can set (tier)',
				],
				[
					'a conflict',
					[gold, tin],
					{},
					{ age: 30 },
					'Tin rule gives a second value for something already decided (tier: tin)',
				],
				[
					'a conclusion read as a number',
					[gold, high],
					{},
					{ age: 30 },
					'High rule compares what a rule decides in a way that cannot be answered (tier: gold)',
				],
			] as const
			const narrator = new Narrator()
			for (const [title, rules, options, subject, cause] of cases) {
				const definition = createLogicalDefinition('d', 'Eligibility', rules, options)
				// The reasoner alone, because the engine refuses a negative cycle before it runs.
				const result = createLogicalReasoner().reason(subject, definition)
				if (!isLogicalResult(result)) throw new Error('Expected a logical result')
				expect([title, result.success, result.faults]).toEqual([title, false, []])
				expect(result.refusals.length).toBeGreaterThan(0)
				const account = narrator.narrate(definition, result)
				expect([title, renderAccount(account, { detail: 'line' })]).toEqual([
					title,
					`Eligibility gave no answer, because ${cause}`,
				])
				for (const detail of ['reasons', 'full'] as const) {
					expect([title, renderAccount(account, { detail })]).toEqual([
						title,
						`Eligibility gave no answer\n  ${cause}`,
					])
				}
			}
			const income = createRule(
				'income',
				[createAtom('income', 'above', 1)],
				createAtom('paid', 'equals', true),
				{ name: 'Income rule' },
			)
			const both = createLogicalDefinition('d', 'Eligibility', [gold, high, income])
			const account = narrator.narrate(both, createLogicalReasoner().reason({ age: 30 }, both))
			const compared =
				'High rule compares what a rule decides in a way that cannot be answered (tier: gold)'
			expect(renderAccount(account, { detail: 'full' })).toBe(
				`Eligibility gave no answer\n  ${compared}\n  income is not known, and must be a number`,
			)
			expect(renderAccount(account, { detail: 'line' })).toBe(
				`Eligibility gave no answer, because ${compared}; and income is not known, and must be a number`,
			)
		})

		it('names the fields a door refused, and a conclusion the subject held', () => {
			const rules = [
				createRule('a', [createAtom('age', 'from', 18)], createAtom('a', 'equals', true), {
					name: 'Adult',
				}),
			]
			const shaped = createLogicalDefinition('d', 'Loan', rules, {
				shape: objectShape({ age: numberShape() }),
			})
			const narrator = new Narrator({ glossary: { labels: { age: 'Age' } } })
			expect(
				renderAccount(narrator.narrate(shaped, REASON.reason({ agee: 3 }, shaped)), {
					detail: 'line',
				}),
			).toBe(
				'Loan gave no answer, because Age is not known, and must be a number; and agee is not expected',
			)
			const plain = createLogicalDefinition('d', 'Loan', rules)
			const supplied = narrator.narrate(plain, REASON.reason({ age: 30, a: true }, plain))
			const cause = 'the run was given a value that only its rules can set (a)'
			expect(renderAccount(supplied, { detail: 'full' })).toBe(`Loan gave no answer\n  ${cause}`)
			expect(renderAccount(supplied, { detail: 'line' })).toBe(
				`Loan gave no answer, because ${cause}`,
			)
		})

		it('names a field holding a value it cannot use, with what it needed and what it got', () => {
			const definition = buildWorkshopRules()
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(
				definition,
				REASON.reason({ ...WORKSHOP_BASE, cost: 'plenty' }, definition),
			)
			expect(account.lines[0]?.lines).toEqual([
				{
					role: 'reason',
					state: 'unread',
					decisive: true,
					text: 'cost must be a number, and "plenty" is not',
					summary: 'cost must be a number, and "plenty" is not',
					source: {
						check: { field: 'cost', operator: 'to', value: 1250 },
						result: {
							check: { field: 'cost', operator: 'to', value: 1250 },
							state: 'unread',
							actual: 'plenty',
						},
						fault: { reason: 'type', path: 'cost', expected: 'number', received: '"plenty"' },
					},
					gaps: [],
					lines: [],
				},
			])
		})

		it('carries the fault as the source of an unread fact', () => {
			const definition = buildWorkshopRules()
			const nonoise = requireValue(WORKSHOP_SUBJECTS.nonoise)
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(
				definition,
				REASON.reason(nonoise.subject, definition),
			)
			const quiet = account.lines[0]?.lines[0]
			expect(quiet?.source.rule).toBe('quiet')
			expect(quiet?.summary).toBe(
				'Quiet activity cannot be decided, because noise level is not known, and must be a number',
			)
			expect(quiet?.lines[0]?.source.fault).toEqual({
				reason: 'missing',
				path: 'noise',
				expected: 'number',
			})
		})

		it('states no value of a quantitative run, no solution of a symbolic one, and no count of a capped one', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const score = buildWorkshopScore()
			const area = buildWorkshopArea()
			const facts = buildWorkshopFacts()
			const nocost = requireValue(WORKSHOP_SCORES.nocost)
			const garage = requireValue(WORKSHOP_SCORES.garage)
			const refused = requireValue(WORKSHOP_AREA.refused)
			const accounts = [
				narrator.narrate(score, REASON.reason(nocost.subject, score)),
				narrator.narrate(score, REASON.reason(garage.subject, score)),
				narrator.narrate(area, REASON.reason(refused.subject, area)),
				narrator.narrate(facts, REASON.reason({}, facts)),
			]
			expect(accounts.map((account) => account.success)).toEqual([false, false, false, false])
			expect(accounts.map((account) => renderAccount(account, { detail: 'line' }))).toEqual([
				'Booking score gave no answer, because Base fee found no value to use (cost is not known, and must be a number)',
				'Booking score gave no answer, because Space: Room rate has no entry for the value it read (room: garage)',
				'Floor area gave no answer, because depth is not known, and must be a number',
				'Booking facts gave no answer, because the run did not settle in the passes it was allowed (passes allowed: 1)',
			])
			const texts = accounts.map((account) => renderAccount(account, { detail: 'full' }))
			expect(texts[0]?.split('\n')).toEqual([
				'Booking score gave no answer',
				'  Base fee found no value to use',
				'    cost is not known, and must be a number',
				'Fees applied',
				'  Base fee found no value to use',
				'  Service charge applied',
				'  Gold bonus applied',
				'Space applied',
				'  Room rate applied',
			])
			expect(texts[1]?.split('\n')).toEqual([
				'Booking score gave no answer',
				'  Space: Room rate has no entry for the value it read (room: garage)',
				'Fees applied',
				'  Base fee applied',
				'  Service charge applied',
				'  Gold bonus applied',
				'Space did not apply',
				'  Room rate found no value to use',
			])
			expect(texts[2]).toBe('Floor area gave no answer\n  depth is not known, and must be a number')
			expect(texts[3]).toBe(
				'Booking facts gave no answer\n  the run did not settle in the passes it was allowed (passes allowed: 1)',
			)
			for (const text of texts.slice(0, 3)) expect(text).not.toMatch(/\d/)
		})

		it('names a required factor that did not apply, and a field a range could not read', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const fees = buildWorkshopFees()
			const costly = requireValue(WORKSHOP_FEES.costly)
			const crowd = requireValue(WORKSHOP_FEES.crowd)
			const accounts = [costly, crowd].map(({ subject }) =>
				narrator.narrate(fees, REASON.reason(subject, fees)),
			)
			expect(accounts.map((account) => account.lines[0]?.summary)).toEqual([
				'Booking fees gave no answer, because Hire: Deposit had to apply and did not (cost is $2,000.00, which is more than $1,250.00)',
				'Booking fees gave no answer, because Crowd charge found no value to use (guest count must be a number, and "many" is not)',
			])
			expect(accounts.map((account) => renderAccount(account).split('\n'))).toEqual([
				[
					'Booking fees gave no answer',
					'  Hire: Deposit had to apply and did not',
					'    cost is $2,000.00, which is more than $1,250.00',
				],
				[
					'Booking fees gave no answer',
					'  Crowd charge found no value to use',
					'    guest count must be a number, and "many" is not',
				],
			])
			expect(accounts[0]?.lines[0]?.lines[0]?.source).toEqual({
				group: 'hire',
				factor: 'deposit',
				refusal: { cause: 'required', group: 'hire', factor: 'deposit' },
			})
			expect(accounts[1]?.lines[0]?.lines[0]?.lines[0]?.source.fault?.reason).toBe('type')
			// The engine's own numbers for these runs, which no line may hold.
			for (const account of accounts) {
				expect(renderAccount(account, { detail: 'full' })).not.toMatch(
					/71\.35|106\.35|1\.35|\b40\b|\b55\b|\b90\b/,
				)
			}
		})

		it('says that no entry matched where a lookup or a range found none, and its field is read', () => {
			const narrator = new Narrator()
			const tables = createQuantitativeDefinition('d', 'D', [
				createFactorGroup('g', 'sum', [
					createLookupFactor('l', 'kind', { a: 1 }, { name: 'L' }),
					createRangeFactor('r', 'size', [{ bounds: { maximum: 5 }, value: 1 }], { name: 'R' }),
				]),
			])
			const texts = [{ kind: 'z', size: 9 }, { kind: 'z' }, { size: 9 }].map(
				(subject) => narrator.narrate(tables, REASON.reason(subject, tables)).lines[0]?.summary,
			)
			expect(texts).toEqual([
				'D gave no answer, because g: L has no entry for the value it read (kind: z); and g: R has no entry for the value it read (size: 9)',
				'D gave no answer, because g: L has no entry for the value it read (kind: z); and R found no value to use (size is not known, and must be a number)',
				'D gave no answer, because g: R has no entry for the value it read (size: 9); and L found no value to use (kind is not known, and must be one of its allowed forms)',
			])
		})

		it('says where the number of a refused factor came from, as it does of one that applied', () => {
			const narrator = new Narrator({ glossary: { labels: { t: 'Tier', n: 'Count' } } })
			const divided = { transforms: [{ operation: 'divide', operand: 0 }] } as const
			const sources = [
				[
					createLookupFactor('f', 't', { gold: 5 }, { name: 'Rate', fallback: 9, ...divided }),
					{ t: 'bronze' },
					'its fallback, because no entry matches Tier: Tier is bronze',
				],
				[
					createLookupFactor('f', 't', { gold: 5 }, { name: 'Rate', fallback: 9, ...divided }),
					{ t: 'gold' },
					'looked up by Tier: Tier is gold',
				],
				[
					createLookupFactor('f', 't', { gold: 5 }, { name: 'Rate', fallback: 5, ...divided }),
					{ t: 'bronze' },
					'its fallback, because no entry matches Tier: Tier is bronze',
				],
				[
					createLookupFactor('f', 't', { gold: 5 }, { name: 'Rate', fallback: 5, ...divided }),
					{ t: 'gold' },
					'looked up by Tier: Tier is gold',
				],
				[
					createRangeFactor('f', 'n', [{ bounds: { maximum: 3 }, value: 2 }], {
						name: 'Rate',
						fallback: 8,
						...divided,
					}),
					{ n: 5 },
					'its fallback, because no entry matches Count: Count is 5',
				],
				[
					createRangeFactor('f', 'n', [{ bounds: { maximum: 3 }, value: 8 }], {
						name: 'Rate',
						fallback: 8,
						...divided,
					}),
					{ n: 2 },
					'set by the first range Count falls in: Count is 2',
				],
				[createFieldFactor('f', 'n', { name: 'Rate', ...divided }), { n: 5 }, 'Count is 5'],
			] as const
			const unread = createQuantitativeDefinition('q', 'Quote', [
				createFactorGroup('g', 'sum', [sources[0][0]], { name: 'Group' }),
			])
			expect(renderAccount(narrator.narrate(unread, REASON.reason({}, unread)))).toBe(
				'Quote gave no answer\n  Rate found no value to use\n    Tier is not known, and must be one of its allowed forms',
			)
			for (const [factor, subject, source] of sources) {
				const definition = createQuantitativeDefinition('q', 'Quote', [
					createFactorGroup('g', 'sum', [factor], { name: 'Group' }),
				])
				const result = REASON.reason(subject, definition)
				expect(result.success).toBe(false)
				const account = narrator.narrate(definition, result)
				expect(renderAccount(account).split('\n')).toEqual([
					'Quote gave no answer',
					'  Group: Rate did not give a finite number',
					`    ${source}`,
				])
				expect(account.lines[0]?.summary).toBe(
					`Quote gave no answer, because Group: Rate did not give a finite number (${source})`,
				)
				// The group's own line says no more than that the factor did not apply.
				expect(account.lines[1]?.lines.map((line) => line.summary)).toEqual(['Rate did not apply'])
			}
		})

		it('names a gate it could not read', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const score = buildWorkshopScore()
			const subject = { cost: 100, room: 'hall' }
			expect(
				renderAccount(narrator.narrate(score, REASON.reason(subject, score)), { detail: 'line' }),
			).toBe(
				'Booking score gave no answer, because Gold bonus did not apply (wOrkshop tier is not known, and must be text)',
			)
		})

		it('prints no number that is not finite', () => {
			const narrator = new Narrator()
			const score = createQuantitativeDefinition(
				'd',
				'D',
				[
					createFactorGroup('g', 'sum', [
						createStaticFactor('f', Number.POSITIVE_INFINITY, { name: 'F' }),
						createStaticFactor('o', 1e308, {
							name: 'O',
							transforms: [{ operation: 'multiply', operand: 10 }],
						}),
					]),
				],
				{ aggregation: 'maximum' },
			)
			const result = createQuantitativeReasoner().reason({}, score)
			if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
			expect(result.value).toBeNaN()
			const account = narrator.narrate(score, result)
			expect(renderAccount(account, { detail: 'full' })).not.toMatch(/NaN|∞|\d/)
			const claimed = narrator.narrate(score, { ...result, success: true })
			expect(renderAccount(claimed, { detail: 'full' })).not.toMatch(/NaN|∞|\d/)
			expect(claimed.lines[0]?.text).toBe('D gave no answer')
		})
	})

	describe('t2: a rule prints as holding only when its state is met', () => {
		it('agrees with the state the fixture gives every rule line of every subject', () => {
			const definition = buildWorkshopRules()
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const names = new Map(definition.rules.map((rule) => [rule.id, rule.name]))
			const stated = Object.values(WORKSHOP_SUBJECTS).map(({ subject, states }) => {
				const account = narrator.narrate(definition, REASON.reason(subject, definition))
				const lines = [...account.lines]
				for (const line of lines) lines.push(...line.lines)
				const rules = lines.filter((line) => line.source.rule !== undefined)
				for (const line of rules) {
					const id = line.source.rule ?? ''
					const state = requireValue(states[id])
					const opening =
						line.role === 'verdict'
							? `Workshop booking ${VERDICT_WORDS[state]}`
							: `${requireValue(names.get(id))} ${RULE_WORDS[state]}`
					expect(line.state).toBe(state)
					expect(line.text).toBe(opening)
					expect(line.summary.startsWith(`${opening}, because `)).toBe(true)
				}
				return new Set(rules.map((line) => line.source.rule)).size
			})
			expect(stated).toEqual(Object.values(WORKSHOP_SUBJECTS).map(() => 8))
		})

		it('agrees with the state the fixture gives every gate, and claims no outcome of them together', () => {
			const definition = buildWorkshopGates()
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const names = new Map(definition.rules.map((rule) => [rule.id, rule.name]))
			for (const { subject, success, states } of Object.values(WORKSHOP_GATES)) {
				const account = narrator.narrate(definition, REASON.reason(subject, definition))
				const lines = account.lines.slice(1)
				for (const line of lines) {
					const state = requireValue(states[line.source.rule ?? ''])
					const name = requireValue(names.get(line.source.rule ?? ''))
					expect(line.state).toBe(state)
					expect(line.text).toBe(`${name} ${RULE_WORDS[state]}`)
					expect(line.decisive).toBe(success && state === 'met')
				}
				expect(new Set(lines.map((line) => line.source.rule)).size).toBe(5)
				const verdict = requireValue(account.lines[0])
				expect(verdict.text).not.toMatch(/\bholds?\b|cannot be decided/)
				// The verdict names only rules that apply, and a refusal only rules left unread.
				const named = [...names].filter(([, name]) => verdict.summary.includes(name))
				const expected = success ? 'met' : 'unread'
				expect(named.filter(([id]) => states[id] !== expected)).toEqual([])
				expect(named.length > 0).toBe(Object.values(states).includes(expected))
			}
		})

		it('agrees with the engine over every generated tree and assignment', () => {
			expect(
				TREE_READINGS.flat().filter(
					({ name, title, state, text, summary, verdict }) =>
						text !== `${name} ${RULE_WORDS[state]}` ||
						!summary.startsWith(`${text}, because `) ||
						!verdict.startsWith(`${title} ${VERDICT_WORDS[state]}, because `),
				),
			).toEqual([])
			expect(TREE_READINGS.flat()).toHaveLength(818 * 27)
		})
	})

	describe('t3: a cited set fixes the state', () => {
		it('holds for a settled state over every generated tree and assignment, against the engine', () => {
			const moved = TREE_READINGS.flatMap((readings) =>
				readings
					.filter((reading) => reading.state !== 'unread')
					.filter(
						(reading) =>
							reading.cited.length === 0 ||
							readings.some(
								(other) =>
									other.state !== reading.state &&
									reading.cited.every((field) => other.subject[field] === reading.subject[field]),
							),
					),
			)
			expect(moved).toEqual([])
			expect(new Set(TREE_READINGS.flat().map((reading) => reading.state))).toEqual(
				new Set(['met', 'unmet', 'unread']),
			)
		})

		it('cites unread checks alone for an unread state, and settling them settles the rule, whichever way', () => {
			const open = TREE_READINGS.flatMap((readings) =>
				readings
					.filter((reading) => reading.state === 'unread')
					.filter(
						(reading) =>
							reading.cited.length === 0 ||
							reading.states.some((state) => state !== 'unread') ||
							reading.cited.some((field) => reading.subject[field] !== undefined) ||
							readings.some(
								(other) =>
									other.state === 'unread' &&
									['a', 'b', 'c'].every((field) =>
										reading.cited.includes(field)
											? other.subject[field] !== undefined
											: other.subject[field] === reading.subject[field],
									),
							),
					),
			)
			expect(open).toEqual([])
		})

		it('cites no more than decides: one unmet operand, one met operand, one side of an implication', () => {
			const a = createAtom('a', 'equals', true)
			const b = createAtom('b', 'equals', true)
			const cases = [
				['and', [a, b], { a: false, b: false }, ['a is false, and must be true']],
				['and', [a, b], { a: true, b: false }, ['b is false, and must be true']],
				['and', [a, b], { a: true, b: true }, ['a is true', 'b is true']],
				['and', [a, b], { b: false }, ['b is false, and must be true']],
				['or', [a, b], { a: true, b: true }, ['a is true']],
				['or', [a, b], { a: false, b: true }, ['b is true']],
				[
					'or',
					[a, b],
					{ a: false, b: false },
					['a is false, and must be true', 'b is false, and must be true'],
				],
				['or', [a, b], { b: true }, ['b is true']],
				['not', [a], { a: false }, ['a is false']],
				['implies', [a, b], { a: false, b: false }, ['a is false']],
				['implies', [a, b], { a: true, b: true }, ['b is true']],
				['implies', [a, b], { a: true, b: false }, ['a is true', 'b is false, and must be true']],
				['implies', [a, b], { b: true }, ['b is true']],
				['xor', [a, b], { a: true, b: false }, ['a is true', 'b is false']],
				['xor', [a, b], { a: true, b: true }, ['a is true', 'b is true']],
				['xor', [a, b], { a: true }, ['b is not known, and must be true or false']],
				['and', [a, b], { a: true }, ['b is not known, and must be true or false']],
				['or', [a, b], { a: false }, ['b is not known, and must be true or false']],
				['implies', [a, b], { a: true }, ['b is not known, and must be true or false']],
				['implies', [a, b], { b: false }, ['a is not known, and must be true or false']],
				[
					'and',
					[a, b],
					{},
					[
						'a is not known, and must be true or false',
						'b is not known, and must be true or false',
					],
				],
				['not', [a], {}, ['a is not known, and must be true or false']],
			] as const
			for (const [operator, operands, subject, texts] of cases) {
				const definition = createLogicalDefinition('d', 'D', [
					createRule('r', [createCompound(operator, operands)], createAtom('x', 'equals', true)),
				])
				const account = new Narrator().narrate(definition, REASON.reason(subject, definition))
				expect(account.lines[0]?.lines.map((entry) => entry.text)).toEqual(texts)
			}
		})
	})

	describe('t4: a missing number is explained by its evidence', () => {
		it('names the unmet check of a gated factor, and prints no number for it', () => {
			const score = buildWorkshopScore()
			const silver = requireValue(WORKSHOP_SCORES.silver)
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(
				score,
				REASON.reason(silver.subject, score),
			)
			const texts = renderAccount(account, { detail: 'full' }).split('\n')
			expect(texts).toEqual([
				'Booking score: 130',
				'Fees: 110',
				'  Base fee: 100',
				'    cost is $100.00',
				'  Service charge: 10',
				'    fixed at 10',
				'  Gold bonus did not apply',
				'    wOrkshop tier is silver, which is not gold',
				'Space: 20',
				'  Room rate: 20',
				'    looked up by room: room is studio',
				'Total: 130',
			])
			expect(renderAccount(account).split('\n')).toEqual(
				texts.filter((text) => !/Gold bonus|not gold/.test(text)),
			)
			expect(renderAccount(account, { detail: 'line' })).toBe('Booking score: 130')
			const gated = account.lines[1]?.lines[2]
			expect(gated?.summary).toBe(
				'Gold bonus did not apply, because wOrkshop tier is silver, which is not gold',
			)
			expect(gated?.source).toEqual({ group: 'fees', factor: 'discount' })
			expect(gated?.lines[0]?.source).toEqual({
				group: 'fees',
				factor: 'discount',
				check: { field: 'member', operator: 'equals', value: 'gold' },
				result: {
					check: { field: 'member', operator: 'equals', value: 'gold' },
					state: 'unmet',
					actual: 'silver',
				},
			})
		})

		it('says where every number came from: a field, a fixed value, a table, a range, and a fallback', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const fees = buildWorkshopFees()
			const accounts = [WORKSHOP_FEES.peak, WORKSHOP_FEES.spare].map((entry) =>
				narrator.narrate(fees, REASON.reason(requireValue(entry).subject, fees)),
			)
			expect(
				accounts.map((account) => renderAccount(account, { detail: 'full' }).split('\n')),
			).toEqual([
				[
					'Booking fees: $121.35',
					'Hire: $105.00',
					'  Room rate: $40.00',
					'    hourly rate is $20.00',
					'    changes: times 2',
					'  Crowd charge: $15.00',
					'    set by the first range guest count falls in: guest count is 8',
					'    before its changes: 5',
					'    changes: times 3',
					'  Deposit: $50.00',
					'    fixed at $50.00',
					'Share: $1.35',
					'  Discount: 0.9',
					'    fixed at 0.9',
					'  Season: 1.5',
					'    looked up by season: season is peak',
					'Extras: $15.00',
					'  Tool hire: $10.00',
					'    fixed at $10.00',
					'  Towels: $20.00',
					'    fixed at $20.00',
					'Total: $121.35',
				],
				[
					'Booking fees: $210.90',
					'Hire: $210.00',
					'  Room rate: $40.00',
					'    hourly rate is $20.00',
					'    changes: times 2',
					'  Crowd charge: $120.00',
					'    its fallback, because no entry matches guest count: guest count is 50',
					'    before its changes: 40',
					'    changes: times 3',
					'  Deposit: $50.00',
					'    fixed at $50.00',
					'Share: $0.90',
					'  Discount: 0.9',
					'    fixed at 0.9',
					'  Season: 1',
					'    its fallback, because no entry matches season: season is spring',
					'Extras did not apply',
					'  Tool hire did not apply',
					'    tools brought is false',
					'  Towels applied',
					'Total: $210.90',
				],
			])
		})

		it('states a total only where the aggregation alone gives the value', () => {
			const narrator = new Narrator()
			const groups = [
				createFactorGroup('a', 'sum', [createStaticFactor('x', 3)]),
				createFactorGroup('b', 'sum', [createStaticFactor('y', 4)]),
			]
			const last = [
				createQuantitativeDefinition('d', 'D', groups),
				createQuantitativeDefinition('d', 'D', groups, { base: 2 }),
				createQuantitativeDefinition('d', 'D', groups, { aggregation: 'average' }),
				createQuantitativeDefinition('d', 'D', groups, { aggregation: 'maximum' }),
				createQuantitativeDefinition('d', 'D', groups, { aggregation: 'maximum', base: 2 }),
				createQuantitativeDefinition('d', 'D', groups, { bounds: { maximum: 5 } }),
			].map((definition) => {
				const account = narrator.narrate(definition, REASON.reason({}, definition))
				return account.lines.map((line) => line.text)
			})
			expect(last).toEqual([
				['D: 7', 'a: 3', 'b: 4', 'Total: 7'],
				['D: 9', 'base: 2, added to the rest', 'a: 3', 'b: 4', 'Total: 9'],
				['D: 3.5', 'a: 3', 'b: 4', 'Average: 3.5'],
				['D: 4', 'a: 3', 'b: 4', 'Highest: 4'],
				['D: 6', 'base: 2, added to the rest', 'a: 3', 'b: 4'],
				['D: 5', 'a: 3', 'b: 4', 'bounds: at most 5'],
			])
		})

		it('tells the fallback from an entry of the same value', () => {
			const narrator = new Narrator({
				glossary: { labels: { tier: 'Customer tier', b: 'Field B' } },
			})
			const tables = createQuantitativeDefinition('d', 'D', [
				createFactorGroup('g', 'sum', [
					createLookupFactor(
						'rate',
						'tier',
						{ gold: 5, silver: 3 },
						{ name: 'Tier rate', fallback: 5 },
					),
					createRangeFactor(
						'band',
						'b',
						[
							{ bounds: { maximum: 3 }, value: 2 },
							{ bounds: { minimum: 7 }, value: 8 },
						],
						{ name: 'Band', fallback: 8 },
					),
				]),
			])
			const texts = [
				{ tier: 'bronze', b: 5 },
				{ tier: 'gold', b: 9 },
				{ tier: 'silver', b: 1 },
			].map((subject) => {
				const account = narrator.narrate(tables, REASON.reason(subject, tables))
				return account.lines[1]?.lines.map((line) => [
					line.text,
					line.lines.map(({ text }) => text),
				])
			})
			expect(texts).toEqual([
				[
					[
						'Tier rate: 5',
						['its fallback, because no entry matches Customer tier: Customer tier is bronze'],
					],
					['Band: 8', ['its fallback, because no entry matches Field B: Field B is 5']],
				],
				[
					['Tier rate: 5', ['looked up by Customer tier: Customer tier is gold']],
					['Band: 8', ['set by the first range Field B falls in: Field B is 9']],
				],
				[
					['Tier rate: 3', ['looked up by Customer tier: Customer tier is silver']],
					['Band: 2', ['set by the first range Field B falls in: Field B is 1']],
				],
			])
		})

		it('names the value a lookup read in its field’s words, and nothing where a result holds none', () => {
			const narrator = new Narrator({ glossary: { labels: { paid: 'Paid', seats: 'Seats' } } })
			const table = createQuantitativeDefinition('d', 'D', [
				createFactorGroup('g', 'sum', [
					createLookupFactor('a', 'paid', { true: 5 }, { name: 'A' }),
					createLookupFactor('b', 'seats', { 1200: 7 }, { name: 'B' }),
				]),
			])
			const result = REASON.reason({ paid: true, seats: 1200 }, table)
			if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
			const dropped = {
				...result,
				groups: result.groups.map((group) => ({
					...group,
					factors: group.factors.map(({ actual: _actual, ...factor }) => factor),
				})),
			}
			const [read, bare] = [result, dropped].map((held) =>
				narrator.narrate(table, held).lines[1]?.lines.map((line) => line.lines[0]),
			)
			expect(read?.map((line) => [line?.text, line?.gaps])).toEqual([
				['looked up by Paid: Paid is true', []],
				['looked up by Seats: Seats is 1200', [{ word: 'unit', field: 'seats' }]],
			])
			expect(bare?.map((line) => [line?.text, line?.gaps])).toEqual([
				['looked up by Paid', []],
				['looked up by Seats', []],
			])
		})

		it('states a weight only under an aggregation that uses it', () => {
			const narrator = new Narrator()
			const weighted = AGGREGATIONS.map((aggregation) => {
				const worksheet = createQuantitativeDefinition('d', 'D', [
					createFactorGroup('g', aggregation, [
						createStaticFactor('one', 4, { name: 'One', weight: 3 }),
						createStaticFactor('two', 5, { name: 'Two', weight: 1 }),
					]),
				])
				const account = narrator.narrate(worksheet, REASON.reason({}, worksheet))
				return [aggregation, account.lines[1]?.lines[0]?.lines.map((line) => line.text)]
			})
			expect(Object.fromEntries(weighted)).toEqual({
				sum: ['fixed at 4', 'weight: 3'],
				product: ['fixed at 4', 'weight: 3'],
				average: ['fixed at 4', 'weight: 3'],
				minimum: ['fixed at 4'],
				maximum: ['fixed at 4'],
			})
		})

		it('states a base, a weight, and a bound wherever one is authored', () => {
			const worksheet = createQuantitativeDefinition(
				'w',
				'Quote',
				[
					createFactorGroup(
						'g',
						'sum',
						[
							createStaticFactor('s', 3, {
								name: 'Seats',
								weight: 2,
								bounds: { minimum: 4, maximum: 9 },
							}),
							createFieldFactor('f', 'n', { name: 'Nights', weight: 1, bounds: { maximum: 50 } }),
							createStaticFactor('o', 5, {
								name: 'Off',
								weight: 3,
								bounds: { minimum: 1 },
								checks: [{ field: 'n', operator: 'above', value: 100 }],
							}),
						],
						{ name: 'Stay', base: 10, bounds: { minimum: 5 } },
					),
					createFactorGroup('h', 'sum', [createStaticFactor('t', 1, { name: 'Tax' })], {
						name: 'Extra',
						base: 0,
						bounds: {},
					}),
					createFactorGroup(
						'p',
						'product',
						[createStaticFactor('r', 2, { name: 'Ratio', bounds: { maximum: 3 } })],
						{ name: 'Scale', base: 1 },
					),
				],
				{ base: 100, bounds: { minimum: 50, maximum: 1500 } },
			)
			const narrator = new Narrator({
				glossary: {
					labels: { n: 'night count' },
					units: { n: 'plain' },
					values: { w: 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			const account = narrator.narrate(worksheet, REASON.reason({ n: 7 }, worksheet))
			const texts = renderAccount(account, { detail: 'full' }).split('\n')
			expect(texts).toEqual([
				'Quote: $129.00',
				'base: $100.00, added to the rest',
				'Stay: $25.00',
				'  base: $10.00, added to the rest',
				'  Seats: $4.00',
				'    fixed at 3',
				'    bounds: $4.00 to $9.00',
				'    weight: 2',
				'  Nights: $7.00',
				'    night count is 7',
				'    bounds: at most $50.00',
				'  Off did not apply',
				'    night count is 7, which is not more than 100',
				'  bounds: at least $5.00',
				'Extra: $1.00',
				'  Tax: $1.00',
				'    fixed at $1.00',
				'Scale: $3.00',
				'  base: $1.00, added to the rest',
				'  Ratio: 2',
				'    fixed at 2',
				'    bounds: at most 3',
				'bounds: $50.00 to $1,500.00',
			])
			expect(renderAccount(account).split('\n')).toEqual(
				texts.filter((text) => !/Off did not|not more than/.test(text)),
			)
			expect(renderAccount(account, { detail: 'line' })).toBe('Quote: $129.00')
			const base = account.lines[1]
			expect([base?.role, base?.source, base?.lines]).toEqual(['step', {}, []])
			expect(account.lines[2]?.lines[0]?.source).toEqual({ group: 'g' })
			expect(account.lines[2]?.lines[1]?.lines[2]?.source).toEqual({ group: 'g', factor: 's' })
			const unformatted = new Narrator({ glossary: { labels: {}, values: { w: 'guilder' } } })
			const lines = [...unformatted.narrate(worksheet, REASON.reason({ n: 7 }, worksheet)).lines]
			for (const line of lines) lines.push(...line.lines)
			expect(
				lines
					.filter((line) => /^(?:base|bounds|weight): /.test(line.text))
					.map((line) => [line.text, line.gaps.length]),
			).toEqual([
				['base: 100, added to the rest', 1],
				['bounds: 50 to 1500', 1],
				['base: 10, added to the rest', 1],
				['bounds: at least 5', 1],
				['base: 1, added to the rest', 1],
				['bounds: 4 to 9', 1],
				['weight: 2', 0],
				['bounds: at most 50', 1],
				['bounds: at most 3', 0],
			])
		})

		it('says of a base what the engine does with it, at the definition and at a group, under every aggregation', () => {
			for (const aggregation of AGGREGATIONS) {
				const factors = [
					createFieldFactor('f', 'n', { weight: 2 }),
					createStaticFactor('s', 3, { name: 'S' }),
				]
				const values = [0, 4].map((base) => {
					const group = createFactorGroup('g', aggregation, factors, { base })
					const other = createFactorGroup('h', 'sum', [createStaticFactor('t', 5)])
					const definitions = [
						createQuantitativeDefinition('d', 'D', [group], { aggregation: 'sum' }),
						createQuantitativeDefinition('e', 'E', [{ ...group, base: 0 }, other], {
							aggregation,
							base,
						}),
					]
					return definitions.map((definition) => {
						const result = REASON.reason({ n: 7 }, definition)
						if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
						const texts = renderAccount(new Narrator().narrate(definition, result)).split('\n')
						const guide = renderAccount(new Narrator().describe(definition), { detail: 'full' })
						const said = [texts, guide.split('\n')].map((lines) =>
							lines.filter((text) => text.trim().startsWith('base: ')).map((text) => text.trim()),
						)
						const line = base === 0 ? [] : ['base: 4, added to the rest']
						expect(said).toEqual([line, line])
						return result.value
					})
				})
				const [rest = [], based = []] = values
				expect(rest).toHaveLength(2)
				for (const [index, value] of based.entries()) {
					expect(value - (rest[index] ?? Number.NaN)).toBeCloseTo(4, 9)
				}
			}
		})

		it('states no base, weight, or bound of a refused run, or of a group that did not apply', () => {
			const factors = [
				createFieldFactor('f', 'n', { name: 'F', weight: 4, bounds: { maximum: 9 } }),
				createStaticFactor('s', 1, {
					name: 'S',
					weight: 4,
					bounds: { maximum: 9 },
					checks: [{ field: 'on', operator: 'equals', value: true }],
				}),
			]
			const worksheet = createQuantitativeDefinition(
				'w',
				'W',
				[
					createFactorGroup('g', 'sum', factors, {
						name: 'G',
						base: 4,
						bounds: { maximum: 9 },
						strict: true,
					}),
					createFactorGroup('h', 'sum', [createStaticFactor('t', 1, { name: 'T' })], { name: 'H' }),
				],
				{ base: 4, bounds: { maximum: 9 } },
			)
			const narrator = new Narrator()
			const texts = [{ on: true }, { n: 2, on: false }].map((subject) =>
				renderAccount(narrator.narrate(worksheet, REASON.reason(subject, worksheet)), {
					detail: 'full',
				}).split('\n'),
			)
			expect(texts).toEqual([
				[
					'W gave no answer',
					'  F found no value to use',
					'    n is not known, and must be a number',
					'G did not apply',
					'  F found no value to use',
					'  S applied',
					'H applied',
					'  T applied',
				],
				[
					'W: 5',
					'base: 4, added to the rest',
					'G did not apply',
					'  F applied',
					'  S did not apply',
					'    on is false',
					'H: 1',
					'  T: 1',
					'    fixed at 1',
					'bounds: at most 9',
				],
			])
		})

		it('states only the finite ends of a bound, and no base or weight that is not finite', () => {
			const ends = [
				{ minimum: Number.NEGATIVE_INFINITY, maximum: 9 },
				{ minimum: 0, maximum: Number.POSITIVE_INFINITY },
				{ minimum: Number.NEGATIVE_INFINITY, maximum: Number.POSITIVE_INFINITY },
				{ minimum: 0, maximum: 0 },
			]
			const texts = ends.map((bounds) => {
				const worksheet = createQuantitativeDefinition(
					'w',
					'W',
					[createFactorGroup('g', 'sum', [createStaticFactor('s', 0)])],
					{ bounds },
				)
				// The reasoner alone, because the engine's shape refuses an infinite bound.
				const result = createQuantitativeReasoner().reason({}, worksheet)
				const account = new Narrator().narrate(worksheet, result)
				return account.lines.slice(2).map((line) => line.text)
			})
			expect(texts).toEqual([['bounds: at most 9'], ['bounds: at least 0'], [], ['bounds: 0 to 0']])
			const broken = createQuantitativeDefinition(
				'w',
				'W',
				[
					createFactorGroup('g', 'sum', [createStaticFactor('s', 1, { weight: Number.NaN })], {
						base: Number.POSITIVE_INFINITY,
					}),
				],
				{ base: Number.NaN },
			)
			const result = createQuantitativeReasoner().reason({}, broken)
			if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
			const claimed = new Narrator().narrate(broken, {
				...result,
				refusals: [],
				success: true,
				value: 1,
				groups: [
					{
						id: 'g',
						applied: true,
						value: 1,
						factors: [{ id: 's', applied: true, value: 1, fallback: false }],
					},
				],
			})
			expect(renderAccount(claimed, { detail: 'full' }).split('\n')).toEqual([
				'W: 1',
				'g: 1',
				'  s: 1',
				'    fixed at 1',
				'Total: 1',
			])
		})

		it('states a gate without facts when the result does not answer the factor', () => {
			const score = buildWorkshopScore()
			const silver = requireValue(WORKSHOP_SCORES.silver)
			const result = REASON.reason(silver.subject, score)
			if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
			const other = { check: createCheck('other', 'equals', 1), state: 'unmet', actual: 2 } as const
			const lines = [[other], []].map((checks) => {
				const altered = {
					...result,
					groups: result.groups.map((group) => ({
						...group,
						factors: group.factors.map((factor) =>
							factor.id === 'discount' ? { ...factor, checks } : factor,
						),
					})),
				}
				return new Narrator().narrate(score, altered).lines[1]?.lines[2]
			})
			expect(lines.map((line) => [line?.text, line?.lines])).toEqual([
				['Gold bonus did not apply', []],
				['Gold bonus found no value to use', []],
			])
			expect(lines[0]?.summary).toBe('Gold bonus did not apply')
		})

		it('tells a factor gated out from one whose checks passed and whose table missed', () => {
			const narrator = new Narrator({ glossary: REFUSED_GLOSSARY })
			const definition = buildRefusedQuote([
				{
					...createLookupFactor('room', 'room', { hall: 60 }, { name: 'Room rate' }),
					checks: [createCheck('guests', 'from', 10)],
				},
			])
			const texts = [
				{ guests: 12, room: 'hall' },
				{ guests: 12, room: 'loft' },
				{ guests: 4, room: 'hall' },
			].map((subject) =>
				renderAccount(narrator.narrate(definition, REASON.reason(subject, definition)), {
					detail: 'full',
				}).split('\n'),
			)
			expect(texts).toEqual([
				[
					'Quote: 60',
					'Fees: 60',
					'  Room rate: 60',
					'    looked up by Room: Room is hall',
					'Total: 60',
				],
				[
					'Quote gave no answer',
					'  Fees: Room rate has no entry for the value it read (Room: loft)',
					'Fees did not apply',
					'  Room rate found no value to use',
				],
				[
					'Quote: 0',
					'Fees did not apply',
					'  Room rate did not apply',
					'    Group size is 4, which is less than 10',
					'Total: 0',
				],
			])
		})

		it('prints ids and their gaps when the definition holds no such group', () => {
			const score = buildWorkshopScore()
			const gold = requireValue(WORKSHOP_SCORES.gold)
			const other = createQuantitativeDefinition('o', 'Other', [])
			const account = new Narrator().narrate(other, REASON.reason(gold.subject, score))
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'Other: 165',
				'fees: 135',
				'  base: 100',
				'  service: 10',
				'  discount: 25',
				'space: 30',
				'  room: 30',
				'Total: 165',
			])
			expect(account.lines[1]?.gaps).toEqual([{ word: 'name', part: 'group', id: 'fees' }])
		})
	})

	describe('t5: no blank and no guess', () => {
		it('prints one whole line everywhere across the fixtures', () => {
			const rules = buildWorkshopRules()
			const score = buildWorkshopScore()
			const area = buildWorkshopArea()
			const facts = buildWorkshopFacts()
			const fees = buildWorkshopFees()
			const gates = buildWorkshopGates()
			const quote = buildWorkshopQuote()
			const charge = buildWorkshopCharge()
			const kin = buildWorkshopKin()
			const back = buildWorkshopKin('backward')
			for (const narrator of [new Narrator(), new Narrator({ glossary: WORKSHOP_GLOSSARY })]) {
				const accounts = [
					...Object.values(WORKSHOP_QUOTES).map(({ subject }) =>
						narrator.narrate(quote, REASON.reason(subject, quote)),
					),
					...Object.values(WORKSHOP_CHARGES).map(({ subject }) =>
						narrator.narrate(charge, REASON.reason(subject, charge)),
					),
					...[kin, back].map((definition) =>
						narrator.narrate(definition, REASON.reason({ member: 'gold' }, definition)),
					),
					...Object.values(WORKSHOP_SUBJECTS).map(({ subject }) =>
						narrator.narrate(rules, REASON.reason(subject, rules)),
					),
					...Object.values(WORKSHOP_GATES).map(({ subject }) =>
						narrator.narrate(gates, REASON.reason(subject, gates)),
					),
					...Object.values(WORKSHOP_SCORES).map(({ subject }) =>
						narrator.narrate(score, REASON.reason(subject, score)),
					),
					...Object.values(WORKSHOP_AREA).map(({ subject }) =>
						narrator.narrate(area, REASON.reason(subject, area)),
					),
					...Object.values(WORKSHOP_FEES).map(({ subject }) =>
						narrator.narrate(fees, REASON.reason(subject, fees)),
					),
					narrator.narrate(facts, REASON.reason({}, facts)),
					...[rules, gates, score, fees, area, facts, quote, charge, kin, back].map((definition) =>
						narrator.describe(definition),
					),
				]
				const lines = accounts.flatMap((account) => account.lines)
				for (const line of lines) lines.push(...line.lines)
				expect(
					lines.filter((line) => BLANK_TEXT.test(line.text) || BLANK_TEXT.test(line.summary)),
				).toEqual([])
				expect(lines.length).toBeGreaterThan(300)
			}
		})

		// One case for each value a field holds, so that no case nears the timeout on a busy host.
		it.each([...STRANGE_VALUES.keys()])(
			'prints one whole line whatever a check or a name holds, for a field holding strange value %i',
			(index) => {
				const narrator = new Narrator()
				const lines: AccountLine[] = []
				for (const expected of STRANGE_VALUES) {
					for (const operator of COMPARISONS) {
						const definition = createLogicalDefinition('d', 'one\ntwo', [
							createRule(
								'r',
								[createAtom('n', operator, expected)],
								createAtom('x', 'equals', true),
								{ name: 'a\u{2028}b', description: 'c\nd' },
							),
						])
						const subject = { n: STRANGE_VALUES[index] }
						const result = createLogicalReasoner().reason(subject, definition)
						lines.push(...narrator.narrate(definition, result).lines)
						lines.push(...narrator.describe(definition).lines)
					}
				}
				for (const line of lines) lines.push(...line.lines)
				expect(
					lines.filter((line) => BLANK_TEXT.test(line.text) || BLANK_TEXT.test(line.summary)),
				).toEqual([])
				expect(lines.map((line) => line.state)).toContain('unread')
			},
		)

		it('prints one whole line whatever a worksheet reads', () => {
			const narrator = new Narrator()
			const numbers = [0, -0, 1e308, -1e308, Number.NaN, Number.POSITIVE_INFINITY]
			const lines: AccountLine[] = []
			for (const actual of STRANGE_VALUES) {
				for (const number of numbers) {
					for (const aggregation of AGGREGATIONS) {
						const definition = createQuantitativeDefinition(
							'q',
							'q\nq',
							[
								createFactorGroup(
									'g',
									aggregation,
									[
										createStaticFactor('s', number, {
											name: ' ',
											description: 'x\ny',
											weight: number,
											bounds: { minimum: number, maximum: number },
										}),
										createFieldFactor('f', 'n', {
											transforms: [{ operation: 'multiply', operand: 10 }],
										}),
										createLookupFactor(
											'l',
											'n',
											{ true: number, a: 1, '': 1, ' ': 1, 'a\nb': 1 },
											{ fallback: 2, transforms: [{ operation: 'minimum', operand: number }] },
										),
										createRangeFactor(
											'r',
											'n',
											[{ value: number }, { bounds: { minimum: number }, value: 1 }],
											{ fallback: number, required: true },
										),
										createStaticFactor('c', 1, {
											checks: [{ field: 'n', operator: 'equals', value: number }],
										}),
									],
									{ strict: number === 0, base: number },
								),
							],
							{ aggregation, base: number, bounds: { maximum: number }, precision: number },
						)
						const result = createQuantitativeReasoner().reason({ n: actual }, definition)
						if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
						lines.push(...narrator.narrate(definition, result).lines)
						lines.push(...narrator.narrate(definition, { ...result, success: true }).lines)
						lines.push(...narrator.describe(definition).lines)
					}
				}
			}
			for (const line of lines) lines.push(...line.lines)
			expect(
				lines.filter((line) => BLANK_TEXT.test(line.text) || BLANK_TEXT.test(line.summary)),
			).toEqual([])
		})

		it('prints one whole line whatever an equation, a fact, or a deduction holds', () => {
			const narrators = [
				new Narrator(),
				new Narrator({
					glossary: {
						labels: { tier: 'Tier' },
						predicates: { known: '{{1}} is known', listed: 'known: {{terms}}' },
					},
				}),
			]
			const strange = [...STRANGE_VALUES, ...TRICKY_KEYS, 'a, b', '{{1}}', '?x']
			const numbers = [0, -0, 1e308, -1e308, Number.NaN, Number.POSITIVE_INFINITY, 0.99999]
			const lines: AccountLine[] = []
			for (const narrator of narrators) {
				for (const term of strange) {
					for (const predicate of ['known', 'listed', 'has', 'fresh', '', ' ', 'a\nb']) {
						for (const terms of [[], [term], ['tier', term], [term, 'a, b']]) {
							const fact = createFact('f', predicate, terms, 0.5)
							const definition = createDeductiveDefinition(
								'd',
								'D',
								[],
								[
									createDeduction('i', [fact], createFact('c', 'out', ['?x']), { name: ' ' }),
									createDeduction('e', [], fact, { confidence: 0.99999 }),
								],
							)
							const result: DeductiveResult = {
								reasoning: 'deductive',
								derived: [fact],
								success: true,
								trace: [],
								refusals: [],
								faults: [],
								repairs: [],
								defaulted: [],
							}
							const proof = [{ fact, deduction: '', premises: [] }]
							lines.push(...narrator.describe(definition).lines)
							lines.push(...narrator.narrate(definition, result).lines)
							lines.push(...narrator.narrate(definition, { ...result, proof }).lines)
						}
					}
				}
				for (const number of numbers) {
					for (const operator of MATH_OPERATIONS) {
						const side = createOperation(operator, createConstant(number))
						const definition = createSymbolicDefinition(
							'd',
							'D',
							[createEquation('e', createVariable(' '), side, 'a\nb')],
							{ precision: number },
						)
						lines.push(...narrator.describe(definition).lines)
						lines.push(
							...narrator.narrate(definition, {
								reasoning: 'symbolic',
								solutions: { 'a\nb': number, '': number },
								bindings: {},
								success: true,
								trace: [],
								refusals: [],
								faults: [],
								repairs: [],
								defaulted: [],
							}).lines,
						)
					}
				}
			}
			for (const line of lines) lines.push(...line.lines)
			expect(
				lines.filter((line) => BLANK_TEXT.test(line.text) || BLANK_TEXT.test(line.summary)),
			).toEqual([])
		})

		it('writes an equation too deep to walk as its target alone', () => {
			const deep = Array.from({ length: 50_000 }).reduce<SymbolicExpression>(
				(side) => createOperation('abs', side),
				createVariable('x'),
			)
			const definition = createSymbolicDefinition('d', 'D', [
				createEquation('e', createVariable('y'), deep, 'y', { name: 'E' }),
			])
			expect(renderAccount(new Narrator().describe(definition))).toBe('D\nE\n  solves for y')
		})

		it('states no number for a step whose number is not finite', () => {
			const score = buildWorkshopScore()
			const gold = requireValue(WORKSHOP_SCORES.gold)
			const result = REASON.reason(gold.subject, score)
			if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
			const altered = {
				...result,
				groups: result.groups.map((group) => ({
					...group,
					value: Number.NaN,
					factors: group.factors.map((factor) => ({
						...factor,
						value: Number.POSITIVE_INFINITY,
					})),
				})),
			}
			const texts = new Narrator()
				.narrate(score, altered)
				.lines.flatMap((line) => [line, ...line.lines])
				.filter((line) => line.role === 'step')
				.map((line) => line.text)
			expect(texts).toEqual([
				'Fees applied',
				'Base fee applied',
				'Service charge applied',
				'Gold bonus applied',
				'Space applied',
				'Room rate applied',
				'Total: 165',
			])
		})

		it('renders any value of a field as whole text', () => {
			const narrator = new Narrator()
			for (const value of STRANGE_VALUES) {
				const text = narrator.value('n', value)
				expect(text.trim()).not.toBe('')
				expect(text).not.toMatch(/undefined|NaN/)
			}
		})
	})

	describe('t6: one field formats one way', () => {
		it('prints one value alike in a fact, an expected value, a list, a solution, and a subject', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const definition = createLogicalDefinition('d', 'D', [
				createRule(
					'r',
					[
						createAtom('cost', 'to', 1250.5),
						createAtom('cost', 'any', [1250.5, 3]),
						createAtom(['terms', 'excess'], 'from', 1250.5),
					],
					createAtom('x', 'equals', true),
				),
			])
			const account = narrator.narrate(
				definition,
				REASON.reason({ cost: 1250.5, terms: { excess: 1250.5 } }, definition),
			)
			expect(account.lines[0]?.lines.map((line) => line.text)).toEqual([
				'cost is $1,250.50, which is at most $1,250.50',
				'cost is $1,250.50, which is one of $1,250.50 or $3.00',
				'places over capacity is $1,250.50, which is at least $1,250.50',
			])
			const solved = createSymbolicDefinition('s', 'S', [
				createEquation('e', createVariable('cost'), createConstant(1250.5), 'cost'),
			])
			expect(renderAccount(narrator.narrate(solved, REASON.reason({}, solved)))).toBe(
				'cost is $1,250.50\n  cost = 1250.5',
			)
			const worn = createFact('c', 'worn', ['?x'])
			const facts = createDeductiveDefinition(
				'f',
				'F',
				[],
				[createDeduction('i', [createFact('p', 'has', ['cost', 1250.5])], worn, { name: 'I' })],
			)
			expect(renderAccount(narrator.describe(facts)).split('\n').at(-1)).toBe(
				'  worn(?x), when cost is $1,250.50',
			)
			const banded = createQuantitativeDefinition('b', 'B', [
				createFactorGroup('g', 'sum', [
					createRangeFactor('r', 'cost', [{ bounds: { minimum: 3, maximum: 1250.5 }, value: 1 }]),
				]),
			])
			expect(renderAccount(narrator.describe(banded), { detail: 'full' }).split('\n').at(-1)).toBe(
				'      $3.00 to $1,250.50: 1',
			)
			expect(narrator.value('cost', 1250.5)).toBe('$1,250.50')
			expect(narrator.value('terms.excess', 1250.5)).toBe('$1,250.50')
			expect(renderSubject({ cost: 1250.5 }, narrator)).toBe('with cost: $1,250.50')
		})

		it('prints one value alike in a condition, and in a step and its gate', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const rules = createLogicalDefinition('d', 'D', [
				createRule(
					'r',
					[
						createAtom(['terms', 'excess'], 'between', [3, 1250.5]),
						createAtom('cost', 'equals', 1250.5),
					],
					createAtom('x', 'equals', true),
					{ name: 'R' },
				),
			])
			expect(renderAccount(narrator.describe(rules)).split('\n').at(-1)).toBe(
				'  applies when places over capacity is in the range $3.00 to $1,250.50 and cost is $1,250.50',
			)
			const worksheet = createQuantitativeDefinition('w', 'W', [
				createFactorGroup(
					'g',
					'sum',
					[
						createFieldFactor('f', 'cost', { name: 'F' }),
						createFieldFactor('e', ['terms', 'excess'], { name: 'E' }),
						createStaticFactor('s', 1, {
							name: 'S',
							checks: [{ field: 'cost', operator: 'below', value: 1250.5 }],
						}),
					],
					{ name: 'G' },
				),
			])
			const subject = { cost: 1250.5, terms: { excess: 1250.5 } }
			expect(
				renderAccount(narrator.narrate(worksheet, REASON.reason(subject, worksheet)), {
					detail: 'full',
				}).split('\n'),
			).toEqual([
				'W: 2501',
				'G: 2501',
				'  F: 1250.5',
				'    cost is $1,250.50',
				'  E: 1250.5',
				'    places over capacity is $1,250.50',
				'  S did not apply',
				'    cost is $1,250.50, which is not less than $1,250.50',
				'Total: 2501',
			])
		})
	})

	describe('t7: a supplied word keeps its case', () => {
		it('prints a label, a rule name, and a value byte for byte', () => {
			const definition = createLogicalDefinition('d', 'the LOAN', [
				createRule('r', [createAtom('tier', 'equals', 'gOLD')], createAtom('ok', 'equals', true), {
					name: 'aPPROVED tier',
				}),
				createRule('s', [createAtom('ok', 'equals', true)], createAtom('x', 'equals', true), {
					name: 'LAST',
				}),
			])
			const account = new Narrator({ glossary: { labels: { tier: 'iD Trade' } } }).narrate(
				definition,
				REASON.reason({ tier: 'gOLD' }, definition),
			)
			expect(renderAccount(account).split('\n')).toEqual([
				'the LOAN holds',
				'  aPPROVED tier applies',
				'    iD Trade is gOLD',
			])
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'the LOAN holds, because aPPROVED tier applies (iD Trade is gOLD)',
			)
		})

		it('prints a group, a factor, a description, and a target byte for byte', () => {
			const narrator = new Narrator({
				glossary: { labels: { tier: 'iD Trade', x: 'the X' }, units: { tier: 'plain' } },
			})
			const worksheet = createQuantitativeDefinition('w', 'the SUM', [
				createFactorGroup(
					'g',
					'sum',
					[createFieldFactor('f', 'tier', { name: 'fACTOR', description: 'As iT is.' })],
					{ name: 'gROUP' },
				),
			])
			expect(
				renderAccount(narrator.narrate(worksheet, REASON.reason({ tier: 2 }, worksheet))).split(
					'\n',
				),
			).toEqual(['the SUM: 2', 'gROUP: 2', '  fACTOR: 2', '    iD Trade is 2', 'Total: 2'])
			expect(renderAccount(narrator.describe(worksheet), { detail: 'full' }).split('\n')).toEqual([
				'the SUM',
				'  Total of the values that apply',
				'gROUP',
				'  Total of the values that apply',
				'  fACTOR',
				'    As iT is.',
				'    taken from iD Trade',
			])
			const solved = createSymbolicDefinition('s', 'S', [
				createEquation('e', createVariable('x'), createConstant(1), 'x', { name: 'eQUATION' }),
			])
			expect(renderAccount(narrator.describe(solved)).split('\n')).toEqual([
				'S',
				'eQUATION',
				'  the X = 1',
				'  solves for the X',
			])
		})

		it('prints a predicate, its sentence, a term, a deduction, and an entry key byte for byte', () => {
			const read = createFact('p', 'rEad', ['?X'])
			const facts = createDeductiveDefinition(
				'f',
				'F',
				[createFact('k', 'rEad', ['aDa'])],
				[createDeduction('i', [read], createFact('c', 'kNown', ['?X']), { name: 'iNFER' })],
			)
			const sentences = new Narrator({
				glossary: { labels: {}, predicates: { kNown: '{{1}} is kNOWN' } },
			})
			expect(renderAccount(sentences.describe(facts)).split('\n')).toEqual([
				'F',
				'iNFER',
				'  ?X is kNOWN, when rEad(?X)',
			])
			expect(renderAccount(sentences.narrate(facts, REASON.reason({}, facts)))).toBe(
				'Facts derived: 1\naDa is kNOWN',
			)
			const table = createQuantitativeDefinition('q', 'Q', [
				createFactorGroup('g', 'sum', [createLookupFactor('l', 'n', { 'oAK Wood': 1 })]),
			])
			expect(renderAccount(sentences.describe(table), { detail: 'full' }).split('\n').at(-1)).toBe(
				'      oAK Wood: 1',
			)
		})
	})

	describe('t8: a count names what it counts', () => {
		it('counts the met rules of the enabled ones, beside a goal', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('a', [createAtom('n', 'above', 1)], createAtom('a', 'equals', true)),
				createRule('c', [createAtom('n', 'above', 9)], createAtom('c', 'equals', true)),
				createRule('b', [createAtom('a', 'equals', true)], createAtom('b', 'equals', true)),
				createRule('d', [createAtom('n', 'above', 0)], createAtom('d', 'equals', true), {
					enabled: false,
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({ n: 5 }, definition))
			expect(account.lines[0]?.text).toBe('Loan holds')
			expect(account.lines[1]).toEqual({
				role: 'step',
				decisive: false,
				text: 'Rules of Loan that apply: 2 of 3',
				summary: 'Rules of Loan that apply: 2 of 3',
				source: {},
				gaps: [],
				lines: [],
			})
		})

		it('counts in the verdict where there is no goal, once, whatever the last rule settled on', () => {
			const definition = buildWorkshopGates()
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const texts = ['calm', 'crowd', 'dawn', 'festival'].map((name) => {
				const { subject } = requireValue(WORKSHOP_GATES[name])
				const account = narrator.narrate(definition, REASON.reason(subject, definition))
				return renderAccount(account, { detail: 'full' })
					.split('\n')
					.filter((text) => /\d of \d/.test(text))
			})
			expect(texts).toEqual([
				['Rules of Booking gates that apply: 0 of 5'],
				['Rules of Booking gates that apply: 1 of 5'],
				['Rules of Booking gates that apply: 2 of 5'],
				['Rules of Booking gates that apply: 5 of 5'],
			])
			const { subject } = requireValue(WORKSHOP_GATES.calm)
			const calm = narrator.narrate(definition, REASON.reason(subject, definition))
			expect(renderAccount(calm)).toBe('Rules of Booking gates that apply: 0 of 5')
			expect(renderAccount(calm, { detail: 'line' })).toBe(
				'Rules of Booking gates that apply: 0 of 5',
			)
		})

		it('counts the met rules of the enabled ones, without a goal', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('a', [createAtom('n', 'above', 1)], createAtom('a', 'equals', true)),
				createRule('b', [createAtom('n', 'above', 9)], createAtom('b', 'equals', true)),
				createRule('d', [createAtom('n', 'above', 0)], createAtom('d', 'equals', true), {
					enabled: false,
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({ n: 5 }, definition))
			expect(account.lines[0]?.summary).toBe('Rules of Loan that apply: 1 of 2 (a)')
		})
	})

	describe('t8: a count reads for any number', () => {
		it('names what it counts at 0, 1, and 5, alone and with the rules that apply', () => {
			const narrator = new Narrator()
			const counts = [0, 1, 5].map((total) => {
				const rules = Array.from({ length: total }, (_, index) =>
					createRule(
						`r${String(index)}`,
						[createAtom('n', 'above', 0)],
						createAtom(`k${String(index)}`, 'equals', true),
						{ name: `R${String(index)}` },
					),
				)
				const definition = createLogicalDefinition('d', 'Loan', rules)
				// A synthetic unmet empty-rule result exercises Narrator's 0-of-0 count branch cleanly
				// because LogicalReasoner refuses empty rules.
				const result =
					total === 0
						? ({
								reasoning: 'logical',
								conclusion: 'unmet',
								rules: [],
								count: 0,
								success: true,
								trace: [],
								refusals: [],
								faults: [],
								repairs: [],
								defaulted: [],
							} as const)
						: createLogicalReasoner().reason({ n: 1 }, definition)
				const account = narrator.narrate(definition, result)
				const counted = account.lines.find((line) => / that apply: /u.test(line.text))
				return [counted?.text, counted?.summary]
			})
			expect(counts).toEqual([
				['Rules of Loan that apply: 0 of 0', 'Rules of Loan that apply: 0 of 0'],
				['Rules of Loan that apply: 1 of 1', 'Rules of Loan that apply: 1 of 1'],
				[
					'Rules of Loan that apply: 5 of 5',
					'Rules of Loan that apply: 5 of 5 (R0, R1, R2, R3, and 1 more)',
				],
			])
		})
	})

	// T13. Each fault is the subject door's own, or the engine's over a check.
	describe('t13: a fault states what its fault holds', () => {
		const door = createSubjectDoor()
		const narrator = new Narrator({
			glossary: {
				labels: { amount: 'the AMOUNT', 'plan.term': 'plan term' },
				units: { amount: 'money', 'plan.term': 'month' },
				formats: {
					money: { style: 'currency', currency: 'USD' },
					month: { style: 'unit', unit: 'month' },
				},
			},
		})
		const kinds = Object.keys(FAULT_SHAPES)
		const words = Object.entries(FAULT_WORDS)

		it('states the kind a missing field needed, and nothing received', () => {
			const { faults } = door.admit({}, objectShape(FAULT_SHAPES))
			expect(faults.map((fault) => fault.reason)).toEqual(kinds.map(() => 'missing'))
			expect(faults.map((fault) => narrator.explain(fault))).toEqual(
				words.map(([kind, word]) => `${kind} is not known, and must be ${word}`),
			)
			const union = door.admit({}, objectShape({ u: unionShape(numberShape(), nullShape()) }))
			expect(union.faults.map((fault) => narrator.explain(fault))).toEqual([
				'u is not known, and must be one of its allowed forms',
			])
		})

		it('states the kind a field of another kind needed, and what it got', () => {
			const received = [
				[new Map(), 'a special object'],
				[Symbol('mark'), 'Symbol(mark)'],
			] as const
			for (const [value, word] of received) {
				const subject = Object.fromEntries(kinds.map((kind) => [kind, value]))
				const { faults } = door.admit(subject, objectShape(FAULT_SHAPES))
				expect(faults.map((fault) => fault.reason)).toEqual(kinds.map(() => 'type'))
				expect(faults.map((fault) => narrator.explain(fault))).toEqual(
					words.map(([kind, expected]) => `${kind} must be ${expected}, and ${word} is not`),
				)
			}
			const { faults } = door.admit({ u: 5 }, objectShape({ u: undefinedShape() }))
			expect(faults.map((fault) => narrator.explain(fault))).toEqual([
				'u must be absent, and 5 is not',
			])
			const nested = door.admit(
				{ list: [1, 'x'] },
				objectShape({ list: arrayShape(numberShape()) }),
			)
			expect(nested.faults.map((fault) => narrator.explain(fault))).toEqual([
				'list.1 must be a number, and "x" is not',
			])
		})

		it('states a received value in the words a value prints in, and a text as its preview quotes it', () => {
			for (const [shape, value, received] of FAULT_RECEIPTS) {
				const { faults } = door.admit({ amount: value }, objectShape({ amount: shape }))
				const [fault] = faults
				const text = narrator.explain(requireValue(fault))
				expect([fault?.reason, faults.length]).toEqual(['type', 1])
				expect([text, text.endsWith(`, and ${received} is not`)]).toEqual([text, true])
				// A number, a boolean, and `null` read as the value itself does.
				const told = isNumber(value) || isBoolean(value) || value === null
				expect(told ? narrator.value('amount', value) : received).toBe(received)
			}
		})

		it('reads a value that is no number as no value, as it does everywhere', () => {
			for (const value of FAULT_ABSENCES) {
				const { faults } = door.admit({ amount: value }, objectShape({ amount: numberShape() }))
				expect(faults).toEqual([
					{ reason: 'type', path: ['amount'], expected: 'number', received: String(value) },
				])
				expect(faults.map((fault) => narrator.explain(fault))).toEqual([
					'the AMOUNT is not known, and must be a number',
				])
				expect(narrator.value('amount', value)).toBe('not known')
			}
		})

		it("states a bound in its field's unit, with what it got, and a length plain", () => {
			for (const [shape, value, text] of FAULT_BOUNDS) {
				const { faults } = door.admit({ amount: value }, objectShape({ amount: shape }))
				expect(faults.map((fault) => [fault.reason, narrator.explain(fault)])).toEqual([
					['constraint', text],
				])
			}
			const { faults } = door.admit(
				{ plan: { term: 3 } },
				objectShape({ plan: objectShape({ term: numberShape({ min: 6 }) }) }),
			)
			expect(faults.map((fault) => narrator.explain(fault))).toEqual([
				'plan term must be at least 6 mths, and 3 mths is not',
			])
		})

		it('keeps its words for a fault that holds no expectation', () => {
			for (const [subject, shape, texts] of FAULT_PLAIN) {
				const { faults } = door.admit(subject, shape)
				expect(faults.map((fault) => narrator.explain(fault))).toEqual(texts)
			}
		})

		it('writes a fault in an account as explain does, with the gaps its words needed', () => {
			const bare = new Narrator({ glossary: { labels: {}, units: { size: 'acre', side: 'yard' } } })
			const definition = createLogicalDefinition(
				'd',
				'Loan',
				[createRule('r', [createAtom('amount', 'above', 1)], createAtom('x', 'equals', true))],
				{
					shape: objectShape({
						amount: numberShape({ max: 5 }),
						size: numberShape({ min: 2 }),
						note: stringShape({ min: 3 }),
						kind: stringShape(),
						plot: integerShape(),
						side: arrayShape(numberShape()),
						sold: stringShape(),
					}),
				},
			)
			const result = REASON.reason(
				{ amount: 9, size: 1, note: 'a', kind: 5n, plot: 1.5, side: 4, sold: true },
				definition,
			)
			const account = bare.narrate(definition, result)
			expect(account.lines[0]?.lines.map((line) => line.text)).toEqual(
				result.faults.map((fault) => bare.explain(fault)),
			)
			expect(account.lines[0]?.lines.map((line) => [line.text, line.gaps])).toEqual([
				[
					'amount must be at most 5, and 9 is not',
					[
						{ word: 'label', field: ['amount'] },
						{ word: 'unit', field: ['amount'] },
					],
				],
				[
					'size must be at least 2, and 1 is not',
					[
						{ word: 'label', field: ['size'] },
						{ word: 'format', unit: 'acre' },
					],
				],
				['note must have a length of at least 3', [{ word: 'label', field: ['note'] }]],
				['kind must be text, and 5n is not', [{ word: 'label', field: ['kind'] }]],
				[
					'plot must be a whole number, and 1.5 is not',
					[
						{ word: 'label', field: ['plot'] },
						{ word: 'unit', field: ['plot'] },
					],
				],
				[
					'side must be a list, and 4 is not',
					[
						{ word: 'label', field: ['side'] },
						{ word: 'format', unit: 'yard' },
					],
				],
				['sold must be text, and true is not', [{ word: 'label', field: ['sold'] }]],
			])
		})

		// The engine keeps one fault for a field, and a second reader's kind is not in it.
		it('states no expectation to a reader that needed another kind than the one fault holds', () => {
			const definition = createLogicalDefinition('d', 'Loan', [
				createRule('r', [createAtom('tier', 'above', 1)], createAtom('x', 'equals', true), {
					name: 'Number',
				}),
				createRule('s', [createAtom('tier', 'equals', 'gold')], createAtom('y', 'equals', true), {
					name: 'Text',
				}),
			])
			const account = new Narrator().narrate(definition, REASON.reason({}, definition))
			expect(renderAccount(account).split('\n')).toEqual([
				'Loan gave no answer',
				'  Number cannot be decided',
				'    tier is not known, and must be a number',
				'  Text cannot be decided',
				'    tier is not known',
			])
			const odd = new Narrator().narrate(definition, REASON.reason({ tier: ['a'] }, definition))
			expect(renderAccount(odd).split('\n')).toEqual([
				'Loan gave no answer',
				'  Number cannot be decided',
				'    tier must be a number, and a list is not',
				'  Text cannot be decided',
				'    tier is not a value that can be used',
			])
			const worksheet = createQuantitativeDefinition('q', 'Q', [
				createFactorGroup('g', 'sum', [
					createFieldFactor('f', 'tier', { name: 'Field' }),
					createLookupFactor('l', 'tier', { gold: 1 }, { name: 'Lookup' }),
				]),
			])
			const sheet = new Narrator().narrate(worksheet, REASON.reason({}, worksheet))
			expect(renderAccount(sheet).split('\n')).toEqual([
				'Q gave no answer',
				'  Field found no value to use',
				'    tier is not known, and must be a number',
				'  Lookup found no value to use',
				'    tier is not known',
			])
		})

		it('rewords one expectation, one received word, one bound, or one frame alone', () => {
			const reworded = new Narrator({
				lexicon: {
					expected: { number: 'a figure' },
					received: { instance: 'a thing' },
					constraints: { max: 'no more than {{limit}}' },
					frames: { 'fault.type': '{{label}}: {{expected}}, not {{received}}' },
				},
			})
			const shape = objectShape({ a: numberShape(), b: numberShape({ max: 5 }), c: stringShape() })
			const { faults } = door.admit({ a: new Map(), b: 9 }, shape)
			expect(faults.map((fault) => reworded.explain(fault))).toEqual([
				'a: a figure, not a thing',
				'b must be no more than 5, and 9 is not',
				'c is not known, and must be text',
			])
			const worded = new Narrator({
				lexicon: { values: { true: 'yes', false: 'no', null: 'nil' } },
			})
			const texts = [true, false, null, 'true'].map((value) => {
				const { faults: read } = door.admit({ a: value, b: 1, c: '' }, shape)
				return read.map((fault) => worded.explain(fault))
			})
			expect(texts).toEqual([
				['a must be a number, and yes is not'],
				['a must be a number, and no is not'],
				['a must be a number, and nil is not'],
				['a must be a number, and "true" is not'],
			])
		})
	})

	describe('t14: a number refusal has a sentence', () => {
		const shape = objectShape({
			rate: numberShape(),
			years: numberShape(),
			values: arrayShape(numberShape()),
		})
		const narrator = new Narrator({ glossary: { labels: { rate: 'the RATE' } } })

		it('words each refusal reason over a real text', () => {
			const texts = REFUSAL_SENTENCES.map(([reason, text, mappings]) => {
				const { refusals } = compileEntities(scanNumbers(text), [...mappings], text, shape)
				const refusal = requireValue(refusals?.items.find((item) => item.reason === reason))
				return narrator.explain(refusal)
			})
			expect(texts).toEqual(REFUSAL_SENTENCES.map((row) => row[3]))
			expect([...new Set(REFUSAL_SENTENCES.map(([reason]) => reason))]).toEqual(
				NUMBER_REFUSAL_REASONS,
			)
		})

		it('words each cause a number could not be read for, over a real text', () => {
			const texts = UNREADABLE_SENTENCES.map(([cause, text]) => {
				const mappings = [REFUSAL_MAPPINGS.rate]
				const { refusals } = compileEntities(scanNumbers(text), mappings, text, shape)
				const refusal = requireValue(refusals?.items.find((item) => item.unreadable === cause))
				expect(refusal.reason).toBe('unreadable')
				return narrator.explain(refusal)
			})
			expect(texts).toEqual(
				UNREADABLE_SENTENCES.map(
					([, , refused, cause]) =>
						`"${refused}" was not taken, because ${cause} (considered for the RATE)`,
				),
			)
			// The reader produces `signed` no longer, and a record can still hold it.
			expect(
				NUMBER_UNREADABLE_REASONS.filter(
					(cause) => !UNREADABLE_SENTENCES.some(([held]) => held === cause),
				),
			).toEqual(['signed'])
			expect(
				narrator.explain({
					text: '"-5"',
					start: 0,
					end: 2,
					reason: 'unreadable',
					unreadable: 'signed',
				}),
			).toBe('"-5" was not taken, because it carries a sign')
			expect(narrator.explain({ text: '"5"', start: 0, end: 1, reason: 'unreadable' })).toBe(
				'"5" was not taken, because it could not be read as an exact number',
			)
		})

		it('answers one line for a record that stops answering part of the way through', () => {
			const refusal = { text: '"5"', start: 0, end: 1, reason: 'unreadable', field: ['rate'] }
			const fault = { reason: 'type', path: ['rate'], expected: 'number', received: '"x"' }
			const texts = [refusal, fault].flatMap((record) =>
				Array.from({ length: 80 }, (_, length) => {
					const reads = Array.from({ length }).values()
					const failing = new Proxy(record, {
						get: (target, key) => {
							if (reads.next().done === true) throw new Error('refused')
							return Reflect.get(target, key)
						},
					})
					return String(Reflect.apply(narrator.explain, narrator, [failing]))
				}),
			)
			expect(new Set(texts)).toEqual(
				new Set([
					'not known',
					'"5" was not taken, because it could not be read as an exact number (considered for the RATE)',
					'the RATE must be a number, and "x" is not',
				]),
			)
		})

		it('answers one whole line for every record, whatever it holds', () => {
			const records: readonly unknown[] = [
				...createHostileValues(),
				...STRANGE_VALUES,
				...MALFORMED_RECORDS,
			]
			for (const record of records) {
				expect(Reflect.apply(narrator.explain, narrator, [record])).toBe('not known')
			}
			expect(
				STRANGE_RECORDS.map(([record]) => Reflect.apply(narrator.explain, narrator, [record])),
			).toEqual(STRANGE_RECORDS.map(([, text]) => text))
		})
	})

	describe('t9: one word is overridable alone', () => {
		it('changes only the sentences of one comparison in one wording', () => {
			const definition = buildWorkshopRules()
			const shipped = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const worded = new Narrator({
				glossary: WORKSHOP_GLOSSARY,
				lexicon: { comparisons: { to: { holds: 'stays within' } } },
			})
			const held = REASON.reason(WORKSHOP_BASE, definition)
			expect(renderAccount(shipped.narrate(definition, held), { detail: 'full' })).toBe(
				WORKSHOP_HELD_FULL.join('\n'),
			)
			expect(
				renderAccount(worded.narrate(definition, held), { detail: 'full' }).split('\n'),
			).toEqual(WORKSHOP_HELD_FULL.map((text) => text.replace('is at most', 'stays within')))
			const over = REASON.reason({ ...WORKSHOP_BASE, cost: 2000 }, definition)
			expect(renderAccount(worded.narrate(definition, over), { detail: 'line' })).toBe(
				'Workshop booking does not hold, because cost is $2,000.00, which is more than $1,250.00',
			)
			expect(worded.narrate(definition, over)).toEqual(shipped.narrate(definition, over))
		})

		it('writes another language from a complete set of words and a locale', () => {
			const narrator = new Narrator({
				locale: 'de-DE',
				lexicon: {
					comparisons: { from: { holds: 'mindestens', fails: 'unter' } },
					rules: { met: 'gilt', unmet: 'gilt nicht' },
					frames: {
						'rule.because': '{{name}} {{verdict}}, weil {{reasons}}',
						'fact.compared': '{{label}} {{actual}} ist, also {{comparison}} {{expected}}',
						'result.count': '{{met}} von {{total}} Regeln gelten',
					},
					verdicts: { met: 'steht' },
				},
				glossary: { labels: { preis: 'der Preis' }, units: { preis: 'count' } },
			})
			const definition = createLogicalDefinition('d', 'Der Kredit', [
				createRule('r', [createAtom('preis', 'from', 1000)], createAtom('x', 'equals', true)),
			])
			const account = narrator.narrate(definition, REASON.reason({ preis: 1500 }, definition))
			expect(account.lines.map((line) => line.summary)).toEqual([
				'Der Kredit steht, weil der Preis 1.500 ist, also mindestens 1.000',
				'1 von 1 Regeln gelten',
				'r gilt, weil der Preis 1.500 ist, also mindestens 1.000',
			])
		})
	})

	describe('t10: a missing domain word is reported', () => {
		it('reports exactly the removed label, unit, format, and name, from audit and on the lines', () => {
			const rules = buildWorkshopRules()
			const definition = {
				...rules,
				rules: rules.rules.map((rule) => (rule.id === 'quiet' ? { ...rule, name: 'quiet' } : rule)),
			}
			const { start: _start, ...labels } = WORKSHOP_GLOSSARY.labels
			const { cost: _cost, ...units } = WORKSHOP_GLOSSARY.units
			const { decibel: _decibel, ...formats } = WORKSHOP_GLOSSARY.formats
			const narrator = new Narrator({ glossary: { ...WORKSHOP_GLOSSARY, labels, units, formats } })
			const gaps: readonly GlossaryGap[] = [
				{ word: 'name', part: 'rule', id: 'quiet' },
				{ word: 'label', field: 'start' },
				{ word: 'format', unit: 'decibel' },
				{ word: 'unit', field: 'cost' },
			]
			expect(narrator.audit([definition])).toEqual(gaps)
			const account = narrator.narrate(definition, REASON.reason(WORKSHOP_BASE, definition))
			const lines = [...account.lines]
			for (const line of lines) lines.push(...line.lines)
			const carried = new Set(lines.flatMap((line) => line.gaps).map((gap) => JSON.stringify(gap)))
			expect([...carried].toSorted()).toEqual(gaps.map((gap) => JSON.stringify(gap)).toSorted())
			const texts = renderAccount(account, { detail: 'full' }).split('\n')
			expect(texts).toContain('  start is 10, which is in the range 8 to 18')
			expect(texts).toContain('  cost is 1000, which is at most 1250')
			expect(texts).toContain('quiet applies')
			const guide = narrator.describe(definition)
			const parts = [...guide.lines]
			for (const line of parts) parts.push(...line.lines)
			expect(
				[
					...new Set(parts.flatMap((line) => line.gaps).map((gap) => JSON.stringify(gap))),
				].toSorted(),
			).toEqual(gaps.map((gap) => JSON.stringify(gap)).toSorted())
		})

		it('reports what a worksheet and its guide lack, from audit and on the lines', () => {
			const named = buildWorkshopFees()
			const fees = {
				...named,
				groups: named.groups.map((group) => ({
					...group,
					...(group.id === 'share' ? { name: 'share' } : {}),
					factors: group.factors.map((factor) =>
						factor.id === 'towels' ? { ...factor, name: 'towels' } : factor,
					),
				})),
			}
			const { season: _season, ...labels } = WORKSHOP_GLOSSARY.labels
			const { 'terms.rate': _rate, ...units } = WORKSHOP_GLOSSARY.units
			const narrator = new Narrator({
				glossary: { ...WORKSHOP_GLOSSARY, labels, units, values: { fees: 'guilder' } },
			})
			const guide = [...narrator.describe(fees).lines]
			for (const line of guide) guide.push(...line.lines)
			const gaps: readonly GlossaryGap[] = [
				{ word: 'name', part: 'group', id: 'share' },
				{ word: 'name', part: 'factor', id: 'towels' },
				{ word: 'unit', field: ['terms', 'rate'] },
				{ word: 'label', field: 'season' },
				{ word: 'format', unit: 'guilder' },
			]
			expect(narrator.audit([fees])).toEqual(gaps)
			// A guide prints no value of a field, so the field's unit is the worksheet's to miss.
			expect(new Set(guide.flatMap((line) => line.gaps).map((gap) => JSON.stringify(gap)))).toEqual(
				new Set(gaps.filter(({ word }) => word !== 'unit').map((gap) => JSON.stringify(gap))),
			)
			const peak = requireValue(WORKSHOP_FEES.peak)
			const lines = [...narrator.narrate(fees, REASON.reason(peak.subject, fees)).lines]
			for (const line of lines) lines.push(...line.lines)
			const carried = new Set(lines.flatMap((line) => line.gaps).map((gap) => JSON.stringify(gap)))
			expect([...carried].toSorted()).toEqual(gaps.map((gap) => JSON.stringify(gap)).toSorted())
			expect(lines.map((line) => line.text)).toEqual(
				expect.arrayContaining([
					'share: 1.35',
					'towels: 20',
					'hourly rate is 20',
					'looked up by season: season is peak',
				]),
			)
		})

		it('carries a removed word on every line whose text or summary changes without it', () => {
			const quote = createQuantitativeDefinition(
				'fees',
				'Quote',
				[
					createFactorGroup(
						'stay',
						'sum',
						[
							createStaticFactor('seats', 10, { name: 'Seats' }),
							createFieldFactor('guests', 'guests', { name: 'Guests', weight: 2 }),
						],
						{ name: 'Stay', base: 10, bounds: { minimum: 5 } },
					),
				],
				{ base: 100, bounds: { minimum: 50, maximum: 1500 } },
			)
			const runs: ReadonlyArray<readonly [Definition, Subject]> = [
				...Object.values(WORKSHOP_SUBJECTS).map(
					({ subject }) => [buildWorkshopRules(), subject] as const,
				),
				...Object.values(WORKSHOP_GATES).map(
					({ subject }) => [buildWorkshopGates(), subject] as const,
				),
				...Object.values(WORKSHOP_SCORES).map(
					({ subject }) => [buildWorkshopScore(), subject] as const,
				),
				...Object.values(WORKSHOP_FEES).map(
					({ subject }) => [buildWorkshopFees(), subject] as const,
				),
				...Object.values(WORKSHOP_AREA).map(
					({ subject }) => [buildWorkshopArea(), subject] as const,
				),
				...Object.values(WORKSHOP_QUOTES).map(
					({ subject }) => [buildWorkshopQuote(), subject] as const,
				),
				...Object.values(WORKSHOP_CHARGES).map(
					({ subject }) => [buildWorkshopCharge(), subject] as const,
				),
				[{ ...buildWorkshopFacts(), depth: 10 }, {}],
				[buildWorkshopKin(), { member: 'gold' }],
				[buildWorkshopKin('backward'), { member: 'gold' }],
				[quote, { guests: 1234 }],
			]
			const { labels, units, formats, predicates } = WORKSHOP_GLOSSARY
			const removals: ReadonlyArray<readonly [string, Glossary]> = [
				...Object.keys(labels).map(
					(key) =>
						[
							`label ${key}`,
							{
								...WORKSHOP_GLOSSARY,
								labels: Object.fromEntries(Object.entries(labels).filter(([word]) => word !== key)),
							},
						] as const,
				),
				// A solution's unit is optional, as the unit of a definition's value is.
				...Object.keys(units)
					.filter((key) => key !== 'charge' && key !== 'deposit')
					.map(
						(key) =>
							[
								`unit ${key}`,
								{
									...WORKSHOP_GLOSSARY,
									units: Object.fromEntries(Object.entries(units).filter(([word]) => word !== key)),
								},
							] as const,
					),
				...Object.keys(formats).map(
					(key) =>
						[
							`format ${key}`,
							{
								...WORKSHOP_GLOSSARY,
								formats: Object.fromEntries(
									Object.entries(formats).filter(([word]) => word !== key),
								),
							},
						] as const,
				),
				...Object.keys(predicates).map(
					(key) =>
						[
							`predicate ${key}`,
							{
								...WORKSHOP_GLOSSARY,
								predicates: Object.fromEntries(
									Object.entries(predicates).filter(([word]) => word !== key),
								),
							},
						] as const,
				),
			]
			const complete = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const missed = removals.flatMap(([removed, glossary]) => {
				const narrator = new Narrator({ glossary })
				return runs.flatMap(([definition, subject]) => {
					const result = REASON.reason(subject, definition)
					const [whole, less] = [complete, narrator].map((writer) => {
						const lines = [
							...writer.narrate(definition, result).lines,
							...writer.describe(definition).lines,
						]
						for (const line of lines) lines.push(...line.lines)
						return lines
					})
					return requireValue(less).flatMap((line, index) => {
						const other = requireValue(requireValue(whole)[index])
						const carried = line.gaps.map(
							(gap) =>
								`${gap.word} ${gap.field === undefined ? String(gap.unit ?? gap.id) : formatField(gap.field)}`,
						)
						const changed = line.text !== other.text || line.summary !== other.summary
						return changed && !carried.includes(removed) ? [[removed, line.text]] : []
					})
				})
			})
			expect(missed).toEqual([])
		}, 20_000)

		it('carries a missing name on every line whose text or summary prints its id', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const logical = [
				[buildWorkshopRules(), WORKSHOP_SUBJECTS],
				[buildWorkshopGates(), WORKSHOP_GATES],
			] as const
			const quantitative = [
				[buildWorkshopScore(), WORKSHOP_SCORES],
				[buildWorkshopFees(), WORKSHOP_FEES],
			] as const
			const runs: ReadonlyArray<readonly [string, Definition, Definition, Subject]> = [
				...logical.flatMap(([definition, cases]) =>
					Object.values(cases).flatMap(({ subject }) =>
						definition.rules.map(
							({ id }) =>
								[
									`rule ${id}`,
									definition,
									{
										...definition,
										rules: definition.rules.map((rule) =>
											rule.id === id ? { ...rule, name: id } : rule,
										),
									},
									subject,
								] as const,
						),
					),
				),
				...quantitative.flatMap(([definition, cases]) =>
					Object.values(cases).flatMap(({ subject }) =>
						definition.groups.flatMap((group) =>
							[group, ...group.factors].map(
								({ id }) =>
									[
										`${id === group.id ? 'group' : 'factor'} ${id}`,
										definition,
										{
											...definition,
											groups: definition.groups.map((part) => ({
												...part,
												name: part.id === id ? id : part.name,
												factors: part.factors.map((factor) =>
													factor.id === id ? { ...factor, name: id } : factor,
												),
											})),
										},
										subject,
									] as const,
							),
						),
					),
				),
			]
			const missed = runs.flatMap(([removed, definition, unnamed, subject]) => {
				const result = REASON.reason(subject, definition)
				const [whole, less] = [definition, unnamed].map((described) => {
					const lines = [
						...narrator.narrate(described, result).lines,
						...narrator.describe(described).lines,
					]
					for (const line of lines) lines.push(...line.lines)
					return lines
				})
				return requireValue(less).flatMap((line, index) => {
					const other = requireValue(requireValue(whole)[index])
					const carried = line.gaps.map((gap) => `${String(gap.part)} ${String(gap.id)}`)
					const changed = line.text !== other.text || line.summary !== other.summary
					return changed && !carried.includes(removed) ? [[removed, line.text]] : []
				})
			})
			expect(missed).toEqual([])
			expect(runs.length).toBeGreaterThan(100)
		})

		it("carries another rule's missing name on the line whose condition prints it", () => {
			const definition = createLogicalDefinition('d', 'D', [
				createRule('adult', [createAtom('age', 'from', 18)], createAtom('adult', 'equals', true)),
				createRule('ok', [createAtom('adult', 'equals', true)], createAtom('ok', 'equals', true), {
					name: 'Approved',
				}),
			])
			const guide = new Narrator({
				glossary: { labels: { age: 'Age' }, units: { age: 'plain' } },
			}).describe(definition)
			expect(guide.lines[2]?.summary).toBe('Approved applies when adult applies')
			expect(guide.lines[2]?.gaps).toEqual([{ word: 'name', part: 'rule', id: 'adult' }])
		})

		it('reports nothing for the complete glossary, over every fixture', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const definitions = [
				buildWorkshopRules(),
				buildWorkshopGates(),
				buildWorkshopScore(),
				buildWorkshopFees(),
				buildWorkshopArea(),
				buildWorkshopFacts(),
				buildWorkshopQuote(),
				buildWorkshopCharge(),
				buildWorkshopKin(),
			]
			expect(narrator.audit(definitions)).toEqual([])
			const guides = definitions.flatMap((definition) => narrator.describe(definition).lines)
			for (const line of guides) guides.push(...line.lines)
			expect(guides.flatMap((line) => line.gaps)).toEqual([])
			const account = narrator.narrate(
				buildWorkshopRules(),
				REASON.reason(WORKSHOP_BASE, buildWorkshopRules()),
			)
			const lines = [...account.lines]
			for (const line of lines) lines.push(...line.lines)
			expect(lines.flatMap((line) => line.gaps)).toEqual([])
		})

		it('carries the gaps of a refusal, of a value, and of a solution on their lines', () => {
			const narrator = new Narrator({
				glossary: { labels: {}, values: { score: 'acre' }, units: { area: 'acre' } },
			})
			const score = buildWorkshopScore()
			const area = buildWorkshopArea()
			const refused = requireValue(WORKSHOP_AREA.refused)
			const solved = requireValue(WORKSHOP_AREA.solved)
			const gold = requireValue(WORKSHOP_SCORES.gold)
			expect(
				narrator.narrate(area, REASON.reason(refused.subject, area)).lines[0]?.lines[0]?.gaps,
			).toEqual([{ word: 'label', field: 'depth' }])
			expect(narrator.narrate(area, REASON.reason(solved.subject, area)).lines[0]?.gaps).toEqual([
				{ word: 'label', field: 'area' },
				{ word: 'format', unit: 'acre' },
			])
			expect(narrator.narrate(score, REASON.reason(gold.subject, score)).lines[0]?.gaps).toEqual([
				{ word: 'format', unit: 'acre' },
			])
		})

		it('reports the unit of a band, and the format of a value its entries are in', () => {
			const narrator = new Narrator({
				glossary: {
					labels: WORKSHOP_GLOSSARY.labels,
					units: { cost: 'plain', guests: 'head' },
					values: { quote: 'guilder' },
				},
			})
			const quote = buildWorkshopQuote()
			const missed: readonly GlossaryGap[] = [
				{ word: 'unit', field: 'hours' },
				{ word: 'format', unit: 'head' },
				{ word: 'format', unit: 'guilder' },
			]
			expect(narrator.audit([quote])).toEqual(missed)
			const lines = [...narrator.describe(quote).lines]
			for (const line of lines) lines.push(...line.lines)
			const found = ['oak: 12.5', '3 to 8: 50', 'any value: 75', 'at least 20: 15.125'].map(
				(text) => lines.find((line) => line.text === text)?.gaps,
			)
			expect(found).toEqual([
				[{ word: 'format', unit: 'guilder' }],
				[{ word: 'unit', field: 'hours' }],
				[],
				[
					{ word: 'format', unit: 'head' },
					{ word: 'format', unit: 'guilder' },
				],
			])
		})

		it('reports a missing name of an equation and of a deduction, and asks no name of a proof line with one', () => {
			const charge = buildWorkshopCharge()
			const unnamed = {
				...charge,
				equations: charge.equations.map((equation) => ({ ...equation, name: equation.id })),
			}
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const gaps = narrator.describe(unnamed).lines.map((line) => line.gaps)
			expect(gaps).toEqual([
				[],
				[{ word: 'name', part: 'equation', id: 'charge' }],
				[{ word: 'name', part: 'equation', id: 'deposit' }],
			])
			const kin = buildWorkshopKin('backward')
			const result = REASON.reason({}, kin)
			const nameless = {
				...kin,
				deductions: kin.deductions.map((deduction) => ({ ...deduction, name: deduction.id })),
			}
			const proved = [kin, nameless, { ...kin, deductions: [] }].map(
				(definition) => narrator.narrate(definition, result).lines[0]?.lines[0],
			)
			expect(proved.map((line) => [line?.text, line?.gaps])).toEqual([
				['alice is a grandparent of cara (confidence 85.5%), through Grandparents', []],
				[
					'alice is a grandparent of cara (confidence 85.5%), through grandparent',
					[{ word: 'name', part: 'deduction', id: 'grandparent' }],
				],
				[
					'alice is a grandparent of cara (confidence 85.5%), through grandparent',
					[{ word: 'name', part: 'deduction', id: 'grandparent' }],
				],
			])
		})

		it('counts a formatter as a format', () => {
			const narrator = new Narrator({
				glossary: { labels: {}, values: { score: 'acre' } },
				formatters: { acre: renderInterpretUnit },
			})
			const score = buildWorkshopScore()
			const gold = requireValue(WORKSHOP_SCORES.gold)
			const account = narrator.narrate(score, REASON.reason(gold.subject, score))
			expect(account.lines[0]?.gaps).toEqual([])
			expect(account.lines[0]?.text).toBe('Booking score: unit:165')
		})
	})

	describe("t15: the guide's table is the definition's table", () => {
		it('prints every entry of a lookup as the value the engine gives its key, and the fallback as that of any other', () => {
			const tables: ReadonlyArray<Readonly<Record<string, number>>> = [
				{ oak: 12.5, pine: 8, 'a: b': -3 },
				{ 10: 1, 9: 2, true: 3, '1.5': 4, '-0': 5 },
				Object.fromEntries(TRICKY_KEYS.map((key, index) => [key, index + 0.5])),
			]
			for (const table of tables) {
				for (const fallback of [undefined, 99.5]) {
					const definition = createQuantitativeDefinition('d', 'D', [
						createFactorGroup('g', 'sum', [
							createLookupFactor('l', 'n', table, fallback === undefined ? {} : { fallback }),
						]),
					])
					const raws = [...Object.keys(table), 'no such key'].map((key) => {
						const result = REASON.reason({ n: key }, definition)
						if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
						return [key, result.groups[0]?.factors[0]?.raw] as const
					})
					const printed = raws.flatMap(([key, raw]) => {
						if (raw === undefined) return []
						if (key === 'no such key') return [`fallback: ${String(raw)}`]
						return [`${key === '' ? '""' : key}: ${String(raw)}`]
					})
					const source = new Narrator().describe(definition).lines[1]?.lines[1]?.lines[0]
					expect(source?.text).toBe('looked up by n')
					expect(source?.lines.map((line) => line.text)).toEqual(printed)
					expect(printed).toHaveLength(raws.length - (fallback === undefined ? 1 : 0))
				}
			}
		})

		it('prints bands whose first to hold a value gives what the engine gives it, over every drawn table', () => {
			const values = Array.from({ length: 45 }, (_, index) => index / 2 - 6)
			const readings = buildBandTables().flatMap((definition) => {
				const source = new Narrator().describe(definition).lines[1]?.lines[1]?.lines[0]
				const rows = (source?.lines ?? []).map((line) => {
					const [range = '', value = ''] = line.text.split(': ')
					return {
						bounds: parseWordedRange(range),
						fallback: range === 'fallback',
						value: Number(value),
					}
				})
				return values.map((value) => {
					const result = REASON.reason({ n: value }, definition)
					if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
					const row =
						rows.find(
							({ bounds }) =>
								bounds !== undefined &&
								value >= (bounds.minimum ?? Number.NEGATIVE_INFINITY) &&
								value <= (bounds.maximum ?? Number.POSITIVE_INFINITY),
						) ?? rows.find(({ fallback }) => fallback)
					return { read: row?.value, raw: result.groups[0]?.factors[0]?.raw }
				})
			})
			expect(readings.filter(({ read, raw }) => read !== raw)).toEqual([])
			expect(readings.filter(({ raw }) => raw === 99.5).length).toBeGreaterThan(100)
			expect(readings.filter(({ raw }) => raw === undefined).length).toBeGreaterThan(100)
		})

		it('prints an entry before the changes its factor makes, whatever the unit of the value', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const quote = buildWorkshopQuote()
			const result = REASON.reason(requireValue(WORKSHOP_QUOTES.oak).subject, quote)
			if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
			expect(result.groups[0]?.factors.map(({ raw, value }) => [raw, value])).toEqual([
				[12.5, 12.5],
				[30, 28],
				[50, 50],
			])
			const texts = renderAccount(narrator.describe(quote), { detail: 'full' }).split('\n')
			expect(texts).toContain('      oak: $12.50')
			expect(texts).toContain('      at most 4: 30')
		})

		it('prints no entry, band, or fallback but at full detail', () => {
			for (const definition of [buildWorkshopQuote(), buildWorkshopFees(), buildWorkshopScore()]) {
				const account = new Narrator().describe(definition)
				const lines = [...account.lines]
				for (const line of lines) lines.push(...line.lines)
				const tables = lines.filter((line) => / by | range /u.test(line.text))
				const entries = tables.flatMap((line) => line.lines)
				const full = renderAccount(account, { detail: 'full' }).split('\n')
				const reasons = renderAccount(account).split('\n')
				expect(entries.length).toBeGreaterThan(2)
				expect(entries.filter(({ text }) => !full.includes(`      ${text}`))).toEqual([])
				expect(entries.filter(({ text }) => reasons.includes(`      ${text}`))).toEqual([])
			}
		})
	})

	describe("t16: a worksheet's changes account for its number", () => {
		it('words each operation as plain arithmetic that gives the engine its value', () => {
			for (const [operation, value, operand, text, changed] of TRANSFORM_READINGS) {
				const definition = createQuantitativeDefinition('d', 'D', [
					createFactorGroup('g', 'sum', [
						createFieldFactor('f', 'n', {
							transforms: [{ operation, ...(operand === undefined ? {} : { operand }) }],
						}),
					]),
				])
				expect(
					renderAccount(new Narrator().narrate(definition, REASON.reason({ n: value }, definition)))
						.split('\n')
						.slice(2, 5),
				).toEqual([`  f: ${String(changed)}`, `    n is ${String(value)}`, `    changes: ${text}`])
			}
		})

		it('words an operand left out as the engine takes it', () => {
			for (const [operation, text, changed] of ABSENT_OPERAND_READINGS) {
				const definition = createQuantitativeDefinition('d', 'D', [
					createFactorGroup('g', 'sum', [
						createStaticFactor('f', 7, { transforms: [{ operation }] }),
					]),
				])
				const account = new Narrator().narrate(definition, REASON.reason({}, definition))
				expect(renderAccount(account).split('\n').slice(2, 5)).toEqual([
					`  f: ${String(changed)}`,
					'    fixed at 7',
					`    changes: ${text}`,
				])
			}
		})

		it('gives the engine its value from the number, the changes, and the bounds it prints, over drawn chains', () => {
			const next = seededRandom(WORKSHOP_TREE_SEED)
			const operands: readonly [number, ...number[]] = [0.5, 2, 3, 10, -4, 25]
			const bounds: readonly [Bounds, ...Bounds[]] = [
				{},
				{ minimum: 2 },
				{ maximum: 9.5 },
				{ minimum: -1, maximum: 30 },
			]
			const readings = Array.from({ length: 400 }, () => {
				const overrides = {
					transforms: Array.from({ length: 1 + Math.floor(next() * 3) }, () => ({
						operation: pickMember(MATH_OPERATIONS, next),
						operand: pickMember(operands, next),
					})),
					bounds: pickMember(bounds, next),
				}
				const number = pickMember(operands, next)
				const factor = pickMember(
					[
						createStaticFactor('f', number, overrides),
						createFieldFactor('f', 'n', overrides),
						createLookupFactor('f', 'n', { [String(number)]: 6.25 }, overrides),
						createRangeFactor('f', 'n', [{ bounds: { maximum: -90 }, value: 1 }], {
							...overrides,
							fallback: 1.75,
						}),
					],
					next,
				)
				const definition = createQuantitativeDefinition('d', 'D', [
					createFactorGroup('g', 'sum', [factor]),
				])
				const result = REASON.reason({ n: number }, definition)
				if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
				const texts = renderAccount(new Narrator().narrate(definition, result)).split('\n')
				const raw = texts.flatMap((text) => {
					const read = /^ {4}(?:n is|fixed at|before its changes:) (.+)$/u.exec(text)?.[1]
					return read === undefined ? [] : [Number(read)]
				})
				const [changes] = texts.flatMap((text) => /^ {4}changes: (.+)$/u.exec(text)?.[1] ?? [])
				const [range] = texts.flatMap((text) => /^ {4}bounds: (.+)$/u.exec(text)?.[1] ?? [])
				const { minimum, maximum } = parseWordedRange(range ?? 'any value') ?? {}
				const changed = computeChanges(raw[0] ?? Number.NaN, changes ?? '')
				const least = Math.max(changed, minimum ?? Number.NEGATIVE_INFINITY)
				return {
					answered: result.success,
					sources: raw.length,
					read: Math.min(least, maximum ?? Number.POSITIVE_INFINITY),
					value: result.groups[0]?.factors[0]?.value ?? Number.NaN,
				}
			}).filter(({ answered }) => answered)
			expect(readings.length).toBeGreaterThan(300)
			expect(readings.filter(({ sources }) => sources !== 1)).toEqual([])
			expect(
				readings.filter(
					({ read, value }) => !(Math.abs(read - value) <= 1e-9 * Math.max(1, Math.abs(value))),
				),
			).toEqual([])
		})

		it('prints the number before its changes beside every change, even where they leave it as it was', () => {
			const definition = createQuantitativeDefinition('d', 'D', [
				createFactorGroup('g', 'sum', [
					createLookupFactor(
						'l',
						'n',
						{ a: 10 },
						{ transforms: [{ operation: 'multiply', operand: 3 }], bounds: { maximum: 10 } },
					),
				]),
			])
			const account = new Narrator().narrate(definition, REASON.reason({ n: 'a' }, definition))
			expect(renderAccount(account).split('\n').slice(2, 7)).toEqual([
				'  l: 10',
				'    looked up by n: n is a',
				'    before its changes: 10',
				'    changes: times 3',
				'    bounds: at most 10',
			])
		})

		it('prints no change of a result that holds no number before it, of a refused run, or of a factor that did not apply', () => {
			const quote = buildWorkshopQuote()
			const result = REASON.reason(requireValue(WORKSHOP_QUOTES.oak).subject, quote)
			if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
			const dropped = {
				...result,
				groups: result.groups.map((group) => ({
					...group,
					factors: group.factors.map(({ id, applied, value, fallback }) => ({
						id,
						applied,
						value,
						fallback,
					})),
				})),
			}
			const costly = REASON.reason(requireValue(WORKSHOP_QUOTES.costly).subject, quote)
			const texts = [dropped, costly].map((read) =>
				renderAccount(new Narrator().narrate(quote, read), { detail: 'full' }),
			)
			expect(texts.filter((text) => text.includes('changes'))).toEqual([])
			expect(renderAccount(new Narrator().narrate(quote, result))).toContain(
				'    changes: 90% of it',
			)
		})

		// The review's two parts add to 5.5, and the precision makes the number 6.
		it('prints the precision that moves a value, before the total, and not in the one line', () => {
			const parts = createQuantitativeDefinition(
				't',
				'T',
				[createFactorGroup('g', 'sum', [createStaticFactor('a', 2.5), createStaticFactor('b', 3)])],
				{ precision: 0 },
			)
			const account = new Narrator().narrate(parts, REASON.reason({}, parts))
			expect(renderAccount(account).split('\n')).toEqual([
				'T: 6',
				'g: 5.5',
				'  a: 2.5',
				'    fixed at 2.5',
				'  b: 3',
				'    fixed at 3',
				'decimal places: 0',
				'Total: 6',
			])
			expect(renderAccount(account, { detail: 'line' })).toBe('T: 6')
			const named = new Narrator({
				lexicon: { frames: { 'worksheet.precision': 'to {{places}}' } },
			})
			expect(renderAccount(named.narrate(parts, REASON.reason({}, parts)))).toContain('\nto 0\n')
		})

		it('accounts for its value from its groups, its base, its bounds, and its precision, under every aggregation', () => {
			const readings = AGGREGATIONS.flatMap((aggregation) =>
				[undefined, 0, 1, 2, 6].flatMap((precision) =>
					[
						[2.5, 3],
						[1.005, 7.25],
						[3, 4],
						[-2.45, 0.125],
					].flatMap(([first = 0, second = 0]) =>
						[0, 0.25].map((base) => {
							const definition = createQuantitativeDefinition(
								'd',
								'D',
								[first, second].map((value, index) =>
									createFactorGroup(`g${String(index)}`, 'sum', [createStaticFactor('s', value)]),
								),
								{
									aggregation,
									base,
									bounds: { minimum: -2, maximum: 9.75 },
									...(precision === undefined ? {} : { precision }),
								},
							)
							const result = REASON.reason({}, definition)
							if (!isQuantitativeResult(result)) throw new Error('Expected a quantitative result')
							const texts = renderAccount(new Narrator().narrate(definition, result)).split('\n')
							const [places] = texts.flatMap(
								(text) => /^decimal places: (.+)$/u.exec(text)?.[1] ?? [],
							)
							const values = texts.flatMap((text) => {
								const value = /^g\d: (.+)$/u.exec(text)?.[1]
								return value === undefined ? [] : [Number(value)]
							})
							const sum = values.reduce((total, value) => total + value, 0)
							const held = {
								sum,
								product: values.reduce((total, value) => total * value, 1),
								average: sum / values.length,
								minimum: Math.min(...values),
								maximum: Math.max(...values),
							}[aggregation]
							const whole = Math.min(9.75, Math.max(-2, base + held))
							const scale = 10 ** Number(places ?? 0)
							const read = places === undefined ? whole : Math.round(whole * scale) / scale
							return { precision, places, whole, read, value: result.value, text: texts[0] }
						}),
					),
				),
			)
			expect(
				readings.filter(
					({ text, value }) => text !== `D: ${Object.is(value, -0) ? '-0' : String(value)}`,
				),
			).toEqual([])
			const authored = readings.filter(({ precision }) => precision !== undefined)
			expect(authored.filter(({ read, value }) => read !== value)).toEqual([])
			expect(
				readings.filter(
					({ precision, places, whole, value }) =>
						places !== (precision === undefined || whole === value ? undefined : String(precision)),
				),
			).toEqual([])
			const stated = authored.filter(({ places }) => places !== undefined)
			expect(new Set(stated.map(({ places }) => places))).toEqual(new Set(['0', '1', '2', '6']))
		})

		it('writes the whole worksheet of a score', () => {
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const quote = buildWorkshopQuote()
			const ash = REASON.reason(requireValue(WORKSHOP_QUOTES.ash).subject, quote)
			expect(renderAccount(narrator.narrate(quote, ash)).split('\n')).toEqual([
				'Workshop quote: $137.00',
				'base: $10.00, added to the rest',
				'Hire: $127.00',
				'  base: $5.00, added to the rest',
				'  Material rate: $6.00',
				'    its fallback, because no entry matches material: material is ash',
				'    weight: 2',
				'  Session charge: $60.00',
				'    set by the first range hours booked falls in: hours booked is 10',
				'    before its changes: 75',
				'    changes: 90% of it, then plus 0.4, then rounded up to a whole number',
				'    bounds: $28.00 to $60.00',
				'  Deposit: $50.00',
				'    fixed at $50.00',
				'  bounds: at most $500.00',
				'Crowd: $0.00',
				'  Crowd charge: $0.00',
				'    its fallback, because no entry matches guest count: guest count is 5',
				'bounds: at least $25.00',
			])
		})
	})

	describe('t17: an equation prints its own tree', () => {
		const names = new Map([
			['first amount', 'a'],
			['second amount', 'b'],
			['outcome', 'out'],
		])
		const labels = Object.fromEntries([...names].map(([label, name]) => [name, label]))
		const narrator = new Narrator({ glossary: { labels } })
		const equations = buildSymbolicTrees().flatMap((tree) => [
			createEquation('e', createVariable('out'), tree, 'out', { name: 'E' }),
			createEquation('e', tree, createVariable('out'), 'out', { name: 'E' }),
		])

		it('reads back, from its text alone, as the tree it was written from, over every tree on each side', () => {
			const readings = equations.map((equation) => {
				const guide = narrator.describe(createSymbolicDefinition('s', 'S', [equation]))
				const [left = '', right = ''] = guide.lines[1]?.lines[0]?.text.split(' = ') ?? []
				return { equation, left: parseSide(left, names), right: parseSide(right, names) }
			})
			expect(readings).toHaveLength(1300)
			expect(
				readings.filter(
					({ equation, left, right }) =>
						canonicalize([left, right]) !== canonicalize([equation.left, equation.right]),
				),
			).toEqual([])
		})

		it('puts every nested operation and negative constant in parentheses, and nothing else', () => {
			const counts = equations.map(({ left, right }) => {
				const nodes = [left, right].flatMap((side) => (side.form === 'operation' ? [side] : []))
				const pending = nodes.flatMap((node) => [node.left, ...(node.right ? [node.right] : [])])
				for (const node of pending) {
					if (node.form !== 'operation') continue
					pending.push(node.left, ...(node.right === undefined ? [] : [node.right]))
				}
				const grouped = pending.filter(
					(node) =>
						node.form === 'operation' || (node.form === 'constant' && Object.is(node.value, -3)),
				)
				const text = renderAccount(
					narrator.describe(
						createSymbolicDefinition('s', 'S', [createEquation('e', left, right, 'out')]),
					),
				)
				return [text.split('(').length - 1, text.split(')').length - 1, grouped.length]
			})
			expect(
				counts.filter(([open, close, grouped]) => open !== grouped || close !== grouped),
			).toEqual([])
			expect(counts.some(([open]) => (open ?? 0) > 3)).toBe(true)
		})

		it('prints one text in the guide and under its solution', () => {
			const charge = buildWorkshopCharge()
			const writer = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const solved = REASON.reason(requireValue(WORKSHOP_CHARGES.floor).subject, charge)
			const account = writer.narrate(charge, solved).lines.map((line) => line.lines[0]?.text)
			const guide = writer.describe(charge).lines.slice(1)
			expect(account).toEqual(
				guide.map(({ lines }) => lines.find(({ text }) => text.includes(' = '))?.text),
			)
			expect(account).toHaveLength(2)
		})

		it('prints no value of an input, and none that its solutions do not hold', () => {
			const charge = buildWorkshopCharge()
			const solved = REASON.reason({ width: 777, depth: 888 }, charge)
			const text = renderAccount(new Narrator().narrate(charge, solved), { detail: 'full' })
			expect(text).not.toMatch(/777|888/u)
			expect(text.split('\n')[0]).toBe('charge is 344988')
		})

		it('asks a label for every variable an equation names, a seeded one included, from audit and on the line', () => {
			const charge = buildWorkshopCharge()
			const bare = new Narrator()
			const gaps = ['charge', 'deposit', 'width', 'depth', 'minimum'].map((field) => ({
				word: 'label',
				field,
			}))
			expect(bare.audit([charge])).toEqual(gaps)
			const lines = [...bare.describe(charge).lines]
			for (const line of lines) lines.push(...line.lines)
			const carried = new Set(lines.flatMap((line) => line.gaps).map((gap) => JSON.stringify(gap)))
			expect(carried).toEqual(new Set(gaps.map((gap) => JSON.stringify(gap))))
			const { minimum: _minimum, ...rest } = WORKSHOP_GLOSSARY.labels
			const lacking = new Narrator({ glossary: { ...WORKSHOP_GLOSSARY, labels: rest } })
			expect(lacking.audit([charge])).toEqual([{ word: 'label', field: 'minimum' }])
		})

		it('prints no right side of an operation the engine reads none of, and the missing word for one it needs', () => {
			const ignored = createOperation('round', createVariable('a'), createVariable('b'))
			const needed = createOperation('add', createVariable('a'))
			const texts = [ignored, needed].map((side) => {
				const equation = createEquation('e', createVariable('out'), side, 'out')
				const line = narrator.describe(createSymbolicDefinition('s', 'S', [equation])).lines[1]
				return line?.lines[0]
			})
			expect(texts.map((line) => line?.text)).toEqual([
				'outcome = first amount rounded to a whole number',
				'outcome = first amount + not known',
			])
			const unlabelled = new Narrator({
				glossary: { labels: { a: 'first amount', out: 'outcome' } },
			})
			const equation = createEquation('e', createVariable('out'), ignored, 'out')
			const guide = unlabelled.describe(createSymbolicDefinition('s', 'S', [equation]))
			expect(guide.lines[1]?.lines[0]?.gaps).toEqual([])
		})
	})

	describe('t18: a derived fact prints its own terms and confidence', () => {
		const { predicates } = WORKSHOP_GLOSSARY

		it('states each derived fact of a forward run, every term in its order, with a confidence below 1', () => {
			const kin = buildWorkshopKin()
			const result = REASON.reason({ member: 'gold' }, kin)
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(kin, result)
			expect(renderAccount(account).split('\n')).toEqual([
				'Facts derived: 2',
				'alice is a grandparent of cara (confidence 85.5%)',
				'alice is wELCOME (confidence 85.5%)',
			])
			expect(account.lines.map(({ role, source }) => [role, source])).toEqual([
				['verdict', {}],
				['step', { fact: 'grandparent-conclusion' }],
				['step', { fact: 'welcome-conclusion' }],
			])
			const sure = {
				...kin,
				facts: kin.facts.map(({ confidence: _confidence, ...fact }) => fact),
				deductions: kin.deductions.map(({ confidence: _confidence, ...deduction }) => deduction),
			}
			const certain = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			expect(
				renderAccount(certain.narrate(sure, REASON.reason({ member: 'silver' }, sure))).split('\n'),
			).toEqual(['Facts derived: 1', 'alice is a grandparent of cara'])
		})

		it('names the facts a forward run derived in its summary, at most the limit, with the gaps of those', () => {
			const people = ['ada', 'bo', 'cy', 'di', 'ed', 'flo']
			const definition = createDeductiveDefinition(
				'd',
				'D',
				people.map((person) => createFact(person, 'known', [person])),
				[
					createDeduction('i', [createFact('p', 'known', ['?x'])], createFact('c', 'out', ['?x']), {
						name: 'I',
					}),
				],
			)
			const result = REASON.reason({}, definition)
			const account = new Narrator().narrate(definition, result)
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'Facts derived: 6 (out(ada); out(bo); out(cy); out(di); and 2 more)',
			)
			expect(account.lines[0]?.text).toBe('Facts derived: 6')
			expect(account.lines[0]?.gaps).toEqual([{ word: 'predicate', id: 'out' }])
			const worded = new Narrator({
				lexicon: { limits: { reasons: 6 } },
				glossary: { labels: {}, predicates: { known: '{{1}} is known', out: '{{1}} is out' } },
			})
			const kin = buildWorkshopKin()
			expect(worded.narrate(definition, result).lines[0]?.gaps).toEqual([])
			expect(renderAccount(worded.narrate(definition, result), { detail: 'line' })).toBe(
				'Facts derived: 6 (ada is out; bo is out; cy is out; di is out; ed is out; and flo is out)',
			)
			const full = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			expect(
				renderAccount(full.narrate(kin, REASON.reason({ member: 'gold' }, kin)), {
					detail: 'line',
				}),
			).toBe(
				'Facts derived: 2 (alice is a grandparent of cara (confidence 85.5%); and alice is wELCOME (confidence 85.5%))',
			)
			const none = { ...definition, facts: [] }
			expect(renderAccount(full.narrate(none, REASON.reason({}, none)), { detail: 'line' })).toBe(
				'Facts derived: 0',
			)
		})

		it('prints a `?` string of a fact as the constant it is, and none a stated fact already holds', () => {
			const known = createFact('k', 'known', ['ada', 'bo'])
			const cases = [
				[['?x', 'bo'], '?x knows bo (confidence 50%)'],
				[['?x', '?y'], '?x knows ?y (confidence 50%)'],
				[['ada', 'bo'], 'Facts derived: 0'],
				[['a?', 'bo'], 'a? knows bo (confidence 50%)'],
			] as const
			const narrator = new Narrator({
				glossary: { labels: {}, predicates: { known: '{{1}} knows {{2}}' } },
			})
			for (const [terms, text] of cases) {
				const goal = createDeduction('i', [known], createFact('c', 'known', terms), {
					name: 'I',
					confidence: 0.5,
				})
				const definition = createDeductiveDefinition('d', 'D', [known], [goal], {
					strategy: 'backward',
				})
				const account = narrator.narrate(definition, REASON.reason({}, definition))
				expect(account.lines[0]?.text).toBe(text)
			}
			const forward = createDeductiveDefinition(
				'd',
				'D',
				[known],
				[createDeduction('i', [known], createFact('c', 'out', ['?z']), { name: 'I' })],
			)
			expect(narrator.narrate(forward, REASON.reason({}, forward)).lines[1]?.text).toBe('out(?z)')
		})

		it("takes the order of a sentence's slots, and every term by {{terms}}", () => {
			const kin = buildWorkshopKin()
			const result = REASON.reason({ member: 'gold' }, kin)
			const sentences: ReadonlyArray<readonly [string, string]> = [
				['{{2}} descends from {{1}}', 'cara descends from alice (confidence 85.5%)'],
				['line of {{terms}}', 'line of alice, cara (confidence 85.5%)'],
				['{{1}} alone', 'grandparent(alice, cara) (confidence 85.5%)'],
				['{{1}}, {{2}}, and {{3}}', 'grandparent(alice, cara) (confidence 85.5%)'],
			]
			for (const [grandparent, text] of sentences) {
				const glossary = { labels: {}, predicates: { ...predicates, grandparent } }
				const narrator = new Narrator({ glossary })
				expect(narrator.narrate(kin, result).lines[1]?.text).toBe(text)
				const gap = text.startsWith('grandparent(')
					? [{ word: 'predicate', id: 'grandparent' }]
					: []
				expect(narrator.narrate(kin, result).lines[1]?.gaps).toEqual(gap)
			}
		})

		it('states a fact as it is authored where its sentence is removed, with exactly that gap, from audit and on the line', () => {
			const { grandparent: _grandparent, ...rest } = predicates
			const narrator = new Narrator({ glossary: { ...WORKSHOP_GLOSSARY, predicates: rest } })
			const gap = { word: 'predicate', id: 'grandparent' }
			for (const kin of [buildWorkshopKin(), buildWorkshopKin('backward')]) {
				expect(narrator.audit([kin])).toEqual([gap])
				const account = narrator.narrate(kin, REASON.reason({ member: 'gold' }, kin))
				const lines = [...account.lines, ...narrator.describe(kin).lines]
				for (const line of lines) lines.push(...line.lines)
				const carried = lines.flatMap((line) => line.gaps)
				expect(carried.length).toBeGreaterThan(2)
				expect(carried.filter((entry) => JSON.stringify(entry) !== JSON.stringify(gap))).toEqual([])
			}
			const forward = buildWorkshopKin()
			const texts = renderAccount(
				narrator.narrate(forward, REASON.reason({ member: 'gold' }, forward)),
			)
			expect(texts.split('\n')[1]).toBe('grandparent(alice, cara) (confidence 85.5%)')
			expect(renderAccount(narrator.describe(forward)).split('\n').at(-1)).toBe(
				'  ?x is wELCOME, when grandparent(?x, ?z) and wOrkshop tier is gold',
			)
		})

		it('writes the fact of a backward run, and the step that proved it', () => {
			const kin = buildWorkshopKin('backward')
			const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(
				kin,
				REASON.reason({}, kin),
			)
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'alice is a grandparent of cara (confidence 85.5%)',
				'  alice is a grandparent of cara (confidence 85.5%), through Grandparents',
			])
			expect(renderAccount(account, { detail: 'line' })).toBe(
				'alice is a grandparent of cara (confidence 85.5%)',
			)
			expect(account.lines[0]?.source).toEqual({ fact: 'grandparent-conclusion' })
			expect(account.lines[0]?.lines[0]?.source).toEqual({
				deduction: 'grandparent',
				fact: 'grandparent-conclusion',
			})
		})

		it('names the deduction of the proof, and derives nothing where none has a step', () => {
			const first = createDeduction(
				'first',
				[createFact('p', 'known', ['?x'])],
				createFact('a', 'out', ['ada']),
				{ name: 'First' },
			)
			const goal = createDeduction(
				'goal',
				[createFact('q', 'never', ['?x'])],
				createFact('b', 'out', ['?who']),
				{ name: 'Goal', confidence: 0.5 },
			)
			const known = createFact('k', 'known', ['ada'])
			const narrator = new Narrator({
				glossary: { labels: {}, predicates: { out: '{{1}} is out' } },
			})
			const through = createDeductiveDefinition('d', 'D', [known], [first], {
				strategy: 'backward',
			})
			expect(renderAccount(narrator.narrate(through, REASON.reason({}, through)))).toBe(
				'ada is out\n  ada is out, through First',
			)
			const bo = createFact('o', 'out', ['bo'])
			const stated = createDeductiveDefinition('d', 'D', [bo], [goal], { strategy: 'backward' })
			expect(renderAccount(narrator.narrate(stated, REASON.reason({}, stated)))).toBe(
				'Facts derived: 0',
			)
			const other = createDeductiveDefinition(
				'd',
				'D',
				[known],
				[
					{ ...first, premises: [createFact('n', 'never', [])], name: 'Blocked' },
					goal,
					{ ...first, id: 'last', name: 'Last' },
				],
				{ strategy: 'backward' },
			)
			expect(renderAccount(narrator.narrate(other, REASON.reason({}, other)))).toBe(
				'ada is out\n  ada is out, through Last',
			)
			const unproved = createDeductiveDefinition('d', 'D', [], [goal], { strategy: 'backward' })
			expect(renderAccount(narrator.narrate(unproved, REASON.reason({}, unproved)))).toBe(
				'Facts derived: 0',
			)
		})

		it("prints a has fact as a field only where it can only be the subject's", () => {
			const pets = createDeductiveDefinition(
				'pets',
				'Pets',
				[createFact('pet', 'has', ['alice', 'dog'])],
				[
					createDeduction(
						'owner',
						[createFact('p', 'has', ['?who', 'dog'])],
						createFact('c', 'has', ['?who', 'lead']),
						{ name: 'Owner' },
					),
				],
			)
			const narrator = new Narrator({ glossary: { labels: { alice: 'Alice' } } })
			expect(renderAccount(narrator.narrate(pets, REASON.reason({}, pets)))).toBe(
				'Facts derived: 1\nhas(alice, lead)',
			)
			expect(narrator.audit([pets])).toEqual([{ word: 'predicate', id: 'has' }])
			const worded = new Narrator({
				glossary: { labels: {}, predicates: { has: '{{1}} owns a {{2}}' } },
			})
			expect(renderAccount(worded.narrate(pets, REASON.reason({}, pets)))).toBe(
				'Facts derived: 1\nalice owns a lead',
			)
			expect(renderAccount(worded.describe(pets)).split('\n').at(-1)).toBe(
				'  ?who owns a lead, when ?who owns a dog',
			)
		})

		it('quotes every term of a stated fact where one holds the text between terms', () => {
			const build = [
				['alice', 'bob'],
				['alice, bob', 5],
				['alice,', true],
				['', null],
			].map((terms) =>
				createDeductiveDefinition(
					'd',
					'D',
					[createFact('k', 'go', [])],
					[createDeduction('i', [createFact('p', 'go', [])], createFact('c', 'out', terms))],
				),
			)
			const texts = build.map(
				(definition) =>
					new Narrator().narrate(definition, REASON.reason({}, definition)).lines[1]?.text,
			)
			expect(texts).toEqual([
				'out(alice, bob)',
				'out("alice, bob", "5")',
				'out("alice,", "true")',
				'out("", none)',
			])
			const other = new Narrator({ lexicon: { joins: { terms: ' / ' } } })
			const held = requireValue(build[1])
			expect(other.narrate(held, REASON.reason({}, held)).lines[1]?.text).toBe(
				'out(alice, bob / 5)',
			)
		})

		// The review's fact: a term that holds the quote and the join reads as two terms.
		it('reads each stated fact back to its own terms, whatever a term holds', () => {
			const parents = [
				['alice', 'bob'],
				['bob', 'a, b'],
				['a, b', 'q", "r'],
			].map((terms, index) => createFact(`f${String(index)}`, 'parent', terms))
			const definition = createDeductiveDefinition('d', 'D', parents, [
				createDeduction(
					'i',
					[createFact('p', 'parent', ['?x', '?y']), createFact('q', 'parent', ['?y', '?z'])],
					createFact('c', 'grandparent', ['?x', '?z']),
					{ name: 'I' },
				),
			])
			const result = REASON.reason({}, definition)
			expect(new Narrator().narrate(definition, result).lines.map((line) => line.text)).toEqual([
				'Facts derived: 2',
				'grandparent("alice", "a, b")',
				'grandparent("bob", "q\\", \\"r")',
			])
			const misread = QUOTE_FRAMES.flatMap(([frame, open, close]) => {
				const narrator = new Narrator({ lexicon: { frames: { 'value.quoted': frame } } })
				const listed = new Narrator({
					lexicon: { frames: { 'value.quoted': frame } },
					glossary: { labels: {}, predicates: { out: 'out {{terms}}' } },
				})
				return QUOTED_LISTS.flatMap((terms) => {
					const known = createFact('k', 'go', [])
					const stated = createDeductiveDefinition(
						's',
						'S',
						[known],
						[createDeduction('i', [known], createFact('c', 'out', terms), { name: 'I' })],
					)
					const read = REASON.reason({}, stated)
					const bare = narrator.narrate(stated, read).lines[1]?.text ?? ''
					const worded = listed.narrate(stated, read).lines[1]?.text ?? ''
					const texts = [bare.slice('out('.length, -1), worded.slice('out '.length)]
					return texts
						.map((text) => parseListText(text, [', '], open, close))
						.filter((members) => canonicalize(members) !== canonicalize(terms))
				})
			})
			expect(misread).toEqual([])
		})

		it('states only a fact the derivation derived, and nothing a stated fact already holds', () => {
			const apart = createDeductiveDefinition(
				'd',
				'D',
				[createFact('a', 'a', [1]), createFact('b', 'b', [2])],
				[
					createDeduction(
						'i',
						[createFact('p', 'a', ['?x']), createFact('q', 'b', ['?x'])],
						createFact('c', 'c', ['?x']),
						{ name: 'Both' },
					),
				],
				{ strategy: 'backward' },
			)
			const unrelated = {
				...buildWorkshopKin('backward'),
				facts: [
					createFact('ab', 'parent', ['alice', 'bob']),
					createFact('cd', 'parent', ['carl', 'dina']),
				],
			}
			const ground = createDeductiveDefinition(
				'd',
				'D',
				[createFact('k', 'known', ['ada'])],
				[
					createDeduction(
						'i',
						[createFact('p', 'known', ['?x'])],
						createFact('c', 'out', ['ada']),
						{ name: 'First' },
					),
				],
				{ strategy: 'backward' },
			)
			const base = { ...ground, facts: [createFact('o', 'out', ['ada'])] }
			const open = createDeductiveDefinition(
				'd',
				'D',
				[createFact('o', 'out', ['bo'])],
				[
					createDeduction(
						'i',
						[createFact('p', 'known', ['?x'])],
						createFact('c', 'out', ['?who']),
						{ name: 'I' },
					),
				],
				{ strategy: 'backward' },
			)
			// No value is both, and no grandparent stands in the facts, so neither run settles its claim.
			const forward = { ...unrelated, strategy: 'forward' as const }
			expect(REASON.reason({}, forward)).toMatchObject({ success: true, derived: [] })
			expect(REASON.reason({}, { ...apart, strategy: 'forward' })).toMatchObject({ derived: [] })
			const narrator = new Narrator({ glossary: WORKSHOP_GLOSSARY })
			const texts = [apart, unrelated, ground, base, open].map((definition) =>
				renderAccount(narrator.narrate(definition, REASON.reason({}, definition))),
			)
			expect(texts).toEqual([
				'Facts derived: 0',
				'Facts derived: 0',
				'out(ada)\n  out(ada), through First',
				'Facts derived: 0',
				'Facts derived: 0',
			])
			const reworded = new Narrator({
				lexicon: {
					frames: {
						'proof.step': '{{name}} gives {{fact}}',
						'fact.confidence': '[{{fact}}] {{confidence}}',
					},
				},
				glossary: WORKSHOP_GLOSSARY,
			})
			const kin = buildWorkshopKin('backward')
			expect(renderAccount(reworded.narrate(kin, REASON.reason({}, kin)))).toBe(
				'[alice is a grandparent of cara] 85.5%\n  Grandparents gives [alice is a grandparent of cara] 85.5%',
			)
		})

		// A term that opens with `?` is a variable in a pattern, and a key like any other in a fact.
		it('reads a `?` string as a variable in a guide, and as a constant in an account', () => {
			const definition = createDeductiveDefinition(
				'd',
				'D',
				[createFact('k', 'known', ['?x'])],
				[
					createDeduction(
						'i',
						[createFact('p', 'known', ['?y']), createFact('q', 'has', ['?key', 'gold'])],
						createFact('c', 'out', ['?y']),
						{ name: 'I' },
					),
				],
			)
			const narrator = new Narrator({ glossary: { labels: { '?key': 'Key' } } })
			expect(renderAccount(narrator.describe(definition)).split('\n').at(-1)).toBe(
				'  out(?y), when known(?y) and has(?key, gold)',
			)
			expect(
				renderAccount(narrator.narrate(definition, REASON.reason({ tier: 'gold' }, definition))),
			).toBe('Facts derived: 1\nout(?x)')
		})

		it('states a fact of no terms by its predicate alone', () => {
			const rain = createDeductiveDefinition(
				'd',
				'D',
				[createFact('k', 'cloud', [])],
				[createDeduction('i', [createFact('p', 'cloud', [])], createFact('c', 'rain', []))],
			)
			expect(renderAccount(new Narrator().narrate(rain, REASON.reason({}, rain)))).toBe(
				'Facts derived: 1\nrain',
			)
		})

		it('prints a confidence the percent would round as it is, and none from 1', () => {
			const confidences: ReadonlyArray<readonly [number, string]> = [
				[0.855, ' (confidence 85.5%)'],
				[0.8575, ' (confidence 85.75%)'],
				[0.99999, ' (confidence 0.99999)'],
				[0.00001, ' (confidence 0.00001)'],
				[0, ' (confidence 0%)'],
				[1, ''],
			]
			const narrator = new Narrator({
				glossary: { labels: {}, formats: { percent: { style: 'unit', unit: 'percent' } } },
			})
			for (const [confidence, text] of confidences) {
				const known = createFact('k', 'known', [])
				const deduction = createDeduction('i', [known], createFact('c', 'out', []), { confidence })
				const definition = createDeductiveDefinition('d', 'D', [known], [deduction], {
					strategy: 'backward',
				})
				// The engine rounds what it derives, so the fact's own confidence is put back.
				const result = REASON.reason({}, definition)
				if (!isDeductiveResult(result)) throw new Error('Expected a deductive result')
				const derived = result.derived.map((fact) => ({ ...fact, confidence }))
				const account = narrator.narrate(definition, { ...result, derived })
				expect(account.lines[0]?.text).toBe(`out${text}`)
				const rendered = renderAccount(narrator.describe(definition))
				expect(rendered.split('\n').slice(3)).toEqual(
					text === '' ? [] : [`  confidence: ${text.slice(13, -1)}`],
				)
			}
		})

		it('states nothing a capped run derived', () => {
			const facts = buildWorkshopFacts()
			for (const strategy of ['forward', 'backward'] as const) {
				const capped = { ...facts, strategy, depth: strategy === 'forward' ? 1 : 0 }
				const result = REASON.reason({}, capped)
				expect(result.success).toBe(false)
				const account = new Narrator({ glossary: WORKSHOP_GLOSSARY }).narrate(capped, result)
				expect(renderAccount(account, { detail: 'full' })).toBe(
					`Booking facts gave no answer\n  the run did not settle in the passes it was allowed (passes allowed: ${String(capped.depth)})`,
				)
			}
		})
	})

	describe('t25: every refusal names its cause, and states only what it holds', () => {
		const runs = buildRefusedRuns()
		const narrator = new Narrator({ glossary: REFUSED_GLOSSARY })

		it('reaches every cause a reasoner gives, and leaves two to the packages', () => {
			const reached = new Set(
				runs.flatMap(({ result }) => result.refusals.map((refusal) => refusal.cause)),
			)
			expect(REASON_REFUSAL_CAUSES.filter((cause) => !reached.has(cause))).toEqual([
				'unread',
				'silent',
			])
			expect(new Set(runs.map(({ result }) => result.reasoning))).toEqual(
				new Set(['quantitative', 'logical', 'symbolic', 'deductive']),
			)
		})

		it.each(runs)('states the causes of $name', ({ definition, admitted, result, sentences }) => {
			expect(isDefinition(definition)).toBe(admitted)
			expect(result.success).toBe(false)
			const account = narrator.narrate(definition, result)
			const [verdict] = account.lines
			const held = (verdict?.lines ?? []).filter((line) => line.source.refusal !== undefined)
			expect(held.map((line) => line.text)).toEqual(sentences)
			expect(held.map((line) => line.source.refusal)).toEqual(result.refusals)
			// No run is refused by a generic line where its cause is known.
			expect(verdict?.text).toBe(`${definition.name} gave no answer`)
			expect(verdict?.summary.startsWith(`${definition.name} gave no answer, because `)).toBe(true)
			for (const sentence of sentences) expect(verdict?.summary).toContain(sentence)
			const full = renderAccount(account, { detail: 'full' })
			expect(full).not.toMatch(/NaN|undefined|Infinity|∞|\{\{/)
			const gaps = (verdict?.lines ?? []).flatMap((line) => line.gaps)
			expect(admitted ? gaps : []).toEqual([])
		})

		it.each(runs)('explains $name by its ids, in one line', ({ result }) => {
			for (const refusal of result.refusals) {
				const text = narrator.explain(refusal)
				expect(text).toContain(narrator.phrase('causes', refusal.cause))
				const ids = [
					refusal.group,
					refusal.factor,
					refusal.rule,
					refusal.equation,
					refusal.deduction,
				]
				for (const id of ids) expect(text).toContain(id ?? '')
			}
		})

		it('states each member by its own words, and drops what a refusal does not hold', () => {
			const refusal = {
				cause: 'source',
				path: ['rating', 'rent'],
				group: 'rates',
				factor: 'room',
				field: 'room',
				actual: 'loft',
			} as const
			const { actual: _actual, ...bare } = refusal
			const texts = [refusal, bare, { ...refusal, path: [] }, { ...refusal, actual: 'barn' }].map(
				(held) => narrator.explain(held),
			)
			expect(texts).toEqual([
				'rating, rent, rates: room has no entry for the value it read (Room: loft)',
				'rating, rent, rates: room has no entry for the value it read (Room)',
				'rates: room has no entry for the value it read (Room: loft)',
				'rating, rent, rates: room has no entry for the value it read (Room: barn)',
			])
			expect(narrator.explain({ cause: 'source', field: 'guests', actual: 1200 })).toBe(
				'the run has no entry for the value it read (Group size: 1,200)',
			)
			expect(narrator.explain({ cause: 'silent', path: [' '] })).toBe(
				'" " failed and gave no reason',
			)
			expect(narrator.explain({ cause: 'thrown', message: 'a\nb' })).toBe(
				'the run failed while it ran ("a b")',
			)
		})

		it('words each cause by its own override alone', () => {
			for (const cause of REASON_REFUSAL_CAUSES) {
				const worded = new Narrator({ lexicon: { causes: { [cause]: 'stopped' } } })
				const changed = REASON_REFUSAL_CAUSES.filter(
					(other) => worded.explain({ cause: other }) !== new Narrator().explain({ cause: other }),
				)
				expect(changed).toEqual([cause])
				expect(worded.explain({ cause })).toBe('the run stopped')
			}
		})

		it('states a value an engine read and could not compare, and never as one nobody gave', () => {
			const run = runs.find(({ name }) => name === 'a factor with an unknown comparison')
			if (run === undefined) throw new Error('Expected the run')
			const definition = buildGatedQuote('from', false)
			const account = narrator.narrate(definition, {
				...run.result,
				refusals: [],
			})
			expect(renderAccount(account, { detail: 'full' })).not.toContain('not known')
		})
	})

	describe('t27: a proof’s lines are its steps', () => {
		const steps = createDeductiveDefinition(
			'family',
			'Family',
			[
				createFact('ab', 'parent', ['alice', 'bob'], 0.9),
				createFact('bc', 'parent', ['bob', 'cara']),
				createFact('cd', 'parent', ['cara', 'dan']),
			],
			[
				createDeduction(
					'guest',
					[createFact('g', 'far', ['?x', '?z']), createFact('m', 'has', ['member', 'gold'])],
					createFact('guested', 'guest', ['?x']),
					{ name: 'Guests' },
				),
				createDeduction(
					'far',
					[createFact('n', 'near', ['?x', '?y']), createFact('p', 'parent', ['?y', '?z'])],
					createFact('farther', 'far', ['?x', '?z']),
					{ name: 'Two steps', confidence: 0.5 },
				),
				createDeduction(
					'near',
					[createFact('q', 'parent', ['?x', '?y'])],
					createFact('nearer', 'near', ['?x', '?y']),
					{ name: 'One step' },
				),
			],
			{ strategy: 'backward' },
		)
		const predicates = {
			near: '{{1}} is near {{2}}',
			far: '{{1}} is far from {{2}}',
			guest: '{{1}} is a guest',
			parent: '{{1}} is a parent of {{2}}',
		}
		const narrator = new Narrator({ glossary: { labels: { member: 'Member' }, predicates } })

		it('lists each line in order, naming its deduction and stating the final fact', () => {
			const result = REASON.reason({ member: 'gold' }, steps)
			if (!isDeductiveResult(result)) throw new Error('Expected a deductive result')
			const account = narrator.narrate(steps, result)
			expect(renderAccount(account, { detail: 'full' }).split('\n')).toEqual([
				'alice is a guest (confidence 45%)',
				'  alice is near bob (confidence 90%), through One step',
				'  alice is far from cara (confidence 45%), through Two steps',
				'  alice is a guest (confidence 45%), through Guests',
			])
			expect(account.lines[0]?.lines.map((line) => line.source)).toEqual(
				(result.proof ?? []).map(({ deduction, fact }) => ({ deduction, fact: fact.id })),
			)
			const last = account.lines[0]?.lines.at(-1)
			expect(last?.text).toBe(`${account.lines[0]?.text ?? ''}, through Guests`)
			expect(narrator.audit([steps])).toEqual([])
			expect(
				account.lines.flatMap((line) => [line, ...line.lines]).flatMap(({ gaps }) => gaps),
			).toEqual([])
		})

		it('emits no text calling a deduction possible across any run', () => {
			const accounts = collectFixtureAccounts()
			const lines = accounts.flatMap((account) => account.lines)
			for (const line of lines) lines.push(...line.lines)
			expect(
				lines.filter(({ text, summary }) => /possible|supported through|\{\{/.test(text + summary)),
			).toEqual([])
		})
	})

	describe('verify', () => {
		it('reports unexpected finite numbers and missing decisive values accurately', () => {
			const narrator = new Narrator({
				glossary: {
					labels: { age: 'Applicant age' },
					values: { quote: 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			const definition = createQuantitativeDefinition('quote', 'Stay quote', [
				createFactorGroup('g', 'sum', [createStaticFactor('flat', 40, { name: 'Flat fee' })]),
			])
			const result = REASON.reason({}, definition)
			const fabricated = narrator.verify('Stay quote: $99.00', definition, result)
			expect(fabricated.passed).toBe(false)
			expect(fabricated.values.missing).toEqual(['quote'])
			expect(fabricated.values.unexpected).toEqual([99])

			const extraNumber = narrator.verify('Stay quote: $40.00 (note 777)', definition, result)
			expect(extraNumber.passed).toBe(false)
			expect(extraNumber.values.unexpected).toEqual([777])
		})

		it('distinguishes a quantitative part heading from a swapped field value when names match', () => {
			const narrator = new Narrator({ glossary: { labels: { age: 'Age' } } })
			const definition = createQuantitativeDefinition('score', 'Score', [
				createFactorGroup('g', 'sum', [
					createFieldFactor('age-factor', 'age', {
						name: 'Age',
						transforms: [{ operation: 'multiply', operand: 2 }],
					}),
				]),
			])
			const subject = { age: 30 }
			const result = REASON.reason(subject, definition)
			const text = renderAccount(narrator.narrate(definition, result))
			const verified = narrator.verify(text, definition, result, { subject })
			expect(verified).toEqual({
				passed: true,
				polarity: 'matched',
				values: { missing: [], swaps: [], unexpected: [] },
				labels: [],
				comparisons: [],
			})
		})

		it('verifies localized comma decimals and custom lexicon wording', () => {
			const german = new Narrator({
				locale: 'de-DE',
				lexicon: {
					comparisons: { to: { holds: 'ist höchstens', fails: 'ist mehr als' } },
					frames: { 'fact.compared': '{{label}} ist {{actual}} und {{comparison}} {{expected}}' },
				},
				glossary: { labels: { length: 'Bootslänge' } },
			})
			const definition = createLogicalDefinition('berth', 'Liegeplatz', [
				createRule('size', [createAtom('length', 'to', 12)], createAtom('fits', 'equals', true), {
					name: 'Größe',
				}),
			])
			const subject = { length: 12.5 }
			const result = REASON.reason(subject, definition)
			const text = renderAccount(german.narrate(definition, result))
			expect(german.verify(text, definition, result, { subject }).passed).toBe(true)
		})

		it.each([
			{
				operator: 'any',
				listed: ['sailor', 'captain'],
				membership: 'sailor',
				said: 'is one of',
				reversed: 'is not one of',
			},
			{
				operator: 'none',
				listed: ['stowaway', 'pirate'],
				membership: 'sailor',
				said: 'is not one of',
				reversed: 'is one of',
			},
		] as const)(
			'refuses a narration that reverses a $operator membership, and passes the one it wrote',
			({ operator, listed, membership, said, reversed }) => {
				const narrator = new Narrator({ glossary: { labels: { crew: 'crew rank' } } })
				const definition = createLogicalDefinition('berth', 'Berth request', [
					createRule(
						'known',
						[createAtom('crew', operator, [...listed])],
						createAtom('known', 'equals', true),
						{ name: 'Known member' },
					),
				])
				const subject = { crew: membership }
				const result = REASON.reason(subject, definition)
				const text = renderAccount(narrator.narrate(definition, result))
				expect(text).toContain(said)
				const written = narrator.verify(text, definition, result, { subject })
				expect(written.comparisons).toEqual([])
				expect(written.passed).toBe(true)
				const contradicted = narrator.verify(text.replace(said, reversed), definition, result, {
					subject,
				})
				expect(contradicted.comparisons).toEqual(['crew'])
				expect(contradicted.passed).toBe(false)
			},
		)

		it.each([
			{
				operator: 'any',
				listed: ['sailor', 'captain'],
				membership: 'stowaway',
				said: 'is not one of',
				reversed: 'is one of',
			},
			{
				operator: 'none',
				listed: ['sailor', 'pirate'],
				membership: 'sailor',
				said: 'is one of',
				reversed: 'is not one of',
			},
		] as const)(
			'reads the negation before a membership phrase of an unmet $operator claim, and refuses its reversal',
			({ operator, listed, membership, said, reversed }) => {
				const narrator = new Narrator({ glossary: { labels: { crew: 'crew rank' } } })
				const definition = createLogicalDefinition('berth', 'Berth request', [
					createRule(
						'known',
						[createAtom('crew', operator, [...listed])],
						createAtom('known', 'equals', true),
						{ name: 'Known member' },
					),
				])
				const subject = { crew: membership }
				const result = REASON.reason(subject, definition)
				const text = renderAccount(narrator.narrate(definition, result))
				expect(text).toContain(said)
				const written = narrator.verify(text, definition, result, { subject })
				expect(written.comparisons).toEqual([])
				expect(written.passed).toBe(true)
				const contradicted = narrator.verify(text.replace(said, reversed), definition, result, {
					subject,
				})
				expect(contradicted.comparisons).toEqual(['crew'])
				expect(contradicted.passed).toBe(false)
				const negated = narrator.verify(
					text.replace(said, `never ${reversed}`),
					definition,
					result,
					{
						subject,
					},
				)
				expect(negated.comparisons).toEqual([])
				expect(negated.passed).toBe(true)
			},
		)

		it('reports missing polarity on blank narration', () => {
			const narrator = new Narrator()
			const definition = createLogicalDefinition('loan', 'Loan', [
				createRule('ok', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true)),
			])
			const result = REASON.reason({ age: 25 }, definition)
			const verified = narrator.verify('   ', definition, result)
			expect(verified.passed).toBe(false)
			expect(verified.polarity).toBe('missing')
			expect(verified.values.missing).toEqual(['age'])
			expect(verified.labels).toEqual(['age'])
		})

		it('passes clean accounts whose field labels or values contain verdict keywords', () => {
			const narrator = new Narrator({
				glossary: {
					labels: { cost: 'Approved cost', status: 'Review status' },
					units: { cost: 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			const definition = createLogicalDefinition('review', 'Review', [
				createRule(
					'gate',
					[createAtom('cost', 'to', 100), createAtom('status', 'equals', 'pending')],
					createAtom('ok', 'equals', true),
					{ name: 'Cost gate' },
				),
			])
			const subject = { cost: 200, status: 'approved' }
			const result = REASON.reason(subject, definition)
			for (const detail of ['line', 'reasons', 'full'] as const) {
				const text = renderAccount(narrator.narrate(definition, result), { detail })
				const verified = narrator.verify(text, definition, result, { subject })
				expect(verified.passed).toBe(true)
				expect(verified.polarity).toBe('matched')
			}
		})

		it('ignores unrelated leading prepositional negations when reading verdict polarity', () => {
			const narrator = new Narrator({ glossary: { labels: { age: 'Age' } } })
			const definition = createLogicalDefinition('loan', 'Loan review', [
				createRule('ok', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true)),
			])
			const subject = { age: 30 }
			const result = REASON.reason(subject, definition)
			const verified = narrator.verify(
				'With no debt on file the Loan review holds: Age is 30',
				definition,
				result,
				{ subject },
			)
			expect(verified.passed).toBe(true)
			expect(verified.polarity).toBe('matched')
		})

		it('parses de-DE grouped thousands and three-decimal comma fractions without misreading 1,500 as 1500', () => {
			const german = new Narrator({
				locale: 'de-DE',
				glossary: {
					labels: { budget: 'Gesamtbudget', ratio: 'Anteil' },
					units: { budget: 'count', ratio: 'plain' },
				},
			})
			const definition = createLogicalDefinition('check', 'Prüfung', [
				createRule(
					'bounds',
					[createAtom('budget', 'from', 1000), createAtom('ratio', 'from', 1)],
					createAtom('ok', 'equals', true),
				),
			])
			const subject = { budget: 1234.56, ratio: 1.5 }
			const result = REASON.reason(subject, definition)
			const verified = german.verify(
				'Prüfung holds: Gesamtbudget ist 1.234,56 und Anteil ist 1,500',
				definition,
				result,
				{ subject },
			)
			expect(verified.passed).toBe(true)
			expect(verified.values.swaps).toEqual([])
			expect(verified.values.unexpected).toEqual([])
		})

		it('allows identical field values without false swaps and enforces label word boundaries', () => {
			const narrator = new Narrator({
				glossary: { labels: { detail: 'detail', method: 'method' } },
			})
			const definition = createLogicalDefinition('check', 'Check', [
				createRule(
					'ok',
					[createAtom('detail', 'from', 10), createAtom('method', 'from', 10)],
					createAtom('approved', 'equals', true),
				),
			])
			const subject = { detail: 30, method: 30 }
			const result = REASON.reason(subject, definition)
			const sameValues = narrator.verify(
				'Check holds: detail is 30 and method is 30',
				definition,
				result,
				{ subject },
			)
			expect(sameValues.passed).toBe(true)
			expect(sameValues.values.swaps).toEqual([])

			const boundaryDrop = narrator.verify(
				'Check holds: details is 30 and methodology is 30',
				definition,
				result,
				{ subject },
			)
			expect(boundaryDrop.passed).toBe(false)
			expect(boundaryDrop.labels).toEqual(['detail', 'method'])
		})

		it('detects zero and negative swaps and handles cyclic subjects without looping', () => {
			const narrator = new Narrator({
				glossary: { labels: { balance: 'Opening balance', delta: 'Net delta' } },
			})
			const definition = createLogicalDefinition('ledger', 'Ledger check', [
				createRule(
					'ok',
					[createAtom('balance', 'equals', 0), createAtom('delta', 'equals', -50)],
					createAtom('balanced', 'equals', true),
				),
			])
			const subject: Record<string, unknown> = { balance: 0, delta: -50 }
			subject.self = subject
			const result = REASON.reason({ balance: 0, delta: -50 }, definition)
			const clean = narrator.verify(
				renderAccount(narrator.narrate(definition, result)),
				definition,
				result,
				{
					subject,
				},
			)
			expect(clean.passed).toBe(true)

			const swapped = narrator.verify(
				'Ledger check holds: Opening balance is -50 and Net delta is 0',
				definition,
				result,
				{ subject },
			)
			expect(swapped.passed).toBe(false)
			expect(swapped.values.swaps.map((entry) => [entry.field, entry.peer])).toEqual([
				['balance', 'delta'],
				['delta', 'balance'],
			])
		})

		it('rejects a sign-flipped quantitative verdict as inverted rather than ambiguous', () => {
			const narrator = new Narrator({
				glossary: {
					labels: { nightly: 'Nightly fee' },
					units: { nightly: 'money' },
					values: { stay: 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			const definition = createQuantitativeDefinition('stay', 'Stay quote', [
				createFactorGroup('g', 'sum', [createFieldFactor('f', 'nightly', { name: 'Berth' })]),
			])
			const subject = { nightly: 70 }
			const result = REASON.reason(subject, definition)
			const verified = narrator.verify('Stay quote: -$70.00', definition, result, { subject })
			expect(verified.passed).toBe(false)
			expect(verified.polarity).toBe('inverted')
			expect(verified.values.unexpected).toEqual([-70])
		})

		it('detects numeric value swaps written with unrecognized natural verbs', () => {
			const narrator = new Narrator({
				glossary: { labels: { age: 'Age', score: 'credit score' } },
			})
			const definition = createLogicalDefinition('credit', 'Credit policy', [
				createRule(
					'standing',
					[createAtom('age', 'from', 18), createAtom('score', 'from', 640)],
					createAtom('approved', 'equals', true),
					{ name: 'Applicant standing' },
				),
			])
			const subject = { age: 25, score: 720 }
			const result = REASON.reason(subject, definition)
			const swapped = narrator.verify(
				'Credit policy holds: Age reaches 720 while credit score stands at 25',
				definition,
				result,
				{ subject },
			)
			expect(swapped.passed).toBe(false)
			expect(swapped.values.swaps.map((entry) => [entry.field, entry.actual, entry.peer])).toEqual([
				['age', 720, 'score'],
				['score', 25, 'age'],
			])

			const singleClauseSwap = narrator.verify(
				'Credit policy holds: Age totaled 720 with credit score recorded as 25',
				definition,
				result,
				{ subject },
			)
			expect(singleClauseSwap.passed).toBe(false)
			expect(
				singleClauseSwap.values.swaps.map((entry) => [entry.field, entry.actual, entry.peer]),
			).toEqual([
				['age', 720, 'score'],
				['score', 25, 'age'],
			])

			const cleanFreeVerb = narrator.verify(
				'Credit policy holds: Age reaches 25 while credit score stands at 720',
				definition,
				result,
				{ subject },
			)
			expect(cleanFreeVerb.passed).toBe(true)
			expect(cleanFreeVerb.values.swaps).toEqual([])
		})

		it('rejects multi-number clauses that establish zero verified label-to-number links', () => {
			const narrator = new Narrator({
				glossary: { labels: { age: 'Age', score: 'credit score' } },
			})
			const definition = createLogicalDefinition('credit', 'Credit policy', [
				createRule(
					'standing',
					[createAtom('age', 'from', 18), createAtom('score', 'from', 640)],
					createAtom('approved', 'equals', true),
					{ name: 'Applicant standing' },
				),
			])
			const subject = { age: 25, score: 720 }
			const result = REASON.reason(subject, definition)
			const unverified = narrator.verify(
				'Credit policy holds: Age exceeded 640 near 720 while credit score exceeded 18 near 25',
				definition,
				result,
				{ subject },
			)
			expect(unverified.passed).toBe(false)
			expect(
				unverified.values.swaps.map((entry) => [entry.field, entry.actual, entry.peer]),
			).toEqual([
				['age', 720, 'score'],
				['score', 25, 'age'],
			])

			const thresholdFirst = narrator.verify(
				'Credit policy holds: Age exceeds 18 at 25 and credit score is 720',
				definition,
				result,
				{ subject },
			)
			expect(thresholdFirst.passed).toBe(true)
			expect(thresholdFirst.values.swaps).toEqual([])

			const peerBeforeOwn = narrator.verify(
				'Credit policy holds: Age reaches 720 near 25 and credit score stands at 720',
				definition,
				result,
				{ subject },
			)
			expect(peerBeforeOwn.passed).toBe(false)
			expect(
				peerBeforeOwn.values.swaps.map((entry) => [entry.field, entry.actual, entry.peer]),
			).toEqual([['age', 720, 'score']])

			const threeNumberClean = narrator.verify(
				'Credit policy holds: Age exceeds 18 at 25 below 640 and credit score is 720',
				definition,
				result,
				{ subject },
			)
			expect(threeNumberClean.passed).toBe(true)
			expect(threeNumberClean.values.swaps).toEqual([])

			const interveningAnchor = narrator.verify(
				'Credit policy holds: Age / credit score reach 18 / 640',
				definition,
				result,
				{ subject },
			)
			expect(interveningAnchor.passed).toBe(false)
			expect(interveningAnchor.values.swaps.map((entry) => entry.field)).toEqual(['score'])
		})

		it('detects free-verb swaps across negative numbers, currency, percent, and de-DE locale', () => {
			const financialNarrator = new Narrator({
				glossary: {
					labels: { balance: 'Opening balance', delta: 'Net delta', fee: 'Fee', rate: 'Rate' },
					units: { fee: 'money', rate: 'percent' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			const financialDef = createLogicalDefinition('ledger', 'Ledger check', [
				createRule(
					'ok',
					[
						createAtom('balance', 'equals', -25),
						createAtom('delta', 'equals', 40),
						createAtom('fee', 'to', 500),
						createAtom('rate', 'to', 0.1),
					],
					createAtom('balanced', 'equals', true),
				),
			])
			const financialSubject = { balance: -25, delta: 40, fee: 350, rate: 0.05 }
			const financialResult = REASON.reason(financialSubject, financialDef)

			const negSwap = financialNarrator.verify(
				'Ledger check holds: Opening balance sits at 40 while Net delta sits at -25, Fee reached $350.00, Rate stood at 5%',
				financialDef,
				financialResult,
				{ subject: financialSubject },
			)
			expect(negSwap.passed).toBe(false)
			expect(negSwap.values.swaps.map((entry) => [entry.field, entry.actual, entry.peer])).toEqual([
				['balance', 40, 'delta'],
				['delta', -25, 'balance'],
			])

			const currencyPercentSwap = financialNarrator.verify(
				'Ledger check holds: Opening balance is -25, Net delta is 40, Fee reached 5% while Rate stood at $350.00',
				financialDef,
				financialResult,
				{ subject: financialSubject },
			)
			expect(currencyPercentSwap.passed).toBe(false)
			expect(currencyPercentSwap.values.swaps.map((entry) => [entry.field, entry.peer])).toEqual([
				['fee', 'rate'],
				['rate', 'fee'],
			])

			const germanNarrator = new Narrator({
				locale: 'de-DE',
				glossary: {
					labels: { length: 'Bootslänge', width: 'Bootsbreite' },
					units: { length: 'plain', width: 'plain' },
				},
			})
			const germanDef = createLogicalDefinition('berth', 'Liegeplatz', [
				createRule(
					'size',
					[createAtom('length', 'to', 15), createAtom('width', 'to', 6)],
					createAtom('fits', 'equals', true),
				),
			])
			const germanSubject = { length: 12.5, width: 4.2 }
			const germanResult = REASON.reason(germanSubject, germanDef)
			const germanSwap = germanNarrator.verify(
				'Liegeplatz holds: Bootslänge beträgt 4,2 while Bootsbreite beträgt 12,5',
				germanDef,
				germanResult,
				{ subject: germanSubject },
			)
			expect(germanSwap.passed).toBe(false)
			expect(
				germanSwap.values.swaps.map((entry) => [entry.field, entry.actual, entry.peer]),
			).toEqual([
				['length', 4.2, 'width'],
				['width', 12.5, 'length'],
			])
		})

		it('isolates single-clause subrule verdicts without bleed and ignores unknown rule identifiers', () => {
			const narrator = new Narrator({
				glossary: { labels: { age: 'Age', score: 'Credit score' } },
			})
			const definition = createLogicalDefinition('loan', 'Loan review', [
				createRule(
					'age-rule',
					[createAtom('age', 'from', 21)],
					createAtom('adult', 'equals', true),
					{
						name: 'Age rule',
					},
				),
				createRule(
					'ok',
					[createAtom('adult', 'equals', true), createAtom('score', 'from', 700)],
					createAtom('approved', 'equals', true),
					{ name: 'Final review' },
				),
			])
			const unmetSubject = { age: 25, score: 620 }
			const unmetResult = REASON.reason(unmetSubject, definition)
			const singleClauseUnmet = narrator.verify(
				'Loan review does not hold because Age rule applies while Credit score is 620 and Age is 25',
				definition,
				unmetResult,
				{ subject: unmetSubject },
			)
			expect(singleClauseUnmet.passed).toBe(true)
			expect(singleClauseUnmet.polarity).toBe('matched')

			const metSubject = { age: 25, score: 750 }
			const metResult = REASON.reason(metSubject, definition)
			const invertedMainOnly = narrator.verify(
				'Loan review does not hold because Age rule applies while Credit score is 750 and Age is 25',
				definition,
				metResult,
				{ subject: metSubject },
			)
			expect(invertedMainOnly.passed).toBe(false)
			expect(invertedMainOnly.polarity).toBe('inverted')

			const proseOk = narrator.verify(
				'Loan review holds: Age rule applies, everything looks ok, Age is 25 and Credit score is 750',
				definition,
				metResult,
				{ subject: metSubject },
			)
			expect(proseOk).toEqual({
				passed: true,
				polarity: 'matched',
				values: { missing: [], swaps: [], unexpected: [] },
				labels: [],
				comparisons: [],
			})

			const unknownRuleQual: FamilyQualification = {
				id: 'qual-unknown',
				name: 'Quick check',
				passes: [],
			}
			const unknownRuleResult: FamilyQualificationResult = {
				id: 'qual-unknown',
				name: 'Quick check',
				eligibility: 'eligible',
				scopes: {},
				findings: [
					{
						id: 'f1',
						rule: 'ok',
						effect: 'condition',
						state: 'met',
						message: ['Check holds'],
						checks: [
							{
								check: { field: 'age', operator: 'from', value: 18 },
								state: 'met',
								actual: 25,
							},
						],
					},
				],
				derivations: [],
				success: true,
				refusals: [],
				faults: [],
			}
			const unknownRuleOk = narrator.verify(
				'Quick check: eligible. Not ok for extra perks. Age is 25',
				unknownRuleQual,
				unknownRuleResult,
				{ subject: { age: 25 } },
			)
			expect(unknownRuleOk.passed).toBe(true)
			expect(unknownRuleOk.polarity).toBe('matched')
		})

		it('detects fronted and standard subrule contradictions on FamilyQualification and FamilyProgram', () => {
			const narrator = new Narrator({
				glossary: { labels: { age: 'Applicant age', total: 'Total' } },
			})
			const passRule = createRule(
				'adult',
				[createAtom('age', 'from', 18)],
				createAtom('adult', 'equals', true),
				{ name: 'Adult check' },
			)
			const qualification: FamilyQualification = {
				id: 'qual',
				name: 'Qualification review',
				passes: [createLogicalDefinition('gates', 'Gates', [passRule])],
				rulings: [{ id: 'r1', pass: 'gates', rule: 'adult', effect: 'condition' }],
			}
			const qualResult: FamilyQualificationResult = {
				id: 'qual',
				name: 'Qualification review',
				eligibility: 'eligible',
				scopes: {},
				findings: [
					{
						id: 'r1',
						pass: 'gates',
						rule: 'adult',
						effect: 'condition',
						state: 'met',
						message: ['Applicant meets age requirement'],
						checks: [
							{
								check: { field: 'age', operator: 'from', value: 18 },
								state: 'met',
								actual: 25,
							},
						],
					},
				],
				derivations: [],
				success: true,
				refusals: [],
				faults: [],
			}
			const qualFronted = narrator.verify(
				'Qualification review: eligible. Rejected under Adult check: Applicant age is 25',
				qualification,
				qualResult,
				{ subject: { age: 25 } },
			)
			expect(qualFronted.passed).toBe(false)
			expect(qualFronted.polarity).toBe('ambiguous')

			const authorityRule = createRule(
				'limit',
				[createAtom('total', 'above', 100)],
				createAtom('held', 'equals', true),
				{ name: 'High value limit' },
			)
			const program: FamilyProgram = {
				id: 'prog',
				name: 'Program review',
				qualification,
				authority: createLogicalDefinition('auth', 'Authority', [authorityRule]),
			}
			const programResult: FamilyProgramResult = {
				id: 'prog',
				name: 'Program review',
				eligibility: 'eligible',
				status: 'conditional',
				disposition: 'approved',
				qualification: qualResult,
				determinations: [
					{
						id: 'd1',
						rule: 'limit',
						effect: 'limit',
						state: 'met',
						message: ['Requires authority sign-off'],
						checks: [
							{
								check: { field: 'total', operator: 'above', value: 100 },
								state: 'met',
								actual: 250,
							},
						],
					},
				],
				success: true,
				refusals: [],
				faults: [],
			}
			const progFronted = narrator.verify(
				'Program review: eligible with conditions. Rejected under High value limit: Total is 250 and Applicant age is 25',
				program,
				programResult,
				{ subject: { age: 25, total: 250 } },
			)
			expect(progFronted.passed).toBe(false)
			expect(progFronted.polarity).toBe('ambiguous')
		})

		it('detects subrule contradictions even when rule verdicts are fronted', () => {
			const narrator = new Narrator({
				lexicon: {
					frames: {
						'rule.settled': '{{verdict}}: {{name}}',
						'rule.because': '{{verdict}} under {{name}}: {{reasons}}',
					},
					verdicts: { met: 'Approved', unmet: 'Rejected', unread: 'Undecided' },
					rules: { met: 'Approved', unmet: 'Rejected', unread: 'Undecided' },
				},
				glossary: { labels: { age: 'Applicant age', score: 'Credit score' } },
			})
			const definition = createLogicalDefinition('loan', 'Loan review', [
				createRule(
					'credit',
					[createAtom('score', 'from', 640)],
					createAtom('credit', 'equals', true),
					{
						name: 'credit policy',
					},
				),
				createRule(
					'grant',
					[createAtom('credit', 'equals', true), createAtom('age', 'from', 21)],
					createAtom('approved', 'equals', true),
					{ name: 'Final grant' },
				),
			])
			const subject = { age: 25, score: 720 }
			const result = REASON.reason(subject, definition)
			const cleanText = renderAccount(narrator.narrate(definition, result))
			expect(narrator.verify(cleanText, definition, result, { subject }).passed).toBe(true)

			const frontedContradiction = narrator.verify(
				'Approved: Loan review\nRejected under credit policy: Credit score is 720 and Applicant age is 25',
				definition,
				result,
				{ subject },
			)
			expect(frontedContradiction.passed).toBe(false)
			expect(frontedContradiction.polarity).toBe('ambiguous')
		})

		it('rejects all non-copula free-verb swap mutations and fronted subrule contradictions with zero false passes', () => {
			const narrator = new Narrator({
				glossary: { labels: { age: 'Age', score: 'credit score' } },
			})
			const definition = createLogicalDefinition('credit', 'Credit policy', [
				createRule(
					'age-rule',
					[createAtom('age', 'from', 18)],
					createAtom('adult', 'equals', true),
					{
						name: 'age requirement',
					},
				),
				createRule(
					'standing',
					[createAtom('adult', 'equals', true), createAtom('score', 'from', 640)],
					createAtom('approved', 'equals', true),
					{ name: 'credit standing' },
				),
			])
			const subject = { age: 25, score: 720 }
			const result = REASON.reason(subject, definition)
			const verbs = ['reaches', 'stands at', 'is recorded as', 'totaled', 'dropped to'] as const
			const joiners = ['while', 'and', 'with', ','] as const
			const swapSentences = verbs.flatMap((firstVerb) =>
				verbs.flatMap((secondVerb) =>
					joiners.map(
						(joiner) =>
							`Credit policy holds: Age ${firstVerb} 720 ${joiner} credit score ${secondVerb} 25`,
					),
				),
			)
			const missedSwaps = swapSentences.filter((sentence) => {
				const outcome = narrator.verify(sentence, definition, result, { subject })
				return (
					outcome.passed ||
					!outcome.values.swaps.some((swap) => swap.field === 'age' && swap.peer === 'score') ||
					!outcome.values.swaps.some((swap) => swap.field === 'score' && swap.peer === 'age')
				)
			})
			expect(swapSentences).toHaveLength(100)
			expect(missedSwaps).toEqual([])

			const frontedContradictions = [
				'Credit policy holds. Rejected under age requirement: Age is 25 and credit score is 720',
				'Credit policy holds. Denied by age requirement: Age is 25 and credit score is 720',
				'Credit policy holds. Failed: age requirement. Age is 25 and credit score is 720',
				'Credit policy holds. Does not apply: age requirement. Age is 25 and credit score is 720',
				'Credit policy holds. Unmet: age requirement. Age is 25 and credit score is 720',
			]
			const missedContradictions = frontedContradictions.filter((sentence) => {
				const outcome = narrator.verify(sentence, definition, result, { subject })
				return outcome.passed || outcome.polarity !== 'ambiguous'
			})
			expect(missedContradictions).toEqual([])
		})
	})

	describe('registers and frame variants', () => {
		it('produces bit-for-bit identical output when register is undefined or standard', () => {
			const glossary = { labels: { age: 'Applicant age', score: 'Credit score', income: 'Income' } }
			const definition = createLogicalDefinition('loan', 'Loan review', [
				createRule(
					'ok',
					[
						createAtom('age', 'from', 21),
						createAtom('score', 'from', 640),
						createAtom('income', 'from', 45000),
					],
					createAtom('approved', 'equals', true),
					{ name: 'Eligibility' },
				),
			])
			const subject = { age: 25, score: 720, income: 60000 }
			const result = REASON.reason(subject, definition)
			const baseline = new Narrator({ glossary })
			const standard = new Narrator({ glossary, register: 'standard' })
			for (const detail of ['line', 'reasons', 'full'] as const) {
				expect(renderAccount(standard.narrate(definition, result), { detail })).toBe(
					renderAccount(baseline.narrate(definition, result), { detail }),
				)
			}
			expect(standard.describe(definition)).toEqual(baseline.describe(definition))
		})

		it('rotates frame variants deterministically by structural clause ordinal and respects explicit overrides', () => {
			const glossary = { labels: { a: 'Alpha', b: 'Beta', c: 'Gamma' } }
			const definition = createLogicalDefinition('multi', 'Multi check', [
				createRule(
					'all',
					[
						createAtom('a', 'equals', 1),
						createAtom('b', 'equals', 2),
						createAtom('c', 'equals', 3),
					],
					createAtom('ok', 'equals', true),
					{ name: 'All checks' },
				),
			])
			const subject = { a: 1, b: 2, c: 3 }
			const result = REASON.reason(subject, definition)
			const rotated = new Narrator({
				glossary,
				variants: {
					'fact.equal': ['{{label}} is {{actual}}', '{{label}}: {{actual}}'],
				},
			})
			const first = rotated.narrate(definition, result)
			const second = rotated.narrate(definition, result)
			expect(second).toEqual(first)
			expect(first.lines[0]?.lines.map((line) => line.text)).toEqual([
				'Alpha is 1',
				'Beta: 2',
				'Gamma is 3',
			])

			const lexiconWinsOverRegister = new Narrator({
				glossary,
				register: 'plain',
				lexicon: { frames: { 'fact.equal': '{{label}} -> {{actual}}' } },
			})
			expect(
				lexiconWinsOverRegister
					.narrate(definition, result)
					.lines[0]?.lines.map((line) => line.text),
			).toEqual(['Alpha -> 1', 'Beta -> 2', 'Gamma -> 3'])

			const frameReads: string[] = []
			const singleReadLexicon = new Proxy(
				{ frames: { 'fact.equal': '{{label}} -> {{actual}}' } },
				{
					get(target, prop, receiver) {
						if (prop === 'frames') frameReads.push('get:frames')
						return Reflect.get(target, prop, receiver)
					},
					getOwnPropertyDescriptor(target, prop) {
						if (prop === 'frames') frameReads.push('desc:frames')
						return Reflect.getOwnPropertyDescriptor(target, prop)
					},
				},
			)
			const singleReadNarrator = new Narrator({
				glossary,
				register: 'plain',
				lexicon: singleReadLexicon,
			})
			expect(frameReads).toEqual(['desc:frames'])
			expect(
				singleReadNarrator.narrate(definition, result).lines[0]?.lines.map((line) => line.text),
			).toEqual(['Alpha -> 1', 'Beta -> 2', 'Gamma -> 3'])
		})

		it('renders distinct text across plain, concise, and clause registers and verifies each cleanly', () => {
			const glossary = { labels: { age: 'Applicant age', score: 'Credit score' } }
			const definition = createLogicalDefinition('credit', 'Credit review', [
				createRule('age-ok', [createAtom('age', 'from', 21)], createAtom('adult', 'equals', true), {
					name: 'Age rule',
				}),
				createRule(
					'grant',
					[createAtom('adult', 'equals', true), createAtom('score', 'from', 640)],
					createAtom('approved', 'equals', true),
					{ name: 'Credit grant' },
				),
			])
			const subject = { age: 25, score: 720 }
			const result = REASON.reason(subject, definition)
			const rendered = Object.fromEntries(
				(['standard', 'plain', 'concise', 'clause'] as const).map((register) => {
					const narrator = new Narrator({ glossary, register })
					const text = renderAccount(narrator.narrate(definition, result))
					const verified = narrator.verify(text, definition, result, { subject })
					expect(verified.passed).toBe(true)
					expect(verified.polarity).toBe('matched')
					expect(verified.values.missing).toEqual([])
					expect(verified.values.swaps).toEqual([])
					expect(verified.labels).toEqual([])
					return [register, text]
				}),
			)
			expect(rendered).toEqual({
				standard: [
					'Credit review holds',
					'  Age rule applies',
					'    Applicant age is 25, which is at least 21',
					'  Credit score is 720, which is at least 640',
				].join('\n'),
				plain: [
					'Credit review passes',
					'  Age rule is met',
					'    Applicant age is 25, which is at least 21 (a difference of 4)',
					'  Credit score equals 720, and that is at least 640 (a difference of 80)',
				].join('\n'),
				concise: [
					'Credit review: passed',
					'  Age rule: met',
					'    Applicant age: 25, meets 21 (margin 4)',
					'  Credit score: 720, meets 640 (margin 80)',
				].join('\n'),
				clause: [
					'Credit review is satisfied',
					'  Age rule is satisfied',
					'    Applicant age is recorded as 25, which is at least 21 (margin of 4)',
					'  Credit score stands at 720, which is at least 640 (margin of 80)',
				].join('\n'),
			})

			const clauseNarrator = new Narrator({ glossary, register: 'clause' })
			const clauseSummary = renderAccount(clauseNarrator.narrate(definition, result), {
				detail: 'line',
			})
			expect(clauseSummary).toBe(
				'Outcome under Credit review is satisfied, because Age rule is satisfied (Applicant age is recorded as 25, which is at least 21 (margin of 4)); and Credit score stands at 720, which is at least 640 (margin of 80)',
			)
			expect(clauseNarrator.verify(clauseSummary, definition, result, { subject }).passed).toBe(
				true,
			)
			expect(renderAccount(clauseNarrator.describe(definition))).toBe(
				[
					'Credit review',
					'Age rule',
					'  applies when Applicant age is at least 21',
					'Credit grant',
					'  applies when Age rule is satisfied and Credit score is at least 640',
				].join('\n'),
			)

			const subjectReads: string[] = []
			const verifyOptions: Record<string, unknown> = {}
			Object.defineProperty(verifyOptions, 'subject', {
				enumerable: true,
				get: () => {
					subjectReads.push('subject')
					return subject
				},
			})
			expect(clauseNarrator.verify(clauseSummary, definition, result, verifyOptions).passed).toBe(
				true,
			)
			expect(subjectReads).toEqual(['subject'])
		})
	})

	describe('natural-language surface, options, and dynamic read-back', () => {
		it('exposes short labels and resolves shorts, leads, questions, guides, breaches, neighbors, and prose through phrase()', () => {
			const narrator = new Narrator({
				lexicon: {
					breaches: { met: 'is triggered', unmet: 'is clear' },
					neighbors: { before: '{{text}} before "{{word}}"' },
				},
				glossary: {
					labels: { age: 'Applicant age', score: 'Credit score' },
					shorts: { age: 'Age' },
					leads: { age: 'For age,' },
					questions: { age: 'How old is the applicant?' },
					guides: { adult: 'Checks minimum age.' },
				},
			})
			expect(narrator.short('age')).toBe('Age')
			expect(narrator.short('score')).toBe('Credit score')
			expect(narrator.short('missing')).toBe('missing')
			expect(narrator.phrase('shorts', 'age')).toBe('Age')
			expect(narrator.phrase('leads', 'age')).toBe('For age,')
			expect(narrator.phrase('questions', 'age')).toBe('How old is the applicant?')
			expect(narrator.phrase('guides', 'adult')).toBe('Checks minimum age.')
			expect(narrator.phrase('breaches', 'met')).toBe('is triggered')
			expect(narrator.phrase('neighbors', 'before')).toBe('{{text}} before "{{word}}"')
			expect(narrator.phrase('prose', 'because')).toBe('because')
		})

		it('uses lexicon.breaches for breach-sense rules and preserves fact.equal on negated or xor met checks', () => {
			const narrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { age: 'Applicant age', late: 'After hours', evening: 'Evening session' },
					senses: { breachRule: 'breach' },
				},
			})
			const definition = createLogicalDefinition('review', 'Review', [
				createRule(
					'breachRule',
					[createAtom('late', 'equals', true)],
					createAtom('breached', 'equals', true),
					{ name: 'Late fee breach' },
				),
				createRule(
					'sessionRule',
					[
						createCompound('xor', [
							createAtom('age', 'from', 18),
							createAtom('evening', 'equals', true),
						]),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Session gate' },
				),
				createRule(
					'goal',
					[createAtom('breached', 'not', true), createAtom('ok', 'equals', true)],
					createAtom('grant', 'equals', true),
					{ name: 'Final grant' },
				),
			])
			const metBreach = REASON.reason({ age: 25, late: true, evening: false }, definition)
			const lines = renderAccount(narrator.narrate(definition, metBreach), {
				detail: 'full',
			}).split('\n')
			expect(lines).toContain('  Late fee breach is triggered')
			expect(lines).toContain('Session gate is met')
			expect(lines).toContain('  Evening session is false')

			const contradiction = narrator.verify(
				'Review does not pass. Late fee breach is not triggered. Applicant age is 25 and Evening session is false.',
				definition,
				metBreach,
				{ subject: { age: 25, late: true, evening: false } },
			)
			expect(contradiction.passed).toBe(false)
			expect(contradiction.polarity).toBe('ambiguous')
		})

		it('renders neighbor words on before/after number refusals and resolves ReasonRefusal part names via definition', () => {
			const narrator = new Narrator({
				glossary: { labels: { rate: 'the RATE' } },
			})
			expect(
				narrator.explain({
					text: '"5"',
					start: 6,
					end: 7,
					reason: 'before',
					word: 'about',
					field: 'rate',
				}),
			).toBe(
				'"5" was not taken, because "about" comes before it and makes it uncertain (considered for the RATE)',
			)
			expect(
				narrator.explain({
					text: '"3"',
					start: 0,
					end: 1,
					reason: 'after',
					word: 'ish',
				}),
			).toBe('"3" was not taken, because "ish" follows it and makes it uncertain')
			expect(
				narrator.explain({
					text: '"5"',
					start: 0,
					end: 1,
					reason: 'before',
				}),
			).toBe('"5" was not taken, because the way it is written makes it uncertain')

			const quote = createQuantitativeDefinition('quote', 'Booking quote', [
				createFactorGroup('hold', 'sum', [createStaticFactor('deposit', 50, { name: 'Deposit' })], {
					name: 'Hold',
				}),
			])
			const refusal = { cause: 'required', group: 'hold', factor: 'deposit' } as const
			expect(narrator.explain(refusal)).toBe('hold: deposit had to apply and did not')
			expect(narrator.explain(refusal, quote)).toBe('Hold: Deposit had to apply and did not')

			const rating = buildFamilyRating()
			expect(
				narrator.explain(
					{ cause: 'required', path: ['deposit'], group: 'hold', factor: 'deposit' },
					rating,
				),
			).toBe('Deposit, Hold: Deposit had to apply and did not')
		})

		it('rejects unknown keys and non-records with OPTIONS while preserving LEXICON and GLOSSARY on Narrator', () => {
			const unknownErr = captureError(() => {
				Reflect.construct(Narrator, [{ bogus: true }])
			})
			expect(isInterpretError(unknownErr) && unknownErr.code).toBe('OPTIONS')

			const badBagErr = captureError(() => {
				Reflect.construct(Narrator, ['not-a-record'])
			})
			expect(isInterpretError(badBagErr) && badBagErr.code).toBe('OPTIONS')

			const badLexiconErr = captureError(() => new Narrator({ lexicon: { missing: '' } }))
			expect(isInterpretError(badLexiconErr) && badLexiconErr.code).toBe('LEXICON')

			const badGlossaryErr = captureError(
				() => new Narrator({ glossary: { labels: { cost: '' } } }),
			)
			expect(isInterpretError(badGlossaryErr) && badGlossaryErr.code).toBe('GLOSSARY')

			const narrator = new Narrator()
			const definition = createLogicalDefinition('d', 'D', [
				createRule('r', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true)),
			])
			const result = REASON.reason({ age: 25 }, definition)
			const verifyUnknownErr = captureError(() => {
				Reflect.apply(narrator.verify, narrator, [
					'D holds: age is 25',
					definition,
					result,
					{ extra: 1 },
				])
			})
			expect(isInterpretError(verifyUnknownErr) && verifyUnknownErr.code).toBe('OPTIONS')

			const verifyLabelsErr = captureError(() => {
				Reflect.apply(narrator.verify, narrator, [
					'D holds: age is 25',
					definition,
					result,
					{ labels: 'no' },
				])
			})
			expect(isInterpretError(verifyLabelsErr) && verifyLabelsErr.code).toBe('OPTIONS')

			for (const badFormatters of [42, ['acre']]) {
				const badFormattersErr = captureError(() => {
					Reflect.construct(Narrator, [{ formatters: badFormatters }])
				})
				expect(isInterpretError(badFormattersErr) && badFormattersErr.code).toBe('GLOSSARY')
			}

			const badVerifySubjectErr = captureError(() => {
				Reflect.apply(narrator.verify, narrator, [
					'D holds: age is 25',
					definition,
					result,
					{ subject: 42 },
				])
			})
			expect(isInterpretError(badVerifySubjectErr) && badVerifySubjectErr.code).toBe('OPTIONS')

			const throwingSubject = {}
			Object.defineProperty(throwingSubject, 'subject', {
				enumerable: true,
				get: () => {
					throw new Error('boom')
				},
			})
			const throwSubjectErr = captureError(() => {
				Reflect.apply(narrator.verify, narrator, [
					'D holds: age is 25',
					definition,
					result,
					throwingSubject,
				])
			})
			expect(isInterpretError(throwSubjectErr) && throwSubjectErr.code).toBe('OPTIONS')
		})

		it('compiles verify cues, frame links, participial bridges, and short labels dynamically', () => {
			const definition = createLogicalDefinition('loan', 'Loan review', [
				createRule(
					'grant',
					[createAtom('age', 'from', 21), createAtom('score', 'from', 640)],
					createAtom('approved', 'equals', true),
					{ name: 'Final grant' },
				),
			])
			const subject = { age: 25, score: 720 }
			const result = REASON.reason(subject, definition)

			const glossaryCues = new Narrator({
				glossary: {
					labels: { age: 'Applicant age', score: 'Credit score' },
					shorts: { age: 'Age', score: 'Score' },
					cues: { met: ['greenlit'], unmet: ['vetoed'] },
				},
			})
			expect(
				glossaryCues.verify(
					'Loan review greenlit: Age is 25 and Score is 720',
					definition,
					result,
					{ subject },
				),
			).toEqual({
				passed: true,
				polarity: 'matched',
				values: { missing: [], swaps: [], unexpected: [] },
				labels: [],
				comparisons: [],
			})
			const vetoed = glossaryCues.verify(
				'Loan review vetoed: Age is 25 and Score is 720',
				definition,
				result,
				{ subject },
			)
			expect(vetoed.passed).toBe(false)
			expect(vetoed.polarity).toBe('inverted')

			const customLinks = new Narrator({
				lexicon: {
					cues: { met: ['cleared'], unmet: ['blocked'] },
					frames: { 'fact.equal': '{{label}} => {{actual}}' },
				},
				glossary: {
					labels: { age: 'Applicant age', score: 'Credit score' },
				},
			})
			expect(
				customLinks.verify(
					'Loan review cleared: Applicant age => 25 and Credit score => 720',
					definition,
					result,
					{ subject },
				).passed,
			).toBe(true)
			const swappedLink = customLinks.verify(
				'Loan review cleared: Applicant age => 720 and Credit score => 25',
				definition,
				result,
				{ subject },
			)
			expect(swappedLink.passed).toBe(false)
			expect(swappedLink.values.swaps.map((entry) => [entry.field, entry.peer])).toEqual([
				['age', 'score'],
				['score', 'age'],
			])

			const bridged = new Narrator({
				glossary: { labels: { age: 'Applicant age', score: 'Credit score' } },
			})
			expect(
				bridged.verify(
					'Loan review holds: Applicant age stands at 25 and Credit score measured at 720',
					definition,
					result,
					{ subject },
				).passed,
			).toBe(true)

			const plainQuant = createQuantitativeDefinition('stay-total', 'Stay quote', [
				createFactorGroup('base', 'sum', [createFieldFactor('n1', 'fee', { name: 'Nightly fee' })]),
			])
			const plainQuantResult = createQuantitativeReasoner().reason({ fee: 100 }, plainQuant)
			const plainNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { fee: 'Nightly fee' },
					units: { fee: 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
					values: { 'stay-total': 'money' },
				},
			})
			const plainProse = renderProse(
				plainNarrator.narrate(plainQuant, plainQuantResult),
				plainNarrator,
				{
					detail: 'reasons',
				},
			)
			expect(plainProse).toContain('Stay quote comes to $100.00')
			expect(
				plainNarrator.verify(plainProse, plainQuant, plainQuantResult, { subject: { fee: 100 } })
					.passed,
			).toBe(true)
			expect(
				plainNarrator.verify(
					plainProse.replace('$100.00', '$200.00'),
					plainQuant,
					plainQuantResult,
					{ subject: { fee: 100 } },
				).passed,
			).toBe(false)

			const conciseNarrator = new Narrator({
				register: 'concise',
				glossary: { labels: { age: 'Applicant age', score: 'Credit score' } },
			})
			const conciseOrDef = createLogicalDefinition('concise-or', 'Eligibility', [
				createRule('age-rule', [createAtom('age', 'from', 21)], createAtom('a', 'equals', true), {
					name: 'Age rule',
				}),
				createRule(
					'score-rule',
					[createAtom('score', 'from', 640)],
					createAtom('b', 'equals', true),
					{ name: 'Score rule' },
				),
				createRule(
					'goal',
					[
						createCompound('or', [
							createAtom('a', 'equals', true),
							createAtom('b', 'equals', true),
						]),
					],
					createAtom('approved', 'equals', true),
					{ name: 'Final approval' },
				),
			])
			const conciseOrSubject = { age: 17, score: 720 }
			const conciseOrRes = createLogicalReasoner().reason(conciseOrSubject, conciseOrDef)
			const conciseOrProse = renderProse(
				conciseNarrator.narrate(conciseOrDef, conciseOrRes),
				conciseNarrator,
				{
					detail: 'full',
				},
			)
			expect(
				conciseNarrator.verify(conciseOrProse, conciseOrDef, conciseOrRes, {
					subject: conciseOrSubject,
				}).passed,
			).toBe(true)
			expect(
				conciseNarrator.verify(
					'Eligibility: passed because Age rule: met because Applicant age: 17',
					conciseOrDef,
					conciseOrRes,
					{ subject: conciseOrSubject },
				).passed,
			).toBe(false)
			expect(
				conciseNarrator.verify(
					'Eligibility: passed because Age rule (applicant): met because Applicant age: 17',
					conciseOrDef,
					conciseOrRes,
					{ subject: conciseOrSubject },
				).passed,
			).toBe(false)

			const repeatFieldVerify = new Narrator({
				glossary: { labels: { age: 'Applicant age', score: 'Credit score' } },
			})
			expect(
				repeatFieldVerify.verify(
					'Loan review holds: Applicant age is 25 with Applicant age totaled 720 with Credit score totaled 25',
					definition,
					result,
					{ subject },
				).passed,
			).toBe(false)

			const overlappedDef = createLogicalDefinition('credit-review', 'Credit review', [
				createRule(
					'credit-part',
					[createAtom('age', 'from', 18)],
					createAtom('ok', 'equals', true),
					{
						name: 'Credit',
					},
				),
			])
			const overlappedRes = createLogicalReasoner().reason({ age: 16 }, overlappedDef)
			const overlappedNarrator = new Narrator({
				glossary: { labels: { age: 'Applicant age' } },
			})
			expect(
				overlappedNarrator.verify(
					'Credit review does not hold because Applicant age is 16',
					overlappedDef,
					overlappedRes,
					{
						subject: { age: 16 },
					},
				).passed,
			).toBe(true)
			expect(
				overlappedNarrator.verify(
					'Credit review holds. Credit review does not hold because Applicant age is 16.',
					overlappedDef,
					overlappedRes,
					{ subject: { age: 16 } },
				).passed,
			).toBe(false)
		})

		it('supports choice disjunctions, breach goal verdicts, strict causal/unexpected gating, and comparisons flips', () => {
			const moneyNarrator = new Narrator({
				glossary: {
					labels: { amount: 'Amount' },
					units: { amount: 'money' },
					formats: { money: { style: 'currency', currency: 'USD' } },
				},
			})
			expect(moneyNarrator.choice('amount', [])).toBe('')
			expect(moneyNarrator.choice('amount', [10])).toBe('$10.00')
			expect(moneyNarrator.choice('amount', [10, 20, 30])).toBe('$10.00, $20.00, or $30.00')

			const breachDef = createLogicalDefinition('breach-goal', 'Late fee breach', [
				createRule(
					'hit',
					[createAtom('late', 'equals', true)],
					createAtom('flagged', 'equals', true),
					{
						name: 'Late fee breach',
					},
				),
			])
			const breachRes = createLogicalReasoner().reason({ late: true }, breachDef)
			const standardBreach = renderAccount(
				new Narrator({
					glossary: { senses: { hit: 'breach' }, labels: { late: 'Late arrival' } },
				}).narrate(breachDef, breachRes),
				{ detail: 'line' },
			)
			expect(standardBreach).toBe('Late fee breach holds, because Late arrival is true')
			const plainBreach = renderAccount(
				new Narrator({
					register: 'plain',
					glossary: { senses: { hit: 'breach' }, labels: { late: 'Late arrival' } },
				}).narrate(breachDef, breachRes),
				{ detail: 'line' },
			)
			expect(plainBreach).toBe('Late fee breach is triggered, because Late arrival is true')

			const cmpDef = createLogicalDefinition('cmp-def', 'Age policy', [
				createRule('age-rule', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true), {
					name: 'Age check',
				}),
			])
			const cmpRes = createLogicalReasoner().reason({ age: 25 }, cmpDef)
			const cmpNarrator = new Narrator({ glossary: { labels: { age: 'Applicant age' } } })
			const flipped = cmpNarrator.verify(
				'Age policy holds: Applicant age is 25, which is below 18',
				cmpDef,
				cmpRes,
				{ subject: { age: 25 } },
			)
			expect(flipped.passed).toBe(false)
			expect(flipped.comparisons).toEqual(['age'])

			const causalText = 'Age check applies and Applicant age is 25 because Age policy holds'
			expect(cmpNarrator.verify(causalText, cmpDef, cmpRes, { subject: { age: 25 } }).passed).toBe(
				true,
			)
			const strictCausal = cmpNarrator.verify(causalText, cmpDef, cmpRes, {
				subject: { age: 25 },
				strict: true,
			})
			expect(strictCausal.passed).toBe(false)
			expect(strictCausal.polarity).toBe('ambiguous')

			const extraText = 'Age policy holds: Applicant age is 25 (extra 999)'
			expect(cmpNarrator.verify(extraText, cmpDef, cmpRes, { subject: { age: 25 } }).passed).toBe(
				false,
			)
			const strictExtra = cmpNarrator.verify(extraText, cmpDef, cmpRes, {
				subject: { age: 25 },
				strict: true,
			})
			expect(strictExtra.passed).toBe(false)
			expect(strictExtra.values.unexpected).toEqual([999])
		})

		it('catches refused/cue breach inversions, family full accounts, clause scalar links/swaps, percent/negated/non-copular comparisons, and condition reversals', () => {
			const breachDef = createLogicalDefinition('br', 'Sanction Check', [
				createRule(
					'sanction',
					[createAtom('flagged', 'equals', true)],
					createAtom('hit', 'equals', true),
					{
						name: 'Sanction',
					},
				),
			])
			const breachNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { flagged: 'Flagged' }, senses: { sanction: 'breach' } },
			})
			const breachCycleDef = createLogicalDefinition('br', 'Sanction Check', [
				createRule(
					'sanction',
					[createAtom('hit', 'equals', true)],
					createAtom('hit', 'equals', true),
					{ name: 'Sanction' },
				),
			])
			const refusedBreach = createLogicalReasoner().reason({}, breachCycleDef)
			expect(
				breachNarrator.verify(
					'Sanction Check is triggered. Flagged is not known.',
					breachCycleDef,
					refusedBreach,
				).passed,
			).toBe(false)
			expect(
				breachNarrator.verify('Sanction Check is triggered', breachCycleDef, refusedBreach)
					.polarity,
			).toBe('inverted')

			const metBreach = createLogicalReasoner().reason({ flagged: true }, breachDef)
			const unmetBreach = createLogicalReasoner().reason({ flagged: false }, breachDef)
			expect(
				breachNarrator.verify('Sanction Check is breached. Flagged is true.', breachDef, metBreach)
					.polarity,
			).not.toBe('inverted')
			expect(
				breachNarrator.verify(
					'Sanction Check is cleared. Flagged is false.',
					breachDef,
					unmetBreach,
				).polarity,
			).not.toBe('inverted')

			const clauseStatusDef = createLogicalDefinition('st', 'Loan review', [
				createRule(
					's1',
					[createAtom('status', 'equals', 'denied')],
					createAtom('ok', 'equals', true),
					{
						name: 'Status rule',
					},
				),
			])
			const clauseStatusRes = createLogicalReasoner().reason({ status: 'denied' }, clauseStatusDef)
			const clauseStatusNarrator = new Narrator({
				register: 'clause',
				glossary: {
					labels: { status: 'Status', tier: 'Tier', plan: 'Plan' },
				},
			})
			const clauseStatusText = renderAccount(
				clauseStatusNarrator.narrate(clauseStatusDef, clauseStatusRes),
			)
			expect(
				clauseStatusNarrator.verify(clauseStatusText, clauseStatusDef, clauseStatusRes, {
					subject: { status: 'denied' },
				}).passed,
			).toBe(true)

			const swapDef = createLogicalDefinition('sw', 'Plan review', [
				createRule(
					's1',
					[createAtom('tier', 'equals', 'gold'), createAtom('plan', 'equals', 'silver')],
					createAtom('ok', 'equals', true),
					{ name: 'Plan rule' },
				),
			])
			const swapRes = createLogicalReasoner().reason({ tier: 'gold', plan: 'silver' }, swapDef)
			expect(
				clauseStatusNarrator.verify(
					'Plan review is satisfied: Tier is recorded as silver and Plan is recorded as gold.',
					swapDef,
					swapRes,
					{ subject: { tier: 'gold', plan: 'silver' } },
				).passed,
			).toBe(false)

			const rateDef = createLogicalDefinition('rt', 'Rate review', [
				createRule(
					'r1',
					[createAtom('rate', 'from', 0.05), createAtom('rate', 'to', 0.2)],
					createAtom('ok', 'equals', true),
					{ name: 'Rate check' },
				),
			])
			const rateRes = createLogicalReasoner().reason({ rate: 0.1 }, rateDef)
			const rateNarrator = new Narrator({
				glossary: { labels: { rate: 'Rate' }, units: { rate: 'percent' } },
			})
			const rateProse = renderProse(rateNarrator.narrate(rateDef, rateRes), rateNarrator)
			expect(
				rateNarrator.verify(rateProse, rateDef, rateRes, { subject: { rate: 0.1 } }).passed,
			).toBe(true)

			const ageDef = createLogicalDefinition('ag', 'Age check', [
				createRule('r1', [createAtom('age', 'from', 20)], createAtom('ok', 'equals', true), {
					name: 'Age rule',
				}),
			])
			const ageMet = createLogicalReasoner().reason({ age: 25 }, ageDef)
			const ageNarrator = new Narrator({ glossary: { labels: { age: 'Age' } } })
			expect(
				ageNarrator.verify('Age check holds: Age is 25, which is not at least 20', ageDef, ageMet, {
					subject: { age: 25 },
				}).comparisons,
			).toEqual(['age'])
			expect(
				ageNarrator.verify('Age check holds: Age is 25, less than 20', ageDef, ageMet, {
					subject: { age: 25 },
				}).comparisons,
			).toEqual(['age'])
			expect(
				ageNarrator.verify('Age is 25 when Age check holds', ageDef, ageMet, {
					subject: { age: 25 },
					strict: true,
				}).polarity,
			).toBe('ambiguous')

			const famQual: FamilyQualification = {
				id: 'fq',
				name: 'Applicant qualification',
				passes: [
					createLogicalDefinition('p1', 'Pass 1', [
						createRule('opt', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true), {
							name: 'Optional note',
						}),
					]),
				],
			}
			const famRes: FamilyQualificationResult = {
				id: 'fq',
				name: 'Applicant qualification',
				eligibility: 'eligible',
				scopes: { s1: 'met' },
				findings: [],
				derivations: [],
				success: true,
				refusals: [],
				faults: [],
			}
			const famFullText = renderAccount(ageNarrator.narrate(famQual, famRes), { detail: 'full' })
			expect(
				ageNarrator.verify(famFullText, famQual, famRes, { subject: { age: 25 } }).passed,
			).toBe(true)
		})

		it('isolates breach cues from requirement goals, catches standard refused breach triggers, and accepts breach subrule cues across registers', () => {
			const reqDef = createLogicalDefinition('req', 'Loan Review', [
				createRule('age-rule', [createAtom('age', 'from', 21)], createAtom('ok', 'equals', true), {
					name: 'Age check',
				}),
			])
			const conciseReq = new Narrator({
				register: 'concise',
				glossary: { labels: { age: 'Age' } },
			})
			const reqMet = createLogicalReasoner().reason({ age: 25 }, reqDef)
			const reqUnmet = createLogicalReasoner().reason({ age: 18 }, reqDef)
			expect(
				conciseReq.verify('Loan Review passed with clear approval, Age is 25.', reqDef, reqMet),
			).toMatchObject({ passed: true, polarity: 'matched' })
			expect(conciseReq.verify('Loan Review is clear. Age is 18.', reqDef, reqUnmet).passed).toBe(
				false,
			)
			expect(conciseReq.verify('Loan Review is triggered. Age is 25.', reqDef, reqMet).passed).toBe(
				false,
			)
			expect(
				conciseReq.verify('Loan Review failed, review triggered. Age is 18.', reqDef, reqUnmet),
			).toMatchObject({ passed: true, polarity: 'matched' })

			const breachCycleDef = createLogicalDefinition('bc', 'Sanction Check', [
				createRule(
					'sanction',
					[createAtom('hit', 'equals', true)],
					createAtom('hit', 'equals', true),
					{
						name: 'Sanction',
					},
				),
			])
			const refusedBreach = createLogicalReasoner().reason({}, breachCycleDef)
			const breachMissingDef = createLogicalDefinition('bm', 'Sanction Check', [
				createRule(
					'sanction',
					[createAtom('flagged', 'equals', true)],
					createAtom('hit', 'equals', true),
					{ name: 'Sanction' },
				),
			])
			const unreadBreach = createLogicalReasoner().reason({}, breachMissingDef)
			for (const register of NARRATOR_REGISTERS) {
				const regNarrator = new Narrator({
					register,
					glossary: { labels: { flagged: 'Flagged', hit: 'Hit' }, senses: { sanction: 'breach' } },
				})
				expect(
					regNarrator.verify(
						'Sanction Check is triggered. Flagged is not known.',
						breachCycleDef,
						refusedBreach,
					).passed,
				).toBe(false)
				expect(
					regNarrator.verify(
						'Sanction Check is triggered. Flagged is not known.',
						breachMissingDef,
						unreadBreach,
					).passed,
				).toBe(false)
			}

			const subruleBreachDef = createLogicalDefinition('sr', 'Loan', [
				createRule(
					'sanction',
					[createAtom('flagged', 'equals', true)],
					createAtom('sanction', 'equals', true),
					{ name: 'Sanction Check' },
				),
				createRule(
					'loan',
					[createAtom('sanction', 'not', true)],
					createAtom('loan', 'equals', true),
					{
						name: 'Loan rule',
					},
				),
			])
			const subruleMet = createLogicalReasoner().reason({ flagged: true }, subruleBreachDef)
			const subruleUnmet = createLogicalReasoner().reason({ flagged: false }, subruleBreachDef)
			for (const register of NARRATOR_REGISTERS) {
				const subNarrator = new Narrator({
					register,
					glossary: { labels: { flagged: 'Flagged' }, senses: { sanction: 'breach' } },
				})
				expect(
					subNarrator.verify(
						'Loan does not hold because Sanction Check is breached and Flagged is true.',
						subruleBreachDef,
						subruleMet,
					),
				).toMatchObject({ passed: true, polarity: 'matched' })
				expect(
					subNarrator.verify(
						'Loan holds because Sanction Check is cleared and Flagged is false.',
						subruleBreachDef,
						subruleUnmet,
					),
				).toMatchObject({ passed: true, polarity: 'matched' })
				expect(
					subNarrator.verify(
						'Loan does not hold because Sanction Check is cleared and Flagged is true.',
						subruleBreachDef,
						subruleMet,
					),
				).toMatchObject({ passed: false, polarity: 'ambiguous' })
				expect(
					subNarrator.verify(
						'Loan holds because Sanction Check is breached and Flagged is false.',
						subruleBreachDef,
						subruleUnmet,
					),
				).toMatchObject({ passed: false, polarity: 'ambiguous' })
			}
		})
	})

	describe('narration margins, agreement, NNF, and prose rules', () => {
		it('propagates minimal witness through Narrator, FamilyNarrator, and scanAccountNarration', () => {
			const def = createLogicalDefinition('witness', 'Witness check', [
				createRule(
					'goal',
					[
						createCompound('or', [
							createCompound('and', [createAtom('a', 'from', 10), createAtom('b', 'from', 10)]),
							createAtom('c', 'from', 10),
						]),
					],
					createAtom('approved', 'equals', true),
				),
			])
			const subject = { a: 20, b: 20, c: 20 }
			const res = createLogicalReasoner().reason(subject, def)
			const glossary: Glossary = { labels: { a: 'Alpha', b: 'Beta', c: 'Gamma' } }

			const standardText = renderAccount(new Narrator({ glossary }).narrate(def, res))
			expect(standardText).toContain('Alpha is 20')
			expect(standardText).toContain('Beta is 20')

			const minNarrator = new Narrator({ glossary, minimal: true })
			const minText = renderAccount(minNarrator.narrate(def, res))
			expect(minText).toContain('Gamma is 20')
			expect(minText).not.toContain('Alpha')
			expect(minNarrator.verify(minText, def, res, { subject })).toMatchObject({
				passed: true,
				polarity: 'matched',
			})
			expect(
				scanAccountNarration(minText, def, res, { glossary, minimal: true, subject }).passed,
			).toBe(true)

			const qualDef = createQualificationDefinition('qual', 'Access', [def], {
				rulings: [createRuling('ru', 'witness', 'goal', 'restriction')],
			})
			const qualRes = createQualifier().qualify(subject, qualDef)
			const family = new FamilyNarrator(new Narrator({ glossary, minimal: true }))
			const familyText = renderAccount(family.narrate(qualDef, qualRes), { detail: 'full' })
			expect(familyText).toContain('Gamma is 20')
			expect(familyText).not.toContain('Alpha')
		})

		it('controls fact.margin across registers, suppressions, opt-in standard override, and verify tamper checks', () => {
			const def = createLogicalDefinition('m', 'Margin review', [
				createRule(
					'r',
					[
						createAtom('age', 'from', 21),
						createAtom('zero', 'from', 10),
						createAtom('rate', 'to', 0.5),
						createAtom('rounded', 'from', 1),
					],
					createAtom('approved', 'equals', true),
				),
			])
			const subject = { age: 25, zero: 10, rate: 0.4, rounded: 1.001 }
			const res = createLogicalReasoner().reason(subject, def)
			const glossary: Glossary = {
				labels: {
					age: 'Applicant age',
					zero: 'Exact floor',
					rate: 'Fee rate',
					rounded: 'Rounded metric',
				},
				units: { rate: 'pct', rounded: 'roundZero' },
				formats: { pct: { style: 'percent' }, roundZero: { maximumFractionDigits: 2 } },
			}
			const plain = new Narrator({ register: 'plain', glossary })
			const plainText = renderAccount(plain.narrate(def, res))
			expect(plainText).toContain('Applicant age is 25, which is at least 21 (a difference of 4)')
			expect(plainText).toContain('Exact floor equals 10, and that is at least 10')
			expect(plainText).not.toContain('Exact floor is 10, which is at least 10 (a difference')
			expect(plainText).not.toContain('(a difference of 0.1)')
			expect(plainText).not.toContain('(a difference of 0.001)')
			expect(plain.verify(plainText, def, res, { subject }).passed).toBe(true)

			const tampered = plainText.replace('(a difference of 4)', '(a difference of 999)')
			expect(plain.verify(tampered, def, res, { subject })).toMatchObject({
				passed: false,
				values: { unexpected: [999] },
			})
			expect(plain.verify(tampered, def, res, { subject, strict: true })).toMatchObject({
				passed: false,
				values: { unexpected: [999] },
			})

			const pctFormatted = new Narrator({
				register: 'concise',
				glossary: { labels: { age: 'Applicant age' }, units: { age: 'pct' } },
				formatters: { pct: (n) => `${String(n * 100)}%` },
			})
			const ptsFormatted = new Narrator({
				register: 'concise',
				glossary: { labels: { age: 'Applicant age' }, units: { age: 'pts' } },
				formatters: { pts: (n) => `${String(n)} pts` },
			})
			const singleDef = createLogicalDefinition('s', 'Single', [
				createRule('r', [createAtom('age', 'from', 21)], createAtom('ok', 'equals', true)),
			])
			const singleRes = createLogicalReasoner().reason({ age: 25 }, singleDef)
			expect(renderAccount(pctFormatted.narrate(singleDef, singleRes))).not.toContain('margin')
			const ptsText = renderAccount(ptsFormatted.narrate(singleDef, singleRes))
			expect(ptsText).toContain('(margin 4 pts)')
			expect(
				ptsFormatted.verify(ptsText, singleDef, singleRes, { subject: { age: 25 } }).passed,
			).toBe(true)

			const optInStandard = new Narrator({
				register: 'standard',
				glossary: { labels: { age: 'Applicant age' } },
				lexicon: { frames: { 'fact.margin': '{{fact}} [diff {{margin}}]' } },
			})
			expect(renderAccount(optInStandard.narrate(singleDef, singleRes))).toContain('[diff 4]')
		})

		it('applies Strong Kleene NNF in non-standard guides while preserving standard parity (C0)', () => {
			const def = createLogicalDefinition(
				'g',
				'Guide check',
				[
					createRule(
						'direct',
						[createCompound('not', [createAtom('flag', 'equals', true)])],
						createAtom('a', 'equals', true),
						{ name: 'Direct negation' },
					),
					createRule(
						'typed',
						[
							createCompound('not', [
								createCompound('and', [
									createAtom('age', 'from', 21),
									createAtom('score', 'from', 640),
								]),
							]),
						],
						createAtom('b', 'equals', true),
						{ name: 'Typed negation' },
					),
				],
				{
					shape: objectShape({
						flag: integerShape(),
						age: integerShape(),
						score: optionalShape(numberShape()),
					}),
				},
			)
			const glossary: Glossary = {
				labels: { flag: 'Flag', age: 'Applicant age', score: 'Credit score' },
			}
			const stdGuide = renderAccount(new Narrator({ register: 'standard', glossary }).describe(def))
			expect(stdGuide).toContain(
				'not (Applicant age is at least 21 and Credit score is at least 640)',
			)

			const plainGuide = renderAccount(new Narrator({ register: 'plain', glossary }).describe(def))
			expect(plainGuide).toContain('Flag is not true')
			expect(plainGuide).toContain(
				'Applicant age is under 21 or not (Credit score is at least 640)',
			)
		})

		it('coordinates declared plural agreements and plural counts without rewriting custom comparisons (T7)', () => {
			const glossary: Glossary = {
				labels: { items: 'Line items', amount: 'Total amount' },
				agreements: { items: 'plural' },
			}
			const def = createLogicalDefinition('agr', 'Order review', [
				createRule(
					'goal',
					[createAtom('items', 'equals', 3), createAtom('amount', 'equals', 100)],
					createAtom('ok', 'equals', true),
					{ name: 'Order review' },
				),
			])
			const subject = { items: 3, amount: 100 }
			const res = createLogicalReasoner().reason(subject, def)

			expect(
				renderAccount(new Narrator({ register: 'standard', glossary }).narrate(def, res)),
			).toContain('Line items is 3')
			const clauseText = renderAccount(
				new Narrator({ register: 'clause', glossary }).narrate(def, res),
			)
			expect(clauseText).toContain('Line items are recorded as 3')
			expect(clauseText).not.toContain('Line items equals')
			expect(clauseText).not.toContain('Line items stands at')
			expect(clauseText).toContain('Total amount')

			const plainNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { items: 'Line items' }, agreements: { items: 'plural' } },
				lexicon: { comparisons: { from: { holds: 'meets baseline', fails: 'misses baseline' } } },
			})
			const cmpDef = createLogicalDefinition('cmp', 'Item floor', [
				createRule('r', [createAtom('items', 'from', 2)], createAtom('ok', 'equals', true)),
			])
			expect(
				renderAccount(
					plainNarrator.narrate(cmpDef, createLogicalReasoner().reason({ items: 5 }, cmpDef)),
				),
			).toContain('Line items are 5, which meets baseline 2')

			const listedDef = createLogicalDefinition('list', 'List review', [
				createRule('r', [createAtom('code', 'any', ['A'])], createAtom('ok', 'equals', true)),
			])
			const listedNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { code: 'Codes' }, agreements: { code: 'plural' } },
				lexicon: { limits: { list: 0 } },
			})
			expect(
				renderAccount(
					listedNarrator.narrate(
						listedDef,
						createLogicalReasoner().reason({ code: 'A' }, listedDef),
					),
				),
			).toContain('1 listed value')
		})

		it('protects quoted spans under shortened and enforces all because subordination guards', () => {
			const def = createLogicalDefinition('q', 'Review', [
				createRule(
					'goal',
					[
						createAtom('age', 'from', 21),
						createAtom('age', 'from', 18),
						createAtom('note', 'not', '"Applicant age"'),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Review' },
				),
			])
			const subject = { age: 25, note: 'other' }
			const res = createLogicalReasoner().reason(subject, def)
			const narrator = new Narrator({
				glossary: {
					labels: { age: 'Applicant age', note: 'Review note' },
					shorts: { age: 'age' },
				},
			})
			const prose = renderProse(narrator.narrate(def, res), narrator, { shortened: true })
			expect(prose).toContain('age is 25')
			expect(prose).toContain('"Applicant age"')
			expect(narrator.verify(prose, def, res, { subject }).passed).toBe(true)

			const fourDef = createLogicalDefinition('f', 'Four checks', [
				createRule(
					'goal',
					[
						createAtom('a', 'from', 1),
						createAtom('b', 'from', 1),
						createAtom('c', 'from', 1),
						createAtom('d', 'from', 1),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Four checks' },
				),
			])
			const fourRes = createLogicalReasoner().reason({ a: 2, b: 2, c: 2, d: 2 }, fourDef)
			const fourNarrator = new Narrator({
				glossary: { labels: { a: 'a', b: 'b', c: 'c', d: 'd' } },
			})
			const fourProse = renderProse(fourNarrator.narrate(fourDef, fourRes), fourNarrator)
			expect(fourProse).toContain('Four checks holds. Here, a is 2')
		})

		it('grounds or rejects margins, range bounds, units, and clause agreement across registers', () => {
			const reasoner = createLogicalReasoner()
			const ageDef = createLogicalDefinition('age-def', 'Age check', [
				createRule('r', [createAtom('age', 'from', 18)], createAtom('ok', 'equals', true)),
			])
			const ageSubject = { age: 25 }
			const ageRes = reasoner.reason(ageSubject, ageDef)
			const stdNarrator = new Narrator({
				register: 'standard',
				glossary: { labels: { age: 'Applicant age' } },
			})
			const stdText = renderAccount(stdNarrator.narrate(ageDef, ageRes))
			expect(stdText).not.toContain('margin')
			expect(
				stdNarrator.verify(stdText, ageDef, ageRes, { subject: ageSubject, strict: true }).passed,
			).toBe(true)
			expect(
				stdNarrator.verify(
					'Age check passes, because Applicant age is 25 and is at least 18 (margin 7).',
					ageDef,
					ageRes,
					{ subject: ageSubject, strict: true },
				).passed,
			).toBe(false)

			const plainNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { age: 'Applicant age' } },
			})
			const plainText = renderAccount(plainNarrator.narrate(ageDef, ageRes))
			expect(plainText).toContain('a difference of 7')
			expect(
				plainNarrator.verify(plainText, ageDef, ageRes, { subject: ageSubject, strict: true })
					.passed,
			).toBe(true)

			const pctDef = createLogicalDefinition('pct-def', 'Rate check', [
				createRule('r', [createAtom('rate', 'to', 0.5)], createAtom('ok', 'equals', true)),
			])
			const pctSubject = { rate: 0.2 }
			const pctRes = reasoner.reason(pctSubject, pctDef)
			const unitPctNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { rate: 'Utilization' },
					units: { rate: 'pct' },
					formats: { pct: { style: 'unit', unit: 'percent' } },
				},
			})
			const unitPctText = renderAccount(unitPctNarrator.narrate(pctDef, pctRes))
			expect(unitPctText).not.toContain('margin')
			expect(
				unitPctNarrator.verify(unitPctText, pctDef, pctRes, { subject: pctSubject, strict: true })
					.passed,
			).toBe(true)
			expect(
				unitPctNarrator.verify(
					'Rate check holds, because Utilization is 0.2%, which is at most 0.5% (margin 0.3).',
					pctDef,
					pctRes,
					{ subject: pctSubject, strict: true },
				).passed,
			).toBe(false)

			const customPctDef = createLogicalDefinition('zero-pct', 'Zero rate check', [
				createRule('r', [createAtom('rate', 'from', 0)], createAtom('ok', 'equals', true)),
			])
			const customPctRes = reasoner.reason({ rate: 0 }, customPctDef)
			const customPctNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { rate: 'Rate' },
					units: { rate: 'pct' },
				},
				formatters: { pct: (value) => `${String(value)}%` },
			})
			const customPctText = renderAccount(customPctNarrator.narrate(customPctDef, customPctRes))
			expect(customPctText).not.toContain('margin')
			expect(
				customPctNarrator.verify(customPctText, customPctDef, customPctRes, {
					subject: { rate: 0 },
					strict: true,
				}).passed,
			).toBe(true)

			const zeroMarginNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { age: 'Applicant age' },
					units: { age: 'yr' },
				},
				formatters: { yr: (value) => (value === 0 ? '0' : String(value)) },
			})
			const zeroMarginDef = createLogicalDefinition('tiny', 'Tiny gap', [
				createRule('r', [createAtom('age', 'from', 21)], createAtom('ok', 'equals', true)),
			])
			const tinyNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { age: 'Applicant age' },
					units: { age: 'yr' },
				},
				formatters: { yr: (value) => (value === 0.4 ? '0' : String(value)) },
			})
			const tinyRes = reasoner.reason({ age: 21.4 }, zeroMarginDef)
			const tinyText = renderAccount(tinyNarrator.narrate(zeroMarginDef, tinyRes))
			expect(tinyText).not.toContain('margin')
			expect(
				zeroMarginNarrator.verify(
					'Tiny gap holds, because Applicant age is 21.4, which is at least 21 (margin 0.4).',
					zeroMarginDef,
					tinyRes,
					{ subject: { age: 21.4 }, strict: true },
				).passed,
			).toBe(true)
			expect(
				tinyNarrator.verify(
					'Tiny gap holds, because Applicant age is 21.4, which is at least 21 (margin 0.4).',
					zeroMarginDef,
					tinyRes,
					{ subject: { age: 21.4 }, strict: true },
				).passed,
			).toBe(false)

			const bandDef = createLogicalDefinition('band-def', 'Band check', [
				createRule(
					'r',
					[createAtom('age', 'from', 18), createAtom('age', 'to', 30)],
					createAtom('ok', 'equals', true),
				),
			])
			const bandRes = reasoner.reason({ age: 25 }, bandDef)
			const bandNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { age: 'Applicant age' } },
			})
			expect(
				bandNarrator.verify(
					'Band check holds, because Applicant age is 25, which is between 30 and 18.',
					bandDef,
					bandRes,
					{ subject: { age: 25 } },
				).passed,
			).toBe(false)

			const revLogicalDef = createLogicalDefinition('rev-deg', 'Temperature check', [
				createRule(
					'r',
					[createAtom('temp', 'between', [10, 20])],
					createAtom('ok', 'equals', true),
				),
			])
			const revTempRes = reasoner.reason({ temp: 15 }, revLogicalDef)
			const tempNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { temp: 'Room temperature' },
					units: { temp: 'celsius' },
				},
			})
			expect(
				tempNarrator.verify(
					'Temperature check holds, because Room temperature is 15°C, which is between 20°C and 10°C.',
					revLogicalDef,
					revTempRes,
					{ subject: { temp: 15 } },
				).passed,
			).toBe(false)

			const cadDef = createLogicalDefinition('cad-def', 'Budget check', [
				createRule(
					'r',
					[createAtom('cap', 'between', [100, 500])],
					createAtom('ok', 'equals', true),
				),
			])
			const cadRes = reasoner.reason({ cap: 250 }, cadDef)
			const cadNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { cap: 'Cap' }, units: { cap: 'cad' } },
			})
			expect(
				cadNarrator.verify(
					'Budget check holds, because Cap is CA$250, which is between CA$500 and CA$100.',
					cadDef,
					cadRes,
					{ subject: { cap: 250 } },
				).passed,
			).toBe(false)
			expect(
				cadNarrator.verify(
					'Budget check holds, because Cap is CA$250, which is outside CA$100 and CA$500.',
					cadDef,
					cadRes,
					{ subject: { cap: 250 } },
				).passed,
			).toBe(false)

			const chfNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { cap: 'Cap' }, units: { cap: 'chf' } },
			})
			expect(
				chfNarrator.verify(
					'Budget check holds, because Cap is CHF 250, which is between CHF 500 and CHF 100.',
					cadDef,
					cadRes,
					{ subject: { cap: 250 } },
				).passed,
			).toBe(false)

			const yearDef = createLogicalDefinition('yr-def', 'Year window', [
				createRule(
					'r',
					[createAtom('yr', 'between', [2020, 2026])],
					createAtom('ok', 'equals', true),
				),
			])
			const yrRes = reasoner.reason({ yr: 2024 }, yearDef)
			const yrNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { yr: 'Filing year' }, units: { yr: 'year' } },
			})
			expect(
				yrNarrator.verify(
					'Year window holds, because Filing year is 2024, which is between 2026 and 2020.',
					yearDef,
					yrRes,
					{ subject: { yr: 2024 } },
				).passed,
			).toBe(false)

			const headDef = createLogicalDefinition('head-def', 'Head check', [
				createRule(
					'goal',
					[
						createAtom('score', 'from', 600),
						createAtom('a', 'from', 1),
						createAtom('b', 'from', 1),
						createAtom('c', 'from', 1),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Head check' },
				),
			])
			const headSubject = { score: 650, a: 2, b: 2, c: 2 }
			const headRes = reasoner.reason(headSubject, headDef)
			const headNarrator = new Narrator({
				glossary: {
					labels: { score: 'applicant credit score', a: 'Alpha', b: 'Beta', c: 'Gamma' },
					heads: { score: 'Credit score' },
				},
			})
			const headProse = renderProse(headNarrator.narrate(headDef, headRes), headNarrator)
			expect(headProse).toContain('Head check holds. Credit score is 650')
			expect(headProse).not.toContain('applicant credit score')
			expect(
				headNarrator.verify(headProse, headDef, headRes, { subject: headSubject }).passed,
			).toBe(true)

			const clauseFaultNarrator = new Narrator({
				register: 'clause',
				glossary: {
					labels: { items: 'Line items', tags: 'Item tags' },
					agreements: { items: 'plural', tags: 'plural' },
				},
			})
			const door = createSubjectDoor()
			const typeFault = door.admit(
				{ items: 'bad' },
				objectShape({ items: numberShape({ min: 2 }) }),
			).faults[0]
			const constraintFault = door.admit(
				{ items: 1 },
				objectShape({ items: numberShape({ min: 2 }) }),
			).faults[0]
			const lengthFault = door.admit(
				{ tags: [] },
				objectShape({ tags: arrayShape(stringShape(), { min: 1 }) }),
			).faults[0]
			expect(clauseFaultNarrator.explain(requireValue(typeFault, 'Expected type fault'))).toContain(
				'Line items are supplied',
			)
			expect(
				clauseFaultNarrator.explain(requireValue(constraintFault, 'Expected constraint fault')),
			).toContain('Line items are supplied')
			expect(
				clauseFaultNarrator.explain(requireValue(lengthFault, 'Expected length fault')),
			).toContain('Item tags must satisfy')

			const pluralIntervalDef = createLogicalDefinition('pl-band', 'Band', [
				createRule(
					'r',
					[createAtom('items', 'from', 2), createAtom('items', 'to', 10)],
					createAtom('ok', 'equals', true),
				),
			])
			const pluralIntervalSubject = { items: 5 }
			const pluralIntervalRes = reasoner.reason(pluralIntervalSubject, pluralIntervalDef)
			const pluralIntervalNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { items: 'Line items' },
					agreements: { items: 'plural' },
				},
				variants: {
					'fact.compared': [
						'{{label}} stands at {{actual}}, {{comparison}} {{expected}}',
						'{{label}} {{be}} {{actual}}, which {{comparison}} {{expected}}',
					],
				},
			})
			const pluralProse = renderProse(
				pluralIntervalNarrator.narrate(pluralIntervalDef, pluralIntervalRes),
				pluralIntervalNarrator,
				{ aggregated: true },
			)
			expect(pluralProse).toContain('Line items are 5, which')
			expect(pluralProse).not.toContain('stands at')
			expect(
				pluralIntervalNarrator.verify(pluralProse, pluralIntervalDef, pluralIntervalRes, {
					subject: pluralIntervalSubject,
				}).passed,
			).toBe(true)
			expect(
				pluralIntervalNarrator.line('condition.equal', {
					label: 'Line items',
					do: 'do',
					expected: '3',
				}),
			).toBe('Line items are 3')
			expect(
				pluralIntervalNarrator.line('fact.unread', {
					label: 'Line items',
					be: 'are',
					missing: 'unread',
				}),
			).toBe('Line items are unread')

			const tripleDef = createLogicalDefinition('triple-def', 'Score check', [
				createRule(
					'r',
					[
						createAtom('score', 'from', 600),
						createAtom('score', 'not', 650),
						createAtom('score', 'below', 800),
					],
					createAtom('ok', 'equals', true),
				),
			])
			const tripleSubject = { score: 700 }
			const tripleRes = reasoner.reason(tripleSubject, tripleDef)
			const tripleNarrator = new Narrator({
				glossary: { labels: { score: 'Credit score' } },
			})
			const tripleProse = renderProse(
				tripleNarrator.narrate(tripleDef, tripleRes),
				tripleNarrator,
				{
					aggregated: true,
				},
			)
			expect(tripleProse).toContain('is at least 600, is not 650, and is less than 800')
			expect(
				tripleNarrator.verify(tripleProse, tripleDef, tripleRes, { subject: tripleSubject }).passed,
			).toBe(true)
			expect(
				tripleNarrator.verify(
					'Score check holds, because Credit score is 700, which is at least 600, is not 650, and is not less than 800.',
					tripleDef,
					tripleRes,
					{ subject: tripleSubject },
				).passed,
			).toBe(false)
		})

		it('enforces explicit count fallbacks, negation pushdown, and logical count scope guards', () => {
			const logicalReasoner = createLogicalReasoner()
			const listedDef = createLogicalDefinition('listed-def', 'Tier check', [
				createRule('r', [createAtom('items', 'any', [1, 2])], createAtom('ok', 'equals', true)),
			])
			const listedSubject = { items: 1 }
			const listedRes = logicalReasoner.reason(listedSubject, listedDef)
			const listedNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { items: 'Line items' },
					agreements: { items: 'plural' },
				},
				lexicon: { limits: { list: 0 } },
				variants: {
					'fact.listed': ['{{label}} stands at {{actual}}, which {{comparison}} {{count}} listed'],
				},
			})
			const listedText = renderAccount(listedNarrator.narrate(listedDef, listedRes), {
				detail: 'full',
			})
			expect(listedText).toContain('Line items are 1, which is one of the 2 listed values')
			expect(listedText).not.toContain('stands at')

			const dedTwoDef = createDeductiveDefinition(
				'd-two',
				'Two derivations',
				[createFact('f-inc', 'verified', ['income'], 1)],
				[
					createDeduction(
						'd-score',
						[createFact('p-inc', 'verified', ['income'])],
						createFact('c-score', 'qualified', ['score']),
						{ name: 'Score derived' },
					),
					createDeduction(
						'd-tier',
						[createFact('p-inc-2', 'verified', ['income'])],
						createFact('c-tier', 'tier', ['prime']),
						{ name: 'Tier derived' },
					),
				],
				{ strategy: 'forward' },
			)
			const dedRes = createDeductiveReasoner().reason({ income: 1 }, dedTwoDef)
			const fallbackNarrator = new Narrator({
				lexicon: {
					counts: { 'result.derived': { zero: 'none' } },
					frames: { 'result.derived': 'Derived count: {{count}}' },
				},
			})
			expect(
				renderAccount(fallbackNarrator.narrate(dedTwoDef, dedRes), { detail: 'full' }),
			).toContain('Derived count: 2')
			expect(
				listedNarrator.line('condition.equal', {
					label: 'Line items',
					expected: '3',
					be: 'are',
				}),
			).toBe('Line items are 3')
			expect(
				fallbackNarrator.line('fact.equal', {
					label: 'Line items',
					actual: '3',
					be: 'are',
				}),
			).toBe('Line items is 3')
			const pluralLineNarrator = new Narrator({
				register: 'plain',
				variants: {
					'fact.equal': ['{{label}} stands at {{actual}}', '{{label}} {{be}} {{actual}}'],
				},
			})
			expect(
				pluralLineNarrator.line('fact.equal', {
					label: 'Line items',
					actual: '3',
					be: 'are',
				}),
			).toBe('Line items are 3')

			const twoGateDef = createLogicalDefinition('two-gates', 'Policy', [
				createRule('g1', [createAtom('a', 'from', 10)], createAtom('p1', 'equals', true)),
				createRule('g2', [createAtom('b', 'from', 10)], createAtom('p2', 'equals', true)),
			])
			const zeroMetSubject = { a: 5, b: 5 }
			const zeroMetRes = logicalReasoner.reason(zeroMetSubject, twoGateDef)
			const customCountNarrator = new Narrator({
				glossary: { labels: { a: 'Alpha', b: 'Beta' } },
				lexicon: {
					counts: {
						'result.count': {
							one: '{{met}} of {{total}} matched when reviewed.',
							other: 'Out of {{total}} gates, {{met}} passed (checked) when reviewed.',
						},
					},
				},
			})
			const zeroText = renderAccount(customCountNarrator.narrate(twoGateDef, zeroMetRes), {
				detail: 'line',
			})
			expect(zeroText).toBe('Out of 2 gates, 0 passed (checked) when reviewed.')
			expect(
				customCountNarrator.verify(zeroText, twoGateDef, zeroMetRes, {
					subject: zeroMetSubject,
				}).passed,
			).toBe(true)
			expect(
				customCountNarrator.verify(
					'Out of 2 gates, 2 passed (checked) when reviewed.',
					twoGateDef,
					zeroMetRes,
					{
						subject: zeroMetSubject,
					},
				).passed,
			).toBe(false)
			const oneMetSubject = { a: 15, b: 5 }
			const oneMetRes = logicalReasoner.reason(oneMetSubject, twoGateDef)
			const oneText = renderAccount(customCountNarrator.narrate(twoGateDef, oneMetRes), {
				detail: 'full',
			})
			expect(oneText).toContain('1 of 2 matched when reviewed.')
			expect(
				customCountNarrator.verify(oneText, twoGateDef, oneMetRes, {
					subject: oneMetSubject,
				}).passed,
			).toBe(true)

			const implDef = createLogicalDefinition('impl-def', 'Implication check', [
				createRule(
					'r',
					[
						createCompound('not', [
							createCompound('not', [
								createCompound('implies', [
									createAtom('flag', 'equals', true),
									createAtom('ready', 'equals', true),
								]),
							]),
						]),
						createCompound('not', [
							createCompound('or', [
								createCompound('not', [
									createCompound('implies', [
										createAtom('flag', 'equals', true),
										createAtom('ready', 'equals', true),
									]),
								]),
								createAtom('ok', 'equals', true),
							]),
						]),
					],
					createAtom('out', 'equals', true),
				),
			])
			const plainImplNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { flag: 'Flag', ready: 'Ready', ok: 'Done' } },
			})
			const implDesc = renderAccount(plainImplNarrator.describe(implDef))
			expect(implDesc).toContain(
				'(Flag is not true or Ready is true) and ((Flag is not true or Ready is true) and Done is not true)',
			)

			const scopeBandDef = createLogicalDefinition('scope-band', 'Score check', [
				createRule(
					'r',
					[
						createAtom('score', 'from', 600),
						createAtom('age', 'from', 18),
						createAtom('age', 'to', 65),
					],
					createAtom('ok', 'equals', true),
				),
			])
			const scopeBandSubject = { score: 700, age: 30 }
			const scopeBandRes = logicalReasoner.reason(scopeBandSubject, scopeBandDef)
			const conciseNarrator = new Narrator({
				register: 'concise',
				glossary: { labels: { score: 'Credit score', age: 'Applicant age' } },
			})
			expect(
				conciseNarrator.verify(
					'Score check: met, because Credit score is 700 and Applicant age is between 65 and 18.',
					scopeBandDef,
					scopeBandRes,
					{ subject: scopeBandSubject },
				).passed,
			).toBe(false)
			expect(
				conciseNarrator.verify(
					'Score check: met, because Credit score is 700 and Applicant age is less than 18.',
					scopeBandDef,
					scopeBandRes,
					{ subject: scopeBandSubject },
				).passed,
			).toBe(false)
		})

		it('protects short-value coordination, head-cue verification, non-decisive ranges, and negative currencies', () => {
			const reasoner = createLogicalReasoner()
			const coordDef = createLogicalDefinition('coord-short', 'Tier check', [
				createRule(
					'r',
					[createAtom('tier', 'not', 'x'), createAtom('tier', 'not', 'y')],
					createAtom('ok', 'equals', true),
				),
			])
			const plainCoord = new Narrator({
				register: 'plain',
				glossary: { labels: { tier: 'Tier' } },
			})
			const plainResA = reasoner.reason({ tier: 'a' }, coordDef)
			const plainCoordProse = renderProse(plainCoord.narrate(coordDef, plainResA), plainCoord, {
				aggregated: true,
			})
			expect(plainCoordProse).toContain('Tier is a, which is not x')
			expect(plainCoordProse).not.toContain('ls a')
			expect(
				plainCoord.verify(plainCoordProse, coordDef, plainResA, { subject: { tier: 'a' } }).passed,
			).toBe(true)

			const clauseCoord = new Narrator({
				register: 'clause',
				glossary: { labels: { tier: 'Tier' } },
			})
			const clauseResAs = reasoner.reason({ tier: 'as' }, coordDef)
			const clauseCoordProse = renderProse(
				clauseCoord.narrate(coordDef, clauseResAs),
				clauseCoord,
				{ aggregated: true },
			)
			expect(clauseCoordProse).toContain('Tier is recorded as as')
			expect(
				clauseCoord.verify(clauseCoordProse, coordDef, clauseResAs, { subject: { tier: 'as' } })
					.passed,
			).toBe(true)

			const headCueDef = createLogicalDefinition('head-cue', 'Review', [
				createRule(
					'goal',
					[
						createAtom('status', 'equals', 'denied'),
						createAtom('a', 'from', 1),
						createAtom('b', 'from', 1),
						createAtom('c', 'from', 1),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Review' },
				),
			])
			const headCueSubject = { status: 'denied', a: 2, b: 2, c: 2 }
			const headCueRes = reasoner.reason(headCueSubject, headCueDef)
			const headCueNarrator = new Narrator({
				glossary: {
					labels: { status: 'applicant status', a: 'Alpha', b: 'Beta', c: 'Gamma' },
					heads: { status: 'Status' },
				},
			})
			const headCueProse = renderProse(
				headCueNarrator.narrate(headCueDef, headCueRes),
				headCueNarrator,
			)
			expect(headCueProse).toContain('Status is denied.')
			expect(
				headCueNarrator.verify(headCueProse, headCueDef, headCueRes, { subject: headCueSubject })
					.passed,
			).toBe(true)

			const headSwapDef = createLogicalDefinition('head-swap', 'Score review', [
				createRule(
					'goal',
					[
						createAtom('score', 'from', 600),
						createAtom('floor', 'to', 500),
						createAtom('a', 'from', 1),
						createAtom('b', 'from', 1),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Score review' },
				),
			])
			const headSwapSubject = { score: 700, floor: 400, a: 2, b: 2 }
			const headSwapRes = reasoner.reason(headSwapSubject, headSwapDef)
			const headSwapNarrator = new Narrator({
				glossary: {
					labels: { score: 'applicant score', floor: 'floor cap', a: 'Alpha', b: 'Beta' },
					heads: { score: 'Score' },
				},
			})
			expect(
				headSwapNarrator.verify(
					'Score review holds. Score is 400, which is at least 600. floor cap is 400, which is at most 500. Alpha is 2, which is at least 1. Beta is 2, which is at least 1.',
					headSwapDef,
					headSwapRes,
					{ subject: headSwapSubject },
				).passed,
			).toBe(false)

			const gateDef = createLogicalDefinition('gate-policy', 'Policy', [
				createRule('g1', [createAtom('a', 'from', 10)], createAtom('p1', 'equals', true)),
				createRule('g2', [createAtom('b', 'from', 10)], createAtom('p2', 'equals', true)),
			])
			const zeroGateSubject = { a: 5, b: 5 }
			const zeroGateRes = reasoner.reason(zeroGateSubject, gateDef)
			const mixedZeroGateSubject = { a: 15, b: 0 }
			const mixedZeroGateRes = reasoner.reason(mixedZeroGateSubject, gateDef)
			const namelessCountNarrator = new Narrator({
				glossary: { labels: { a: 'Alpha', b: 'Beta' } },
				lexicon: {
					counts: {
						'result.count': {
							one: '{{met}} of {{total}} matched when reviewed.',
							other: '{{met}} of {{total}} matched (checked).',
						},
					},
				},
			})
			expect(
				namelessCountNarrator.verify(
					renderAccount(namelessCountNarrator.narrate(gateDef, zeroGateRes), { detail: 'full' }),
					gateDef,
					zeroGateRes,
					{ subject: zeroGateSubject },
				).passed,
			).toBe(true)
			expect(
				namelessCountNarrator.verify(
					renderAccount(namelessCountNarrator.narrate(gateDef, mixedZeroGateRes), {
						detail: 'full',
					}),
					gateDef,
					mixedZeroGateRes,
					{ subject: mixedZeroGateSubject },
				).passed,
			).toBe(true)

			const namedCountNarrator = new Narrator({
				glossary: { labels: { a: 'Alpha', b: 'Beta' } },
				lexicon: {
					counts: {
						'result.count': {
							one: '{{name}} checked {{total}} gates ({{met}} passed).',
							other: '{{name}} checked {{total}} gates ({{met}} passed).',
						},
					},
				},
			})
			expect(
				namedCountNarrator.verify(
					renderAccount(namedCountNarrator.narrate(gateDef, zeroGateRes), { detail: 'line' }),
					gateDef,
					zeroGateRes,
					{ subject: zeroGateSubject },
				).passed,
			).toBe(true)
			expect(
				namedCountNarrator.verify(
					renderAccount(namedCountNarrator.narrate(gateDef, zeroGateRes), { detail: 'full' }),
					gateDef,
					zeroGateRes,
					{ subject: zeroGateSubject },
				).passed,
			).toBe(true)
			expect(
				namedCountNarrator.verify('Policy checked 2 gates (2 passed).', gateDef, zeroGateRes, {
					subject: zeroGateSubject,
				}).passed,
			).toBe(false)

			const nonDecisiveRangeDef = createLogicalDefinition('nd-or', 'Decision', [
				createRule(
					'aux',
					[createAtom('score', 'from', 0), createAtom('score', 'to', 100)],
					createAtom('auxOk', 'equals', true),
				),
				createRule(
					'goal',
					[
						createCompound('or', [
							createAtom('score', 'between', [10, 50]),
							createAtom('auxOk', 'equals', true),
						]),
					],
					createAtom('final', 'equals', true),
				),
			])
			const ndRes = reasoner.reason({ score: 25 }, nonDecisiveRangeDef)
			const ndNarrator = new Narrator({ glossary: { labels: { score: 'Score' } } })
			const ndAcc = ndNarrator.narrate(nonDecisiveRangeDef, ndRes)
			expect(
				ndNarrator.verify(renderProse(ndAcc, ndNarrator), nonDecisiveRangeDef, ndRes, {
					subject: { score: 25 },
				}).passed,
			).toBe(true)
			expect(
				ndNarrator.verify(renderAccount(ndAcc, { detail: 'full' }), nonDecisiveRangeDef, ndRes, {
					subject: { score: 25 },
				}).passed,
			).toBe(true)
			expect(
				ndNarrator.verify(
					'Decision holds because Score is 25, which is in the range 0 to 100.',
					nonDecisiveRangeDef,
					ndRes,
					{ subject: { score: 25 } },
				).passed,
			).toBe(false)

			const multiToDef = createLogicalDefinition('tt-band', 'Band', [
				createRule(
					'r',
					[
						createAtom('score', 'from', 10),
						createAtom('score', 'to', 100),
						createAtom('score', 'to', 50),
					],
					createAtom('ok', 'equals', true),
				),
			])
			const multiToRes = reasoner.reason({ score: 25 }, multiToDef)
			const multiToNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { score: 'Score' } },
			})
			expect(
				multiToNarrator.verify(
					'Band passes because Score is 25, which is between 10 and 50.',
					multiToDef,
					multiToRes,
					{ subject: { score: 25 } },
				).passed,
			).toBe(true)

			const decPercentDef = createLogicalDefinition('dec-pct', 'Check', [
				createRule('r', [createAtom('x', 'from', 10)], createAtom('ok', 'equals', true)),
			])
			const decPercentRes = reasoner.reason({ x: 15 }, decPercentDef)
			const decPercentNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { x: 'Rate' },
					units: { x: 'percent' },
					formats: { percent: { style: 'decimal' } },
				},
			})
			expect(renderAccount(decPercentNarrator.narrate(decPercentDef, decPercentRes))).toContain(
				'a difference of 5',
			)

			expect(
				new Narrator({ register: 'plain' }).line('fact.listed', {
					label: 'Line items',
					actual: '1',
					comparison: 'is one of',
					count: '2',
					be: 'are',
				}),
			).toBe('Line items are 1, which is one of the 2 listed')
			expect(
				new Narrator({ register: 'clause' }).line('fact.listed', {
					label: 'Line items',
					actual: '1',
					comparison: 'is one of',
					count: '2',
					be: 'are',
				}),
			).toBe('Line items are recorded as 1, which is one of the 2 listed')

			const singularPoolPlain = new Narrator({
				register: 'plain',
				glossary: { labels: { items: 'Line items' }, agreements: { items: 'plural' } },
				variants: {
					'fact.equal': ['{{label}} stands at {{actual}}'],
					'fact.compared': ['{{label}} equals {{actual}}, {{comparison}} {{expected}}'],
					'result.solution': ['{{label}} stands at {{value}}'],
				},
			})
			const pluralEqDef = createLogicalDefinition('pl-eq', 'Items check', [
				createRule('r', [createAtom('items', 'equals', 5)], createAtom('ok', 'equals', true)),
			])
			const pluralEqRes = reasoner.reason({ items: 5 }, pluralEqDef)
			expect(
				renderAccount(singularPoolPlain.narrate(pluralEqDef, pluralEqRes), { detail: 'full' }),
			).toContain('Line items are 5')
			expect(
				singularPoolPlain.line('result.solution', {
					label: 'Line items',
					value: '5',
					be: 'are',
				}),
			).toBe('Line items are 5')

			const singularPoolClause = new Narrator({
				register: 'clause',
				glossary: { labels: { items: 'Line items' }, agreements: { items: 'plural' } },
				variants: {
					'fact.equal': ['{{label}} stands at {{actual}}'],
					'fact.compared': ['{{label}} equals {{actual}}, {{comparison}} {{expected}}'],
					'result.solution': ['{{label}} stands at {{value}}'],
				},
			})
			expect(
				renderAccount(singularPoolClause.narrate(pluralEqDef, pluralEqRes), { detail: 'full' }),
			).toContain('Line items are recorded as 5')
			expect(
				singularPoolClause.line('result.solution', {
					label: 'Line items',
					value: '5',
					be: 'are',
				}),
			).toBe('Line items are 5')

			const chfDef = createLogicalDefinition('chf-def', 'CHF check', [
				createRule('r', [createAtom('cost', 'equals', -5)], createAtom('ok', 'equals', true)),
			])
			const chfRes = reasoner.reason({ cost: -5 }, chfDef)
			const chfNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { cost: 'Balance' },
					units: { cost: 'chf' },
					formats: { chf: COMMON_FORMATS.chf },
				},
			})
			expect(
				chfNarrator.verify('CHF check holds, because Balance is -CHF 5.00.', chfDef, chfRes, {
					subject: { cost: -5 },
				}).passed,
			).toBe(true)
			expect(
				chfNarrator.verify('CHF check holds, because Balance is CHF 5.00.', chfDef, chfRes, {
					subject: { cost: -5 },
				}).passed,
			).toBe(false)

			const chfBandDef = createLogicalDefinition('chf-band', 'CHF band', [
				createRule(
					'r',
					[createAtom('cost', 'between', [-10, 20])],
					createAtom('ok', 'equals', true),
				),
			])
			const chfBandRes = reasoner.reason({ cost: 5 }, chfBandDef)
			expect(
				chfNarrator.verify(
					'CHF band holds, because Balance is CHF 5.00, which is between -CHF 10.00 and CHF 20.00.',
					chfBandDef,
					chfBandRes,
					{ subject: { cost: 5 } },
				).passed,
			).toBe(true)
			expect(
				chfNarrator.verify(
					'CHF band holds, because Balance is CHF 5.00, which is between CHF 20.00 and -CHF 10.00.',
					chfBandDef,
					chfBandRes,
					{ subject: { cost: 5 } },
				).passed,
			).toBe(false)

			const pctCoordDef = createLogicalDefinition('pct-coord', 'AB check', [
				createRule(
					'r',
					[createAtom('rate', 'above', 0.05), createAtom('rate', 'below', 0.2)],
					createAtom('ok', 'equals', true),
				),
			])
			const pctCoordRes = reasoner.reason({ rate: 0.1 }, pctCoordDef)
			const pctCoordOutputs = NARRATOR_REGISTERS.map((register) => {
				const narrator = new Narrator({
					register,
					glossary: { labels: { rate: 'Metric' }, units: { rate: 'percent' } },
				})
				const prose = renderProse(narrator.narrate(pctCoordDef, pctCoordRes), narrator, {
					aggregated: true,
				})
				return {
					prose,
					passed: narrator.verify(prose, pctCoordDef, pctCoordRes, { subject: { rate: 0.1 } })
						.passed,
				}
			})
			expect(pctCoordOutputs.every((entry) => entry.passed)).toBe(true)
			expect(pctCoordOutputs.every((entry) => !entry.prose.includes('and %'))).toBe(true)

			const eurCoordDef = createLogicalDefinition('eur-coord', 'Review', [
				createRule(
					'r',
					[createAtom('price', 'above', 10), createAtom('price', 'not', 25)],
					createAtom('ok', 'equals', true),
				),
			])
			const eurCoordRes = reasoner.reason({ price: 20 }, eurCoordDef)
			const eurNarrator = new Narrator({
				locale: 'de-DE',
				glossary: {
					labels: { price: 'Price' },
					units: { price: 'eur' },
					formats: { eur: COMMON_FORMATS.eur },
				},
			})
			const eurProse = renderProse(eurNarrator.narrate(eurCoordDef, eurCoordRes), eurNarrator, {
				aggregated: true,
			})
			expect(eurProse).not.toContain('and €')
			expect(
				eurNarrator.verify(eurProse, eurCoordDef, eurCoordRes, { subject: { price: 20 } }).passed,
			).toBe(true)

			const gradeDef = createLogicalDefinition('grade-coord', 'Grade check', [
				createRule(
					'r',
					[createAtom('grade', 'not', 'C'), createAtom('grade', 'not', 'D')],
					createAtom('ok', 'equals', true),
				),
			])
			const gradeRes = reasoner.reason({ grade: 'A+' }, gradeDef)
			const gradeNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { grade: 'Grade' } },
			})
			const gradeProse = renderProse(gradeNarrator.narrate(gradeDef, gradeRes), gradeNarrator, {
				aggregated: true,
			})
			expect(gradeProse).not.toContain('and +')
			expect(
				gradeNarrator.verify(gradeProse, gradeDef, gradeRes, { subject: { grade: 'A+' } }).passed,
			).toBe(true)

			const boolReqDef = createLogicalDefinition('bool-req', 'Bool check', [
				createRule(
					'r',
					[
						createCompound('or', [
							createAtom('flag', 'equals', true),
							createAtom('flag', 'not', false),
						]),
					],
					createAtom('ok', 'equals', true),
				),
			])
			const boolReqRes = reasoner.reason({ flag: false }, boolReqDef)
			const boolReqOutputs = NARRATOR_REGISTERS.map((register) => {
				const narrator = new Narrator({
					register,
					glossary: { labels: { flag: 'Flag' } },
				})
				return renderProse(narrator.narrate(boolReqDef, boolReqRes), narrator, {
					aggregated: true,
				})
			})
			expect(boolReqOutputs[0]).not.toContain('and and must be')
			expect(boolReqOutputs[1]).not.toContain('but must be true and but must be true')
			expect(boolReqOutputs[2]).not.toContain('(expected true) and (expected true)')
			expect(boolReqOutputs[3]).not.toContain('where true is required and where true is required')

			const punctDef = createLogicalDefinition('punct-head', 'Rate check', [
				createRule(
					'goal',
					[
						createAtom('rate', 'from', 5),
						createAtom('a', 'from', 1),
						createAtom('b', 'from', 1),
						createAtom('c', 'from', 1),
					],
					createAtom('ok', 'equals', true),
					{ name: 'Rate check' },
				),
			])
			const punctRes = reasoner.reason({ rate: 10, a: 2, b: 2, c: 2 }, punctDef)
			const punctNarrator = new Narrator({
				glossary: {
					labels: { rate: 'annual APR (%)', a: 'Alpha', b: 'Beta', c: 'Gamma' },
					heads: { rate: 'APR' },
					shorts: { rate: 'APR' },
				},
			})
			const punctProse = renderProse(punctNarrator.narrate(punctDef, punctRes), punctNarrator)
			expect(punctProse).toContain('APR is 10')
			expect(punctProse).not.toContain('APR (%)')

			const qNegDef = createQuantitativeDefinition('q-chf', 'Balance', [
				createFactorGroup('base', 'sum', [createFieldFactor('amt', 'amt')], { name: 'Base' }),
			])
			const qNegRes = createQuantitativeReasoner().reason({ amt: -5 }, qNegDef)
			const qNegNarrator = new Narrator({
				register: 'plain',
				glossary: {
					labels: { amt: 'Amount' },
					values: { 'q-chf': 'chf' },
					formats: { chf: COMMON_FORMATS.chf },
				},
			})
			const qNegVerify = qNegNarrator.verify(
				'The result for Balance is CHF 5.00.',
				qNegDef,
				qNegRes,
				{
					subject: { amt: -5 },
				},
			)
			expect(qNegVerify.passed).toBe(false)
			expect(qNegVerify.polarity).toBe('inverted')
			expect(qNegVerify.values.missing).toContain('q-chf')

			const customPctFmtDef = createLogicalDefinition('custom-pct-fmt', 'Check', [
				createRule('r', [createAtom('x', 'from', 10)], createAtom('ok', 'equals', true)),
			])
			const customPctFmtRes = reasoner.reason({ x: 15 }, customPctFmtDef)
			const customPctFmtNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { x: 'Rate' }, units: { x: 'percent' } },
				formatters: { percent: (val) => `${String(val)} pts` },
			})
			expect(
				renderAccount(customPctFmtNarrator.narrate(customPctFmtDef, customPctFmtRes)),
			).toContain('a difference of 5 pts')

			const door = createSubjectDoor()
			const plainPluralFault = new Narrator({
				register: 'plain',
				glossary: {
					labels: { items: 'Line items', tags: 'Item tags' },
					agreements: { items: 'plural', tags: 'plural' },
				},
			})
			const pTypeFault = door.admit(
				{ items: 'bad' },
				objectShape({ items: numberShape({ min: 2 }) }),
			).faults[0]
			const pConstraintFault = door.admit(
				{ items: 1 },
				objectShape({ items: numberShape({ min: 2 }) }),
			).faults[0]
			const pLengthFault = door.admit(
				{ tags: [] },
				objectShape({ tags: arrayShape(stringShape(), { min: 1 }) }),
			).faults[0]
			expect(plainPluralFault.explain(requireValue(pTypeFault, 'Expected fault'))).toContain(
				'Line items are ',
			)
			expect(plainPluralFault.explain(requireValue(pConstraintFault, 'Expected fault'))).toContain(
				'Line items are ',
			)
			expect(plainPluralFault.explain(requireValue(pLengthFault, 'Expected fault'))).toContain(
				'Item tags must have ',
			)

			const dedOneDef = createDeductiveDefinition(
				'd-plain-fb',
				'One derivation',
				[createFact('f-inc', 'verified', ['income'], 1)],
				[
					createDeduction(
						'd-score',
						[createFact('p-inc', 'verified', ['income'])],
						createFact('c-score', 'qualified', ['score']),
						{ name: 'Score derived' },
					),
				],
				{ strategy: 'forward' },
			)
			const dedOneRes = createDeductiveReasoner().reason({ income: 1 }, dedOneDef)
			const emptyCountsPlain = new Narrator({
				register: 'plain',
				lexicon: {
					counts: { 'result.derived': {} },
					frames: { 'result.derived': 'Plain derived: {{count}}' },
				},
			})
			expect(renderAccount(emptyCountsPlain.narrate(dedOneDef, dedOneRes))).toContain(
				'Plain derived: 1',
			)
			const partialCountsPlain = new Narrator({
				register: 'plain',
				lexicon: {
					counts: { 'result.derived': { zero: 'none derived' } },
					frames: { 'result.derived': 'Plain derived: {{count}}' },
				},
			})
			expect(renderAccount(partialCountsPlain.narrate(dedOneDef, dedOneRes))).toContain(
				'Plain derived: 1',
			)
		})
	})

	describe('full detail readback, non-decisive soundness, part-outcome links, and uncapped decisive reasons', () => {
		it('enforces full-account completeness (berth-004/006), non-decisive flips (berth-008), and Cargo class collision control', () => {
			const reasoner = createLogicalReasoner()
			const berthDef = createLogicalDefinition('berth', 'Berth request', [
				createRule(
					'member',
					[createAtom('membership', 'any', ['sailor', 'captain'])],
					createAtom('known', 'equals', true),
					{ name: 'Known member' },
				),
				createRule('size', [createAtom('length', 'to', 12)], createAtom('fits', 'equals', true), {
					name: 'Boat size',
				}),
				createRule(
					'cargo-rule',
					[createAtom('cargoClass', 'equals', 'standard')],
					createAtom('cleanCargo', 'equals', true),
					{ name: 'Cargo class' },
				),
				createRule(
					'berth-goal',
					[
						createAtom('known', 'equals', true),
						createAtom('fits', 'equals', true),
						createAtom('fee', 'to', 40),
					],
					createAtom('approved', 'equals', true),
					{ name: 'Berth approval' },
				),
			])
			const subject = { membership: 'sailor', length: 9, fee: 35, cargoClass: 'hazardous' }
			const berthRes = reasoner.reason(subject, berthDef)
			const glossary: Glossary = {
				labels: {
					membership: 'membership',
					length: 'boat length',
					fee: 'nightly fee',
					cargoClass: 'Cargo class',
				},
				units: { length: 'meters', fee: 'money' },
				formats: {
					meters: { style: 'unit', unit: 'meter', unitDisplay: 'short' },
					money: { style: 'currency', currency: 'USD' },
				},
			}
			const stdNarrator = new Narrator({ glossary })
			const fullAccountText = renderAccount(stdNarrator.narrate(berthDef, berthRes), {
				detail: 'full',
			})
			const fullProseText = renderProse(stdNarrator.narrate(berthDef, berthRes), stdNarrator, {
				detail: 'full',
			})
			expect(
				stdNarrator.verify(fullAccountText, berthDef, berthRes, { subject, detail: 'full' }).passed,
			).toBe(true)
			expect(
				stdNarrator.verify(fullProseText, berthDef, berthRes, { subject, detail: 'full' }).passed,
			).toBe(true)
			expect(
				scanAccountNarration(fullAccountText, berthDef, berthRes, {
					glossary,
					subject,
					detail: 'full',
				}).passed,
			).toBe(true)

			// berth-004: drop non-decisive rule/field line under detail: 'full'
			const droppedNonDecisiveRule = fullAccountText
				.split('\n')
				.filter((line) => !line.includes('Cargo class'))
				.join('\n')
			const droppedRuleVerify = stdNarrator.verify(droppedNonDecisiveRule, berthDef, berthRes, {
				subject,
				detail: 'full',
			})
			expect(droppedRuleVerify.passed).toBe(false)
			expect(droppedRuleVerify.values.missing).toContain('cargo-rule')
			expect(droppedRuleVerify.values.missing).toContain('cargoClass')

			// berth-006: drop non-decisive count line under detail: 'full'
			const droppedCountLine = fullAccountText
				.split('\n')
				.filter((line) => !line.includes('Rules of Berth request that apply'))
				.join('\n')
			const droppedCountVerify = stdNarrator.verify(droppedCountLine, berthDef, berthRes, {
				subject,
				detail: 'full',
			})
			expect(droppedCountVerify.passed).toBe(false)
			expect(droppedCountVerify.values.missing).toContain('berth')

			// berth-008: flip non-decisive rule to 'met' under both detail unset AND detail: 'full'
			const flippedNonDecisive = fullAccountText.replace(
				'Cargo class does not apply',
				'Cargo class applies',
			)
			const flippedUnset = stdNarrator.verify(flippedNonDecisive, berthDef, berthRes, { subject })
			expect(flippedUnset.passed).toBe(false)
			expect(flippedUnset.polarity).toBe('ambiguous')
			const flippedFull = stdNarrator.verify(flippedNonDecisive, berthDef, berthRes, {
				subject,
				detail: 'full',
			})
			expect(flippedFull.passed).toBe(false)
			expect(flippedFull.polarity).toBe('ambiguous')

			// Cargo class collision across all 4 registers (especially clause "is satisfied"/"is unsatisfied")
			for (const register of NARRATOR_REGISTERS) {
				const regNarrator = new Narrator({ register, glossary })
				const regFull = renderAccount(regNarrator.narrate(berthDef, berthRes), { detail: 'full' })
				expect(
					regNarrator.verify(regFull, berthDef, berthRes, { subject, detail: 'full' }).passed,
				).toBe(true)
			}

			// Dropping Cargo class rule while leaving only field mention 'Cargo class is hazardous' fails detail: 'full'
			const fieldOnlyText = fullAccountText
				.split('\n')
				.map((line) =>
					line.includes('Cargo class does not apply') ? '  Note: Cargo class is hazardous' : line,
				)
				.join('\n')
			const fieldOnlyFull = stdNarrator.verify(fieldOnlyText, berthDef, berthRes, {
				subject,
				detail: 'full',
			})
			expect(fieldOnlyFull.passed).toBe(false)
			expect(fieldOnlyFull.values.missing).toContain('cargo-rule')

			// Cue-named field value ('cleared') on a colliding rule/field label must not false-reject when rule is unmet
			const clearedSubject = { ...subject, cargoClass: 'cleared' }
			const clearedRes = reasoner.reason(clearedSubject, berthDef)
			const clearedGlossary: Glossary = {
				...glossary,
				senses: { 'cargo-rule': 'breach' },
			}
			const clearedNarrator = new Narrator({ register: 'plain', glossary: clearedGlossary })
			const clearedText = `${renderAccount(clearedNarrator.narrate(berthDef, clearedRes))}\nNote: Cargo class is cleared`
			expect(
				clearedNarrator.verify(clearedText, berthDef, clearedRes, { subject: clearedSubject })
					.passed,
			).toBe(true)
		})

		it('recognizes register-specific part-outcome templates while failing closed on bare copula', () => {
			const reasoner = createQuantitativeReasoner()
			const def = createQuantitativeDefinition('score', 'Score', [
				createFactorGroup('g', 'sum', [
					createFieldFactor('age-factor', 'age', {
						name: 'Age',
						transforms: [{ operation: 'multiply', operand: 2 }],
					}),
				]),
			])
			const subject = { age: 30 }
			const result = reasoner.reason(subject, def)
			for (const register of ['plain', 'clause'] as const) {
				const narrator = new Narrator({ register, glossary: { labels: { age: 'Age' } } })
				const text = renderAccount(narrator.narrate(def, result))
				const verified = narrator.verify(text, def, result, { subject })
				expect(verified.passed).toBe(true)
				expect(verified.values.swaps).toEqual([])
			}
			const plainNarrator = new Narrator({
				register: 'plain',
				glossary: { labels: { age: 'Age' } },
			})
			const prose = renderProse(plainNarrator.narrate(def, result), plainNarrator)
			expect(plainNarrator.verify(prose, def, result, { subject }).passed).toBe(true)

			const namedDef = createQuantitativeDefinition('age-total', 'Age', [
				createFactorGroup('g', 'sum', [
					createFieldFactor('age-factor', 'age', {
						name: 'Age',
						transforms: [{ operation: 'multiply', operand: 2 }],
					}),
				]),
			])
			const namedRes = reasoner.reason(subject, namedDef)
			const namedPlain = new Narrator({
				register: 'plain',
				glossary: { labels: { age: 'Age' } },
				variants: { 'result.value': ['The result for {{name}} is {{value}}'] },
			})
			const namedAccountText = renderAccount(namedPlain.narrate(namedDef, namedRes))
			expect(namedAccountText).toContain('The result for Age is 60')
			expect(namedAccountText).toContain('Factor Age gives 60')
			const namedVerified = namedPlain.verify(namedAccountText, namedDef, namedRes, { subject })
			expect(namedVerified.passed).toBe(true)
			expect(namedVerified.values.swaps).toEqual([])
			expect(
				namedPlain.verify('The result for Age is 60. Age is 30.', namedDef, namedRes, { subject })
					.passed,
			).toBe(true)

			// Fail-closed guard: bare copula 'Age is 60' must still flag swap even with custom template
			const copulaNarrator = new Narrator({
				glossary: { labels: { age: 'Age' } },
				lexicon: { frames: { 'worksheet.factor': '{{name}} is {{value}}' } },
			})
			const badCopula = copulaNarrator.verify(
				'The result for Score is 60: Age is 60',
				def,
				result,
				{
					subject,
				},
			)
			expect(badCopula.passed).toBe(false)
			expect(badCopula.values.swaps.length).toBeGreaterThan(0)
		})

		it('renders all decisive reasons uncapped by default while honoring explicit limits.reasons', () => {
			const reasoner = createLogicalReasoner()
			const def = createLogicalDefinition('six', 'Six check', [
				createRule(
					'sub',
					[
						createAtom('a', 'from', 1),
						createAtom('b', 'from', 1),
						createAtom('c', 'from', 1),
						createAtom('d', 'from', 1),
						createAtom('e', 'from', 1),
						createAtom('f', 'from', 1),
					],
					createAtom('subOk', 'equals', true),
					{ name: 'Sub check' },
				),
				createRule(
					'goal',
					[
						createAtom('subOk', 'equals', true),
						createAtom('g', 'from', 1),
						createAtom('h', 'from', 1),
						createAtom('i', 'from', 1),
						createAtom('j', 'from', 1),
					],
					createAtom('approved', 'equals', true),
					{ name: 'Goal check' },
				),
			])
			const subject = { a: 2, b: 2, c: 2, d: 2, e: 2, f: 2, g: 2, h: 2, i: 2, j: 2 }
			const result = reasoner.reason(subject, def)
			const uncapped = new Narrator()
			const uncappedAccount = uncapped.narrate(def, result)
			const uncappedLineText = renderAccount(uncappedAccount, { detail: 'line' })
			expect(uncappedLineText).not.toContain('more')
			expect(uncappedLineText).toContain('f is 2')
			expect(uncappedLineText).toContain('j is 2')
			expect(uncappedAccount.lines[0]?.lines[0]?.summary).not.toContain('more')
			expect(uncappedAccount.lines[0]?.lines[0]?.summary).toContain('f is 2')
			expect(uncapped.verify(uncappedLineText, def, result, { subject }).passed).toBe(true)

			const capped = new Narrator({ lexicon: { limits: { reasons: 4 } } })
			const cappedAccount = capped.narrate(def, result)
			const cappedLineText = renderAccount(cappedAccount, { detail: 'line' })
			expect(cappedLineText).toContain('1 more')
			expect(cappedAccount.lines[0]?.lines[0]?.summary).toContain('2 more')
		})

		it('passes full-detail account and prose readback when a non-decisive met rule uses a range check', () => {
			const reasoner = createLogicalReasoner()
			const def = createLogicalDefinition('release', 'Shipment release', [
				createRule(
					'thermal',
					[createAtom('temperature', 'between', [2, 8])],
					createAtom('thermalOk', 'equals', true),
					{ name: 'Thermal band' },
				),
				createRule(
					'load',
					[createAtom('weight', 'to', 18000)],
					createAtom('loadOk', 'equals', true),
					{ name: 'Weight ceiling' },
				),
				createRule(
					'goal',
					[createAtom('thermalOk', 'equals', true), createAtom('loadOk', 'equals', true)],
					createAtom('released', 'equals', true),
					{ name: 'Shipment release' },
				),
			])
			const subject = { temperature: 4.2, weight: 23334 }
			const result = reasoner.reason(subject, def)
			const narrator = new Narrator()
			const account = narrator.narrate(def, result)
			const fullAccountText = renderAccount(account, { detail: 'full' })
			const fullProseText = renderProse(account, narrator, { detail: 'full', layout: 'sentence' })

			expect(narrator.verify(fullAccountText, def, result, { subject }).passed).toBe(true)
			expect(
				narrator.verify(fullAccountText, def, result, { subject, detail: 'full' }).passed,
			).toBe(true)
			expect(narrator.verify(fullProseText, def, result, { subject }).passed).toBe(true)
			expect(narrator.verify(fullProseText, def, result, { subject, detail: 'full' }).passed).toBe(
				true,
			)

			const wrongBounds = fullAccountText.replace('2 to 8', '2 to 99')
			const wrongCheck = narrator.verify(wrongBounds, def, result, { subject, detail: 'full' })
			expect(wrongCheck.passed).toBe(false)
			expect(wrongCheck.values.missing).toContain('temperature')
		})

		it('exempts embedded and constraint-enumerated numerals in string values while catching bare swaps', () => {
			const reasoner = createLogicalReasoner()
			const quantReasoner = createQuantitativeReasoner()
			const glossary: Glossary = {
				labels: {
					zone: 'Wind zone',
					protection: 'Protection class',
					county: 'County',
					windBlocked: 'Wind coverage blocked',
				},
				shorts: { zone: 'Zone' },
				units: { rate: 'money' },
				formats: { money: { style: 'currency', currency: 'USD', minimumFractionDigits: 3 } },
			}
			const narrator = new Narrator({ glossary })
			const def = createLogicalDefinition('deductible', 'Deductible review', [
				createRule(
					'z1-z3',
					[
						createAtom('windBlocked', 'equals', false),
						createAtom('county', 'not', 'Monroe'),
						createAtom('zone', 'any', ['Zone 1', 'Zone 2', 'Zone 3']),
					],
					createAtom('deductible5', 'equals', true),
					{ name: 'Minimum 5% Wind/Hail deductible' },
				),
				createRule(
					'z4',
					[createAtom('zone', 'equals', 'Zone 4'), createAtom('protection', 'equals', 4)],
					createAtom('deductible3', 'equals', true),
					{ name: 'Minimum 3% Wind/Hail deductible' },
				),
				createRule(
					'goal',
					[createAtom('deductible5', 'equals', true)],
					createAtom('approved', 'equals', true),
					{ name: 'Deductible review' },
				),
			])
			const subject = {
				windBlocked: false,
				county: 'Miami-Dade',
				zone: 'Zone 1',
				protection: 4,
			}
			const result = reasoner.reason(subject, def)
			const prose = renderProse(narrator.narrate(def, result), narrator, {
				detail: 'reasons',
				layout: 'paragraph',
				aggregated: true,
				shortened: true,
			})
			const verified = narrator.verify(prose, def, result, { subject })
			expect(verified.passed).toBe(true)
			expect(verified.values.swaps).toEqual([])

			const withUnmetZ4 = renderProse(narrator.narrate(def, result), narrator, {
				detail: 'full',
				layout: 'paragraph',
			})
			const verifiedFull = narrator.verify(withUnmetZ4, def, result, { subject, detail: 'full' })
			expect(verifiedFull.passed).toBe(true)
			expect(verifiedFull.values.swaps).toEqual([])

			const rateDef = createQuantitativeDefinition('rate', 'Wind rating', [
				createFactorGroup('wind-base', 'sum', [
					createLookupFactor('zone-rate', 'zone', { 'Zone 1': 1.22 }, { name: 'Wind zone rate' }),
				]),
			])
			const rateRes = quantReasoner.reason(subject, rateDef)
			const rateProse = renderProse(narrator.narrate(rateDef, rateRes), narrator, {
				detail: 'reasons',
				layout: 'paragraph',
			})
			const rateVerified = narrator.verify(rateProse, rateDef, rateRes, { subject })
			expect(rateVerified.passed).toBe(true)
			expect(rateVerified.values.swaps).toEqual([])

			// Planted negative controls: bare wrong number or wrong zone assertion must fail
			const bareNumSwap = narrator.verify(
				'Deductible review holds because Wind zone is 4.',
				def,
				result,
				{ subject },
			)
			expect(bareNumSwap.passed).toBe(false)
			expect(bareNumSwap.values.swaps).toContainEqual({
				field: 'zone',
				expected: 'Zone 1',
				actual: 4,
				peer: 'protection',
			})

			const bareZoneSwap = narrator.verify(
				'Deductible review holds because Wind zone is Zone 2, which is one of Zone 1, Zone 2, or Zone 3.',
				def,
				result,
				{ subject },
			)
			expect(bareZoneSwap.passed).toBe(false)
			expect(bareZoneSwap.values.swaps).toContainEqual({
				field: 'zone',
				expected: 'Zone 1',
				actual: 2,
			})
		})

		it('distinguishes parent program name from child eligibility/rating prefix names in polarity', () => {
			const qualRule = createRule(
				'deductible',
				[createAtom('zone', 'equals', 'Zone 1')],
				createAtom('deductible', 'equals', true),
				{ name: 'Deductible' },
			)
			const qualification: FamilyQualification = {
				id: 'as207-qual',
				name: 'AS207 eligibility',
				passes: [createLogicalDefinition('p', 'Pass', [qualRule])],
			}
			const rating: FamilyRating = {
				id: 'as207-rate',
				name: 'AS207 rating',
				lines: [
					{
						id: 'wind',
						name: 'Wind',
						rate: createQuantitativeDefinition('wind-ws', 'Wind', [
							createFactorGroup('base', 'sum', [
								createStaticFactor('flat', 1.46, { name: 'Base rate' }),
							]),
						]),
					},
				],
			}
			const program: FamilyProgram = {
				id: 'as207',
				name: 'AS207',
				qualification,
				rating,
			}
			const qualResult: FamilyQualificationResult = {
				id: 'as207-qual',
				name: 'AS207 eligibility',
				eligibility: 'eligible',
				scopes: {},
				findings: [
					{
						id: 'f1',
						rule: 'deductible',
						pass: 'p',
						effect: 'condition',
						state: 'met',
						message: ['Minimum 5% Wind/Hail deductible'],
						checks: [
							{
								check: { field: 'zone', operator: 'equals', value: 'Zone 1' },
								state: 'met',
								actual: 'Zone 1',
							},
						],
					},
				],
				derivations: [],
				success: true,
				refusals: [],
				faults: [],
			}
			const ratingResult: FamilyRatingResult = {
				lines: [
					{
						id: 'wind',
						name: 'Wind',
						amount: 1.46,
						worksheet: {
							success: true,
							value: 1.46,
							groups: [
								{
									id: 'base',
									applied: true,
									value: 1.46,
									factors: [
										{
											id: 'flat',
											applied: true,
											raw: 1.46,
											actual: 1.46,
											fallback: false,
											checks: [],
										},
									],
								},
							],
							refusals: [],
							faults: [],
						},
					},
				],
				total: 1.46,
				success: true,
				refusals: [],
				faults: [],
			}
			const programResult: FamilyProgramResult = {
				id: 'as207',
				name: 'AS207',
				eligibility: 'eligible',
				status: 'conditional',
				qualification: qualResult,
				rating: ratingResult,
				determinations: [],
				success: true,
				refusals: [],
				faults: [],
			}
			const glossary: Glossary = {
				labels: { zone: 'Wind zone' },
				units: { as207: 'money', 'as207-rate': 'money', wind: 'money' },
				formats: { money: { style: 'currency', currency: 'USD', minimumFractionDigits: 3 } },
			}
			const narrator = new Narrator({ glossary })
			const subject = { zone: 'Zone 1' }
			const prose = renderProse(narrator.narrate(program, programResult), narrator, {
				detail: 'reasons',
				layout: 'paragraph',
			})
			const verified = narrator.verify(prose, program, programResult, { subject })
			expect(verified.passed).toBe(true)
			expect(verified.polarity).toBe('matched')

			// Planted negative controls
			const contradiction = narrator.verify(
				'AS207 is eligible. AS207 eligibility is eligible.',
				program,
				programResult,
				{ subject },
			)
			expect(contradiction.passed).toBe(false)
			expect(contradiction.polarity).not.toBe('matched')

			const missingParent = narrator.verify(
				'AS207 eligibility is eligible.',
				program,
				programResult,
				{ subject },
			)
			expect(missingParent.passed).toBe(false)
			expect(missingParent.polarity).toBe('missing')

			const cleanEligibleResult: FamilyProgramResult = {
				...programResult,
				status: 'eligible',
			}
			const missingCleanParent = narrator.verify(
				'AS207 eligibility is eligible.',
				program,
				cleanEligibleResult,
				{ subject },
			)
			expect(missingCleanParent.passed).toBe(false)
			expect(missingCleanParent.polarity).toBe('missing')
		})

		it('accepts authored finding ruling text under detail full while keeping non-authored rules strict', () => {
			const qualification: FamilyQualification = {
				id: 'or-qual',
				name: 'Old Republic eligibility',
				passes: [
					createLogicalDefinition('p', 'Exclusions', [
						createRule(
							'tobacco',
							[createAtom('occupancy', 'equals', 'Tobacco Product')],
							createAtom('excluded', 'equals', true),
							{ name: 'Tobacco exclusion' },
						),
						createRule(
							'cargo-rule',
							[createAtom('cargoClass', 'equals', 'standard')],
							createAtom('cargoOk', 'equals', true),
							{ name: 'Cargo class' },
						),
					]),
				],
			}
			const qualResult: FamilyQualificationResult = {
				id: 'or-qual',
				name: 'Old Republic eligibility',
				eligibility: 'ineligible',
				scopes: {},
				findings: [
					{
						id: 'f-tobacco',
						rule: 'tobacco',
						pass: 'p',
						effect: 'restriction',
						state: 'met',
						message: [
							'Tobacco Products including E-Cigarette and Vape Manufacturers/Distributors or Specialty Retail Shops are excluded',
						],
						checks: [
							{
								check: { field: 'occupancy', operator: 'equals', value: 'Tobacco Product' },
								state: 'met',
								actual: 'Tobacco Product',
							},
						],
					},
					{
						id: 'f-cargo',
						rule: 'cargo-rule',
						pass: 'p',
						effect: 'restriction',
						state: 'unmet',
						checks: [
							{
								check: { field: 'cargoClass', operator: 'equals', value: 'standard' },
								state: 'unmet',
								actual: 'hazardous',
							},
						],
					},
				],
				derivations: [],
				success: true,
				refusals: [],
				faults: [],
			}
			const glossary: Glossary = {
				labels: { occupancy: 'Occupancy type', cargoClass: 'Cargo class' },
			}
			const narrator = new Narrator({ glossary })
			const subject = { occupancy: 'Tobacco Product', cargoClass: 'hazardous' }
			const fullAccount = renderAccount(narrator.narrate(qualification, qualResult), {
				detail: 'full',
			})
			const fullProse = renderProse(narrator.narrate(qualification, qualResult), narrator, {
				detail: 'full',
				layout: 'paragraph',
			})

			const accountVerify = narrator.verify(fullAccount, qualification, qualResult, {
				subject,
				detail: 'full',
				strict: true,
			})
			expect(accountVerify.passed).toBe(true)
			expect(accountVerify.values.missing).toEqual([])

			const proseVerify = narrator.verify(fullProse, qualification, qualResult, {
				subject,
				detail: 'full',
				strict: true,
			})
			expect(proseVerify.passed).toBe(true)
			expect(proseVerify.values.missing).toEqual([])

			// Planted negative controls: dropped authored ruling text fails detail: 'full'
			const droppedAuthored = fullAccount
				.split('\n')
				.filter((line) => !line.includes('Tobacco Products'))
				.join('\n')
			const droppedAuthoredVerify = narrator.verify(droppedAuthored, qualification, qualResult, {
				subject,
				detail: 'full',
			})
			expect(droppedAuthoredVerify.passed).toBe(false)
			expect(droppedAuthoredVerify.values.missing).toContain('tobacco')

			// Non-authored rule reduced to field mention only still fails detail: 'full'
			const fieldOnlyCargo = fullAccount
				.split('\n')
				.map((line) =>
					line.includes('Cargo class does not apply') ? '  Note: Cargo class is hazardous' : line,
				)
				.join('\n')
			const fieldOnlyVerify = narrator.verify(fieldOnlyCargo, qualification, qualResult, {
				subject,
				detail: 'full',
			})
			expect(fieldOnlyVerify.passed).toBe(false)
			expect(fieldOnlyVerify.values.missing).toContain('cargo-rule')
		})

		it('demotes line and slot requirements under detail line while keeping totals, swaps, and comparisons strict', () => {
			const qualification: FamilyQualification = {
				id: 'as040-qual',
				name: 'AS040 eligibility',
				passes: [
					createLogicalDefinition('p', 'Exclusions', [
						createRule(
							'worth',
							[createAtom('valuation', 'equals', 'RCV'), createAtom('worth', 'below', 125)],
							createAtom('excluded', 'equals', true),
							{ name: 'RCV valuation' },
						),
					]),
				],
			}
			const qualResult: FamilyQualificationResult = {
				id: 'as040-qual',
				name: 'AS040 eligibility',
				eligibility: 'ineligible',
				scopes: {},
				findings: [
					{
						id: 'f-worth',
						rule: 'worth',
						pass: 'p',
						effect: 'restriction',
						state: 'met',
						message: ['Minimum building valuation is $125/sq ft for RCV'],
						checks: [
							{
								check: { field: 'valuation', operator: 'equals', value: 'RCV' },
								state: 'met',
								actual: 'RCV',
							},
							{
								check: { field: 'worth', operator: 'below', value: 125 },
								state: 'met',
								actual: 90,
							},
						],
					},
				],
				derivations: [],
				success: true,
				refusals: [],
				faults: [],
			}
			const glossary: Glossary = {
				labels: { valuation: 'Valuation method', worth: 'Building valuation per sq ft' },
				units: { worth: 'money', rate: 'money' },
				formats: { money: { style: 'currency', currency: 'USD' } },
			}
			const narrator = new Narrator({ glossary })
			const subject = { valuation: 'RCV', worth: 90 }
			const lineProse = renderProse(narrator.narrate(qualification, qualResult), narrator, {
				detail: 'line',
				layout: 'sentence',
			})
			const lineVerified = narrator.verify(lineProse, qualification, qualResult, {
				subject,
				detail: 'line',
			})
			expect(lineVerified.passed).toBe(true)
			expect(lineVerified.values.missing).toEqual([])
			expect(lineVerified.labels).toEqual([])

			// Refused rating under detail: 'line' passes without demanding blocked field check lines
			const ratingDef: FamilyRating = {
				id: 'as550-rate',
				name: 'AS550 rating',
				lines: [
					{
						id: 'wind',
						name: 'Wind',
						rate: createQuantitativeDefinition('wind-ws', 'Wind', [
							createFactorGroup('base', 'sum', [
								createFieldFactor('zone-rate', 'basis', { name: 'Wind zone rate' }),
							]),
						]),
					},
				],
			}
			const refusedRatingResult: FamilyRatingResult = {
				lines: [
					{
						id: 'wind',
						name: 'Wind',
						worksheet: {
							value: null,
							success: false,
							groups: [],
							refusals: [
								{
									cause: 'required',
									path: ['basis'],
									group: 'base',
									factor: 'zone-rate',
									field: 'basis',
								},
							],
							faults: [],
						},
					},
				],
				success: false,
				refusals: [
					{
						cause: 'required',
						path: ['wind'],
						group: 'base',
						factor: 'zone-rate',
						field: 'basis',
					},
				],
				faults: [],
			}
			const refusedLineProse = renderProse(
				narrator.narrate(ratingDef, refusedRatingResult),
				narrator,
				{ detail: 'line', layout: 'sentence' },
			)
			const refusedVerified = narrator.verify(refusedLineProse, ratingDef, refusedRatingResult, {
				subject: { windBlocked: true },
				detail: 'line',
			})
			expect(refusedVerified.passed).toBe(true)
			expect(refusedVerified.values.missing).toEqual([])
			expect(refusedVerified.labels).toEqual([])

			// Planted negative controls under detail: 'line'
			const quantReasoner = createQuantitativeReasoner()
			const quantDef = createQuantitativeDefinition('rate', 'AS207 rating', [
				createFactorGroup('g', 'sum', [createStaticFactor('f', 1.46, { name: 'Base' })]),
			])
			const quantRes = quantReasoner.reason({}, quantDef)
			const missingTotalLine = narrator.verify('AS207 rating comes to.', quantDef, quantRes, {
				detail: 'line',
			})
			expect(missingTotalLine.passed).toBe(false)
			expect(missingTotalLine.polarity).toBe('missing')
			expect(missingTotalLine.values.missing).toContain('rate')

			const wrongNumberLine = narrator.verify(
				'AS040 eligibility is not eligible, because Minimum building valuation is $999 per sq ft for RCV.',
				qualification,
				qualResult,
				{ subject, detail: 'line' },
			)
			expect(wrongNumberLine.passed).toBe(false)
			expect(wrongNumberLine.values.unexpected).toContain(999)

			const ageDef = createLogicalDefinition('grant', 'Loan review', [
				createRule(
					'age-rule',
					[createAtom('age', 'from', 21)],
					createAtom('approved', 'equals', true),
					{ name: 'Age policy' },
				),
			])
			const ageReasoner = createLogicalReasoner()
			const ageSubject = { age: 25 }
			const ageRes = ageReasoner.reason(ageSubject, ageDef)
			const ageNarrator = new Narrator({ glossary: { labels: { age: 'Applicant age' } } })
			const wrongAgeLine = ageNarrator.verify(
				'Loan review applies because Applicant age is 15.',
				ageDef,
				ageRes,
				{ subject: ageSubject, detail: 'line' },
			)
			expect(wrongAgeLine.passed).toBe(false)
			expect(wrongAgeLine.values.swaps).toContainEqual({
				field: 'age',
				expected: 25,
				actual: 15,
			})

			const wrongComparisonLine = ageNarrator.verify(
				'Loan review applies because Applicant age is less than 21.',
				ageDef,
				ageRes,
				{ subject: ageSubject, detail: 'line' },
			)
			expect(wrongComparisonLine.passed).toBe(false)
			expect(wrongComparisonLine.comparisons).toContain('age')
		})

		it('grounds spelled number-word rule titles, ignores reference prefixes, and checks detail:line symbolic/deductive controls', () => {
			const ruleTwoDef = createLogicalDefinition('grant', 'Loan review', [
				createRule(
					'rule-two',
					[createAtom('age', 'from', 21)],
					createAtom('approved', 'equals', true),
					{ name: 'Rule Two' },
				),
			])
			const ruleTwoRes = createLogicalReasoner().reason({ age: 25 }, ruleTwoDef)
			const ageNarrator = new Narrator({ glossary: { labels: { age: 'Applicant age' } } })
			const ruleTwoProse = renderProse(ageNarrator.narrate(ruleTwoDef, ruleTwoRes), ageNarrator, {
				detail: 'reasons',
			})
			const verifiedRuleTwo = ageNarrator.verify(ruleTwoProse, ruleTwoDef, ruleTwoRes, {
				subject: { age: 25 },
				detail: 'reasons',
			})
			expect(verifiedRuleTwo.passed).toBe(true)
			expect(verifiedRuleTwo.values.unexpected).toEqual([])
			expect(verifiedRuleTwo.values.swaps).toEqual([])

			const refPrefixed = ageNarrator.verify(
				`Per Section 2, Step 1: ${ruleTwoProse}`,
				ruleTwoDef,
				ruleTwoRes,
				{ subject: { age: 25 }, detail: 'reasons' },
			)
			expect(refPrefixed.passed).toBe(true)
			expect(refPrefixed.values.unexpected).toEqual([])

			const symDef = createSymbolicDefinition('area', 'Floor area', [
				createEquation(
					'area',
					createVariable('area'),
					createOperation('multiply', createVariable('width'), createVariable('depth')),
					'area',
					{ name: 'Floor area' },
				),
			])
			const symSubject = { width: 4, depth: 5 }
			const symRes = createSymbolicReasoner().reason(symSubject, symDef)
			const symNarrator = new Narrator({
				glossary: { labels: { width: 'width', depth: 'depth', area: 'floor area' } },
			})
			const symLineProse = renderProse(symNarrator.narrate(symDef, symRes), symNarrator, {
				detail: 'line',
				layout: 'sentence',
			})
			const symLineClean = symNarrator.verify(symLineProse, symDef, symRes, {
				subject: symSubject,
				detail: 'line',
			})
			expect(symLineClean.passed).toBe(true)
			expect(symLineClean.values.unexpected).toEqual([])
			expect(symLineClean.values.swaps).toEqual([])

			const symLineWrong = symNarrator.verify('Floor area sets floor area to 99.', symDef, symRes, {
				subject: symSubject,
				detail: 'line',
			})
			expect(symLineWrong.passed).toBe(false)
			expect(
				symLineWrong.values.swaps.length + symLineWrong.values.unexpected.length,
			).toBeGreaterThan(0)

			const dedDef = createDeductiveDefinition(
				'quotas',
				'Venue quotas',
				[createFact('seed', 'hall', ['north', 10])],
				[
					createDeduction(
						'd1',
						[createFact('p1', 'hall', ['?zone', '?limit'])],
						createFact('c1', 'allowed', ['?zone', '?limit']),
						{ name: 'Allowed step' },
					),
					createDeduction(
						'd2',
						[createFact('p2', 'allowed', ['?zone', '?limit'])],
						createFact('c2', 'queued', ['?zone', '?limit']),
						{ name: 'Queued step' },
					),
					createDeduction(
						'd3',
						[createFact('p3', 'queued', ['?zone', '?limit'])],
						createFact('c3', 'ready', ['?zone', '?limit']),
						{ name: 'Ready step' },
					),
				],
			)
			const dedRes = createDeductiveReasoner().reason({}, dedDef)
			const dedNarrator = new Narrator({
				glossary: {
					labels: {},
					predicates: {
						hall: 'hall quota',
						allowed: 'allowed quota',
						queued: 'queued quota',
						ready: 'ready quota',
					},
				},
			})
			const dedLineProse = renderProse(dedNarrator.narrate(dedDef, dedRes), dedNarrator, {
				detail: 'line',
				layout: 'sentence',
			})
			const dedLineClean = dedNarrator.verify(dedLineProse, dedDef, dedRes, {
				subject: {},
				detail: 'line',
			})
			expect(dedLineClean.passed).toBe(true)
			expect(dedLineClean.values.unexpected).toEqual([])
			expect(dedLineClean.values.swaps).toEqual([])

			const dedLineWrong = dedNarrator.verify(
				'Venue quotas adds ready quota: north, 99.',
				dedDef,
				dedRes,
				{
					subject: {},
					detail: 'line',
				},
			)
			expect(dedLineWrong.passed).toBe(false)
			expect(dedLineWrong.values.unexpected).toContain(99)

			const greekDef = createQuantitativeDefinition('greekCheck', 'Greek rule', [
				createFactorGroup('g', 'sum', [createFieldFactor('f', 'word', { name: 'ΛΌΓΟΣ' })]),
			])
			const greekNarrator = new Narrator({
				glossary: { labels: { word: 'ΛΌΓΟΣ' } },
			})
			const greekResult = createQuantitativeReasoner().reason({ word: 2 }, greekDef)
			const greekVerified = greekNarrator.verify(
				'Greek rule totals 2 because λόγοσ is 2.',
				greekDef,
				greekResult,
				{
					subject: { word: 2 },
				},
			)
			expect(greekVerified.passed).toBe(true)
			expect(greekVerified.labels).toEqual([])
		})
	})

	describe('a workflow', () => {
		const release: WorkflowDefinition = {
			id: 'release',
			name: 'Release',
			phases: [
				{
					id: 'build',
					name: 'build',
					tasks: [{ id: 'compile', name: 'Compile', behavior: 'compile' }],
				},
				{ id: 'ship', name: 'Ship', tasks: [{ id: 'upload', name: ' ', behavior: 'upload' }] },
			],
		}

		it.each([
			{ table: 'lifecycles', key: 'pending', phrase: DEFAULT_LEXICON.lifecycles.pending },
			{ table: 'origins', key: 'timeout', phrase: DEFAULT_LEXICON.origins.timeout },
			{ table: 'checkpoints', key: 'final', phrase: 'closing' },
		])(
			'phrases the $key entry of the $table table from the default lexicon',
			({ table, key, phrase }) => {
				expect(new Narrator().phrase(table, key)).toBe(phrase)
			},
		)

		it('phrases a lifecycle status from a lexicon that overrides it', () => {
			const narrator = new Narrator({ lexicon: { lifecycles: { stopped: 'halted' } } })
			expect(narrator.phrase('lifecycles', 'stopped')).toBe('halted')
		})

		it('narrates the status of a workflow run and of each part, under its id where its name is its id or blank', async () => {
			const runner = createWorkflowRunner({
				functions: { compile: () => 'built', upload: () => 'uploaded' },
			})
			onTestFinished(() => runner.destroy())
			const result = await runner.execute(release)
			const narrator = new Narrator()
			const { lines } = narrator.narrate(release, result)
			expect([lines.map((line) => line.text), lines[2]?.lines[0]?.text]).toEqual([
				['Release: completed', 'build: completed', 'Ship: completed'],
				'upload: completed',
			])
		})

		it('audits a workflow for the names of its parts alone', () => {
			expect(new Narrator().audit([release])).toEqual([
				{ word: 'name', part: 'phase', id: 'build' },
				{ word: 'name', part: 'task', id: 'upload' },
			])
		})

		it('reads a workflow result beside a reason definition as no answer, with success from its snapshot', async () => {
			const runner = createWorkflowRunner({
				functions: { compile: () => 'built', upload: () => 'uploaded' },
			})
			onTestFinished(() => runner.destroy())
			const result = await runner.execute(release)
			const loan = createLogicalDefinition('loan', 'Loan', [])
			const narrator = new Narrator()
			// No real tree throws from its `snapshot` method, so this result wraps a real run.
			const torn = narrator.narrate(loan, {
				...result,
				workflow: {
					snapshot: (): never => {
						throw new Error('tree torn down')
					},
				},
			})
			expect(
				[narrator.narrate(loan, result), torn].map((account) => [
					account.success,
					account.lines.map((line) => line.text),
				]),
			).toEqual([
				[true, ['Loan gave no answer']],
				[false, ['Loan gave no answer']],
			])
		})

		it('asks for each field label the workflow lifecycle tables name', () => {
			expect(new Narrator().audit(createLifecycle().definitions)).toEqual(
				[
					'from',
					'event',
					'retryable',
					'level',
					'started',
					'open',
					'failed',
					'stopped',
					'completed',
					'halted',
					'tree',
					'valid',
					'claim',
					'aborted',
					'expired',
					'rejected',
				].map((field) => ({ word: 'label', field })),
			)
		})
	})
})
