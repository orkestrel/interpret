import {
	NumberReader,
	scanNumbers,
	readNumbersContract,
	INTERPRET_TEXT_LIMIT,
	READER_SHAPES,
	InterpretError,
	isInterpretError,
} from '@src/core'
import { captureError } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import type { ScanLoad } from '../../setup.js'
import {
	ADMITTED_NUMBERS,
	buildScanLoad,
	computeLineDigest,
	computeScanDigest,
	renderScanCorpus,
	SCAN_SPACES,
	STICKY_READINGS,
	UNDECLARED_TOKENS,
	WHOLE_NUMBER_FORMS,
} from '../../setup.js'

describe('scanNumbers — shared reader shapes', () => {
	it.each(STICKY_READINGS)(
		'reads %s the same on every scan and leaves the shapes at rest',
		(text) => {
			const first = scanNumbers(text)
			scanNumbers(STICKY_READINGS.join(' '))
			expect(scanNumbers(text)).toEqual(first)
			expect(
				[READER_SHAPES.currency, READER_SHAPES.digit, READER_SHAPES.word].map(
					(shape) => shape.lastIndex,
				),
			).toEqual([0, 0, 0])
		},
	)
})

describe('scanNumbers — declared digit tokens', () => {
	it('enforces the published UTF-16 text limit at the reader', () => {
		expect(scanNumbers(' '.repeat(INTERPRET_TEXT_LIMIT - 1) + '3')[0]?.value).toBe(3)
		expect(() => scanNumbers(' '.repeat(INTERPRET_TEXT_LIMIT) + '3')).toThrow(
			new InterpretError('TEXT_LIMIT', `Text exceeds ${INTERPRET_TEXT_LIMIT} UTF-16 units`),
		)
	})
	it('checks a long run whole, including a digit after another script', () => {
		const word = 'ж'.repeat(65535)
		expect(scanNumbers(word)).toEqual([])
		expect(scanNumbers(`${word}3`)).toMatchObject([
			{ raw: `${word}3`, start: 0, end: 65536, unreadable: 'undeclared' },
		])
	})
	it('keeps undeclared tokens whole after a separate digit token', () => {
		const text = '555 123-4567'
		expect(scanNumbers(text)).toMatchObject([
			{ raw: '555', value: 555, start: 0, end: 3 },
			{ raw: '123-4567', unreadable: 'undeclared', start: 4, end: 12 },
		])
	})
	it.each(['.', '!', '?', ';', ',', ':'])('admits trailing sentence punctuation %s', (mark) => {
		expect(scanNumbers(`3${mark}`)[0]).toMatchObject({ raw: '3', value: 3, start: 0, end: 1 })
	})
	it.each(UNDECLARED_TOKENS)('refuses the whole undeclared token %s', (text) => {
		const numbers = scanNumbers(text)
		expect(numbers).toHaveLength(1)
		expect(numbers[0]).toMatchObject({
			raw: text,
			start: 0,
			end: text.length,
			unreadable: 'undeclared',
		})
		expect(numbers[0]?.value).toBeUndefined()
	})
	it.each(ADMITTED_NUMBERS)('retains the declared control %s', (text, value) => {
		expect(scanNumbers(text).map((number) => number.value)).toEqual([value])
		expect(scanNumbers(text)[0]?.unreadable).toBeUndefined()
	})
})

describe('scanNumbers — whole numeric forms', () => {
	it.each(WHOLE_NUMBER_FORMS)('reads "%s" whole or unreadable', (text, value) => {
		const numbers = scanNumbers(text)
		expect(numbers.length).toBeGreaterThan(0)
		expect(numbers.map((number) => number.value)).toEqual(numbers.map(() => value))
		expect(numbers.every((number) => number.unreadable !== undefined)).toBe(value === undefined)
		expect(numbers.length === 1 || value === undefined).toBe(true)
	})
})

// The number reader: every number with its span and what the words around it say, read exactly
// or not at all. It assigns nothing to a field, so these read the number and nothing further.

describe('scanNumbers — what reads to a value', () => {
	it.each<[string, number]>([
		['$350,000', 350000],
		['6.25%', 6.25],
		['.5', 0.5],
		['75k', 75000],
		['401k', 401000],
		['$1.2M', 1200000],
		['$2b', 2000000000],
		['250 grand', 250000],
		['3 thousand', 3000],
		['three hundred thousand dollars', 300000],
		['six and a half percent', 6.5],
		['2 and a quarter', 2.25],
		['two hundred and fifty', 250],
		['twenty-five dollars', 25],
		['a dozen', 12],
		['half a million', 500000],
		['half a dozen', 6],
		['a quarter million', 250000],
		['a quarter of a million', 250000],
		['a hundred', 100],
		['three point five', 3.5],
	])('reads "%s" as %d', (text, value) => {
		const [number] = scanNumbers(text)
		expect(number?.value).toBe(value)
		expect(number?.unreadable).toBeUndefined()
	})

	it('says what a number measures', () => {
		expect(scanNumbers('$5')[0]?.money).toBe(true)
		expect(scanNumbers('5 dollars')[0]?.money).toBe(true)
		expect(scanNumbers('5 usd')[0]?.money).toBe(true)
		expect(scanNumbers('5%')[0]?.percent).toBe(true)
		expect(scanNumbers('5 percent')[0]?.percent).toBe(true)
		expect(scanNumbers('5 per cent')[0]?.percent).toBe(true)
		expect(scanNumbers('5k')[0]?.scaled).toBe(true)
		expect(scanNumbers('five')[0]?.word).toBe(true)
		expect(scanNumbers('5')[0]?.money).toBeUndefined()
		expect(scanNumbers('5')[0]?.word).toBeUndefined()
	})

	it.each<[string, string | undefined]>([
		['40 hours', 'hour'],
		['40hrs', undefined],
		['40kg', undefined],
		['5 kilograms', 'kg'],
		['950 sqft', 'sqft'],
		['500km', undefined],
	])('reports the admitted unit for "%s" as %s', (text, unit) => {
		expect(scanNumbers(text)[0]?.unit).toBe(unit)
	})

	it('binds no unit to a word that is not one', () => {
		expect(Object.hasOwn(scanNumbers('40 guests')[0] ?? {}, 'unit')).toBe(false)
	})
})

