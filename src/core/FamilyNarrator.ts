import type { AuditFault } from '@orkestrel/contract'
import type {
	Definition,
	FactorResult,
	GroupResult,
	LogicalDefinition,
	LogicalResult,
	QuantitativeDefinition,
	QuantitativeResult,
	ReasonRefusal,
	Rule,
} from '@orkestrel/reason'
import type {
	Account,
	AccountLine,
	AccountRole,
	AccountSource,
	AccountText,
	FamilyDefinition,
	FamilyDerivation,
	FamilyFinding,
	FamilyLine,
	FamilyLineResult,
	FamilyNarratorInterface,
	FamilyNarratorOptions,
	FamilyNotice,
	FamilyPhase,
	FamilyPhaseSnapshot,
	FamilyProgram,
	FamilyProgramResult,
	FamilyQualification,
	FamilyQualificationResult,
	FamilyRating,
	FamilyRatingResult,
	FamilyResult,
	FamilyRuling,
	FamilyTask,
	FamilyTaskSnapshot,
	FamilyWorkflow,
	FamilyWorkflowFault,
	FamilyWorkflowResult,
	FamilyWorkflowSnapshot,
	FamilyWorksheet,
	FamilyWorksheetFactor,
	Glossary,
	GlossaryGap,
	Lexicon,
	NarratorInterface,
	RefusedPart,
} from './types.js'
import { attempt, isFiniteNumber, isNumber, isString, isSuccess } from '@orkestrel/contract'
import { formatField, isDefinition } from '@orkestrel/reason'
import { DEFAULT_FORMATS, DEFAULT_LEXICON } from './constants.js'
import {
	buildAccountLine,
	cloneGlossaryGap,
	collectFaultFields,
	collectFieldGaps,
	collectGaps,
	collectNameGaps,
	collectReasons,
	collectRefusalGaps,
	collectRefusedParts,
	collectUnitGaps,
	collectWorkflowGaps,
	extractFamilyWorkflowSnapshot,
	filterUniqueGaps,
	findWord,
	matchesNestedRefusal,
	refusalToSource,
	renderCitedReasons,
	renderName,
	renderRefusal,
	resolveFamilyNarratorOptions,
	settleOperands,
} from './helpers.js'

/**
 * Implements the guide, the result, and the audit of a qualification, a rating, a program, and a
 * workflow, written through a narrator.
 *
 * @remarks
 * The options hold the words the narrator was built over, so that a gap is judged by the words
 * that print.
 *
 * @example
 * ```ts
 * import { FamilyNarrator, Narrator, renderAccount } from '@orkestrel/interpret'
 *
 * const glossary = { labels: {}, values: { prices: 'count' } }
 * const narrator = new FamilyNarrator(new Narrator({ glossary }), { glossary })
 * const rating = { id: 'prices', name: 'Prices', lines: [] }
 * const result = { lines: [], total: 1250, success: true, refusals: [], faults: [] }
 * renderAccount(narrator.narrate(rating, result)) // 'Prices: 1,250'
 * ```
 */
export class FamilyNarrator implements FamilyNarratorInterface {
	static readonly #PLAIN_FORMAT_CACHE = new Map<string, Intl.NumberFormat>()

	readonly #narrator: NarratorInterface
	readonly #lexicon: Lexicon
	readonly #glossary: Glossary
	readonly #units: ReadonlySet<string>
	readonly #plain: Intl.NumberFormat

	constructor(narrator: NarratorInterface, options?: FamilyNarratorOptions) {
		const resolved = resolveFamilyNarratorOptions(options)
		this.#narrator = narrator
		this.#lexicon = resolved.lexicon ?? DEFAULT_LEXICON
		this.#glossary = resolved.glossary ?? { labels: {} }
		this.#units = resolved.units ?? new Set(Object.keys(DEFAULT_FORMATS))
		this.#plain = this.#resolvePlainFormat(resolved.locale)
	}

	describe(definition: FamilyDefinition): Account {
		return {
			id: definition.id,
			name: this.#renderName(definition),
			lines: this.#guideLines(definition),
		}
	}

	narrate(definition: FamilyDefinition, result: FamilyResult): Account {
		if ('workflow' in result) return this.#narrateWorkflow(definition, result)
		return {
			id: definition.id,
			name: this.#renderName(definition),
			success: result.success,
			lines: this.#resultLines(definition, result),
		}
	}

	audit(definitions: readonly FamilyDefinition[]): readonly GlossaryGap[] {
		const gaps = definitions.flatMap((definition) => this.#collectGaps(definition))
		return filterUniqueGaps(gaps).map((gap) => cloneGlossaryGap(gap))
	}

	#guideLines(definition: FamilyDefinition): readonly AccountLine[] {
		if ('phases' in definition) return this.#writeWorkflowGuide(definition)
		if ('passes' in definition) return this.#qualificationGuide(definition, [])
		return 'lines' in definition ? this.#ratingGuide(definition) : this.#programGuide(definition)
	}

