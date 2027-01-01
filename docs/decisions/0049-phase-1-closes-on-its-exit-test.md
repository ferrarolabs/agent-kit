# 0049 · Phase 1 closes on its exit test, and Phase 2 waits for the apps

**Status:** accepted · 2027-01-01 · from [Close Phase 1](https://github.com/ferrarolabs/agent-kit/issues/10)

## Context
Phase 1's exit in the [roadmap](../ROADMAP.md) was recorded as met on 2026-11-12 ([Phase 1 exit test](https://github.com/ferrarolabs/agent-kit/issues/9)). The phase stayed open. Work kept arriving, and some lines waited for a proof nobody had seen.

The [milestone](https://github.com/ferrarolabs/agent-kit/milestone/1) asks for more: a real jamly feature through the whole work flow. Its check, [one real jamly feature](https://github.com/ferrarolabs/agent-kit/issues/259), starts only when its sibling issues are closed. The issue that closes the phase is one of them, so the phase can't wait for that check.

On 2026-12-25 Elia put the apps before new controls. That choice was only a paragraph in the roadmap.

## Decision
Elia, 2027-01-01, on the plan:

- **A phase closes when its exit test passes**, as the roadmap writes it. Phase 1 is closed.
- **Closed doesn't mean all proven.** What was built and never seen working goes under *Still to prove*, each line with the open issue that proves it. A line is in one place only: there, or ticked.
- **Phase 2 doesn't start now.** Its three parts stay in the roadmap as a proposal. Nothing starts before the first app feature passes the whole flow. Then Elia decides whether the sensors come next: he isn't sure yet.
- **Apps first** (2026-12-25) stays the rule until he says otherwise: new controls and security work wait.

## Alternatives rejected
- **Show the phase as "proofs pending".** The exit test passed. A title that says otherwise makes the exit test mean nothing.
- **Start the sensors now.** It puts the kit before the app again. The first feature will also show which checks are missing.
- **Tick the unproven lines.** A check that never failed may not be wired up.

## Consequences
- The milestone stays open until its own exit is met. The phase and the milestone can disagree: the roadmap says what was reached, the milestone what is left before the apps.
- Until Phase 2, an agent can still say "done" with a red test. CI and the required checks find it on the PR.
- *Still to prove* can go stale if an issue closes and nobody moves its line. Each of the three proofs opened for this asks for it in its *Done when*.