describe('scanNumbers — what cannot be read exactly', () => {
	it('marks exponent notation unreadable without exposing a foreign exponent fragment', () => {
		const numbers = scanNumbers('1e3')
		expect(numbers).toHaveLength(1)
		expect(numbers[0]?.unreadable).toBeDefined()
	})

	it('marks unsupported stacked word scales unreadable', () => {
		const numbers = scanNumbers('one thousand million')
		expect(numbers).toHaveLength(1)
		expect(numbers[0]?.unreadable).toBeDefined()
	})

	it('marks a scale result changed by rounding unreadable', () => {
		const numbers = scanNumbers('0.0000000001k')
		expect(numbers).toHaveLength(1)
		expect(numbers[0]?.unreadable).toBeDefined()
	})

	it.each<[string, string]>([
		['1.2m', 'undeclared'],
		['20s', 'undeclared'],
		['six figures', 'shorthand'],
		['twelve fifty', 'spoken'],
		['two fifty', 'spoken'],
		['€200,000', 'undeclared'],
		['£50', 'undeclared'],
		['200 euros', 'foreign currency'],
		['200.000', 'grouping'],
		['1,20,000', 'undeclared'],
		['a few thousand', 'loose'],
		['a couple hundred', 'loose'],
		['a couple', 'loose'],
		['several', 'loose'],
		['12 to 18', 'range'],
		['12-18', 'undeclared'],
		['5 or 6', 'range'],
		['between 5 and 6', 'range'],
		['20 x 30', 'dimensions'],
		['50 by 60', 'dimensions'],
		['1/2', 'undeclared'],
		['2½', 'undeclared'],
		['half a cup', 'fraction'],
		['twice a week', 'frequency'],
		['-5', 'undeclared'],
		['9007199254740993', 'overflow'],
		['1'.repeat(400), 'overflow'],
	])('marks "%s" unreadable as %s', (text, reason) => {
		const [number] = scanNumbers(text)
		expect(number?.unreadable).toBe(reason)
	})

	it('holds no value it could not read exactly', () => {
		expect(scanNumbers('9007199254740993')[0]?.value).toBeUndefined()
		expect(scanNumbers('a couple')[0]?.value).toBeUndefined()
		expect(scanNumbers('1/2')[0]?.value).toBeUndefined()
	})

	it('marks both numbers of a pair, because together they state no one value', () => {
		const pair = scanNumbers('12 to 18')
		expect(pair.map((number) => number.unreadable)).toEqual(['range', 'range'])
	})
})

describe('scanNumbers — what belongs to no quantity', () => {
	it.each<[string, string | undefined]>([
		['in 2019', 'year'],
		['June 14', 'date'],
		['14 June', 'date'],
		['2024-01-02', undefined],
		['3/14/2024', undefined],
		['5pm', undefined],
		['5 pm', 'time'],
		['5:30', undefined],
		['555-0142', undefined],
		['555-123-4567', undefined],
		['call me at 5551234', 'phone'],
		['a 403(b)', undefined],
		['14th', undefined],
		['#12', undefined],
		['v2', undefined],
		['age 34', 'age'],
		["I'm 34", 'age'],
		['I am 34', 'age'],
		['I m 34', 'age'],
		['he is 34', 'age'],
		['she is 34', 'age'],
		['he s 34', 'age'],
		['she s 34', 'age'],
		['34 years old', 'age'],
		['3 years ago', 'past'],
		['every 2 weeks', 'period'],
		['NY 10001', 'zip'],
		['145 Main Street', 'address'],
	])('reports foreign classification %s for "%s"', (text, foreign) => {
		const number = scanNumbers(text).at(-1)
		expect(number?.foreign).toBe(foreign)
		expect(foreign !== undefined || number?.unreadable === 'undeclared').toBe(true)
	})

	it('reads a value a word introduces as a reference, and names the word', () => {
		const [number] = scanNumbers('invoice 7731')
		expect(number?.reference).toBe('invoice')
		expect(number?.value).toBe(7731)
	})

	it('says a year-like number may be one, and leaves it a quantity with a head noun', () => {
		expect(scanNumbers('2019 dollars')[0]?.foreign).toBeUndefined()
		expect(scanNumbers('2019 guests')[0]?.yearish).toBe(true)
	})

	it('says a long digit run may be a phone number', () => {
		expect(scanNumbers('5551234567')[0]?.phone).toBe(true)
	})
})

