# 0046 · A field is a decision; a measurement is never a field

**Status:** accepted · 2026-12-30 · from [Decide: a field is a decision; a measurement stays in its record](https://github.com/ferrarolabs/agent-kit/issues/146), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · amends [ADR 0009](0009-issue-data-in-issue-fields.md) (the sentence "Every piece of issue data is an org issue field") and [ADR 0022](0022-issue-structure-types-and-fields.md) (the bullet "No field without a writer")

## Context
ADR 0009 made every piece of issue data a field: Priority and Effort, but also cost, Opus share and hours waiting on Elia. ADR 0022 put those three off until something measured them. Nothing said whether a measured number belongs in a field at all, so one could be typed in by hand and soon be wrong.

The question was first asked with a softer rule: a measurement becomes a field when a board view needs it. Since then, [ADR 0041](0041-containers-and-work-how-issues-nest.md) had made the two date fields hold what happened, written by a job.

## Decision
The rule is in [What becomes a field](../issue-structure.md#what-becomes-a-field), and only there. Elia, 2026-12-30, translated from Italian:

- "The dates are the only exception because we have to show them, but everything that will be computed ends up somewhere else, which we haven't decided yet."
- "For now they are a field. Nothing stops me from moving those too, later, to the area for measurements."

He approved the exact text of [the plan](https://github.com/ferrarolabs/agent-kit/issues/146#issuecomment-8224334816) the same day.

## Alternatives rejected
- **A measurement becomes a field when a view must show, sort, filter or chart it.** This was the first plan. It leaves a door open for each new number; Elia chose no door.
- **Measured data can be typed into fields too.** Nobody keeps such a number right by hand.
- **Take the dates out now.** The board has to show them, and the other place doesn't exist yet.

## Consequences
- **Cost $, Opus share % and Waited on me (h) will not be fields.** Where they go is [its own decision](https://github.com/ferrarolabs/agent-kit/issues/277). [Usage ledger](https://github.com/ferrarolabs/agent-kit/issues/33) and [Board metrics](https://github.com/ferrarolabs/agent-kit/issues/34) wait for it.
- **The board can't sort or chart by a measured number**, dates aside.
- **Stage stays a field on every type**, even where a job sets it.
- **Nothing technical enforces this.** Only an org owner can create a field, so the rule guides whoever proposes one.
- No field, board, job or script changes.
