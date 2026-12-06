# Option Resolution

Whether an option bag presented to an option-resolving door is accepted or refused with a coded fault.

## Reading

- A row fires when `door` and `input` match the entry point and the supplied option value.
- `outcome` is `accepted` when resolution succeeds, or the `InterpretErrorCode` (`OPTIONS`, `LEXICON`, `GLOSSARY`) thrown on refusal.

## Axes

| column  | part      | from                                                                                                                                                                                 |
| ------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| door    | condition | option-resolving entry point: `standard` (non-word doors), `Interpret`, `Narrator`, `scanAccountNarration`                                                                           |
| input   | condition | supplied argument shape or fault (`valid`, `non-record`, `unknown key`, `invalid value`, `getter throw`, `context+history`, `lexicon invalid`, `glossary invalid`, `non-word fault`) |
| outcome | outcome   | `accepted`, `OPTIONS`, `LEXICON`, or `GLOSSARY`                                                                                                                                      |

## Rows

| id         | door                 | input            | outcome  | why                                                                                                                    | state | today |
| ---------- | -------------------- | ---------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- | ----- | ----- |
| options-1  |                      | valid            | accepted | Omitted options or a record of valid keys read once resolves cleanly at every door.                                    | holds |       |
| options-2  |                      | non-record       | OPTIONS  | Any non-record input (primitive, `null`, or array) is refused before key inspection.                                   | holds |       |
| options-3  |                      | unknown key      | OPTIONS  | An unrecognized own enumerable key is refused at every option door.                                                    | holds |       |
| options-4  | standard             | invalid value    | OPTIONS  | A value violating a field contract (such as `NaN`, negative, or fractional `history`, or missing `entity`) is refused. | holds |       |
| options-5  | standard             | getter throw     | OPTIONS  | An own property getter throwing during single-read extraction is wrapped as an `OPTIONS` fault.                        | holds |       |
| options-6  | Interpret            | context+history  | OPTIONS  | Supplying both `context` and `history` to `Interpret` is refused as an ambiguous history owner.                        | holds |       |
| options-7  | Narrator             | lexicon invalid  | LEXICON  | Malformed `lexicon`, `register`, `locale`, or `variants` (or a throwing getter on one) surfaces as `LEXICON`.          | holds |       |
| options-8  | Narrator             | glossary invalid | GLOSSARY | Malformed `glossary` or `formatters` (or a throwing getter on one) surfaces as `GLOSSARY`.                             | holds |       |
| options-9  | scanAccountNarration | lexicon invalid  | LEXICON  | Malformed `lexicon`, `register`, `locale`, or `variants` (or a throwing getter on one) surfaces as `LEXICON`.          | holds |       |
| options-10 | scanAccountNarration | glossary invalid | GLOSSARY | Malformed `glossary` or `formatters` (or a throwing getter on one) surfaces as `GLOSSARY`.                             | holds |       |
| options-11 | scanAccountNarration | non-word fault   | OPTIONS  | An invalid value or throwing getter on `subject` or `labels` in readback options surfaces as `OPTIONS`.                | holds |       |
