# Bug

Answers one question: **how do I see it, and what would be right?**

## What goes in, what stays out
- **Steps to reproduce.** In: where (repo, branch, version, device); numbered steps from a clean start; the smallest case; how often it happens (always, 1 in 5). Not reproduced: say so, and what to do if the steps don't fail. Out: a working attack on an open hole.
- **Expected.** In: what should happen, with the link to where it is written. Out: how to fix it.
- **Actual.** In: the real output, cut to the lines that matter. Out: the cause, secrets, personal data.
- **Impact.** In: only what the top part can't hold: numbers, the workaround and its cost, the last version that worked.
- **Context.** In: "Suspected cause:", marked as a guess; what was ruled out, and how; any new access the fix needs, with why. Out: a guess written as a fact.
- **Out of scope.** In: what the fix must not change. For a regression, write *Anything not said here works as in [last good version].* Then what it won't address, with where it goes.
- **Done when.** In: D1 is the steps above as a regression test, seen failing before the fix. Where no test can reach the bug, D1 is the steps run again, before and after, `Verified by: e2e` or `owner`. From D2 on: what must still work. Out: "the PR is merged".
- **Open questions.** In: what only the owner can answer, with the answer you recommend and what waits for it.

## Example
Title: **An item added offline disappears when the phone reconnects**

````markdown
**What breaks.** You add an item with no signal. When the signal comes back, the item is gone, with no message.

**Who it hits and how badly.** Anyone who shops where there is no signal. They come home without what they wrote down.

**What you do.** Nothing.

<details>
<summary>Details for agents</summary>

## Steps to reproduce
Version 2.3, Android and iOS. Always.
1. Open a shared list and turn on airplane mode.
2. Add "eggs". It shows in the list.
3. Turn airplane mode off and wait 5 seconds.

## Expected
"eggs" stays, and the other members see it: "changes made offline are never lost" ([offline rules](https://example.com/offline)).

## Actual
"eggs" disappears. The log says:
```text
sync: 1 local change, server version newer, local dropped
```

## Impact
4 reports since 2 May. The workaround is to write the item again, for those who notice. Version 2.2 worked.

## Context
- Suspected cause: 2.3 keeps the server's copy of the whole list instead of joining the two. A guess, from the log.
- Ruled out: the phone's storage. "eggs" is still there after a restart in airplane mode.

## Out of scope
- Anything not said here works as in 2.2.
- Two people changing the same item offline: its own issue.

## Done when
- **D1** · Given an item added offline, when the phone reconnects, then the item is in the list on both phones. · Verified by: test — offline sync, seen failing on 2.3.
- **D2** · Given an item another member deleted meanwhile, when the phone reconnects, then it stays deleted. · Verified by: test — offline sync.

**Priority**: 85, set by the agent: it loses what people wrote, and it is new in 2.3. The owner can change it.

</details>
````
