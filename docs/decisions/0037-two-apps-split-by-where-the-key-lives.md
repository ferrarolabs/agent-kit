# 0037 · Two Apps, split by where the key lives; opt-in only by the org

**Status:** accepted · 2026-12-07 · from [The org's Apps, the harness property and the kit-sync environment](https://github.com/ferrarolabs/agent-kit/issues/230), part of [Every org repo follows agent-kit](https://github.com/ferrarolabs/agent-kit/issues/85) · amends [ADR 0036](0036-the-kits-live-files-are-the-original-synced-by-pr.md) · amended by [ADR 0040](0040-the-kit-sync-protects-public-agentic-repos.md): `ferrarolabs-agent` also has `Actions: read`

## Context
The sync of [ADR 0036](0036-the-kits-live-files-are-the-original-synced-by-pr.md) writes files, environments and secrets into other repos. It needs a credential that can do that, a way to tell which repos opted in, and a place for the credential that branch code can't reach. ADR 0036 left the credential open.

Two kinds of key are in play:
- **The sync's own.** It runs only in agent-kit, from `main`. It needs wide rights in each target: contents, PRs, workflows, environments, secrets, variables, rulesets.
- **The Review-level key** (`ferrarolabs-review-level`, from [Create the Review-level GitHub App and its environment](https://github.com/ferrarolabs/agent-kit/issues/198)). It is copied into each target's `review-level` environment. Anyone who can merge a workflow to that target's default branch can reach it.

A GitHub App's key mints tokens with all of the App's permissions. One App for both jobs would put the sync's wide rights in every target.

The org is on the Free plan. Custom properties work there: `GET repos/ferrarolabs/agent-kit/properties/values` returned `[]` on 2026-12-07. Rulesets on private repos and org rulesets need the Team plan ([ADR 0033](0033-the-review-level-check.md)).

## Decision
- **Two Apps, split by where the key lives.**
  - `ferrarolabs-agent` (App ID `6106800`): everything run centrally, the sync first. Repository permissions only: Administration, Contents, Pull requests, Workflows, Environments, Secrets, Variables and Issues write; Custom properties and Metadata read. No organization or account permission. Its key lives **only** in agent-kit's `kit-sync` environment and is never written into a target.
  - `ferrarolabs-review-level` (App ID `5894017`): `checks: write` only. It is the one key copied into other repos. Its permissions don't widen.
- **agent-kit's `kit-sync` environment** holds both keys: secrets `AGENT_APP_KEY` and `REVIEW_LEVEL_APP_KEY`, variables `AGENT_APP_ID` and `REVIEW_LEVEL_APP_ID`. Its deployment branches are limited to `main`, with no reviewers, as [ADR 0026](0026-the-org-token-only-in-environments.md) asks of any org token. Each App got a new private key for it; the Review-level key agent-kit already used keeps working.
- **The `harness` custom property opts a repo in.** Single select, values `agentic` and `manual`, not required, no default. `agentic` means the sync handles the repo; `manual` or no value means it doesn't. *Allow repository actors to set this property* is off: only the org sets it, so a repo admin can't opt a repo in and pull the Review-level key into it. This settles the check ADR 0036 left to sub-issue 2.
- **Both Apps are installed on all repositories.** Adding one repo to an installation needs a user's token, not the App's own, so a per-repo list would be a step by hand for each new repo. What a repo gets is decided by what the sync writes there, and the sync writes only to repos where `harness` is `agentic`.
- **Public and private agentic repos differ.** A private repo on the Free plan can have no ruleset, so nothing stops a direct push to its default branch. A private agentic repo gets the kit's files, but no key and no enforced check. A public one gets both, and the sync protects its default branch ([The kit sync protects each public agentic repo and sets up its Review level check](https://github.com/ferrarolabs/agent-kit/issues/233)).

## Consequences
- ADR 0036 said the Review-level App is installed only on opted-in repos. It is now installed on all of them. An installation alone gives a repo nothing: the key reaches a repo only when the sync writes it into that repo's environment.
- A leaked `ferrarolabs-agent` key could write to every repo in the org. The only copy is in `kit-sync`, reachable only by a workflow run from `main`, which needs a reviewed merge ([ADR 0015](0015-merge-through-a-merge-queue.md)). No cloud session holds it.
- A leaked Review-level key can only write check runs, so the worst case is a forged Review level check on a public repo.
- An agentic private repo has no enforced Review level check until the org moves to the Team plan. Then this decision is revisited.
- Opting a repo in is an org owner's click on the repo's `harness` value. Nothing else is done per repo.
- The keys are proven by a real call only in the first dry run of [The kit sync opens a PR in every agentic repo, into its default branch](https://github.com/ferrarolabs/agent-kit/issues/232). Until then the setup rests on Elia's screenshots on the issue.
