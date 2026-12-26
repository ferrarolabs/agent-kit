# The kit sync

## The feature
agent-kit's agents, skills, rules and checks have to be in every repo that works with agents, because a cloud session loads only the repo it clones. The kit sync carries them. It is an Action in agent-kit that compares each opted-in repo with the kit and keeps **one PR** open where they differ. You merge it like any other PR. Nothing is ever pushed to a default branch.

## How the code is layered

```text
kit-sync.yml        when, with which key
  report.js --check   did anything change since the last finished run?
  sync.js             the run: which repos, one at a time
    kit.js              the kit, read once from the checkout
    plan.js             kit + repo → changes          (pure)
      settings.js         merge .claude/settings.json (pure)
      claude-md.js        two additions to CLAUDE.md  (pure)
    protect.js          the ruleset, the environment and its key (public repos)
    api.js              the only file that touches the network
  report.js           results → issue and summary
```

The rule: **decide first, act after**. `plan.js` gets data and returns data. It knows no network and no git, so its cases are cheap to test. `sync.js` turns its answer into calls. It is the same split as a React component that takes props and a container that fetches them.

## Concepts, and why they are here

**Comparing without downloading.** Git names each file by a hash of its content, the *blob sha*. One call to the trees API returns the sha of every file in a repo. The sync computes the same hash for the kit's files and compares:

```js
crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
```

So an aligned repo costs 5 calls, whatever the number of kit files. Only three files are downloaded, those that mix the kit's content with the repo's: the lock, the settings and `CLAUDE.md`.

**A commit with no clone.** The Git Data API builds a commit from its parts: a tree (`base_tree` plus the changes), a commit pointing at it, a branch pointing at the commit. All files go up in one call, and the PR has one commit.

**Idempotency.** Running twice must do the same as running once. The sync gets there by never remembering what it did: it looks at the repo, computes what it wants, and compares. A run can die between the push and the PR. The next one finds its own branch, sees what is missing, and finishes: it opens the PR, or rewrites its text.

**A hash that answers "is this new?".** `kit-sync-content` is a sha256 of what the PR proposes. Same hash as the open PR: leave it. Same as the PR you closed: you already said no. The first idea was a hash of the whole kit. It fails quietly: you refuse one change, then another file drifts, the kit's hash is still the same, and the second problem never shows.

**Trust, one field at a time.** The interesting part of this code is what it refuses to believe:

| Input | Who can write it | So |
|---|---|---|
| The lock, which lists what to delete | Anyone with write access to the repo | Checked against agent-kit's git history |
| The PR's body | The same people | Never used to recognize the sync's own work |
| A commit's author | Anyone: it is a free text field | Counts only when the committer is GitHub and the signature is verified |
| GitHub's error messages | GitHub, but they hold the repo's name | Never printed |

A commit made by an App through the API is signed by GitHub. So the hash goes in the commit's *message*. "Verified" alone isn't enough: it speaks for the **committer**, not the author. Anyone can sign, with their own key, a commit that names the App as its author. So the sync checks the committer too.

**Private by default.** The report names a repo only when `visibility === 'public'`. Compare with `visibility !== 'private'`, which looks the same: it leaks `internal` repos, and any repo whose answer is missing. When a mistake is expensive, test for the safe case, not for the dangerous one.

**Rate limits.** GitHub answers 403 or 429 with `Retry-After`. The sync waits that long, three times at most. If a repo still fails, it stops the whole run: the limit belongs to the App, so the next repo would hit it too.

**Concurrency groups.** Only one run at a time, and only one waits. A third cancels the second. So "did this push change the kit?" is the wrong question: the push that did may be the cancelled one. The report issue stores the hash of the kit the last *finished* run carried, and a push compares with that.

**An open issue is a request.** The report issue opens only when a run failed or a repo needs a look, and the next clean run closes it. The first version was always open and mostly said "all good". People stop reading a signal that is always on.

**Wanted state, compared with the real one.** `protect.js` doesn't say "add a rule". It builds the whole ruleset it wants and asks whether the real one matches. GitHub adds fields of its own to what you send, so `matches` asks only about the fields we set. Lists are the exception: one entry more is a difference, because one more bypass actor is exactly the edit that matters. It is `expect.objectContaining`, strict on arrays.

**The order is the safety.** The key goes in last. Every step before it throws when it fails, so the key can't reach a repo that isn't protected. No `if (protected)` to forget.

**Sorting by a date you can't sort by.** GitHub lists PRs by last update, not by merge. But a PR is never updated before it is merged. So once a page ends with an update older than the tenth merge found, no later page can hold a newer merge, and the search stops.

**Encrypting for someone else.** A GitHub secret is sent as a *sealed box*: encrypted with the environment's public key, readable only by GitHub. Not even the sender can open it again, which is why the sync can't compare and rewrites it every time.

