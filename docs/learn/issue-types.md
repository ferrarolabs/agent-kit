# Learn — one guide and one template for each issue type

> What [One GitHub issue template for each issue type](https://github.com/ferrarolabs/agent-kit/issues/147) changed, and why. Decision: [ADR 0044](../decisions/0044-one-guide-and-one-template-per-issue-type.md).

## The feature in one paragraph
Each of the six kinds of issue now has a one-page guide: what goes in each section, what stays out, and a filled example. The sections got better too. A Bug no longer says the same thing three times, a Decision has a place for what matters most, and an Epic or a story says how its goal will be proven. On GitHub, "New issue" offers six templates, equal to the ones Claude uses.

## How it's layered

```text
docs/issue-structure.md            the table: which sections each type has
.claude/skills/writing-issues/
├── types/<type>.md                the guide: in, out, and a filled example
├── templates/<type>.md            the empty body, one short hint per section
└── reference.md §3                titles, and what stays out of every body
.github/ISSUE_TEMPLATE/<type>.md   the same template, for a person on GitHub
kit-manifest.json                  six lines: the sync carries them to the other repos
scripts/check/issue-bodies.js      in CI: all of these agree
```

## Concepts worth knowing

### 1. A type is a question
The fastest way to know what belongs in a text is to know which question it answers. A Task answers "what must be true after one PR?", so a list of steps doesn't belong there: the steps answer "how?", and that is the plan. A Decision answers "what do I choose, and what does it cost me?", so it needs criteria. Before, the three containers had the same words in them. Now an Epic lists results, a User story walks a path, and a Technical story gives two numbers, today's and the one to reach.

### 2. Markdown template or issue form
GitHub has two kinds. A **form** (`.yml`) has fields, can make one required, and turns each into a `###` heading. A **template** (`.md`) is a text that fills the box. We need bold labels and a closed block, which a form can't give, so we use templates and lose required fields. The part between the two `---` lines, the front matter, sets the type and the title:

```yaml
name: Bug report
about: Something that works wrongly today.
type: Bug
```

The name isn't just "Bug" because GitHub's docs say that a name of 3 characters or fewer isn't shown.

### 3. Hints that cost something
A `<!-- comment -->` is invisible once the issue is posted, but it stays in the text. If nobody deletes it, every agent that reads the issue pays for it. So the hints are one line, and the long explanation lives in the guide, read only while writing.

### 4. Copies are fine when a test compares them
GitHub needs its templates in its own folder, and the skill needs them in its own. Two copies drift, unless a test fails on the first different word:

```js
if (LINT_LINE + body !== raw[type]) errors.push(`${at(file)}: the text isn't the skill's template`);
```

The negative test changes one word *inside a hint*, on one side and then on the other. Changing a heading would have been caught by another check, and would have proven nothing about this one.

### 5. A blind comparison
"Is the new guide better?" is easy to answer with what you hope. So agents wrote the same issues, two with the old skill and two with the new. Readers who knew nothing got the texts shuffled, one each, and listed what they would have to guess. Only then were the texts matched to the skill that wrote them.

### 6. How a template reaches the other repos
A template is a file, and GitHub reads it from each repo's own default branch. Issue *types* and *fields* belong to the organisation, so every repo has them already. Templates don't.

GitHub has a way to share them: templates in the org's public `.github` repo show in every repo that has no template folder of its own. It is all or nothing, so one file in that folder hides every shared one. We use [the kit sync](kit-sync.md) instead. agent-kit holds the original, and each repo that follows the kit gets a copy by PR, like the rest of the kit.

- **Six lines, not `ISSUE_TEMPLATE/*`.** With a glob, a template made only for agent-kit would reach every repo the day it is added. A list makes spreading a choice.
- **The sync deletes only what it brought.** Each repo has a lock file that lists the kit's files. A repo's own form is not in it, so the sync never deletes it. It replaces one only when the name is the same as a kit template's. A test proves it with a repo that has three files of its own in the folder.
- **A test must not compare a thing with itself.** The first plan took both sides of "equal to agent-kit's" from the kit. With a line missing from the manifest, both sides would have lost it, and the test would have passed. Now the names are written in the test and the text is read from disk.
- **A form is data.** In a public repo anyone can fill it in, the part titled "Details for agents" included. An agent acts only on an issue the owner set to `Ready`. That is a rule, not a lock.

## Decisions
[ADR 0044](../decisions/0044-one-guide-and-one-template-per-issue-type.md), with what was rejected: long hints in the templates, a fixed "No new access" line, forms with required fields, one shared copy for the org.

## What testing found
- **The first version of the guides lost.** In round 1 it left more gaps than the old text in five types of six. A separate agent traced more than half of that round's gaps to the guides themselves.
- **An example is copied, flaws included.** The User story example said "it passes if every screen reads as written here". Both writers copied it, and neither had written every screen. Whatever an example does, the next hundred issues will do.
- **Dropping a line can lose a rule.** The new Bug guide had lost "what the fix must not change". The comparison found it. A review by eye had not.
- **Patching sentences made Bug worse.** A round of small edits took it from 21 gaps to 24. Reading why each gap was there gave three causes: the guide never asked how far the broken rule reaches, it invited promises nobody can check, and it left "if the cause is the same, fix that too" to whoever builds. Rewriting for those three brought it level: 28 against 28, on requests never used before.
- **A count of gaps is a noisy measure.** Two bodies from the same skill differed by up to 6. With one body each, luck and quality look the same. So each round's counting rule was written before the run, and Bug's last round used new requests: a guide tuned on a request looks good on that request.
- **The result is close to a tie.** No type leaves more gaps than before, and none leaves far fewer. The numbers are in the ADR.

## Where to look
- The guides: `.claude/skills/writing-issues/types/`. Start from `task.md`.
- `scripts/check/issue-bodies.js`: `hintErrors`, `githubErrors`, `guideErrors`, `exampleErrors`.
- `scripts/check/issue-bodies.test.js`: `errorsAfter()` copies the repo's files, changes one, and reads the errors.
