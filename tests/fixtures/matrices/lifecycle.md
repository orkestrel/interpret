# Interpret Lifecycle

How `Interpret` moves across registry and teardown states when handling recipe and turn events.

## Reading

- A row fires when `from` matches the current lifecycle state and `event` matches the invoked method.
- `to` is the lifecycle state after the method returns or throws.
- `result` is `allowed` on normal completion, `incomplete` when interpretation finds no recipe, or `refused` when teardown blocks the call.

## Axes

| column | part      | from                                                      |
| ------ | --------- | --------------------------------------------------------- |
| from   | condition | instance lifecycle state prior to the call                |
| event  | condition | `Interpret` method invoked                                |
| to     | outcome   | instance lifecycle state after the call                   |
| result | outcome   | `allowed`, `incomplete`, or `refused` outcome of the call |

## Rows

| id           | from      | event     | to        | result     | why                                                                   | state | today |
| ------------ | --------- | --------- | --------- | ---------- | --------------------------------------------------------------------- | ----- | ----- |
| lifecycle-1  | empty     | add       | seeded    | allowed    | Adding a recipe moves an empty instance to seeded.                    | holds |       |
| lifecycle-2  | empty     | clear     | empty     | allowed    | Clearing an empty instance keeps zero recipes and stays empty.        | holds |       |
| lifecycle-3  | empty     | interpret | empty     | incomplete | Interpreting while empty leaves no matched recipe and stays empty.    | holds |       |
| lifecycle-4  | empty     | amend     | empty     | allowed    | Amending an interpretation while empty leaves state empty.            | holds |       |
| lifecycle-5  | empty     | destroy   | destroyed | allowed    | Destroying an empty instance enters terminal destroyed state.         | holds |       |
| lifecycle-6  | seeded    | add       | seeded    | allowed    | Adding another recipe keeps the instance seeded.                      | holds |       |
| lifecycle-7  | seeded    | clear     | empty     | allowed    | Clearing all recipes returns a seeded instance to empty.              | holds |       |
| lifecycle-8  | seeded    | interpret | seeded    | allowed    | Interpreting with a matching recipe completes and stays seeded.       | holds |       |
| lifecycle-9  | seeded    | amend     | seeded    | allowed    | Amending an interpretation completes cleanly and stays seeded.        | holds |       |
| lifecycle-10 | seeded    | destroy   | destroyed | allowed    | Destroying a seeded instance tears it down into terminal destroyed.   | holds |       |
| lifecycle-11 | destroyed | add       | destroyed | refused    | Adding after teardown throws destroyed and stays destroyed.           | holds |       |
| lifecycle-12 | destroyed | clear     | destroyed | refused    | Clearing after teardown throws destroyed and stays destroyed.         | holds |       |
| lifecycle-13 | destroyed | interpret | destroyed | refused    | Interpreting after teardown throws destroyed and stays destroyed.     | holds |       |
| lifecycle-14 | destroyed | amend     | destroyed | refused    | Amending after teardown throws destroyed and stays destroyed.         | holds |       |
| lifecycle-15 | destroyed | destroy   | destroyed | allowed    | Repeating destroy after teardown completes idempotently in destroyed. | holds |       |
