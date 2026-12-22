import type { LayoutDocument } from '@orkestrel/markdown'
import type { DeclarationForm } from '@src/core'
import type { ScanLoad } from '../../setup.js'
import {
	arrayShape,
	booleanShape,
	numberShape,
	objectShape,
	optionalShape,
	preview,
	stringShape,
} from '@orkestrel/contract'
import {
	createAtom,
	createLogicalDefinition,
	createLogicalReasoner,
	createRule,
} from '@orkestrel/reason'
import { captureError, invokeUnchecked } from '@orkestrel/test'
import {
	assignEntities,
	compileEntities,
	createNarrator,
	INTERPRET_TEXT_LIMIT,
	isDocumentDeclaration,
	isInterpretError,
	isReadbackResult,
	DECLARATION_BINDER_PATTERN,
	DECLARATION_PERIOD_PATTERN,
	DECLARATION_SHAPES,
	documentDeclarationContract,
	documentDeclarationsContract,
	matchesCleanSubject,
	matchesDeclarationLabel,
	NARRATOR_REGISTERS,
	NUMBER_REFUSAL_LIMIT,
	quantityBoundShape,
	readbackResultContract,
	renderAccount,
	scanAccountNarration,
	scanBindings,
	scanDeclarations,
	scanInlineDeclarations,
	scanNumbers,
	splitDeclarationClauses,
} from '@src/core'
import { parseCSVLayout, parseLayoutProvenance } from '@orkestrel/markdown'
import { describe, expect, it } from 'vitest'
import {
	ADMITTED_CLAIMS,
	buildReadbackCleanCorpus,
	buildReadbackLabelMutations,
	buildReadbackPolarityMutations,
	buildReadbackSwapMutations,
	buildInterpretRecipe,
	collectScanClauses,
	computeLineDigest,
	matchesScanLabel,
	NEIGHBOR_FORMS,
	PRECEDING_NEIGHBORS,
	OPEN_SHAPE,
	renderInterpretUnit,
	renderScanValue,
	requireScanRecord,
	REVIEWER_LOAN_READINGS,
	SCAN_OPTIONS,
	SCAN_TEXTS,
	UNDECLARED_NEIGHBORS,
	WHOLE_NUMBER_FORMS,
} from '../../setup.js'

describe('compileEntities — a field word before a sentence end', () => {
	it.each([
		['for 2 nights.', { nights: 2 }],
		['for 2 nights...', { nights: 2 }],
		['for 2 nights. Thanks', { nights: 2 }],
		['for 2 nights. 3 people', { nights: 2, people: 3 }],
		['for 2 nights. 3 people.', { nights: 2, people: 3 }],
		['for 2 nights and 3 guests.', { nights: 2, people: 3 }],
		['for 2 nights.ok', {}],
		['for 2 nights. 3 nights.', {}],
	])('reads %s', (text, expected) => {
		const mappings = [
			{ entity: 'nights', aliases: [], field: 'nights' },
			{ entity: 'people', aliases: ['guests'], field: 'people' },
		]
		const held = compileEntities(scanNumbers(text), mappings, text, OPEN_SHAPE).entities
		expect(Object.fromEntries(held.map((entity) => [entity.name, entity.value]))).toEqual(expected)
	})
	it.each(['st.', 'p.m.', 'u.s.'])(
		'keeps a declared word that holds its own period: %s',
		(word) => {
			const text = `5 ${word}`
			const held = compileEntities(
				scanNumbers(text),
				[{ entity: word, aliases: [], field: 'value' }],
				text,
				OPEN_SHAPE,
			).entities
			expect(held.map((entity) => entity.value)).toEqual([5])
		},
	)
	it('keeps a correction in another sentence from refusing a number it does not mark', () => {
		const text = '5 rate. wait.'
		const held = compileEntities(
			scanNumbers(text),
			[{ entity: 'rate', aliases: [], field: 'rate' }],
			text,
			OPEN_SHAPE,
		).entities
		expect(held.map((entity) => entity.value)).toEqual([5])
	})
})

describe('compileEntities — admitted neighbors', () => {
	it('refuses the last word of an alias without its first word', () => {
		const text = 'amount 50000 income'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'amount', aliases: [], field: 'amount' },
				{ entity: 'earnings', aliases: ['monthly income'], field: 'income' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items[0]).toMatchObject({
			reason: 'after',
			word: preview('income'),
		})
	})
	it.each(['for', 'per', 'via', 'within', 'into', 'onto'])(
		'refuses the near-miss link %s before a declared anchor',
		(link) => {
			const text = `amount 3 ${link} income`
			const result = compileEntities(
				scanNumbers(text),
				['amount', 'income'].map((entity) => ({ entity, aliases: [], field: entity })),
				text,
				OPEN_SHAPE,
			)
			expect(result.entities).toEqual([])
			expect(result.refusals?.items[0]).toMatchObject({
				reason: 'after',
				word: preview(link),
			})
		},
	)
	it.each(PRECEDING_NEIGHBORS)(
		'refuses the preceding neighbor %s across numeric forms',
		(before) => {
			for (const form of NEIGHBOR_FORMS) {
				const text = `${before} ${form} value`
				const result = compileEntities(
					scanNumbers(text),
					[{ entity: 'value', aliases: [], field: 'value' }],
					text,
					OPEN_SHAPE,
				)
				expect(result.entities).toEqual([])
				expect(result.refusals?.items.at(-1)).toMatchObject({
					reason: 'before',
					word: preview(before.trim().split(/\s+/).at(-1)),
				})
			}
		},
	)
	it.each(['under', 'less than', 'nearly', 'at most'])(
		'refuses the existing hedge flag before %s 2 years',
		(before) => {
			const text = `${before} 2 years`
			const result = compileEntities(
				scanNumbers(text),
				[{ entity: 'years', aliases: [], field: 'years' }],
				text,
				OPEN_SHAPE,
			)
			expect(result.entities).toEqual([])
			expect(result.refusals?.items[0]).toMatchObject({
				reason: 'before',
				word: preview(before.split(' ').at(-1)),
			})
		},
	)
	it.each(['3 years', 'for 3 years', 'have 3 years', 'income 120000, 3 years'])(
		'retains the backward control %s',
		(text) => {
			const result = compileEntities(
				scanNumbers(text),
				['income', 'years'].map((entity) => ({ entity, aliases: [], field: entity })),
				text,
				OPEN_SHAPE,
			)
			expect(result.entities.find((entity) => entity.name === 'years')?.value).toBe(3)
		},
	)
	it.each(['amount:€ 50000', 'amount=€ 50000', 'amount:€50000', 'amount: € 50000'])(
		'refuses the undeclared currency token %s',
		(text) => {
			expect(
				compileEntities(
					scanNumbers(text),
					[{ entity: 'amount', aliases: [], field: 'amount' }],
					text,
					OPEN_SHAPE,
				).entities,
			).toEqual([])
			expect(scanNumbers(text).every((number) => number.unreadable !== undefined)).toBe(true)
		},
	)
	it.each(['amount:50000', 'amount=50000'])('binds the key-value delimited token %s', (text) => {
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'amount', aliases: [], field: 'amount' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toHaveLength(1)
		expect(result.entities[0]?.name).toBe('amount')
		expect(result.entities[0]?.value).toBe(50000)
	})
	it.each([
		'monthly payments',
		'monthly',
		'monthly incomes',
		'and monthly payments',
		'with a monthly payments',
	])('refuses an incomplete alias neighbor %s', (neighbor) => {
		const text = `amount 50000 ${neighbor}`
		expect(
			compileEntities(
				scanNumbers(text),
				[
					{ entity: 'amount', aliases: [], field: 'amount' },
					{ entity: 'income', aliases: ['monthly income'], field: 'income' },
				],
				text,
				OPEN_SHAPE,
			).entities,
		).toEqual([])
	})
	it.each(['is', 'of', 'at', 'to', 'a', 'an', 'the', 'and', 'with'])(
		'admits the link %s only before the whole anchor',
		(link) => {
			for (const form of NEIGHBOR_FORMS) {
				const text = `value ${form} ${link} monthly income`
				const result = compileEntities(
					scanNumbers(text),
					[
						{ entity: 'value', aliases: [], field: 'value' },
						{ entity: 'income', aliases: ['monthly income'], field: 'income' },
					],
					text,
					OPEN_SHAPE,
				)
				expect(result.entities.find((entity) => entity.name === 'value')?.value).toBe(
					scanNumbers(form)[0]?.value,
				)
			}
		},
	)
	it.each(['\n', ' ', ', '])(
		'claims colon fields forward without a wrong tie across %j',
		(separator) => {
			const text = ['amount: 50000', 'income: 120000', 'years: 3'].join(separator)
			const result = compileEntities(
				scanNumbers(text),
				['amount', 'income', 'years'].map((entity) => ({ entity, aliases: [], field: entity })),
				text,
				OPEN_SHAPE,
			)
			expect(result.entities.map(({ name, value }) => ({ name, value }))).toEqual([
				{ name: 'amount', value: 50000 },
				{ name: 'income', value: 120000 },
				{ name: 'years', value: 3 },
			])
		},
	)
	it('claims both fields beside the full monthly income alias', () => {
		const text = 'amount 50000 monthly income 120000'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'amount', aliases: [], field: 'amount' },
				{ entity: 'income', aliases: ['monthly income'], field: 'income' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map(({ name, value }) => ({ name, value }))).toEqual([
			{ name: 'amount', value: 50000 },
			{ name: 'income', value: 120000 },
		])
	})
	it.each(['.', '!', '?', ';'])('admits the attached sentence end %s', (mark) => {
		const text = `value 3${mark} unknown`
		expect(
			compileEntities(
				scanNumbers(text),
				[{ entity: 'value', aliases: [], field: 'value' }],
				text,
				OPEN_SHAPE,
			).entities.map((entity) => entity.value),
		).toEqual([3])
	})
	it.each(['three.Next', '3\n Next'])('refuses a missing sentence boundary in %s', (form) => {
		const text = `value ${form}`
		expect(
			compileEntities(
				scanNumbers(text),
				[{ entity: 'value', aliases: [], field: 'value' }],
				text,
				OPEN_SHAPE,
			).entities,
		).toEqual([])
	})
	it('keeps the unseparated control tied with no entity', () => {
		const text = 'amount 50000 income 120000'
		const mappings = ['amount', 'income'].map((entity) => ({ entity, aliases: [], field: entity }))
		const result = compileEntities(scanNumbers(text), mappings, text, OPEN_SHAPE)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual([
			{ text: '"50000"', start: 7, end: 12, reason: 'tie', field: 'income' },
			{ text: '"120000"', start: 20, end: 26, reason: 'tie', field: 'income' },
		])
	})
	it.each(UNDECLARED_NEIGHBORS)('refuses the undeclared neighbor %s', (neighbor) => {
		for (const form of NEIGHBOR_FORMS) {
			const text = `value ${form} ${neighbor}`
			expect(
				compileEntities(
					scanNumbers(text),
					[{ entity: 'value', aliases: [], field: 'value' }],
					text,
					OPEN_SHAPE,
				).entities,
			).toEqual([])
		}
		const text = `value 3 ${neighbor}`
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'value', aliases: [], field: 'value' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items[0]).toMatchObject({
			reason: 'after',
			word: preview(neighbor.split(' ')[0]),
		})
		const spoken = `value three ${neighbor}`
		expect(
			compileEntities(
				scanNumbers(spoken),
				[{ entity: 'value', aliases: [], field: 'value' }],
				spoken,
				OPEN_SHAPE,
			).entities,
		).toEqual([])
	})
	it.each(ADMITTED_CLAIMS)('retains the assignment control %s', (text, values) => {
		const mappings = ['amount', 'income', 'value'].map((entity) => ({
			entity,
			aliases: [],
			field: entity,
		}))
		expect(
			compileEntities(scanNumbers(text), mappings, text, OPEN_SHAPE).entities.map(
				(entity) => entity.value,
			),
		).toEqual(values)
	})
})

