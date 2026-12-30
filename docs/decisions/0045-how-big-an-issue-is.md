# 0045 · How big an issue is

**Status:** accepted · 2026-12-30 · from [Define how big an issue is](https://github.com/ferrarolabs/agent-kit/issues/268), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · amends [ADR 0022](0022-issue-structure-types-and-fields.md) (what Effort means) and [ADR 0023](0023-the-work-flow-from-an-idea-to-a-pr.md) (work with no PR)

## Context
Elia, 2026-11-16: the issues are too big and confused, and agents should work for hours alone. An issue that is too big gives a PR that is hard to review. One that is too small makes him look at a step that means nothing alone.

Two texts touched the size. The writing-issues skill split an issue that "needs more than one PR". Effort said "one sitting" and "a few sittings", which nobody can check.

## Decision
The rule is in [How big an issue is](../issue-structure.md#how-big-an-issue-is), and only there. The skill and the work flow guide say "too big" or "too small" and link to it. Approved by Elia on [the plan](https://github.com/ferrarolabs/agent-kit/issues/268#issuecomment-8218687450), and again after [the wording changed](https://github.com/ferrarolabs/agent-kit/issues/268#issuecomment-8219125555).

- **One result, one agent, one PR, without the owner in the middle.** Questions in order, stopping at the first yes, so an issue has one verdict.
- **At most 10 checkable lines.** Counted on 2026-12-29: of the 34 Tasks and Bugs with numbered lines, 29 had 10 or fewer. The other five had 11 to 26.
- **What counts as one result is listed.** "A part could be merged first and already be used" alone caught almost any issue with two requirements.
- **An owner's step is its own Task**, even a short one, so the agent's work never stops halfway.
- **Work that changes no file has no PR.** A comment with the evidence takes its place, and the issue goes to `In validation` as usual. The owner closes it.
- **Effort only estimates time.** `S` and `M` both fit the rule. `L` means too big.

## How the text was tested
Two separate agents, given only the section and the issues, sorted every open Task and Bug. "Unclear" was an allowed answer. All on 2026-12-30.

| Text | Open issues: same verdict | "Unclear" | Closed issues, new to the text: same verdict | "Unclear" |
|---|---|---|---|---|
| Pilot 1 | 59 of 67 (88%) | 8 | not run | |
| Pilot 2 | 64 of 67 (96%) | 6 | not run | |
| Pilot 3 | 65 of 67 (97%) | 2 | not run | |
| First approved text | 65 of 67 (97%) | 1 | 12 of 15 (80%) | 2 |
| First fix | 67 of 67 (100%) | 1 | 14 of 15 (93%) | 1 |
| Second fix, the final text | 67 of 67 (100%) | 0 | 11 of 13 (85%) | 2 |

- "Unclear" counts the issues where at least one agent gave no verdict. Two "unclear" on the same issue count as the same verdict. [An open issue used as an example](https://github.com/ferrarolabs/agent-kit/issues/182) is left out.
- **The text was tuned on the open issues**, so their figure flatters it. The closed ones are the fairer measure: a new group each time, never used before. It is small, so one issue moves it by 7 points.
- **The closed issues showed what the open ones hid**: the first text didn't say who does a setting that names nobody, or whether trying a result is a step.
- **With the final text no two agents gave opposite verdicts.** The two misses are one agent's "unclear" on old issues that don't say who does a step by hand.
- A script's own count agreed: every issue with more than 10 lines was called too big by both agents.

## Alternatives rejected
- **A limit on time.** Nobody can check it before the work, and agents and people take different times.
- **A limit on files or lines changed.** It is known only once the PR exists.
- **A check in CI that fails on size.** Most of the questions need judgement. Only the count of lines could be automated.
- **"In doubt, it is right."** It would hide the unclear cases instead of fixing the text.

## Consequences
- **The issues found too big or too small stay as they are.** The PR lists them, and Elia decides on each.
- **When the wording changes, the sort and the count behind 10 run again.** A sort costs about 140k tokens per agent on 68 issues.
- **The rule reaches other repos as a link.** The skill and `kit-rules.md` are synced; the page isn't, so an agent there reads it on GitHub.
