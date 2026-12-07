# Minimal Witness Selection

How `findDecidingOperands` (default) and `findMinimalOperands` (minimal witness) select fixing or unread branches across Strong Kleene logical connectives while preserving `T3` sufficiency.

## Reading

- A row fires when `mode` and `shape` match the operand selection mode and rule expression shape under evaluation.
- `selected` names which branch group the selector returns (`firstBranch`, `smallerBranch`, `allUnread`, or `allBranches`).
- `witnessValid` is `holds` when re-evaluating the rule with only cited checks reproduces the original settled rule state (`T3`).

## Axes

| column       | part      | from                                                                                                                             |
| ------------ | --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| mode         | condition | `default` or `minimal`                                                                                                           |
| shape        | condition | `orSmallRight`, `orTie`, `andSingleUnmet`, `andSmallRight`, `impliesSmallRight`, `orAllUnread`, `mixedMetUnread`, or `nestedXor` |
| selected     | outcome   | `firstBranch`, `smallerBranch`, `allUnread`, or `allBranches`                                                                    |
| witnessValid | outcome   | `holds` when the cited checks alone preserve the original Strong Kleene outcome of the rule                                      |

## Rows

| id         | mode    | shape             | selected      | witnessValid | why                                                                                                | state | today |
| ---------- | ------- | ----------------- | ------------- | ------------ | -------------------------------------------------------------------------------------------------- | ----- | ----- |
| witness-1  | default | orSmallRight      | firstBranch   | holds        | Default disjunction selection cites the leftmost holding branch regardless of check count.         | holds |       |
| witness-2  | minimal | orSmallRight      | smallerBranch | holds        | Minimal disjunction selection chooses the holding branch citing fewer leaf checks.                 | holds |       |
| witness-3  | default | orTie             | firstBranch   | holds        | Default disjunction selection breaks equal branch sizes to the leftmost holding branch.            | holds |       |
| witness-4  | minimal | orTie             | firstBranch   | holds        | Minimal selection breaks equal-cardinality branch ties deterministically to the left branch.       | holds |       |
| witness-5  | default | andSingleUnmet    | firstBranch   | holds        | Default conjunction selection cites its sole unmet branch when another operand holds.              | holds |       |
| witness-6  | minimal | andSingleUnmet    | firstBranch   | holds        | Minimal conjunction selection cites its sole unmet branch when one unmet branch fixes false.       | holds |       |
| witness-7  | default | orAllUnread       | allUnread     | holds        | Default undecided disjunction cites every unread operand.                                          | holds |       |
| witness-8  | minimal | orAllUnread       | allUnread     | holds        | Minimal selection retains every unread operand whenever a connective settles undecided (`T3`).     | holds |       |
| witness-9  | default | mixedMetUnread    | allUnread     | holds        | Default undecided conjunction cites only its unread operands, omitting settled holding ones.       | holds |       |
| witness-10 | minimal | mixedMetUnread    | allUnread     | holds        | Minimal undecided conjunction cites only its unread operands, matching `T3` sufficiency.           | holds |       |
| witness-11 | default | nestedXor         | allBranches   | holds        | Default exclusive disjunction cites every operand because parity depends on every branch.          | holds |       |
| witness-12 | minimal | nestedXor         | allBranches   | holds        | Minimal selection keeps every `xor` operand unchanged because every branch determines parity.      | holds |       |
| witness-13 | default | andSmallRight     | firstBranch   | holds        | Default unmet conjunction cites the leftmost unmet operand regardless of check count.              | holds |       |
| witness-14 | minimal | andSmallRight     | smallerBranch | holds        | Minimal unmet conjunction chooses the unmet operand citing fewer leaf checks.                      | holds |       |
| witness-15 | default | impliesSmallRight | firstBranch   | holds        | Default holding implication cites the antecedent even when the consequent cites fewer leaf checks. | holds |       |
| witness-16 | minimal | impliesSmallRight | smallerBranch | holds        | Minimal holding implication selects whichever fixing branch cites fewer leaf checks.               | holds |       |
