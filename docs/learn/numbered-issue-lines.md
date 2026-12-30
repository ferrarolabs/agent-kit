# Learn — numbered issue lines and the requirements table

> What [Number every checkable issue line and fix the PR's requirements table](https://github.com/ferrarolabs/agent-kit/issues/214) changed, and why. Decision: [ADR 0035](../decisions/0035-the-prs-requirements-table-is-the-gate.md).
>
> Since [ADR 0044](../decisions/0044-one-guide-and-one-template-per-issue-type.md) the `.yml` forms, `parseForm` and `formErrors` described here are gone: Markdown templates took their place ([Learn: issue types](issue-types.md)).

## The feature in one paragraph
Every line of an issue that an agent must prove now has an ID: `FR1` for a functional requirement, `NFR1` for a non-functional one, `R1` for a Task's requirement, `D1` for a Done when line. The PR answers with one table, `## Requirements met`, that lists each ID with its evidence and a result: `pass`, `owner` or `fail`. A reader can match the two line by line today. A script can do it tomorrow: [the jamly Requirements check](https://github.com/ferrarolabs/agent-kit/issues/215) needs both formats fixed first, and that is what this change does.

## How it's layered

```text
docs/issue-structure.md            "IDs of checkable lines": the rules and the prefix table (the human source)
.claude/skills/writing-issues/
├── reference.md                   the same rules, where the skill reads them while writing
├── SKILL.md                       step 5: fill every skeleton line; one left as "…" counts as empty
└── templates/<type>.md            a skeleton line per section with a prefix: - **FR1** · Given … When … Then … · Verified by: test — …
.github/ISSUE_TEMPLATE/*.yml       the same skeleton, prefilled with value: in the fields that have a prefix
scripts/check/issue-bodies.js      PREFIXES (the code's source) checked against all of the above
docs/guides/work-flow.md           §2.2 plans never against an empty line; §2.6 and §2.7 the table
```

The PR's table is written by the agent opening the PR. Nothing checks it yet: that is the next piece.

## Concepts worth knowing

### 1. A stable ID is what lets two documents talk
"The second requirement" breaks the moment someone inserts a line above it. `FR2` doesn't. That is why the rules say IDs are never renumbered, and a dropped line stays struck through, `~~FR3~~ dropped: <reason>`, so its number is never reused. Requirement IDs in safety standards and RFCs work the same way.

### 2. Why the evidence goes in the PR, not in issue checkboxes
The parent issue first asked for checkboxes in the issue, ticked as work lands. But after `Ready` the issue body is frozen: only the owner edits it ([ADR 0023](../decisions/0023-the-work-flow-from-an-idea-to-a-pr.md)). A ticked box is also just a bit, with no evidence attached. The PR belongs to the agent, it is what gets merged, and a table row can hold the test name or the log line.

### 3. One source per audience, checked equal
The prefix list lives in two places on purpose: `PREFIXES` in the script, for code, and a table in `docs/issue-structure.md`, for people. `reference.md` states it a third time, because the skill reads that file while writing and the rule must be in front of it. Copies drift, so the check parses the doc's table and the reference line and fails when either differs from `PREFIXES`:

```js
function prefixListErrors(where, got) {
  const show = (map) => Object.entries(map).map(([h, p]) => `${p}=${h}`).sort().join(', ') || 'nothing';
  return show(got) === show(PREFIXES) ? [] : [`${where}: prefix list says ${show(got)}; PREFIXES says ${show(PREFIXES)}`];
}
```

### 4. `placeholder:` versus `value:` in an issue form
In a GitHub issue form, `placeholder:` is grey hint text: it vanishes on submit. `value:` is real text in the box, and it stays in the body. The skeleton must reach the issue, so it uses `value:`. The price: GitHub's `required: true` now passes a field nobody touched, because it isn't empty. So the description starts with "Replace the skeleton before submitting", and guide §2.2 treats a line left exactly as the form wrote it as empty: the agent asks instead of planning against it.

### 5. A check must fail when there is nothing to check
A first draft checked "every form field whose label has a prefix". Delete the Done when field and that loop has nothing to visit, so it passes. A refuter caught it. `FORM_EXPECT` lists what each form must carry at least, and a form read as no field at all is an error. When you write a check, ask what happens when its input is empty.

### 6. A tiny parser instead of a dependency
The repo has no YAML library, and CI runs without `npm install`. The forms use a handful of shapes: `- type:`, `label:`, `description:`, a `value: |` block. `parseForm` reads exactly those, and anything else is an error, not a skip. A general parser would read anything; this one fails loudly the day the forms grow a shape it doesn't know, which is the point at which it should be revisited.

### 7. Test `run()`, not `main`
CI runs `node --test`, never the script itself. So all the logic sits in `run(root)`, which returns the errors, and `main` only prints them. The tests call `run()` on a temp copy of the repo with one file broken:

```js
const out = errorsAfter(FEATURE, (t) => t.replace('- **FR1** · ', '- **NFR1** · '));
assert.match(out, /Feature template, Functional requirements: wrong prefix: found NFR1, want FR1/);
```

The `·` is U+00B7. The test takes it from the real template, so a look-alike typed by hand can't make it fail for the wrong reason.

## Decisions
- [ADR 0035](../decisions/0035-the-prs-requirements-table-is-the-gate.md): the table is the gate, the ID format, what stays a rule until the check exists.
- [ADR 0030](../decisions/0030-every-issue-is-written-with-one-procedure.md): the forms' fields belong to [Define the issue body for each issue type, as issue forms](https://github.com/ferrarolabs/agent-kit/issues/147).

## Alternatives rejected
- **Checkboxes in the issue**: the body is frozen after `Ready`, and a box holds no evidence.
- **Adding FR and NFR fields to `feature.yml` now**: that designs forms another issue owns. Only existing fields got a skeleton.
- **`reference.md` linking to the prefix table instead of stating it**: the skill reads `reference.md`, so the rule must be there; the check keeps the copy honest.
- **An "Owner checks: …" line above the table**: the table's format is fixed for the coming check; putting `owner` rows first gives the same quick scan.

## What testing found
- The first draft of a form description had `Verified by: owner` in an unquoted YAML scalar. A colon followed by a space inside a plain scalar is invalid YAML; GitHub would have rejected the form. A real YAML parser caught it, and the description is now quoted.
- A broken copy is the only honest red run: each break in the tests (no placeholder, wrong prefix, `placeholder:` instead of `value:`, a removed field, a drifted prefix list) is seen failing.

## Where to look
- `scripts/check/issue-bodies.js`: `PREFIXES`, `idError`, `parseForm`, `formErrors`, `run`.
- `scripts/check/issue-bodies.test.js`: `brokenCopy` and the negative tests.
- [Issue structure, IDs of checkable lines](../issue-structure.md#ids-of-checkable-lines) and [work flow §2.7](../guides/work-flow.md#27-the-pr).
