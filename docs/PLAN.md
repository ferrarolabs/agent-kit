# Plan — agent-kit

> Living document. It describes **where we want to end up**. What to do and in which order lives in [ROADMAP.md](ROADMAP.md); why each choice was made lives in [decisions/](decisions/).

## 1. Goal

A reusable agentic system that lets me build my projects with Claude Code agents that work **on their own, for long stretches** (12–24 hours without me looking), while I only own:

- **product decisions**: what to build and why;
- **architectural decisions**: how the system is shaped and which trade-offs we accept;
- **approval**: merging PRs by looking at tests and behaviour, not at every line.

I own the feature, not every line of code. To understand what the agents write, every feature produces a learning note (`docs/learn/`). Until the explainer exists, the implementing agent writes it in the feature's PR (ADR 0013).

The system is **opt-in**: in any repo I can keep working by hand or in chat. Agents work only when I ask them to, or when I've switched on an automation for that repo.

### How I know it works

1. I write an issue, put my phone away, and the next day there's a PR with green CI that meets the definition of done.
2. If I run out of usage halfway through, the work resumes on its own after the reset, from where it stopped.
3. A new project is set up with the kit in under 30 minutes.
4. When an agent gets something wrong, the fix becomes a rule, a hook or a test in the kit, and the mistake doesn't repeat in any project.

## 2. Principles

Taken from the *Harness Engineering* method (Alexio Cassani, Codemotion 2026) and adapted.

1. **Agent = Model + Harness.** I don't control the model; I control everything else. The work is on the harness.
2. **State lives in the repo, not in the session.** Spec and approach live on the issue (ADR 0023, ADR 0051); progress and decisions are committed files. A session can die at any moment without losing anything.
3. **Irreversible → boundary, not instruction.** A sentence in `CLAUDE.md` only raises a probability. What can't be undone is prevented by permissions, sandboxing and branch protection.
4. **The definition of done is enforced, not just stated.** The contract states it, a skill runs it, a Stop hook refuses to finish until it passes.
5. **Evidence, not verdicts.** When a check fails, the agent gets the real error output back.
6. **Every check must be seen failing.** A check never seen red may not be wired up at all.
7. **Agents propose, I decide.** No agent merges to a protected branch or changes the architecture on its own.
8. **Short contract.** `CLAUDE.md` holds only what the code can't say: pitfalls, reasons, the right commands, the definition of done.
9. **Build bottom-up.** Use it on a real repo first (agent-kit or jamly), then it enters the kit's manifest (ADR 0036).
10. **Everything in a repo is in English.** Code, docs, decisions, issues, PRs and commit messages. The apps themselves can be in any language.

## 3. Architecture: three levels

The technical constraint that shapes everything: **a cloud session sees only what is committed to the repo, plus the skills enabled on my claude.ai account.** My machine's configuration (`~/.claude/`) doesn't reach the cloud on its own, and plugins declared in the repo aren't installed in cloud sessions. The one exception is the account layer: the cloud environment's setup script runs `account/install.sh`, which installs the always-on rules as `~/.claude/CLAUDE.md` (ADR 0010) and the deny floor as `~/.claude/settings.json` (ADR 0017).

| Level | Where it lives | What it holds | Applies to |
|---|---|---|---|
| **Account** | Skills on my claude.ai account | The *method* that needs no repo: implementing an issue, critiquing, explaining, resuming work | Every cloud session, on every repo |
| **Account rules** | `account/CLAUDE.md`, installed as `~/.claude/CLAUDE.md` by the setup script and on my machine | Rules that hold everywhere, always on (a skill only loads when it matches) | Every session, cloud or local, on every repo |
| **Account deny floor** | `account/settings.json` and its SessionStart hook, installed in `~/.claude/` | The generic denies, and a warning when a project's own rules didn't load | Every session, wherever it starts |
| **Kit** | This repo's live files, synced into opted-in repos by PR | Roles (subagents), hooks, permissions, the shared rules (`.claude/kit-rules.md`), the review-level check, the skills everyone on a repo must use, such as writing issues (ADR 0030), and seeds written once: a `CLAUDE.md` skeleton, the ADR and learn-note READMEs ([ADR 0038](decisions/0038-the-kit-manifest-and-what-template-became.md)). Issue forms live in the org's `.github`; each repo keeps its own CI | Every project that adopts it |
| **Project** | The project's repo | Project-specific `CLAUDE.md`, architectural decisions, `progress.md`, `docs/learn/` | That project only |

