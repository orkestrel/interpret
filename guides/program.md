# Program

> The program composition layer: a pure, JSON-serializable `ProgramDefinition`
> that composes one qualification with an optional rating, plus notices,
> authority, and batch aggregate policy, and a `Program` that executes that
> definition in one direction — qualify, select, rate, derive status, then decide.

Qualification decides whether rating happens: a globally ineligible, referred, or
failed subject never reaches the rater, and scoped ineligibility removes only the
matching line before the first rating call. Omitting `rating` authors a
first-class eligibility-only program — the rater is never invoked, an eligible
subject resolves to `'eligible'` (or `'conditional'` under an applied condition),
and status is never `'unrated'`; an authored rating with zero lines still yields
`'unrated'`, unchanged. A definition's `shape` is read at the door before anything else reads the
subject, and missing information reads `'incomplete'` with eligibility `'referral'` and no disposition.
The rater always receives what the door admitted; qualification and aggregate working projections
stay private to orchestration.
`Program` executes synchronously. Its result is repeatable only while inputs and
options stay unchanged and dependency behavior remains unchanged and deterministic.

`Program` performs no reasoning arithmetic. It owns orchestration and business
outcomes — notices, authority, status, dispositions, and batch aggregates — while
delegating eligibility to `Qualifier`, amounts and worksheets to `Rater`, and
logical or quantitative mechanics to the shared `@orkestrel/reason` engine behind
them. Every output is a fresh `ProgramResult` or `AggregateResult` carrying the
nested qualification and rating evidence, program determinations, trace, refusals,
status, optional disposition, and the `faults`, `repairs`, and `defaulted` a caller asks and reports from.
`Program` either receives injected qualifier,
rater, and engine instances (never destroyed by `Program`) or creates and owns
a four-reasoner engine (`quantitative`, `logical`, `symbolic`, `deductive`; `bail: false`),
letting owned qualifier and rater instances use their own compiled fast paths under
default validated construction, and destroying only what it owns in `destroy()`. Every `execute`
and `stream` call fires through `Program`'s typed `emitter`.
A result holds no sentence of this package: it carries typed state, and
`@orkestrel/interpret` words it.
Source: [`src/core`](../src/core). Surfaced through the `@src/core` barrel.

## Surface

Create a program, execute one subject, and inspect the nested results:

```ts
import { buildProgramDefinition, createProgram } from '@orkestrel/program'
import { createQualificationDefinition, createRuling } from '@orkestrel/qualifier'
import { buildLineDefinition, buildRatingDefinition } from '@orkestrel/rater'
import {
	createAtom,
	createFactorGroup,
	createLogicalDefinition,
	createQuantitativeDefinition,
	createRule,
	createStaticFactor,
} from '@orkestrel/reason'

const gates = createLogicalDefinition('gates', 'Eligibility gates', [
	createRule(
		'licensed',
		[createAtom('licensed', 'equals', false)],
		createAtom('blocked', 'equals', true),
	),
])

const qualification = createQualificationDefinition(
	'standard-qualification',
	'Standard qualification',
	[gates],
	{
		rulings: [
			createRuling('license', 'gates', 'licensed', 'restriction', {
				message: 'A license is required',
			}),
		],
	},
)

const base = buildLineDefinition(
	'base',
	'Base premium',
	createQuantitativeDefinition('base-rate', 'Base rate', [
		createFactorGroup('amount', 'sum', [createStaticFactor('minimum', 100)]),
	]),
)

const rating = buildRatingDefinition('standard-rating', 'Standard rating', [base])
const definition = buildProgramDefinition('standard', 'Standard program', qualification, rating)
const program = createProgram(definition)

const eligible = program.execute({ id: 'risk-1', licensed: true })
eligible.status // 'eligible'
eligible.rating?.total // 100

const ineligible = program.execute({ id: 'risk-2', licensed: false })
ineligible.status // 'ineligible'
ineligible.rating // undefined — the rater was not called

program.destroy()
```

The array overload is declared first and performs one aggregate-aware batch
execution:

```ts
const result = program.execute([
	{ id: 'a', licensed: true, amount: 10 },
	{ id: 'b', licensed: false, amount: 20 },
])

result.count // 2
result.subjects[0]?.status // 'eligible'
result.subjects[1]?.status // 'ineligible'
result.tallies.eligible.count // 1
result.tallies.ineligible.count // 1
```

A `ProgramManager` stores compiled programs without hiding them behind a second
business facade — the manager owns collection lifecycle, each `Program` owns
execution:

```ts
import { createProgramManager } from '@orkestrel/program'

const manager = createProgramManager()
manager.add(definition)

const standard = manager.program('standard')
standard?.execute(subject)

manager.destroy()
```

### Types

| Name                      | Kind      | Signature                                                                                                                                                                                                                                                                                                                                                                                     | Summary                                                                                                |
| ------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `Disposition`             | type      | `'approved' \| 'denied' \| 'submitted'`                                                                                                                                                                                                                                                                                                                                                       | Identifies a final authority outcome, derived from global eligibility.                                 |
| `Status`                  | type      | `(typeof STATUSES)[number]`                                                                                                                                                                                                                                                                                                                                                                   | Identifies the presentation and tally status derived from eligibility, conditions, and rating success. |
| `ProgramEffect`           | type      | `'notice' \| 'limit'`                                                                                                                                                                                                                                                                                                                                                                         | Identifies a post-qualification program determination effect.                                          |
| `ProgramPart`             | type      | `(typeof PROGRAM_PARTS)[number]`                                                                                                                                                                                                                                                                                                                                                              | Identifies the part of a run that opens a refusal's `path`.                                            |
| `ProgramErrorCode`        | type      | `'DUPLICATE' \| 'MISSING' \| 'DEFINITION' \| 'MISMATCH' \| 'RESERVED' \| 'DESTROYED'`                                                                                                                                                                                                                                                                                                         | Identifies a coded `ProgramError` programmer-error code.                                               |
| `ProgramInput`            | interface | `{ description?, notices?, authority?, aggregate?, metadata?, shape? }`                                                                                                                                                                                                                                                                                                                       | Describes the optional fields accepted by `buildProgramDefinition`.                                    |
| `NoticeInput`             | interface | `{ scope? }`                                                                                                                                                                                                                                                                                                                                                                                  | Describes the optional fields accepted by `buildNotice`.                                               |
| `AggregateInput`          | interface | `{ partition?, gates? }`                                                                                                                                                                                                                                                                                                                                                                      | Describes the optional fields accepted by `buildAggregateDefinition`.                                  |
| `Notice`                  | interface | `{ id, message, scope? }`                                                                                                                                                                                                                                                                                                                                                                     | Describes an authored, unconditional program notice.                                                   |
| `Determination`           | interface | `{ id, effect, state, scope?, message?, checks }`                                                                                                                                                                                                                                                                                                                                             | Describes one resolved notice or authority-limit outcome.                                              |
| `AggregateDefinition`     | interface | `{ fields, partition?, gates? }`                                                                                                                                                                                                                                                                                                                                                              | Describes batch aggregate fields, an optional partition field, and optional gates.                     |
| `AggregateProjection`     | interface | `{ count, sums, group? }`                                                                                                                                                                                                                                                                                                                                                                     | Describes one subject's private aggregate working projection.                                          |
| `AggregateGroup`          | interface | `{ key, count, sums }`                                                                                                                                                                                                                                                                                                                                                                        | Describes one batch aggregate partition.                                                               |
| `Tally`                   | interface | `{ count, sums }`                                                                                                                                                                                                                                                                                                                                                                             | Describes a status tally — a count plus summed aggregate fields.                                       |
| `ProgramDefinition`       | interface | `{ id, name, description?, qualification, rating?, notices?, authority?, aggregate?, metadata?, shape? }`                                                                                                                                                                                                                                                                                     | Describes a pure authored program definition.                                                          |
| `ProgramExtension`        | interface | `{ id?, name?, description?, qualification?, rating?, notices?, authority?, aggregate?, metadata?, shape? }`                                                                                                                                                                                                                                                                                  | Carries optional overrides merged over a `ProgramDefinition`.                                          |
| `ProgramResult`           | interface | `{ id, name, eligibility, status, disposition?, qualification, rating?, determinations, success, trace, refusals, faults, repairs, defaulted }`                                                                                                                                                                                                                                               | Describes one subject's complete program outcome.                                                      |
| `AggregateSummary`        | interface | `{ id, name, determinations, groups, tallies, count, sums, success, trace, refusals, faults, repairs, defaulted }`                                                                                                                                                                                                                                                                            | Describes a batch program summary across every subject without retaining per-subject results.          |
| `ProgramBatchOptions`     | interface | `{ trace?, results? }`                                                                                                                                                                                                                                                                                                                                                                        | Describes the options for the `ProgramBatch` constructor.                                              |
| `ProgramBatchSlot`        | interface | `{ admission, projection }`                                                                                                                                                                                                                                                                                                                                                                   | Describes one prepared batch slot, consumed once by `ProgramBatchInterface.take`.                      |
| `ProgramBatchGate`        | interface | `{ determinations, refusals, resolved, trace }`                                                                                                                                                                                                                                                                                                                                               | Describes the batch-level gate outcome folded into `ProgramBatchInterface.summary`.                    |
| `ProgramBatchInterface`   | interface | `{ count, advance(), whole, sums(), groups(), results(), prepare(), take(), record(), summary() }`                                                                                                                                                                                                                                                                                            | Defines the per-call accumulator of one batch or stream execution on a compiled program.               |
| `AggregateResult`         | interface | `{ subjects }`                                                                                                                                                                                                                                                                                                                                                                                | Describes a batch program outcome across every subject.                                                |
| `ProgramEventMap`         | type      | `{ readonly qualify: readonly [result: QualificationResult]; readonly rate: readonly [result: RatingResult]; readonly determine: readonly [result: Determination]; readonly decide: readonly [disposition: Disposition, result: ProgramResult]; readonly execute: readonly [result: ProgramResult]; readonly aggregate: readonly [result: AggregateResult]; readonly destroy: readonly []; }` | Describes the push observation surface of a `ProgramInterface`.                                        |
| `ProgramOptions`          | interface | `{ qualifier?, rater?, engine?, validate?, trace?, on?, error? }`                                                                                                                                                                                                                                                                                                                             | Describes the options for `createProgram` / the `Program` constructor.                                 |
| `ProgramInterface`        | interface | `{ id, name, definition, emitter, execute(), stream(), validate(), destroy() }`                                                                                                                                                                                                                                                                                                               | Defines one compiled program that composes one qualifier and one rater over a shared reason engine.    |
| `ProgramManagerEventMap`  | type      | `{ readonly add: readonly [id: string]; readonly remove: readonly [id: string]; readonly destroy: readonly []; }`                                                                                                                                                                                                                                                                             | Describes the push observation surface of a `ProgramManagerInterface`.                                 |
| `ProgramManagerSnapshot`  | interface | `{ programs, validate, trace }`                                                                                                                                                                                                                                                                                                                                                               | Describes a serializable snapshot of a `ProgramManagerInterface`.                                      |
| `ProgramManagerOptions`   | interface | `{ qualifier?, rater?, engine?, snapshot?, programs?, validate?, trace?, on?, error? }`                                                                                                                                                                                                                                                                                                       | Describes the options for `createProgramManager` / the `ProgramManager` constructor.                   |
| `ProgramManagerInterface` | interface | `{ emitter, count, has(), program(), programs(), add(), remove(), snapshot(), destroy() }`                                                                                                                                                                                                                                                                                                    | Defines an ordered manager over compiled programs, sharing one qualifier and rater.                    |

