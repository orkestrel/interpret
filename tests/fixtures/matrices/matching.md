# Recipe Matching

Whether `matchRecipe` selects a winning recipe or returns `undefined` across intent domain presence, domain hits, ties, and confidence floor gating.

## Reading

- A row fires when every declared condition matches the intent and candidate scores.
- `selection` is `matched` when one unique top-scoring recipe clears the floor, and `unmatched` otherwise.

## Axes

| column     | part      | from                                                   |
| ---------- | --------- | ------------------------------------------------------ |
| hasDomain  | condition | whether the intent carries a defined domain            |
| hasRecipe  | condition | whether any recipe shares the intent domain            |
| tiedBest   | condition | whether multiple recipes share the top domain score    |
| meetsFloor | condition | whether the top score is at least the configured floor |
| selection  | outcome   | `matched` on unique qualifying winner, or `unmatched`  |

## Rows

| id         | hasDomain | hasRecipe | tiedBest | meetsFloor | selection | why                                                                          | state | today |
| ---------- | --------- | --------- | -------- | ---------- | --------- | ---------------------------------------------------------------------------- | ----- | ----- |
| matching-1 | false     |           |          |            | unmatched | Missing intent domain always leaves the turn unmatched without any fallback. | holds |       |
| matching-2 | true      | false     |          |            | unmatched | Absent matching domain recipes yields unmatched regardless of score checks.  | holds |       |
| matching-3 | true      | true      | true     |            | unmatched | Tied top-scoring recipes refuse selection and yield unmatched.               | holds |       |
| matching-4 | true      | true      | false    | false      | unmatched | A unique top recipe under the confidence floor returns unmatched.            | holds |       |
| matching-5 | true      | true      | false    | true       | matched   | A unique domain recipe meeting the confidence floor returns matched.         | holds |       |
