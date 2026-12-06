# Read-Back Cue Compilation, Link Closure, and Short Labels

How `Narrator.verify` classifies polarity, subrule contradictions, forward numeric links, and short field labels using compiled cues and links.

## Reading

- A row fires when `channel`, `source`, and `truth` match the configuration and narration under verification.
- `passed` is `pass` when `verify` accepts the narration and `reject` when it rejects.
- `polarity` is the `ReadbackPolarity` result reported by `verify`.

## Axes

| column   | part      | from                                                                                                                |
| -------- | --------- | ------------------------------------------------------------------------------------------------------------------- |
| channel  | condition | `polarity`, `subrule`, `numericLink`, `shortLabel`, or `control`                                                    |
| source   | condition | `lexiconCues`, `glossaryCues`, `breachRule`, `frameLink`, `participialBridge`, `glossaryShort`, or `collisionLabel` |
| truth    | condition | `clean`, `inverted`, `contradicted`, `swapped`, or `missing`                                                        |
| passed   | outcome   | `pass` or `reject`                                                                                                  |
| polarity | outcome   | `matched`, `inverted`, or `ambiguous`                                                                               |

## Rows

| id          | channel     | source            | truth        | passed | polarity  | why                                                                                   | state | today |
| ----------- | ----------- | ----------------- | ------------ | ------ | --------- | ------------------------------------------------------------------------------------- | ----- | ----- |
| readback-1  | polarity    | lexiconCues       | clean        | pass   | matched   | Active `lexicon.cues` compiled through `collectActiveCues` accept matching polarity.  | holds |       |
| readback-2  | polarity    | lexiconCues       | inverted     | reject | inverted  | Active `lexicon.cues` invert clean polarity when replaced with opposite-bucket cues.  | holds |       |
| readback-3  | polarity    | glossaryCues      | clean        | pass   | matched   | Domain-supplied `glossary.cues` union per `CheckState` and verify custom phrases.     | holds |       |
| readback-4  | polarity    | glossaryCues      | inverted     | reject | inverted  | Domain-supplied opposite `glossary.cues` trigger `inverted` verdict detection.        | holds |       |
| readback-5  | subrule     | breachRule        | contradicted | reject | ambiguous | Breach-sense subrule opposite `lexicon.breaches` state triggers `ambiguous`.          | holds |       |
| readback-6  | numericLink | frameLink         | clean        | pass   | matched   | Literals extracted from `fact.*`/`result.solution`/`source.*` frames verify cleanly.  | holds |       |
| readback-7  | numericLink | frameLink         | swapped      | reject | matched   | Custom frame link literals bind values directly and detect numeric swaps.             | holds |       |
| readback-8  | numericLink | participialBridge | clean        | pass   | matched   | Participial bridges (`stands at`, `measured at`, and peers) link labels to numbers.   | holds |       |
| readback-9  | numericLink | participialBridge | swapped      | reject | matched   | Participial bridges detect swapped numbers on clean-looking paraphrases.              | holds |       |
| readback-10 | shortLabel  | glossaryShort     | clean        | pass   | matched   | `#collectLostLabels` accepts `glossary.shorts[key]` alongside `glossary.labels[key]`. | holds |       |
| readback-11 | control     | collisionLabel    | clean        | pass   | matched   | Field labels containing cue-like words (`Batch cleared`) cause zero false rejections. | holds |       |
