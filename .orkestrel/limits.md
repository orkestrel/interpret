# What `interpret` reads wrong or lets through

Carried here on 2026-11-06 from `@orkestrel/learn`, which the user retired unpublished, so these readings outlive that package's folder. Its history stays in that repository. Every figure is from `learn`'s reads on the build named, and each row keeps its example message, so a later run can test it.

## Closed in Wave 3C (`0.0.36`) alongside remaining open limits

**Law G — closed for declared `EntityMeasure` rules in Wave 3C (`0.0.36`).** 0.0.22 held `years` 5 on "for 5 years and 3 months" and `hours` 40 on "for 40 hours and 20 minutes", while "years 3 and 6 months" asked. Wave 3C resolves explicit compound physical and `'count'` measures on declared `EntityMeasure` rules and refuses unrepresented sub-groups with `'part'` and unit mismatches with `'dimension'`. On the sealed Taskmaster-2 157,516-turn differential: unmeasured rules produce `0` diffs across all seven sets, `booking` removes all `3` part-of-party rows, `hotel` removes `78` part-of-party rows with `0` standalone `'Two adults.'` or bed/room/drink false removals, `minutes` sums `'3 hour and 6 minutes'` (`186`), `'1 hour 46 minutes'` (`106`), and `'16 hours and 5 minutes'` (`965`) with `0` false removals, `hours` refuses `'7 hours and 7 minutes'` and `'16 hours and 5 minutes'` with `'precision'` instead of holding `7` or `16`, and `days` keeps `720` bindings with `0` false removals. For historical context from the earlier 2026-11-06 read:

The user gave the word on 2026-11-06, and `5176ceb` committed the read's bar before the law was written. The law refuses with an added reason, `joined-number`, and a sole array field stays outside it. It counts a second number equal to the first, so the replay's figures in the table don't describe it. **The read:** a differential of `compileEntities` in the compiler itself, published 0.0.22 against the candidate's build, on Taskmaster-2's 157,516 user turns, under seven field sets, run twice with identical output. All four conditions had to hold, and a failure on cost or worth meant it doesn't land.

| Condition | Result |
| --- | --- |
| It adds and changes no binding | Held: 0 |
| A turn with no joiner reads byte-identically | Held: 0 differ, and 0 differ on any turn where the law didn't fire |
| On each set with at least 200 bindings, it removes at most 0.5 percent | **Failed:** booking 10 of 1,107, 0.903 percent; hotel 85 of 1,468, 5.790 percent. Tickets 0 of 365 and days 1 of 707 held |
| Of the removed rows both blind readers mark, at least half are part of an amount | Held: 66 of 73 distinct rows, 90.4 percent. The Orchestrator and a clean `scout` split on none, and the scout marked the other row `unclear` |

**It didn't fail the way the bar expected.** The cap counted every removal as a cost, and the prediction was under 0.2 percent. Most of what it removed was a wrong value. These figures come after the read, and they move nothing in its ruling:

| Set | Bindings | Removed | Part of an amount | Fine, asking loses it | Unclear |
| --- | --- | --- | --- | --- | --- |
| booking | 1,107 | 10 | 3 | 6, 0.542 percent of bindings | 1 |
| hotel | 1,468 | 85 | 78 | 6, 0.409 percent | 1 |
| hours | 26 | 2 | 2 | 0 | 0 |
| days | 707 | 1 | 0 | 1, 0.141 percent | 0 |
| tickets, years, minutes | 466 | 0 | 0 | 0 | 0 |

So **a cap on `fine` removals alone wouldn't have passed it either,** because booking stands at 0.542 percent, and this read can't judge a bar written after it. The `part` rows are nearly all "two adults and two children" and its like, holding `people` 2, on hotel, where this read declared `adults` as an alias. Many repeat one party, children aged 10 and 13, which looks like a shared task instruction, so 5.3 percent is that task's rate and not a general one. The `fine` rows are mostly a person count followed by beds, such as "Two people and one bed".

**Real compound durations do fire.** There are two, both on `hours`, and both readers mark them `part`: "American for 7 hours and 7 minutes" and "it is for 16 hours and 5 minutes". `days` lost one `fine` row, "2 days and 2 nights", and `years` and `minutes` lost none. The gain no longer rests only on handwritten sentences, though `hours` has only 26 bindings here.

**What limits this:** the Orchestrator marked knowing the cap had already failed, while the `scout` didn't know. The `scout` is a smaller model, and both worked from the same handwritten examples. The corpus's writers were following tasks, and it was read once before, for `nights`.

