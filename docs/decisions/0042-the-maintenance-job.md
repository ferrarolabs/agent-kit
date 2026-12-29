# 0042 · The maintenance job: one job tidies the issues of the whole org

**Status:** accepted · 2026-12-27 · from [Sub-issues sort themselves, closed issues get Stage Done, finished Epics close](https://github.com/ferrarolabs/agent-kit/issues/249), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · amends [ADR 0041](0041-containers-and-work-how-issues-nest.md): containers are moved by the job, not by hand · first part of [the periodic maintenance job](https://github.com/ferrarolabs/agent-kit/issues/78)

## Context
[ADR 0041](0041-containers-and-work-how-issues-nest.md) made an Epic's state and Stage depend only on its sub-issues, and the dates a record of what happened. Done by hand, that is work nobody remembers. On 2026-12-27, 68 closed issues of agent-kit still had a Stage other than `Done`.

## Decision
- **One job in agent-kit serves every repo of the org** (Elia). It asks GitHub for the list at each run: not archived, with issues on. A new repo needs no setup. The board registry, `projects.json`, isn't used: an issue has Stage and dates with or without a board.
- **It keeps no state.** Each run reads everything, works out what should be, and writes only the difference. A run that fails or is cut off is repaired by the next. The one thing it can't work out is when it began, so that is a date in `config.json`: issues closed before it get no dates.
- **It also starts when an issue closes or reopens** (Elia). GitHub starts schedules late: the nightly board sync, set for 03:17 UTC, began between 09:28 and 10:45 on eight nights in a row. That event reaches only agent-kit's own issues. Other repos wait for the schedule.
- **Each run starts the next** (Elia, 2026-12-28, [issue](https://github.com/ferrarolabs/agent-kit/issues/266)). In the first 23 hours GitHub started 3 of about 140 scheduled runs: its documentation says it may delay or drop them. So when the job ends, it starts a second workflow, the clock. The clock waits on the 10-minute timer of the environment `maintain-clock`, using no runner, and starts the job. The schedule and the issue events stay, to restart a broken chain. The clock isn't started if the timer is missing: runs would follow with no pause.
- **Deepest first, by the links, not by the types.** One run closes a story and the Epic above it, at any depth.
- **It stops while the board sync runs**, and checks before every write. It has its own concurrency group: GitHub keeps one waiting run per group, so sharing the sync's would drop a sync.
- **An error is told once** (Elia). One issue, "Maintenance job: action needed", in the repo it is about, lists what the job can't do and closes itself. A repo that refuses a write is left at the first refusal, and told in agent-kit. The run is red only when an error is new. Red at every run would be a notification every 10 minutes.
- **A private repo is never named in public.** The logs are agent-kit's, which is public. That is also why the errors go to an issue inside each repo.
- **A sub-issue the job can't read stops it from touching the parent.** GitHub counts the sub-issues it hides, so the two numbers differ. Closing an Epic over hidden work would be worse than doing nothing.
- **It never writes `Ready`.** The names it may write are three, and a test checks them against the board's spec.

## Rejected
- **A workflow in each repo.** It would react at once everywhere, but each repo would need the org's token.
- **Reading only what changed since the last run.** It needs a state, and misses what a failed run left behind. A run costs 28 calls today, of 5,000 an hour; the summary warns over 500.
- **Reopening any closed container with open work.** Epics closed by hand over old open issues would all reopen on the first run. It reopens only for work created, added or reopened after the close.
- **An external clock**, such as Cloudflare. It is more exact, but needs an account and a key that can start workflows.

## Consequences
- About 140 runs a day in agent-kit's Actions page, and as many of the clock.
- Agents no longer move Epics and stories. Between two runs, a parent can be behind.
- **The order follows Priority.** So the last sub-issue, with the final checks, needs the lowest Priority among its siblings.
- An Epic whose own checks aren't a sub-issue closes without them. Eight containers got one before the job was switched on.
- What the job does shows as Elia's, until [agents have an account of their own](https://github.com/ferrarolabs/agent-kit/issues/113). Its comments start with "Maintenance job:".
- The board's Status doesn't follow yet. That part, when built, reuses `scripts/projects/status-plan.js`.
