# Task

Answers one question: **what must be true after one PR?**

## What goes in, what stays out
- **Problem.** In: one real case, with its date, link or number; who pays for it (a user, an agent, a developer, CI); why now. Out: the solution, the file to change.
- **Goal.** In: one or two sentences on what is true afterwards, seen from outside; the job story when a user notices it. Out: how.
- **Context.** In: files and decisions to read, each with why; facts already checked, and how; the terms the body uses; any new tool, host, secret or permission, with why. Out: implementation steps, what waits for what, the issue's history.
- **Requirements.** In: one behaviour and one result per line; at least one line for when it goes wrong; which line wins when two apply; what must not change; a number for speed, size, cost or security; a real input and output where it isn't obvious. Out: names of functions and classes, unless other code depends on them.
- **Out of scope.** In: what a reader would expect here and won't find, with where it goes. Out: things nobody would expect.
- **Done when.** In: only proof the requirements don't give. Each line can be checked before the merge, or says `Verified by: owner`. Name a document only if it exists: link it, and give what it must say. Out: "the PR is merged", "the checks are green". Nothing to add: `None: <reason>`.
- **Open questions.** In: what only the owner can answer, with the answer you recommend and what waits for it. Out: what a file already answers.

## Example
Title: **The shopping list shows who added each item**

````markdown
**Why.** Two people share a list and buy the same thing twice, because nobody knows who asked for what. It happened twice last week.

**What we'll do.** Each item shows the name of the person who added it.

**What it solves.** You know whom to ask before you buy. *Example: "Milk · Sam", so you write to Sam.*

**What you do.** Nothing.

<details>
<summary>Details for agents</summary>

## Problem
On 3 and 5 May two members of one list both bought milk. The item said only "milk", so neither could ask the other.

## Goal
When I'm in the shop with a shared list, I want to see who asked for an item, so I can check with them before I buy it.

## Context
- [The list's data](https://example.com/data): each item already stores the member who added it. Checked on 6 May: no item is missing it.
- *Member*: a person who joined the list.

## Requirements
- **R1** · Given a list with two or more members, when I open it, then each item shows the name of who added it. "Milk" added by Sam reads "Milk · Sam". · Verified by: test — "Milk" added by Sam reads "Milk · Sam".
- **R2** · Given a list with one member, when I open it, then no name shows. · Verified by: test — a list with one member has no names.
- **R3** · Given an item whose author left the list, when I open it, then it reads "Milk · former member". · Verified by: test — Sam leaves, the row changes.
- **R4** · A list of 200 items still opens in under 1 s on a mid-range phone. · Verified by: owner — open the long test list on the phone.

## Out of scope
- Sending that person a message from the item: its own issue.

## Done when
- **D1** · The [help page on shared lists](https://example.com/help/lists) says: "The name is who added the item."

**Priority**: 60, set by the agent: it cost two double purchases in a week, and nothing waits for it. The owner can change it.

</details>
````
