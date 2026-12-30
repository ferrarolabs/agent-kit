# Technical story

Answers one question: **what is better for whoever builds, and how do we measure it?** It only groups work.

## What goes in, what stays out
- **Problem.** In: one real case, with its date, link or number; who paid for it (an agent, a developer, CI) and how much; why now. Out: the solution.
- **Goal.** In: today's value and the value to reach, or a state anyone can check; what happens when a step fails, or a person doesn't answer. Last line: `Proven by the last sub-issue:` what it measures, who runs it and when, and what counts as a pass, for every Goal line, and what happens if it fails or someone doesn't answer. Out: a job story, since no user is in it; adjectives such as "cleaner" or "more robust".
- **Context.** In: what to read, each with why; how today's value was measured; decisions every sub-issue follows. A sub-issue that needs one says it in one line and links it. Last, one line `Left to the sub-issues:` with the open details, so nobody thinks they were forgotten. Out: a decision that touches one sub-issue only.
- **Out of scope.** In: what was left out, with where it went. A reframe the owner rejected, with the reason.
- **Open questions.** In: what only the owner can answer, with the answer you recommend and what waits for it.

## Example
Title: **The tests finish in under 5 minutes**

````markdown
**Why.** Every change waits a long time for its tests. People start something else and lose the thread.

**The goal.** You know if a change is good before you have moved on.

**What it covers.** The slow tests, the order they run in, and what is run twice.

**What you do.** Approve one new paid runner, if the first steps aren't enough.

<details>
<summary>Details for agents</summary>

## Problem
In the week of 4 May, 62 runs took 18 minutes each at the median. On 6 May a fix for lost items waited 40 minutes behind two of them.

## Goal
- Median run: from 18 minutes to under 5.
- No test is dropped: 1,240 today, at least 1,240 after.
- A test that hangs is stopped after 2 minutes, and the run fails with its name.

Proven by the last sub-issue: an agent reads the first 20 runs after the last change. It passes if their median is under 5 minutes, they ran at least 1,240 tests, and a test made to hang was stopped and named. If not, the story stays open and the cause becomes a Bug under it.

## Context
- [Run times, May](https://example.com/runs): taken from the runs' own start and end. 11 minutes go to the sync tests.
- Decided for every sub-issue: no test is skipped to save time ([decision](https://example.com/no-skips)).
- New access: a paid runner, only if the median is still over 5 minutes without it.
- Left to the sub-issues: which tests run together, and how many at once.

## Out of scope
- Tests on real phones: their own story.

**Priority**: 55, set by the agent: it slows every change, but blocks none. The owner can change it.

</details>
````