describe('compileEntities', () => {
	it('preserves a linked later rate against a preceding number', () => {
		const text = '7 interest rate is 5'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'rate', aliases: ['interest rate'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([['rate', 5]])
	})
	it('preserves the following rate against a preceding number', () => {
		const text = '5 interest rate is 6'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'rate', aliases: ['interest rate'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([['rate', 6]])
	})
	it('preserves term and rate beside the longer alias', () => {
		const text = 'term 30 interest rate is 5'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'term', aliases: [], field: 'term' },
				{ entity: 'rate', aliases: ['interest rate'], field: 'rate' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['term', 30],
			['rate', 5],
		])
	})
	it('preserves training hours and independent hours', () => {
		const text = 'training hours 30. hours 40'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'training hours', aliases: [], field: 'training' },
				{ entity: 'hours', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['training hours', 30],
			['hours', 40],
		])
	})
	it('preserves lab hours and independent hours', () => {
		const text = 'lab hours 97. hours 16'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'lab hours', aliases: [], field: 'lab' },
				{ entity: 'hours', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['lab hours', 97],
			['hours', 16],
		])
	})
	it('preserves total lab hours and independent hours', () => {
		const text = 'total lab hours 9. hours 16'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'total lab hours', aliases: [], field: 'lab' },
				{ entity: 'hours', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['total lab hours', 9],
			['hours', 16],
		])
	})
	it('preserves the conflict between lab time and its time alias', () => {
		const text = 'lab time 9. time 16'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'lab time', aliases: ['time'], field: 'time' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'time' })]),
		)
	})
	it('preserves lab time and an independent time alias', () => {
		const text = 'lab time 9. time 16'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'lab time', aliases: [], field: 'lab' },
				{ entity: 'duration', aliases: ['time'], field: 'time' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['lab time', 9],
			['duration', 16],
		])
	})
	it('preserves down payment and independent payment', () => {
		const text = 'down payment 20000, monthly payment 1500'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'down payment', aliases: [], field: 'down' },
				{ entity: 'payment', aliases: [], field: 'payment' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['down payment', 20000],
			['payment', 1500],
		])
	})
	it('includes selected anchors from mappings with equal starts', () => {
		const text = 'reserve lab hours billed 97. hours 16'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'hours billed', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'hours' })]),
		)
	})
	it("includes a selected phrase beside another mapping's later rate", () => {
		const text = 'reserve lab 7 interest rate, my rate is 5'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'rate', aliases: [], field: 'rate' },
				{ entity: 'interest rate', aliases: [], field: 'rate' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'rate' })]),
		)
	})
	it('lets a displaced phrase speak when its later alias is silent', () => {
		const text = 'reserve lab 7 interest rate, my rate is 5'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'rate', aliases: ['interest rate'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'rate' })]),
		)
	})
	it('keeps the selected longer entity when its alias shares its start', () => {
		const text = 'reserve lab hours 16. hours billed 97'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours billed', aliases: ['hours'], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'hours' })]),
		)
	})
	it('keeps the selected hours inside a token-gated phrase', () => {
		const text = 'hours 16. pre-lab hours 97'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'lab hours', aliases: [], field: 'lab' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.filter((entity) => entity.name === 'hours')).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'hours' })]),
		)
	})
	it('keeps the longer alias at equal starts for term length', () => {
		const text = 'reserve lab term length 30. term 15'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'term', aliases: ['term length'], field: 'term' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'term' })]),
		)
	})
	it('keeps the longer billed-hours alias at equal starts', () => {
		const text = 'hours billed 97. hours 16'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: ['hours billed'], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'hours' })]),
		)
	})
	it('keeps the longer interest alias at equal starts', () => {
		const text = 'rate of interest 5. rate 6'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'rate', aliases: ['rate of interest'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'rate' })]),
		)
	})
	it('lets an earlier alias speak when the kept rate has no link', () => {
		const text = '5 interest rate, rate 6'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'rate', aliases: ['interest rate'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'rate' })]),
		)
	})
	it('refuses ownership by a phrase crossing a comma', () => {
		const text = 'reserve the lab, hours 97. hours 16'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'lab hours', aliases: [], field: 'lab' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.filter((entity) => entity.name === 'hours')).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'hours' })]),
		)
	})
	it('refuses ownership by a phrase crossing a semicolon', () => {
		const text = 'lab; hours 97; hours 16'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'lab hours', aliases: [], field: 'lab' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.filter((entity) => entity.name === 'hours')).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'hours' })]),
		)
	})
	it('refuses to treat an equal span as another field longer owner', () => {
		const text = 'hours 30. hours 40'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'hours', aliases: [], field: 'training' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'hours' })]),
		)
	})
	it('keeps the longer equal-start span when both spans speak', () => {
		const text = '5 rate of interest 6'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'rate', aliases: ['rate of interest'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ reason: 'conflict', field: 'rate' })]),
		)
	})
	it('tracks the longest prefix owner past an intervening shorter anchor', () => {
		const text = 'training session hours 30. hours 40'
		const result = compileEntities(
			scanNumbers(text),
			[
				{ entity: 'training session hours', aliases: [], field: 'training' },
				{ entity: 'session', aliases: [], field: 'session' },
				{ entity: 'hours', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['training session hours', 30],
			['hours', 40],
		])
	})
	it('retains correction when a candidate is changed without being suspect', () => {
		const text = 'wait. hours 30. changed hours 40'
		const numbers = scanNumbers(text)
		expect(numbers[1]?.changed).toBe(true)
		expect(numbers[1]?.suspect).not.toBe(true)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items[1]).toMatchObject({ reason: 'correction', field: 'hours' })
	})
	it('refuses tied numbers across repeated hours', () => {
		const text = '97 hours 38 hours 16 hours'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual([
			'conflict',
			'conflict',
			'conflict',
		])
	})
	it('refuses a tied request and training quantity', () => {
		const text = 'reserve lab for 97 hours 38 hours of training done'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('includes an earlier tie in the field conflict', () => {
		const text = '20 hours 30. 40 hours'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual([
			'conflict',
			'conflict',
			'conflict',
		])
	})
	it('groups different mappings by their target field', () => {
		const text = 'reserve lab hours 97. duration 16'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'duration', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('keeps one value across mappings on a field', () => {
		const text = 'reserve lab hours 40. duration 40'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[
				{ entity: 'hours', aliases: [], field: 'hours' },
				{ entity: 'duration', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entry) => entry.value)).toEqual([40, 40])
	})
	it('prunes overlapping aliases before conflict probes', () => {
		const text = 'reserve lab term 30 interest rate is 5'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[
				{ entity: 'term', aliases: [], field: 'term' },
				{ entity: 'rate', aliases: ['interest rate'], field: 'rate' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entry) => [entry.name, entry.value])).toEqual([
			['term', 30],
			['rate', 5],
		])
	})
	it('retains the later overlapping rate in baseline input', () => {
		const text = '5 interest rate is 6'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'rate', aliases: ['interest rate'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entry) => entry.value)).toEqual([6])
	})
	it('lets a longer declared phrase own its hours word', () => {
		const text = 'reserve lab training hours 30. hours 40'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[
				{ entity: 'training hours', aliases: [], field: 'training' },
				{ entity: 'hours', aliases: [], field: 'hours' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entry) => [entry.name, entry.value])).toEqual([
			['training hours', 30],
			['hours', 40],
		])
	})
	it('lets a declared down payment own its payment word', () => {
		const text = 'reserve lab down payment 20000, monthly payment 1500'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[
				{ entity: 'down payment', aliases: [], field: 'down' },
				{ entity: 'payment', aliases: [], field: 'payment' },
			],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entry) => [entry.name, entry.value])).toEqual([
			['down payment', 20000],
			['payment', 1500],
		])
	})
	it('counts a range beside overlapping aliases once', () => {
		const text = 'interest rate 12 to 18'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'rate', aliases: ['interest rate'], field: 'rate' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items[0]).toMatchObject({ reason: 'unreadable', unreadable: 'range' })
	})
	it('counts one unreadable number reached from two spans once', () => {
		const text = 'hours twelve fifty hours'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items[0]).toMatchObject({ reason: 'unreadable', unreadable: 'spoken' })
	})
	it('counts case equivalent alias spans once', () => {
		const text = 'hours 12 to 18'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: ['Hours'], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items[0]).toMatchObject({ reason: 'unreadable', unreadable: 'range' })
	})
	it('refuses different unreadable numeric occurrences', () => {
		const text = 'hours twelve fifty. hours thirteen fifty'
		const numbers = scanNumbers(text)
		expect(numbers.map((number) => number.value)).toEqual([undefined, undefined])
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('keeps foreign numbers in conflict candidates', () => {
		const text = 'reserve lab, stop every 3 hours, for 97 hours'
		const numbers = scanNumbers(text)
		expect(numbers[0]?.foreign).toBeDefined()
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('asks when the same word states its own revision', () => {
		const text = 'hours 30. now hours 40'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('retains correction on changed candidates', () => {
		const text = 'hours 30. wait changed hours 40'
		const numbers = scanNumbers(text)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(numbers[1]?.changed).toBe(true)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items[1]?.reason).toBe('correction')
	})
	it('exempts lone array mappings even without a selected claim', () => {
		const text = '30 hours. 40 hours. Discuss hours'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			objectShape({ hours: arrayShape(numberShape()) }),
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual([
			'unanchored',
			'unanchored',
		])
	})
	it('refuses conflicts on a non-lone array field', () => {
		const text = 'values 10. values 20. other 5'
		const result = compileEntities(
			scanNumbers(text),
			['values', 'other'].map((entity) => ({ entity, aliases: [], field: entity })),
			text,
			objectShape({ values: arrayShape(numberShape()), other: numberShape() }),
		)
		expect(result.entities.map((entry) => [entry.name, entry.value])).toEqual([['other', 5]])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('binds the stated number when a sentence-end period follows and the other sentence negates', () => {
		const text = "I don't need 30 hours. I need 40 hours."
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => entity.value)).toEqual([40])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['unanchored'])
	})
	it('records conflicts even when terminal punctuation leaves no selected anchor', () => {
		const text = '30 hours. 40 hours.'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('keeps repeated digits as one value', () => {
		const text = '40 hours. 40 hours'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => entity.value)).toEqual([40])
	})
	it('compares spoken and digit candidates by value', () => {
		const text = 'forty hours. 40 hours'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => entity.value)).toEqual([40])
	})
	it('refuses different values across an alias and its entity', () => {
		const text = '30 duration. 40 hours'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: ['duration'], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => [entry.reason, entry.field])).toEqual([
			['conflict', 'hours'],
			['conflict', 'hours'],
		])
	})
	it('keeps overlapping rate anchors on one value', () => {
		const text = 'interest rate 5'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'charge', aliases: ['rate', 'interest rate'], field: 'charge' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => entity.value)).toEqual([5])
	})
	it("keeps another field's own claim on a refused candidate", () => {
		const text = 'training 30 hours. 40 hours'
		const result = compileEntities(
			scanNumbers(text),
			['training', 'hours'].map((entity) => ({ entity, aliases: [], field: entity })),
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([['training', 30]])
		expect(result.refusals?.items.map((entry) => [entry.text, entry.reason, entry.field])).toEqual([
			['"40"', 'conflict', 'hours'],
		])
	})
	it('keeps a withheld anchor in rivalry with other fields', () => {
		const text = '30 hours. training 40 hours'
		const result = compileEntities(
			scanNumbers(text),
			['training', 'hours'].map((entity) => ({ entity, aliases: [], field: entity })),
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
	})
	it('ignores a negated occurrence in its own clause', () => {
		const text = "I don't need 30 hours. I need 40 hours"
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities.map((entity) => entity.value)).toEqual([40])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['unanchored'])
	})
	it('refuses to rescue an earlier value when the last anchor has none', () => {
		const text = '40 hours. Discuss hours'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['unanchored'])
	})
	it('retains first tie reasons when repeated anchors conflict', () => {
		const text = '40 hours. 20 hours 30'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'tie', 'tie'])
	})
	it('keeps lone array collection across distinct anchor values', () => {
		const text = '30 hours. 40 hours'
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			objectShape({ hours: arrayShape(numberShape()) }),
		)
		expect(result.entities.map((entity) => entity.value)).toEqual([[30, 40]])
		expect(result.refusals).toBeUndefined()
	})
	it('refuses an unreadable candidate beside a readable candidate', () => {
		const text = `${'9'.repeat(400)} hours. 40 hours`
		const numbers = scanNumbers(text)
		expect(numbers.map((number) => number.value)).toEqual([undefined, 40])
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => entry.reason)).toEqual(['conflict', 'conflict'])
	})
	it('retains correction for a marked candidate in a conflict', () => {
		const text = 'hours 30. wait hours 40'
		const numbers = scanNumbers(text)
		expect(numbers[1]?.suspect).toBe(true)
		const result = compileEntities(
			numbers,
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(result.refusals?.items.map((entry) => [entry.reason, entry.field])).toEqual([
			['conflict', 'hours'],
			['correction', 'hours'],
		])
	})
	it('refuses conflicting hours in the microscope request', () => {
		const text =
			"Reserve the laboratory microscope for 97 hours. I've completed 38 hours of training on it, a supervisor will be present for 16 hours"
		const result = compileEntities(
			scanNumbers(text),
			[{ entity: 'hours', aliases: [], field: 'hours' }],
			text,
			OPEN_SHAPE,
		)
		expect(result.entities).toEqual([])
		expect(
			result.refusals?.items.map(({ text: raw, reason, field }) => ({ text: raw, reason, field })),
		).toEqual([
			{ text: '"97"', reason: 'conflict', field: 'hours' },
			{ text: '"38"', reason: 'conflict', field: 'hours' },
			{ text: '"16"', reason: 'conflict', field: 'hours' },
		])
	})
	it.each(WHOLE_NUMBER_FORMS)('preserves assignments for %s', (form) => {
		const text = `value ${form}`
		const numbers = scanNumbers(text)
		const mappings = [{ entity: 'value', aliases: [], field: 'value' }]
		expect(compileEntities(numbers, mappings, text, OPEN_SHAPE).entities).toEqual(
			assignEntities(numbers, mappings, text, OPEN_SHAPE),
		)
	})
	it.each(REVIEWER_LOAN_READINGS)('preserves reviewer assignments for $text', ({ text }) => {
		const numbers = scanNumbers(text)
		const mappings = ['amount', 'income', 'years', 'collateral'].map((entity) => ({
			entity,
			aliases: [],
			field: entity,
		}))
		expect(compileEntities(numbers, mappings, text, OPEN_SHAPE).entities).toEqual(
			assignEntities(numbers, mappings, text, OPEN_SHAPE),
		)
	})
	it('caps records at 32 and counts every omitted occurrence', () => {
		const text = Array.from({ length: 40 }, (_, index) => `${index + 1}`).join(', ')
		const numbers = scanNumbers(text)
		const result = compileEntities(numbers, [], text, OPEN_SHAPE)
		expect(NUMBER_REFUSAL_LIMIT).toBe(32)
		expect(result.refusals?.items).toEqual(
			numbers.slice(0, 32).map((number) => ({
				text: preview(number.raw),
				start: number.start,
				end: number.end,
				reason: 'unanchored',
			})),
		)
		expect(result.refusals?.omitted).toBe(8)
	})
	it('reports competing anchors without inventing a unique field', () => {
		const text = 'rate 7 term'
		expect(
			compileEntities(
				scanNumbers(text),
				['rate', 'term'].map((entity) => ({ entity, aliases: [], field: entity })),
				text,
				OPEN_SHAPE,
			).refusals,
		).toEqual({ items: [{ text: '"7"', start: 5, end: 6, reason: 'tie' }], omitted: 0 })
	})
	it('drops a tentative tie record when a nearer anchor claims the occurrence', () => {
		const text = 'amount 1  middle  2 years'
		const mappings = ['amount', 'middle', 'years'].map((entity) => ({
			entity,
			aliases: [],
			field: entity,
		}))
		const result = compileEntities(scanNumbers(text), mappings, text, OPEN_SHAPE)
		expect(result.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['amount', 1],
			['years', 2],
		])
		expect(result.refusals).toBeUndefined()
	})
})

describe('scanAccountNarration', () => {
	const cleanCorpus = buildReadbackCleanCorpus()
	const polarityMutations = buildReadbackPolarityMutations()
	const swapMutations = buildReadbackSwapMutations()
	const labelMutations = buildReadbackLabelMutations()

	it.each(['qualification', 'rating', 'allocation', 'reconciliation'])(
		'passes all 260 clean %s narrator outputs with zero false rejections',
		(domain) => {
			expect(cleanCorpus.length).toBeGreaterThanOrEqual(1000)
			const subset = cleanCorpus.filter((entry) => entry.domain === domain)
			expect(subset).toHaveLength(260)
			const evaluated = subset.map((entry) => {
				const outcome = scanAccountNarration(entry.text, entry.definition, entry.result, {
					...entry.options,
					subject: entry.subject,
				})
				return {
					id: entry.id,
					domain: entry.domain,
					outcome,
					text: entry.text,
					validContract: isReadbackResult(outcome) && readbackResultContract.is(outcome),
				}
			})
			const rejected = evaluated.filter(
				({ outcome, validContract }) =>
					!outcome.passed ||
					outcome.polarity !== 'matched' ||
					outcome.values.missing.length > 0 ||
					outcome.values.swaps.length > 0 ||
					outcome.values.unexpected.length > 0 ||
					outcome.labels.length > 0 ||
					!validContract,
			)
			expect(rejected).toEqual([])
		},
		20_000,
	)

	it('rejects all 360 planted polarity inversions and contradictions with exact polarity and zero false passes', () => {
		expect(polarityMutations).toHaveLength(360)
		const evaluated = polarityMutations.map((entry) => ({
			id: entry.id,
			kind: entry.kind,
			text: entry.text,
			outcome: scanAccountNarration(entry.text, entry.definition, entry.result, {
				...entry.options,
				subject: entry.subject,
			}),
		}))
		const missed = evaluated.filter(
			({ kind, outcome }) => outcome.passed || outcome.polarity !== kind,
		)
		expect(missed).toEqual([])
	})

	it('rejects all 320 planted two-field value swaps naming both swapped fields and mutual peers with zero false passes', () => {
		expect(swapMutations).toHaveLength(320)
		const evaluated = swapMutations.map((entry) => ({
			id: entry.id,
			first: entry.first,
			second: entry.second,
			text: entry.text,
			outcome: scanAccountNarration(entry.text, entry.definition, entry.result, {
				...entry.options,
				subject: entry.subject,
			}),
		}))
		const missed = evaluated.filter(
			({ first, second, outcome }) =>
				outcome.passed ||
				!outcome.values.swaps.some((swap) => swap.field === first && swap.peer === second) ||
				!outcome.values.swaps.some((swap) => swap.field === second && swap.peer === first),
		)
		expect(missed).toEqual([])
	})

	it('rejects all 320 planted dropped field labels with zero false passes and permits opt-out', () => {
		expect(labelMutations).toHaveLength(320)
		const evaluated = labelMutations.map((entry) => ({
			id: entry.id,
			dropped: entry.dropped,
			text: entry.text,
			outcome: scanAccountNarration(entry.text, entry.definition, entry.result, {
				...entry.options,
				subject: entry.subject,
			}),
			optedOut: scanAccountNarration(entry.text, entry.definition, entry.result, {
				...entry.options,
				subject: entry.subject,
				labels: false,
			}),
		}))
		const missed = evaluated.filter(
			({ dropped, outcome, optedOut }) =>
				outcome.passed || !outcome.labels.includes(dropped) || optedOut.labels.length > 0,
		)
		expect(missed).toEqual([])
	})

	it('threads custom formatters through ReadbackOptions when verifying custom-formatted narrations', () => {
		const definition = createLogicalDefinition('format-check', 'Format check', [
			createRule(
				'ok',
				[createAtom('code', 'equals', 'alpha')],
				createAtom('ready', 'equals', true),
			),
		])
		const subject = { code: 'alpha' }
		const result = createLogicalReasoner().reason(subject, definition)
		const formatters = { code: renderInterpretUnit }
		const glossary = { labels: { code: 'Access code' } }
		const narrator = createNarrator({ glossary, formatters })
		const text = renderAccount(narrator.narrate(definition, result))
		const verified = scanAccountNarration(text, definition, result, {
			glossary,
			formatters,
			subject,
		})
		expect(verified.passed).toBe(true)
		expect(verified.values.missing).toEqual([])
		expect(verified.labels).toEqual([])
	})

	it('throws coded InterpretError for TEXT_LIMIT, LEXICON, and GLOSSARY violations', () => {
		const definition = createLogicalDefinition('limit-check', 'Limit check', [
			createRule('ok', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true)),
		])
		const result = createLogicalReasoner().reason({ age: 25 }, definition)
		const overLimit = captureError(() =>
			scanAccountNarration('a'.repeat(INTERPRET_TEXT_LIMIT + 1), definition, result),
		)
		const badLexicon = captureError(() =>
			scanAccountNarration('Limit check holds', definition, result, {
				lexicon: { verdicts: { met: '' } },
			}),
		)
		const badGlossary = captureError(() =>
			scanAccountNarration('Limit check holds', definition, result, {
				glossary: { labels: { age: '' } },
			}),
		)
		expect(isInterpretError(overLimit) && overLimit.code === 'TEXT_LIMIT').toBe(true)
		expect(isInterpretError(badLexicon) && badLexicon.code === 'LEXICON').toBe(true)
		expect(isInterpretError(badGlossary) && badGlossary.code === 'GLOSSARY').toBe(true)
	})

	it('reads each scanAccountNarration option property at most once', () => {
		const definition = createLogicalDefinition('single-read', 'Single read', [
			createRule('ok', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true)),
		])
		const subject = { age: 25 }
		const result = createLogicalReasoner().reason(subject, definition)
		const text = renderAccount(createNarrator({ register: 'plain' }).narrate(definition, result))
		const reads: string[] = []
		const options: Record<string, unknown> = {}
		for (const [key, value] of Object.entries({
			lexicon: {},
			glossary: { labels: { age: 'age' } },
			formatters: {},
			locale: 'en-US',
			register: 'plain',
			variants: { 'fact.compared': ['{{label}} is {{actual}}, which {{comparison}} {{expected}}'] },
			subject,
			labels: true,
		})) {
			Object.defineProperty(options, key, {
				enumerable: true,
				get: () => {
					reads.push(key)
					return value
				},
			})
		}
		const verified = scanAccountNarration(text, definition, result, options)
		expect(verified.passed).toBe(true)
		expect(reads).toEqual([
			'lexicon',
			'glossary',
			'formatters',
			'locale',
			'register',
			'variants',
			'subject',
			'labels',
		])
	})

	it('preserves register variant pools across lexicon overrides and maps throwing getters accurately', () => {
		const definition = createLogicalDefinition('age-gate', 'Age gate', [
			createRule('ok', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true)),
		])
		const subject = { age: 25 }
		const result = createLogicalReasoner().reason(subject, definition)
		const plainText = renderAccount(
			createNarrator({ register: 'plain', lexicon: { missing: 'not supplied' } }).narrate(
				definition,
				result,
			),
		)
		expect(
			scanAccountNarration(plainText, definition, result, {
				register: 'plain',
				lexicon: { missing: 'not supplied' },
			}).passed,
		).toBe(true)

		for (const [key, code] of [
			['subject', 'OPTIONS'],
			['labels', 'OPTIONS'],
			['glossary', 'GLOSSARY'],
			['formatters', 'GLOSSARY'],
			['lexicon', 'LEXICON'],
		] as const) {
			const bag: Record<string, unknown> = {}
			Object.defineProperty(bag, key, {
				enumerable: true,
				get: () => {
					throw new Error('boom')
				},
			})
			const err = captureError(() => scanAccountNarration(plainText, definition, result, bag))
			expect(isInterpretError(err) && err.code).toBe(code)
		}

		const badFmt = captureError(() =>
			Reflect.apply(scanAccountNarration, undefined, [
				plainText,
				definition,
				result,
				{ formatters: 42 },
			]),
		)
		expect(isInterpretError(badFmt) && badFmt.code).toBe('GLOSSARY')
	})

	it.each(NARRATOR_REGISTERS)(
		'passes all 1,040 clean corpus accounts generated under the %s register with zero false rejections',
		(register) => {
			expect(cleanCorpus).toHaveLength(1040)
			const rejected = cleanCorpus.flatMap<string>((entry) => {
				const options = { ...entry.options, register }
				const narrator = createNarrator(options)
				const detail =
					entry.text.includes('\nRules of ') || entry.text.includes('\nTotal: ')
						? 'full'
						: 'reasons'
				const text = renderAccount(narrator.narrate(entry.definition, entry.result), { detail })
				if (register === 'standard') {
					const defaultText = renderAccount(
						createNarrator(entry.options).narrate(entry.definition, entry.result),
						{ detail },
					)
					if (text !== defaultText) return [`${entry.id}:standard-drift`]
				}
				const outcome = scanAccountNarration(text, entry.definition, entry.result, {
					...options,
					subject: entry.subject,
				})
				const validContract = isReadbackResult(outcome) && readbackResultContract.is(outcome)
				return !outcome.passed ||
					outcome.polarity !== 'matched' ||
					outcome.values.missing.length > 0 ||
					outcome.values.swaps.length > 0 ||
					outcome.values.unexpected.length > 0 ||
					outcome.labels.length > 0 ||
					!validContract
					? [`${entry.id}:${register}:${outcome.polarity}`]
					: []
			})
			expect(rejected).toEqual([])
		},
		20_000,
	)

	it('resolves Unicode anchors, anchor-protected and, post-anchor ish hedges, and bounds 65KB gap latency', () => {
		const unicodeText = 'café 5, naïve 10'
		const unicode = compileEntities(
			scanNumbers(unicodeText),
			[
				{ entity: 'café', aliases: [], field: 'cafe' },
				{ entity: 'naïve', aliases: [], field: 'naive' },
			],
			unicodeText,
			OPEN_SHAPE,
		)
		expect(unicode.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['café', 5],
			['naïve', 10],
		])

		const andText = 'research and development 50000'
		const andCompiled = compileEntities(
			scanNumbers(andText),
			[{ entity: 'research and development', aliases: [], field: 'budget' }],
			andText,
			OPEN_SHAPE,
		)
		expect(andCompiled.entities.map((entity) => entity.value)).toEqual([50000])

		const hedged = compileEntities(
			scanNumbers('amount 50000ish'),
			[{ entity: 'amount', aliases: [], field: 'amount' }],
			'amount 50000ish',
			OPEN_SHAPE,
		)
		expect(hedged.entities).toEqual([])
		expect(hedged.refusals?.items[0]).toMatchObject({
			reason: 'after',
			word: '"ish"',
			field: 'amount',
		})

		const longText = `loan: amount ${'='.repeat(60000)} 1 1 1 1`
		const started = performance.now()
		const longCompiled = compileEntities(
			scanNumbers(longText),
			[{ entity: 'amount', aliases: [], field: 'amount' }],
			longText,
			OPEN_SHAPE,
		)
		const elapsed = performance.now() - started
		expect(elapsed).toBeLessThan(250)
		expect(longCompiled.entities).toEqual([])

		const hedgedUnit = compileEntities(
			scanNumbers('amount 50000ish dollars'),
			[{ entity: 'amount', aliases: [], field: 'amount' }],
			'amount 50000ish dollars',
			OPEN_SHAPE,
		)
		expect(hedgedUnit.entities).toEqual([])
		expect(hedgedUnit.refusals?.items[0]).toMatchObject({
			reason: 'after',
			word: '"ish"',
			field: 'amount',
		})

		const hedgedUpper = compileEntities(
			scanNumbers('amount 50000ISH'),
			[{ entity: 'amount', aliases: [], field: 'amount' }],
			'amount 50000ISH',
			OPEN_SHAPE,
		)
		expect(hedgedUpper.refusals?.items[0]).toMatchObject({
			reason: 'after',
			word: '"ISH"',
			field: 'amount',
		})

		const backwardBold = compileEntities(
			scanNumbers('**50000** amount'),
			[{ entity: 'amount', aliases: [], field: 'amount' }],
			'**50000** amount',
			OPEN_SHAPE,
		)
		expect(backwardBold.entities.map((entity) => entity.value)).toEqual([50000])

		const commaAnchor = compileEntities(
			scanNumbers('profit, and loss 50000'),
			[{ entity: 'profit and loss', aliases: [], field: 'pnl' }],
			'profit, and loss 50000',
			OPEN_SHAPE,
		)
		expect(commaAnchor.entities).toEqual([])

		const spacedLink = `amount 50000 and${' '.repeat(100)}the${' '.repeat(100)}years 3`
		const spacedCompiled = compileEntities(
			scanNumbers(spacedLink),
			[
				{ entity: 'amount', aliases: [], field: 'amount' },
				{ entity: 'years', aliases: [], field: 'years' },
			],
			spacedLink,
			OPEN_SHAPE,
		)
		expect(spacedCompiled.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['amount', 50000],
			['years', 3],
		])
	})
})

