# Register Selection and Variant Precedence

How `Narrator` resolves discourse registers, `lexicon.frames` overrides, caller `variants` pools, and deterministic `ordinal % pool.length` rotation.

## Reading

- A row fires when `register`, `lexiconOverride`, `variantsOverride`, and `ordinal` match constructor configuration and clause ordinal.
- `source` is the winning frame source according to the precedence chain: `variants` > `lexicon.frames` > register `variants` pool > register/default `lexicon.frames`.
- `punctuation` is `coherent` when every template in the active pool shares clause rank and omits mixed `;` or em-dash joins.

## Axes

| column           | part      | from                                                                           |
| ---------------- | --------- | ------------------------------------------------------------------------------ |
| register         | condition | `standard`, `plain`, `concise`, or `clause`                                    |
| lexiconOverride  | condition | whether caller supplies `lexicon.frames`: `absent` or `present`                |
| variantsOverride | condition | whether caller supplies `variants`: `absent` or `present`                      |
| ordinal          | condition | deterministic structural clause index (`0` or `1`)                             |
| source           | outcome   | `variants`, `lexicon`, `registerPool`, or `defaultLexicon`                     |
| punctuation      | outcome   | `coherent` when clause rank and external punctuation match across pool entries |

## Rows

| id         | register | lexiconOverride | variantsOverride | ordinal | source         | punctuation | why                                                                                    | state | today |
| ---------- | -------- | --------------- | ---------------- | ------- | -------------- | ----------- | -------------------------------------------------------------------------------------- | ----- | ----- |
| register-1 | standard | absent          | absent           |         | defaultLexicon | coherent    | Standard baseline resolves identically to `DEFAULT_LEXICON` with empty variant pools.  | holds |       |
| register-2 | plain    | absent          | absent           | 0       | registerPool   | coherent    | Plain register selects index 0 deterministically from its coherent pool.               | holds |       |
| register-3 | plain    | absent          | absent           | 1       | registerPool   | coherent    | Plain register rotates deterministically by `ordinal % pool.length` at ordinal 1.      | holds |       |
| register-4 | concise  | absent          | absent           |         | registerPool   | coherent    | Concise register aligns scalar `:` assignment and drops `=` mismatch across variants.  | holds |       |
| register-5 | clause   | absent          | absent           |         | registerPool   | coherent    | Clause register supplies legalistic frames while keeping uniform clause rank.          | holds |       |
| register-6 |          | present         | absent           |         | lexicon        | coherent    | Explicit `lexicon.frames` suppresses the register's pool for that frame.               | holds |       |
| register-7 |          |                 | present          | 0       | variants       | coherent    | Caller `variants` takes highest precedence over both `lexicon.frames` and register.    | holds |       |
| register-8 |          |                 | present          | 1       | variants       | coherent    | Caller `variants` rotates deterministically at `ordinal % pool.length` over registers. | holds |       |