Every public data member is `readonly`, every optional key is omitted rather than
`undefined`, and each name is single-word within its entity. Qualifier
supplies `Eligibility`, `MessageSlot`, `QualificationDefinition`, and `QualificationResult`;
rater supplies `RatingDefinition` and `RatingResult`; reason supplies
`CheckResult`, `LogicalDefinition`, `ReasonRefusal`, `Subject`, the engine, and the
`ReasonValidationResult` type `validate` returns; contract supplies `FieldPath` and
`JSONValue`; the emitter supplies the observation types.

### Constants

| Name                       | Kind  | Signature                                                                                 | Summary                                                                                                  |
| -------------------------- | ----- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `PROGRAM_EFFECTS`          | const | `readonly ProgramEffect[]`                                                                | Lists every `ProgramEffect` literal, the source the determination shape reads.                           |
| `PROGRAM_PARTS`            | const | `readonly ["qualification", "rating", "authority", "aggregate"]`                          | Lists every part that opens a refusal's `path`, in run order — the source the union derives from.        |
| `DISPOSITIONS`             | const | `readonly Disposition[]`                                                                  | Lists every `Disposition` literal, the source the disposition shape reads.                               |
| `DEFAULT_PROGRAM_VALIDATE` | const | `true`                                                                                    | Names the default definition validation policy, `true`, for `createProgram` / `ProgramManager.add`.      |
| `STATUSES`                 | const | `readonly ["ineligible", "referral", "incomplete", "conditional", "unrated", "eligible"]` | Lists every `Status` literal in tally order — the source the union and its guard derive from.            |
| `ELIGIBILITY_DISPOSITIONS` | const | `Readonly<Record<Eligibility, Disposition>>`                                              | Maps each global eligibility to its deterministic authority disposition.                                 |
| `AGGREGATE_KEY`            | const | `"aggregate"`                                                                             | Names the reserved working-subject key a batch's aggregate projection is written under, `'aggregate'`.   |
| `OUTCOME_KEY`              | const | `"outcome"`                                                                               | Names the reserved working-subject key the authority's outcome projection is written under, `'outcome'`. |

Every list and record is `Object.freeze`d; the reserved keys and
the validation default are primitives. The reserved keys exist only for composed
program execution — neither sibling package reserves these subject keys.
`completeTallies` writes every `Status` member as a literal record, and `isTallies`
checks membership through `STATUSES`.

### Errors

The error guard recognizes the shared brand across package copies and accepts
subclasses without requiring their name. It refuses transparent proxies and
unbranded look-alikes.

| Name             | Kind     | Signature                                                                                           | Summary                                                                                                                           |
| ---------------- | -------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `ProgramError`   | class    | `new (code: ProgramErrorCode, message: string, context?: unknown, cause?: unknown) => ProgramError` | Reports a coded programmer error thrown by the program layer, carrying a machine-readable code and an optional context and cause. |
| `isProgramError` | function | `(value: unknown) => value is ProgramError`                                                         | Determines whether a caught value is a `ProgramError`.                                                                            |

```ts
import { isProgramError, ProgramError } from '@orkestrel/program'

try {
	throw new ProgramError('RESERVED', 'Subject contains a reserved program key', 'aggregate')
} catch (error) {
	if (isProgramError(error)) error.code // 'RESERVED'
}
```

Eligibility and rating failures remain nested result evidence rather than throws.

### Validators

All guards are total: adversarial input returns `false`, never throws. Authored
inputs use exact-record posture. `isNotice` stays exact because `Notice` appears
only in authored definitions; result notices are `Determination` values.

Result guards use open posture. They admit unknown members and class instances,
refuse arrays, and accept an optional member when it is absent or `undefined`.
Use `isProgramResult`, `isAggregateSummary`, and `isAggregateResult` when a result arrives through a
borrowed `ProgramInterface`. Each composite guard checks the full nested closure,
except the string-dictionary leaves (`sums`, `scopes`), which certify own members
only — a value carrying them on a prototype is admitted unchecked.
Holding `isProgramResult` therefore also holds qualifier's published
`isQualificationResult` closure and rater's published `isRatingResult` closure.
A `validate` result belongs to `@orkestrel/reason`, so narrow one with the
`isReasonValidationResult` guard from that package.

| Name                       | Kind  | Signature                                 | Summary                                                                 |
| -------------------------- | ----- | ----------------------------------------- | ----------------------------------------------------------------------- |
| `isDisposition`            | const | `Guard<Disposition>`                      | Determines whether a value is a `Disposition` literal.                  |
| `isStatus`                 | const | `Guard<Status>`                           | Determines whether a value is a `Status` literal.                       |
| `isProgramEffect`          | const | `Guard<ProgramEffect>`                    | Determines whether a value is a `ProgramEffect` literal.                |
| `isNotice`                 | const | `Guard<Notice>`                           | Determines whether a value is an exact `Notice` record.                 |
| `isAggregateDefinition`    | const | `Guard<AggregateDefinition>`              | Determines whether a value is an exact `AggregateDefinition` record.    |
| `isProgramDefinition`      | const | `Guard<ProgramDefinition>`                | Determines whether a value is an exact `ProgramDefinition` record.      |
| `isProgramSums`            | const | `Guard<Readonly<Record<string, number>>>` | Determines whether a value is an open program sums record.              |
| `isDetermination`          | const | `Guard<Determination>`                    | Determines whether a value is an open result-side `Determination`.      |
| `isAggregateGroup`         | const | `Guard<AggregateGroup>`                   | Determines whether a value is an open result-side `AggregateGroup`.     |
| `isTally`                  | const | `Guard<Tally>`                            | Determines whether a value is an open result-side `Tally`.              |
| `isTallies`                | const | `Guard<Readonly<Record<Status, Tally>>>`  | Determines whether a value is a total open status-tally record.         |
| `isProgramResult`          | const | `Guard<ProgramResult>`                    | Determines whether a value is an open `ProgramResult`.                  |
| `isAggregateSummary`       | const | `Guard<AggregateSummary>`                 | Determines whether a value is an open `AggregateSummary`.               |
| `isAggregateResult`        | const | `Guard<AggregateResult>`                  | Determines whether a value is an open `AggregateResult`.                |
| `isProgramManagerSnapshot` | const | `Guard<ProgramManagerSnapshot>`           | Determines whether a value is an exact `ProgramManagerSnapshot` record. |

`isProgramSums` checks every own string-named member, including non-enumerable
members, as a JavaScript `number`; it ignores inherited and symbol-named members.
`isTallies` requires every status in `STATUSES`, while admitting unknown
members because `Record<Status, Tally>` does not forbid them.

```ts
import {
	isAggregateDefinition,
	isAggregateResult,
	isAggregateSummary,
	isDetermination,
	isDisposition,
	isNotice,
	isProgramDefinition,
	isProgramResult,
	isStatus,
} from '@orkestrel/program'

isDisposition('approved') // true
isStatus('conditional') // true
isNotice({ id: 'file', message: 'Subject retained for audit' }) // true
isAggregateDefinition({ fields: ['amount'], partition: 'location' }) // true
isProgramDefinition(definition) // true
isDetermination({ id: 'audit', effect: 'notice', state: 'met', checks: [] }) // true
isProgramResult(program.execute(subject)) // true
isAggregateResult(program.execute(subjects)) // true
```

`isProgramDefinition` establishes exact shape only (including non-empty `id`,
`name`, `notice.id`, `notice.message`, and `aggregate.fields`, enforced alongside
`isNotice` and `isAggregateDefinition`). `Program.validate` additionally checks
semantic references and delegates nested validation to qualifier and rater.

### Helpers

The program helpers are pure orchestration leaves. They do not reproduce qualifier,
rater, or reason logic. A message is split by `splitMessage` of `@orkestrel/qualifier`, a limit's
`checks` are the rule result's own, an authority and a gate pass the checks `collectPassRefusals` of
that package makes of a pass, and a refusal's path is nested by `nestRefusals` of
`@orkestrel/reason`.

