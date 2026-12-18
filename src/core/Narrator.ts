import type { AuditFault, ContractShape, FaultKind, FieldPath } from '@orkestrel/contract'
import type {
	Aggregation,
	AggregatorInterface,
	Bounds,
	Check,
	CheckResult,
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
	AccountClaim,
	AccountContext,
	AccountDefinition,
	AccountDetail,
	AccountLine,
	AccountRole,
	AccountSource,
	AccountText,
	AgreementNumber,
	CountKey,
	EntityRule,
	ExpressionResult,
	FamilyNarratorInterface,
	FamilyProgram,
	FamilyProgramResult,
	FamilyQualification,
	FamilyQualificationResult,
	FamilyRating,
	FamilyRatingResult,
	FamilyResult,
	FamilyWorkflow,
	FamilyWorkflowResult,
	FamilyWorksheetFactor,
	FrameName,
	FramePool,
	Glossary,
	GlossaryGap,
	Lexicon,
	NarratorFormatter,
	NarratorInterface,
	NarratorOptions,
	NarratorRegister,
	NarratorVerifyOptions,
	NumberRefusal,
	ReadNumber,
	ReadbackField,
	ReadbackMention,
	ReadbackObservation,
	ReadbackPolarity,
	ReadbackResult,
	ReadbackScope,
	ReadbackSwap,
	RefusedPart,
	RuleReason,
	TextSpan,
	WorksheetContext,
} from './types.js'
import {
	attempt,
	cloneJSONValue,
	errorToMessage,
	escapeRegExp,
	isArray,
	isAuditFault,
	isBoolean,
	isFiniteNumber,
	isFunction,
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
	extractAtoms,
	formatField,
	isDefinition,
	isReasonRefusal,
	readClosedState,
	readExpectedKind,
	resolveOperand,
	roundTo,
} from '@orkestrel/reason'
import { fillTemplate } from '@orkestrel/template'
import {
	AGREEMENT_FRAMES,
	DEFAULT_FORMATS,
	DEFAULT_LEXICON,
	NARRATOR_REGISTERS,
	PLURAL_RULES,
	READBACK_BACKWARD_LINK_PATTERN,
	READBACK_CONSTRAINT_GAP_PATTERN,
	READBACK_CURRENCY_PREFIX,
	READBACK_FORWARD_CUE_PATTERN,
	READBACK_FORWARD_LINK_PATTERN,
	READBACK_GROUPED_COMMA_PATTERN,
	READBACK_MEMBERSHIP_GAP_PATTERN,
	READBACK_NEGATIVE_PREFIX_PATTERN,
	READBACK_SCALAR_LINK_PATTERN,
	READBACK_SUBJECT_DEPTH,
	READBACK_VERDICT_MASK_LINK_PATTERN,
	REGISTER_LEXICONS,
	TEXT_BREAK_PATTERN,
} from './constants.js'
import { EntityCompiler } from './EntityCompiler.js'
import { InterpretError, isInterpretError } from './errors.js'
import { FamilyNarrator } from './FamilyNarrator.js'
import { NumberReader } from './NumberReader.js'
import { Normalizer } from './stages/Normalizer.js'
import {
	buildAccountLine,
	collapseWhitespace,
	collectActiveCues,
	collectActiveLinks,
	collectFactGaps,
	collectFamilyFindings,
	collectFaultFields,
	collectFieldGaps,
	collectFiniteNumbers,
	collectGaps,
	collectListJoins,
	collectMinimalReasons,
	collectNameGaps,
	collectQuoteMarks,
	collectReasons,
	collectAccountClaims,
	collectReadbackPhrases,
	collectRefusalGaps,
	collectRefusedParts,
	collectSlots,
	collectUnitGaps,
	combineReadbackPolarity,
	computeAnchorClaims,
	computeCheckMargin,
	extractReadbackScopes,
	filterUniqueGaps,
	findConditionRules,
	findDecidingOperands,
	findFactSentence,
	findGoalRule,
	findMinimalOperands,
	findReceivedNumber,
	findSoleExpression,
	findSubjectKey,
	findWord,
	hasNegationBefore,
	matchesChangedFactor,
	matchesChecks,
	matchesFieldNumber,
	matchesGroundedNumber,
	matchesNumericCheck,
	matchesQuotedMember,
	matchesReceivedValue,
	matchesIntervalPair,
	matchesSubjectKeys,
	matchesTolerance,
	normalizeLine,
	normalizeNegation,
	extractFamilyWorkflowSnapshot,
	refusalToSource,
	renderCitedReasons,
	renderName,
	renderQuoted,
	renderRefusal,
	resolveAgreementNumber,
	resolveFormatters,
	resolveGlossary,
	resolveLexicon,
	resolveLocale,
	resolveNarratorOptions,
	resolveNarratorVerifyOptions,
	resolveRegister,
	resolveVariants,
	scanGlossary,
	scanLexicon,
	scanReadbackMentions,
	scanVariants,
	selectFrames,
	settleMinimalExpression,
	settleOperands,
} from './helpers.js'
import { parseLiteralNumber } from './parsers.js'
import {
	isFamilyProgram,
	isFamilyQualification,
	isFamilyRating,
	isFrameName,
	isCountKey,
	isFramePool,
	isGlossary,
	isLexiconInput,
	isNarratorRegister,
	isNumberRefusal,
	isReadbackScalar,
} from './validators.js'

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
	static readonly #AFTER_GAP_RE = new RegExp(
		`^\\s*(?:(?:of|from)\\s+)?(?:(?:the|a|an)\\s+)?(?:${READBACK_CURRENCY_PREFIX})?\\s*$`,
		'i',
	)
	static readonly #WORD_TOKEN_RE = /[\p{L}\p{N}]+/gu
	static readonly #NON_ASCII_RE = /[^\u0020-\u007e\r\n\t]/
	static readonly #NUMBER_OR_WORD_RE =
		/\d|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)\b/i
	static readonly #CITATION_REFERENCES: ReadonlySet<string> = new Set([
		'section',
		'step',
		'chapter',
		'table',
		'figure',
		'appendix',
		'article',
		'paragraph',
		'page',
		'pg',
	])

	readonly #lexicon: Lexicon
	readonly #register: NarratorRegister
	readonly #variants: FramePool
	readonly #glossary: Glossary
	readonly #locale: string
	readonly #minimal: boolean
	readonly #explicitVariants: ReadonlySet<string>
	readonly #explicitFrames: ReadonlySet<string>
	readonly #explicitReasonsLimit: boolean
	readonly #explicitCounts: ReadonlyMap<CountKey, ReadonlySet<Intl.LDMLPluralRule>>
	readonly #formatters: ReadonlyMap<string, NarratorFormatter>
	readonly #formats: ReadonlyMap<string, Intl.NumberFormat>
	readonly #plain: Intl.NumberFormat
	readonly #percent: Intl.NumberFormat
	readonly #plural: Intl.PluralRules
	readonly #every: Intl.ListFormat
	readonly #either: Intl.ListFormat
	readonly #units: ReadonlySet<string>
	static readonly #SHARED_NUMBER_READER = new NumberReader()
	static readonly #SHARED_NORMALIZER = new Normalizer()
	static readonly #NUMBER_FORMAT_CACHE = new Map<string, Intl.NumberFormat>()
	static readonly #PLURAL_RULES_CACHE = new Map<string, Intl.PluralRules>()
	static readonly #LIST_FORMAT_CACHE = new Map<string, Intl.ListFormat>()
	readonly #aggregator: AggregatorInterface = createAggregator()
	readonly #numberReader: NumberReader = Narrator.#SHARED_NUMBER_READER
	readonly #normalizer: Normalizer = Narrator.#SHARED_NORMALIZER
	readonly #cues: Readonly<Record<CheckState, readonly string[]>>
	readonly #links: readonly string[]
	readonly #forwardLinkPhrases: readonly string[]
	readonly #partOutcomeShapes: ReadonlyArray<readonly [prefix: string, joiner: string]>
	readonly #comparisonCandidates: ReadonlyArray<{
		readonly phrase: string
		readonly family: 'upper' | 'lower' | 'inside' | 'outside' | 'member' | 'nonmember'
	}>
	readonly #phraseWords = new Map<
		string,
		{ readonly words: readonly string[]; readonly pattern: RegExp | undefined }
	>()
	readonly #rangePrefixPattern: RegExp = new RegExp(
		`^\\s*(?:of\\s+)?[-−]?(?:${READBACK_CURRENCY_PREFIX})?\\s*$`,
		'i',
	)
	readonly #currencySuffixPattern: RegExp = new RegExp(
		`\\s*[+−-]?\\s*(?:${READBACK_CURRENCY_PREFIX}\\s*)?[+−-]?\\s*$`,
		'i',
	)
	static readonly #GROUPED_COMMA_RE = new RegExp(
		READBACK_GROUPED_COMMA_PATTERN.source,
		READBACK_GROUPED_COMMA_PATTERN.flags,
	)
	static readonly #NEG_CURRENCY_PREFIX_RE = new RegExp(
		`(?:^|[\\s([,;:])([-−]\\s*(?:${READBACK_CURRENCY_PREFIX})\\s*)$`,
		'i',
	)
	static readonly #RANGE_SEPARATOR_RE = new RegExp(
		`^(?:\\s*°[cf]|\\s*%|\\s+[a-z\\u0080-\\uffff./°]+){0,3}\\s*(?:to|and)\\b\\s*[-−]?(?:${READBACK_CURRENCY_PREFIX})?\\s*$`,
		'i',
	)
	static readonly #UNIT_STRIP_CACHE = new Map<string, RegExp>()
	readonly #commaDecimal: boolean
	readonly #family: FamilyNarratorInterface

	constructor(options?: NarratorOptions) {
		const resolved = resolveNarratorOptions(options)
		const validRegister = isNarratorRegister(resolved.register) ? resolved.register : undefined
		if (resolved.register !== undefined && validRegister === undefined) {
			const finding = `register ${preview(resolved.register)} is not one of ${NARRATOR_REGISTERS.join(', ')}`
			throw new InterpretError('LEXICON', `Register is malformed: ${finding}`, {
				findings: [finding],
			})
		}
		const preset = resolveRegister(validRegister)
		const ownedLexicon =
			resolved.lexicon === undefined ? undefined : attempt(() => cloneJSONValue(resolved.lexicon))
		if (ownedLexicon !== undefined && !isSuccess(ownedLexicon)) {
			const finding = `The lexicon is not plain data: ${errorToMessage(ownedLexicon.error)}`
			throw new InterpretError('LEXICON', `Lexicon is malformed: ${finding}`, {
				findings: [finding],
			})
		}
		const clonedLexicon =
			ownedLexicon !== undefined && isSuccess(ownedLexicon) ? ownedLexicon.value : undefined
		const validLexicon =
			clonedLexicon !== undefined && isLexiconInput(clonedLexicon) ? clonedLexicon : undefined
		if (clonedLexicon !== undefined && validLexicon === undefined) {
			const findings = scanLexicon(clonedLexicon)
			throw new InterpretError('LEXICON', `Lexicon is malformed: ${findings.join(', ')}`, {
				findings,
			})
		}
		this.#lexicon = resolveLexicon(validLexicon, preset)
		this.#register = validRegister ?? 'standard'
		this.#minimal = resolved.minimal === true
		this.#explicitCounts = new Map(
			validLexicon?.counts === undefined
				? []
				: Object.entries(validLexicon.counts).flatMap(([rawKey, rawTable]) => {
						if (!isCountKey(rawKey) || !isObject(rawTable)) return []
						const categories = new Set(
							Object.keys(rawTable).filter((cat): cat is Intl.LDMLPluralRule =>
								PLURAL_RULES.some((rule) => rule === cat),
							),
						)
						return categories.size === 0 ? [] : [[rawKey, categories]]
					}),
		)
		this.#explicitFrames = new Set(
			validLexicon?.frames === undefined ? [] : Object.keys(validLexicon.frames),
		)
		this.#explicitReasonsLimit = validLexicon?.limits?.reasons !== undefined
		const ownedVariants =
			resolved.variants === undefined ? undefined : attempt(() => cloneJSONValue(resolved.variants))
		const validVariants =
			ownedVariants !== undefined && isSuccess(ownedVariants) && isFramePool(ownedVariants.value)
				? ownedVariants.value
				: undefined
		if (ownedVariants !== undefined && validVariants === undefined) {
			const rawVariants = isSuccess(ownedVariants) ? ownedVariants.value : resolved.variants
			const findings = scanVariants(rawVariants)
			throw new InterpretError('LEXICON', `Frame variants are malformed: ${findings.join(', ')}`, {
				findings,
			})
		}
		this.#explicitVariants = new Set(validVariants === undefined ? [] : Object.keys(validVariants))
		this.#variants = resolveVariants(validVariants, preset, validLexicon?.frames)
		const ownedGlossary =
			resolved.glossary === undefined ? undefined : attempt(() => cloneJSONValue(resolved.glossary))
		const validGlossary =
			ownedGlossary !== undefined && isSuccess(ownedGlossary) && isGlossary(ownedGlossary.value)
				? ownedGlossary.value
				: undefined
		if (ownedGlossary !== undefined && validGlossary === undefined) {
			const rawGlossary = isSuccess(ownedGlossary) ? ownedGlossary.value : resolved.glossary
			const findings = scanGlossary(rawGlossary)
			throw new InterpretError('GLOSSARY', `Glossary is malformed: ${findings.join(', ')}`, {
				findings,
			})
		}
		this.#glossary = resolveGlossary(validGlossary)
		const validLocale = isString(resolved.locale) ? resolved.locale : undefined
		if (resolved.locale !== undefined && validLocale === undefined) {
			const finding = `The locale ${preview(resolved.locale)} is not a language tag`
			throw new InterpretError('LEXICON', finding, { findings: [finding] })
		}
		this.#locale = resolveLocale(validLocale)
		const readFormatters = attempt(() => {
			if (resolved.formatters === undefined) return undefined
			if (!isObject(resolved.formatters) || isArray(resolved.formatters)) {
				throw new InterpretError(
					'GLOSSARY',
					'Narrator options are malformed: formatters is not a record',
					{ findings: ['formatters is not a record'] },
				)
			}
			return Object.fromEntries(
				Object.entries(resolved.formatters).filter((entry): entry is [string, NarratorFormatter] =>
					isFunction(entry[1]),
				),
			)
		})
		if (!isSuccess(readFormatters)) {
			if (isInterpretError(readFormatters.error)) throw readFormatters.error
			const finding = 'formatters cannot be read'
			throw new InterpretError('GLOSSARY', `Narrator options are malformed: ${finding}`, {
				findings: [finding],
			})
		}
		this.#formatters = resolveFormatters(readFormatters.value)
		this.#formats = new Map(
			Object.entries({ ...DEFAULT_FORMATS, ...this.#glossary.formats }).map(([unit, format]) => [
				unit,
				this.#resolveNumberFormat(this.#locale, format),
			]),
		)
		this.#plain = this.#resolveNumberFormat(this.#locale, DEFAULT_FORMATS.plain)
		this.#commaDecimal = this.#plain.format(1.5).includes(',')
		this.#percent = this.#resolveNumberFormat(this.#locale, DEFAULT_FORMATS.percent)
		this.#plural = this.#resolvePluralRules(this.#locale)
		this.#every = this.#resolveListFormat(this.#locale, 'conjunction')
		this.#either = this.#resolveListFormat(this.#locale, 'disjunction')
		this.#units = new Set([...this.#formats.keys(), ...this.#formatters.keys()])
		this.#cues = collectActiveCues(this.#lexicon, this.#glossary)
		this.#links = collectActiveLinks(this.#lexicon)
		this.#forwardLinkPhrases = Object.freeze(this.#buildForwardLinkPhrases())
		this.#partOutcomeShapes = Object.freeze(this.#buildPartOutcomeShapes())
		this.#comparisonCandidates = Object.freeze(this.#collectComparisonCandidates())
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
		const domain =
			table === 'leads' ||
			table === 'shorts' ||
			table === 'agreements' ||
			table === 'heads' ||
			table === 'questions' ||
			table === 'guides'
				? this.#glossary[table]
				: undefined
		return findWord(supplied ?? domain ?? this.#findTable(table), key) ?? fallback ?? key
	}

	label(field: FieldPath): string {
		const key = formatField(field)
		const path = key.trim() === '' ? this.#writeQuoted(key) : key
		return findWord(this.#glossary.labels, key) ?? path
	}

	short(field: FieldPath): string {
		const key = formatField(field)
		return findWord(this.#glossary.shorts, key) ?? this.label(field)
	}

	value(field: FieldPath, raw: unknown): string {
		return isArray(raw) ? this.#writeList(field, raw, this.#every) : this.#writeScalar(field, raw)
	}

	choice(field: FieldPath, values: readonly unknown[]): string {
		return values.length === 0 ? '' : this.#writeList(field, values, this.#either)
	}

	line(id: string, values: Readonly<Record<string, unknown>>): string {
		const pluralBe = this.#lexicon.agreements.be.plural
		const singularBe = this.#lexicon.agreements.be.singular
		const pluralDo = this.#lexicon.agreements.do.plural
		const singularDo = this.#lexicon.agreements.do.singular
		const inferred: AgreementNumber =
			(values.be === pluralBe && values.be !== singularBe) ||
			(values.do === pluralDo && values.do !== singularDo)
				? 'plural'
				: 'singular'
		return this.#line(id, values, 0, inferred)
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
	narrate(definition: FamilyWorkflow, result: FamilyWorkflowResult): Account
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
			success:
				'workflow' in result ? extractFamilyWorkflowSnapshot(result) !== undefined : result.success,
			lines: answered
				? this.#resultLines(definition, result)
				: [this.#refusedLine(definition, [], [])],
		}
	}

	explain(fault: AuditFault): string
	explain(refusal: NumberRefusal): string
	explain(refusal: ReasonRefusal, definition?: AccountDefinition): string
	// A record no guard admits, and one that throws as it is read, reads as a value nobody read.
	explain(
		record: AuditFault | NumberRefusal | ReasonRefusal,
		definition?: AccountDefinition,
	): string {
		const written = attempt(() => {
			if (isNumberRefusal(record)) return this.#writeRefusal(record)
			if (isReasonRefusal(record)) return this.#writeRefused(record, definition).text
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
		options?: NarratorVerifyOptions,
	): ReadbackResult {
		const scanCache = new Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>()
		const resolved = resolveNarratorVerifyOptions(options)
		const subject = resolved.subject
		const checkLabels = resolved.labels
		const strict = resolved.strict === true
		const detail: AccountDetail = resolved.detail ?? 'reasons'
		const full = detail === 'full'
		const normalized = this.#normalizeReadback(text)
		const account = this.narrate(definition, result)
		const singleLine = !normalized.includes('\n')
		const fields = this.#collectReadbackFields(
			definition,
			result,
			account,
			subject,
			singleLine,
			detail,
		)
		const declaredRefWords = new Set<string>()
		for (const entry of fields) {
			const sources = [
				entry.label,
				this.#fieldShort(entry.field),
				findWord(this.#glossary.heads, entry.key),
			]
			for (const phrase of sources) {
				if (phrase === undefined) continue
				for (const word of phrase.matchAll(Narrator.#WORD_TOKEN_RE)) {
					declaredRefWords.add(word[0].toLowerCase())
				}
			}
		}
		const numbers = this.#scanReadbackNumbers(normalized).filter((entry) => {
			if (
				entry.reference === undefined ||
				entry.unreadable !== undefined ||
				entry.value === undefined
			) {
				return true
			}
			const ref = entry.reference.toLowerCase()
			return !Narrator.#CITATION_REFERENCES.has(ref) || declaredRefWords.has(ref)
		})
		const grounded = this.#collectGroundedNumbers(definition, result, account, fields, subject)
		const partOutcomes = this.#collectPartOutcomes(definition, result)
		const childPartNames = this.#collectChildPartNames(definition, result, account.name)
		const partNames = [account.name, ...childPartNames]
		const rootScopes = extractReadbackScopes(normalized)
		const unitScopes = this.#collectReadbackUnitScopes(rootScopes)
		const ownerOf = this.#buildScopeOwnerLookup(unitScopes, normalized.length)
		const rawPhrases = collectReadbackPhrases(
			account.name,
			[...partNames, ...this.#collectAllDefinitionRuleNames(definition)],
			fields,
			this.#glossary.shorts,
		)
		const existingFieldPhrases = new Set(
			rawPhrases
				.filter((entry) => entry.field !== undefined)
				.map((entry) => `${formatField(entry.field ?? '')}\0${entry.text.trim().toLowerCase()}`),
		)
		const headPhrases = fields.flatMap((entry) => {
			const head = findWord(this.#glossary.heads, entry.key)
			if (head === undefined) return []
			const key = `${entry.key}\0${head.trim().toLowerCase()}`
			return existingFieldPhrases.has(key) ? [] : [{ text: head, field: entry.field }]
		})
		const phrases = [...rawPhrases, ...headPhrases]
		const mentions = scanReadbackMentions(normalized, phrases)
		const claims = collectAccountClaims(account)
		const scoped = this.#collectScopedAnchorClaims(
			normalized,
			unitScopes,
			fields,
			numbers,
			mentions,
			ownerOf,
		)
		const basePolarity = this.#readPolarity(
			normalized,
			definition,
			result,
			account,
			fields,
			numbers,
			unitScopes,
			mentions,
			ownerOf,
			childPartNames,
			scanCache,
		)
		const swaps = this.#collectSwappedValues(
			normalized,
			unitScopes,
			fields,
			numbers,
			mentions,
			ownerOf,
			partOutcomes,
			claims,
			scanCache,
			scoped,
		)
		const missing = this.#collectMissingValues(
			normalized,
			definition,
			result,
			account,
			fields,
			numbers,
			mentions,
			unitScopes,
			ownerOf,
			partOutcomes,
			scoped,
			full,
			scanCache,
		)
		const comparisons = this.#collectComparisonContradictions(
			normalized,
			claims,
			mentions,
			unitScopes,
			ownerOf,
			numbers,
			fields,
			scanCache,
		)
		const unexpected = numbers.flatMap((entry) =>
			entry.value !== undefined && !matchesGroundedNumber(entry, grounded) ? [entry.value] : [],
		)
		const labels = checkLabels ? this.#collectLostLabels(fields, mentions) : []
		const causalReversed = strict && this.#hasCausalReversal(rootScopes, mentions, account.name)
		const polarity: ReadbackPolarity = causalReversed ? 'ambiguous' : basePolarity
		const passed =
			polarity === 'matched' &&
			missing.length === 0 &&
			swaps.length === 0 &&
			labels.length === 0 &&
			comparisons.length === 0 &&
			unexpected.length === 0
		return {
			passed,
			polarity,
			values: { missing, swaps, unexpected },
			labels,
			comparisons,
		}
	}

	#line(
		id: string,
		values: Readonly<Record<string, unknown>>,
		ordinal = 0,
		number: AgreementNumber = 'singular',
	): string {
		const template =
			findWord(this.#glossary.templates, id) ??
			this.#selectFrame(id, ordinal, number) ??
			findWord(this.#lexicon.frames, id)
		const agreementSlots =
			isFrameName(id) && AGREEMENT_FRAMES.includes(id)
				? {
						be: this.#lexicon.agreements.be[number],
						do: this.#lexicon.agreements.do[number],
					}
				: {}
		return this.#fill(template ?? '', { ...agreementSlots, ...values })
	}

	#selectFrame(
		id: string,
		ordinal: number,
		number: AgreementNumber = 'singular',
	): string | undefined {
		if (!isFrameName(id) || !Object.hasOwn(this.#variants, id)) return undefined
		const pool = this.#variants[id]
		if (pool === undefined || pool.length === 0) return undefined
		if (number === 'plural' && AGREEMENT_FRAMES.includes(id)) {
			const agrees = pool.filter(
				(template) =>
					template.includes('{{be}}') ||
					template.includes('{{do}}') ||
					!/\b(?:is|equals|stands\s+at|resolves\s+to)\b/i.test(template),
			)
			if (agrees.length === 0) return undefined
			const index = isFiniteNumber(ordinal) ? Math.abs(Math.trunc(ordinal)) : 0
			return agrees[index % agrees.length]
		}
		return selectFrames(this.#variants, ordinal)[id]
	}

	#resolveExplicitCountFrame(key: CountKey, count: number): string | undefined {
		const categories = this.#explicitCounts.get(key)
		if (categories === undefined) return undefined
		const selected = attempt(() => this.#plural.select(count))
		const category = isSuccess(selected) ? selected.value : 'other'
		const table = this.#lexicon.counts[key]
		if (categories.has(category)) return table[category]
		return categories.has('other') ? table.other : undefined
	}

	#writeCountFrame(
		key: CountKey,
		count: number,
		values: Readonly<Record<string, unknown>>,
		ordinal = 0,
		number: AgreementNumber = 'singular',
	): string {
		const variantTemplate = this.#selectFrame(key, ordinal, number)
		const explicitVariantTemplate = this.#explicitVariants.has(key) ? variantTemplate : undefined
		const explicitCountTemplate = this.#resolveExplicitCountFrame(key, count)
		const explicitFrameTemplate = this.#explicitFrames.has(key)
			? findWord(this.#lexicon.frames, key)
			: undefined
		const registerCountTable = this.#lexicon.counts[key]
		const useRegisterCount =
			this.#register !== 'standard' &&
			!this.#explicitFrames.has(key) &&
			Object.keys(registerCountTable).length > 0
		const selectedRegisterCount = useRegisterCount
			? attempt(() => this.#plural.select(count))
			: undefined
		const registerCountTemplate =
			selectedRegisterCount === undefined
				? undefined
				: (registerCountTable[
						isSuccess(selectedRegisterCount) ? selectedRegisterCount.value : 'other'
					] ??
					registerCountTable.other ??
					this.#lexicon.frames[key])
		const template =
			findWord(this.#glossary.templates, key) ??
			explicitVariantTemplate ??
			explicitCountTemplate ??
			explicitFrameTemplate ??
			registerCountTemplate ??
			variantTemplate ??
			findWord(this.#lexicon.frames, key)
		const agreementSlots = AGREEMENT_FRAMES.includes(key)
			? {
					be: this.#lexicon.agreements.be[number],
					do: this.#lexicon.agreements.do[number],
				}
			: {}
		return this.#fill(template ?? '', { ...agreementSlots, ...values })
	}

	#frameTemplates(id: FrameName): readonly string[] {
		const template = findWord(this.#glossary.templates, id)
		if (template !== undefined) return [template]
		const pool = this.#variants[id]
		return pool !== undefined && pool.length > 0 ? pool : [this.#lexicon.frames[id]]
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
			case 'breaches':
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
			case 'neighbors':
			case 'unreadables':
			case 'causes':
			case 'eligibilities':
			case 'effects':
			case 'statuses':
			case 'dispositions':
			case 'lifecycles':
			case 'origins':
			case 'checkpoints':
			case 'values':
			case 'joins':
			case 'prose':
			case 'frames':
				return this.#lexicon[table]
			case 'singular':
				return {
					be: this.#lexicon.agreements.be.singular,
					do: this.#lexicon.agreements.do.singular,
				}
			case 'plural':
				return {
					be: this.#lexicon.agreements.be.plural,
					do: this.#lexicon.agreements.do.plural,
				}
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
		return Object.entries(result.solutions).map(([target, value], index) => {
			const equation = equations.findLast((entry) => entry.target === target)
			return buildAccountLine({
				role: 'verdict',
				decisive: true,
				text: this.#line(
					'result.solution',
					{
						label: this.label(target),
						value: this.value(target, value),
					},
					index,
					resolveAgreementNumber(target, this.#glossary),
				),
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
		const facts = derived.map((fact, index) =>
			buildAccountLine({
				role: proved ? 'verdict' : 'step',
				decisive: true,
				...this.#writeDerived(fact, keyed, index),
				source: { fact: fact.id },
				lines: proved
					? proof.map((step, stepIndex) => this.#proofLine(step, keyed, authored, stepIndex))
					: [],
			}),
		)
		if (proved) return facts
		const count = this.#plain.format(derived.length)
		const cited = renderCitedReasons(facts, this.#lexicon, (more) => this.#writeMore(more))
		const verdict = buildAccountLine({
			role: 'verdict',
			decisive: true,
			text: this.#writeCountFrame('result.derived', derived.length, { count }, 0),
			...(facts.length === 0
				? {}
				: {
						summary: this.#writeCountFrame(
							'result.facts',
							derived.length,
							{ count, facts: cited.text },
							0,
						),
					}),
			gaps: cited.gaps,
		})
		return [verdict, ...facts]
	}

	// A step of a proof: the fact it derived, and the deduction it derived it through.
	#proofLine(
		{ fact, deduction }: DeductiveStep,
		keyed: boolean,
		definition: DeductiveDefinition | undefined,
		ordinal = 0,
	): AccountLine {
		const derived = this.#writeDerived(fact, keyed, ordinal)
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
			text: this.#line('proof.step', { fact: derived.text, name: named.text }, ordinal),
			source: { deduction, fact: fact.id },
			gaps: [...derived.gaps, ...named.gaps],
		})
	}

	// A variable is read in a pattern alone, and every term of a fact is a constant.
	#writePattern(pattern: Fact, keyed: boolean): AccountText {
		return this.#writeStatement(pattern, keyed ? findSubjectKey(pattern, true) : undefined)
	}

	#writeDerived(fact: Fact, keyed: boolean, ordinal = 0): AccountText {
		const { text, gaps } = this.#writeStatement(
			fact,
			keyed ? findSubjectKey(fact, false) : undefined,
			ordinal,
		)
		const confidence = this.#writeConfidence(fact.confidence)
		return {
			text:
				confidence === undefined
					? text
					: this.#line('fact.confidence', { fact: text, confidence }, ordinal),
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
	#writeStatement(fact: Fact, key: string | undefined, ordinal = 0): AccountText {
		const gaps = collectFactGaps(fact, key, this.#glossary, this.#units)
		if (key !== undefined) {
			const actual = this.value(key, fact.terms[1])
			return {
				text: this.#line(
					'fact.equal',
					{ label: this.label(key), actual },
					ordinal,
					resolveAgreementNumber(key, this.#glossary),
				),
				gaps,
			}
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

	#writeRefused(refusal: ReasonRefusal, definition?: AccountDefinition): AccountText {
		const frame = this.#lexicon.frames['value.quoted']
		const parts = this.#collectAccountRefusedParts(refusal, definition).map((named) => ({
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

	#collectAccountRefusedParts(
		refusal: ReasonRefusal,
		definition?: AccountDefinition,
	): readonly RefusedPart[] {
		if (definition === undefined) return collectRefusedParts(refusal)
		if (isDefinition(definition)) return collectRefusedParts(refusal, definition)
		const [id, ...path] = refusal.path ?? []
		if (id === undefined) return collectRefusedParts(refusal)
		const rest = { ...refusal, path }
		if (isFamilyQualification(definition)) {
			const pass = definition.passes.find((entry) => entry.id === id)
			return [
				{ part: 'pass', id, name: pass?.name ?? id },
				...collectRefusedParts(rest, isDefinition(pass) ? pass : undefined),
			]
		}
		if (isFamilyRating(definition)) {
			const line = definition.lines.find((entry) => entry.id === id)
			return [
				{ part: 'line', id, name: line?.name ?? id },
				...collectRefusedParts(rest, isDefinition(line?.rate) ? line.rate : undefined),
			]
		}
		if (isFamilyProgram(definition)) {
			const { qualification, rating, authority } = definition
			if (id === 'qualification') {
				return [
					{ part: 'definition', id: qualification.id, name: qualification.name },
					...this.#collectAccountRefusedParts(rest, qualification),
				]
			}
			if (id === 'rating' && rating !== undefined) {
				return [
					{ part: 'definition', id: rating.id, name: rating.name },
					...this.#collectAccountRefusedParts(rest, rating),
				]
			}
			if (id === 'authority' && authority !== undefined) {
				return [
					{ part: 'definition', id: authority.id, name: authority.name },
					...collectRefusedParts(rest, isDefinition(authority) ? authority : undefined),
				]
			}
		}
		return collectRefusedParts(refusal)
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
			text: this.#line(
				'fact.unread',
				{ label: this.label(field), missing },
				0,
				resolveAgreementNumber(field, this.#glossary),
			),
			gaps: this.#collectLabelGaps(field),
		}
	}

	// States what a fault needed of its field, and what it got where the fault holds that. A run holds
	// one fault for a field, so a reader that needed another kind states no expectation.
	#writeFault(fault: AuditFault, kind?: FaultKind): AccountText {
		const { path } = fault
		const number = resolveAgreementNumber(path, this.#glossary)
		const plain = this.#writeUnread(path, fault.reason)
		const { gaps } = plain
		const label = this.label(path)
		if (kind !== undefined && 'expected' in fault && fault.expected !== kind) return plain
		if (fault.reason === 'missing' || fault.reason === 'type') {
			const expected = findWord(this.#lexicon.expected, fault.expected)
			if (expected === undefined) return plain
			if (fault.reason === 'missing' || !matchesReceivedValue(fault.received)) {
				return { text: this.#writeAbsent(label, expected, number), gaps }
			}
			const received = this.#writeReceived(path, fault.received)
			return {
				text: this.#line('fault.type', { label, expected, received }, 0, number),
				gaps:
					findReceivedNumber(fault.received) === undefined
						? gaps
						: collectFieldGaps(path, false, this.#glossary, this.#units),
			}
		}
		return fault.reason === 'constraint' ? (this.#writeBound(fault) ?? plain) : plain
	}

	// A value that is absent, and a number that is not finite, print as no value everywhere.
	#writeAbsent(label: string, expected: string, number: AgreementNumber = 'singular'): string {
		const missing = this.#lexicon.faults.missing
		return this.#line('fault.missing', { label, missing, expected }, 0, number)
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
		const agreement = resolveAgreementNumber(path, this.#glossary)
		const label = this.label(path)
		const sized =
			(constraint === 'min' || constraint === 'max') &&
			(expected === 'string' || expected === 'date' || expected === 'array')
		const template = findWord(sized ? this.#lexicon.lengths : this.#lexicon.constraints, constraint)
		if (template === undefined) return undefined
		const bound =
			sized && isNumber(limit) ? this.#writeNumber(undefined, limit) : this.value(path, limit)
		const words = { label, constraint: this.#fill(template, { limit: bound }) }
		if (sized) {
			return {
				text: this.#line('fault.length', words, 0, agreement),
				gaps: this.#collectLabelGaps(path),
			}
		}
		const numeric = isNumber(limit) || isFiniteNumber(number)
		const gaps = numeric
			? collectFieldGaps(path, true, this.#glossary, this.#units)
			: this.#collectLabelGaps(path)
		if (!matchesReceivedValue(received)) {
			return { text: this.#writeAbsent(label, words.constraint, agreement), gaps }
		}
		const whole = number === undefined ? undefined : Math.round(number)
		const near = isNumber(limit) ? limit : whole
		return {
			text: this.#line(
				'fault.constraint',
				{
					...words,
					received: this.#writeReceived(path, received, near),
				},
				0,
				agreement,
			),
			gaps,
		}
	}

	#writeRefusal({ text, reason, word, unreadable, field }: NumberRefusal): string {
		const refused = text.trim() === '' ? this.#writeQuoted(text) : text
		const neighbor =
			word === undefined
				? undefined
				: word.startsWith('"') && word.endsWith('"') && word.length >= 2
					? word
					: this.#writeQuoted(word)
		const refusal =
			reason === 'unreadable' && unreadable !== undefined
				? this.line('refusal.unreadable', {
						text: refused,
						cause: this.#lexicon.unreadables[unreadable],
					})
				: (reason === 'before' || reason === 'after') && neighbor !== undefined
					? this.#fill(this.#lexicon.neighbors[reason], { text: refused, word: neighbor })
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
		const required = goal === undefined ? new Set<CheckResult>() : this.#readRequired(goal, context)
		const answered = result.success || (result.conclusion === 'unread' && reasons.length > 0)
		if (goal !== undefined && answered) {
			seen.add(goal.id)
			const named = this.#writeName('definition', definition)
			const word =
				this.#register !== 'standard' && findWord(this.#glossary.senses, goal.id) === 'breach'
					? this.#lexicon.breaches[goal.state]
					: this.#lexicon.verdicts[goal.state]
			return buildAccountLine({
				role: 'verdict',
				state: goal.state,
				decisive: true,
				...this.#writeOutcome(named, word, reasons, context, 0, required),
				source: { rule: goal.id },
				lines: this.#reasonLines(reasons, context, seen, 0, required),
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
			text: this.#writeCountFrame('result.count', met.length, count, 0),
			...(met.length === 0
				? {}
				: { summary: this.#writeCountFrame('result.applied', met.length, { ...count, rules }, 0) }),
			gaps: [...named.gaps, ...shown.flatMap((rule) => rule.gaps)],
		})
	}

	#countLine(definition: Definition, result: LogicalResult): AccountLine {
		const named = this.#writeName('definition', definition)
		const metCount = result.rules.filter((rule) => rule.state === 'met').length
		return buildAccountLine({
			role: 'step',
			text: this.#writeCountFrame('result.count', metCount, this.#readCount(named, result), 0),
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
			.map((rule, index) => {
				const decides = decisive && !seen.has(rule.id)
				return { ...this.#ruleLine(rule, context, seen, undefined, index), decisive: decides }
			})
	}

	// Nests a rule's reasons once per account, so a cycle of rules ends, a chain of them stays
	// linear, and no fact prints twice.
	#ruleLine(
		rule: RuleResult,
		context: AccountContext,
		seen: Set<string>,
		reason?: RuleReason,
		ordinal = 0,
	): AccountLine {
		const reasons = this.#readReasons(rule, context)
		const required = this.#readRequired(rule, context)
		const nested = seen.has(rule.id) ? [] : reasons
		seen.add(rule.id)
		const word = this.#ruleVerdict(rule.id, rule.state)
		return buildAccountLine({
			role: 'reason',
			state: rule.state,
			decisive: true,
			...this.#writeOutcome(
				this.#writeRuleName(rule, context),
				word,
				reasons,
				context,
				ordinal,
				required,
			),
			source: { rule: rule.id, ...reason },
			lines: this.#reasonLines(nested, context, seen, ordinal, required),
		})
	}

	#ruleVerdict(ruleId: string, state: CheckState): string {
		return findWord(this.#glossary.senses, ruleId) === 'breach'
			? this.#lexicon.breaches[state]
			: this.#lexicon.rules[state]
	}

	#readReasons(rule: RuleResult, context: AccountContext): readonly RuleReason[] {
		const authored = context.rules.get(rule.id)
		if (authored === undefined) return []
		return this.#minimal ? collectMinimalReasons(authored, rule) : collectReasons(authored, rule)
	}

	#readRequired(rule: RuleResult, context: AccountContext): ReadonlySet<CheckResult> {
		const authored = context.rules.get(rule.id)
		return authored === undefined ? new Set() : this.#collectRequiredFacts(authored, rule)
	}

	#collectRequiredFacts(rule: Rule, result: RuleResult): ReadonlySet<CheckResult> {
		const read = attempt(() => {
			const atoms = rule.premises.flatMap((premise) => extractAtoms(premise))
			if (
				!matchesChecks(
					atoms.map((atom) => atom.check),
					result.checks,
				)
			)
				return []
			const premises = this.#minimal
				? rule.premises.reduce<ExpressionResult[]>((acc, premise) => {
						acc.push(settleMinimalExpression(premise, result.checks, acc.at(-1)?.end ?? 0))
						return acc
					}, [])
				: settleOperands(rule.premises, result.checks)
			const states = premises.map((premise) => premise.state)
			const agreed =
				states.length === result.premises.length &&
				states.every((state, index) => state === result.premises[index]) &&
				combineStates('and', states) === result.state
			if (!agreed) return []
			const deciding = new Set(
				this.#minimal ? findMinimalOperands('and', premises) : findDecidingOperands('and', states),
			)
			return rule.premises.flatMap((premise, index) => {
				const offset = index === 0 ? 0 : (premises[index - 1]?.end ?? 0)
				return deciding.has(index)
					? this.#collectExpressionRequired(premise, result.checks, offset, true)
					: []
			})
		})
		return new Set(isSuccess(read) ? read.value : [])
	}

	#collectExpressionRequired(
		expression: Expression,
		checks: readonly CheckResult[],
		start: number,
		positive: boolean,
	): readonly CheckResult[] {
		if (expression.form === 'atom') {
			const result = checks[start]
			return positive && result !== undefined && result.state === 'unmet' ? [result] : []
		}
		const operands = this.#minimal
			? expression.operands.reduce<ExpressionResult[]>((acc, operand) => {
					acc.push(settleMinimalExpression(operand, checks, acc.at(-1)?.end ?? start))
					return acc
				}, [])
			: settleOperands(expression.operands, checks, start)
		const deciding = new Set(
			this.#minimal
				? findMinimalOperands(expression.operator, operands)
				: findDecidingOperands(
						expression.operator,
						operands.map((operand) => operand.state),
					),
		)
		return expression.operands.flatMap((operand, index) => {
			if (!deciding.has(index)) return []
			const offset = index === 0 ? start : (operands[index - 1]?.end ?? start)
			const childPositive =
				expression.operator === 'not'
					? !positive
					: expression.operator === 'xor'
						? false
						: expression.operator === 'implies' && index === 0
							? !positive
							: positive
			return this.#collectExpressionRequired(operand, checks, offset, childPositive)
		})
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
		ordinal = 0,
		required: ReadonlySet<CheckResult> = new Set(),
	): AccountText & { readonly summary: string } {
		const name = named.text
		const text = this.#line('rule.settled', { name, verdict }, ordinal)
		if (reasons.length === 0) return { text, summary: text, gaps: named.gaps }
		const citedLexicon = this.#explicitReasonsLimit
			? this.#lexicon
			: {
					joins: this.#lexicon.joins,
					limits: { list: this.#lexicon.limits.list, reasons: Infinity },
				}
		const cited = renderCitedReasons(
			reasons.flatMap((reason, index) =>
				this.#writeReason(reason, context, ordinal + index, required.has(reason.result)),
			),
			citedLexicon,
			(count) => this.#writeMore(count),
		)
		return {
			text,
			summary: this.#line('rule.because', { name, verdict, reasons: cited.text }, ordinal),
			gaps: [...named.gaps, ...cited.gaps],
		}
	}

	#writeReason(
		reason: RuleReason,
		context: AccountContext,
		ordinal = 0,
		positive = false,
	): readonly AccountText[] {
		const concluding = this.#findConcluding(reason, context)
		return concluding.length === 0
			? [this.#writeFact(reason, context.faults, ordinal, positive)]
			: concluding.map((rule, index) => this.#writeRule(rule, context, ordinal + index))
	}

	// Writes a rule's outcome with its own facts in parentheses, one level deep.
	#writeRule(rule: RuleResult, context: AccountContext, ordinal = 0): AccountText {
		const named = this.#writeRuleName(rule, context)
		const verdict = this.#ruleVerdict(rule.id, rule.state)
		const required = this.#readRequired(rule, context)
		const facts = this.#readReasons(rule, context).flatMap((reason, index) => {
			const concluding = this.#findConcluding(reason, context)
			return concluding.length === 0
				? [this.#writeFact(reason, context.faults, ordinal + index, required.has(reason.result))]
				: concluding.map((entry, subIndex) =>
						this.#writeSettled(entry, context, ordinal + index + subIndex),
					)
		})
		if (facts.length === 0) return this.#writeSettled(rule, context, ordinal)
		const citedLexicon = this.#explicitReasonsLimit
			? this.#lexicon
			: {
					joins: this.#lexicon.joins,
					limits: { list: this.#lexicon.limits.list, reasons: Infinity },
				}
		const cited = renderCitedReasons(facts, citedLexicon, (count) => this.#writeMore(count))
		return {
			text: this.#line('reason.rule', { name: named.text, verdict, reasons: cited.text }, ordinal),
			gaps: [...named.gaps, ...cited.gaps],
		}
	}

	#writeSettled(rule: RuleResult, context: AccountContext, ordinal = 0): AccountText {
		const named = this.#writeRuleName(rule, context)
		return {
			text: this.#line(
				'rule.settled',
				{
					name: named.text,
					verdict: this.#ruleVerdict(rule.id, rule.state),
				},
				ordinal,
			),
			gaps: named.gaps,
		}
	}

	// A chain of rules too long for the stack keeps the lines it could nest.
	#reasonLines(
		reasons: readonly RuleReason[],
		context: AccountContext,
		seen: Set<string>,
		baseOrdinal = 0,
		required: ReadonlySet<CheckResult> = new Set(),
	): readonly AccountLine[] {
		const lines = attempt(() =>
			reasons.flatMap((reason, index) => {
				const concluding = this.#findConcluding(reason, context)
				return concluding.length === 0
					? [
							this.#factLine(
								reason,
								context.faults,
								{},
								baseOrdinal + index,
								required.has(reason.result),
							),
						]
					: concluding.map((rule, subIndex) =>
							this.#ruleLine(rule, context, seen, reason, baseOrdinal + index + subIndex),
						)
			}),
		)
		return isSuccess(lines) ? lines.value : []
	}

	#factLine(
		reason: RuleReason,
		faults: readonly AuditFault[],
		source: AccountSource = {},
		ordinal = 0,
		positive = false,
	): AccountLine {
		const fault = this.#findFault(reason, faults)
		return buildAccountLine({
			role: 'reason',
			state: reason.result.state,
			decisive: true,
			...this.#writeFact(reason, faults, ordinal, positive),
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
	#writeFact(
		reason: RuleReason,
		faults: readonly AuditFault[],
		ordinal = 0,
		positive = false,
	): AccountText {
		const { check, result } = reason
		const { field, operator } = check
		if (result.state === 'unread') {
			const fault = this.#findFault(reason, faults)
			if (fault !== undefined) return this.#writeFault(fault, readExpectedKind(check))
			if (result.actual === undefined) return this.#writeUnread(field)
		}
		const actual = this.value(field, result.actual)
		const agreement = resolveAgreementNumber(field, this.#glossary)
		// A value that was read and fits no comparison prints alone, because nothing settled it.
		if (result.state === 'unread') {
			const text = this.#line(
				'fact.equal',
				{ label: this.label(field), actual },
				ordinal,
				agreement,
			)
			return { text, gaps: this.#collectCheckGaps(check) }
		}
		const holds = result.state === 'met'
		if (positive && isBoolean(result.actual) && !holds) {
			const text = this.#line(
				'fact.required',
				{
					label: this.label(field),
					actual,
					expected: this.value(field, operator === 'equals' ? check.value : !result.actual),
				},
				ordinal,
				agreement,
			)
			return { text, gaps: this.#collectCheckGaps(check) }
		}
		// A boolean's value says both what it is and what it is not.
		const said = isBoolean(result.actual) || holds === (operator === 'equals')
		if ((operator === 'equals' || operator === 'not') && said) {
			const text = this.#line(
				'fact.equal',
				{ label: this.label(field), actual },
				ordinal,
				agreement,
			)
			return { text, gaps: this.#collectCheckGaps(check) }
		}
		return this.#writeCheck(check, holds, 'fact', { actual }, ordinal, result)
	}

	// Writes a check in its holding or failing words, as a fact or as a condition.
	#writeCheck(
		check: Check,
		holds: boolean,
		frame: 'fact' | 'condition',
		slots: Readonly<Record<string, string>>,
		ordinal = 0,
		result?: CheckResult,
	): AccountText {
		const { field, operator, value: expected } = check
		const gaps = this.#collectCheckGaps(check)
		const agreement = resolveAgreementNumber(field, this.#glossary)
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
			return {
				text: this.#writeCountFrame(
					'fact.listed',
					expected.length,
					{ ...values, count },
					ordinal,
					agreement,
				),
				gaps,
			}
		}
		const baseText = this.#line(
			`${frame}.compared`,
			{ ...values, expected: this.#writeExpected(check) },
			ordinal,
			agreement,
		)
		const allowMargin =
			frame === 'fact' &&
			result !== undefined &&
			(this.#register !== 'standard' ||
				this.#explicitFrames.has('fact.margin') ||
				this.#explicitVariants.has('fact.margin') ||
				findWord(this.#glossary.templates, 'fact.margin') !== undefined)
		if (!allowMargin || result === undefined) return { text: baseText, gaps }
		const margin = computeCheckMargin(check, result)
		if (margin === undefined) return { text: baseText, gaps }
		const fieldKey = formatField(field)
		const unit = findWord(this.#glossary.units, fieldKey)
		const hasCustomFormatter = unit !== undefined && this.#formatters.has(unit)
		const resolvedOpts =
			unit === undefined || hasCustomFormatter
				? undefined
				: this.#formats.get(unit)?.resolvedOptions()
		const isPercentFormat =
			resolvedOpts?.style === 'percent' ||
			resolvedOpts?.unit === 'percent' ||
			String(slots.actual ?? '').includes('%')
		if (isPercentFormat) return { text: baseText, gaps }
		const marginText = this.value(field, margin)
		const zeroText = this.value(field, 0)
		const scannedMargin = /\d/.test(marginText) ? this.#scanReadbackNumbers(marginText) : []
		if (
			marginText === '' ||
			marginText.includes('%') ||
			marginText === zeroText ||
			marginText.trim() === '0' ||
			(scannedMargin.length === 1 && scannedMargin[0]?.value === 0)
		) {
			return { text: baseText, gaps }
		}
		return {
			text: this.#line('fact.margin', { fact: baseText, margin: marginText }, ordinal, agreement),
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
		const groups = result.groups.map((group, groupIndex) =>
			this.#groupLine(group, context, groupIndex),
		)
		if (!context.stated) return [this.#causeLine(definition, result, context), ...groups]
		const named = this.#writeName('definition', definition)
		const value = this.#writeNumber(unit, result.value)
		const gaps = collectUnitGaps(unit, this.#units)
		const verdict = buildAccountLine({
			role: 'verdict',
			decisive: true,
			text: this.#line('result.value', { name: named.text, value }, 0),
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

	#groupLine(group: GroupResult, context: WorksheetContext, ordinal = 0): AccountLine {
		const authored = context.groups.get(group.id)
		const named = this.#writeName('group', authored ?? { id: group.id, name: group.id })
		const stated = context.stated && group.applied
		const unit = authored?.aggregation === 'product' ? undefined : context.unit
		const source = { group: group.id }
		const factors = group.factors.map((factor, factorIndex) =>
			this.#factorLine(
				group,
				factor,
				{ ...context, stated: context.stated && (group.applied || !factor.applied), unit },
				context.stated,
				ordinal + factorIndex,
			),
		)
		return buildAccountLine({
			role: 'step',
			decisive: stated,
			...this.#writeStep('worksheet.group', named, group, stated, context.unit, ordinal),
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
		ordinal = 0,
	): AccountText {
		const name = named.text
		if (!step.applied) {
			return { text: this.#line('worksheet.unapplied', { name }, ordinal), gaps: named.gaps }
		}
		if (!stated || !isFiniteNumber(step.value)) {
			return { text: this.#line('worksheet.applied', { name }, ordinal), gaps: named.gaps }
		}
		return {
			text: this.#line(frame, { name, value: this.#writeNumber(unit, step.value) }, ordinal),
			gaps: [...named.gaps, ...collectUnitGaps(unit, this.#units)],
		}
	}

	#factorLine(
		group: GroupResult,
		factor: FactorResult,
		context: WorksheetContext,
		nested: boolean,
		ordinal = 0,
	): AccountLine {
		const authored = this.#findFactor(group, factor, context)
		const named = this.#writeName('factor', authored ?? { id: factor.id, name: factor.id })
		const source = { group: group.id, factor: factor.id }
		const lines =
			!nested || authored === undefined || (factor.applied && !context.stated)
				? []
				: this.#evidenceLines(authored, factor, context, source, ordinal)
		const step = this.#writeStep(
			'worksheet.factor',
			named,
			factor,
			context.stated,
			context.unit,
			ordinal,
		)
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
		const text = gated || refused ? step.text : this.#line('worksheet.empty', { name }, ordinal)
		const summary = gated
			? this.#line('worksheet.blocked', { name, reasons: cited.text }, ordinal)
			: this.#line('reason.step', { outcome: text, reasons: cited.text }, ordinal)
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
		ordinal = 0,
	): readonly AccountLine[] {
		if (this.#matchesGated(result)) {
			const read = result.checks ?? []
			if (!matchesChecks(factor.checks ?? [], read)) return []
			const reasons = read.map((entry) => ({ check: entry.check, result: entry }))
			const states = reasons.map((reason) => reason.result.state)
			return findDecidingOperands('and', states).flatMap((index, offset) => {
				const reason = reasons[index]
				return reason === undefined
					? []
					: [this.#factLine(reason, context.faults, source, ordinal + offset)]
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
							...this.#writeRead('source.missed', origin.field, result.actual, ordinal),
							source,
						}),
					]
				: []
		}
		return this.#writeSource(factor, context.unit, result, ordinal).map((entry) =>
			buildAccountLine({ role: 'reason', decisive: true, ...entry, source }),
		)
	}

	// States where a factor's number comes from, and, of one that applied, the number before its
	// changes.
	#writeSource(
		factor: Factor,
		unit: string | undefined,
		result?: FactorResult,
		ordinal = 0,
	): readonly AccountText[] {
		const { source } = factor
		const raw = result?.raw
		if (source.origin === 'static') {
			if (!isFiniteNumber(source.value)) return []
			const kept = matchesChangedFactor(factor) ? undefined : unit
			const value = this.#writeNumber(kept, source.value)
			const gaps = collectUnitGaps(kept, this.#units)
			return [{ text: this.#line('source.static', { value }, ordinal), gaps }]
		}
		const label = this.label(source.field)
		const gaps = this.#collectLabelGaps(source.field)
		if (source.origin === 'field') {
			if (raw === undefined) return [{ text: this.#line('source.field', { label }, ordinal), gaps }]
			return [
				{
					text: this.#line(
						'fact.equal',
						{ label, actual: this.value(source.field, raw) },
						ordinal,
						resolveAgreementNumber(source.field, this.#glossary),
					),
					gaps: collectFieldGaps(source.field, true, this.#glossary, this.#units),
				},
			]
		}
		const frame: FrameName =
			result?.fallback === true ? 'source.fallback' : `source.${source.origin}`
		const chosen = this.#writeRead(frame, source.field, result?.actual, ordinal)
		const authored = (factor.transforms ?? []).length > 0
		const kept = raw === result?.value && !authored
		if (result?.applied !== true || kept || !isFiniteNumber(raw)) return [chosen]
		const value = this.#writeNumber(undefined, raw)
		return [chosen, { text: this.#line('worksheet.raw', { value }, ordinal), gaps: [] }]
	}

	// States where a lookup or a range looked, with the value it read where its result holds one.
	#writeRead(frame: FrameName, field: FieldPath, actual: unknown, ordinal = 0): AccountText {
		const label = this.label(field)
		const text = this.#line(frame, { label }, ordinal)
		if (actual === undefined) return { text, gaps: this.#collectLabelGaps(field) }
		const fact = this.#line(
			'fact.equal',
			{ label, actual: this.value(field, actual) },
			ordinal,
			resolveAgreementNumber(field, this.#glossary),
		)
		return {
			text: this.#line('source.read', { source: text, fact }, ordinal),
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
			const condition = this.#writePremises(rule.premises, concluders, definition.shape)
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
			.map((factor) => this.#factorGuide(factor, group, unit, definition.shape))
		return this.#partLine(this.#writeName('group', group), source, group.description, [
			this.#aggregationLine(group),
			...this.#guideLines(settings),
			...factors,
		])
	}

	#factorGuide(
		factor: Factor,
		group: FactorGroup,
		unit: string | undefined,
		shape?: ContractShape,
	): AccountLine {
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
		const gate = this.#writePremises(checks, new Map(), shape)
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
		shape?: ContractShape,
	): AccountText | undefined {
		if (premises.length === 0) return undefined
		const every: Expression = { form: 'compound', operator: 'and', operands: premises }
		const written = attempt(() => this.#writeCondition(every, false, concluders, shape, false))
		return isSuccess(written) ? written.value : undefined
	}

	// Writes an expression as a condition, parenthesized where it stands inside another.
	#writeCondition(
		expression: Expression,
		inner: boolean,
		concluders: ReadonlyMap<string, readonly Rule[]>,
		shape?: ContractShape,
		pushed = false,
	): AccountText {
		const sole = findSoleExpression(expression)
		if (sole.form === 'atom') return this.#writeAtom(sole.check, true, inner, concluders)
		const { operator, operands } = sole
		if (operator === 'not') return this.#writeNegation(operands, inner, concluders, shape, pushed)
		if (operator === 'implies') {
			return this.#writeImplication(operands, true, inner, concluders, shape, pushed)
		}
		const parts = operands.map((operand) =>
			this.#writeCondition(operand, true, concluders, shape, pushed),
		)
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
		shape?: ContractShape,
		pushed = false,
	): AccountText {
		const [first, second] = operands
		if (first === undefined || second === undefined || operands.length !== 2) {
			return { text: this.#lexicon.missing, gaps: [] }
		}
		const parts = holds
			? [
					this.#writeNegation([first], true, concluders, shape, false),
					this.#writeCondition(second, true, concluders, shape, pushed),
				]
			: [
					this.#writeCondition(first, true, concluders, shape, pushed),
					this.#writeNegation([second], true, concluders, shape, false),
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
		shape?: ContractShape,
		pushed = false,
	): AccountText {
		const [operand] = operands
		if (operand === undefined || operands.length !== 1) {
			return { text: this.#lexicon.missing, gaps: [] }
		}
		const sole = findSoleExpression(operand)
		if (sole.form === 'atom') {
			if (pushed && this.#register !== 'standard') {
				const written = this.#writeAtom(sole.check, true, false, concluders)
				return {
					text: this.line('condition.not', { condition: written.text }),
					gaps: written.gaps,
				}
			}
			return this.#writeAtom(sole.check, false, inner, concluders)
		}
		if (this.#register !== 'standard' && !pushed && sole.operator !== 'xor') {
			const normalized = normalizeNegation(
				{ form: 'compound', operator: 'not', operands: [sole] },
				shape,
			)
			return this.#writeCondition(normalized, inner, concluders, shape, true)
		}
		const [twice, ...rest] = sole.operands
		if (sole.operator === 'not' && twice !== undefined && rest.length === 0) {
			return this.#writeCondition(twice, inner, concluders, shape, pushed)
		}
		if (sole.operator === 'implies') {
			return this.#writeImplication(sole.operands, false, inner, concluders, shape, pushed)
		}
		const written = this.#writeCondition(sole, false, concluders, shape, pushed)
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
					text: this.#line(
						'condition.equal',
						slots,
						0,
						resolveAgreementNumber(field, this.#glossary),
					),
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

	#usesCommaDecimal(): boolean {
		return this.#commaDecimal
	}

	#scanReadbackNumbers(text: string): readonly ReadNumber[] {
		const commaDecimal = this.#usesCommaDecimal()
		const scanned = this.#numberReader
			.read(text)
			.map((entry) => this.#recoverReadNumber(entry, commaDecimal))
		const groupedEntries: ReadNumber[] = !commaDecimal
			? []
			: [...text.matchAll(Narrator.#GROUPED_COMMA_RE)].flatMap<ReadNumber>((found) => {
					const raw = found[0].trim()
					const parsed = parseLiteralNumber(raw, true)
					if (parsed === undefined) return []
					const offset = found[0].indexOf(raw)
					const start = found.index + Math.max(offset, 0)
					return [
						{
							raw,
							start,
							end: start + raw.length,
							value: parsed.value,
							sentence: 0,
							segment: 0,
							...(parsed.percent ? { percent: true } : {}),
						},
					]
				})
		const unmerged =
			groupedEntries.length === 0
				? scanned
				: scanned.filter(
						(entry) =>
							!groupedEntries.some(
								(grouped) => grouped.start <= entry.start && grouped.end >= entry.end,
							),
					)
		const merged =
			groupedEntries.length === 0
				? scanned
				: [...unmerged, ...groupedEntries].toSorted((left, right) => left.start - right.start)
		const negCurrencyPrefix = Narrator.#NEG_CURRENCY_PREFIX_RE
		return merged.map((entry) => {
			if (entry.value === undefined || !isFiniteNumber(entry.value) || entry.value <= 0) {
				return entry
			}
			const matched = negCurrencyPrefix.exec(text.slice(0, entry.start))
			if (matched?.[1] === undefined) return entry
			const newStart = entry.start - matched[1].length
			return {
				...entry,
				raw: text.slice(newStart, entry.end),
				start: newStart,
				value: -entry.value,
				money: true,
			}
		})
	}

	#recoverReadNumber(entry: ReadNumber, commaDecimal: boolean): ReadNumber {
		const reparseLocalized = commaDecimal && entry.raw.includes(',')
		if (!reparseLocalized && entry.value !== undefined && isFiniteNumber(entry.value)) return entry
		const leading = /^\(+/.exec(entry.raw)?.[0].length ?? 0
		const trailing = /\)+$/.exec(entry.raw)?.[0].length ?? 0
		const trimmed = entry.raw.slice(leading, entry.raw.length - trailing)
		const start = entry.start + leading
		const end = Math.max(start, entry.end - trailing)
		const parsed = parseLiteralNumber(trimmed, commaDecimal)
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

	#collectReadbackFields(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		subject: Subject | undefined,
		singleLine: boolean,
		detail: AccountDetail = 'reasons',
	): readonly ReadbackField[] {
		const full = detail === 'full'
		const demote = detail === 'line'
		const authoredMessages = this.#collectAuthoredFindingIds(result)
		const lineObservations = this.#walkDecisiveLines(
			definition,
			result,
			account.lines,
			authoredMessages,
			singleLine,
			undefined,
			full,
		)
		const familySlotObservations = this.#collectFamilySlotObservations(result)
		const symbolicObservations = this.#collectSymbolicSolutionObservations(definition, result)
		const deductiveObservations = this.#collectDeductiveKeyObservations(definition, result)
		const decisiveObservations = [
			...(demote
				? lineObservations.map((entry) => ({
						...entry,
						required: { value: false, label: false },
					}))
				: lineObservations),
			...(demote
				? symbolicObservations.map((entry) => ({
						...entry,
						required: { value: false, label: false },
					}))
				: symbolicObservations),
			...(demote
				? deductiveObservations.map((entry) => ({
						...entry,
						required: { value: false, label: false },
					}))
				: deductiveObservations),
			...(demote
				? familySlotObservations.map((entry) => ({
						...entry,
						required: { value: false, label: false },
					}))
				: familySlotObservations),
		]
		const supplementaryObservations = [
			...this.#collectNonDecisiveResultObservations(definition, result),
			...(subject === undefined ? [] : this.#collectSubjectObservations(subject, [], 0, new Set())),
		]
		const combined = [...decisiveObservations, ...supplementaryObservations]
		const orderedKeys = [...new Set(combined.map((entry) => formatField(entry.field)))]
		return orderedKeys.flatMap((key) => {
			const group = combined.filter((entry) => formatField(entry.field) === key)
			const first = group[0]
			if (first === undefined) return []
			const rawValues = group.flatMap<number | string | boolean>((entry) =>
				entry.expected === undefined ? [] : [entry.expected],
			)
			const values = rawValues.filter(
				(value, index) => rawValues.findIndex((other) => Object.is(other, value)) === index,
			)
			const expected = values[0]
			const texts = values.map((value) => this.value(first.field, value))
			const numbers = texts.flatMap((text) =>
				this.#scanReadbackNumbers(text).flatMap((scanned) =>
					scanned.value === undefined ? [] : [scanned.value],
				),
			)
			const required = {
				value: group.some((entry) => entry.required.value),
				label: group.some((entry) => entry.required.label),
			}
			return [
				{
					field: first.field,
					key,
					label: this.label(first.field),
					...(expected === undefined ? {} : { expected }),
					values,
					texts,
					numbers,
					required,
				},
			]
		})
	}

	#collectAuthoredFindingIds(result: ReasonResult | FamilyResult): ReadonlySet<string> {
		return new Set(
			collectFamilyFindings(result)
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
		full = false,
	): readonly ReadbackObservation[] {
		return lines
			.filter((line) => full || line.decisive)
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
						full,
					),
				]
			})
	}

	#readLineObservation(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		line: AccountLine,
		suppressedLabel: boolean,
	): readonly ReadbackObservation[] {
		const { rule, check, result: checkResult, fault, refusal, group, factor } = line.source
		if (rule === undefined && check !== undefined) {
			if (checkResult !== undefined && checkResult.state !== 'unread') {
				const scalar = isReadbackScalar(checkResult.actual) ? checkResult.actual : undefined
				return [
					{
						field: check.field,
						...(scalar === undefined ? {} : { expected: scalar }),
						required: { value: scalar !== undefined, label: !suppressedLabel },
					},
				]
			}
			return [{ field: check.field, required: { value: false, label: !suppressedLabel } }]
		}
		if (fault !== undefined && fault.path.length > 0) {
			return [{ field: fault.path, required: { value: false, label: true } }]
		}
		if (refusal?.field !== undefined) {
			const scalar = isReadbackScalar(refusal.actual) ? refusal.actual : undefined
			return [
				{
					field: refusal.field,
					...(scalar === undefined ? {} : { expected: scalar }),
					required: { value: scalar !== undefined, label: true },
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
			const scalar = isReadbackScalar(rawValue) ? rawValue : undefined
			return [
				{
					field: found.factor.source.field,
					...(scalar === undefined ? {} : { expected: scalar }),
					required: { value: scalar !== undefined, label: true },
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
	): readonly ReadbackObservation[] {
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
				? [{ field: target, expected: value, required: { value: true, label: true } }]
				: [],
		)
	}

	#collectDeductiveKeyObservations(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): readonly ReadbackObservation[] {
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
			const scalar = isReadbackScalar(fact.terms[1]) ? fact.terms[1] : undefined
			return [
				{
					field: key,
					...(scalar === undefined ? {} : { expected: scalar }),
					required: { value: scalar !== undefined, label: true },
				},
			]
		})
	}

	#collectFamilySlotObservations(
		result: ReasonResult | FamilyResult,
	): readonly ReadbackObservation[] {
		return collectFamilyFindings(result)
			.filter((finding) => finding.state === 'met' && finding.message !== undefined)
			.flatMap((finding) =>
				(finding.message ?? []).flatMap((part) => {
					if (!isObject(part) || !('field' in part)) return []
					const scalar = isReadbackScalar(part.actual) ? part.actual : undefined
					return scalar === undefined
						? []
						: [
								{
									field: part.field,
									expected: scalar,
									required: { value: true, label: false },
								},
							]
				}),
			)
	}

	#collectNonDecisiveResultObservations(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	): readonly ReadbackObservation[] {
		if ('reasoning' in result && result.reasoning === 'logical') {
			return result.rules.flatMap((rule) =>
				rule.checks.flatMap((entry) =>
					entry.state !== 'unread' && isReadbackScalar(entry.actual)
						? [
								{
									field: entry.check.field,
									expected: entry.actual,
									required: { value: false, label: false },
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
							entry.state !== 'unread' && isReadbackScalar(entry.actual)
								? [
										{
											field: entry.check.field,
											expected: entry.actual,
											required: { value: false, label: false },
										},
									]
								: [],
						)
						return [...sourceObservations, ...checkObservations]
					})
				}),
		)
		if ('reasoning' in result) return quantitativeObservations
		const findingObservations = collectFamilyFindings(result).flatMap((finding) =>
			finding.checks.flatMap((entry) =>
				entry.state !== 'unread' && isReadbackScalar(entry.actual)
					? [
							{
								field: entry.check.field,
								expected: entry.actual,
								required: { value: false, label: false },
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
							required: { value: false, label: false },
						},
					]
				: [],
		)
		return [...quantitativeObservations, ...findingObservations, ...derivationObservations]
	}

	#readFactorSourceObservation(
		authoredFactor: Factor | undefined,
		factorResult: FactorResult | FamilyWorksheetFactor,
	): readonly ReadbackObservation[] {
		if (authoredFactor === undefined || authoredFactor.source.origin === 'static') return []
		const rawValue =
			authoredFactor.source.origin === 'field' ? factorResult.raw : factorResult.actual
		return isReadbackScalar(rawValue)
			? [
					{
						field: authoredFactor.source.field,
						expected: rawValue,
						required: { value: false, label: false },
					},
				]
			: []
	}

	#collectSubjectObservations(
		record: unknown,
		prefix: readonly string[],
		depth: number,
		seen: Set<unknown>,
	): readonly ReadbackObservation[] {
		if (depth > READBACK_SUBJECT_DEPTH || !isRecord(record) || seen.has(record)) return []
		seen.add(record)
		return Object.entries(record).flatMap(([key, value]) => {
			const nextPath = [...prefix, key]
			const field: FieldPath = nextPath.length === 1 ? key : nextPath
			if (isReadbackScalar(value)) {
				return [{ field, expected: value, required: { value: false, label: false } }]
			}
			return isRecord(value)
				? this.#collectSubjectObservations(value, nextPath, depth + 1, seen)
				: []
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

	#collectGroundedNumbers(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		fields: readonly ReadbackField[],
		subject: Subject | undefined,
	): readonly number[] {
		const fromStructure = [
			...collectFiniteNumbers(definition),
			...collectFiniteNumbers(result),
			...(subject === undefined ? [] : collectFiniteNumbers(subject)),
		]
		const fromFields = fields.flatMap((field) => [
			...field.values.filter((value): value is number => isFiniteNumber(value)),
			...field.numbers,
		])
		const fromAccountText = this.#collectAccountRenderedNumbers(account.lines)
		const all = [...fromStructure, ...fromFields, ...fromAccountText]
		return all.filter((value, index) => all.indexOf(value) === index)
	}

	#collectAccountRenderedNumbers(lines: readonly AccountLine[]): readonly number[] {
		return lines.flatMap((line) => [
			...(Narrator.#NUMBER_OR_WORD_RE.test(line.text)
				? this.#scanReadbackNumbers(line.text).flatMap((entry) =>
						entry.value === undefined ? [] : [entry.value],
					)
				: []),
			...(line.summary === line.text || !Narrator.#NUMBER_OR_WORD_RE.test(line.summary)
				? []
				: this.#scanReadbackNumbers(line.summary).flatMap((entry) =>
						entry.value === undefined ? [] : [entry.value],
					)),
			...this.#collectAccountRenderedNumbers(line.lines),
		])
	}

	#collectReadbackUnitScopes(roots: readonly ReadbackScope[]): readonly ReadbackScope[] {
		const primary: ReadbackScope[] = []
		const asides: ReadbackScope[] = []
		const asideStack: ReadbackScope[] = []
		for (const sentence of roots) {
			const first = sentence.scopes[0]
			const second = sentence.scopes[1]
			if (sentence.scopes.length === 0) {
				primary.push({ start: sentence.start, end: sentence.end, bracket: 'clause', scopes: [] })
			} else if (first?.bracket === 'heading' && second?.bracket === 'clause') {
				primary.push({
					start: first.start,
					end: second.end,
					bracket: 'clause',
					...(second.role === undefined ? {} : { role: second.role }),
					scopes: [],
				})
				for (const rest of sentence.scopes.slice(2)) {
					if (rest.bracket !== 'aside') {
						primary.push({
							start: rest.start,
							end: rest.end,
							bracket: rest.bracket,
							...(rest.role === undefined ? {} : { role: rest.role }),
							scopes: [],
						})
					}
				}
			} else {
				for (const child of sentence.scopes) {
					if (child.bracket !== 'aside') {
						primary.push({
							start: child.start,
							end: child.end,
							bracket: child.bracket,
							...(child.role === undefined ? {} : { role: child.role }),
							scopes: [],
						})
					}
				}
			}
			const pending = [...sentence.scopes]
			while (pending.length > 0) {
				const node = pending.pop()
				if (node === undefined) continue
				if (node.bracket === 'aside') asideStack.push(node)
				pending.push(...node.scopes)
			}
		}
		for (const node of asideStack) {
			asides.push({ start: node.start, end: node.end, bracket: 'aside', scopes: [] })
		}
		asides.sort(
			(left, right) =>
				right.end - right.start - (left.end - left.start) || left.start - right.start,
		)
		return [...primary, ...asides]
	}

	#buildScopeOwnerLookup(units: readonly ReadbackScope[], length: number): Int32Array {
		const owners = new Int32Array(length)
		owners.fill(-1)
		for (const [unitIndex, unit] of units.entries()) {
			const start = Math.max(0, unit.start)
			const end = Math.min(length, unit.end)
			for (let pos = start; pos < end; pos += 1) owners[pos] = unitIndex
		}
		return owners
	}

	#maskUnitText(
		normalized: string,
		unit: ReadbackScope,
		unitIndex: number,
		ownerOf: Int32Array,
	): string {
		const chars: string[] = []
		const end = Math.min(normalized.length, unit.end)
		for (let pos = Math.max(0, unit.start); pos < end; pos += 1) {
			chars.push(ownerOf[pos] === unitIndex ? normalized.charAt(pos) : ' ')
		}
		return chars.join('')
	}

	#maskAsideCharacters(
		normalized: string,
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
	): string {
		const chars: string[] = []
		for (let pos = 0; pos < normalized.length; pos += 1) {
			const owner = ownerOf[pos] ?? -1
			const bracket = owner >= 0 ? unitScopes[owner]?.bracket : undefined
			chars.push(bracket === 'aside' ? ' ' : normalized.charAt(pos))
		}
		return chars.join('')
	}

	#fieldShort(field: FieldPath): string | undefined {
		const word = findWord(this.#glossary.shorts, formatField(field))
		return word === undefined || word.trim() === '' ? undefined : word.trim()
	}

	#collectLostLabels(
		fields: readonly ReadbackField[],
		mentions: readonly ReadbackMention[],
	): readonly FieldPath[] {
		const required = fields.filter((entry) => entry.required.label)
		if (required.length === 0) return []
		const matchedFields = new Set(
			mentions.flatMap((mention) =>
				mention.phrase.field === undefined ? [] : [formatField(mention.phrase.field)],
			),
		)
		return required.flatMap((entry) => (matchedFields.has(entry.key) ? [] : [entry.field]))
	}

	#collectScopedAnchorClaims(
		normalized: string,
		unitScopes: readonly ReadbackScope[],
		fields: readonly ReadbackField[],
		numbers: readonly ReadNumber[],
		mentions: readonly ReadbackMention[],
		ownerOf: Int32Array,
	): ReadonlyArray<{
		readonly unitIndex: number
		readonly unit: ReadbackScope
		readonly anchors: ReadonlyArray<TextSpan & { readonly fieldEntry: ReadbackField }>
		readonly numbers: readonly ReadNumber[]
		readonly directClaims: ReadonlyArray<{
			readonly anchor: TextSpan & { readonly fieldEntry: ReadbackField }
			readonly number: ReadNumber
		}>
	}> {
		const fieldsByKey = new Map(fields.map((entry) => [entry.key, entry]))
		const partMentions = mentions.filter((mention) => mention.phrase.id !== undefined)
		const rawAnchors = mentions.flatMap((mention) => {
			if (mention.phrase.field === undefined) return []
			const key = formatField(mention.phrase.field)
			const fieldEntry = fieldsByKey.get(key)
			if (fieldEntry === undefined) return []
			const shadowed = partMentions.some(
				(part) =>
					part.phrase.text.trim().toLowerCase() !== fieldEntry.label.trim().toLowerCase() &&
					part.start <= mention.start &&
					part.end >= mention.end &&
					(part.start < mention.start || part.end > mention.end),
			)
			if (shadowed) return []
			return [{ fieldEntry, start: mention.start, end: mention.end }]
		})
		const anchorsByUnit = new Map<
			number,
			Array<TextSpan & { readonly fieldEntry: ReadbackField }>
		>()
		for (const anchor of rawAnchors) {
			const unitIndex = ownerOf[anchor.start] ?? -1
			if (unitIndex < 0) continue
			const bucket = anchorsByUnit.get(unitIndex)
			if (bucket === undefined) anchorsByUnit.set(unitIndex, [anchor])
			else bucket.push(anchor)
		}
		const fieldSpanSet = new Set(rawAnchors.map((anchor) => `${anchor.start}:${anchor.end}`))
		const numbersByUnit = new Map<number, ReadNumber[]>()
		for (const entry of numbers) {
			if (entry.value === undefined) continue
			const unitIndex = ownerOf[entry.start] ?? -1
			if (unitIndex < 0) continue
			const insidePartOnly = partMentions.some(
				(part) =>
					part.start <= entry.start &&
					part.end >= entry.end &&
					!fieldSpanSet.has(`${part.start}:${part.end}`),
			)
			if (insidePartOnly) continue
			const bucket = numbersByUnit.get(unitIndex)
			if (bucket === undefined) numbersByUnit.set(unitIndex, [entry])
			else bucket.push(entry)
		}
		return unitScopes.map((unit, unitIndex) => {
			const anchors = (anchorsByUnit.get(unitIndex) ?? []).toSorted(
				(left, right) => left.start - right.start,
			)
			const scopeNumbers = (numbersByUnit.get(unitIndex) ?? []).toSorted(
				(left, right) => left.start - right.start,
			)
			if (anchors.length === 0) {
				return { unitIndex, unit, anchors, numbers: scopeNumbers, directClaims: [] }
			}
			const links = anchors.map((anchor, index) => ({
				index,
				anchor,
				candidates: this.#findClauseNumericLinks(normalized, anchor, anchors, scopeNumbers),
			}))
			const directClaims = computeAnchorClaims(links)
			return { unitIndex, unit, anchors, numbers: scopeNumbers, directClaims }
		})
	}

	#collectMissingValues(
		normalized: string,
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		fields: readonly ReadbackField[],
		numbers: readonly ReadNumber[],
		mentions: readonly ReadbackMention[],
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
		partOutcomes: ReadonlyMap<string, readonly number[]>,
		scoped: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly anchors: ReadonlyArray<TextSpan & { readonly fieldEntry: ReadbackField }>
			readonly numbers: readonly ReadNumber[]
			readonly directClaims: ReadonlyArray<{
				readonly anchor: TextSpan & { readonly fieldEntry: ReadbackField }
				readonly number: ReadNumber
			}>
		}>,
		full: boolean,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly FieldPath[] {
		const claimedOwnerByNumber = new Map<ReadNumber, string>()
		for (const scope of scoped) {
			for (const claim of scope.directClaims) {
				if (
					this.#isPartOutcomeLink(
						normalized,
						claim.anchor,
						claim.number,
						claim.number.value ?? 0,
						partOutcomes,
					)
				) {
					continue
				}
				claimedOwnerByNumber.set(claim.number, claim.anchor.fieldEntry.key)
			}
		}
		const missingFields = fields.flatMap((entry) => {
			if (!entry.required.value || entry.expected === undefined) return []
			const fieldMentions = mentions.filter(
				(mention) =>
					mention.phrase.field !== undefined && formatField(mention.phrase.field) === entry.key,
			)
			const isNegativeExpected = isFiniteNumber(entry.expected) && entry.expected < 0
			if (fieldMentions.length === 0) {
				const present = isFiniteNumber(entry.expected)
					? numbers.some((number) => matchesFieldNumber(number, entry)) ||
						entry.texts.some((text) =>
							this.#findPhraseSpans(normalized, text, scanCache).some(
								(span) =>
									!isNegativeExpected ||
									/[-−]/.test(normalized.slice(Math.max(0, span.start - 2), span.end)),
							),
						)
					: entry.texts.some(
							(text) => this.#findPhraseSpans(normalized, text, scanCache).length > 0,
						) ||
						(isBoolean(entry.expected) &&
							this.#findPhraseSpans(normalized, String(entry.expected), scanCache).length > 0)
				return present ? [] : [entry.field]
			}
			const mentionOwners = new Set(fieldMentions.map((mention) => ownerOf[mention.start] ?? -1))
			const numericMatch =
				isFiniteNumber(entry.expected) &&
				scoped.some((scope) => {
					if (!mentionOwners.has(scope.unitIndex)) return false
					const ownAnchors = scope.anchors.filter((anchor) => anchor.fieldEntry.key === entry.key)
					return scope.numbers.some((number) => {
						if (!matchesFieldNumber(number, entry)) return false
						const claimer = claimedOwnerByNumber.get(number)
						if (claimer === entry.key) return true
						if (claimer !== undefined) return false
						return ownAnchors.some(
							(anchor) => !this.#hasInterveningAnchor(anchor, number, scope.anchors),
						)
					})
				})
			const textMatch =
				entry.texts.some((text) =>
					this.#findPhraseSpans(normalized, text, scanCache).some(
						(span) =>
							mentionOwners.has(ownerOf[span.start] ?? -1) &&
							(!isNegativeExpected ||
								/[-−]/.test(normalized.slice(Math.max(0, span.start - 2), span.end))),
					),
				) ||
				(isBoolean(entry.expected) &&
					this.#findPhraseSpans(normalized, String(entry.expected), scanCache).some((span) =>
						mentionOwners.has(ownerOf[span.start] ?? -1),
					))
			return numericMatch || textMatch ? [] : [entry.field]
		})
		const totalExpected = this.#findVerdictTotal(definition, result)
		const isNegativeTotal = totalExpected !== undefined && totalExpected.value < 0
		const totalPresent =
			totalExpected === undefined ||
			numbers.some((number) => {
				const value = number.value
				return (
					value !== undefined &&
					(matchesTolerance(value, totalExpected.value) ||
						totalExpected.numbers.some((formattedValue) => matchesTolerance(value, formattedValue)))
				)
			}) ||
			this.#findPhraseSpans(normalized, totalExpected.text, scanCache).some(
				(span) =>
					!isNegativeTotal || /[-−]/.test(normalized.slice(Math.max(0, span.start - 2), span.end)),
			)
		const afterTotal = totalPresent
			? missingFields
			: missingFields.some((field) => formatField(field) === definition.id)
				? missingFields
				: [definition.id, ...missingFields]
		const scopedClaims = this.#collectRuleScopedClaims(account)
		const mentionedRuleIds = new Set(
			scopedClaims.flatMap((entry) => {
				if (entry.ruleId === undefined) return []
				const ruleName = this.#findDefinitionRuleName(definition, { rule: entry.ruleId })
				if (ruleName === undefined) return []
				const lower = ruleName.trim().toLowerCase()
				return mentions.some((mention) => mention.phrase.id?.trim().toLowerCase() === lower)
					? [entry.ruleId]
					: []
			}),
		)
		const activeClaims = scopedClaims.filter(
			(entry) =>
				entry.claim.decisive || (entry.ruleId !== undefined && mentionedRuleIds.has(entry.ruleId)),
		)
		const compositeRanges = activeClaims.flatMap((lowerEntry) => {
			const lower = lowerEntry.claim
			if (
				lower.field === undefined ||
				lower.comparison !== 'from' ||
				lower.state !== 'met' ||
				!isFiniteNumber(lower.expected)
			) {
				return []
			}
			const minVal = lower.expected
			const lowerField = lower.field
			return activeClaims.flatMap((upperEntry) => {
				const upper = upperEntry.claim
				return upperEntry.ruleId !== lowerEntry.ruleId ||
					!matchesIntervalPair(lower, upper) ||
					!isFiniteNumber(upper.expected)
					? []
					: [
							{
								field: lowerField,
								minimum: minVal,
								maximum: upper.expected,
								ruleId: lowerEntry.ruleId,
								decisive: lower.decisive && upper.decisive,
							},
						]
			})
		})
		const authoredRanges = activeClaims.flatMap((entry) => {
			const claim = entry.claim
			return claim.field !== undefined &&
				(claim.comparison === 'between' || claim.comparison === 'outside') &&
				(claim.state === 'met' || claim.state === 'unmet') &&
				isArray(claim.expected) &&
				claim.expected.length === 2 &&
				isFiniteNumber(claim.expected[0]) &&
				isFiniteNumber(claim.expected[1])
				? [
						{
							field: claim.field,
							minimum: claim.expected[0],
							maximum: claim.expected[1],
							ruleId: entry.ruleId,
							decisive: claim.decisive,
						},
					]
				: []
		})
		const rangeClaims = [...compositeRanges, ...authoredRanges]
		const wrongRangeBounds: FieldPath[] = []
		if (rangeClaims.length > 0) {
			const rangePhrases = [
				'between',
				'outside',
				this.#lexicon.comparisons.between.holds,
				this.#lexicon.comparisons.between.fails,
				this.#lexicon.comparisons.outside.holds,
				this.#lexicon.comparisons.outside.fails,
			]
				.map((phrase) => phrase.trim().replace(/^is\s+/i, ''))
				.filter((phrase) => phrase.length > 0)
			const claimsByKey = new Map<
				string,
				Array<{
					readonly field: FieldPath
					readonly minimum: number
					readonly maximum: number
					readonly ruleId: string | undefined
					readonly decisive: boolean
				}>
			>()
			for (const rangeClaim of rangeClaims) {
				const key = formatField(rangeClaim.field)
				const bucket = claimsByKey.get(key)
				if (bucket === undefined) claimsByKey.set(key, [rangeClaim])
				else bucket.push(rangeClaim)
			}
			for (const [key, fieldClaims] of claimsByKey) {
				const firstClaim = fieldClaims[0]
				if (firstClaim === undefined) continue
				if (afterTotal.some((existing) => formatField(existing) === key)) continue
				const ownerIndices = new Set(
					mentions
						.filter(
							(mention) =>
								mention.phrase.field !== undefined && formatField(mention.phrase.field) === key,
						)
						.map((mention) => ownerOf[mention.start] ?? -1),
				)
				const wrongBoundInScope = [...ownerIndices].some((ownerIndex) => {
					const unit = unitScopes[ownerIndex]
					if (unit === undefined) return false
					const scopedFieldClaims = fieldClaims.filter(
						(rangeClaim) =>
							rangeClaim.decisive ||
							this.#unitMentionsRule(definition, mentions, ownerOf, ownerIndex, rangeClaim.ruleId),
					)
					const activeFieldClaims = scopedFieldClaims.length > 0 ? scopedFieldClaims : fieldClaims
					if (activeFieldClaims.length === 0) return false
					const unitText = this.#maskUnitText(normalized, unit, ownerIndex, ownerOf)
					const scopeNumbers = numbers.filter(
						(entry) => entry.value !== undefined && ownerOf[entry.start] === ownerIndex,
					)
					return rangePhrases.some((phrase) =>
						this.#findPhraseSpans(unitText, phrase, scanCache).some((span) => {
							const absEnd = unit.start + span.end
							const firstNum = scopeNumbers.find((entry) => entry.start >= absEnd)
							if (firstNum === undefined || firstNum.value === undefined) return false
							if (!this.#rangePrefixPattern.test(normalized.slice(absEnd, firstNum.start))) {
								return false
							}
							const secondNum = scopeNumbers.find((entry) => entry.start >= firstNum.end)
							if (secondNum === undefined || secondNum.value === undefined) return false
							if (!this.#matchesRangeSeparator(normalized.slice(firstNum.end, secondNum.start))) {
								return false
							}
							return !activeFieldClaims.some((rangeClaim) => {
								const matchesMin =
									matchesTolerance(
										firstNum.value ?? 0,
										rangeClaim.minimum,
										firstNum.percent === true,
									) ||
									matchesTolerance(
										secondNum.value ?? 0,
										rangeClaim.minimum,
										secondNum.percent === true,
									)
								const matchesMax =
									matchesTolerance(
										firstNum.value ?? 0,
										rangeClaim.maximum,
										firstNum.percent === true,
									) ||
									matchesTolerance(
										secondNum.value ?? 0,
										rangeClaim.maximum,
										secondNum.percent === true,
									)
								return matchesMin && matchesMax
							})
						}),
					)
				})
				if (wrongBoundInScope) wrongRangeBounds.push(firstClaim.field)
			}
		}
		const baseMissing = [...afterTotal, ...wrongRangeBounds]
		if (!full) return baseMissing
		const missingRules = this.#collectMissingFullRules(
			definition,
			result,
			account,
			normalized,
			fields,
			mentions,
			unitScopes,
			ownerOf,
			scanCache,
		)
		const existingKeys = new Set(baseMissing.map((field) => formatField(field)))
		return [
			...baseMissing,
			...missingRules.filter((ruleId) => !existingKeys.has(formatField(ruleId))),
		]
	}

	#unitMentionsRule(
		definition: AccountDefinition,
		mentions: readonly ReadbackMention[],
		ownerOf: Int32Array,
		ownerIndex: number,
		ruleId: string | undefined,
	): boolean {
		if (ruleId === undefined) return false
		const ruleName = this.#findDefinitionRuleName(definition, { rule: ruleId })
		if (ruleName === undefined) return false
		const lower = ruleName.trim().toLowerCase()
		return mentions.some(
			(mention) =>
				mention.phrase.id?.trim().toLowerCase() === lower && ownerOf[mention.start] === ownerIndex,
		)
	}

	#collectRuleScopedClaims(
		account: Account,
	): ReadonlyArray<{ readonly ruleId: string | undefined; readonly claim: AccountClaim }> {
		const entries: Array<{ readonly ruleId: string | undefined; readonly claim: AccountClaim }> = []
		const stack: Array<{
			readonly line: AccountLine
			readonly decisive: boolean
			readonly ruleId: string | undefined
		}> = account.lines
			.map((line) => ({ line, decisive: line.decisive, ruleId: line.source.rule }))
			.toReversed()
		while (stack.length > 0) {
			const current = stack.pop()
			if (current === undefined) continue
			const { line, decisive, ruleId } = current
			const activeRuleId = line.source.rule ?? ruleId
			if (line.source.check !== undefined) {
				const lineClaims = collectAccountClaims({
					id: account.id,
					name: account.name,
					lines: [{ ...line, decisive, lines: [] }],
				})
				for (const claim of lineClaims) entries.push({ ruleId: activeRuleId, claim })
			}
			for (let index = line.lines.length - 1; index >= 0; index -= 1) {
				const child = line.lines[index]
				if (child !== undefined) {
					stack.push({
						line: child,
						decisive: decisive && child.decisive,
						ruleId: activeRuleId,
					})
				}
			}
		}
		return entries
	}

	#findVerdictTotal(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
	):
		| { readonly value: number; readonly text: string; readonly numbers: readonly number[] }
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
		const text = this.#writeNumber(unit, value)
		const numbers = this.#scanReadbackNumbers(text).flatMap((entry) =>
			entry.value === undefined ? [] : [entry.value],
		)
		return { value, text, numbers }
	}

	#collectSwappedValues(
		normalized: string,
		unitScopes: readonly ReadbackScope[],
		fields: readonly ReadbackField[],
		numbers: readonly ReadNumber[],
		mentions: readonly ReadbackMention[],
		ownerOf: Int32Array,
		partOutcomes: ReadonlyMap<string, readonly number[]>,
		claims: readonly AccountClaim[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
		precomputedScoped?: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly anchors: ReadonlyArray<TextSpan & { readonly fieldEntry: ReadbackField }>
			readonly numbers: readonly ReadNumber[]
			readonly directClaims: ReadonlyArray<{
				readonly anchor: TextSpan & { readonly fieldEntry: ReadbackField }
				readonly number: ReadNumber
			}>
		}>,
	): readonly ReadbackSwap[] {
		const scalarFields = fields.filter((entry) => entry.expected !== undefined)
		if (scalarFields.length === 0) return []
		const outerText = this.#maskAsideCharacters(normalized, unitScopes, ownerOf)
		const outerNumbers = numbers.filter((entry) => {
			const owner = ownerOf[entry.start] ?? -1
			return owner >= 0 && unitScopes[owner]?.bracket !== 'aside'
		})
		const compilerSwaps = this.#collectCompilerSwaps(
			outerText,
			scalarFields,
			outerNumbers,
			partOutcomes,
			scanCache,
		)
		const scoped =
			precomputedScoped !== undefined && scalarFields.length === fields.length
				? precomputedScoped
				: this.#collectScopedAnchorClaims(
						normalized,
						unitScopes,
						scalarFields,
						numbers,
						mentions,
						ownerOf,
					)
		const scopeSwaps = scoped.flatMap((scope) =>
			this.#collectUnitSwaps(normalized, scope, scalarFields, partOutcomes, claims, scanCache),
		)
		const all = [...scopeSwaps, ...compilerSwaps]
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
		fields: readonly ReadbackField[],
		numbers: readonly ReadNumber[],
		partOutcomes: ReadonlyMap<string, readonly number[]>,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly ReadbackSwap[] {
		const numericFields = fields.filter((entry) => isFiniteNumber(entry.expected))
		const mappings: readonly EntityRule[] = numericFields.flatMap((entry) => {
			const entity = entry.label.trim().toLowerCase()
			const shortWord = this.#fieldShort(entry.field)?.trim().toLowerCase()
			const headWord = findWord(this.#glossary.heads, formatField(entry.field))
				?.trim()
				.toLowerCase()
			const aliases = [
				...new Set(
					[shortWord, headWord].filter(
						(word): word is string => word !== undefined && word.length > 0 && word !== entity,
					),
				),
			]
			return entity.length === 0 ? [] : [{ entity, aliases, field: entry.field }]
		})
		if (mappings.length === 0) return []
		const compiled = new EntityCompiler().execute(numbers, mappings, normalized, objectShape({}))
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
					(partKey === lowerLabel ||
						this.#findPhraseSpans(partKey, lowerLabel, scanCache).length > 0) &&
					values.some((value) => matchesTolerance(value, entityValue)),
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
			if (matchesFieldNumber(synthetic, fieldEntry)) return []
			return [
				this.#buildNumericSwap(fieldEntry, fieldEntry.expected, synthetic, entityValue, fields),
			]
		})
	}

	#collectUnitSwaps(
		text: string,
		scope: {
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly anchors: ReadonlyArray<TextSpan & { readonly fieldEntry: ReadbackField }>
			readonly numbers: readonly ReadNumber[]
			readonly directClaims: ReadonlyArray<{
				readonly anchor: TextSpan & { readonly fieldEntry: ReadbackField }
				readonly number: ReadNumber
			}>
		},
		fields: readonly ReadbackField[],
		partOutcomes: ReadonlyMap<string, readonly number[]>,
		claims: readonly AccountClaim[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly ReadbackSwap[] {
		if (scope.anchors.length === 0) return []
		const { unit, anchors, numbers: scopeNumbers, directClaims } = scope
		const directSwaps = directClaims.flatMap<{
			readonly start: number
			readonly swap: ReadbackSwap
		}>(({ anchor, number }) => {
			const { fieldEntry } = anchor
			const numericValue = number.value
			if (fieldEntry.expected === undefined || numericValue === undefined) return []
			if (this.#isPartOutcomeLink(text, anchor, number, numericValue, partOutcomes)) return []
			if (isFiniteNumber(fieldEntry.expected)) {
				if (matchesFieldNumber(number, fieldEntry)) return []
				return [
					{
						start: anchor.start,
						swap: this.#buildNumericSwap(
							fieldEntry,
							fieldEntry.expected,
							number,
							numericValue,
							fields,
						),
					},
				]
			}
			const enclosedInExpectedText = fieldEntry.texts.some((formatted) =>
				this.#findPhraseSpans(text, formatted, scanCache).some(
					(span) => span.start <= number.start && span.end >= number.end,
				),
			)
			if (enclosedInExpectedText) return []
			const expectedStrings = [
				...new Set(
					claims.flatMap((claim) => {
						if (claim.field === undefined || formatField(claim.field) !== fieldEntry.key) {
							return []
						}
						const raw = isString(claim.expected)
							? [claim.expected]
							: isArray(claim.expected)
								? claim.expected.filter(isString)
								: []
						return raw.map((item) => this.value(fieldEntry.field, item))
					}),
				),
			]
			const expectedStringSpans = expectedStrings.flatMap((formatted) =>
				this.#findPhraseSpans(text, formatted, scanCache),
			)
			const fieldTextSpans = fieldEntry.texts.flatMap((formatted) =>
				this.#findPhraseSpans(text, formatted, scanCache),
			)
			const valueSpans = [...fieldTextSpans, ...expectedStringSpans]
			const enclosedInClaimConstraint = expectedStringSpans.some((expSpan) => {
				if (expSpan.start > number.start || expSpan.end < number.end) return false
				const gapStart =
					anchor.end <= expSpan.start
						? anchor.end
						: (anchors
								.filter(
									(other) =>
										other.fieldEntry.key === fieldEntry.key &&
										other.end <= expSpan.start &&
										!valueSpans.some(
											(vSpan) => vSpan.start <= other.start && vSpan.end >= other.end,
										),
								)
								.at(-1)?.end ?? unit.start)
				const gap = text.slice(gapStart, expSpan.start)
				return (
					READBACK_CONSTRAINT_GAP_PATTERN.test(gap) || READBACK_MEMBERSHIP_GAP_PATTERN.test(gap)
				)
			})
			if (enclosedInClaimConstraint) return []
			const peer = this.#findNumericPeer(number, fieldEntry.key, fields)
			return [
				{
					start: anchor.start,
					swap: {
						field: fieldEntry.field,
						expected: fieldEntry.expected,
						actual: numericValue,
						...(peer === undefined ? {} : { peer }),
					},
				},
			]
		})
		const fallbackClaims = this.#collectScopeFallbackClaims(
			text,
			anchors,
			scopeNumbers,
			directClaims,
			fields,
		)
		const fallbackSwaps = fallbackClaims.flatMap<{
			readonly start: number
			readonly swap: ReadbackSwap
		}>(({ anchor, number }) => {
			const { fieldEntry } = anchor
			const numericValue = number.value
			if (!isFiniteNumber(fieldEntry.expected) || numericValue === undefined) return []
			if (this.#isPartOutcomeLink(text, anchor, number, numericValue, partOutcomes)) return []
			if (matchesFieldNumber(number, fieldEntry)) return []
			const peer = this.#findNumericPeer(number, fieldEntry.key, fields)
			if (peer === undefined) return []
			return [
				{
					start: anchor.start,
					swap: this.#buildNumericSwap(
						fieldEntry,
						fieldEntry.expected,
						number,
						numericValue,
						fields,
					),
				},
			]
		})
		const allClaims = [...directClaims, ...fallbackClaims]
		const hasVerifiedLink = allClaims.some(({ anchor, number }) => {
			const numericValue = number.value
			if (numericValue === undefined) return false
			return (
				this.#isPartOutcomeLink(text, anchor, number, numericValue, partOutcomes) ||
				(isFiniteNumber(anchor.fieldEntry.expected) &&
					matchesFieldNumber(number, anchor.fieldEntry))
			)
		})
		const unverifiedMultiNumberSwaps = (
			scopeNumbers.length >= 2 &&
			!hasVerifiedLink &&
			directSwaps.length === 0 &&
			fallbackSwaps.length === 0
				? this.#collectUnverifiedScopeSwaps(text, anchors, scopeNumbers, fallbackClaims, fields)
				: []
		).map((swap) => ({
			start:
				anchors.find((anchor) => anchor.fieldEntry.key === formatField(swap.field))?.start ?? 0,
			swap,
		}))
		const scalarSwaps = anchors.flatMap<{
			readonly start: number
			readonly swap: ReadbackSwap
		}>((anchor) => {
			if (isFiniteNumber(anchor.fieldEntry.expected)) return []
			return this.#findNonNumericAnchorSwap(text, unit, anchor, fields, scanCache).map((swap) => ({
				start: anchor.start,
				swap,
			}))
		})
		return [...directSwaps, ...fallbackSwaps, ...unverifiedMultiNumberSwaps, ...scalarSwaps]
			.toSorted((left, right) => left.start - right.start)
			.map((entry) => entry.swap)
	}

	#buildPartOutcomeShapes(): ReadonlyArray<readonly [prefix: string, joiner: string]> {
		const frames = [
			...this.#frameTemplates('result.value'),
			...this.#frameTemplates('worksheet.group'),
			...this.#frameTemplates('worksheet.factor'),
		]
		const beWords = new Set([
			collapseWhitespace(this.#lexicon.agreements.be.singular).toLowerCase(),
			collapseWhitespace(this.#lexicon.agreements.be.plural).toLowerCase(),
			'is',
			'are',
		])
		const shapes: Array<readonly [string, string]> = [
			['', ':'],
			['', '='],
		]
		const seen = new Set<string>(['\0:', '\0='])
		for (const template of frames) {
			const nameIndex = template.indexOf('{{name}}')
			const valueIndex = template.indexOf('{{value}}')
			if (nameIndex < 0 || valueIndex < 0 || nameIndex >= valueIndex) continue
			const prefix = collapseWhitespace(template.slice(0, nameIndex)).toLowerCase()
			const joiner = collapseWhitespace(
				template.slice(nameIndex + '{{name}}'.length, valueIndex),
			).toLowerCase()
			if (joiner.length === 0) continue
			if (prefix === '' && beWords.has(joiner)) continue
			const key = `${prefix}\0${joiner}`
			if (seen.has(key)) continue
			seen.add(key)
			shapes.push(Object.freeze([prefix, joiner]))
		}
		return shapes
	}

	#isPartOutcomeLink(
		text: string,
		anchor: TextSpan & { readonly fieldEntry: ReadbackField },
		number: ReadNumber,
		numericValue: number,
		partOutcomes: ReadonlyMap<string, readonly number[]>,
	): boolean {
		if (number.start < anchor.end) return false
		const partValues = partOutcomes.get(anchor.fieldEntry.label.trim().toLowerCase()) ?? []
		if (!partValues.some((value) => matchesTolerance(value, numericValue))) return false
		const beforeAnchor = collapseWhitespace(text.slice(0, anchor.start)).toLowerCase()
		const gap = collapseWhitespace(
			text.slice(anchor.end, number.start).replace(this.#currencySuffixPattern, ''),
		).toLowerCase()
		return this.#partOutcomeShapes.some(([prefix, joiner]) => {
			if (gap !== joiner) return false
			if (prefix === '') return true
			if (!beforeAnchor.endsWith(prefix)) return false
			const boundaryIndex = beforeAnchor.length - prefix.length - 1
			return boundaryIndex < 0 || /[\s:;,(.!?]/.test(beforeAnchor.charAt(boundaryIndex))
		})
	}

	#hasInterveningAnchor(anchor: TextSpan, number: TextSpan, anchors: readonly TextSpan[]): boolean {
		if (number.start >= anchor.end) {
			return anchors.some(
				(other) => other !== anchor && other.start < number.start && other.end > anchor.end,
			)
		}
		return anchors.some(
			(other) => other !== anchor && other.start < anchor.start && other.end > number.end,
		)
	}

	#isConstraintGap(text: string, anchor: TextSpan, number: TextSpan): boolean {
		if (number.start < anchor.end) return false
		return READBACK_CONSTRAINT_GAP_PATTERN.test(text.slice(anchor.end, number.start))
	}

	#collectScopeFallbackClaims<TAnchor extends TextSpan & { readonly fieldEntry: ReadbackField }>(
		text: string,
		anchors: readonly TAnchor[],
		scopeNumbers: readonly ReadNumber[],
		directClaims: ReadonlyArray<{ readonly anchor: TAnchor; readonly number: ReadNumber }>,
		fields: readonly ReadbackField[],
	): ReadonlyArray<{ readonly anchor: TAnchor; readonly number: ReadNumber }> {
		const claimedAnchors = new Set(directClaims.map((claim) => claim.anchor))
		const claimedNumbers = new Set(directClaims.map((claim) => claim.number))
		const verifiedDirectKeys = new Set(
			directClaims
				.filter(
					(claim) =>
						isFiniteNumber(claim.anchor.fieldEntry.expected) &&
						matchesFieldNumber(claim.number, claim.anchor.fieldEntry),
				)
				.map((claim) => claim.anchor.fieldEntry.key),
		)
		const openAnchors = anchors.filter(
			(anchor) =>
				!claimedAnchors.has(anchor) &&
				!verifiedDirectKeys.has(anchor.fieldEntry.key) &&
				isFiniteNumber(anchor.fieldEntry.expected),
		)
		return openAnchors.reduce<
			ReadonlyArray<{ readonly anchor: TAnchor; readonly number: ReadNumber }>
		>((claims, anchor) => {
			const taken = new Set([...claimedNumbers, ...claims.map((claim) => claim.number)])
			const available = scopeNumbers.filter((number) => {
				if (taken.has(number)) return false
				if (number.end > anchor.start && number.start < anchor.end) return false
				return (
					!this.#hasInterveningAnchor(anchor, number, anchors) &&
					!this.#isConstraintGap(text, anchor, number)
				)
			})
			const forward = available
				.filter((number) => number.start >= anchor.end)
				.toSorted((left, right) => left.start - anchor.end - (right.start - anchor.end))
			const backward = available
				.filter((number) => number.end <= anchor.start)
				.toSorted((left, right) => anchor.start - left.end - (anchor.start - right.end))
			const ordered = [...forward, ...backward]
			const ownIndex = ordered.findIndex((number) => matchesFieldNumber(number, anchor.fieldEntry))
			const peerIndex = ordered.findIndex(
				(number) => this.#findNumericPeer(number, anchor.fieldEntry.key, fields) !== undefined,
			)
			const chosen =
				ownIndex !== -1 && (peerIndex === -1 || ownIndex < peerIndex)
					? ordered[ownIndex]
					: peerIndex !== -1
						? ordered[peerIndex]
						: ordered[0]
			return chosen === undefined ? claims : [...claims, { anchor, number: chosen }]
		}, [])
	}

	#collectUnverifiedScopeSwaps<TAnchor extends TextSpan & { readonly fieldEntry: ReadbackField }>(
		text: string,
		anchors: readonly TAnchor[],
		scopeNumbers: readonly ReadNumber[],
		fallbackClaims: ReadonlyArray<{ readonly anchor: TAnchor; readonly number: ReadNumber }>,
		fields: readonly ReadbackField[],
	): readonly ReadbackSwap[] {
		const requiredNumeric = anchors.filter(
			(anchor) => anchor.fieldEntry.required.value && isFiniteNumber(anchor.fieldEntry.expected),
		)
		return requiredNumeric.flatMap((anchor) => {
			const expected = anchor.fieldEntry.expected
			if (!isFiniteNumber(expected)) return []
			const bound = fallbackClaims.find((claim) => claim.anchor === anchor)?.number
			const candidate =
				bound ??
				scopeNumbers.find(
					(number) =>
						(number.end <= anchor.start || number.start >= anchor.end) &&
						!this.#hasInterveningAnchor(anchor, number, anchors) &&
						!this.#isConstraintGap(text, anchor, number),
				)
			if (candidate === undefined || candidate.value === undefined) return []
			return [
				this.#buildNumericSwap(anchor.fieldEntry, expected, candidate, candidate.value, fields),
			]
		})
	}

	#buildForwardLinkPhrases(): readonly string[] {
		const { copulas, participles, verbs } = this.#lexicon.links
		const copular = copulas.flatMap((copula) =>
			participles.map((participle) => `${copula} ${participle}`),
		)
		return [
			...new Set(
				[...this.#links, ...verbs, ...participles, ...copular]
					.map((phrase) => phrase.trim().toLowerCase().replace(/\s+/g, ' '))
					.filter((phrase) => phrase.length > 0),
			),
		].toSorted((left, right) => right.length - left.length)
	}

	static #filterOuterSpans<TSpan extends TextSpan>(spans: readonly TSpan[]): readonly TSpan[] {
		if (spans.length <= 1) return spans
		const sorted = spans.toSorted((left, right) => left.start - right.start || right.end - left.end)
		let prevMaxEnd = -1
		let groupStart = -1
		let groupMaxEnd = -1
		const kept: TSpan[] = []
		for (let idx = 0; idx < sorted.length; idx += 1) {
			const item = sorted[idx]
			if (item === undefined) continue
			if (item.start !== groupStart) {
				prevMaxEnd = Math.max(prevMaxEnd, groupMaxEnd)
				groupStart = item.start
				groupMaxEnd = item.end
			}
			if (item.end > prevMaxEnd && item.end === groupMaxEnd) {
				kept.push(item)
			}
		}
		return kept
	}

	#getScanIndex(
		text: string,
		scanCache?: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): {
		readonly starts: readonly number[]
		readonly ends: readonly number[]
		readonly lowers: readonly string[]
		readonly byWord: ReadonlyMap<string, readonly number[]>
	} {
		const cached = scanCache?.get(text)
		if (cached !== undefined) return cached
		const starts: number[] = []
		const ends: number[] = []
		const lowers: string[] = []
		const byWord = new Map<string, number[]>()
		for (const found of text.matchAll(Narrator.#WORD_TOKEN_RE)) {
			const idx = lowers.length
			starts.push(found.index)
			ends.push(found.index + found[0].length)
			const lower = found[0].toLowerCase()
			lowers.push(lower)
			const bucket = byWord.get(lower)
			if (bucket === undefined) byWord.set(lower, [idx])
			else bucket.push(idx)
		}
		const entry = { starts, ends, lowers, byWord }
		if (scanCache !== undefined && scanCache.size < 512) {
			scanCache.set(text, entry)
		}
		return entry
	}

	#getPhraseEntry(trimmed: string): {
		readonly words: readonly string[]
		readonly pattern: RegExp | undefined
	} {
		const cached = this.#phraseWords.get(trimmed)
		if (cached !== undefined) return cached
		const words = [...trimmed.matchAll(Narrator.#WORD_TOKEN_RE)].map((m) => m[0].toLowerCase())
		const item = { words, pattern: undefined }
		if (this.#phraseWords.size >= 4096) this.#phraseWords.clear()
		this.#phraseWords.set(trimmed, item)
		return item
	}

	#getPhrasePattern(
		trimmed: string,
		resolved: { readonly words: readonly string[]; readonly pattern: RegExp | undefined },
	): RegExp {
		if (resolved.pattern !== undefined) return resolved.pattern
		const rawWords = [...trimmed.matchAll(Narrator.#WORD_TOKEN_RE)].map((match) => match[0])
		const built =
			rawWords.length > 0
				? new RegExp(
						`(?<![\\p{L}\\p{N}])${rawWords.map((word) => escapeRegExp(word)).join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`,
						'giu',
					)
				: new RegExp(escapeRegExp(trimmed), 'gi')
		this.#phraseWords.set(trimmed, { words: resolved.words, pattern: built })
		return built
	}

	#findPhraseSpans(
		text: string,
		phrase: string,
		scanCache?: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly TextSpan[] {
		const trimmed = phrase.trim()
		if (trimmed.length === 0 || text.length === 0) return []
		const resolved = this.#getPhraseEntry(trimmed)
		const { words } = resolved
		if (
			words.length > 0 &&
			!Narrator.#NON_ASCII_RE.test(text) &&
			!Narrator.#NON_ASCII_RE.test(trimmed)
		) {
			const index = this.#getScanIndex(text, scanCache)
			const firstWord = words[0]
			const positions = firstWord === undefined ? undefined : index.byWord.get(firstWord)
			if (positions === undefined) return []
			if (words.length === 1) {
				const spans: TextSpan[] = []
				for (const pos of positions) {
					const start = index.starts[pos]
					const end = index.ends[pos]
					if (start !== undefined && end !== undefined) spans.push({ start, end })
				}
				return spans
			}
			const spans: TextSpan[] = []
			let nextPos = 0
			for (let idx = 0; idx < positions.length; idx += 1) {
				const pos = positions[idx]
				if (pos === undefined || pos < nextPos) continue
				const matched = words.every((word, offset) => index.lowers[pos + offset] === word)
				if (!matched) continue
				const start = index.starts[pos]
				const end = index.ends[pos + words.length - 1]
				if (start !== undefined && end !== undefined) {
					spans.push({ start, end })
					nextPos = pos + words.length
				}
			}
			return spans
		}
		const pattern = this.#getPhrasePattern(trimmed, resolved)
		return [...text.matchAll(pattern)].map((match) => ({
			start: match.index,
			end: match.index + match[0].length,
		}))
	}

	#matchesForwardLink(between: string): boolean {
		if (READBACK_FORWARD_LINK_PATTERN.test(between)) return true
		const cleaned = between.trim().toLowerCase().replace(/\s+/g, ' ')
		return cleaned !== '' && this.#forwardLinkPhrases.includes(cleaned)
	}

	#hasForwardLinkCue(tail: string): boolean {
		if (READBACK_FORWARD_CUE_PATTERN.test(tail)) return true
		const lower = tail.trimStart().toLowerCase().replace(/\s+/g, ' ')
		return this.#forwardLinkPhrases.some((link) => lower === link || lower.startsWith(`${link} `))
	}

	#findClauseNumericLinks(
		text: string,
		anchor: TextSpan,
		anchors: readonly TextSpan[],
		scopeNumbers: readonly ReadNumber[],
	): ReadonlyArray<{
		readonly index: number
		readonly number: ReadNumber
		readonly gap: number
	}> {
		const forwardCue = this.#hasForwardLinkCue(text.slice(anchor.end))
		return scopeNumbers
			.map((number, index) => ({ index, number }))
			.filter(({ number }) => number.end <= anchor.start || number.start >= anchor.end)
			.filter(({ number }) => !this.#hasInterveningAnchor(anchor, number, anchors))
			.filter(({ number }) => !forwardCue || number.start >= anchor.end)
			.filter(({ number }) => {
				if (number.start >= anchor.end) {
					const between = text.slice(anchor.end, number.start)
					return this.#matchesForwardLink(between)
				}
				const between = text.slice(number.end, anchor.start)
				const unit = number.unit === undefined ? '' : escapeRegExp(number.unit)
				const unitPattern = unit.length === 0 ? undefined : this.#resolveUnitStripPattern(unit)
				const stripped = unitPattern !== undefined ? between.replace(unitPattern, '') : between
				return READBACK_BACKWARD_LINK_PATTERN.test(stripped)
			})
			.map(({ index, number }) => ({
				index,
				number,
				gap: Math.max(number.start - anchor.end, anchor.start - number.end, 0),
			}))
			.toSorted((left, right) => left.gap - right.gap)
	}

	#buildNumericSwap(
		fieldEntry: ReadbackField,
		expected: number,
		number: ReadNumber,
		rawValue: number,
		fields: readonly ReadbackField[],
	): ReadbackSwap {
		const percentScaled =
			number.percent === true &&
			Math.abs(expected) <= 1 &&
			Math.abs(expected) > 0 &&
			fieldEntry.texts.some((formatted) => formatted.includes('%'))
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
		fields: readonly ReadbackField[],
	): FieldPath | undefined {
		return fields.find((other) => other.key !== ownKey && matchesFieldNumber(number, other))?.field
	}

	#findNonNumericAnchorSwap(
		text: string,
		unit: TextSpan,
		anchor: TextSpan & { readonly fieldEntry: ReadbackField },
		fields: readonly ReadbackField[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly ReadbackSwap[] {
		const { fieldEntry } = anchor
		if (fieldEntry.expected === undefined || isFiniteNumber(fieldEntry.expected)) return []
		const tail = text.slice(anchor.end, unit.end)
		const regexLen = READBACK_SCALAR_LINK_PATTERN.exec(tail)?.[0].length ?? 0
		const customLen = this.#findCustomLinkLength(tail) ?? 0
		const linkLen = Math.max(regexLen, customLen)
		if (linkLen === 0) return []
		const afterLink = tail.slice(linkLen)
		if (isBoolean(fieldEntry.expected)) {
			const trueWords = [this.#lexicon.values.true, 'true']
			const falseWords = [this.#lexicon.values.false, 'false']
			const startsTrue = trueWords.some((word) =>
				this.#startsWithPhrase(afterLink, word, scanCache),
			)
			const startsFalse = falseWords.some((word) =>
				this.#startsWithPhrase(afterLink, word, scanCache),
			)
			if (!startsTrue && !startsFalse) return []
			const observed = startsTrue
			if (observed === fieldEntry.expected) return []
			const peer = fields.find(
				(other) => other.key !== fieldEntry.key && other.values.includes(observed),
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
			fieldEntry.texts.some((formatted) => this.#startsWithPhrase(afterLink, formatted, scanCache))
		) {
			return []
		}
		const rival = fields.find(
			(other) =>
				other.key !== fieldEntry.key &&
				isString(other.expected) &&
				!fieldEntry.values.includes(other.expected) &&
				other.texts.some((formatted) => this.#startsWithPhrase(afterLink, formatted, scanCache)),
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

	#startsWithPhrase(
		text: string,
		phrase: string,
		scanCache?: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): boolean {
		const trimmed = phrase.trim()
		if (trimmed.length === 0) return false
		return this.#findPhraseSpans(text, trimmed, scanCache).some((span) => span.start === 0)
	}

	#comparisonFamily(
		comparison: 'above' | 'below' | 'from' | 'to' | 'between' | 'outside' | 'any' | 'none',
		holds: boolean,
	): 'upper' | 'lower' | 'inside' | 'outside' | 'member' | 'nonmember' {
		if (comparison === 'any') return holds ? 'member' : 'nonmember'
		if (comparison === 'none') return holds ? 'nonmember' : 'member'
		if (comparison === 'between') return holds ? 'inside' : 'outside'
		if (comparison === 'outside') return holds ? 'outside' : 'inside'
		if (comparison === 'above' || comparison === 'from') return holds ? 'upper' : 'lower'
		return holds ? 'lower' : 'upper'
	}

	#invertComparisonFamily(
		family: 'upper' | 'lower' | 'inside' | 'outside' | 'member' | 'nonmember',
	): 'upper' | 'lower' | 'inside' | 'outside' | 'member' | 'nonmember' {
		if (family === 'member') return 'nonmember'
		if (family === 'nonmember') return 'member'
		if (family === 'upper') return 'lower'
		if (family === 'lower') return 'upper'
		if (family === 'inside') return 'outside'
		return 'inside'
	}

	#collectComparisonCandidates(): ReadonlyArray<{
		readonly phrase: string
		readonly family: 'upper' | 'lower' | 'inside' | 'outside' | 'member' | 'nonmember'
	}> {
		const directional = [
			'above',
			'below',
			'from',
			'to',
			'between',
			'outside',
			'any',
			'none',
		] as const
		const tables = [
			this.#lexicon.comparisons,
			DEFAULT_LEXICON.comparisons,
			REGISTER_LEXICONS.plain.comparisons,
			REGISTER_LEXICONS.concise.comparisons,
			REGISTER_LEXICONS.clause.comparisons,
		]
		const candidates: Array<{
			readonly phrase: string
			readonly family: 'upper' | 'lower' | 'inside' | 'outside' | 'member' | 'nonmember'
		}> = []
		const seen = new Set<string>()
		for (const table of tables) {
			if (table === undefined) continue
			for (const op of directional) {
				const entry = table[op]
				if (entry === undefined) continue
				for (const holds of [true, false] as const) {
					const raw = holds ? entry.holds : entry.fails
					if (raw === undefined) continue
					const trimmed = raw.trim()
					if (trimmed.length === 0) continue
					const family = this.#comparisonFamily(op, holds)
					for (const variant of [
						trimmed,
						...(/^is\s+/i.test(trimmed) ? [trimmed.replace(/^is\s+/i, '').trim()] : []),
					]) {
						if (variant.length === 0) continue
						const key = variant.toLowerCase()
						if (seen.has(key)) continue
						seen.add(key)
						candidates.push({ phrase: variant, family })
					}
				}
			}
		}
		return [
			...candidates,
			...(seen.has('between') ? [] : [{ phrase: 'between', family: 'inside' as const }]),
			...(seen.has('outside') ? [] : [{ phrase: 'outside', family: 'outside' as const }]),
		]
	}

	#collectComparisonContradictions(
		normalized: string,
		claims: readonly AccountClaim[],
		mentions: readonly ReadbackMention[],
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
		numbers: readonly ReadNumber[],
		fields: readonly ReadbackField[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly FieldPath[] {
		const compositeClaims: Array<
			AccountClaim & {
				readonly field: FieldPath
				readonly comparison: 'between'
				readonly state: 'met'
			}
		> = []
		for (const lower of claims) {
			if (
				lower.field === undefined ||
				lower.comparison !== 'from' ||
				lower.state !== 'met' ||
				!isFiniteNumber(lower.expected)
			) {
				continue
			}
			for (const upper of claims) {
				if (!matchesIntervalPair(lower, upper) || !isFiniteNumber(upper.expected)) {
					continue
				}
				compositeClaims.push({
					field: lower.field,
					comparison: 'between',
					actual: lower.actual,
					expected: [lower.expected, upper.expected],
					state: 'met',
					decisive: lower.decisive && upper.decisive,
				})
			}
		}
		const directionalClaims = [
			...compositeClaims,
			...claims.filter(
				(
					claim,
				): claim is AccountClaim & {
					readonly field: FieldPath
					readonly comparison:
						| 'above'
						| 'below'
						| 'from'
						| 'to'
						| 'between'
						| 'outside'
						| 'any'
						| 'none'
					readonly state: 'met' | 'unmet'
				} =>
					claim.field !== undefined &&
					claim.comparison !== undefined &&
					(claim.comparison === 'above' ||
						claim.comparison === 'below' ||
						claim.comparison === 'from' ||
						claim.comparison === 'to' ||
						claim.comparison === 'between' ||
						claim.comparison === 'outside' ||
						claim.comparison === 'any' ||
						claim.comparison === 'none') &&
					(claim.state === 'met' || claim.state === 'unmet'),
			),
		]
		if (directionalClaims.length === 0) return []
		const candidates = this.#comparisonCandidates
		const contradicted: FieldPath[] = []
		const seenKeys = new Set<string>()
		for (const claim of directionalClaims) {
			const key = formatField(claim.field)
			if (seenKeys.has(key)) continue
			const fieldMentions = mentions.filter(
				(mention) =>
					mention.phrase.field !== undefined && formatField(mention.phrase.field) === key,
			)
			if (fieldMentions.length === 0) continue
			const ownerSet = new Set(fieldMentions.map((mention) => ownerOf[mention.start] ?? -1))
			const peerFieldMentions = mentions.filter(
				(mention) =>
					mention.phrase.field !== undefined && formatField(mention.phrase.field) !== key,
			)
			const contradictedInScope = [...ownerSet].some((ownerIndex) => {
				const unit = unitScopes[ownerIndex]
				if (unit === undefined) return false
				const unitText = this.#maskUnitText(normalized, unit, ownerIndex, ownerOf)
				const masked = this.#collectMaskedVerdictSpans(unitText, fields, scanCache)
				const membership = claim.comparison === 'any' || claim.comparison === 'none'
				const rawHits = candidates
					.filter(
						(candidate) =>
							(candidate.family === 'member' || candidate.family === 'nonmember') === membership,
					)
					.flatMap((candidate) =>
						this.#findPhraseSpans(unitText, candidate.phrase, scanCache)
							.filter(
								(span) => !masked.some((mask) => mask.start <= span.start && mask.end >= span.end),
							)
							.map((span) => ({ start: span.start, end: span.end, family: candidate.family })),
					)
				const kept = Narrator.#filterOuterSpans(rawHits)
				if (kept.length === 0) return false
				const scopeNumbers = numbers.filter(
					(entry) => entry.value !== undefined && ownerOf[entry.start] === ownerIndex,
				)
				const ownExpected = isFiniteNumber(claim.expected)
					? claim.expected
					: isArray(claim.expected) && isFiniteNumber(claim.expected[0])
						? claim.expected[0]
						: undefined
				return kept.some((hit, hitIndex) => {
					const absStart = unit.start + hit.start
					const absEnd = unit.start + hit.end
					const nearestMention = mentions
						.filter(
							(mention) =>
								mention.phrase.field !== undefined &&
								ownerOf[mention.start] === ownerIndex &&
								mention.end <= absStart,
						)
						.at(-1)
					if (
						nearestMention !== undefined &&
						nearestMention.phrase.field !== undefined &&
						formatField(nearestMention.phrase.field) !== key &&
						peerFieldMentions.some(
							(peer) => peer.start === nearestMention.start && peer.end === nearestMention.end,
						)
					) {
						return false
					}
					const nextCmpStart =
						kept[hitIndex + 1] === undefined
							? unit.end
							: unit.start + (kept[hitIndex + 1]?.start ?? unit.end)
					if (membership) {
						// A membership phrase counts only when the claim's own listed values follow it.
						const tail = normalized.slice(absEnd, nextCmpStart).trimStart()
						const listed =
							/^the\s+\d+\s+listed\b/i.test(tail) ||
							(isArray(claim.expected) &&
								claim.expected.some((item) =>
									this.#startsWithPhrase(tail, this.value(claim.field, item), scanCache),
								))
						if (!listed) return false
						const clausePrefix =
							unitText
								.slice(0, hit.start)
								.split(/(?:[,;]|\b(?:and|but)\b)/i)
								.at(-1) ?? ''
						const required = /\b(?:must\s+be|required|requires|expected|needs)\b[^.!?;\n]*$/i.test(
							clausePrefix,
						)
						const wanted = this.#comparisonFamily(
							claim.comparison,
							required ? true : claim.state === 'met',
						)
						const seen = hasNegationBefore(clausePrefix, clausePrefix.length)
							? this.#invertComparisonFamily(hit.family)
							: hit.family
						return seen !== wanted
					}
					const afterNumber = scopeNumbers.find(
						(entry) => entry.start >= absEnd && entry.start < nextCmpStart,
					)
					if (afterNumber === undefined) return false
					const gapToAfter = normalized.slice(absEnd, afterNumber.start)
					if (!Narrator.#AFTER_GAP_RE.test(gapToAfter)) {
						return false
					}
					if (/^\s*listed\b/i.test(normalized.slice(afterNumber.end))) return false
					const expectedNumbers = isFiniteNumber(claim.expected)
						? [claim.expected]
						: isArray(claim.expected)
							? claim.expected.filter(isFiniteNumber)
							: []
					const matchesOwnBound =
						afterNumber.value !== undefined &&
						expectedNumbers.some((bound) =>
							matchesTolerance(afterNumber.value ?? 0, bound, afterNumber.percent === true),
						)
					const localClausePrefix =
						unitText
							.slice(0, hit.start)
							.split(/(?:[,;]|\b(?:and|but)\b)/i)
							.at(-1) ?? ''
					const requirementCue =
						/\b(?:must\s+be|required|requires|expected|needs)\b[^.!?;\n]*$/i.test(localClausePrefix)
					const expectedFamily = this.#comparisonFamily(
						claim.comparison,
						requirementCue ? true : claim.state === 'met',
					)
					const prefixNegated = hasNegationBefore(localClausePrefix, localClausePrefix.length)
					const baseObserved = prefixNegated ? this.#invertComparisonFamily(hit.family) : hit.family
					const beforeNumber = scopeNumbers.filter((entry) => entry.end <= absStart).at(-1)
					const actualVal = isFiniteNumber(claim.actual) ? claim.actual : undefined
					const swappedOrder =
						!requirementCue &&
						ownExpected !== undefined &&
						actualVal !== undefined &&
						!matchesTolerance(ownExpected, actualVal) &&
						beforeNumber?.value !== undefined &&
						afterNumber.value !== undefined &&
						matchesTolerance(beforeNumber.value, ownExpected, beforeNumber.percent === true) &&
						matchesTolerance(afterNumber.value, actualVal, afterNumber.percent === true)
					if (expectedNumbers.length > 0 && !matchesOwnBound && !swappedOrder) return false
					if (
						(claim.comparison === 'between' || claim.comparison === 'outside') &&
						expectedNumbers.length === 2 &&
						expectedNumbers[0] !== undefined &&
						expectedNumbers[1] !== undefined &&
						expectedNumbers[0] < expectedNumbers[1] &&
						afterNumber.value !== undefined
					) {
						const secondAfterNumber = scopeNumbers.find(
							(entry) => entry.start >= afterNumber.end && entry.start < nextCmpStart,
						)
						if (
							secondAfterNumber?.value !== undefined &&
							this.#matchesRangeSeparator(
								normalized.slice(afterNumber.end, secondAfterNumber.start),
							) &&
							afterNumber.value > secondAfterNumber.value
						) {
							return true
						}
					}
					const observed = swappedOrder ? this.#invertComparisonFamily(baseObserved) : baseObserved
					if (expectedFamily === 'inside' || expectedFamily === 'outside') {
						return (observed === 'inside' || observed === 'outside') && observed !== expectedFamily
					}
					return (observed === 'upper' || observed === 'lower') && observed !== expectedFamily
				})
			})
			if (contradictedInScope) {
				seenKeys.add(key)
				contradicted.push(claim.field)
			}
		}
		return contradicted
	}

	#matchesRangeSeparator(between: string): boolean {
		return Narrator.#RANGE_SEPARATOR_RE.test(between)
	}

	#hasCausalReversal(
		rootScopes: readonly ReadbackScope[],
		mentions: readonly ReadbackMention[],
		accountName: string,
	): boolean {
		const ownLower = accountName.trim().toLowerCase()
		if (ownLower.length === 0) return false
		return rootScopes.some((sentence) => {
			const premises = sentence.scopes.filter(
				(scope) =>
					scope.bracket === 'clause' && (scope.role === 'premise' || scope.role === 'condition'),
			)
			const nuclei = sentence.scopes.filter(
				(scope) => scope.bracket === 'clause' && scope.role === 'nucleus',
			)
			if (premises.length === 0 || nuclei.length === 0) return false
			const verdictInPremise = premises.some((premise) =>
				mentions.some(
					(mention) =>
						mention.phrase.id?.trim().toLowerCase() === ownLower &&
						mention.start >= premise.start &&
						mention.end <= premise.end &&
						!premise.scopes.some(
							(aside) => aside.start <= mention.start && mention.end <= aside.end,
						),
				),
			)
			if (!verdictInPremise) return false
			const verdictInNucleus = nuclei.some((nucleus) =>
				mentions.some(
					(mention) =>
						mention.phrase.id?.trim().toLowerCase() === ownLower &&
						mention.start >= nucleus.start &&
						mention.end <= nucleus.end &&
						!nucleus.scopes.some(
							(aside) => aside.start <= mention.start && mention.end <= aside.end,
						),
				),
			)
			if (verdictInNucleus) return false
			return nuclei.some((nucleus) =>
				mentions.some(
					(mention) =>
						mention.start >= nucleus.start &&
						mention.end <= nucleus.end &&
						(mention.phrase.field !== undefined ||
							(mention.phrase.id !== undefined &&
								mention.phrase.id.trim().toLowerCase() !== ownLower)),
				),
			)
		})
	}

	#readPolarity(
		normalized: string,
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		fields: readonly ReadbackField[],
		numbers: readonly ReadNumber[],
		unitScopes: readonly ReadbackScope[],
		mentions: readonly ReadbackMention[],
		ownerOf: Int32Array,
		childNames: readonly string[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): ReadbackPolarity {
		if (normalized.length === 0) return 'missing'
		const nonAside = unitScopes.flatMap((unit, unitIndex) =>
			unit.bracket === 'aside'
				? []
				: [{ unitIndex, unit, text: this.#maskUnitText(normalized, unit, unitIndex, ownerOf) }],
		)
		const clauses =
			nonAside.length > 0
				? nonAside
				: unitScopes.map((unit, unitIndex) => ({
						unitIndex,
						unit,
						text: this.#maskUnitText(normalized, unit, unitIndex, ownerOf),
					}))
		const definitionName = account.name
		const namedClauses = clauses.filter((clause) =>
			this.#hasOwnDefinitionName(clause.text, definitionName, childNames, scanCache),
		)
		const topLevelClauses = clauses.filter(
			(clause) =>
				this.#hasOwnDefinitionName(clause.text, definitionName, childNames, scanCache) ||
				!childNames.some(
					(child) => this.#findPhraseSpans(clause.text, child, scanCache).length > 0,
				),
		)
		const verdictClauses = namedClauses.length > 0 ? namedClauses : topLevelClauses
		const refusedTemplates = this.#frameTemplates('result.refused')
		const partialTemplates = this.#frameTemplates('result.partial')
		const refusedStem = this.#fill(refusedTemplates[0] ?? '', { name: '' }).trim()
		const isRefused = [...refusedTemplates, ...partialTemplates].some(
			(template) => account.lines[0]?.text === this.#fill(template, { name: definitionName }),
		)
		if (isRefused) {
			return this.#readRefusedPolarity(
				definition,
				verdictClauses,
				topLevelClauses,
				fields,
				numbers,
				ownerOf,
				refusedStem,
				scanCache,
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
					fields,
					mentions,
					unitScopes,
					ownerOf,
					normalized,
					refusedStem,
					childNames,
					scanCache,
				)
			}
			if (definition.reasoning === 'quantitative' && result.reasoning === 'quantitative') {
				return this.#readNumericVerdictPolarity(
					definition,
					result.value,
					verdictClauses,
					topLevelClauses,
					numbers,
					ownerOf,
					refusedStem,
					scanCache,
				)
			}
			if (definition.reasoning === 'symbolic' && result.reasoning === 'symbolic') {
				return this.#readSymbolicPolarity(
					result,
					clauses,
					topLevelClauses,
					numbers,
					ownerOf,
					refusedStem,
					scanCache,
				)
			}
			if (definition.reasoning === 'deductive' && result.reasoning === 'deductive') {
				return this.#readDeductivePolarity(
					result,
					account,
					normalized,
					verdictClauses,
					topLevelClauses,
					numbers,
					ownerOf,
					refusedStem,
					scanCache,
				)
			}
		}
		if (!('reasoning' in definition) && !('reasoning' in result)) {
			if ('passes' in definition && 'eligibility' in result && !('status' in result)) {
				return this.#readQualificationPolarity(
					definition,
					result,
					account,
					verdictClauses,
					topLevelClauses,
					fields,
					mentions,
					unitScopes,
					ownerOf,
					normalized,
					refusedStem,
					scanCache,
				)
			}
			if ('lines' in definition && 'lines' in result && isFiniteNumber(result.total)) {
				return this.#readNumericVerdictPolarity(
					definition,
					result.total,
					verdictClauses,
					topLevelClauses,
					numbers,
					ownerOf,
					refusedStem,
					scanCache,
				)
			}
			if ('qualification' in definition && 'determinations' in result) {
				return this.#readProgramPolarity(
					definition,
					result,
					account,
					verdictClauses,
					topLevelClauses,
					clauses,
					fields,
					mentions,
					unitScopes,
					ownerOf,
					normalized,
					refusedStem,
					scanCache,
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
								...this.#collectAllDefinitionRuleNames(definition),
							]
						: 'passes' in definition
							? [
									...Object.keys(
										!('reasoning' in result) && 'scopes' in result ? result.scopes : {},
									).map((scope) => findWord(this.#glossary.scopes, scope) ?? scope),
									...this.#collectAllDefinitionRuleNames(definition),
								]
							: []
		return raw.filter((entry) => entry.trim().length > 0 && entry.trim().toLowerCase() !== own)
	}

	#hasOwnDefinitionName(
		clauseText: string,
		definitionName: string,
		childNames: readonly string[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): boolean {
		const nameSpans = this.#findPhraseSpans(clauseText, definitionName, scanCache)
		if (nameSpans.length === 0) return false
		const childSpans = childNames.flatMap((child) =>
			this.#findPhraseSpans(clauseText, child, scanCache),
		)
		return nameSpans.some(
			(span) =>
				!childSpans.some(
					(childSpan) =>
						childSpan.start <= span.start &&
						childSpan.end >= span.end &&
						(childSpan.start < span.start || childSpan.end > span.end),
				),
		)
	}

	#hasRefusalCue(
		clauses: ReadonlyArray<{ readonly text: string }>,
		refusedStem: string,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): boolean {
		const partialStems = (this.#frameTemplates('result.partial')[0] ?? '')
			.split('{{name}}')
			.map((part) => part.replace(/^[:,;\s]+|[:,;\s]+$/g, '').trim())
			.filter((part) => part.length > 0)
		const cues = [
			...new Set(
				[
					refusedStem,
					...partialStems,
					this.#lexicon.verdicts.unread,
					this.#lexicon.rules.unread,
					this.#lexicon.breaches.unread,
					...this.#lexicon.cues.unread,
					...(this.#glossary.cues?.unread ?? []),
				]
					.map((cue) => cue.trim())
					.filter((cue) => cue.length > 0),
			),
		]
		return clauses.some((clause) =>
			cues.some((cue) => this.#findPhraseSpans(clause.text, cue, scanCache).length > 0),
		)
	}

	#collectMaskedVerdictSpans(
		clauseText: string,
		fields: readonly ReadbackField[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly TextSpan[] {
		return fields.flatMap((field) => {
			const shortWord = this.#fieldShort(field.field)
			const headWord = findWord(this.#glossary.heads, formatField(field.field))
			const labels = [
				...new Set([
					field.label,
					...(shortWord === undefined ? [] : [shortWord]),
					...(headWord === undefined ? [] : [headWord]),
				]),
			]
			return labels.flatMap((labelText) => {
				const labelSpans = this.#findPhraseSpans(clauseText, labelText, scanCache)
				const valueSpans = labelSpans.flatMap((span) => {
					const tail = clauseText.slice(span.end)
					const regexLen = READBACK_VERDICT_MASK_LINK_PATTERN.exec(tail)?.[0].length ?? 0
					const customLen = this.#findCustomLinkLength(tail) ?? 0
					const linkLen = Math.max(regexLen, customLen)
					if (linkLen === 0) return []
					const valueStart = span.end + linkLen
					const afterLink = clauseText.slice(valueStart)
					return field.texts.flatMap((formatted) =>
						this.#findPhraseSpans(afterLink, formatted, scanCache)
							.filter((hit) => hit.start === 0)
							.map((hit) => ({ start: valueStart + hit.start, end: valueStart + hit.end })),
					)
				})
				return [...labelSpans, ...valueSpans]
			})
		})
	}

	#findCustomLinkLength(tail: string): number | undefined {
		const leading = tail.length - tail.trimStart().length
		const lower = tail.slice(leading).toLowerCase()
		const found = this.#forwardLinkPhrases.find(
			(link) =>
				lower.startsWith(link) &&
				(lower.length === link.length || /\s/.test(lower[link.length] ?? '')),
		)
		if (found === undefined) return undefined
		const after = tail.slice(leading + found.length)
		return leading + found.length + (after.length - after.trimStart().length)
	}

	#classifyClausePhrases<TBucket extends string>(
		clauseText: string,
		candidates: ReadonlyArray<{ readonly phrase: string; readonly bucket: TBucket }>,
		flipBucket?: (bucket: TBucket) => TBucket | undefined,
		maskedSpans: readonly TextSpan[] = [],
		scanCache?: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly TBucket[] {
		const hits = candidates.flatMap((candidate) =>
			this.#findPhraseSpans(clauseText, candidate.phrase, scanCache)
				.filter(
					(span) => !maskedSpans.some((mask) => mask.start <= span.start && mask.end >= span.end),
				)
				.map((span) => ({
					bucket: candidate.bucket,
					start: span.start,
					end: span.end,
				})),
		)
		const kept = Narrator.#filterOuterSpans(hits)
		return kept.map((hit) => {
			if (flipBucket === undefined || !hasNegationBefore(clauseText, hit.start)) {
				return hit.bucket
			}
			return flipBucket(hit.bucket) ?? hit.bucket
		})
	}

	#buildSubruleCandidates(
		ruleId: string,
		includeUnread: boolean,
	): ReadonlyArray<{ readonly phrase: string; readonly bucket: CheckState }> {
		const isBreachRule = findWord(this.#glossary.senses, ruleId) === 'breach'
		return [
			...this.#cues.met.map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachRule, phrase, 'met'),
			})),
			...this.#cues.unmet.map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachRule, phrase, 'unmet'),
			})),
			...(includeUnread
				? this.#cues.unread.map((phrase) => ({ phrase, bucket: 'unread' as const }))
				: []),
			...(isBreachRule
				? [
						{ phrase: this.#lexicon.breaches.met, bucket: 'met' as const },
						{ phrase: this.#lexicon.breaches.unmet, bucket: 'unmet' as const },
						...(includeUnread
							? [{ phrase: this.#lexicon.breaches.unread, bucket: 'unread' as const }]
							: []),
					]
				: []),
		].filter((candidate) => candidate.phrase.trim().length > 0)
	}

	#collectRuleVerdictTails(ruleId: string): readonly string[] {
		const isBreachRule = findWord(this.#glossary.senses, ruleId) === 'breach'
		const states: readonly CheckState[] = ['met', 'unmet', 'unread']
		const verdicts = states.flatMap((state) => [
			this.#ruleVerdict(ruleId, state),
			this.#lexicon.rules[state],
			this.#lexicon.verdicts[state],
			...(isBreachRule ? [this.#lexicon.breaches[state]] : []),
		])
		const templates = [
			...this.#frameTemplates('rule.settled'),
			...this.#frameTemplates('reason.rule'),
		]
		const templateTails = templates.flatMap((template) => {
			const nameIndex = template.indexOf('{{name}}')
			if (nameIndex < 0) return []
			const afterName = template.slice(nameIndex + '{{name}}'.length)
			const verdictIndex = afterName.indexOf('{{verdict}}')
			if (verdictIndex < 0) return []
			const rawPrefix = afterName.slice(0, verdictIndex)
			return verdicts.map((verdict) => collapseWhitespace(`${rawPrefix}${verdict}`).toLowerCase())
		})
		return [
			...new Set(
				[
					...templateTails,
					...verdicts,
					...this.#cues.met,
					...this.#cues.unmet,
					...this.#cues.unread,
				]
					.map((phrase) => collapseWhitespace(phrase).toLowerCase())
					.filter((phrase) => phrase.length > 0),
			),
		]
	}

	#isRuleMention(
		clauseText: string,
		nameSpan: TextSpan,
		ruleId: string,
		unitMentions: readonly ReadbackMention[],
		fields: readonly ReadbackField[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): boolean {
		const collidingFields = unitMentions.flatMap((mention) => {
			if (
				mention.start !== nameSpan.start ||
				mention.end !== nameSpan.end ||
				mention.phrase.field === undefined
			) {
				return []
			}
			const key = formatField(mention.phrase.field)
			const field = fields.find((entry) => entry.key === key)
			return field === undefined ? [] : [field]
		})
		if (collidingFields.length === 0) return true
		const tail = clauseText.slice(nameSpan.end)
		const normalizedTail = collapseWhitespace(tail.trimStart()).toLowerCase()
		const ruleTails = this.#collectRuleVerdictTails(ruleId)
		const isVerdictHead = ruleTails.some(
			(phrase) =>
				normalizedTail === phrase ||
				(normalizedTail.startsWith(phrase) &&
					!/^[\p{L}\p{N}]/u.test(normalizedTail.slice(phrase.length))),
		)
		if (isVerdictHead) return true
		const regexLen = READBACK_VERDICT_MASK_LINK_PATTERN.exec(tail)?.[0].length ?? 0
		const customLen = this.#findCustomLinkLength(tail) ?? 0
		const linkLen = Math.max(regexLen, customLen)
		if (linkLen > 0) {
			const afterLink = tail.slice(linkLen)
			const matchesFieldText = collidingFields.some((field) =>
				field.texts.some((formatted) =>
					this.#findPhraseSpans(afterLink, formatted, scanCache).some((hit) => hit.start === 0),
				),
			)
			if (matchesFieldText) return false
		}
		return true
	}

	#collectScopeSubruleBuckets(
		unit: ReadbackScope,
		clauseText: string,
		entry: { readonly id: string; readonly name: string },
		mentions: readonly ReadbackMention[],
		fields: readonly ReadbackField[],
		candidates: ReadonlyArray<{ readonly phrase: string; readonly bucket: CheckState }>,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): ReadonlyArray<readonly CheckState[]> {
		const ownLower = entry.name.trim().toLowerCase()
		const unitMentions = mentions
			.filter((mention) => mention.start >= unit.start && mention.end <= unit.end)
			.map((mention) => ({
				...mention,
				start: mention.start - unit.start,
				end: mention.end - unit.start,
			}))
		const nameSpans = unitMentions
			.filter((mention) => mention.phrase.id?.trim().toLowerCase() === ownLower)
			.filter((nameSpan) =>
				this.#isRuleMention(clauseText, nameSpan, entry.id, unitMentions, fields, scanCache),
			)
		if (nameSpans.length === 0) return []
		const otherPartSpans = unitMentions.filter(
			(mention) =>
				mention.phrase.id !== undefined && mention.phrase.id.trim().toLowerCase() !== ownLower,
		)
		const fieldSpans = unitMentions.filter((mention) => mention.phrase.field !== undefined)
		const boundaries: readonly TextSpan[] = [...otherPartSpans, ...fieldSpans]
		return nameSpans.map((nameSpan) => {
			const left = boundaries
				.filter((span) => span.end <= nameSpan.start)
				.reduce((max, span) => Math.max(max, span.end), 0)
			const right = boundaries
				.filter((span) => span.start >= nameSpan.end)
				.reduce((min, span) => Math.min(min, span.start), clauseText.length)
			const localSlice = clauseText.slice(left, right)
			const localNameSpan: TextSpan = {
				start: nameSpan.start - left,
				end: nameSpan.end - left,
			}
			const masked = [
				localNameSpan,
				...this.#collectMaskedVerdictSpans(localSlice, fields, scanCache),
			]
			return this.#classifyClausePhrases(
				localSlice,
				candidates,
				(bucket) => (bucket === 'met' ? 'unmet' : bucket === 'unmet' ? 'met' : undefined),
				masked,
				scanCache,
			)
		})
	}

	#hasSubruleContradiction(
		definition: AccountDefinition,
		account: Account,
		normalized: string,
		fields: readonly ReadbackField[],
		mentions: readonly ReadbackMention[],
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): boolean {
		const subrules = this.#collectAccountSubrules(account.lines, definition, false)
		if (subrules.length === 0) return false
		const accountNameLower = account.name.trim().toLowerCase()
		const stateByName = new Map<string, readonly CheckState[]>(
			[...new Set(subrules.map((entry) => entry.name.toLowerCase()))].map((lower) => [
				lower,
				subrules.filter((entry) => entry.name.toLowerCase() === lower).map((entry) => entry.state),
			]),
		)
		const nonAside = unitScopes.flatMap((unit, unitIndex) =>
			unit.bracket === 'aside'
				? []
				: [{ unit, text: this.#maskUnitText(normalized, unit, unitIndex, ownerOf) }],
		)
		const clauses =
			nonAside.length > 0
				? nonAside
				: unitScopes.map((unit, unitIndex) => ({
						unit,
						text: this.#maskUnitText(normalized, unit, unitIndex, ownerOf),
					}))
		const settledTemplates = this.#frameTemplates('rule.settled')
		return subrules.some((entry) => {
			const lower = entry.name.trim().toLowerCase()
			if (lower.length === 0 || lower === accountNameLower) return false
			const states = stateByName.get(entry.name.toLowerCase()) ?? []
			if (new Set(states).size !== 1) return false
			const opposite = this.#ruleVerdict(entry.id, entry.state === 'met' ? 'unmet' : 'met')
			const hasOppositeLine = settledTemplates.some((template) => {
				const oppositeLine = this.#fill(template, { name: entry.name, verdict: opposite })
				return this.#findPhraseSpans(normalized, oppositeLine, scanCache).length > 0
			})
			if (hasOppositeLine) return true
			const subruleCandidates = this.#buildSubruleCandidates(entry.id, false)
			return clauses.some((clause) =>
				this.#collectScopeSubruleBuckets(
					clause.unit,
					clause.text,
					entry,
					mentions,
					fields,
					subruleCandidates,
					scanCache,
				).some((ownBuckets) => ownBuckets.some((bucket) => bucket !== entry.state)),
			)
		})
	}

	#collectMissingFullRules(
		definition: AccountDefinition,
		result: ReasonResult | FamilyResult,
		account: Account,
		normalized: string,
		fields: readonly ReadbackField[],
		mentions: readonly ReadbackMention[],
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly FieldPath[] {
		const allSubrules = this.#collectAccountSubrules(account.lines, definition, true)
		const uniqueSubrules = allSubrules.filter(
			(entry, index) =>
				allSubrules.findIndex(
					(other) =>
						`${other.finding ?? ''}\0${other.id}` === `${entry.finding ?? ''}\0${entry.id}`,
				) === index,
		)
		const authoredPairs = collectFamilyFindings(result).flatMap((finding) => {
			if (
				finding.state !== 'met' ||
				finding.message === undefined ||
				finding.message.length === 0
			) {
				return []
			}
			const text = this.#normalizeReadback(
				finding.message
					.map((part) => (isString(part) ? part : this.value(part.field, part.actual)))
					.join(''),
			)
			return text.length === 0 ? [] : [{ id: finding.id, text }]
		})
		const authoredFindingTexts: ReadonlyMap<string, readonly string[]> = new Map(
			[...new Set(authoredPairs.map((pair) => pair.id))].map((id) => [
				id,
				authoredPairs.filter((pair) => pair.id === id).map((pair) => pair.text),
			]),
		)
		const nonAside = unitScopes.flatMap((unit, unitIndex) =>
			unit.bracket === 'aside'
				? []
				: [{ unit, text: this.#maskUnitText(normalized, unit, unitIndex, ownerOf) }],
		)
		const clauses =
			nonAside.length > 0
				? nonAside
				: unitScopes.map((unit, unitIndex) => ({
						unit,
						text: this.#maskUnitText(normalized, unit, unitIndex, ownerOf),
					}))
		const settledTemplates = this.#frameTemplates('rule.settled')
		const missingSubrules = uniqueSubrules.flatMap((entry) => {
			if (
				entry.state === 'met' &&
				entry.finding !== undefined &&
				authoredFindingTexts.has(entry.finding)
			) {
				const candidates = [
					this.#normalizeReadback(entry.text),
					...(authoredFindingTexts.get(entry.finding) ?? []),
				].filter((candidate) => candidate.length > 0)
				if (
					candidates.some(
						(candidate) => this.#findPhraseSpans(normalized, candidate, scanCache).length > 0,
					)
				) {
					return []
				}
			}
			const expectedVerdict = this.#ruleVerdict(entry.id, entry.state)
			const hasSettledLine = settledTemplates.some((template) => {
				const expectedLine = this.#fill(template, { name: entry.name, verdict: expectedVerdict })
				return (
					expectedLine.trim().length > 0 &&
					this.#findPhraseSpans(normalized, expectedLine, scanCache).length > 0
				)
			})
			if (hasSettledLine) return []
			const subruleCandidates = this.#buildSubruleCandidates(entry.id, true)
			const asserted = clauses.some((clause) =>
				this.#collectScopeSubruleBuckets(
					clause.unit,
					clause.text,
					entry,
					mentions,
					fields,
					subruleCandidates,
					scanCache,
				).some((ownBuckets) => ownBuckets.includes(entry.state)),
			)
			return asserted ? [] : [entry.id]
		})
		const hasGoalCountLine =
			'reasoning' in definition &&
			definition.reasoning === 'logical' &&
			'reasoning' in result &&
			result.reasoning === 'logical' &&
			result.success &&
			findGoalRule(definition) !== undefined
		if (!hasGoalCountLine) return missingSubrules
		const expectedCountLine = this.#normalizeReadback(this.#countLine(definition, result).text)
		const hasCountLine =
			expectedCountLine.length === 0 ||
			this.#findPhraseSpans(normalized, expectedCountLine, scanCache).length > 0
		return hasCountLine ? missingSubrules : [definition.id, ...missingSubrules]
	}

	#findDefinitionRuleName(
		definition: AccountDefinition,
		source: AccountSource,
	): string | undefined {
		const ruleId = source.rule
		if (ruleId === undefined) return undefined
		const quoteFrame = this.#lexicon.frames['value.quoted']
		if ('reasoning' in definition) {
			if (definition.reasoning !== 'logical') return undefined
			const rule = definition.rules.find((entry) => entry.id === ruleId)
			return rule === undefined ? undefined : renderName(rule, quoteFrame)
		}
		if ('passes' in definition) {
			const passes =
				source.pass === undefined
					? definition.passes
					: definition.passes.filter((entry) => entry.id === source.pass)
			const rule = passes
				.filter((entry) => entry.reasoning === 'logical')
				.flatMap((entry) => entry.rules)
				.find((entry) => entry.id === ruleId)
			return rule === undefined ? undefined : renderName(rule, quoteFrame)
		}
		if ('qualification' in definition) {
			const fromQualification = this.#findDefinitionRuleName(definition.qualification, source)
			if (fromQualification !== undefined) return fromQualification
			const rule = definition.authority?.rules.find((entry) => entry.id === ruleId)
			return rule === undefined ? undefined : renderName(rule, quoteFrame)
		}
		return undefined
	}

	#readAccountSubrule(
		line: AccountLine,
		definition: AccountDefinition,
		includeUnread: boolean,
	): ReadonlyArray<{
		readonly id: string
		readonly name: string
		readonly state: CheckState
		readonly finding?: string
		readonly text: string
	}> {
		if (line.role === 'verdict' || line.source.rule === undefined) return []
		if (
			line.state !== 'met' &&
			line.state !== 'unmet' &&
			(!includeUnread || line.state !== 'unread')
		) {
			return []
		}
		const name = this.#findDefinitionRuleName(definition, line.source)
		return name === undefined
			? []
			: [
					{
						id: line.source.rule,
						name,
						state: line.state,
						...(line.source.finding === undefined ? {} : { finding: line.source.finding }),
						text: line.text,
					},
				]
	}

	#collectAccountSubrules(
		lines: readonly AccountLine[],
		definition: AccountDefinition,
		includeUnread: boolean,
	): ReadonlyArray<{
		readonly id: string
		readonly name: string
		readonly state: CheckState
		readonly finding?: string
		readonly text: string
	}> {
		return lines.flatMap((line) => [
			...this.#readAccountSubrule(line, definition, includeUnread),
			...this.#collectAccountSubrules(line.lines, definition, includeUnread),
		])
	}

	#collectAllDefinitionRuleNames(definition: AccountDefinition): readonly string[] {
		const quoteFrame = this.#lexicon.frames['value.quoted']
		if ('reasoning' in definition) {
			if (definition.reasoning === 'logical') {
				return definition.rules.map((rule) => renderName(rule, quoteFrame))
			}
			if (definition.reasoning === 'symbolic') {
				return definition.equations.map((equation) => renderName(equation, quoteFrame))
			}
			if (definition.reasoning === 'deductive') {
				return definition.deductions.map((deduction) => renderName(deduction, quoteFrame))
			}
			return []
		}
		if ('passes' in definition) {
			return definition.passes.flatMap((pass) =>
				pass.reasoning === 'logical'
					? pass.rules.map((rule) => renderName(rule, quoteFrame))
					: pass.reasoning === 'quantitative'
						? pass.groups.flatMap((group) => [
								renderName(group, quoteFrame),
								...group.factors.map((factor) => renderName(factor, quoteFrame)),
							])
						: pass.reasoning === 'symbolic'
							? pass.equations.map((equation) => renderName(equation, quoteFrame))
							: pass.deductions.map((deduction) => renderName(deduction, quoteFrame)),
			)
		}
		if ('qualification' in definition) {
			return [
				...this.#collectAllDefinitionRuleNames(definition.qualification),
				...(definition.authority?.rules.map((rule) => renderName(rule, quoteFrame)) ?? []),
			]
		}
		return []
	}

	#collectMaskedSubruleSpans(
		clause: { readonly unitIndex: number; readonly unit: ReadbackScope; readonly text: string },
		definition: AccountDefinition,
		account: Account,
		mentions: readonly ReadbackMention[],
		fields: readonly ReadbackField[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): readonly TextSpan[] {
		const accountSubrules = this.#collectAccountSubrules(account.lines, definition, true)
		const ruleIdByName = new Map<string, string>(
			accountSubrules.map((entry) => [entry.name.trim().toLowerCase(), entry.id]),
		)
		const subruleNames = [
			...new Set([
				...accountSubrules.map((entry) => entry.name),
				...this.#collectAllDefinitionRuleNames(definition),
			]),
		]
		if (subruleNames.length === 0) return []
		const accountNameLower = account.name.trim().toLowerCase()
		const subruleSet = new Set(
			subruleNames
				.map((entry) => entry.trim().toLowerCase())
				.filter((lower) => lower.length > 0 && lower !== accountNameLower),
		)
		if (subruleSet.size === 0) return []
		const { unit, text: clauseText } = clause
		const unitMentions = mentions
			.filter((mention) => mention.start >= unit.start && mention.end <= unit.end)
			.map((mention) => ({
				...mention,
				start: mention.start - unit.start,
				end: mention.end - unit.start,
			}))
		const subruleSpans = unitMentions
			.filter(
				(mention) =>
					mention.phrase.id !== undefined && subruleSet.has(mention.phrase.id.trim().toLowerCase()),
			)
			.filter((nameSpan) => {
				const ownLower = nameSpan.phrase.id?.trim().toLowerCase() ?? ''
				const ruleId = ruleIdByName.get(ownLower) ?? nameSpan.phrase.id ?? ''
				return this.#isRuleMention(clauseText, nameSpan, ruleId, unitMentions, fields, scanCache)
			})
		const hasAccount = unitMentions.some(
			(mention) => mention.phrase.id?.trim().toLowerCase() === accountNameLower,
		)
		return subruleSpans.flatMap((nameSpan) => {
			const ownLower = nameSpan.phrase.id?.trim().toLowerCase() ?? ''
			const otherBoundaries = unitMentions.filter(
				(other) =>
					(other.start !== nameSpan.start || other.end !== nameSpan.end) &&
					(other.phrase.field !== undefined ||
						(other.phrase.id !== undefined && other.phrase.id.trim().toLowerCase() !== ownLower)),
			)
			const leftBound = otherBoundaries
				.filter((span) => span.end <= nameSpan.start)
				.reduce<TextSpan | undefined>(
					(best, span) => (best === undefined || span.end > best.end ? span : best),
					undefined,
				)
			const right = otherBoundaries
				.filter((span) => span.start >= nameSpan.end)
				.reduce((min, span) => Math.min(min, span.start), clauseText.length)
			const left = leftBound === undefined ? (hasAccount ? nameSpan.start : 0) : nameSpan.start
			return [{ start: left, end: right }]
		})
	}

	#collectScopeNumberMatches(
		clauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		numbers: readonly ReadNumber[],
		ownerOf: Int32Array,
	): ReadonlyArray<{
		readonly clause: { readonly unit: ReadbackScope; readonly text: string }
		readonly value: number
		readonly offset: number
	}> {
		return clauses.flatMap((clause) =>
			numbers.flatMap((entry) =>
				entry.value !== undefined && ownerOf[entry.start] === clause.unitIndex
					? [{ clause, value: entry.value, offset: entry.start - clause.unit.start }]
					: [],
			),
		)
	}

	#readRefusedPolarity(
		definition: AccountDefinition,
		verdictClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		fields: readonly ReadbackField[],
		numbers: readonly ReadNumber[],
		ownerOf: Int32Array,
		refusedStem: string,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): ReadbackPolarity {
		const hasExpected =
			this.#hasRefusalCue(topLevelClauses, refusedStem, scanCache) ||
			topLevelClauses.some(
				(clause) => this.#findPhraseSpans(clause.text, this.#lexicon.missing, scanCache).length > 0,
			)
		const goal =
			'reasoning' in definition && definition.reasoning === 'logical'
				? findGoalRule(definition)
				: undefined
		const isBreachGoal = goal !== undefined && findWord(this.#glossary.senses, goal.id) === 'breach'
		const positiveWords = [
			this.#lexicon.verdicts.met,
			this.#lexicon.verdicts.unmet,
			...(isBreachGoal
				? [
						this.#lexicon.breaches.met,
						this.#lexicon.breaches.unmet,
						'triggered',
						'not triggered',
						'is triggered',
						'is not triggered',
						'breached',
						'violated',
						'exceeded',
						'cleared',
					]
				: []),
			...Object.values(this.#lexicon.eligibilities),
			...Object.values(this.#lexicon.statuses),
			...this.#lexicon.cues.approved,
			...this.#lexicon.cues.denied,
			'holds',
			'does not hold',
		].filter((word) => word.length > 0)
		const hasPositiveWord = verdictClauses.some((clause) => {
			if (this.#hasRefusalCue([clause], refusedStem, scanCache)) return false
			const maskedSpans = this.#collectMaskedVerdictSpans(clause.text, fields, scanCache)
			return positiveWords.some((word) =>
				this.#findPhraseSpans(clause.text, word, scanCache).some(
					(span) => !maskedSpans.some((mask) => mask.start <= span.start && mask.end >= span.end),
				),
			)
		})
		const hasNumericClaim =
			(('reasoning' in definition &&
				(definition.reasoning === 'quantitative' || definition.reasoning === 'symbolic')) ||
				(!('reasoning' in definition) && 'lines' in definition)) &&
			verdictClauses.some(
				(clause) =>
					!this.#hasRefusalCue([clause], refusedStem, scanCache) &&
					!hasNegationBefore(clause.text, clause.text.length) &&
					numbers.some(
						(entry) => entry.value !== undefined && ownerOf[entry.start] === clause.unitIndex,
					),
			)
		const derivedStems = [
			this.line('result.derived', { count: '' }).trim(),
			...(this.#register !== 'standard' || this.#explicitCounts.has('result.derived')
				? Object.values(this.#lexicon.counts['result.derived'])
						.map((template) => this.#fill(template, { count: '' }).trim())
						.filter((stem) => stem.length > 0)
				: []),
		]
		const hasDerivedClaim =
			'reasoning' in definition &&
			definition.reasoning === 'deductive' &&
			verdictClauses.some(
				(clause) =>
					!this.#hasRefusalCue([clause], refusedStem, scanCache) &&
					derivedStems.some(
						(stem) => this.#findPhraseSpans(clause.text, stem, scanCache).length > 0,
					),
			)
		const hasRival = hasPositiveWord || hasNumericClaim || hasDerivedClaim
		return combineReadbackPolarity(hasExpected, hasRival)
	}

	#mapCueBucket(isBreachGoal: boolean, phrase: string, bucket: CheckState): CheckState {
		if (!isBreachGoal) return bucket
		const lower = phrase.trim().toLowerCase()
		if (lower === 'breached' || lower === 'exceeded' || lower === 'violated') return 'met'
		if (lower === 'cleared') return 'unmet'
		return bucket
	}

	#readLogicalPolarity(
		definition: LogicalDefinition,
		result: LogicalResult,
		account: Account,
		verdictClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		fields: readonly ReadbackField[],
		mentions: readonly ReadbackMention[],
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
		normalized: string,
		refusedStem: string,
		childNames: readonly string[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): ReadbackPolarity {
		const goal = findGoalRule(definition)
		const goalResult =
			goal === undefined ? undefined : result.rules.find((entry) => entry.id === goal.id)
		if (goalResult === undefined) {
			const metCount = result.rules.filter((entry) => entry.state === 'met').length
			const totalCount = result.rules.length
			const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem, scanCache)
			const summaryCandidates = unitScopes.flatMap((unit, unitIndex) => {
				const text = this.#maskUnitText(normalized, unit, unitIndex, ownerOf)
				const ownsField = mentions.some(
					(mention) => mention.phrase.field !== undefined && ownerOf[mention.start] === unitIndex,
				)
				const mentionsChild = childNames.some(
					(child) => this.#findPhraseSpans(text, child, scanCache).length > 0,
				)
				return ownsField || mentionsChild ? [] : [{ unitIndex, unit, text }]
			})
			const summaryScopes = summaryCandidates.length > 0 ? summaryCandidates : verdictClauses
			const clauseNumbers = summaryScopes.map((clause) => ({
				clause,
				matches: this.#scanReadbackNumbers(clause.text).flatMap((entry) =>
					entry.value === undefined ? [] : [{ value: entry.value, start: entry.start }],
				),
			}))
			const hasExpected = clauseNumbers.some(({ clause, matches }) =>
				matches.some(
					(match) =>
						matchesTolerance(match.value, metCount) && !hasNegationBefore(clause.text, match.start),
				),
			)
			const hasNegated = clauseNumbers.some(({ clause, matches }) =>
				matches.some((match) => hasNegationBefore(clause.text, match.start)),
			)
			const hasFlippedCount =
				metCount === 0
					? (!hasExpected &&
							clauseNumbers.some(({ matches }) => matches.some((match) => match.value > 0))) ||
						clauseNumbers.some(({ matches }) =>
							matches.some(
								(match) => match.value > 0 && !matchesTolerance(match.value, totalCount),
							),
						)
					: clauseNumbers.some(({ clause, matches }) => {
							if (matches.length === 0) return false
							const hasExpectedMatch = matches.some(
								(match) =>
									matchesTolerance(match.value, metCount) &&
									!hasNegationBefore(clause.text, match.start),
							)
							return !hasExpectedMatch && matches.some((match) => match.value === 0)
						})
			const hasRival =
				hasRefusal ||
				hasNegated ||
				hasFlippedCount ||
				this.#hasSubruleContradiction(
					definition,
					account,
					normalized,
					fields,
					mentions,
					unitScopes,
					ownerOf,
					scanCache,
				)
			return combineReadbackPolarity(hasExpected, hasRival)
		}
		const isBreachGoal = goal !== undefined && findWord(this.#glossary.senses, goal.id) === 'breach'
		const rawLexiconCandidates: ReadonlyArray<{
			readonly phrase: string
			readonly bucket: CheckState
		}> = [
			{ phrase: this.#lexicon.verdicts.met, bucket: 'met' },
			{ phrase: this.#lexicon.verdicts.unmet, bucket: 'unmet' },
			{ phrase: this.#lexicon.verdicts.unread, bucket: 'unread' },
			{ phrase: this.#lexicon.rules.met, bucket: 'met' },
			{ phrase: this.#lexicon.rules.unmet, bucket: 'unmet' },
			{ phrase: this.#lexicon.rules.unread, bucket: 'unread' },
			...(isBreachGoal && this.#register !== 'standard'
				? ([
						{ phrase: this.#lexicon.breaches.met, bucket: 'met' },
						{ phrase: this.#lexicon.breaches.unmet, bucket: 'unmet' },
						{ phrase: this.#lexicon.breaches.unread, bucket: 'unread' },
					] as const)
				: []),
			{ phrase: refusedStem, bucket: 'unread' },
			...this.#lexicon.cues.met.map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachGoal, phrase, 'met'),
			})),
			...this.#lexicon.cues.unmet.map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachGoal, phrase, 'unmet'),
			})),
			...this.#lexicon.cues.unread.map((phrase) => ({ phrase, bucket: 'unread' as const })),
			...(this.#glossary.cues?.met ?? []).map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachGoal, phrase, 'met'),
			})),
			...(this.#glossary.cues?.unmet ?? []).map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachGoal, phrase, 'unmet'),
			})),
			...(this.#glossary.cues?.unread ?? []).map((phrase) => ({
				phrase,
				bucket: 'unread' as const,
			})),
		]
		const lexiconCandidates = rawLexiconCandidates.filter((entry) => entry.phrase.trim().length > 0)
		const rawFallbackCandidates: ReadonlyArray<{
			readonly phrase: string
			readonly bucket: CheckState
		}> = [
			...lexiconCandidates,
			...this.#cues.met.map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachGoal, phrase, 'met'),
			})),
			...this.#cues.unmet.map((phrase) => ({
				phrase,
				bucket: this.#mapCueBucket(isBreachGoal, phrase, 'unmet'),
			})),
			...this.#cues.unread.map((phrase) => ({ phrase, bucket: 'unread' as const })),
		]
		const fallbackCandidates = rawFallbackCandidates.filter(
			(entry) => entry.phrase.trim().length > 0,
		)
		const verdictUnitIndices = new Set(verdictClauses.map((clause) => clause.unitIndex))
		const sectionTexts = new Set(
			account.lines
				.filter((line) => line.role === 'step')
				.flatMap((line) => {
					const normStep = this.#normalizeReadback(line.text)
					const stepUnits = this.#collectReadbackUnitScopes(extractReadbackScopes(normStep))
					const stepOwner = this.#buildScopeOwnerLookup(stepUnits, normStep.length)
					return stepUnits
						.map((unit, unitIndex) => ({ unit, unitIndex }))
						.filter(({ unit }) => unit.bracket !== 'aside')
						.map(({ unit, unitIndex }) =>
							this.#maskUnitText(normStep, unit, unitIndex, stepOwner)
								.trim()
								.replace(/[.!?]+$/, '')
								.toLowerCase(),
						)
				})
				.filter((text) => text.length > 0),
		)
		const buckets = topLevelClauses.flatMap((clause) => {
			if (
				sectionTexts.has(
					clause.text
						.trim()
						.replace(/[.!?]+$/, '')
						.toLowerCase(),
				)
			) {
				return []
			}
			const candidates = verdictUnitIndices.has(clause.unitIndex)
				? fallbackCandidates
				: lexiconCandidates
			const maskedSpans = [
				...this.#collectMaskedVerdictSpans(clause.text, fields, scanCache),
				...this.#collectMaskedSubruleSpans(
					clause,
					definition,
					account,
					mentions,
					fields,
					scanCache,
				),
			]
			return this.#classifyClausePhrases(
				clause.text,
				candidates,
				(bucket) => (bucket === 'met' ? 'unmet' : bucket === 'unmet' ? 'met' : undefined),
				maskedSpans,
				scanCache,
			)
		})
		const hasExpected = buckets.includes(goalResult.state)
		const hasRival =
			buckets.some((bucket) => bucket !== goalResult.state) ||
			this.#hasSubruleContradiction(
				definition,
				account,
				normalized,
				fields,
				mentions,
				unitScopes,
				ownerOf,
				scanCache,
			)
		return combineReadbackPolarity(hasExpected, hasRival)
	}

	#readNumericVerdictPolarity(
		definition: AccountDefinition,
		total: number,
		verdictClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		numbers: readonly ReadNumber[],
		ownerOf: Int32Array,
		refusedStem: string,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): ReadbackPolarity {
		const unit = findWord(this.#glossary.values, definition.id)
		const formatted = this.#writeNumber(unit, total)
		const formattedNumbers = this.#scanReadbackNumbers(formatted).flatMap((entry) =>
			entry.value === undefined ? [] : [entry.value],
		)
		const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem, scanCache)
		const verdictMatches = this.#collectScopeNumberMatches(verdictClauses, numbers, ownerOf)
		const targetMatches = verdictMatches.filter(
			(match) =>
				matchesTolerance(match.value, total) ||
				formattedNumbers.some((formattedValue) => matchesTolerance(match.value, formattedValue)),
		)
		const hasExpected =
			targetMatches.some((match) => !hasNegationBefore(match.clause.text, match.offset)) ||
			verdictClauses.some((clause) =>
				this.#findPhraseSpans(clause.text, formatted, scanCache).some(
					(span) =>
						!hasNegationBefore(clause.text, span.start) &&
						(total <= 0 ||
							!READBACK_NEGATIVE_PREFIX_PATTERN.test(clause.text.slice(0, span.start))) &&
						(!(total < 0) || /[-−]/.test(clause.text.slice(Math.max(0, span.start - 2), span.end))),
				),
			)
		const hasNegated = verdictMatches.some((match) =>
			hasNegationBefore(match.clause.text, match.offset),
		)
		const hasSignFlip =
			total !== 0 &&
			verdictMatches.some(
				(match) =>
					matchesTolerance(match.value, -total) ||
					formattedNumbers.some(
						(formattedValue) =>
							formattedValue !== 0 && matchesTolerance(match.value, -formattedValue),
					),
			)
		return combineReadbackPolarity(hasExpected, hasRefusal || hasNegated || hasSignFlip)
	}

	#readSymbolicPolarity(
		result: SymbolicResult,
		clauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		numbers: readonly ReadNumber[],
		ownerOf: Int32Array,
		refusedStem: string,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): ReadbackPolarity {
		const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem, scanCache)
		const outcomes = Object.entries(result.solutions).map(([target, value]) => {
			const label = this.label(target)
			const matchedClauses = clauses.filter(
				(clause) => this.#findPhraseSpans(clause.text, label, scanCache).length > 0,
			)
			const scoped = matchedClauses.length > 0 ? matchedClauses : clauses
			const formatted = this.value(target, value)
			const formattedNumbers = this.#scanReadbackNumbers(formatted).flatMap((entry) =>
				entry.value === undefined ? [] : [entry.value],
			)
			const scopedMatches = this.#collectScopeNumberMatches(scoped, numbers, ownerOf)
			const matched = scopedMatches.some(
				(match) =>
					(matchesTolerance(match.value, value) ||
						formattedNumbers.some((formattedValue) =>
							matchesTolerance(match.value, formattedValue),
						)) &&
					!hasNegationBefore(match.clause.text, match.offset),
			)
			const negated = scopedMatches.some((match) =>
				hasNegationBefore(match.clause.text, match.offset),
			)
			const flipped =
				value !== 0 &&
				scopedMatches.some(
					(match) =>
						matchesTolerance(match.value, -value) ||
						formattedNumbers.some(
							(formattedValue) =>
								formattedValue !== 0 && matchesTolerance(match.value, -formattedValue),
						),
				)
			return { matched, rival: negated || flipped }
		})
		const hasExpected = outcomes.length > 0 && outcomes.every((entry) => entry.matched)
		const hasPartial = outcomes.some((entry) => entry.matched)
		const hasRival = hasRefusal || outcomes.some((entry) => entry.rival)
		return combineReadbackPolarity(hasExpected || (hasPartial && hasRival), hasRival)
	}

	#readDeductivePolarity(
		result: DeductiveResult,
		account: Account,
		normalized: string,
		verdictClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		numbers: readonly ReadNumber[],
		ownerOf: Int32Array,
		refusedStem: string,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): ReadbackPolarity {
		const hasRefusal = this.#hasRefusalCue(topLevelClauses, refusedStem, scanCache)
		const proved = result.proof !== undefined && result.derived.length === 1
		if (proved) {
			const expectedText = account.lines[0]?.text ?? ''
			const hasExpected = verdictClauses.some((clause) => {
				const rawClause = normalized.slice(clause.unit.start, clause.unit.end)
				return this.#findPhraseSpans(rawClause, expectedText, scanCache).some(
					(span) => !hasNegationBefore(rawClause, span.start),
				)
			})
			const hasNegated = verdictClauses.some(
				(clause) =>
					hasNegationBefore(clause.text, clause.text.length) &&
					!hasNegationBefore(expectedText, expectedText.length),
			)
			return combineReadbackPolarity(hasExpected, hasRefusal || hasNegated)
		}
		const expectedCount = result.derived.length
		const verdictMatches = this.#collectScopeNumberMatches(verdictClauses, numbers, ownerOf)
		const hasExpected = verdictMatches.some(
			(match) =>
				matchesTolerance(match.value, expectedCount) &&
				!hasNegationBefore(match.clause.text, match.offset),
		)
		const hasNegated = verdictMatches.some((match) =>
			hasNegationBefore(match.clause.text, match.offset),
		)
		const hasFlippedCount = verdictMatches.some(
			(match) =>
				(expectedCount > 0 && match.value === 0) || (expectedCount === 0 && match.value > 0),
		)
		return combineReadbackPolarity(hasExpected, hasRefusal || hasNegated || hasFlippedCount)
	}

	#readQualificationPolarity(
		definition: FamilyQualification,
		result: FamilyQualificationResult,
		account: Account,
		verdictClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		fields: readonly ReadbackField[],
		mentions: readonly ReadbackMention[],
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
		normalized: string,
		refusedStem: string,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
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
			this.#classifyClausePhrases(
				clause.text,
				candidates,
				(bucket) =>
					bucket === 'eligible' ? 'ineligible' : bucket === 'ineligible' ? 'eligible' : undefined,
				this.#collectMaskedVerdictSpans(clause.text, fields, scanCache),
				scanCache,
			),
		)
		const hasExpected = buckets.includes(expectedKey)
		const hasRival =
			buckets.some((bucket) => bucket !== expectedKey) ||
			this.#hasRefusalCue(topLevelClauses, refusedStem, scanCache) ||
			this.#hasSubruleContradiction(
				definition,
				account,
				normalized,
				fields,
				mentions,
				unitScopes,
				ownerOf,
				scanCache,
			)
		return combineReadbackPolarity(hasExpected, hasRival)
	}

	#readProgramPolarity(
		definition: FamilyProgram,
		result: FamilyProgramResult,
		account: Account,
		verdictClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		topLevelClauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		clauses: ReadonlyArray<{
			readonly unitIndex: number
			readonly unit: ReadbackScope
			readonly text: string
		}>,
		fields: readonly ReadbackField[],
		mentions: readonly ReadbackMention[],
		unitScopes: readonly ReadbackScope[],
		ownerOf: Int32Array,
		normalized: string,
		refusedStem: string,
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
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
			this.#classifyClausePhrases(
				clause.text,
				statusCandidates,
				(bucket) =>
					bucket === 'eligible' ? 'ineligible' : bucket === 'ineligible' ? 'eligible' : undefined,
				this.#collectMaskedVerdictSpans(clause.text, fields, scanCache),
				scanCache,
			),
		)
		const dispositionRival =
			result.disposition === undefined
				? false
				: this.#hasDispositionContradiction(result.disposition, clauses, fields, scanCache)
		const hasExpected = statusBuckets.includes(expectedStatus)
		const hasRival =
			statusBuckets.some((bucket) => bucket !== expectedStatus) ||
			dispositionRival ||
			this.#hasRefusalCue(topLevelClauses, refusedStem, scanCache) ||
			this.#hasSubruleContradiction(
				definition,
				account,
				normalized,
				fields,
				mentions,
				unitScopes,
				ownerOf,
				scanCache,
			)
		return combineReadbackPolarity(hasExpected, hasRival)
	}

	#hasDispositionContradiction(
		expectedDisposition: string,
		clauses: ReadonlyArray<{ readonly text: string }>,
		fields: readonly ReadbackField[],
		scanCache: Map<
			string,
			{
				readonly starts: readonly number[]
				readonly ends: readonly number[]
				readonly lowers: readonly string[]
				readonly byWord: ReadonlyMap<string, readonly number[]>
			}
		>,
	): boolean {
		const candidates: ReadonlyArray<{ readonly phrase: string; readonly bucket: string }> = [
			{ phrase: this.#lexicon.dispositions.approved, bucket: 'approved' },
			{ phrase: this.#lexicon.dispositions.denied, bucket: 'denied' },
			{ phrase: this.#lexicon.dispositions.submitted, bucket: 'submitted' },
			...this.#lexicon.cues.approved.map((phrase) => ({ phrase, bucket: 'approved' })),
			...this.#lexicon.cues.denied.map((phrase) => ({ phrase, bucket: 'denied' })),
			...this.#lexicon.cues.submitted.map((phrase) => ({ phrase, bucket: 'submitted' })),
		].filter((entry) => entry.phrase.trim().length > 0)
		const buckets = clauses.flatMap((clause) =>
			this.#classifyClausePhrases(
				clause.text,
				candidates,
				(bucket) =>
					bucket === 'approved' ? 'denied' : bucket === 'denied' ? 'approved' : undefined,
				this.#collectMaskedVerdictSpans(clause.text, fields, scanCache),
				scanCache,
			),
		)
		return buckets.some((bucket) => bucket !== expectedDisposition)
	}

	#resolveUnitStripPattern(unit: string): RegExp {
		const cached = Narrator.#UNIT_STRIP_CACHE.get(unit)
		if (cached !== undefined) return cached
		if (Narrator.#UNIT_STRIP_CACHE.size >= 256) Narrator.#UNIT_STRIP_CACHE.clear()
		const compiled = new RegExp(`^\\s*${unit}s?\\b`, 'i')
		Narrator.#UNIT_STRIP_CACHE.set(unit, compiled)
		return compiled
	}

	#resolveNumberFormat(
		locale: string,
		format: Readonly<Intl.NumberFormatOptions>,
	): Intl.NumberFormat {
		const parts = Object.entries(format)
			.filter((entry) => entry[1] !== undefined)
			.sort((left, right) => left[0].localeCompare(right[0]))
			.map(([key, value]) => `${key}=${String(value)}`)
			.join('&')
		const cacheKey = `${locale}\0${parts}`
		const cached = Narrator.#NUMBER_FORMAT_CACHE.get(cacheKey)
		if (cached !== undefined) return cached
		if (Narrator.#NUMBER_FORMAT_CACHE.size >= 256) Narrator.#NUMBER_FORMAT_CACHE.clear()
		const created = new Intl.NumberFormat(locale, format)
		Narrator.#NUMBER_FORMAT_CACHE.set(cacheKey, created)
		return created
	}

	#resolvePluralRules(locale: string): Intl.PluralRules {
		const cached = Narrator.#PLURAL_RULES_CACHE.get(locale)
		if (cached !== undefined) return cached
		if (Narrator.#PLURAL_RULES_CACHE.size >= 64) Narrator.#PLURAL_RULES_CACHE.clear()
		const created = new Intl.PluralRules(locale)
		Narrator.#PLURAL_RULES_CACHE.set(locale, created)
		return created
	}

	#resolveListFormat(locale: string, type: 'conjunction' | 'disjunction'): Intl.ListFormat {
		const cacheKey = `${locale}\0${type}`
		const cached = Narrator.#LIST_FORMAT_CACHE.get(cacheKey)
		if (cached !== undefined) return cached
		if (Narrator.#LIST_FORMAT_CACHE.size >= 128) Narrator.#LIST_FORMAT_CACHE.clear()
		const created = new Intl.ListFormat(locale, { type })
		Narrator.#LIST_FORMAT_CACHE.set(cacheKey, created)
		return created
	}
}
