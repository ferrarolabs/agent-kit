# Harness matrix

The harness of [jamly](https://github.com/ferrarolabs/jamly) and agent-kit, read through the 5×4 grid of the Harness Engineering workshop (FairMind, [he-workshop](https://github.com/FairMind-Gen-AI-Studio/he-workshop)). Built for [Diagnose the harness with the 5×4 matrix](https://github.com/ferrarolabs/agent-kit/issues/56).

**Re-run it at the end of every phase**, and update it in the PR that closes the phase.

Checked on 2027-01-01, at the end of Phase 1, against agent-kit `main` at `a124bc6` and jamly `dev` at `b3cf638`. The first run was on 2026-11-02.

**What changed since the first run.** *Orchestration · Sensor* and *Hooks · Boundary* are no longer empty, each only in part. *Orchestration · Boundary* now has tool limits on every subagent. The top three gaps are the same: no Phase 2 piece was built.

## How to read it

- **Rows** are the five components: system prompt and context, tools, infrastructure, orchestration, hooks.
- **Columns** are the four roles. A **Guide** steers the agent before it acts. A **Sensor** tells it, or Elia, that something is wrong. A **Boundary** makes the wrong thing impossible. A **Record** keeps what happened after the session is gone.
- Each artefact sits in **one** cell. It is marked **C** (computational: code decides, the same way every time) or **I** (inferential: a model reads it and may not follow it).
- Only deliberate artefacts count. A platform default that nobody chose (git history, Actions logs) is not in the grid.
- **J** is jamly, **K** is agent-kit, **T** is the kit's manifest, the live files and seeds the sync copies into each repo (`kit-manifest.json`, [ADR 0038](decisions/0038-the-kit-manifest-and-what-template-became.md)), **A** is the account layer (`account/`, installed in `~/.claude/`).
- An empty cell is a **decision** when a written choice leaves it empty, and an **accident** otherwise. A gap with an open issue but no decision is still an accident: the issue plans the fix, it doesn't choose the gap.

## The grid

| Component | Guide | Sensor | Boundary | Record |
|---|---|---|---|---|
| **System prompt and context** | `CLAUDE.md` in J and K, `.claude/kit-rules.md` and the seed `CLAUDE.md` in T (I). `account/CLAUDE.md` (I). J `AGENTS.md`: read the Expo v57 docs (I). `PLAN.md`, `ROADMAP.md` (I). J product and tech docs: vision, scope, conventions, domain model (I) | *Empty: accident* | *Empty: decision* (principle 3: an instruction only raises a probability) | ADRs in K and J, J decision log (I). `docs/learn/` notes in K and J (I). [inventory.md](inventory.md) (I) |
| **Tools** | J `allow` list for the checks: `npm run typecheck`, `lint`, `test`, `format` (C). J Expo plugin enabled (I) | J `typecheck`, `lint`, `format:check`, `test` (C). K [scripts/check/](../scripts/check/check-links.js): links, manifest, agents, issue bodies (C). K and T `check-text.js`: the shape of a text before it is posted (C). Deny-rule probe, [scripts/probe/](../scripts/probe/README.md) (C). `build-project.js --check` (C) | Deny rules in J, K and T `.claude/settings.json`: secrets, push to long-lived branches, force-push, `rm -rf`; J also Supabase writes and EAS (C). Ask rules: workflows, J `config.toml` and `eas.json` (C). A deny floor in `account/settings.json` (C) | *Empty: decision* (tool use is recorded by a hook, the command log) |
| **Infrastructure** | Cloud environments with a setup script that installs the account layer ([guide](guides/cloud-environment-for-agent-kit.md)) (C). J's live Supabase URL, publishable key and test account, for agent tests (ADR 0016) (C) | CI on GitHub Actions in J and K: on PRs and on long-lived branches (C). K and J CI on `merge_group` (C). K nightly board sync, with a report issue when a board drifts (C). J `Requirements` check: built, [doesn't work yet](https://github.com/ferrarolabs/agent-kit/issues/215), blocks nothing | Rulesets on `dev`, `staging`, `main`: PR and green CI required (C). `Review level` check required on K `main` and J `dev`: a PR under the floor of its files can't merge (C). Merge queue in K and J (C, [not yet seen failing](https://github.com/ferrarolabs/agent-kit/issues/286)). The org token only in environments: for `main`, or for a branch run Elia approves (C). Network allowlist per environment (C). No Supabase secret key in any cloud environment (C). One repo per session on the agent-kit environment (C) | *Empty: accident* |
| **Orchestration** | Six issue templates, one per type, and the `writing-issues` skill, in K and T (I). The [work flow](guides/work-flow.md) (I). One set of 13 labels; the handshake is the Stage issue field (I). Project template spec and `build-project.js` (C). Numeric Priority field (ADR 0008, ADR 0018) (I) | The refuter and the cold reader, in K and T: they read an issue and its approach, not a diff (I). The user pass, J and T: an agent uses the change knowing only the issue (I). *No critic of the diff: accident* | Labels and fields settable only by collaborators, on public repos (C). Every subagent has a list of the tools it may use, checked by `scripts/check/agents.js` and `manifest.js` (C) | `ROADMAP.md` checklists (I). Issue and PR comments the agent writes: what it tried, why it stopped (I) |
| **Hooks** | A `SessionStart` hook, `project-rules-check.js`: says when a session's project rules didn't load (C trigger, I message) | *Empty: accident* | J `use-as-user-guard.js`: what the user-pass agent may run and write (C). *Nothing for the building agent: accident* | Command log, `command-log.js` in J and K, held back from T: every Bash command, its outcome and the loaded settings, as one comment per session on the branch's issue (C) |

## Read by column

**Guide.** The fullest column, and almost all inferential. Every rule an agent must follow is a sentence it may skip. That is fine for style and scope. It is not fine for anything the next three columns don't back up.

**Sensor.** Every computational sensor is a tool the agent *may* run, or CI, which runs *after* the push. Nothing in the session makes the agent look before it says "done". No sensor runs on its own inside a session: `project-rules-check.js` warns about settings, it does not check work.

**Boundary.** Strong where it was probed: pushes to long-lived branches (19 of 19 in the probe), secrets, `rm -rf`, merges without green CI. Since the first run, the review level is one too: a PR that touches the harness can't merge as green. Weak in two places. Deny rules match a command's prefix, so a different spelling of the same command passes: `npx --yes supabase db push` does not start with `npx supabase db push` (by the prefix rule; not probed yet). And nothing stops an agent from editing the checks that judge it: tests, lint config, hook scripts. Only workflow files ask first. In agent-kit and jamly such an edit to the harness raises the PR's floor to red, so Elia reads it; an edit to an app's own tests doesn't.

**Record.** Decisions and commands are recorded. What the agent was doing, how far it got, and what it cost are not: there is no `docs/progress.md` and no usage or telemetry record. A session that dies leaves its commands, not its plan.

## Empty cells

| Cell | Kind | Why it is empty | What passes while it is | Issue |
|---|---|---|---|---|
| Hooks · Sensor | accident | No Stop or PostToolUse hook yet | An agent ends a session, or says "done", with red tests, lint, format or typecheck. Only CI finds it, after the push and a round trip to Elia | [Stop hook](https://github.com/ferrarolabs/agent-kit/issues/30), [verify-done skill](https://github.com/ferrarolabs/agent-kit/issues/29), [PostToolUse format and lint](https://github.com/ferrarolabs/agent-kit/issues/31) |
| Hooks · Boundary (in part) | accident | For the building agent, boundaries are prefix deny rules only | An agent weakens a test or a lint rule to get green, and CI agrees. A respelled irreversible command reaches the deny list's blind side; in the cloud the missing credentials still stop Supabase, on a laptop they don't | [Protect the grader](https://github.com/ferrarolabs/agent-kit/issues/61), [PreToolUse gates as default-deny classifiers](https://github.com/ferrarolabs/agent-kit/issues/59) |
| Orchestration · Sensor (in part) | accident | The refuters judge the approach and the user pass judges the running app. No critic reads the diff | A diff that passes CI but misses the spec, or adds scope, reaches Elia's review. He is the only reader of intent | [critic subagent](https://github.com/ferrarolabs/agent-kit/issues/32) |
| Orchestration · Record (in part) | accident | No `progress.md` convention | A session that dies mid-issue leaves no plan or next step. The next one starts over | [docs/progress.md convention](https://github.com/ferrarolabs/agent-kit/issues/35) |
| Infrastructure · Record | accident | No usage or telemetry export | Cost per issue and time waited on Elia are unknown, so the board can't show them | [Usage ledger](https://github.com/ferrarolabs/agent-kit/issues/33), [Telemetry](https://github.com/ferrarolabs/agent-kit/issues/63) |
| Context · Sensor | accident | Nothing compares the docs with the repo | `CLAUDE.md` or `PLAN.md` drifts from the code; agents follow the stale text. Today only the definition of done asks a human to check | — |
| Context · Boundary | decision | Principle 3 in [PLAN.md](PLAN.md): context only guides | — | — |
| Tools · Record | decision | The command log, a hook, records tool use | — | — |

## Top three gaps by risk

1. **Hooks · Sensor: red work can be called done.** The Phase 2 exit criterion is exactly this gap. It is the cheapest to close and the one that costs Elia a round trip every time it lets something through. [Stop hook](https://github.com/ferrarolabs/agent-kit/issues/30) and [verify-done skill](https://github.com/ferrarolabs/agent-kit/issues/29).
2. **Hooks · Boundary: the agent can edit its own grader.** Once the Stop hook exists, the easiest way to pass it is to change what it runs. Closing gap 1 without this one moves the hole. [Protect the grader](https://github.com/ferrarolabs/agent-kit/issues/61), then [PreToolUse gates](https://github.com/ferrarolabs/agent-kit/issues/59) for respelled irreversible commands.
3. **Orchestration · Sensor: nobody checks the diff against the spec.** CI says the code works; nothing says it is the code the issue asked for. [critic subagent](https://github.com/ferrarolabs/agent-kit/issues/32).

The context sensor has no issue. It is ranked below these three: drift makes agents slower and wrong in small ways, and Elia's review sees it. It gets an issue if a later run of this matrix finds a mistake it would have caught.
