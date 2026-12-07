# interpret: the writing side

## Goal

`@orkestrel/interpret` is the reason family's one owner of wording. From a `reason` definition and its result it writes a true, worded account with its evidence; it ships every general word, each replaceable on its own; and a consumer supplies the domain's words, whose absence an authoring check reports.

## Exit criterion

1. `Narrator` writes three documents from `reason`'s own types: a verdict with its reasons, the worksheet of one number, and the guide to a definition's rules (`0.0.27`, met).
2. Every truth rule in `designs/writing.md` § Truth holds under its named proof, each with a mutation probe on its deciding line (`0.0.27`, met).
3. A missing domain word is reported by `audit`, and at run time prints the field's path or the part's id and travels as data, never blank and never a throw (`0.0.27`, met).
4. One word of the general lexicon can be replaced without restating its table (`0.0.27`, met).
5. The package's gates are green, and an independent review passes on numbered claims (`0.0.27`, met).
6. Every closed vocabulary a document prints, and every one an application shows through `phrase`, has a shipped word (`designs/writing.md`, `0.0.27`, met).
7. All four reasonings are written whole, as far as their results hold it, and the guide says how every number is set (`0.0.27`, met).
8. A fault and a number refusal each have a sentence, in an account and on their own (`0.0.27`, met).
9. A qualification, a rating, and a program are each written as a guide and a result, with no runtime dependency on the packages that produce them (`designs/family.md`, `0.0.27`, met).
10. `renderProse` turns any `Account` into natural sentences and paragraphs alongside the line tree, while `'plain'`, `'concise'`, and `'clause'` registers are complete across all frame families without violating `T1`–`T32` (`designs/natural.md`).
11. Shipped defaults (`DEFAULT_CONTRACTIONS`, `DEFAULT_ACTIONS`, `DEFAULT_VERBS`, `COMMON_FORMATS`, and `defaults?: boolean`) make zero-configuration forward and reverse workflows idiomatic out of the box and straightforward to extend, change, or replace without domain guesswork.
12. All option doors validate through `resolveOptions` and `pickDefined` (`InterpretError('OPTIONS')` / `'LEXICON'` / `'GLOSSARY'`), `Clarifier` and `Formatter` delegate wording and values to `Narrator`, and `Narrator.verify` compiles cues dynamically at `0.0%` false rejection and `<= 0.5%` false pass.

## Repositories

- **`@orkestrel/interpret`** (`https://github.com/orkestrel/interpret`): this campaign's changes (`0.0.34` shipped Waves 3A–3C; current pass hardens readback verification, full-detail completeness, part-outcome links, `renderProse` line detail, uncapped decisive reasons, and `IL-E` Tier-1 hygiene).
- **`@orkestrel/reason`**, **`@orkestrel/qualifier`**, **`@orkestrel/rater`**, **`@orkestrel/program`**, **`@orkestrel/brief`**, **`@orkestrel/infer`**, and **`@orkestrel/train`**: read-only reference consumers; zero runtime dependencies added.

## Governing skills

`orkestrel-scout` before a brief, `orkestrel-harden` (capability selection) for package units, `orkestrel-matrix` for decision matrices under `tests/fixtures/matrices/`, `orkestrel-dispatch` and `orkestrel-parallel` for multi-lane coordination, `orkestrel-falsify` for blind verification, and `orkestrel-publish` for scaffold adoption and release.

## Claims and release bar

Claims `T1`–`T32` stand beside `0.0.33` claims `C0`–`C10` (`designs/natural.md` and `tests/tree.test.ts`):

