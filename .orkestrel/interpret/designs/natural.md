# Natural-language interpretation and out-of-the-box configuration

This design records the reconciled contract for `@orkestrel/interpret` `0.0.33` on `2026-12-06`, extending [the writing design](writing.md) and [the family narration design](family.md) across reverse discourse, the four-stage forward pipeline, option hygiene, and dynamic read-back verification.

## Architecture

1. **Sentence discourse beside the line tree.** `renderProse` turns an `Account` into punctuated sentences and paragraphs using lexicon discourse connectives (`prose`) and optional `Glossary` field leads, while keeping `AccountLine.text` single-line (`T11`) and supplied words exact in casing (`T7`).
2. **`'standard'` reverse ledger parity and complete registers.** `'standard'` remains the default register and stays byte-identical to `0.0.32` reverse output except for three evidence-completeness fixes (`fact.required`, `result.partial`, and `lexicon.neighbors`). The `'plain'`, `'concise'`, and `'clause'` registers are completed across all frame families with punctuation-coherent `FramePool` variants, and forward `prompt.*` and `ambiguity.*` frames are upgraded directly in `DEFAULT_LEXICON`.
3. **Domain-neutral defaults and binary customization.** `NormalizerOptions`, `ExtractorOptions`, and `FormatterOptions` gain `defaults?: boolean` (default `true`) over shipped `DEFAULT_CONTRACTIONS`, `DEFAULT_ACTIONS`, and `DEFAULT_VERBS`, so callers can extend, override keys with `mergeLexicon` and `mergeGlossary`, or replace tables by passing `defaults: false`.
4. **Connected forward pipeline.** `Recipe.keywords` and `resolveIntent` resolve missing domains mechanically without mutating `ExtractorInterface.extract`; `Clarifier` orders question sources through `glossary.questions`, schema descriptions, and `ambiguity.entity` (`label`), prefixes `narrator.explain(fault)`, and suppresses redundant `missing` prompts on computed targets whose inputs already carry faults; `Formatter` routes labels and values through `Narrator.label` and `Narrator.value` and omits faulted fields from settled summaries.
5. **Lexicon-compiled read-back and option hygiene.** Every option boundary validates through `@orkestrel/contract` `resolveOptions` and `pickDefined`, throwing `InterpretError('OPTIONS', ...)` on invalid keys, non-records, read failures, `context` with `history`, and `InterpretContext` invalid bounds, while preserving `'LEXICON'` and `'GLOSSARY'` codes on `Narrator` and `scanAccountNarration`. `Narrator.verify` compiles active polarity cues from `Lexicon.cues`, outcome tables, refused stems, and `Glossary.cues`, keeping `0.0%` false rejection and `<= 0.5%` false pass (`0.0%` on single-clause swaps, polarity inversions, and subrule contradictions).

## Mechanical versus model boundary

`@orkestrel/interpret` owns deterministic, truth-bound realization from a definition, result, and configuration, plus closed-schema forward parsing and mechanical prompting (`package.json:74-77`). `@orkestrel/infer` and `@orkestrel/train` own open-vocabulary interpretation and free paraphrase, communicating with `@orkestrel/interpret` only through text and `Narrator.verify` with zero runtime dependencies in either direction. Domain vocabulary (`labels`, `shorts`, `leads`, `questions`, `guides`, `senses`, `cues`, `units`, `formats`, `predicates`, `scopes`) remains consumer-owned.

## Decisions

### Surface and options (`D1`–`D7`)