| Name                           | Kind     | Signature                                                                                                                                                                                                                                                                                              | Summary                                                                                                                                                                          |
| ------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projectAggregateSummary`      | function | `(summary: AggregateSummary) => JSONValue \| undefined`                                                                                                                                                                                                                                                | Projects an `AggregateSummary` to JSON so non-finite numbers and cyclic or non-JSON values conform to `aggregateSummaryShape`.                                                   |
| `projectAggregateResult`       | function | `(result: AggregateResult) => JSONValue \| undefined`                                                                                                                                                                                                                                                  | Projects an `AggregateResult` to JSON so non-finite numbers and cyclic or non-JSON values conform to `aggregateResultShape`.                                                     |
| `projectProgramResult`         | function | `(result: ProgramResult) => JSONValue \| undefined`                                                                                                                                                                                                                                                    | Projects a result to the JSON its contract reads.                                                                                                                                |
| `projectDetermination`         | function | `(determination: Determination) => Determination`                                                                                                                                                                                                                                                      | Projects a determination's slots and checks to JSON, each on its own budget.                                                                                                     |
| `settleVerdict`                | function | `<T extends Pick<QualificationResult, 'success' \| 'refusals' \| 'faults'>>(part: T, contradictions?: readonly ReasonRefusal[]) => T`                                                                                                                                                                  | Holds a part's verdict to what the part names, so its `success` is false exactly when its own `refusals` or `faults` holds an entry.                                             |
| `settleQualification`          | function | `(result: QualificationResult, definition: QualificationDefinition) => QualificationResult`                                                                                                                                                                                                            | Settles a qualification, and each of its derivations, against the definition it answered.                                                                                        |
| `settleRating`                 | function | `(result: RatingResult, lines: readonly LineDefinition[]) => RatingResult`                                                                                                                                                                                                                             | Settles a rating, and each of its worksheets, against the lines it was asked for.                                                                                                |
| `collectAddedRefusals`         | function | `(id: string, before: Pick<QualificationResult, 'refusals'>, after: Pick<QualificationResult, 'success' \| 'refusals'>) => readonly ReasonRefusal[]`                                                                                                                                                   | Collects what a settled part contradicts of the success of the whole that holds it.                                                                                              |
| `collectValidation`            | function | `(part: ProgramPart, name: string, answer: unknown) => Pick<ReasonValidationResult, 'errors' \| 'warnings'>`                                                                                                                                                                                           | Collects what a borrowed part's validation says, each text under the part's name.                                                                                                |
| `collectQualificationRefusals` | function | `(result: QualificationResult) => readonly ReasonRefusal[]`                                                                                                                                                                                                                                            | Collects why a settled qualification refused: its own refusals, and each read of the run's own projection that found nothing.                                                    |
| `collectRatingRefusals`        | function | `(result: RatingResult, definition?: RatingDefinition) => readonly ReasonRefusal[]`                                                                                                                                                                                                                    | Collects why a settled rating refused: its own refusals, and each read of the run's own projection that found nothing.                                                           |
| `collectLogicalRefusals`       | function | `(part: ProgramPart, result: LogicalResult, definition?: LogicalDefinition) => readonly ReasonRefusal[]`                                                                                                                                                                                               | Collects why an authority or an aggregate's gates refused: the engine's own refusals, each read of the run's own projection that found nothing, and what its answer contradicts. |
| `matchesUnreadCheck`           | function | `(check: CheckResult, field: FieldPath) => boolean`                                                                                                                                                                                                                                                    | Determines whether a check left a field unread.                                                                                                                                  |
| `faultToRefusal`               | function | `(fault: AuditFault, path: readonly string[], located: Pick<ReasonRefusal, 'rule' \| 'group' \| 'factor'>, check?: CheckResult) => ReasonRefusal`                                                                                                                                                      | Projects a fault on the run's own projection to the `unread` refusal that names it.                                                                                              |
| `scanProgramShape`             | function | `(definition: ProgramDefinition) => ShapeScan`                                                                                                                                                                                                                                                         | Describes what is wrong with a program's shape, against the program itself.                                                                                                      |
| `findAggregateGap`             | function | `(shape: ContractShape, field: FieldPath) => string \| undefined`                                                                                                                                                                                                                                      | Reads what a shape says about an aggregate field or the partition.                                                                                                               |
| `buildRefusedQualification`    | function | `(definition: QualificationDefinition, admission: SubjectAdmission) => QualificationResult`                                                                                                                                                                                                            | Builds the qualification a subject refused at the program's door stands in for.                                                                                                  |
| `matchesNumberField`           | function | `(shape: ContractShape, field: FieldPath) => boolean`                                                                                                                                                                                                                                                  | Determines whether a field a shape declares can only hold a number a sum can read.                                                                                               |
| `isSettledResult`              | function | `(result: LogicalResult) => boolean`                                                                                                                                                                                                                                                                   | Determines whether a borrowed authority or gate read everything it needed.                                                                                                       |
| `isDefinitionRefusal`          | function | `(error: unknown) => boolean`                                                                                                                                                                                                                                                                          | Determines whether an error says a borrowed part refused a definition.                                                                                                           |
| `isInputFault`                 | function | `(fault: AuditFault) => boolean`                                                                                                                                                                                                                                                                       | Determines whether a fault names an input a question can be asked about.                                                                                                         |
| `selectProgramLines`           | function | `(lines: readonly LineDefinition[], scopes: Readonly<Record<string, Eligibility>>) => readonly LineDefinition[]`                                                                                                                                                                                       | Selects the rating lines a subject may be rated on from scoped eligibility.                                                                                                      |
| `deriveStatus`                 | function | `(definition: ProgramDefinition, qualification: QualificationResult, rating?: RatingResult) => Status`                                                                                                                                                                                                 | Derives the final program `Status` from a definition's rating policy and qualification/rating evidence.                                                                          |
| `eligibilityToDisposition`     | function | `(eligibility: Eligibility) => Disposition`                                                                                                                                                                                                                                                            | Maps a global `Eligibility` to its deterministic authority `Disposition`.                                                                                                        |
| `buildNoticeDeterminations`    | function | `(notices: readonly Notice[], subject: Readonly<Record<string, unknown>>) => readonly Determination[]`                                                                                                                                                                                                 | Resolves authored `Notice` values into unconditionally-applied `notice` `Determination` values.                                                                                  |
| `buildLimitDeterminations`     | function | `(definition: LogicalDefinition, result: LogicalResult, working: Readonly<Record<string, unknown>>) => readonly Determination[]`                                                                                                                                                                       | Converts a logical result's applied rules into `limit` `Determination` values.                                                                                                   |
| `buildProgramResult`           | function | `(definition: ProgramDefinition, qualification: QualificationResult, rating: RatingResult \| undefined, determinations: readonly Determination[], status: Status, options?: { readonly authority?: LogicalResult; readonly admission?: SubjectAdmission; }) => ProgramResult`                          | Assembles a `ProgramResult` from its qualification, rating, and determination parts — before or after authority.                                                                 |
| `buildOutcomeProjection`       | function | `(result: ProgramResult) => Readonly<Record<string, unknown>>`                                                                                                                                                                                                                                         | Builds the private authority outcome projection from an assembled program result.                                                                                                |
| `buildQualificationSubject`    | function | `(subject: Subject, aggregate?: AggregateProjection) => Subject`                                                                                                                                                                                                                                       | Adds optional aggregate context to a private subject copy for qualification.                                                                                                     |
| `findMissingScopes`            | function | `(definition: ProgramDefinition) => readonly string[]`                                                                                                                                                                                                                                                 | Returns authored scopes (qualification ruling scopes or notice scopes) that name no rating line on the program.                                                                  |
| `hasProgramKey`                | function | `(subject: Readonly<Record<string, unknown>>) => boolean`                                                                                                                                                                                                                                              | Determines whether a caller subject already carries a reserved program key.                                                                                                      |
| `assertProgramSubject`         | function | `(subject: unknown) => asserts subject is Subject`                                                                                                                                                                                                                                                     | Asserts a value is a valid program `Subject`, narrowing it in place.                                                                                                             |
| `assertProgramDefinition`      | function | `(definition: ProgramDefinition) => void`                                                                                                                                                                                                                                                              | Asserts a program definition's always-on construction invariants — missing scope references and duplicate rating-line or notice ids.                                             |
| `validateProgramDefinition`    | function | `(definition: ProgramDefinition, qualifier: QualifierInterface, engine: ReasonInterface) => ReasonValidationResult`                                                                                                                                                                                    | Validates a program definition's shape, references, and nested definitions.                                                                                                      |
| `formatGroupKey`               | function | `(subject: Subject, partition: FieldPath) => string`                                                                                                                                                                                                                                                   | Coerces a subject's partition-key field to its group-key string.                                                                                                                 |
| `sumFields`                    | function | `(sums: Readonly<Record<string, number>>, subject: Subject, fields: readonly FieldPath[]) => Readonly<Record<string, number>>`                                                                                                                                                                         | Folds one subject's finite aggregate field values into a sums record.                                                                                                            |
| `aggregateSums`                | function | `(subjects: readonly Subject[], fields: readonly FieldPath[]) => Readonly<Record<string, number>>`                                                                                                                                                                                                     | Sums aggregate fields across a batch of subjects.                                                                                                                                |
| `aggregateGroups`              | function | `(subjects: readonly Subject[], fields: readonly FieldPath[], partition?: FieldPath) => readonly AggregateGroup[]`                                                                                                                                                                                     | Partitions a batch of subjects by a field, summing aggregate fields per key.                                                                                                     |
| `buildAggregateProjection`     | function | `(subject: Subject, count: number, sums: Readonly<Record<string, number>>, groups: readonly AggregateGroup[], partition?: FieldPath) => AggregateProjection`                                                                                                                                           | Builds one subject's overall and optional group aggregate projection.                                                                                                            |
| `buildAggregateRecord`         | function | `(count: number, sums: Readonly<Record<string, number>>, groups: readonly AggregateGroup[]) => Readonly<Record<string, unknown>>`                                                                                                                                                                      | Builds the reserved-key record a batch aggregate-gate definition runs against.                                                                                                   |
| `buildEmptySums`               | function | `(fields: readonly FieldPath[]) => Readonly<Record<string, number>>`                                                                                                                                                                                                                                   | Builds a zero-sum record for a set of aggregate fields.                                                                                                                          |
| `buildEmptyTallies`            | function | `(fields: readonly FieldPath[]) => Readonly<Record<Status, Tally>>`                                                                                                                                                                                                                                    | Builds complete zero status tallies in `STATUSES` order.                                                                                                                         |
| `completeTallies`              | function | `(entries: Partial<Record<Status, Tally>>) => Readonly<Record<Status, Tally>>`                                                                                                                                                                                                                         | Completes a partial status tally record with zero entries for every missing `Status`.                                                                                            |
| `tallySubject`                 | function | `(tallies: Readonly<Record<Status, Tally>>, result: ProgramResult, subject: Subject, fields: readonly FieldPath[]) => Readonly<Record<Status, Tally>>`                                                                                                                                                 | Adds one subject's aggregate contribution to a status tally record.                                                                                                              |
| `buildAggregateResult`         | function | `(definition: ProgramDefinition, subjects: readonly ProgramResult[], determinations: readonly Determination[], groups: readonly AggregateGroup[], tallies: Readonly<Record<Status, Tally>>, sums: Readonly<Record<string, number>>, options?: { readonly gates?: LogicalResult; }) => AggregateResult` | Assembles one batch `AggregateResult` from its per-subject and aggregate parts.                                                                                                  |
| `buildProgramDefinition`       | function | `(id: string, name: string, qualification: QualificationDefinition, rating?: RatingDefinition, input?: ProgramInput) => ProgramDefinition`                                                                                                                                                             | Builds a fresh `ProgramDefinition`.                                                                                                                                              |
| `buildNotice`                  | function | `(id: string, message: string, input?: NoticeInput) => Notice`                                                                                                                                                                                                                                         | Builds a fresh `Notice`.                                                                                                                                                         |
| `buildAggregateDefinition`     | function | `(fields: readonly FieldPath[], input?: AggregateInput) => AggregateDefinition`                                                                                                                                                                                                                        | Builds a fresh `AggregateDefinition`.                                                                                                                                            |
| `extendProgramDefinition`      | function | `(definition: ProgramDefinition, changes: ProgramExtension) => ProgramDefinition`                                                                                                                                                                                                                      | Extends a `ProgramDefinition` copy-on-write, replacing matching notices by id and appending new ones.                                                                            |
| `parseProgramDefinition`       | function | `(json: string) => ProgramDefinition \| undefined`                                                                                                                                                                                                                                                     | Parses a JSON string into a `ProgramDefinition`, failing safe to `undefined`.                                                                                                    |
| `parseProgramResult`           | function | `(json: string) => ProgramResult \| undefined`                                                                                                                                                                                                                                                         | Parses a JSON string into a `ProgramResult`, failing safe to `undefined`.                                                                                                        |
| `parseProgramManagerSnapshot`  | function | `(json: string) => ProgramManagerSnapshot \| undefined`                                                                                                                                                                                                                                                | Parses a JSON string into a `ProgramManagerSnapshot`, failing safe to `undefined`.                                                                                               |

The per-subject orchestration leaves guard the subject, select surviving lines, and
map eligibility to a disposition:

```ts
import {
	assertProgramDefinition,
	assertProgramSubject,
	eligibilityToDisposition,
	hasProgramKey,
	selectProgramLines,
} from '@orkestrel/program'

