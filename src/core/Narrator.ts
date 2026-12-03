import type { AuditFault, FaultKind, FieldPath } from '@orkestrel/contract'
import type {
	Aggregation,
	AggregatorInterface,
	Bounds,
	Check,
	CheckState,
	Definition,
	Equation,
	Expression,
	Fact,
	Factor,
	FactorGroup,
	FactorRange,
	FactorResult,
	GroupResult,
	Deduction,
	DeductiveDefinition,
	DeductiveResult,
	DeductiveStep,
	LogicalDefinition,
	LogicalResult,
	QuantitativeDefinition,
	QuantitativeResult,
	ReasonRefusal,
	ReasonResult,
	Rule,
	RuleResult,
	Subject,
	SymbolicExpression,
	SymbolicResult,
	Transform,
} from '@orkestrel/reason'
import type {
	Account,
	AccountContext,
	AccountDefinition,
	AccountLine,
	AccountRole,
	AccountSource,
	AccountText,
	EntityRule,
	FamilyFinding,
	FamilyNarratorInterface,
	FamilyProgram,
	FamilyProgramResult,
	FamilyQualification,
	FamilyQualificationResult,
	FamilyRating,
	FamilyRatingResult,
	FamilyResult,
	FamilyWorksheetFactor,
	FrameName,
	Glossary,
	GlossaryGap,
	Lexicon,
	NarratorFormatter,
	NarratorInterface,
	NarratorOptions,
	NumberRefusal,
	ReadNumber,
	ReadbackPolarity,
	ReadbackResult,
	ReadbackSwap,
	RuleReason,
	TextSpan,
	WorksheetContext,
} from './types.js'
import {
	attempt,
	escapeRegExp,
	isArray,
	isAuditFault,
	isBoolean,
	isFiniteNumber,
	isInteger,
	isNull,
	isNumber,
	isObject,
	isRecord,
	isString,
	isSuccess,
	isUndefined,
	objectShape,
	preview,
} from '@orkestrel/contract'
import {
	clamp,
	collectConcluders,
	combineStates,
	CONFIDENCE_PRECISION,
	createAggregator,
	DEFAULT_BASE,
	formatField,
	isDefinition,
	isReasonRefusal,
	readClosedState,
	readExpectedKind,
	resolveOperand,
	roundTo,
} from '@orkestrel/reason'
import { fillTemplate } from '@orkestrel/template'
import { CLAUSE_BREAK_PATTERN, DEFAULT_FORMATS, TEXT_BREAK_PATTERN } from './constants.js'
import { EntityCompiler } from './EntityCompiler.js'
import { FamilyNarrator } from './FamilyNarrator.js'
import { NumberReader } from './NumberReader.js'
import { Normalizer } from './stages/Normalizer.js'
import {
	buildAccountLine,
	collapseWhitespace,
	collectFactGaps,
	collectFaultFields,
	collectFieldGaps,
	collectGaps,
	collectListJoins,
	collectNameGaps,
	collectQuoteMarks,
	collectReasons,
	collectRefusalGaps,
	collectRefusedParts,
	collectSlots,
	collectUnitGaps,
	filterUniqueGaps,
	findConditionRules,
	findDecidingOperands,
	findFactSentence,
	findGoalRule,
	findReceivedNumber,
	findSoleExpression,
	findSubjectKey,
	findWord,
	matchesChangedFactor,
	matchesChecks,
	matchesNumericCheck,
	matchesQuotedMember,
	matchesReceivedValue,
	matchesSubjectKeys,
	normalizeLine,
	readNarratorOption,
	refusalToSource,
	renderCitedReasons,
	renderName,
	renderQuoted,
	renderRefusal,
	resolveFormatters,
	resolveGlossary,
	resolveLexicon,
	resolveLocale,
} from './helpers.js'
import { isNumberRefusal } from './validators.js'

/**
 * Implements a stateless rendering engine that writes a reasons run as a worded account, over
 * the general words it ships and the domain's words it is given.
 *
 * @remarks
 * The general words are a `Lexicon`, each overridable on its own. The domain's words are a
 * `Glossary`. The instance owns both from construction, so a later change to the caller's
 * object changes nothing. Construction throws `InterpretError` with code `LEXICON` or
 * `GLOSSARY` for malformed words, and for options it cannot read. No lookup throws afterwards,
 * and no document of plain data does.
 *
 * @example
 * ```ts
 * import { Narrator } from '@orkestrel/interpret'
 *
 * const narrator = new Narrator({
 * 	lexicon: { comparisons: { from: { fails: 'is below' } } },
 * 	glossary: {
 * 		labels: { cost: 'Cost' },
 * 		units: { cost: 'money' },
 * 		formats: { money: { style: 'currency', currency: 'USD' } },
 * 	},
 * })
 * narrator.label('cost') // 'Cost'
 * narrator.value('cost', 1250) // '$1,250.00'
 * narrator.phrase('comparisons', 'from') // 'is at least'
 * ```
 */
