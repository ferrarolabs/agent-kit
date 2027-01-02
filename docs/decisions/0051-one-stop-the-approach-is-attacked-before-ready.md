# 0051 · One stop: the approach is attacked before Ready

**Status:** accepted · 2027-01-02 · from [Issues say how the work is built, attacked before Ready](https://github.com/ferrarolabs/agent-kit/issues/174), part of [Build the work flow](https://github.com/ferrarolabs/agent-kit/issues/150) · amends [ADR 0023](0023-the-work-flow-from-an-idea-to-a-pr.md) (decisions 2, 3 and 8: where the plan lives, its approval, who skips the refuters), [ADR 0031](0031-plan-refuters-are-kit-agents-one-per-area.md) (one agent per area, round 2, the cap of 8) and [ADR 0043](0043-every-text-has-a-part-for-people.md) (the choice lines)

## Context
Elia approved twice: the issue, then a plan written after it. Agents stopped on almost every job, and a plan's problems came out when he had already said yes to the issue. The refuters were six fixed areas, whatever the issue was about. Only Effort `S` with Review level `green` skipped them.

Elia, 2027-01-02: every approach with a decision in it must be defended, so the colour of a button is not attacked and the system of button colours is. The refuters must be smart and targeted: fewer and closer for a narrow issue, more and farther apart for a broad one, with no list to pick from. Once the issue is written, the work should be almost mechanical.

## Decision
- **The issue says what and how.** A Task has an `Approach`: the steps, each choice with its reason and its strongest objection, and the table of objections.
- **It is attacked before `Ready`**, in the session where the issue is written. `Ready` then approves both, also for sign-in and database work. The agent builds and posts no plan.
- **A choice to defend decides, not risk or size.** With none, nobody attacks. Access and stored data always count as one.
- **One `refuter`, with its target in the prompt.** Its tools and rules stay in its file, where a check holds them. `refuter-*.md` files fail the check in agent-kit.
- **The stops after `Ready` are one list**, equal in the account rules and in the kit rules, held by a test. The main one: an approach the owner hasn't read.
- **Choice lines sit on top of the issue**, outside the 150 words, at most 5 of 25 words. The script fails when one is missing. Otherwise a broad issue would push its choices into the closed block, and the owner would approve what he never saw.
- **After round 2 a new major can be fixed**, if the text says nobody checked the fix. ADR 0031 sent each one to the owner. Here he is in the session and reads it before `Ready`.

## Alternatives rejected
- **A light and a full path, by risk** (the plan of 2026-12-29). Work that isn't risky still holds decisions worth attacking, and the full path kept the second stop.
- **The attack after `Ready`, without a stop.** The owner would meet the design in the PR.
- **A general agent with a refuter's prompt.** It has a shell and the network, and issue text can come from strangers.
- **Keeping the six beside the new one.** A list invites picking from the list.
- **The security themes read from `.github/review-level-red.txt`.** That list says what the owner reads, and covers every rule file of the kit. This one says what is attacked.
- **An Approach section in a Bug.** Its cause is often unknown when it is written.

## Consequences
- **Less stands between an issue and a branch.** The [threat model](../threat-model.md) says what holds it.
- **Mostly prompt rules.** These have no technical check: that a choice is recognised, that a target is good, that `Not attacked yet` is honest, that the agent stops, that `author_association` is read. What is checked: the refuter's tools and rules, the two copies of the stops, and the choice lines.
- **Usage moves earlier, and may grow**: work that was `S` and green is now attacked when it holds a choice. An issue attacked and never started is a waste, so issues written alone wait for the owner.
- **Issue texts get longer.** The Task guide may have 850 words instead of 700, and its example 400 instead of 300.
- **Synced repos** lose the six files and get the new one by the next sync. A `refuter-*.md` a repo wrote itself stays there, unused.
- **Open issues aren't rewritten.** Those without an approach stop after `Ready`, until the owner reads one. A plan already waiting for a verdict finishes the old way.

## How it was tested
PENDING