hasProgramKey({ id: 'r1' }) // false
hasProgramKey({ id: 'r1', aggregate: {} }) // true
assertProgramSubject({ id: 'r1' }) // narrows to Subject; throws ProgramError('RESERVED') on a reserved key
assertProgramDefinition(definition) // throws ProgramError('MISSING' | 'DUPLICATE') at construction, regardless of options.validate
selectProgramLines(lines, { wind: 'ineligible' }) // every line except the 'wind' line
eligibilityToDisposition('eligible') // 'approved'
```

The batch leaves sum configured fields, partition subjects, and seed zero records:

```ts
import {
	aggregateGroups,
	aggregateSums,
	buildEmptySums,
	formatGroupKey,
	sumFields,
} from '@orkestrel/program'

const subjects = [
	{ id: 'a', location: 'west', total: 100 },
	{ id: 'b', location: 'west', total: 200 },
	{ id: 'c', location: 'east', total: 50 },
]

aggregateSums(subjects, ['total']) // { total: 350 }
aggregateGroups(subjects, ['total'], 'location') // [{ key: 'west', count: 2, sums: { total: 300 } }, { key: 'east', count: 1, sums: { total: 50 } }]
formatGroupKey({ location: 'west' }, 'location') // 'west' — String-coerced, so a missing field and '' land in the same partition
sumFields({ total: 0 }, subjects[0], ['total']) // { total: 100 } — a fresh record, only finite numbers contribute
buildEmptySums(['total']) // { total: 0 }
```

The definition leaves build the authored program values. Each returns a fresh value,
copies collections, and omits absent optional keys entirely:

```ts
import { buildAggregateDefinition, buildNotice, buildProgramDefinition } from '@orkestrel/program'

const aggregate = buildAggregateDefinition(['amount'], { partition: 'location' })
const notice = buildNotice('audit', 'Program {{program}} executed')

const definition = buildProgramDefinition('standard', 'Standard', qualification, rating, {
	notices: [notice],
	aggregate,
})
```

### Cloners

A borrowed qualifier, rater, or engine answers through an interface, so its answer can read
differently a second time. The program reads each published member of each answer once, into a copy it
owns, and derives its verdict and everything it carries from that copy. An `actual`, an expected value,
and a slot's value are kept as they are, and a member the contract does not name is left out. An answer
whose copy fails its guard is `ProgramError('MISMATCH')`.

An authority's and a gate's answer is copied by `cloneReasonResult` of `@orkestrel/qualifier`, which
owns every member a verdict rests on and leaves the entries of `repairs` and `defaulted` to the guard;
the program carries neither from a logical answer. `cloneList` and `cloneMembers` of that package make
the copies the following functions compose.

| Name                       | Kind     | Signature                                                                   | Summary                                                                                    |
| -------------------------- | -------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `cloneQualificationResult` | function | `(value: unknown) => QualificationResult \| undefined`                      | Copies a qualifier's answer into one the program owns, reading each published member once. |
| `cloneRatingResult`        | function | `(value: unknown) => RatingResult \| undefined`                             | Copies a rater's answer into one the program owns, reading each published member once.     |
| `copyLine`                 | function | `(value: unknown) => unknown`                                               | Copies one rated line with its worksheet, each `actual` kept as it is.                     |
| `copyGroup`                | function | `(value: unknown) => unknown`                                               | Copies one worksheet group with its factors, each `actual` kept as it is.                  |
| `copyCheck`                | function | `(value: unknown) => unknown`                                               | Copies a check result, its `actual` and its expected value kept as they are.               |
| `copyRefusal`              | function | `((value: ReasonRefusal) => ReasonRefusal) & ((value: unknown) => unknown)` | Copies a refusal, its `actual` kept as it is.                                              |
| `copyFault`                | function | `((value: AuditFault) => AuditFault) & ((value: unknown) => unknown)`       | Copies a fault, which is a plain record of its declared members alone.                     |
| `copyRecord`               | function | `(value: unknown) => unknown`                                               | Copies a record's own members, reading each once and copying each list they hold.          |

### Factories

| Name                              | Kind     | Signature                                                                       | Summary                                                                       |
| --------------------------------- | -------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `createProgramDefinitionContract` | function | `() => ContractInterface<unknown>`                                              | Creates a `ProgramDefinition` as a contract. Cross it on `is`, never `parse`. |
| `createProgram`                   | function | `(definition: ProgramDefinition, options?: ProgramOptions) => ProgramInterface` | Creates one compiled `ProgramInterface` over a qualifier and rater.           |
| `createProgramManager`            | function | `(options?: ProgramManagerOptions) => ProgramManagerInterface`                  | Creates one ordered `ProgramManagerInterface` over compiled programs.         |

The factories compile entities. The authored definitions they compile are plain
values, so their builders are helper leaves rather than factories.

#### Compile a program and a manager

Compile a definition into a program and a manager, execute a subject, and tear each down:

```ts
import { buildProgramDefinition, createProgram, createProgramManager } from '@orkestrel/program'

const definition = buildProgramDefinition('standard', 'Standard', qualification, rating)

const program = createProgram(definition)
const manager = createProgramManager({ programs: [definition] })

program.execute({ id: 'risk-1' })