- **D1.** `renderProse(account, narrator, options?)` lives in `src/core/helpers.ts` beside `punctuateSentence` and `joinProseReasons` (`ProseOptions = { detail?, layout? }`, `ProseLayout = 'sentence' | 'paragraph'`). `AccountOptions` (`src/core/types.ts:1159-1161`) and `renderAccount` stay unchanged. Round 2 preserves caller punctuation (`SENTENCE_END_PATTERN`) by starting lowercase reasons with `leadWord` instead of `. because`, opens child `0` with `lead` across multi-child accounts (`concise.prose.lead: 'Here,'`, `clause.prose.lead: 'Specifically,'`), suppresses duplicate `verdict.summary` when non-verdict root siblings exist (`FamilyProgram` / `FamilyQualification`), uses `phrase('prose', 'because')` in `FamilyNarrator.#partialLine`, and keeps `PROSE_KEYS` and `ProseOptions` under `.claude/rules/names.md` Rule 2 (`interpret` owns `Prose*`; `probe` owns `Probe*`).
- **D2.** `InterpretInterface` (`src/core/types.ts:2324`) adds `readonly narrator: NarratorInterface` exposing the shared narrator built in `src/core/Interpret.ts:156-161` (throwing `'DESTROYED'` after `destroy()`).
- **D3.** `InterpretErrorCode` (`src/core/types.ts:96-111`), `INTERPRET_ERROR_CODES` (`src/core/constants.ts:927`), and `isInterpretError` (`src/core/errors.ts:70-86`) add `'OPTIONS'` immediately before `'DESTROYED'`.
- **D4.** All option-taking classes, factories, and functions resolve their options once through internal `resolve{Entity}Options` helpers in `src/core/helpers.ts` backed by `@orkestrel/contract` `resolveOptions` and `pickDefined`. Unknown keys, non-record bags, read failures (preserving `cause`), and out-of-range bounds (`history: Number.NaN` at `src/core/InterpretContext.ts:53, 94`) throw `InterpretError('OPTIONS', ...)` with the `OptionFault` list under `context.faults`.
- **D5.** `Narrator` and `scanAccountNarration` preserve `'LEXICON'` (`lexicon`, `locale`, `register`, `variants`) and `'GLOSSARY'` (`glossary`, `formatters`) for invalid word configuration (`guides/interpret.md:2899`).
- **D6.** `NormalizerOptions` (`src/core/types.ts:1573`), `ExtractorOptions` (`src/core/types.ts:1587`), and `FormatterOptions` (`src/core/types.ts:1618`) gain `readonly defaults?: boolean` (default `true`). Passing `false` disables shipped `DEFAULT_CONTRACTIONS`, `DEFAULT_ACTIONS`, and `DEFAULT_VERBS`.
- **D7.** `InterpretOptions` (`src/core/types.ts:1796-1809`) keeps its grouped shape. Supplying both `context` and `history` is refused with `InterpretError('OPTIONS', ...)`.

### Words and glossary (`D8`–`D13`)

- **D8.** `Glossary` (`src/core/types.ts:987-996`) adds optional `shorts`, `leads`, `questions`, `guides`, `senses`, and `cues`. `GlossaryGap` (`src/core/types.ts:1006-1021`) and `GAP_WORDS` (`src/core/constants.ts:863`) remain unchanged.
- **D9.** `NarratorInterface.short(field: FieldPath): string` returns `glossary.shorts[key]` when present and falls back to `label(field)`.
- **D10.** `RuleSense = 'requirement' | 'breach'` (with frozen `RULE_SENSES` in `src/core/constants.ts`). Rules whose `glossary.senses[ruleId]` is `'breach'` draw outcome phrasing from `Lexicon.breaches`.
- **D11.** `Lexicon` (`src/core/types.ts:920-945`) adds required `breaches`, `neighbors`, `prose` (`ProseKey = 'stop' | 'because' | 'also' | 'contrast' | 'lead' | 'pair' | 'last'`), and `cues` (`Record<CheckState, readonly string[]>`). `LexiconInput` adds the corresponding partials. `WORD_SLOTS` adds `neighbors: ['text', 'word']`.
- **D12.** Engine frames carry no article-selection or inflection rules and remain agreement-free (`plan.md` § Stops: Grammar).
- **D13.** `DEFAULT_FORMATS` (`src/core/constants.ts:963-969`) remains `'plain' | 'count' | 'percent'`. `COMMON_FORMATS` exports 28 strongly typed ECMA-402 `Intl.NumberFormatOptions` presets (`usd`, `eur`, `gbp`, `cad`, `aud`, `chf`, `jpy`, `year`, `month`, `week`, `day`, `hour`, `minute`, `second`, `meter`, `kilometer`, `foot`, `mile`, `inch`, `kilogram`, `gram`, `pound`, `liter`, `gallon`, `celsius`, `fahrenheit`, `integer`, `decimal`) for callers to spread into `glossary.formats`.

### Registers and reverse narration (`D14`–`D21`)

