# The kit sync

Keeps one PR open in every repo whose `harness` property is `agentic` and whose kit files differ from agent-kit's. In the public ones it also protects the default branch and sets up the `Review level` check. The why is in [ADR 0039](../decisions/0039-how-the-kit-sync-works.md) and [ADR 0040](../decisions/0040-the-kit-sync-protects-public-agentic-repos.md); how the code works is in [the learn note](../learn/kit-sync.md).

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

A run's log and the report name the public repos it touched. Private ones are only a count.

## Opt a repo in or out
An org owner sets the repo's `harness` property: `agentic` is in, anything else is out. The next run does the rest. The repo needs a default branch, so create it with a README.

**A repo that already has code gets one PR of its own first**, or the sync's first PR is born red and nobody can fix it there:
- Its CI skips the kit's files, as [What a repo's CI needs](#what-a-repos-ci-needs) says.
- The files the sync writes only where they are missing, already with the repo's values: `.claude/use-as-user.json`, `.github/review-level-red.txt`, `docs/decisions/README.md`, `docs/learn/README.md`. In the first one go the values that its own user-pass files held: the sync replaces those files. Keep all of them: a deleted one comes back.
- A `## Project rules` section in its `CLAUDE.md`. Where the repo differs from the kit's rules, for example where its ADRs live, it says so there.

After the sync's PR, a second PR removes from its `CLAUDE.md` the rules that `.claude/kit-rules.md` now holds.

**What it costs afterwards:** every change to a kit file on `main` opens or updates one PR in each repo. It is `red`, so the owner reads it. Group kit changes when they can wait.

On the way out, the open sync PR is closed and the `review-level` environment is deleted, with its key. The files and the ruleset stay. If the ruleset requires `Review level`, delete `kit: default branch` by hand in the repo's settings: the check can't be posted without the key, so only an org admin could merge.

## Issue templates
The sync carries agent-kit's six issue templates, one line each in the manifest. In a repo's `.github/ISSUE_TEMPLATE/`:

- **A file of its own with one of the six names is replaced.** The PR lists it as `updated`, not `added`: look for that in the first one.
- **Its other files stay**, `config.yml` included.
- **Its old forms show beside the new templates** until the repo removes them.

## What a public repo gets besides files
1. **The ruleset `kit: default branch`**: a PR and the merge queue for everyone but org admins. The repo's own rulesets stay as they are. Don't edit this one: the next run puts it back.
2. **The environment `review-level`**, with the key of the App that posts the check.
3. **`Review level` as a required check**, after it has passed on a merged PR. From then on every PR there needs a level, the kit's sync PRs included. An agent sets it with `scripts/review-level/set.js`.

A private repo gets the files only: GitHub Free can't protect it.

### What a repo's CI needs
Its workflow must be `.github/workflows/ci.yml`, be named `CI`, and run on `merge_group` as well as `pull_request`. Without `merge_group`, once `Review level` is required the queue waits for a check that never comes, and only an org admin can merge. The sync doesn't check this.

```yaml
name: CI
on:
  pull_request:
  merge_group:
```

**The repo's formatter and test runner must leave the kit's files alone.** They keep agent-kit's formatting, and their tests are written for `node --test`. Don't type the list: read `files` in `.claude/kit-sync.lock`, which the sync writes in the same PR as the files, so a new kit file needs no change in the repo. Run the listed `*.test.js` with `node --test`. No lock means no kit file yet. A lock that can't be read must be an error, or the kit's tests switch off in silence. The reference is jamly's [kit-files.js](https://github.com/ferrarolabs/jamly/blob/2e5fe507321b0bd3a6a7d7e0826cd964f57d6475/scripts/kit-files.js), with the three files that use it.

**A check that wants an issue on every PR** has none on the sync's. Let that PR through only when four things hold: the login `ferrarolabs-agent[bot]`, the type `Bot`, the branch `kit-sync`, and a head in the same repo. A branch name alone is anyone's to pick.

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

After the status, the line says what changed in the repo's protection: `ruleset created`, `ruleset put back`, `review-level environment set up` or `removed`, `Review level now required`. `Review level not required yet` needs nothing from you.

Private repos appear only as counts, under `private, no check` when they are agentic: agent-kit is public. To see their names, run this in a full clone of agent-kit, on your own computer, with your own `gh` login. It writes nothing:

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

## When protection fails
The files' result still shows, and the run is red.

| Reason | Fix |
|---|---|
| `merge commits off` | In the repo's settings, under Pull Requests, allow merge commits. Until then the sync does nothing there |
| `protection failed: <step> (403)` | The App lacks a permission, or the org hasn't accepted it: see below |
| `protection failed: <step>`, any other number | Wait for the next run. If it comes back, open the repo's settings at that step |
| `no key: the default branch's name holds a glob character` | Rename the branch |
| `not protected: GitHub didn't say if the repo is public, or it changed during the run` | Wait for the next run |

## When the run fails before it finishes
Open its log. If *mint the App token* is red, `ferrarolabs-agent` lacks a permission that `kit-sync.yml` asks for. An org owner adds it in the App's settings, then accepts it in the org's installed Apps.

## When the Review level check never appears
The level was set on a PR, but no `Review level` check follows. Open the repo's *Review level* run.

| What the run says | Fix |
|---|---|
| *mint the App token* fails with `404`, "get a repository installation" | The App `ferrarolabs-review-level` isn't installed on that repo. An org owner sets it to **All repositories** in the org's installed Apps ([ADR 0037](../decisions/0037-two-apps-split-by-where-the-key-lives.md)), then re-runs the failed job |

## In a sync PR
- **Don't push to it.** The branch is rewritten by the sync. Change a kit file in agent-kit.
- **After the merge**, fill in the `<…>` values of `CLAUDE.md` that the PR lists.
- **Hold a file back**: put it in `held` in `kit-manifest.json`. It stays in the kit, and no repo gets it.
