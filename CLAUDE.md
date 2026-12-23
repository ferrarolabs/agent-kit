@.claude/kit-rules.md

# agent-kit

This repo is the **kit**, not an application. It holds the plan and the live files that the sync copies into opted-in repos ([ADR 0036](docs/decisions/0036-the-kits-live-files-are-the-original-synced-by-pr.md)). The rules every repo shares are in [.claude/kit-rules.md](.claude/kit-rules.md), imported above. Below is what is agent-kit's own. The owner is Elia.

## Where things are
- `docs/PLAN.md` is the source of truth for the goal. If a change contradicts it, stop and ask.
- `docs/ROADMAP.md` says what to do now. Work only on the current phase; don't get ahead of it.
- `docs/inventory.md` lists every harness piece and where it stands.
- `docs/tools.md` lists every MCP server, plugin and skill that loads here, and which were cut.
- `docs/guides/` holds how-tos for working with the kit, such as [opening sessions from the repo root](docs/guides/open-sessions-from-the-repo-root.md), the [model policy](docs/guides/model-policy.md) (which model for which work, always by full id), [adding a tool](docs/guides/adding-a-tool.md) and [the kit sync](docs/guides/kit-sync.md).
- [kit-manifest.json](kit-manifest.json) lists the live files the sync copies (`files`), those it holds back (`held`) and the files it writes once (`seeds`, content in `kit-seeds/`) ([ADR 0038](docs/decisions/0038-the-kit-manifest-and-what-template-became.md)). `node scripts/check/manifest.js` prints them. Only generic files go in: no reference to jamly, any other project or the owner by name, and no agent-kit issues, ADRs, `docs/tools.md` or board registry.

## Rules
- **Everything in this repo is in English**: files, decisions, issues, PRs, commit messages.
- A piece enters the kit's manifest only after it ran on a real repo, agent-kit itself included (ADR 0036).
- The kit's live files are the original (ADR 0036): new pieces are built as live files here, and the sync gives each opted-in repo a copy by PR. A harness piece merged on jamly and not yet in the manifest is recorded in `docs/inventory.md` as a manifest candidate, not copied here.
- **Branches.** agent-kit has only `main`, which merges through the merge queue after my approval ([ADR 0015](docs/decisions/0015-merge-through-a-merge-queue.md)). Never push to `main`.
- **Before saying done**, run what CI runs: `node scripts/check/manifest.js >/dev/null && npx --yes markdownlint-cli2@0.18.1 && node scripts/check/check-links.js && node --test "**/*.test.js" ".claude/**/*.test.js"`.

## Project rules
- **Branches only the owner promotes:** `main`.
- **Irreversible commands:** none beyond the deny list; the org's settings, rulesets and Apps are changed only by the owner.

## Definition of done
- The current phase's checklist in `docs/ROADMAP.md` is updated.
- Decisions taken are recorded as ADRs.
- `docs/PLAN.md` still matches what's in the repo.
- Merged to `main` only after my approval.