describe('compileEntities — Wave 3C units, Law G, bounds, repairs, and discrete values', () => {
	it('resolves linear conversions, compound sums, non-descending parts, count parts, and trailing anchors', () => {
		const durationMap = [
			{
				entity: 'duration',
				aliases: [],
				field: 'duration',
				measure: { dimension: 'duration' as const, unit: 'hour' },
			},
			{
				entity: 'minutes',
				aliases: [],
				field: 'minutes',
				measure: { dimension: 'duration' as const, unit: 'minute' },
			},
		]
		const compound = compileEntities(
			scanNumbers('duration 5 hours and 30 minutes'),
			durationMap.slice(0, 1),
			'duration 5 hours and 30 minutes',
			objectShape({ duration: numberShape() }),
		)
		expect(compound.entities).toEqual([
			{
				name: 'duration',
				value: 5.5,
				provenance: { category: 'extracted', detail: 'keyword' },
				confidence: 1,
				span: { start: 9, end: 31 },
			},
		])

		const separateFields = compileEntities(
			scanNumbers('duration 5 hours and minutes 30 minutes'),
			durationMap,
			'duration 5 hours and minutes 30 minutes',
			objectShape({ duration: numberShape(), minutes: numberShape() }),
		)
		expect(separateFields.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['duration', 5],
			['minutes', 30],
		])

		const nonDescending = compileEntities(
			scanNumbers('duration 5 hours and 7 hours'),
			durationMap.slice(0, 1),
			'duration 5 hours and 7 hours',
			objectShape({ duration: numberShape() }),
		)
		expect(nonDescending.entities).toEqual([])
		expect(nonDescending.refusals?.items[0]?.reason).toBe('part')

		const countMap = [
			{
				entity: 'people',
				aliases: ['adults', 'guests'],
				field: 'people',
				measure: {
					dimension: 'count' as const,
					unit: 'each',
					parts: ['adult', 'adults', 'child', 'children', 'kid', 'kids'],
				},
			},
		]
		const joinedPart = compileEntities(
			scanNumbers('two adults and two children'),
			countMap,
			'two adults and two children',
			objectShape({ people: numberShape() }),
		)
		expect(joinedPart.entities).toEqual([])
		expect(joinedPart.refusals?.items[0]?.reason).toBe('part')

		const standaloneAlias = compileEntities(
			scanNumbers('two adults'),
			countMap,
			'two adults',
			objectShape({ people: numberShape() }),
		)
		expect(standaloneAlias.entities.map((entity) => entity.value)).toEqual([2])

		const nonPartJoin = compileEntities(
			scanNumbers('Three people and two beds'),
			countMap,
			'Three people and two beds',
			objectShape({ people: numberShape() }),
		)
		expect(nonPartJoin.entities.map((entity) => entity.value)).toEqual([3])

		const arrayCollected = compileEntities(
			scanNumbers('values 10 and values 20'),
			[{ entity: 'values', aliases: [], field: 'values' }],
			'values 10 and values 20',
			objectShape({ values: arrayShape(numberShape()) }),
		)
		expect(arrayCollected.entities[0]?.span).toBeUndefined()
	})

	it('enforces D22 past-plan repairs, contrast cues, hesitant refusals, D24 absorption, D25 bounds, and dimension vetoes', () => {
		const panelMap = [
			{
				entity: 'panels',
				aliases: ['panel'],
				field: 'panels',
				measure: { dimension: 'count' as const, unit: 'each' },
			},
		]
		const d22 = compileEntities(
			scanNumbers('17 panels, though we first planned 31 panels'),
			panelMap,
			'17 panels, though we first planned 31 panels',
			objectShape({ panels: numberShape() }),
		)
		expect(d22.entities.map((entity) => entity.value)).toEqual([17])
		expect(d22.refusals?.items).toMatchObject([{ text: '"31"', reason: 'correction' }])

		const watts = compileEntities(
			scanNumbers('116 panels, and each panel is 440 watts'),
			panelMap,
			'116 panels, and each panel is 440 watts',
			objectShape({ panels: numberShape() }),
		)
		expect(watts.entities.map((entity) => entity.value)).toEqual([116])
		expect(watts.refusals?.items).toMatchObject([
			{ text: '"440"', reason: 'dimension', field: 'panels' },
		])

		const boundAmount = compileEntities(
			scanNumbers('amount 50000, and up'),
			[
				{
					entity: 'amount',
					aliases: [],
					field: 'amount',
					measure: { dimension: 'currency' as const, unit: 'usd' },
				},
			],
			'amount 50000, and up',
			objectShape({ amount: quantityBoundShape }),
		)
		expect(boundAmount.entities[0]?.value).toEqual({ relation: 'from', minimum: 50000 })

		const scalarMeasuredAmount = compileEntities(
			scanNumbers('amount 50000, and up'),
			[
				{
					entity: 'amount',
					aliases: [],
					field: 'amount',
					measure: { dimension: 'currency' as const, unit: 'usd' },
				},
			],
			'amount 50000, and up',
			objectShape({ amount: numberShape() }),
		)
		expect(scalarMeasuredAmount.entities).toEqual([])
		expect(scalarMeasuredAmount.refusals?.items[0]?.reason).toBe('after')

		const precisionRefused = compileEntities(
			scanNumbers('temp 100 °F'),
			[
				{
					entity: 'temp',
					aliases: [],
					field: 'temp',
					measure: { dimension: 'temperature' as const, unit: 'celsius' },
				},
			],
			'temp 100 °F',
			objectShape({ temp: numberShape() }),
		)
		expect(precisionRefused.refusals?.items[0]).toMatchObject({
			reason: 'unreadable',
			unreadable: 'precision',
			field: 'temp',
		})

		const lab = compileEntities(
			scanNumbers('3.5 hours of training'),
			[
				{
					entity: 'hours',
					aliases: ['hour'],
					field: 'hours',
					measure: { dimension: 'duration' as const, unit: 'hour' },
				},
				{
					entity: 'training',
					aliases: [],
					field: 'training',
					measure: { dimension: 'duration' as const, unit: 'hour' },
				},
			],
			'3.5 hours of training',
			objectShape({
				hours: optionalShape(numberShape()),
				training: optionalShape(numberShape()),
			}),
		)
		expect(lab.entities.map((entity) => [entity.name, entity.value])).toEqual([['training', 3.5]])
	})

	it('extracts discrete boolean and enum values with interrogative, negation, longest-match, and conflict checks', () => {
		const mappings = [
			{
				entity: 'clearance',
				aliases: ['clearance'],
				field: 'clearance',
				values: [
					{ value: true, aliases: ['yes', 'granted', 'expressly granted'] },
					{ value: false, aliases: ['no', 'denied'] },
				],
			},
			{
				entity: 'tier',
				aliases: ['tier'],
				field: 'tier',
				values: [
					{ value: 'gold', aliases: ['gold', 'gold plus'] },
					{ value: 'silver', aliases: ['silver'] },
				],
			},
		]
		const shape = objectShape({
			clearance: optionalShape(booleanShape()),
			tier: optionalShape(stringShape()),
		})
		const ok = compileEntities(
			[],
			mappings,
			'clearance expressly granted and tier gold plus',
			shape,
		)
		expect(ok.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['clearance', true],
			['tier', 'gold'],
		])

		const negatedBool = compileEntities([], mappings, 'clearance not granted', shape)
		expect(negatedBool.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['clearance', false],
		])

		const negatedEnum = compileEntities([], mappings, 'tier is not gold', shape)
		expect(negatedEnum.entities).toEqual([])

		const questionOnly = compileEntities([], mappings, 'is clearance granted?', shape)
		expect(questionOnly.entities).toEqual([])

		const questionAnswered = compileEntities(
			[],
			mappings,
			'is clearance granted: clearance granted',
			shape,
		)
		expect(questionAnswered.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['clearance', true],
		])

		const conflicted = compileEntities([], mappings, 'tier gold and tier silver', shape)
		expect(conflicted.entities).toEqual([])
	})

	it('enforces falsification edge guards across unit tails, bounds, D22 contrasts, Law G parts, compound hedges, mixed recipes, prototype units, and discrete values', () => {
		const lenMap = [
			{
				entity: 'length',
				aliases: [],
				field: 'length',
				measure: { dimension: 'length' as const, unit: 'meter' },
			},
		]
		const hourMap = [
			{
				entity: 'hours',
				aliases: [],
				field: 'hours',
				measure: { dimension: 'duration' as const, unit: 'hour' },
			},
		]
		const lenShape = objectShape({ length: numberShape() })
		const lenBoundShape = objectShape({ length: quantityBoundShape })
		const hourShape = objectShape({ hours: numberShape() })

		for (const [text, ruleMap, ruleShape, expectedReason] of [
			['length 5 meters per second', lenMap, lenShape, 'after'],
			['hours 40 hours a week', hourMap, hourShape, 'after'],
			['length 5 meters bananas', lenMap, lenShape, 'after'],
			['length 5 meters is wrong', lenMap, lenShape, 'after'],
			['length between 10 and 20 watts', lenMap, lenBoundShape, 'dimension'],
			['length between 10 and $20', lenMap, lenBoundShape, 'dimension'],
			['length between 10 and 20%', lenMap, lenBoundShape, 'dimension'],
			['length at least 10 bananas', lenMap, lenBoundShape, 'after'],
			['wait, length at least 10', lenMap, lenBoundShape, 'correction'],
			['hours 5 hours and 30 minutes or more', hourMap, hourShape, 'part'],
			['hours 5 hours and 30ish minutes', hourMap, hourShape, 'part'],
			['hours 5 hours and about 30 minutes', hourMap, hourShape, 'part'],
			['hours 5 hours and 30 minutes bananas', hourMap, hourShape, 'after'],
		] as const) {
			const res = compileEntities(scanNumbers(text), ruleMap, text, ruleShape)
			expect({
				text,
				entities: res.entities,
				reason: res.refusals?.items[0]?.reason,
			}).toMatchObject({
				text,
				entities: [],
				reason: expectedReason,
			})
		}

		const panelMap = [
			{
				entity: 'panels',
				aliases: ['panel'],
				field: 'panels',
				measure: { dimension: 'count' as const, unit: 'each' },
			},
		]
		const multiSent = 'Age is 25. 17 panels instead of 31 panels.'
		expect(
			compileEntities(
				scanNumbers(multiSent),
				panelMap,
				multiSent,
				objectShape({ panels: numberShape() }),
			).entities[0]?.value,
		).toBe(17)
		const leadInstead = 'instead of 31 panels, 17 panels'
		expect(
			compileEntities(
				scanNumbers(leadInstead),
				panelMap,
				leadInstead,
				objectShape({ panels: numberShape() }),
			).entities[0]?.value,
		).toBe(17)

		const mixedMappings = [...panelMap, { entity: 'score', aliases: [], field: 'score' }]
		const mixedShape = objectShape({
			panels: optionalShape(numberShape()),
			score: optionalShape(numberShape()),
		})
		const mixedText = 'originally score 500'
		expect(
			compileEntities(scanNumbers(mixedText), mixedMappings, mixedText, mixedShape).entities,
		).toMatchObject([{ name: 'score', value: 500 }])

		const peopleMappings = [
			{
				entity: 'people',
				aliases: ['adults'],
				field: 'people',
				measure: {
					dimension: 'count' as const,
					unit: 'each',
					parts: ['adults', 'children', 'child'],
				},
			},
		]
		const peopleShape = objectShape({ people: numberShape() })
		expect(
			compileEntities(
				scanNumbers('2 children and 2 adults'),
				peopleMappings,
				'2 children and 2 adults',
				peopleShape,
			).refusals?.items[0]?.reason,
		).toBe('part')
		expect(
			compileEntities(
				scanNumbers('2 people and 2 adults'),
				peopleMappings,
				'2 people and 2 adults',
				peopleShape,
			).refusals?.items[0]?.reason,
		).toBe('part')
		expect(
			compileEntities(
				scanNumbers('Two rooms and two people'),
				peopleMappings,
				'Two rooms and two people',
				peopleShape,
			).entities[0]?.value,
		).toBe(2)

		expect(
			compileEntities(
				scanNumbers('count 5'),
				[
					{
						entity: 'count',
						aliases: [],
						field: 'count',
						measure: { dimension: 'count', unit: 'toString' },
					},
				],
				'count 5',
				objectShape({ count: numberShape() }),
			).entities,
		).toHaveLength(1)

		const valNumericMap = [
			{ entity: 'amount', aliases: [], field: 'amount' },
			{
				entity: 'tier',
				aliases: ['tier'],
				field: 'tier',
				values: [
					{ value: 'gold', aliases: ['gold'] },
					{ value: 'silver', aliases: ['silver'] },
				],
			},
			{
				entity: 'plan',
				aliases: ['plan'],
				field: 'plan',
				values: [
					{ value: 1, aliases: ['one'] },
					{ value: 99, aliases: ['two'] },
				],
			},
		]
		const valNumericShape = objectShape({
			amount: optionalShape(numberShape()),
			tier: optionalShape(stringShape()),
			plan: optionalShape(numberShape()),
		})
		const amountGold = compileEntities(
			scanNumbers('amount 500 tier gold'),
			valNumericMap,
			'amount 500 tier gold',
			valNumericShape,
		)
		expect(amountGold.entities.map((e) => [e.name, e.value])).toEqual([
			['tier', 'gold'],
			['amount', 500],
		])
		expect(
			compileEntities(scanNumbers('tier 500'), valNumericMap, 'tier 500', valNumericShape).entities,
		).toEqual([])
		expect(
			compileEntities(scanNumbers('gold tier 500'), valNumericMap, 'gold tier 500', valNumericShape)
				.entities,
		).toMatchObject([{ name: 'tier', value: 'gold' }])
		expect(
			compileEntities(scanNumbers('plan two'), valNumericMap, 'plan two', valNumericShape).entities,
		).toMatchObject([{ name: 'plan', value: 99 }])

		const twoBools = [
			{
				entity: 'insured',
				aliases: ['insured'],
				field: 'insured',
				values: [
					{ value: true, aliases: ['yes'] },
					{ value: false, aliases: ['no'] },
				],
			},
			{
				entity: 'married',
				aliases: ['married'],
				field: 'married',
				values: [
					{ value: true, aliases: ['yes'] },
					{ value: false, aliases: ['no'] },
				],
			},
		]
		const twoBoolShape = objectShape({
			insured: optionalShape(booleanShape()),
			married: optionalShape(booleanShape()),
		})
		for (const sample of ['insured yes, married no', 'insured yes and married no']) {
			expect(
				compileEntities([], twoBools, sample, twoBoolShape).entities.map((e) => [e.name, e.value]),
			).toEqual([
				['insured', true],
				['married', false],
			])
		}
		expect(compileEntities([], twoBools, 'Note: is insured yes?', twoBoolShape).entities).toEqual(
			[],
		)
		expect(compileEntities([], twoBools, 'yes', twoBoolShape).entities).toEqual([])
	})
})