## Decisions
[ADR 0039](../decisions/0039-how-the-kit-sync-works.md), on top of [ADR 0036](../decisions/0036-the-kits-live-files-are-the-original-synced-by-pr.md) (live files, by PR), [ADR 0037](../decisions/0037-two-apps-split-by-where-the-key-lives.md) (the App and its key) and [ADR 0038](../decisions/0038-the-kit-manifest-and-what-template-became.md) (the manifest). [ADR 0040](../decisions/0040-the-kit-sync-protects-public-agentic-repos.md) is about protection. The nine choices of the plan are on [the issue](https://github.com/ferrarolabs/agent-kit/issues/232).

## Alternatives rejected
- **`gh api`, as the other scripts do.** It hides response headers, and `Retry-After` is one.
- **Cloning each repo.** Simple, but slow, and it puts other repos' code on the machine that holds the key.
- **Trusting a marker in the PR's body** to spot foreign commits. A writer can edit the marker too.
- **Dropping the check on the lock** and relying on review. The edit would hide in a routine PR.
- **`setup-node`.** One action fewer next to the org's widest key.

## What testing found
- The refuters broke the plan twice before any code. A commit pushed onto an open sync PR went unnoticed, and the first fix could be forged by the same person.
- The code was broken on purpose in 33 places. One break passed every test: a merged PR was read as a refusal, so the same hand edit made twice would never have been put back. It has a test now.
- Putting the real kit in an empty repo and running its tests there failed two of them: they expected agent-kit's own red list. Every synced repo would have started with a red CI. The tests now use a fixed list, and [in-a-repo.test.js](../../scripts/kit-sync/in-a-repo.test.js) repeats that run on every PR.
- An independent review of the finished code found four more bugs. The best one: a run that pushed and then failed to update the PR left new files under an old description, and the next run saw the right hash on the branch and called it `up to date`. Idempotent code has to compare **everything** it writes, not only the first thing.
- The privacy test has a control: the same run with a public repo must print its name. Without it, a test that captured nothing would pass.
- **The fake GitHub was right where it mattered.** The key works only from `main`, so the sync ran for real only after its merge, in [The kit sync proven live, on a sandbox repo](https://github.com/ferrarolabs/agent-kit/issues/239): eight proofs, no bug in the logic. The first run did show one thing no test looked at: a warning, because `sync.js` and `report.js` required each other. What both need is now in [mode.js](../../scripts/kit-sync/mode.js).

- **The proof that tests can fail needs a proof too.** For `protect.js` the code was broken in 43 places, each on a copy of the repo, and every one was caught. Too good: the copies were incomplete and failed on their own. With a copy left unbroken as a control, seven breaks got through, and the tests got stricter.

- **What a fake can't show is the setup around the code.** The protection ran live in [its proof on the sandbox repo](https://github.com/ferrarolabs/agent-kit/issues/245), and its code held. What broke was a setting: the App that posts `Review level` wasn't installed on the repo. The sync had copied a valid key, and the App still got a `404` when it asked for a token. A key says who you are, an installation says where you may act.
- **A check's name proves nothing.** A workflow on a branch posted a green `Review level` of its own. The PR stayed blocked, because the ruleset asks for the check *from that App* (`integration_id`). When the App posted the real one, the PR opened up.
- **An empty queue proves nothing either.** The first merges through the queue took 20 seconds and started no CI: nothing was required, so there was nothing to wait for. Only a merge made after the check became required showed the whole chain: the queue starts CI, CI's end starts the check, the check lets the merge through.
- **Order of two guards.** A repo can turn private between the list and its turn. The sync checked "merge commits off" first and stopped there, still believing the repo was public: the repo got no files, and its name went into a public report. Now it asks first whether the repo is still public. When a guard decides what may be *shown*, it goes before the guards that can fail.

- **The first real repo needed room made for it.** On an empty repo the sync's PR was green. On a copy of jamly it was red: prettier rejected 31 kit files and jest failed 6 of the kit's test files. The PR's branch belongs to the bot, so the fix had to land before it. Trying the sync's own `planRepo` on a copy of the repo showed all this without opening a PR, and the real PR was then identical to the simulated one, file by file.
- **The list was already there.** The first fix was three hand-written ignore lists. Then we saw that the lock lists every kit file, in the same commit as the files. A repo that reads it has nothing to keep in step. The lock became something others depend on, so `plan.js` says so next to its name.
- **A control can be blind too.** To prove that `kit-rules.md` loads, the plan searched the output of a headless session for its name. It found nothing before the sync, as hoped, and it would have found nothing after: that output never lists the files. Asking the session which files it was given worked, once tried on a repo where the answer was known.
- **A port can lose a flag.** The user pass's text was rewritten without jamly's values, and `--allowedTools "Bash(npm run as-user *)"` went with them. It looked like a value and was a permission: without it a headless pass agent can't run its one command. It now comes from the declared `command`.

## Where to look
- [protect.js](../../scripts/kit-sync/protect.js), `protect`: top to bottom, in the order things must happen.
- [plan.js](../../scripts/kit-sync/plan.js), `planRepo` and `readLock`: start here.
- [sync.js](../../scripts/kit-sync/sync.js), `decide`: open, update, close or leave alone.
- [report.js](../../scripts/kit-sync/report.js), `REASONS` and `lines`.
- [sync.test.js](../../scripts/kit-sync/sync.test.js), one block per requirement, over [fake-github.js](../../scripts/kit-sync/fake-github.js).
- [The guide](../guides/kit-sync.md), to run it.
