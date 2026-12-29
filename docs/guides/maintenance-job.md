# The maintenance job

It keeps the issues of every repo of the org tidy, so nobody touches a field ([ADR 0042](../decisions/0042-the-maintenance-job.md)).

## What it does

| When | It |
|---|---|
| An issue is closed | sets Stage `Done`; on a Task or a Bug, sets Target date to that day |
| A Task or a Bug is `Working`, `Asking` or `In validation` | sets Start date, once |
| A Task or a Bug is reopened | empties Target date |
| An Epic or a story has a sub-issue past `Inbox`, or closed | sets it `Working`, with a Start date |
| All its sub-issues are closed | closes it, with a comment |
| One is reopened, added or created after that | reopens it, with a comment |
| Sub-issues are out of order | sorts them: open by Priority, then completed, then not planned |

It never sets `Ready`, and never changes the Stage of an open Task, Bug or Decision.

## When it runs
- About every 10 minutes: each run, when it ends, starts a clock that waits 10 minutes and starts the next run. The clock is [its own workflow](https://github.com/ferrarolabs/agent-kit/actions/workflows/maintain-clock.yml).
- About a minute after an issue **of agent-kit** closes or reopens.
- By hand, from [its page](https://github.com/ferrarolabs/agent-kit/actions/workflows/maintain.yml): *Run workflow*. It only shows what it would change, unless you tick *write*.

A run's summary lists every change. Private repos are only counted.

## When something is wrong
The job opens **"Maintenance job: action needed"** in the repo it is about, with Stage `Asking`. It closes it when nothing is left. If that repo refuses the job, the issue is in agent-kit.

| It says | Do |
|---|---|
| `can't be changed (403)`, or `can't be read (403)` or `(404)` | The token `projects-actions` doesn't reach that repo. Add the repo to it, with Issues: read and write. Only the owner can |
| `a sub-issue is where the job can't read it` | The same, for the repo that sub-issue is in. Until then the parent is yours to close |
| `(500)`, `(502)`, `no answer` | GitHub's. It goes away by itself |

- **"Stopped: the board sync is running"** is normal. The next run goes on.
- **The runs stopped:** a broken chain restarts by itself when GitHub's schedule fires, a few times a day, or when an issue of agent-kit closes. To restart it now, run the job by hand. If its page says it is disabled, enable it first: GitHub turns off workflows with a schedule after 60 days with no activity in a public repo.
- **The run is red with "needs a wait timer":** the environment `maintain-clock`, in agent-kit's *Settings → Environments*, lost its timer. Set *Wait timer* to 10 minutes, for the branch `main` only. It holds no secret.
- **To make it run less often,** disable the clock on its page. GitHub's schedule and the issue events stay.
- **To stop it moving Epics and stories,** set `containers` to `false` in `scripts/maintain/config.json`, by PR. To stop it all, disable both workflows on their pages.