describe('scanNumbers — what the words around it say', () => {
	it.each([
		'about 40',
		'around 40',
		'roughly 40',
		'up to 40',
		'at least 40',
		'40 or so',
		'40ish',
		'maybe 40',
		'I think 40',
	])('marks "%s" as hedged', (text) => {
		expect(scanNumbers(text)[0]?.hedged).toBe(true)
	})

	it('leaves a plain statement unhedged', () => {
		expect(scanNumbers('40 guests')[0]?.hedged).toBeUndefined()
	})

	it.each([
		'last 5 hours',
		'not 5',
		'in 3 months',
		'been 5',
		'actually 5',
		'sorry, 5',
		'used to be 5',
		'make that 5',
	])('marks "%s" as suspect', (text) => {
		expect(scanNumbers(text)[0]?.suspect).toBe(true)
	})

	it('leaves a verb "last" and a put-in count unsuspected', () => {
		expect(scanNumbers("it'll last 5 hours")[0]?.suspect).toBeUndefined()
		expect(scanNumbers('put in 60 hours')[0]?.suspect).toBeUndefined()
		expect(scanNumbers('sorry to ask, 5')[0]?.suspect).toBeUndefined()
	})

	it('marks a sentence that holds a change word, and only that sentence', () => {
		const numbers = scanNumbers('It was 5. The rent is 6.')
		expect(numbers.map((number) => number.changed === true)).toEqual([true, false])
	})

	it('marks a rate over a period the message also counts', () => {
		const [rate] = scanNumbers('40 hours a week for 2 weeks')
		expect(rate?.composite).toBe(true)
		expect(scanNumbers('40 hours a week')[0]?.composite).toBeUndefined()
	})

	it('marks a sentence a composite cue sits in', () => {
		expect(scanNumbers('double 5')[0]?.composite).toBe(true)
	})

	it('counts sentences and segments', () => {
		const numbers = scanNumbers('5, and 6. Then 7')
		expect(numbers.map((number) => number.sentence)).toEqual([0, 0, 1])
		expect(numbers[1]?.segment).toBeGreaterThan(numbers[0]?.segment ?? 0)
	})

	it("reads no sentence end from an abbreviation's dot", () => {
		const numbers = scanNumbers('5 hrs. and 6 kg')
		expect(numbers.map((number) => number.sentence)).toEqual([0, 0])
	})
})

describe('scanNumbers — spans', () => {
	it.each<[string, string]>([
		['pay $5 now', '$5'],
		['pay 5% now', '5%'],
		['pay 5k now', '5k'],
		['pay five dollars now', 'five dollars'],
		['pay three hundred now', 'three hundred'],
		['pay 2 and a half now', '2 and a half'],
		['call 555-0142 now', '555-0142'],
	])('slices the span from "%s" as %s', (text, span) => {
		const [number] = scanNumbers(text)
		expect(text.slice(number?.start, number?.end)).toBe(span)
	})

	it('indexes the text as given, across what it normalizes', () => {
		const text = 'it’s 5–ish — $7'
		const numbers = scanNumbers(text)
		expect(numbers.map((number) => text.slice(number.start, number.end))).toEqual(['5–ish', '$7'])
	})
})

describe('scanNumbers — total on anything', () => {
	it('reads nothing from a text with no number', () => {
		expect(scanNumbers('')).toEqual([])
		expect(scanNumbers('   \n ')).toEqual([])
		expect(scanNumbers('no numbers here, thanks')).toEqual([])
	})

	it.each(['constructor 5', 'toString 5', '__proto__ 5', 'hasOwnProperty 5', 'valueOf'])(
		'reads no prototype member as a word from "%s"',
		(text) => {
			const numbers = scanNumbers(text)
			expect(numbers.every((number) => number.value === 5)).toBe(true)
		},
	)

	it('reads a long text of number words without walking it again for each', () => {
		const count = Math.floor(INTERPRET_TEXT_LIMIT / 'one x '.length)
		const numbers = scanNumbers('one x '.repeat(count))
		expect(numbers).toHaveLength(count)
	})

	it('reads a long run of counted periods without comparing each to all', () => {
		const count = Math.floor(INTERPRET_TEXT_LIMIT / '5 hours a week for 2 weeks '.length)
		const numbers = scanNumbers('5 hours a week for 2 weeks '.repeat(count))
		expect(numbers.filter((number) => number.composite === true)).toHaveLength(count)
	})

	it('reads a long single cardinal', () => {
		const numbers = scanNumbers('one '.repeat(Math.floor(INTERPRET_TEXT_LIMIT / 'one '.length)))
		expect(numbers).toHaveLength(1)
		expect(numbers[0]?.unreadable).toBe('spoken')
	})
})