**Where the candidate is:** `tmp/lawg/law-g.patch`, git-ignored, which applies on `5176ceb`. It holds `findJoinedWord`, `NUMBER_LINKS`, the reason, the guide, and the tests. All 26 mutations were caught, and on its last version the four core test files that cover it pass. The type check and the whole source suite passed one small edit earlier, and it has had no independent review and no full gate run. **What I'd do, on the user's word:** seal a second read on a corpus that hasn't seen this law, capping `fine` removals rather than all removals, and land it only if that passes. A false refusal costs one question and a missed one holds a wrong value, so the cap must count only false refusals, but the number belongs in a seal written before that read.

**Which number belongs to which field when they share a unit.** A word binds one number that isn't its own: "Need one hour on the lab microscope. Training on this microscope is 42.5 hours." holds `hours` 42.5, and "3.5 hours of training" holds `hours` 3.5. It's the single-number gap: `hours` is one field's name and another field's unit, and the word occurs once. A declared unit alone can't separate them, because booking, training, and supervision are all hours, so it also needs declared ownership. Deferred row D24 is where this was headed.

**The rate of part-of-a-group misreadings** depends on how people write: 25.4 per 1,000 bound rows on Taskmaster-1, 12.5 on RESTAURANTS-8K, and 0 on MultiWOZ booking, marked blind by two readers.

## Deferred rows, as `learn`'s plan held them

| Id | Row | Trigger | Where |
| --- | --- | --- | --- |
| D18 | **Retired in `0.0.33`.** `interpret`'s bare question text read "What is your years?" because it built directly from the field name. Replaced by `'What is the value for {{label}}?'` (resolved through `glossary.labels`), `glossary.questions`, `ambiguity.fault`, and `ambiguity.default`. | Closed in `0.0.33` |
| D19 | Partial progress in `0.0.33`. `Recipe.keywords` + `resolveIntent` can resolve missing `domain` on an unambiguous match, while full recipe schema still carries `definition` when executing generation. | a second consumer composes `interpret` without this package, or the design session rules on bar 1's line count |
| D22 | **Closed in `0.0.36` (Wave 3C) for measured rules.** `116 panels, and each panel is 440 watts` claims `panels: 116` (refusing `440` with `'dimension'`), and `17 panels, though we first planned 31 panels`, `17 panels, originally 31 panels`, and `17 panels instead of 31 panels` hold `panels: 17` while refusing `31` with `'correction'` (`not 31 panels, 17 panels` refuses `31` with `'negation'`). | Closed in `0.0.36` |
| D24 | **Closed in `0.0.36` (Wave 3C).** Declared `EntityMeasure` (`dimension` + `unit`) binds compatible units (`3.5 hours of training` -> `training: 3.5`), refuses currency/unit mismatches with `'dimension'` (`440 watts`, `amount 3%`, `amount 3 percent`, `amount $5%`), and pairs compound joins with rational conversion (`5 hours and 30 minutes` -> `5.5`). | Closed in `0.0.36` |
| D25 | **Closed in `0.0.36` (Wave 3C) for measured and bound fields.** `amount 50000, and up` keeps `50000` on an unmeasured scalar field (pinned invariant), refuses `50000` with `'after'` and `"and up"` on a measured scalar field, and extracts `{ relation: 'from', minimum: 50000 }` on a `quantityBoundShape` field. | Closed in `0.0.36` |
| D33 | **Standing wording provenance hold (`0.0.33`–`0.0.36`).** Strings added or modified in `0.0.33`–`0.0.36` (`plain`, `concise`, and `clause` frames, `fact.required`, `fact.margin`, `agreements`, `counts`, `result.partial`, `ambiguity.*`, `prompt.*`, `refusals.{dimension, part}`, and `renderProse` connectives) are authored under delegated design authority; `@orkestrel/train` stays pinned to `'standard'` outline output (`C0`) and must not fit on held strings until the user records dated approval in `.orkestrel/interpret/plan.md`. (`PROVENANCE_CATEGORIES` separately lists the six entity provenance kinds.) | Dated user approval recorded in `.orkestrel/interpret/plan.md` |

## Part of a group

## A number that's only part of a group

