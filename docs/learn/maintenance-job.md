# The maintenance job

## The feature
A job tidies the issues of every repo of the org, so nobody touches a field. It sorts sub-issues, sets Stage `Done` on closed issues, writes the start and end dates, and opens, closes and re-stages Epics and stories to match their sub-issues ([guide](../guides/maintenance-job.md), [ADR 0042](../decisions/0042-the-maintenance-job.md)).

## How it is layered

```text
.github/workflows/maintain.yml     when it runs, and with which token
.github/workflows/maintain-clock.yml  waits 10 minutes, then starts the job
scripts/maintain/maintain.js       runs the changes: the guard, the re-reads, the error issues
scripts/maintain/snapshot.js       reads GitHub: every repo, issue and list of sub-issues
scripts/maintain/plan.js           decides. Pure: a snapshot and the time in, a list of changes out
scripts/maintain/clock.js          starts the clock, if none is waiting
scripts/maintain/summary.js        turns the result into text, hiding private repos
scripts/maintain/fake-issues.js    a GitHub in memory, for the tests
scripts/lib/api.js                 the HTTP client, shared with the kit sync
```

`plan.js` never calls GitHub, and `snapshot.js` never decides. So "what would it do?" is the same code as "do it": without permission to write, the job stops after the plan and prints it.

## Concepts

**Reconcile, don't react.** The job doesn't handle "this issue was closed". It compares how things are with how they should be, and writes the difference. A lost event, a crash or a manual edit all repair themselves at the next run. A second run right after finds nothing to do: that is **idempotence**, and a test checks it.

```js
const set = (i, field, to) => {
  if ((i[field] ?? null) === to) return; // already right: no write
  changes.push({ key: i.key, field, from: i[field] ?? null, to });
  i[field] = to; // the next step sees it
};
```

React does the same: you describe the result, it works out the DOM changes.

**A chain instead of a schedule.** GitHub's `schedule` is best effort: 3 runs in 23 hours, out of about 140 asked for. A direct start (`workflow_dispatch`) is not a scheduled run, so it isn't dropped with them. Each run therefore starts the next, like `setTimeout` called again at the end of its own callback, instead of `setInterval`. That also means two runs never overlap. The weak point of a chain is one broken link, so the old schedule stays as the repair.

**Post-order visit.** An Epic depends on its stories, and a story on its tasks. Visiting the children before the parent lets one pass settle every level.

```js
const visit = (i) => {
  if (seen.has(i.key)) return;
  seen.add(i.key);
  kids(i).forEach(visit); // first the children
  moveContainer(i);       // then the parent, which reads their new state
};
```

**The fewest moves.** To sort a list on GitHub, each move is a call. The items already in the right relative order can stay: the longest such run is the *longest increasing subsequence*. Only the others move.

**Time of check, time of use.** Between reading and writing, someone may reopen an issue. So the job reads again just before it closes, reopens or sets `Done`. If something moved, it skips that issue and everything above it. The gap shrinks to one call; it is never zero.

**Mutation testing.** Tests that pass prove little if they would pass anyway. 76 rules were broken one at a time, and each time a test had to fail. Five survived at first: the broken code crashed before writing, and "wrote nothing" looked like a pass.

## Decisions
- [ADR 0042](../decisions/0042-the-maintenance-job.md): the whole org, no state, one error issue per repo, never `Ready`.
- The plan and its two rounds of objections are on [the issue](https://github.com/ferrarolabs/agent-kit/issues/249).

## Alternatives rejected
- **A workflow in each repo**, for an instant reaction everywhere: each would need the org's token.
- **Reading only what changed:** it needs a memory, and forgets what a failed run left.

## What testing found
- A date set in the future made the job refuse to start, as designed. It was the author's own mistake.
- With the real token, a date is written, read back and emptied as the fake GitHub does. Emptying an empty one answers 404, so the job empties only what is set.
- Setting the order by Priority moves the final checks up, unless they have the lowest one. That is now in the writing-issues skill.
- **A fake can share the author's mistake.** The job looked up an added sub-issue only if that sub-issue had changed since. On the real GitHub, adding one doesn't touch its `updated_at`, but the test set that date by hand, so it passed. An independent review compared it with real events and found it.
