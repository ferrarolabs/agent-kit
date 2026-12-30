# User story

Answers one question: **what can a user do at the end, step by step?** It only groups work.

## What goes in, what stays out
- **Problem.** In: one real case, with its date, link or number; which user, in which moment; why now. Out: the solution.
- **Goal.** In: the job story, *When [situation], I want [motivation], so I can [outcome]*; then the path from start to end as the user walks it, in numbered steps; under it, one line each when they can happen: someone says no, never answers, changes their mind, two act at once. Last line: `Proven by the last sub-issue:` what it walks, who runs it and when, and what counts as a pass: a result someone can see, or a text this issue quotes. A case nobody can cause by hand, such as two people at the same moment, is left to a test, in the sub-issue you name. Every case above is in one of the two. Say what happens if it fails. Out: screens, services, who builds what.
- **Context.** In: what to read, each with why; decisions every sub-issue follows. A sub-issue that needs one says it in one line and links it. Last, one line `Left to the sub-issues:` with the open details, so nobody thinks they were forgotten. Out: a decision that touches one sub-issue only.
- **Out of scope.** In: what was left out, with where it went. A reframe the owner rejected, with the reason.
- **Open questions.** In: what only the owner can answer, with the answer you recommend and what waits for it.

## Example
Title: **An invited person joins a shared list in one tap**

````markdown
**Why.** Many people invited to a list never get in. They meet a sign-up page and give up.

**The goal.** Someone who gets an invite sees the list at once.

**What it covers.** Sending the invite, opening it, and what happens when it has expired.

**What you do.** Nothing.

<details>
<summary>Details for agents</summary>

## Problem
In April, 40 of 100 invited people stopped at the sign-up page. One wrote: "I just wanted to add bread."

## Goal
When a friend sends me their list, I want to open it at once, so I can add what I need before they leave for the shop.

1. Sam taps "Invite" and sends the link in a chat.
2. Ana taps the link. The list opens, with no sign-up.
3. Ana adds "bread". Sam sees it.
4. A week later, a third person taps the same link and reads "This invite has expired. Ask for a new one."

- Sam takes the invite back: the link reads as expired at once.
- Two people open the link together: both get in.

Proven by the last sub-issue: an agent walks steps 1 to 4 on two test phones before the release, then takes an invite back. It passes if the list opens without sign-up, Sam sees "bread", and both dead links show the text of step 4. A test in the sub-issue on opening a link covers two people at once. If it fails, the cause becomes a Bug under this story.

## Context
- Decided for every sub-issue: a link lasts 7 days and needs no account ([decision](https://example.com/invites)).
- [Invite numbers](https://example.com/invite-numbers): where people stop today.
- Left to the sub-issues: the invite's words in each language, and what a phone without the app opens.

## Out of scope
- Removing a member from a list: its own Task.

**Priority**: 75, set by the agent: 4 invited people in 10 are lost here. The owner can change it.

</details>
````
