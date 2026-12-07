# Strong Kleene Field Standing, Clarification Ranking, and Prompt Limits

How `collectFieldStandings`, `computeAmbiguityOrder`, and `FormatterOptions.limit` classify open fields, order ambiguities across all four `@orkestrel/reason` definition kinds, and silently cap rendered prompt questions (`R3C-5`, `R3C-6`, `R3C-8`).

## Reading

- A row fires when `scenario` matches the field standing, question ordering, or formatter cap scenario under test.
- `ordering` is `matched` when decisive/higher-partition fields outrank non-decisive ones, `capped` when `FormatterOptions.limit` truncates `prompt` only, or `unchanged` when no reordering applies.
- `standing` names the classified `FieldStatus` (`settled`, `defaulted`, `optional`, `blocked`, `missing`, `doubted`, or `faulted`).

## Axes

| column   | part      | from                                                                                                                                                                                                                                                                |
| -------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| scenario | condition | `logicalDecisiveFirst`, `logicalShortCircuitMoot`, `quantitativeRequiredCheck`, `symbolicTransitiveComputed`, `deductiveFactRequired`, `statusSettled`, `statusDefaulted`, `statusOptional`, `statusBlocked`, `statusDoubted`, `statusFaulted`, or `formatterLimit` |
| ordering | outcome   | `matched`, `capped`, or `unchanged`                                                                                                                                                                                                                                 |
| standing | outcome   | `settled`, `defaulted`, `optional`, `blocked`, `missing`, `doubted`, or `faulted`                                                                                                                                                                                   |

## Rows

| id         | scenario                   | ordering  | standing  | why                                                                                                          | state | today |
| ---------- | -------------------------- | --------- | --------- | ------------------------------------------------------------------------------------------------------------ | ----- | ----- |
| ranking-1  | logicalDecisiveFirst       | matched   | missing   | Required logical inputs with higher remaining decision partitions rank ahead of lower-gain questions.        | holds |       |
| ranking-2  | logicalShortCircuitMoot    | matched   | missing   | Already decided disjunction leaves the moot other operand with zero partition gain behind active gates.      | holds |       |
| ranking-3  | quantitativeRequiredCheck  | matched   | missing   | Quantitative factor checks that decide total eligibility outrank unreferenced required fields.               | holds |       |
| ranking-4  | symbolicTransitiveComputed | matched   | missing   | Computed-field dependencies propagate partition and fan-out credit back to their stated input variables.     | holds |       |
| ranking-5  | deductiveFactRequired      | matched   | missing   | Unread fields required by deductive rules gain credit and surface ahead of unreferenced fields.              | holds |       |
| ranking-6  | statusSettled              | unchanged | settled   | A stated required field free of faults or doubts carries status `settled`.                                   | holds |       |
| ranking-7  | statusDefaulted            | unchanged | defaulted | A clean optional field populated by shape default carries status `defaulted`.                                | holds |       |
| ranking-8  | statusOptional             | unchanged | optional  | An omitted optional field with no ambiguity or fault carries status `optional`.                              | holds |       |
| ranking-9  | statusBlocked              | unchanged | blocked   | A suppressed computed target whose direct inputs failed carries status `blocked` with zero ambiguity.        | holds |       |
| ranking-10 | statusDoubted              | unchanged | doubted   | A settled or defaulted field flagged by unclaimed text numbers carries status `doubted`.                     | holds |       |
| ranking-11 | statusFaulted              | unchanged | faulted   | A present field rejected by a shape constraint carries status `faulted`.                                     | holds |       |
| ranking-12 | formatterLimit             | capped    | missing   | `FormatterOptions.limit` caps questions rendered in `prompt` while `Interpretation.ambiguities` stays whole. | holds |       |
