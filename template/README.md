# template/

This is where the files the kit copies into every project go: `.claude/` (permissions, hooks, agents, skills, rules), `.github/` (issue templates, CI), a `CLAUDE.md` skeleton and the `docs/` folders.

Only what has worked on jamly goes in. Pieces are ported at every harness merge on jamly, and [docs/inventory.md](../docs/inventory.md) says where each one stands ([ADR 0014](../docs/decisions/0014-kit-aligned-at-every-harness-merge.md)). Each file here links the PR or issue where it was proven. The planned layout is in [PLAN.md](../docs/PLAN.md#final-layout-of-this-repo).

Until `sync-kit` exists, jamly holds the original. Don't change a file here directly: port the change from jamly.

## What's here, and where it was proven

| File | Proven | Notes |
|---|---|---|
| `CLAUDE.md.template` | [jamly PR 1](https://github.com/ferrarolabs/jamly/pull/1), [jamly PR 5](https://github.com/ferrarolabs/jamly/pull/5), [jamly PR 14](https://github.com/ferrarolabs/jamly/pull/14) | "Working as an agent" and the definition of done with who holds each line |
| `.claude/settings.json` | [jamly PR 1](https://github.com/ferrarolabs/jamly/pull/1), [jamly PR 5](https://github.com/ferrarolabs/jamly/pull/5) | Deny secrets, force-push, pushes to `dev`/`staging`/`main`, `rm -rf`; ask before editing workflows. A project adds its own irreversible commands. Every force-push spelling is denied ([jamly PR 33](https://github.com/ferrarolabs/jamly/pull/33)). Run the [deny-rule probe](../scripts/probe/README.md) after any change |
| `.claude/hooks/command-log.js`, `command-log.test.js`, the `hooks` block in `.claude/settings.json`, `.gitignore` | [jamly PR 31](https://github.com/ferrarolabs/jamly/pull/31) | Command log: every Bash command, its outcome, and the settings the session loaded, upserted as one comment per session on the issue named by the branch. Needs `gh` with a token that can comment. Test with `node --test .claude/hooks/*.test.js`; a Jest project adds `/.claude/` to `testPathIgnorePatterns` (ADR 0020) |
| `.github/workflows/ci.yml` | [jamly PR 1](https://github.com/ferrarolabs/jamly/pull/1), [jamly PR 15](https://github.com/ferrarolabs/jamly/pull/15) | Typecheck, lint, format, test; replace the commands. Also runs on `merge_group`, so a merge queue waits for it ([jamly PR 38](https://github.com/ferrarolabs/jamly/pull/38)) |
| `.github/ISSUE_TEMPLATE/feature.yml`, `bug.yml` | [jamly PR 1](https://github.com/ferrarolabs/jamly/pull/1) | |
| `.github/labels.yml` | [jamly PR 1](https://github.com/ferrarolabs/jamly/pull/1), [jamly PR 41](https://github.com/ferrarolabs/jamly/pull/41) | Only `area:harness` and, until the issue forms set the type ([#147](https://github.com/ferrarolabs/agent-kit/issues/147)), `type:*`. Workflow state is the Stage issue field (ADR 0022) |
| `.claude/skills/use-as-user/`, `.claude/agents/use-as-user-pass.md`, `.claude/use-as-user.json` | [jamly PR 44](https://github.com/ferrarolabs/jamly/pull/44), [jamly PR 47](https://github.com/ferrarolabs/jamly/pull/47) | The user pass before a PR ([ADR 0034](../docs/decisions/0034-the-user-pass-is-ported-as-a-contract.md)). Fill in `use-as-user.json`, then write your own `as-user` command, helpers and guard; no pass runs until the guard is proven. jamly's, as references: [as-user.js](https://github.com/ferrarolabs/jamly/blob/6ed9528be74efd5957ef2ae195b04026bf6968c1/scripts/as-user.js), [fixtures.ts](https://github.com/ferrarolabs/jamly/blob/6ed9528be74efd5957ef2ae195b04026bf6968c1/e2e/fixtures.ts), [use-as-user-guard.js](https://github.com/ferrarolabs/jamly/blob/6ed9528be74efd5957ef2ae195b04026bf6968c1/.claude/hooks/use-as-user-guard.js), [check-post.js](https://github.com/ferrarolabs/jamly/blob/6ed9528be74efd5957ef2ae195b04026bf6968c1/.claude/skills/use-as-user/check-post.js). Check your file with `node <agent-kit>/scripts/check/template.js --declared .claude/use-as-user.json` from the project's root |
| `docs/decisions/README.md` | [jamly PR 1](https://github.com/ferrarolabs/jamly/pull/1) | The ADR convention |
| `docs/learn/README.md` | [jamly PR 17](https://github.com/ferrarolabs/jamly/pull/17) | The learn note format (ADR 0013) |

This table is where every file links its proof, so the files themselves stay free of any project's name. This README is the kit's, and is not copied into projects.
