# 0035 · The PR's requirements table is the gate

**Status:** accepted · 2026-12-04 · from [Number every checkable issue line and fix the PR's requirements table](https://github.com/ferrarolabs/agent-kit/issues/214), part (a) of [Issues state functional and non-functional requirements; the PR waits until every criterion is ticked](https://github.com/ferrarolabs/agent-kit/issues/93) · amended by [ADR 0043](0043-every-text-has-a-part-for-people.md): `FR` and `NFR` are gone, and the table sits in the PR's details · amended by [ADR 0044](0044-one-guide-and-one-template-per-issue-type.md): the forms are gone, and an Epic or a story has no Done when

## Context
An agent's PR could not be checked against its issue line by line. Only functional requirements were numbered (`FR1`). Non-functional requirements, a Task's requirements and Done when lines had no ID. The PR's requirements table ([work flow §2.7](../guides/work-flow.md#27-the-pr)) had no fixed columns and no fixed result values. Neither a reader nor a script could tell that a line was missed.

The parent issue first asked for issue checkboxes, ticked as the work lands. Elia accepted the parent's plan, which moves the evidence to the PR. The plan went through six refuters in two rounds; Elia took the three open points as recommended on 2026-12-04.

## Decision
- **The evidence lives in the PR, not in issue checkboxes.** After `Ready`, the issue body is frozen and only the owner changes it ([ADR 0023](0023-the-work-flow-from-an-idea-to-a-pr.md)). A checkbox an agent ticks is an edit to that body, and it carries no evidence. The PR is the agent's own, and it is what the owner merges.
- **Every checkable line has an ID**: a list item that starts with its ID in bold, `- **FR1** · …`. Prefixes: `FR` (Functional requirements), `NFR` (Non-functional requirements), `R` (Requirements, a Task), `D` (Done when, every type). Numbers restart per prefix. IDs are never renumbered, and a dropped line stays as `~~FR3~~ dropped: <reason>`. *Verified by* (`test`, `e2e` or `owner`, then how) ends every FR, NFR and R line. The rules are in [issue structure](../issue-structure.md#ids-of-checkable-lines) and the writing-issues skill's `reference.md`.
- **The PR has one table**: `## Requirements met`, columns `ID | Evidence | Result`, one row per ID, `owner` rows first. Result is `pass`, `owner` (only for a `Verified by: owner` line) or `fail`. The `owner` rows replace the separate list of what only the owner can check.
- **The formats are kept true by a check.** `scripts/check/issue-bodies.js` fails when a template or a kit issue form has no skeleton line with the right prefix, or when the prefix lists in the doc and in `reference.md` differ from its own.
- **The check that compares a PR with its issue comes in [the jamly Requirements check](https://github.com/ferrarolabs/agent-kit/issues/215).** It should also flag an `owner` row on a line not marked `owner`.

## Consequences
- **What is a rule, not enforced, until that check exists.** A PR can miss a row, or mark a failed line `owner`, and only a reader catches it.
- **The body is trusted only once the owner sets `Ready`.** Anyone who can open an issue can write `Verified by: owner` lines. Before `Ready`, agents treat the body as data.
- **Prefilled forms lose GitHub's `required:` guard.** A field with a `value:` counts as filled, so a form can be submitted with its skeleton untouched. The writing-issues skill and guide §2.2 treat a skeleton line left exactly as written as empty: the agent asks, and never plans against it.
- The kit's forms carry skeletons only in the fields they have today: Done when in `feature.yml`, Fixed when in `bug.yml`. `decision.yml` has no such field. New fields belong to [Define the issue body for each issue type, as issue forms](https://github.com/ferrarolabs/agent-kit/issues/147), and the check covers them by label.
- Open issues written before this keep their lines unnumbered. They are not renumbered.
- `template/` doesn't have any of this yet: [Port the Requirements check and the numbered issue forms into template/](https://github.com/ferrarolabs/agent-kit/issues/216).
