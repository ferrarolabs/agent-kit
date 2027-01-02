# Roadmap

Each phase is useful on its own and has a verifiable **exit criterion**. We don't move to the next phase until it's met. Pieces run first on a real repo, jamly or agent-kit itself. This repo's live files are the original, and a sync gives each opted-in repo a copy by PR ([ADR 0036](decisions/0036-the-kits-live-files-are-the-original-synced-by-pr.md)). Phase 4 adds a second project.

## Areas and tiers
Since 2026-12-06 open issues are grouped under area Epics, and each one's Priority says its tier. Product work comes first: the kit gets only what that work needs now.

**Back to the apps first** (Elia, 2026-12-25, [ADR 0049](decisions/0049-phase-1-closes-on-its-exit-test.md)). The milestone [Phase 1 · Foundations](https://github.com/ferrarolabs/agent-kit/milestone/1) holds only what comes before the apps: three Epics, the kit sync, the issue standard and the work flow, plus the simple part of the issue automation: [sub-issues sort themselves, closed issues get Stage Done, finished Epics close](https://github.com/ferrarolabs/agent-kit/issues/249). New controls and security work wait until the apps are moving: build first, add checks later. The exception is [the sync's protection](https://github.com/ferrarolabs/agent-kit/issues/245), already built: it is only proven live. What Phase 1 still has to prove doesn't hold it open. The useful rest sits in [Improvements to pick one at a time while building the apps](https://github.com/ferrarolabs/agent-kit/issues/247), and is picked one at a time once a jamly feature is under way. A new idea goes there, unless one of the three Epics can't close without it.

- **Top tier, 70 to 100:** needed before going back to product work.
- **Middle tier, 30 to 69:** a minimal version while developing, made robust later.
- **Parked, under 30:** frozen until product work asks for it.

| Area | Epic | Tier |
|---|---|---|
| Issue standard | [Issue standard: every issue nests, sizes and reads the same way](https://github.com/ferrarolabs/agent-kit/issues/224) | top |
| Board and issue automation | [Board and issue automation: jobs keep the board and the fields right](https://github.com/ferrarolabs/agent-kit/issues/225) | middle |
| Work flow, from an idea to a PR | [Build the work flow, from an idea to a PR](https://github.com/ferrarolabs/agent-kit/issues/150) | top |
| The kit in every org repo | [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85) | top |
| Improvements while building the apps | [Improvements to pick one at a time while building the apps](https://github.com/ferrarolabs/agent-kit/issues/247) | middle |
| Sensors and quality (Phases 2 and 5) | [Sensors and quality gates](https://github.com/ferrarolabs/agent-kit/issues/226) | parked |
| Long autonomy and parallelism (Phases 3 and 6) | [Long autonomy and parallelism](https://github.com/ferrarolabs/agent-kit/issues/227) | parked |
| Agent security and identity | [Agent security and identity](https://github.com/ferrarolabs/agent-kit/issues/228) | parked |

## Phase 0 · Plan ✅
- [x] Goal, principles and architecture in [PLAN.md](PLAN.md)
- [x] First decisions in [decisions/](decisions/)

**Exit:** the plan is written and approved by me.

## Phase 1 · Foundations (on jamly) ✅

Closed on 2027-01-01 ([ADR 0049](decisions/0049-phase-1-closes-on-its-exit-test.md)). Its exit test is recorded as passed on 2026-11-12: [set what I play in this band](https://github.com/ferrarolabs/jamly/pull/17), merged on 2026-10-31, a real feature built by a cloud session and merged with Elia writing no code ([Phase 1 exit test](https://github.com/ferrarolabs/agent-kit/issues/9)). The session was started from the phone, as Elia confirmed on 2027-01-01. Closed doesn't mean all proven: what isn't comes first.

### Still to prove
Built but never seen working as the line asks, or still missing a piece. Whoever closes the issue moves the line back to the checklist, ticked.

- [Merge queue on `main`](https://github.com/ferrarolabs/agent-kit/issues/111) (ADR 0015): CI runs on `merge_group`. **Proof:** [the queue is seen stopping a red PR](https://github.com/ferrarolabs/agent-kit/issues/286). All 57 runs so far were green.
- [Board redefined on issue fields](https://github.com/ferrarolabs/agent-kit/issues/140) (ADR 0024): columns on Stage, five views, Status aligned both ways by the reconciler, a private project, one token held only by Actions, in [project-boards.md](project-boards.md). **Proof:** Stage and Status kept equal by [the reconciler](https://github.com/ferrarolabs/agent-kit/issues/78), still to build. The template is applied and its live tests ran; T11 failed, so no column limit.
- Decided issue data in org issue fields ([ADR 0046](decisions/0046-a-field-is-a-decision.md)); Stage mirrored with Status by a [10-minute reconciler](https://github.com/ferrarolabs/agent-kit/issues/78) (ADR 0009, proposed). Cloud sessions [can read and set them](https://github.com/ferrarolabs/agent-kit/issues/24); Stage has replaced the agent labels ([the migration](https://github.com/ferrarolabs/agent-kit/issues/144)); the reconciler is still to build. **Proof:** the same [reconciler](https://github.com/ferrarolabs/agent-kit/issues/78).
- [Stage and Status come from the spec](https://github.com/ferrarolabs/agent-kit/issues/176) (ADR 0028): the org's Stage field and every board's Status follow `stage` in the spec; no card loses its column. **Proof:** [a test board keeps every card when its columns change](https://github.com/ferrarolabs/agent-kit/issues/288).
- [Account deny floor](https://github.com/ferrarolabs/agent-kit/issues/103) (ADR 0017): `account/settings.json` and a SessionStart hook, installed by `account/install.sh`. Probed: 19 of 19 push cases and `rm -rf` denied with only the floor loaded. The setup script runs the installer. **Proof:** [the floor is seen holding in a session with two repos](https://github.com/ferrarolabs/agent-kit/issues/287).
- [Every feature PR ships a learn note](https://github.com/ferrarolabs/agent-kit/issues/91) (ADR 0013): rule written in `account/CLAUDE.md`. **Proof:** deferred by Elia on 2027-01-01. He doesn't much like how the notes turned out: [a format that works for him](https://github.com/ferrarolabs/agent-kit/issues/285). Until then the rule holds.

### What it produced
- **A kit that reaches other repos by itself.** The live files here are the original, and the sync carries them to jamly by PR.
- **Boundaries on what can't be undone.** Protected branches, deny rules, keys only for `main` or a run Elia approves, and a review level that a PR can't go under.
- **One way from an idea to a PR.** Issues written by one procedure, plans that six agents try to break, and a PR only when the work is complete.
- **Issues and boards that keep themselves tidy.** One standard for types, size, fields, labels and text, and two jobs that hold it.
- **A record.** Decisions, learn notes, and every command of a session.

### What it taught
- **A check that never failed proves nothing.** The first push deny rules stopped 3 of 12 ways to reach a protected branch ([jamly#5](https://github.com/ferrarolabs/jamly/pull/5)).
- **Two green PRs can break `main` together.** It happened, and the merge queue came from it ([ADR 0015](decisions/0015-merge-through-a-merge-queue.md)).
- **Two copies of a rule drift apart.** `template/` was removed, and one original is synced ([ADR 0036](decisions/0036-the-kits-live-files-are-the-original-synced-by-pr.md)).
- **Using the app finds what tests miss.** The first run as a user found a real bug that every unit test had passed ([ADR 0016](decisions/0016-cloud-sessions-test-against-the-live-backend-until-real-users.md)).
- **Settings load only from the folder a session starts in.** Above two repos, `rm -rf` ran ([the issue](https://github.com/ferrarolabs/agent-kit/issues/103)).
- **The owner's attention is the scarce part.** Issues and plans were too long and too technical to follow. Every text now opens with a part for people ([ADR 0043](decisions/0043-every-text-has-a-part-for-people.md)).
- **The kit can eat the time meant for the app.** On 2026-12-25 Elia put the apps back first ([ADR 0049](decisions/0049-phase-1-closes-on-its-exit-test.md)).

### Checklist
- [x] jamly's `CLAUDE.md` written as a short contract, with the definition of done and who holds each line ([jamly#1](https://github.com/ferrarolabs/jamly/pull/1))
- [x] Permissions in `.claude/settings.json`: deny secrets and irreversible commands ([jamly#1](https://github.com/ferrarolabs/jamly/pull/1))
- [x] CI on GitHub Actions: test, lint, typecheck, on pushes to every long-lived branch ([jamly#1](https://github.com/ferrarolabs/jamly/pull/1))
- [x] Issue templates: feature and bug ([jamly#1](https://github.com/ferrarolabs/jamly/pull/1))
- [x] Labels as code and a project board spec: labels carry the agent workflow, the Project is for planning ([jamly#1](https://github.com/ferrarolabs/jamly/pull/1))
- [x] One project template, built and checked by `scripts/projects/build-project.js` ([board design](project-boards.md), ADR 0007): the org template [Agent work](https://github.com/orgs/ferrarolabs/projects/3). Its `--check` mode was seen failing on a hand-edited filter
- [x] [Template on issue fields](https://github.com/ferrarolabs/agent-kit/issues/20) (ADR 0024): spec and script rewritten, `check` with negative tests, `--prune` for the template. Built from `main` (`check` red, `build`, `check` green) and finished by hand: Stage as columns, workflows, group and sort, private. T11 failed, so no column limit
- [x] Repo projects created as copies of the template ([Create the projects as copies](https://github.com/ferrarolabs/agent-kit/issues/22), ADR 0008) with `build-project.js --from-template`: [agent-kit](https://github.com/orgs/ferrarolabs/projects/4) and [Jamly](https://github.com/orgs/ferrarolabs/projects/5). T8, T9 and T10 passed live; linking to the repo stays by hand until [the token can](https://github.com/ferrarolabs/agent-kit/issues/168)
- [x] Board views: group-by, sort and workflows set by hand on the template (the API can't), 2026-11-11
- [x] [Issue structure](https://github.com/ferrarolabs/agent-kit/issues/139) (ADR 0022): five issue types, six issue fields, in [issue-structure.md](issue-structure.md). Types and fields created in the org settings ([Create the issue types and fields](https://github.com/ferrarolabs/agent-kit/issues/143)); every open issue of agent-kit and jamly migrated, Stage is the handshake ([the migration](https://github.com/ferrarolabs/agent-kit/issues/144))
- [x] [Labels say which part of the project](https://github.com/ferrarolabs/agent-kit/issues/155) ([ADR 0047](decisions/0047-one-closed-set-of-labels-the-part-of-the-project.md)): one closed set of 13 for every repo
- [x] [Every repo has the 13 labels and no other](https://github.com/ferrarolabs/agent-kit/issues/279) ([ADR 0048](decisions/0048-the-labels-are-set-once-by-a-script.md)): set once, by a script, on 2026-12-31. The writing-issues skill sets them on each new issue
- [x] [Agents own their PR to the end](https://github.com/ferrarolabs/agent-kit/issues/89) (ADR 0012): rule written in `account/CLAUDE.md` and this repo's `CLAUDE.md`. Seen on [a jamly PR](https://github.com/ferrarolabs/jamly/pull/76) on 2027-01-01: followed to green, with its pictures and learn note, unasked ([the check](https://github.com/ferrarolabs/agent-kit/issues/258)). Its checks were green at the first try, so a red one is still unseen
- [x] [The work flow, from an idea to a PR](https://github.com/ferrarolabs/agent-kit/issues/137) (ADR 0023): [guide](guides/work-flow.md), rules in `account/CLAUDE.md` and this repo's `CLAUDE.md`. Its pieces (spec skill, refuters, review-level check, PR template, e2e) are [their own issues](https://github.com/ferrarolabs/agent-kit/issues/150). The [plan refuters](https://github.com/ferrarolabs/agent-kit/issues/152) exist (ADR 0031). Since 2027-01-02 [the issue says how the work is built, and is attacked before `Ready`](https://github.com/ferrarolabs/agent-kit/issues/174) (ADR 0051): one stop instead of two, and one `refuter` with a target chosen for each issue, kept read-only by `scripts/check/agents.js`. The [review level is the PR's own field](https://github.com/ferrarolabs/agent-kit/issues/160) (ADR 0032), written by `scripts/review-level/set.js`. The [Review-level check](https://github.com/ferrarolabs/agent-kit/issues/153) (ADR 0033) compares it with the floor of the files touched, posted by a dedicated App, and required on `main` and on jamly's `dev`. [Every checkable issue line has an ID](https://github.com/ferrarolabs/agent-kit/issues/214) (ADR 0035): `R` and `D` lines in the templates and forms, kept by `scripts/check/issue-bodies.js`, and the PR's `## Requirements met` table as the gate; the check comparing them, [the jamly Requirements check](https://github.com/ferrarolabs/agent-kit/issues/215), is built but doesn't work yet, and blocks nothing. jamly [has the rules](https://github.com/ferrarolabs/agent-kit/issues/148). Seen on [the jamly toast](https://github.com/ferrarolabs/jamly/pull/80) on 2027-01-02: from the idea to the merge, with no step skipped or done by hand ([the check](https://github.com/ferrarolabs/agent-kit/issues/259)). The agent that tries the app was refused when it delivered its report, and left it in a file: [the bug](https://github.com/ferrarolabs/jamly/issues/81)
- [x] [Sub-issues sort themselves, closed issues get Stage Done, finished Epics close](https://github.com/ferrarolabs/agent-kit/issues/249) ([ADR 0042](decisions/0042-the-maintenance-job.md)): the maintenance job, on every repo of the org
- [x] Claude GitHub App on the `ferrarolabs` org, all repos: a cloud session pushed a branch and opened a PR (2026-10-31)
- [x] [`gh` working in cloud sessions](https://github.com/ferrarolabs/agent-kit/issues/70) with an org token: REST only; GraphQL and org paths are blocked, so project scripts go through [an Action](https://github.com/ferrarolabs/agent-kit/issues/83)
- [x] [Boards follow the spec every night](https://github.com/ferrarolabs/agent-kit/issues/175) (ADR 0027): the sync adds and fixes, never deletes; one report issue. Checked 2027-01-01: [the scheduled run from `main`](https://github.com/ferrarolabs/agent-kit/actions/runs/53130647767) found the three boards equal to the spec
- [x] [Drift in what the API can't set is reported](https://github.com/ferrarolabs/agent-kit/issues/67) (ADR 0029): sort, group, column field and workflow on/off compared with the spec, and a difference listed in the report issue with a link to fix it. Checked 2026-11-18: a sort changed by hand on Jamly opened the issue for Jamly only, and restoring it closed the issue
- [x] [The org token only in environments](https://github.com/ferrarolabs/agent-kit/issues/173) (ADR 0026): `main` runs free, branch runs wait for Elia. Checked 2026-11-16: a `main` run passed with no approval, a branch run waited, and the repository secret is deleted
- [x] Branch protection on `dev`, `staging`, `main`: PR + green CI required. Proven: a direct push is rejected, a red PR is blocked, a green one merges ([jamly#2](https://github.com/ferrarolabs/jamly/issues/2))
- [x] Push deny rules probed: 12 ways to push to a protected branch denied, feature branches allowed ([jamly#5](https://github.com/ferrarolabs/jamly/pull/5)). The probe is now a kit script, [scripts/probe/](../scripts/probe/README.md): its first run found `--force-with-lease` not denied
- [x] Repos public (rulesets need it on Free), under the `ferrarolabs` organization (ADR 0005, ADR 0006)
- [x] Agents recover before they escalate (ADR 0010): in this repo's `CLAUDE.md` and in `account/CLAUDE.md`
- [x] [Every issue is written with one procedure](https://github.com/ferrarolabs/agent-kit/issues/151) (ADR 0030): the `writing-issues` skill finds the type, the real need and every gap, writes the type's body, and has it cold-read. In `.claude/skills/`, the original for every repo. The cold reader was seen catching a seeded ambiguous body, and the template test seen red. Checked 2026-11-19: Elia described a rough idea without naming the skill; it loaded by itself, reframed the need, asked one question at a time, ran two cold reads, and wrote [Night picks](https://github.com/ferrarolabs/agent-kit/issues/188) after his OK
- [x] [How issues nest](https://github.com/ferrarolabs/agent-kit/issues/207) ([ADR 0041](decisions/0041-containers-and-work-how-issues-nest.md)): Epics and stories only group, Tasks, Bugs and Decisions are the work, three levels at most, in [issue-structure.md](issue-structure.md#how-issues-nest). The open issues follow with [the conversion](https://github.com/ferrarolabs/agent-kit/issues/254)
- [x] [Every text on GitHub has a part for people and a part for agents](https://github.com/ferrarolabs/agent-kit/issues/269) ([ADR 0043](decisions/0043-every-text-has-a-part-for-people.md)): the [writing standard](issue-structure.md#the-writing-standard), six templates, and a script that checks a text before it is posted. The open issues follow with [the rewrite](https://github.com/ferrarolabs/agent-kit/issues/270)
- [x] [How big an issue is](https://github.com/ferrarolabs/agent-kit/issues/268) ([ADR 0045](decisions/0045-how-big-an-issue-is.md)): one result, one agent, one PR, at most 10 checkable lines, in [issue-structure.md](issue-structure.md#how-big-an-issue-is). Two agents sorted every open Task and Bug the same way
- [x] [What becomes a field](https://github.com/ferrarolabs/agent-kit/issues/146) ([ADR 0046](decisions/0046-a-field-is-a-decision.md)): a field holds a decision, a measurement is never a field, and the two dates are the only exception for now, in [issue-structure.md](issue-structure.md#what-becomes-a-field). Where measurements go is [its own decision](https://github.com/ferrarolabs/agent-kit/issues/277)
- [x] [One guide and one GitHub template for each issue type](https://github.com/ferrarolabs/agent-kit/issues/147) ([ADR 0044](decisions/0044-one-guide-and-one-template-per-issue-type.md)): better sections, a guide with a filled example per type in the `writing-issues` skill, and six templates in `.github/ISSUE_TEMPLATE/`, kept equal by `scripts/check/issue-bodies.js`. Checked 2027-01-01: Elia saw the six work on the "New issue" page. [The kit sync carries them](https://github.com/ferrarolabs/agent-kit/issues/274) to every opted-in repo
- [x] `account/CLAUDE.md` installed by the cloud setup script (2026-10-31). A session started with the file in `~/.claude/` loads it as global instructions
- [x] [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85) ([ADR 0036](decisions/0036-the-kits-live-files-are-the-original-synced-by-pr.md)): repos opt in through the `harness` property and get the kit, its environments and keys by PR. Started 2026-12-05, ahead of Phase 4, by Elia's choice. Checked 2027-01-01: jamly, the only repo opted in, got the kit by [its PR](https://github.com/ferrarolabs/jamly/pull/61), and [the latest sync run](https://github.com/ferrarolabs/agent-kit/actions/runs/53146003504) says it is up to date; [its last update](https://github.com/ferrarolabs/jamly/pull/66) has merged since
  - [x] [The ADR, and the rules rewritten to match](https://github.com/ferrarolabs/agent-kit/issues/218)
  - [x] [The kit manifest and kit-rules.md; template/ removed](https://github.com/ferrarolabs/agent-kit/issues/231) ([ADR 0038](decisions/0038-the-kit-manifest-and-what-template-became.md)): `kit-manifest.json` and `kit-seeds/`, checked by `scripts/check/manifest.js`; the shared rules in `.claude/kit-rules.md`; the command log runs in agent-kit
  - [x] [The org's Apps, the harness property and the kit-sync environment](https://github.com/ferrarolabs/agent-kit/issues/230) ([ADR 0037](decisions/0037-two-apps-split-by-where-the-key-lives.md)): set up by Elia 2026-12-07. Checked by [the first dry run](https://github.com/ferrarolabs/agent-kit/actions/runs/51366601793) of the kit sync
  - [x] [The kit sync opens a PR in every agentic repo, into its default branch](https://github.com/ferrarolabs/agent-kit/issues/232) ([ADR 0039](decisions/0039-how-the-kit-sync-works.md)): `scripts/kit-sync/` and `kit-sync.yml`, tested on a fake GitHub ([guide](guides/kit-sync.md)). Merged 2026-12-23
  - [x] [The kit sync proven live, on a sandbox repo](https://github.com/ferrarolabs/agent-kit/issues/239): eight proofs on `kit-sandbox`, from the first PR to the opt-out
  - [x] [The kit sync protects each public agentic repo and sets up its Review level check](https://github.com/ferrarolabs/agent-kit/issues/233) ([ADR 0040](decisions/0040-the-kit-sync-protects-public-agentic-repos.md)): `scripts/kit-sync/protect.js`, tested on a fake GitHub
  - [x] [The kit sync's protection proven live, on the sandbox repo](https://github.com/ferrarolabs/agent-kit/issues/245): the ruleset, the key and the required check on `kit-sandbox`, two attempts to get round them, one merge through the queue with the check required, and the opt-out
  - [x] [jamly opts in to the kit sync](https://github.com/ferrarolabs/agent-kit/issues/234): the kit's 36 files in [one PR](https://github.com/ferrarolabs/jamly/pull/61), nothing of jamly's lost, and its `CLAUDE.md` down to its own rules
- [x] Cloud environment configured: setup script, network allowlist, no Supabase secret keys. Until real users, the live project's URL, publishable key and a test account are allowed for agent tests (ADR 0016). Checked 2027-01-01 on jamly's environment: it has a setup script, allows only jamly's own Supabase host and the Expo docs besides the package managers, and its variables are the project URL, the publishable key, the test account and a GitHub token
- [x] [Kit aligned with jamly at every harness merge](https://github.com/ferrarolabs/agent-kit/issues/101) (ADR 0014): [inventory](inventory.md) of every harness piece on jamly. Superseded by ADR 0036 for its direction
- [x] [Sessions open from the repo root](https://github.com/ferrarolabs/agent-kit/issues/3): [guide](guides/open-sessions-from-the-repo-root.md), proven by a headless probe. Multi-repo cloud sessions [load no project deny rules](https://github.com/ferrarolabs/agent-kit/issues/103)
- [x] [Personal deny floor](https://github.com/ferrarolabs/agent-kit/issues/8): `install.sh` merges the floor into an existing `settings.json`. The laptop sandbox floor is designed and [deferred](https://github.com/ferrarolabs/agent-kit/issues/120) (ADR 0019): native Windows has no sandbox, and work is cloud-first
- [x] [Model policy](https://github.com/ferrarolabs/agent-kit/issues/28) (ADR 0021): Haiku, Sonnet or Opus by kind of work, always by full id, in [guides/model-policy.md](guides/model-policy.md) and linked from jamly's `CLAUDE.md`. Checked 2027-01-01, jamly links it: [jamly's `CLAUDE.md`](https://github.com/ferrarolabs/jamly/blob/b3cf63819f6b0d66a5e78b8ec94abea2b6b04d4e/CLAUDE.md#L108)
- [x] [Command log](https://github.com/ferrarolabs/agent-kit/issues/39): every Bash command, its outcome and the loaded settings, upserted as one comment per session on the branch's issue. Proven on [jamly#31](https://github.com/ferrarolabs/jamly/pull/31), ported to the kit, live in `.claude/hooks/` since ADR 0038, tested in the kit's CI (ADR 0020)
- [x] [User pass ported as a contract](https://github.com/ferrarolabs/agent-kit/issues/209) (ADR 0034): jamly's pass before the PR ([jamly#44](https://github.com/ferrarolabs/jamly/pull/44), [jamly#47](https://github.com/ferrarolabs/jamly/pull/47)) in `.claude/skills/use-as-user/`, with the pass agent and one declared file per project. No tool: a project writes its own `as-user` command and guard, and no pass runs before the guard is proven. Kept generic by `scripts/check/template.js`. Provisional until a second project implements it

- [x] [Harness diagnosed with the 5×4 matrix](https://github.com/ferrarolabs/agent-kit/issues/56): [harness-matrix.md](harness-matrix.md), top three gaps linked to their issues. Re-run at the end of every phase
- [x] [Tools counted and cut](https://github.com/ferrarolabs/agent-kit/issues/57) (ADR 0025): [tools.md](tools.md) lists every MCP server, plugin and skill, cloud and local. agent-kit's settings cut 15 skills and `Claude_Docs`: 3,861 tokens per cloud session, 0.8k locally. Account skills `morning`, `import-memory`, `google-workspace` deleted. Checked with `/context` after the merge, 2026-11-12. Locally, 63k of MCP tools remain, almost all the desktop app's, and the Claude Docs connector still loads under a UUID name. The [rule for adding a tool](guides/adding-a-tool.md) is written
- [x] [Threat model for agent sessions](https://github.com/ferrarolabs/agent-kit/issues/58): [threat-model.md](threat-model.md) says which legs of the lethal trifecta each session has and what cuts them. Every session has all three; the private data is kept worth little. The open exit, `*.supabase.co`, is [its own issue](https://github.com/ferrarolabs/agent-kit/issues/127)
- [x] [agent-kit harnessed itself](https://github.com/ferrarolabs/agent-kit/issues/55): "Working as an agent" in `CLAUDE.md`, `.claude/settings.json` (probed in a cloud session: 19 of 19 with the rules, 4 of 19 without), issue templates, and its own [cloud environment](guides/cloud-environment-for-agent-kit.md). Checked 2026-11-01: a session on that environment had the account layer installed, no Supabase variables, Supabase blocked, and the probe at 19 of 19

**Exit:** a real issue implemented by a cloud session started from my phone, with a PR and green CI, without me writing code.

## Phase 2 · Sensors — proposed, not started
Today an agent can say "done" with a red test, and only CI finds out, after the push. This phase makes it notice first. **When, and whether it comes next, is Elia's choice**, after the first app feature passes the whole flow ([ADR 0049](decisions/0049-phase-1-closes-on-its-exit-test.md)).

In this order: the hook calls the skill's checks, and the critic judges what checks can't.
- [ ] [`verify-done` skill](https://github.com/ferrarolabs/agent-kit/issues/29): runs every machine-checkable line of the definition of done and reports one row per line, with the real output
- [ ] [Stop hook](https://github.com/ferrarolabs/agent-kit/issues/30) that refuses to finish with red tests, lint or typecheck, and sends back the real error. It calls the same checks. It blocks a limited number of times in a row, then lets go and reports, and its run time is measured. Known hole: an agent can still edit the tests that judge it ([Protect the grader](https://github.com/ferrarolabs/agent-kit/issues/61))
- [ ] [`critic` subagent](https://github.com/ferrarolabs/agent-kit/issues/32): reads the diff against the issue, once per PR, and never edits
- [ ] [PostToolUse hook](https://github.com/ferrarolabs/agent-kit/issues/31): format and lint on changed files
- [ ] Every hook made to fail on purpose once

**Exit:** I've watched an agent try to finish with a red test, get blocked, and fix it on its own.

## Phase 3 · Long autonomy
- [ ] `docs/progress.md` convention
- [ ] Idempotent `resume-work` skill
- [ ] Cloud scheduled task that resumes work
- [ ] "I need you" signal when the agent is blocked
- [ ] [An agent starts on its own](https://github.com/ferrarolabs/agent-kit/issues/76) when an issue gets Stage `Ready`
- [x] Command log (Record column): moved to Phase 1 and done there

**Exit:** a feature moves forward for 24 hours without me, across at least one usage limit.

## Phase 4 · Extraction into the kit
- [ ] A second repo opts in through the sync. jamly is the first
- [ ] Account-level skills: `write-spec`, `critic`, `explain-feature`

**Exit:** a second repo opts in through the sync and gets the kit in one PR, and a kit update reaches jamly through the sync's PR.

## Phase 5 · Continuous quality
- [ ] `explainer` subagent and `docs/learn/`
- [ ] Weekly codebase auditor, one theme at a time, at most 5 issues
- [ ] Harness eval set: 10 tasks in `evals/` drawn from real failures
- [ ] Every recurring agent mistake becomes a rule, a hook or an eval task

**Exit:** a month of auditor issues triaged, and the eval set running on every change to the kit.

## Phase 6 · Parallelism
- [ ] 2–3 sessions in parallel on different areas of the code
- [ ] PR auto-fix
- [ ] Agent teams for review and debate on hard decisions
- [ ] (Optional) a view of what the agents are doing

**Exit:** a week with several features moving in parallel, with no conflicts between branches.