program.destroy()
manager.destroy()
```

### Shapes

The definition and results as `ContractShape` values.

| Name                           | Kind     | Signature             | Summary                                                 |
| ------------------------------ | -------- | --------------------- | ------------------------------------------------------- |
| `aggregateResultShape`         | const    | `ContractShape`       | Describes an `AggregateResult` in its JSON projection.  |
| `aggregateSummaryShape`        | const    | `ContractShape`       | Describes an `AggregateSummary` in its JSON projection. |
| `tallyShape`                   | const    | `ContractShape`       | Describes a `Tally` in its JSON projection.             |
| `programSumsShape`             | const    | `ContractShape`       | Describes a sums record in its JSON projection.         |
| `programResultShape`           | const    | `ContractShape`       | Describes a `ProgramResult` in its JSON projection.     |
| `determinationShape`           | const    | `ContractShape`       | Describes a `Determination` in its JSON projection.     |
| `createProgramDefinitionShape` | function | `() => ContractShape` | Creates the shape of a `ProgramDefinition`.             |
| `noticeShape`                  | const    | `ContractShape`       | Describes a `Notice`.                                   |

### Contracts

The compiled contracts of what is flat enough to compile at import.

| Name                       | Kind  | Signature                    | Summary                                                                                                  |
| -------------------------- | ----- | ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `aggregateResultContract`  | const | `ContractInterface<unknown>` | Publishes an `AggregateResult`'s JSON projection as a contract, read through `projectAggregateResult`.   |
| `aggregateSummaryContract` | const | `ContractInterface<unknown>` | Publishes an `AggregateSummary`'s JSON projection as a contract, read through `projectAggregateSummary`. |
| `programResultContract`    | const | `ContractInterface<unknown>` | Publishes a `ProgramResult`'s JSON projection as a contract, read through `projectProgramResult`.        |

### Classes

| Name             | Kind  | Signature                                                                                     | Summary                                                                                                                                                       |
| ---------------- | ----- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Program`        | class | `new (definition: ProgramDefinition, options?: ProgramOptions) => ProgramInterface`           | Composes one qualifier and one rater over a shared reason engine, compiling one authored definition and executing single subjects or aggregate-aware batches. |
| `ProgramBatch`   | class | `new (definition: ProgramDefinition, options?: ProgramBatchOptions) => ProgramBatchInterface` | Holds the per-call accumulation, partitioning, and deduplicated audit logs of one batch or stream execution on a compiled program.                            |
| `ProgramManager` | class | `new (options?: ProgramManagerOptions) => ProgramManagerInterface`                            | Manages compiled `ProgramInterface` programs in order, sharing one qualifier, rater, and reason engine across every program it compiles.                      |

The package has no entity named `Rater`. Rating remains a sibling concern.

## Methods

#### `ProgramInterface`

The array overload is declared first, so the `execute` row's `Summary` carries the
batch form and the single-subject form returns one `ProgramResult` through the same
call. `execute` is the correct verb because it performs a composed workflow rather
than qualification or rating alone.

| Method     | Returns                                            | Summary                                                                                                     |
| ---------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `execute`  | `AggregateResult` or `ProgramResult`               | Executes a subject list as one aggregate-aware batch.                                                       |
| `stream`   | `Generator<ProgramResult, AggregateSummary, void>` | Streams per-subject execution results one by one, returning an `AggregateSummary` when iteration completes. |
| `validate` | `ReasonValidationResult`                           | Validates this program's definition and every nested definition.                                            |
| `destroy`  | `void`                                             | Destroys this program, idempotently.                                                                        |

```ts
const aggregate = program.execute(subjects)
const single = program.execute(subject)
const stream = program.stream([{ id: 'risk-1', licensed: true }])
const first = stream.next()
const done = stream.next()
const summary = done.done ? done.value : undefined
const validation = program.validate()

program.destroy()
```

After destroy, `execute`, `stream`, and `validate` throw `ProgramError('DESTROYED')`. In `stream()`, `AggregateSummary.trace` holds batch-level aggregate gate trace entries only (`[]` when tracing is disabled or no aggregate gates ran) so streaming under default `trace: true` stays bounded in memory.

#### `ProgramManagerInterface`

The manager follows the singular/plural accessor and batch-removal conventions. The
id-list overload of `remove` is declared first, so that row's `Summary` carries the
list form; one id removes that program and returns a `boolean`, and no argument
removes every compiled program and returns `void`.

| Method     | Returns                         | Summary                                                                      |
| ---------- | ------------------------------- | ---------------------------------------------------------------------------- |
| `has`      | `boolean`                       | Reports whether an id names a compiled program.                              |
| `program`  | `ProgramInterface \| undefined` | Looks one compiled program up by id.                                         |
| `programs` | `readonly ProgramInterface[]`   | Returns every compiled program, in insertion order.                          |
| `add`      | `ProgramInterface`              | Compiles one definition and appends it to the collection.                    |
| `remove`   | `boolean` or `void`             | Removes every listed id, destroying each removed program.                    |
| `snapshot` | `ProgramManagerSnapshot`        | Returns a serializable snapshot of the manager's programs and configuration. |
| `destroy`  | `void`                          | Destroys this manager, idempotently.                                         |

```ts
const manager = createProgramManager()

manager.add(definition)
manager.has(definition.id) // true
manager.program(definition.id)?.execute(subject)
manager.programs()
manager.snapshot()
manager.remove(definition.id)
manager.remove()
manager.destroy()
```

The manager does not expose `execute`. Consumers deliberately choose a program, which
keeps execution and collection responsibilities separate.

#### `ProgramBatchInterface`

`ProgramBatch` is the per-call accumulator behind `execute(subjects)` and `stream(subjects)`.
`count` and `whole` are readonly scalar facts; `sums`, `groups`, and `results` return fresh
snapshots, and `summary` is a pure, repeatable projection that returns fresh arrays and records,
so a later `record` never alters a summary already returned. Repeating `prepare` adds to the
existing sums and groups and never repeats a partition key. The `trace` and `results` options
each default to `false`.

| Method    | Returns                            | Summary                                                                                      |
| --------- | ---------------------------------- | -------------------------------------------------------------------------------------------- |
| `advance` | `void`                             | Increments the subject count for one streamed or unaggregated subject.                       |
| `sums`    | `Readonly<Record<string, number>>` | Returns the batch-wide summed aggregate fields.                                              |
| `groups`  | `readonly AggregateGroup[]`        | Returns the insertion-ordered partition groups accumulated during preparation.               |
| `results` | `readonly ProgramResult[]`         | Returns the recorded per-subject results when the batch retains them.                        |
| `prepare` | `void`                             | Asserts every subject, admits each through the door, and prepares batch sums and partitions. |
| `take`    | `ProgramBatchSlot \| undefined`    | Consumes and releases the prepared slot at `index`.                                          |
| `record`  | `void`                             | Folds one settled subject result into tallies, sums, audit logs, and the optional logs.      |
| `summary` | `AggregateSummary`                 | Projects the batch and an optional gate outcome into an `AggregateSummary`.                  |

`whole` is `true` only when every counted subject passed `prepare`. `advance` counts a subject
without admitting it, so `whole` is `false` after any `advance`. Never mix `advance` and `prepare`
on one batch: a prepared batch uses `prepare`, `take`, and `record`, and a streamed batch uses
`advance` and `record`.

```ts
// Prepared batch: every subject is admitted through the door.
const prepared = new ProgramBatch(definition, { results: true })

prepared.prepare(subjects, (subject) => door.admit(subject, definition.shape))
prepared.count // subjects.length
prepared.whole // true
prepared.sums()
prepared.groups()
prepared.take(0)
prepared.record(result, subject)
prepared.results()
prepared.summary()

// Streamed batch: subjects are counted one at a time and never prepared.
const streamed = new ProgramBatch(definition)

streamed.advance()
streamed.count // 1
streamed.whole // false
streamed.record(result, subject)
streamed.summary()
```

## Contract

### Error codes

| Code         | Meaning                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| `DUPLICATE`  | A manager already contains the program id, or an authored definition has a duplicate rating-line or notice id. |
| `MISSING`    | A notice, ruling scope, or other authored reference names no rating line.                                      |
| `DEFINITION` | Program, qualification, rating, authority, or aggregate policy is invalid.                                     |
| `MISMATCH`   | An injected entity or returned result has the wrong contract.                                                  |
| `RESERVED`   | A subject already carries `aggregate` or `outcome`.                                                            |
| `DESTROYED`  | An operation was attempted after teardown.                                                                     |

### Execution order

For one subject:

1. assert subject shape and reserved-key safety
2. admit the subject at the door, and on a refusal emit `qualify` with what the door said and go
   to step 12 with the status `incomplete`, nothing rated, and no notice built
3. qualify what it admitted against the optional private aggregate projection
   and emit `qualify`
4. stop if qualification failed
5. stop if global eligibility is `ineligible` or `referral`
6. select rating lines from scoped eligibility
7. skip rating when no line remains
8. rate the selected lines against what the door admitted
9. emit `rate`
10. build notices
11. derive status
12. build the preliminary program result
13. run optional authority against the private outcome projection, unless the status is
    `incomplete`, whose outcome holds no answer to read
14. build and emit limit determinations
15. derive the optional disposition
16. emit `decide` when present
17. emit `execute`

Every stop still returns a complete, successful business result when the terminal
eligibility itself was valid.

When `ProgramDefinition.rating` is omitted, line selection reads an empty line list,
rating is always skipped, and `rating` stays `undefined` for the whole execution —
the program is eligibility-only and the rater is never invoked, yet the remaining
steps (notices, status, authority, disposition) still run.

### Qualification is terminal

A globally `ineligible` or `referral` qualification — or a failed one — is terminal:
the rater is never called and `rating` stays `undefined`.

```ts
const result = program.execute({ id: 'risk-2', licensed: false })

result.eligibility // 'ineligible'
result.rating // undefined — the rater was never called
result.success // true — a valid ineligible outcome still succeeds
```

`ineligible` and `referral` are outcomes, not technical failures, so they do not make
`ProgramResult.success` false; only a refusal or a fault does.

### Scoped eligibility

A scope names a rating-line id.

| Scoped result | Rating behavior | Program status                                             |
| ------------- | --------------- | ---------------------------------------------------------- |
| absent        | line selected   | unchanged                                                  |
| `eligible`    | line selected   | unchanged                                                  |
| `ineligible`  | line omitted    | `conditional` when another line rates; otherwise `unrated` |
| `referral`    | line omitted    | `referral`                                                 |

This table applies when `rating` is authored — see Eligibility-only (Patterns) for
the omitted-rating case, where `unrated` never occurs. Line selection happens before
the first rating call — an excluded line is never evaluated merely to discard its
amount. A ruling or notice scope naming no line in `ProgramDefinition.rating?.lines`
(including every scope when `rating` is omitted entirely) is a hard authoring error —
`assertProgramDefinition` throws `ProgramError('MISSING')` at construction.

### Conditions

An applied `condition` never removes a line — every eligible line still rates, and the
result becomes `conditional`. A scoped `restriction` behaves the same way for status:
it removes its own line but leaves the program `conditional` rather than globally
`ineligible` (an unscoped `restriction` already determines global ineligibility in
`Qualifier`).

