# Bug

Answers one question: **how do I see it, and what would be right?**

## What goes in, what stays out
- **Steps to reproduce.** In: where (repo, branch, version, device); numbered steps from a clean start, with the data they need; how often it happens. Not run yet: say so, and end with "If they don't fail, set `Asking` with what you ran." Out: a working attack on an open hole.
- **Expected.** In: the rule in full, and where it is written: which inputs, places and people it covers, and which result wins when two problems meet. What nobody said is an `Assumption:`. Out: how to fix it.
- **Actual.** In: the real output, cut to the lines that matter. Not reported: say what the test checks instead. Out: the cause, secrets, personal data.
- **Impact.** In: only what the top part can't hold: numbers, the workaround and its cost, the last version that worked.
- **Context.** In: "Suspected cause:", marked as a guess; what was ruled out, and how; any new access the fix needs, with why. Out: a guess written as a fact.
- **Out of scope.** In: what this fix won't address, with where it goes. Another place that may be broken too is settled now: here, or with its own line in Done when. Out: a promise that nothing else changes, which nobody can check.
- **Done when.** In: D1 is the steps above as a regression test, seen failing before the fix; where no test can reach the bug, the steps run again, `Verified by: e2e` or `owner`. Then one line, with a real input and its result, for each edge of the rule in Expected, for each thing that must still work, and for what was saved before the fix: what is saved, or who finds out. Out: "the PR is merged".
- **Open questions.** In: what only the owner can answer, with the answer you recommend and what waits for it.

**No forks.** "If the cause is the same, fix that too" leaves a choice open. Settle it as an `Assumption:`, or ask.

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
"eggs" stays, and the other members see it: "changes made offline are never lost" ([offline rules](https://example.com/offline)). Assumption: that covers adding, renaming and ticking.

## Actual
"eggs" disappears. The log says:
```text
sync: 1 local change, server version newer, local dropped
```

## Impact
4 reports since 2 May. Workaround: write the item again. Version 2.2 worked.

## Context
- Suspected cause: 2.3 keeps the server's copy of the whole list instead of joining the two. A guess, from the log.
- Ruled out: the phone's storage. "eggs" is still there after a restart in airplane mode.

## Out of scope
- Two people changing the same item offline: its own issue.

## Done when
- **D1** · Given an item added offline, when the phone reconnects, then the item is in the list on both phones. · Verified by: test — offline sync, seen failing on 2.3.
- **D2** · Given "milk" ticked and "tea" renamed offline, when the phone reconnects, then both phones show it. · Verified by: test — offline sync.
- **D3** · Given "bread", deleted by another member meanwhile, when the phone reconnects, then it stays deleted. · Verified by: test — offline sync.
- **D4** · Given an item added offline on 2.3, when the app updates and reconnects, then both phones show it. · Verified by: test — data saved by 2.3.

**Priority**: 85, set by the agent: it loses what people wrote, and it is new in 2.3. The owner can change it.

</details>
````
