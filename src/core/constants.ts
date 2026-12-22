import type {
	AccountRole,
	AgreementKey,
	AgreementNumber,
	BoundRelation,
	CountKey,
	DeclarationForm,
	FieldStatus,
	FrameName,
	FramePool,
	GlossaryGap,
	InterpretErrorCode,
	InterpretStage,
	Lexicon,
	LexiconInput,
	LinkKey,
	NarratorRegister,
	NumberForeign,
	NumberUnreadable,
	NumberRefusalReason,
	ProseKey,
	ProseLayout,
	ProseRelation,
	ProvenanceCategory,
	QuantityDimension,
	QuantityUnit,
	ReadbackBracket,
	ReadbackPolarity,
	ReadbackRole,
	RuleSense,
} from './types.js'

// Frozen default data for the interprets module — the sole home for its
// module-scope literal defaults. Every vocabulary map here is intentionally
// neutral and small: domain worldview (insurance verbs, en-US misspelling
// corrections, business domains) is the caller's business, supplied through
// options rather than baked in here.

/**
 * Names the default `floor` for `createInterpret` and `matchRecipe`, 0.3 — the
 * minimum intent confidence a recipe match, or the classified intent itself, must
 * clear.
 */
export const DEFAULT_INTERPRET_FLOOR = 0.3

/** Names the default `history` cap for an `InterpretContext`'s `previous()` ring buffer, 0 (carry is opt-in). */
export const DEFAULT_INTERPRET_HISTORY = 0

/** Lists the `NumberRefusalReason` values that contest a field and contract prior carried values. */
export const CONTESTED_REFUSAL_REASONS: readonly NumberRefusalReason[] = Object.freeze([
	'conflict',
	'correction',
	'negation',
	'tie',
	'dimension',
	'part',
] as const)

/** Names the confidence assigned to an exact keyword-proximity entity match, 1. */
export const CONFIDENCE_EXACT = 1

/** Names the confidence assigned to an exact alias-phrase entity match, 0.9. */
export const CONFIDENCE_ALIAS = 0.9

/**
 * Names the confidence assigned when a single entity mapping collects every extracted
 * number, 0.9.
 */
export const CONFIDENCE_COLLECT = 0.9

/** Names the confidence assigned to a same-domain carried-over field, 0.7. */
export const CONFIDENCE_CARRIED = 0.7

/** Names the confidence assigned to an entity an amendment supplies, 1. */
export const CONFIDENCE_PROPOSED = 1

/** Names the confidence assigned to a default the door filled, 1. */
export const CONFIDENCE_DEFAULT = 1

/** Names the most a computed field may be trusted, 0.9: its inputs can only lower it. */
export const CONFIDENCE_COMPUTED = 0.9

/**
 * Holds what ends a clause: closing punctuation, a comma or dot no digit follows, a newline, and
 * a joining word. A colon stays inside, because "rate: 6" says one thing.
 *
 * @remarks
 * Carries the global flag, so every call site builds a fresh `RegExp` from it.
 */
export const CLAUSE_BREAK_PATTERN = /[!?;\n]|[.,](?!\d)|\b(?:and|but|while|though|although)\b/gi

/**
 * Holds what marks a clause-local negation cue for entity anchoring and read-back verification.
 *
 * @remarks
 * Carries the global flag, so every call site builds a fresh `RegExp` from it.
 */
