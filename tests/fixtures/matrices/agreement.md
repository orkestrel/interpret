# Grammatical Agreement and Count Realization

How `Narrator` coordinates declared `Glossary.agreements` (`singular`/`plural`), `Lexicon.counts` plural templates, and variant pool filtering across registers without modifying `'standard'` (`C0`) or supplied `comparisons` (`T7`).

## Reading

- A row fires when `register` and `kind` match the active `NarratorRegister` and test fixture shape.
- `surfaceForm` classifies the rendered copula/count agreement (`literalStandard`, `singularCopula`, `pluralCopula`, `singularCount`, `pluralCount`, `colonPreserved`, or `comparisonPreserved`).
- `verified` is `pass` when `Narrator#verify` accepts the rendered output cleanly.

## Axes

| column      | part      | from                                                                                                                            |
| ----------- | --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| register    | condition | `standard`, `plain`, `concise`, or `clause`                                                                                     |
| kind        | condition | `singularField`, `pluralField`, `countOne`, `countMany`, or `pluralCustomComparison`                                            |
| surfaceForm | outcome   | `literalStandard`, `singularCopula`, `pluralCopula`, `singularCount`, `pluralCount`, `colonPreserved`, or `comparisonPreserved` |
| verified    | outcome   | `pass` when `verify` accepts the realized text                                                                                  |

## Rows

| id           | register | kind                   | surfaceForm         | verified | why                                                                                                | state | today |
| ------------ | -------- | ---------------------- | ------------------- | -------- | -------------------------------------------------------------------------------------------------- | ----- | ----- |
| agreement-1  | standard |                        | literalStandard     | pass     | The `'standard'` register keeps literal `'is'` copulas and static frame wordings unchanged (`C0`). | holds |       |
| agreement-2  | plain    | singularField          | singularCopula      | pass     | A singular field in `'plain'` resolves `{{be}}` to `'is'` across copula templates.                 | holds |       |
| agreement-3  | concise  | singularField          | colonPreserved      | pass     | A singular field in `'concise'` uses colon notation and omits singular verbal copulas cleanly.     | holds |       |
| agreement-4  | clause   | singularField          | singularCopula      | pass     | A singular field in `'clause'` resolves `{{be}}` to `'is'` across recorded-as templates.           | holds |       |
| agreement-5  | plain    | pluralField            | pluralCopula        | pass     | A `'plural'` field in `'plain'` resolves `{{be}}` to `'are'` and filters singular-only variants.   | holds |       |
| agreement-6  | concise  | pluralField            | colonPreserved      | pass     | A `'plural'` field in `'concise'` retains colon variants cleanly without plural degradation.       | holds |       |
| agreement-7  | clause   | pluralField            | pluralCopula        | pass     | A `'plural'` field in `'clause'` resolves `{{be}}` to `'are'` and skips `'stands at'`.             | holds |       |
| agreement-8  | plain    | countOne               | singularCount       | pass     | Singular tally `1` selects `.counts` `one` template in `'plain'` (`1 fact was derived`).           | holds |       |
| agreement-9  | concise  | countOne               | singularCount       | pass     | Singular tally `1` selects `.counts` `one` template in `'concise'` (`1 fact derived`).             | holds |       |
| agreement-10 | clause   | countOne               | singularCount       | pass     | Singular tally `1` selects `.counts` `one` template in `'clause'` (`1 fact is derived`).           | holds |       |
| agreement-11 | plain    | countMany              | pluralCount         | pass     | Plural tally `2` selects `.counts` `other` template in `'plain'` (`2 facts were derived`).         | holds |       |
| agreement-12 | concise  | countMany              | pluralCount         | pass     | Plural tally `2` selects `.counts` `other` template in `'concise'` (`2 facts derived`).            | holds |       |
| agreement-13 | clause   | countMany              | pluralCount         | pass     | Plural tally `2` selects `.counts` `other` template in `'clause'` (`2 facts are derived`).         | holds |       |
| agreement-14 | plain    | pluralCustomComparison | comparisonPreserved | pass     | Caller-supplied `comparisons` phrases stay verbatim on `'plural'` fields in `'plain'` (`T7`).      | holds |       |
| agreement-15 | concise  | pluralCustomComparison | comparisonPreserved | pass     | Caller-supplied `comparisons` phrases stay verbatim on `'plural'` fields in `'concise'` (`T7`).    | holds |       |
| agreement-16 | clause   | pluralCustomComparison | comparisonPreserved | pass     | Caller-supplied `comparisons` phrases stay verbatim on `'plural'` fields in `'clause'` (`T7`).     | holds |       |