export class Narrator implements NarratorInterface {
	readonly #lexicon: Lexicon
	readonly #glossary: Glossary
	readonly #locale: string
	readonly #formatters: ReadonlyMap<string, NarratorFormatter>
	readonly #formats: ReadonlyMap<string, Intl.NumberFormat>
	readonly #plain: Intl.NumberFormat
	readonly #percent: Intl.NumberFormat
	readonly #every: Intl.ListFormat
	readonly #either: Intl.ListFormat
	readonly #units: ReadonlySet<string>
	readonly #aggregator: AggregatorInterface = createAggregator()
	readonly #numberReader = new NumberReader()
	readonly #entityCompiler = new EntityCompiler()
	readonly #normalizer = new Normalizer({
		contractions: {
			"doesn't": 'does not',
			"didn't": 'did not',
			"isn't": 'is not',
			"aren't": 'are not',
			"wasn't": 'was not',
			"weren't": 'were not',
			"hasn't": 'has not',
			"haven't": 'have not',
			"hadn't": 'had not',
			"wouldn't": 'would not',
			"couldn't": 'could not',
			"shouldn't": 'should not',
		},
	})
	readonly #family: FamilyNarratorInterface

	constructor(options?: NarratorOptions) {
		this.#lexicon = resolveLexicon(readNarratorOption(options, 'lexicon'))
		this.#glossary = resolveGlossary(readNarratorOption(options, 'glossary'))
		this.#locale = resolveLocale(readNarratorOption(options, 'locale'))
		this.#formatters = resolveFormatters(readNarratorOption(options, 'formatters'))
		this.#formats = new Map(
			Object.entries({ ...DEFAULT_FORMATS, ...this.#glossary.formats }).map(([unit, format]) => [
				unit,
				new Intl.NumberFormat(this.#locale, format),
			]),
		)
		this.#plain = new Intl.NumberFormat(this.#locale, DEFAULT_FORMATS.plain)
		this.#percent = new Intl.NumberFormat(this.#locale, DEFAULT_FORMATS.percent)
		this.#every = new Intl.ListFormat(this.#locale, { type: 'conjunction' })
		this.#either = new Intl.ListFormat(this.#locale, { type: 'disjunction' })
		this.#units = new Set([...this.#formats.keys(), ...this.#formatters.keys()])
		this.#family = new FamilyNarrator(this, {
			lexicon: this.#lexicon,
			glossary: this.#glossary,
			locale: this.#locale,
			units: this.#units,
		})
	}

	phrase(table: string, key: string, fallback?: string): string {
		const phrases = this.#glossary.phrases
		const supplied =
			phrases !== undefined && Object.hasOwn(phrases, table) ? phrases[table] : undefined
		return findWord(supplied ?? this.#findTable(table), key) ?? fallback ?? key
	}

	label(field: FieldPath): string {
		const key = formatField(field)
		const path = key.trim() === '' ? this.#writeQuoted(key) : key
		return findWord(this.#glossary.labels, key) ?? path
	}

	value(field: FieldPath, raw: unknown): string {
		return isArray(raw) ? this.#writeList(field, raw, this.#every) : this.#writeScalar(field, raw)
	}

	line(id: string, values: Readonly<Record<string, unknown>>): string {
		const template = findWord(this.#glossary.templates, id) ?? findWord(this.#lexicon.frames, id)
		return this.#fill(template ?? '', values)
	}

	describe(definition: AccountDefinition): Account {
		if (!('reasoning' in definition)) return this.#family.describe(definition)
		const named = this.#writeName('definition', definition)
		const title = buildAccountLine({
			role: 'verdict',
			decisive: true,
			...named,
			lines: [
				...this.#descriptionLines(definition.description),
				...this.#definitionGuide(definition),
			],
		})
		return {
			id: definition.id,
			name: named.text,
			lines: [title, ...this.#partLines(definition)],
		}
	}

	narrate(definition: Definition, result: ReasonResult): Account
	narrate(definition: FamilyQualification, result: FamilyQualificationResult): Account
	narrate(definition: FamilyRating, result: FamilyRatingResult): Account
	narrate(definition: FamilyProgram, result: FamilyProgramResult): Account
	narrate(definition: AccountDefinition, result: ReasonResult | FamilyResult): Account
	narrate(definition: AccountDefinition, result: ReasonResult | FamilyResult): Account {
		if (!('reasoning' in definition) && !('reasoning' in result)) {
			return this.#family.narrate(definition, result)
		}
		const answered =
			'reasoning' in definition &&
			'reasoning' in result &&
			definition.reasoning === result.reasoning
		return {
			id: definition.id,
			name: renderName(definition, this.#lexicon.frames['value.quoted']),
			success: result.success,
			lines: answered
				? this.#resultLines(definition, result)
				: [this.#refusedLine(definition, [], [])],
		}
	}

	explain(fault: AuditFault): string
	explain(refusal: NumberRefusal): string
	explain(refusal: ReasonRefusal): string
	// A record no guard admits, and one that throws as it is read, reads as a value nobody read.
	explain(record: AuditFault | NumberRefusal | ReasonRefusal): string {
		const written = attempt(() => {
			if (isNumberRefusal(record)) return this.#writeRefusal(record)
			if (isReasonRefusal(record)) return this.#writeRefused(record).text
			return isAuditFault(record) ? this.#writeFault(record).text : ''
		})
		const text = isSuccess(written) ? normalizeLine(written.value) : ''
		return text.trim() === '' ? this.#lexicon.missing : text
	}

	audit(definitions: readonly AccountDefinition[]): readonly GlossaryGap[] {
		return filterUniqueGaps(
			definitions.flatMap((definition) =>
				'reasoning' in definition
					? collectGaps([definition], this.#glossary, this.#units)
					: this.#family.audit([definition]),
			),
		)
	}

	verify(
		text: string,
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		options?: { readonly subject?: Subject; readonly labels?: boolean },
	): ReadbackResult {
		const normalized = this.#normalizeReadback(text)
		const account = this.narrate(definition, result)
		const singleLine = !normalized.includes('\n')
		const fields = this.#collectReadbackFields(
			definition,
			result,
			account,
			options?.subject,
			singleLine,
		)
		const numbers = this.#scanReadbackNumbers(normalized)
		const grounded = this.#collectGroundedNumbers(
			definition,
			result,
			account,
			fields,
			options?.subject,
		)
		const partOutcomes = this.#collectPartOutcomes(definition, result)
		const partNames = [
			account.name,
			...this.#collectChildPartNames(definition, result, account.name),
		]
		const polarity = this.#readPolarity(normalized, definition, result, account, numbers)
		const swaps = this.#collectSwappedValues(normalized, fields, numbers, partOutcomes, partNames)
		const missing = this.#collectMissingValues(normalized, definition, result, fields, numbers)
		const unexpected = numbers.flatMap((entry) =>
			entry.value !== undefined && !this.#matchesGrounded(entry, grounded) ? [entry.value] : [],
		)
		const labels =
			options?.labels === false ? [] : this.#collectLostLabels(normalized, fields, partNames)
		const passed =
			polarity === 'matched' && missing.length === 0 && swaps.length === 0 && labels.length === 0
		return {
			passed,
			polarity,
			values: { missing, swaps, unexpected },
			labels,
		}
	}

	#fill(template: string, values: Readonly<Record<string, unknown>>): string {
		const filled = attempt(() =>
			fillTemplate(template, values, { missing: 'empty', locale: this.#locale }),
		)
		return isSuccess(filled) ? filled.value : ''
	}

	// Reads one of the lexicon's string tables by name; a comparison reads its holding wording.
	#findTable(table: string): Readonly<Record<string, string>> | undefined {
		switch (table) {
			case 'comparisons':
				return Object.fromEntries(
					Object.entries(this.#lexicon.comparisons).map(([key, phrase]) => [key, phrase.holds]),
				)
			case 'checks':
			case 'rules':
			case 'verdicts':
			case 'aggregations':
			case 'faults':
			case 'expected':
			case 'received':
			case 'constraints':
			case 'lengths':
			case 'operations':
			case 'transforms':
			case 'refusals':
			case 'unreadables':
			case 'causes':
			case 'eligibilities':
			case 'effects':
			case 'statuses':
			case 'dispositions':
			case 'values':
			case 'joins':
			case 'frames':
				return this.#lexicon[table]
			default:
				return undefined
		}
	}

	#writeList(field: FieldPath, raw: readonly unknown[], list: Intl.ListFormat): string {
		const read = attempt(() =>
			Array.from(raw, (entry) => ({ entry, text: this.#writeScalar(field, entry) })),
		)
		if (!isSuccess(read) || read.value.length === 0) return this.#writeKind(raw)
		const texts = read.value.map(({ text }) => text)
		return list.format(this.#writeMembers(read.value, collectListJoins(list, texts)))
	}

	// Quotes every member where one holds a joining text or a mark of the quote, so that the members
	// can be told apart. A text is told by what it holds, and not by the quote a blank one prints in.
	#writeMembers(
		members: ReadonlyArray<{ readonly entry: unknown; readonly text: string }>,
		joins: readonly string[],
	): readonly string[] {
		const marks = collectQuoteMarks(this.#lexicon.frames['value.quoted'])
		const held = members.map(({ entry, text }) => (isString(entry) ? entry : text))
		return held.some((member) => matchesQuotedMember(member, joins, marks))
			? held.map((member) => this.#writeQuoted(member))
			: members.map(({ text }) => text)
	}

	#writeQuoted(text: string): string {
		return renderQuoted(text, this.#lexicon.frames['value.quoted'])
	}

	// A blank string prints quoted, because a blank slot reads as a missing word.
	#writeScalar(field: FieldPath | undefined, raw: unknown): string {
		if (isString(raw)) return raw.trim() === '' ? this.#writeQuoted(raw) : raw
		if (isNumber(raw)) {
			const unit =
				field === undefined ? undefined : findWord(this.#glossary.units, formatField(field))
			return this.#writeNumber(unit, raw)
		}
		if (isBoolean(raw)) return raw ? this.#lexicon.values.true : this.#lexicon.values.false
		if (isNull(raw)) return this.#lexicon.values.null
		return isUndefined(raw) ? this.#lexicon.missing : this.#writeKind(raw)
	}

	// A value with no text of its own prints as its kind, as a value a fault received does.
	#writeKind(raw: unknown): string {
		const kind = preview(raw)
		return findWord(this.#lexicon.received, kind) ?? kind
	}

	// A number that is not finite is no value, so it never prints.
	#writeNumber(unit: string | undefined, raw: number): string {
		if (!isFiniteNumber(raw)) return this.#lexicon.missing
		if (unit === undefined) return this.#plain.format(raw)
		const formatter = this.#formatters.get(unit)
		if (formatter !== undefined) {
			const written = attempt((): unknown => formatter(raw))
			if (
				isSuccess(written) &&
				isString(written.value) &&
				written.value.trim() !== '' &&
				!TEXT_BREAK_PATTERN.test(written.value)
			) {
				return written.value
			}
		}
		return (this.#formats.get(unit) ?? this.#plain).format(raw)
	}

	#writeName(
		part: NonNullable<GlossaryGap['part']>,
		named: { readonly id: string; readonly name: string },
	): AccountText {
		const text = renderName(named, this.#lexicon.frames['value.quoted'])
		return { text, gaps: collectNameGaps(part, named) }
	}

	#writeMore(count: number): string {
		return this.line('reason.more', { count: this.#plain.format(count) })
	}

	// A run can refuse for a definition no guard admits, and nothing of such a definition is read.
	#resultLines(definition: Definition, result: ReasonResult): readonly AccountLine[] {
		const authored: unknown = definition
		if (result.refusals.length > 0 && !isDefinition(authored)) {
			return [this.#causesLine(definition, result)]
		}
		switch (result.reasoning) {
			case 'logical':
				return this.#logicalLines(definition, result)
			case 'quantitative':
				return this.#worksheetLines(definition, result)
			default: {
				const answered = result.success ? this.#answerLines(definition, result) : []
				return answered.length > 0 ? answered : [this.#causesLine(definition, result, definition)]
			}
		}
	}

	#answerLines(
		definition: Definition,
		result: SymbolicResult | DeductiveResult,
	): readonly AccountLine[] {
		return result.reasoning === 'symbolic'
			? this.#solutionLines(definition, result)
			: this.#derivedLines(definition, result)
	}

	// A later equation solves its target again, so a solution is the last one's of its target.
	#solutionLines(definition: Definition, result: SymbolicResult): readonly AccountLine[] {
		const equations = definition.reasoning === 'symbolic' ? definition.equations : []
		return Object.entries(result.solutions).map(([target, value]) => {
			const equation = equations.findLast((entry) => entry.target === target)
			return buildAccountLine({
				role: 'verdict',
				decisive: true,
				text: this.line('result.solution', {
					label: this.label(target),
					value: this.value(target, value),
				}),
				...(equation === undefined ? {} : { source: { equation: equation.id } }),
				gaps: collectFieldGaps(target, false, this.#glossary, this.#units),
				lines: equation === undefined ? [] : this.#equationLines(equation, 'reason'),
			})
		})
	}

	// A proof stands for the one fact it proved, and any other run counts what it derived.
	#derivedLines(definition: Definition, result: DeductiveResult): readonly AccountLine[] {
		const authored = definition.reasoning === 'deductive' ? definition : undefined
		const keyed = authored !== undefined && matchesSubjectKeys(authored, this.#glossary)
		const { derived, proof } = result
		const proved = proof !== undefined && derived.length === 1
		const facts = derived.map((fact) =>
			buildAccountLine({
				role: proved ? 'verdict' : 'step',
				decisive: true,
				...this.#writeDerived(fact, keyed),
				source: { fact: fact.id },
				lines: proved ? proof.map((step) => this.#proofLine(step, keyed, authored)) : [],
			}),
		)
		if (proved) return facts
		const count = this.#plain.format(derived.length)
		const cited = renderCitedReasons(facts, this.#lexicon, (more) => this.#writeMore(more))
		const verdict = buildAccountLine({
			role: 'verdict',
			decisive: true,
			text: this.line('result.derived', { count }),
			...(facts.length === 0
				? {}
				: { summary: this.line('result.facts', { count, facts: cited.text }) }),
			gaps: cited.gaps,
		})
		return [verdict, ...facts]
	}

	// A step of a proof: the fact it derived, and the deduction it derived it through.
	#proofLine(
		{ fact, deduction }: DeductiveStep,
		keyed: boolean,
		definition: DeductiveDefinition | undefined,
	): AccountLine {
		const derived = this.#writeDerived(fact, keyed)
		const named = this.#writeName(
			'deduction',
			definition?.deductions.find((entry) => entry.id === deduction && entry.enabled !== false) ?? {
				id: deduction,
				name: deduction,
			},
		)
		return buildAccountLine({
			role: 'reason',
			decisive: true,
			text: this.line('proof.step', { fact: derived.text, name: named.text }),
			source: { deduction, fact: fact.id },
			gaps: [...derived.gaps, ...named.gaps],
		})
	}

	// A variable is read in a pattern alone, and every term of a fact is a constant.
	#writePattern(pattern: Fact, keyed: boolean): AccountText {
		return this.#writeStatement(pattern, keyed ? findSubjectKey(pattern, true) : undefined)
	}

	#writeDerived(fact: Fact, keyed: boolean): AccountText {
		const { text, gaps } = this.#writeStatement(
			fact,
			keyed ? findSubjectKey(fact, false) : undefined,
		)
		const confidence = this.#writeConfidence(fact.confidence)
		return {
			text:
				confidence === undefined ? text : this.line('fact.confidence', { fact: text, confidence }),
			gaps,
		}
	}

	// A confidence the percent format would round prints as it is, so that none below 1 reads as 100%.
	#writeConfidence(confidence: number | undefined): string | undefined {
		if (!isFiniteNumber(confidence) || confidence >= 1) return undefined
		return roundTo(confidence, CONFIDENCE_PRECISION) === confidence
			? this.#percent.format(confidence)
			: this.#plain.format(confidence)
	}

	// States a fact as its predicate's sentence, as its subject's field, or as it is authored.
	#writeStatement(fact: Fact, key: string | undefined): AccountText {
		const gaps = collectFactGaps(fact, key, this.#glossary, this.#units)
		if (key !== undefined) {
			const actual = this.value(key, fact.terms[1])
			return { text: this.line('fact.equal', { label: this.label(key), actual }), gaps }
		}
		const texts = fact.terms.map((term) => this.#writeScalar(undefined, term))
		const join = this.#lexicon.joins.terms
		const members = texts.map((text, index) => ({ entry: fact.terms[index], text }))
		const terms = this.#writeMembers(members, [join]).join(join)
		const sentence = findFactSentence(fact, this.#glossary.predicates)
		if (sentence !== undefined) {
			const slots = texts.map((text, index) => [String(index + 1), text])
			return { text: this.#fill(sentence, { ...Object.fromEntries(slots), terms }), gaps }
		}
		const predicate = this.#writeScalar(undefined, fact.predicate)
		return {
			text: terms === '' ? predicate : this.line('fact.stated', { predicate, terms }),
			gaps,
		}
	}

	// Writes an equation as its own tree. A tree too deep to walk has no text to print.
	#equationLines(equation: Equation, role: AccountRole): readonly AccountLine[] {
		const written = attempt(() =>
			[equation.left, equation.right].map((side) => this.#writeSide(side, false)),
		)
		if (!isSuccess(written)) return []
		const [left, right] = written.value
		return [
			buildAccountLine({
				role,
				decisive: true,
				text: this.line('equation.form', { left: left?.text, right: right?.text }),
				source: { equation: equation.id },
				gaps: written.value.flatMap((side) => side.gaps),
			}),
		]
	}

	// An operation inside another is parenthesized, and so is a negative constant, so that the text
	// has one reading. An operation the engine reads no right side of prints none.
	#writeSide(expression: SymbolicExpression, inner: boolean): AccountText {
		if (expression.form === 'variable') {
			const { name } = expression
			return { text: this.label(name), gaps: this.#collectLabelGaps(name) }
		}
		if (expression.form === 'constant') {
			const { value } = expression
			const text = this.#writeNumber(undefined, value)
			return this.#writeNested(text, [], inner && (value < 0 || Object.is(value, -0)))
		}
		const template = findWord(this.#lexicon.operations, expression.operator) ?? ''
		const slots = collectSlots(template)
		const left = this.#writeSide(expression.left, true)
		const right =
			expression.right === undefined || !slots.includes('right')
				? { text: this.#lexicon.missing, gaps: [] }
				: this.#writeSide(expression.right, true)
		const text = this.#fill(template, { left: left.text, right: right.text })
		return this.#writeNested(text, [...left.gaps, ...right.gaps], inner)
	}

	#writeNested(expression: string, gaps: readonly GlossaryGap[], inner: boolean): AccountText {
		return { text: inner ? this.line('equation.group', { expression }) : expression, gaps }
	}

	// A refused run states no value, count, or solution: only the causes its evidence holds.
	#refusedLine(
		definition: AccountDefinition,
		reasons: readonly AccountText[],
		lines: readonly AccountLine[],
		state?: CheckState,
	): AccountLine {
		const named = this.#writeName('definition', definition)
		const cited = renderCitedReasons(reasons, this.#lexicon, (count) => this.#writeMore(count))
		const name = named.text
		return buildAccountLine({
			role: 'verdict',
			...(state === undefined ? {} : { state }),
			decisive: true,
			text: this.line('result.refused', { name }),
			...(reasons.length === 0
				? {}
				: { summary: this.line('result.because', { name, reasons: cited.text }) }),
			gaps: [...named.gaps, ...cited.gaps],
			lines,
		})
	}

	// A refused run's causes: each refusal under the names its definition gives, and each fault.
	#causesLine(
		definition: AccountDefinition,
		result: ReasonResult,
		authored?: Definition,
	): AccountLine {
		const lines = [
			...result.refusals.map((refusal) => this.#refusalLine(refusal, authored, [])),
			...result.faults.map((fault) => this.#faultLine(fault)),
		]
		return this.#refusedLine(definition, lines, lines)
	}

	#refusalLine(
		refusal: ReasonRefusal,
		definition: Definition | undefined,
		lines: readonly AccountLine[],
	): AccountLine {
		return buildAccountLine({
			role: 'reason',
			decisive: true,
			...this.#writeRefused(refusal, definition),
			source: refusalToSource(refusal),
			lines,
		})
	}

	#writeRefused(refusal: ReasonRefusal, definition?: Definition): AccountText {
		const frame = this.#lexicon.frames['value.quoted']
		const parts = collectRefusedParts(refusal, definition).map((named) => ({
			text: renderName(named, frame),
			gaps: named.part === undefined ? [] : collectNameGaps(named.part, named),
		}))
		const names = parts.map((part) => part.text)
		return {
			text: renderRefusal(refusal, names, this, this.#plain),
			gaps: [
				...parts.flatMap((part) => part.gaps),
				...collectRefusalGaps(refusal, this.#glossary, this.#units),
			],
		}
	}

	#faultLine(fault: AuditFault, source: AccountSource = {}, kind?: FaultKind): AccountLine {
		return buildAccountLine({
			role: 'reason',
			state: 'unread',
			decisive: true,
			...this.#writeFault(fault, kind),
			source: { ...source, fault },
		})
	}

	// An unread value prints its label and what its fault makes it, or the word for no value.
	#writeUnread(field: FieldPath, reason?: AuditFault['reason']): AccountText {
		const missing =
			reason === undefined
				? this.#lexicon.missing
				: this.phrase('faults', reason, this.#lexicon.missing)
		return {
			text: this.line('fact.unread', { label: this.label(field), missing }),
			gaps: this.#collectLabelGaps(field),
		}
	}

	// States what a fault needed of its field, and what it got where the fault holds that. A run holds
	// one fault for a field, so a reader that needed another kind states no expectation.
	#writeFault(fault: AuditFault, kind?: FaultKind): AccountText {
		const { path } = fault
		const plain = this.#writeUnread(path, fault.reason)
		const { gaps } = plain
		const label = this.label(path)
		if (kind !== undefined && 'expected' in fault && fault.expected !== kind) return plain
		if (fault.reason === 'missing' || fault.reason === 'type') {
			const expected = findWord(this.#lexicon.expected, fault.expected)
			if (expected === undefined) return plain
			if (fault.reason === 'missing' || !matchesReceivedValue(fault.received)) {
				return { text: this.#writeAbsent(label, expected), gaps }
			}
			const received = this.#writeReceived(path, fault.received)
			return {
				text: this.line('fault.type', { label, expected, received }),
				gaps:
					findReceivedNumber(fault.received) === undefined
						? gaps
						: collectFieldGaps(path, false, this.#glossary, this.#units),
			}
		}
		return fault.reason === 'constraint' ? (this.#writeBound(fault) ?? plain) : plain
	}

	// A value that is absent, and a number that is not finite, print as no value everywhere.
	#writeAbsent(label: string, expected: string): string {
		const missing = this.#lexicon.faults.missing
		return this.line('fault.missing', { label, missing, expected })
	}

	// Writes a received value's preview in the reader's words: a number in its field's unit, and a
	// value with no text of its own as what it is. A text is quoted in its preview, so it is no such
	// word. A number the unit's format would not tell from the limit prints as it is.
	#writeReceived(path: FieldPath, received: string, limit?: number): string {
		const number = findReceivedNumber(received)
		if (number !== undefined) {
			const text = this.#writeScalar(path, number)
			const same =
				limit !== undefined && limit !== number && text === this.#writeScalar(path, limit)
			return same ? this.#writeNumber(undefined, number) : text
		}
		if (received === preview(true)) return this.#lexicon.values.true
		if (received === preview(false)) return this.#lexicon.values.false
		if (received === preview(null)) return this.#lexicon.values.null
		return findWord(this.#lexicon.received, received) ?? this.#writeScalar(path, received)
	}

	// A bound on text, a date, or a list is a length, and any other prints in its field's unit.
	#writeBound(
		fault: Extract<AuditFault, { readonly reason: 'constraint' }>,
	): AccountText | undefined {
		const { path, expected, constraint, limit, received } = fault
		const number = findReceivedNumber(received)
		const label = this.label(path)
		const sized =
			(constraint === 'min' || constraint === 'max') &&
			(expected === 'string' || expected === 'date' || expected === 'array')
		const template = findWord(sized ? this.#lexicon.lengths : this.#lexicon.constraints, constraint)
		if (template === undefined) return undefined
		const bound =
			sized && isNumber(limit) ? this.#writeNumber(undefined, limit) : this.value(path, limit)
		const words = { label, constraint: this.#fill(template, { limit: bound }) }
		if (sized) return { text: this.line('fault.length', words), gaps: this.#collectLabelGaps(path) }
		const numeric = isNumber(limit) || isFiniteNumber(number)
		const gaps = numeric
			? collectFieldGaps(path, true, this.#glossary, this.#units)
			: this.#collectLabelGaps(path)
		if (!matchesReceivedValue(received)) {
			return { text: this.#writeAbsent(label, words.constraint), gaps }
		}
		const whole = number === undefined ? undefined : Math.round(number)
		const near = isNumber(limit) ? limit : whole
		return {
			text: this.line('fault.constraint', {
				...words,
				received: this.#writeReceived(path, received, near),
			}),
			gaps,
		}
	}

	#writeRefusal({ text, reason, unreadable, field }: NumberRefusal): string {
		const refused = text.trim() === '' ? this.#writeQuoted(text) : text
		const refusal =
			reason === 'unreadable' && unreadable !== undefined
				? this.line('refusal.unreadable', {
						text: refused,
						cause: this.#lexicon.unreadables[unreadable],
					})
				: this.#fill(this.#lexicon.refusals[reason], { text: refused })
		return field === undefined
			? refusal
			: this.line('refusal.field', { refusal, label: this.label(field) })
	}

	// A refused run derives nothing it can't vouch for: a refusal leaves every state in doubt, where a
	// rule settled beside a missing input stays settled whatever the input is.
	#logicalLines(definition: Definition, result: LogicalResult): readonly AccountLine[] {
		if (result.refusals.length > 0) return [this.#causesLine(definition, result, definition)]
		const context = this.#readContext(definition, result)
		const seen = new Set<string>()
		const goal = this.#findGoal(definition, result, context)
		const gates = result.success && goal === undefined
		const verdict = gates
			? this.#gatesLine(definition, result, context)
			: this.#verdictLine(definition, result, context, seen, goal)
		// Written before the sections they follow, because the deciding lines nest first.
		const unread = this.#sectionLines(result, context, seen, 'unread', true)
		return [
			verdict,
			...(result.success && !gates ? [this.#countLine(definition, result)] : []),
			...this.#sectionLines(result, context, seen, 'met', gates),
			...this.#sectionLines(result, context, seen, 'unmet', false),
			...unread,
		]
	}

	// The goal rule's result, where it is the outcome the run concluded.
	#findGoal(
		definition: Definition,
		result: LogicalResult,
		context: AccountContext,
	): RuleResult | undefined {
		const goal = definition.reasoning === 'logical' ? findGoalRule(definition) : undefined
		const read = goal === undefined ? undefined : context.results.get(goal.id)
		return read?.state === result.conclusion ? read : undefined
	}

	#readContext(definition: Definition, result: LogicalResult): AccountContext {
		const rules =
			definition.reasoning === 'logical'
				? definition.rules.filter((rule) => rule.enabled !== false)
				: []
		const results = new Map(result.rules.map((rule) => [rule.id, rule]))
		return {
			rules: new Map(rules.map((rule) => [rule.id, rule])),
			results,
			concluders: collectConcluders(rules.filter((rule) => results.has(rule.id))),
			faults: result.faults,
		}
	}

	// The verdict is the goal rule's outcome under the definition's name. A run no goal answers is
	// refused, and names every rule and field left unread.
	#verdictLine(
		definition: Definition,
		result: LogicalResult,
		context: AccountContext,
		seen: Set<string>,
		goal: RuleResult | undefined,
	): AccountLine {
		const reasons = goal === undefined ? [] : this.#readReasons(goal, context)
		const answered = result.success || (result.conclusion === 'unread' && reasons.length > 0)
		if (goal !== undefined && answered) {
			seen.add(goal.id)
			const named = this.#writeName('definition', definition)
			const word = this.#lexicon.verdicts[goal.state]
			return buildAccountLine({
				role: 'verdict',
				state: goal.state,
				decisive: true,
				...this.#writeOutcome(named, word, reasons, context),
				source: { rule: goal.id },
				lines: this.#reasonLines(reasons, context, seen),
			})
		}
		const unread = result.rules.filter((rule) => rule.state === 'unread')
		const lines = unread.map((rule) => this.#ruleLine(rule, context, seen))
		const named = collectFaultFields(lines)
		const rest = result.faults
			.filter((fault) => !named.has(formatField(fault.path)))
			.map((fault) => this.#faultLine(fault))
		return this.#refusedLine(
			definition,
			[...unread.map((rule) => this.#writeRule(rule, context)), ...rest],
			[...lines, ...rest],
			result.conclusion,
		)
	}

	// Independent rules answer as a count, and the rules that apply are its reasons.
	#gatesLine(definition: Definition, result: LogicalResult, context: AccountContext): AccountLine {
		const named = this.#writeName('definition', definition)
		const count = this.#readCount(named, result)
		const met = result.rules.filter((rule) => rule.state === 'met')
		const shown = met
			.slice(0, this.#lexicon.limits.reasons)
			.map((rule) => this.#writeRuleName(rule, context))
		const more = met.length - shown.length
		const rest = more === 0 ? [] : [this.line('reason.more', { count: this.#plain.format(more) })]
		const rules = this.#every.format([...shown.map((rule) => rule.text), ...rest])
		return buildAccountLine({
			role: 'verdict',
			decisive: true,
			text: this.line('result.count', count),
			...(met.length === 0 ? {} : { summary: this.line('result.applied', { ...count, rules }) }),
			gaps: [...named.gaps, ...shown.flatMap((rule) => rule.gaps)],
		})
	}

	#countLine(definition: Definition, result: LogicalResult): AccountLine {
		const named = this.#writeName('definition', definition)
		return buildAccountLine({
			role: 'step',
			text: this.line('result.count', this.#readCount(named, result)),
			gaps: named.gaps,
		})
	}

	#readCount(
		named: AccountText,
		result: LogicalResult,
	): Readonly<Record<'name' | 'met' | 'total', string>> {
		const met = result.rules.filter((rule) => rule.state === 'met')
		return {
			name: named.text,
			met: this.#plain.format(met.length),
			total: this.#plain.format(result.rules.length),
		}
	}

	// A rule the verdict already stated decides nothing more in its section.
	#sectionLines(
		result: LogicalResult,
		context: AccountContext,
		seen: Set<string>,
		state: CheckState,
		decisive: boolean,
	): readonly AccountLine[] {
		return result.rules
			.filter((rule) => rule.state === state)
			.map((rule) => {
				const decides = decisive && !seen.has(rule.id)
				return { ...this.#ruleLine(rule, context, seen), decisive: decides }
			})
	}

	// Nests a rule's reasons once per account, so a cycle of rules ends, a chain of them stays
	// linear, and no fact prints twice.
	#ruleLine(
		rule: RuleResult,
		context: AccountContext,
		seen: Set<string>,
		reason?: RuleReason,
	): AccountLine {
		const reasons = this.#readReasons(rule, context)
		const nested = seen.has(rule.id) ? [] : reasons
		seen.add(rule.id)
		const word = this.#lexicon.rules[rule.state]
		return buildAccountLine({
			role: 'reason',
			state: rule.state,
			decisive: true,
			...this.#writeOutcome(this.#writeRuleName(rule, context), word, reasons, context),
			source: { rule: rule.id, ...reason },
			lines: this.#reasonLines(nested, context, seen),
		})
	}

	#readReasons(rule: RuleResult, context: AccountContext): readonly RuleReason[] {
		const authored = context.rules.get(rule.id)
		return authored === undefined ? [] : collectReasons(authored, rule)
	}

	#writeRuleName(rule: RuleResult, context: AccountContext): AccountText {
		return this.#writeName('rule', context.rules.get(rule.id) ?? { id: rule.id, name: rule.id })
	}

	// Writes an outcome alone, and with its reasons.
	#writeOutcome(
		named: AccountText,
		verdict: string,
		reasons: readonly RuleReason[],
		context: AccountContext,
	): AccountText & { readonly summary: string } {
		const name = named.text
		const text = this.line('rule.settled', { name, verdict })
		if (reasons.length === 0) return { text, summary: text, gaps: named.gaps }
		const cited = renderCitedReasons(
			reasons.flatMap((reason) => this.#writeReason(reason, context)),
			this.#lexicon,
			(count) => this.#writeMore(count),
		)
		return {
			text,
			summary: this.line('rule.because', { name, verdict, reasons: cited.text }),
			gaps: [...named.gaps, ...cited.gaps],
		}
	}

	#writeReason(reason: RuleReason, context: AccountContext): readonly AccountText[] {
		const concluding = this.#findConcluding(reason, context)
		return concluding.length === 0
			? [this.#writeFact(reason, context.faults)]
			: concluding.map((rule) => this.#writeRule(rule, context))
	}

	// Writes a rule's outcome with its own facts in parentheses, one level deep.
	#writeRule(rule: RuleResult, context: AccountContext): AccountText {
		const named = this.#writeRuleName(rule, context)
		const verdict = this.#lexicon.rules[rule.state]
		const facts = this.#readReasons(rule, context).flatMap((reason) => {
			const concluding = this.#findConcluding(reason, context)
			return concluding.length === 0
				? [this.#writeFact(reason, context.faults)]
				: concluding.map((entry) => this.#writeSettled(entry, context))
		})
		if (facts.length === 0) return this.#writeSettled(rule, context)
		const cited = renderCitedReasons(facts, this.#lexicon, (count) => this.#writeMore(count))
		return {
			text: this.line('reason.rule', { name: named.text, verdict, reasons: cited.text }),
			gaps: [...named.gaps, ...cited.gaps],
		}
	}

	#writeSettled(rule: RuleResult, context: AccountContext): AccountText {
		const named = this.#writeRuleName(rule, context)
		return {
			text: this.line('rule.settled', {
				name: named.text,
				verdict: this.#lexicon.rules[rule.state],
			}),
			gaps: named.gaps,
		}
	}

	// A chain of rules too long for the stack keeps the lines it could nest.
	#reasonLines(
		reasons: readonly RuleReason[],
		context: AccountContext,
		seen: Set<string>,
	): readonly AccountLine[] {
		const lines = attempt(() =>
			reasons.flatMap((reason) => {
				const concluding = this.#findConcluding(reason, context)
				return concluding.length === 0
					? [this.#factLine(reason, context.faults)]
					: concluding.map((rule) => this.#ruleLine(rule, context, seen, reason))
			}),
		)
		return isSuccess(lines) ? lines.value : []
	}

	#factLine(
		reason: RuleReason,
		faults: readonly AuditFault[],
		source: AccountSource = {},
	): AccountLine {
		const fault = this.#findFault(reason, faults)
		return buildAccountLine({
			role: 'reason',
			state: reason.result.state,
			decisive: true,
			...this.#writeFact(reason, faults),
			source: { ...source, ...reason, ...(fault === undefined ? {} : { fault }) },
		})
	}

	#findFault({ check, result }: RuleReason, faults: readonly AuditFault[]): AuditFault | undefined {
		return result.state === 'unread'
			? faults.find((fault) => formatField(fault.path) === formatField(check.field))
			: undefined
	}

	// The rules that fixed a derived key: the first that concluded it, or every one that did not.
	#findConcluding(reason: RuleReason, context: AccountContext): readonly RuleResult[] {
		const key = formatField(reason.check.field)
		const concluding = (context.concluders.get(key) ?? []).flatMap((rule) => {
			const read = context.results.get(rule.id)
			return read === undefined ? [] : [read]
		})
		const met = concluding.find((rule) => rule.state === 'met')
		if (met !== undefined) return [met]
		const unread = concluding.filter((rule) => rule.state === 'unread')
		return reason.result.state === 'unread' && unread.length > 0 ? unread : concluding
	}

	// States one check as a true sentence about its field, whichever way it read.
	#writeFact(reason: RuleReason, faults: readonly AuditFault[]): AccountText {
		const { check, result } = reason
		const { field, operator } = check
		if (result.state === 'unread') {
			const fault = this.#findFault(reason, faults)
			if (fault !== undefined) return this.#writeFault(fault, readExpectedKind(check))
			if (result.actual === undefined) return this.#writeUnread(field)
		}
		const actual = this.value(field, result.actual)
		// A value that was read and fits no comparison prints alone, because nothing settled it.
		if (result.state === 'unread') {
			const text = this.line('fact.equal', { label: this.label(field), actual })
			return { text, gaps: this.#collectCheckGaps(check) }
		}
		const holds = result.state === 'met'
		// A boolean's value says both what it is and what it is not.
		const said = isBoolean(result.actual) || holds === (operator === 'equals')
		if ((operator === 'equals' || operator === 'not') && said) {
			const text = this.line('fact.equal', { label: this.label(field), actual })
			return { text, gaps: this.#collectCheckGaps(check) }
		}
		return this.#writeCheck(check, holds, 'fact', { actual })
	}

	// Writes a check in its holding or failing words, as a fact or as a condition.
	#writeCheck(
		check: Check,
		holds: boolean,
		frame: 'fact' | 'condition',
		slots: Readonly<Record<string, string>>,
	): AccountText {
		const { field, operator, value: expected } = check
		const gaps = this.#collectCheckGaps(check)
		const phrase = this.#lexicon.comparisons[operator]
		const values = {
			...slots,
			label: this.label(field),
			comparison: holds ? phrase.holds : phrase.fails,
		}
		// A fact counts a long list, and a condition prints it whole, because it states the rule.
		if (
			frame === 'fact' &&
			isArray(expected) &&
			(operator === 'any' || operator === 'none') &&
			(expected.length === 0 || expected.length > this.#lexicon.limits.list)
		) {
			const count = this.#plain.format(expected.length)
			return { text: this.line('fact.listed', { ...values, count }), gaps }
		}
		return {
			text: this.line(`${frame}.compared`, { ...values, expected: this.#writeExpected(check) }),
			gaps,
		}
	}

	#writeExpected({ field, operator, value: expected }: Check): string {
		if (!isArray(expected)) return this.value(field, expected)
		if (expected.length === 0) return '[]'
		if (operator === 'any' || operator === 'none') {
			return this.#writeList(field, expected, this.#either)
		}
		if (operator !== 'between' && operator !== 'outside') return this.value(field, expected)
		const [minimum, maximum] = expected
		return this.line('value.range', {
			minimum: this.value(field, minimum),
			maximum: this.value(field, maximum),
		})
	}

	#collectCheckGaps(check: Check): readonly GlossaryGap[] {
		return collectFieldGaps(check.field, matchesNumericCheck(check), this.#glossary, this.#units)
	}

	// Only the label prints, so only the label can be missing.
	#collectLabelGaps(field: FieldPath): readonly GlossaryGap[] {
		return collectFieldGaps(field, false, this.#glossary, this.#units).filter(
			(gap) => gap.word === 'label',
		)
	}

	#worksheetLines(definition: Definition, result: QuantitativeResult): readonly AccountLine[] {
		const authored = definition.reasoning === 'quantitative' ? definition : undefined
		const unit = findWord(this.#glossary.values, definition.id)
		const context: WorksheetContext = {
			groups: new Map((authored?.groups ?? []).map((group) => [group.id, group])),
			faults: result.faults,
			refusals: result.refusals,
			stated: result.success && isFiniteNumber(result.value),
			unit: authored === undefined ? unit : this.#findValueUnit(authored),
		}
		const groups = result.groups.map((group) => this.#groupLine(group, context))
		if (!context.stated) return [this.#causeLine(definition, result, context), ...groups]
		const named = this.#writeName('definition', definition)
		const value = this.#writeNumber(unit, result.value)
		const gaps = collectUnitGaps(unit, this.#units)
		const verdict = buildAccountLine({
			role: 'verdict',
			decisive: true,
			text: this.line('result.value', { name: named.text, value }),
			gaps: [...named.gaps, ...gaps],
		})
		return [
			verdict,
			...this.#baseLines(authored?.base, context.unit),
			...groups,
			...this.#boundsLines(authored?.bounds, context.unit),
			...(this.#matchesRounded(authored, result) ? this.#precisionLines(authored?.precision) : []),
			...this.#totalLines(authored, value, gaps),
		]
	}

	// Whether the value is other than its groups, base, and bounds give, which a precision moved.
	#matchesRounded(
		definition: QuantitativeDefinition | undefined,
		result: QuantitativeResult,
	): boolean {
		if (definition === undefined) return false
		const { aggregation, base = DEFAULT_BASE, bounds } = definition
		const values = result.groups.filter((group) => group.applied).map((group) => group.value)
		return clamp(base + this.#aggregator.aggregate(values, aggregation), bounds) !== result.value
	}

	// A base, a weight, and a bound print wherever one is authored, so a worksheet's numbers can be
	// followed. A bound states its range alone, because a result does not say whether one applied.
	#baseLines(
		base: number | undefined,
		unit: string | undefined,
		source: AccountSource = {},
	): readonly AccountLine[] {
		if (base === 0 || !isFiniteNumber(base)) return []
		const value = this.#writeNumber(unit, base)
		return [this.#settingLine(this.line('worksheet.base', { value }), unit, source)]
	}

	// The least and the greatest value use no weight.
	#weightLines(
		weight: number | undefined,
		aggregation: Aggregation | undefined,
		source: AccountSource,
	): readonly AccountLine[] {
		if (aggregation === 'minimum' || aggregation === 'maximum') return []
		if (weight === 1 || !isFiniteNumber(weight)) return []
		const value = this.#writeNumber(undefined, weight)
		return [this.#settingLine(this.line('worksheet.weight', { value }), undefined, source)]
	}

	#boundsLines(
		authored: Bounds | undefined,
		unit: string | undefined,
		source: AccountSource = {},
	): readonly AccountLine[] {
		const bounds = this.#writeBounds(authored, unit)
		return bounds === undefined
			? []
			: [this.#settingLine(this.line('worksheet.bounds', { bounds }), unit, source)]
	}

	#writeBounds(bounds: Bounds | undefined, unit: string | undefined): string | undefined {
		const minimum = isFiniteNumber(bounds?.minimum)
			? this.#writeNumber(unit, bounds.minimum)
			: undefined
		const maximum = isFiniteNumber(bounds?.maximum)
			? this.#writeNumber(unit, bounds.maximum)
			: undefined
		if (minimum === undefined) {
			return maximum === undefined ? undefined : this.line('value.maximum', { maximum })
		}
		return maximum === undefined
			? this.line('value.minimum', { minimum })
			: this.line('value.range', { minimum, maximum })
	}

	// An operand the engine defaults prints as the engine takes it.
	#changesLines(
		transforms: readonly Transform[] | undefined,
		source: AccountSource,
	): readonly AccountLine[] {
		if (transforms === undefined || transforms.length === 0) return []
		const changes = transforms
			.map(({ operation, operand }) =>
				this.#fill(findWord(this.#lexicon.transforms, operation) ?? '', {
					operand: this.#writeNumber(undefined, resolveOperand(operation, operand)),
				}),
			)
			.join(this.#lexicon.joins.steps)
		return [this.#settingLine(this.line('worksheet.changes', { changes }), undefined, source)]
	}

	#precisionLines(precision: number | undefined): readonly AccountLine[] {
		if (!isInteger(precision)) return []
		const places = this.#plain.format(precision)
		return [this.#settingLine(this.line('worksheet.precision', { places }), undefined, {})]
	}

	#settingLine(text: string, unit: string | undefined, source: AccountSource): AccountLine {
		return buildAccountLine({
			role: 'step',
			decisive: true,
			text,
			source,
			gaps: collectUnitGaps(unit, this.#units),
		})
	}

	// A guide prints its settings at full detail alone.
	#guideLines(settings: readonly AccountLine[]): readonly AccountLine[] {
		return settings.map((line) => ({ ...line, role: 'condition', decisive: false }))
	}

	// The total prints only where the aggregation alone gives the value, because a bound or a base
	// beside an average, say, would make its name false.
	#totalLines(
		definition: QuantitativeDefinition | undefined,
		value: string,
		gaps: readonly GlossaryGap[],
	): readonly AccountLine[] {
		if (definition === undefined || definition.bounds !== undefined) return []
		const { aggregation, base } = definition
		if (aggregation !== 'sum' && base !== undefined && base !== 0) return []
		const word = this.#lexicon.aggregations[aggregation]
		return [
			buildAccountLine({
				role: 'step',
				decisive: true,
				text: this.line('worksheet.total', { aggregation: word, value }),
				gaps,
			}),
		]
	}

	// The refusal names each part that refused, each factor left unread, and each field left unread.
	#causeLine(
		definition: Definition,
		result: QuantitativeResult,
		context: WorksheetContext,
	): AccountLine {
		const causes = [
			...result.refusals.map((refusal) =>
				this.#refusalLine(refusal, definition, this.#refusedEvidence(refusal, result, context)),
			),
			...result.groups.flatMap((group) =>
				group.factors
					.filter((factor) => this.#matchesUnread(group, factor, context))
					.map((factor) => this.#factorLine(group, factor, context, true)),
			),
		]
		const named = collectFaultFields(causes)
		const rest = result.faults
			.filter((fault) => !named.has(formatField(fault.path)))
			.map((fault) => this.#faultLine(fault))
		return this.#refusedLine(
			definition,
			[...causes.map((cause) => this.#writeCause(cause)), ...rest],
			[...causes, ...rest],
		)
	}

	// A refusal's own words say why its factor failed, beside the checks a required one needed and the
	// number an unusable one came from.
	#refusedEvidence(
		refusal: ReasonRefusal,
		result: QuantitativeResult,
		context: WorksheetContext,
	): readonly AccountLine[] {
		const group = result.groups.find((entry) => entry.id === refusal.group)
		const factor = group?.factors.find((entry) => entry.id === refusal.factor)
		if (group === undefined || factor === undefined) return []
		const authored = this.#findFactor(group, factor, context)
		if (authored === undefined) return []
		return refusal.cause === 'required' || factor.raw !== undefined
			? this.#evidenceLines(authored, factor, context, { group: group.id, factor: factor.id })
			: []
	}

	// A factor whose gate or whose source could not be read, which no refusal names.
	#matchesUnread(group: GroupResult, factor: FactorResult, context: WorksheetContext): boolean {
		if (factor.applied || this.#findRefusals(group, factor, context).length > 0) return false
		const states = (factor.checks ?? []).map((check) => check.state)
		return states.length === 0 || combineStates('and', states) !== 'unmet'
	}

	#findRefusals(
		group: GroupResult,
		factor: FactorResult,
		context: WorksheetContext,
	): readonly ReasonRefusal[] {
		return context.refusals.filter(
			(refusal) => refusal.group === group.id && refusal.factor === factor.id,
		)
	}

	// A factor that did not apply was gated out where one of its checks is not met.
	#matchesGated(factor: FactorResult): boolean {
		return !factor.applied && (factor.checks ?? []).some((check) => check.state !== 'met')
	}

	#writeCause(line: AccountLine): AccountText {
		if (line.lines.length === 0) return line
		const cited = renderCitedReasons(line.lines, this.#lexicon, (count) => this.#writeMore(count))
		return {
			text: this.line('reason.step', { outcome: line.text, reasons: cited.text }),
			gaps: [...line.gaps, ...cited.gaps],
		}
	}

	#findFactor(
		group: GroupResult,
		factor: FactorResult,
		context: WorksheetContext,
	): Factor | undefined {
		return context.groups.get(group.id)?.factors.find((entry) => entry.id === factor.id)
	}

	#groupLine(group: GroupResult, context: WorksheetContext): AccountLine {
		const authored = context.groups.get(group.id)
		const named = this.#writeName('group', authored ?? { id: group.id, name: group.id })
		const stated = context.stated && group.applied
		const unit = authored?.aggregation === 'product' ? undefined : context.unit
		const source = { group: group.id }
		const factors = group.factors.map((factor) =>
			this.#factorLine(
				group,
				factor,
				{ ...context, stated: context.stated && (group.applied || !factor.applied), unit },
				context.stated,
			),
		)
		return buildAccountLine({
			role: 'step',
			decisive: stated,
			...this.#writeStep('worksheet.group', named, group, stated, context.unit),
			source,
			lines: stated
				? [
						...this.#baseLines(authored?.base, context.unit, source),
						...factors,
						...this.#boundsLines(authored?.bounds, context.unit, source),
					]
				: factors,
		})
	}

	// A step that applied states its number where one is an answer, and one that did not states none.
	#writeStep(
		frame: FrameName,
		named: AccountText,
		step: { readonly applied: boolean; readonly value: number },
		stated: boolean,
		unit: string | undefined,
	): AccountText {
		const name = named.text
		if (!step.applied) return { text: this.line('worksheet.unapplied', { name }), gaps: named.gaps }
		if (!stated || !isFiniteNumber(step.value)) {
			return { text: this.line('worksheet.applied', { name }), gaps: named.gaps }
		}
		return {
			text: this.line(frame, { name, value: this.#writeNumber(unit, step.value) }),
			gaps: [...named.gaps, ...collectUnitGaps(unit, this.#units)],
		}
	}

	#factorLine(
		group: GroupResult,
		factor: FactorResult,
		context: WorksheetContext,
		nested: boolean,
	): AccountLine {
		const authored = this.#findFactor(group, factor, context)
		const named = this.#writeName('factor', authored ?? { id: factor.id, name: factor.id })
		const source = { group: group.id, factor: factor.id }
		const lines =
			!nested || authored === undefined || (factor.applied && !context.stated)
				? []
				: this.#evidenceLines(authored, factor, context, source)
		const step = this.#writeStep('worksheet.factor', named, factor, context.stated, context.unit)
		if (factor.applied) {
			const aggregation = context.groups.get(group.id)?.aggregation
			// The changes account for the number only beside the one they start from.
			const transforms = isFiniteNumber(factor.raw) ? authored?.transforms : undefined
			const settings = context.stated
				? [
						...this.#changesLines(transforms, source),
						...this.#boundsLines(authored?.bounds, context.unit, source),
						...this.#weightLines(authored?.weight, aggregation, source),
					]
				: []
			return buildAccountLine({
				role: 'step',
				decisive: context.stated,
				...step,
				source,
				lines: [...lines, ...settings],
			})
		}
		const name = named.text
		const cited = renderCitedReasons(lines, this.#lexicon, (count) => this.#writeMore(count))
		const gated = this.#matchesGated(factor)
		const refused = this.#findRefusals(group, factor, context).some(
			(refusal) => refusal.cause !== 'source',
		)
		const text = gated || refused ? step.text : this.line('worksheet.empty', { name })
		const summary = gated
			? this.line('worksheet.blocked', { name, reasons: cited.text })
			: this.line('reason.step', { outcome: text, reasons: cited.text })
		return buildAccountLine({
			role: 'step',
			decisive: nested && !context.stated,
			text,
			...(lines.length === 0 ? {} : { summary }),
			source,
			gaps: [...named.gaps, ...cited.gaps],
			lines,
		})
	}

	// What a factor's outcome was written from: the checks that gated it, the field its source
	// could not read, or where its number came from.
	#evidenceLines(
		factor: Factor,
		result: FactorResult,
		context: WorksheetContext,
		source: AccountSource,
	): readonly AccountLine[] {
		if (this.#matchesGated(result)) {
			const read = result.checks ?? []
			if (!matchesChecks(factor.checks ?? [], read)) return []
			const reasons = read.map((entry) => ({ check: entry.check, result: entry }))
			const states = reasons.map((reason) => reason.result.state)
			return findDecidingOperands('and', states).flatMap((index) => {
				const reason = reasons[index]
				return reason === undefined ? [] : [this.#factLine(reason, context.faults, source)]
			})
		}
		const origin = factor.source
		const fault =
			origin.origin === 'static' || result.raw !== undefined
				? undefined
				: context.faults.find((entry) => formatField(entry.path) === formatField(origin.field))
		const kind = origin.origin === 'lookup' ? 'union' : 'number'
		if (fault !== undefined) return [this.#faultLine(fault, source, kind)]
		// A factor with no value says where it looked and what it missed, and no number of its own.
		if (!result.applied && origin.origin === 'static') return []
		if (!result.applied && result.raw === undefined) {
			const missed = origin.origin === 'lookup' || origin.origin === 'range'
			return missed && result.actual !== undefined
				? [
						buildAccountLine({
							role: 'reason',
							decisive: true,
							...this.#writeRead('source.missed', origin.field, result.actual),
							source,
						}),
					]
				: []
		}
		return this.#writeSource(factor, context.unit, result).map((entry) =>
			buildAccountLine({ role: 'reason', decisive: true, ...entry, source }),
		)
	}

	// States where a factor's number comes from, and, of one that applied, the number before its
	// changes.
	#writeSource(
		factor: Factor,
		unit: string | undefined,
		result?: FactorResult,
	): readonly AccountText[] {
		const { source } = factor
		const raw = result?.raw
		if (source.origin === 'static') {
			if (!isFiniteNumber(source.value)) return []
			const kept = matchesChangedFactor(factor) ? undefined : unit
			const value = this.#writeNumber(kept, source.value)
			const gaps = collectUnitGaps(kept, this.#units)
			return [{ text: this.line('source.static', { value }), gaps }]
		}
		const label = this.label(source.field)
		const gaps = this.#collectLabelGaps(source.field)
		if (source.origin === 'field') {
			if (raw === undefined) return [{ text: this.line('source.field', { label }), gaps }]
			return [
				{
					text: this.line('fact.equal', { label, actual: this.value(source.field, raw) }),
					gaps: collectFieldGaps(source.field, true, this.#glossary, this.#units),
				},
			]
		}
		const frame: FrameName =
			result?.fallback === true ? 'source.fallback' : `source.${source.origin}`
		const chosen = this.#writeRead(frame, source.field, result?.actual)
		const authored = (factor.transforms ?? []).length > 0
		const kept = raw === result?.value && !authored
		if (result?.applied !== true || kept || !isFiniteNumber(raw)) return [chosen]
		const value = this.#writeNumber(undefined, raw)
		return [chosen, { text: this.line('worksheet.raw', { value }), gaps: [] }]
	}

	// States where a lookup or a range looked, with the value it read where its result holds one.
	#writeRead(frame: FrameName, field: FieldPath, actual: unknown): AccountText {
		const label = this.label(field)
		const text = this.line(frame, { label })
		if (actual === undefined) return { text, gaps: this.#collectLabelGaps(field) }
		const fact = this.line('fact.equal', { label, actual: this.value(field, actual) })
		return {
			text: this.line('source.read', { source: text, fact }),
			gaps: collectFieldGaps(field, isNumber(actual), this.#glossary, this.#units),
		}
	}

	#partLines(definition: Definition): readonly AccountLine[] {
		switch (definition.reasoning) {
			case 'logical':
				return this.#ruleGuide(definition)
			case 'quantitative':
				return definition.groups
					.filter((group) => group.enabled !== false)
					.map((group) => this.#groupGuide(group, definition))
			case 'symbolic':
				return definition.equations.map((equation) => this.#equationGuide(equation))
			case 'deductive': {
				const keyed = matchesSubjectKeys(definition, this.#glossary)
				return definition.deductions
					.filter((deduction) => deduction.enabled !== false)
					.map((deduction) => this.#deductionGuide(deduction, keyed))
			}
		}
	}

	#definitionGuide(definition: Definition): readonly AccountLine[] {
		if (definition.reasoning === 'symbolic') {
			return this.#guideLines(this.#precisionLines(definition.precision))
		}
		if (definition.reasoning !== 'quantitative') return []
		const unit = this.#findValueUnit(definition)
		return [
			this.#aggregationLine(definition),
			...this.#guideLines([
				...this.#baseLines(definition.base, unit),
				...this.#boundsLines(definition.bounds, unit),
				...this.#precisionLines(definition.precision),
			]),
		]
	}

	// A part of a product is no amount, so its number prints plain.
	#findValueUnit(definition: QuantitativeDefinition): string | undefined {
		return definition.aggregation === 'product'
			? undefined
			: findWord(this.#glossary.values, definition.id)
	}

	#equationGuide(equation: Equation): AccountLine {
		const source = { equation: equation.id }
		return this.#partLine(this.#writeName('equation', equation), source, equation.description, [
			...this.#equationLines(equation, 'condition'),
			buildAccountLine({
				role: 'condition',
				decisive: true,
				text: this.line('equation.target', { label: this.label(equation.target) }),
				source,
				gaps: this.#collectLabelGaps(equation.target),
			}),
		])
	}

	// A deduction with no premises refuses its run, so it concludes nothing.
	#deductionGuide(deduction: Deduction, keyed: boolean): AccountLine {
		const source = { deduction: deduction.id }
		const conclusion = this.#writePattern(deduction.conclusion, keyed)
		const premises = deduction.premises.map((premise) => this.#writePattern(premise, keyed))
		const confidence = this.#writeConfidence(deduction.confidence)
		return this.#partLine(this.#writeName('deduction', deduction), source, deduction.description, [
			...(premises.length === 0
				? []
				: [
						buildAccountLine({
							role: 'condition',
							decisive: true,
							text: this.line('deduction.rule', {
								conclusion: conclusion.text,
								premises: this.#every.format(premises.map((premise) => premise.text)),
							}),
							source,
							gaps: [...conclusion.gaps, ...premises.flatMap((premise) => premise.gaps)],
						}),
					]),
			...(confidence === undefined
				? []
				: [
						buildAccountLine({
							role: 'condition',
							decisive: true,
							text: this.line('deduction.confidence', { confidence }),
							source,
						}),
					]),
		])
	}

	// A part's line names it once, so the condition nested beneath leaves the name out.
	#partLine(
		named: AccountText,
		source: AccountSource,
		description: string | undefined,
		lines: readonly AccountLine[],
		written?: AccountText,
	): AccountLine {
		const name = named.text
		const condition = written?.text
		return buildAccountLine({
			role: 'condition',
			decisive: true,
			...named,
			...(condition === undefined
				? {}
				: { summary: this.line('rule.condition', { name, condition }) }),
			gaps: [...named.gaps, ...(written?.gaps ?? [])],
			source,
			lines: [
				...this.#descriptionLines(description),
				...lines,
				...(written === undefined
					? []
					: [
							buildAccountLine({
								role: 'condition',
								decisive: true,
								text: this.line('condition.when', { condition: written.text }),
								source,
								gaps: written.gaps,
							}),
						]),
			],
		})
	}

	#descriptionLines(description: string | undefined): readonly AccountLine[] {
		return description === undefined || description.trim() === ''
			? []
			: [buildAccountLine({ role: 'condition', text: description })]
	}

	#aggregationLine(aggregated: FactorGroup | QuantitativeDefinition): AccountLine {
		const aggregation = this.#lexicon.aggregations[aggregated.aggregation]
		return buildAccountLine({
			role: 'condition',
			decisive: true,
			text: this.line('group.aggregation', { aggregation }),
		})
	}

	#ruleGuide(definition: LogicalDefinition): readonly AccountLine[] {
		const rules = definition.rules.filter((rule) => rule.enabled !== false)
		const concluders = collectConcluders(rules)
		return rules.map((rule) => {
			const named = this.#writeName('rule', rule)
			const condition = this.#writePremises(rule.premises, concluders)
			return this.#partLine(named, { rule: rule.id }, rule.description, [], condition)
		})
	}

	#groupGuide(group: FactorGroup, definition: QuantitativeDefinition): AccountLine {
		const source = { group: group.id }
		const total = this.#findValueUnit(definition)
		const unit = group.aggregation === 'product' ? undefined : total
		const strict = this.#settingLine(this.line('worksheet.strict', {}), undefined, source)
		const settings = [
			...this.#baseLines(group.base, total, source),
			...this.#boundsLines(group.bounds, total, source),
			...(group.strict === true ? [strict] : []),
		]
		const factors = group.factors
			.filter((factor) => factor.enabled !== false)
			.map((factor) => this.#factorGuide(factor, group, unit))
		return this.#partLine(this.#writeName('group', group), source, group.description, [
			this.#aggregationLine(group),
			...this.#guideLines(settings),
			...factors,
		])
	}

	#factorGuide(factor: Factor, group: FactorGroup, unit: string | undefined): AccountLine {
		const source = { group: group.id, factor: factor.id }
		const named = this.#writeName('factor', factor)
		const origin = this.#writeSource(factor, unit).map((entry) =>
			buildAccountLine({
				role: 'condition',
				decisive: true,
				...entry,
				source,
				lines: this.#guideLines(this.#tableLines(factor, unit, source)),
			}),
		)
		const required = this.#settingLine(this.line('worksheet.required', {}), undefined, source)
		const settings = [
			...this.#changesLines(factor.transforms, source),
			...this.#boundsLines(factor.bounds, unit, source),
			...this.#weightLines(factor.weight, group.aggregation, source),
			...(factor.required === true ? [required] : []),
		]
		const checks = (factor.checks ?? []).map((check): Expression => ({ form: 'atom', check }))
		const gate = this.#writePremises(checks, new Map())
		const lines = [...origin, ...this.#guideLines(settings)]
		return this.#partLine(named, source, factor.description, lines, gate)
	}

	// Every entry of a lookup or band of a range, in the order the engine reads them, and the fallback
	// both can take. Their numbers stand before the factor's changes.
	#tableLines(
		factor: Factor,
		unit: string | undefined,
		source: AccountSource,
	): readonly AccountLine[] {
		const { source: table, fallback } = factor
		if (table.origin === 'static' || table.origin === 'field') return []
		const kept = matchesChangedFactor(factor) ? undefined : unit
		const entries =
			table.origin === 'range'
				? table.ranges.map((range) => this.#bandLine(range, table.field, kept, source))
				: Object.entries(table.table).map(([key, entry]) =>
						this.#settingLine(
							this.line('source.entry', {
								key: this.#writeScalar(undefined, key),
								value: this.#writeNumber(kept, entry),
							}),
							kept,
							source,
						),
					)
		if (!isFiniteNumber(fallback)) return entries
		const value = this.#writeNumber(kept, fallback)
		return [...entries, this.#settingLine(this.line('worksheet.fallback', { value }), kept, source)]
	}

	#bandLine(
		band: FactorRange,
		field: FieldPath,
		unit: string | undefined,
		source: AccountSource,
	): AccountLine {
		const bounds = this.#writeBounds(
			band.bounds,
			findWord(this.#glossary.units, formatField(field)),
		)
		const gaps = collectFieldGaps(field, true, this.#glossary, this.#units)
		return buildAccountLine({
			role: 'step',
			decisive: true,
			text: this.line('source.band', {
				range: bounds ?? this.line('value.any', {}),
				value: this.#writeNumber(unit, band.value),
			}),
			source,
			gaps: [
				...(bounds === undefined ? [] : gaps.filter((gap) => gap.word !== 'label')),
				...collectUnitGaps(unit, this.#units),
			],
		})
	}

	// A tree too deep to walk has no condition to print.
	#writePremises(
		premises: readonly Expression[],
		concluders: ReadonlyMap<string, readonly Rule[]>,
	): AccountText | undefined {
		if (premises.length === 0) return undefined
		const every: Expression = { form: 'compound', operator: 'and', operands: premises }
		const written = attempt(() => this.#writeCondition(every, false, concluders))
		return isSuccess(written) ? written.value : undefined
	}

	// Writes an expression as a condition, parenthesized where it stands inside another.
	#writeCondition(
		expression: Expression,
		inner: boolean,
		concluders: ReadonlyMap<string, readonly Rule[]>,
	): AccountText {
		const sole = findSoleExpression(expression)
		if (sole.form === 'atom') return this.#writeAtom(sole.check, true, inner, concluders)
		const { operator, operands } = sole
		if (operator === 'not') return this.#writeNegation(operands, inner, concluders)
		if (operator === 'implies') return this.#writeImplication(operands, true, inner, concluders)
		const parts = operands.map((operand) => this.#writeCondition(operand, true, concluders))
		const [first, second] = parts
		const gaps = parts.flatMap((part) => part.gaps)
		if (operator === 'and' || operator === 'or') {
			const list = operator === 'and' ? this.#every : this.#either
			return this.#writeGroup(list.format(parts.map((part) => part.text)), gaps, inner)
		}
		if (first === undefined || second === undefined || parts.length !== 2) {
			return { text: this.#lexicon.missing, gaps }
		}
		const slots = { first: first.text, second: second.text }
		return this.#writeGroup(this.line('condition.xor', slots), gaps, inner)
	}

	// An implication reads as its equivalent, the failing words of its first operand or its second;
	// one that fails, as its first operand and the failing words of its second.
	#writeImplication(
		operands: readonly Expression[],
		holds: boolean,
		inner: boolean,
		concluders: ReadonlyMap<string, readonly Rule[]>,
	): AccountText {
		const [first, second] = operands
		if (first === undefined || second === undefined || operands.length !== 2) {
			return { text: this.#lexicon.missing, gaps: [] }
		}
		const parts = holds
			? [
					this.#writeNegation([first], true, concluders),
					this.#writeCondition(second, true, concluders),
				]
			: [
					this.#writeCondition(first, true, concluders),
					this.#writeNegation([second], true, concluders),
				]
		const list = holds ? this.#either : this.#every
		const gaps = parts.flatMap((part) => part.gaps)
		return this.#writeGroup(list.format(parts.map((part) => part.text)), gaps, inner)
	}

	#writeGroup(condition: string, gaps: readonly GlossaryGap[], inner: boolean): AccountText {
		return { text: inner ? this.line('condition.group', { condition }) : condition, gaps }
	}

	// Under `not`, a check takes its failing words, a second `not` cancels the first, and an
	// implication reads as what makes it fail.
	#writeNegation(
		operands: readonly Expression[],
		inner: boolean,
		concluders: ReadonlyMap<string, readonly Rule[]>,
	): AccountText {
		const [operand] = operands
		if (operand === undefined || operands.length !== 1) {
			return { text: this.#lexicon.missing, gaps: [] }
		}
		const sole = findSoleExpression(operand)
		if (sole.form === 'atom') return this.#writeAtom(sole.check, false, inner, concluders)
		const [twice, ...rest] = sole.operands
		if (sole.operator === 'not' && twice !== undefined && rest.length === 0) {
			return this.#writeCondition(twice, inner, concluders)
		}
		if (sole.operator === 'implies') {
			return this.#writeImplication(sole.operands, false, inner, concluders)
		}
		const written = this.#writeCondition(sole, false, concluders)
		return {
			text: this.line('condition.not', { condition: written.text }),
			gaps: written.gaps,
		}
	}

	// A conclusion key reads as the rules that bear on it; any other check as its own words.
	#writeAtom(
		check: Check,
		holds: boolean,
		inner: boolean,
		concluders: ReadonlyMap<string, readonly Rule[]>,
	): AccountText {
		const rules = findConditionRules(check, concluders)
		const { field, operator, value: expected } = check
		if (rules.length === 0) {
			if ((operator === 'equals' && holds) || (operator === 'not' && !holds)) {
				const slots = { label: this.label(field), expected: this.value(field, expected) }
				return {
					text: this.line('condition.equal', slots),
					gaps: this.#collectCheckGaps(check),
				}
			}
			const written = this.#writeCheck(check, holds, 'condition', {})
			// A list's own joining text would read as the condition's.
			const listed = (operator === 'any' || operator === 'none') && isArray(expected)
			return this.#writeGroup(written.text, written.gaps, inner && listed && expected.length > 1)
		}
		const applies = holds === (readClosedState(operator) !== 'met')
		const verdict = this.#lexicon.rules[applies ? 'met' : 'unmet']
		const named = rules.map((rule) => this.#writeName('rule', rule))
		const texts = named.map(({ text: name }) => this.line('rule.settled', { name, verdict }))
		const list = applies ? this.#either : this.#every
		return this.#writeGroup(
			list.format(texts),
			named.flatMap((entry) => entry.gaps),
			inner && rules.length > 1,
		)
	}

	// === Deterministic read-back verification

	// Validates the text length cap and expands contractions while keeping line breaks as clause boundaries.
	#normalizeReadback(text: string): string {
		const prepared = text.replaceAll('\u2019', "'")
		const whole = this.#normalizer.normalize(prepared)
		if (whole.changes.length === 0) {
			return prepared
				.split(TEXT_BREAK_PATTERN)
				.map((line) => collapseWhitespace(line))
				.filter((line) => line.length > 0)
				.join('\n')
		}
		return prepared
			.split(TEXT_BREAK_PATTERN)
			.map((line) =>
				line.includes("'") ? this.#normalizer.normalize(line).text : collapseWhitespace(line),
			)
			.filter((line) => line.length > 0)
			.join('\n')
	}

	// Detects whether the active locale uses a comma as its decimal separator.
	#usesCommaDecimal(): boolean {
		return this.#plain.format(1.5).includes(',')
	}

	// Scans numbers with NumberReader and recovers finite literals from unit-suffixed, parenthesized, signed, or range spans.
	#scanReadbackNumbers(text: string): readonly ReadNumber[] {
		const commaDecimal = this.#usesCommaDecimal()
		return this.#numberReader
			.read(text)
			.map((entry) => this.#recoverReadNumber(entry, commaDecimal))
	}

	#recoverReadNumber(entry: ReadNumber, commaDecimal: boolean): ReadNumber {
		if (entry.value !== undefined && isFiniteNumber(entry.value)) return entry
		const leading = /^\(+/.exec(entry.raw)?.[0].length ?? 0
		const trailing = /\)+$/.exec(entry.raw)?.[0].length ?? 0
		const trimmed = entry.raw.slice(leading, entry.raw.length - trailing)
		const start = entry.start + leading
		const end = Math.max(start, entry.end - trailing)
		const parsed = this.#parseLiteralNumber(trimmed, commaDecimal)
		if (parsed === undefined) return entry
		return {
			raw: trimmed,
			start,
			end,
			value: parsed.value,
			sentence: entry.sentence,
			segment: entry.segment,
			...(parsed.percent || entry.percent === true ? { percent: true } : {}),
			...(entry.money === true ? { money: true } : {}),
			...(entry.unit === undefined ? {} : { unit: entry.unit }),
		}
	}

	#parseLiteralNumber(
		raw: string,
		commaDecimal: boolean,
	): { readonly value: number; readonly percent: boolean } | undefined {
		const standard =
			/^(?<leadSign>[+-])?\s*(?:(?:us\$|c\$|a\$|usd|\$|\u20ac|\u00a3|\u00a5)\s*)?(?<midSign>[+-])?\s*(?<digits>(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*(?<percentMark>%|\bpercent\b|\bpct\b)?(?:\s+[a-z\u0080-\uffff./°]+)?$/i.exec(
				raw,
			)
		if (standard?.groups !== undefined) {
			const { leadSign, midSign, digits, percentMark } = standard.groups
			if (leadSign !== undefined && midSign !== undefined) return undefined
			if (digits === undefined) return undefined
			const magnitude = Number(digits.replace(/,/g, ''))
			if (!isFiniteNumber(magnitude)) return undefined
			const sign = leadSign === '-' || midSign === '-' ? -1 : 1
			return { value: sign * magnitude, percent: percentMark !== undefined }
		}
		if (!commaDecimal) return undefined
		const localized =
			/^(?<leadSign>[+-])?\s*(?:(?:us\$|c\$|a\$|usd|\$|\u20ac|\u00a3|\u00a5)\s*)?(?<midSign>[+-])?\s*(?<digits>(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?)\s*(?<percentMark>%|\bpercent\b|\bpct\b)?(?:\s+[a-z\u0080-\uffff./°]+)?$/i.exec(
				raw,
			)
		if (localized?.groups === undefined) return undefined
		const { leadSign, midSign, digits, percentMark } = localized.groups
		if (leadSign !== undefined && midSign !== undefined) return undefined
		if (digits === undefined) return undefined
		const magnitude = Number(digits.replace(/\./g, '').replace(',', '.'))
		if (!isFiniteNumber(magnitude)) return undefined
		const sign = leadSign === '-' || midSign === '-' ? -1 : 1
		return { value: sign * magnitude, percent: percentMark !== undefined }
	}

	#isScalarValue(value: unknown): value is number | string | boolean {
		return isFiniteNumber(value) || isBoolean(value) || (isString(value) && value.trim() !== '')
	}

	// Collects decisive fields and supplementary subject/non-decisive fields for swap, label, and missing-value checks.
	#collectReadbackFields(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		subject: Subject | undefined,
		singleLine: boolean,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly key: string
		readonly label: string
		readonly expected?: number | string | boolean
		readonly validValues: ReadonlyArray<number | string | boolean>
		readonly renderedStrings: readonly string[]
		readonly renderedNumbers: readonly number[]
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		const authoredMessages = this.#collectAuthoredFindingIds(result)
		const decisiveObservations = [
			...this.#walkDecisiveLines(
				definition,
				result,
				account.lines,
				authoredMessages,
				singleLine,
				undefined,
			),
			...this.#collectSymbolicSolutionObservations(definition, result),
			...this.#collectDeductiveKeyObservations(definition, result),
			...this.#collectFamilySlotObservations(result),
		]
		const supplementaryObservations = [
			...this.#collectNonDecisiveResultObservations(definition, result),
			...(subject === undefined ? [] : this.#collectSubjectObservations(subject, [], 0)),
		]
		const combined = [...decisiveObservations, ...supplementaryObservations]
		const orderedKeys = [...new Set(combined.map((entry) => formatField(entry.field)))]
		return orderedKeys.flatMap((key) => {
			const group = combined.filter((entry) => formatField(entry.field) === key)
			const first = group[0]
			if (first === undefined) return []
			const validValues = group.flatMap<number | string | boolean>((entry) =>
				entry.expected === undefined ? [] : [entry.expected],
			)
			const uniqueValues = validValues.filter(
				(value, index) => validValues.findIndex((other) => Object.is(other, value)) === index,
			)
			const expected = uniqueValues[0]
			const renderedStrings = uniqueValues.map((value) => this.value(first.field, value))
			const renderedNumbers = renderedStrings.flatMap((text) =>
				this.#scanReadbackNumbers(text).flatMap((scanned) =>
					scanned.value === undefined ? [] : [scanned.value],
				),
			)
			const requiredLabel = group.some((entry) => entry.requiredLabel)
			const requiredValue = group.some((entry) => entry.requiredValue)
			return [
				{
					field: first.field,
					key,
					label: this.label(first.field),
					...(expected === undefined ? {} : { expected }),
					validValues: uniqueValues,
					renderedStrings,
					renderedNumbers,
					requiredValue,
					requiredLabel,
				},
			]
		})
	}

	#collectAuthoredFindingIds(result: ReasonResult | FamilyResult): ReadonlySet<string> {
		if ('reasoning' in result) return new Set()
		const findings: readonly FamilyFinding[] =
			'findings' in result
				? result.findings
				: 'qualification' in result
					? [...result.qualification.findings, ...result.determinations]
					: []
		return new Set(
			findings
				.filter(
					(finding) =>
						finding.state === 'met' && finding.message !== undefined && finding.message.length > 0,
				)
				.map((finding) => finding.id),
		)
	}

	#walkDecisiveLines(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		lines: readonly AccountLine[],
		authoredMessages: ReadonlySet<string>,
		singleLine: boolean,
		insideAuthoredFinding: boolean | undefined,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected?: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		return lines
			.filter((line) => line.decisive)
			.flatMap((line) => {
				const inAuthored =
					insideAuthoredFinding === true ||
					(line.source.finding !== undefined && authoredMessages.has(line.source.finding))
				const own = this.#readLineObservation(definition, result, line, singleLine && inAuthored)
				return [
					...own,
					...this.#walkDecisiveLines(
						definition,
						result,
						line.lines,
						authoredMessages,
						singleLine,
						inAuthored,
					),
				]
			})
	}

	#readLineObservation(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		line: AccountLine,
		suppressedLabel: boolean,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected?: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		const { rule, check, result: checkResult, fault, refusal, group, factor } = line.source
		if (rule === undefined && check !== undefined) {
			if (checkResult !== undefined && checkResult.state !== 'unread') {
				const scalar = this.#isScalarValue(checkResult.actual) ? checkResult.actual : undefined
				return [
					{
						field: check.field,
						...(scalar === undefined ? {} : { expected: scalar }),
						requiredValue: scalar !== undefined,
						requiredLabel: !suppressedLabel,
					},
				]
			}
			return [{ field: check.field, requiredValue: false, requiredLabel: !suppressedLabel }]
		}
		if (fault !== undefined && fault.path.length > 0) {
			return [{ field: fault.path, requiredValue: false, requiredLabel: true }]
		}
		if (refusal?.field !== undefined) {
			const scalar = this.#isScalarValue(refusal.actual) ? refusal.actual : undefined
			return [
				{
					field: refusal.field,
					...(scalar === undefined ? {} : { expected: scalar }),
					requiredValue: scalar !== undefined,
					requiredLabel: true,
				},
			]
		}
		if (
			line.role === 'reason' &&
			group !== undefined &&
			factor !== undefined &&
			check === undefined &&
			fault === undefined &&
			refusal === undefined
		) {
			const found = this.#findFactorPair(definition, result, line.source)
			if (found === undefined || found.factor.source.origin === 'static') return []
			const rawValue =
				found.factor.source.origin === 'field' ? found.outcome?.raw : found.outcome?.actual
			const scalar = this.#isScalarValue(rawValue) ? rawValue : undefined
			return [
				{
					field: found.factor.source.field,
					...(scalar === undefined ? {} : { expected: scalar }),
					requiredValue: scalar !== undefined,
					requiredLabel: true,
				},
			]
		}
		return []
	}

	#findFactorPair(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		source: AccountSource,
	):
		| {
				readonly factor: Factor
				readonly outcome: FactorResult | FamilyWorksheetFactor | undefined
		  }
		| undefined {
		if (source.group === undefined || source.factor === undefined) return undefined
		const pairs = this.#collectQuantitativePairs(definition, result)
		for (const pair of pairs) {
			const authoredGroup = pair.definition.groups.find((entry) => entry.id === source.group)
			const authoredFactor = authoredGroup?.factors.find((entry) => entry.id === source.factor)
			if (authoredFactor === undefined) continue
			const outcomeGroup = pair.groups.find((entry) => entry.id === source.group)
			const outcomeFactor = outcomeGroup?.factors.find((entry) => entry.id === source.factor)
			return { factor: authoredFactor, outcome: outcomeFactor }
		}
		return undefined
	}

	#collectQuantitativePairs(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): ReadonlyArray<{
		readonly definition: QuantitativeDefinition
		readonly groups: ReadonlyArray<{
			readonly id: string
			readonly value?: number | null
			readonly factors: ReadonlyArray<FactorResult | FamilyWorksheetFactor>
		}>
	}> {
		if (
			'reasoning' in definition &&
			'reasoning' in result &&
			definition.reasoning === 'quantitative' &&
			result.reasoning === 'quantitative'
		) {
			return [{ definition, groups: result.groups }]
		}
		if (!('reasoning' in definition) && !('reasoning' in result)) {
			const ratingDefinition =
				'lines' in definition ? definition : 'rating' in definition ? definition.rating : undefined
			const ratingResult =
				'lines' in result ? result : 'rating' in result ? result.rating : undefined
			if (ratingDefinition === undefined || ratingResult === undefined) return []
			return ratingResult.lines.flatMap((lineResult, index) => {
				const paired = ratingDefinition.lines[index]
				const authored =
					paired?.id === lineResult.id
						? paired
						: ratingDefinition.lines.find((entry) => entry.id === lineResult.id)
				return authored === undefined
					? []
					: [{ definition: authored.rate, groups: lineResult.worksheet.groups }]
			})
		}
		return []
	}

	#collectSymbolicSolutionObservations(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected?: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		if (
			!('reasoning' in definition) ||
			!('reasoning' in result) ||
			definition.reasoning !== 'symbolic' ||
			result.reasoning !== 'symbolic' ||
			!result.success
		) {
			return []
		}
		return Object.entries(result.solutions).flatMap(([target, value]) =>
			isFiniteNumber(value)
				? [{ field: target, expected: value, requiredValue: true, requiredLabel: true }]
				: [],
		)
	}

	#collectDeductiveKeyObservations(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected?: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		if (
			!('reasoning' in definition) ||
			!('reasoning' in result) ||
			definition.reasoning !== 'deductive' ||
			result.reasoning !== 'deductive' ||
			!result.success ||
			!matchesSubjectKeys(definition, this.#glossary)
		) {
			return []
		}
		return result.derived.flatMap((fact) => {
			const key = findSubjectKey(fact, false)
			if (key === undefined) return []
			const scalar = this.#isScalarValue(fact.terms[1]) ? fact.terms[1] : undefined
			return [
				{
					field: key,
					...(scalar === undefined ? {} : { expected: scalar }),
					requiredValue: scalar !== undefined,
					requiredLabel: true,
				},
			]
		})
	}

	#collectFamilySlotObservations(result: ReasonResult | FamilyResult): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected?: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		if ('reasoning' in result) return []
		const findings: readonly FamilyFinding[] =
			'findings' in result
				? result.findings
				: 'qualification' in result
					? [...result.qualification.findings, ...result.determinations]
					: []
		return findings
			.filter((finding) => finding.state === 'met' && finding.message !== undefined)
			.flatMap((finding) =>
				(finding.message ?? []).flatMap((part) => {
					if (!isObject(part) || !('field' in part)) return []
					const scalar = this.#isScalarValue(part.actual) ? part.actual : undefined
					return scalar === undefined
						? []
						: [
								{
									field: part.field,
									expected: scalar,
									requiredValue: true,
									requiredLabel: false,
								},
							]
				}),
			)
	}

	#collectNonDecisiveResultObservations(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected?: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		if ('reasoning' in result && result.reasoning === 'logical') {
			return result.rules.flatMap((rule) =>
				rule.checks.flatMap((entry) =>
					entry.state !== 'unread' && this.#isScalarValue(entry.actual)
						? [
								{
									field: entry.check.field,
									expected: entry.actual,
									requiredValue: false,
									requiredLabel: false,
								},
							]
						: [],
				),
			)
		}
		const quantitativeObservations = this.#collectQuantitativePairs(definition, result).flatMap(
			(pair) =>
				pair.groups.flatMap((groupResult) => {
					const authoredGroup = pair.definition.groups.find((entry) => entry.id === groupResult.id)
					return groupResult.factors.flatMap((factorResult) => {
						const authoredFactor = authoredGroup?.factors.find(
							(entry) => entry.id === factorResult.id,
						)
						const sourceObservations = this.#readFactorSourceObservation(
							authoredFactor,
							factorResult,
						)
						const checkObservations = (factorResult.checks ?? []).flatMap((entry) =>
							entry.state !== 'unread' && this.#isScalarValue(entry.actual)
								? [
										{
											field: entry.check.field,
											expected: entry.actual,
											requiredValue: false,
											requiredLabel: false,
										},
									]
								: [],
						)
						return [...sourceObservations, ...checkObservations]
					})
				}),
		)
		if ('reasoning' in result) return quantitativeObservations
		const findings: readonly FamilyFinding[] =
			'findings' in result
				? result.findings
				: 'qualification' in result
					? [...result.qualification.findings, ...result.determinations]
					: []
		const findingObservations = findings.flatMap((finding) =>
			finding.checks.flatMap((entry) =>
				entry.state !== 'unread' && this.#isScalarValue(entry.actual)
					? [
							{
								field: entry.check.field,
								expected: entry.actual,
								requiredValue: false,
								requiredLabel: false,
							},
						]
					: [],
			),
		)
		const derivations =
			'derivations' in result
				? result.derivations
				: 'qualification' in result
					? result.qualification.derivations
					: []
		const derivationObservations = derivations.flatMap((derivation) =>
			isFiniteNumber(derivation.value)
				? [
						{
							field: ['qualification', derivation.id],
							expected: derivation.value,
							requiredValue: false,
							requiredLabel: false,
						},
					]
				: [],
		)
		return [...quantitativeObservations, ...findingObservations, ...derivationObservations]
	}

	#readFactorSourceObservation(
		authoredFactor: Factor | undefined,
		factorResult: FactorResult | FamilyWorksheetFactor,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		if (authoredFactor === undefined || authoredFactor.source.origin === 'static') return []
		const rawValue =
			authoredFactor.source.origin === 'field' ? factorResult.raw : factorResult.actual
		return this.#isScalarValue(rawValue)
			? [
					{
						field: authoredFactor.source.field,
						expected: rawValue,
						requiredValue: false,
						requiredLabel: false,
					},
				]
			: []
	}

	#collectSubjectObservations(
		record: unknown,
		prefix: readonly string[],
		depth: number,
	): ReadonlyArray<{
		readonly field: FieldPath
		readonly expected?: number | string | boolean
		readonly requiredValue: boolean
		readonly requiredLabel: boolean
	}> {
		if (depth > 8 || !isRecord(record)) return []
		return Object.entries(record).flatMap(([key, value]) => {
			const nextPath = [...prefix, key]
			const field: FieldPath = nextPath.length === 1 ? key : nextPath
			if (this.#isScalarValue(value)) {
				return [{ field, expected: value, requiredValue: false, requiredLabel: false }]
			}
			return isRecord(value) ? this.#collectSubjectObservations(value, nextPath, depth + 1) : []
		})
	}

	// Collects computed worksheet/line/definition outcomes by part name so a part heading is not misread as a field swap.
	#collectPartOutcomes(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): ReadonlyMap<string, readonly number[]> {
		const entries: ReadonlyArray<readonly [string, number]> = [
			...this.#collectDefinitionTotalOutcomes(definition, result),
			...this.#collectQuantitativePairs(definition, result).flatMap((pair) => [
				...pair.groups.flatMap((groupResult) => {
					const authoredGroup = pair.definition.groups.find((entry) => entry.id === groupResult.id)
					const groupName =
						authoredGroup === undefined
							? groupResult.id
							: renderName(authoredGroup, this.#lexicon.frames['value.quoted'])
					const groupPairs: ReadonlyArray<readonly [string, number]> = isFiniteNumber(
						groupResult.value,
					)
						? [[groupName.toLowerCase(), groupResult.value]]
						: []
					const factorPairs = groupResult.factors.flatMap<readonly [string, number]>(
						(factorResult) => {
							if (!isFiniteNumber(factorResult.value)) return []
							const authoredFactor = authoredGroup?.factors.find(
								(entry) => entry.id === factorResult.id,
							)
							const factorName =
								authoredFactor === undefined
									? factorResult.id
									: renderName(authoredFactor, this.#lexicon.frames['value.quoted'])
							return [[factorName.toLowerCase(), factorResult.value]]
						},
					)
					return [...groupPairs, ...factorPairs]
				}),
			]),
		]
		const keys = [...new Set(entries.map(([key]) => key))]
		return new Map(
			keys.map((key) => [
				key,
				entries.filter(([entryKey]) => entryKey === key).map(([, value]) => value),
			]),
		)
	}

	#collectDefinitionTotalOutcomes(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): ReadonlyArray<readonly [string, number]> {
		const definitionName = renderName(
			definition,
			this.#lexicon.frames['value.quoted'],
		).toLowerCase()
		if (
			'reasoning' in result &&
			result.reasoning === 'quantitative' &&
			isFiniteNumber(result.value)
		) {
			return [[definitionName, result.value]]
		}
		if (!('reasoning' in result) && 'lines' in result) {
			const totalEntry: ReadonlyArray<readonly [string, number]> = isFiniteNumber(result.total)
				? [[definitionName, result.total]]
				: []
			const lineEntries = result.lines.flatMap<readonly [string, number]>((line) =>
				isFiniteNumber(line.amount) ? [[line.name.toLowerCase(), line.amount]] : [],
			)
			return [...totalEntry, ...lineEntries]
		}
		if (!('reasoning' in result) && 'rating' in result && result.rating !== undefined) {
			const ratingName =
				!('reasoning' in definition) && 'rating' in definition && definition.rating !== undefined
					? renderName(definition.rating, this.#lexicon.frames['value.quoted']).toLowerCase()
					: definitionName
			const totalEntry: ReadonlyArray<readonly [string, number]> = isFiniteNumber(
				result.rating.total,
			)
				? [[ratingName, result.rating.total]]
				: []
			const lineEntries = result.rating.lines.flatMap<readonly [string, number]>((line) =>
				isFiniteNumber(line.amount) ? [[line.name.toLowerCase(), line.amount]] : [],
			)
			return [...totalEntry, ...lineEntries]
		}
		return []
	}

	// Collects every finite number grounded in the definition, result, account narration, and optional subject.
	#collectGroundedNumbers(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		fields: ReadonlyArray<{
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedNumbers: readonly number[]
		}>,
		subject: Subject | undefined,
	): readonly number[] {
		const fromStructure = [
			...this.#extractFiniteNumbers(definition, 0),
			...this.#extractFiniteNumbers(result, 0),
			...(subject === undefined ? [] : this.#extractFiniteNumbers(subject, 0)),
		]
		const fromFields = fields.flatMap((field) => [
			...field.validValues.filter((value): value is number => isFiniteNumber(value)),
			...field.renderedNumbers,
		])
		const fromAccountText = this.#collectAccountRenderedNumbers(account.lines)
		const all = [...fromStructure, ...fromFields, ...fromAccountText]
		return all.filter((value, index) => all.indexOf(value) === index)
	}

	#collectAccountRenderedNumbers(lines: readonly AccountLine[]): readonly number[] {
		return lines.flatMap((line) => [
			...(/\d/.test(line.text)
				? this.#scanReadbackNumbers(line.text).flatMap((entry) =>
						entry.value === undefined ? [] : [entry.value],
					)
				: []),
			...(line.summary === line.text || !/\d/.test(line.summary)
				? []
				: this.#scanReadbackNumbers(line.summary).flatMap((entry) =>
						entry.value === undefined ? [] : [entry.value],
					)),
			...this.#collectAccountRenderedNumbers(line.lines),
		])
	}

	#extractFiniteNumbers(value: unknown, depth: number): readonly number[] {
		if (depth > 12) return []
		if (isFiniteNumber(value)) return [value]
		if (isArray(value)) {
			return value.flatMap((entry) => this.#extractFiniteNumbers(entry, depth + 1))
		}
		if (isRecord(value)) {
			return Object.values(value).flatMap((entry) => this.#extractFiniteNumbers(entry, depth + 1))
		}
		return []
	}

	#matchesGrounded(entry: ReadNumber, grounded: readonly number[]): boolean {
		const value = entry.value
		if (value === undefined) return true
		return grounded.some(
			(candidate) =>
				Math.abs(candidate - value) <= 1e-9 ||
				(entry.percent === true && Math.abs(candidate * 100 - value) <= 1e-9),
		)
	}

	#matchesFieldNumber(
		entry: ReadNumber,
		field: {
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedNumbers: readonly number[]
		},
	): boolean {
		const value = entry.value
		if (value === undefined) return false
		const numericValid = field.validValues.filter((candidate): candidate is number =>
			isFiniteNumber(candidate),
		)
		return (
			numericValid.some(
				(candidate) =>
					Math.abs(candidate - value) <= 1e-9 ||
					(entry.percent === true && Math.abs(candidate * 100 - value) <= 1e-9),
			) || field.renderedNumbers.some((candidate) => Math.abs(candidate - value) <= 1e-9)
		)
	}

	#splitClauses(
		text: string,
	): ReadonlyArray<{ readonly text: string; readonly start: number; readonly end: number }> {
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

	// Finds all Unicode whole-phrase spans of a label or verdict phrase in text.
	#findPhraseSpans(text: string, phrase: string): readonly TextSpan[] {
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

	#collectLostLabels(
		normalized: string,
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly label: string
			readonly requiredLabel: boolean
		}>,
		partNames: readonly string[],
	): readonly FieldPath[] {
		const required = fields.filter((entry) => entry.requiredLabel)
		if (required.length === 0) return []
		const knownPhrases = [...new Set([...fields.map((entry) => entry.label), ...partNames])]
		const allLabelSpans = knownPhrases.map((phrase) => ({
			lower: phrase.trim().toLowerCase(),
			spans: this.#findPhraseSpans(normalized, phrase),
		}))
		const spansByLower = new Map(allLabelSpans.map((entry) => [entry.lower, entry.spans]))
		return required.flatMap((entry) => {
			const lower = entry.label.trim().toLowerCase()
			const ownSpans = spansByLower.get(lower) ?? []
			const unowned = ownSpans.some(
				(span) =>
					!allLabelSpans.some(
						(other) =>
							other.lower !== lower &&
							other.spans.some(
								(outer) =>
									outer.start <= span.start &&
									outer.end >= span.end &&
									(outer.start < span.start || outer.end > span.end),
							),
					),
			)
			return unowned ? [] : [entry.field]
		})
	}

	#collectMissingValues(
		normalized: string,
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly key: string
			readonly expected?: number | string | boolean
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedStrings: readonly string[]
			readonly renderedNumbers: readonly number[]
			readonly requiredValue: boolean
		}>,
		numbers: readonly ReadNumber[],
	): readonly FieldPath[] {
		const missingFields = fields.flatMap((entry) => {
			if (!entry.requiredValue || entry.expected === undefined) return []
			const present = isFiniteNumber(entry.expected)
				? numbers.some((number) => this.#matchesFieldNumber(number, entry)) ||
					entry.renderedStrings.some((text) => this.#findPhraseSpans(normalized, text).length > 0)
				: entry.renderedStrings.some(
						(text) => this.#findPhraseSpans(normalized, text).length > 0,
					) ||
					(isBoolean(entry.expected) &&
						this.#findPhraseSpans(normalized, String(entry.expected)).length > 0)
			return present ? [] : [entry.field]
		})
		const totalExpected = this.#findVerdictTotal(definition, result)
		if (totalExpected === undefined) return missingFields
		const totalPresent =
			numbers.some((number) => {
				const value = number.value
				return (
					value !== undefined &&
					(Math.abs(value - totalExpected.value) <= 1e-9 ||
						totalExpected.renderedNumbers.some(
							(renderedValue) => Math.abs(value - renderedValue) <= 1e-9,
						))
				)
			}) || this.#findPhraseSpans(normalized, totalExpected.rendered).length > 0
		if (totalPresent) return missingFields
		const already = missingFields.some((field) => formatField(field) === definition.id)
		return already ? missingFields : [definition.id, ...missingFields]
	}

	#findVerdictTotal(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	):
		| {
				readonly value: number
				readonly rendered: string
				readonly renderedNumbers: readonly number[]
		  }
		| undefined {
		const value =
			'reasoning' in result && result.reasoning === 'quantitative' && result.success
				? isFiniteNumber(result.value)
					? result.value
					: undefined
				: !('reasoning' in result) && 'lines' in result && result.success
					? isFiniteNumber(result.total)
						? result.total
						: undefined
					: undefined
		if (value === undefined) return undefined
		const unit = findWord(this.#glossary.values, definition.id)
		const rendered = this.#writeNumber(unit, value)
		const renderedNumbers = this.#scanReadbackNumbers(rendered).flatMap((entry) =>
			entry.value === undefined ? [] : [entry.value],
		)
		return { value, rendered, renderedNumbers }
	}

	// Runs EntityCompiler and clause-local anchor binding to detect swapped or wrong values across numeric, string, and boolean fields.
	#collectSwappedValues(
		normalized: string,
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly key: string
			readonly label: string
			readonly expected?: number | string | boolean
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedStrings: readonly string[]
			readonly renderedNumbers: readonly number[]
		}>,
		numbers: readonly ReadNumber[],
		partOutcomes: ReadonlyMap<string, readonly number[]>,
		partNames: readonly string[],
	): readonly ReadbackSwap[] {
		const scalarFields = fields.filter((entry) => entry.expected !== undefined)
		if (scalarFields.length === 0) return []
		const compilerSwaps = this.#collectCompilerSwaps(
			normalized,
			scalarFields,
			numbers,
			partOutcomes,
		)
		const clauseSwaps = this.#splitClauses(normalized).flatMap((clause) =>
			this.#collectClauseSwaps(normalized, clause, scalarFields, numbers, partOutcomes, partNames),
		)
		const all = [...clauseSwaps, ...compilerSwaps]
		return all.filter(
			(swap, index) =>
				all.findIndex(
					(other) =>
						formatField(other.field) === formatField(swap.field) &&
						Object.is(other.actual, swap.actual),
				) === index,
		)
	}

	#collectCompilerSwaps(
		normalized: string,
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly key: string
			readonly label: string
			readonly expected?: number | string | boolean
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedStrings: readonly string[]
			readonly renderedNumbers: readonly number[]
		}>,
		numbers: readonly ReadNumber[],
		partOutcomes: ReadonlyMap<string, readonly number[]>,
	): readonly ReadbackSwap[] {
		const numericFields = fields.filter((entry) => isFiniteNumber(entry.expected))
		const mappings: readonly EntityRule[] = numericFields.flatMap((entry) => {
			const entity = entry.label.trim().toLowerCase()
			return entity.length === 0 ? [] : [{ entity, aliases: [], field: entry.field }]
		})
		if (mappings.length === 0) return []
		const compiled = this.#entityCompiler.execute(numbers, mappings, normalized, objectShape({}))
		return compiled.entities.flatMap((entity) => {
			const entityValue = entity.value
			if (!isFiniteNumber(entityValue)) return []
			const fieldEntry = numericFields.find(
				(candidate) =>
					candidate.key === formatField(entity.field ?? entity.name) ||
					candidate.label.trim().toLowerCase() === entity.name,
			)
			if (fieldEntry === undefined || !isFiniteNumber(fieldEntry.expected)) return []
			const lowerLabel = fieldEntry.label.trim().toLowerCase()
			const matchesPartOutcome = [...partOutcomes.entries()].some(
				([partKey, values]) =>
					(partKey === lowerLabel || this.#findPhraseSpans(partKey, lowerLabel).length > 0) &&
					values.some((value) => Math.abs(value - entityValue) <= 1e-9),
			)
			if (matchesPartOutcome) return []
			const synthetic: ReadNumber = {
				raw: String(entityValue),
				start: 0,
				end: 0,
				value: entityValue,
				sentence: 0,
				segment: 0,
			}
			if (this.#matchesFieldNumber(synthetic, fieldEntry)) return []
			return [this.#buildNumericSwap(fieldEntry, synthetic, fields)]
		})
	}

	#collectClauseSwaps(
		text: string,
		clause: { readonly text: string; readonly start: number; readonly end: number },
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly key: string
			readonly label: string
			readonly expected?: number | string | boolean
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedStrings: readonly string[]
			readonly renderedNumbers: readonly number[]
		}>,
		numbers: readonly ReadNumber[],
		partOutcomes: ReadonlyMap<string, readonly number[]>,
		partNames: readonly string[],
	): readonly ReadbackSwap[] {
		const rawAnchors = fields.flatMap((fieldEntry, fieldIndex) =>
			this.#findPhraseSpans(clause.text, fieldEntry.label).map((span) => ({
				fieldIndex,
				fieldEntry,
				start: clause.start + span.start,
				end: clause.start + span.end,
			})),
		)
		const partSpans = partNames.flatMap((name) =>
			this.#findPhraseSpans(clause.text, name).map((span) => ({
				lower: name.trim().toLowerCase(),
				start: clause.start + span.start,
				end: clause.start + span.end,
			})),
		)
		const anchors = rawAnchors.filter(
			(anchor) =>
				!rawAnchors.some(
					(other) =>
						other !== anchor &&
						other.start <= anchor.start &&
						other.end >= anchor.end &&
						(other.start < anchor.start || other.end > anchor.end),
				) &&
				!partSpans.some(
					(outer) =>
						outer.lower !== anchor.fieldEntry.label.trim().toLowerCase() &&
						outer.start <= anchor.start &&
						outer.end >= anchor.end &&
						(outer.start < anchor.start || outer.end > anchor.end),
				),
		)
		if (anchors.length === 0) return []
		const clauseNumbers = numbers.filter(
			(entry) =>
				entry.value !== undefined && entry.start >= clause.start && entry.end <= clause.end,
		)
		const numericLinks = anchors.map((anchor, anchorIndex) => ({
			anchorIndex,
			anchor,
			candidates: this.#findClauseNumericLinks(text, anchor, clauseNumbers),
		}))
		const numericClaims = this.#resolveClauseClaims(numericLinks, new Set(), new Set(), [])
		const numericSwaps = numericClaims.flatMap(({ anchor, number }) => {
			const { fieldEntry } = anchor
			const numericValue = number.value
			if (fieldEntry.expected === undefined || numericValue === undefined) return []
			const partValues = partOutcomes.get(fieldEntry.label.trim().toLowerCase()) ?? []
			const isColonPart =
				text.slice(anchor.end, number.start).trim().startsWith(':') &&
				partValues.some((value) => Math.abs(value - numericValue) <= 1e-9)
			if (isColonPart) return []
			if (isFiniteNumber(fieldEntry.expected)) {
				if (this.#matchesFieldNumber(number, fieldEntry)) return []
				return [this.#buildNumericSwap(fieldEntry, number, fields)]
			}
			const peer = this.#findNumericPeer(number, fieldEntry.key, fields)
			return [
				{
					field: fieldEntry.field,
					expected: fieldEntry.expected,
					actual: numericValue,
					...(peer === undefined ? {} : { peer }),
				},
			]
		})
		const scalarSwaps = anchors.flatMap((anchor) => {
			if (isFiniteNumber(anchor.fieldEntry.expected)) return []
			return this.#findNonNumericAnchorSwap(text, clause, anchor, fields)
		})
		return [...numericSwaps, ...scalarSwaps]
	}

	#findClauseNumericLinks(
		text: string,
		anchor: { readonly start: number; readonly end: number },
		clauseNumbers: readonly ReadNumber[],
	): ReadonlyArray<{
		readonly numberIndex: number
		readonly number: ReadNumber
		readonly gap: number
	}> {
		const forwardCue = /^\s*(?::|=|\b(?:is|was|are|were|equals|at|of|to)\b)/i.test(
			text.slice(anchor.end),
		)
		return clauseNumbers
			.map((number, numberIndex) => ({ numberIndex, number }))
			.filter(({ number }) => number.end <= anchor.start || number.start >= anchor.end)
			.filter(({ number }) => !forwardCue || number.start >= anchor.end)
			.filter(({ number }) => {
				if (number.start >= anchor.end) {
					const between = text.slice(anchor.end, number.start)
					return /^(?:\s|=|:|\b(?:is|was|are|were|equals|of|at|to|a|an|the)\b)*$/i.test(between)
				}
				const between = text.slice(number.end, anchor.start)
				const unit = number.unit === undefined ? '' : escapeRegExp(number.unit)
				const stripped =
					unit.length > 0 ? between.replace(new RegExp(`^\\s*${unit}s?\\b`, 'i'), '') : between
				return /^(?:\s|=|:|\b(?:for|of)\b)*$/i.test(stripped)
			})
			.map(({ numberIndex, number }) => ({
				numberIndex,
				number,
				gap: Math.max(number.start - anchor.end, anchor.start - number.end, 0),
			}))
			.toSorted((left, right) => left.gap - right.gap)
	}

	// Resolves anchor-to-number bindings inside one clause by unique-candidate unit propagation, then nearest distance.
	#resolveClauseClaims<TAnchor extends { readonly start: number; readonly end: number }>(
		entries: ReadonlyArray<{
			readonly anchorIndex: number
			readonly anchor: TAnchor
			readonly candidates: ReadonlyArray<{
				readonly numberIndex: number
				readonly number: ReadNumber
				readonly gap: number
			}>
		}>,
		claimedAnchors: ReadonlySet<number>,
		claimedNumbers: ReadonlySet<number>,
		resolved: ReadonlyArray<{ readonly anchor: TAnchor; readonly number: ReadNumber }>,
	): ReadonlyArray<{ readonly anchor: TAnchor; readonly number: ReadNumber }> {
		const open = entries
			.filter((entry) => !claimedAnchors.has(entry.anchorIndex))
			.map((entry) => ({
				...entry,
				candidates: entry.candidates.filter(
					(candidate) => !claimedNumbers.has(candidate.numberIndex),
				),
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
		const nextAnchors = new Set([...claimedAnchors, chosen.anchorIndex])
		const nextNumbers = new Set([...claimedNumbers, top.numberIndex])
		return this.#resolveClauseClaims(entries, nextAnchors, nextNumbers, [
			...resolved,
			{ anchor: chosen.anchor, number: top.number },
		])
	}

	#buildNumericSwap(
		fieldEntry: {
			readonly field: FieldPath
			readonly key: string
			readonly expected?: number | string | boolean
			readonly renderedStrings: readonly string[]
		},
		number: ReadNumber,
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly key: string
			readonly expected?: number | string | boolean
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedNumbers: readonly number[]
		}>,
	): ReadbackSwap {
		const expected = fieldEntry.expected ?? 0
		const rawValue = number.value ?? 0
		const percentScaled =
			number.percent === true &&
			isFiniteNumber(expected) &&
			Math.abs(expected) <= 1 &&
			Math.abs(expected) > 0 &&
			fieldEntry.renderedStrings.some((rendered) => rendered.includes('%'))
		const actual = percentScaled ? roundTo(rawValue / 100, 12) : rawValue
		const peer = this.#findNumericPeer(number, fieldEntry.key, fields)
		return {
			field: fieldEntry.field,
			expected,
			actual,
			...(peer === undefined ? {} : { peer }),
		}
	}

	#findNumericPeer(
		number: ReadNumber,
		ownKey: string,
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly key: string
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedNumbers: readonly number[]
		}>,
	): FieldPath | undefined {
		return fields.find((other) => other.key !== ownKey && this.#matchesFieldNumber(number, other))
			?.field
	}

	#findNonNumericAnchorSwap(
		text: string,
		clause: { readonly start: number; readonly end: number },
		anchor: {
			readonly fieldEntry: {
				readonly field: FieldPath
				readonly key: string
				readonly expected?: number | string | boolean
				readonly validValues: ReadonlyArray<number | string | boolean>
				readonly renderedStrings: readonly string[]
			}
			readonly start: number
			readonly end: number
		},
		fields: ReadonlyArray<{
			readonly field: FieldPath
			readonly key: string
			readonly expected?: number | string | boolean
			readonly validValues: ReadonlyArray<number | string | boolean>
			readonly renderedStrings: readonly string[]
		}>,
	): readonly ReadbackSwap[] {
		const { fieldEntry } = anchor
		if (fieldEntry.expected === undefined || isFiniteNumber(fieldEntry.expected)) return []
		const tail = text.slice(anchor.end, clause.end)
		const linkMatch = /^(?:\s*(?::|=)|\s+\b(?:is|was|are|were|equals)\b)\s*/i.exec(tail)
		if (linkMatch === null) return []
		const afterLink = tail.slice(linkMatch[0].length)
		if (isBoolean(fieldEntry.expected)) {
			const trueWords = [this.#lexicon.values.true, 'true']
			const falseWords = [this.#lexicon.values.false, 'false']
			const startsTrue = trueWords.some((word) => this.#startsWithPhrase(afterLink, word))
			const startsFalse = falseWords.some((word) => this.#startsWithPhrase(afterLink, word))
			if (!startsTrue && !startsFalse) return []
			const observed = startsTrue
			if (observed === fieldEntry.expected) return []
			const peer = fields.find(
				(other) => other.key !== fieldEntry.key && other.validValues.includes(observed),
			)?.field
			return [
				{
					field: fieldEntry.field,
					expected: fieldEntry.expected,
					actual: observed,
					...(peer === undefined ? {} : { peer }),
				},
			]
		}
		if (
			fieldEntry.renderedStrings.some((rendered) => this.#startsWithPhrase(afterLink, rendered))
		) {
			return []
		}
		const rival = fields.find(
			(other) =>
				other.key !== fieldEntry.key &&
				isString(other.expected) &&
				!fieldEntry.validValues.includes(other.expected) &&
				other.renderedStrings.some((rendered) => this.#startsWithPhrase(afterLink, rendered)),
		)
		if (rival === undefined || rival.expected === undefined) return []
		return [
			{
				field: fieldEntry.field,
				expected: fieldEntry.expected,
				actual: rival.expected,
				peer: rival.field,
			},
		]
	}

	#startsWithPhrase(text: string, phrase: string): boolean {
		const trimmed = phrase.trim()
		if (trimmed.length === 0) return false
		const spans = this.#findPhraseSpans(text, trimmed)
		return spans.some((span) => span.start === 0)
	}

	// Evaluates verdict polarity across all reasoning and family modes while respecting custom lexicon wording.
	#readPolarity(
		normalized: string,
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		numbers: readonly ReadNumber[],
	): ReadbackPolarity {
		if (normalized.length === 0) return 'missing'
		const clauses = this.#splitClauses(normalized)
		const definitionName = account.name
		const namedClauses = clauses.filter(
			(clause) => this.#findPhraseSpans(clause.text, definitionName).length > 0,
		)
		const verdictClauses = namedClauses.length > 0 ? namedClauses : clauses
		const childNames = this.#collectChildPartNames(definition, result, definitionName)
		const topLevelClauses = clauses.filter(
			(clause) =>
				this.#findPhraseSpans(clause.text, definitionName).length > 0 ||
				!childNames.some((child) => this.#findPhraseSpans(clause.text, child).length > 0),
		)
		const refusedStem = this.line('result.refused', { name: '' }).trim()
		const refusedText = this.line('result.refused', { name: definitionName })
		const isRefused = account.lines[0]?.text === refusedText
		if (isRefused) {
			return this.#readRefusedPolarity(
				definition,
				verdictClauses,
				topLevelClauses,
				numbers,
				refusedStem,
			)
		}
		if ('reasoning' in definition && 'reasoning' in result) {
			if (definition.reasoning === 'logical' && result.reasoning === 'logical') {
				return this.#readLogicalPolarity(
					definition,
					result,
					account,
					verdictClauses,
					topLevelClauses,
					normalized,
					refusedStem,
				)
			}
			if (definition.reasoning === 'quantitative' && result.reasoning === 'quantitative') {
				return this.#readNumericVerdictPolarity(
					definition,
					result.value,
					verdictClauses,
					topLevelClauses,
					numbers,
					refusedStem,
				)
			}
			if (definition.reasoning === 'symbolic' && result.reasoning === 'symbolic') {
				return this.#readSymbolicPolarity(result, clauses, topLevelClauses, numbers, refusedStem)
			}
			if (definition.reasoning === 'deductive' && result.reasoning === 'deductive') {
				return this.#readDeductivePolarity(
					result,
					account,
					verdictClauses,
					topLevelClauses,
					numbers,
					refusedStem,
				)
			}
		}
		if (!('reasoning' in definition) && !('reasoning' in result)) {
			if ('passes' in definition && 'eligibility' in result && !('status' in result)) {
				return this.#readQualificationPolarity(
					result,
					account,
					verdictClauses,
					topLevelClauses,
					normalized,
					refusedStem,
				)
			}
			if ('lines' in definition && 'lines' in result && isFiniteNumber(result.total)) {
				return this.#readNumericVerdictPolarity(
					definition,
					result.total,
					verdictClauses,
					topLevelClauses,
					numbers,
					refusedStem,
				)
			}
			if ('qualification' in definition && 'status' in result) {
				return this.#readProgramPolarity(
					result,
					account,
					verdictClauses,
					topLevelClauses,
					clauses,
					normalized,
					refusedStem,
				)
			}
		}
		return 'missing'
	}

	#collectChildPartNames(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		definitionName: string,
	): readonly string[] {
		const own = definitionName.trim().toLowerCase()
		const raw: readonly string[] =
			'reasoning' in definition
				? definition.reasoning === 'logical'
					? definition.rules.map((rule) => renderName(rule, this.#lexicon.frames['value.quoted']))
					: definition.reasoning === 'quantitative'
						? definition.groups.flatMap((group) => [
								renderName(group, this.#lexicon.frames['value.quoted']),
								...group.factors.map((factor) =>
									renderName(factor, this.#lexicon.frames['value.quoted']),
								),
							])
						: []
				: 'lines' in definition
					? definition.lines.map((line) => renderName(line, this.#lexicon.frames['value.quoted']))
					: 'qualification' in definition
						? [
								renderName(definition.qualification, this.#lexicon.frames['value.quoted']),
								...(definition.rating === undefined
									? []
									: [
											renderName(definition.rating, this.#lexicon.frames['value.quoted']),
											...definition.rating.lines.map((line) =>
												renderName(line, this.#lexicon.frames['value.quoted']),
											),
										]),
							]
						: 'passes' in definition
							? Object.keys(
									!('reasoning' in result) && 'scopes' in result ? result.scopes : {},
								).map((scope) => findWord(this.#glossary.scopes, scope) ?? scope)
							: []
		return raw.filter((entry) => entry.trim().length > 0 && entry.trim().toLowerCase() !== own)
	}

	#combinePolarity(hasExpected: boolean, hasRival: boolean): ReadbackPolarity {
		if (hasExpected && hasRival) return 'ambiguous'
		if (hasExpected) return 'matched'
		if (hasRival) return 'inverted'
		return 'missing'
	}

	#hasRefusalCue(clauses: ReadonlyArray<{ readonly text: string }>, refusedStem: string): boolean {
		const cues = [
			refusedStem,
			this.#lexicon.verdicts.unread,
			'gave no answer',
			'cannot be decided',
			'no answer',
			'unable to decide',
		].filter((cue) => cue.length > 0)
		return clauses.some((clause) =>
			cues.some((cue) => this.#findPhraseSpans(clause.text, cue).length > 0),
		)
	}

	#hasNegationBefore(clauseText: string, position: number): boolean {
		const prefix = clauseText.slice(0, position)
		return /\b(?:not|no|never|neither|nor|cannot|fails?\s+to|did\s+not|does\s+not|is\s+not|was\s+not|were\s+not|are\s+not)\b|n['’]t\b/i.test(
			prefix,
		)
	}

	// Matches labeled phrase candidates in one clause using longest-span masking and clause-local negation flipping.
	#classifyClausePhrases<TBucket extends string>(
		clauseText: string,
		candidates: ReadonlyArray<{ readonly phrase: string; readonly bucket: TBucket }>,
		flipBucket?: (bucket: TBucket) => TBucket | undefined,
	): readonly TBucket[] {
		const hits = candidates.flatMap((candidate) =>
			this.#findPhraseSpans(clauseText, candidate.phrase).map((span) => ({
				bucket: candidate.bucket,
				start: span.start,
				end: span.end,
			})),
		)
		const kept = hits.filter(
			(hit) =>
				!hits.some(
					(other) =>
						other.start <= hit.start &&
						other.end >= hit.end &&
						(other.start < hit.start || other.end > hit.end),
				),
		)
		return kept.map((hit) => {
			if (flipBucket === undefined || !this.#hasNegationBefore(clauseText, hit.start)) {
				return hit.bucket
			}
			return flipBucket(hit.bucket) ?? hit.bucket
		})
	}

	#hasSubruleContradiction(account: Account, normalized: string): boolean {
		const subrules = this.#collectDecisiveSubrules(account.lines)
		const stateByName = new Map<string, readonly CheckState[]>(
			[...new Set(subrules.map((entry) => entry.name.toLowerCase()))].map((lower) => [
				lower,
				subrules.filter((entry) => entry.name.toLowerCase() === lower).map((entry) => entry.state),
			]),
		)
		return subrules.some((entry) => {
			const states = stateByName.get(entry.name.toLowerCase()) ?? []
			if (new Set(states).size !== 1) return false
			const opposite = entry.state === 'met' ? this.#lexicon.rules.unmet : this.#lexicon.rules.met
			const oppositeLine = this.line('rule.settled', { name: entry.name, verdict: opposite })
			return this.#findPhraseSpans(normalized, oppositeLine).length > 0
		})
	}

	#readDecisiveSubrule(
		line: AccountLine,
	): ReadonlyArray<{ readonly name: string; readonly state: CheckState }> {
		if (
			line.role === 'verdict' ||
			line.source.rule === undefined ||
			(line.state !== 'met' && line.state !== 'unmet')
		) {
			return []
		}
		const word = this.#lexicon.rules[line.state]
		const suffix = ` ${word}`
		return line.text.endsWith(suffix)
			? [{ name: line.text.slice(0, line.text.length - suffix.length), state: line.state }]
			: []
	}

	#collectDecisiveSubrules(
		lines: readonly AccountLine[],
	): ReadonlyArray<{ readonly name: string; readonly state: CheckState }> {
		return lines
			.filter((line) => line.decisive)
			.flatMap((line) => [
				...this.#readDecisiveSubrule(line),
				...this.#collectDecisiveSubrules(line.lines),
			])
	}

	#readRefusedPolarity(
		definition: AccountDefinition,
		verdictClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		numbers: readonly ReadNumber[],
		refusedStem: string,
	): ReadbackPolarity {
		const hasExpected =
			this.#hasRefusalCue(topLevelClauses, refusedStem) ||
			topLevelClauses.some(
				(clause) => this.#findPhraseSpans(clause.text, this.#lexicon.missing).length > 0,
			)
		const positiveWords = [
			this.#lexicon.verdicts.met,
			this.#lexicon.verdicts.unmet,
			...Object.values(this.#lexicon.eligibilities),
			...Object.values(this.#lexicon.statuses),
			'holds',
			'does not hold',
			'approved',
			'denied',
		].filter((word) => word.length > 0)
		const hasPositiveWord = verdictClauses.some(
			(clause) =>
				!this.#hasRefusalCue([clause], refusedStem) &&
				positiveWords.some((word) => this.#findPhraseSpans(clause.text, word).length > 0),
		)
		const hasNumericClaim =
			(('reasoning' in definition &&
				(definition.reasoning === 'quantitative' || definition.reasoning === 'symbolic')) ||
				(!('reasoning' in definition) && 'lines' in definition)) &&
			verdictClauses.some(
				(clause) =>
					!this.#hasRefusalCue([clause], refusedStem) &&
					!this.#hasNegationBefore(clause.text, clause.text.length) &&
					numbers.some(
						(entry) =>
							entry.value !== undefined && entry.start >= clause.start && entry.end <= clause.end,
					),
			)
		const hasDerivedClaim =
			'reasoning' in definition &&
			definition.reasoning === 'deductive' &&
			verdictClauses.some(
				(clause) =>
					!this.#hasRefusalCue([clause], refusedStem) &&
					this.#findPhraseSpans(clause.text, this.line('result.derived', { count: '' }).trim())
						.length > 0,
			)
		const hasRival = hasPositiveWord || hasNumericClaim || hasDerivedClaim
		return this.#combinePolarity(hasExpected, hasRival)
	}

	#readLogicalPolarity(
		definition: LogicalDefinition,
		result: LogicalResult,
		account: Account,
		verdictClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		normalized: string,
		refusedStem: string,
	): ReadbackPolarity {
		const goal = findGoalRule(definition)
		const goalResult =
			goal === undefined ? undefined : result.rules.find((entry) => entry.id === goal.id)
		if (goalResult === undefined) {
			const metCount = result.rules.filter((entry) => entry.state === 'met').length
			const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem)
			const clauseNumbers = verdictClauses.flatMap((clause) => ({
				clause,
				readings: this.#scanReadbackNumbers(clause.text).flatMap((entry) =>
					entry.value === undefined ? [] : [{ value: entry.value, start: entry.start }],
				),
			}))
			const hasExpected = clauseNumbers.some(({ clause, readings }) =>
				readings.some(
					(reading) =>
						Math.abs(reading.value - metCount) <= 1e-9 &&
						!this.#hasNegationBefore(clause.text, reading.start),
				),
			)
			const hasNegated = clauseNumbers.some(({ clause, readings }) =>
				readings.some((reading) => this.#hasNegationBefore(clause.text, reading.start)),
			)
			const hasFlippedCount = clauseNumbers.some(({ readings }) => {
				const first = readings[0]?.value
				if (first === undefined) return false
				return (metCount > 0 && first === 0) || (metCount === 0 && first > 0)
			})
			const hasRival =
				hasRefusal ||
				hasNegated ||
				hasFlippedCount ||
				this.#hasSubruleContradiction(account, normalized)
			return this.#combinePolarity(hasExpected, hasRival)
		}
		const rawCandidates: ReadonlyArray<{
			readonly phrase: string
			readonly bucket: 'met' | 'unmet' | 'unread'
		}> = [
			{ phrase: this.#lexicon.verdicts.met, bucket: 'met' },
			{ phrase: this.#lexicon.verdicts.unmet, bucket: 'unmet' },
			{ phrase: this.#lexicon.verdicts.unread, bucket: 'unread' },
			{ phrase: refusedStem, bucket: 'unread' },
			{ phrase: 'holds', bucket: 'met' },
			{ phrase: 'passed', bucket: 'met' },
			{ phrase: 'passes', bucket: 'met' },
			{ phrase: 'approved', bucket: 'met' },
			{ phrase: 'qualified', bucket: 'met' },
			{ phrase: 'eligible', bucket: 'met' },
			{ phrase: 'does not hold', bucket: 'unmet' },
			{ phrase: 'did not hold', bucket: 'unmet' },
			{ phrase: 'never holds', bucket: 'unmet' },
			{ phrase: 'fails to hold', bucket: 'unmet' },
			{ phrase: 'not hold', bucket: 'unmet' },
			{ phrase: 'fails', bucket: 'unmet' },
			{ phrase: 'failed', bucket: 'unmet' },
			{ phrase: 'rejected', bucket: 'unmet' },
			{ phrase: 'denied', bucket: 'unmet' },
			{ phrase: 'ineligible', bucket: 'unmet' },
			{ phrase: 'not eligible', bucket: 'unmet' },
			{ phrase: 'unmet', bucket: 'unmet' },
			{ phrase: 'not met', bucket: 'unmet' },
			{ phrase: 'cannot be decided', bucket: 'unread' },
			{ phrase: 'gave no answer', bucket: 'unread' },
			{ phrase: 'undecided', bucket: 'unread' },
		]
		const verdictCandidates = rawCandidates.filter((entry) => entry.phrase.trim().length > 0)
		const buckets = topLevelClauses.flatMap((clause) =>
			this.#classifyClausePhrases(clause.text, verdictCandidates, (bucket) =>
				bucket === 'met' ? 'unmet' : bucket === 'unmet' ? 'met' : undefined,
			),
		)
		const hasExpected = buckets.includes(goalResult.state)
		const hasRival =
			buckets.some((bucket) => bucket !== goalResult.state) ||
			this.#hasSubruleContradiction(account, normalized)
		return this.#combinePolarity(hasExpected, hasRival)
	}

	#readNumericVerdictPolarity(
		definition: AccountDefinition,
		total: number,
		verdictClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		numbers: readonly ReadNumber[],
		refusedStem: string,
	): ReadbackPolarity {
		const unit = findWord(this.#glossary.values, definition.id)
		const rendered = this.#writeNumber(unit, total)
		const renderedNumbers = this.#scanReadbackNumbers(rendered).flatMap((entry) =>
			entry.value === undefined ? [] : [entry.value],
		)
		const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem)
		const verdictNumbers = verdictClauses.flatMap((clause) =>
			numbers
				.filter(
					(entry) =>
						entry.value !== undefined && entry.start >= clause.start && entry.end <= clause.end,
				)
				.map((entry) => ({
					clause,
					value: entry.value ?? 0,
					offset: entry.start - clause.start,
				})),
		)
		const matchesTarget = verdictNumbers.filter(
			(reading) =>
				Math.abs(reading.value - total) <= 1e-9 ||
				renderedNumbers.some((renderedValue) => Math.abs(reading.value - renderedValue) <= 1e-9),
		)
		const hasExpected =
			matchesTarget.some(
				(reading) => !this.#hasNegationBefore(reading.clause.text, reading.offset),
			) ||
			verdictClauses.some((clause) =>
				this.#findPhraseSpans(clause.text, rendered).some(
					(span) => !this.#hasNegationBefore(clause.text, span.start),
				),
			)
		const hasNegated = verdictNumbers.some((reading) =>
			this.#hasNegationBefore(reading.clause.text, reading.offset),
		)
		const hasSignFlip =
			total !== 0 &&
			verdictNumbers.some(
				(reading) =>
					Math.abs(reading.value + total) <= 1e-9 ||
					renderedNumbers.some(
						(renderedValue) =>
							renderedValue !== 0 && Math.abs(reading.value + renderedValue) <= 1e-9,
					),
			)
		return this.#combinePolarity(hasExpected, hasRefusal || hasNegated || hasSignFlip)
	}

	#readSymbolicPolarity(
		result: SymbolicResult,
		clauses: ReadonlyArray<{ readonly text: string; readonly start: number; readonly end: number }>,
		topLevelClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		numbers: readonly ReadNumber[],
		refusedStem: string,
	): ReadbackPolarity {
		const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem)
		const outcomes = Object.entries(result.solutions).map(([target, value]) => {
			const label = this.label(target)
			const matchedClauses = clauses.filter(
				(clause) => this.#findPhraseSpans(clause.text, label).length > 0,
			)
			const scoped = matchedClauses.length > 0 ? matchedClauses : clauses
			const rendered = this.value(target, value)
			const renderedNumbers = this.#scanReadbackNumbers(rendered).flatMap((entry) =>
				entry.value === undefined ? [] : [entry.value],
			)
			const scopedNumbers = scoped.flatMap((clause) =>
				numbers
					.filter(
						(entry) =>
							entry.value !== undefined && entry.start >= clause.start && entry.end <= clause.end,
					)
					.map((entry) => ({
						clause,
						value: entry.value ?? 0,
						offset: entry.start - clause.start,
					})),
			)
			const matched = scopedNumbers.some(
				(reading) =>
					(Math.abs(reading.value - value) <= 1e-9 ||
						renderedNumbers.some(
							(renderedValue) => Math.abs(reading.value - renderedValue) <= 1e-9,
						)) &&
					!this.#hasNegationBefore(reading.clause.text, reading.offset),
			)
			const negated = scopedNumbers.some((reading) =>
				this.#hasNegationBefore(reading.clause.text, reading.offset),
			)
			const flipped =
				value !== 0 &&
				scopedNumbers.some(
					(reading) =>
						Math.abs(reading.value + value) <= 1e-9 ||
						renderedNumbers.some(
							(renderedValue) =>
								renderedValue !== 0 && Math.abs(reading.value + renderedValue) <= 1e-9,
						),
				)
			return { matched, rival: negated || flipped }
		})
		const hasExpected = outcomes.length > 0 && outcomes.every((entry) => entry.matched)
		const hasPartial = outcomes.some((entry) => entry.matched)
		const hasRival = hasRefusal || outcomes.some((entry) => entry.rival)
		return this.#combinePolarity(hasExpected || (hasPartial && hasRival), hasRival)
	}

	#readDeductivePolarity(
		result: DeductiveResult,
		account: Account,
		verdictClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		numbers: readonly ReadNumber[],
		refusedStem: string,
	): ReadbackPolarity {
		const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem)
		const proved = result.proof !== undefined && result.derived.length === 1
		if (proved) {
			const expectedText = account.lines[0]?.text ?? ''
			const hasExpected = verdictClauses.some((clause) =>
				this.#findPhraseSpans(clause.text, expectedText).some(
					(span) => !this.#hasNegationBefore(clause.text, span.start),
				),
			)
			const hasNegated = verdictClauses.some(
				(clause) =>
					this.#hasNegationBefore(clause.text, clause.text.length) &&
					!this.#hasNegationBefore(expectedText, expectedText.length),
			)
			return this.#combinePolarity(hasExpected, hasRefusal || hasNegated)
		}
		const expectedCount = result.derived.length
		const verdictNumbers = verdictClauses.flatMap((clause) =>
			numbers
				.filter(
					(entry) =>
						entry.value !== undefined && entry.start >= clause.start && entry.end <= clause.end,
				)
				.map((entry) => ({
					clause,
					value: entry.value ?? 0,
					offset: entry.start - clause.start,
				})),
		)
		const hasExpected = verdictNumbers.some(
			(reading) =>
				Math.abs(reading.value - expectedCount) <= 1e-9 &&
				!this.#hasNegationBefore(reading.clause.text, reading.offset),
		)
		const hasNegated = verdictNumbers.some((reading) =>
			this.#hasNegationBefore(reading.clause.text, reading.offset),
		)
		const hasFlippedCount = verdictNumbers.some(
			(reading) =>
				(expectedCount > 0 && reading.value === 0) || (expectedCount === 0 && reading.value > 0),
		)
		return this.#combinePolarity(hasExpected, hasRefusal || hasNegated || hasFlippedCount)
	}

	#readQualificationPolarity(
		result: FamilyQualificationResult,
		account: Account,
		verdictClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		normalized: string,
		refusedStem: string,
	): ReadbackPolarity {
		const expectedKey = result.eligibility
		const expectedWord = this.phrase('eligibilities', expectedKey)
		const candidates: ReadonlyArray<{ readonly phrase: string; readonly bucket: string }> = [
			{ phrase: this.#lexicon.eligibilities.eligible, bucket: 'eligible' },
			{ phrase: this.#lexicon.eligibilities.ineligible, bucket: 'ineligible' },
			{ phrase: this.#lexicon.eligibilities.referral, bucket: 'referral' },
			...(expectedWord !== this.#lexicon.eligibilities.eligible &&
			expectedWord !== this.#lexicon.eligibilities.ineligible &&
			expectedWord !== this.#lexicon.eligibilities.referral
				? [{ phrase: expectedWord, bucket: expectedKey }]
				: []),
			{ phrase: 'eligible', bucket: 'eligible' },
			{ phrase: 'approved', bucket: 'eligible' },
			{ phrase: 'qualified', bucket: 'eligible' },
			{ phrase: 'not eligible', bucket: 'ineligible' },
			{ phrase: 'ineligible', bucket: 'ineligible' },
			{ phrase: 'denied', bucket: 'ineligible' },
			{ phrase: 'rejected', bucket: 'ineligible' },
			{ phrase: 'referred for review', bucket: 'referral' },
			{ phrase: 'referred', bucket: 'referral' },
		].filter((entry) => entry.phrase.trim().length > 0)
		const buckets = verdictClauses.flatMap((clause) =>
			this.#classifyClausePhrases(clause.text, candidates, (bucket) =>
				bucket === 'eligible' ? 'ineligible' : bucket === 'ineligible' ? 'eligible' : undefined,
			),
		)
		const hasExpected = buckets.includes(expectedKey)
		const hasRival =
			buckets.some((bucket) => bucket !== expectedKey) ||
			this.#hasRefusalCue(topLevelClauses, refusedStem) ||
			this.#hasSubruleContradiction(account, normalized)
		return this.#combinePolarity(hasExpected, hasRival)
	}

	#readProgramPolarity(
		result: FamilyProgramResult,
		account: Account,
		verdictClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly text: string
			readonly start: number
			readonly end: number
		}>,
		clauses: ReadonlyArray<{ readonly text: string; readonly start: number; readonly end: number }>,
		normalized: string,
		refusedStem: string,
	): ReadbackPolarity {
		const expectedStatus = result.status
		const expectedWord = this.phrase('statuses', expectedStatus)
		const statusCandidates: ReadonlyArray<{ readonly phrase: string; readonly bucket: string }> = [
			{ phrase: this.#lexicon.statuses.eligible, bucket: 'eligible' },
			{ phrase: this.#lexicon.statuses.ineligible, bucket: 'ineligible' },
			{ phrase: this.#lexicon.statuses.referral, bucket: 'referral' },
			{ phrase: this.#lexicon.statuses.incomplete, bucket: 'incomplete' },
			{ phrase: this.#lexicon.statuses.conditional, bucket: 'conditional' },
			{ phrase: this.#lexicon.statuses.unrated, bucket: 'unrated' },
			...(!Object.values(this.#lexicon.statuses).includes(expectedWord)
				? [{ phrase: expectedWord, bucket: expectedStatus }]
				: []),
			{ phrase: 'eligible with conditions', bucket: 'conditional' },
			{ phrase: 'not fully rated', bucket: 'unrated' },
			{ phrase: 'referred for review', bucket: 'referral' },
			{ phrase: 'not eligible', bucket: 'ineligible' },
			{ phrase: 'ineligible', bucket: 'ineligible' },
			{ phrase: 'incomplete', bucket: 'incomplete' },
			{ phrase: 'eligible', bucket: 'eligible' },
		].filter((entry) => entry.phrase.trim().length > 0)
		const statusBuckets = verdictClauses.flatMap((clause) =>
			this.#classifyClausePhrases(clause.text, statusCandidates, (bucket) =>
				bucket === 'eligible' ? 'ineligible' : bucket === 'ineligible' ? 'eligible' : undefined,
			),
		)
		const dispositionRival =
			result.disposition === undefined
				? false
				: this.#hasDispositionContradiction(result.disposition, clauses)
		const hasExpected = statusBuckets.includes(expectedStatus)
		const hasRival =
			statusBuckets.some((bucket) => bucket !== expectedStatus) ||
			dispositionRival ||
			this.#hasRefusalCue(topLevelClauses, refusedStem) ||
			this.#hasSubruleContradiction(account, normalized)
		return this.#combinePolarity(hasExpected, hasRival)
	}

	#hasDispositionContradiction(
		expectedDisposition: string,
		clauses: ReadonlyArray<{ readonly text: string }>,
	): boolean {
		const candidates: ReadonlyArray<{ readonly phrase: string; readonly bucket: string }> = [
			{ phrase: this.#lexicon.dispositions.approved, bucket: 'approved' },
			{ phrase: this.#lexicon.dispositions.denied, bucket: 'denied' },
			{ phrase: this.#lexicon.dispositions.submitted, bucket: 'submitted' },
			{ phrase: 'submitted for review', bucket: 'submitted' },
			{ phrase: 'approved', bucket: 'approved' },
			{ phrase: 'denied', bucket: 'denied' },
		].filter((entry) => entry.phrase.trim().length > 0)
		const buckets = clauses.flatMap((clause) =>
			this.#classifyClausePhrases(clause.text, candidates, (bucket) =>
				bucket === 'approved' ? 'denied' : bucket === 'denied' ? 'approved' : undefined,
			),
		)
		return buckets.some((bucket) => bucket !== expectedDisposition)
	}
}