describe('scanNumbers — the contract', () => {
	it('publishes the one-word phone mark through the reader contract', () => {
		const numbers = scanNumbers('5551234567')
		expect(numbers[0]).toMatchObject({ phone: true })
		expect(Object.hasOwn(numbers[0] ?? {}, 'phoneLike')).toBe(false)
		expect(readNumbersContract.is(numbers)).toBe(true)
	})

	const samples = [
		'$350,000 at 6.25% over 30 years',
		'a few thousand, twelve fifty, 12 to 18, €5',
		'in 2019, call 555-0142, about 40 hours a week for 2 weeks',
		'9007199254740993 and 1/2',
	]

	it.each(samples)('passes its contract for values read from "%s"', (text) => {
		expect(readNumbersContract.audit(scanNumbers(text))).toEqual([])
		expect(readNumbersContract.is(scanNumbers(text))).toBe(true)
	})

	it('never holds a value that is not a finite number', () => {
		const values = samples.flatMap((text) =>
			scanNumbers(text).flatMap((number) => number.value ?? []),
		)
		expect(values.length).toBeGreaterThan(0)
		expect(values.filter((value) => !Number.isFinite(value))).toEqual([])
	})

	it('scales decimals in exact base-10 arithmetic, guards cardinal order, and strips balanced delimiters', () => {
		for (let whole = 0; whole <= 9; whole += 1) {
			for (let cents = 1; cents <= 99; cents += 1) {
				const i = whole * 100 + cents
				const frac = `$${String(whole)}.${String(cents).padStart(2, '0')} million`
				expect(scanNumbers(frac)[0]?.value).toBe(i * 10_000)
			}
		}
		expect(scanNumbers('0.0000000001 thousand')[0]?.unreadable).toBe('precision')
		expect(scanNumbers('five hundred hundred')[0]?.unreadable).toBe('joined')
		expect(scanNumbers('two thousand three thousand')[0]?.unreadable).toBe('joined')
		expect(scanNumbers('amount:50000').map((entry) => entry.value)).toEqual([50000])
		expect(scanNumbers('(amount 50000, years 3)').map((entry) => entry.value)).toEqual([50000, 3])
		expect(scanNumbers('amount **50000**').map((entry) => entry.value)).toEqual([50000])
		expect(scanNumbers('amount `50000`').map((entry) => entry.value)).toEqual([50000])
		expect(scanNumbers('6-battery')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('5:30')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('a 403(b)')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('five dozen dozen')[0]?.unreadable).toBe('joined')
		expect(scanNumbers('two dozen three dozen')[0]?.unreadable).toBe('joined')
		expect(scanNumbers('two thousand k')[0]?.unreadable).toBe('joined')
		expect(scanNumbers('amount:$50000')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('amount=USD50000')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('urn:isbn:978014')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('amount (50000')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('amount 50000)')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('(amount 50000]')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('[amount 50000)')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('amount **50000**)')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('(rate 5%)')[0]).toMatchObject({ value: 5, percent: true })
		expect(scanNumbers('(rate:5%)')[0]).toMatchObject({ value: 5, percent: true })
		expect(scanNumbers('rate **5%**')[0]).toMatchObject({ value: 5, percent: true })
		expect(scanNumbers('rate `5%`')[0]).toMatchObject({ value: 5, percent: true })
	})

	it('marks currency-plus-percent conflicts undeclared and populates additive bound and dimension marks', () => {
		expect(scanNumbers('$5%')[0]).toMatchObject({ raw: '$5%', unreadable: 'undeclared' })
		expect(scanNumbers('$5 percent')[0]).toMatchObject({ unreadable: 'undeclared' })

		expect(scanNumbers('at least 50000')[0]?.bound).toEqual({
			relation: 'from',
			minimum: 50000,
		})
		expect(scanNumbers('amount 50000, and up')[0]).toMatchObject({
			value: 50000,
			hedged: true,
			bound: { relation: 'from', minimum: 50000 },
		})
		expect(scanNumbers('over 3pm')[0]?.bound).toBeUndefined()
		expect(scanNumbers('over 3 hours')[0]?.bound).toBeUndefined()
		expect(scanNumbers('more than 3 hours')[0]).toMatchObject({
			value: 3,
			unit: 'hour',
			dimension: 'duration',
			bound: { relation: 'above', minimum: 3 },
		})
		expect(scanNumbers('between 10 and 20')[0]).toMatchObject({
			unreadable: 'range',
			bound: { relation: 'between', minimum: 10, maximum: 20 },
		})
		expect(scanNumbers('10 to 20')[0]).toMatchObject({
			unreadable: 'range',
			bound: { relation: 'between', minimum: 10, maximum: 20 },
		})
		expect(scanNumbers('8 hours to 33 hours')).toMatchObject([
			{
				raw: '8',
				unit: 'hour',
				dimension: 'duration',
				unreadable: 'range',
				bound: { relation: 'between', minimum: 8, maximum: 33 },
			},
			{ raw: '33', unit: 'hour', dimension: 'duration', unreadable: 'range' },
		])
		expect(scanNumbers('between 8 hours and 33 hours')).toMatchObject([
			{
				raw: '8',
				unit: 'hour',
				dimension: 'duration',
				unreadable: 'range',
				bound: { relation: 'between', minimum: 8, maximum: 33 },
			},
			{ raw: '33', unit: 'hour', dimension: 'duration', unreadable: 'range' },
		])
		expect(
			scanNumbers('5 hours and 30 minutes').every((entry) => entry.unreadable === undefined),
		).toBe(true)
		expect(scanNumbers('5) 14934')).toMatchObject([
			{ raw: '5', value: 5, start: 0, end: 1, foreign: 'list' },
			{ raw: '14934', value: 14934, start: 3, end: 8 },
		])
		expect(scanNumbers('  12) item (note)\n5) 42')).toMatchObject([
			{ raw: '12', value: 12, foreign: 'list' },
			{ raw: '5', value: 5, foreign: 'list' },
			{ raw: '42', value: 42 },
		])
		expect(scanNumbers('5) 14934')[0]?.unreadable).toBeUndefined()
		expect(scanNumbers('5)')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('5)\n14934')).toMatchObject([
			{ raw: '5', value: 5, foreign: 'list' },
			{ raw: '14934', value: 14934 },
		])
		expect(scanNumbers('3.')[0]).toMatchObject({ raw: '3', value: 3, start: 0, end: 1 })
		expect(scanNumbers('$500')[0]?.dimension).toBe('currency')
		expect(scanNumbers('6%')[0]?.dimension).toBe('ratio')
	})

	it('gives the lower number of a range the dimension its upper number states', () => {
		for (const [text, dimension] of [
			['between 5 and 10 kg', 'mass'],
			['3 to 4 kg', 'mass'],
			['3 to 4kg', 'mass'],
			['5 to $10', 'currency'],
			['5 to 10%', 'ratio'],
		] as const) {
			const [lower, upper, ...rest] = scanNumbers(text, { units: ['kg'] })
			expect(rest).toEqual([])
			expect(lower?.bound?.relation).toBe('between')
			expect(upper?.dimension).toBe(dimension)
			expect(lower?.dimension).toBe(upper?.dimension)
			expect(lower).not.toHaveProperty('unit')
		}
		expect(
			[
				'between 10 and 20',
				'10 to 20',
				'8 hours to 33 hours',
				'between 8 hours and 33 hours',
				'5 or 10 kg',
				'between 10 and 5 kg',
				'20 x 30',
			].map((text) => scanNumbers(text).map((entry) => [entry.unit, entry.dimension])),
		).toEqual([
			[
				[undefined, undefined],
				[undefined, undefined],
			],
			[
				[undefined, undefined],
				[undefined, undefined],
			],
			[
				['hour', 'duration'],
				['hour', 'duration'],
			],
			[
				['hour', 'duration'],
				['hour', 'duration'],
			],
			[
				[undefined, undefined],
				['kg', 'mass'],
			],
			[
				[undefined, undefined],
				['kg', 'mass'],
			],
			[
				[undefined, undefined],
				[undefined, undefined],
			],
		])
	})
})