- **D14.** `'standard'` remains default and byte-identical to `0.0.32` reverse output except for `D17` (`fact.required`), `D18` (`result.partial`), and `D20` (`lexicon.neighbors`).
- **D15.** `plain`, `concise`, and `clause` are completed across all frame families (`fault.*`, `worksheet.*`, `source.*`, `result.*`, `deduction.*`, `cause.*`).
- **D16.** `REGISTER_VARIANTS` pools preserve `ordinal % pool.length` deterministic selection while keeping every template inside one pool at identical clause rank and external punctuation shape (removing mixed nested semicolons, em-dashes, and comma-splices, and aligning `plain` `result.value` to `['{{name}} comes to {{value}}', 'The result for {{name}} is {{value}}']`).
- **D17.** `fact.required` (`['label', 'actual', 'expected']`) renders failed boolean checks under positive parent polarity relative to the enclosing rule outcome; negated or `xor` met branches retain `fact.equal` (`tests/src/core/Narrator.test.ts:236-238`).
- **D18.** `result.partial` (`['name']`) renders a failed rating that carries zero own faults, zero own refusals, and at least one priced line; otherwise `result.refused` applies.
- **D19.** `Account.lines` remains unchanged (`guides/interpret.md:1452`); collapsing restated child lines happens exclusively in `renderProse`.
- **D20.** `Narrator.#writeRefusal` (`src/core/Narrator.ts:914-926`) renders `NumberRefusal.word` through `Lexicon.neighbors` when `word` is present on `'before'` or `'after'` refusals.
- **D21.** `NarratorInterface.explain` (`src/core/types.ts:2027-2031`) keeps three overloads and widens the third to `explain(refusal: ReasonRefusal, definition?: AccountDefinition): string`. When `definition` is passed, `ReasonRefusal` names resolve from `definition` and `glossary`.

### Forward pipeline (`D22`–`D29`)

- **D22.** `DEFAULT_CONTRACTIONS` (`src/core/constants.ts:93-134`) expands to the unambiguous English set (`n't` negative forms including `shan't`, `'m`, `'re`, `'ve`, `'ll` including `that'll`/`there'll`/`who'll`/`what'll`, `it's`, `let's`, excluding `'d` and non-`it's` `'s`) and folds typographic `’` (`\u2019`) to match ASCII `'` in `Normalizer` and `applyReplacements`. Present-tense plural `are` is admitted symmetrically in `findLinkedNumbers` and `EntityCompiler` (`unbound`) after passing a 0-false-claim differential (past-tense `was`/`were` remain refused). `READBACK_CONTRACTIONS` (`src/core/constants.ts:726-739`) is deleted and `Narrator` shares the default `Normalizer`.
- **D23.** `NumberReader.#flagForeign` (`src/core/NumberReader.ts:619-620`) treats `i am` / `i m` and `he is` / `she is` / `he s` / `she s` uniformly before age candidates, subject to the seeded differential against `0.0.32`.
- **D24.** `DEFAULT_ACTIONS` (36 verbs mapping to the 11 canonical keys in `DEFAULT_VERBS`, pruning polysemous nouns `total`, `sum`, `price`, `rate`, `score` and adding `determine`, `inspect`, `search`) and matching display verbs `DEFAULT_VERBS` ship in `src/core/constants.ts`.
- **D25.** `Recipe` (`src/core/types.ts:170-179`) adds `readonly keywords?: readonly string[]`. `collectKeywordDomains` and `resolveIntent(intent, text, recipes)` in `src/core/helpers.ts` collapse whitespace and fill an absent domain only when a single recipe's keywords hit unambiguously; `inheritIntent` + `Interpret.#continue` continue an open held turn at matching version when a domain-less follow-up (without a keyword tie or incompatible action) states a mapped field or a standalone non-foreign scalar reply for an open ambiguity; `matchRecipe` (`src/core/helpers.ts`) stays unchanged (`C6`, `C10`).
- **D26.** `Clarifier.#ask` (`src/core/stages/Clarifier.ts:342-345`) selects `glossary.questions[key]`, then schema `description`, then `ambiguity.entity` (`['entity', 'label']`), prefixing non-missing faults with `narrator.explain(fault)` through `ambiguity.fault` (`['fault', 'question']`).
- **D27.** `ambiguity.default` (`['label', 'default', 'candidates']`) words optional-default doubts without altering the doubt behavior at `src/core/stages/Clarifier.ts:313-324, 349` or `.orkestrel/limits.md:47`.
- **D28.** `Clarifier` suppresses a `missing` ambiguity on a `recipe.computations` target field only when at least one variable read by `computation.expression` carries its own fault in the same `faults` list, preventing incomplete turns with zero ambiguities.
- **D29.** `Formatter` (`src/core/stages/Formatter.ts`) formats entity labels and values through `narrator.label` and `narrator.value`, trims empty-verb leading space on `prompt.base`, omits faulted fields from settled summaries, and pairs with register-scoped punctuated `prompt.ambiguities` frames on `plain`, `concise`, and `clause`.