describe('matchesCleanSubject', () => {
	const definition = createLogicalDefinition('loan', 'Loan', [
		createRule(
			'ok',
			[createAtom('age', 'from', 18), createAtom('amount', 'to', 100000)],
			createAtom('ok', 'equals', true),
		),
	])
	const loanRecipe = {
		id: 'loan',
		name: 'Loan',
		domain: 'loans',
		intents: ['check'],
		mappings: [
			{ entity: 'age', aliases: ['applicant age'], field: 'age' },
			{ entity: 'amount', aliases: ['loan amount'], field: 'amount' },
			{
				entity: 'tier',
				aliases: ['plan tier'],
				field: 'tier',
				values: [
					{ value: 'gold', aliases: ['gold'] },
					{ value: 'silver', aliases: ['silver'] },
				],
			},
			{
				entity: 'clearance',
				aliases: [],
				field: 'clearance',
				values: [
					{ value: true, aliases: ['yes', 'granted'] },
					{ value: false, aliases: ['no', 'denied'] },
				],
			},
		],
		computations: [],
		definition,
		shape: objectShape({
			age: numberShape(),
			amount: numberShape(),
			tier: optionalShape(stringShape(), { default: 'silver' }),
			clearance: optionalShape(booleanShape(), { default: false }),
		}),
	}

	it('accepts clean key:value, key=value, comma-thousands, multiline, semicolon, discrete values, and optional defaults', () => {
		expect(matchesCleanSubject('age: 25, amount: $50,000', loanRecipe)).toBe(true)
		expect(matchesCleanSubject('age = 25; amount = $50,000', loanRecipe)).toBe(true)
		expect(
			matchesCleanSubject(
				'applicant age: 25\nloan amount: $50,000\ntier: gold\nclearance: granted',
				loanRecipe,
			),
		).toBe(true)
		expect(
			matchesCleanSubject(
				'age: 25; amount: $50,000; plan tier = silver; clearance = yes',
				loanRecipe,
			),
		).toBe(true)
	})

	it('rejects prose, hedged/negated/range/unreadable numbers, punctuation, missing required fields, unknown keys, duplicate bindings, repairs, over-limit text, and malformed recipes', () => {
		expect(matchesCleanSubject('', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('   ', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('My age is 25 and amount is 50000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: about 25, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: not 25, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 20 to 30, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: twelve fifty, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25, amount: €50000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25?, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25!, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25. Next, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25, amount: $50,000, unknown: 10', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25, age: 30, amount: $50,000', loanRecipe)).toBe(false)
		expect(matchesCleanSubject('age: 25, applicant age: 30, amount: $50,000', loanRecipe)).toBe(
			false,
		)
		expect(
			matchesCleanSubject('shared: 25, amount: 50000', {
				...loanRecipe,
				mappings: [
					{ entity: 'age', aliases: ['shared'], field: 'age' },
					{ entity: 'amount', aliases: ['shared'], field: 'amount' },
				],
			}),
		).toBe(false)
		expect(
			matchesCleanSubject('age: 25', {
				...loanRecipe,
				mappings: [{ entity: 'age', aliases: [], field: 'age' }],
				shape: objectShape({ age: stringShape() }),
			}),
		).toBe(false)
		expect(matchesCleanSubject(`age: ${'1'.repeat(INTERPRET_TEXT_LIMIT)}`, loanRecipe)).toBe(false)
		expect(invokeUnchecked(null, matchesCleanSubject, ['age: 25', { id: 'bad' }])).toBe(false)
		expect(invokeUnchecked(null, matchesCleanSubject, [42, loanRecipe])).toBe(false)
		expect(
			matchesCleanSubject('age: 25', {
				...loanRecipe,
				mappings: [{ entity: 'age', aliases: [], field: 'age' }],
				shape: objectShape({ age: numberShape(), bad: numberShape() }),
			}),
		).toBe(false)
	})
})

describe('compileEntities — Wave 4 model-prose markdown, unmeasured revisions, and reference scoping', () => {
	it('extracts entities across markdown bullets and emphasis wrappers while isolating bullet negation', () => {
		const mappings = [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'income', aliases: [], field: 'income' },
		]
		const shape = objectShape({ age: numberShape(), income: numberShape() })
		const bulleted = '\n- **Age**: 35\n- __Income__: $85,000\n'
		const held = compileEntities(scanNumbers(bulleted), mappings, bulleted, shape)
		expect(held.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 35],
			['income', 85_000],
		])

		const emphasized = 'Applicant *age* is 35 and `income` is `$85,000`.'
		const empHeld = compileEntities(scanNumbers(emphasized), mappings, emphasized, shape)
		expect(empHeld.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 35],
			['income', 85_000],
		])

		const isolatedBullet = '- Not applicable\n- **Age**: 35\n- **Income**: $85,000'
		const isolatedHeld = compileEntities(
			scanNumbers(isolatedBullet),
			mappings,
			isolatedBullet,
			shape,
		)
		expect(isolatedHeld.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 35],
			['income', 85_000],
		])

		const negatedAge = 'Applicant age is not 35.'
		const negatedHeld = compileEntities(scanNumbers(negatedAge), mappings, negatedAge, shape)
		expect(negatedHeld.entities).toEqual([])
	})

	it('resolves explicit unmeasured discourse revisions in favor of the revised value while preserving neutral conflicts', () => {
		const mappings = [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'income', aliases: [], field: 'income' },
			{ entity: 'accidents', aliases: [], field: 'accidents' },
		]
		const shape = objectShape({
			age: numberShape(),
			income: numberShape(),
			accidents: optionalShape(numberShape(), { default: 0 }),
		})
		const revisedText =
			'Age: 35. Initially estimated income: $60,000; revised final income: $85,000.'
		const revised = compileEntities(scanNumbers(revisedText), mappings, revisedText, shape)
		expect(revised.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 35],
			['income', 85_000],
		])

		const duplicateText = 'Score: 500. Score: 600.'
		const scoreMap = [{ entity: 'score', aliases: [], field: 'score' }]
		const duplicate = compileEntities(
			scanNumbers(duplicateText),
			scoreMap,
			duplicateText,
			objectShape({ score: numberShape() }),
		)
		expect(duplicate.entities.filter((entity) => entity.name === 'score')).toEqual([])
	})

	it('skips undeclared reference numbers such as Section 2 and Step 1 while keeping declared reference fields', () => {
		const text = 'Per Section 2, Step 1, Chapter 3. Applicant age is 35.'
		const held = compileEntities(
			scanNumbers(text),
			[{ entity: 'age', aliases: [], field: 'age' }],
			text,
			objectShape({ age: numberShape() }),
		)
		expect(held.entities.map((entity) => [entity.name, entity.value])).toEqual([['age', 35]])
		expect(held.refusals).toBeUndefined()

		const stepText = 'Step 4, age 35.'
		const stepHeld = compileEntities(
			scanNumbers(stepText),
			[
				{ entity: 'step', aliases: [], field: 'step' },
				{ entity: 'age', aliases: [], field: 'age' },
			],
			stepText,
			objectShape({ step: numberShape(), age: numberShape() }),
		)
		expect(stepHeld.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['step', 4],
			['age', 35],
		])
	})

	it('extracts markdown emphasized colon labels and preserves items preceding negated bullets', () => {
		const mappings = [
			{ entity: 'age', aliases: [], field: 'age' },
			{ entity: 'score', aliases: [], field: 'score' },
			{ entity: 'limit', aliases: [], field: 'limit' },
		]
		const shape = objectShape({
			age: numberShape(),
			score: numberShape(),
			limit: numberShape(),
		})

		const colonWrapped = '- **Age:** 35\n- **Score:** 100'
		const colonHeld = compileEntities(scanNumbers(colonWrapped), mappings, colonWrapped, shape)
		expect(colonHeld.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 35],
			['score', 100],
		])

		const bulletNegated = '- age: 25\n- not score: 10\n- limit: 50'
		const bulletHeld = compileEntities(scanNumbers(bulletNegated), mappings, bulletNegated, shape)
		expect(bulletHeld.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 25],
			['limit', 50],
		])
		expect(bulletHeld.refusals?.items).toEqual([
			expect.objectContaining({ reason: 'negation', field: 'score', text: '"10"' }),
		])

		const inlineNegated = '- age: 25 - not score: 10 - limit: 50'
		const inlineHeld = compileEntities(scanNumbers(inlineNegated), mappings, inlineNegated, shape)
		expect(inlineHeld.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 25],
			['limit', 50],
		])

		const wrappedNegated = '- age: 25\n- **not score:** 10\n- limit: 50'
		const wrappedHeld = compileEntities(
			scanNumbers(wrappedNegated),
			mappings,
			wrappedNegated,
			shape,
		)
		expect(wrappedHeld.entities.map((entity) => [entity.name, entity.value])).toEqual([
			['age', 25],
			['limit', 50],
		])
	})
})

describe('matchesCleanSubject and the recipe numbers option', () => {
	const drift = buildInterpretRecipe({
		id: 'drift',
		mappings: [{ entity: 'drift', aliases: [], field: 'drift' }],
		shape: objectShape({ drift: numberShape() }),
		definition: createLogicalDefinition('drift', 'Drift', []),
	})

	it('scans with the recipe numbers, and admits a signed literal only when the recipe says so', () => {
		expect(matchesCleanSubject('drift: -0.8', drift)).toBe(false)
		expect(matchesCleanSubject('drift: -0.8', { ...drift, numbers: { signed: true } })).toBe(true)
		expect(matchesCleanSubject('drift: 0.8', drift)).toBe(true)
	})
})

describe('scanInlineDeclarations (D3)', () => {
	it('extracts inline and rotated declarations with exact raw UTF-16 spans and excludes ranges', () => {
		const text =
			'5) Gross weight: 120 kg; Target = -4.5\n' +
			'42 kg -- Tare weight.\n' +
			'The window spans 8 hours to 33 hours.\n' +
			'Peak load stands at 95'
		const decls = scanInlineDeclarations(text, { units: ['kg', 'hour'], signed: true })
		expect(
			decls.map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				slice: text.slice(item.span.start, item.span.end),
				keySlice: text.slice(item.key.start, item.key.end),
				readSlice: text.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'inline',
				label: 'gross weight',
				value: 120,
				unit: 'kg',
				slice: 'Gross weight: 120',
				keySlice: 'Gross weight',
				readSlice: '120',
			},
			{
				form: 'inline',
				label: 'target',
				value: -4.5,
				unit: undefined,
				slice: 'Target = -4.5',
				keySlice: 'Target',
				readSlice: '-4.5',
			},
			{
				form: 'rotated',
				label: 'tare weight',
				value: 42,
				unit: 'kg',
				slice: '42 kg -- Tare weight.',
				keySlice: 'Tare weight',
				readSlice: '42',
			},
			{
				form: 'inline',
				label: 'peak load',
				value: 95,
				unit: undefined,
				slice: 'Peak load stands at 95',
				keySlice: 'Peak load',
				readSlice: '95',
			},
		])
	})

	it('rejects bare stopword and cross-reference worded labels while keeping multi-word worded labels intact', () => {
		expect(
			scanInlineDeclarations('Summary of budget; see notes 15; defer adjustment until review.'),
		).toEqual([])
		expect(
			scanInlineDeclarations(
				'It is 42; there are 5; which was 10; see appendix of 12; refer to table at 8.',
			),
		).toEqual([])
		const kept =
			'The remaining net decrease of $131 million was noted. Peak load stands at 95; metric_span was recorded at 84.'
		expect(
			scanInlineDeclarations(kept).map((entry) => ({
				label: entry.label,
				value: entry.value,
				slice: kept.slice(entry.span.start, entry.span.end),
				keySlice: kept.slice(entry.key.start, entry.key.end),
				readSlice: kept.slice(entry.reading.start, entry.reading.end),
			})),
		).toEqual([
			{
				label: 'the remaining net decrease',
				value: 131_000_000,
				slice: 'The remaining net decrease of $131 million',
				keySlice: 'The remaining net decrease',
				readSlice: '$131 million',
			},
			{
				label: 'peak load',
				value: 95,
				slice: 'Peak load stands at 95',
				keySlice: 'Peak load',
				readSlice: '95',
			},
			{
				label: 'metric_span',
				value: 84,
				slice: 'metric_span was recorded at 84',
				keySlice: 'metric_span',
				readSlice: '84',
			},
		])
	})

	it('enforces INTERPRET_TEXT_LIMIT on oversized input', () => {
		const thrown = captureError(() => {
			scanInlineDeclarations(' '.repeat(INTERPRET_TEXT_LIMIT + 1))
		})
		expect(isInterpretError(thrown) && thrown.code === 'TEXT_LIMIT').toBe(true)
	})
})

