# 0043 · Every text on GitHub has a part for people and a part for agents

**Status:** accepted · 2026-12-29 · from [Define how every text on GitHub is written](https://github.com/ferrarolabs/agent-kit/issues/269), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · amends [ADR 0030](0030-every-issue-is-written-with-one-procedure.md) (the bodies), [ADR 0035](0035-the-prs-requirements-table-is-the-gate.md) (the prefixes), [ADR 0013](0013-every-feature-pr-ships-a-learn-note.md) (where the learn note is linked) and [ADR 0018](0018-agents-set-the-priority-of-the-issues-they-open.md) (where the Priority reason goes) · amended by [ADR 0044](0044-one-guide-and-one-template-per-issue-type.md): the sections of the details, and by [ADR 0051](0051-one-stop-the-approach-is-attacked-before-ready.md): choice lines outside the limit

## Context
Agents write the issues, the plans, the PRs and most comments. They wrote them for other agents. On 2026-12-29 the median Task had 758 words, and 39 of 126 agent comments showed more than 200, up to 2,440. Elia opened an issue written weeks earlier and gave up: it took for granted files he had never read.

An agent needs those details, so cutting them is no answer. The two readers need two texts.

## Decision
Decided by Elia on 2026-12-27 and 2026-12-29. The exact text is [the writing standard](../issue-structure.md#the-writing-standard).

- **Two parts.** A short top part for people, then one closed `<details>` block for agents. It holds for issue bodies, PR descriptions and comments.
- **Fixed labels and a limit for each kind of text**: 150 words, 100 for a comment. A comment under 100 words stays whole.
- **If the two disagree, the top part wins**, because it is the part the owner read. The agent stops and asks.
- **The details only refine the top part.** Anything new or outward, and any step for the owner, is named on top. The block's title gives no authority. `Ready` covers the body as it was when the owner set it.
- **Common commands are fine on top; names and paths of files are not.** `npm test` helps to understand. A path the reader never opened doesn't.
- **A script checks the shape before posting.** `check-text.js` sits in the writing-issues skill, so the sync takes it to every repo with the rule. It holds the labels and the limits, once. CI compares the standard's list and the six templates with it.
- **One prefix, `R`.** Requirements live only in Tasks. `FR` and `NFR` came from Feature, a type that is gone. Issues already written keep theirs.
- **Both stories have their own template**, with the Epic's sections. An Epic and a story lose the list of sub-issues: GitHub shows it.

## Alternatives rejected
- **An agent that judges clarity.** It costs tokens on every text. The writer rereads with one question instead. Reopen this if texts that pass the script are still hard to read.
- **A summary in a separate comment.** It sits far from the title, and gets lost under the next comments.
- **A CI check on what is already posted.** It would come after the reader has seen the text.
- **The labels written in the rule every session loads.** The script prints them on request, so the rule stays at three lines and can't go out of date.

## Consequences
- **Most of it is a prompt rule.** Nothing stops an agent from posting without the script. The rules on what the details may add have no automatic check either ([threat model](../threat-model.md)). Catching an edit made after `Ready` is [its own issue](https://github.com/ferrarolabs/agent-kit/issues/271).
- **The cost is capped only on top**: at most 150 words more for each issue, plan or PR, and 100 for a long comment. The details have no limit. The first two texts written this way: the issue behind this ADR, 1316 words with the top part, and its plan, 2512. Both are long below and 150 words on top.
- **The script can refuse good English**, such as "and/or" and "24/7". The fix is always to write it in words.
- GitHub's old issue forms stay until [the issue templates](https://github.com/ferrarolabs/agent-kit/issues/147). The open issues get their top part with [the rewrite](https://github.com/ferrarolabs/agent-kit/issues/270).