### Rating failures

A rating failure is not converted into ineligibility:

- qualification remains eligible
- the failed line amount remains absent
- rating evidence remains nested
- program status becomes `unrated`
- program success becomes false, and each refusal's path opens with `rating` and its line
- authority receives `rated: true` and `status: 'unrated'`
- authority still runs and may emit `limit` determinations; the `disposition` is suppressed because `status` is `unrated` (a disposition gate, listed later)

Scoped referral keeps global eligibility `eligible` while status remains `referral`, so a clean authority still yields an `approved` disposition.

### Notices

Notices are unconditional authored output. They:

- are emitted whether the subject is eligible or terminal
- may carry a scope for presentation
- never affect eligibility, status, line selection, or disposition
- carry `message` as the authored text split at its tokens, each slot the raw value the door admitted
- are represented as `Determination` with `effect: 'notice'`

### Authority

Authority is optional and runs last, over a private `outcome` projection of the
assembled result — its id, eligibility, status, whether it rated, total, and scoped
eligibility — never the mutable internal state of either sibling engine. Applied
authority rules become `limit` determinations. A `disposition` is present only when
every gate holds:

1. an authority definition exists on the program
2. execution succeeded — the result holds no refusal and no fault
3. no `limit` determination applied
4. status is not `unrated`

A technically-failed qualification therefore never yields a disposition, even when an
authority definition exists and would otherwise fire cleanly.

The disposition is deterministic in global eligibility (`eligible → approved`,
`ineligible → denied`, `referral → submitted`), preserving the distinction between
approved-with-conditions and denied — a scoped restriction can yield
`status: 'conditional'` with `disposition: 'approved'`.

### Aggregate execution

For a subject array:

1. validate every subject and reserved key, and admit each at the door
2. collect aggregate fields from `definition.aggregate`
3. compute overall sums from what the door admitted
4. compute optional groups the same way
5. build each subject's aggregate projection, unless the door refused a subject
6. execute subjects in input order
7. tally every result by status
8. run optional aggregate gates against the batch aggregate record (`count`, `sums`, `groups`),
   unless the door refused a subject
9. convert applied rules to batch `limit` determinations
10. emit `aggregate`

The aggregate-gate evaluation's `trace` and refusals fold into
`AggregateResult.trace` / `AggregateResult.refusals` after every subject's own, in subject
order, and a gate evaluation that refuses fails the batch result even when every subject
execution succeeded. A gate's refusals open with `aggregate`, and a subject's keep the paths
they have on that subject.

While the door has refused any subject the sums are not the batch's, so no subject reads the
`aggregate` projection and no gate runs. Such a batch fails, and its `sums` hold only what was
admitted.

Batch aggregation does not modify individual rating subjects.

### Aggregate projection

The qualifier may read aggregate context through the reserved `aggregate` key on a
private subject copy:

```ts
{
	...subject,
	aggregate: { count, sums, group },
}
```

The rater receives the original `subject`, never that private copy. This difference is
intentional and is covered by integration tests.

### Reserved keys

Caller subjects must not contain `aggregate` or `outcome` — these keys are private
program namespaces used only for reason-engine projections. A subject that already
carries either key is rejected with `ProgramError('RESERVED')` before qualification.

### Status

Status is explicit policy, not an opaque severity reducer. It resolves in this order:

1. global ineligible
2. a fault on an input the answer needs → `incomplete`, with eligibility `referral` and no disposition
3. global or scoped referral
4. `ProgramDefinition.rating` is omitted (eligibility-only program) → `conditional` under an applied condition or scoped restriction, otherwise `eligible`, never `unrated`
5. no successful rating, an authored rating with zero lines included → `unrated`
6. applied condition or scoped restriction → `conditional`
7. otherwise → `eligible`

`incomplete` is the question a caller can answer, and `faults` names what to ask for: the door's
refusals, and any input a rule or a factor could not read. A later restriction still outranks it.
`referral` stays what a rule refers. A read of the `aggregate` projection is the program's own, so it
is an `unread` refusal and asks nobody, and so is anything an authority could not read: write
`and(outcome.rated equals true, outcome.total above 100)` so the read is only reached when it holds.

### Disposition

`Disposition` is authority output:

| Eligibility  | Disposition |
| ------------ | ----------- |
| `eligible`   | `approved`  |
| `ineligible` | `denied`    |
| `referral`   | `submitted` |

No disposition is emitted without an authority definition.

### The door

`ProgramDefinition.shape` declares the subject, and a program is its one root: a qualification, a
rating, or a line carrying a shape of its own is a `validate` error, because the program has already
read the subject once. An authority and an aggregate's `gates` keep theirs, because they read a
projection. With a shape, `validate` also refuses a field a pass, a line, or a notice reads that the
shape does not declare, and an aggregate field or partition that may be absent or `null` with no
default, because a sum would skip it and a partition would pool it. A qualification must declare at least one pass (`isQualificationDefinition`) and an authored rating must declare at least one line (`isRatingDefinition`), so both `isProgramDefinition` and `validate` refuse empty passes or empty rating lines up front.

An `AggregateResult` gathers its subjects' `faults`, `repairs`, and `defaulted`, each once by path, and
each subject keeps its own. A result crosses a boundary as `projectProgramResult` or
`projectAggregateResult`, which `programResultContract` and `aggregateResultContract` admit. A
definition crosses on `createProgramDefinitionContract().is`, never `parse`. The contract validates
a nested `shape` through `shapeShape`, so both its `is` method and the `isProgramDefinition` guard
refuse a malformed declaration such as `shape: 42`.

### Success

`ProgramResult.success` indicates execution integrity:

- valid ineligibility can succeed
- valid referral can succeed
- an `incomplete` result fails
- a refusal of any part fails
- notices do not fail
- a deliberately unrated result caused only by scoped exclusions can succeed

`ProgramResult.success` and `AggregateResult.success` are false exactly when `refusals` or `faults`
holds an entry.

### Refusals

A refusal is a `ReasonRefusal` of `@orkestrel/reason`: a `cause` and the members that locate it. Its
`path` opens with the part, a member of `PROGRAM_PARTS`, and keeps the part's own path after it:

| Part            | Opens the path of                                                                  | What follows                  |
| --------------- | ---------------------------------------------------------------------------------- | ----------------------------- |
| `qualification` | the qualification's refusals, and what the program's door refused that is no fault | the pass id, for a pass       |
| `rating`        | the rating's refusals                                                              | the line id, for a line       |
| `authority`     | the authority's refusals                                                           | nothing: the `rule` names one |
| `aggregate`     | the gates' refusals, and a subject that failed and named nothing                   | nothing: the `rule` names one |

The nested `qualification` and `rating` hold their own refusals, with their own paths. A faulted
input is in `faults` and nowhere else. The program gives these causes itself:

- `unread` — a pass, a factor, an authority, or a gate read the run's own projection (`aggregate.*`
  or `outcome.*`) and found nothing it could use, or an authority's own shape refused it. `field`
  names the read, and a check that made it gives `rule`, or `group` and `factor`, with `operator` and
  `actual`.
- `silent` — a part failed and named no refusal and no fault. Each part is checked, so a silent
  authority is named beside a qualification that refused.
- `malformed` — a part's success contradicts its own answer or its definition: it stands beside a
  refusal, a fault, a rule left unread, a derivation or a line that failed, or a value or a total that
  is not finite; or it omits a ruling or a quantitative pass, an enabled rule, a line, or an enabled
  group or factor, each named by its id; or it answers a line it was not asked for; or it lists one id
  twice among its rules, findings, derivations, lines, groups, or factors, whatever the entries hold. So is an
  authority's or a gate's `met` rule the definition does not hold, which would otherwise be a limit
  lost in silence.

A part's verdict is computed once. The nested `qualification`, each of its derivations, the nested
`rating`, and each of its worksheets have `success` false exactly when their own `refusals` or `faults`
holds an entry, the refusal of a contradiction included. A failed qualification that claimed `eligible`
reads `referral`, a failed line holds no `amount`, and a failed rating holds no `total`.

```ts
const authority = createLogicalDefinition('authority', 'Authority', [
	createRule(
		'high',
		[createAtom(['outcome', 'total'], 'above', 100)],
		createAtom('reviewed', 'equals', true),
	),
])
const program = createProgram(
	buildProgramDefinition('unrated', 'Unrated program', qualification, undefined, {
		notices: [buildNotice('audit', 'Audit for {{id}}')],
		authority,
	}),
)

const result = program.execute({ id: 'risk-1', licensed: true })
result.success // false
result.refusals // [{ cause: 'unread', path: ['authority'], rule: 'high', field: ['outcome', 'total'], operator: 'above' }]
result.determinations[0]?.message // ['Audit for ', { field: ['id'], actual: 'risk-1' }]

program.destroy()
```

A limit's slots read the record its rule read, so their fields open with `outcome` or `aggregate`.
Hand the definition and the result to `narrate` of `@orkestrel/interpret` for the sentences.

### Ownership

A standalone `Program`:

- reads the caller's definition once into an owned snapshot, runs construction
  assertions against that copy, seals its plain-object graph, and exposes only the
  sealed copy; a `Map`, `Set`, or `Date` reached through a reason `Check.value` is
  cloned but its contents remain mutable because the seal cannot reach its internal
  slots
- refuses a value that structured cloning cannot copy, or a non-empty typed array
  that cannot be frozen, with `ProgramError('DEFINITION')` and the host error as its
  cause
- borrows an injected reason engine or creates a four-reasoner engine
  (`quantitative`, `logical`, `symbolic`, `deductive`)
- runs owned qualifier and rater instances independently under default `validate: true`,
  or injects that engine into them when `engine` is provided or `validate: false`