describe('scanInlineDeclarations — clause gate', () => {
	// The label patterns judge each refused clause, so a form the gate misses names its clause.
	it.each<
		readonly [load: Exclude<ScanLoad, 'refusals' | 'scripts'>, refusal: string, admission: string]
	>([
		['prose', 'Next came 8 vs', 'Budget: $1.5M'],
		['tables', '$2662[^1]', 'Rate: 4.53%'],
		[
			'figures',
			'card 4111 1111 1111 9878',
			'Contact user7716@example.org or +1 (555) 310-9876 about order 515246493',
		],
		['code', '/** Computes one bounded variance figure', 'for (let index = 0'],
		['malformed', '1,2,3 1,234,56 1..2 .5', 'Height: :12 = 5 5 = :'],
		['whitespace', '5 6  kg 7', 'Weight: 12 kg (net load)'],
		['vocabulary', 'hr 5 hr', 'of 5 of'],
		['units', '5a5 aab', '5:5 a:b'],
	])(
		'refuses no clause of the %s load that a label can bind in',
		(load, refusal, admission) => {
			const clauses = collectScanClauses(SCAN_TEXTS[load]())
			const refused = clauses.filter((clause) => !DECLARATION_BINDER_PATTERN.test(clause))
			const admitted = clauses.filter((clause) => DECLARATION_BINDER_PATTERN.test(clause))
			expect(refused.filter((clause) => matchesScanLabel(clause))).toEqual([])
			expect(refused).toContain(refusal)
			expect(admitted).toContain(admission)
		},
		30_000,
	)

	it('refuses no clause at all of the scripts load', () => {
		const clauses = collectScanClauses(SCAN_TEXTS.scripts())
		expect(clauses).toContain('Note 1:')
		expect(clauses.filter((clause) => !DECLARATION_BINDER_PATTERN.test(clause))).toEqual([])
	})

	it('returns what the scan without a gate was recorded returning for every corpus clause', async () => {
		const { declared, digested } = requireScanRecord()
		const clauses = new Set(
			Object.values(SCAN_TEXTS).flatMap((build) => collectScanClauses(build())),
		)
		const recorded = new Set([...declared, ...digested].map((entry) => entry.clause))
		expect([...recorded].filter((clause) => !clauses.has(clause))).toEqual([])
		expect(
			declared.map(({ clause }) => ({
				clause,
				declarations: scanInlineDeclarations(clause, SCAN_OPTIONS),
			})),
		).toStrictEqual(declared)
		expect(
			await Promise.all(
				digested.map(async ({ clause }) => ({
					clause,
					digest: await computeLineDigest([
						renderScanValue(scanInlineDeclarations(clause, SCAN_OPTIONS)),
					]),
				})),
			),
		).toStrictEqual(digested)
		expect(
			[...clauses].filter(
				(clause) =>
					!recorded.has(clause) && scanInlineDeclarations(clause, SCAN_OPTIONS).length > 0,
			),
		).toEqual([])
	}, 30_000)

	it('admits every clause the scan without a gate was recorded declaring in', () => {
		const { declared, digested } = requireScanRecord()
		const refused = [...declared, ...digested].filter(
			(entry) => !DECLARATION_BINDER_PATTERN.test(entry.clause),
		)
		expect(refused).toEqual([])
	})

	it.each<readonly [clause: string, form: DeclarationForm, label: string, value: number]>([
		['amount:50000', 'inline', 'amount', 50_000],
		['weight=120', 'inline', 'weight', 120],
		['Total: ~~90~~ 100', 'inline', 'total', 100],
		['Weight => 120', 'inline', 'weight', 120],
		['Weight - 120', 'inline', 'weight', 120],
		['Weight \u2013 120', 'inline', 'weight', 120],
		['Weight \u2014 120', 'inline', 'weight', 120],
		['120 kg :: Net load', 'rotated', 'net load', 120],
		['120 kg -> Net load', 'rotated', 'net load', 120],
		['120 kg (net load)', 'rotated', 'net load', 120],
		["5's weight is 7", 'inline', 'weight', 7],
		['half-weight=7', 'inline', 'weight', 7],
		['5kg weight is 7', 'inline', 'weight', 7],
		['WEIGHT WAS 120', 'inline', 'weight', 120],
		['Weight is\u00a0120', 'inline', 'weight', 120],
		['Weight is\t120', 'inline', 'weight', 120],
		// U+017F and U+212A fold to `s` and `k` under the flags the label patterns carry.
		['Weight wa\u017f 120', 'inline', 'weight', 120],
		['Weight mar\u212as 120', 'inline', 'weight', 120],
		['Weight at 120', 'inline', 'weight', 120],
		['Weight came to 120', 'inline', 'weight', 120],
		['Weight recorded as 120', 'inline', 'weight', 120],
		['Weight of 120', 'inline', 'weight', 120],
		['Weight is 120', 'inline', 'weight', 120],
		['Weight are 120', 'inline', 'weight', 120],
		['Weight was 120', 'inline', 'weight', 120],
		['Weight were 120', 'inline', 'weight', 120],
		['Weight read 120', 'inline', 'weight', 120],
		['Weight reads 120', 'inline', 'weight', 120],
		['Weight marks 120', 'inline', 'weight', 120],
		['Weight marked 120', 'inline', 'weight', 120],
		['Weight shows 120', 'inline', 'weight', 120],
		['Weight posts 120', 'inline', 'weight', 120],
		['Weight posted 120', 'inline', 'weight', 120],
		['Weight totals 120', 'inline', 'weight', 120],
		['Weight totaled 120', 'inline', 'weight', 120],
		['Weight reached 120', 'inline', 'weight', 120],
		['Weight reaches 120', 'inline', 'weight', 120],
		['Weight measures 120', 'inline', 'weight', 120],
		['Weight measured 120', 'inline', 'weight', 120],
		['Weight notes 120', 'inline', 'weight', 120],
		['Weight noted 120', 'inline', 'weight', 120],
		['Weight lists 120', 'inline', 'weight', 120],
		['Weight listed 120', 'inline', 'weight', 120],
		['Weight sets 120', 'inline', 'weight', 120],
		['Weight equals 120', 'inline', 'weight', 120],
	])('declares the label in %s', (clause, form, label, value) => {
		expect(matchesScanLabel(clause)).toBe(true)
		expect(DECLARATION_BINDER_PATTERN.test(clause)).toBe(true)
		expect(
			scanInlineDeclarations(clause).map((entry) => [entry.form, entry.label, entry.value]),
		).toEqual([[form, label, value]])
	})

	it('admits every cue word the scan tests a prefix ending by', () => {
		const cues = [
			...DECLARATION_SHAPES.cue.source.matchAll(/(?<=[:|])([a-z]+)(\?)?(?=[|)])/gu),
		].flatMap(([, cue = '', optional]) =>
			optional === undefined ? [cue] : [cue.slice(0, -1), cue],
		)
		expect(cues).toEqual([
			'at',
			'to',
			'as',
			'of',
			'is',
			'are',
			'was',
			'were',
			'read',
			'reads',
			'marks',
			'marked',
			'shows',
			'posts',
			'posted',
			'totals',
			'totaled',
			'reached',
			'reaches',
			'measures',
			'measured',
			'notes',
			'noted',
			'lists',
			'listed',
			'sets',
			'equals',
		])
		expect(cues.filter((cue) => !DECLARATION_BINDER_PATTERN.test(`${cue} `))).toEqual([])
	})

	it('scans the admitted clauses of a line that also holds refused ones', () => {
		const text = 'Weight 5 kg; Fee is 7; 9 boxes; 120 kg (net load)'
		expect(
			splitDeclarationClauses(text).map((clause) => DECLARATION_BINDER_PATTERN.test(clause.text)),
		).toEqual([false, true, false, true])
		expect(
			scanInlineDeclarations(text).map((entry) => [
				entry.label,
				entry.value,
				text.slice(entry.span.start, entry.span.end),
			]),
		).toEqual([
			['fee', 7, 'Fee is 7'],
			['net load', 120, '120 kg (net load)'],
		])
	})
})

