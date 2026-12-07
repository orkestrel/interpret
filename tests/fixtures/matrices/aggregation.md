# Prose Aggregation, Shortening, Margins, and Discourse Relations

How `renderProse` realizes `aggregated`, `shortened`, `Glossary.heads`, RST discourse relations (`support`/`contrast`/`addition`), and non-`'standard'` `fact.margin`, and how `Narrator#verify` grounds or rejects them.

## Reading

- A row fires when `feature` matches the prose, margin, or verification configuration under test.
- `realization` names the observed surface realization (`separate`, `betweenFused`, `coordinated`, `shortened`, `headReplaced`, `subordinated`, `contrasted`, `marginShown`, or `marginOmitted`).
- `verified` is `pass` when `verify` accepts the clean realization or `fail` when `verify` rejects the corrupted input.

## Axes

| column      | part      | from                                                                                                                                                                                                                                                                              |
| ----------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| feature     | condition | `defaultFlat`, `intervalFusion`, `intervalReversedBounds`, `sharedSubjectPair`, `sharedSubjectTriple`, `shortenedInjective`, `shortenedCollision`, `headOpener`, `becauseSubordination`, `contrastNonDecisive`, `marginPlain`, `marginStandard`, `marginZero`, or `marginPercent` |
| realization | outcome   | `separate`, `betweenFused`, `coordinated`, `shortened`, `headReplaced`, `subordinated`, `contrasted`, `marginShown`, or `marginOmitted`                                                                                                                                           |
| verified    | outcome   | `pass` or `fail`                                                                                                                                                                                                                                                                  |

## Rows

| id             | feature                | realization   | verified | why                                                                                                               | state | today |
| -------------- | ---------------------- | ------------- | -------- | ----------------------------------------------------------------------------------------------------------------- | ----- | ----- |
| aggregation-1  | defaultFlat            | separate      | pass     | With `aggregated` omitted or false, sibling facts remain separate clauses for exact parity.                       | holds |       |
| aggregation-2  | intervalFusion         | betweenFused  | pass     | Adjacent holding `from` and `to` checks on one field with `min <= max` fuse into one `between` clause.            | holds |       |
| aggregation-3  | intervalReversedBounds | betweenFused  | fail     | `verify` flags fused or authored intervals whose numeric bounds appear reversed relative to expected bounds.      | holds |       |
| aggregation-4  | sharedSubjectPair      | coordinated   | pass     | Two adjacent same-field comparisons sharing actual value and state coordinate smoothly with `pair`.               | holds |       |
| aggregation-5  | sharedSubjectTriple    | coordinated   | pass     | Three adjacent same-field comparisons sharing actual value and state coordinate with commas and `last`.           | holds |       |
| aggregation-6  | shortenedInjective     | shortened     | pass     | When short labels are globally injective, repeat field mentions outside quotes compress to `short`.               | holds |       |
| aggregation-7  | shortenedCollision     | separate      | pass     | When two fields share a short label, `shortened: true` bails out globally so full labels stay unambiguous.        | holds |       |
| aggregation-8  | headOpener             | headReplaced  | pass     | Declaring `heads` for a label replaces the standalone sentence-initial label while preserving label verification. | holds |       |
| aggregation-9  | becauseSubordination   | subordinated  | pass     | Non-ended verdicts with unprefixed lowercase support children attach cleanly after `because`.                     | holds |       |
| aggregation-10 | contrastNonDecisive    | contrasted    | pass     | Non-decisive settled lines opposing a settled parent verdict state open with `contrast`.                          | holds |       |
| aggregation-11 | marginPlain            | marginShown   | pass     | Ordered single-bound facts off `'standard'` append `fact.margin` and verify cleanly as grounded numbers.          | holds |       |
| aggregation-12 | marginStandard         | marginOmitted | pass     | The `'standard'` register omits `fact.margin` even when a non-zero margin exists (`C0`).                          | holds |       |
| aggregation-13 | marginZero             | marginOmitted | pass     | Boundary checks where `actual === expected` compute no margin and suppress `fact.margin`.                         | holds |       |
| aggregation-14 | marginPercent          | marginOmitted | pass     | Checks formatted as percentages suppress `fact.margin` so percentage-point ambiguity cannot arise.                | holds |       |