### Read-back verification and provenance (`D30`–`D33`)

- **D30.** Cue lists at `src/core/constants.ts:799-860` move into `DEFAULT_LEXICON.cues`. `mergeGlossary` unions `Glossary.cues` per `CheckState` without duplicates. `Narrator` compiles active polarity cues from outcome tables (`verdicts`, `rules`, `breaches`, `checks`, `eligibilities`, `statuses`, `dispositions`), refused stems, `lexicon.cues`, and `glossary.cues`.
- **D31.** Proposed extra positive/negative cues (`granted`, `accepted`, `cleared`, `confirmed`, `permitted`, `denied`, `rejected`, `barred`, `excluded`, `breached`, `exceeded`, `violated`) enter `DEFAULT_LEXICON.cues` individually only when seeded differential checks show `0.0%` false rejection including label-collision controls (`tests/setup.ts:5824` `cleared: 'Batch cleared'`).
- **D32.** Link closure extracts literals between `{{label}}` and the value slot of active `fact.*`, `result.solution`, and `source.*` frames, unioned with the base pattern (`src/core/constants.ts:773-777`) and gated participial link bridges (`stands at`, `measured at`, `recorded as`, `valued at`, `priced at`, `set at`, `set to`, `capped at`, `totals`, `reaches`). `#collectLostLabels` (`src/core/Narrator.ts:2751`) accepts `glossary.shorts[key]`.
- **D33.** Wording provenance hold: all modified or added package strings (`plain`, `concise`, and `clause` frames, `fact.required`, `result.partial`, `ambiguity.*`, `prompt.*`, and `renderProse` connectives) land under delegated design authority, while `@orkestrel/train` stays pinned to `'standard'` outline output and must not fit on held strings until the user explicitly records approval in `plan.md`.

## New exports across kind files

- `src/core/types.ts`: `RuleSense`, `ProseLayout`, `ProseKey`, `ProseOptions`, `'OPTIONS'` in `InterpretErrorCode`, `Recipe.keywords`, four `FrameName` entries (`fact.required`, `result.partial`, `ambiguity.default`, `ambiguity.fault`), four `Lexicon`/`LexiconInput` tables (`breaches`, `neighbors`, `prose`, `cues`), six `Glossary` tables (`shorts`, `leads`, `questions`, `guides`, `senses`, `cues`), `defaults?: boolean` on forward stage options, `NarratorInterface.short`, widened `NarratorInterface.explain`, `InterpretInterface.narrator`.
- `src/core/constants.ts`: `DEFAULT_ACTIONS`, `DEFAULT_VERBS`, `COMMON_FORMATS`, `RULE_SENSES`, `PROSE_LAYOUTS`, `PROSE_KEYS` (`READBACK_CONTRACTIONS` and the three static cue lists deleted).
- `src/core/helpers.ts`: `renderProse`, `resolveIntent`, and internal `resolve{Entity}Options` helpers.

## Target outputs and matrix gates

| Case | Before (`0.0.32`) | Target (`0.0.33`) |
| --- | --- | --- |
| Failed boolean check | `trained supervisor is false` | `trained supervisor is false, and must be true` |
| Negated / `xor` false child (`Narrator.test.ts:238`) | `evening session is false` | `evening session is false` |
| Partial rating (`FamilyNarrator.test.ts:470`) | `Booking rating gave no answer, because ...` | `No total for Booking rating, because ...` |
| Missing value question (`Clarifier.ts:344`) | `What is your monthly?` | `What is the value for monthly?` (or `glossary.questions.monthly`) |
| Computed target with faulted input | Asks both target and input | Asks input only |
| Optional default with unclaimed candidates | `What is your term?` plus candidates | `Should term stay 12, or is it one of 60000 or 24?` |
| Fault comparison in `plain` | `... which is more than $40.00` | `nightly fee is $55.00, but it must be at most $40.00` |
| Whole account | Indented outline only | Indented outline, plus connected sentences from `renderProse` |

Ten decision matrices (`options.md`, `register.md`, `sense.md`, `readback.md`, `prose.md`, `question.md`, `clarifier.md`, `matching.md`, `continuation.md`, plus seeded extraction/verification differential) under `tests/fixtures/matrices/` and `tests/tree.test.ts` prove claims `C0`–`C10` in [the campaign plan](../plan.md).