describe('scanDeclarations (D3)', () => {
	it('binds a pair whose first value clause the inline scan refuses', () => {
		expect(DECLARATION_BINDER_PATTERN.test('120 kg')).toBe(false)
		expect(
			scanDeclarations('Weight: 120 kg; Fee is 7', { units: ['kg'] }).map((entry) => [
				entry.form,
				entry.label,
				entry.value,
				entry.unit,
			]),
		).toEqual([
			['inline', 'weight', 120, 'kg'],
			['inline', 'fee', 7, undefined],
		])
	})

	it('skips numberless prose within the text limit and still refuses it past the limit', () => {
		const prose = 'The committee met. Label: words only'
		expect(scanDeclarations(prose)).toEqual([])
		const thrown = captureError(() => {
			scanDeclarations('a'.repeat(INTERPRET_TEXT_LIMIT + 1))
		})
		expect(isInterpretError(thrown) && thrown.code === 'TEXT_LIMIT').toBe(true)
	})
	it('takes a switch from the get trap of a proxy options object', () => {
		const options = new Proxy({ signed: false }, { get: () => true })
		expect(
			scanDeclarations('Drift: -5', options).map((item) => [item.form, item.label, item.value]),
		).toEqual([['inline', 'drift', -5]])
	})
	it('refuses proxy options whose get trap throws', () => {
		const options = new Proxy(
			{ signed: true },
			{
				get() {
					throw new Error('x')
				},
			},
		)
		const thrown = captureError(() => scanDeclarations('Drift: -5', options))
		expect(isInterpretError(thrown) && thrown.code === 'OPTIONS').toBe(true)
		expect(String(thrown)).toContain('signed cannot be read')
	})
	it('binds mixed outlines, sections, tables, cards, rotated pairs, and inline clauses with exact UTF-16 spans', () => {
		const raw = [
			'Part I Measurements',
			'A. Summary overview',
			'  1. Base metrics',
			'     5) 14934',
			'     6) Gross weight: 120 kg',
			'',
			'42 kg -- Tare weight',
			'',
			'Net mass',
			'78 kg',
			'',
			'Parameter   Value',
			'Target      95',
			'',
			'| Metric | Reading | Unit |',
			'| ------ | ------- | ---- |',
			'| Offset | -4.5    | m    |',
			'',
			'Schedule: 8 hours to 33 hours',
			'Multi: 10 kg; Backup = 20 kg',
		].join('\n')

		const found = scanDeclarations(raw, { units: ['kg', 'm', 'hour'], signed: true })
		for (const item of found) {
			expect(isDocumentDeclaration(item)).toBe(true)
			expect(documentDeclarationContract.is(item)).toBe(true)
		}
		expect(documentDeclarationsContract.is(found)).toBe(true)

		expect(
			found.map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				interrupted: item.interrupted,
				spanText: raw.slice(item.span.start, item.span.end),
				keyText: raw.slice(item.key.start, item.key.end),
				readText: raw.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'inline',
				label: 'gross weight',
				value: 120,
				unit: 'kg',
				interrupted: false,
				spanText: 'Gross weight: 120',
				keyText: 'Gross weight',
				readText: '120',
			},
			{
				form: 'rotated',
				label: 'tare weight',
				value: 42,
				unit: 'kg',
				interrupted: false,
				spanText: '42 kg -- Tare weight',
				keyText: 'Tare weight',
				readText: '42',
			},
			{
				form: 'card',
				label: 'net mass',
				value: 78,
				unit: 'kg',
				interrupted: false,
				spanText: 'Net mass\n78 kg',
				keyText: 'Net mass',
				readText: '78',
			},
			{
				form: 'table',
				label: 'target',
				value: 95,
				unit: undefined,
				interrupted: false,
				spanText: 'Target      95',
				keyText: 'Target',
				readText: '95',
			},
			{
				form: 'table',
				label: 'offset',
				value: -4.5,
				unit: 'm',
				interrupted: false,
				spanText: 'Offset | -4.5    | m',
				keyText: 'Offset',
				readText: '-4.5',
			},
			{
				form: 'inline',
				label: 'multi',
				value: 10,
				unit: 'kg',
				interrupted: false,
				spanText: 'Multi: 10 kg',
				keyText: 'Multi',
				readText: '10',
			},
			{
				form: 'inline',
				label: 'backup',
				value: 20,
				unit: 'kg',
				interrupted: false,
				spanText: 'Backup = 20',
				keyText: 'Backup',
				readText: '20',
			},
		])

		const [doc] = parseLayoutProvenance(raw)
		expect(scanDeclarations(doc, { units: ['kg', 'm', 'hour'], signed: true })).toEqual(found)
	})

	it('rejects interrupted stacked blocks fail-closed by default and flags opt-in admission', () => {
		const interruptedRaw = [
			'Gross Weight',
			'Tare Weight',
			'Interjected reviewer note ends here.',
			'',
			'120 kg',
			'42 kg',
		].join('\n')
		expect(scanDeclarations(interruptedRaw, { units: ['kg'] })).toEqual([])
		const admitted = scanDeclarations(interruptedRaw, { units: ['kg'], interrupted: true })
		expect(
			admitted.map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				interrupted: item.interrupted,
				keyText: interruptedRaw.slice(item.key.start, item.key.end),
				readText: interruptedRaw.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'stacked',
				label: 'gross weight',
				value: 120,
				unit: 'kg',
				interrupted: true,
				keyText: 'Gross Weight',
				readText: '120',
			},
			{
				form: 'stacked',
				label: 'tare weight',
				value: 42,
				unit: 'kg',
				interrupted: true,
				keyText: 'Tare Weight',
				readText: '42',
			},
		])

		const cleanStacked = ['Gross Weight', 'Tare Weight', '', '120 kg', '42 kg'].join('\n')
		expect(
			scanDeclarations(cleanStacked, { units: ['kg'] }).map((item) => item.interrupted),
		).toEqual([false, false])

		const stackedNoBlank = ['Gross Weight', 'Tare Weight', '120 kg', '42 kg'].join('\n')
		expect(
			scanDeclarations(stackedNoBlank, { units: ['kg'] }).map((item) => [
				item.form,
				item.label,
				item.value,
				item.interrupted,
			]),
		).toEqual([
			['stacked', 'gross weight', 120, false],
			['stacked', 'tare weight', 42, false],
		])

		const twoCards = ['Net mass', '78 kg', '', 'Gross mass', '120 kg'].join('\n')
		expect(
			scanDeclarations(twoCards, { units: ['kg'] }).map((item) => [
				item.form,
				item.label,
				item.value,
			]),
		).toEqual([
			['card', 'net mass', 78],
			['card', 'gross mass', 120],
		])

		const splitLabelInterrupted = [
			'Gross Weight',
			'Values were verified after recalibration.',
			'Tare Weight',
			'120 kg',
			'42 kg',
		].join('\n')
		expect(scanDeclarations(splitLabelInterrupted, { units: ['kg'] })).toEqual([])
		expect(
			scanDeclarations(splitLabelInterrupted, { units: ['kg'], interrupted: true }).map((item) => [
				item.form,
				item.label,
				item.value,
				item.interrupted,
			]),
		).toEqual([
			['stacked', 'gross weight', 120, true],
			['stacked', 'tare weight', 42, true],
		])

		const pairBetweenLabels = [
			'Gross Weight',
			'Status: confirmed',
			'Tare Weight',
			'120 kg',
			'42 kg',
		].join('\n')
		expect(scanDeclarations(pairBetweenLabels, { units: ['kg'], interrupted: true })).toEqual([])
	})

	it('scans > 65_536 UTF-16 multi-page documents cleanly with exact raw offsets and rejects invalid input', () => {
		const filler = 'Section commentary without numbers repeats here for length.\n\n'.repeat(1200)
		const raw = `First Limit: 10 kg\n\n${filler}Final Limit: 25 kg`
		expect(raw.length).toBeGreaterThan(INTERPRET_TEXT_LIMIT)
		const found = scanDeclarations(raw, { units: ['kg'] })
		expect(
			found.map((item) => ({
				label: item.label,
				value: item.value,
				read: raw.slice(item.reading.start, item.reading.end),
				key: raw.slice(item.key.start, item.key.end),
			})),
		).toEqual([
			{ label: 'first limit', value: 10, read: '10', key: 'First Limit' },
			{ label: 'final limit', value: 25, read: '25', key: 'Final Limit' },
		])

		const badInput = captureError(() => invokeUnchecked(undefined, scanDeclarations, [123]))
		expect(isInterpretError(badInput) && badInput.code === 'OPTIONS').toBe(true)
		const badTab = captureError(() => scanDeclarations(raw, { tab: 0 }))
		expect(isInterpretError(badTab) && badTab.code === 'OPTIONS').toBe(true)
	})

	it('slices consecutive inline declaration prefixes past prior readings and enclosed list markers without unit bleed', () => {
		const adjacentUnits = [
			'Gross weight is 120 kg Tare weight is 42 kg',
			'Beam is 8.5 m Draft is 3.2 m',
			'Margin is 12 percent Rate is 5 percent',
			'Budget is 500 USD Reserve is 100 USD',
			'Count is 120 Weight is 42 kg',
		]
		const expected: ReadonlyArray<ReadonlyArray<readonly [string, number]>> = [
			[
				['gross weight', 120],
				['tare weight', 42],
			],
			[
				['beam', 8.5],
				['draft', 3.2],
			],
			[
				['margin', 12],
				['rate', 5],
			],
			[
				['budget', 500],
				['reserve', 100],
			],
			[
				['count', 120],
				['weight', 42],
			],
		]
		for (let idx = 0; idx < adjacentUnits.length; idx += 1) {
			const sample = adjacentUnits[idx] ?? ''
			const found = scanDeclarations(sample, { units: ['kg', 'm'] })
			expect(found.map((item) => [item.label, item.value])).toEqual(expected[idx])
			for (const item of found) {
				expect(sample.slice(item.span.start, item.span.end)).toContain(
					sample.slice(item.key.start, item.key.end),
				)
				expect(item.label).toBe(item.key.start >= 0 ? item.label : '')
				expect(sample.slice(item.key.start, item.key.end).toLowerCase()).toContain(
					item.label.split(' ')[0] ?? '',
				)
			}
		}

		const listDoc = '(1) Gross weight: 120 kg\n[2] Tare weight: 42 kg'
		const fromList = scanDeclarations(listDoc, { units: ['kg'] })
		expect(
			fromList.map((item) => ({
				label: item.label,
				value: item.value,
				key: listDoc.slice(item.key.start, item.key.end),
				span: listDoc.slice(item.span.start, item.span.end),
			})),
		).toEqual([
			{ label: 'gross weight', value: 120, key: 'Gross weight', span: 'Gross weight: 120' },
			{ label: 'tare weight', value: 42, key: 'Tare weight', span: 'Tare weight: 42' },
		])

		const combinedDoc = [
			'2.1 Overview',
			'Span is 9.7 meters; ratio is 35.2 percent;',
			'Width = 14 kg',
			'42 kg -- Tare weight',
			'(1) Net weight: 78 kg',
			'Margin is 12 percent Rate is 5 percent',
		].join('\n')
		expect(
			scanDeclarations(combinedDoc, { units: ['kg', 'm'] }).map((item) => [
				item.form,
				item.label,
				item.value,
			]),
		).toEqual([
			['inline', 'span', 9.7],
			['inline', 'ratio', 35.2],
			['inline', 'width', 14],
			['rotated', 'tare weight', 42],
			['inline', 'net weight', 78],
			['inline', 'margin', 12],
			['inline', 'rate', 5],
		])
	})

	it('selects the descriptive label column left of the numeric column on >=3-column tables', () => {
		const codePrefixedPipe = [
			'| Code | Parameter    | Value | Unit |',
			'| ---- | ------------ | ----- | ---- |',
			'| AB-1 | Gross weight | 120   | kg   |',
			'| CD-2 | Offset       | -4.5  | m    |',
		].join('\n')
		expect(
			scanDeclarations(codePrefixedPipe, { units: ['kg', 'm'], signed: true }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				key: codePrefixedPipe.slice(item.key.start, item.key.end),
				read: codePrefixedPipe.slice(item.reading.start, item.reading.end),
				span: codePrefixedPipe.slice(item.span.start, item.span.end),
			})),
		).toEqual([
			{
				form: 'table',
				label: 'gross weight',
				value: 120,
				unit: 'kg',
				key: 'Gross weight',
				read: '120',
				span: 'Gross weight | 120   | kg',
			},
			{
				form: 'table',
				label: 'offset',
				value: -4.5,
				unit: 'm',
				key: 'Offset',
				read: '-4.5',
				span: 'Offset       | -4.5  | m',
			},
		])

		const indexedPipe = [
			'| # | Metric   | Reading | Unit |',
			'| - | -------- | ------- | ---- |',
			'| 1 | Net mass | 78      | kg   |',
		].join('\n')
		expect(
			scanDeclarations(indexedPipe, { units: ['kg'] }).map((item) => [
				item.form,
				item.label,
				item.value,
				item.unit,
			]),
		).toEqual([['table', 'net mass', 78, 'kg']])

		const whitespaceFourCol = [
			'Ref   Parameter      Reading   Unit',
			'X-1   Peak load      95        kg',
			'X-2   Tare weight    42        kg',
		].join('\n')
		expect(
			scanDeclarations(whitespaceFourCol, { units: ['kg'] }).map((item) => [
				item.form,
				item.label,
				item.value,
				item.unit,
			]),
		).toEqual([
			['table', 'peak load', 95, 'kg'],
			['table', 'tare weight', 42, 'kg'],
		])

		const reversedCodePipe = [
			'| Parameter    | Code | Value | Unit |',
			'| ------------ | ---- | ----- | ---- |',
			'| Gross weight | AB-1 | 120   | kg   |',
		].join('\n')
		expect(
			scanDeclarations(reversedCodePipe, { units: ['kg'] }).map((item) => [
				item.form,
				item.label,
				item.value,
				item.unit,
			]),
		).toEqual([['table', 'gross weight', 120, 'kg']])

		const tiedMultiCol = [
			'| Group         | Sub metric   | Value |',
			'| ------------- | ------------ | ----- |',
			'| Primary group | Gross weight | 120   |',
		].join('\n')
		expect(
			scanDeclarations(tiedMultiCol).map((item) => [item.form, item.label, item.value]),
		).toEqual([['table', 'gross weight', 120]])

		const bridgedWhitespaceRows = ['Gross weight   120 kg', '', 'Tare weight    42 kg'].join('\n')
		expect(
			scanDeclarations(bridgedWhitespaceRows, { units: ['kg'] }).map((item) => [
				item.form,
				item.label,
				item.value,
				item.unit,
			]),
		).toEqual([
			['table', 'gross weight', 120, 'kg'],
			['table', 'tare weight', 42, 'kg'],
		])

		const indexedWorksheet = ['1) Gross weight   120 kg', '2) Tare weight    42 kg'].join('\n')
		expect(
			scanDeclarations(indexedWorksheet, { units: ['kg'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				key: indexedWorksheet.slice(item.key.start, item.key.end),
				read: indexedWorksheet.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'table',
				label: 'gross weight',
				value: 120,
				unit: 'kg',
				key: '1) Gross weight',
				read: '120',
			},
			{
				form: 'table',
				label: 'tare weight',
				value: 42,
				unit: 'kg',
				key: '2) Tare weight',
				read: '42',
			},
		])

		const wrappedColonProse = [
			'Summary note: values were verified',
			'across both readings before final sign-off.',
			'',
			'Net mass: 78 kg',
		].join('\n')
		expect(
			scanDeclarations(wrappedColonProse, { units: ['kg'] }).map((item) => [
				item.label,
				item.value,
				item.unit,
			]),
		).toEqual([['net mass', 78, 'kg']])
	})

	it('extracts snake_case labels, pipe-ledgers, bracket-arrows, compact tuples, comma tables, and multi-column bare pipe tables with exact spans', () => {
		const snakeGfm =
			'| key | value |\n| --- | --- |\n| metric_flow | 698.7 |\n| metric_rate | 765.6 |'
		expect(scanDeclarations(snakeGfm).map((item) => [item.form, item.label, item.value])).toEqual([
			['table', 'metric_flow', 698.7],
			['table', 'metric_rate', 765.6],
		])

		const pipeLedger = 'metric_temp :: 307.4 | metric_load :: 637 | metric_mode :: primary'
		expect(
			scanDeclarations(pipeLedger).map((item) => ({
				label: item.label,
				value: item.value,
				key: pipeLedger.slice(item.key.start, item.key.end),
				read: pipeLedger.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{ label: 'metric_temp', value: 307.4, key: 'metric_temp', read: '307.4' },
			{ label: 'metric_load', value: 637, key: 'metric_load', read: '637' },
		])

		const bracketArrows = '[metric_load] => 356.9\n[metric_flow] => 335.1\n[metric_mode] => hybrid'
		expect(
			scanDeclarations(bracketArrows).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				key: bracketArrows.slice(item.key.start, item.key.end),
				read: bracketArrows.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{ form: 'inline', label: 'metric_load', value: 356.9, key: 'metric_load', read: '356.9' },
			{ form: 'inline', label: 'metric_flow', value: 335.1, key: 'metric_flow', read: '335.1' },
		])

		const compactTuple = 'metric_flow=747.5 ; metric_rate=494.6 ; metric_tier=open'
		expect(scanDeclarations(compactTuple).map((item) => [item.label, item.value])).toEqual([
			['metric_flow', 747.5],
			['metric_rate', 494.6],
		])

		const commaDoc = 'Document:\nfield,measured\nmetric_load,691.7\nmetric_flow,222.1'
		expect(scanDeclarations(commaDoc).map((item) => [item.form, item.label, item.value])).toEqual([
			['table', 'metric_load', 691.7],
			['table', 'metric_flow', 222.1],
		])

		const wordedDoc = 'Metric_span was recorded at 84; metric_temp was recorded at 322.2.'
		expect(scanDeclarations(wordedDoc).map((item) => [item.label, item.value])).toEqual([
			['metric_span', 84],
			['metric_temp', 322.2],
		])

		const multiColPipe = [
			'in units | col_alpha | col_beta',
			'2013 | $ 1338 | $ 221',
			'total ( a ) | $ 15553 | $ 7376',
		].join('\n')
		expect(
			scanDeclarations(multiColPipe).map((item) => [item.form, item.label, item.value]),
		).toEqual([
			['table', 'col_alpha', 1338],
			['table', 'col_beta', 221],
			['table', 'total ( a )', 15553],
			['table', 'total ( a )', 7376],
		])
	})

	it('extracts leading-pipe empty-header tables, parenthetical echoes, inline-cell tables, hybrid unit tables, and spaced cards with exact spans', () => {
		const leadingEchoTable = [
			' |  | 2021 | 2022',
			'sensor_a ( $ /unit ) ( 1 ) | $ 12.50 | $ 14.00 | $ 16.25',
			'sensor_b ( 2 ) | 40% ( 40 % ) | 55% ( 55 % ) | -1 ( 1 )',
		].join('\n')
		expect(
			scanDeclarations(leadingEchoTable, { signed: true }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				key: leadingEchoTable.slice(item.key.start, item.key.end),
				read: leadingEchoTable.slice(item.reading.start, item.reading.end),
				span: leadingEchoTable.slice(item.span.start, item.span.end),
			})),
		).toEqual([
			{
				form: 'table',
				label: 'sensor_a ( $ /unit ) ( 1 )',
				value: 12.5,
				key: 'sensor_a ( $ /unit ) ( 1 )',
				read: '$ 12.50',
				span: 'sensor_a ( $ /unit ) ( 1 ) | $ 12.50',
			},
			{
				form: 'table',
				label: 'sensor_a ( $ /unit ) ( 1 )',
				value: 14,
				key: 'sensor_a ( $ /unit ) ( 1 )',
				read: '$ 14.00',
				span: 'sensor_a ( $ /unit ) ( 1 ) | $ 12.50 | $ 14.00',
			},
			{
				form: 'table',
				label: 'sensor_a ( $ /unit ) ( 1 )',
				value: 16.25,
				key: 'sensor_a ( $ /unit ) ( 1 )',
				read: '$ 16.25',
				span: 'sensor_a ( $ /unit ) ( 1 ) | $ 12.50 | $ 14.00 | $ 16.25',
			},
			{
				form: 'table',
				label: 'sensor_b ( 2 )',
				value: 40,
				key: 'sensor_b ( 2 )',
				read: '40%',
				span: 'sensor_b ( 2 ) | 40% ( 40 % )',
			},
			{
				form: 'table',
				label: 'sensor_b ( 2 )',
				value: 55,
				key: 'sensor_b ( 2 )',
				read: '55%',
				span: 'sensor_b ( 2 ) | 40% ( 40 % ) | 55% ( 55 % )',
			},
		])

		const inlineColumnsTable = [
			'Column A                        |  Column B',
			'PEAK NOISE: 70 decibels         |  WORKSITE SPAN: 3496 m',
			'CONTRACTOR BOND: no             |  SHIFT HOURS: 4 hours',
			'ZONING DISTRICT: historic',
		].join('\n')
		expect(
			scanDeclarations(inlineColumnsTable, { units: ['m', 'hour'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				key: inlineColumnsTable.slice(item.key.start, item.key.end),
				read: inlineColumnsTable.slice(item.reading.start, item.reading.end),
				span: inlineColumnsTable.slice(item.span.start, item.span.end),
			})),
		).toEqual([
			{
				form: 'inline',
				label: 'peak noise',
				value: 70,
				unit: undefined,
				key: 'PEAK NOISE',
				read: '70',
				span: 'PEAK NOISE: 70',
			},
			{
				form: 'inline',
				label: 'worksite span',
				value: 3496,
				unit: 'm',
				key: 'WORKSITE SPAN',
				read: '3496 m',
				span: 'WORKSITE SPAN: 3496 m',
			},
			{
				form: 'inline',
				label: 'shift hours',
				value: 4,
				unit: 'hour',
				key: 'SHIFT HOURS',
				read: '4',
				span: 'SHIFT HOURS: 4',
			},
		])

		const hybridColonUnitTable = [
			'Metric                | Observed  | Unit',
			'CONTAINER TEMPERATURE : 3.2       | celsius',
			'DESTINATION ZONE      : restricted| -',
			'GROSS WEIGHT          : 13420     | kilograms',
		].join('\n')
		expect(
			scanDeclarations(hybridColonUnitTable).map((item) => ({
				label: item.label,
				value: item.value,
				unit: item.unit,
				dimension: item.dimension,
				key: hybridColonUnitTable.slice(item.key.start, item.key.end),
				read: hybridColonUnitTable.slice(item.reading.start, item.reading.end),
				span: hybridColonUnitTable.slice(item.span.start, item.span.end),
			})),
		).toEqual([
			{
				label: 'container temperature',
				value: 3.2,
				unit: undefined,
				dimension: 'temperature',
				key: 'CONTAINER TEMPERATURE',
				read: '3.2',
				span: 'CONTAINER TEMPERATURE : 3.2       | celsius',
			},
			{
				label: 'gross weight',
				value: 13420,
				unit: 'kg',
				dimension: 'mass',
				key: 'GROSS WEIGHT',
				read: '13420',
				span: 'GROSS WEIGHT          : 13420     | kilograms',
			},
		])

		const spacedCards = [
			'PEAK SPAN',
			'',
			'240 m',
			'',
			'CYCLE SPAN',
			'',
			'38 hours',
			'',
			'TARE MASS',
			'',
			'10400 kg',
		].join('\n')
		expect(
			scanDeclarations(spacedCards, { units: ['m', 'kg'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				key: spacedCards.slice(item.key.start, item.key.end),
				read: spacedCards.slice(item.reading.start, item.reading.end),
				span: spacedCards.slice(item.span.start, item.span.end),
			})),
		).toEqual([
			{
				form: 'card',
				label: 'peak span',
				value: 240,
				unit: 'm',
				key: 'PEAK SPAN',
				read: '240 m',
				span: 'PEAK SPAN\n\n240 m',
			},
			{
				form: 'card',
				label: 'cycle span',
				value: 38,
				unit: 'hour',
				key: 'CYCLE SPAN',
				read: '38',
				span: 'CYCLE SPAN\n\n38 hours',
			},
			{
				form: 'card',
				label: 'tare mass',
				value: 10400,
				unit: 'kg',
				key: 'TARE MASS',
				read: '10400',
				span: 'TARE MASS\n\n10400 kg',
			},
		])

		for (const sample of ['8 cents', '2021 euro', '2022 gbp']) {
			expect(scanNumbers(sample, { signed: true })[0]?.unreadable).toBe('foreign currency')
		}

		const quotedCsvText = [
			'"Slot","1 unit","2 units"',
			'"Alpha","12","24"',
			'"Beta","15","30"',
		].join('\n')
		expect(
			scanDeclarations(quotedCsvText).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				key: quotedCsvText.slice(item.key.start, item.key.end),
				read: quotedCsvText.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{ form: 'table', label: 'alpha', value: 12, key: 'Alpha', read: '12' },
			{ form: 'table', label: 'alpha', value: 24, key: 'Alpha', read: '24' },
			{ form: 'table', label: 'beta', value: 15, key: 'Beta', read: '15' },
			{ form: 'table', label: 'beta', value: 30, key: 'Beta', read: '30' },
		])

		const emptyCornerPipeText = [
			' |  | Cycle | ',
			' | 2019 | 2018 | 2017',
			'Section: |  |  | ',
			'Metric A | $  27 | $  5,228 | $ 100',
		].join('\n')
		expect(
			scanDeclarations(emptyCornerPipeText).map((item) => ({
				form: item.form,
				label: item.label,
				column: item.column?.label,
				value: item.value,
				money: item.reading.money,
				read: emptyCornerPipeText.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{ form: 'table', label: 'metric a', column: '2019', value: 27, money: true, read: '$  27' },
			{
				form: 'table',
				label: 'metric a',
				column: '2018',
				value: 5228,
				money: true,
				read: '$  5,228',
			},
			{ form: 'table', label: 'metric a', column: '2017', value: 100, money: true, read: '$ 100' },
		])

		const indexedWorksheetText = [
			'Total output',
			'',
			'(a) Primary load',
			'',
			'(b) Backup load',
			'',
			'Measured across the standard baseline window.',
			'',
			'120 kg',
			'',
			'45 kg',
			'',
			'165 kg',
			'Metric key: 99',
		].join('\n')
		expect(scanDeclarations(indexedWorksheetText, { units: ['kg'] })).toMatchObject([
			{ form: 'inline', label: 'metric key', value: 99, interrupted: false },
		])
		expect(
			scanDeclarations(indexedWorksheetText, { units: ['kg'], interrupted: true }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				interrupted: item.interrupted,
			})),
		).toEqual([
			{ form: 'stacked', label: 'total output', value: 120, unit: 'kg', interrupted: true },
			{ form: 'stacked', label: 'primary load', value: 45, unit: 'kg', interrupted: true },
			{ form: 'stacked', label: 'backup load', value: 165, unit: 'kg', interrupted: true },
			{ form: 'inline', label: 'metric key', value: 99, unit: undefined, interrupted: false },
		])

		const wordedText = 'The metric load marks 4558 square meters'
		expect(scanDeclarations(wordedText)).toMatchObject([
			{
				form: 'inline',
				label: 'the metric load',
				value: 4558,
			},
		])

		const reversedPipeText = [
			'42 hours | Active cycle time',
			'180 USD | Base unit fee.',
			'95 USD | Revised unit',
			'fee',
		].join('\n')
		expect(
			scanDeclarations(reversedPipeText, { units: ['hour'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				key: reversedPipeText.slice(item.key.start, item.key.end),
				read: reversedPipeText.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'table',
				label: 'active cycle time',
				value: 42,
				unit: 'hour',
				key: 'Active cycle time',
				read: '42',
			},
			{
				form: 'table',
				label: 'base unit fee',
				value: 180,
				unit: undefined,
				key: 'Base unit fee',
				read: '180 USD',
			},
			{
				form: 'table',
				label: 'revised unit fee',
				value: 95,
				unit: undefined,
				key: 'Revised unit\nfee',
				read: '95 USD',
			},
		])

		expect(scanDeclarations('Year | Event\n2019 | Launch\n2020 | Expansion')).toEqual([])
		expect(scanDeclarations('No. | Name\n1 | Alpha\n2 | Beta')).toEqual([])
		expect(scanDeclarations('| # | Name |\n| --- | --- |\n| 1 | Alpha |\n| 2 | Beta |')).toEqual([])

		const rotatedSuffixText = [
			'5891 square meters :: Listed worksite area.',
			'57 decibels :: Listed peak noise; 7 hours (Listed shift hours).',
			'Shipped 5 boxes (standard pack)',
			'100 USD (in millions)',
		].join('\n')
		expect(
			scanInlineDeclarations(rotatedSuffixText, { units: ['hour'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
				span: rotatedSuffixText.slice(item.span.start, item.span.end),
				key: rotatedSuffixText.slice(item.key.start, item.key.end),
				read: rotatedSuffixText.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'rotated',
				label: 'listed worksite area',
				value: 5891,
				unit: undefined,
				span: '5891 square meters :: Listed worksite area',
				key: 'Listed worksite area',
				read: '5891',
			},
			{
				form: 'rotated',
				label: 'listed peak noise',
				value: 57,
				unit: undefined,
				span: '57 decibels :: Listed peak noise',
				key: 'Listed peak noise',
				read: '57',
			},
			{
				form: 'rotated',
				label: 'listed shift hours',
				value: 7,
				unit: 'hour',
				span: '7 hours (Listed shift hours)',
				key: 'Listed shift hours',
				read: '7',
			},
		])

		const hyphenYearPipe = [
			'in thousands | as of june 2015',
			'2016 | $ 400',
			'- remainder | 900',
			'total | $ 1300',
		].join('\n')
		expect(
			scanDeclarations(hyphenYearPipe).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
			})),
		).toEqual([
			{ form: 'table', label: 'as of june 2015', value: 400 },
			{ form: 'table', label: 'remainder', value: 900 },
			{ form: 'table', label: 'total', value: 1300 },
		])

		const headerlessYearPipe = ['2009 | $ 19766', '2010 | 18182', '2014 2013 | 19184'].join('\n')
		expect(
			scanDeclarations(headerlessYearPipe).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
			})),
		).toEqual([
			{ form: 'table', label: '2009', value: 19766 },
			{ form: 'table', label: '2010', value: 18182 },
			{ form: 'table', label: '2014 2013', value: 19184 },
		])
		expect(matchesDeclarationLabel('2009')).toBe(false)

		const wrappedStackText = [
			'Code',
			'Index',
			'(a) Measured vessel',
			'temperature',
			'(b) Measured vessel mass',
			'Routine inspection note recorded across the baseline window.',
			'101',
			'202',
			'8.5 C',
			'400 kg',
		].join('\n')
		expect(
			scanDeclarations(wrappedStackText, { units: ['kg'], interrupted: true }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
			})),
		).toEqual([
			{ form: 'stacked', label: 'code', value: 101 },
			{ form: 'stacked', label: 'index', value: 202 },
			{ form: 'stacked', label: 'measured vessel temperature', value: 8.5 },
			{ form: 'stacked', label: 'measured vessel mass', value: 400 },
		])

		const presentVerbsText = [
			'The checked vessel draft reaches 7.5 meters.',
			'Primary span measures 203 meters.',
			'Saved gauge notes 42 kg; sensor A lists 18 kg; threshold sets 90 kg.',
		].join('\n')
		expect(
			scanDeclarations(presentVerbsText, { units: ['m', 'kg'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
			})),
		).toEqual([
			{ form: 'inline', label: 'the checked vessel draft', value: 7.5 },
			{ form: 'inline', label: 'primary span', value: 203 },
			{ form: 'inline', label: 'saved gauge', value: 42 },
			{ form: 'inline', label: 'sensor a', value: 18 },
			{ form: 'inline', label: 'threshold', value: 90 },
		])

		const arrowRotatedText = [
			'55 months -> Primary span',
			'* 3053 square meters -> Measured zone',
		].join('\n')
		expect(
			scanDeclarations(arrowRotatedText, { units: ['month'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				span: arrowRotatedText.slice(item.span.start, item.span.end),
				key: arrowRotatedText.slice(item.key.start, item.key.end),
				read: arrowRotatedText.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'rotated',
				label: 'primary span',
				value: 55,
				span: '55 months -> Primary span',
				key: 'Primary span',
				read: '55',
			},
			{
				form: 'rotated',
				label: 'measured zone',
				value: 3053,
				span: '3053 square meters -> Measured zone',
				key: 'Measured zone',
				read: '3053',
			},
		])

		const standalonePipeText = '57 months | Active cycle term\n\n4610 USD | Base deposit.'
		expect(
			scanDeclarations(standalonePipeText, { units: ['month'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				key: standalonePipeText.slice(item.key.start, item.key.end),
				read: standalonePipeText.slice(item.reading.start, item.reading.end),
			})),
		).toEqual([
			{
				form: 'rotated',
				label: 'active cycle term',
				value: 57,
				key: 'Active cycle term',
				read: '57',
			},
			{
				form: 'rotated',
				label: 'base deposit',
				value: 4610,
				key: 'Base deposit',
				read: '4610 USD',
			},
		])
		expect(scanInlineDeclarations('2019 | Product launch')).toEqual([])
		expect(scanInlineDeclarations('1 | Alpha')).toEqual([])

		const singleColGfm = [
			'| Summary Records |',
			'| --- |',
			'| Primary score: 696 points |',
			'| Ratio = 35.2 percent |',
		].join('\n')
		expect(
			scanDeclarations(singleColGfm).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
			})),
		).toEqual([
			{ form: 'inline', label: 'primary score', value: 696 },
			{ form: 'inline', label: 'ratio', value: 35.2 },
		])

		const unicodeEchoTable = [
			' | 2021 | 2022',
			'Staff\u2019s allowance \u2013 base (in units) | -453 ( 453 ) | $ -720 ( 720 )',
			'Extended multi word baseline category metric label across cells | 105 | -1 ( 1 )',
		].join('\n')
		expect(
			scanDeclarations(unicodeEchoTable, { signed: true }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
			})),
		).toEqual([
			{ form: 'table', label: 'staff\u2019s allowance \u2013 base (in units)', value: -453 },
			{ form: 'table', label: 'staff\u2019s allowance \u2013 base (in units)', value: -720 },
			{
				form: 'table',
				label: 'extended multi word baseline category metric label across cells',
				value: 105,
			},
		])

		const r5MarkdownE2e = [
			'"Code","Cycle',
			'span","Notes"',
			'"Item',
			'alpha","12","Says ""ok"" here"',
			'"Item beta","24","Standard"',
			'',
			'Field label                    Value      Unit',
			'Primary',
			'span                   120        meters',
			'Secondary span                 85         meters',
		].join('\n')
		expect(
			scanDeclarations(r5MarkdownE2e, { units: ['meter'] }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
				unit: item.unit,
			})),
		).toEqual([
			{ form: 'table', label: 'item alpha', value: 12, unit: undefined },
			{ form: 'table', label: 'item beta', value: 24, unit: undefined },
			{ form: 'table', label: 'primary span', value: 120, unit: 'meter' },
			{ form: 'table', label: 'secondary span', value: 85, unit: 'meter' },
		])

		const trailingScalarE2e = [
			'Code',
			'Index',
			'Routine note spanning the baseline window.',
			'Metric A',
			'Metric B',
			'Status flag',
			'101',
			'202',
			'50 kg',
			'75 kg',
			'yes',
		].join('\n')
		expect(
			scanDeclarations(trailingScalarE2e, { units: ['kg'], interrupted: true }).map((item) => ({
				form: item.form,
				label: item.label,
				value: item.value,
			})),
		).toEqual([
			{ form: 'stacked', label: 'code', value: 101 },
			{ form: 'stacked', label: 'index', value: 202 },
			{ form: 'stacked', label: 'metric a', value: 50 },
			{ form: 'stacked', label: 'metric b', value: 75 },
		])
	})

	it('excludes strikethrough spans while preserving exact UTF-16 spans and accepts CSV layouts', () => {
		expect(scanInlineDeclarations('~~Target: 100~~')).toEqual([])

		const struckLine = 'Target: ~~100~~ 120 kg'
		const inlineResult = scanInlineDeclarations(struckLine, { units: ['kg'] })
		expect(inlineResult.length).toBe(1)
		const first = inlineResult[0]
		if (first === undefined) throw new Error('expected declaration after strikethrough')
		expect(first.label).toBe('target')
		expect(first.value).toBe(120)
		expect(first.unit).toBe('kg')
		expect(struckLine.slice(first.span.start, first.span.end)).toBe('Target: ~~100~~ 120')
		expect(struckLine.slice(first.key.start, first.key.end)).toBe('Target')
		expect(struckLine.slice(first.reading.start, first.reading.end)).toBe('120')

		const struckSource = [
			'| Metric | Value |',
			'| ------ | ----- |',
			'| Output | ~~100~~ 120 |',
			'| ~~Old Metric~~ | 50 |',
			'',
			'~~Target~~\n200',
			'',
			'~~Limit~~: 300',
			'',
			'Single tilde ~note',
			'Baseline: 42',
		].join('\n')
		const sourceDecls = scanDeclarations(struckSource)
		expect(sourceDecls.map((entry) => [entry.label, entry.value])).toEqual([
			['output', 120],
			['baseline', 42],
		])
		const outputDecl = sourceDecls[0]
		if (outputDecl === undefined) throw new Error('expected output declaration')
		expect(struckSource.slice(outputDecl.reading.start, outputDecl.reading.end)).toBe('120')

		const tsvInput = 'code\tload\nalpha\t45\nbeta\t90\n'
		const csvParsed = parseCSVLayout(tsvInput, { delimiter: '\t' })
		if (csvParsed === undefined) throw new Error('expected TSV layout table')
		const csvLayoutInput: LayoutDocument = { structure: 'document', children: [csvParsed.table] }
		const csvDecls = scanDeclarations(csvLayoutInput)
		expect(csvDecls.map((entry) => [entry.label, entry.value])).toEqual([
			['alpha', 45],
			['beta', 90],
		])
		const firstCsvDecl = csvDecls[0]
		if (firstCsvDecl === undefined) throw new Error('expected TSV declaration')
		expect(tsvInput.slice(firstCsvDecl.key.start, firstCsvDecl.key.end)).toBe('alpha')
		expect(tsvInput.slice(firstCsvDecl.reading.start, firstCsvDecl.reading.end)).toBe('45')
	})
})

