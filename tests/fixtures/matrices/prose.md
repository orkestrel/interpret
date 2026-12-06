# Account Prose Realization

How `renderProse` realizes an `Account` across `detail`, `layout`, and restated vs multi-branch child trees while preserving labels and values without altering `Account.lines`.

## Reading

- A row fires when `detail`, `layout`, and `children` match the `ProseOptions` and account structure.
- `preservesFacts` is `preserved` when every rendered non-blank line's label and value appears in the output without duplicated restated headings.
- `separator` is `space` when multi-verdict blocks join with a single space, `paragraph` when multi-verdict blocks join with a blank line, and `single` for single-verdict text without block joins.
- `includesNonDecisive` is `included` when non-decisive child lines appear in the realized prose and `omitted` otherwise.

## Axes

| column              | part      | from                                                                                         |
| ------------------- | --------- | -------------------------------------------------------------------------------------------- |
| detail              | condition | rendered account detail level: `line`, `reasons`, or `full`                                  |
| layout              | condition | prose layout option: `sentence` or `paragraph`                                               |
| children            | condition | child structure under the verdict: `folded`, `unfolded`, `ended`, `multiLower`, or `section` |
| preservesFacts      | outcome   | `preserved` when every expected label and value holds without duplicating restated headings  |
| separator           | outcome   | block separator across verdicts: `space`, `paragraph`, or `single`                           |
| includesNonDecisive | outcome   | `included` when non-decisive lines are included in the prose, else `omitted`                 |

## Rows

| id       | detail  | layout    | children   | preservesFacts | separator | includesNonDecisive | why                                                                                          | state | today |
| -------- | ------- | --------- | ---------- | -------------- | --------- | ------------------- | -------------------------------------------------------------------------------------------- | ----- | ----- |
| prose-1  | line    | sentence  | folded     | preserved      | space     | omitted             | Line detail with sentence layout folds single restated children and joins blocks with space. | holds |       |
| prose-2  | line    | paragraph | folded     | preserved      | paragraph | omitted             | Line detail with paragraph layout separates verdict blocks by a blank line.                  | holds |       |
| prose-3  | line    | sentence  | unfolded   | preserved      | space     | omitted             | Line detail summarizes decisive children onto the verdict sentence separated by space.       | holds |       |
| prose-4  | line    | paragraph | unfolded   | preserved      | paragraph | omitted             | Line detail summarizes decisive children with blank-line separation across verdicts.         | holds |       |
| prose-5  | reasons | sentence  | folded     | preserved      | space     | omitted             | Reasons detail collapses restated children without repeating the verdict sentence.           | holds |       |
| prose-6  | reasons | paragraph | folded     | preserved      | paragraph | omitted             | Reasons detail collapses restated children while separating verdict blocks cleanly.          | holds |       |
| prose-7  | reasons | sentence  | unfolded   | preserved      | space     | omitted             | Reasons detail omits non-decisive leaves and connects decisive sentences in one paragraph.   | holds |       |
| prose-8  | reasons | paragraph | unfolded   | preserved      | paragraph | omitted             | Reasons detail separates verdict paragraphs while omitting non-decisive leaves.              | holds |       |
| prose-9  | full    | sentence  | folded     | preserved      | space     | omitted             | Full detail collapses restated leaf-only children and keeps multi-verdict prose single-flow. | holds |       |
| prose-10 | full    | paragraph | folded     | preserved      | paragraph | omitted             | Full detail collapses restated leaf-only children into distinct verdict paragraphs.          | holds |       |
| prose-11 | full    | sentence  | unfolded   | preserved      | space     | included            | Full detail includes non-decisive leaves within the sentence-layout stream.                  | holds |       |
| prose-12 | full    | paragraph | unfolded   | preserved      | paragraph | included            | Full detail includes non-decisive leaves within distinct verdict paragraphs.                 | holds |       |
| prose-13 | line    | sentence  | ended      | preserved      | space     | omitted             | A punctuated head sentence stands intact and opens lowercase reasons with `lead` cleanly.    | holds |       |
| prose-14 | reasons | paragraph | ended      | preserved      | paragraph | omitted             | Nested punctuated reasons keep caller punctuation untouched and open lowercase subreasons.   | holds |       |
| prose-15 | reasons | paragraph | multiLower | preserved      | paragraph | omitted             | Multi-child lowercase reasons open child 0 with `lead` and later children with `also`.       | holds |       |
| prose-16 | reasons | paragraph | section    | preserved      | paragraph | omitted             | Root verdicts with non-verdict sibling sections emit `verdict.text` without duplication.     | holds |       |