**The answer, 2026-11-06: mostly no law. One narrow law is true of any message, and it catches 5 of the 23 rows at almost no cost. The other 18 turn on what a word means, or need a declaration, so they stay known limits.** Nothing lands from this file. It's on paper, on spent rows, and it's development evidence. It isn't H3: law G removes 0 of the 37 wrong bindings M3 holds on its main rows, so H3's shared-unit question stays as `plan.md` § Sequence writes it.

### The class, measured

Every row the floor binds on `people` under the booking recipe, on both splits, read with no arm in view. Two readers marked every row. A third, larger reader marked the 15 rows they differed on, among 114 agreed rows as controls, and agreed with the 60 fine controls and 51 of the 54 marked ones.

| Corpus | Rows bound | Part of a party | Per 1,000, 95 percent |
| --- | --- | --- | --- |
| Taskmaster-1, the floor | 473 | 12 | 25.4, 13.2 to 43.9 |
| Taskmaster-1, what only a repair for a sentence-end period binds | 217 | 1 | 4.6, 0.1 to 25.4 |
| RESTAURANTS-8K | 642 | 8 | 12.5, 5.4 to 24.4 |
| MultiWOZ 2.4 booking | 566 | 0 | 0, 0 to 6.5 |

- The rate depends on how people write. MultiWOZ's writers followed goal cards and wrote "a table for 8 people at 14:15", with nothing continuing past the field word.
- 4 of RESTAURANTS' 8 are one template with the name swapped.
- About 10 further rows are honestly ambiguous, in two forms: a child or high chair that may be in the count ("4 people, plus one high chair", "Three people, one child"), and whether the speaker is in the count ("I'll be bringing two people"). The third reader called them fine, and marked each as a call another careful reader could make differently. With them, Taskmaster-1's floor reads at most 15 of 473.
- The score reads 0 on these rows, because a turn with no annotated party isn't counted wrong and the annotation holds the same number on the ones it marks.
- On Taskmaster-1's booking recipe none flips a decision, one true party unknown. On RESTAURANTS "one for 5 people and one for 7" approves on 5 where 12 is the party, so one does.

### What the floor reads today

Law 2 reads a number's neighbours and accepts a number whose next word is its anchor. Nothing reads past the anchor. So "4 people and one kid" binds 4, because the 4 is followed by `people`, and "and one kid" is never read.

### The candidates, replayed

Each is a pure function of the message, the held number, and the declared field words, using the numbers the reader already scans and the times and dates it already marks. Part caught is of the 23 rows either of the two readers marked. Fine rows are the 1,865 neither marked. Hotel is cost only, on 4,004 bindings with both fields declared.

| Law | What it refuses | Part caught | Fine rows asking | Hotel refused |
| --- | --- | --- | --- | --- |
| A | any other plain number in the sentence | 11 | 129, 6.92 percent | 2,857, 71.35 percent |
| B | another number in the sentence with a word after it | 10 | 92, 4.93 percent | 298, 7.44 percent |
| D | C, or a counted number before the bound one in the sentence | 9 | 46, 2.47 percent | 257, 6.42 percent |
| F | C or E | 10 | 8, 0.43 percent | 8, 0.20 percent |
| C | a counted number joined straight after the field word, comma and dash included | 7 | 4, 0.21 percent | 7, 0.17 percent |
| E | the field word, then `and` or `plus`, then an article and a word | 3 | 4, 0.21 percent | 1, 0.02 percent |
| **G** | **C with explicit joiners only** | **5** | **2, 0.11 percent** | **4, 0.10 percent** |

On M3's 1,800 main rows, C refuses 11 of 1,178 right bindings, all list forms such as "138 pages, 18.35 US dollars for each page", and 0 of 37 wrong ones. G refuses 0 of each.

**E isn't a law.** "and a kid" and "and a booth" have the same grammar, and it can't tell them apart without a word list: it refuses "for four people and a outdoor seat" as readily as "4 people and a kid". **A, B, and D cost too much,** because a second number in a sentence is usually a date or a duration.

### The proposal, if the user wants one

**Law G: a number doesn't bind when its anchor is followed, in the same sentence, by an explicit joiner and another readable number with a word after it.** The joiners are `and`, `plus`, `with`, `+`, `&`, and `, and`. The other number isn't one the reader marks as a time or date, and the word after it isn't a declared anchor or one of Law 2's links. A refusal asks, and it substitutes no value.

