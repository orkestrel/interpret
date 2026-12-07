# Ledger

| Date | Unit | Role | Carrier |
| --- | --- | --- | --- |
| 2026-11-25 | User: design interpret's writing side from two applications and the family; general words packed and customizable, domain words supplied | `user` | `plan.md` § Rulings |
| 2026-11-25 | Census of two applications' writing | `distiller`, Claude Sonnet 5.5 | `designs/writing.md` |
| 2026-11-25 | Census of the family's vocabularies and writers | `distiller`, Claude Sonnet 5.5 | `designs/writing.md` |
| 2026-11-25 | User: interpret is the family's one owner of wording | `user` | `plan.md` § Rulings |
| 2026-11-25 | The design and plan | `planner`, Claude Fable 5.2 (read-only consultation) | `designs/writing.md` |
| 2026-11-25 | User: proceed with stages 1 and 2 as recommended | `user` | `plan.md` § Rulings |
| 2026-11-25 | `wrt-core`, `wrt-documents`, `wrt-fix`, `wrt-guide`, `wrt-fix-2`: the writing side, its repairs, and its guide | `opus`, Claude Opus 5.5 (holding `astra`'s unit; Astra dark) | `plan.md` § State |
| 2026-11-25 | `wrt-fixture`: the invented domain and the generated trees | `builder`, Claude Sonnet 5.5 | `plan.md` § State |
| 2026-11-25 | `wrt-review`: six of ten claims falsified | `reviewer`, Claude Sonnet 5.5 | `plan.md` § State |
| 2026-11-25 | `wrt-reaudit`: five of six repairs confirmed | `reviewer`, Claude Sonnet 5.5 | `plan.md` § State |
| 2026-11-25 | `wrt-closure`: closed | `reviewer`, Claude Sonnet 5.5 | `plan.md` § State |
| 2026-11-25 | `wrt-gates`: the tree-wide gates, green | `verifier`, Claude Haiku 5.5 | `plan.md` § State |
| 2026-11-25 | User: publish 0.0.27, after it holds every general word and is thorough and useful | `user` | `plan.md` § Rulings |
| 2026-11-25 | `wrt-complete`: the completion and the family's results, designed | `planner`, Claude Fable 5.2 (read-only consultation) | `designs/writing.md` § The completion before the release, `designs/family.md` |
| 2026-12-06 | User: make `interpret` natural with full extensible defaults, adopt `@orkestrel/scaffold` `0.0.158`, and delegate planning, design, and decisions to the two planners while absent | `user` | `plan.md` § Rulings |
| 2026-12-06 | `absorb-code`: census of `@orkestrel/interpret` options, defaults, forward stages, reverse narrators, and consumer gaps | `distiller`, Gemini 4 Hydrogen (High) (substituting after Cursor bench probe unavailable) | `designs/natural.md` |
| 2026-12-06 | `absorb-conv`: prior decision-model campaign timeline, standing rulings, and wave audit lessons | `distiller`, Gemini 4 Hydrogen (High) | `plan.md` § Rulings, `designs/natural.md` |
| 2026-12-06 | `verifier-adopt`: verification of `@orkestrel/scaffold` `0.0.158` adoption across all 13 tree gates | `verifier`, Gemini 3.5 Flash-Lite | `plan.md` § State |
| 2026-12-06 | `natural-lang-fable`: blind Subjective Lane natural-language architecture, `renderProse`, registers, and truth invariants | `planner`, Claude Fable 5.2 (read-only consultation) | `designs/natural.md` |
| 2026-12-06 | `natural-lang-carbon`: blind Objective Lane forward pipeline, `resolveOptions`, dynamic `verify`, and consumer gap design | `planner`, Gemini 4 Carbon (High) (read-only consultation) | `designs/natural.md` |
| 2026-12-06 | `natural-lang-carbon-synthesis`: 10-divergence synthesis and ground-truth alignment against codebase contracts | `planner`, Gemini 4 Carbon (High) (read-only consultation) | `designs/natural.md` |
| 2026-12-06 | `natural-lang-fable-reconcile`: ratified joint final design (`D1`–`D33`, `C0`–`C9`, `M1`–`M10`, provenance hold `D33`, file-disjoint `U1`–`U7`) | `planner`, Claude Fable 5.2 (read-only consultation) | `designs/natural.md`, `plan.md` |
| 2026-12-06 | `U1` Checkpoint A: `src/core/types.ts` and planned constant/helper exports ratified (`Findings: none`) | `checker`, Gemini 4 Hydrogen (Flash) | `plan.md` § State |
| 2026-12-06 | `U2a` + `U2b`: `constants`, `errors`, `validators`, `shapers`, `helpers`, and `compilers` updated with option validation and natural defaults | `writer`, Gemini 4 Hydrogen (High) | `plan.md` § State |
| 2026-12-06 | `U3` (`nat-reverse`): `Narrator`, `FamilyNarrator`, and `{register,sense,readback}.md` matrices | `writer`, Gemini 4 Hydrogen (High) | `plan.md` § State |
| 2026-12-06 | `U4` (`nat-forward`): `Interpret`, `NumberReader`, `Normalizer`, `Extractor`, `Clarifier`, `Formatter`, and `{question,clarifier}.md` | `writer`, Gemini 4 Hydrogen (High) | `plan.md` § State |
| 2026-12-06 | `U5` (`nat-context`): `InterpretContext`, managers, factories, and `options.md` matrix | `writer`, Gemini 4 Hydrogen (High) | `plan.md` § State |
| 2026-12-06 | Phase 3 Coordinator join: resolved 12 cross-unit check/lint items and 13 `test:src` failures (`s1-check2` exit=0, `s1-lint2` exit=0, `s1-test-src2` 2,260/2,260 passed) | `coordinator`, Gemini 4 Hydrogen | `plan.md` § State |
| 2026-12-06 | `U6` seeded differential (`D31`/`M10`): verified all 9 extra cues (`granted`, `cleared`, `confirmed`, `permitted`, `barred`, `excluded`, `breached`, `exceeded`, `violated`) individually with 0/1,040 corpus false rejections (including `Batch cleared`) and 0/960 synthetic false passes, and promoted all 9 into `DEFAULT_LEXICON.cues` | `coordinator`, Gemini 4 Hydrogen | `designs/natural.md` (`D31`) |

## Step 1 & Step 2 Falsification Reconciliation (`2026-12-06`)

- Reconciled all findings from both independent blind falsification lanes (`research` lane A and Claude Opus 5.5 lane B) in the falsification reconciliation record:
  - **R1–R5 repaired:** `renderProse` (`fault?.path`, `verdict.summary`, `detail: 'reasons'` root `decisive` filter), option/readback parity (`buildOptionError`, `resolveNarratorVerifyOptions`, `resolveReadbackOptions`, `Narrator` `formatters` guard), `filterComputedFaults` cycle-safe relaxation, `resolveIntent` `D25` domain-only fill, and `REGISTER_LEXICONS.plain.frames['result.partial']`.
  - **Claim 1 (`b2f1314` vs HEAD `'standard'`):** `233/3,120` corpus diffs (100% `D20` unmet boolean mismatch suffix) and `5` Family diffs (100% `D17` partial rating heading); `0` unintended diffs.
  - **Claim 2 (4-register sweep):** `24,960` outputs (`1,040` corpus entries × `4` registers × `6` renders) clean in `tests/src/core/integration.test.ts`.
  - **Claim 8 (`Normalizer` + `NumberReader` vs `b2f1314`):** `ageNormDiffs: 3`, `ageNumDiffs: 0`, `controlNormDiffs: 0`, `controlNumDiffs: 0`.
  - **Suites verified post-repair:** `check` (`exit=0`), `lint:check` (`exit=0`, 64 files), `test:tree` (`19/19`), `test:setup` (`202/202`), `test:policy` (`200/200`), `test:config` (`682/682`, 15 skipped), `test:src` (`2,276/2,276`).
- **Blind Closure Checker (`cb341948-78b0-4400-a4a7-92c21ab922d9`):** `VERDICT: PASS` — independently verified `R1`–`R5`, `Claim 1`, `Claim 2`, and `Claim 8` (note: probe tag `unmet-boolean-fact-mismatch-D20` maps to `u6-claims.md` row `D17`/`fact.required`, and `rating:costly`/`prog:costly` partial heading maps to `result.partial`), and all 7 suite journals (`check`, `lint:check`, `test:tree`, `test:setup`, `test:policy`, `test:config`, `test:src`).
- **Step 3 (`U7`) Guide/README/Limits Parity & `Extractor` Domain-Yield Fix (`2026-12-06`):**
  - `src/core/stages/Extractor.ts`: yields conflicting `DEFAULT_ACTIONS` keys to caller-declared domain keywords (`domains`) unless explicitly overridden in `actions`; covered by `tests/src/core/stages/Extractor.test.ts` and `test:src` (`2,277/2,277`).
  - `guides/interpret.md`, `tests/guides.test.ts`, `.orkestrel/limits.md`, `README.md`: removed 5 retired readback exports (`READBACK_CONTRACTIONS`, `READBACK_LOGICAL_CUES`, `READBACK_LOGICAL_FALLBACK_CUES`, `READBACK_SUBRULE_CUES`, `readNarratorOption`), documented the `40` added `0.0.33` exports, `NarratorInterface.short`, `InterpretInterface.narrator`, `renderProse`, `Glossary` extensions, `'OPTIONS'`, retired `D18`, and `D33` hold (`test:guides` `119/119` passed).
- **Final 13-Gate `Final Release Verifier` (`a3e1cb65-2bed-448f-bbea-5c5c66decbfb`) — `RELEASE VERDICT: PASS`:**
  - `format:check`: `exit=0` (135 files)
  - `lint:check`: `exit=0` (0 warnings, 0 errors across 64 files)
  - `check`: `exit=0`
  - `build`: `exit=0` (28 modules, ESM + CJS + `.d.ts` / `.d.cts`)
  - `test:src`: `exit=0` (`2,277/2,277` passed)
  - `test:policy`: `exit=0` (`200/200` passed)
  - `test:config`: `exit=0` (`682/682` passed, `15` skipped out of `697`)
  - `test:setup`: `exit=0` (`202/202` passed)
  - `test:guides`: `exit=0` (`119/119` passed)
  - `test:tree`: `exit=0` (`19/19` passed)
  - `test:distribution`: `exit=0` (`10/10` passed)
  - `scaffold audit`: `exit=0` (`0` of `76` planned paths drifted)
  - `scaffold surface`: `exit=0` (`0` recorded collisions, `0` closed collisions; 2 fleet naming advisories for `PROSE_KEYS` and `ProseOptions` beside `probe`)

## Round 2 (`2026-12-06`)

| Date | Unit | Role | Carrier |
| --- | --- | --- | --- |
| 2026-12-06 | User: pass remaining findings, domain-language defaults, and end-to-end/roundtrip work to Fable and Carbon while keeping focus on source and defaults | `user` | `plan.md` § Round 2 |
| 2026-12-06 | `natural-r2-fable2`: blind Subjective Lane Round 2 rulings (`Q1`–`Q6`, non-mutating punctuation join, open-turn continuation, default noun pruning, `renderProse` read-back sweep) | `planner`, Claude Fable 5.2 (read-only consultation) | `plan.md` § Round 2 |
| 2026-12-06 | `carbon-r2`: blind Objective Lane Round 2 rulings (`Q1`–`Q6`, `are` link, 28 `COMMON_FORMATS`, symmetric `:` `Narrator.verify`, `prompt.ambiguities`, `plain` `result.value`) | `planner`, Gemini 4 Carbon (High) (read-only consultation) | `plan.md` § Round 2 |
| 2026-12-06 | Round 2 Checkpoint A (`SENTENCE_END_PATTERN`, `collectKeywordDomains`, `inheritIntent`, `punctuateSentence`, `joinProseReasons`) ratified (`RATIFIED`, 0 findings, 0 surface collisions) | `checker`, Research Subagent | `plan.md` § Round 2 |
| 2026-12-06 | `U4` Round 2 (`constants`, `helpers`, `EntityCompiler`, `Normalizer`, `Formatter`, `Interpret`, `FamilyNarrator`, `Narrator`, `continuation.md`, `prose.md`, 8,320 `renderProse` corpus sweep) | `coordinator`, Execution Model | `plan.md` § Round 2 |
| 2026-12-06 | `F2` Blind Falsification (`Blind Falsifier R2-A` & `R2-B`): `R2-1..3`, `R2-5..6`, `R2-8..10` HELD; repaired `R2-7(a)` (`Formatter.ts` conditional empty-verb `.trimStart()`), `R2-4(a)` (`Narrator.ts` `#collectClauseFallbackClaims` parenthesis and `READBACK_CLAUSE_SCOPE_PATTERN` boundary guard), `R2-4(b)` (`#collectMaskedSubruleSpans` `accountSpans` containment exclusion + `right === segment.length` colon verdict slice + shared `#findScopeBoundaries`), and `R2-4(c)` (4-register `renderProse` swap/polarity/label/quantitative mutation coverage) | `reviewer`, Research Subagents | `plan.md` § Round 2 |
| 2026-12-06 | Round 2 `0.0.33` pre-window release preparation (`compare`, `pins`, built-bundle showcase, online `scaffold audit`/`surface`, and `steps.ts` release chain) | `coordinator`, Execution Model | `plan.md` § Round 2 |

## Wave 3 (`2026-12-06`)

| Date | Unit | Role | Carrier |
| --- | --- | --- | --- |
| 2026-12-06 | `0.0.33` published (`window.ts --publish`, OTP accepted, tarball `served=true`, pushed `97f84a1`); user approved autonomous Wave 3 execution with strict `AGENTS.md`/rules compliance | `user` / `coordinator` | npm registry |
| 2026-12-06 | `math-ling-r3-fable` & `carbon-r3`: blind parallel mathematics × linguistics research over 6 pillars (`M1`–`M6`) | `planner`, Claude Fable 5.2 & Gemini 4 Carbon (High) | `designs/wave3.md` |
| 2026-12-06 | `wave3-reconcile-fable2`, `carbon-w3-reconcile`, and `Scaffold Naming Wording Auditor`: locked `R1`–`R9`, Wave 3A Checkpoint A surface, `T25`–`T32`, matrices `M12`–`M15`, and Bucket A/B naming & wording audit | `planner` / `reviewer`, Claude Fable 5.2, Gemini 4 Carbon (High), Research Subagent | `designs/wave3.md` |
| 2026-12-06 | Wave 3A (`0.0.34`) Checkpoint A ratified by `Checkpoint A Name Ratifier W3A`; implemented `R1`/`R2`/`R4`–`R8` across core/stages/helpers/validators/tests, authored `M12`–`M15`, and verified differential probes (`C0` 3,120/3,120 `0` diffs, `8,320` clean renders `0.0%` FR, `1,000` corpus mutations `0.0%` FP, `990/990` decimal scales, Turn 3 AGM contraction, `77.36 ms` 65KB gap bound) | `coordinator` / `checker`, Execution Model & Research Subagent | `designs/wave3.md`, `plan.md` |
| 2026-12-06 | Wave 3A (`0.0.34`) blind 2-lane falsification (`Blind Falsifier W3A-A` / `W3A-B`), full repair round, blind `Closure Checker W3A` (`VERDICT: PASS`, 0 blockers), and 13 fresh scaffold gates green (`2,310/2,310` `test:src`, `200/200` `test:policy`, `119/119` `test:guides`, `29/29` `test:tree`, `10/10` `test:distribution`, `scaffold audit` 0 drifted, `scaffold surface` 0 collisions) | `reviewer` / `verifier`, Execution Model & Research Subagents | `designs/wave3.md`, `plan.md` |
| 2026-12-06 | Wave 3B (`0.0.35`) blind parallel design (`Claude Fable 5.2` + `Gemini 4 Carbon`) and 7-point Fable 5.2 reconciliation (`R3B-1`–`R3B-7`), deferring forward L3 intervals to Wave 3C (`0.0.36`) and locking Checkpoint A surface + matrices `M16`–`M19` | `planner`, Claude Fable 5.2 & Gemini 4 Carbon (High) | `designs/wave3.md`, `plan.md` |
| 2026-12-06 | Wave 3B (`0.0.35`) Checkpoint A ratified (`Checkpoint A Name Ratifier W3B`), implemented `R3B-1`–`R3B-7`, authored `M16`–`M19`, ran blind falsification (`W3B-A`/`W3B-B`) + repairs, and closed with blind `Closure Checker W3B-3` (`VERDICT: PASS`, 13/13 gates green) | `coordinator` / `checker` / `reviewer`, Execution Model & Research Subagents | `designs/wave3.md`, `plan.md` |
| 2026-12-06 | Wave 3C (`0.0.36`) terrain scout (`Wave 3C Terrain Scout`), design reconciliation (`Wave 3C Designer (Carbon)` + Claude Fable 5.2), Checkpoint A ratification (`Checkpoint A Name Ratifier W3C`, 36 exports, 0 collisions), Phase 2 engine wiring, `Interpret` + `EntityCompiler` `D22`/`D24`/`D25`/`Law G` repairs (`157,516`-turn Taskmaster-2 differential + `95.33 ms` 65KB runtime), `M11` + `M20`–`M23` matrices (`45/45`), 10 test suites (`2,342/2,342`), and `guides/interpret.md` + `tests/guides.test.ts` parity | `coordinator` / `planner` / `checker`, Execution Model & Research Subagents | `designs/wave3.md`, `plan.md`, `limits.md` |
| 2026-12-06 | Wave 3C Phase 4 closure & single release `0.0.34`: reconciled `Blind Falsifier W3C-A`/`W3C-B` (`W3C-F1`–`W3C-F20`), extracted `Checkpoint A Name Ratifier W3C-2`-ratified `parseDecimalFraction` + `computeRationalDecimal` (0 non-index `let` bindings across `src/core`), re-verified Taskmaster-2 (`hotel` 78, `booking` 3, `minutes` 186/106/965, `days` 720, `50.26 ms` / `119.41 ms` 65KB), closed with blind `Closure Checker W3C-2` (`VERDICT: PASS`, 13/13 gates green, `2,347/2,347` `test:src`), and prepared single release `0.0.34` pre-window (`compare`, `pins`, `audit`, `surface`, `steps.ts`) | `reviewer` / `verifier` / `coordinator`, Execution Model & Research Subagents | `designs/wave3.md`, `plan.md`, `limits.md`, `package.json` |
