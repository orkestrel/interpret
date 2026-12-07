# Comparator Direction, Causal Order, and Strict Read-Back Verification

How `Narrator.verify` checks comparator direction contradictions (`ReadbackResult.comparisons`), syntactic bound-actual swaps, and `strict`-gated causal reversals and unexpected numbers.

## Reading

- A row fires when `comparison`, `polarity`, `mutation`, and `strict` match the check under test and verification options.
- `passed` is `pass` when `verify` accepts the read-back and `reject` when it fails.
- `reported` identifies the surfaced diagnostic channel: `clear`, `comparisons`, `unexpected`, or `ambiguous`.

## Axes

| column     | part      | from                                                                 |
| ---------- | --------- | -------------------------------------------------------------------- |
| comparison | condition | `above`, `below`, `from`, `to`, `between`, `outside`, or `structure` |
| polarity   | condition | `holds` or `fails`                                                   |
| mutation   | condition | `clean`, `flip`, `swappedOrder`, `causalReversal`, or `unexpected`   |
| strict     | condition | `false` or `true`                                                    |
| passed     | outcome   | `pass` or `reject`                                                   |
| reported   | outcome   | `clear`, `comparisons`, `unexpected`, or `ambiguous`                 |

## Rows

| id          | comparison | polarity | mutation       | strict | passed | reported    | why                                                                                                  | state | today |
| ----------- | ---------- | -------- | -------------- | ------ | ------ | ----------- | ---------------------------------------------------------------------------------------------------- | ----- | ----- |
| direction-1 |            |          | clean          | false  | pass   | clear       | Unmutated directional and structural narration passes when `strict` is unset.                        | holds |       |
| direction-2 |            |          | clean          | true   | pass   | clear       | Unmutated directional and structural narration passes under `strict: true`.                          | holds |       |
| direction-3 |            |          | flip           |        | reject | comparisons | Flipped comparator wording contradicts check direction and names field in `comparisons`.             | holds |       |
| direction-4 |            |          | swappedOrder   |        | pass   | clear       | Syntactic bound/actual reversal with flipped comparator preserves truth and passes.                  | holds |       |
| direction-5 |            |          | causalReversal | false  | pass   | clear       | Inverted premise/nucleus causal order is tolerated when `strict` is unset.                           | holds |       |
| direction-6 |            |          | causalReversal | true   | reject | ambiguous   | Inverted premise/nucleus causal order rejects with `ambiguous` under `strict: true`.                 | holds |       |
| direction-7 |            |          | unexpected     | false  | pass   | unexpected  | Ungrounded extra number surfaces in `unexpected` while keeping `passed` true when `strict` is unset. | holds |       |
| direction-8 |            |          | unexpected     | true   | reject | unexpected  | Ungrounded extra number fails `passed` with `unexpected` under `strict: true`.                       | holds |       |
