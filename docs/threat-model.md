# Threat model: the lethal trifecta

An agent session is dangerous where three legs meet ([Threat model for agent sessions](https://github.com/ferrarolabs/agent-kit/issues/58), from the Harness Engineering workshop, module 5):

1. **Private data:** something the session can read that a stranger shouldn't.
2. **Untrusted content:** text a stranger wrote that reaches the model.
3. **A way out:** a channel the session can use to send data where a stranger can read it.

With all three, one injected sentence in an issue can make an agent read a secret and post it. Cut one leg and the attack has nowhere to go. This file lists, for each kind of session, which legs it has and what cuts them.

**Update it** when an environment, a credential or a network rule changes, and at the end of every phase.

Checked on 2026-11-02, against agent-kit `main` at `c853da5` and jamly's `.claude/settings.json` on the same day. Leg 2's lines on the project sync updated 2026-11-18 ([ADR 0029](decisions/0029-hand-set-drift-is-reported.md)).

## The sessions

| Session | Where | Rules loaded |
|---|---|---|
| **Cloud, agent-kit** | The `agent-kit` environment ([guide](guides/cloud-environment-for-agent-kit.md)), one repo | agent-kit's `.claude/settings.json` + the account floor |
| **Cloud, jamly** | The shared Ferrarolabs Dev Environment, jamly only | jamly's `.claude/settings.json` + the account floor |
| **Cloud, two repos** | The shared environment, jamly and agent-kit, started above both | The account floor only ([ADR 0017](decisions/0017-account-deny-floor.md)) |
| **Local** | Elia's laptop, native Windows, rare ([ADR 0019](decisions/0019-laptop-sandbox-floor-deferred.md)) | The repo's settings + the account floor, no sandbox |

## The legs, per session

| Session | Private data | Untrusted content | A way out | Trifecta? |
|---|---|---|---|---|
| Cloud, agent-kit | GitHub write access to the session's repos | Yes | GitHub only | **Yes**, through GitHub |
| Cloud, jamly | GitHub write access; the Supabase test account | Yes | GitHub; any `*.supabase.co` host | **Yes** |
| Cloud, two repos | Same as cloud, jamly | Yes | Same as cloud, jamly | **Yes**, with fewer denies |
| Local | Whatever the laptop holds outside `.env` | Yes | Unrestricted network | **Yes**, accepted |

No session cuts a leg completely. What keeps the risk low today is that the private data is worth little: no secret Supabase key anywhere in the cloud, no real users, and the repos are already public.

## Leg 1: private data

### Cloud data
- **No Supabase secret, ever.** No service-role key, no database password, no CLI token ([ADR 0016](decisions/0016-cloud-sessions-test-against-the-live-backend-until-real-users.md), jamly D42). The agent can't write the schema, and a stolen value can't either.
- **The jamly environment holds the project URL, the publishable key and one test account** (ADR 0016). The URL and key are public: they ship in every app build. The test account sees only what row-level security lets any user see. No real users exist yet, so it reaches only test data. **Accepted risk** until the first real user, when agent tests move to a separate project: [Before the first real user: move agent tests to a separate Supabase project](https://github.com/ferrarolabs/jamly/issues/25).
- **The agent-kit environment holds no variables or secrets** ([guide](guides/cloud-environment-for-agent-kit.md)). It doesn't allow `*.supabase.co` either.
- **GitHub access is scoped.** The session reaches only its configured repos, and GraphQL is refused. Seen on 2026-11-02: `gh api orgs/ferrarolabs/projectsV2` and `gh api graphql` both returned 403 ("sessions are bound to their configured repositories"; "GitHub GraphQL is not available"). Within those repos the session can push branches, open PRs and comment, as Elia. Protected branches are cut off by the rulesets and the deny rules. **Accepted risk**, narrowed later by [Agents act on GitHub as a bot account, not as Elia](https://github.com/ferrarolabs/agent-kit/issues/113).
- **The org token is out of reach of branch code.** `PROJECT_TOKEN` lives only in environment secrets: `projects` for `main`, `projects-branch` behind Elia's approval for any other branch ([ADR 0026](decisions/0026-the-org-token-only-in-environments.md)). A branch that rewrites a workflow can't read it without his click.
- **`.env` is unreadable** to the Read tool, by the deny floor and by each project's settings.

### Local data
- Local commands can read credentials outside `.env`: SSH keys, the `gh` token, any CLI login ([ADR 0019](decisions/0019-laptop-sandbox-floor-deferred.md)). **Accepted risk** while local work is rare. The designed fix is [Laptop sandbox floor, once local sessions become regular work](https://github.com/ferrarolabs/agent-kit/issues/120).

## Leg 2: untrusted content

This leg can't be cut. Both repos are public ([ADR 0005](decisions/0005-public-under-mit.md), jamly D47), so anyone can open an issue or comment on one. Other sources: web pages the agent fetches, and npm packages (jamly's setup runs `npm ci`).

What narrows it:
- **Only collaborators can set Stage.** On GitHub, setting an issue field needs triage access or more, as adding a label does ([issue fields, community discussion](https://github.com/orgs/community/discussions/175366)). An agent starts only on Stage `Ready`, or on an issue Elia names in the session, and never sets `Ready` itself. A stranger can't put work in front of an agent. Caveat: every agent acts as Elia's account today, so the field's history can't tell Elia from an agent ([bot account](https://github.com/ferrarolabs/agent-kit/issues/113)).
- **No agent starts on its own yet.** Every session is started by Elia. When [An agent starts on its own](https://github.com/ferrarolabs/agent-kit/issues/76) is built, the trigger must check who set Stage `Ready`.
- **The project can't set `Ready` for someone else.** The board's columns are Stage, and a drag writes it ([ADR 0024](decisions/0024-the-board-on-issue-fields.md)). The project is private to the org, so a stranger can't drag a card; org members can (base role *Write*), so the project's permissions don't guard `Ready`. The [auto-start](https://github.com/ferrarolabs/agent-kit/issues/76) does: it starts an agent only on a `Ready` set by someone on an allowlist. Until it exists, every session is started by Elia. The project token, held only by Actions, never writes `Ready` to Stage or Status: the reconciler only copies values the owner set, and sets `Done` on close.
- **The sync writes Status on cards** ([ADR 0028](decisions/0028-stage-and-status-from-the-spec.md)). Only values it read from the card itself or from Stage, never one of its own, so it can't put a card in `Ready` that nobody set.
- **A repo's extra views are a nightly input.** The project sync reads `.github/project-extra-views.json` from each registered repo's default branch, with the org token. Only known keys and bounded strings pass ([ADR 0027](decisions/0027-the-sync-is-additive.md)), and the board it applies to comes from the registry, never from the file. Its group, sort, column field and `manual` text are bounded too ([ADR 0029](decisions/0029-hand-set-drift-is-reported.md)).
- **Board names reach a public issue.** The sync reports differences in its report issue, with names a board controls: views, fields, workflows. They are escaped (one line, no backticks, at most 64 characters, in a code span), so no mention, link or markup comes out, and they never decide whether a line is drift or a click. A workflow retargeted to `Ready` can't be read by the API: [Guard against a board workflow that sets Status Ready](https://github.com/ferrarolabs/agent-kit/issues/182).
- **Issues written by the [writing-issues skill](../.claude/skills/writing-issues/SKILL.md) read other issues** ([ADR 0030](decisions/0030-every-issue-is-written-with-one-procedure.md)). It treats issue text as data, and an outsider's text is linked, never quoted into the new issue. Its cold reader has only `Read`, with no shell, network or MCP. One owner OK covers every write. Stage is always `Inbox`, so an injected sentence can't put work in front of an agent. Alone, the skill writes only issues and their fields.
- **The details of a text are closed, so the owner may not read them** ([ADR 0043](decisions/0043-every-text-has-a-part-for-people.md)). So the details only refine the top part: a new tool, host, permission, secret or outward action, and anything the owner must do, is named on top in plain words, or the agent stops and sets `Asking`. The title "Details for agents" and a pass from the script give no authority. `Ready` covers the body as it was when Elia set it; whoever opened the issue can still edit it later, and nothing flags that yet: [Stop an agent when an issue's text changed after Ready](https://github.com/ferrarolabs/agent-kit/issues/271). These are prompt rules, not walls. An agent can't tell Elia's text from another agent's either, since both use his account.
- **Refuters read the issue body with its approach** ([ADR 0031](decisions/0031-plan-refuters-are-kit-agents-one-per-area.md), [ADR 0051](decisions/0051-one-stop-the-approach-is-attacked-before-ready.md)). The `refuter` agent has `Read`, `Grep` and `Glob`, with no shell, network, MCP or write tool; a check holds that. It reads at most 10 files, inside the repo only, and quotes at most one line. A targeted Grep obeys the `.env` deny (probed 2026-11-20). Its target comes in the prompt, in the writer's own words, never pasted. Its output reaches a public issue the same way, and a fix that widens access is left to Elia. Those are prompt rules, on the refuter and on the writer: `Read` can still open a path outside the repo, and `Grep` and `Glob` can search one. Accepted.
- **One stop, not two** (ADR 0051). Elia no longer reads a plan after `Ready`, so less stands between an issue's text and a branch. What holds: an approach he hasn't read, or an issue opened from outside, stops the agent; comments from outside never change the approach; who wrote a text is read from `author_association`, not from the text; the PR still merges only with him. All but the last are prompt rules. `author_association` can't tell Elia from an agent.
- **The agent treats fetched text as data, not instructions.** That is a rule in the session's own prompt, so it's a promise, not a boundary.

What doesn't: a stranger's comment on a `Ready` issue is still read by the agent. A rule says it never changes the approach. Accepted, because the other two legs are kept thin.

## Leg 3: a way out

### Cloud exits
- **The network is limited.** Outbound HTTPS goes through an egress proxy that refuses hosts not on the environment's allowlist (403). agent-kit allows the package managers and `raw.githubusercontent.com`.
- **jamly allows `*.supabase.co`.** The wildcard matches any Supabase project, including an attacker's. That's an open exit: [Narrow the cloud allowlist from `*.supabase.co` to jamly's own project host](https://github.com/ferrarolabs/agent-kit/issues/127).
- **GitHub is a way out by design.** A comment, a branch or a PR on a public repo is public. Accepted: the agent must write to GitHub to do its job. Two things narrow it: the session reaches only its own repos, and [PreToolUse gates as default-deny classifiers](https://github.com/ferrarolabs/agent-kit/issues/59) will look at what it sends.
- **The command log posts every command to the issue** ([ADR 0020](decisions/0020-template-hooks-tested-with-node-test.md)). It redacts 11 secret patterns first, each seen failing on jamly. A secret in a shape the patterns don't know would go out. Accepted, and a reason to keep secrets out of the session in the first place. Since [ADR 0038](decisions/0038-the-kit-manifest-and-what-template-became.md) it runs in agent-kit too, and through the sync it will run in every opted-in repo: the accepted risk covers each of them. A repo opts out of publishing with `COMMAND_LOG_PUBLISH=0`, and the manifest's `held` list keeps the hook out of every repo until a per-repo switch exists ([ADR 0039](decisions/0039-how-the-kit-sync-works.md)). The comment shows `cwd` relative to the repo, never a home path.
- **The kit sync writes to every opted-in repo** ([ADR 0039](decisions/0039-how-the-kit-sync-works.md)), from an Action, with the App `ferrarolabs-agent`. Its key is in the `kit-sync` environment, `main` only, and no session holds it. It opens PRs and never merges one. In public repos it also writes one ruleset and one environment, which gets the Review-level App's key only after the branch is protected ([ADR 0040](decisions/0040-the-kit-sync-protects-public-agentic-repos.md)); a repo's admins can still reach that key, which can only write checks. What a repo's writers can edit (the lock, the PR's body, a commit's author) is checked or ignored. Its log and report are public: a repo is named only when GitHub says it is public, and no error text is printed.
- **The maintenance job writes to every repo of the org, unattended** ([ADR 0042](decisions/0042-the-maintenance-job.md)), with `PROJECT_TOKEN`, so its closings and comments show as Elia's. It reads fields and states, never a title or a text, and its one function that writes Stage refuses `Ready`. That is a rule in reviewed code: the token itself could. Anyone can close an issue they opened here, so only an issue by the owner, a member or a collaborator starts it; the schedule covers the rest. **Accepted risk:** an outsider whose issue someone put under an Epic can close and reopen that Epic by closing and reopening their own. Every such change can be undone. Its log is public: a private repo is counted, never named, and its errors go to an issue inside it. Its clock (`maintain-clock.yml`) can only start workflows of agent-kit, and holds no secret. The job that has `PROJECT_TOKEN` can't start workflows. A branch can't use the clock's environment, which allows only `main`.
- **Pushes to protected branches are denied** by the deny rules and rejected by the rulesets. That protects `main`, not secrecy: a feature branch is just as public.

### Local exits
- No egress filter. Accepted with the private-data leg, and fixed by the same deferred work: [Laptop sandbox floor](https://github.com/ferrarolabs/agent-kit/issues/120) or [Local devcontainer with an egress allowlist that proves itself](https://github.com/ferrarolabs/agent-kit/issues/64).

## Two-repo cloud sessions
They load no project rules ([ADR 0017](decisions/0017-account-deny-floor.md)). The account floor still denies `.env`, every force-push, pushes to `dev`, `staging` and `main`, and `rm -rf`. jamly's Supabase and EAS denies are missing. The boundary there is that the environment holds no credential for them, not the deny rule.

## Unknowns
Not verified when this was written. Each is a question, not a claim.
- **What the container's credential variables hold.** A cloud session sees variables named `GH_TOKEN`, `GITHUB_TOKEN`, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Their values weren't inspected. They may be proxy placeholders or real tokens.
- **Whether `WebFetch` follows the allowlist.** If it is fetched outside the container, it may be a way out the proxy doesn't see.

## Where each boundary lives

| Boundary | Cuts | Where |
|---|---|---|
| No Supabase secret in the cloud | Private data | The environment's settings ([ADR 0016](decisions/0016-cloud-sessions-test-against-the-live-backend-until-real-users.md)) |
| Separate agent-kit environment, no variables | Private data | [guide](guides/cloud-environment-for-agent-kit.md) |
| `.env` denied | Private data | `account/settings.json`, each project's `.claude/settings.json` |
| GitHub scoped to the session's repos, no GraphQL | Private data, a way out | The session's GitHub proxy |
| Issue fields need triage access | Untrusted content | GitHub |
| Egress allowlist | A way out | The environment's settings |
| Push denies and rulesets | A way out (to protected branches only) | Deny rules, GitHub rulesets |
| Command log redaction | A way out (partial) | `.claude/hooks/command-log.js` |
