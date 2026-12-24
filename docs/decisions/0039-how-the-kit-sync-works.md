# 0039 · How the kit sync works, and what it refuses to do

**Status:** accepted · 2026-12-23 · from [The kit sync opens a PR in every agentic repo, into its default branch](https://github.com/ferrarolabs/agent-kit/issues/232), part of [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85) · amends [ADR 0036](0036-the-kits-live-files-are-the-original-synced-by-pr.md) and [ADR 0038](0038-the-kit-manifest-and-what-template-became.md) · amended by [ADR 0040](0040-the-kit-sync-protects-public-agentic-repos.md): what the token may do, and the calls per repo

## Context
[ADR 0036](0036-the-kits-live-files-are-the-original-synced-by-pr.md) decided that agent-kit's live files reach every opted-in repo by PR. [ADR 0037](0037-two-apps-split-by-where-the-key-lives.md) gave the sync its App, and [ADR 0038](0038-the-kit-manifest-and-what-template-became.md) its list of files. The issue says what a run must do. This ADR records the choices it left open.

Two facts weigh on all of them. The App's token can write to every repo of the org. And agent-kit is public, with its logs, while some of those repos are private.

## Decision

### What a PR proposes
- **The hash is of the proposal, not of the kit.** `kit-sync-content` covers each path the PR changes and what it becomes. With a hash of the whole kit, one refused PR would hide every later drift.
- **A PR the sync closes loses its hash.** Only a PR a person closed can read as `declined`. Otherwise a repo that leaves and comes back would never get a PR again.
- **`CLAUDE.md` gets two things**: the import line, and the Project rules section where no heading has that name. This amends the issue's R4; Elia chose it on [The kit manifest and kit-rules.md; template/ removed](https://github.com/ferrarolabs/agent-kit/issues/231).
- **A repo's own permission stays its own**, even when the kit has the same one. The lock lists only the permissions the sync brought, so when the kit drops one, only those go. Hooks are different: an entry equal to the kit's runs the kit's file, so it goes with it.
- **A new manifest list, `held`**: files that are in the kit but reach no repo yet. The command log is held until [its comment is small](https://github.com/ferrarolabs/agent-kit/issues/237) and a repo can switch it off. A hook in the settings that runs a held file is held too.

### What it doesn't believe
- **The lock.** It is the repo's own file, and it decides what is deleted. So it counts only when everything it lists is what the kit gave at the commit it names, read from agent-kit's history. An edited lock skips the repo.
- **The PR's body, and a commit's author.** Anyone who can write to the repo can change both. The sync recognizes its own commit by three fields together: the author is the App, the committer is GitHub (`web-flow`), and the signature is `verified`. Without the committer, a person could sign with their own key a commit that names the App as its author. This stops accidents and simple forgeries, not a determined writer: a squash merge made on GitHub is also signed by `web-flow`, and could probably be shaped to pass. Such a commit still shows in the PR's diff, and a person reviews that before merging. The hash is in that commit's message. Any other commit on the branch is replaced, and a comment on its PR names it first.
- **A missing answer.** A repo list without properties never reads as "not agentic". A repo whose visibility isn't known counts as private.

### What it says in public
- Only a repo GitHub says is `public` is named. The rest are counts, with reasons from a fixed list.
- No error text from GitHub is printed: it can hold a repo's name. Only a status, or a file and line of the sync's own code.
- `--show-private` names them, on a person's computer only. It is refused in Actions.
- **The report issue is open only while someone has something to do**, as the board sync's is. Each run rewrites it, so it never grows; the history is in the runs. Elia chose this after seeing it live: an issue that is always open and says "all good" is noise. Closed, it still holds the hash below.

### When it stops
- One rate limit that outlasts three retries stops the run: the repos left are `skipped`. So does the 20-minute mark, ten before the job's timeout, so the report is always written.
- On a push, the run ends at once when the kit is the one the last finished run carried. That is a hash in the report issue, not a diff with the previous commit: a newer push cancels a pending run, and its change would be lost.

### No tool the job doesn't need
The job holds the org's widest key. Its two actions are pinned by commit, it uses the runner's own Node, and it runs no code from any other repo. The App's token is narrowed to contents, pull requests and workflows. The report uses the job's own token.

## Consequences
- **A change to the sync is proven live only after its merge**, because the `kit-sync` environment takes only `main`. The first version was, on 2026-12-23, in [The kit sync proven live, on a sandbox repo](https://github.com/ferrarolabs/agent-kit/issues/239).
- The commit check rests on what GitHub records for the App's commits. Seen live: `verified`, author the App, committer `web-flow`. If GitHub ever changes that, every run would replace its own commit and comment on the PR.
- A repo whose lock names a commit that is no longer in `main` is skipped, red, until the lock is removed by a PR. `main` is never rewritten, so it takes a hand edit.
- An aligned repo costs 5 API calls, 6 with an open PR. One more if GitHub's list ever comes without properties.
- A repo with over 100,000 files is skipped: GitHub cuts its tree.
- A synced file must be UTF-8 text. An image would need one more call per repo.