export const NEGATION_PATTERN = /\b(?:not|no|never|neither|nor|cannot)\b|n['’]t\b/gi

/**
 * Holds the digit-only pattern for `extractNumbers`: an optional currency prefix, grouped digits,
 * an optional decimal fraction, and an optional trailing `%`.
 *
 * @remarks
 * Carries the global flag, so every call site builds a fresh `RegExp` from
 * `.source` / `.flags` (mirrors the core-root `PLACEHOLDER_PATTERN` pattern)
 * rather than sharing this instance's mutable `lastIndex` across scans.
 */
export const NUMBER_PATTERN = /(?:\$\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*%?/g

/**
 * Holds the neutral built-in contraction expansions for `Normalizer`. Callers extend or replace
 * this map through `NormalizerOptions`.
 */
export const DEFAULT_CONTRACTIONS: Readonly<Record<string, string>> = Object.freeze({
	"can't": 'cannot',
	"won't": 'will not',
	"it's": 'it is',
	"don't": 'do not',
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
	"mustn't": 'must not',
	"mightn't": 'might not',
	"needn't": 'need not',
	"i'm": 'i am',
	"you're": 'you are',
	"we're": 'we are',
	"they're": 'they are',
	"i've": 'i have',
	"you've": 'you have',
	"we've": 'we have',
	"they've": 'they have',
	"i'll": 'i will',
	"you'll": 'you will',
	"he'll": 'he will',
	"she'll": 'she will',
	"it'll": 'it will',
	"we'll": 'we will',
	"they'll": 'they will',
	"that'll": 'that will',
	"there'll": 'there will',
	"who'll": 'who will',
	"what'll": 'what will',
	"shan't": 'shall not',
	"let's": 'let us',
})

/** Maps general English speech-act verbs to the eleven canonical {@link Extractor} action names. */
export const DEFAULT_ACTIONS: Readonly<Record<string, string>> = Object.freeze({
	calculate: 'calculate',
	compute: 'calculate',
	estimate: 'calculate',
	quote: 'quote',
	check: 'check',
	verify: 'check',
	validate: 'check',
	audit: 'check',
	inspect: 'check',
	evaluate: 'evaluate',
	assess: 'evaluate',
	determine: 'evaluate',
	review: 'evaluate',
	qualify: 'qualify',
	eligible: 'qualify',
	eligibility: 'qualify',
	create: 'create',
	make: 'create',
	build: 'create',
	start: 'create',
	update: 'update',
	change: 'update',
	modify: 'update',
	adjust: 'update',
	remove: 'remove',
	delete: 'remove',
	drop: 'remove',
	find: 'find',
	lookup: 'find',
	search: 'find',
	get: 'find',
	show: 'find',
	compare: 'compare',
	explain: 'explain',
	describe: 'explain',
	why: 'explain',
})

/** Maps each canonical {@link Extractor} action name to its capitalized prompt display verb. */
export const DEFAULT_VERBS: Readonly<Record<string, string>> = Object.freeze({
	calculate: 'Calculate',
	quote: 'Quote',
	check: 'Check',
	evaluate: 'Evaluate',
	qualify: 'Qualify',
	create: 'Create',
	update: 'Update',
	remove: 'Remove',
	find: 'Find',
	compare: 'Compare',
	explain: 'Explain',
})

/**
 * Holds the general words a `Narrator` merges an override over: complete, in English, and with
 * no domain's noun.
 */
export const DEFAULT_LEXICON: Lexicon = Object.freeze({
	comparisons: Object.freeze({
		equals: Object.freeze({ holds: 'is', fails: 'is not' }),
		not: Object.freeze({ holds: 'is not', fails: 'is' }),
		above: Object.freeze({ holds: 'is more than', fails: 'is not more than' }),
		below: Object.freeze({ holds: 'is less than', fails: 'is not less than' }),
		from: Object.freeze({ holds: 'is at least', fails: 'is less than' }),
		to: Object.freeze({ holds: 'is at most', fails: 'is more than' }),
		any: Object.freeze({ holds: 'is one of', fails: 'is not one of' }),
		none: Object.freeze({ holds: 'is not one of', fails: 'is one of' }),
		between: Object.freeze({ holds: 'is in the range', fails: 'is outside the range' }),
		outside: Object.freeze({ holds: 'is outside the range', fails: 'is in the range' }),
	}),
	checks: Object.freeze({ met: 'met', unmet: 'not met', unread: 'not known' }),
	rules: Object.freeze({
		met: 'applies',
		unmet: 'does not apply',
		unread: 'cannot be decided',
	}),
	breaches: Object.freeze({
		met: 'applies',
		unmet: 'does not apply',
		unread: 'cannot be decided',
	}),
	verdicts: Object.freeze({
		met: 'holds',
		unmet: 'does not hold',
		unread: 'cannot be decided',
	}),
	aggregations: Object.freeze({
		sum: 'Total',
		product: 'Product',
		average: 'Average',
		minimum: 'Lowest',
		maximum: 'Highest',
	}),
	faults: Object.freeze({
		type: 'not a value that can be used',
		missing: 'not known',
		constraint: 'not a value that is allowed',
		variant: 'in none of the allowed forms',
		oneOf: 'not in exactly one of the allowed forms',
		extra: 'not expected',
		hidden: 'hidden and cannot be read',
	}),
	expected: Object.freeze({
		string: 'text',
		date: 'a date',
		number: 'a number',
		integer: 'a whole number',
		boolean: 'true or false',
		null: 'none',
		literal: 'one of its allowed values',
		array: 'a list',
		object: 'a record',
		union: 'one of its allowed forms',
		json: 'plain data',
		shape: 'a shape description',
		function: 'a function',
		undefined: 'absent',
	}),
	received: Object.freeze({
		array: 'a list',
		object: 'a record',
		instance: 'a special object',
		function: 'a function',
	}),
	constraints: Object.freeze({
		min: 'at least {{limit}}',
		over: 'more than {{limit}}',
		max: 'at most {{limit}}',
		under: 'less than {{limit}}',
		pattern: 'in the expected form',
		date: 'a valid date',
		integer: 'a whole number',
	}),
	lengths: Object.freeze({
		min: 'a length of at least {{limit}}',
		max: 'a length of at most {{limit}}',
	}),
	operations: Object.freeze({
		add: '{{left}} + {{right}}',
		subtract: '{{left}} - {{right}}',
		multiply: '{{left}} × {{right}}',
		divide: '{{left}} ÷ {{right}}',
		percentage: '{{right}}% of {{left}}',
		minimum: 'the lower of {{left}} and {{right}}',
		maximum: 'the higher of {{left}} and {{right}}',
		average: 'the average of {{left}} and {{right}}',
		power: '{{left}} to the power of {{right}}',
		round: '{{left}} rounded to a whole number',
		ceil: '{{left}} rounded up to a whole number',
		floor: '{{left}} rounded down to a whole number',
		abs: 'the absolute value of {{left}}',
	}),
	transforms: Object.freeze({
		add: 'plus {{operand}}',
		subtract: 'minus {{operand}}',
		multiply: 'times {{operand}}',
		divide: 'divided by {{operand}}',
		percentage: '{{operand}}% of it',
		minimum: 'the lower of it and {{operand}}',
		maximum: 'the higher of it and {{operand}}',
		average: 'averaged with {{operand}}',
		power: 'to the power of {{operand}}',
		round: 'rounded to a whole number',
		ceil: 'rounded up to a whole number',
		floor: 'rounded down to a whole number',
		abs: 'without its sign',
	}),
	refusals: Object.freeze({
		before: '{{text}} was not taken, because the way it is written makes it uncertain',
		after: '{{text}} was not taken, because what comes after it makes it uncertain',
		unreadable: '{{text}} was not taken, because it could not be read as an exact number',
		tie: '{{text}} was not taken, because it is not clear which number goes with which value',
		conflict:
			'{{text}} was not taken, because the text gives more than one number for the same value',
		correction: '{{text}} was not taken, because the text may be correcting or replacing it',
		negation: '{{text}} was not taken, because the same part of the text holds a negation',
		unanchored: '{{text}} was not taken, because it could not be tied to a value',
		collection: '{{text}} was not taken, because another number in the same list was not',
		dimension: '{{text}} was not taken, because its unit does not match the expected measure',
		part: '{{text}} was not taken, because it names only part of a combined quantity',
	}),
	neighbors: Object.freeze({
		before: '{{text}} was not taken, because {{word}} comes before it and makes it uncertain',
		after: '{{text}} was not taken, because {{word}} follows it and makes it uncertain',
	}),
	unreadables: Object.freeze({
		undeclared: 'it is not written as a plain number',
		fraction: 'it is a fraction',
		'foreign currency': 'it is in a currency unit other than dollars',
		grouping: 'its digits are grouped in a way that could mean two numbers',
		signed: 'it carries a sign',
		shorthand: 'it is written in shorthand',
		spoken: 'it is written the way it is spoken',
		joined: 'its words can be joined in more than one way',
		frequency: 'it says how often, not how many',
		loose: 'it is not an exact amount',
		range: 'it is part of a range or a choice',
		dimensions: 'it is part of a set of dimensions',
		overflow: 'it is too large to hold exactly',
		precision: 'it has more decimal places than can be kept',
	}),
	causes: Object.freeze({
		definition: 'has a part missing or written in a form that cannot be used',
		required: 'had to apply and did not',
		source: 'has no entry for the value it read',
		value: 'did not give a finite number',
		operator: 'uses an operation that is not known',
		supplied: 'was given a value that only its rules can set',
		conflict: 'gives a second value for something already decided',
		order: 'decides something that another rule had taken as not decided',
		comparison: 'compares what a rule decides in a way that cannot be answered',
		depth: 'did not settle in the passes it was allowed',
		unsolved: 'could not be solved',
		thrown: 'failed while it ran',
		malformed: 'rests on a result that cannot be used',
		unread: 'could not read a value that the run itself supplies',
		silent: 'failed and gave no reason',
	}),
	eligibilities: Object.freeze({
		eligible: 'eligible',
		ineligible: 'not eligible',
		referral: 'referred for review',
	}),
	effects: Object.freeze({
		restriction: 'Restriction',
		referral: 'Referral',
		condition: 'Condition',
		notice: 'Notice',
		limit: 'Limit',
	}),
	statuses: Object.freeze({
		ineligible: 'not eligible',
		referral: 'referred for review',
		incomplete: 'incomplete',
		conditional: 'eligible with conditions',
		unrated: 'not fully rated',
		eligible: 'eligible',
	}),
	dispositions: Object.freeze({
		approved: 'approved',
		denied: 'denied',
		submitted: 'submitted for review',
	}),
	lifecycles: Object.freeze({
		pending: 'not started',
		running: 'still running',
		completed: 'completed',
		failed: 'failed',
		skipped: 'skipped',
		stopped: 'stopped early',
	}),
	origins: Object.freeze({
		handler: 'its behavior failed or has no handler',
		timeout: 'its last attempt ran past its deadline',
		recovery: 'it was still running when the run was restored, with no attempt left',
	}),
	checkpoints: Object.freeze({
		initial: 'opening',
		attempt: 'attempt start',
		settlement: 'attempt result',
		change: 'change',
		final: 'closing',
	}),
	values: Object.freeze({ true: 'true', false: 'false', null: 'none' }),
	joins: Object.freeze({ reasons: '; ', last: '; and ', steps: ', then ', terms: ', ' }),
	prose: Object.freeze({
		stop: '.',
		because: 'because',
		also: 'In addition,',
		contrast: 'However,',
		lead: 'Here,',
		pair: 'and',
		last: ', and',
	}),
	agreements: Object.freeze({
		be: Object.freeze({ singular: 'is', plural: 'are' }),
		do: Object.freeze({ singular: 'does', plural: 'do' }),
	}),
	counts: Object.freeze({
		'result.count': Object.freeze({}),
		'result.applied': Object.freeze({}),
		'result.derived': Object.freeze({}),
		'result.facts': Object.freeze({}),
		'fact.listed': Object.freeze({}),
	}),
	links: Object.freeze({
		copulas: Object.freeze(['is', 'was', 'are', 'were']),
		participles: Object.freeze([
			'measured at',
			'recorded as',
			'valued at',
			'priced at',
			'set at',
			'set to',
			'capped at',
		]),
		verbs: Object.freeze(['stands at', 'totals', 'reaches']),
	}),
	cues: Object.freeze({
		met: Object.freeze([
			'holds',
			'passed',
			'passes',
			'approved',
			'qualified',
			'eligible',
			'applies',
			'applied',
			'satisfied',
			'accepted',
			'granted',
			'cleared',
			'confirmed',
			'permitted',
		]),
		unmet: Object.freeze([
			'does not hold',
			'did not hold',
			'never holds',
			'fails to hold',
			'not hold',
			'fails',
			'failed',
			'rejected',
			'denied',
			'ineligible',
			'not eligible',
			'unmet',
			'not met',
			'does not apply',
			'did not apply',
			'not apply',
			'declined',
			'unsatisfied',
			'barred',
			'excluded',
			'breached',
			'exceeded',
			'violated',
		]),
		unread: Object.freeze([
			'cannot be decided',
			'gave no answer',
			'no answer',
			'unable to decide',
			'undecided',
		]),
		approved: Object.freeze(['approved']),
		denied: Object.freeze(['denied']),
		submitted: Object.freeze(['submitted for review', 'submitted']),
	}),
	frames: Object.freeze({
		'fact.equal': '{{label}} is {{actual}}',
		'fact.required': '{{label}} is {{actual}}, and must be {{expected}}',
		'fact.compared': '{{label}} is {{actual}}, which {{comparison}} {{expected}}',
		'fact.listed': '{{label}} is {{actual}}, which {{comparison}} the {{count}} listed',
		'fact.unread': '{{label}} is {{missing}}',
		'fact.stated': '{{predicate}}({{terms}})',
		'fact.confidence': '{{fact}} (confidence {{confidence}})',
		'fact.margin': '{{fact}} (a difference of {{margin}})',
		'fault.type': '{{label}} must be {{expected}}, and {{received}} is not',
		'fault.missing': '{{label}} is {{missing}}, and must be {{expected}}',
		'fault.constraint': '{{label}} must be {{constraint}}, and {{received}} is not',
		'fault.length': '{{label}} must have {{constraint}}',
		'refusal.unreadable': '{{text}} was not taken, because {{cause}}',
		'refusal.field': '{{refusal}} (considered for {{label}})',
		'cause.run': 'the run {{cause}}',
		'cause.part': '{{part}} {{cause}}',
		'cause.entry': 'entry {{entry}}',
		'cause.path': '{{path}}: {{refusal}}',
		'cause.value': '{{label}}: {{actual}}',
		'cause.depth': 'passes allowed: {{depth}}',
		'proof.step': '{{fact}}, through {{name}}',
		'value.range': '{{minimum}} to {{maximum}}',
		'value.minimum': 'at least {{minimum}}',
		'value.maximum': 'at most {{maximum}}',
		'value.quoted': '"{{value}}"',
		'value.any': 'any value',
		'condition.when': 'applies when {{condition}}',
		'condition.equal': '{{label}} is {{expected}}',
		'condition.compared': '{{label}} {{comparison}} {{expected}}',
		'condition.xor': 'either {{first}} or {{second}}, but not both',
		'condition.group': '({{condition}})',
		'condition.not': 'not ({{condition}})',
		'reason.rule': '{{name}} {{verdict}} ({{reasons}})',
		'reason.step': '{{outcome}} ({{reasons}})',
		'reason.more': '{{count}} more',
		'rule.settled': '{{name}} {{verdict}}',
		'rule.because': '{{name}} {{verdict}}, because {{reasons}}',
		'rule.condition': '{{name}} applies when {{condition}}',
		'result.refused': '{{name}} gave no answer',
		'result.partial': 'No total for {{name}}',
		'result.because': '{{name}} gave no answer, because {{reasons}}',
		'result.count': 'Rules of {{name}} that apply: {{met}} of {{total}}',
		'result.applied': 'Rules of {{name}} that apply: {{met}} of {{total}} ({{rules}})',
		'result.value': '{{name}}: {{value}}',
		'result.solution': '{{label}} is {{value}}',
		'result.derived': 'Facts derived: {{count}}',
		'result.facts': 'Facts derived: {{count}} ({{facts}})',
		'result.outcome': '{{name}}: {{outcome}}',
		'result.decided': '{{name}}: {{outcome}}, because {{reasons}}',
		'result.disposition': 'Decision: {{disposition}}',
		'finding.effect': '{{effect}}: {{finding}}',
		'finding.scope': '{{scope}}: {{outcome}}',
		'worksheet.group': '{{name}}: {{value}}',
		'worksheet.factor': '{{name}}: {{value}}',
		'worksheet.applied': '{{name}} applied',
		'worksheet.unapplied': '{{name}} did not apply',
		'worksheet.blocked': '{{name}} did not apply, because {{reasons}}',
		'worksheet.empty': '{{name}} found no value to use',
		'worksheet.raw': 'before its changes: {{value}}',
		'worksheet.base': 'base: {{value}}, added to the rest',
		'worksheet.weight': 'weight: {{value}}',
		'worksheet.bounds': 'bounds: {{bounds}}',
		'worksheet.total': '{{aggregation}}: {{value}}',
		'worksheet.fallback': 'fallback: {{value}}',
		'worksheet.changes': 'changes: {{changes}}',
		'worksheet.required': 'must apply',
		'worksheet.strict': 'applies only when all of its values apply',
		'worksheet.precision': 'decimal places: {{places}}',
		'source.static': 'fixed at {{value}}',
		'source.field': 'taken from {{label}}',
		'source.lookup': 'looked up by {{label}}',
		'source.range': 'set by the first range {{label}} falls in',
		'source.entry': '{{key}}: {{value}}',
		'source.band': '{{range}}: {{value}}',
		'source.missed': 'no entry matches {{label}}',
		'source.fallback': 'its fallback, because no entry matches {{label}}',
		'source.read': '{{source}}: {{fact}}',
		'group.aggregation': '{{aggregation}} of the values that apply',
		'equation.target': 'solves for {{label}}',
		'equation.form': '{{left}} = {{right}}',
		'equation.group': '({{expression}})',
		'deduction.rule': '{{conclusion}}, when {{premises}}',
		'deduction.confidence': 'confidence: {{confidence}}',
		'workflow.order': 'runs its phases in order, and the tasks of each phase at the same time',
		'policy.bail': 'stops at the first failed task',
		'policy.record': 'records a failed task and goes on',
		'phase.concurrency': 'runs at most {{concurrency}} of its tasks at a time',
		'task.behavior': 'runs {{behavior}}',
		'task.empty': 'runs nothing and completes with no value',
		'task.retries': 'attempts after a failure: {{retries}}',
		'task.timeout': 'milliseconds allowed for each attempt: {{timeout}}',
		'task.attempts': 'attempts: {{attempts}} of {{allowed}}',
		'task.failure': '{{origin}}: {{message}}',
		'status.override': '{{name}}: {{outcome}}, set on it directly',
		'durability.missed': 'The final state did not reach storage',
		'durability.fault': 'The {{checkpoint}} write failed: {{message}}',
		'durability.task': '{{fault}}, for {{task}}',
		'durability.attempt': '{{fault}}, for attempt {{attempt}} of {{task}}',
		'subject.fields': 'with {{fields}}',
		'subject.empty': 'with no fields',
		'prompt.base': '{{verb}} {{name}}',
		'prompt.entities': ' with {{fields}}',
		'prompt.defaults': ' (defaults: {{fields}})',
		'prompt.ambiguities': ' needed: {{questions}}',
		'ambiguity.entity': 'What is the value for {{label}}?',
		'ambiguity.fault': '{{fault}}. {{question}}',
		'ambiguity.default': 'Should {{label}} stay {{default}}, or is it one of {{candidates}}?',
		'ambiguity.intent': 'Which domain and action did you mean?',
		'ambiguity.confidence': 'Which did you mean? The intent was too weak to act on.',
	}),
	limits: Object.freeze({ list: 4, reasons: 4 }),
	missing: 'not known',
})

/**
 * Lists every `NarratorRegister` literal, frozen.
 *
 * @example
 * ```ts
 * import { NARRATOR_REGISTERS } from '@orkestrel/interpret'
 *
 * NARRATOR_REGISTERS // ['standard', 'plain', 'concise', 'clause']
 * ```
 */
export const NARRATOR_REGISTERS: readonly NarratorRegister[] = Object.freeze([
	'standard',
	'plain',
	'concise',
	'clause',
])

/**
 * Holds the shipped lexicon override for each {@link NarratorRegister}, merged over
 * {@link DEFAULT_LEXICON} before any caller `lexicon` override.
 *
 * @remarks
 * `standard` is empty, preserving `DEFAULT_LEXICON` verbatim.
 *
 * @example
 * ```ts
 * import { REGISTER_LEXICONS } from '@orkestrel/interpret'
 *
 * REGISTER_LEXICONS.concise.verdicts?.met // 'passed'
 * ```
 */
export const REGISTER_LEXICONS: Readonly<Record<NarratorRegister, LexiconInput>> = Object.freeze({
	standard: Object.freeze({}),
	plain: Object.freeze({
		comparisons: Object.freeze({
			above: Object.freeze({ holds: 'is greater than', fails: 'is not greater than' }),
			below: Object.freeze({ holds: 'is under', fails: 'is not under' }),
			from: Object.freeze({ holds: 'is at least', fails: 'is below' }),
			to: Object.freeze({ holds: 'is at most', fails: 'is above' }),
		}),
		rules: Object.freeze({
			met: 'is met',
			unmet: 'is not met',
			unread: 'cannot be decided',
		}),
		breaches: Object.freeze({
			met: 'is triggered',
			unmet: 'is not triggered',
			unread: 'cannot be decided',
		}),
		verdicts: Object.freeze({
			met: 'passes',
			unmet: 'does not pass',
			unread: 'cannot be decided',
		}),
		neighbors: Object.freeze({
			before: '{{text}} was not read, because {{word}} precedes it',
			after: '{{text}} was not read, because {{word}} follows it',
		}),
		prose: Object.freeze({
			stop: '.',
			because: 'because',
			also: 'In addition,',
			contrast: 'However,',
			lead: 'Here,',
			pair: 'and',
			last: ', and',
		}),
		counts: Object.freeze({
			'result.count': Object.freeze({
				one: '{{met}} rule out of {{total}} for {{name}} matched',
				other: '{{met}} rules out of {{total}} for {{name}} matched',
			}),
			'result.applied': Object.freeze({
				one: '{{met}} rule out of {{total}} for {{name}} matched ({{rules}})',
				other: '{{met}} rules out of {{total}} for {{name}} matched ({{rules}})',
			}),
			'result.derived': Object.freeze({
				one: '{{count}} fact was derived',
				other: '{{count}} facts were derived',
			}),
			'result.facts': Object.freeze({
				one: '{{count}} fact was derived ({{facts}})',
				other: '{{count}} facts were derived ({{facts}})',
			}),
			'fact.listed': Object.freeze({
				one: '{{label}} {{be}} {{actual}}, which {{comparison}} the {{count}} listed value',
				other: '{{label}} {{be}} {{actual}}, which {{comparison}} the {{count}} listed values',
			}),
		}),
		frames: Object.freeze({
			'fact.equal': '{{label}} {{be}} {{actual}}',
			'fact.required': '{{label}} {{be}} {{actual}}, but must be {{expected}}',
			'fact.compared': '{{label}} {{be}} {{actual}}, which {{comparison}} {{expected}}',
			'fact.listed': '{{label}} {{be}} {{actual}}, which {{comparison}} the {{count}} listed',
			'fact.unread': '{{label}} {{be}} {{missing}}',
			'fact.margin': '{{fact}} (a difference of {{margin}})',
			'fault.type': '{{label}} {{be}} {{received}}, but must be {{expected}}',
			'fault.missing': '{{label}} {{be}} {{missing}}, and must be {{expected}}',
			'fault.constraint': '{{label}} {{be}} {{received}}, but must be {{constraint}}',
			'fault.length': '{{label}} must have {{constraint}}',
			'condition.equal': '{{label}} {{be}} {{expected}}',
			'refusal.unreadable': '{{text}} was not read because {{cause}}',
			'refusal.field': '{{refusal}} while reading {{label}}',
			'result.partial': 'No total for {{name}}',
			'result.value': 'The result for {{name}} is {{value}}',
			'result.solution': '{{label}} {{be}} {{value}}',
			'worksheet.group': 'Group {{name}} contributes {{value}}',
			'worksheet.factor': 'Factor {{name}} gives {{value}}',
			'worksheet.applied': '{{name}} is applied',
			'worksheet.unapplied': '{{name}} is not applied',
			'worksheet.blocked': '{{name}} did not run because {{reasons}}',
			'worksheet.empty': '{{name}} produced no value',
			'worksheet.raw': 'Base value before adjustments is {{value}}',
			'worksheet.base': 'Base of {{value}} added to the total',
			'worksheet.weight': 'Weighted by {{value}}',
			'worksheet.bounds': 'Bounded by {{bounds}}',
			'worksheet.fallback': 'Fallback value of {{value}} used',
			'source.static': 'Fixed at {{value}}',
			'source.field': 'Read from {{label}}',
			'source.lookup': 'Looked up by {{label}}',
			'source.range': 'Matched by range on {{label}}',
			'source.missed': 'No table entry matched {{label}}',
			'source.fallback': 'Fallback used because no entry matched {{label}}',
			'deduction.rule': '{{conclusion}}, because {{premises}}',
			'deduction.confidence': 'Confidence {{confidence}}',
			'prompt.ambiguities': '. Needed: {{questions}}',
		}),
	}),
	concise: Object.freeze({
		comparisons: Object.freeze({
			above: Object.freeze({ holds: 'exceeds', fails: 'does not exceed' }),
			below: Object.freeze({ holds: 'is below', fails: 'is not below' }),
			from: Object.freeze({ holds: 'meets', fails: 'falls below' }),
			to: Object.freeze({ holds: 'is within', fails: 'exceeds' }),
		}),
		rules: Object.freeze({
			met: 'met',
			unmet: 'unmet',
			unread: 'undecided',
		}),
		breaches: Object.freeze({
			met: 'triggered',
			unmet: 'clear',
			unread: 'undecided',
		}),
		verdicts: Object.freeze({
			met: 'passed',
			unmet: 'failed',
			unread: 'undecided',
		}),
		neighbors: Object.freeze({
			before: '{{text}}: rejected before {{word}}',
			after: '{{text}}: rejected after {{word}}',
		}),
		prose: Object.freeze({
			stop: '.',
			because: 'because',
			also: 'Also,',
			contrast: 'However,',
			lead: 'Here,',
			pair: 'and',
			last: ', and',
		}),
		joins: Object.freeze({ reasons: '; ', last: '; ', steps: '; ', terms: ', ' }),
		counts: Object.freeze({
			'result.derived': Object.freeze({
				one: '{{count}} fact derived',
				other: '{{count}} facts derived',
			}),
			'result.facts': Object.freeze({
				one: '{{count}} fact derived ({{facts}})',
				other: '{{count}} facts derived ({{facts}})',
			}),
			'fact.listed': Object.freeze({
				one: '{{label}}: {{actual}}, {{comparison}} {{count}} listed value',
				other: '{{label}}: {{actual}}, {{comparison}} {{count}} listed values',
			}),
		}),
		frames: Object.freeze({
			'fact.required': '{{label}}: {{actual}} (expected {{expected}})',
			'fact.unread': '{{label}} {{be}} {{missing}}',
			'fact.margin': '{{fact}} (margin {{margin}})',
			'fault.type': '{{label}}: {{received}} (expected {{expected}})',
			'fault.missing': '{{label}} {{be}} {{missing}}, and must be {{expected}}',
			'fault.constraint': '{{label}}: {{received}} (needs {{constraint}})',
			'fault.length': '{{label}}: needs {{constraint}}',
			'condition.equal': '{{label}} {{be}} {{expected}}',
			'refusal.unreadable': '{{text}}: unreadable ({{cause}})',
			'refusal.field': '{{refusal}} [{{label}}]',
			'result.partial': '{{name}}: partial result',
			'worksheet.applied': '{{name}}: applied',
			'worksheet.unapplied': '{{name}}: skipped',
			'worksheet.blocked': '{{name}}: blocked ({{reasons}})',
			'worksheet.empty': '{{name}}: empty',
			'worksheet.raw': 'Base: {{value}}',
			'source.static': 'Fixed: {{value}}',
			'source.missed': '{{label}}: no match',
			'source.fallback': '{{label}}: fallback',
			'deduction.rule': '{{conclusion}} <- {{premises}}',
			'deduction.confidence': 'conf {{confidence}}',
			'prompt.ambiguities': '; needed: {{questions}}',
		}),
	}),
	clause: Object.freeze({
		comparisons: Object.freeze({
			above: Object.freeze({ holds: 'exceeds', fails: 'does not exceed' }),
			below: Object.freeze({ holds: 'is less than', fails: 'is not less than' }),
			from: Object.freeze({ holds: 'is at least', fails: 'is below' }),
			to: Object.freeze({ holds: 'is at most', fails: 'exceeds' }),
		}),
		rules: Object.freeze({
			met: 'satisfied',
			unmet: 'unsatisfied',
			unread: 'undecided',
		}),
		breaches: Object.freeze({
			met: 'triggered',
			unmet: 'not triggered',
			unread: 'undecided',
		}),
		verdicts: Object.freeze({
			met: 'satisfied',
			unmet: 'unsatisfied',
			unread: 'undecided',
		}),
		neighbors: Object.freeze({
			before: '{{text}} could not be admitted given preceding token {{word}}',
			after: '{{text}} could not be admitted given following token {{word}}',
		}),
		prose: Object.freeze({
			stop: '.',
			because: 'because',
			also: 'Furthermore,',
			contrast: 'However,',
			lead: 'Specifically,',
			pair: 'and',
			last: ', and',
		}),
		counts: Object.freeze({
			'result.count': Object.freeze({
				one: '{{met}} rule of {{total}} under {{name}} matched',
				other: '{{met}} rules of {{total}} under {{name}} matched',
			}),
			'result.applied': Object.freeze({
				one: '{{met}} rule of {{total}} under {{name}} matched ({{rules}})',
				other: '{{met}} rules of {{total}} under {{name}} matched ({{rules}})',
			}),
			'result.derived': Object.freeze({
				one: '{{count}} fact is derived',
				other: '{{count}} facts are derived',
			}),
			'result.facts': Object.freeze({
				one: '{{count}} fact is derived ({{facts}})',
				other: '{{count}} facts are derived ({{facts}})',
			}),
			'fact.listed': Object.freeze({
				one: '{{label}} {{be}} recorded as {{actual}}, which {{comparison}} the {{count}} listed value',
				other:
					'{{label}} {{be}} recorded as {{actual}}, which {{comparison}} the {{count}} listed values',
			}),
		}),
		frames: Object.freeze({
			'fact.equal': '{{label}} {{be}} recorded as {{actual}}',
			'fact.required': '{{label}} {{be}} recorded as {{actual}}, where {{expected}} is required',
			'fact.compared': '{{label}} {{be}} recorded as {{actual}}, which {{comparison}} {{expected}}',
			'fact.listed':
				'{{label}} {{be}} recorded as {{actual}}, which {{comparison}} the {{count}} listed',
			'fact.unread': '{{label}} {{be}} {{missing}}',
			'fact.margin': '{{fact}} (margin of {{margin}})',
			'fault.type': '{{label}} {{be}} supplied as {{received}}, whereas {{expected}} is required',
			'fault.missing': '{{label}} {{be}} {{missing}}, and must be {{expected}}',
			'fault.constraint':
				'{{label}} {{be}} supplied as {{received}}, whereas {{constraint}} is required',
			'fault.length': '{{label}} must satisfy {{constraint}}',
			'condition.equal': '{{label}} {{be}} {{expected}}',
			'refusal.unreadable': '{{text}} was declined because {{cause}}',
			'refusal.field': '{{refusal}} for {{label}}',
			'result.partial': 'No total was determined for {{name}}',
			'result.solution': '{{label}} {{be}} {{value}}',
			'worksheet.applied': '{{name}} applied in computation',
			'worksheet.unapplied': '{{name}} did not apply in computation',
			'worksheet.blocked': '{{name}} was blocked because {{reasons}}',
			'worksheet.empty': '{{name}} yielded no computable value',
			'source.static': 'fixed at {{value}}',
			'source.missed': 'no schedule entry matched {{label}}',
			'source.fallback': 'default fallback applied because no entry matched {{label}}',
			'deduction.rule': '{{conclusion}}, on premise {{premises}}',
			'deduction.confidence': 'stated at confidence {{confidence}}',
			'prompt.ambiguities': '; still required: {{questions}}',
		}),
	}),
})

/**
 * Holds the shipped deterministic frame-variant pools for each {@link NarratorRegister}, rotated
 * by structural clause ordinal (`ordinal % pool.length`).
 *
 * @remarks
 * `standard` is empty, applying no rotation. Every variant retains every slot listed in
 * {@link FRAME_SLOTS} for its frame and shares one punctuation class within its pool.
 *
 * @example
 * ```ts
 * import { REGISTER_VARIANTS } from '@orkestrel/interpret'
 *
 * REGISTER_VARIANTS.plain['fact.equal']?.[0] // '{{label}} {{be}} {{actual}}'
 * ```
 */
export const REGISTER_VARIANTS: Readonly<Record<NarratorRegister, FramePool>> = Object.freeze({
	standard: Object.freeze({}),
	plain: Object.freeze({
		'fact.equal': Object.freeze(['{{label}} {{be}} {{actual}}']),
		'fact.compared': Object.freeze([
			'{{label}} {{be}} {{actual}}, which {{comparison}} {{expected}}',
			'{{label}} equals {{actual}}, and that {{comparison}} {{expected}}',
		]),
		'fact.margin': Object.freeze(['{{fact}} (a difference of {{margin}})']),
		'rule.settled': Object.freeze(['{{name}} {{verdict}}']),
		'rule.because': Object.freeze([
			'{{name}} {{verdict}}, because {{reasons}}',
			'{{name}} {{verdict}}, as {{reasons}}',
			'{{name}} {{verdict}}, given {{reasons}}',
		]),
		'result.outcome': Object.freeze(['{{name}} is {{outcome}}', '{{name}} stands {{outcome}}']),
		'result.decided': Object.freeze([
			'{{name}} is {{outcome}}, because {{reasons}}',
			'{{name}} is {{outcome}}, given {{reasons}}',
		]),
		'result.value': Object.freeze([
			'{{name}} comes to {{value}}',
			'The result for {{name}} is {{value}}',
		]),
		'result.solution': Object.freeze(['{{label}} {{be}} {{value}}', '{{label}} equals {{value}}']),
	}),
	concise: Object.freeze({
		'fact.equal': Object.freeze(['{{label}}: {{actual}}']),
		'fact.compared': Object.freeze(['{{label}}: {{actual}}, {{comparison}} {{expected}}']),
		'fact.margin': Object.freeze(['{{fact}} (margin {{margin}})']),
		'rule.settled': Object.freeze(['{{name}}: {{verdict}}']),
		'rule.because': Object.freeze(['{{name}}: {{verdict}}; {{reasons}}']),
		'result.outcome': Object.freeze(['{{name}}: {{outcome}}']),
		'result.decided': Object.freeze(['{{name}}: {{outcome}}; {{reasons}}']),
		'result.refused': Object.freeze(['{{name}}: no answer']),
		'result.solution': Object.freeze(['{{label}}: {{value}}']),
	}),
	clause: Object.freeze({
		'fact.equal': Object.freeze([
			'{{label}} {{be}} recorded as {{actual}}',
			'{{label}} stands at {{actual}}',
			'{{label}} {{be}} {{actual}}',
		]),
		'fact.compared': Object.freeze([
			'{{label}} {{be}} recorded as {{actual}}, which {{comparison}} {{expected}}',
			'{{label}} stands at {{actual}}, which {{comparison}} {{expected}}',
			'{{label}} {{be}} {{actual}}, which {{comparison}} {{expected}}',
		]),
		'fact.margin': Object.freeze(['{{fact}} (margin of {{margin}})']),
		'rule.settled': Object.freeze(['{{name}} is {{verdict}}']),
		'rule.because': Object.freeze([
			'Outcome under {{name}} is {{verdict}}, because {{reasons}}',
			'{{name}} is {{verdict}}, because {{reasons}}',
		]),
		'reason.rule': Object.freeze(['{{name}} is {{verdict}} ({{reasons}})']),
		'result.outcome': Object.freeze([
			'Outcome for {{name}}: {{outcome}}',
			'Result for {{name}}: {{outcome}}',
		]),
		'result.decided': Object.freeze([
			'Outcome for {{name}}: {{outcome}}, because {{reasons}}',
			'Result for {{name}}: {{outcome}}, because {{reasons}}',
		]),
		'result.value': Object.freeze(['{{name}} amounts to {{value}}', '{{name}} totals {{value}}']),
		'result.solution': Object.freeze([
			'{{label}} resolves to {{value}}',
			'{{label}} {{be}} {{value}}',
		]),
	}),
})

/** Lists every `RuleSense` literal, frozen. */
export const RULE_SENSES: readonly RuleSense[] = Object.freeze(['requirement', 'breach'])

/** Lists every `ProseLayout` literal, frozen. */
export const PROSE_LAYOUTS: readonly ProseLayout[] = Object.freeze(['sentence', 'paragraph'])

/** Lists every `ProseKey` literal, frozen. */
export const PROSE_KEYS: readonly ProseKey[] = Object.freeze([
	'stop',
	'because',
	'also',
	'contrast',
	'lead',
	'pair',
	'last',
])

/**
 * Lists every `AgreementNumber` literal, frozen.
 *
 * @example
 * ```ts
 * import { AGREEMENT_NUMBERS } from '@orkestrel/interpret'
 *
 * AGREEMENT_NUMBERS.includes('plural') // true
 * ```
 */
export const AGREEMENT_NUMBERS: readonly AgreementNumber[] = Object.freeze(['singular', 'plural'])

/**
 * Lists every `AgreementKey` literal, frozen.
 *
 * @example
 * ```ts
 * import { AGREEMENT_KEYS } from '@orkestrel/interpret'
 *
 * AGREEMENT_KEYS.includes('be') // true
 * ```
 */
export const AGREEMENT_KEYS: readonly AgreementKey[] = Object.freeze(['be', 'do'])

/**
 * Lists every `CountKey` literal, frozen.
 *
 * @example
 * ```ts
 * import { COUNT_KEYS } from '@orkestrel/interpret'
 *
 * COUNT_KEYS.includes('result.count') // true
 * ```
 */
export const COUNT_KEYS: readonly CountKey[] = Object.freeze([
	'result.count',
	'result.applied',
	'result.derived',
	'result.facts',
	'fact.listed',
])

/**
 * Lists every ECMA-402 `Intl.LDMLPluralRule` category read through `Intl.PluralRules`, frozen.
 *
 * @example
 * ```ts
 * import { PLURAL_RULES } from '@orkestrel/interpret'
 *
 * PLURAL_RULES.includes('one') // true
 * ```
 */
export const PLURAL_RULES: readonly Intl.LDMLPluralRule[] = Object.freeze([
	'zero',
	'one',
	'two',
	'few',
	'many',
	'other',
])

/**
 * Lists every `ProseRelation` literal, frozen.
 *
 * @example
 * ```ts
 * import { PROSE_RELATIONS } from '@orkestrel/interpret'
 *
 * PROSE_RELATIONS.includes('support') // true
 * ```
 */
export const PROSE_RELATIONS: readonly ProseRelation[] = Object.freeze([
	'support',
	'contrast',
	'addition',
])

/**
 * Lists every `FrameName` whose `{{label}}` subject admits optional `{{be}}` and `{{do}}` agreement slots, frozen.
 *
 * @example
 * ```ts
 * import { AGREEMENT_FRAMES } from '@orkestrel/interpret'
 *
 * AGREEMENT_FRAMES.includes('fact.equal') // true
 * ```
 */
export const AGREEMENT_FRAMES: readonly FrameName[] = Object.freeze([
	'fact.equal',
	'fact.required',
	'fact.compared',
	'fact.listed',
	'fact.unread',
	'fault.type',
	'fault.missing',
	'fault.constraint',
	'fault.length',
	'condition.equal',
	'condition.compared',
	'cause.value',
	'result.solution',
])

/**
 * Maps each {@link CountKey} to the slot whose numeric value drives plural-rule selection, frozen.
 *
 * @example
 * ```ts
 * import { COUNT_SLOTS } from '@orkestrel/interpret'
 *
 * COUNT_SLOTS['result.count'] // 'met'
 * ```
 */
export const COUNT_SLOTS: Readonly<Record<CountKey, string>> = Object.freeze({
	'result.count': 'met',
	'result.applied': 'met',
	'result.derived': 'count',
	'result.facts': 'count',
	'fact.listed': 'count',
})

/** Lists the slots each framed word table of a `Lexicon` offers; a word naming any other is refused. */
export const WORD_SLOTS: Readonly<
	Record<
		'operations' | 'transforms' | 'constraints' | 'lengths' | 'refusals' | 'neighbors',
		readonly string[]
	>
> = Object.freeze({
	operations: Object.freeze(['left', 'right']),
	transforms: Object.freeze(['operand']),
	constraints: Object.freeze(['limit']),
	lengths: Object.freeze(['limit']),
	refusals: Object.freeze(['text']),
	neighbors: Object.freeze(['text', 'word']),
})

/** Lists the slots each frame of a `Lexicon` offers; a frame naming any other slot is refused. */
export const FRAME_SLOTS: Readonly<Record<FrameName, readonly string[]>> = Object.freeze({
	'fact.equal': Object.freeze(['label', 'actual']),
	'fact.required': Object.freeze(['label', 'actual', 'expected']),
	'fact.compared': Object.freeze(['label', 'actual', 'comparison', 'expected']),
	'fact.listed': Object.freeze(['label', 'actual', 'comparison', 'count']),
	'fact.unread': Object.freeze(['label', 'missing']),
	'fact.stated': Object.freeze(['predicate', 'terms']),
	'fact.confidence': Object.freeze(['fact', 'confidence']),
	'fact.margin': Object.freeze(['fact', 'margin']),
	'fault.type': Object.freeze(['label', 'expected', 'received']),
	'fault.missing': Object.freeze(['label', 'missing', 'expected']),
	'fault.constraint': Object.freeze(['label', 'constraint', 'received']),
	'fault.length': Object.freeze(['label', 'constraint']),
	'refusal.unreadable': Object.freeze(['text', 'cause']),
	'refusal.field': Object.freeze(['refusal', 'label']),
	'cause.run': Object.freeze(['cause']),
	'cause.part': Object.freeze(['part', 'cause']),
	'cause.entry': Object.freeze(['entry']),
	'cause.path': Object.freeze(['path', 'refusal']),
	'cause.value': Object.freeze(['label', 'actual']),
	'cause.depth': Object.freeze(['depth']),
	'proof.step': Object.freeze(['fact', 'name']),
	'value.range': Object.freeze(['minimum', 'maximum']),
	'value.minimum': Object.freeze(['minimum']),
	'value.maximum': Object.freeze(['maximum']),
	'value.quoted': Object.freeze(['value']),
	'value.any': Object.freeze([]),
	'condition.when': Object.freeze(['condition']),
	'condition.equal': Object.freeze(['label', 'expected']),
	'condition.compared': Object.freeze(['label', 'comparison', 'expected']),
	'condition.xor': Object.freeze(['first', 'second']),
	'condition.group': Object.freeze(['condition']),
	'condition.not': Object.freeze(['condition']),
	'reason.rule': Object.freeze(['name', 'verdict', 'reasons']),
	'reason.step': Object.freeze(['outcome', 'reasons']),
	'reason.more': Object.freeze(['count']),
	'rule.settled': Object.freeze(['name', 'verdict']),
	'rule.because': Object.freeze(['name', 'verdict', 'reasons']),
	'rule.condition': Object.freeze(['name', 'condition']),
	'result.refused': Object.freeze(['name']),
	'result.partial': Object.freeze(['name']),
	'result.because': Object.freeze(['name', 'reasons']),
	'result.count': Object.freeze(['name', 'met', 'total']),
	'result.applied': Object.freeze(['name', 'met', 'total', 'rules']),
	'result.value': Object.freeze(['name', 'value']),
	'result.solution': Object.freeze(['label', 'value']),
	'result.derived': Object.freeze(['count']),
	'result.facts': Object.freeze(['count', 'facts']),
	'result.outcome': Object.freeze(['name', 'outcome']),
	'result.decided': Object.freeze(['name', 'outcome', 'reasons']),
	'result.disposition': Object.freeze(['disposition']),
	'finding.effect': Object.freeze(['effect', 'finding']),
	'finding.scope': Object.freeze(['scope', 'outcome']),
	'worksheet.group': Object.freeze(['name', 'value']),
	'worksheet.factor': Object.freeze(['name', 'value']),
	'worksheet.applied': Object.freeze(['name']),
	'worksheet.unapplied': Object.freeze(['name']),
	'worksheet.blocked': Object.freeze(['name', 'reasons']),
	'worksheet.empty': Object.freeze(['name']),
	'worksheet.raw': Object.freeze(['value']),
	'worksheet.base': Object.freeze(['value']),
	'worksheet.weight': Object.freeze(['value']),
	'worksheet.bounds': Object.freeze(['bounds']),
	'worksheet.total': Object.freeze(['aggregation', 'value']),
	'worksheet.fallback': Object.freeze(['value']),
	'worksheet.changes': Object.freeze(['changes']),
	'worksheet.required': Object.freeze([]),
	'worksheet.strict': Object.freeze([]),
	'worksheet.precision': Object.freeze(['places']),
	'source.static': Object.freeze(['value']),
	'source.field': Object.freeze(['label']),
	'source.lookup': Object.freeze(['label']),
	'source.range': Object.freeze(['label']),
	'source.entry': Object.freeze(['key', 'value']),
	'source.band': Object.freeze(['range', 'value']),
	'source.missed': Object.freeze(['label']),
	'source.fallback': Object.freeze(['label']),
	'source.read': Object.freeze(['source', 'fact']),
	'group.aggregation': Object.freeze(['aggregation']),
	'equation.target': Object.freeze(['label']),
	'equation.form': Object.freeze(['left', 'right']),
	'equation.group': Object.freeze(['expression']),
	'deduction.rule': Object.freeze(['conclusion', 'premises']),
	'deduction.confidence': Object.freeze(['confidence']),
	'workflow.order': Object.freeze([]),
	'policy.bail': Object.freeze([]),
	'policy.record': Object.freeze([]),
	'phase.concurrency': Object.freeze(['concurrency']),
	'task.behavior': Object.freeze(['behavior']),
	'task.empty': Object.freeze([]),
	'task.retries': Object.freeze(['retries']),
	'task.timeout': Object.freeze(['timeout']),
	'task.attempts': Object.freeze(['attempts', 'allowed']),
	'task.failure': Object.freeze(['origin', 'message']),
	'status.override': Object.freeze(['name', 'outcome']),
	'durability.missed': Object.freeze([]),
	'durability.fault': Object.freeze(['checkpoint', 'message']),
	'durability.task': Object.freeze(['fault', 'task']),
	'durability.attempt': Object.freeze(['fault', 'attempt', 'task']),
	'subject.fields': Object.freeze(['fields']),
	'subject.empty': Object.freeze([]),
	'prompt.base': Object.freeze(['verb', 'name']),
	'prompt.entities': Object.freeze(['fields']),
	'prompt.defaults': Object.freeze(['fields']),
	'prompt.ambiguities': Object.freeze(['questions']),
	'ambiguity.entity': Object.freeze(['entity', 'label']),
	'ambiguity.fault': Object.freeze(['fault', 'question']),
	'ambiguity.default': Object.freeze(['label', 'default', 'candidates']),
	'ambiguity.intent': Object.freeze([]),
	'ambiguity.confidence': Object.freeze([]),
})

/**
 * Holds the number formats every `Narrator` carries: `plain` (no grouping), `count` (grouped),
 * and `percent` (at most two decimals).
 *
 * @remarks
 * `plain` and `count` keep 17 significant digits, which round-trips every finite number.
 */
export const DEFAULT_FORMATS: Readonly<
	Record<'plain' | 'count' | 'percent', Readonly<Intl.NumberFormatOptions>>
> = Object.freeze({
	plain: Object.freeze({ useGrouping: false, maximumSignificantDigits: 17 }),
	count: Object.freeze({ useGrouping: true, maximumSignificantDigits: 17 }),
	percent: Object.freeze({ style: 'percent', maximumFractionDigits: 2 }),
})

/**
 * Holds opt-in ECMA-402 number format presets that callers can spread into `glossary.formats`
 * without altering the default `DEFAULT_FORMATS` unit gap baseline.
 */
export const COMMON_FORMATS: Readonly<
	Record<
		| 'usd'
		| 'eur'
		| 'gbp'
		| 'cad'
		| 'aud'
		| 'chf'
		| 'jpy'
		| 'year'
		| 'month'
		| 'week'
		| 'day'
		| 'hour'
		| 'minute'
		| 'second'
		| 'meter'
		| 'kilometer'
		| 'foot'
		| 'mile'
		| 'inch'
		| 'kilogram'
		| 'gram'
		| 'pound'
		| 'liter'
		| 'gallon'
		| 'celsius'
		| 'fahrenheit'
		| 'integer'
		| 'decimal',
		Readonly<Intl.NumberFormatOptions>
	>
> = Object.freeze({
	usd: Object.freeze({ style: 'currency', currency: 'USD' }),
	eur: Object.freeze({ style: 'currency', currency: 'EUR' }),
	gbp: Object.freeze({ style: 'currency', currency: 'GBP' }),
	cad: Object.freeze({ style: 'currency', currency: 'CAD' }),
	aud: Object.freeze({ style: 'currency', currency: 'AUD' }),
	chf: Object.freeze({ style: 'currency', currency: 'CHF' }),
	jpy: Object.freeze({ style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }),
	year: Object.freeze({ style: 'unit', unit: 'year', unitDisplay: 'long' }),
	month: Object.freeze({ style: 'unit', unit: 'month', unitDisplay: 'long' }),
	week: Object.freeze({ style: 'unit', unit: 'week', unitDisplay: 'long' }),
	day: Object.freeze({ style: 'unit', unit: 'day', unitDisplay: 'long' }),
	hour: Object.freeze({ style: 'unit', unit: 'hour', unitDisplay: 'long' }),
	minute: Object.freeze({ style: 'unit', unit: 'minute', unitDisplay: 'long' }),
	second: Object.freeze({ style: 'unit', unit: 'second', unitDisplay: 'long' }),
	meter: Object.freeze({ style: 'unit', unit: 'meter', unitDisplay: 'long' }),
	kilometer: Object.freeze({ style: 'unit', unit: 'kilometer', unitDisplay: 'long' }),
	foot: Object.freeze({ style: 'unit', unit: 'foot', unitDisplay: 'long' }),
	mile: Object.freeze({ style: 'unit', unit: 'mile', unitDisplay: 'long' }),
	inch: Object.freeze({ style: 'unit', unit: 'inch', unitDisplay: 'long' }),
	kilogram: Object.freeze({ style: 'unit', unit: 'kilogram', unitDisplay: 'long' }),
	gram: Object.freeze({ style: 'unit', unit: 'gram', unitDisplay: 'long' }),
	pound: Object.freeze({ style: 'unit', unit: 'pound', unitDisplay: 'long' }),
	liter: Object.freeze({ style: 'unit', unit: 'liter', unitDisplay: 'long' }),
	gallon: Object.freeze({ style: 'unit', unit: 'gallon', unitDisplay: 'long' }),
	celsius: Object.freeze({ style: 'unit', unit: 'celsius', unitDisplay: 'short' }),
	fahrenheit: Object.freeze({ style: 'unit', unit: 'fahrenheit', unitDisplay: 'short' }),
	integer: Object.freeze({ maximumFractionDigits: 0 }),
	decimal: Object.freeze({ minimumFractionDigits: 2, maximumFractionDigits: 2 }),
})

/**
 * Holds what ends a line of text: every Unicode line and paragraph break, as one run.
 *
 * @remarks
 * Carries no global flag, so a `test` call keeps no position.
 */
export const TEXT_BREAK_PATTERN = /[\n\v\f\r\x85\p{Zl}\p{Zp}]+/u

/**
 * Holds the pattern matching terminal sentence punctuation (`.`, `!`, or `?`) at the end of a trimmed clause.
 *
 * @remarks
 * Carries no global flag, so a `test` call keeps no position.
 */
export const SENTENCE_END_PATTERN = /[.!?]$/

/** Lists every `AccountRole` literal, frozen. */
export const ACCOUNT_ROLES: readonly AccountRole[] = Object.freeze([
	'verdict',
	'reason',
	'condition',
	'step',
])

/** Lists every `ReadbackPolarity` literal, frozen. */
export const READBACK_POLARITIES: readonly ReadbackPolarity[] = Object.freeze([
	'matched',
	'inverted',
	'missing',
	'ambiguous',
])

/**
 * Lists every `ReadbackBracket` literal, frozen.
 *
 * @example
 * ```ts
 * import { READBACK_BRACKETS } from '@orkestrel/interpret'
 *
 * READBACK_BRACKETS // ['sentence', 'clause', 'aside', 'heading']
 * ```
 */
export const READBACK_BRACKETS: readonly ReadbackBracket[] = Object.freeze([
	'sentence',
	'clause',
	'aside',
	'heading',
])

/**
 * Lists every `ReadbackRole` literal, frozen.
 *
 * @example
 * ```ts
 * import { READBACK_ROLES } from '@orkestrel/interpret'
 *
 * READBACK_ROLES // ['nucleus', 'premise', 'condition']
 * ```
 */
export const READBACK_ROLES: readonly ReadbackRole[] = Object.freeze([
	'nucleus',
	'premise',
	'condition',
])

/**
 * Lists every `LinkKey` literal, frozen.
 *
 * @example
 * ```ts
 * import { LINK_KEYS } from '@orkestrel/interpret'
 *
 * LINK_KEYS // ['copulas', 'participles', 'verbs']
 * ```
 */
export const LINK_KEYS: readonly LinkKey[] = Object.freeze(['copulas', 'participles', 'verbs'])

/** Names the floating-point tolerance for read-back numeric comparisons, 1e-9. */
export const READBACK_TOLERANCE = 1e-9

/** Names the maximum nesting depth walked when collecting subject fields during read-back, 8. */
export const READBACK_SUBJECT_DEPTH = 8

/** Names the maximum nesting depth walked when extracting grounded numbers during read-back, 12. */
export const READBACK_NUMBER_DEPTH = 12

/** Names the maximum word distance before a phrase where a predicate negation applies, 3. */
export const READBACK_NEGATION_WINDOW = 3

/** Holds the currency symbol and code prefix pattern shared by read-back literal scanning. */
export const READBACK_CURRENCY_PREFIX: string =
	'(?:us\\$|ca\\$|c\\$|au\\$|a\\$|usd|eur|gbp|cad|aud|chf|jpy|\\$|\\u20ac|\\u00a3|\\u00a5)'

/** Holds the dot-decimal numeric digit pattern for `parseLiteralNumber`. */
export const READBACK_STANDARD_DIGITS: string = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|\\.\\d+'

/** Holds the comma-decimal numeric digit pattern for `parseLiteralNumber`. */
export const READBACK_LOCALIZED_DIGITS: string = '(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d+)?'

/**
 * Holds the pattern matching dot-grouped comma-decimal numbers (such as `1.234,56`) during
 * localized read-back scanning.
 *
 * @remarks
 * Carries the global flag, so every call site builds a fresh `RegExp` from it.
 */
export const READBACK_GROUPED_COMMA_PATTERN: RegExp = new RegExp(
	`(?<![\\d.,])[+-]?\\s*(?:${READBACK_CURRENCY_PREFIX}\\s*)?[+-]?\\s*\\d{1,3}(?:\\.\\d{3})+,\\d+(?:\\s*%|\\s*\\b(?:percent|pct)\\b)?(?![\\d.,])`,
	'gi',
)

/** Holds the pattern matching a leading minus sign and optional currency symbol before a formatted amount. */
export const READBACK_NEGATIVE_PREFIX_PATTERN: RegExp = new RegExp(
	`[-−]\\s*(?:${READBACK_CURRENCY_PREFIX}\\s*)?$`,
	'i',
)

/** Holds the pattern matching a forward numeric linking cue right after a field label in read-back verification. */
export const READBACK_FORWARD_CUE_PATTERN = /^\s*(?::|=|\b(?:is|was|are|were|equals|at|of|to)\b)/i

/** Holds the pattern matching tokens allowed between a field label and a following numeric literal during direct read-back linking. */
export const READBACK_FORWARD_LINK_PATTERN =
	/^(?:\s|=|:|\b(?:is|was|are|were|equals|of|at|to|a|an|the)\b)*$/i

/** Holds the pattern matching tokens allowed between a numeric literal and a following field label during backward read-back linking. */
export const READBACK_BACKWARD_LINK_PATTERN = /^(?:\s|=|:|\b(?:for|of)\b)*$/i

/** Holds the pattern matching a linking cue between a non-numeric field label and its narrated value. */
export const READBACK_SCALAR_LINK_PATTERN = /^(?:\s*(?::|=)|\s+\b(?:is|was|are|were|equals)\b)\s*/i

/** Holds the pattern matching a linking cue used to mask field-value phrases before read-back verdict classification. */
export const READBACK_VERDICT_MASK_LINK_PATTERN =
	/^(?:\s*(?::|=)|\s+\b(?:is|was|are|were|equals|is\s+not|was\s+not)\b)\s*/i

/** Holds the pattern matching a fault constraint lead-in (`must be` or `must have`) excluded from swap binding. */
export const READBACK_CONSTRAINT_GAP_PATTERN = /^\s*\bmust\s+(?:be|have)\b/i

/** Holds the pattern matching membership or comparison cues separating a field anchor from an expected string value. */
export const READBACK_MEMBERSHIP_GAP_PATTERN =
	/\b(?:one\s+of|among|listed|not\s+in|in|outside|between|from|to|either|neither|not)\b/i

/**
 * Holds the pattern matching subordinating conjunctions that delimit local subrule verdict scopes
 * inside one read-back clause.
 *
 * @remarks
 * Carries the global flag, so every call site builds a fresh `RegExp` from it.
 */
export const READBACK_CLAUSE_SCOPE_PATTERN =
	/(?:^|(?<=[,;]\s*))\b(?:as|given)\b|\b(?:because|since|given\s+that|due\s+to|when|if|provided\s+that|but(?!\s+not\s+both)|however|whereas)\b/gi

/** Lists every `word` a `GlossaryGap` names, frozen. */
export const GAP_WORDS: ReadonlyArray<GlossaryGap['word']> = Object.freeze([
	'label',
	'unit',
	'format',
	'name',
	'predicate',
])

/** Lists every `part` a `GlossaryGap` names, frozen. */
export const GAP_PARTS: ReadonlyArray<NonNullable<GlossaryGap['part']>> = Object.freeze([
	'definition',
	'rule',
	'group',
	'factor',
	'equation',
	'deduction',
	'pass',
	'line',
	'scope',
	'phase',
	'task',
])

/**
 * Holds how many levels of lines the published `Account` shape spells out.
 *
 * @remarks
 * A shape refuses cycles and an account nests as deep as its rules chain, so a line past this level
 * is any JSON value in the shape, and `isAccount` stays the authority on it. The schema is about
 * 5 KB for each level.
 */
export const ACCOUNT_SHAPE_DEPTH = 6

/**
 * Lists every `ProvenanceCategory` literal, frozen — the one home the result guards
 * check the union from, so a category added to `types.ts` is added here
 * rather than silently rejected by `isProvenance`.
 */
export const PROVENANCE_CATEGORIES: readonly ProvenanceCategory[] = Object.freeze([
	'extracted',
	'proposed',
	'carried',
	'default',
	'computed',
	'subject',
])

/**
 * Lists every `InterpretStage` literal in pipeline order, frozen — the one home
 * the result guards check the union from.
 */
export const INTERPRET_STAGES: readonly InterpretStage[] = Object.freeze([
	'normalize',
	'extract',
	'clarify',
	'format',
	'generate',
])

/** Caps text accepted by the built-in normalizer and number reader at 65,536 UTF-16 units. */
export const INTERPRET_TEXT_LIMIT = 65_536

/**
 * Lists every `InterpretErrorCode` literal, frozen — the one home the result guards
 * check the union from.
 */
export const INTERPRET_ERROR_CODES: readonly InterpretErrorCode[] = Object.freeze([
	'TEXT_LIMIT',
	'NORMALIZE_FAILED',
	'EXTRACT_FAILED',
	'CLARIFY_FAILED',
	'FORMAT_FAILED',
	'GENERATE_FAILED',
	'NO_RECIPE',
	'LOW_CONFIDENCE',
	'DEFINITION',
	'LEXICON',
	'GLOSSARY',
	'INTERPRETATION',
	'VERSION',
	'AMENDMENT',
	'OPTIONS',
	'DESTROYED',
])

// === The number reader's vocabulary: general English, no domain's

/**
 * Holds the shapes `NumberReader` recognizes a number by.
 *
 * @remarks
 * `admitted` checks the whole digit-holding token. The currency, digit, and word scanners carry
 * the sticky flag, so their call sites build a fresh `RegExp` from each.
 */
export const READER_SHAPES = Object.freeze({
	admitted:
		/^(?:(?:(?:us\$|usd|\$)[ \t]*)?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:%|k|mil|mill|million|thousand|grand|ish)?|(?:us\$|usd|\$)[ \t]*(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:m|mm|b|bn))$/i,
	currency: /(?:us\$|c\$|a\$|usd[ \t]*(?=\.?\d)|\$|\u20ac|\u00a3|\u00a5)[ \t]*(?=\.?\d)/iy,
	digit: /\d+(?:,\d+)*(?:\.\d+)?|\.\d+/y,
	word: /[a-z]+(?:'[a-z]+)*/iy,
})

/** Holds the values number words and scale words read to. */
export const READER_SCALES = Object.freeze({
	digit: Object.freeze<Record<string, number>>({
		thousand: 1e3,
		k: 1e3,
		grand: 1e3,
		hundred: 100,
		million: 1e6,
		mil: 1e6,
		mill: 1e6,
		mn: 1e6,
		billion: 1e9,
		bn: 1e9,
	}),
	word: Object.freeze<Record<string, number>>({
		thousand: 1e3,
		grand: 1e3,
		million: 1e6,
		mil: 1e6,
		billion: 1e9,
	}),
	units: Object.freeze<Record<string, number>>({
		zero: 0,
		one: 1,
		two: 2,
		three: 3,
		four: 4,
		five: 5,
		six: 6,
		seven: 7,
		eight: 8,
		nine: 9,
		ten: 10,
		eleven: 11,
		twelve: 12,
		thirteen: 13,
		fourteen: 14,
		fifteen: 15,
		sixteen: 16,
		seventeen: 17,
		eighteen: 18,
		nineteen: 19,
	}),
	tens: Object.freeze<Record<string, number>>({
		twenty: 20,
		thirty: 30,
		forty: 40,
		fifty: 50,
		sixty: 60,
		seventy: 70,
		eighty: 80,
		ninety: 90,
	}),
})

/**
 * Matches a digit or number word, the least any text must hold before a number scan can find one.
 *
 * @remarks
 * A text this pattern misses holds no number, so a scan skips it whole.
 */
export const NUMBER_CANDIDATE_PATTERN =
	/\d|(?<![a-z])(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|grand|mil|dozen|half|quarter|once|twice|thrice|couple|few|several|handful|dozens|hundreds|thousands|pair|trio)(?![a-z])/i

/** Holds the word lists `NumberReader` reads a number's surroundings by. */
export const READER_WORDS = Object.freeze({
	synonyms: Object.freeze<Record<string, string>>({
		hr: 'hour',
		hrs: 'hour',
		min: 'minute',
		mins: 'minute',
		yr: 'year',
		yrs: 'year',
		mo: 'month',
		mos: 'month',
		mth: 'month',
		mths: 'month',
		wk: 'week',
		wks: 'week',
		kilo: 'kg',
		kilos: 'kg',
		kgs: 'kg',
		kilogram: 'kg',
		kilograms: 'kg',
		kilogramme: 'kg',
		kilogrammes: 'kg',
		kms: 'km',
		kilometer: 'km',
		kilometers: 'km',
		kilometre: 'km',
		kilometres: 'km',
		gal: 'gallon',
		gals: 'gallon',
		sq: 'square',
		ft: 'foot',
		feet: 'foot',
		footage: 'foot',
		bdrm: 'bedroom',
		bdrms: 'bedroom',
		people: 'person',
		persons: 'person',
		ppl: 'person',
	}),
	per: Object.freeze(new Set('per a an each every /'.split(' '))),
	months: Object.freeze(
		new Set(
			'january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec'.split(
				' ',
			),
		),
	),
	yearCues: Object.freeze(
		new Set(
			'in since from by until till year during back before after of for spring summer fall autumn winter early late mid fiscal fy class'.split(
				' ',
			),
		),
	),
	references: Object.freeze(
		new Set(
			'ext extension x no number phone tel telephone fax cell mobile call text order invoice ticket case ref reference account acct id zip zipcode code apt apartment unit flat suite ste room rm building bldg floor page pg version ver model part route hwy highway box po pin step option phase line gate dock bay lot site tier level group batch employee badge form chapter section table figure appendix article paragraph'.split(
				' ',
			),
		),
	),
	referenceLinks: Object.freeze(new Set('is : = # number no'.split(' '))),
	streets: Object.freeze(
		new Set(
			'street st avenue ave road rd boulevard blvd drive dr lane ln way court ct place pl terrace'.split(
				' ',
			),
		),
	),
	generalUnits: Object.freeze(
		new Set(
			'second minute hour day week month year decade kg gram pound lb lbs ton tonne ounce oz km mile meter metre foot inch yard acre hectare liter litre gallon sqft'.split(
				' ',
			),
		),
	),
	timeUnits: Object.freeze(new Set('second minute hour day week month year decade'.split(' '))),
	calendarPeriods: Object.freeze(new Set('day week month year'.split(' '))),
	countedOver: Object.freeze(new Set('for over'.split(' '))),
	foreignCurrency: Object.freeze(
		new Set('euro eur gbp cad aud yen rupee peso franc sterling cent'.split(' ')),
	),
	dollars: Object.freeze(new Set('dollars dollar bucks buck usd'.split(' '))),
	hedgesBefore: Object.freeze(
		new Set(
			'about around approximately approx roughly nearly almost estimated under maximum minimum max somewhere'.split(
				' ',
			),
		),
	),
	hedgesNear: Object.freeze(new Set('maybe perhaps probably possibly'.split(' '))),
	hedgePairs: Object.freeze(
		new Set(
			'close_to up_to at_least at_most no_more no_less more_than less_than fewer_than just_under just_over well_over slightly_over little_over something_like not_exceeding'.split(
				' ',
			),
		),
	),
	doubtPairs: Object.freeze(
		new Set('i_think i_guess i_believe not_sure might_be could_be may_be'.split(' ')),
	),
	hedgesAfter: Object.freeze(new Set('ish max tops minimum something odd'.split(' '))),
	hedgeAfterPairs: Object.freeze(
		new Set('or_so or_thereabouts give_or at_most at_least or_more or_less'.split(' ')),
	),
	corrections: Object.freeze(
		new Set(
			'wait actually correction scratch rather instead mistake mistaken oops typo meant previously formerly previous prior former ago been old original originally initially earlier'.split(
				' ',
			),
		),
	),
	correctionPairs: Object.freeze(new Set('used_to make_that i_mean hang_on'.split(' '))),
	suspectBefore: Object.freeze(new Set('last past not'.split(' '))),
	offsetBefore: Object.freeze(new Set('in within after'.split(' '))),
	verbLastBefore: Object.freeze(
		new Set("will would should could might may can to it'll they'll we'll that'll".split(' ')),
	),
	putInBefore: Object.freeze(new Set('put puts putting logged clocked'.split(' '))),
	changes: Object.freeze(
		new Set(
			'was were now new old changed change update updated raised lowered increased decreased reduced dropped went going up down instead rather actually before then originally but'.split(
				' ',
			),
		),
	),
	compositeCues: Object.freeze(new Set('twice thrice double triple respectively'.split(' '))),
	loose: Object.freeze(
		new Set('couple few several handful dozens hundreds thousands pair trio'.split(' ')),
	),
	magnitudes: Object.freeze(new Set('hundred thousand grand million k'.split(' '))),
	gluedScales: Object.freeze(new Set('k mil mill million thousand grand'.split(' '))),
	functions: Object.freeze(
		new Set(
			'a an the this that these those my our your his her their its it i we you he she they me us them and or but plus so if then than while though although because as at by for from in into of off on onto out over per to under up via with within without about around between before after during until till through across is are was were be been being am do does did has have had will would should can could may might must shall need needs want wants get gets getting got take takes taking took make makes making made use using used put puts pay pays paying paid spend spending charge charges charging cost costs running run runs not no yes also too very just only still now here there what which who how when where why each every all both some any more most much many other another please thanks thank hi hello today tomorrow yesterday tonight next again however looking trying hoping going gonna wondering calculate compute estimate figure work quote extra additional separate different regular'.split(
				' ',
			),
		),
	),
	abbreviations: Object.freeze(
		new Set(
			'sq ft ext approx no mr mrs ms dr st vs est apt ste hrs hr yrs yr mos mo mins min wk wks kg kgs km kms lb lbs oz gal gals'.split(
				' ',
			),
		),
	),
	columnAbbreviations: Object.freeze(
		new Set(
			'avg pct inc co corp ltd vol fig tab adj seas unadj prev curr med std dev tot ann qtr dept div excl incl misc natl intl govt fed mkt rev ch pt nos'.split(
				' ',
			),
		),
	),
	notOneBefore: Object.freeze(
		new Set('no this that the another which each every any a an my our some only'.split(' ')),
	),
	notOneAfter: Object.freeze(new Set('of more last thing question off'.split(' '))),
	workOut: Object.freeze(new Set('work worked working works figure figured figuring'.split(' '))),
	dimensions: Object.freeze(new Set(['x', '\u00d7', 'by', 'times'])),
	alternatives: Object.freeze(new Set('range to or'.split(' '))),
	sentenceEnds: Object.freeze(new Set('. ! ? ;'.split(' '))),
	segmentMarks: Object.freeze(new Set(', : ( ) and but plus while though although'.split(' '))),
	ageBefore: Object.freeze(new Set("age aged turned turning i'm im he's she's".split(' '))),
})

/** Lists every `NumberUnreadable` reason, frozen, for the shape that describes a read number. */
export const NUMBER_UNREADABLE_REASONS: readonly NumberUnreadable[] = Object.freeze([
	'undeclared',
	'fraction',
	'foreign currency',
	'grouping',
	'signed',
	'shorthand',
	'spoken',
	'joined',
	'frequency',
	'loose',
	'range',
	'dimensions',
	'overflow',
	'precision',
])

/** Limits the refusal records carried by one compilation or interpretation to 32. */
export const NUMBER_REFUSAL_LIMIT = 32

/** Lists the frozen vocabulary of first refusal decisions described by `NumberRefusalReason`. */
export const NUMBER_REFUSAL_REASONS: readonly NumberRefusalReason[] = Object.freeze([
	'before',
	'after',
	'unreadable',
	'tie',
	'conflict',
	'correction',
	'negation',
	'unanchored',
	'collection',
	'dimension',
	'part',
])

/**
 * Lists every {@link QuantityDimension} literal, frozen.
 *
 * @example
 * ```ts
 * import { QUANTITY_DIMENSIONS } from '@orkestrel/interpret'
 *
 * QUANTITY_DIMENSIONS.includes('duration') // true
 * ```
 */
export const QUANTITY_DIMENSIONS: readonly QuantityDimension[] = Object.freeze([
	'count',
	'ratio',
	'currency',
	'duration',
	'length',
	'mass',
	'volume',
	'temperature',
])

/**
 * Lists every {@link BoundRelation} literal, frozen.
 *
 * @example
 * ```ts
 * import { BOUND_RELATIONS } from '@orkestrel/interpret'
 *
 * BOUND_RELATIONS.includes('between') // true
 * ```
 */
export const BOUND_RELATIONS: readonly BoundRelation[] = Object.freeze([
	'above',
	'below',
	'from',
	'to',
	'between',
])

/**
 * Lists every {@link FieldStatus} literal, frozen.
 *
 * @example
 * ```ts
 * import { FIELD_STATUSES } from '@orkestrel/interpret'
 *
 * FIELD_STATUSES.includes('settled') // true
 * ```
 */
export const FIELD_STATUSES: readonly FieldStatus[] = Object.freeze([
	'settled',
	'defaulted',
	'optional',
	'blocked',
	'missing',
	'doubted',
	'faulted',
])

/**
 * Holds the closed catalog of canonical {@link QuantityUnit} definitions keyed by lowercase unit name.
 *
 * @remarks
 * Currencies are isolated bases with no cross-currency rate table; duration splits fixed-length
 * `'second'` fiber units from calendar `'month'` fiber units; `'temperature'` carries affine offsets to
 * `'kelvin'`; `'volume'` uses exact US liquid gallon parity (`473176473 / 125000000` liters).
 *
 * @example
 * ```ts
 * import { QUANTITY_UNITS } from '@orkestrel/interpret'
 *
 * QUANTITY_UNITS.hour?.numerator // 3600n
 * ```
 */
export const QUANTITY_UNITS: Readonly<Record<string, QuantityUnit>> = Object.freeze({
	each: Object.freeze({
		unit: 'each',
		dimension: 'count',
		base: 'each',
		numerator: 1n,
		denominator: 1n,
	}),
	fraction: Object.freeze({
		unit: 'fraction',
		dimension: 'ratio',
		base: 'fraction',
		numerator: 1n,
		denominator: 1n,
	}),
	percent: Object.freeze({
		unit: 'percent',
		dimension: 'ratio',
		base: 'fraction',
		numerator: 1n,
		denominator: 100n,
	}),
	usd: Object.freeze({
		unit: 'usd',
		dimension: 'currency',
		base: 'usd',
		numerator: 1n,
		denominator: 1n,
	}),
	eur: Object.freeze({
		unit: 'eur',
		dimension: 'currency',
		base: 'eur',
		numerator: 1n,
		denominator: 1n,
	}),
	gbp: Object.freeze({
		unit: 'gbp',
		dimension: 'currency',
		base: 'gbp',
		numerator: 1n,
		denominator: 1n,
	}),
	cad: Object.freeze({
		unit: 'cad',
		dimension: 'currency',
		base: 'cad',
		numerator: 1n,
		denominator: 1n,
	}),
	aud: Object.freeze({
		unit: 'aud',
		dimension: 'currency',
		base: 'aud',
		numerator: 1n,
		denominator: 1n,
	}),
	chf: Object.freeze({
		unit: 'chf',
		dimension: 'currency',
		base: 'chf',
		numerator: 1n,
		denominator: 1n,
	}),
	jpy: Object.freeze({
		unit: 'jpy',
		dimension: 'currency',
		base: 'jpy',
		numerator: 1n,
		denominator: 1n,
	}),
	millisecond: Object.freeze({
		unit: 'millisecond',
		dimension: 'duration',
		base: 'second',
		numerator: 1n,
		denominator: 1000n,
	}),
	second: Object.freeze({
		unit: 'second',
		dimension: 'duration',
		base: 'second',
		numerator: 1n,
		denominator: 1n,
	}),
	minute: Object.freeze({
		unit: 'minute',
		dimension: 'duration',
		base: 'second',
		numerator: 60n,
		denominator: 1n,
	}),
	hour: Object.freeze({
		unit: 'hour',
		dimension: 'duration',
		base: 'second',
		numerator: 3600n,
		denominator: 1n,
	}),
	day: Object.freeze({
		unit: 'day',
		dimension: 'duration',
		base: 'second',
		numerator: 86400n,
		denominator: 1n,
	}),
	week: Object.freeze({
		unit: 'week',
		dimension: 'duration',
		base: 'second',
		numerator: 604800n,
		denominator: 1n,
	}),
	month: Object.freeze({
		unit: 'month',
		dimension: 'duration',
		base: 'month',
		numerator: 1n,
		denominator: 1n,
	}),
	year: Object.freeze({
		unit: 'year',
		dimension: 'duration',
		base: 'month',
		numerator: 12n,
		denominator: 1n,
	}),
	decade: Object.freeze({
		unit: 'decade',
		dimension: 'duration',
		base: 'month',
		numerator: 120n,
		denominator: 1n,
	}),
	millimeter: Object.freeze({
		unit: 'millimeter',
		dimension: 'length',
		base: 'meter',
		numerator: 1n,
		denominator: 1000n,
	}),
	centimeter: Object.freeze({
		unit: 'centimeter',
		dimension: 'length',
		base: 'meter',
		numerator: 1n,
		denominator: 100n,
	}),
	meter: Object.freeze({
		unit: 'meter',
		dimension: 'length',
		base: 'meter',
		numerator: 1n,
		denominator: 1n,
	}),
	kilometer: Object.freeze({
		unit: 'kilometer',
		dimension: 'length',
		base: 'meter',
		numerator: 1000n,
		denominator: 1n,
	}),
	inch: Object.freeze({
		unit: 'inch',
		dimension: 'length',
		base: 'meter',
		numerator: 254n,
		denominator: 10000n,
	}),
	foot: Object.freeze({
		unit: 'foot',
		dimension: 'length',
		base: 'meter',
		numerator: 3048n,
		denominator: 10000n,
	}),
	yard: Object.freeze({
		unit: 'yard',
		dimension: 'length',
		base: 'meter',
		numerator: 9144n,
		denominator: 10000n,
	}),
	mile: Object.freeze({
		unit: 'mile',
		dimension: 'length',
		base: 'meter',
		numerator: 1609344n,
		denominator: 1000n,
	}),
	gram: Object.freeze({
		unit: 'gram',
		dimension: 'mass',
		base: 'gram',
		numerator: 1n,
		denominator: 1n,
	}),
	kilogram: Object.freeze({
		unit: 'kilogram',
		dimension: 'mass',
		base: 'gram',
		numerator: 1000n,
		denominator: 1n,
	}),
	ounce: Object.freeze({
		unit: 'ounce',
		dimension: 'mass',
		base: 'gram',
		numerator: 45359237n,
		denominator: 1600000n,
	}),
	pound: Object.freeze({
		unit: 'pound',
		dimension: 'mass',
		base: 'gram',
		numerator: 45359237n,
		denominator: 100000n,
	}),
	milliliter: Object.freeze({
		unit: 'milliliter',
		dimension: 'volume',
		base: 'liter',
		numerator: 1n,
		denominator: 1000n,
	}),
	liter: Object.freeze({
		unit: 'liter',
		dimension: 'volume',
		base: 'liter',
		numerator: 1n,
		denominator: 1n,
	}),
	gallon: Object.freeze({
		unit: 'gallon',
		dimension: 'volume',
		base: 'liter',
		numerator: 473176473n,
		denominator: 125000000n,
	}),
	kelvin: Object.freeze({
		unit: 'kelvin',
		dimension: 'temperature',
		base: 'kelvin',
		numerator: 1n,
		denominator: 1n,
	}),
	celsius: Object.freeze({
		unit: 'celsius',
		dimension: 'temperature',
		base: 'kelvin',
		numerator: 1n,
		denominator: 1n,
		offset: Object.freeze([27315n, 100n] as const),
	}),
	fahrenheit: Object.freeze({
		unit: 'fahrenheit',
		dimension: 'temperature',
		base: 'kelvin',
		numerator: 5n,
		denominator: 9n,
		offset: Object.freeze([45967n, 100n] as const),
	}),
})

/**
 * Maps every context-free unit spelling, canonical name or alias, to its {@link QuantityUnit} in a frozen record.
 *
 * @remarks
 * No caller can change a spelling, and the record has no prototype, so no inherited name reads as
 * one. Keys are lowercase with no trailing dot. The letters `m`, `s`, `g`, `l`, `c`,
 * `f`, and `k` are absent because `parseQuantityUnit` resolves them only beside a declared measure.
 *
 * @example
 * ```ts
 * import { QUANTITY_ALIASES } from '@orkestrel/interpret'
 *
 * QUANTITY_ALIASES['hrs']?.unit // 'hour'
 * QUANTITY_ALIASES['m'] // undefined
 * ```
 */
export const QUANTITY_ALIASES: Readonly<Record<string, QuantityUnit>> = Object.freeze(
	Object.assign(
		Object.create(null),
		...Object.entries({
			each: 'ea',
			percent: '% pct percentage',
			usd: '$ us$ dollar dollars buck bucks',
			eur: '€ euro euros',
			gbp: '£ sterling',
			cad: 'c$ ca$',
			aud: 'a$ au$',
			chf: 'franc francs',
			jpy: '¥ yen',
			millisecond: 'milliseconds ms msec msecs',
			second: 'seconds sec secs',
			minute: 'minutes min mins',
			hour: 'hours hr hrs',
			day: 'days',
			week: 'weeks wk wks',
			month: 'months mo mos mth mths',
			year: 'years yr yrs',
			decade: 'decades',
			millimeter: 'millimeters millimetre millimetres mm',
			centimeter: 'centimeters centimetre centimetres cm',
			meter: 'meters metre metres',
			kilometer: 'kilometers kilometre kilometres km kms',
			inch: 'inches',
			foot: 'feet ft',
			yard: 'yards yd yds',
			mile: 'miles mi',
			gram: 'grams gramme grammes gm gms',
			kilogram: 'kilograms kilogramme kilogrammes kg kgs kilo kilos',
			ounce: 'ounces oz',
			pound: 'pounds lb lbs',
			milliliter: 'milliliters millilitre millilitres ml',
			liter: 'liters litre litres',
			gallon: 'gallons gal gals',
			kelvin: 'kelvins °k',
			celsius: '°c degc',
			fahrenheit: '°f degf',
		}).flatMap(([name, aliases]) => {
			const unit = QUANTITY_UNITS[name]
			return unit === undefined
				? []
				: aliases.split(' ').map((alias): Record<string, QuantityUnit> => ({ [alias]: unit }))
		}),
		QUANTITY_UNITS,
	),
)

/**
 * Lists the connector tokens allowed between constituent parts of a compound physical or count phrase.
 *
 * @example
 * ```ts
 * import { QUANTITY_JOINERS } from '@orkestrel/interpret'
 *
 * QUANTITY_JOINERS.includes('and') // true
 * ```
 */
export const QUANTITY_JOINERS: readonly string[] = Object.freeze(['and', ', and', 'plus', '+', '&'])

/**
 * Holds leading and trailing cue phrases that introduce {@link QuantityBound} relations in text.
 *
 * @example
 * ```ts
 * import { BOUND_CUES } from '@orkestrel/interpret'
 *
 * BOUND_CUES.from.includes('at least') // true
 * ```
 */
export const BOUND_CUES: Readonly<{
	readonly above: readonly string[]
	readonly below: readonly string[]
	readonly from: readonly string[]
	readonly to: readonly string[]
	readonly afterFrom: readonly string[]
	readonly afterTo: readonly string[]
	readonly between: readonly string[]
}> = Object.freeze({
	above: Object.freeze(['more than', 'over', 'above', 'greater than', 'exceeding']),
	below: Object.freeze(['less than', 'fewer than', 'under', 'below']),
	from: Object.freeze(['at least', 'minimum', 'min', 'no less than', 'not less than']),
	to: Object.freeze([
		'at most',
		'up to',
		'maximum',
		'max',
		'no more than',
		'not more than',
		'not exceeding',
	]),
	afterFrom: Object.freeze(['or more', 'and up', 'at least', 'minimum', 'min']),
	afterTo: Object.freeze(['or less', 'or fewer', 'at most', 'maximum', 'max', 'tops']),
	between: Object.freeze(['between', 'from']),
})

/**
 * Lists past-plan correction cue phrases that supersede an earlier numeric option on measured rules.
 *
 * @example
 * ```ts
 * import { CORRECTION_CUES } from '@orkestrel/interpret'
 *
 * CORRECTION_CUES.includes('first planned') // true
 * ```
 */
export const CORRECTION_CUES: readonly string[] = Object.freeze([
	'initially',
	'originally',
	'first planned',
	'previously',
	'formerly',
	'used to be',
	'was going to be',
	'were going to be',
])

/**
 * Holds negation and replacement contrast cues used to refuse superseded values on measured rules.
 *
 * @example
 * ```ts
 * import { CONTRAST_CUES } from '@orkestrel/interpret'
 *
 * CONTRAST_CUES.replacement.includes('instead of') // true
 * ```
 */
export const CONTRAST_CUES: Readonly<{
	readonly negation: readonly string[]
	readonly replacement: readonly string[]
}> = Object.freeze({
	negation: Object.freeze(['not']),
	replacement: Object.freeze(['instead of', 'rather than']),
})

/**
 * Lists explicit opening cues that permit anchored follow-up verbal revision on an already settled turn.
 *
 * @example
 * ```ts
 * import { REVISION_CUES } from '@orkestrel/interpret'
 *
 * REVISION_CUES.includes('actually') // true
 * ```
 */
export const REVISION_CUES: readonly string[] = Object.freeze([
	'wait',
	'actually',
	'sorry',
	'change',
	'update',
	'make that',
	'set',
	'revise',
	'instead',
	'correction',
])

/** Lists every `NumberForeign` kind, frozen, for the shape that describes a read number. */
export const NUMBER_FOREIGN_KINDS: readonly NumberForeign[] = Object.freeze([
	'plan',
	'phone',
	'date',
	'time',
	'identifier',
	'ordinal',
	'list',
	'age',
	'past',
	'period',
	'reference',
	'zip',
	'address',
	'year',
])

/** Lists every {@link DeclarationForm} literal, frozen. */
export const DECLARATION_FORMS: readonly DeclarationForm[] = Object.freeze([
	'stacked',
	'card',
	'table',
	'rotated',
	'inline',
])

/** Matches rotated `<value [unit]> -- <label>` declaration lines. */
export const DECLARATION_ROTATED_PATTERN =
	/^\s*([+-]?\d[\d,]*(?:\.\d+)?(?:\s+[A-Za-z%$°]+){0,2})\s+--\s+([A-Za-z][A-Za-z0-9'_ ]*?)\s*[.;]?\s*$/u

/** Matches punctuated `label: value`, `label :: value`, `[label] => value`, `label = value`, or `label - value` clause prefixes. */
export const DECLARATION_PUNCTUATED_PATTERN =
	/(?:\[([A-Za-z][A-Za-z0-9'_-]{0,60})\]|((?:[A-Za-z][A-Za-z0-9'_]*\s+){0,5}[A-Za-z][A-Za-z0-9'_]*))\s*(?:::|=>|:|=|\s[-–—]\s)\s*$/u

/** Matches natural-language worded declaration clause prefixes preceding a numeric reading. */
export const DECLARATION_WORDED_PATTERN =
	/((?:[A-Za-z][A-Za-z0-9'_]*\s+){0,7}?[A-Za-z][A-Za-z0-9'_]*)\s+(?:stands at|stand at|registers at|registered at|came to|comes to|(?:(?:is|are|was|were)\s+)?(?:recorded|entered|listed|shown|noted|filed|logged)\s+(?:as|at)|(?:(?:is|are|was|were)\s+)?(?:measured|reported|set)\s+at|is|are|was|were|reads|read|marks|marked|shows|posts|posted|totals|totaled|reached|reaches|measures|measured|notes|noted|lists|listed|sets|equals|at|of)\s+$/iu

/**
 * Matches a separator, dash, open parenthesis, or cue word, the least a clause must hold to declare a value.
 *
 * @remarks
 * A clause this pattern misses holds no declaration, so the inline scan skips its number reading.
 * Every form that `DECLARATION_PUNCTUATED_PATTERN`, `DECLARATION_WORDED_PATTERN`, and the `colon`
 * and `paren` shapes of {@link DECLARATION_SHAPES} bind through must match here, with the case
 * folding of their flags.
 */
export const DECLARATION_BINDER_PATTERN =
	/[:=>(–—-]|(?:at|to|as|of|is|are|was|were|reads?|marks|marked|shows|posts|posted|totals|totaled|reached|reaches|measures|measured|notes|noted|lists|listed|sets|equals)\s/iu

/** Matches a normalized calendar period header with an optional parenthesized qualifier. */
export const DECLARATION_PERIOD_PATTERN =
	/^(?:(?:19|20)\d{2}(?:\s*[-–—/]\s*(?:(?:19|20)\d{2}|\d{2}))?|(?:as\s+of\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(?:(?:[12]\d|3[01]|0?[1-9])(?:\s*,\s*|\s+))?(?:19|20)\d{2}|(?:fy|fiscal\s+year)\s*(?:19|20)\d{2}|q[1-4]\s*[-–—/]?\s*(?:19|20)\d{2}|(?:19|20)\d{2}\s*q[1-4]|(?:19|20)\d{2}\s*m(?:0[1-9]|1[0-2]))(?:\s*\([^()]{1,40}\))?$/iu

/**
 * Holds the shapes the declaration scanners split a clause, read a label, and admit a unit by.
 *
 * @remarks
 * `break` and `cue` are gates: each matches wherever `clause` or `DECLARATION_WORDED_PATTERN`
 * could, so a miss skips the costlier pattern. `clause` and `space` carry the global flag, so
 * running either writes its `lastIndex`; the scanners run their own copies and never write these.
 */
export const DECLARATION_SHAPES = Object.freeze({
	pipe: /^\s*([+-]?[$€£¥]?\s*\d[\d,]*(?:\.\d+)?(?:[ \t]+(?:[%$€£¥°]|[A-Za-z][A-Za-z/°'-]{0,19})){0,2})[ \t]+\|[ \t]+([A-Za-z][A-Za-z0-9'_ -]{0,60}?)\s*[.;]?\s*$/u,
	colon:
		/^(?:[ \t]+(?:[%$€£¥°]|[A-Za-z][A-Za-z/°'-]{0,19})){0,2}[ \t]*(?:::|->)[ \t]*([A-Za-z][A-Za-z0-9'_ -]{0,60}?)(?=[ \t]*[,.;]|[ \t]+(?:[+-]?[$€£¥]?\d[\d,]*(?:\.\d+)?(?:[ \t]+(?:[%$€£¥°]|[A-Za-z][A-Za-z/°'-]{0,19})){0,2}[ \t]*(?:::|->|\())|[ \t]*$)/u,
	paren:
		/^(?:[ \t]+(?:[%$€£¥°]|[A-Za-z][A-Za-z/°'-]{0,19})){0,2}[ \t]*\(\s*([A-Za-z][A-Za-z0-9'_ -]{0,60}?)\s*\)(?=[ \t]*[,.;]|[ \t]+(?:[+-]?[$€£¥]?\d)|[ \t]*$)/u,
	gap: /^[\s,;:-]*$/u,
	trailing: /^([ \t]+)([^\s,;:.!?()[\]]+)/,
	symbol: /^[%$€£¥]$/,
	code: /^(?:usd|eur|gbp|cad|aud|chf|jpy|cny)$/i,
	currency: /^\s*[$€£¥]/u,
	year: /^(?:19|20)\d{2}$/u,
	cue: /(?:^|\s)(?:at|to|as|of|is|are|was|were|reads?|marks|marked|shows|posts|posted|totals|totaled|reached|reaches|measures|measured|notes|noted|lists|listed|sets|equals)$/iu,
	qualifier:
		/^(?:in|of|per|as|for|to|at|by|on|from|with|see|or|and|not|no|approx|approximately|about|around|est|estimated|unaudited|audited|restated|adjusted)\b/iu,
	stop: /^(?:a|an|the|in|of|on|at|to|by|for|from|with|per|as|or|and|nor|but|not|no|if|when|while|where|then|than|that|this|these|those|it|its|there|here|which|who|whom|whose|what|how|see|check|refer|consult|compare)$/u,
	citation: /^(?:see|refer\s+to|consult)\s+/u,
	break: /[;|/]|\.(?:\s|$)/u,
	clause: /\s*(?:;|\s+\/\s+|\|)\s*|\.(?=\s|$)/gu,
	plain: /^[A-Za-z0-9'_]+(?: [A-Za-z0-9'_]+)*$/u,
	space: /\s+/gu,
	marker: /^(?:[-*•]\s+|\(?[a-z0-9]{1,2}[).]\s+|\[[a-z0-9]{1,2}\]\s*)/u,
	tail: /[\s:.–—-]+$/u,
	bracket: /^\[([a-z][a-z0-9 '_-]{0,60})\]$/u,
})

/** Matches bounded inline Markdown footnote markers (`[^label]`) inside table cells. */
export const TABLE_FOOTNOTE_PATTERN = /\[\^[^\]\r\n]{1,16}\]/gu