- **Why it's true of any message:** a count joined to another count may be part of a larger total, whatever the unit. It reads no field's name or unit.
- **It catches, with all three readers agreeing:** "4 people and one kid", "3 people plus 2 children", "For 4 people plus one child", "Two portions for two people and one for the rest", and "one for 5 people and one for 7".
- **It also reaches compound quantities.** On handwritten sentences the floor today holds `years` 5 on "for 5 years and 3 months" and `hours` 40 on "for 40 hours and 20 minutes". G refuses both. It keeps both on "5 years and 300 pages", where both fields are declared.
- **What it costs:** "5 people and 2 high chairs" and "7 people with 2 high chairs" ask, which is arguably right. On hotel, "two nights and 1 person" asks because `person` isn't declared there, and "two people and one room" asks where nothing was wrong. "40 hours and 2 supervisors" asks.
- **The vocabulary:** no domain word. `and` and `with` are already Law 2's links. `plus`, `+`, and `&` are added, a closed list of grammar of the same kind. 2 of its 5 rows need `plus`.

### What's not established

- G was chosen on these rows, and the comma came out after reading M3's 11, so **M3 isn't independent evidence for it, and no read in this section is.** The sealed read in § Open is independent, measures the compiler law, and has no same-value exception, so its figures don't compare with this section's.
- This section's table is a replay of a wrapper, not `interpret`'s compiler. Its anchors and sentence bounds approximate the floor's.
- In that replay only `people` on booking has marks, and hotel and M3 read cost, not benefit. § Open's read marks every removed row, and it finds two real compound durations where this section had only handwritten ones.
- Most rows here are a corpus's own writing, and all three corpora had people following a task.

### What stays a known limit

| Form | Rows | Why no law reaches it |
| --- | --- | --- |
| a person added by a word: "and a kid", "plus the baby" | 3 | same grammar as "and a booth" |
| an add-on: "add two guests" | 4, one template | the verb carries it |
| the speaker beside the count: "with me", "joining us", "myself and three people" | 4 | the words carry it, and "I'm bringing 2 people" is honestly ambiguous |
| a per-table count: "each sit 10 people", "with three people each" | 2 | the word `each` carries it, and a law on the earlier count costs 2.47 percent |
| a stated total: "three people with me, so four total" | 2 | a person can adopt this one: with `total` and `table of` declared, both ask by `anchor-conflict` on handwritten versions |
| a comma and an unstated child: "Three people, one child" | 2 | the readers differ, and the comma costs list forms |
| a subset: "just two people are lactose intolerant" | 1 | the predicate carries it |

### What I'd do

1. Keep part of a group on `known-limits.md`, with the measured rates in place of one corpus's figure.
2. Hold G as a candidate, and don't land it. It's cheap and honest, but it reaches 5 of 23, and it hasn't had a sealed read. If the user wants it, read it sealed on a corpus that didn't prompt it, then land it in `interpret` on its own. It doesn't wait for H3, and H3 doesn't wait for it.
3. Report wrong-binding rates read by hand beside wrong accepted, because the score can't detect this class.


## Known limits

## Known limits of the reader

What `interpret` reads wrong or lets through, kept here rather than fixed, under the freeze in `plan.md` § Sequence (O33). Each row holds its example message, so a run can test it. M3 reads which of these cost decisions, and those come back with their numbers.

A row leaves this list when a fix lands after M3 shows it costs decisions, or when a later reader closes it. Another reading rule enters `interpret` before M3 only if it is a wrong decision reproduced through the whole model and it holds for a class of messages. The two laws in `plan.md` § Sequence closed most of this list's rows in `interpret` `cb0bb5c`, each read through the whole model: `116 panels, and each panel is 440 watts`, `50000 a month`, `5 of 3000000`, `3 a million`, `3 at most`, `3 to start`, `3 of them`, `3 is wrong`, `3 (months)`, `3 - months`, `3 (million)`, `50000/month`, `3 / 12`, `3+`, `3 €`, and `3€`. Wave 3A (`0.0.34`) closed four further classes: post-anchor `'ish'` symmetry (`amount 50000ish`), AGM multi-turn conflict contraction (turn 3 carry-over after a turn 2 conflict), plain key-value delimiter splitting (`amount:50000`, `amount=50000` without currency prefix), and exact base-10 decimal scaling (`$2.05 million`).

### A wrong value that holds