- **C0.** Under default options, every `0.0.32` reverse `'standard'` line is byte-identical except `D17` (`fact.required`), `D18` (`result.partial`), `D20` (`lexicon.neighbors`), and 5+ decisive premises in `#writeOutcome`/`#writeRule` (uncapped by default unless `lexicon.limits.reasons` is explicitly set).
- **C1.** Every engine-written line and prose output contains zero blanks (`BLANK_TEXT`), zero unfilled `{{...}}` slots, and zero doubled engine punctuation across all four registers (`T5`; `tests/src/core/FamilyNarrator.test.ts:699` preserves a caller-supplied `.;` sentence under `C0`).
- **C2.** `Narrator.verify` holds `0.0%` false rejection across all four registers and both renderers, `<= 0.5%` false pass overall, and `0.0%` false pass on single-clause swaps, polarity inversions, and subrule contradictions.
- **C3.** `renderProse` loses no field value or label present in its account at the chosen detail, and passes `Narrator.verify`.
- **C4.** Every option door validates through `resolveOptions`, throws `InterpretError('OPTIONS', ...)` on unknown keys or invalid bounds (and `'LEXICON'`/`'GLOSSARY'` where preserved by `D5`), reads each own key at most once, and refuses `context` paired with `history`.
- **C5.** No `Clarifier` question prints a raw identifier when `glossary.questions` or schema `description` exists, computed targets whose inputs fault are suppressed, and no incomplete result ends with zero ambiguities.
- **C6.** `matchRecipe` returns the exact `0.0.32` recipe for every input and floor; `resolveIntent` fills missing domains only on unambiguous `Recipe.keywords` hits.
- **C7.** Expanded `DEFAULT_CONTRACTIONS` and `NumberReader.#flagForeign` parity add zero false claims on the seeded differential against `0.0.32`.
- **C8.** Runtime `dependencies` remain `@orkestrel/contract`, `@orkestrel/emitter`, `@orkestrel/reason`, and `@orkestrel/template` (`package.json:74-77`).
- **C9.** `GAP_WORDS` and `DEFAULT_FORMATS` remain unchanged, `Narrator.audit` output is identical on every existing fixture, and `@orkestrel/train` fits on zero held strings under `D33`.
- **C10.** No subject is built from a text that names neither a domain nor a value of the recipe it is read under.

Release bar for `0.0.33`: `M1`–`M11` (`designs/natural.md`) pass in `tests/tree.test.ts`, `C0`–`C10` survive blind `orkestrel-falsify` lanes, `@orkestrel/scaffold` tree-wide gates pass once (`scaffold surface` clean), `guides/interpret.md` and `README.md` pass `tests/guides.test.ts`, consumer simulations (`lloyds`, `terrain`, `brief`, `train`) build and pass against the packed build, and the wording provenance hold stands recorded here.

## Rulings

- **2026-11-25, the user:** general wording is "packed into interpret (but should also be open to customization)", and "the domain wording … must be supplied (since we can't account for every scenario and application)".
- **2026-11-25, the user:** "wherever the reason package family differs in wording that interpret should be the correct canonical wording, I would even dare say that those other packages shouldn't have wordings and leave that responsibility fully up to interpret".
- **2026-11-25, the user:** proceed with stages 1 and 2 as recommended, the refusal repair included; plan the family's removal after them, the sentence writers before the result strings, with three limits (a thrown error's message stays, `contract`'s fault text stays, validation text and `trace` leave later); a word missing at run time prints the path and reports it.
- **The repair** is part of the account's first unit: the old one-line `narrate` is replaced, so it isn't repaired on its own first.
- **2026-11-25, the user:** "We can go ahead and publish now but just make sure it has all the general words that it needs and we made sure it is thoroughly done and useful." Publishing 0.0.27 is authorized on that condition; the completeness check found it unmet, so § Sequence's completion comes first.
- **2026-11-25, the user:** "Interpret may use qualifier, rater, and program in its tests only. Are the words needed before the family's results? If not then no real need to do two publishes." The words are built first, and nothing needs them published first, so 0.0.27 holds both. Interpret comes before other work, in parallel where the files allow, with the host's lane.
- **2026-12-06, the user:** Keep `interpret` mechanical (not a model replacement), equip it with a full, natural default configuration that is straightforward to start from, extend, add, change, and replace, update to `@orkestrel/scaffold` `0.0.158`, and delegate campaign planning, design, and architectural decisions to the two planning planners while away from the keyboard until completion gates pass.
- **2026-12-06, wording provenance hold (`D33`):** All strings added or changed in `0.0.33`–`0.0.36` (`plain`, `concise`, and `clause` frames, `fact.required`, `fact.margin`, `agreements`, `counts`, `result.partial`, `ambiguity.*`, `prompt.*`, `refusals.{dimension, part}`, and `renderProse` connectives) are authored under delegated design authority and remain unapproved as training corpus content. `@orkestrel/train` stays pinned to `'standard'` outline output through `renderAccount` and must not fit on any held string until the user records dated approval here; nothing else lifts this hold. Flipping `resolveRegister()`'s default from `'standard'` to `'plain'` additionally requires clearing all four consumers (`lloyds`, `terrain`, `brief`, `train`) and re-baselining `C0` in that release.
- **2026-12-06, fleet name ownership (`PROSE_KEYS` and `ProseOptions`):** Under `.claude/rules/names.md` § Fleet name ownership Rule 2, `PROSE_KEYS` (`ProseKey`) and `ProseOptions` stay with `@orkestrel/interpret` because `@orkestrel/interpret` owns prose realization (`renderProse`, `Lexicon.prose`) while `@orkestrel/probe` (`PROBE_KEYS`, `ProbeOptions`) owns runtime probe inspection; renaming either name to silence 1-edit advisories invalidates `{Table}Key`/`{Entity}Options` bijections without changing any contract.