- borrows independently injected qualifier and rater instances
- destroys only owned dependencies, its emitter last, and is idempotent — `destroy()`
  sets the destroyed flag first, so a listener re-entering `destroy()` is a no-op
- when construction fails (an invalid definition under `options.validate`), tears down
  everything already allocated — owned dependencies and the emitter, firing `destroy`
  — before rethrowing

A `ProgramManager`:

- creates or borrows a four-reasoner reason engine (`quantitative`, `logical`, `symbolic`, `deductive`)
- injects the same qualifier, rater, and engine into every compiled program, forwarding `validate` and `trace`
- destroys programs first, then owned shared dependencies, then its emitter last —
  reentrancy-safe the same way, the destroyed flag is set first
- when a seed program fails during construction, tears the manager down — draining
  and destroying every program already compiled (each firing `remove` first), then
  owned shared dependencies, then the emitter — before rethrowing the original error

### Events

Single execution event order:

```text
qualify
rate?             only when at least one line is selected
determine*        notices, then limits
decide?           only when authority permits
execute
```

Batch execution (`execute(subjects[])`) emits the per-subject events first, then aggregate determinations,
then `aggregate`. Streaming (`stream(subjects)`) emits per-subject events as items yield and batch gate
`determine` events at completion, without emitting `aggregate`. Events are synchronous, and listener
failures are isolated by the owned emitter.

### Validation

The program's subject shape cannot declare `outcome`, `aggregate`, or a qualification rule's
conclusion field. Ruling message tokens are checked against that root shape. An authority reads
only the computed outcome projection or its own derived conclusions; subject fields and unknown
outcome fields are refused at validation. The projection declares `id`, `eligibility`, `status`,
`rated`, `total`, and `scopes` keyed by rating-line id. A declared field can still be absent at
execution: `total` is absent when rating did not run, and an unread authority produces no disposition.

`Program.validate` (`validateProgramDefinition`) checks:

1. exact shape through `isProgramDefinition` — this alone establishes non-empty `id`, `name`, `notice.id`, `notice.message`, and `aggregate.fields` (through `isNotice` and `isAggregateDefinition`), rating structure, and authority/gates shape, so validate performs no redundant re-check of any of them
2. nested qualification validation, delegated to the injected qualifier and prefixed `qualification:`
3. duplicate rating-line ids (when a rating is authored)
4. every qualification ruling scope names an existing rating line — when no rating is authored, any scope is an error, because no line exists to match
5. duplicate notice ids
6. every notice scope names an existing rating line — same empty-line rule when no rating is authored
7. authority validated semantically by the shared reason engine, prefixed `authority:`
8. aggregate field paths are unique and non-empty
9. aggregate `partition` is non-empty when present
10. aggregate gates validated semantically by the shared reason engine, prefixed `aggregate:`

Always-on construction assertions run independently of `Program.validate` and of
`options.validate`: `assertProgramDefinition` rejects a missing scope reference
(`ProgramError('MISSING')`) and a duplicate rating-line or notice id
(`ProgramError('DUPLICATE')`) at construction, every time.

Qualification passes project their derivations under `qualification.<passId>` (the
qualifier reserves the `qualification` subject key), and authority runs against a
program-built private record whose only key is `outcome` — so an authored pass or
rule id can never collide with a caller subject key or either reserved working key;
there is no separate collision check to run.

Warnings stay conservative (validators do not attempt full logical theorem proving)
and include:

- an authored rating with no lines fails structural validation (`isProgramDefinition` returns `false`, `validate` returns `'Program definition has an invalid shape'`), while `status: 'unrated'` arises when scoped eligibility excludes every rating line or rating fails (and an omitted `rating` produces no warning — it is eligibility-only by design, never `unrated`)

## Patterns

### Globally ineligible

Execute a subject that qualification rejects globally:

```ts
const result = program.execute({ id: 'risk-1', licensed: false })

result.qualification.eligibility // 'ineligible'
result.rating // undefined
result.status // 'ineligible'
```

No quantitative reasoner call occurs.

### Eligibility-only

Execute an eligible subject without an authored rating:

```ts
const definition = buildProgramDefinition('gate-only', 'Gate only', qualification)
const program = createProgram(definition)

const result = program.execute({ id: 'risk-1', licensed: true })

result.rating // undefined — the rater is never invoked
result.status // 'eligible', never 'unrated'
```

Omitting `rating` authors an eligibility-only program: qualification and its optional
authority still run in full, but rating and its rating-line references disappear from
the workflow entirely.

### Rating-only

Execute an empty qualification before rating every authored line:

```ts
const qualification = createQualificationDefinition('all', 'All risks', [])
const definition = buildProgramDefinition('rate-only', 'Rate only', qualification, rating)
const program = createProgram(definition)

const result = program.execute({ id: 'risk-1' })

result.qualification.eligibility // 'eligible' — an empty qualification qualifies every subject
result.rating?.lines.length // every authored line rates
```

An empty qualification (no logical passes) qualifies every subject `eligible` with no
scoped exclusions, so every authored line rates unconditionally.

### Scoped exclusion

Exclude the scoped rating line through a qualification restriction:

```ts
const qualification = createQualificationDefinition(
	'property-qualification',
	'Property qualification',
	[windGates],
	{
		rulings: [
			createRuling('frame', 'wind-gates', 'frame', 'restriction', {
				scope: 'wind',
				message: 'Wind is unavailable for Frame construction',
			}),
		],
	},
)

const rating = buildRatingDefinition('property-rating', 'Property rating', [
	buildLineDefinition('wind', 'Wind', windRate),
	buildLineDefinition('exWind', 'Ex-Wind', exWindRate),
])

const result = createProgram(
	buildProgramDefinition('property', 'Property', qualification, rating),
).execute({
	id: 'risk-1',
	construction: 'Frame',
})

result.rating?.lines.map((line) => line.id) // ['exWind']
result.status // 'conditional'
```

The wind definition is not evaluated.

### Scoped referral

Author a scoped referral that omits the matching rating line:

```ts
createRuling('coastal-review', 'wind-gates', 'coastal-review', 'referral', {
	scope: 'wind',
	message: 'Wind requires underwriter review',
})
```

The wind line is omitted and program status is `referral`.

### Conditions

Author a condition that keeps every eligible rating line:

```ts
createRuling('protective-device', 'gates', 'protective-device', 'condition', {
	message: 'Install an approved protective device',
})
```

All eligible lines rate. The result becomes `conditional`.

### Notices

Attach an unconditional notice to a program definition:

```ts
const notice = buildNotice('minimum', 'Minimum earned premium applies')

const definition = buildProgramDefinition('standard', 'Standard', qualification, rating, {
	notices: [notice],
})
```

### Authority

Apply final authority to a conditional program result:

```ts
const authority = createLogicalDefinition('authority', 'Final authority', [
	createRule(
		'manual',
		[createAtom(['outcome', 'status'], 'equals', 'conditional')],
		createAtom('limited', 'equals', true),
		{
			name: 'Manual authority required',
			description: 'Conditional outcomes require manual authority',
		},
	),
])

const definition = buildProgramDefinition('standard', 'Standard', qualification, rating, {
	authority,
})
```

A conditional result receives a `limit` determination and no disposition.

### Aggregate qualification

Qualify each subject against its private aggregate projection:

```ts
const aggregate = buildAggregateDefinition(['total'], { partition: 'location' })

const qualification = createQualificationDefinition(
	'portfolio-qualification',
	'Portfolio qualification',
	[
		createLogicalDefinition('aggregate-gates', 'Aggregate gates', [
			createRule(
				'location-cap',
				[createAtom(['aggregate', 'group', 'sums', 'total'], 'above', 5_000_000)],
				createAtom('blocked', 'equals', true),
			),
		]),
	],
	{
		rulings: [
			createRuling('location-cap', 'aggregate-gates', 'location-cap', 'restriction', {
				message: 'Location total exceeds the program maximum',
			}),
		],
	},
)
```

Each subject qualifies against its own group projection while rating still receives
the original subject.

### Aggregate gates

Apply the aggregate-gate logical definition to the completed batch aggregate:

```ts
const gates = createLogicalDefinition('batch-gates', 'Batch gates', [
	createRule(
		'portfolio-cap',
		[createAtom(['aggregate', 'sums', 'total'], 'above', 20_000_000)],
		createAtom('limited', 'equals', true),
	),
])

const aggregate = buildAggregateDefinition(['total'], { gates })
```

These gates create batch determinations. They do not retroactively change individual
qualification or rating results.

### Shared dependencies

Inject caller-owned qualifier, rater, and reason instances into a manager:

```ts
const reason = createReason({
	reasoners: [
		createQuantitativeReasoner(),
		createLogicalReasoner(),
		createSymbolicReasoner(),
		createDeductiveReasoner(),
	],
	bail: false,
})
const qualifier = createQualifier({ engine: reason })
const rater = createRater({ engine: reason })

const manager = createProgramManager({ qualifier, rater, engine: reason, programs: definitions })

manager.destroy()

// Injected dependencies remain caller-owned.
qualifier.destroy()
rater.destroy()
reason.destroy()
```

Build an injected shared engine with `bail: false`, as the preceding example shows — matching the
engine `Program` creates when none is injected (and use `createProgram` / `createProgramManager` without an external engine when you want owned qualifier and rater instances to use their own compiled fast paths). Ordinary evaluation failures (a failed
factor, an unresolvable field) surface as nested result evidence regardless of `bail`;
`bail` governs only a reasoner's own internal throw, which `bail: true` rethrows
through `program.execute` as the sibling's error instead of nesting it. An engine
missing a required reasoner always throws on dispatch, bypassing `bail` entirely —
`Program.validate` reports that misconfiguration up front.

### Observing

Subscribe to every program event through the typed emitter hooks:

