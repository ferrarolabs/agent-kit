# 0041 · Containers and work: how issues nest

**Status:** accepted · 2026-12-27 · from [Define how issues nest](https://github.com/ferrarolabs/agent-kit/issues/207), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · amended by [ADR 0042](0042-the-maintenance-job.md): the job moves containers, no one by hand · amends [ADR 0022](0022-issue-structure-types-and-fields.md): the list of types, the hierarchy line, which types require Effort, the dates · amended by [ADR 0044](0044-one-guide-and-one-template-per-issue-type.md): an Epic or a story has no Done when

## Context
ADR 0022 said that hierarchy is sub-issues, not a type. Nothing said how deep, or which type may sit under which, so each agent that split work guessed. By December three open Epics sat inside another Epic.

Feature made it worse. It was a goal and also a piece of work with its own PR. A feature with a backend, an app screen and end-to-end tests could be one issue, four, or an Epic.

## Decision
Elia decided on 2026-12-27:

- **Six types in two families.** Epic, User story and Technical story are containers: they only group. Task, Bug and Decision are the work. Feature goes away.
- **At most three levels**: Epic, story, work. Which type sits under which is the grid in [How issues nest](../issue-structure.md#how-issues-nest). Any type can stand alone.
- **A small change is a Task**, even when a user notices it. A story starts when there are pieces that can be used or checked on their own.
- **A container follows its children.** Its state and its Stage come from them, and nothing else. It is `Working`, never `Ready`.
- **Effort and Review level** are required on Task and Bug only.
- **Dates are what happened**, written by a job on every type but Decision. ADR 0022 had them optional, planned, and on Epic only.

## Options rejected
- **Two levels, Epic and work.** A feature of an app needs a level of its own between the goal and the PRs.
- **An Epic inside an Epic.** The middle level is a story, so a type says its level.
- **One Story type for both kinds.** Elia wants to tell user and technical stories apart in a list.
- **`Ready` on a container whose child is ready.** `Ready` is how agents find work, so an Epic would be picked up as a Task.
- **Copying the rule into each file.** The copies would drift. It is written once, and the skill, the kit rules and the work flow link to it.

## Consequences
- These are prompt rules. Nothing technical stops a wrong link, an agent that starts an Epic, or a wrong Stage. "Find work" in the kit rules skips containers, so one set to `Ready` by mistake isn't offered. A check of the grid on open issues is [its own issue](https://github.com/ferrarolabs/agent-kit/issues/255).
- **Until [a job](https://github.com/ferrarolabs/agent-kit/issues/249) moves containers**, agents do it by hand, only on the events that can move one, and only in their own repo. When the job exists, the section "Until a job moves containers" goes, and the pointer to it in the kit rules with it.
- The skill and the kit rules are synced, so every repo that follows the kit gets this rule. The types belong to the org, so they are already there.
- **Not aligned yet:** the bodies, templates and forms still have Feature, until [the bodies issue](https://github.com/ferrarolabs/agent-kit/issues/147). A story uses the Epic's template until then. Open Features and nested Epics are converted by [their own issue](https://github.com/ferrarolabs/agent-kit/issues/254).
- The board's Epics view shows no stories. [Showing them](https://github.com/ferrarolabs/agent-kit/issues/256) is its own issue.