## Stops

| Seam | Stop | What reopens it |
| --- | --- | --- |
| Wording taste | The first wording that states the evidence truly (`D14`–`D16`) | A quoted reader misled by it |
| The sufficiency rule | One repair round, then a design question | A cited set that cannot fix the state |
| Grammar | Platform `Intl` (`COMMON_FORMATS`) and agreement-free frames (`D12`) | A shipped frame no override can make grammatical |
| `.orkestrel/limits.md` stops | Rows `D18`, `D22`, `D24`, `D25`, and Law G closed across `0.0.33`–`0.0.36`; `D19` ambiguity note remains tracked | A dedicated corpus differential |
| Default register | `'standard'` remains default | `'plain'` clearing all four consumer suites and the user lifting the provenance hold |

## Deferred

| Item | Trigger | Owner |
| --- | --- | --- |
| The family's wording removal (`0.0.28` shipped) | Closed in `0.0.28` (`reason` `.orkestrel/plan.md`) | closed |
| Default register flip to `'plain'` | `'plain'` clears all four consumers and user lifts `D33` hold | the user |
| Action-mismatch recipe gating above domain floor | A consumer report where an action mismatch misroutes a recipe | interpret |
| `findUnclaimedNumbers` foreign age loosening | A consumer report on unpunctuated age phrasing | interpret |
| `was` / `were` / `are` link admission | Closed for `are` (promoted symmetrically after 0-false-claim Round 2 differential); `was`/`were` remain refused (`T1`) | closed / interpret |
| `D33` phrasing strings (`constants.ts:703-937`: `plain` `source.fallback`, `concise` `fact.margin`, `clause` `fact.equal`, `clause` `fact.compared`, `clause` `fact.margin` / register templates) | User records dated approval lifting the `D33` wording provenance hold (`Rulings`) | the user |
| `'guide'` gap kind, fifth register, `'d` contractions, article agreement | A concrete consumer report naming the gap | interpret |
| Mined frame variants, worded account diff, and optional `Recipe.definition` | Wave 3A corpus parity or application requirement | the user |
| Backward proof nested facts, equation input values, `repairs` and `defaulted` lines | Upstream `@orkestrel/reason` result fields or app screen need | `reason` / interpret |

## Sequence

Work runs over file-disjoint units after shared contract and foundation files settle:

