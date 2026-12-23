# 0036 · The kit's live files are the original, synced to every repo by PR

**Status:** accepted · 2026-12-05 · from [Decide in an ADR: agent-kit's live files are the original, synced to every repo by PR](https://github.com/ferrarolabs/agent-kit/issues/218), part of [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85) · supersedes [ADR 0011](0011-org-first-then-sync.md) and the direction of [ADR 0014](0014-kit-aligned-at-every-harness-merge.md); amends [ADR 0001](0001-separate-kit-piloted-on-jamly.md) · amended by [ADR 0037](0037-two-apps-split-by-where-the-key-lives.md): two Apps, both installed on all repositories, and `harness` set by the org only · amended by [ADR 0038](0038-the-kit-manifest-and-what-template-became.md): the manifest's format, seeds, `kit-rules.md`, and `template/` removed · amended by [ADR 0039](0039-how-the-kit-sync-works.md): how a run decides, and what it doesn't trust

## Context
The kit was designed to grow in a separate folder. [ADR 0001](0001-separate-kit-piloted-on-jamly.md) said a piece enters the kit only once proven on a real project. [ADR 0014](0014-kit-aligned-at-every-harness-merge.md) made jamly the pilot: a piece is built there, and its generic part is ported by hand into `template/` at every harness merge. [ADR 0011](0011-org-first-then-sync.md), never accepted, proposed org settings plus a sync script that copies `template/` into each repo.

That design keeps two copies of each piece in agent-kit: the live file agent-kit runs on itself, and the one in `template/`. Pieces built here, such as the writing-issues skill and the refuters, already broke the rule: their original is the live file ([ADR 0030](0030-every-issue-is-written-with-one-procedure.md), [ADR 0031](0031-plan-refuters-are-kit-agents-one-per-area.md)).

On 2026-11-20 Elia chose another design, written in the Context of [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85). On 2026-12-05 he asked for it now: set up the org once, and have every repo get the kit, its environments and keys with no work per repo. He also settled what may enter the kit: a piece that ran on a real repo, and agent-kit itself counts as one.

## Decision
- **Opt-in by an org custom property.** A repo gets the kit when its `harness` property is `agentic`. Only org owners set it: setting it is what sends the App key to a repo. Before the sync trusts the property, sub-issue 2 checks that repo admins can't set property values.
- **The sync copies live files, listed in `kit-manifest.json`.** Never `template/`. `template/` is retired: frozen until the manifest sub-issue moves what it needs.
- **A new repo's first sync PR is its bootstrap.** No script, no template repository.
- **Each repo's `CLAUDE.md` starts with `@.claude/kit-rules.md`**, the kit's rules, synced like any other file. The repo's own rules follow.
- **The sync creates each repo's environments** (`review-level`, `requirements`), limited to the repo's default branch, with the App `ferrarolabs-review-level`'s key and ID. It rewrites the secret on every run: a secret can't be read back, so it can't be compared. Variables and settings are written only when they differ. A key rotation is one change in agent-kit and one run. **Never an org secret**: an org or repository secret reaches the workflows of any branch, a PR's included. [ADR 0026](0026-the-org-token-only-in-environments.md) applies the same reasoning to a repository secret.
- **A sync PR is never auto-merged.** It goes through the target's review and merge queue like any PR ([ADR 0015](0015-merge-through-a-merge-queue.md)). One sync PR at most per repo, updated in place.
- **agent-kit is the source, never a target.**
- **A piece enters the manifest only after it ran on a real repo**, agent-kit itself included. This amends ADR 0001.
- **What of ADR 0014 holds**: jamly stays a pilot where a piece can first run. Nothing is ported from it by hand.

## Consequences
- The rules in `CLAUDE.md`, [PLAN](../PLAN.md), [ROADMAP](../ROADMAP.md), the README, [the inventory](../inventory.md) and [issue structure](../issue-structure.md) change in the same PR as this ADR.
- **Until the manifest sub-issue merges**: a harness piece merged on jamly is recorded in the inventory as waiting for the manifest. It isn't ported, and `template/` isn't touched. The same holds for pieces already proven, such as [the Requirements check port](https://github.com/ferrarolabs/agent-kit/issues/216).
- `template/` and its tests stay until the manifest sub-issue. The freeze is a prompt rule; no check enforces it.
- The App key now lives in every opted-in repo, not one. Anyone who can merge to a target's default branch can reach it. So the App has minimal permissions (amended by [ADR 0037](0037-two-apps-split-by-where-the-key-lives.md): it is installed on all repositories, and only the sync puts its key in a repo), and the sync refuses a target whose default branch takes direct pushes: it must require a PR and the merge queue, by branch protection or an org ruleset. A narrower credential per repo is open for sub-issue 2.
- `kit-rules.md` is trusted instructions in every opted-in repo, loaded in every session. It holds only rules every repo needs, and links guides instead of inlining them. A sync PR that changes deny rules or workflows gets the [probe](../../scripts/probe/README.md) output from an agent session on its branch, before Elia approves. The Action never holds a Claude credential. Until a check exists, this is a prompt rule.
- The sync's own token is open for sub-issue 2, within these limits: it lives only in an agent-kit environment limited to `main` (ADR 0026), it is never written into a target, and no cloud session holds it.
- Also open for sub-issue 2: `settings.json` per repo, the org's plan (custom properties, org rulesets), and the sync's schedule. The sync's cost grows with opted-in repos times the manifest's size.
- `.github/ISSUE_TEMPLATE/feature.yml` still names `template/` as a place a piece lives. The manifest sub-issue changes it.
