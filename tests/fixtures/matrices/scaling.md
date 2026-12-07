# Exact Scaling, Cardinal DFA, and Delimiter Token Admission

How `NumberReader` and `EntityCompiler` read exact scaled decimals (`computeScaledDecimal`), enforce descending cardinal scales and single `hundred`, strip balanced wrappers and label delimiters, and keep hyphen modifiers and post-anchor hedges refused.

## Reading

- A row fires when `construct` matches the input token or phrase form.
- `outcome` is `bound` when `compileEntities` assigns the field, `unreadable` when `NumberReader` flags the number, or `refused` when scanned cleanly but refused binding.
- `unreadableCause` is `clear` for readable numbers or names the `NumberUnreadable` cause (`precision`, `overflow`, `joined`, or `undeclared`).

## Axes

| column          | part      | from                                                                                                                                                                                                                                                |
| --------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| construct       | condition | `decimalScale`, `precisionOverflow`, `integerOverflow`, `cardinalValid`, `cardinalRepeatHundred`, `cardinalAscendingScale`, `keyColon`, `parenthesized`, `markdownBold`, `unbalancedParen`, `currencyColon`, `hyphenModifier`, or `postAnchorHedge` |
| outcome         | outcome   | `bound`, `unreadable`, or `refused`                                                                                                                                                                                                                 |
| unreadableCause | outcome   | `clear`, `precision`, `overflow`, `joined`, or `undeclared`                                                                                                                                                                                         |

## Rows

| id         | construct              | outcome    | unreadableCause | why                                                                                           | state | today |
| ---------- | ---------------------- | ---------- | --------------- | --------------------------------------------------------------------------------------------- | ----- | ----- |
| scaling-1  | decimalScale           | bound      | clear           | Exact base-10 decimal scaling eliminates float drift on currency shorthands like `$2.05M`.    | holds |       |
| scaling-2  | precisionOverflow      | unreadable | precision       | Scaled numbers retaining more than six fractional digits reject with `'precision'`.           | holds |       |
| scaling-3  | cardinalValid          | bound      | clear           | Monotonic descending cardinal scale words compose into exact composite values.                | holds |       |
| scaling-4  | cardinalRepeatHundred  | unreadable | joined          | Repeated `hundred` in one cardinal run rejects as `'joined'`.                                 | holds |       |
| scaling-5  | cardinalAscendingScale | unreadable | joined          | Non-descending cardinal scale sequence rejects as `'joined'`.                                 | holds |       |
| scaling-6  | keyColon               | bound      | clear           | Letter-prefix key delimiter tokens (`amount:50000`) split clean mark tokens and bind.         | holds |       |
| scaling-7  | parenthesized          | bound      | clear           | Balanced outer brackets around numbers (`(amount 50000, years 3)`) isolate and bind cleanly.  | holds |       |
| scaling-8  | markdownBold           | bound      | clear           | Balanced outer emphasis/code marks (`amount **50000**`) strip clean marks and bind cleanly.   | holds |       |
| scaling-9  | hyphenModifier         | unreadable | undeclared      | Hyphen-glued modifiers (`6-battery`) keep `unreadable: 'undeclared'` and refuse.              | holds |       |
| scaling-10 | postAnchorHedge        | refused    | clear           | Post-anchor `-ish` (`amount 50000ish`) reads hedged and refuses assignment with `'after'`.    | holds |       |
| scaling-11 | integerOverflow        | unreadable | overflow        | Scaled fractional numbers exceeding `Number.MAX_SAFE_INTEGER` refuse cleanly as `'overflow'`. | holds |       |
| scaling-12 | unbalancedParen        | unreadable | undeclared      | Unbalanced closing parenthesis (`amount 50000)`) stays `'undeclared'` and refuses binding.    | holds |       |
| scaling-13 | currencyColon          | unreadable | undeclared      | Currency-prefixed colon delimiter (`amount:$50000`) stays `'undeclared'` and refuses.         | holds |       |
