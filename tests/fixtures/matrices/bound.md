# Quantity Bounds and `D25` Target Gating

How `NumberReader` and `EntityCompiler` admit or refuse bound phrases (`BOUND_CUES` and ranges) across `quantityBoundShape`, measured scalar shapes, and unmeasured scalar shapes (`R3C-2`, `D25`).

## Reading

- A row fires when `target` and `form` match the rule shape and phrasing under test.
- `outcome` is `bound` when a `QuantityBound` object binds, `scalar` when a plain scalar number binds, and `refused` when compilation withholds the value.
- `relation` names the admitted `QuantityBound.relation` (`from`, `to`, `above`, `below`, or `between`) or `absent` when refused or unmeasured scalar.

## Axes

| column   | part      | from                                                                                                            |
| -------- | --------- | --------------------------------------------------------------------------------------------------------------- |
| target   | condition | `boundShape`, `measuredScalar`, or `unmeasuredScalar`                                                           |
| form     | condition | `fromCue`, `toCue`, `aboveCue`, `belowCue`, `betweenRange`, `commaAndUp`, `reversedBetween`, or `orAlternative` |
| outcome  | outcome   | `bound`, `scalar`, or `refused`                                                                                 |
| relation | outcome   | `from`, `to`, `above`, `below`, `between`, or `absent`                                                          |

## Rows

| id       | target           | form            | outcome | relation | why                                                                                                          | state | today |
| -------- | ---------------- | --------------- | ------- | -------- | ------------------------------------------------------------------------------------------------------------ | ----- | ----- |
| bound-1  | boundShape       | fromCue         | bound   | from     | Inclusive lower cues (`at least`, `min`) bind `{ relation: 'from', minimum }` on `quantityBoundShape`.       | holds |       |
| bound-2  | boundShape       | toCue           | bound   | to       | Inclusive upper cues (`at most`, `max`) bind `{ relation: 'to', maximum }` on `quantityBoundShape`.          | holds |       |
| bound-3  | boundShape       | aboveCue        | bound   | above    | Strict lower cues (`over`, `more than`) bind `{ relation: 'above', minimum }` on `quantityBoundShape`.       | holds |       |
| bound-4  | boundShape       | belowCue        | bound   | below    | Strict upper cues (`under`, `less than`) bind `{ relation: 'below', maximum }` on `quantityBoundShape`.      | holds |       |
| bound-5  | boundShape       | betweenRange    | bound   | between  | Two-sided ordered ranges (`between 10 and 20`) bind `{ relation: 'between', minimum, maximum }`.             | holds |       |
| bound-6  | boundShape       | commaAndUp      | bound   | from     | Comma-tolerated trailing bounds (`amount 50000, and up`) promote to `{ relation: 'from', minimum }` (`D25`). | holds |       |
| bound-7  | boundShape       | reversedBetween | refused | absent   | Reversed range bounds (`between 20 and 10`) carry no `ReadNumber.bound` and stay refused.                    | holds |       |
| bound-8  | boundShape       | orAlternative   | refused | absent   | Disjunctive choices (`5 or 6`) stay `unreadable: 'range'` without emitting a bound.                          | holds |       |
| bound-9  | measuredScalar   | fromCue         | refused | absent   | Measured scalar fields refuse bound-cued numbers (`before`) instead of stripping the bound cue.              | holds |       |
| bound-10 | measuredScalar   | betweenRange    | refused | absent   | Measured scalar fields refuse two-sided range occurrences (`unreadable`).                                    | holds |       |
| bound-11 | measuredScalar   | commaAndUp      | refused | absent   | Measured scalar fields refuse comma-tolerated `, and up` bounds with `after` (`D25`).                        | holds |       |
| bound-12 | unmeasuredScalar | commaAndUp      | scalar  | absent   | Unmeasured scalar rules keep pinned `amount 50000, and up` parity as plain scalar `50000` (`R3C-2`).         | holds |       |
