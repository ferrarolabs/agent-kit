# 0047 · One closed set of labels: the part of the project

**Status:** accepted · 2026-12-31 · from [Define what labels are for](https://github.com/ferrarolabs/agent-kit/issues/155), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · amends [ADR 0022](0022-issue-structure-types-and-fields.md) ("Labels only for `area:*`", and that labels may differ per repo) · how the labels reach the repos: [ADR 0048](0048-the-labels-are-set-once-by-a-script.md)

## Context
ADR 0022 moved everything a label used to say into types and fields, and kept `area:*` alone, each repo with its own. On 2026-12-30, of agent-kit's 95 open issues, 56 carried `area:harness`, which there is the whole repo, and 52 still carried a `type:*` label that repeated the issue type or contradicted it. No view used labels. GitHub's own defaults were never used.

## Decision
The names and the rules are in [Labels: the part of the project](../issue-structure.md#5-labels-the-part-of-the-project), and only there. Elia, 2026-12-30:

- "I'd like to remove all the current ones and define a fixed set for the entire organization to choose from, to indicate the area of intervention of the issue, without the prefix "area:", directly with frontend, backend, database, etc. Find a finite and exhaustive set of meaningful labels." (typos corrected)
- "Not only jamly but every repo in the org and also potential future ones."

He approved [the plan](https://github.com/ferrarolabs/agent-kit/issues/155#issuecomment-8238800277), with the exact text, on 2026-12-31.

## How the set was tested
Each time, two agents labelled the same issues, each on its own, from the text alone. In the first test they ran on the same model, in the other two on different ones. The label they put first is the main one: where most of the work is. The issues were real ones from the org's repos, planned work, and invented ones for possible future repos, some of them not software. Only totals are kept here, because some of those repos are private.

| Test | Issues | No label fits | Readers share a label | Same main label |
|---|---|---|---|---|
| Draft, 12 labels | 275 | 2 | 99% | 94% |
| With `hardware`, 13 labels | 100 new | 0 | 98% | 87% |
| Final text | 82 new | 0 | 100% | 93% |

- The two issues that nothing fitted were about physical parts. That is why `hardware` exists.
- The bar for the final text was set before the test: every issue gets a label, 95% share one, 85% have the same main one. By pure chance (one reader's answers paired with the other's for a different issue) it would be 17% and 10%.
- 30 of the 82 were written to sit between two labels that look alike, such as `automation` and `workflow`.
- What still splits readers is which label comes first, most often `infrastructure` or `workflow` when a setting of GitHub shapes how issues work. Both labels are then right, so the page has no rule for it. The order isn't kept on GitHub.

## Alternatives rejected
- **Software areas only.** One repo of the org isn't software, and future ones may not be. It needs `business`, `content` and `hardware`.
- **Each repo adds its own.** A filter would mean something else in each repo, and the list would grow with nobody deciding it.
- **Keep the `area:` prefix.** It tells kinds of labels apart. There is only one kind now.
- **Labels for security, speed or accessibility.** They say why the work is done, not where. The issue's title and Problem say that.
- **Keep GitHub's defaults for outside contributors.** There are none today, and `bug` and `question` compete with the issue type.

## Consequences
- **No label changes with this decision.** [Every repo has the 13 labels and no other](https://github.com/ferrarolabs/agent-kit/issues/279) creates them and deletes the rest, after a trial run Elia reads. Until then, agents set no label.
- [jamly drops its own list](https://github.com/ferrarolabs/jamly/issues/68). The open issues get their labels in [the one round](https://github.com/ferrarolabs/agent-kit/issues/270).
- **In a repo of only one kind, a label filters little.** In agent-kit many issues will be `agents` or `workflow`. It is the price of one set for all.
- **A change to the set needs a new ADR and the same test**, on issues not used before. It costs two readers, about 75k tokens each for 80 issues.