The kit is distributed like a library: **this repo's live files are the original**, each opted-in repo holds a **copy** (ADR 0036). A repo opts in through the org custom property `harness` = `agentic`, which only the org can set. The sync acts as the App `ferrarolabs-agent`, whose key stays in agent-kit; only the Review-level App's key is copied into repos ([ADR 0037](decisions/0037-two-apps-split-by-where-the-key-lives.md)). A sync in this repo opens one PR in each opted-in repo with the files listed in `kit-manifest.json` and the seeds a repo lacks, and in public repos it creates the ruleset and the environment the Review level check needs ([ADR 0040](decisions/0040-the-kit-sync-protects-public-agentic-repos.md)); the first PR is the repo's bootstrap. A file in the manifest's `held` list reaches no repo yet ([ADR 0039](decisions/0039-how-the-kit-sync-works.md)). Each repo needs its own copy because a cloud session clones only the repo it works on. The sync updates the kit's files without touching the project's own. [inventory.md](inventory.md) tracks every piece. No git submodules.

### Final layout of this repo

```text
agent-kit/
├── CLAUDE.md                 # how to work on this repo
├── .claude/                  # agent-kit's own harness; its skills/ and agents/ hold originals built here (ADR 0030, ADR 0031)
├── docs/
│   ├── PLAN.md               # this file
│   ├── ROADMAP.md            # phases and checklists
│   ├── inventory.md          # every harness piece and where it stands
│   └── decisions/            # the kit's ADRs
├── kit-manifest.json         # the live files the sync copies, and the seeds it writes once (ADR 0038)
├── kit-seeds/                # each seed's content, at its target path: CLAUDE.md, docs/decisions/README.md…
├── .claude/kit-rules.md      # the rules every repo shares, imported by each CLAUDE.md (ADR 0038)
├── .github/workflows/        # CI; kit-*.yml are synced, except kit-sync.yml, which runs the sync (ADR 0039)
├── account/
│   ├── CLAUDE.md             # always-on rules, installed as ~/.claude/CLAUDE.md
│   ├── settings.json         # deny floor + SessionStart hook, as ~/.claude/settings.json
│   ├── hooks/                # account-level hooks
│   ├── merge-settings.js     # merges the floor into an existing settings.json
│   └── install.sh            # installs the three into ~/.claude, merging settings.json
├── account-skills/           # sources of the skills to enable on the account
├── evals/                    # tests for the harness itself
└── scripts/                  # checks, the probe, the review level
```

## 4. Agent roles

| Role | When it works | What it produces | What it can't do |
|---|---|---|---|
| **Spec writer** | When I ask | An issue from my idea, after questioning me one question at a time: problem, goal, requirements, out of scope, Done when | Make product decisions for me |
| **Planner** | While the issue is written | The issue's approach: how it is built, each choice and why ([ADR 0051](decisions/0051-one-stop-the-approach-is-attacked-before-ready.md)) | Write code |
| **Refuters** | On the approach, before I say `Ready`, in parallel. Chosen for each issue, none when there is no choice to defend | Objections with evidence, each on one target | Write the approach |
| **Review judge** | On the approach, and again on the PR | The review level: green, yellow or red, never under the floor for the files touched | Merge, or judge its own work |
| **Implementer** | After `Ready` | Code + tests on a branch, small commits, `progress.md` kept current | Merge, touch secrets or deployments |
| **Critic** | Before the PR | Concrete objections to the implementer's work, on a clean context | Change the code |
| **Test writer** | Alongside the implementer | Tests anchored to the acceptance criteria, not to the code written | Weaken existing tests |
| **Explainer** | When a feature is closed | `docs/learn/<feature>.md`: structure, framework concepts, alternatives rejected, where to look in the code | — |
| **Codebase auditor** | Weekly, one theme at a time | At most 3–5 `audit` issues with evidence and a proposal, never duplicating issues already open or rejected | Fix things directly |

