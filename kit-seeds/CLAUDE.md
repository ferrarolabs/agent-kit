@.claude/kit-rules.md

# <Project> — project context

<!--
Seeded by agent-kit's sync, once: from now on this file is the repo's own. Line 1
imports the kit's rules; keep it. Keep the rest short: only what the code can't say. Replace every <…>.
-->

<What the project is, in two lines. What is being built right now.>

## Read these before doing anything substantial

| Question | Document |
| --- | --- |
| What are we building and why? | <link> |
| What is in scope right now? | <link> |
| How is it built? | <link> |
| Why is it like this? | [docs/decisions/](docs/decisions/README.md) |

## The things most likely to be got wrong

1. <The pitfall a capable newcomer would fall into, and why.>

## Commands

```text
<install>
<typecheck>
<lint>
<format check>
<test>
```

## Project rules

The kit's rules ([.claude/kit-rules.md](.claude/kit-rules.md)) read this section.

- **The owner:** <the owner's GitHub login, without @>.
- **The default branch:** <dev>. Branches only the owner promotes: <dev, staging, main;
  they flow dev → staging → main>.
- **Irreversible commands** you never run: <database pushes, deploys, store
  submissions>. Write the change as a file and say in the PR that it needs applying.
  They are also denied in `.claude/settings.json`.

## Definition of done

Who holds each line:

- You used the result as a user would ([use-as-user skill](.claude/skills/use-as-user/SKILL.md))
  _(you, before the PR)_
- Typecheck, lint, format, tests pass: `<the four commands joined with &&>` _(you,
  before saying done; CI on the PR)_
- New logic has a test where a test is meaningful _(you)_
- Decisions written down, contradicted docs updated in the same PR _(you write them;
  the owner checks in review)_
- <What only the owner can check: devices, real accounts, production> _(the owner —
  an agent session can't check these, so don't claim them; list in the PR what to
  try)_

## Recording decisions

Significant decisions → a new ADR in `docs/decisions/` (never edit an existing one;
supersede it). Everything smaller → a decision log. A decision that isn't written down is
lost by the next session.
