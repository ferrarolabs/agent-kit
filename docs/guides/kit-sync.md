# The kit sync

Keeps one PR open in every repo whose `harness` property is `agentic` and whose kit files differ from agent-kit's. The why is in [ADR 0039](../decisions/0039-how-the-kit-sync-works.md); how the code works is in [the learn note](../learn/kit-sync.md).

## When it runs
- On every push to `main`. It ends at once when nothing the repos get has changed.
- Every night at 03:17 UTC.
- By hand. A manual run is **dry** unless you untick the box: it only shows what would change.

```bash
# dry
gh api -X POST repos/ferrarolabs/agent-kit/actions/workflows/kit-sync.yml/dispatches -f ref=main -f 'inputs[dry-run]=true'
# real
gh api -X POST repos/ferrarolabs/agent-kit/actions/workflows/kit-sync.yml/dispatches -f ref=main -f 'inputs[dry-run]=false'
# the newest run
gh api "repos/ferrarolabs/agent-kit/actions/workflows/kit-sync.yml/runs?per_page=1" --jq '.workflow_runs[0] | "\(.id) \(.event) \(.status) \(.conclusion)"'
```

Only `main` works. From any other branch GitHub refuses the job, because of the `kit-sync` environment.

## Opt a repo in or out
An org owner sets the repo's `harness` property: `agentic` is in, anything else is out. The next run does the rest. The repo needs a default branch, so create it with a README. On the way out, the open sync PR is closed and the files stay.

## Read the report
Each run's summary says what it did: [the runs](https://github.com/ferrarolabs/agent-kit/actions/workflows/kit-sync.yml).

The issue **Kit sync report** in agent-kit holds the last real run. It is **open only when something needs a look**: a run failed, or a repo was skipped for a red reason. The next clean run closes it. A sync PR to merge doesn't open it, because the PR shows in its own repo.

| Status | Means | You do |
|---|---|---|
| `up to date` | Nothing differs, or the open PR already proposes all of it (*waiting for a merge*) | Merge the PR, if there is one |
| `opened`, `updated` | A sync PR is new, or has new content | Review it and merge it |
| `closed` | The repo left | Nothing |
| `declined` | You closed the PR without merging | Nothing. Reopen it to accept. A new one opens when what it proposes changes |
| `skipped: …` | The sync couldn't handle the repo | Below |

Private repos appear only as counts: agent-kit is public. To see their names, run this in a full clone of agent-kit, on your own computer, with your own `gh` login. It writes nothing:

```bash
node scripts/kit-sync/sync.js --dry-run --show-private
```

## When a repo is skipped
Every reason but the first two turns the run red.

| Reason | Fix |
|---|---|
| `archived`, `empty` | None needed. Push a first commit to an empty repo |
| `the App can't read it` | Check that `ferrarolabs-agent` is installed on all repositories |
| `kit-sync branch not made by the App` | Rename or delete that branch. The name is the sync's |
| `invalid .claude/settings.json` | Fix the JSON. Comments aren't allowed, and permissions and hooks must be lists |
| `invalid .claude/kit-sync.lock`, or it names an unknown commit | Someone edited it. Put it back from the repo's history, or delete it: the next PR writes a new one, and what the kit dropped in between stays, files and permissions |
| `… is a symlink`, `… is not UTF-8`, `a file stands where the kit needs a folder` | Change that file in the repo |
| `rate limited`, `not reached`, `GitHub refused a call` | Wait for the next run. If it comes back, read the log |

## In a sync PR
- **Don't push to it.** The branch is rewritten by the sync. Change a kit file in agent-kit.
- **After the merge**, fill in the `<…>` values of `CLAUDE.md` that the PR lists.
- **Hold a file back**: put it in `held` in `kit-manifest.json`. It stays in the kit, and no repo gets it.
