# Learn — a part for people, a part for agents

> What [Define how every text on GitHub is written](https://github.com/ferrarolabs/agent-kit/issues/269) changed, and why. Decision: [ADR 0043](../decisions/0043-every-text-has-a-part-for-people.md).

## The feature in one paragraph
Every text an agent writes on GitHub now starts with a few plain lines for you. The technical part is below, in a block that stays closed until you open it. Each kind of text has its own labels, such as *Why* and *What you do*. Before posting, the agent runs a small script that checks the labels, the length and that no file name slipped into your part.

## How it's layered

```text
docs/issue-structure.md             "The writing standard": the rules, for people
.claude/kit-rules.md                three lines that every session loads: follow it, run the script
.claude/skills/writing-issues/
├── check-text.js                   KINDS, the one source of labels and limits, and the check
├── SKILL.md                        how to write the two parts of an issue
└── templates/<type>.md             the six empty bodies, both parts
scripts/check/issue-bodies.js       in CI: the standard and the templates equal KINDS
```

The first four reach every repo or are linked from there. The last one stays here, because only this repo holds the originals.

## Concepts worth knowing

### 1. `<details>` is plain HTML
GitHub lets a few HTML tags through in Markdown. `<details>` is a block the browser folds by itself, with no JavaScript, and `<summary>` is the line you tap. With the `open` attribute it starts open, so the script refuses it. The blank line after `<summary>` matters: without it, GitHub shows the Markdown inside as raw text.

### 2. One source, compared by a test
The labels are needed in three places: the script, the standard, the templates. Copies drift. So the script holds them, and a test in CI fails when another copy differs:

```js
const KINDS = {
  task: { limit: 150, labels: ['Why', 'What we\'ll do', 'What it solves', 'What you do'] },
  comment: { limit: 100, labels: ['What you do', 'What happened'] },
};
```

It compares both ways. A kind missing from the doc fails, and so does a kind the doc made up.

### 3. Blank, don't delete
A technical text can talk about `<details>` inside code, and that is not a real block. The script makes a second copy of the text where code becomes spaces, and looks for tags there. Same length, so a position found in the copy is right in the original:

```js
const blank = (s) => s.replace(/[^\n]/g, ' ');
```

The first plan used the blanked copy for every rule. Then a path inside backticks would have been invisible to the check that looks for paths. An agent asked to break the plan found it. So the copy only finds the block, and the rules read the original.

### 4. Check the argument before you read
`fs.readFileSync(0)` reads what is piped in and waits until it ends. Run with no pipe, it waits forever. The script checks its argument first, so asking for the list of kinds answers at once. The test keeps the input open on purpose.

### 5. A closed block can hide things
You approve an issue by setting `Ready`. If you read only the top, you could approve a detail you never saw. So a new tool, a permission or a step for you must be named on top. That is a rule for agents, not a lock: no script can tell whether a detail is "new".

## Decisions
[ADR 0043](../decisions/0043-every-text-has-a-part-for-people.md), with what was rejected: an agent that judges clarity, a summary in its own comment, a check after posting.

## What testing found
- The script first counted the closing signature, because of one regex: `\b` finds no word boundary between `_` and a letter, since `_` counts as a letter. A real issue used as a test showed it.
- That issue has exactly 150 words on top, so it also tests the limit.
- Your comment changed a rule midway: common commands are welcome on top, files you never opened are not.

## Where to look
- `check-text.js`: `KINDS`, `outerBlocks`, `labelsOf`, `check`.
- `check-text.test.js`: `broken()` makes one edit to a text that passes, so each failure has its control.
- `kindErrors` in `scripts/check/issue-bodies.js`.
