# Read-Back Syntactic Scope, Longest-Match Mentions, and Short-Label Verification

How `Narrator.verify` isolates parenthetical asides (`ReadbackScope`), drops contained shorter mentions through `scanReadbackMentions`, binds heading colons, and detects swaps under `glossary.shorts`.

## Reading

- A row fires when `bracket`, `origin`, `overlap`, and `truth` match the syntactic position, mention source, containment relation, and value accuracy.
- `passed` is `pass` when `verify` accepts the read-back and `reject` when it catches a mismatch or contradiction.
- `isolated` is `yes` when an aside's claims are scoped within the aside rather than bleeding across clause boundaries, and `no` otherwise.

## Axes

| column   | part      | from                                        |
| -------- | --------- | ------------------------------------------- |
| bracket  | condition | `sentence`, `heading`, `clause`, or `aside` |
| origin   | condition | `account`, `part`, `label`, or `short`      |
| overlap  | condition | `plain` or `contained`                      |
| truth    | condition | `clean` or `swapped`                        |
| passed   | outcome   | `pass` or `reject`                          |
| isolated | outcome   | `yes` when isolated in an aside, else `no`  |

## Rows

| id      | bracket  | origin  | overlap   | truth   | passed | isolated | why                                                                                               | state | today |
| ------- | -------- | ------- | --------- | ------- | ------ | -------- | ------------------------------------------------------------------------------------------------- | ----- | ----- |
| scope-1 | aside    | label   | plain     | clean   | pass   | yes      | Parenthetical aside numbers isolate inside `ReadbackScope` without corrupting outer field claims. | holds |       |
| scope-2 | aside    | label   | plain     | swapped | reject | yes      | Swapped value attached to a label inside an aside is rejected inside its own aside scope.         | holds |       |
| scope-3 | heading  | part    | plain     | clean   | pass   | no       | A heading before a colon binds its part state cleanly without leaking across neighbors.           | holds |       |
| scope-4 | heading  | part    | plain     | swapped | reject | no       | Contradicted part state under a colon heading is caught and rejected.                             | holds |       |
| scope-5 | clause   | short   | plain     | clean   | pass   | no       | Short labels registered through `glossary.shorts` pass read-back verification cleanly.            | holds |       |
| scope-6 | clause   | short   | plain     | swapped | reject | no       | Values swapped between two `glossary.shorts` labels reject and identify both swapped peers.       | holds |       |
| scope-7 | sentence | account | contained | clean   | pass   | no       | Longest-match mention scan drops contained shorter substrings inside an account name.             | holds |       |
| scope-8 | sentence | label   | contained | swapped | reject | no       | Longest-match label mention wins over contained substring and still catches swapped values.       | holds |       |
