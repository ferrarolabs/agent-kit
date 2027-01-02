# Inventory: the pilot's harness, piece by piece

Every harness piece on [jamly](https://github.com/ferrarolabs/jamly), the pilot, and in agent-kit, and where it stands in the kit ([ADR 0036](decisions/0036-the-kits-live-files-are-the-original-synced-by-pr.md)). The kit's live files are the original; the sync copies the ones listed in `kit-manifest.json`.

A harness piece is anything that shapes how agents work: rules, permissions, hooks, CI, templates, labels, conventions. Product code is not here.

**Update this file whenever a harness PR merges on jamly or a piece changes where it stands.**

## Columns
- **Scope:** *generic* (any project), *split* (a generic core plus jamly-only parts), or *jamly* (stays in jamly).
- **Proven:** the PR or issue where it was merged and, for a check, seen failing. *No* means it isn't ready for the manifest.
- **Kit:** where the piece stands in the kit ([ADR 0038](decisions/0038-the-kit-manifest-and-what-template-became.md)): *in the manifest* (a live file the sync copies), *seed* (written once, at `kit-seeds/<path>`), *dropped* (each repo keeps its own, or the org replaced it), or *manifest candidate* (not yet proven in a real repo).

**jamly follows the kit since 2026-12-26** ([jamly opts in to the kit sync](https://github.com/ferrarolabs/agent-kit/issues/234)): the kit's files arrive there [by the sync's PR](https://github.com/ferrarolabs/jamly/pull/61), and it keeps only its own rules and values.

Checked against jamly `dev` at `6ed9528` (2026-12-04). Every harness PR merged since `6e28048` is recorded or checked: [jamly#33](https://github.com/ferrarolabs/jamly/pull/33) (every force-push spelling denied, [agent-kit#121](https://github.com/ferrarolabs/agent-kit/issues/121)), [jamly#31](https://github.com/ferrarolabs/jamly/pull/31) (command log), and [jamly#44](https://github.com/ferrarolabs/jamly/pull/44) and [jamly#47](https://github.com/ferrarolabs/jamly/pull/47) (the user pass, below). [jamly#29](https://github.com/ferrarolabs/jamly/pull/29) (board doc and labels) is checked below. [jamly#36](https://github.com/ferrarolabs/jamly/pull/36) only links the kit's model policy from jamly's `CLAUDE.md`: nothing for the manifest.

## Contract and conventions

| Piece on jamly | Scope | Proven | Kit | Notes |
|---|---|---|---|---|
| `CLAUDE.md` · "Working as an agent" | split | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1), [jamly#5](https://github.com/ferrarolabs/jamly/pull/5), [jamly#14](https://github.com/ferrarolabs/jamly/pull/14), [jamly#39](https://github.com/ferrarolabs/jamly/pull/39) | `CLAUDE.md` · seed, its rules in `.claude/kit-rules.md` · in the manifest | Generic: one issue one branch one PR, labels handshake, push with the branch named, recover before you stop, plan on the issue and PR only when complete, product questions asked on the issue. jamly-only: Supabase and EAS lines |
| `CLAUDE.md` · definition of done, with who holds each line | split | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) (D44) | `CLAUDE.md` · seed, its rules in `.claude/kit-rules.md` · in the manifest | The "who holds it" column is generic; device, offline and dark lines are jamly's |
| `CLAUDE.md` · project context, five pitfalls, stack, layout | jamly | — | — | |
| `AGENTS.md` (read the Expo v57 docs) | jamly | — | — | |
| `docs/process/41-decision-log.md` + `docs/tech/adr/` convention | split | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) | `docs/decisions/README.md` · seed | Generic: big decision → ADR, never edited, superseded; small → decision log. The entries are jamly's |
| `docs/process/40-ways-of-working.md` | jamly | — | — | Solo-project rhythm. Its "Working with AI" section is already covered by the contract |
| `docs/process/42-project-board.md` | jamly | [jamly#29](https://github.com/ferrarolabs/jamly/pull/29) | — | Follows [ADR 0024](decisions/0024-the-board-on-issue-fields.md) since [jamly#50](https://github.com/ferrarolabs/jamly/pull/50). Up to date with [ADR 0007](decisions/0007-project-boards.md) and [ADR 0008](decisions/0008-numeric-priority-and-projects-from-the-template.md): Project built from the template, "Not built yet" section. It links to the generic design in [project-boards.md](project-boards.md) and only says how it applies to jamly. Nothing for the manifest: the kit has no board page for other repos |
| `docs/tech/33-conventions.md` · definition of done | split | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) | `CLAUDE.md` · seed, its rules in `.claude/kit-rules.md` · in the manifest | Same list as in `CLAUDE.md` |
| `docs/learn/<story>.md` | generic | [jamly#17](https://github.com/ferrarolabs/jamly/pull/17) ([ADR 0013](decisions/0013-every-feature-pr-ships-a-learn-note.md)) | `docs/learn/README.md` · seed | The format, not the note |

## Permissions

| Piece on jamly | Scope | Proven | Kit | Notes |
|---|---|---|---|---|
| `.claude/settings.json` · deny reading `.env` | generic | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) | `.claude/settings.json` · in the manifest | |
| `.claude/settings.json` · push deny rules for `dev`, `staging`, `main` | generic | [jamly#5](https://github.com/ferrarolabs/jamly/pull/5): 12 of 12 denied, 4 feature pushes allowed | `.claude/settings.json` · in the manifest | Branch names are the kit's default long-lived branches |
| `.claude/settings.json` · deny force-push, `rm -rf` | generic | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1); every force-push spelling in [jamly#33](https://github.com/ferrarolabs/jamly/pull/33) | `.claude/settings.json` · in the manifest | `--force*` and `-f`, before or after the remote. The probe on a copy of the template: 16 of 19 before the port, 19 of 19 after |
| `.claude/settings.json` · ask before editing workflows | generic | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) | `.claude/settings.json` · in the manifest | |
| `.claude/settings.json` · deny Supabase and EAS writes, ask on `config.toml` and `eas.json` | jamly | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) (D42) | — | The pattern is generic: deny the project's irreversible commands |
| `.claude/settings.json` · allow npm checks, Expo plugin | jamly | — | — | |
| Deny-rule probe | generic | [jamly#5](https://github.com/ferrarolabs/jamly/pull/5); rebuilt and seen failing in [Probe for deny rules as a reusable Sensor](https://github.com/ferrarolabs/agent-kit/issues/2) | `scripts/probe/` · in the manifest, less `account-floor.json` | The first script was never committed. The rebuild lives in the kit: it runs from the kit against any project ([README](../scripts/probe/README.md)) |

## CI and GitHub

| Piece on jamly | Scope | Proven | Kit | Notes |
|---|---|---|---|---|
| `.github/workflows/ci.yml` | split | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1), [jamly#15](https://github.com/ferrarolabs/jamly/pull/15) (fails on format, D50), [jamly#38](https://github.com/ferrarolabs/jamly/pull/38) (`merge_group`) | dropped: each repo keeps its own CI | Generic shape: on PRs, on pushes to long-lived branches and on `merge_group` (the merge queue, [ADR 0015](decisions/0015-merge-through-a-merge-queue.md)); typecheck, lint, format, test. The npm commands are the project's |
| `.github/ISSUE_TEMPLATE/feature.yml` | split | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) (D45) | replaced by six Markdown templates, one per type ([ADR 0044](decisions/0044-one-guide-and-one-template-per-issue-type.md)), now [in the manifest](#built-in-the-kit-first) | Generic: why, acceptance criteria, out of scope, tests, decisions taken, data changes, manual check. jamly-only: story IDs, musician wording |
| `.github/ISSUE_TEMPLATE/bug.yml` | split | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) | replaced by six Markdown templates, one per type ([ADR 0044](decisions/0044-one-guide-and-one-template-per-issue-type.md)), now [in the manifest](#built-in-the-kit-first) | Generic except the platform list |
| `.github/labels.yml` · `type:*`, `area:harness` | generic | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) (D46), [jamly#41](https://github.com/ferrarolabs/jamly/pull/41) (D60) | dropped: issue types and fields replaced labels | jamly#41 drops `agent:*`, `needs:*`, `epic:*` and `type:audit`: the handshake is Stage ([ADR 0022](decisions/0022-issue-structure-types-and-fields.md)). agent-kit's templates set the type now ([ADR 0044](decisions/0044-one-guide-and-one-template-per-issue-type.md)); jamly's forms still use `type:*` |
| `.github/labels.yml` · `needs:device-check` | — | [jamly#1](https://github.com/ferrarolabs/jamly/pull/1) | — | Dropped in [jamly#41](https://github.com/ferrarolabs/jamly/pull/41): a device check is one reason for Stage `In validation` ([issue-structure.md §3](issue-structure.md#3-issue-fields)) |
| `.github/labels.yml` · `priority:*` | — | [jamly#29](https://github.com/ferrarolabs/jamly/pull/29) | — | Removed from jamly: Priority is an org number field ([ADR 0008](decisions/0008-numeric-priority-and-projects-from-the-template.md)). The kit's `.github/labels.yml` never had them |
| `.github/labels.yml` · `epic:*` | — | — | — | Dropped in [jamly#41](https://github.com/ferrarolabs/jamly/pull/41): an epic is an Epic issue |
| `.github/project-extra-views.json` | jamly | [jamly#11](https://github.com/ferrarolabs/jamly/pull/11) | — | The mechanism (`build-project.js --extra`) is already in the kit |
| Branch rulesets on `dev`, `staging`, `main` | generic | [jamly#2](https://github.com/ferrarolabs/jamly/issues/2) | the sync, for the default branch | Not a file: the sync creates the ruleset `kit: default branch` in every public opted-in repo ([ADR 0040](decisions/0040-the-kit-sync-protects-public-agentic-repos.md)). jamly keeps its own too, which also covers `staging` and `main` |
| `.github/workflows/requirements.yml` and `scripts/requirements/` (the `Requirements` check) | generic | [jamly#48](https://github.com/ferrarolabs/jamly/pull/48) (D64). On PRs it can't start: GitHub blocks its trigger on public repos ([its issue](https://github.com/ferrarolabs/agent-kit/issues/215)) | dropped: not in the kit until [its port](https://github.com/ferrarolabs/agent-kit/issues/216) | Postponed by Elia, 2026-12-25. It isn't a required check on jamly |

## Hooks

| Piece on jamly | Scope | Proven | Kit | Notes |
|---|---|---|---|---|
| `.claude/hooks/command-log.js` + its test, the `hooks` block in `.claude/settings.json`, `.claude/logs/` gitignored | generic | [jamly#31](https://github.com/ferrarolabs/jamly/pull/31): a real session logged ok, failed, denied and redacted commands, and upserted the comment; each of the 11 redaction patterns seen failing (D58) | `.claude/hooks/command-log.js` · in the manifest, held back: no repo gets it yet | The kit's test uses `node:test`, jamly's uses Jest ([ADR 0020](decisions/0020-template-hooks-tested-with-node-test.md)). Same cases. Comment examples made generic. In the kit since ADR 0038: the log folder ignores itself, the comment id is stored with its issue (no list call per Stop), `cwd` is relative, logs are pruned after 14 days, the trim is one pass. Runs in agent-kit; in the manifest's `held` list, so not synced before a per-repo switch exists |

## User pass

The pass before a PR with a user-visible change: a separate agent that read only the issue uses it in the running app ([ADR 0034](decisions/0034-the-user-pass-is-ported-as-a-contract.md)). The kit holds the contract, not the tech: the rules, the declared file and what a project's `as-user` command must do. Each project writes its own tools; jamly's are the references.

| Piece on jamly | Scope | Proven | Kit | Notes |
|---|---|---|---|---|
| `.claude/skills/use-as-user/SKILL.md` | split | [jamly#47](https://github.com/ferrarolabs/jamly/pull/47) (D63): three planted bugs found on the third brief revision, and a clean run | `.claude/skills/use-as-user/SKILL.md` · in the manifest | Generic: when, the gate, the contract, start a pass, read the result, decide each finding, re-runs, before posting, the PR. jamly-only: its command, folders, owner, and the "no band" order, now in the declared file. New in the kit: the gate on a proven guard, and screenshots always looked at before posting (Elia, on [issue 209](https://github.com/ferrarolabs/agent-kit/issues/209)) |
| `.claude/skills/use-as-user/pass-agent.md` | split | [jamly#47](https://github.com/ferrarolabs/jamly/pull/47) | `.claude/skills/use-as-user/pass-agent.md` · in the manifest | Tool calls became the declared helpers, by role. jamly's quirks (one theme, "no band" first) go in the declared file's `notes` |
| `.claude/agents/use-as-user-pass.md` | generic | [jamly#47](https://github.com/ferrarolabs/jamly/pull/47) | `.claude/agents/use-as-user-pass.md` · in the manifest | Same tools and model, checked exactly by `scripts/check/manifest.js` |
| `e2e/viewports.json` | split | [jamly#44](https://github.com/ferrarolabs/jamly/pull/44) | `.claude/use-as-user.json` · seed | The kit's declared file holds every project value, not only the viewports. jamly moved to it in [jamly#60](https://github.com/ferrarolabs/jamly/pull/60) and `e2e/viewports.json` is gone. The proof on the running app is in [jamly runs the user pass from the kit's declared file](https://github.com/ferrarolabs/agent-kit/issues/210) |
| `scripts/as-user.js` and `e2e/fixtures.ts` (the `as-user` command) | jamly | [jamly#44](https://github.com/ferrarolabs/jamly/pull/44) | — | Web build, Supabase test account, Playwright. The kit states what the command must do ([the contract](../.claude/skills/use-as-user/SKILL.md#3-the-as-user-contract)); reference: [as-user.js](https://github.com/ferrarolabs/jamly/blob/6ed9528be74efd5957ef2ae195b04026bf6968c1/scripts/as-user.js) |
| `.claude/hooks/use-as-user-guard.js` + its test | jamly | [jamly#47](https://github.com/ferrarolabs/jamly/pull/47): the live probe showed frontmatter hooks skipped under `claude -p`, so it is keyed on `agent_type` in `settings.json` | — | Its paths, command and spec scan are jamly's, and a generic guard is proven nowhere (ADR 0001). The skill says what a guard must enforce and gates the pass on one. Reference: [use-as-user-guard.js](https://github.com/ferrarolabs/jamly/blob/6ed9528be74efd5957ef2ae195b04026bf6968c1/.claude/hooks/use-as-user-guard.js) |
| `.claude/skills/use-as-user/check-post.js` + its test | jamly | [jamly#47](https://github.com/ferrarolabs/jamly/pull/47) | — | Its secret patterns are jamly's. The declared file names a project's own `postCheck`. Reference: [check-post.js](https://github.com/ferrarolabs/jamly/blob/6ed9528be74efd5957ef2ae195b04026bf6968c1/.claude/skills/use-as-user/check-post.js) |

## Built in the kit first
A piece built in agent-kit, because agent-kit is the real project that proves it. The kit holds the original; jamly gets a copy by PR, through the sync ([ADR 0030](decisions/0030-every-issue-is-written-with-one-procedure.md), ADR 0036).

| Piece in agent-kit | Scope | Proven | On jamly | Kit | Notes |
|---|---|---|---|---|---|
| `.claude/agents/refuter.md` and `scripts/check/agents.js` | generic | [Issues say how the work is built, attacked before Ready](https://github.com/ferrarolabs/agent-kit/issues/174) | the agent, through the sync; the check stays here | `.claude/agents/` · in the manifest | Every approach with a choice to defend goes through it ([ADR 0051](decisions/0051-one-stop-the-approach-is-attacked-before-ready.md)). The check keeps it alone, read-only and with its rules |
| `scripts/kit-sync/` and `.github/workflows/kit-sync.yml` | agent-kit only | Live, in [The kit sync proven live, on a sandbox repo](https://github.com/ferrarolabs/agent-kit/issues/239) | never | not in the manifest | Carries the manifest to every opted-in repo ([ADR 0039](decisions/0039-how-the-kit-sync-works.md)) and protects the public ones ([ADR 0040](decisions/0040-the-kit-sync-protects-public-agentic-repos.md), run live in [its proof on the sandbox repo](https://github.com/ferrarolabs/agent-kit/issues/245)). Its key is agent-kit's |
| `scripts/maintain/`, `.github/workflows/maintain.yml` and `maintain-clock.yml` | agent-kit only | Live since 2026-12-27 | never | not in the manifest | Keeps the issues of every org repo tidy ([ADR 0042](decisions/0042-the-maintenance-job.md)). One job serves the whole org, so no repo needs a copy |
| `scripts/labels/` | agent-kit only | [Every repo has the 13 labels and no other](https://github.com/ferrarolabs/agent-kit/issues/279) | never | not in the manifest | Gives one repo the org's labels and no other, once, after saving who had what ([ADR 0048](decisions/0048-the-labels-are-set-once-by-a-script.md)). Run from agent-kit for any repo |
| `.claude/skills/writing-issues/` and `.claude/agents/cold-reader.md` | generic | [Spec skill: turn an idea into a complete issue](https://github.com/ferrarolabs/agent-kit/issues/151) | through the sync | `.claude/skills/`, `.claude/agents/` · in the manifest | Every issue is written with it. Its templates, and the guide of each type in `types/`, are tested against [the body of each type](issue-structure.md#the-body-of-each-type). Its `check-text.js` checks the shape of every text before it is posted ([ADR 0043](decisions/0043-every-text-has-a-part-for-people.md)) |
| `.github/ISSUE_TEMPLATE/`: `epic.md`, `user-story.md`, `technical-story.md`, `task.md`, `bug.md`, `decision.md` | generic | [One GitHub issue template for each issue type](https://github.com/ferrarolabs/agent-kit/issues/147): Elia saw the six work on agent-kit's "New issue" page, 2027-01-01 | through the sync, beside its two old forms until [they are removed](https://github.com/ferrarolabs/jamly/issues/67) | `.github/ISSUE_TEMPLATE/` · in the manifest, one line each | Synced since [Every project gets the six issue templates](https://github.com/ferrarolabs/agent-kit/issues/274). `config.yml` stays each repo's own. The check that they equal the skill's stays here ([ADR 0044](decisions/0044-one-guide-and-one-template-per-issue-type.md)) |

## Not on jamly yet

Skills, subagents, the other hooks and `docs/progress.md`. They are Phase 2 and 3. Each gets a row here when its first PR merges on jamly.

Screen capture ([scripts/screens/](../scripts/screens/capture.js)) runs from the kit against a project's web build, like the probe. It was tried on jamly `dev` at `35b6077` from the kit and is not in the manifest. It gets a row here when a jamly issue or PR uses it.