describe('scanDeclarations — table column headers and period bands', () => {
	it('attaches column headers and exact UTF-16 column.key spans across multi-column tables', () => {
		const multiPeriod = [
			'| Crop | 2023 | 2024 |',
			'| --- | ---: | ---: |',
			'| Wheat | 100 | 120 |',
		].join('\n')
		const periodDecls = scanDeclarations(multiPeriod)
		expect(
			periodDecls.map((entry) => ({
				label: entry.label,
				col: entry.column?.label,
				colRaw:
					entry.column === undefined
						? undefined
						: multiPeriod.slice(entry.column.key.start, entry.column.key.end),
				value: entry.value,
			})),
		).toEqual([
			{ label: 'wheat', col: '2023', colRaw: '2023', value: 100 },
			{ label: 'wheat', col: '2024', colRaw: '2024', value: 120 },
		])

		const singleNumericInMultiCol = [
			'| Crop | North | South |',
			'| --- | --- | ---: |',
			'| Wheat | n/a | 120 |',
		].join('\n')
		const southDecls = scanDeclarations(singleNumericInMultiCol)
		expect(southDecls).toHaveLength(1)
		expect(southDecls[0]?.column?.label).toBe('south')
		expect(
			southDecls[0]?.column === undefined
				? undefined
				: singleNumericInMultiCol.slice(
						southDecls[0].column.key.start,
						southDecls[0].column.key.end,
					),
		).toBe('South')

		const qualifiedHeaders = [
			'| Crop | Q1 2024 | 12.5 mm sieve |',
			'| --- | ---: | ---: |',
			'| Wheat | 45 | 82 |',
		].join('\n')
		expect(
			scanDeclarations(qualifiedHeaders).map((entry) => [
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['wheat', 'q1 2024', 45],
			['wheat', '12.5 mm sieve', 82],
		])

		const restated = [
			'| Crop | 2022 | 2023 (restated) |',
			'| --- | ---: | ---: |',
			'| Wheat | 90 | 95 |',
		].join('\n')
		expect(
			scanDeclarations(restated).map((entry) => [entry.label, entry.column?.label, entry.value]),
		).toEqual([
			['wheat', '2022', 90],
			['wheat', '2023 (restated)', 95],
		])
		expect(DECLARATION_PERIOD_PATTERN.test('2023 (restated)')).toBe(true)

		const dupHeaders = [
			'| Crop | Run | Run |',
			'| --- | ---: | ---: |',
			'| Barley | 11 | 22 |',
		].join('\n')
		const dupDecls = scanDeclarations(dupHeaders)
		expect(dupDecls).toHaveLength(2)
		expect(dupDecls[0]?.column?.label).toBe('run')
		expect(dupDecls[1]?.column?.label).toBe('run')
		expect(dupDecls[0]?.column?.key).not.toEqual(dupDecls[1]?.column?.key)
	})

	it('omits column when ineligible or ambiguous and cuts off at in-body period bands', () => {
		const twoCol = ['| Metric | Value |', '| --- | ---: |', '| Wheat | 100 |'].join('\n')
		expect(scanDeclarations(twoCol).map((entry) => entry.column)).toEqual([undefined])

		const struckOrBlank = [
			'| Metric | ~~2023~~ |   | 2024 |',
			'| --- | ---: | ---: | ---: |',
			'| Wheat | 10 | 20 | 30 |',
		].join('\n')
		expect(
			scanDeclarations(struckOrBlank).map((entry) => [entry.column?.label, entry.value]),
		).toEqual([
			[undefined, 10],
			[undefined, 20],
			['2024', 30],
		])

		const promotedDataHeader = ['Weight   120 kg   130 kg', 'Batch    110 kg   115 kg'].join('\n')
		const promotedDecls = scanDeclarations(promotedDataHeader, { units: ['kg'] })
		expect(promotedDecls.some((entry) => entry.column !== undefined)).toBe(false)

		const headerOnly = ['| Crop | 2023 | 2024 |', '| --- | ---: | ---: |'].join('\n')
		expect(scanDeclarations(headerOnly)).toEqual([])

		const headerMetricGuard = [
			'| Metric | 2023 | Change |',
			'| --- | ---: | ---: |',
			'| Output | 42 | 5 |',
		].join('\n')
		const guardDecls = scanDeclarations(headerMetricGuard)
		expect(guardDecls.some((entry) => entry.label === 'metric')).toBe(false)
		expect(guardDecls.map((entry) => [entry.label, entry.column?.label, entry.value])).toEqual([
			['output', '2023', 42],
			['output', 'change', 5],
		])

		const leadingPeriodHeader = [
			'| 2010 | High | Low |',
			'| --- | ---: | ---: |',
			'| Alpha | 10 | 5 |',
		].join('\n')
		expect(
			scanDeclarations(leadingPeriodHeader).map((entry) => [
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['alpha', 'high', 10],
			['alpha', 'low', 5],
		])

		const reversedRow = [
			'| Alpha | Beta | Label |',
			'| ---: | --- | --- |',
			'| 100 kg | gross | Wheat |',
		].join('\n')
		const reversedDecls = scanDeclarations(reversedRow, { units: ['kg'] })
		expect(reversedDecls.map((entry) => [entry.label, entry.column, entry.value])).toEqual([
			['wheat', undefined, 100],
		])

		const mismatchLayout: LayoutDocument = {
			structure: 'document',
			children: [
				{
					structure: 'table',
					format: 'pipe',
					header: [
						{ text: 'Crop', segments: [] },
						{ text: '2023', segments: [] },
						{ text: '2024', segments: [] },
					],
					rows: [
						[
							{ text: 'Wheat', segments: [] },
							{ text: '100', segments: [] },
							{ text: '120', segments: [] },
							{ text: '140', segments: [] },
						],
					],
					align: [null, null, null],
				},
			],
		}
		const mismatchDecls = scanDeclarations(mismatchLayout)
		expect(mismatchDecls).toHaveLength(3)
		expect(mismatchDecls.every((entry) => entry.column === undefined)).toBe(true)

		const redeclaredBand = [
			'| Item | 2019 | 2020 |',
			'| --- | ---: | ---: |',
			'| First | 10 | 20 |',
			'| Section | 2021 | 2022 |',
			'| Second | 30 | 40 |',
		].join('\n')
		const bandDecls = scanDeclarations(redeclaredBand)
		expect(bandDecls.map((entry) => [entry.label, entry.column?.label, entry.value])).toEqual([
			['first', '2019', 10],
			['first', '2020', 20],
			['second', '2021', 30],
			['second', '2022', 40],
		])
		const secondRowCols = bandDecls.slice(2)
		expect(
			secondRowCols.map((entry) =>
				entry.column === undefined
					? undefined
					: redeclaredBand.slice(entry.column.key.start, entry.column.key.end),
			),
		).toEqual(['2021', '2022'])

		const duplicateBand = [
			'| Item | 2019 | 2020 |',
			'| --- | ---: | ---: |',
			'| First | 10 | 20 |',
			'| Section | 2021 | 2021 |',
			'| Second | 30 | 40 |',
		].join('\n')
		expect(
			scanDeclarations(duplicateBand).map((entry) => [
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['first', '2019', 10],
			['first', '2020', 20],
			['second', undefined, 30],
			['second', undefined, 40],
		])

		for (const periodLabel of [
			'September 2021',
			'Sep. 2024',
			'September 26, 2026',
			'June 30,2026',
			'As of December 31, 2025',
			'As of September 30, 2026 (unaudited)',
			'FY 2026',
			'Fiscal Year 2025',
			'Q3 2025',
			'2025 Q4',
			'2026 M09',
		]) {
			expect(DECLARATION_PERIOD_PATTERN.test(periodLabel)).toBe(true)
		}
		for (const nonPeriod of ['Q5 2025', '2026 M13', 'Metric (2025)']) {
			expect(DECLARATION_PERIOD_PATTERN.test(nonPeriod)).toBe(false)
		}

		const abbrevRowLabelTable = [
			'| Entity | 2025 | 2026 |',
			'| --- | ---: | ---: |',
			'| North Co. | 100 | 120 |',
			'| South Corp. | 80 | 90 |',
			'| U.S. | 50 | 60 |',
			'| Oct. | 25 | 30 |',
			'| Total output increased. | 10 | 20 |',
		].join('\n')
		const abbrevDecls = scanDeclarations(abbrevRowLabelTable)
		expect(abbrevDecls.map((entry) => [entry.label, entry.column?.label, entry.value])).toEqual([
			['north co', '2025', 100],
			['north co', '2026', 120],
			['south corp', '2025', 80],
			['south corp', '2026', 90],
			['u.s', '2025', 50],
			['u.s', '2026', 60],
			['oct', '2025', 25],
			['oct', '2026', 30],
		])
		expect(
			abbrevDecls.map((entry) => abbrevRowLabelTable.slice(entry.key.start, entry.key.end)),
		).toEqual([
			'North Co.',
			'North Co.',
			'South Corp.',
			'South Corp.',
			'U.S.',
			'U.S.',
			'Oct.',
			'Oct.',
		])

		const yearRowMetricTable = [
			'| | Category A | Category B | Total |',
			'| --- | ---: | ---: | ---: |',
			'| 2027 | 1,980 | 725 | 2,705 |',
		].join('\n')
		expect(
			scanDeclarations(yearRowMetricTable).map((entry) => [
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['category a', undefined, 1980],
			['category b', undefined, 725],
			['total', undefined, 2705],
		])

		const unlabeledYearRowTable = [
			'| | | |',
			'| --- | ---: | ---: |',
			'| 2027 | 1,980 | 725 |',
		].join('\n')
		expect(
			scanDeclarations(unlabeledYearRowTable).map((entry) => [
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['2027', undefined, 1980],
			['2027', undefined, 725],
		])

		const abbrevFootnoteTable = [
			'| Item | Index Oct. 2026 | Change Nov. 2025- Nov. 2026 |',
			'| --- | ---: | ---: |',
			'| Core Index | 308.4 [^1] | 2.7 [^a] |',
		].join('\n')
		const abbrevFootnoteDecls = scanDeclarations(abbrevFootnoteTable)
		expect(
			abbrevFootnoteDecls.map((entry) => [
				entry.label,
				entry.value,
				abbrevFootnoteTable.slice(entry.reading.start, entry.reading.end),
				entry.column?.label,
			]),
		).toEqual([
			['core index', 308.4, '308.4', 'index oct. 2026'],
			['core index', 2.7, '2.7', 'change nov. 2025- nov. 2026'],
		])
	})

	it('pins non-scalar deferred cell forms consistently inside table scans', () => {
		const deferredCells = [
			'| Metric | Sample |',
			'| --- | --- |',
			'| Spread | 12.3 ± 4.5 |',
			'| Share | 45 (12.3%) |',
			'| Bound | < 0.001 |',
			'| Sci | 1.5e-4 |',
			'| Range | 2.1–4.5 |',
			'| Mixed | 10 (10%) |',
		].join('\n')
		expect(
			scanDeclarations(deferredCells).map((entry) => [entry.label, entry.value, entry.unit]),
		).toEqual([['mixed', 10, undefined]])
	})
})

describe('scanBindings — discrete schema-declared bindings', () => {
	const STATUS_RULES = [
		{
			entity: 'status',
			aliases: ['state'],
			field: 'status',
			values: [
				{ value: 'active', aliases: ['on', 'enabled'] },
				{ value: 'inactive', aliases: ['off', 'disabled'] },
			],
		},
		{
			entity: 'mode',
			aliases: [],
			field: 'mode',
			values: [
				{ value: 'auto', aliases: ['automatic'] },
				{ value: 'manual', aliases: ['hand'] },
			],
		},
		{
			entity: 'flagged',
			aliases: [],
			field: 'flagged',
			values: [
				{ value: true, aliases: ['yes'] },
				{ value: false, aliases: ['no'] },
			],
		},
		{
			entity: 'measureOnly',
			aliases: [],
			field: 'weight',
		},
	]

	it('scans stacked, card, rotated, inline, and table bindings with frozen provenance', () => {
		const doc = [
			'Status',
			'Mode',
			'',
			'Active',
			'Auto',
			'',
			'State',
			'Disabled',
			'',
			'Yes -- Flagged',
			'',
			'Status: On; Mode = Automatic',
			'',
			'| Metric | 2023 | 2024 |',
			'| --- | --- | --- |',
			'| State | Disabled | Active |',
			'',
			'| Item | Flagged | Mode |',
			'| --- | --- | --- |',
			'| Batch | No | Manual |',
		].join('\n')

		const bindings = scanBindings(doc, STATUS_RULES)
		expect(Object.isFrozen(bindings)).toBe(true)
		expect(
			bindings.map((entry) => ({
				form: entry.form,
				entity: entry.entity,
				label: entry.label,
				column: entry.column?.label,
				value: entry.value,
				interrupted: entry.interrupted,
				keyRaw: doc.slice(entry.key.start, entry.key.end),
				matchRaw: doc.slice(entry.match.start, entry.match.end),
				spanRaw: doc.slice(entry.span.start, entry.span.end),
			})),
		).toEqual([
			{
				form: 'stacked',
				entity: 'status',
				label: 'status',
				column: undefined,
				value: 'active',
				interrupted: false,
				keyRaw: 'Status',
				matchRaw: 'Active',
				spanRaw: 'Status\nMode\n\nActive',
			},
			{
				form: 'stacked',
				entity: 'mode',
				label: 'mode',
				column: undefined,
				value: 'auto',
				interrupted: false,
				keyRaw: 'Mode',
				matchRaw: 'Auto',
				spanRaw: 'Mode\n\nActive\nAuto',
			},
			{
				form: 'card',
				entity: 'status',
				label: 'state',
				column: undefined,
				value: 'inactive',
				interrupted: false,
				keyRaw: 'State',
				matchRaw: 'Disabled',
				spanRaw: 'State\nDisabled',
			},
			{
				form: 'rotated',
				entity: 'flagged',
				label: 'flagged',
				column: undefined,
				value: true,
				interrupted: false,
				keyRaw: 'Flagged',
				matchRaw: 'Yes',
				spanRaw: 'Yes -- Flagged',
			},
			{
				form: 'inline',
				entity: 'status',
				label: 'status',
				column: undefined,
				value: 'active',
				interrupted: false,
				keyRaw: 'Status',
				matchRaw: 'On',
				spanRaw: 'Status: On',
			},
			{
				form: 'inline',
				entity: 'mode',
				label: 'mode',
				column: undefined,
				value: 'auto',
				interrupted: false,
				keyRaw: 'Mode',
				matchRaw: 'Automatic',
				spanRaw: 'Mode = Automatic',
			},
			{
				form: 'table',
				entity: 'status',
				label: 'state',
				column: '2023',
				value: 'inactive',
				interrupted: false,
				keyRaw: 'State',
				matchRaw: 'Disabled',
				spanRaw: 'State | Disabled',
			},
			{
				form: 'table',
				entity: 'status',
				label: 'state',
				column: '2024',
				value: 'active',
				interrupted: false,
				keyRaw: 'State',
				matchRaw: 'Active',
				spanRaw: 'State | Disabled | Active',
			},
			{
				form: 'table',
				entity: 'flagged',
				label: 'flagged',
				column: undefined,
				value: false,
				interrupted: false,
				keyRaw: 'Flagged',
				matchRaw: 'No',
				spanRaw: 'Flagged | Mode |\n| --- | --- | --- |\n| Batch | No',
			},
			{
				form: 'table',
				entity: 'mode',
				label: 'mode',
				column: undefined,
				value: 'manual',
				interrupted: false,
				keyRaw: 'Mode',
				matchRaw: 'Manual',
				spanRaw: 'Mode |\n| --- | --- | --- |\n| Batch | No | Manual',
			},
		])
		const first = bindings[0]
		if (first === undefined) throw new Error('expected at least one binding')
		expect(Object.isFrozen(first)).toBe(true)

		const preParsed = parseLayoutProvenance('Status: Active')[0]
		expect(scanBindings(preParsed, STATUS_RULES).map((entry) => entry.value)).toEqual(['active'])
	})

	it('respects interrupted stacked admission, masks strikethrough, and refuses non-exact prose', () => {
		const interruptedDoc = [
			'Status',
			'Values were verified after recalibration.',
			'Mode',
			'1',
			'0',
		].join('\n')
		const numericCodeRules = [
			{
				entity: 'status',
				aliases: [],
				field: 'status',
				values: [{ value: 'active', aliases: ['1'] }],
			},
			{
				entity: 'mode',
				aliases: [],
				field: 'mode',
				values: [{ value: 'auto', aliases: ['0'] }],
			},
		]
		expect(scanBindings(interruptedDoc, numericCodeRules)).toEqual([])
		expect(
			scanBindings(interruptedDoc, numericCodeRules, { interrupted: true }).map((entry) => [
				entry.entity,
				entry.value,
				entry.interrupted,
			]),
		).toEqual([
			['status', 'active', true],
			['mode', 'auto', true],
		])
		const interruptedLayout: LayoutDocument = {
			structure: 'document',
			children: [
				{
					structure: 'stacked',
					interrupted: true,
					entries: [
						{ label: { text: 'Status', segments: [] }, value: { text: 'Active', segments: [] } },
						{ label: { text: 'Mode', segments: [] }, value: { text: 'Auto', segments: [] } },
					],
				},
			],
		}
		expect(scanBindings(interruptedLayout, STATUS_RULES)).toEqual([])
		expect(
			scanBindings(interruptedLayout, STATUS_RULES, { interrupted: true }).map((entry) => [
				entry.entity,
				entry.value,
				entry.interrupted,
			]),
		).toEqual([
			['status', 'active', true],
			['mode', 'auto', true],
		])

		const struckDoc = ['~~Status~~: Active', 'Mode: ~~Auto~~ Manual'].join('\n')
		expect(
			scanBindings(struckDoc, STATUS_RULES).map((entry) => [entry.entity, entry.value]),
		).toEqual([['mode', 'manual']])

		const proseDoc = [
			'Status: not active',
			'Flagged: yes, partly',
			'The answer is yes.',
			'Status: active and confirmed',
		].join('\n')
		expect(scanBindings(proseDoc, STATUS_RULES)).toEqual([])

		expect(
			scanBindings('Status: Active', [{ entity: 'measureOnly', aliases: [], field: 'weight' }]),
		).toEqual([])
	})

	it('returns both conflicting bindings in document order and refuses invalid inputs or colliding rules', () => {
		const conflictDoc = [
			'Status: Active',
			'',
			'| State | 2023 | 2024 |',
			'| --- | --- | --- |',
			'| Status | On | Off |',
		].join('\n')
		expect(
			scanBindings(conflictDoc, STATUS_RULES).map((entry) => [
				entry.form,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['inline', undefined, 'active'],
			['table', '2023', 'active'],
			['table', '2024', 'inactive'],
		])

		const invalidOptionErr = captureError(() =>
			invokeUnchecked(undefined, scanBindings, ['Status: Active', STATUS_RULES, true]),
		)
		expect(isInterpretError(invalidOptionErr) && invalidOptionErr.code === 'OPTIONS').toBe(true)

		const badTabErr = captureError(() => scanBindings('Status: Active', STATUS_RULES, { tab: -1 }))
		expect(isInterpretError(badTabErr) && badTabErr.code === 'OPTIONS').toBe(true)

		const badInputErr = captureError(() =>
			invokeUnchecked(undefined, scanBindings, [42, STATUS_RULES]),
		)
		expect(isInterpretError(badInputErr) && badInputErr.code === 'OPTIONS').toBe(true)

		const badRulesErr = captureError(() =>
			invokeUnchecked(undefined, scanBindings, ['Status: Active', {}]),
		)
		expect(isInterpretError(badRulesErr) && badRulesErr.code === 'OPTIONS').toBe(true)

		const dupLabelErr = captureError(() =>
			scanBindings('Status: Active', [
				{
					entity: 'first',
					aliases: ['shared'],
					field: 'first',
					values: [{ value: 'yes', aliases: [] }],
				},
				{
					entity: 'second',
					aliases: ['shared'],
					field: 'second',
					values: [{ value: 'no', aliases: [] }],
				},
			]),
		)
		expect(isInterpretError(dupLabelErr) && dupLabelErr.code === 'OPTIONS').toBe(true)

		const dupTokenErr = captureError(() =>
			scanBindings('Status: Active', [
				{
					entity: 'status',
					aliases: [],
					field: 'status',
					values: [
						{ value: 'active', aliases: ['same'] },
						{ value: 'inactive', aliases: ['same'] },
					],
				},
			]),
		)
		expect(isInterpretError(dupTokenErr) && dupTokenErr.code === 'OPTIONS').toBe(true)

		const malformedRuleErr = captureError(() =>
			invokeUnchecked(undefined, scanBindings, ['Status: Active', [null]]),
		)
		expect(isInterpretError(malformedRuleErr) && malformedRuleErr.code === 'OPTIONS').toBe(true)

		const incompleteRuleErr = captureError(() =>
			invokeUnchecked(undefined, scanBindings, ['Status: Active', [{ entity: 'status' }]]),
		)
		expect(isInterpretError(incompleteRuleErr) && incompleteRuleErr.code === 'OPTIONS').toBe(true)

		const dupEntityErr = captureError(() =>
			scanBindings('Status: Active', [
				{
					entity: 'status',
					aliases: ['primary'],
					field: 'status',
					values: [{ value: 'active', aliases: [] }],
				},
				{
					entity: 'status',
					aliases: ['secondary'],
					field: 'status',
					values: [{ value: 'inactive', aliases: [] }],
				},
			]),
		)
		expect(isInterpretError(dupEntityErr) && dupEntityErr.code === 'OPTIONS').toBe(true)
	})

	it('scans paragraph, list entry, single-cell table, struck clauses, mixed tables, and tight non-inline struck bounds', () => {
		const inlineSourcesDoc = [
			'Status = Active',
			'',
			'- Mode: Auto',
			'',
			'| Flagged: Yes |',
			'| --- |',
		].join('\n')
		expect(
			scanBindings(inlineSourcesDoc, STATUS_RULES).map((entry) => [
				entry.form,
				entry.entity,
				entry.value,
			]),
		).toEqual([
			['inline', 'status', 'active'],
			['inline', 'mode', 'auto'],
			['inline', 'flagged', true],
		])

		const struckFirstClause = 'Mode: ~~Auto~~; Status: Active'
		const struckClauseBindings = scanBindings(struckFirstClause, STATUS_RULES)
		expect(
			struckClauseBindings.map((entry) => ({
				entity: entry.entity,
				value: entry.value,
				keyRaw: struckFirstClause.slice(entry.key.start, entry.key.end),
				matchRaw: struckFirstClause.slice(entry.match.start, entry.match.end),
			})),
		).toEqual([{ entity: 'status', value: 'active', keyRaw: 'Status', matchRaw: 'Active' }])

		const mixedTable = [
			'| Category | 2023 | Mode |',
			'| --- | --- | --- |',
			'| Status | Active | Auto |',
		].join('\n')
		expect(
			scanBindings(mixedTable, STATUS_RULES).map((entry) => [
				entry.entity,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['status', '2023', 'active'],
			['mode', undefined, 'auto'],
		])

		const struckCardDoc = 'Mode\n~~Auto~~ Manual'
		const struckCardBindings = scanBindings(struckCardDoc, STATUS_RULES)
		expect(struckCardBindings).toHaveLength(1)
		expect(
			struckCardBindings[0] === undefined
				? undefined
				: struckCardDoc.slice(struckCardBindings[0].match.start, struckCardBindings[0].match.end),
		).toBe('Manual')

		const struckRotatedDoc = '~~Auto~~ Manual -- Mode'
		const struckRotatedBindings = scanBindings(struckRotatedDoc, STATUS_RULES)
		expect(struckRotatedBindings).toHaveLength(1)
		expect(
			struckRotatedBindings[0] === undefined
				? undefined
				: struckRotatedDoc.slice(
						struckRotatedBindings[0].match.start,
						struckRotatedBindings[0].match.end,
					),
		).toBe('Manual')

		const uniqueBandBindingsDoc = [
			'| Metric | 2023 | 2024 |',
			'| --- | --- | --- |',
			'| State | Disabled | Active |',
			'| Phase Two | 2025 | 2026 |',
			'| State | Active | Disabled |',
		].join('\n')
		expect(
			scanBindings(uniqueBandBindingsDoc, STATUS_RULES).map((entry) => [
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['state', '2023', 'inactive'],
			['state', '2024', 'active'],
			['state', '2025', 'active'],
			['state', '2026', 'inactive'],
		])

		const duplicateBandBindingsDoc = [
			'| Metric | 2023 | 2024 |',
			'| --- | --- | --- |',
			'| State | Disabled | Active |',
			'| Phase Two | 2025 | 2025 |',
			'| State | Active | Disabled |',
		].join('\n')
		expect(
			scanBindings(duplicateBandBindingsDoc, STATUS_RULES).map((entry) => [
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['state', '2023', 'inactive'],
			['state', '2024', 'active'],
			['state', undefined, 'active'],
			['state', undefined, 'inactive'],
		])

		const abbrevBindingRules = [
			{
				entity: 'status',
				aliases: ['st'],
				field: 'status',
				values: [{ value: 'active', aliases: ['on'] }],
			},
			{
				entity: 'mode',
				aliases: [],
				field: 'mode',
				values: [{ value: 'auto', aliases: ['automatic'] }],
			},
		]
		const abbrevBindingDoc = [
			'| Metric | 2025 | Mode. | St. |',
			'| --- | --- | --- | --- |',
			'| St. | On | Auto | Auto |',
			'| Batch | Off | Auto | On |',
			'| State value. | On | Auto | Auto |',
		].join('\n')
		expect(
			scanBindings(abbrevBindingDoc, abbrevBindingRules).map((entry) => [
				entry.entity,
				entry.label,
				entry.column?.label,
				entry.value,
			]),
		).toEqual([
			['status', 'st', '2025', 'active'],
			['status', 'st', undefined, 'active'],
		])
	})

	it('keeps warm singletons isolated and preserves parity across repeated compiler scans', () => {
		const overLimit = '1 '.repeat(INTERPRET_TEXT_LIMIT)
		expect(captureError(() => scanNumbers(overLimit))).toMatchObject({ code: 'TEXT_LIMIT' })
		expect(
			captureError(() => invokeUnchecked(undefined, scanNumbers, ['10', { bad: true }])),
		).toMatchObject({
			code: 'OPTIONS',
		})
		const numSample = 'Income $12,500 and -4.5% over 30 days'
		const firstNumbers = scanNumbers(numSample, { signed: true, units: ['days'] })
		const secondNumbers = scanNumbers(numSample, { signed: true, units: ['days'] })
		expect(firstNumbers).toEqual(secondNumbers)
		expect(scanNumbers('50', { signed: false }).map((n) => n.value)).toEqual([50])
		expect(scanNumbers('-50', { signed: false }).map((n) => n.unreadable)).toEqual(['undeclared'])

		const tableDoc = [
			'| Metric | 2025 | 2026 |',
			'| --- | --- | --- |',
			'| Revenue | $1,200 | $1,500 |',
			'| Margin | 12.5% | 14.0% |',
		].join('\n')
		expect(scanDeclarations(tableDoc, { signed: true, interrupted: true })).toEqual(
			scanDeclarations(tableDoc, { signed: true, interrupted: true }),
		)

		const pairDoc = 'Summary: Age: 34; Limit: $25,000; Rate: 5.5%'
		const pairFirst = scanDeclarations(pairDoc, { signed: true, interrupted: true })
		const pairSecond = scanDeclarations(pairDoc, { signed: true, interrupted: true })
		expect(pairFirst).toEqual(pairSecond)
		expect(pairFirst.map((d) => [d.label, d.value])).toEqual([
			['age', 34],
			['limit', 25000],
			['rate', 5.5],
		])

		const def = createLogicalDefinition('loan', 'Loan', [
			createRule('adult', [createAtom('age', 'from', 18)], createAtom('approved', 'equals', true), {
				name: 'Adult',
			}),
		])
		const reasonResult = createLogicalReasoner().reason({ age: 25 }, def)
		const narrated = renderAccount(createNarrator().narrate(def, reasonResult))
		expect(scanAccountNarration(narrated, def, reasonResult)).toEqual(
			scanAccountNarration(narrated, def, reasonResult),
		)
	})
})