1. **Contracts and foundations (`U1` → `U2a` → `U2b`):**
   - **`U1` (`nat-types`):** Edit `src/core/types.ts`, verify `scaffold surface` stays collision-free, and pass **Checkpoint A** with an independent reviewer that did not author the design.
   - **`U2a` (`nat-constants`):** Own `src/core/constants.ts`, `src/core/errors.ts`, `src/core/validators.ts`, `src/core/contracts.ts`, `src/core/shapers.ts`, `src/core/parsers.ts`, `src/core/compilers.ts`, and `tests/src/core/validators.test.ts` (defaults, cohesive `REGISTER_*` pools, `'OPTIONS'` error code, `scanAccountNarration` option hygiene).
   - **`U2b` (`nat-helpers`):** Own `src/core/helpers.ts`, `src/core/factories.ts`, and `tests/src/core/helpers.test.ts` (all `resolve*Options` helpers, `mergeLexicon`, `mergeGlossary`, `scanLexicon`, `scanGlossary`, `renderProse`, `resolveIntent`).
2. **Parallel writers (`U3`, `U4`, `U5`, strictly disjoint files):**
   - **`U3` (`nat-reverse`):** `src/core/Narrator.ts`, `src/core/FamilyNarrator.ts`, mirrored tests, plus `tests/fixtures/matrices/{register,sense,readback}.md` (and `options.md` patch).
   - **`U4` (`nat-forward`):** `src/core/Interpret.ts`, `src/core/NumberReader.ts`, `src/core/stages/*.ts`, mirrored tests, plus `tests/fixtures/matrices/{question,clarifier,matching}.md` (and `options.md` patch).
   - **`U5` (`nat-context`):** `src/core/InterpretContext.ts`, `src/core/managers/*.ts`, mirrored tests, `tests/src/core/factories.test.ts`, plus `tests/fixtures/matrices/options.md`.
3. **Integration, differential, and blind falsification (`U6`):**
   - Own `tests/setup.ts`, `tests/setup.test.ts`, `tests/setupServer.ts`, `tests/tree.test.ts`, `tests/src/core/integration.test.ts`, `tests/fixtures/matrices/prose.md`, consumer verification suites, optional `was`/`were`/`are` differential check, and two blind `orkestrel-falsify` lanes confirming `C0`–`C9` with repairs if any finding lands.
4. **Documentation and release verification (`U7`):**
   - Own `guides/interpret.md`, `README.md`, `.orkestrel/limits.md`, `.orkestrel/interpret/plan.md`, and `tests/guides.test.ts`, followed by one tree-wide verification run of format, lint, typecheck, build, all test suites, `scaffold audit`, and `scaffold surface`.

## State

- **2026-11-25.** Opened, built, reviewed, and gated stages 1–2 (`0.0.27` pushed at `3adf8ac`), followed by `0.0.28` family wording consolidation.
- **2026-12-06 — Scaffold adoption and blind joint design completed.**
  - Adopted `@orkestrel/scaffold` `0.0.158` across `package.json`, `package-lock.json`, configs, agent catalog, and `guides/test.md`; tree-wide verification passed all 13 checks (`format`, `lint`, `check`, `build`, `2,211` `src` tests, `200` `policy` tests, `682` `config` tests, `202` `setup` tests, `guides`, `7` `tree` tests, `10` release `distribution` tests, `scaffold audit`, `scaffold surface`).
  - Absorbed prior decision-model context and consumer gap evidence, ran independent blind Subjective and Objective design rounds, synthesized all 10 divergences, reconciled one binding specification in `designs/natural.md` (`D1`–`D33`, `M1`–`M10`, `C0`–`C9`), and verified zero fleet collisions for all proposed exports (`RuleSense`, `ProseLayout`, `ProseKey`, `ProseOptions`, `DEFAULT_ACTIONS`, `DEFAULT_VERBS`, `COMMON_FORMATS`, `RULE_SENSES`, `PROSE_LAYOUTS`, `PROSE_KEYS`, `renderProse`, `resolveIntent`).
- **2026-12-06 — Phase 2 (`U1` Checkpoint A + `U2a` + `U2b`) completed.**
  - `U1` (`src/core/types.ts`) passed `tsc` with zero internal errors, `scaffold surface` exited `0`, and blind Checkpoint A review returned `RATIFIED` with zero findings.
  - `U2a` (`src/core/constants.ts`, `src/core/errors.ts`, `src/core/validators.ts`, `src/core/shapers.ts`, `tests/src/core/validators.test.ts`) and `U2b` (`src/core/helpers.ts`, `src/core/compilers.ts`, `tests/src/core/helpers.test.ts`) landed with zero `tsc` errors in any Phase 2 file and `lint:check` passing across all 64 repository files.
