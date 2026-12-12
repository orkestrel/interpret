Each item is a chunk that reaches green before the next. An item keeps its number for life: a closed
item leaves this file and its number is never reused, so a commit message citing an item by number
stays true.

- **1.** After the shared standing-proof observation mechanism lands in `@orkestrel/test`, adopt it for `buildInterpretContractCases` in `tests/setup.ts` and `tests/src/core/contracts.test.ts`. Admit projections without a guard for numbers, and preserve reading and refusal semantics locally.
- **2.** Rename the private methods of `src/core/FamilyNarrator.ts` whose names are noun phrases (`#ratingGuide`, `#programLines`, `#ratingGaps`, and their siblings) to verb-led names in the file's `#write*` and `#collect*` families; prove the rename with a comment-stripped token comparison that differs only in the renamed identifiers.
- **3.** When a consumer verifies or reads back a worded workflow run, or a second consumer needs the workflow account as data, add workflow pairs to the `verify` method and the `collectActiveCues` function.
- **4.** Move the thirteen older `clone*` helpers of `src/core/helpers.ts` to `src/core/cloners.ts` (`architecture.md` line 24 places owned snapshots there).
