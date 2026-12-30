# Epic

Answers one question: **which broad goal, and which results reach it?** It only groups stories and work.

## What goes in, what stays out
- **Problem.** In: one real case, with its date, link or number; who pays for it; why now. Out: the solution.
- **Goal.** In: the results that reach the goal, one line each, each measurable; each is likely a story. Last line: `Proven by the last sub-issue:` what it checks, who runs it and when, and what counts as a pass, for every Goal line, and what happens if it fails or someone doesn't answer. Out: a list of issues, dates, status. The top part's "What it covers" names the same area in plain words, with no measures.
- **Context.** In: what to read, each with why; decisions every sub-issue follows. A sub-issue that needs one says it in one line and links it. Last, one line `Left to the sub-issues:` with the open details, so nobody thinks they were forgotten. Out: a decision that touches one sub-issue only.
- **Out of scope.** In: what was left out, with where it went. A reframe the owner rejected, with the reason.
- **Open questions.** In: what only the owner can answer, with the answer you recommend and what waits for it.

## Example
Title: **Families shop together without calling each other**

````markdown
**Why.** Families share one list but still call each other from the shop, because they don't trust that it is up to date.

**The goal.** A family can do the week's shopping from the list alone.

**What it covers.** Joining a list, seeing changes at once, and working with no signal.

**What you do.** Nothing.

<details>
<summary>Details for agents</summary>

## Problem
In the April interviews, 7 families of 10 had called home from the shop that week, on average twice. "I never know if it's the latest one."

## Goal
- An invited person joins a list in under 30 seconds.
- A change made by one member shows on the others' phones within 5 seconds.
- Nothing written with no signal is ever lost.

Proven by the last sub-issue: an agent does one week's shopping on two test phones, one offline halfway, before the release. It passes if both end with the same list, and the join and each change stay within the times above. If not, the cause becomes a Bug under this Epic.

## Context
- [Interviews, April](https://example.com/interviews): the calls, and why people make them.
- Decided for every sub-issue: when two changes collide, the list keeps both ([decision](https://example.com/keep-both)).
- Left to the sub-issues: how many members a list can have, and what a removed member sees.

## Out of scope
- A chat inside the list. The owner rejected it: families already have one.
- Prices and budgets: their own Epic.

**Priority**: 80, set by the agent: it is the reason people gave for leaving. The owner can change it.

</details>
````