```ts
const program = createProgram(definition, {
	on: {
		qualify: (result) => audit.qualification(result),
		rate: (result) => audit.rating(result),
		determine: (result) => audit.determination(result),
		decide: (disposition, result) => audit.disposition(disposition, result),
		execute: (result) => audit.program(result),
		aggregate: (result) => audit.aggregate(result),
	},
	error: (error, event) => audit.listenerError(error, event),
})
```

## Migration: wording is interpret's, and dispositions

A program says why it refused in typed state, and `@orkestrel/interpret` words it. The model-running
sense of "decision" belongs to the packages that run models, so this package names an authority's
outcome a disposition. Change each caller as follows:

- Read `refusals` where a `ProgramResult` or an `AggregateResult` gave `errors`. A fault is in `faults`
  alone, so a count of one list says nothing about the other: `success` is false exactly when either
  holds an entry. Validation results keep `errors` and `warnings`.
- Branch on `refusal.cause` where code compared a text, and tell the authority's refusals by
  `path[0]`, which is `authority`.
- Read an `unread` refusal where `errors` held a read of `aggregate` or `outcome` that `faults` left
  out.
- Read `determination.checks` where a determination gave `premises`: a `CheckResult` of
  `@orkestrel/reason` holds the authored check as `check`, what it read as `actual`, and its `state`.
- Read `determination.message` as a list of texts and `MessageSlot` values of `@orkestrel/qualifier`
  where it was a filled string. A slot's value is raw, so a number carries no thousands separator and
  an absent value is `undefined`.
- Put labels in interpret's glossary where an option or a parameter carried them. Each of these left:
  the `labels` key of `ProgramOptions`, which `createProgram` and the `Program` constructor take; the
  `labels` key of `ProgramManagerOptions`, which `createProgramManager` and the `ProgramManager`
  constructor take; and the `labels` parameter of `buildLimitDeterminations`, its fourth.
- Pass these parameters and option keys in their changed shapes: the `determinations` parameter of
  `buildProgramResult` and `buildAggregateResult` takes `checks` and a split `message`; the `subjects`
  parameter of `buildAggregateResult` and the `result` parameter of `buildOutcomeProjection`,
  `tallySubject`, `projectProgramResult`, and `projectAggregateResult` take `refusals`; the `admission`
  parameter of `buildRefusedQualification`, and the `admission` key of the `options` parameter of
  `buildProgramResult`, take a `SubjectAdmission` with `refusals`; and the `qualification` and `rating`
  parameters of `buildProgramResult` and `deriveStatus`, the `result` parameter of
  `buildLimitDeterminations` and `isSettledResult`, the `authority` key of the `options` parameter of
  `buildProgramResult`, and the `gates` key of that of `buildAggregateResult` take the results of the
  qualifier, rater, and reason releases this one pins.
- Expect `buildProgramResult` to settle the `qualification` and `rating` it is given, and to refuse the
  `authority` key, and `buildAggregateResult` the `gates` key, as `malformed` where the definition
  declares none.
- Read `refusals` in place of `errors`, `checks` in place of `premises`, and a list in place of a string
  `message` through `isDetermination`, `isProgramResult`, `isAggregateResult`, `determinationShape`,
  `programResultShape`, `aggregateResultShape`, `programResultContract`, and `aggregateResultContract`.
  A stored result of an earlier release fails each.
- Expect a part whose success contradicts its answer, omits a rule, a group, or a line of its
  definition, or lists one id twice, to refuse as `malformed`, and an authority's `met` rule that its definition does not hold
  to refuse with its `rule`. Earlier releases dropped that rule and could approve.
- Expect `result.qualification` and `result.rating`, and what the `qualify` and `rate` events carry, to
  be the program's own settled copies. An injected part's own object, and a member its contract does
  not name, no longer pass through.
- Expect a validation result that is not valid and names no error to be refused as an invalid one.
- Rename each export in the following table.
- Read `disposition` where a `ProgramResult` gave `decision`. Rewrite the key of a stored result:
  `programResultContract` refuses one that holds `decision`, and `isProgramResult` admits it with no
  disposition.
- Keep the `decide` event as it was. Its first argument, which was labeled `decision`, is the
  `disposition`.

| Before                  | After                      |
| ----------------------- | -------------------------- |
| `Decision`              | `Disposition`              |
| `DECISIONS`             | `DISPOSITIONS`             |
| `ELIGIBILITY_DECISIONS` | `ELIGIBILITY_DISPOSITIONS` |
| `decideEligibility`     | `eligibilityToDisposition` |
| `isDecision`            | `isDisposition`            |

## Tests

Tests mirror the source structure under `tests/src/core` —
`validators.test.ts`, `shapers.test.ts`, `helpers.test.ts`, `cloners.test.ts`, and `factories.test.ts` for the
centralized surfaces, `programs/Program.test.ts` and `programs/ProgramManager.test.ts` for the
entities, and the reserved `integration.test.ts` for cross-entity composition — and
use real qualifier, rater, and reason instances rather than mocks.

### Program cases

The program suite proves the composed workflow: it qualifies before rating; never
rates a globally ineligible, referred, or failed subject; rates only eligible scopes
and skips rating when no scope remains; passes the original subject to the rater;
keeps the aggregate projection private to qualification; preserves nested
qualification findings and rating worksheets; derives conditional, referral, and
unrated status; runs authority last and omits the disposition when a limit applies,
status is `unrated`, or execution technically failed; maps eligibility to disposition;
emits events in contract order; destroys only owned dependencies; rejects reserved
subject keys and post-destroy calls; and never mutates definitions, subjects, or
sibling results.

The hardened suite additionally proves: an aggregate-gate evaluation refusal fails and
surfaces on `AggregateResult`; each way a borrowed qualifier, rater, authority, or gate
contradicts itself, omits a part of its definition, or fails in silence is refused under
its part; each answer is read once, at every depth, so one that changes between reads
gives one verdict; each `actual` crosses on its own budget; a technically-failed qualification never yields a
disposition even with a clean authority; eligibility-only programs resolve status and
dispositions correctly, never call the rater, and still tally correctly in a batch;
batch execution rejects a reserved-key subject before any work runs; an all-lines
scoped-out subject resolves `unrated`; listener throws are isolated through each
entity's `error` handler; `destroy`/`execute` reentrancy from within a listener, and
`ProgramManager` reentrancy from a `remove` listener, are all no-ops or safe; a
construction failure tears down everything already allocated (firing `destroy` /
`remove` hooks) while leaving injected dependencies untouched; duplicate rating-line
and notice ids are rejected at construction even under `validate: false`; hostile
subjects carrying `__proto__` / `constructor` keys never pollute a prototype;
aggregate numeric edges (`NaN`, `Infinity`, non-numeric, and absent values all
contribute zero; nested field paths sum correctly) plus group-key coercion
collisions, first-seen group order, large batches, and duplicate subject ids are all
covered; validation branch messages match exactly; a notice's slots hold a missing
token, a nested path, and a raw number; and a limit determination for a
description-less rule omits `message`.

### Refusals and the ownership proof

`tests/src/core/integration.test.ts` runs a refused program for each cause and asserts that its
refusals open with a part, that each read of the run's own projection is `unread` with what located
it, and that a faulted input is a fault and nothing else. Its ownership proof finds every text of
every result outside `trace` in what the run read, and no barrel name opens with `render` or
`interpolate`.

### No-rate and original-subject proofs

A recorder-backed rater — a real `RaterInterface` that records every subject and line
selection it receives without rating — proves the load-bearing invariants directly: a
globally ineligible subject produces no recorded call, an aggregate execution records
only original subjects (never the private `aggregate` projection), and a scoped
restriction records only the surviving line ids. The recorder's leading-underscore
callback parameters are justified callback-conformance bindings in the shared test
collaborator, not production source.

### Batch and manager cases

The batch suite proves overall sums, first-seen group order, per-subject group
projections, complete zero tallies, aggregate gates running once, and an empty batch.
The manager suite proves ordered seeding, duplicate-id rejection, defensive program
arrays, removal of one / listed / all programs, and that one shared qualifier, rater,
and engine back every program.

### Shared-engine ownership

An integration test injects one shared reason engine (plus a qualifier and rater over
it) into a manager and asserts the injected trio survives `manager.destroy()`, while a
standalone program destroys its own engine exactly once and idempotently.

### Public parity

`tests/src/core/integration.test.ts` asserts the barrel exports only program
concerns — it must not re-export quantitative reason or rating implementation
symbols such as `QuantitativeReasoner`, `Factor`, `WorksheetFactor`, or `Rater`. It
consumes `RaterInterface` without claiming ownership of `Rater`.

### Gates

Run scoped gates before commit:

```text
npm run format
npm run lint
npm run check
npm run build
npm run test:src:core
```

[`tests/guides.test.ts`](../tests/guides.test.ts) proves guide parity: every
backticked export resolves, every `ProgramInterface` and `ProgramManagerInterface`
method is documented, and the equality gate holds — every `Summary` cell against its
declaration's description paragraph, the titled `Compile a program and a manager`
fence against the `@example` block of that title, and the README pitch against this
guide's tagline. It also runs the flagship fences and asserts the values their
comments claim.

## Practices

1. Define `types.ts` before implementation.
2. Keep `execute` as the program verb.
3. Keep `qualify` and `rate` on their owning entities.
4. Qualify before selecting or rating lines.
5. Stop on global ineligibility, referral, or qualification failure.
6. Select scopes before the first rater call.
7. Pass the original subject to the rater.
8. Keep aggregate and outcome projections private.
9. Preserve sibling results as nested values.
10. Derive status explicitly, not through opaque precedence reduction.
11. Treat dispositions as authority output.
12. Keep notices informational.
13. Share dependencies deliberately and document ownership.
14. Return fresh objects and defensive arrays.
15. Reserve throws for caller misuse and lifecycle errors, and refuse a run in typed state.
16. Add no unsolicited dependency.
17. Keep helpers pure and self-descriptive.
18. Keep program management separate from execution.
19. Keep docs and exports bijective.
20. Add no compatibility re-exports for moved symbols.
