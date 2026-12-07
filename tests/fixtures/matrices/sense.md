# Narration Sense, Fact Polarity, Partial Ratings, and Refusal Context

How rule senses, boolean fact polarity, partial rating outcomes, neighbor refusals, and refusal-definition context select frames and tables in `Narrator` and `FamilyNarrator`.

## Reading

- A row fires when `surface` and `context` match the authored rule, boolean check, rating outcome, number refusal, or reason refusal.
- `frame` names the resolved lexicon table or frame used to realize the line.

## Axes

| column  | part      | from                                                                                                                                                                                           |
| ------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| surface | condition | `rule`, `verdict`, `fact`, `rating`, `neighborRefusal`, or `reasonRefusal`                                                                                                                     |
| context | condition | `requirement`, `breach`, `breachNonStandard`, `breachStandard`, `positiveUnmet`, `xorOrNegatedMet`, `partial`, `faulted`, `withWord`, `noWord`, `withDef`, or `noDef`                          |
| frame   | outcome   | `lexicon.rules`, `lexicon.breaches`, `lexicon.verdicts`, `fact.required`, `fact.equal`, `result.partial`, `result.refused`, `lexicon.neighbors`, `lexicon.refusals`, `namedParts`, or `rawIds` |

## Rows

| id       | surface         | context           | frame             | why                                                                                         | state | today |
| -------- | --------------- | ----------------- | ----------------- | ------------------------------------------------------------------------------------------- | ----- | ----- |
| sense-1  | rule            | requirement       | lexicon.rules     | Default `requirement` sense reads rule verdict phrasing from `lexicon.rules`.               | holds |       |
| sense-2  | rule            | breach            | lexicon.breaches  | Rule marked `'breach'` in `glossary.senses` reads phrasing from `lexicon.breaches`.         | holds |       |
| sense-3  | fact            | positiveUnmet     | fact.required     | Unmet boolean check under positive polarity renders `fact.required` with expected value.    | holds |       |
| sense-4  | fact            | xorOrNegatedMet   | fact.equal        | False boolean child under met `not`, `xor`, or `implies` antecedent keeps `fact.equal`.     | holds |       |
| sense-5  | rating          | partial           | result.partial    | Failed rating with >= 1 priced line, zero own faults, and zero own refusals uses `partial`. | holds |       |
| sense-6  | rating          | faulted           | result.refused    | Failed rating carrying its own fault, unnested refusal, or zero priced lines stays refused. | holds |       |
| sense-7  | neighborRefusal | withWord          | lexicon.neighbors | `'before'`/`'after'` number refusal carrying `word` fills `lexicon.neighbors[reason]`.      | holds |       |
| sense-8  | neighborRefusal | noWord            | lexicon.refusals  | `'before'`/`'after'` number refusal lacking `word` falls back to `lexicon.refusals`.        | holds |       |
| sense-9  | reasonRefusal   | withDef           | namedParts        | Passing `definition` to `explain` resolves human names from `definition` and `glossary`.    | holds |       |
| sense-10 | reasonRefusal   | noDef             | rawIds            | Omitting `definition` in `explain` renders part IDs directly without failure.               | holds |       |
| sense-11 | verdict         | breachNonStandard | lexicon.breaches  | Non-`'standard'` register realizes a breach-sense goal verdict through `lexicon.breaches`.  | holds |       |
| sense-12 | verdict         | breachStandard    | lexicon.verdicts  | `'standard'` register keeps `lexicon.verdicts` on a breach-sense goal for byte parity.      | holds |       |
