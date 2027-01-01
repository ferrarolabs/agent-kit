# 0050 · Pictures of a change go in the session's chat

**Status:** accepted · 2027-01-02 · from [A PR that changes a screen arrives without pictures of it](https://github.com/ferrarolabs/agent-kit/issues/290)

## Context
Elia reviews from the phone. A [jamly PR](https://github.com/ferrarolabs/jamly/pull/73) changed a screen and had no picture of it. The rule that asks for pictures was only in [Capture the current screens](../guides/capture-the-current-screens.md), a guide the sync doesn't copy, so jamly's agents never read it.

The guide also said to commit the pictures to the PR's branch, because agents couldn't attach files. Elia wants them only in the issues, never saved in the repos.

GitHub's command line can attach files since 2026-09, as search results report. A real upload from a cloud session on 2027-01-02 was refused by the session's GitHub gateway: `415 Request bodies must declare Content-Type: application/json`.

## Decision
- **The rule is in `.claude/kit-rules.md`**, which every session of every synced repo reads. The how is in the `use-as-user` skill, section 9, synced too. The guide and the work flow link them, with no second copy.
- **The pictures go in the session's chat** (Elia, 2027-01-02). The PR says so and links the session.
- **Never in a repo.** Not on the PR's branch either.
- **Attachments on the issue replace the chat** when cloud sessions can upload: [Attach the before and after pictures to the issue, once cloud sessions can](https://github.com/ferrarolabs/agent-kit/issues/291).

Rejected:
- **Commit small PNGs to the PR's branch.** They stay in the history for good, and on a public repo a private detail in a picture stays public.
- **A separate repo only for pictures.** They would show in the issue, but it must be public, and every session needs access to it.

## Consequences
- Nothing in a picture becomes public, and no repo grows.
- The pictures are not next to the PR. Someone who reads it without the session doesn't see them.
- Nothing enforces the rule: an agent can still forget. [The check on a real PR](https://github.com/ferrarolabs/agent-kit/issues/258) is repeated after the sync.
- PNGs already in a repo, like those in jamly's `docs/learn/`, stay where they are.
