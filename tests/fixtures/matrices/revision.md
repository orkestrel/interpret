# Multi-Turn Carry-Over Belief Contraction

How `collectCarriedEntities` and `Clarifier` propagate prior same-domain values and contract any field contested by `conflict`, `correction`, `negation`, or `tie` refusals.

## Reading

- A row fires when `history` matches the prior turn sequence and refusal condition on the tracked field.
- `carried` is `kept` when the field value remains carried into the follow-up turn and `retracted` when contracted.
- `asked` is `asked` when the follow-up turn raises an ambiguity question on the tracked field and `quiet` when satisfied.

## Axes

| column  | part      | from                                                                                                 |
| ------- | --------- | ---------------------------------------------------------------------------------------------------- |
| history | condition | `stated`, `restated`, `conflict`, `correction`, `negation`, `tie`, `otherFieldRefusal`, or `amended` |
| carried | outcome   | `kept` when the value carries forward or `retracted` when contracted                                 |
| asked   | outcome   | `quiet` when satisfied or `asked` when Clarifier asks for the retracted field                        |

## Rows

| id         | history           | carried   | asked | why                                                                                                   | state | today |
| ---------- | ----------------- | --------- | ----- | ----------------------------------------------------------------------------------------------------- | ----- | ----- |
| revision-1 | stated            | kept      | quiet | An uncontested prior turn carries its stated value cleanly into follow-up interpretation.             | holds |       |
| revision-2 | restated          | kept      | quiet | Restating a field in a later turn replaces its prior carried value without contracting it.            | holds |       |
| revision-3 | conflict          | retracted | asked | A later `conflict` refusal contracts the prior stated value so follow-up asks cleanly.                | holds |       |
| revision-4 | correction        | retracted | asked | A later `correction` refusal contracts the prior stated value and raises an ambiguity question.       | holds |       |
| revision-5 | negation          | retracted | asked | A later `negation` refusal contracts the prior stated value and raises an ambiguity question.         | holds |       |
| revision-6 | tie               | retracted | asked | A later `tie` refusal contracts the prior stated value and raises an ambiguity question.              | holds |       |
| revision-7 | otherFieldRefusal | kept      | quiet | A refusal attributed to another field leaves the tracked field carried and satisfied.                 | holds |       |
| revision-8 | amended           | kept      | quiet | A value supplied through `amend` after a retracted turn re-establishes carry-over on follow-up turns. | holds |       |
