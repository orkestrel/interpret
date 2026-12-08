# Four-Mode Read-Back Verification Under Wave 4 Scoping

How `Narrator.verify` behaves across all four `@orkestrel/reason` definition kinds (`quantitative`, `logical`, `symbolic`, `deductive`) under both `line` and `reasons` detail when presented with clean prose, reference distractors, spelled number-word titles, omitted conclusions, and swapped numeric values.

## Reading

- A row fires when `reasoning`, `detail`, and `control` match the read-back scenario under test.
- `passed` is `pass` when `Narrator.verify` accepts the prose and `reject` when it fails.
- `polarity` records the returned `ReadbackPolarity` (`matched` or `missing`).

## Axes

| column    | part      | from                                                    |
| --------- | --------- | ------------------------------------------------------- |
| reasoning | condition | `quantitative`, `logical`, `symbolic`, or `deductive`   |
| detail    | condition | `line` or `reasons`                                     |
| control   | condition | `clean`, `reference`, `titleWord`, `missing`, or `swap` |
| passed    | outcome   | `pass` or `reject`                                      |
| polarity  | outcome   | `matched` or `missing`                                  |

## Rows

| id        | reasoning    | detail  | control   | passed | polarity | why                                                                                                          | state | today |
| --------- | ------------ | ------- | --------- | ------ | -------- | ------------------------------------------------------------------------------------------------------------ | ----- | ----- |
| verify-1  | quantitative | line    | clean     | pass   | matched  | Unmutated quantitative prose rendered at `line` detail verifies cleanly.                                     | holds |       |
| verify-2  | quantitative | reasons | clean     | pass   | matched  | Unmutated quantitative prose rendered at `reasons` detail verifies cleanly.                                  | holds |       |
| verify-3  | logical      | line    | clean     | pass   | matched  | Unmutated logical prose rendered at `line` detail verifies cleanly.                                          | holds |       |
| verify-4  | logical      | reasons | clean     | pass   | matched  | Unmutated logical prose rendered at `reasons` detail verifies cleanly.                                       | holds |       |
| verify-5  | symbolic     | line    | clean     | pass   | matched  | Unmutated symbolic prose rendered at `line` detail verifies cleanly after uniform demotion.                  | holds |       |
| verify-6  | symbolic     | reasons | clean     | pass   | matched  | Unmutated symbolic prose rendered at `reasons` detail verifies cleanly.                                      | holds |       |
| verify-7  | deductive    | line    | clean     | pass   | matched  | Unmutated deductive prose rendered at `line` detail verifies cleanly after uniform demotion.                 | holds |       |
| verify-8  | deductive    | reasons | clean     | pass   | matched  | Unmutated deductive prose rendered at `reasons` detail verifies cleanly.                                     | holds |       |
| verify-9  |              |         | reference | pass   | matched  | Claim-zone section/step reference prefixes do not leak distractor integers into `values.unexpected`.         | holds |       |
| verify-10 |              |         | titleWord | pass   | matched  | Spelled number words in rule or definition titles ground cleanly without triggering false unexpected digits. | holds |       |
| verify-11 |              |         | missing   | reject | missing  | Omitting required result or condition facts from the claim rejects with `missing` polarity.                  | holds |       |
| verify-12 | quantitative |         | swap      | reject | missing  | Mutating a quantitative outcome replaces the settled total, rejecting with `missing` verdict polarity.       | holds |       |
| verify-13 | symbolic     |         | swap      | reject | missing  | Mutating a symbolic solution replaces the derived outcome, rejecting with `missing` verdict polarity.        | holds |       |
| verify-14 | logical      |         | swap      | reject | matched  | Mutating a rule operand preserves the verdict cue while catching the field value swap (`matched` polarity).  | holds |       |
| verify-15 | deductive    |         | swap      | reject | matched  | Mutating a deduced fact term preserves the `Facts derived` cue while catching the unexpected number.         | holds |       |
