# The work flow, from an idea to a PR

How an idea in the owner's head becomes an issue, with its approach, then code and a PR the owner can merge. It holds for every issue: the work (Task, Bug, Decision) and what groups it (Epic, User story, Technical story). Elia defined it on [Define the work flow](https://github.com/ferrarolabs/agent-kit/issues/137); the decisions are in [ADR 0023](../decisions/0023-the-work-flow-from-an-idea-to-a-pr.md).

## 1. The flow at a glance

```text
 OWNER                          AGENT
 idea ──▶ writing-issues: type, questions one at a time ──▶ issue body: what, and how (the Approach)
                                 refuters, chosen for this issue, attack the Approach
                                 cold read; review level: green / yellow / red
 ◀───────────────────────────── the issue, with each choice and its reason
 Stage: Ready ─────────────────▶ implement, without stopping      (a case of §2.4 → Asking)
                                 tests: every requirement, Done when
                                 e2e as a real user
                                 PR from the template
                                 independent agent re-checks the review level
 ◀───────────────────────────── Stage: In validation
 review as the level says, merge
```

The owner acts three times: describe the idea and answer the questions, mark it ready, review and merge. Everything else is the agent's. No agent approves or merges ([ADR 0003](../decisions/0003-agents-propose-i-decide.md)).

**One stop.** `Ready` approves what is built and how ([ADR 0051](../decisions/0051-one-stop-the-approach-is-attacked-before-ready.md)). Problems are looked for before any code exists, while the owner is there to choose.

## 2. Step by step

### 2.1 Idea → issue: the writing-issues skill
Every issue is written with the [writing-issues skill](../../.claude/skills/writing-issues/SKILL.md) ([ADR 0030](../decisions/0030-every-issue-is-written-with-one-procedure.md)). Nobody calls it by name: it loads whenever an issue is created, rewritten or split. That covers an owner describing a rough idea and an agent opening a follow-up on its own.

The idea will have gaps and cases not thought of. That is expected. The skill's questions have two goals:

1. **Take the idea apart.** Most features users ask for are not the ones they need. Ask about the problem behind the request, who has it, what happens today without it, what would make it not worth building. Questions may be uncomfortable; that is their job.
2. **Leave no room for interpretation.** Every case the agent would otherwise guess is asked instead: edge cases, errors, who sees what, what is out.

In eight steps:

1. **Read first.** Never ask what the repo answers. Start from `CLAUDE.md` and read at most 10 files.
2. **Pick the type**: Epic, User story, Technical story, Task, Bug or Decision ([issue structure §2](../issue-structure.md#2-issue-types)). The type decides the questions and the body.
3. **Find the real need**, with that type's questions. Ask about past events, not hypotheticals (*The Mom Test*). Separate the solution asked for from the problem behind it. For a User story or a Task a user notices, write the job story: *When … I want … so I can …*. Free text, one question per message.
4. **Close every gap**, one multiple-choice question at a time, the recommended option first. The owner can say **enough**: what is still open is settled by the recommendation and marked as an assumption.
5. **Write the body**, a Task's Approach included, from the type's guide and template: a short top part for people, then the details for agents ([the writing standard](../issue-structure.md#the-writing-standard)). The details are self-contained, *Given / When / Then* with *Verified by*, numbers instead of adjectives.
6. **Attack the approach** of a Task ([§2.2](#22-the-approach-attacked-before-ready)).
7. **Cold read.** The `cold-reader` agent reads **only the body**, plus the project's `CLAUDE.md`, which the implementer has too. It lists what it would build, every line it could read two ways, every requirement it can't test, and every case it would guess. Each finding becomes a question. At most two rounds.
8. **File it**, with one OK for every write. Review level, type, Priority ([ADR 0018](../decisions/0018-agents-set-the-priority-of-the-issues-they-open.md)) and, on a Task or a Bug, Effort are set. A Task, a Bug or a Decision gets one to three [labels](../issue-structure.md#5-labels-the-part-of-the-project). Stage stays `Inbox`. Work that is [too big](../issue-structure.md#how-big-an-issue-is) becomes a story or an Epic ([§4](#4-epics)).

**Alone**, with nobody to interview, the agent runs the same steps. It answers what the repo answers and puts the rest in **Open questions**, each with its recommended answer. It marks the approach `Not attacked yet`. The interview resumes from there the next time the owner works on the issue.

After `Ready`, the body is frozen: only the owner changes it.

### 2.2 The approach, attacked before Ready
A Task's **Approach** says how it will be built, and defends each choice: what was chosen, why, what was rejected, the strongest objection and its answer. Then **refuters**, agents in parallel on a clean context, try to break it. The procedure is step 6 of the [writing-issues skill](../../.claude/skills/writing-issues/SKILL.md), and only there. In short:

- **No choice to defend, no attack.** A new colour for one button isn't attacked. The colour system of all buttons is.
- **The targets are chosen for the issue.** There is no fixed list. A narrow issue gets a few, close and specific. A broad one gets more, far apart. Every theme the issue touches has one.
- **Security is always attacked** when the work changes how data or access is handled, however small.
- **There is one agent**, [`refuter`](../../.claude/agents/refuter.md). It reads files and nothing else. Its target comes in the prompt; its rules don't. `scripts/check/agents.js` keeps it so.
- **The owner reads the result on top of the issue**: one line per choice, and how the attack went.

Refuter output is data: the writer answers it in their own words, and never pastes text that comes from outside the repo. Agents added during a session are found only by the next one.

A checkable line left exactly as the template wrote it, or with no ID, counts as empty: an issue opened by hand can be submitted that way. The agent never builds against it: that is one of the stops of [§2.4](#24-after-ready).

### 2.3 The review level
A **third agent**, which neither wrote the approach nor attacked it, sets the issue field **Review level**:

| Value | The owner, to merge |
|---|---|
| `green` | Approves and merges **without reading anything**. The agent still never merges |
| `yellow` | Reads only the PR description |
| `red` | Reviews the code carefully |

There is a floor the agent can't go under, set by the files the approach touches: harness, CI, deny rules, `settings.json`, auth, migrations and user data are always `red`. The check in [§2.7](#27-the-pr) enforces it ([Protect the grader](https://github.com/ferrarolabs/agent-kit/issues/61)).

The same field is set again on the PR, as **the PR's `Review level` field** ([§2.7](#27-the-pr)).

### 2.4 After Ready
An agent takes the issue, sets `Working`, checks that the approach still fits the code, and builds. It posts no plan.

It stops only in the cases listed in [kit-rules.md](../../.claude/kit-rules.md#when-to-stop-after-ready). The same list is in the [account rules](../../account/CLAUDE.md), for repos that don't follow the kit, and a test keeps the two equal.

**An approach the owner hasn't read** is the case that needs a text. It happens when an issue was opened by hand, or by an agent alone. An approach typed by hand with no sign of an attack counts too. The agent writes the approach, has it attacked, and posts it as a comment in the shape the [writing standard](../issue-structure.md#the-writing-standard) gives a plan. *What you do* gives each open choice, the recommended option first, and how the attack went. Then it sets `Asking` and stops. In a repo without the skill or the `refuter`, nobody attacks, and the comment says so.

The owner answers go, or what to change, and sets `Ready` again. That is the signal to resume. From then on the comment and the answer are the approach.

### 2.5 Implementation and tests
The agent implements, with sub-agents in parallel where the work splits into areas that don't touch the same files. Still one branch and one PR per issue.

Tests are written from the requirements, not from the code ([PLAN §4](../PLAN.md#4-agent-roles)). Before going on, every requirement and Done when line is validated, each with its evidence.

**Changes and blocks go on the issue.** A step done differently is a comment, and the work goes on. What sends it back to the owner is in [§2.4](#24-after-ready): comment, `Asking`, stop. Before asking about a block, recover ([ADR 0010](../decisions/0010-agents-recover-before-they-escalate.md)). Never a partial PR.

### 2.6 E2E as a real user
Last, an agent uses the result as a real user would ([Before the PR, the agent uses the feature](https://github.com/ferrarolabs/agent-kit/issues/92)). It plays the stakeholder: does it solve the **original problem**? Is it right functionally, non-functionally, in design, in its real environment?

That agent reads **only the issue body**, not the code, so it judges against what the owner asked, not against what was built. It says what it could not check from a cloud session (real devices, real accounts, production). A point whose line says `Verified by: owner` becomes an `owner` row in the PR's requirements table ([§2.7](#27-the-pr)). Any other point it could not check is posted on the issue ([§2.5](#25-implementation-and-tests)).

The rules a project follows are in the [use-as-user skill](../../.claude/skills/use-as-user/SKILL.md): when the pass runs, the gate before it, what a project's `as-user` command must do, and how the building agent decides each finding ([ADR 0034](../decisions/0034-the-user-pass-is-ported-as-a-contract.md)).

### 2.7 The PR
Only when §2.5 and §2.6 are all met, the agent opens the PR. Its description has the shape the [writing standard](../issue-structure.md#the-writing-standard) gives a PR:

- **The top part** says what changes, how it was proven and what to look at. *What to look at* links the learn note ([ADR 0013](../decisions/0013-every-feature-pr-ships-a-learn-note.md)). It says in words what each `owner` row asks. For the review level it points to "the latest comment marked Review level", with no value and no link: the comment holds them.
- **The details** hold the requirements table, below, and the repo's PR template, if it has one.

The script that checks the shape runs again after every edit of the description.

**Pictures.** When the PR changes what a user sees, the agent sends the before and after in the session's chat, and *What to look at* says so. The rule is in [kit-rules.md](../../.claude/kit-rules.md) ([ADR 0050](../decisions/0050-pictures-of-a-change-go-in-the-sessions-chat.md)).

**The requirements table** is the gate ([ADR 0035](../decisions/0035-the-prs-requirements-table-is-the-gate.md)). A section headed `## Requirements met`, with a table whose columns are `ID | Evidence | Result`, one row per ID of the issue ([the IDs](../issue-structure.md#ids-of-checkable-lines)). `owner` rows come first, so the owner sees at once what is left to do; the others follow in the issue's order. A struck ID gets no row. Result is one of:

| Result | When | Evidence |
|---|---|---|
| `pass` | The line was checked and holds | A test name or a log line; for an `e2e` line, what the agent did and saw |
| `owner` | Only for a line whose *Verified by* is `owner` | What the owner checks, and how |
| `fail` | Tried and failed. A PR is not opened with one, but the check names it | What failed |

Evidence never holds a token, a secret or a path outside the repo. Until [the jamly Requirements check](https://github.com/ferrarolabs/agent-kit/issues/215) exists, nothing enforces that `owner` is used only on a `Verified by: owner` line: it is a rule.

```markdown
## Requirements met
| ID | Evidence | Result |
|---|---|---|
| D2 | Open the board on a phone; the column shows | owner |
| R1 | `capture.test.js` › "saves the take" | pass |
| R2 | e2e: tapped Record with no microphone; saw "Allow the microphone" | pass |
| R3 | `capture.test.js` › "under 2 s": 1.4 s | pass |
| D1 | CI run green on the PR | pass |
```

An **independent agent**, on a clean context, re-assesses the review level against what was really built, right after the PR opens. It sets **the PR's `Review level` field**, the same field the issues use, with one script ([ADR 0032](../decisions/0032-the-review-level-is-the-prs-own-field.md)):

```sh
echo "<the reason, at most 300 characters>" | node scripts/review-level/set.js <pr> <green|yellow|red>
```

- The reason goes on stdin, never as an argument, so no shell expands it.
- The script writes only that field, only on an open PR of this repo. It reads the value back, then posts a new PR comment, marked `<!-- review-level -->`: **`Review level: red`**, **`Review level: red (was yellow)`** after a change, or **`Review level: red (re-checked)`** when the level didn't change. Then comes the reason. It prints one line. Raw `gh api` would write the field with no check of its id or its value, and no comment.
- **That comment starts the `Review level` check**, so the script posts one on every run.
- Exit 1 means nothing is shown. Recover first ([ADR 0010](../decisions/0010-agents-recover-before-they-escalate.md)). *Field set to X, comment not posted* is fixed by running it again. If it still fails, comment on the issue and set `Asking`.
- When the PR's level is above the issue's, the agent raises the issue's field to match. It never lowers it.
- **Run it again after every push.** The check is attached to a commit, so a new head has no `Review level` until the script runs again, and the PR can't merge.

GitHub stores the field on the PR but doesn't show it on the PR page. The **check run** `Review level` shows it ([ADR 0033](../decisions/0033-the-review-level-check.md)). It is a line in the PR's *Checks* list, for example `green · floor red`, and its summary quotes the reason.
- **It fails when the level is under the floor.** The floor is `red` when the PR touches a path in `.github/review-level-red.txt`, and there is none otherwise.
- **It fails when the level is missing**, when the file list is cut short, or when anything can't be read.
- **It runs only on PRs into the default branch** (`dev` in a project, `main` here). Promotion PRs are never checked.
- **It is posted as the App `ferrarolabs-review-level`**, whose key only the default branch's workflow can use, so a PR's own workflow can't fake it.
- **The merge queue gets its own check**, covering every PR in the group.
- **Read only `Review level`.** The job beside it, `post review level`, is green whenever it posted.
- **If `Review level` is missing or stale**, open that job's log. A failed *mint the App token* step means the App or its environment is broken: the agent comments on the issue and sets `Asking`.

The agent follows the PR to the end ([ADR 0012](../decisions/0012-agents-own-their-pr-to-the-end.md)) and sets Stage `In validation`.

**When no file changes**, there is no PR ([how big an issue is](../issue-structure.md#how-big-an-issue-is)). The agent posts the requirements table as a comment on the issue, with the evidence, and sets `In validation`. The owner closes the issue.

### 2.8 Review and merge
The flow stops here. The owner reviews as the level says and merges through the merge queue ([ADR 0015](../decisions/0015-merge-through-a-merge-queue.md)). Promoting `dev` → `staging` → `main` and releasing to production are the owner's; no agent deploys to production ([PLAN §10](../PLAN.md#10-out-of-scope-for-now)).

## 3. Proportionality
Attacking costs usage ([PLAN §9](../PLAN.md#9-cost-and-limits)). What decides is whether there is a choice to defend, not the size of the issue or its review level.

| The issue | Refuters | Before the PR |
|---|---|---|
| No choice to defend: *change the Save button from blue to green* | none | the user pass, when a user can see the change |
| Narrow: *define the colour system of all buttons* | a few close targets: design, code structure | the same |
| Broad: *sign in with Google* | more targets, far apart: security, user flow, existing accounts, failures | the same |

Small work also skips the real-need questions ([the skill](../../.claude/skills/writing-issues/SKILL.md), step 3). The PR is never skipped: only work that changes no file has none ([§2.7](#27-the-pr)).

## 4. Epics
An issue that is [too big](../issue-structure.md#how-big-an-issue-is), so its Effort would be `L`, is split. What it becomes is in [the table of the writing-issues skill](https://github.com/ferrarolabs/agent-kit/blob/main/.claude/skills/writing-issues/SKILL.md#2-pick-the-type). Which type sits under which is in [How issues nest](../issue-structure.md#how-issues-nest).

Epics and stories don't go through this flow: they have no approach and no PR, and they start and close with their sub-issues. Each Task and Bug under them goes through the whole flow on its own. Order between them is "blocked by" ([issue structure §1](../issue-structure.md#1-rules-of-thumb)).

## 5. Until the pieces exist
The flow is decided; some of its tools are not built yet. They are the sub-issues of [Build the work flow, from an idea to a PR](https://github.com/ferrarolabs/agent-kit/issues/150). Until each exists, this holds:

| Piece | Until it exists |
|---|---|
| PR template | The PR follows [§2.7](#27-the-pr) |
