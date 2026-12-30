# 0038 · The kit manifest, and what `template/` became

**Status:** accepted · 2026-12-22 · from [The kit manifest and kit-rules.md; template/ removed](https://github.com/ferrarolabs/agent-kit/issues/231), part of [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85) · amends [ADR 0036](0036-the-kits-live-files-are-the-original-synced-by-pr.md) · amended by [ADR 0039](0039-how-the-kit-sync-works.md): the `held` list · amended by [ADR 0044](0044-one-guide-and-one-template-per-issue-type.md): the issue templates come from the sync, not from the org's `.github`

## Context
[ADR 0036](0036-the-kits-live-files-are-the-original-synced-by-pr.md) made agent-kit's live files the original and froze `template/`, the old copy meant for projects. It left three things open. Nothing said which live files are the kit's. agent-kit's `CLAUDE.md` mixed rules every repo needs with rules only agent-kit has. And `template/` still held pieces that existed nowhere else, so it was a second source of truth.

The sync ([The kit sync opens a PR in every agentic repo, into its default branch](https://github.com/ferrarolabs/agent-kit/issues/232)) needs one list to read.

## Decision

### The manifest
`kit-manifest.json` at the repo root holds two lists:

- **`files`**: paths and globs, relative to the root. A listed file belongs to the kit: the sync puts it back to agent-kit's version in every repo.
- **`seeds`**: target paths. The sync writes a seed only where a repo has none, and never touches it again. Each seed's content is at `kit-seeds/<target path>`.

Globs expand over **git-tracked files only**, with the red list's meaning of `**` (any depth, zero folders included) and `*` (inside one name). The expander is `globToRegex` in `scripts/review-level/lib.js`, which is synced. The issue's first idea, `fs.globSync`, was dropped: it is experimental on Node 22, it returns folders, and it reads untracked files and symlinks.

`scripts/check/manifest.js` expands the manifest and fails CI, naming the entry, when:

- a `files` entry matches nothing, or a seed has no file under `kit-seeds/`;
- a path is in both lists, is absolute, holds `..`, or is a symlink;
- a synced file or a seed names a project or the owner (`jamly`, `EliaFerraro`, `Elia`);
- a synced script requires a file the manifest doesn't sync;
- the red list seed drifts from agent-kit's red list less agent-kit's own lines (`account/**`, `kit-manifest.json`, `kit-seeds/**`);
- the use-as-user contract breaks ([ADR 0034](0034-the-user-pass-is-ported-as-a-contract.md)): checks only agent-kit's copy of the skill can pass.

It replaces `scripts/check/template.js`. The declared file's rules, which every repo runs on its own file, moved to the synced `.claude/skills/use-as-user/declared.js`.

### What each `template/` piece became

| In `template/` | Became |
|---|---|
| `.claude/hooks/command-log.js` and its test, the hooks block of `.claude/settings.json` | live in agent-kit, in the manifest |
| `.claude/skills/use-as-user/`, `.claude/agents/use-as-user-pass.md` | live in agent-kit, in the manifest |
| `.claude/use-as-user.json` | seed; agent-kit's own copy says `"userFacing": false` |
| `CLAUDE.md.template` | seed `CLAUDE.md`: line 1 imports `.claude/kit-rules.md`, then the project part, then a Project rules section |
| `docs/learn/README.md`, `docs/decisions/README.md` | seeds |
| `.github/ISSUE_TEMPLATE/*`, `.github/labels.yml` | dropped: forms move to the org's `.github`; issue types and fields replaced labels |
| `.github/workflows/ci.yml`, `.gitignore`, `README.md` | dropped: each repo keeps its own |

`.github/review-level-red.txt` is a seed too. The probe is synced file by file: `account-floor.json` and the account floor only make sense in agent-kit, which holds `account/`.

### `kit-rules.md`, imported by `CLAUDE.md`
The rules every repo shares live in `.claude/kit-rules.md`, a synced file. Each repo's `CLAUDE.md` imports it on line 1 (`@.claude/kit-rules.md`) and keeps what is its own: its owner, its default branch, its commands, its Project rules. The kit's files say "the owner", never a name. A link from a synced file or a seed is relative only when it reaches another synced file or a seed; anything else is an absolute agent-kit URL, and `check-links.js` enforces it.

The rules work at the prompt level only. A repo can delete the import line, and nothing technical stops a write of `Ready` ([Decide: should the deny floor block GitHub writes that get around the owner?](https://github.com/ferrarolabs/agent-kit/issues/194)).

A repo whose `CLAUDE.md` exists before the sync gets neither the import line nor the Project rules section from the seed. The sync adds both where they are missing; `kit-rules.md` has no fallback for them.

### Kit workflows are named `kit-*.yml`
A repo's own workflows never collide with the kit's. `review-level.yml` became `kit-review-level.yml`. The check run keeps its name, `Review level`: a ruleset requires a check by its name and App, not by its workflow file.

### The command log runs in agent-kit, and later in every synced repo
The hook moved with five changes: the log folder ignores itself (`.claude/logs/.gitignore`); the comment id is stored with its issue, so later Stops PATCH it with no list call, and only a 404 sends one search of the hook's own comments; `cwd` is shown relative to the repo; logs older than 14 days are pruned; the trim to 60,000 characters is one pass.

The threat model accepted its risk for jamly. That risk now covers agent-kit, and through the sync every opted-in repo. A repo opts out of publishing with `COMMAND_LOG_PUBLISH=0`. The sync ships the hook only once a per-repo switch exists.

## Consequences
- One source: `template/` is gone. A piece enters the kit by a line in `kit-manifest.json`, after it ran on a real repo.
- The sync reads `expand()` from `scripts/check/manifest.js` and the seeds from `kit-seeds/`.
- `kit-manifest.json` and `kit-seeds/**` are on agent-kit's red list: a PR that changes what every repo receives is reviewed in full.
- The log comment keeps jamly's cap of about 15k tokens per session, which every agent that reads the issue pays. A follow-up issue shrinks it before the hook is synced.
- What every synced session loads (`kit-rules.md`, the descriptions of synced agents and skills) has no size budget yet. A follow-up issue adds one, checked in CI.
- `kit-review-level.yml` still waits for a workflow named `CI`; a repo whose CI has another name gets no queue check until the sync handles it.