- **2026-12-06 — Phase 3 (`U3`, `U4`, `U5`, and Coordinator join) completed.**
  - `U3` (`Narrator`, `FamilyNarrator`), `U4` (`Interpret`, `NumberReader`, `Normalizer`, `Extractor`, `Clarifier`, `Formatter`), and `U5` (`InterpretContext`, `RecordManager`, `RecipeManager`, `SubjectManager`, `DefinitionManager`) landed in parallel, followed by Coordinator join fixes (`Clarifier` preserving `settled` entities and `T32` per `D29`, `neighbors` single-quoting, `#collectClauseSwaps` left-to-right ordering, `#collectMaskedSubruleSpans` masking non-decisive rule names, `isObject` formatters guard, and `REGISTER_VARIANTS.plain['fact.equal']`).
  - Verified `npm run check` (`exit=0`), `npm run lint:check` (`exit=0`, 64 files), and `npm run test:src` (`2,260/2,260 passed, 0 failed, 0 skipped`, `exit=0`) through `lane.ts`.

## Round 2 Reconciliation & Execution Note (`2026-12-06`)

- Reconciled blind Round 2 design rulings from Claude Fable 5.2 and Gemini 4 Carbon across `Q1`–`Q6`:
  - **Q1:** Kept `PROSE_KEYS` and `ProseOptions` under Rule 2 fleet name ownership (`scaffold surface` exits `0`).
  - **Q2 & `Narrator.verify` read-back:** Added `SENTENCE_END_PATTERN`, `punctuateSentence`, and `joinProseReasons` (`Checkpoint A` ratified cleanly); fixed `index === 0` first-child opener, `concise.prose.lead: 'Here,'`, `clause.prose.lead: 'Specifically,'`, `hasSectionSiblings` referral deduplication, `FamilyNarrator.#partialLine` `phrase('prose', 'because')`, symmetric `:` subrule contradiction/masking in `Narrator.verify`, and `#collectClauseFallbackClaims` parenthesis and `READBACK_CLAUSE_SCOPE_PATTERN` boundary guard (`8,320` clean `renderProse` corpus verifications across all 4 registers pass at `0.0%` false rejection; swap/polarity/label/quantitative mutations pass at `0.0%` false pass).
  - **Q3 (`M11` / `C10`):** Added `collectKeywordDomains`, `inheritIntent`, and `Interpret.#continue` for open-turn continuation (anchored entity or standalone non-foreign scalar reply for an open ambiguity) preserving `T28`, `C6`, and `C10`.
  - **Q4:** Updated `plain` `result.value` (`'{{name}} comes to {{value}}'`), typed all 28 `COMMON_FORMATS` literal keys, trimmed empty-verb leading space in `Formatter` with punctuated register `prompt.ambiguities`, pruned 5 polysemous nouns and added `determine`/`inspect`/`search` in `DEFAULT_ACTIONS`, added 5 modal contractions + typographic `’` matching in `Normalizer`, normalized `resolveIntent` keyword whitespace, and promoted plural `are` after 0-false-claim differential verification.
  - **Q5:** Retained `resolveRegister()` default `'standard'` under `D33` and fixed `.orkestrel/limits.md:49`.

## Wave 3 (`0.0.34`–`0.0.36`, Reconciled Architecture)

