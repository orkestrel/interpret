# Clarifier Ambiguity

Whether a mapped field raises an ambiguity question and attaches unclaimed numbers during clarification.

## Reading

- A row fires when `fault`, `underFloor`, `stated`, and `hasUnclaimed` match the field admission and entity state.
- `asks` is `asked` when `Clarifier` emits an ambiguity for the field and `quiet` when it raises no question.
- `candidates` is `unclaimed` when unclaimed numbers attach to the question and `empty` otherwise.
- Non-missing faulted entities (`fault: other`) stay on `ClarifyResult.entities` so `T29`/`T32` carry-over holds while retaining `asks: asked` and being omitted from `Formatter`'s settled summaries; computed targets suppressed by faulted inputs follow `question.md`.

## Axes

| column       | part      | from                                                                |
| ------------ | --------- | ------------------------------------------------------------------- |
| fault        | condition | door admission fault on the field: `clear`, `missing`, or `other`   |
| underFloor   | condition | whether the resolved entity confidence sits under the clarify floor |
| stated       | condition | whether provenance is `extracted`, `proposed`, or `computed`        |
| hasUnclaimed | condition | whether unclaimed numbers exist on the turn                         |
| asks         | outcome   | `asked` when an ambiguity emits or `quiet` when omitted             |
| candidates   | outcome   | `unclaimed` when unclaimed numbers attach or `empty` otherwise      |

## Rows

| id          | fault   | underFloor | stated | hasUnclaimed | asks  | candidates | why                                                                       | state | today |
| ----------- | ------- | ---------- | ------ | ------------ | ----- | ---------- | ------------------------------------------------------------------------- | ----- | ----- |
| clarifier-1 | missing |            |        | true         | asked | unclaimed  | A missing fault asks and supplies unclaimed numbers as candidates.        | holds |       |
| clarifier-2 | missing |            |        | false        | asked | empty      | A missing fault with no unclaimed numbers asks with empty candidates.     | holds |       |
| clarifier-3 | other   |            |        |              | asked | empty      | A non-missing fault asks with empty candidates to avoid wrong guesses.    | holds |       |
| clarifier-4 | clear   | true       |        |              | asked | empty      | A clear field carrying confidence under floor asks with empty candidates. | holds |       |
| clarifier-5 | clear   | false      | true   |              | quiet | empty      | A stated entity cleared at or above floor asks nothing.                   | holds |       |
| clarifier-6 | clear   | false      | false  | true         | asked | unclaimed  | An unstated cleared field asks while unclaimed numbers exist.             | holds |       |
| clarifier-7 | clear   | false      | false  | false        | quiet | empty      | An unstated cleared field asks nothing without unclaimed numbers.         | holds |       |