## 5. The flow of a feature

```text
idea → [spec writer ⇄ me] → [planner ⇄ refuters] → issue with its approach + review level ──(I say Ready)──▶
[implementer + test writer] ⇄ hooks/CI ⇄ [critic] → e2e as a user → complete, green PR ──(I merge)──▶
[explainer] → docs/learn
```

I step in at three points: **I answer the spec writer's questions**, **I approve the issue**, which says what and how, and **I merge**, reading as much as the review level says. Everything else runs on its own. Blockers are comments on the issue, and an approach I haven't read stops the agent until I do; a PR arrives only when the work is complete (ADR 0023, ADR 0051). The whole flow is in [guides/work-flow.md](guides/work-flow.md).

## 6. Long autonomy and resuming after limits

Goal: the feature moves forward for 12–24 hours without me, including across a usage limit.

- **State in a file:** `docs/progress.md` says which issue is in progress, what's done, what's left, the next step and any blockers. It's updated after every completed step, with a commit.
- **Small, frequent commits:** saved work is work pushed to the branch.
- **Automatic resume:** a cloud scheduled task runs at regular intervals with the instruction "resume from `progress.md`". When I'm out of usage, runs are rejected until the reset; the first one after the reset picks up from the saved point.
- **Idempotence:** resuming twice must do no harm. If the work is already done, or blocked waiting for me, the resume does nothing.
- **Asking for help:** if the agent is blocked on a decision of mine, it writes it in `progress.md`, comments on the issue with the problem and the one thing I must do, and stops. It never opens a partial PR to ask (ADR 0023).

## 7. Boundaries

| Ring | What it prevents |
|---|---|
| **Permissions** (the repo's `.claude/settings.json`) | Reading `.env` and secrets, destructive commands (`rm -rf`, `git push --force`), changing deploy and CI config without asking |
| **Cloud environment** | Network limited to the domains needed; keys stored as network secrets, which the agent uses without seeing; no production credentials |
| **GitHub** | Protected branches: changes land only through a PR with green CI and my approval |
| **Hooks** | A Stop gate on the definition of done; a pre-action gate on dangerous commands |

Branch protection is the real safety net: it doesn't depend on how the agent behaves. Deny rules are a guardrail: they match the command text an agent usually writes, not every way of running a program.

## 8. Harness matrix: target state

Five components by four roles. This is the grid the kit must fill by the end; the current state is checked at every phase.

| | Guide | Sensor | Boundary | Record |
|---|---|---|---|---|
| **Context** | Short `CLAUDE.md`, definition of done | "run the checks before saying done" | Paths and secrets kept out of context | Session transcripts |
| **Tools** | Skills with precise descriptions | Tool errors that explain how to retry | Allow/deny per tool | Tool-call log |
| **Infrastructure** | Cloud environment setup script | Runnable tests, lint, typecheck | Limited network, no production credentials | Branches and commits as snapshots |
| **Orchestration** | Role definitions | Critic and auditor on a clean context | Tools scoped per role | `progress.md` and plans as handoff |
| **Hooks** | SessionStart injecting the current state | PostToolUse: format and lint | PreToolUse: gate on dangerous commands | Command log keyed by session |

## 9. Cost and limits

Cloud sessions draw on the same plan budget (5-hour window + weekly cap), in proportion to how many run at once. So:

- realistic parallelism: **2–3 sessions**, not ten;
- agent teams only for review and debate, not routine implementation;
- weekly auditor, not daily;
- every automation has a deliberate interval, not "as often as possible".

## 10. Out of scope (for now)

- A graphical "isometric agents" view: the system first, the visualisation maybe later. The session list on claude.ai/code and the app's notifications are enough to see who needs me.
- Agents deploying to production.
- Using the company laptop or network: the kit lives only on personal accounts and machines.

## 11. Open questions

To be settled along the way; each becomes an ADR:

- Reference test stack for frontend projects (Vitest + Playwright? jamly uses Jest + jest-expo).
- How often the resume scheduled task runs (every 1 or 2 hours?).
- How "I need you" reaches me (issue, PR comment, app notification).
- Which skills live at account level and which stay in the kit.
