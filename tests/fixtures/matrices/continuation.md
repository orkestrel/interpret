# Open-Turn Continuation

How `Interpret` decides whether a follow-up turn without its own domain continues an immediately preceding matched turn from explicit `previous` or context `history`, preserves `C6` and `T28` parity, and enforces `C10`.

## Reading

- A row fires when `namesDomain`, `continued`, `evidence`, `keywordTie`, and `actionConflict` match the turn and preceding interpretation.
- `outcome` is `own` when the turn's own domain resolves cleanly, `inherited` when open-turn continuation inherits the domain of `previous` (`history` or explicit option), and `noRecipe` when `Interpret` refuses with `NO_RECIPE`.
- `subjectAllowed` is `yes` when a complete `Subject` may be built from the turn and `no` when `subject` must remain absent (`C10`).

## Axes

| column         | part      | from                                                                                                                 |
| -------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| namesDomain    | condition | whether the current turn states an explicit domain or unique `Recipe.keywords` match                                 |
| continued      | condition | state of `context.previous().at(-1)`: `absent`, `unmatched`, `failed`, `unheld`, `reversioned`, `settled`, or `open` |
| evidence       | condition | current-turn recipe grounding: `anchored` mapped field, standalone `bareNumber`, or `ungrounded`                     |
| keywordTie     | condition | whether two or more distinct domains match `Recipe.keywords` on the current turn                                     |
| actionConflict | condition | whether the current turn states an explicit action incompatible with the continued recipe's `intents`                |
| outcome        | outcome   | resolved routing: `own`, `inherited`, or `noRecipe`                                                                  |
| subjectAllowed | outcome   | `yes` if `subject` can settle cleanly; `no` if `subject` must stay `undefined` (`C10`)                               |

## Rows

| id              | namesDomain | continued   | evidence   | keywordTie | actionConflict | outcome   | subjectAllowed | why                                                                                                          | state | today |
| --------------- | ----------- | ----------- | ---------- | ---------- | -------------- | --------- | -------------- | ------------------------------------------------------------------------------------------------------------ | ----- | ----- |
| continuation-1  | true        | open        | anchored   | false      | false          | own       | yes            | A turn naming its own domain with anchored values resolves its own recipe without needing continuation.      | holds |       |
| continuation-2  | false       | open        | anchored   | true       | false          | noRecipe  | no             | Multi-domain keyword ties prevent continuation and stay unmatched without building a subject.                | holds |       |
| continuation-3  | false       | absent      | anchored   | false      | false          | noRecipe  | no             | With no preceding turn in history or `previous`, a domain-less turn cannot continue.                         | holds |       |
| continuation-4  | false       | unmatched   | anchored   | false      | false          | noRecipe  | no             | An unmatched prior turn (`NO_RECIPE`) carries no recipe to continue.                                         | holds |       |
| continuation-5  | false       | failed      | anchored   | false      | false          | noRecipe  | no             | A failed prior turn is never laundered by continuation.                                                      | holds |       |
| continuation-6  | false       | unheld      | anchored   | false      | false          | noRecipe  | no             | A prior turn whose recipe was removed from the registry stops continuation.                                  | holds |       |
| continuation-7  | false       | reversioned | anchored   | false      | false          | noRecipe  | no             | A prior turn pinned to a stale recipe version does not continue across re-versioning.                        | holds |       |
| continuation-8  | false       | settled     | anchored   | false      | false          | noRecipe  | no             | A settled prior turn already built its subject and is revised through `amend`, not open-turn continuation.   | holds |       |
| continuation-9  | false       | open        | anchored   | false      | true           | noRecipe  | no             | An incompatible action on an open prior turn refuses continuation.                                           | holds |       |
| continuation-10 | false       | open        | ungrounded | false      | false          | noRecipe  | no             | Chatter or empty evidence on an open turn states neither domain nor quantity and yields no subject.          | holds |       |
| continuation-11 | false       | open        | bareNumber | false      | false          | inherited | no             | A standalone scalar reply on an open question inherits domain for ambiguity candidates without auto-filling. | holds |       |
| continuation-12 | false       | open        | anchored   | false      | false          | inherited | yes            | Anchoring a mapped field on an open prior turn inherits domain and completes the carried subject.            | holds |       |
