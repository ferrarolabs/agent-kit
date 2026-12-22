# The kit manifest

## The feature
agent-kit now says, in one file, what it gives every repo that follows it. `kit-manifest.json` lists the **files** the sync copies and keeps equal to agent-kit's version, and the **seeds** it writes once into a repo that lacks them. The rules every repo shares moved out of agent-kit's `CLAUDE.md` into `.claude/kit-rules.md`, which each repo's `CLAUDE.md` imports on line 1. `template/`, the old second copy, is gone: each piece in it became a live file, a seed, or was dropped ([ADR 0038](../decisions/0038-the-kit-manifest-and-what-template-became.md)). The command log, one of those pieces, now runs in agent-kit too, with five fixes.

## How it is layered

```text
kit-manifest.json                  the two lists: files (paths and globs) and seeds (target paths)
kit-seeds/<target path>            each seed's content, e.g. kit-seeds/CLAUDE.md → CLAUDE.md
scripts/check/manifest.js          expands the lists, checks them, prints them; first step of CI
scripts/review-level/lib.js        globToRegex: one meaning of ** for the red list and the manifest
scripts/check/check-links.js       a synced file or a seed links only the kit, relatively
.claude/kit-rules.md               the shared rules, synced; CLAUDE.md starts with @.claude/kit-rules.md
.claude/skills/use-as-user/declared.js   the declared file's rules, synced: every repo runs them
.claude/hooks/command-log.js       the command log, now live here
```

- `manifest.js` only reads. It decides nothing about other repos: the sync ([The kit sync opens a PR in every agentic repo, into its default branch](https://github.com/ferrarolabs/agent-kit/issues/232)) will import its `check()` and act.
- The checks are split by **who can pass them**. `declared.js` checks a repo's own `use-as-user.json`, so it is synced. The contract checks (the skill's six lines, the pass agent's tools) read agent-kit's own files, so they stay in `manifest.js`.

## Concepts

**Files versus seeds.** A synced file is the kit's: the sync puts it back if a repo edits it. A seed is a starting point: written once, then the repo's own. `CLAUDE.md` must be a seed, because each repo fills in its owner, commands and project rules. The rules that must stay equal everywhere go in the synced `kit-rules.md`, pulled in by an import:

```markdown
@.claude/kit-rules.md

# agent-kit
```

Claude Code reads `@path` in a `CLAUDE.md` as "load this file too". A headless session on this branch, asked which memory files it had, listed both `CLAUDE.md` and `.claude/kit-rules.md`.

**Globs over tracked files.** `fs.globSync` was the first idea. It reads the disk: an untracked scratch file or a symlink to `~/.ssh` would be synced. `manifest.js` matches globs against `git ls-files -s` instead, and the mode column marks symlinks (`120000`), which are refused:

```js
const out = execFileSync('git', ['ls-files', '-s', '-z'], { cwd: root, encoding: 'utf8' });
// "<mode> <sha> <stage>\t<path>"; 120000 is a symlink
```

The same `globToRegex` drives the red list, so `**` means one thing in both places: any depth, zero folders included.

**Links that survive a copy.** A file copied into jamly can't link `../docs/issue-structure.md`: jamly has no such file. So `check-links.js` reads a synced file as it will sit in the other repo, and a seed at its target path. A relative link must reach another synced file or a seed; anything else becomes an absolute `https://github.com/ferrarolabs/agent-kit/…` URL. The rule caught two real links on its first run.

**Store an id instead of searching.** The command log used to list every comment on the issue at each Stop to find its own. Now the first Stop creates the comment and stores `{ repo, issue, id }` next to the log. Later Stops PATCH that id: one call. Only a 404 sends one search, and the search takes a comment only if its author is the hook's own login, so an outsider who copies the marker can't redirect the log. A branch switch to another issue starts a new comment: the stored issue no longer matches.

**A folder that ignores itself.** `.claude/logs/.gitignore` holds `*`. Git then ignores the folder, that file included, with no line in the repo's own `.gitignore`: one file fewer for the sync to merge.

## Decisions
- [ADR 0038](../decisions/0038-the-kit-manifest-and-what-template-became.md): the manifest's format, what each `template/` piece became, `kit-rules.md`, `kit-*.yml`, the command log's risk across repos. It amends [ADR 0036](../decisions/0036-the-kits-live-files-are-the-original-synced-by-pr.md).
- The plan's six open choices, answered on [the issue](https://github.com/ferrarolabs/agent-kit/issues/231): the probe synced file by file; the declared-file rules split out; no fallback lines in `kit-rules.md` (the sync adds a missing import and Project rules section); the comment id stored with its issue; the log's size and a context budget left to follow-up issues.

## Alternatives rejected
- **Keep everything in `manifest.js`.** A repo would have to run agent-kit's script to check its own `use-as-user.json`.
- **Sync `scripts/probe/**` whole.** `account-floor.json` and the account section only make sense where `account/` lives.
- **Search the comments at every Stop**, as on jamly. One list call or more per turn, in every repo.
- **Fallback rules in `kit-rules.md`** for a repo without a Project rules section. Chosen against: the sync adds the section, and one place to look is simpler.

## What testing found
- The manifest's own name check failed on its first run: five lines in the probe files named the pilot. They were reworded.
- The kit link rule failed on two links, `writing-issues/reference.md` and `scripts/probe/README.md`; both became absolute URLs.
- Each new check was broken on purpose (the author filter, the `.gitignore` write, the 404 guard, the prune age, the relative `cwd`, the unmatched entry, the name check, the require check, the symlink check, the kit link rule) and a test went red each time.
- A real run of the hook in this repo left `.claude/logs/` full and `git status` clean.
- The deny-rule probe on the branch: 19 of 19.

## Where to look
- [kit-manifest.json](../../kit-manifest.json) and [scripts/check/manifest.js](../../scripts/check/manifest.js), with its [tests](../../scripts/check/manifest.test.js).
- [.claude/kit-rules.md](../../.claude/kit-rules.md) and the seed [kit-seeds/CLAUDE.md](../../kit-seeds/CLAUDE.md).
- [check-links.js](../../scripts/check/check-links.js), function `check`.
- [command-log.js](../../.claude/hooks/command-log.js), functions `publish` and `renderComment`.