| Example message | What it does | Why it stays | Source |
| --- | --- | --- | --- |
| `17 panels … though we first planned 31 panels` | holds 31 | a later anchor, stopped by the design session as depth tuned against sum recipes | `plan.md` D22 |
| `amount 50000, and up` | claims 50000 | the comma stays admitted unless a number follows it, and this is pinned by one named test | `plan.md` D25 |
| `years 3, months` | claims 3 | the same comma | M1's re-audit |
| `amount 3%`, `amount 3 percent`, `amount $5%` | claims 3 or 5 | percent is a declared form, and a claim doesn't check its unit | M1's re-audit; the reader's falsify round |
| `years 3. months` | claims 3 | a sentence end is a boundary, the sibling of `years 3, months` | the reader's falsify round |
| `3 years ago`, `3 years old` | claims 3 | a word after the anchor is outside what the law reads | the reader's falsify round |
| `can I book a table for 2ish` | with `table for` declared, refuses `2ish` (`before`/`after` hedge ambiguity) when checked post-anchor or standalone, while pre-anchor alias limits depend on phrase shape | held-out hand reading; Wave 3A closed bare post-anchor `amount 50000ish` | H2's held-out hand reading |
| `perfect! book one table for monday at noon please`, `Book 1 table for me` | with `table for` declared, holds 1 | a number before the phrase: the alias reads a number on either side, and the one before it counts the tables. The first is the 1 real wrong binding `table for` added on Taskmaster-1's development rows | Taskmaster-1's development hand reading |
| `amount 007` | claims 7 | the digits are a declared form | the reader's falsify round |
| `EUR 50000 amount`, `GBP 90000 amount` | claims the digits | a word before a number passes, so `for 3 years` still reads, and `amount EUR 50000` asks | the reader's falsify round |
| `two thousand three thousand`, `five hundred hundred` | reads 5000 and 50000 | the word-number grammar, and it's uncommon | the reader's falsify round |
| `Reserve the lab microscope for 97 total hours. A supervisor will be present for 16 hours` | holds `hours` 16 | the modifier breaks the link to 97, so the word binds one number, which is the single-number gap in `plan.md` D24 | the review of `interpret`'s repair |
| `hours 30. hours 50. days 2` | computes `hours`, with 30 and 50 unclaimed and no question | a field both mapped and computed is computed | the review of `interpret`'s repair |
| `pre-lab hours 97. hours 16` | holds `hours` 16 | a phrase that fails the token gate still owns the word, so `hours` binds one number | the review of `interpret`'s repair |
| `Can I add two guests to my booked table`, `three of the four guests are veggie`, `4 people and a kid`, `we need 4 tables that each seat 10 people` | holds `people` 2, 3, 4, or 10 | the number counts an add-on or part of the group, and the anchor can't tell. H1 reads this and the next row on 5 of 4,250 rows of `RESTAURANTS-8K` development, under the bar. On every row the floor binds on `people`, read blind by two readers with a third on their differences, it's 12 of 473 on Taskmaster-1, 8 of 642 on RESTAURANTS-8K, and 0 of 566 on MultiWOZ, so it depends on how people write. The annotation holds the same number on the ones it marks, so the score reads 0 | H1's hand reading; `designs/partofgroup.md` |
| `Can I book a table for 12? I don't mind having two tables of 6. Or one for 5 people and one for 7.` | decides approved on 5, where 12 is the party | a number and a smaller alternative: the field word binds the alternative. It's 1 of 4,212 truth-known rows on a held-out read, and the only real wrong decision reader-free made there. Declaring `table for` happens to fix it, because 12 and 5 then conflict and ask, which isn't the same as a law fixing it | H2's held-out hand reading |
| `for 5 people and I need to cancel it` | decides on 5 | the request isn't a booking. By the design session's ruling there's no refusal word: a developer declares the other request as its own recipe, which makes the message name two recipes and ask. The score counts these rows right when a person wouldn't, 49 on blind aliases, because the annotation gives the party size | H1's hand reading; `plan.md` O49 |
| `amount 50000 a year` where `years` has the alias `year` | claims 50000 | `a` followed by an anchor is admitted, as the law is written | the reader's falsify round |
| `my 401k`, `403k` with no anchor declaring them | reads 401,000 and 403,000, where they read foreign before | `k` is a declared suffix and the plan shape went with the lists, because no list-free rule tells them apart. A declared anchor keeps its own digits | the two laws |

### A right answer that asks

