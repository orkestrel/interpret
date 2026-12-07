# Strong Kleene Guide Negation Pushdown

How `Narrator#describe` and `normalizeNegation` push nested negations across logical connectives in non-`'standard'` registers while preserving three-valued Strong Kleene semantics and `'standard'` invariance (`C0`).

## Reading

- A row fires when `register` and `construct` match the active `NarratorRegister` and negated premise structure.
- `pushed` describes the resulting expression normalization (`preserved`, `deMorgan`, `cancelled`, `dualOperator`, or `keptNegated`).
- `kleeneEquivalent` is `holds` when evaluating the rendered normalization across all Strong Kleene three-valued assignments (`true`, `false`, `undefined`) matches the source expression.

## Axes

| column           | part      | from                                                                                                                                                                 |
| ---------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| register         | condition | `standard` or `plain`                                                                                                                                                |
| construct        | condition | `notAnd`, `notOr`, `doubleNot`, `notXor`, `notAtomDirect`, `notTypedOrdered`, `notUntypedOrdered`, `notNullableOrdered`, `notEquals`, `notAny`, or `notBetweenTyped` |
| pushed           | outcome   | `preserved`, `deMorgan`, `cancelled`, `dualOperator`, or `keptNegated`                                                                                               |
| kleeneEquivalent | outcome   | `holds` when three-valued evaluation over `{ true, false, undefined }` agrees on every assignment                                                                    |

## Rows

| id          | register | construct          | pushed       | kleeneEquivalent | why                                                                                                                 | state | today |
| ----------- | -------- | ------------------ | ------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------- | ----- | ----- |
| negation-1  | standard |                    | preserved    | holds            | The `'standard'` register never runs Strong Kleene pushdown and retains baseline outline wording (`C0`).            | holds |       |
| negation-2  | plain    | notAnd             | deMorgan     | holds            | Negated conjunction pushes inward to a disjunction over negated operands (`!(A && B)` becomes `!A \|\| !B`).        | holds |       |
| negation-3  | plain    | notOr              | deMorgan     | holds            | Negated disjunction pushes inward to a conjunction over negated operands (`!(A \|\| B)` becomes `!A && !B`).        | holds |       |
| negation-4  | plain    | doubleNot          | cancelled    | holds            | Double negation cancels inside guide expressions while keeping compound structure settled cleanly.                  | holds |       |
| negation-5  | plain    | notXor             | keptNegated  | holds            | Negated exclusive disjunction remains wrapped under `not` rather than expanding into disjunctive normal form.       | holds |       |
| negation-6  | plain    | notAtomDirect      | preserved    | holds            | A direct top-level `not(atom)` renders its direct failing check phrase rather than running compound pushdown.       | holds |       |
| negation-7  | plain    | notTypedOrdered    | dualOperator | holds            | An ordered numeric atom proven non-nullable by `shape` flips cleanly to its dual ordered comparison.                | holds |       |
| negation-8  | plain    | notUntypedOrdered  | keptNegated  | holds            | Without a `shape`, an ordered atom stays negated so null/missing inputs remain equivalent under Strong Kleene.      | holds |       |
| negation-9  | plain    | notNullableOrdered | keptNegated  | holds            | Under an optional or nullable `shape`, an ordered atom stays negated because duality would diverge on missing data. | holds |       |
| negation-10 | plain    | notEquals          | dualOperator | holds            | Exact equality (`equals` / `not`) is unconditionally dual across all types and stays Strong Kleene equivalent.      | holds |       |
| negation-11 | plain    | notAny             | dualOperator | holds            | Membership checks (`any` / `none`) flip unconditionally across all types while preserving Strong Kleene truth.      | holds |       |
| negation-12 | plain    | notBetweenTyped    | dualOperator | holds            | An ordered numeric interval `between` with `min <= max` proven by `shape` flips to `outside` under negation.        | holds |       |
