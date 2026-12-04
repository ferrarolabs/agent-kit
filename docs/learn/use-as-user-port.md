# Learn — porting the user pass as a contract

> What [Port the user pass to template/](https://github.com/ferrarolabs/agent-kit/issues/209) added to `template/`, and why the kit took jamly's rules but none of its tools. How the pass works on jamly, with its browser driver and its guard, is in jamly's own PRs: [jamly#44](https://github.com/ferrarolabs/jamly/pull/44) and [jamly#47](https://github.com/ferrarolabs/jamly/pull/47).

## The feature in one paragraph

Before a PR with a user-visible change, a second agent that has read only the issue uses the change in the running app, at every screen size the project declares, and reports what a user would hit. The building agent fixes what it finds or asks the owner. On jamly that saves Elia his own 30–60 minute check. This PR gives every project made from the kit the same rules and the same pass agent. Each project still writes its own command to start its app and its own guard, because those depend on its stack. Until it has a guard proven to deny something, no pass runs.

## How it is laid out

```text
template/
├─ .claude/use-as-user.json                 every project value: screens, command, folders, helpers, owner
├─ .claude/skills/use-as-user/SKILL.md      the building agent: the gate, the contract, the rounds, posting
├─ .claude/skills/use-as-user/pass-agent.md the pass agent's brief: cases, verdicts, report
├─ .claude/agents/use-as-user-pass.md       the pass agent: 5 tools, Sonnet, points at its brief
├─ CLAUDE.md.template                       one link to the skill
└─ README.md                                jamly's tools, linked as references
scripts/check/template.js (+ .test.js)      keeps template/ generic and the contract whole
docs/decisions/0034-…                       why, and what is prompt-only
```

One job each. The declared file says *what* this project is. The skill says *how* the building agent runs a pass. The brief says *how* the pass agent judges. The check makes sure none of them drifts.

## Concepts worth knowing

**A contract, not an implementation.** The kit can't ship a script that starts "the app": one project is a web build against Supabase, the next a Go server. So the skill states six things a project's command must do, and each project meets them its own way:

```text
1. Put the test environment in known data, or have the pass create data under unique names.
2. Start the app.
3. Sign in where the app needs it.
4. Let the pass agent use the app at any declared viewport and save a screenshot of each screen it judges.
5. Stop everything when the run ends, pass or fail.
6. Exit non-zero when it can't start, naming what failed without printing a secret.
```

jamly's `scripts/as-user.js` meets all six; the PR has the table.

**One declared file, read only when needed.** Every value lives in `.claude/use-as-user.json`. `CLAUDE.md` loads in every session; this file is read only when a pass runs. The building agent pastes the values into the pass agent's prompt, so the pass agent never reads anything outside its own folder:

```bash
echo "Helpers: $(jq -c .helpers "$CFG")"
echo "Viewports: $(jq -c '{primary, viewports}' "$CFG")"
```

**Two groups of rules, on purpose.** *Shape* rules (the primary screen is listed, names unique, sizes positive integers, at most 8) hold for the template's own file. *Filled-in* rules (no `<…>` left, the run folder git-ignored) fail on it. So a project that copies the template and forgets to fill it in is stopped at the gate, not half-run:

```js
const placeholders = JSON.stringify(cfg ?? {}).match(/<[^<>"]*>/g);
if (placeholders) add('no-placeholder', `still a placeholder: ${placeholders[0]}`);
```

**A gate on a *proven* guard.** The pass agent has a shell and reads issue text, which anyone who can edit the issue wrote. A hook that limits it is the real protection. "A hook exists" isn't enough, since `exit 0` is a hook too, so the gate asks for the PR that showed the hook denying a call. That check is itself a written rule the building agent keeps; ADR 0034 lists every rule of that kind and the risk it carries.

**Tests that can fail, shown failing.** Every rule in `template.js` has a test that plants the fault: a `jamly` in the skill, a `Supabase` in a link's text, an extra tool, a reworded contract line, a size of `390.5`. To show the tests guard the code, four mutations of the check were each caught by a red test.

## Decisions

All in [ADR 0034](../decisions/0034-the-user-pass-is-ported-as-a-contract.md). Elia chose three of them on the issue: the gate needs a proven guard, the pass is for apps with screens for now, and every screenshot is looked at before it is posted.

## Alternatives rejected

- **Port jamly's guard, driven by the declared file.** It would work at once, but a generic guard is proven nowhere, and it is a tool in a kit that holds no tools.
- **Project values in `CLAUDE.md`.** Every session would pay for them, and the pass agent may not read `CLAUDE.md`.
- **Link jamly's scripts from the skill.** `template/` names no project. The references live in `template/README.md` and the inventory.

## What testing and running it found

- **A fresh agent filled in the template four times**, for a web app and a CLI, each time with only `template/` in front of it. Its guesses went from 14 to 2 that the template caused. The rest were things the sample project didn't say. The fixes:
  - what each key holds;
  - that `command` is everything before its argument;
  - that the gate stops at its first failed line, and what the `Asking` comment lists.
- **`git check-ignore` misses a folder that doesn't exist yet.** With `runs/` in `.gitignore`, `git check-ignore -q runs` fails until the folder exists, while `runs/pass-1` passes. The rule asks about a path inside the folder.
- **The link checker had two false alarms**: inline code in a heading, and an indented code fence. Filed as [check-links: anchors of headings with inline code, and indented code fences](https://github.com/ferrarolabs/agent-kit/issues/212). The skill's heading lost its backticks meanwhile.
- **A nested `.claude/skills/` is discovered.** Claude Code listed `template/.claude/skills/use-as-user` as a skill of agent-kit's own session, scoped to `template/`. Its description is 249 characters, about 60 tokens per session.

## Where to look

- The rules a building agent follows: `template/.claude/skills/use-as-user/SKILL.md`, from step 2, the gate.
- The checks: `scripts/check/template.js`, `declaredErrors` and `skillErrors`.
- A project checks its own file from its root: `node <agent-kit>/scripts/check/template.js --declared .claude/use-as-user.json`.
