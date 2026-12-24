# 0040 · The kit sync protects public agentic repos, with one ruleset of its own

**Status:** accepted · 2026-12-24 · from [The kit sync protects each public agentic repo and sets up its Review level check](https://github.com/ferrarolabs/agent-kit/issues/233), part of [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85) · amends [ADR 0036](0036-the-kits-live-files-are-the-original-synced-by-pr.md), [ADR 0037](0037-two-apps-split-by-where-the-key-lives.md) and [ADR 0039](0039-how-the-kit-sync-works.md)

## Context
The kit's files tell agents to go through a PR and to set its review level. Nothing in a repo makes them do it until its default branch is protected and the `Review level` check ([ADR 0033](0033-the-review-level-check.md)) is required. That check needs the key of the App `ferrarolabs-review-level` in the repo, and the key is only safe where nobody can push a workflow straight to the default branch.

## Decision

### The ruleset
- **Every public agentic repo gets `kit: default branch`**: a PR required, the merge queue with merge commits, at most 5 at a time. Only org admins bypass it.
- **Also where the repo has protection of its own.** Elia, 2026-12-24: an agentic repo doesn't get to replace the kit's rules. Rulesets add up, so a bypass in the repo's own doesn't open the kit's. The repo's own is left alone: it holds checks the kit's doesn't, such as the repo's CI.
- **Rulesets named `kit: …` are the kit's.** A hand edit is put back by the next run, and the report says so. What the sync doesn't set is not compared: GitHub adds fields of its own. So a required reviewer added by hand stays, unreported. None of those fields opens the branch to a direct push.
- **A repo with merge commits off is skipped whole**: with the queue, nothing would merge there any more. Nothing is taken away either, so a key already there stays until they are back on. The run is red meanwhile.
- **Files that can't be synced don't stop protection.** Only an empty repo is left alone: with the ruleset nobody could push its first commit.

### When `Review level` is required
- Once the check from the App has passed on one of the last 10 PRs merged into the default branch. Once required, it stays. The ruleset is the only memory of it, so the check added by hand before a first pass counts as earned.
- **The repo's CI isn't looked at.** In the merge queue the check starts when a workflow named `CI` finishes on `merge_group`. In a repo without that, a required check never arrives and only an org admin can merge. The sync could have refused to require it there; Elia chose not to, since agentic repos are few. The [guide](../guides/kit-sync.md#what-a-repos-ci-needs) says what a repo's CI needs.

### The key
- **It goes in last**: the ruleset, then the environment, then its one policy, then the App's ID, then the key. A step that fails stops the ones after it, so no key reaches an unprotected repo.
- **One policy, of type `branch`, named exactly as the default branch.** A tag of the same name could reach the key otherwise. A policy's name is a pattern, so a branch whose name holds a glob character gets no key, and loses the environment it had.
- **`gh` encrypts it, the sync writes it.** Node has no libsodium sealed box, and this job installs no package. `gh secret set --no-store` prints the encrypted value and stores nothing. The write then goes through `api.js`, with its retries, its rate-limit stop and its dry-run guard.
- **The key leaves the process's environment at the start** and reaches `gh` on stdin only.

### Where the key must not be
- A private or internal agentic repo, and any repo that isn't agentic, lose their `review-level` environment. An environment someone made by hand there goes too.
- That comes before the files, so a repo whose files are skipped still loses the key.
- A 403 is never read as "no environment". A repo whose visibility isn't known gets nothing and loses nothing.

### The report
Protection has a result of its own next to the files'. Either one can turn the run red and open the report issue.

## Consequences
- The sync's token now asks for `Administration`, `Environments` (write) and `Actions` (read, for a private repo's environments). If the App lacks one, the token step fails and nothing is synced.
- **An admin of a public agentic repo can still reach the key**: they can edit the ruleset, and the next run puts it back too late. GitHub Free has no way to stop them. The key can only write checks ([ADR 0037](0037-two-apps-split-by-where-the-key-lives.md)).
- **A public repo made private keeps its key until the next run**, at most a day.
- **Once the check is required, the kit's own sync PRs need a review level too.** An agent sets it, or an org admin bypasses.
- **A repo that leaves keeps the ruleset and loses the key.** If `Review level` was required, only an org admin can merge there until the ruleset is deleted by hand. The sync doesn't delete it: leaving the kit shouldn't unprotect a branch without anyone deciding it. The [guide](../guides/kit-sync.md) says so.
- The ruleset doesn't require the repo's CI: the sync doesn't know its name. That stays in the repo's own ruleset.
- Two merge queues on one branch, the repo's and the kit's, haven't been tried live. The first case is [jamly opts in to the kit sync](https://github.com/ferrarolabs/agent-kit/issues/234).
- A run costs more calls. The numbers are in [protect.test.js](../../scripts/kit-sync/protect.test.js), "calls per repo per run".
- **A renamed default branch** leaves the environment open to the old name until the next run, at most a day.