- Published `@orkestrel/interpret@0.0.33` (`97f84a1`), completed parallel mathematics × linguistics research and joint Fable 5.2 + Carbon reconciliation in [the Wave 3 design](designs/wave3.md) (`R1`–`R9`, formalized `T25`–`T32`, matrices `M12`–`M15`), and audited all public/internal naming and wording against `@orkestrel/scaffold` rules.
- **Wave 3A closure (`0.0.34`, `2026-12-06`):** Completed `EntityCompiler` `andAnchorSpans`, `extractReadbackScopes` linear pushdown parser (retiring `ReadbackClause`/`splitReadbackClauses`), `collectReadbackPhrases` + `scanReadbackMentions` (`glossary.shorts`), `collectAccountClaims`, `NarratorVerifyOptions.strict` + `ReadbackResult.comparisons`, `clause` verdicts (`satisfied`/`unsatisfied`), `NarratorInterface.choice`, `isNarrator` in `validators.ts`, `NormalizeResult.edits` + `computeTextSpan`, `computeScaledDecimal` (`BigInt`), Unicode `tokenize` + `:`/`=` delimiter splitting, `CardinalResult.ceiling`, post-anchor `'ish'`, `collectCarriedEntities` AGM contraction, matrices `M12`–`M15`, `guides/interpret.md`, and differential checks (`0` `C0` diffs across `3,120` corpus checks; `0.0%` FR on `8,320` clean renders; `0.0%` FP on `1,000` corpus mutations; `990/990` exact decimal scales; `0` false claims on `age 25 income 50000`; `77.36 ms` bounded 65KB gap check; Turn 3 AGM contraction). Repaired all 4 findings from blind 2-lane falsification (`W3A-A`/`W3A-B`) and `Closure Checker W3A`; all 13 fresh scaffold gates exited `0` (`test:src` `2,310/2,310`, `scaffold audit` `0/76` drifted, `scaffold surface` `0` collisions) and blind `Closure Checker W3A` returned `VERDICT: PASS` with zero remaining blockers.
- **Wave 3B closure (`0.0.35`, `2026-12-06`):** Implemented `R3B-1`–`R3B-7` (`fact.margin`, `agreements`, `counts`, `supportsProseShorts`, `computeCheckMargin`, `normalizeNegation`, `inferProseRelation`, `matchesIntervalPair`, `resolveAgreementNumber`, `resolveCountFrame`, `M16`–`M19`), completed two-lane blind `orkestrel-falsify` + repairs, and closed with blind `Closure Checker W3B-3` returning `VERDICT: PASS` and 13/13 scaffold gates green.
- **Wave 3C (`0.0.36`) closure & single release `0.0.34` (`2026-12-06`):** Checkpoint A (`R3C-1`–`R3C-8`, 38 exports including `QuantityDimension`/`BoundRelation`, `parseDecimalFraction`, and `computeRationalDecimal`) ratified by `Checkpoint A Name Ratifier W3C` / `W3C-2` with 0 collisions; completed exact BigInt unit catalog (`QUANTITY_UNITS`, `parseQuantityUnit`, `parseDecimalFraction`, `computeRationalDecimal`, `computeQuantityValue`, `computeQuantitySum`), comparative `QuantityBound` & `EntityValue` discrete aliases, `EntityCompiler` `D22`/`D24`/`D25`/`Law G` repairs, `collectFieldStandings` + `computeAmbiguityOrder` + `Clarifier` carry contraction & span stripping, `Formatter({ limit })`, `Interpret` single-slot replies + explicit-cue settled verbal revision + `amend` invariance, matrices `M11` + `M20`–`M23`, 10 mirrored test suites, `guides/interpret.md`, and `tests/guides.test.ts`; repaired every finding from `Blind Falsifier W3C-A` / `W3C-B` (`W3C-F1`–`W3C-F20`), re-verified the sealed Taskmaster-2 `157,516`-turn differential (`booking` 3, `hotel` 78 with 0 false removals, `minutes` 186/106/965, `hours` precision/dimension/after refusals, `days` 720) and 65KB runtime (`50.26 ms` / `119.41 ms`), passed all 13 scaffold gates (`2,347/2,347` `test:src`, `121/121` `test:guides`, `45/45` `test:tree`, `200/200` `test:policy`, `scaffold audit` 0/76 drifted, `scaffold surface` 0 collisions), and closed with blind `Closure Checker W3C-2` returning `VERDICT: PASS`. Waves 3A–3C ship together in single release `0.0.34`. `DEFAULT_LEXICON.refusals.{dimension, part}` sits under `D33`.