	// The snapshot is read once, and a snapshot no guard admits gives no line of its own.
	#narrateWorkflow(definition: FamilyDefinition, result: FamilyWorkflowResult): Account {
		const snapshot = extractFamilyWorkflowSnapshot(result)
		return {
			id: definition.id,
			name: this.#renderName(definition),
			success: snapshot !== undefined,
			lines:
				'phases' in definition && snapshot !== undefined
					? this.#writeWorkflowLines(definition, result, snapshot)
					: this.#narrator.narrate(definition, this.#unreadResult([])).lines,
		}
	}

	#resultLines(
		definition: FamilyDefinition,
		result: Exclude<FamilyResult, FamilyWorkflowResult>,
	): readonly AccountLine[] {
		if ('passes' in definition && 'scopes' in result) {
			return this.#qualificationLines(definition, result, [])
		}
		if ('lines' in definition && 'lines' in result) return this.#ratingLines(definition, result)
		if ('qualification' in definition && 'determinations' in result) {
			return this.#programLines(definition, result)
		}
		return this.#narrator.narrate(definition, this.#unreadResult([])).lines
	}

	// === The words

	// A blank id prints in the quote of the words this was built over.
	#renderName(named: { readonly id: string; readonly name: string }): string {
		return renderName(named, this.#lexicon.frames['value.quoted'])
	}

	#writeName(
		part: NonNullable<GlossaryGap['part']>,
		named: { readonly id: string; readonly name: string },
	): AccountText {
		return { text: this.#renderName(named), gaps: collectNameGaps(part, named) }
	}

	// A word the lexicon lacks prints as the engine's own.
	#writeWord(
		table:
			| 'eligibilities'
			| 'effects'
			| 'statuses'
			| 'dispositions'
			| 'lifecycles'
			| 'origins'
			| 'checkpoints',
		key: string,
	): string {
		return this.#renderName({ id: key, name: this.#narrator.phrase(table, key) })
	}

	#writeCited(reasons: readonly AccountText[]): AccountText {
		return renderCitedReasons(reasons, this.#lexicon, (count) =>
			this.#narrator.line('reason.more', { count: this.#plain.format(count) }),
		)
	}

	// A scope's name is the rating line's of that id, else the glossary's, else the id with a gap.
	#writeScope(scope: string, lines: readonly FamilyLine[]): AccountText {
		const line = lines.find((entry) => entry.id === scope)
		if (line !== undefined) return this.#writeName('line', line)
		const word = findWord(this.#glossary.scopes, scope)
		if (word !== undefined) return { text: word, gaps: [] }
		return this.#writeName('scope', { id: scope, name: scope })
	}

	#writeScoped(
		written: AccountText,
		scope: string | undefined,
		lines: readonly FamilyLine[],
	): AccountText {
		if (scope === undefined) return written
		const named = this.#writeScope(scope, lines)
		return {
			text: this.#narrator.line('finding.scope', { scope: named.text, outcome: written.text }),
			gaps: [...named.gaps, ...written.gaps],
		}
	}

	#writeEffect(effect: string, written: AccountText): AccountText {
		const word = this.#writeWord('effects', effect)
		return {
			text: this.#narrator.line('finding.effect', { effect: word, finding: written.text }),
			gaps: written.gaps,
		}
	}

	#writeRuleName(finding: FamilyFinding, rule: Rule | undefined): AccountText {
		const id = finding.rule ?? finding.id
		return this.#writeName('rule', rule ?? { id, name: id })
	}

	// A message is the domain's sentence for a finding that is met, and for no other: each text as it
	// stands, and each slot as its field's value.
	#writeMessage({ message, state }: FamilyFinding): AccountText | undefined {
		if (state !== 'met' || message === undefined) return undefined
		const text = message
			.map((part) => (isString(part) ? part : this.#narrator.value(part.field, part.actual)))
			.join('')
		if (text.trim() === '') return undefined
		const gaps = message
			.flatMap((part) =>
				!isString(part) && isNumber(part.actual)
					? collectFieldGaps(part.field, true, this.#glossary, this.#units)
					: [],
			)
			.filter((gap) => gap.word !== 'label')
		return { text, gaps }
	}

	#ruleVerdict(finding: FamilyFinding): string {
		const id = finding.rule ?? finding.id
		return findWord(this.#glossary.senses, id) === 'breach'
			? this.#lexicon.breaches[finding.state]
			: this.#lexicon.rules[finding.state]
	}

	// A finding's outcome: its message, or its rule's name and state.
	#writeFinding(finding: FamilyFinding, rule: Rule | undefined): AccountText {
		const message = this.#writeMessage(finding)
		if (message !== undefined) return message
		const named = this.#writeRuleName(finding, rule)
		const verdict = this.#ruleVerdict(finding)
		return {
			text: this.#narrator.line('rule.settled', { name: named.text, verdict }),
			gaps: named.gaps,
		}
	}

	// A finding as a reason of a verdict: its message, or its rule's outcome with its own facts.
	#writeReason(
		finding: FamilyFinding,
		rule: Rule | undefined,
		faults: readonly AuditFault[],
		lines: readonly FamilyLine[],
	): AccountText {
		const facts =
			this.#writeMessage(finding) === undefined ? this.#checkLines(finding, rule, faults) : []
		if (facts.length === 0) {
			return this.#writeScoped(this.#writeFinding(finding, rule), finding.scope, lines)
		}
		const named = this.#writeRuleName(finding, rule)
		const verdict = this.#ruleVerdict(finding)
		const cited = this.#writeCited(facts)
		const text = this.#narrator.line('reason.rule', {
			name: named.text,
			verdict,
			reasons: cited.text,
		})
		return this.#writeScoped({ text, gaps: [...named.gaps, ...cited.gaps] }, finding.scope, lines)
	}

	// === What the documents share

	#partialLine(
		named: { readonly id: string; readonly name: string },
		reasons: readonly AccountText[],
	): AccountLine {
		const written = this.#writeName('definition', named)
		const cited = this.#writeCited(reasons)
		const text = this.#narrator.line('result.partial', { name: written.text })
		return buildAccountLine({
			role: 'verdict',
			state: 'unread',
			decisive: true,
			text,
			summary:
				reasons.length === 0
					? text
					: `${text}, ${this.#narrator.phrase('prose', 'because', this.#lexicon.prose.because)} ${cited.text}`,
			gaps: [...written.gaps, ...cited.gaps],
			lines: [],
		})
	}

	// A run that gave no answer, with its causes.
	#refusedLine(
		named: { readonly id: string; readonly name: string },
		reasons: readonly AccountText[],
		lines: readonly AccountLine[],
	): AccountLine {
		const written = this.#writeName('definition', named)
		const cited = this.#writeCited(reasons)
		const name = written.text
		return buildAccountLine({
			role: 'verdict',
			state: 'unread',
			decisive: true,
			text: this.#narrator.line('result.refused', { name }),
			...(reasons.length === 0
				? {}
				: { summary: this.#narrator.line('result.because', { name, reasons: cited.text }) }),
			gaps: [...written.gaps, ...cited.gaps],
			lines,
		})
	}

	#refusalLine(refusal: ReasonRefusal, parts: readonly RefusedPart[]): AccountLine {
		const written = parts.map((named) => ({
			text: this.#renderName(named),
			gaps: named.part === undefined ? [] : collectNameGaps(named.part, named),
		}))
		const names = written.map((part) => part.text)
		return buildAccountLine({
			role: 'reason',
			decisive: true,
			text: renderRefusal(refusal, names, this.#narrator, this.#plain),
			source: refusalToSource(refusal),
			gaps: [
				...written.flatMap((part) => part.gaps),
				...collectRefusalGaps(refusal, this.#glossary, this.#units),
			],
		})
	}

	// The parts a composed run's refusal stands in, each under the name its definition gives.
	#collectParts(definition: FamilyDefinition, refusal: ReasonRefusal): readonly RefusedPart[] {
		const [id, ...path] = refusal.path ?? []
		if (id === undefined) return collectRefusedParts(refusal)
		const rest = { ...refusal, path }
		if ('phases' in definition) return collectRefusedParts(refusal)
		if ('passes' in definition) {
			const pass = definition.passes.find((entry) => entry.id === id)
			return [{ part: 'pass', id, name: pass?.name ?? id }, ...this.#collectInner(rest, pass)]
		}
		if ('lines' in definition) {
			const line = definition.lines.find((entry) => entry.id === id)
			return [{ part: 'line', id, name: line?.name ?? id }, ...this.#collectInner(rest, line?.rate)]
		}
		const { qualification, rating, authority } = definition
		if (id === 'qualification') {
			return [
				{ part: 'definition', id: qualification.id, name: qualification.name },
				...this.#collectParts(qualification, rest),
			]
		}
		if (id === 'rating' && rating !== undefined) {
			return [
				{ part: 'definition', id: rating.id, name: rating.name },
				...this.#collectParts(rating, rest),
			]
		}
		if (id === 'authority' && authority !== undefined) {
			return [
				{ part: 'definition', id: authority.id, name: authority.name },
				...this.#collectInner(rest, authority),
			]
		}
		return collectRefusedParts(refusal)
	}

	// Nothing of a definition no guard admits is read.
	#collectInner(refusal: ReasonRefusal, definition: unknown): readonly RefusedPart[] {
		return collectRefusedParts(refusal, isDefinition(definition) ? definition : undefined)
	}

	#causeLines(
		definition: FamilyDefinition,
		refusals: readonly ReasonRefusal[],
		faults: readonly AuditFault[],
	): readonly AccountLine[] {
		return [
			...refusals.map((refusal) =>
				this.#refusalLine(refusal, this.#collectParts(definition, refusal)),
			),
			...this.#faultLines(definition, faults),
		]
	}

	// The result of a run that read nothing, and of another kind than any family definition's.
	#unreadResult(faults: readonly AuditFault[]): LogicalResult {
		return {
			reasoning: 'logical',
			conclusion: 'unread',
			rules: [],
			count: 0,
			success: false,
			trace: [],
			refusals: [],
			faults,
			repairs: [],
			defaulted: [],
		}
	}

	// A fault is written as the narrator writes those of a run that read nothing.
	#faultLines(
		{ id, name }: { readonly id: string; readonly name: string },
		faults: readonly AuditFault[],
	): readonly AccountLine[] {
		if (faults.length === 0) return []
		const { lines } = this.#narrator.narrate(
			{ reasoning: 'logical', id, name, strategy: 'forward', rules: [] },
			this.#unreadResult(faults),
		)
		return lines[0]?.lines ?? []
	}

	// A verdict with its reasons, and the fields a run could not read.
	#outcomeLine(
		role: AccountRole,
		named: AccountText,
		outcome: string,
		reasons: readonly AccountText[],
		lines: readonly AccountLine[],
		source: AccountSource = {},
	): AccountLine {
		const name = named.text
		const cited = this.#writeCited(reasons)
		const scoped = role !== 'verdict'
		return buildAccountLine({
			role,
			decisive: true,
			text: scoped
				? this.#narrator.line('finding.scope', { scope: name, outcome })
				: this.#narrator.line('result.outcome', { name, outcome }),
			...(reasons.length === 0
				? {}
				: {
						summary: this.#narrator.line('result.decided', { name, outcome, reasons: cited.text }),
					}),
			source,
			gaps: [...named.gaps, ...cited.gaps],
			lines,
		})
	}

	// A document inside a program's stands as one line, with its own lines nested.
	#sectionLine(lines: readonly AccountLine[], role: AccountRole): readonly AccountLine[] {
		const [first, ...rest] = lines
		return first === undefined ? [] : [{ ...first, role, lines: [...first.lines, ...rest] }]
	}

	#titleLine(definition: FamilyDefinition, lines: readonly AccountLine[] = []): AccountLine {
		const guide = findWord(this.#glossary.guides, definition.id)
		return buildAccountLine({
			role: 'verdict',
			decisive: true,
			...this.#writeName('definition', definition),
			lines: [...this.#descriptionLines(guide ?? definition.description), ...lines],
		})
	}

	#descriptionLines(description: string | undefined): readonly AccountLine[] {
		return description === undefined || description.trim() === '' || this.#matchesSlot(description)
			? []
			: [buildAccountLine({ role: 'condition', text: description })]
	}

	// An unfilled slot is any the qualifier would fill, which is wider than a template's own.
	#matchesSlot(text: string): boolean {
		return /\{\{[^}]+\}\}/.test(text)
	}

	#applyGuide<T extends { readonly id: string; readonly description?: string }>(part: T): T {
		const guide = findWord(this.#glossary.guides, part.id)
		return this.#dropSlot(guide === undefined ? part : { ...part, description: guide })
	}

	#dropSlot<T extends { readonly description?: string }>(part: T): T {
		const { description } = part
		return description === undefined || !this.#matchesSlot(description)
			? part
			: { ...part, description: '' }
	}

	#describeRules(definition: LogicalDefinition): readonly AccountLine[] {
		const rules = definition.rules.map((rule) => this.#applyGuide(rule))
		return this.#narrator.describe(this.#applyGuide({ ...definition, rules })).lines
	}

	#describeWorksheet(definition: QuantitativeDefinition): readonly AccountLine[] {
		const groups = definition.groups.map((group) =>
			this.#applyGuide({
				...group,
				factors: group.factors.map((factor) => this.#applyGuide(factor)),
			}),
		)
		return this.#narrator.describe(this.#applyGuide({ ...definition, groups })).lines
	}

	#findRule(definition: FamilyQualification, pass: string, rule: string): Rule | undefined {
		return this.#findLogical(definition, pass)?.rules.find((entry) => entry.id === rule)
	}

	#findLogical(definition: FamilyQualification, pass: string): LogicalDefinition | undefined {
		return definition.passes
			.filter((entry) => entry.reasoning === 'logical')
			.find((entry) => entry.id === pass)
	}

	// === A finding

	#findingRule(definition: FamilyQualification, finding: FamilyFinding): Rule | undefined {
		return finding.pass === undefined || finding.rule === undefined
			? undefined
			: this.#findRule(definition, finding.pass, finding.rule)
	}

	#findingLine(
		finding: FamilyFinding,
		rule: Rule | undefined,
		faults: readonly AuditFault[],
		written: AccountText,
	): AccountLine {
		const lines = this.#checkLines(finding, rule, faults)
		const cited = this.#writeCited(lines)
		const { id, scope, pass, state } = finding
		const ruled = finding.rule ?? rule?.id
		return buildAccountLine({
			role: 'reason',
			state,
			decisive: state === 'met',
			text: written.text,
			...(lines.length === 0
				? {}
				: {
						summary: this.#narrator.line('reason.step', {
							outcome: written.text,
							reasons: cited.text,
						}),
					}),
			source: {
				finding: id,
				...(ruled === undefined ? {} : { rule: ruled }),
				...(pass === undefined ? {} : { pass }),
				...(scope === undefined ? {} : { scope }),
			},
			gaps: [...written.gaps, ...cited.gaps],
			lines,
		})
	}

	// The facts that fix a finding's state: the rule's atoms paired with its checks, as the rule's own
	// result holds them. The rule is narrated alone and concludes nothing, so a key another rule
	// concludes prints as a plain fact, because a finding holds no other rule's result. A rule that
	// never ran holds no check, and gives no reason.
	#checkLines(
		finding: FamilyFinding,
		rule: Rule | undefined,
		faults: readonly AuditFault[],
	): readonly AccountLine[] {
		const { checks } = finding
		if (rule === undefined || checks.length === 0) return []
		const settled = attempt(() => settleOperands(rule.premises, checks))
		if (!isSuccess(settled)) return []
		const premises = settled.value.map((premise) => premise.state)
		const result = { id: rule.id, state: finding.state, premises, checks }
		if (collectReasons(rule, result).length === 0) return []
		const { id, name } = rule
		const { lines } = this.#narrator.narrate(
			{ reasoning: 'logical', id, name, strategy: 'forward', rules: [this.#dropConclusion(rule)] },
			{
				reasoning: 'logical',
				conclusion: finding.state,
				rules: [result],
				count: finding.state === 'met' ? 1 : 0,
				success: finding.state !== 'unread',
				trace: [],
				refusals: [],
				faults,
				repairs: [],
				defaulted: [],
			},
		)
		return lines[0]?.lines ?? []
	}

	#dropConclusion(rule: Rule): Rule {
		return {
			...rule,
			enabled: true,
			conclusion: { form: 'compound', operator: 'and', operands: [] },
		}
	}

	// === The qualification

	#qualificationLines(
		definition: FamilyQualification,
		result: FamilyQualificationResult,
		lines: readonly FamilyLine[],
	): readonly AccountLine[] {
		const { faults, findings, refusals } = result
		if (refusals.length > 0) {
			const causes = this.#causeLines(definition, refusals, faults)
			return [this.#refusedLine(definition, causes, causes)]
		}
		const causes = this.#faultLines(definition, faults)
		const met = findings.filter((finding) => finding.state === 'met')
		const open = met.filter((finding) => finding.scope === undefined)
		const verdict = this.#outcomeLine(
			'verdict',
			this.#writeName('definition', definition),
			this.#writeWord('eligibilities', result.eligibility),
			[
				...this.#writeDeciding(definition, result.eligibility, open, faults, lines),
				...(result.eligibility === 'referral' ? causes : []),
			],
			causes,
		)
		const scopes = new Set([
			...Object.keys(result.scopes),
			...met.flatMap(({ scope }) => (scope === undefined ? [] : [scope])),
		])
		const named = collectFaultFields(causes)
		return [
			verdict,
			...this.#sortFindings(open).map((finding) =>
				this.#qualifiedLine(definition, finding, faults, lines),
			),
			...[...scopes].map((scope) => this.#scopeLine(definition, result, scope, lines)),
			...result.derivations.map((derivation) => this.#derivationLine(definition, derivation)),
			...findings
				.filter((finding) => finding.state === 'unmet')
				.map((finding) => this.#qualifiedLine(definition, finding, faults, lines)),
			...findings
				.filter((finding) => finding.state === 'unread')
				.map((finding) => this.#qualifiedLine(definition, finding, faults, lines))
				.map((line) => ({
					...line,
					lines: line.lines.filter(
						({ source }) =>
							source.fault === undefined || !named.has(formatField(source.fault.path)),
					),
				})),
		]
	}

	#qualifiedLine(
		definition: FamilyQualification,
		finding: FamilyFinding,
		faults: readonly AuditFault[],
		lines: readonly FamilyLine[],
	): AccountLine {
		const rule = this.#findingRule(definition, finding)
		const written = this.#writeEffect(finding.effect, this.#writeFinding(finding, rule))
		const scoped = this.#writeScoped(written, finding.scope, lines)
		return this.#findingLine(finding, rule, faults, scoped)
	}

	// The findings that fix an eligibility: each restriction, or each referral, that is met.
	#writeDeciding(
		definition: FamilyQualification,
		eligibility: string,
		met: readonly FamilyFinding[],
		faults: readonly AuditFault[],
		lines: readonly FamilyLine[],
	): readonly AccountText[] {
		const effect = eligibility === 'ineligible' ? 'restriction' : eligibility
		return met
			.filter((finding) => finding.effect === effect)
			.map((finding) =>
				this.#writeReason(finding, this.#findingRule(definition, finding), faults, lines),
			)
	}

	#sortFindings(findings: readonly FamilyFinding[]): readonly FamilyFinding[] {
		const order = ['restriction', 'referral', 'condition']
		return [
			...order.flatMap((effect) => findings.filter((finding) => finding.effect === effect)),
			...findings.filter((finding) => !order.includes(finding.effect)),
		]
	}

	#scopeLine(
		definition: FamilyQualification,
		result: FamilyQualificationResult,
		scope: string,
		lines: readonly FamilyLine[],
	): AccountLine {
		const eligibility = findWord(result.scopes, scope)
		const met = result.findings.filter(
			(finding) => finding.state === 'met' && finding.scope === scope,
		)
		// Under its scope's line, a finding leaves the scope out.
		const plain = met.map(({ scope: _scope, ...finding }) => finding)
		return this.#outcomeLine(
			'reason',
			this.#writeScope(scope, lines),
			eligibility === undefined
				? this.#lexicon.missing
				: this.#writeWord('eligibilities', eligibility),
			eligibility === undefined
				? []
				: this.#writeDeciding(definition, eligibility, plain, result.faults, lines),
			this.#sortFindings(met).map((finding) => {
				const rule = this.#findingRule(definition, finding)
				const written = this.#writeEffect(finding.effect, this.#writeFinding(finding, rule))
				return this.#findingLine(finding, rule, result.faults, written)
			}),
			{ scope },
		)
	}

	// A derived number is a field a later pass reads, so it prints as that field's value.
	#derivationLine(definition: FamilyQualification, derivation: FamilyDerivation): AccountLine {
		const { id, value } = derivation
		const source = { pass: id }
		if (!derivation.success || !isFiniteNumber(value)) {
			const pass = definition.passes.find((entry) => entry.id === id)
			const named = this.#writeName('pass', pass ?? { id, name: id })
			const reasons = [
				...derivation.refusals.map((refusal) =>
					this.#refusalLine(refusal, this.#collectInner(refusal, pass)),
				),
				...this.#faultLines(definition, derivation.faults),
			]
			const cited = this.#writeCited(reasons)
			const name = named.text
			return buildAccountLine({
				role: 'step',
				text: this.#narrator.line('result.refused', { name }),
				...(reasons.length === 0
					? {}
					: { summary: this.#narrator.line('result.because', { name, reasons: cited.text }) }),
				source,
				gaps: [...named.gaps, ...cited.gaps],
			})
		}
		const field = ['qualification', id]
		return buildAccountLine({
			role: 'step',
			text: this.#narrator.line('fact.equal', {
				label: this.#narrator.label(field),
				actual: this.#narrator.value(field, value),
			}),
			source,
			gaps: collectFieldGaps(field, true, this.#glossary, this.#units),
		})
	}

	#qualificationGuide(
		definition: FamilyQualification,
		lines: readonly FamilyLine[],
	): readonly AccountLine[] {
		const described = new Map(
			definition.passes
				.filter((pass) => pass.reasoning === 'logical')
				.map((pass) => [pass.id, this.#describeRules(pass)]),
		)
		return [
			this.#titleLine(definition),
			...(definition.rulings ?? [])
				.filter((ruling) => this.#findRule(definition, ruling.pass, ruling.rule)?.enabled !== false)
				.map((ruling) =>
					this.#rulingGuide(ruling, definition, described.get(ruling.pass) ?? [], lines),
				),
			...definition.passes.flatMap((pass) => {
				if (pass.reasoning === 'quantitative') {
					return [
						this.#worksheetGuide(this.#writeName('pass', pass), false, { pass: pass.id }, [], pass),
					]
				}
				if (pass.reasoning === 'symbolic' || pass.reasoning === 'deductive') {
					return [this.#passGuide(this.#writeName('pass', pass), { pass: pass.id }, pass)]
				}
				return []
			}),
		]
	}

	#rulingGuide(
		ruling: FamilyRuling,
		definition: FamilyQualification,
		described: readonly AccountLine[],
		lines: readonly FamilyLine[],
	): AccountLine {
		const { id, pass, rule, scope, message } = ruling
		const guide = described.find((line) => line.source.rule === rule)
		const authored = this.#findRule(definition, pass, rule) ?? { id: rule, name: rule }
		const named = this.#writeName('rule', authored)
		const gaps = [...named.gaps, ...(guide?.gaps ?? [])]
		const written = this.#writeScoped(
			this.#writeEffect(ruling.effect, { text: named.text, gaps }),
			scope,
			lines,
		)
		const summary = this.#writeScoped(
			this.#writeEffect(ruling.effect, { text: guide?.summary ?? named.text, gaps }),
			scope,
			lines,
		)
		const nested = guide?.lines ?? []
		const note = findWord(this.#glossary.guides, id) ?? message
		return buildAccountLine({
			role: 'condition',
			decisive: true,
			...written,
			summary: summary.text,
			source: { finding: id, pass, rule, ...(scope === undefined ? {} : { scope }) },
			lines: [
				...nested.filter((line) => line.source.rule === undefined),
				...(note === undefined ? [] : this.#descriptionLines(note)),
				...nested.filter((line) => line.source.rule !== undefined),
			],
		})
	}

	// A symbolic or deductive pass guide nests the pass narrator's own description under the pass heading.
	#passGuide(named: AccountText, source: AccountSource, definition: Definition): AccountLine {
		const applied: Definition =
			definition.reasoning === 'symbolic'
				? this.#applyGuide({
						...definition,
						equations: definition.equations.map((equation) => this.#applyGuide(equation)),
					})
				: definition.reasoning === 'deductive'
					? this.#applyGuide({
							...definition,
							deductions: definition.deductions.map((deduction) => this.#applyGuide(deduction)),
						})
					: definition
		const [title, ...parts] = this.#narrator.describe(applied).lines
		return buildAccountLine({
			role: 'condition',
			decisive: false,
			...named,
			source,
			lines: [...(title?.lines ?? []), ...parts],
		})
	}

	// A worksheet's guide stands under the name that prints it, which is not its definition's own.
	#worksheetGuide(
		named: AccountText,
		decisive: boolean,
		source: AccountSource,
		lines: readonly AccountLine[],
		definition: QuantitativeDefinition,
	): AccountLine {
		const [title, ...groups] = this.#describeWorksheet(definition)
		return buildAccountLine({
			role: 'condition',
			decisive,
			...named,
			source,
			lines: [...lines, ...(title?.lines ?? []), ...groups],
		})
	}

	// === The rating

	#ratingLines(definition: FamilyRating, result: FamilyRatingResult): readonly AccountLine[] {
		const lines = result.lines.map((line, index) => {
			const paired = definition.lines[index]
			const authored =
				paired?.id === line.id ? paired : definition.lines.find((entry) => entry.id === line.id)
			return this.#rateLine(authored, line)
		})
		const { total } = result
		if (result.success && isFiniteNumber(total)) {
			const [verdict] = this.#amountLines(definition, undefined, total)
			return verdict === undefined ? lines : [verdict, ...lines]
		}
		const causes = this.#causeLines(definition, result.refusals, result.faults)
		const reasons = [...causes, ...this.#writeSilentLines(definition, result)]
		const stated = collectFaultFields(lines)
		const rest = causes.filter(({ source: { fault, refusal } }) => {
			if (fault !== undefined) return !stated.has(formatField(fault.path))
			return !result.lines.some(
				({ id, worksheet }) =>
					refusal !== undefined && matchesNestedRefusal(refusal, id, worksheet.refusals),
			)
		})
		const pricedCount = result.lines.filter((entry) => this.#readAmount(entry) !== undefined).length
		if (!result.success && result.faults.length === 0 && rest.length === 0 && pricedCount > 0) {
			return [this.#partialLine(definition, reasons), ...lines]
		}
		return [this.#refusedLine(definition, reasons, rest), ...lines]
	}

	// The lines that gave no answer and hold nothing that says why.
	#writeSilentLines(definition: FamilyRating, result: FamilyRatingResult): readonly AccountText[] {
		return result.lines
			.filter(
				(line) =>
					this.#readAmount(line) === undefined &&
					line.worksheet.faults.length === 0 &&
					line.worksheet.refusals.length === 0,
			)
			.map((line) => {
				const authored = definition.lines.find((entry) => entry.id === line.id)
				const named = this.#writeName('line', authored ?? line)
				return {
					text: this.#narrator.line('result.refused', { name: named.text }),
					gaps: named.gaps,
				}
			})
	}

	#readAmount({ amount, worksheet }: FamilyLineResult): number | undefined {
		return worksheet.success && isFiniteNumber(amount) ? amount : undefined
	}

	#rateLine(authored: FamilyLine | undefined, line: FamilyLineResult): AccountLine {
		const named = this.#writeName('line', authored ?? line)
		const { worksheet } = line
		const amount = this.#readAmount(line)
		const rate = authored === undefined ? undefined : { ...authored.rate, name: named.text }
		const [verdict, ...rest] = this.#amountLines(
			rate ?? { id: '', name: named.text },
			rate,
			amount,
			worksheet,
		)
		const text = this.#narrator.line('result.refused', { name: named.text })
		return buildAccountLine({
			role: 'step',
			decisive: true,
			text: verdict?.text ?? text,
			summary: verdict?.summary ?? text,
			source: { line: line.id },
			gaps: [...named.gaps, ...(verdict?.gaps ?? []).filter((gap) => gap.part !== 'definition')],
			lines: [...(verdict?.lines ?? []), ...rest],
		})
	}

	// An amount is written as a worksheet's value is, in the unit the glossary names by its id.
	#amountLines(
		named: { readonly id: string; readonly name: string },
		rate: QuantitativeDefinition | undefined,
		amount: number | undefined,
		worksheet?: FamilyWorksheet,
	): readonly AccountLine[] {
		const { id, name } = named
		const result: QuantitativeResult = {
			reasoning: 'quantitative',
			value: amount ?? 0,
			groups: worksheet === undefined ? [] : this.#adaptGroups(worksheet),
			count: 0,
			success: amount !== undefined,
			trace: [],
			refusals: worksheet?.refusals ?? [],
			faults: worksheet?.faults ?? [],
			repairs: [],
			defaulted: [],
		}
		return this.#narrator.narrate(
			rate ?? { reasoning: 'quantitative', id, name, aggregation: 'sum', groups: [] },
			result,
		).lines
	}

	// === The worksheet a rating holds, as a run's result

	// A factor the run never reached holds no value, and a group with none of its factors reached was
	// not reached either. Neither prints. A number the result holds none of is not finite, so no line
	// states it.
	#adaptGroups(worksheet: FamilyWorksheet): readonly GroupResult[] {
		return worksheet.groups.flatMap(({ id, applied, value, factors }) => {
			const reached = factors.flatMap((factor) => this.#adaptFactor(factor))
			return reached.length === 0
				? []
				: [{ id, applied, value: value ?? Number.NaN, factors: reached }]
		})
	}

	#adaptFactor(factor: FamilyWorksheetFactor): readonly FactorResult[] {
		const { id, applied, value, raw, actual, fallback, checks } = factor
		if (value === undefined) return []
		return [
			{
				id,
				applied,
				value: value ?? Number.NaN,
				...(raw === undefined ? {} : { raw: raw ?? Number.NaN }),
				...(actual === undefined ? {} : { actual }),
				fallback,
				...(checks.length === 0 ? {} : { checks }),
			},
		]
	}

	#ratingGuide(definition: FamilyRating): readonly AccountLine[] {
		return [
			this.#titleLine(definition),
			...definition.lines.map((line) =>
				this.#worksheetGuide(
					this.#writeName('line', line),
					true,
					{ line: line.id },
					this.#descriptionLines(findWord(this.#glossary.guides, line.id) ?? line.description),
					line.rate,
				),
			),
		]
	}

	// === The program

	#programLines(definition: FamilyProgram, result: FamilyProgramResult): readonly AccountLine[] {
		const { qualification, rating, faults } = result
		const lines = definition.rating?.lines ?? []
		const sections = [
			...this.#sectionLine(
				this.#qualificationLines(definition.qualification, qualification, lines),
				'step',
			),
			...(definition.rating === undefined || rating === undefined
				? []
				: this.#sectionLine(this.#ratingLines(definition.rating, rating), 'step')),
		]
		const stated = collectFaultFields(sections)
		const causes = this.#causeLines(definition, result.refusals, faults)
		// A section prints its own refusals, and the fields it could not read, so each prints once.
		const rest = causes.filter(({ source: { fault, refusal } }) => {
			if (fault !== undefined) return !stated.has(formatField(fault.path))
			if (refusal?.cause === 'unread' && refusal.path?.[0] !== 'authority') {
				return refusal.field === undefined || !stated.has(formatField(refusal.field))
			}
			return (
				refusal !== undefined &&
				!matchesNestedRefusal(refusal, 'qualification', qualification.refusals) &&
				(definition.rating === undefined ||
					!matchesNestedRefusal(refusal, 'rating', rating?.refusals ?? []))
			)
		})
		// The status is read from the qualification and the rating, before the authority runs.
		const verdict =
			qualification.refusals.length > 0
				? this.#refusedLine(definition, causes, rest)
				: this.#outcomeLine(
						'verdict',
						this.#writeName('definition', definition),
						this.#writeWord('statuses', result.status),
						this.#writeStatusReasons(definition, result, causes),
						rest,
					)
		// An authority that refused states no limit.
		const limited = !result.refusals.some(({ path }) => path?.[0] === 'authority')
		return [
			verdict,
			...(result.disposition === undefined ? [] : [this.#dispositionLine(result.disposition)]),
			...result.determinations
				.filter((determination) => limited || determination.effect === 'notice')
				.map((determination) => this.#determinationLine(definition, determination, faults)),
			...sections,
		]
	}

	// What fixes a status, as the program derives it from the qualification and the rating.
	#writeStatusReasons(
		definition: FamilyProgram,
		result: FamilyProgramResult,
		causes: readonly AccountText[],
	): readonly AccountText[] {
		const { status, rating } = result
		if (status === 'incomplete') return causes
		if (status === 'unrated' && rating !== undefined) {
			return definition.rating === undefined
				? []
				: [
						...this.#causeLines(definition.rating, rating.refusals, rating.faults),
						...this.#writeSilentLines(definition.rating, rating),
					]
		}
		const { eligibility, faults, findings } = result.qualification
		const fixing = findings
			.filter((finding) => finding.state === 'met' && this.#matchesStatus(finding, result))
			.map((finding) =>
				this.#writeReason(
					finding,
					this.#findingRule(definition.qualification, finding),
					faults,
					definition.rating?.lines ?? [],
				),
			)
		// A qualification is referred for what it could not read, as its own verdict states it.
		return status === 'referral' && eligibility === 'referral'
			? [...fixing, ...this.#faultLines(definition.qualification, faults)]
			: fixing
	}

	#matchesStatus({ effect, scope }: FamilyFinding, result: FamilyProgramResult): boolean {
		switch (result.status) {
			case 'ineligible':
				return effect === 'restriction' && scope === undefined
			case 'referral':
				return (
					effect === 'referral' &&
					(scope === undefined) === (result.qualification.eligibility === 'referral')
				)
			case 'conditional':
				return effect === 'condition' || (effect === 'restriction' && scope !== undefined)
			case 'unrated':
				return effect === 'restriction' && scope !== undefined
			default:
				return false
		}
	}

	#dispositionLine(disposition: string): AccountLine {
		return buildAccountLine({
			role: 'step',
			decisive: true,
			text: this.#narrator.line('result.disposition', {
				disposition: this.#writeWord('dispositions', disposition),
			}),
		})
	}

	#determinationLine(
		definition: FamilyProgram,
		determination: FamilyFinding,
		faults: readonly AuditFault[],
	): AccountLine {
		const rule =
			determination.effect === 'notice'
				? undefined
				: definition.authority?.rules.find((entry) => entry.id === determination.id)
		const outcome = this.#writeFinding(determination, rule)
		const written = this.#writeScoped(
			this.#writeEffect(determination.effect, outcome),
			determination.scope,
			definition.rating?.lines ?? [],
		)
		return this.#findingLine(determination, rule, faults, written)
	}

	#programGuide(definition: FamilyProgram): readonly AccountLine[] {
		const lines = definition.rating?.lines ?? []
		return [
			this.#titleLine(definition),
			...(definition.notices ?? [])
				.map((notice) => ({
					...notice,
					message: findWord(this.#glossary.guides, notice.id) ?? notice.message,
				}))
				.filter(({ message }) => message.trim() !== '' && !this.#matchesSlot(message))
				.map((notice) => this.#noticeGuide(notice, lines)),
			...(definition.authority === undefined
				? []
				: this.#sectionLine(this.#describeRules(definition.authority), 'condition')),
			...this.#sectionLine(this.#qualificationGuide(definition.qualification, lines), 'condition'),
			...(definition.rating === undefined
				? []
				: this.#sectionLine(this.#ratingGuide(definition.rating), 'condition')),
		]
	}

	#noticeGuide(notice: FamilyNotice, lines: readonly FamilyLine[]): AccountLine {
		const { id, message, scope } = notice
		return buildAccountLine({
			role: 'condition',
			decisive: true,
			...this.#writeScoped(this.#writeEffect('notice', { text: message, gaps: [] }), scope, lines),
			source: { finding: id, ...(scope === undefined ? {} : { scope }) },
		})
	}

	// === The workflow

	#writeWorkflowGuide(definition: FamilyWorkflow): readonly AccountLine[] {
		const order = buildAccountLine({
			role: 'condition',
			decisive: true,
			text: this.#narrator.line('workflow.order', {}),
		})
		return [
			this.#titleLine(definition, [order, ...this.#writePolicy(definition.bail, {})]),
			...definition.phases.map((phase) => this.#writePhaseGuide(phase)),
		]
	}

	#writePolicy(bail: boolean | undefined, source: AccountSource): readonly AccountLine[] {
		if (bail === undefined) return []
		return [
			buildAccountLine({
				role: 'condition',
				decisive: true,
				text: this.#narrator.line(bail ? 'policy.bail' : 'policy.record', {}),
				source,
			}),
		]
	}

	#writePhaseGuide(phase: FamilyPhase): AccountLine {
		const source = { phase: phase.id }
		const { concurrency } = phase
		return buildAccountLine({
			role: 'condition',
			decisive: true,
			...this.#writeName('phase', phase),
			source,
			lines: [
				...this.#descriptionLines(phase.description),
				...(concurrency === undefined
					? []
					: [
							buildAccountLine({
								role: 'condition',
								decisive: true,
								text: this.#narrator.line('phase.concurrency', {
									concurrency: this.#plain.format(concurrency),
								}),
								source,
							}),
						]),
				...this.#writePolicy(phase.bail, source),
				...phase.tasks.map((task) => this.#writeTaskGuide(phase, task)),
			],
		})
	}

	#writeTaskGuide(phase: FamilyPhase, task: FamilyTask): AccountLine {
		const source = { phase: phase.id, task: task.id }
		const { behavior, retries, timeout } = task
		return buildAccountLine({
			role: 'condition',
			decisive: true,
			...this.#writeName('task', task),
			source,
			lines: [
				...this.#descriptionLines(task.description),
				buildAccountLine({
					role: 'condition',
					decisive: true,
					text:
						behavior === undefined
							? this.#narrator.line('task.empty', {})
							: this.#narrator.line('task.behavior', {
									behavior: this.#renderName({ id: behavior, name: behavior }),
								}),
					source,
				}),
				...(retries === undefined
					? []
					: [
							buildAccountLine({
								role: 'condition',
								text: this.#narrator.line('task.retries', {
									retries: this.#plain.format(retries),
								}),
								source,
							}),
						]),
				...(timeout === undefined
					? []
					: [
							buildAccountLine({
								role: 'condition',
								text: this.#narrator.line('task.timeout', {
									timeout: this.#plain.format(timeout),
								}),
								source,
							}),
						]),
			],
		})
	}

	// Phases and the tasks of each print in the snapshot's position order, which is the definition's.
	#writeWorkflowLines(
		definition: FamilyWorkflow,
		result: FamilyWorkflowResult,
		snapshot: FamilyWorkflowSnapshot,
	): readonly AccountLine[] {
		const { status, durable, fault } = result
		const { override, phases } = snapshot
		const lines = phases.map((phase) => {
			const { id, name, status: settled, override: forced, tasks } = phase
			const nested = tasks.map((task) => this.#writeTaskLine(id, task))
			return this.#writeStatus(
				'step',
				this.#writeName('phase', { id, name }),
				settled,
				forced,
				nested.filter((line) => line.source.status === 'failed'),
				{ phase: id, status: settled },
				nested,
			)
		})
		return [
			this.#writeStatus(
				'verdict',
				this.#writeName('definition', definition),
				status,
				override,
				lines.flatMap((line) => line.lines.filter((task) => task.source.status === 'failed')),
				{ status },
				[],
			),
			...lines,
			...this.#writeDurability(durable, fault, phases),
		]
	}

	// A status set directly is stated as such, and only a derived failure cites the failed tasks.
	#writeStatus(
		role: AccountRole,
		named: AccountText,
		status: string,
		override: string | undefined,
		failed: readonly AccountText[],
		source: AccountSource,
		lines: readonly AccountLine[],
	): AccountLine {
		const name = named.text
		const reasons = override === undefined && status === 'failed' ? failed : []
		const cited = this.#writeCited(reasons)
		const outcome = this.#writeWord('lifecycles', override ?? status)
		return buildAccountLine({
			role,
			decisive: true,
			text:
				override === undefined
					? this.#narrator.line('result.outcome', { name, outcome })
					: this.#narrator.line('status.override', { name, outcome }),
			...(reasons.length === 0
				? {}
				: {
						summary: this.#narrator.line('result.decided', { name, outcome, reasons: cited.text }),
					}),
			source,
			gaps: [...named.gaps, ...cited.gaps],
			lines,
		})
	}

	// A task's line states its last failure alone, and never the value it returned.
	#writeTaskLine(phaseId: string, task: FamilyTaskSnapshot): AccountLine {
		const { id, name: authored, status, attempts, retries, result } = task
		const named = this.#writeName('task', { id, name: authored })
		const name = named.text
		const outcome = this.#writeWord('lifecycles', status)
		const settled = result?.result
		const failure = settled === undefined || settled.success ? undefined : settled.error
		const owned = { phase: phaseId, task: id }
		const attempted =
			attempts > 0
				? [
						buildAccountLine({
							role: 'step',
							text: this.#narrator.line('task.attempts', {
								attempts: this.#plain.format(attempts),
								allowed: this.#plain.format((retries ?? 0) + 1),
							}),
							source: { ...owned, attempts },
						}),
					]
				: []
		const reasons =
			failure === undefined
				? []
				: [
						buildAccountLine({
							role: 'reason',
							decisive: true,
							text: this.#narrator.line('task.failure', {
								origin: this.#writeWord('origins', failure.origin),
								message: failure.message,
							}),
							source: { ...owned, failure },
						}),
					]
		const cited = this.#writeCited(reasons)
		return buildAccountLine({
			role: 'step',
			decisive: true,
			text: this.#narrator.line('result.outcome', { name, outcome }),
			...(reasons.length === 0
				? {}
				: {
						summary: this.#narrator.line('result.decided', { name, outcome, reasons: cited.text }),
					}),
			source: {
				...owned,
				status,
				attempts,
				...(failure === undefined ? {} : { failure }),
			},
			gaps: [...named.gaps, ...cited.gaps],
			lines: [...attempted, ...reasons],
		})
	}

	// A fault's task is a bare id, so it prints by name only where one phase holds that id.
	#writeDurability(
		durable: boolean | undefined,
		fault: FamilyWorkflowFault | undefined,
		phases: readonly FamilyPhaseSnapshot[],
	): readonly AccountLine[] {
		if (fault === undefined) {
			return durable === false
				? [
						buildAccountLine({
							role: 'step',
							decisive: true,
							text: this.#narrator.line('durability.missed', {}),
						}),
					]
				: []
		}
		const { checkpoint, message, task, attempt: failedAttempt } = fault
		const written = this.#narrator.line('durability.fault', {
			checkpoint: this.#writeWord('checkpoints', checkpoint),
			message,
		})
		const durability = {
			checkpoint,
			message,
			...(task === undefined ? {} : { task }),
			...(failedAttempt === undefined ? {} : { attempt: failedAttempt }),
		}
		if (task === undefined) {
			return [
				buildAccountLine({ role: 'step', decisive: true, text: written, source: { durability } }),
			]
		}
		const holder = phases.find((phase) => phase.tasks.some((entry) => entry.id === task))
		const shared =
			phases.filter((phase) => phase.tasks.some((entry) => entry.id === task)).length > 1
		const owned = shared ? undefined : holder?.tasks.find((entry) => entry.id === task)
		const named = owned === undefined ? { text: task, gaps: [] } : this.#writeName('task', owned)
		return [
			buildAccountLine({
				role: 'step',
				decisive: true,
				text:
					failedAttempt === undefined
						? this.#narrator.line('durability.task', { fault: written, task: named.text })
						: this.#narrator.line('durability.attempt', {
								fault: written,
								attempt: this.#plain.format(failedAttempt),
								task: named.text,
							}),
				source: {
					...(holder === undefined || owned === undefined
						? {}
						: { phase: holder.id, task: owned.id }),
					durability,
				},
				gaps: named.gaps,
			}),
		]
	}

	// === The gaps

	#collectGaps(definition: FamilyDefinition): readonly GlossaryGap[] {
		if ('phases' in definition) return collectWorkflowGaps(definition)
		if ('passes' in definition) return this.#qualificationGaps(definition, [])
		return 'lines' in definition ? this.#ratingGaps(definition) : this.#programGaps(definition)
	}

	#qualificationGaps(
		definition: FamilyQualification,
		lines: readonly FamilyLine[],
	): readonly GlossaryGap[] {
		const rulings = definition.rulings ?? []
		return [
			...collectNameGaps('definition', definition),
			...rulings.flatMap(({ scope }) =>
				scope === undefined ? [] : this.#writeScope(scope, lines).gaps,
			),
			...definition.passes.flatMap((pass) => {
				if (pass.reasoning === 'quantitative') {
					const field = ['qualification', pass.id]
					return [
						...collectNameGaps('pass', pass),
						...this.#partGaps(pass),
						...collectFieldGaps(field, true, this.#glossary, this.#units),
					]
				}
				if (pass.reasoning === 'symbolic' || pass.reasoning === 'deductive') {
					return [...collectNameGaps('pass', pass), ...this.#partGaps(pass)]
				}
				if (pass.reasoning !== 'logical') return []
				const ruled = new Set(
					rulings.filter((ruling) => ruling.pass === pass.id).map((ruling) => ruling.rule),
				)
				return this.#ruleGaps(
					pass,
					pass.rules.filter((rule) => ruled.has(rule.id)),
				)
			}),
		]
	}

	#ratingGaps(definition: FamilyRating): readonly GlossaryGap[] {
		return [
			...collectNameGaps('definition', definition),
			...collectUnitGaps(findWord(this.#glossary.values, definition.id), this.#units),
			...definition.lines.flatMap((line) => [
				...collectNameGaps('line', line),
				...this.#partGaps(line.rate),
			]),
		]
	}

	#programGaps(definition: FamilyProgram): readonly GlossaryGap[] {
		const { authority, rating } = definition
		const lines = rating?.lines ?? []
		return [
			...collectNameGaps('definition', definition),
			...(definition.notices ?? []).flatMap(({ scope }) =>
				scope === undefined ? [] : this.#writeScope(scope, lines).gaps,
			),
			...(authority === undefined
				? []
				: [
						...collectNameGaps('definition', authority),
						...this.#ruleGaps(
							authority,
							authority.rules.filter((rule) => rule.enabled !== false),
						),
					]),
			...this.#qualificationGaps(definition.qualification, lines),
			...(rating === undefined ? [] : this.#ratingGaps(rating)),
		]
	}

	// The name of a worksheet's definition never prints, so it can't be missing.
	#partGaps(definition: Definition): readonly GlossaryGap[] {
		return collectGaps([definition], this.#glossary, this.#units).filter(
			(gap) => gap.part !== 'definition',
		)
	}

	// A guide's condition names the rules a derived key reads as, and a finding's reason prints the
	// key as a field, so both are needed. A disabled rule prints its name alone.
	#ruleGaps(definition: LogicalDefinition, rules: readonly Rule[]): readonly GlossaryGap[] {
		const guide = this.#describeRules(definition)
		return rules.flatMap((rule) =>
			rule.enabled === false
				? collectNameGaps('rule', rule)
				: [
						...this.#partGaps({ ...definition, rules: [this.#dropConclusion(rule)] }),
						...guide.filter((line) => line.source.rule === rule.id).flatMap((line) => line.gaps),
					],
		)
	}

	#resolvePlainFormat(locale: string): Intl.NumberFormat {
		const cached = FamilyNarrator.#PLAIN_FORMAT_CACHE.get(locale)
		if (cached !== undefined) return cached
		if (FamilyNarrator.#PLAIN_FORMAT_CACHE.size >= 64) FamilyNarrator.#PLAIN_FORMAT_CACHE.clear()
		const created = new Intl.NumberFormat(locale, DEFAULT_FORMATS.plain)
		FamilyNarrator.#PLAIN_FORMAT_CACHE.set(locale, created)
		return created
	}
}
