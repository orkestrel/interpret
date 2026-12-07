# Measured Pairing, Bounded Repairs, and Discrete Values

How `EntityCompiler` orders measured competing anchors, handles `D24` unit absorption, separates settled repairs (`D22`) and contrasts from hesitant cues, and extracts discrete `values` rules (`R3C-4`, `R3C-8`).

## Reading

- A row fires when `feature` matches the pairing, repair, or discrete-value configuration under test.
- `outcome` is `bound`, `refused`, or `flipped`.
- `reason` names `clear` on clean binding or the recorded refusal category (`dimension`, `correction`, `negation`, `tie`, or `conflict`).

## Axes

| column  | part      | from                                                                                                                                                                                                                                                                                  |
| ------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| feature | condition | `unmeasuredTiePreserved`, `measuredForwardOrder`, `unitSpanAbsorption`, `pastPlanCorrection`, `contrastInsteadOf`, `contrastNotXY`, `hesitantWaitRefused`, `discreteBooleanPositive`, `discreteBooleanNegated`, `discreteInterrogative`, `discreteEnumNegated`, or `discreteConflict` |
| outcome | outcome   | `bound`, `refused`, or `flipped`                                                                                                                                                                                                                                                      |
| reason  | outcome   | `clear`, `dimension`, `correction`, `negation`, `tie`, or `conflict`                                                                                                                                                                                                                  |

## Rows

| id         | feature                 | outcome | reason     | why                                                                                                    | state | today |
| ---------- | ----------------------- | ------- | ---------- | ------------------------------------------------------------------------------------------------------ | ----- | ----- |
| pairing-1  | unmeasuredTiePreserved  | refused | tie        | Equal-gap competition between unmeasured fields preserves symmetric `tie` refusal (`limits.md`).       | holds |       |
| pairing-2  | measuredForwardOrder    | bound   | clear      | Measured competing anchors break equal-gap forward-vs-backward ties in favor of forward list order.    | holds |       |
| pairing-3  | unitSpanAbsorption      | bound   | clear      | Proper owner anchors (`training` in `3.5 hours of training`) outrank bare unit tokens (`D24`).         | holds |       |
| pairing-4  | pastPlanCorrection      | bound   | correction | Explicit past-plan cues (`CORRECTION_CUES`, `D22`) retire `31` (`correction`) while binding `17`.      | holds |       |
| pairing-5  | contrastInsteadOf       | bound   | correction | Replacement contrast (`17 panels instead of 31 panels`) retires `31` (`correction`) and keeps `17`.    | holds |       |
| pairing-6  | contrastNotXY           | bound   | negation   | Local negation contrast (`not 31 panels, 17 panels`) supersedes `31` (`negation`) while claiming `17`. | holds |       |
| pairing-7  | hesitantWaitRefused     | refused | correction | Hesitant hesitation markers (`wait`, `sorry`, `hang on`) still refuse all candidates without guessing. | holds |       |
| pairing-8  | discreteBooleanPositive | bound   | clear      | Closed `[true, false]` `values` rules match whole-token case-insensitive aliases cleanly (`R3C-4`).    | holds |       |
| pairing-9  | discreteBooleanNegated  | flipped | clear      | Local three-token negation flips `[true, false]` boolean `values` (`not cleared` to `false`).          | holds |       |
| pairing-10 | discreteInterrogative   | refused | clear      | Yes/no questions without explicit `: answer` suppress spurious positive extraction.                    | holds |       |
| pairing-11 | discreteEnumNegated     | refused | clear      | Local three-token negation on non-boolean enum `values` withholds the negated choice cleanly.          | holds |       |
| pairing-12 | discreteConflict        | refused | clear      | Conflicting discrete values (`gold` and `silver` for one field) emit no entity.                        | holds |       |