| Example message | What it does | Why it stays | Source |
| --- | --- | --- | --- |
| `profit and loss 5. loss 6`, with mappings `profit and loss` and `loss` | asks | `and` is a clause break, so a phrase holding one owns nothing | the review of `interpret`'s repair |
| `term 30 interest rate, rate 6`, with `term`, and `rate` with alias `interest rate` | asks | the displaced span links term's 30, the same family as `age 25 hours 40. hours 40` | the review of `interpret`'s repair |
| `man-hours 97. 38 hours` | asks | the anchor pattern admits a hyphen, so `hours` occurs with two numbers. It is safe, and it is listed so nobody reads it as a bug | the review of `interpret`'s repair |
| `We have export clearance`, `We have no export clearance` | asks, on both routes, with a boolean field or a 0/1 number | a yes/no fact in words has no number for the exact checks to find, and a yes/no reader isn't in M3. If this row is what costs bar 2, it goes to the user as an option with the numbers | the design session, on M3's grid |
| `amount 50000 income 120000` | asks for both | `income` sits equally close to each number, so the tie rule refuses both | the design session, on the two laws |
| `The rent is $3,875 a month for 6 months` | asks for the rent | `a` is a link only before an anchor, and `month` is not this recipe's `months` | the two laws, a right case lost |
| `Pickup is on the 8th.` | asks an optional field | `8th` is undeclared where it was a foreign ordinal, so it raises a doubt | the two laws, a right case lost |
| `31 parcels that add up to 1,902 kilograms` | asks for the weight | the reader marks `up to` hedged, and a hedged number before its anchor asks, in a case already asking | the seam's last turn |
| `amount 50000, income 120000, 3 years in business.` | asks for the income | a comma followed by a number asks, which is very common in a list | the reader's falsify round |
| `amount 50000 and income 120000 and 3 years` | asks for the income | a link followed by a number asks | the reader's falsify round |
| `amount:€50000`, `5:30` | refuses currency-prefixed delimiter and colon time | delimiter splitting admits only plain non-currency numbers so times and currency symbols stay rejected | Wave 3A scaling matrix (`M15`) |
| `years 3 thanks`, `3 please`, `3 :)` | asks for years | the neighbor law | the reader's falsify round |
| `loan (amount 50000, income 120000, years 3)` | asks for years | `3)` is undeclared | the reader's falsify round |
| `amount 50000 - income 120000 - years 3`, also with `—`, `/`, `|`, `&`, `+` | asks for amount and income | lone punctuation asks | the reader's falsify round |
| `amount **50000**`, `` amount `50000` `` | asks | markup attached to digits is undeclared | the reader's falsify round |
| `amount $50,000 (USD)` | asks | the neighbor law | the reader's falsify round |
| `years 3, Q3 start` | asks for years | `Q3` holds a digit, so a number follows the comma | the reader's falsify round |
| `borrow $590,000 at 3.25%` | asks for the amount | `at` is a link only before an anchor | the two laws, in a case already asking |
| `income is $134,000 and the upfront fee` | asks for the income | `upfront` starts no anchor | the narrowed links, in a case already asking |
| `the 6-battery setup over the 1-battery option`, `$8-per-thousand-showings`, `73 solar panels—wait, 71—rated 300 watts` | refuses the whole token, so a reader's proposal from it fails `appears` and asks | the token law working, because nothing declares these forms | M2's checks |

### A reader's value M3 read wrong

Each holds for no class on M3's reading, under the ruling in `plan.md` O38.

| Example message | What it does | Why it stays | Source |
| --- | --- | --- | --- |
| `A single paper traces its origin … I saved the draft 3 times` | the reader holds `records` 3, and it decides with no question | one row, and the number is stated | `plan.md` O38 |
| `The specimen is a 1 for danger out of 4` | the reader holds `hazard` 4, the scale's top | one row, and the number is stated | `plan.md` O38 |
| `Training finished on this laboratory microscope is 6 hours, and I want 69 hours` | the reader holds `training` 69, the booking's number | one row, beside the `hours` class `plan.md` O38 reopens | `plan.md` O38 |
| `museum: records amount not 1. 3. 4.` with a reply of `amount` 4 | the reader holds `amount` 4 past a doubt that also covers it | a number's refusal records one field, so the law in `plan.md` O39 can't read a doubt two field words share. A crafted form, which M3's main rows don't show causing harm | the law's re-audit |

### Crafted cost, not a limit on a reading

A recipe declaring a link word such as `to` as an anchor reads quadratic at 65 KB, which is the developer's own choice.

A message at the text limit built as `loan: amount ====… 1 1 1…` reads in about 2 s, against about 74 ms for a message of ordinary shape. It is quadratic in one gap test, and bounded by the limit. The design session ruled it advisory, because it isn't a realistic load.

