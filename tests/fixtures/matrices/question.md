# Clarifier Question Selection

How `Clarifier` selects, prefixes, or suppresses ambiguity questions across door faults, computed-target suppression, optional-default doubts, glossary questions, and schema descriptions.

## Reading

- A row fires when `fault`, `suppressed`, `defaulted`, `hasQuestion`, and `hasDescription` match the field admission and wording sources.
- `emitted` is `asked` when an ambiguity emits for the field and `suppressed` when a missing computed target with a faulted input is omitted.
- `source` names the frame or wording source (`omitted`, `default`, `glossary`, `description`, or `entity`), and `prefixed` is `prefixed` when `ambiguity.fault` prepends `narrator.explain(fault)`, or `plain` otherwise.

## Axes

| column         | part      | from                                                                      |
| -------------- | --------- | ------------------------------------------------------------------------- |
| fault          | condition | door admission fault on the field: `clear`, `missing`, or `other`         |
| suppressed     | condition | whether a missing computed target has an input carrying a door fault      |
| defaulted      | condition | whether a cleared doubt targets an optional default value                 |
| hasQuestion    | condition | whether `glossary.questions` supplies a custom question for the path      |
| hasDescription | condition | whether the shape field supplies a `description`                          |
| emitted        | outcome   | `asked` when an ambiguity emits or `suppressed` when omitted              |
| source         | outcome   | wording source: `omitted`, `default`, `glossary`, `description`, `entity` |
| prefixed       | outcome   | `prefixed` when `narrator.explain` prefixes the question, else `plain`    |

## Rows

| id          | fault   | suppressed | defaulted | hasQuestion | hasDescription | emitted    | source      | prefixed | why                                                                                          | state | today |
| ----------- | ------- | ---------- | --------- | ----------- | -------------- | ---------- | ----------- | -------- | -------------------------------------------------------------------------------------------- | ----- | ----- |
| question-1  | missing | true       |           |             |                | suppressed | omitted     | plain    | A missing computed target whose input already carries a fault is suppressed.                 | holds |       |
| question-2  | missing | false      |           | true        |                | asked      | glossary    | plain    | An unsuppressed missing fault with a glossary question uses the glossary question directly.  | holds |       |
| question-3  | missing | false      |           | false       | true           | asked      | description | plain    | An unsuppressed missing fault without a glossary question falls back to shape description.   | holds |       |
| question-4  | missing | false      |           | false       | false          | asked      | entity      | plain    | An unsuppressed missing fault without custom text uses the ambiguity.entity frame.           | holds |       |
| question-5  | other   |            |           | true        |                | asked      | glossary    | prefixed | A non-missing fault prefixes its explanation before the glossary question.                   | holds |       |
| question-6  | other   |            |           | false       | true           | asked      | description | prefixed | A non-missing fault without a glossary question prefixes its explanation before description. | holds |       |
| question-7  | other   |            |           | false       | false          | asked      | entity      | prefixed | A non-missing fault without custom text prefixes its explanation before ambiguity.entity.    | holds |       |
| question-8  | clear   |            | true      |             |                | asked      | default     | plain    | A cleared optional-default doubt renders through ambiguity.default with its candidates.      | holds |       |
| question-9  | clear   |            | false     | true        |                | asked      | glossary    | plain    | A cleared non-default doubt with a glossary question uses the glossary question.             | holds |       |
| question-10 | clear   |            | false     | false       | true           | asked      | description | plain    | A cleared non-default doubt without a glossary question falls back to shape description.     | holds |       |
| question-11 | clear   |            | false     | false       | false          | asked      | entity      | plain    | A cleared non-default doubt without custom text uses the ambiguity.entity frame.             | holds |       |
