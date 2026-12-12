# @orkestrel/interpret

> A synchronous, deterministic bidirectional bridge between natural language and the
> `@orkestrel/reason` engine: a forward pipeline that normalizes raw text, classifies its
> intent, matches an added `Recipe`, clarifies the fields extraction left open, and
> generates a `Subject` and `Definition` pair ready for `Reason.reason`, plus a reverse
> direction that writes a `Definition`, a qualification, a rating, a program, or a workflow, and the
> result of each, as a worded `Account`, and a `Subject` as one line, through a `Narrator`
> over its own general words and your domain's `Glossary`.

Install the package, add the recipes your domain answers, and call `interpret()` on each turn of raw
text. Built-in defaults cover common contractions (`DEFAULT_CONTRACTIONS`), action verbs
(`DEFAULT_ACTIONS`), prompt verbs (`DEFAULT_VERBS`), and unambiguous recipe `keywords`, while
callers can disable or extend any map per stage. Environment-agnostic — no I/O, and no browser or
server assumptions. Malformed option bags and invalid option values throw `InterpretError('OPTIONS', ...)`.
Part of the `@orkestrel` line.

When assignment refuses a number, `result.refusals` carries bounded evidence of its
text, position in `result.normalized`, and the decision that refused it. Compositions
of the public stages obtain the same evidence through `compileEntities`. The record
holds at most 32 items and counts the rest in `omitted`; it does not change the decision
or digest. See the guide's [refusal evidence](guides/interpret.md#refusal-evidence).

A digit-holding token must match a declared numeric form whole. For example,
`amount 3_000_000` asks with `unreadable: 'undeclared'` and holds no partial amount.
After a number, only a text or sentence end, an anchor, or a link with its required
continuation admits assignment. An alias must match its whole token sequence.
Before a number claimed backward, lone punctuation, another number, or the reader's
hedge flag asks; a previous number's sentence punctuation forms a boundary.
Colon anchors claim only forward. Other neighbors ask, in any script. The guide
states the declared forms and the retained comma exception.

## Install

```sh
npm install @orkestrel/interpret
```

## Requirements

- Node.js >= 22.18.0
- ESM and CommonJS builds, published through the `exports` map
- Runtime dependencies: [`@orkestrel/reason`](https://github.com/orkestrel/reason),
  [`@orkestrel/contract`](https://github.com/orkestrel/contract),
  [`@orkestrel/emitter`](https://github.com/orkestrel/emitter),
  [`@orkestrel/template`](https://github.com/orkestrel/template)

## Usage

```ts
import { numberShape, objectShape } from '@orkestrel/contract'
import { createExtractor, createInterpret } from '@orkestrel/interpret'
import {
	createFactorGroup,
	createFieldFactor,
	createQuantitativeDefinition,
} from '@orkestrel/reason'

const interpret = createInterpret({
	extractor: createExtractor({
		actions: { calculate: 'calculate' },
		domains: { arithmetic: ['arithmetic'] },
	}),
	recipes: [
		{
			id: 't1',
			name: 'Arithmetic',
			domain: 'arithmetic',
			intents: ['calculate'],
			mappings: [{ entity: 'value', aliases: [], field: 'value' }],
			shape: objectShape({ value: numberShape() }),
			computations: [],
			definition: createQuantitativeDefinition('t1', 'Arithmetic', [
				createFactorGroup('total', 'sum', [createFieldFactor('value', 'value')]),
			]),
		},
	],
})

const result = interpret.interpret('calculate arithmetic value 42')
result.subject // { value: 42 }

interpret.destroy()
```

`interpret()` is genuinely synchronous and runs the fixed pipeline
`[normalize, extract, clarify, format, generate]`. A `NO_RECIPE` or `LOW_CONFIDENCE`
non-match, and a thrown stage, each yield a visible incomplete result rather than an arbitrary
fallback.

The reverse direction writes a result in words — as structured indented accounts (`renderAccount`)
or natural multi-sentence prose (`renderProse`). Pick a discourse `register` (`'standard'`,
`'plain'`, `'concise'`, `'clause'`), supply deterministic `variants` pools, and tailor domain wording
through `Glossary` (`labels`, `shorts`, `leads`, `questions`, `guides`, `senses`, `cues`, `units`,
and `COMMON_FORMATS` formats). Read-back verification (`Narrator.verify` and `scanAccountNarration`)
checks polarity, values, swaps, and labels against the underlying definition and result.
For example, rendering a program of `@orkestrel/program` with its result:

```ts
import { createNarrator, renderAccount } from '@orkestrel/interpret'
import { createProgram } from '@orkestrel/program'
import { createAtom, createLogicalDefinition, createRule } from '@orkestrel/reason'

const program = createProgram({
	id: 'stay',
	name: 'Harbor stay',
	qualification: {
		id: 'entry',
		name: 'Entry check',
		passes: [
			createLogicalDefinition('gates', 'Gates', [
				createRule(
					'long',
					[createAtom('length', 'above', 12)],
					createAtom('long', 'equals', true),
					{
						name: 'Long boat',
					},
				),
			]),
		],
		rulings: [
			{
				id: 'long',
				pass: 'gates',
				rule: 'long',
				effect: 'referral',
				message: 'The harbor master sees a long boat in.',
			},
		],
	},
})
const narrator = createNarrator({
	glossary: {
		labels: { length: 'boat length' },
		units: { length: 'meter' },
		formats: { meter: { style: 'unit', unit: 'meter' } },
	},
})

renderAccount(narrator.narrate(program.definition, program.execute({ length: 15 })))
// Harbor stay: referred for review
// Entry check: referred for review
//   Referral: The harbor master sees a long boat in.
//     boat length is 15 m, which is more than 12 m

program.destroy()
```

It writes each `Definition` and each `ReasonResult` of `@orkestrel/reason` the same way. See
[Write a result for a person](guides/interpret.md#write-a-result-for-a-person).

## Guide

For the full surface — the `Interpret` orchestrator, the pipeline
stages, the recipe/subject/definition managers, the cross-turn context,
the lexicon-driven `Narrator`, helpers, validators, factories, errors, and
the observation surface — see
[`guides/interpret.md`](guides/interpret.md).

## Package

Published as a single typed entry point per the `exports` field in
`package.json`.

## License

MIT © [Orkestrel](https://github.com/orkestrel) — see [LICENSE](./LICENSE).