describe('scanNumbers — declared attached units and signed literals', () => {
	it('keeps strict defaults unchanged when no options are passed', () => {
		for (const sample of [
			'8.4m',
			'8-hour',
			'21442kg',
			'6.5°C',
			'4.3celsius',
			'72dB',
			'450sqm',
			'-0.8',
			'+5',
		]) {
			expect(scanNumbers(sample)[0]?.unreadable).toBe('undeclared')
			expect(scanNumbers(sample)[0]?.value).toBeUndefined()
		}
		expect(scanNumbers('8.4 m')[0]?.unreadable).toBe('shorthand')
	})

	it('admits declared attached units and space-separated shorthand when declared', () => {
		expect(scanNumbers('8.4m', { units: ['m'] })[0]).toMatchObject({
			raw: '8.4m',
			value: 8.4,
			unit: 'm',
		})
		expect(scanNumbers('140m', { units: ['m'] })[0]).toMatchObject({
			raw: '140m',
			value: 140,
			unit: 'm',
		})
		expect(scanNumbers('10M', { units: ['m'] })[0]).toMatchObject({
			raw: '10M',
			value: 10,
			unit: 'm',
		})
		expect(scanNumbers('8.4 m', { units: ['m'] })[0]).toMatchObject({
			raw: '8.4 m',
			value: 8.4,
			unit: 'm',
		})
		expect(scanNumbers('21442kg', { units: ['kg'] })[0]).toMatchObject({
			raw: '21442kg',
			value: 21442,
			unit: 'kg',
			dimension: 'mass',
		})
		expect(scanNumbers('21442kg', { units: ['kilogram'] })[0]).toMatchObject({
			raw: '21442kg',
			value: 21442,
			unit: 'kilogram',
			dimension: 'mass',
		})
		expect(scanNumbers('6.5°C', { units: ['°c'] })[0]).toMatchObject({
			raw: '6.5°C',
			value: 6.5,
			unit: '°c',
			dimension: 'temperature',
		})
		expect(scanNumbers('6.5°C', { units: ['celsius'] })[0]).toMatchObject({
			raw: '6.5°C',
			value: 6.5,
			unit: 'celsius',
			dimension: 'temperature',
		})
		expect(scanNumbers('4.3celsius', { units: ['celsius'] })[0]).toMatchObject({
			raw: '4.3celsius',
			value: 4.3,
			unit: 'celsius',
			dimension: 'temperature',
		})
		expect(scanNumbers('72dB', { units: ['dB'] })[0]).toMatchObject({
			raw: '72dB',
			value: 72,
			unit: 'db',
		})
		expect(scanNumbers('450sqm', { units: ['sqm'] })[0]).toMatchObject({
			raw: '450sqm',
			value: 450,
			unit: 'sqm',
		})
	})

	it('admits hyphenated declared units and keeps currency scaling intact', () => {
		const options = { units: ['hour', 'month', 'year', 'meter', 'point', 'm'] }
		expect(scanNumbers('8-hour', options)[0]).toMatchObject({
			raw: '8-hour',
			value: 8,
			unit: 'hour',
			dimension: 'duration',
		})
		expect(scanNumbers('8-hours', options)[0]).toMatchObject({
			raw: '8-hours',
			value: 8,
			unit: 'hour',
			dimension: 'duration',
		})
		expect(scanNumbers('24-month', options)[0]).toMatchObject({
			raw: '24-month',
			value: 24,
			unit: 'month',
			dimension: 'duration',
		})
		expect(scanNumbers('7-year', options)[0]).toMatchObject({
			raw: '7-year',
			value: 7,
			unit: 'year',
			dimension: 'duration',
		})
		expect(scanNumbers('44-meter', options)[0]).toMatchObject({
			raw: '44-meter',
			value: 44,
			unit: 'meter',
			dimension: 'length',
		})
		expect(scanNumbers('588-point', options)[0]).toMatchObject({
			raw: '588-point',
			value: 588,
			unit: 'point',
		})
		expect(scanNumbers('$10M', options)[0]).toMatchObject({
			raw: '$10M',
			value: 10_000_000,
			money: true,
			scaled: true,
		})
		expect(scanNumbers('$10M', options)[0]?.unit).toBeUndefined()
	})

	it('admits signed literals when signed is true and combines with declared units', () => {
		expect(scanNumbers('-0.8', { signed: true })[0]).toMatchObject({
			raw: '-0.8',
			value: -0.8,
		})
		expect(scanNumbers('+5', { signed: true })[0]).toMatchObject({
			raw: '+5',
			value: 5,
		})
		expect(scanNumbers('-0', { signed: true })[0]?.value).toBe(0)
		const temp = scanNumbers('-4.5°C', { signed: true, units: ['°c'] })
		expect(temp[0]).toMatchObject({
			raw: '-4.5°C',
			value: -4.5,
			unit: '°c',
			dimension: 'temperature',
		})
		expect(readNumbersContract.is(temp)).toBe(true)
	})

	it('prefers declared units over glued scales when non-money and admits signed key-value pairs', () => {
		expect(scanNumbers('300k', { units: ['k'] })[0]).toMatchObject({
			raw: '300k',
			value: 300,
			unit: 'k',
		})
		expect(scanNumbers('300k', { units: ['k'] })[0]?.scaled).toBeUndefined()
		expect(scanNumbers('$300k', { units: ['k'] })[0]).toMatchObject({
			raw: '$300k',
			value: 300_000,
			money: true,
			scaled: true,
		})
		expect(scanNumbers('$300k', { units: ['k'] })[0]?.unit).toBeUndefined()
		expect(scanNumbers('300k')[0]).toMatchObject({
			value: 300_000,
			scaled: true,
		})

		expect(scanNumbers('temp:-4.5°C', { signed: true, units: ['°c'] })[0]).toMatchObject({
			raw: '-4.5°C',
			value: -4.5,
			unit: '°c',
			dimension: 'temperature',
		})
		expect(scanNumbers('delta=-0.8', { signed: true })[0]).toMatchObject({
			raw: '-0.8',
			value: -0.8,
		})
		expect(scanNumbers('delta=+5', { signed: true })[0]).toMatchObject({
			raw: '+5',
			value: 5,
		})
		expect(scanNumbers('delta=-0.8')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('delta:--5', { signed: true })[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('temp:-$5', { signed: true })[0]?.unreadable).toBe('undeclared')
	})

	it('leaves singular "figure" readable while marking "six figures" as shorthand', () => {
		expect(scanNumbers('610 figure')[0]).toMatchObject({
			raw: '610',
			value: 610,
		})
		expect(scanNumbers('610 figure')[0]?.unreadable).toBeUndefined()
		expect(scanNumbers('six figures')[0]?.unreadable).toBe('shorthand')
	})

	it('keeps undeclared forms undeclared even when units and signed are enabled', () => {
		const options = { units: ['m', 'kg', 'hour'], signed: true }
		for (const sample of [
			'6-battery',
			'555-0142',
			'12-18',
			'A12',
			'3xyz',
			'3EUR',
			'5-',
			'--5',
			'+-5',
			'-$5',
			'$-5',
		]) {
			expect(scanNumbers(sample, options)[0]?.unreadable).toBe('undeclared')
		}
	})

	it('throws InterpretError(OPTIONS) on malformed NumberScanOptions', () => {
		const invalidInputs: readonly unknown[] = [
			null,
			42,
			{ extra: true },
			{ units: 'm' },
			{ units: [''] },
			{ units: ['   '] },
			{ units: ['...'] },
			{ units: ['a b'] },
			{ units: ['m2'] },
			{ units: [42] },
			{ signed: 'yes' },
		]
		for (const input of invalidInputs) {
			const thrown = captureError(() => {
				Reflect.apply(scanNumbers, undefined, ['5', input])
			})
			expect(isInterpretError(thrown) && thrown.code === 'OPTIONS').toBe(true)
		}
	})

	it('marks line-opening enclosed integer list items (1..999)/[1..999] foreign list with exact UTF-16 spans', () => {
		const sample = '(1) Gross weight: 120 kg\n  [12] Pressure: 40 bar\n(999) Final entry: 5 kg'
		const read = scanNumbers(sample, { units: ['kg', 'bar'] })
		expect(
			read.map((item) => ({
				raw: item.raw,
				slice: sample.slice(item.start, item.end),
				value: item.value,
				foreign: item.foreign,
			})),
		).toEqual([
			{ raw: '1', slice: '1', value: 1, foreign: 'list' },
			{ raw: '120', slice: '120', value: 120, foreign: undefined },
			{ raw: '12', slice: '12', value: 12, foreign: 'list' },
			{ raw: '40', slice: '40', value: 40, foreign: undefined },
			{ raw: '999', slice: '999', value: 999, foreign: 'list' },
			{ raw: '5', slice: '5', value: 5, foreign: undefined },
		])
	})

	it('leaves out-of-range, non-list enclosed numbers, standalone cells, numeric gutters, units, and mid-sentence (N) untagged', () => {
		for (const nonList of [
			'(0) Zero index: 5',
			'(1000) Over limit: 5',
			'(12.50) Decimal item: 5',
			'($500) Currency item: 5',
			'(-3) Negative item: 5',
			'(1,250) Grouped item: 5',
			'(500)\nNext line',
			'(500)   120',
			'(500)  (42)',
			'(500)  -12',
			'(500) -- Net loss',
			'(500) kg remainder',
			'(500) USD total',
			'(500) CNY total',
			'(500) % margin',
			'(500) $ total',
			'Factor (3) applies to [4] units',
		]) {
			const first = scanNumbers(nonList, { units: ['kg'], signed: true })[0]
			expect([nonList, first?.foreign]).toEqual([nonList, undefined])
		}

		const customUnit = scanNumbers('(500) kPa reading', { units: ['kPa'] })[0]
		expect(customUnit?.foreign).toBeUndefined()
	})

	it('reads conjoined scaled money/scaled clauses, 3-decimal percentages/scaled decimals, trailing colons, and comma key-value pairs cleanly without loosening unreadable contracts', () => {
		expect(
			scanNumbers('$ 70 million and $ 526 million').map((item) => ({
				value: item.value,
				unreadable: item.unreadable,
				money: item.money,
				scaled: item.scaled,
			})),
		).toEqual([
			{ value: 70000000, unreadable: undefined, money: true, scaled: true },
			{ value: 526000000, unreadable: undefined, money: true, scaled: true },
		])
		expect(scanNumbers('$ 5.7 billion and $ 8.4 billion').map((i) => i.value)).toEqual([
			5700000000, 8400000000,
		])
		expect(scanNumbers('25.1 million and 36.9 million').map((i) => i.value)).toEqual([
			25100000, 36900000,
		])
		expect(scanNumbers('3 million and 500')[0]?.unreadable).toBe('joined')

		expect(scanNumbers('4.625%')[0]).toMatchObject({ value: 4.625, percent: true })
		expect(scanNumbers('4.625 %')[0]).toMatchObject({ value: 4.625, percent: true })
		expect(scanNumbers('4.625 percent')[0]).toMatchObject({ value: 4.625, percent: true })
		expect(scanNumbers('$ 4.922 billion')[0]).toMatchObject({
			value: 4922000000,
			money: true,
			scaled: true,
		})
		expect(scanNumbers('0.125')[0]?.value).toBe(0.125)
		expect(scanNumbers('200.000')[0]?.unreadable).toBe('grouping')
		expect(scanNumbers('$ 200.000')[0]?.unreadable).toBe('grouping')

		const periodColon = scanNumbers('Period 31: .')[0]
		expect(periodColon).toMatchObject({ raw: '31', value: 31 })
		expect(periodColon?.unreadable).toBeUndefined()
		expect(scanNumbers('5:30')[0]?.unreadable).toBe('undeclared')
		expect(scanNumbers('metric_load,691.7').map((item) => item.value)).toEqual([691.7])

		expect(scanNumbers('$  27')[0]).toMatchObject({
			raw: '$  27',
			value: 27,
			money: true,
			dimension: 'currency',
			start: 0,
			end: 5,
		})
		expect(scanNumbers('$  5,228')[0]).toMatchObject({
			raw: '$  5,228',
			value: 5228,
			money: true,
			dimension: 'currency',
			start: 0,
			end: 8,
		})
		const newlineSplit = scanNumbers('$\n27')
		expect(newlineSplit).toHaveLength(1)
		expect(newlineSplit[0]).toMatchObject({
			raw: '27',
			value: 27,
			start: 2,
			end: 4,
		})
		expect(newlineSplit[0]?.money).toBeUndefined()
	})

	it('isolates NumberReader reuse across fast-path prose, unicode normalization, and TEXT_LIMIT errors', () => {
		const reader = new NumberReader()

		expect(reader.read('plain ascii prose without digits or brackets')).toEqual([])

		const bracketed = reader.read('(1) pay $1,250 [note] and 12kg 10\u201320 at 45%', {
			units: ['kg'],
		})
		expect(bracketed.map((item) => item.value)).toEqual([1, 1250, 12, undefined, 45])
		expect(bracketed[0]?.foreign).toBe('list')
		expect(bracketed[1]?.money).toBe(true)
		expect(bracketed[1]?.dimension).toBe('currency')
		expect(bracketed[2]?.unit).toBe('kg')
		expect(bracketed[3]?.raw).toBe('10\u201320')

		expect(() => reader.read(' '.repeat(INTERPRET_TEXT_LIMIT) + '9')).toThrow(
			new InterpretError('TEXT_LIMIT', `Text exceeds ${INTERPRET_TEXT_LIMIT} UTF-16 units`),
		)

		const afterLimit = reader.read('fifty 12kg $1.5M 12box', {
			units: ['box'],
		})
		expect(afterLimit.find((item) => item.raw === 'fifty')).toMatchObject({
			value: 50,
			word: true,
		})
		expect(afterLimit[0]?.foreign).toBeUndefined()
		expect(afterLimit.find((item) => item.raw.startsWith('12kg'))?.unit).toBeUndefined()
		expect(afterLimit.find((item) => item.raw === '$1.5M')?.value).toBe(1_500_000)
		expect(afterLimit.find((item) => item.raw === '12box')).toMatchObject({
			value: 12,
			unit: 'box',
		})

		expect(reader.read('see five boxes and three classes')).toHaveLength(2)

		expect(reader.read('none here at all without digits or number words')).toEqual([])
		expect(reader.read('milestone done alone onyx bone tone stone phonemic')).toEqual([])
		expect(reader.read('twenty-five')).toMatchObject([{ value: 25, word: true }])
		expect(reader.read('foo_one')).toMatchObject([{ value: 1, word: true, weak: true }])
		expect(reader.read('a dozen')).toMatchObject([{ value: 12, word: true }])
		expect(reader.read('a thousand')).toMatchObject([{ value: 1000, word: true, scaled: true }])
		expect(reader.read('twice a week')).toMatchObject([{ unreadable: 'frequency', word: true }])
		expect(reader.read('half a million')).toMatchObject([{ value: 500000, word: true }])
		expect(reader.read('couple of items')).toMatchObject([
			{ unreadable: 'loose', loose: true, word: true },
		])
		expect(reader.read('usd 5', { units: ['kg'] })).toMatchObject([{ value: 5, money: true }])
		expect(reader.read("one's")).toEqual([])
	})

	it('skips mixed whitespace, stops at each newline, and refuses a number glued to a quote', () => {
		const reader = new NumberReader()
		const spaced = reader.read('\t 5 \u00a0\u2003\r\n\v\f 6\n\n 7')
		expect(spaced.map(({ value, start, sentence }) => [value, start, sentence])).toEqual([
			[5, 2, 0],
			[6, 11, 1],
			[7, 15, 3],
		])
		expect(reader.read('"42"')).toMatchObject([{ raw: '"42"', unreadable: 'undeclared' }])
	})

	it('reads a short text the same after a long one has filled its buffers', () => {
		const reader = new NumberReader()
		const short = 'We met. Pay 40 hours a week for 2 weeks. Not 3!'
		const first = reader.read(short)
		const long = reader.read('One line. Then 4 units, then 5.\n'.repeat(1500))
		expect(long).toHaveLength(4500)
		expect(long.at(-1)?.sentence).toBeGreaterThan(4000)
		expect(reader.read(short)).toEqual(first)
		expect(new NumberReader().read(short)).toEqual(first)
	})

	it('reads with proxy options whose isExtensible trap throws', () => {
		const options = new Proxy(
			{ signed: true },
			{
				isExtensible() {
					throw new Error('trap')
				},
			},
		)
		expect(new NumberReader().read('-5', options).map((number) => number.value)).toEqual([-5])
	})

	it('never reads a units field that frozen proxy options do not own', () => {
		const options = new Proxy(Object.freeze({ signed: true }), {
			get(target, key) {
				if (key === 'units') throw new Error('trap')
				return Reflect.get(target, key)
			},
		})
		expect(new NumberReader().read('-5', options).map((number) => number.value)).toEqual([-5])
	})
})

describe('NumberReader — whitespace code units', () => {
	it('parts a number from a letter at exactly the code units `\\s` matches', () => {
		const reader = new NumberReader()
		const codes = Array.from(Array(0x10000).keys())
		const parted = codes.filter(
			(code) => reader.read(`5${String.fromCharCode(code)}a`)[0]?.unreadable === undefined,
		)
		expect(parted).toEqual(codes.filter((code) => /\s/.test(String.fromCharCode(code))))
		expect(parted).toEqual(SCAN_SPACES)
	})

	it('starts a number after a leading code unit at exactly the code units `\\s` matches', () => {
		const reader = new NumberReader()
		const codes = Array.from(Array(0x10000).keys())
		const skipped = codes.filter(
			(code) => reader.read(`a ${String.fromCharCode(code)}5`)[0]?.start === 3,
		)
		expect(skipped).toEqual(codes.filter((code) => /\s/.test(String.fromCharCode(code))))
		expect(skipped).toEqual(SCAN_SPACES)
	})
})

describe('NumberReader — pinned readings', () => {
	// Each digest covers the inputs of its load, unread, so a changed one is a changed corpus.
	it.each<readonly [load: ScanLoad, digest: string]>([
		['prose', 'ab15df2fbc86aa0dcbf6b2a7bc963ade0f335dea562f5ef32583c3ebf3d80c50'],
		['tables', '0efb59aa9689305cf158c876637e295fcfcf9b41d1bfd38edc3c72dbb6c7093c'],
		['figures', '166789296d9f038dd4bbec4fe000f0da66794ed5e6ea7e593967da310f8fab2d'],
		['code', 'daed5b6f84d826d42e607e57aaadb0effafd07fd9ca721674e135d6ff9ee198d'],
		['scripts', '86d0fe1400b3253e97b2a2ddbd432d63c7b6ddc7bfdb82c58f8bb03e4c44e6f3'],
		['malformed', 'b564bf2814e62707522d3e2b83b2033499f08497f1d7a2fc3f363850368bd3ba'],
		['whitespace', '7dfacfb1b757d6442b3afc61ff3faa58d4c50023c40a7d7fbc153a08985c3768'],
		['vocabulary', '478f94b91f11390d1a3a6bba8ed1c5f365f08ff5a59798c90c7c7697c0f42281'],
		['units', 'e79dc85ee0959ffa9ac584d4ffe3f49c79500223ad538369a7d37b08d8f5e5a4'],
		['refusals', 'c4574bab9ceaa58fe467ccd3d4e6934be2bf4d6b3cda1ed634579860156e0d2f'],
	])('builds the pinned corpus for the %s load', async (load, digest) => {
		expect(await computeLineDigest(renderScanCorpus(load))).toBe(digest)
	})

	// Each digest covers the readings of its load, taken at commit b455501. The `prose` and `malformed`
	// digests also hold the dimension a range's lower number takes from its upper. A changed digest is a
	// changed return value of a scan door or a changed corpus: the corpus pin of the same load is
	// green for the first and red for the second.
	it.each<readonly [load: ScanLoad, digest: string]>([
		['prose', '509f7edb27916b5e62cc318a03e77d7b2854cae8bd72e8016c5ff054042b7049'],
		['tables', 'c804d4b852b003ce610c721ac681c236d314b0d665a25a55dfb52c547b0c9098'],
		['figures', '979cfc47c857e1deecf5b2cdd6ca92227bbe906905c74e89fba34202c619d130'],
		['code', '08ff3d8c480d32c32a8e98a59bfa7e3dfcb22ffe57a12c9916e4b855af22e825'],
		['scripts', 'dd458ee68244a655e736e9d593eb43056ddf9f47cfd2aeba6a657bb4d50ed773'],
		['malformed', '7e16d3d0cc23bee8c438a80aaf9bf1c697a82587ab79b1b7c74f93ff08631b87'],
		['whitespace', 'f7e3e08f6d30e086c4ab355d9d66d019f6363780d04293f242709efa852add8c'],
		['vocabulary', 'e47b8823372fe3be4c050711df0702f12311761a23581686a202e7671c432cc5'],
		['units', 'af0b35cd4afac93e774f0ead469da1138e7943caeca7b2bb9716163b950b946d'],
		['refusals', '7768272aa0e004695b4828fd6797cb45acdf02f56631b00ce364c61a435959fd'],
	])(
		'returns the pinned readings for the %s load',
		async (load, digest) => {
			expect(await computeScanDigest(buildScanLoad(load))).toBe(digest)
		},
		30_000,
	)
})
