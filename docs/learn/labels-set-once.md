# Setting the labels once

## The feature
Every repo of the org now has the same 13 labels and no other. One script did it, one repo at a time:

```sh
node scripts/labels/set-labels.js jamly           # shows what it would do
node scripts/labels/set-labels.js jamly --write   # saves, deletes, creates
```

Before a label goes, the script writes who had it in an issue of the same repo. The decision is in [ADR 0048](../decisions/0048-the-labels-are-set-once-by-a-script.md); the names are in [issue structure](../issue-structure.md#5-labels-the-part-of-the-project).

## How it is layered

```text
labels.json ─┐
repo labels ─┴─▶ plan() ─▶ remove · create · fix
issues, PRs ───▶ usesOf() ─▶ save issue ─▶ read back ─▶ read the uses again ─▶ same? ─ no ─▶ stop, nothing deleted
                                                                                  │ yes
                                                                                  ▼
                                                              delete ─▶ correct ─▶ create ─▶ read back
```

- **`plan()` is pure**: labels in, three lists out. No network, so every case is a plain value.
- **`setLabels({ repo, write, call, wanted })`** does the calls. `call` is injected: `gh` in real life, an in-memory GitHub in the tests.
- **`line()`** is the only thing that prints a repo, so hiding a private one is one place to get right.

## Concepts worth knowing
- **Work out the difference, don't follow a script of steps.** Each run compares what the repo has with what it should have. A run cut in half needs no "resume": the next one sees a smaller difference. This is how Terraform and Kubernetes think.
- **The order makes it safe.** Save, delete, create. Creating comes last because the first label of ours is also the sign that the old ones are gone. Create first, and a cut run would leave GitHub's old `documentation` looking like ours.
- **A sign that survives edits.** The first idea was "it is ours if name and description match". Then someone rewords a description, runs the script again, and every good label looks old and is wiped. A fixed start, `Area:`, doesn't change with the text.
- **Read back, then read again.** The read-back proves the list was stored. The second reading of the uses proves nothing was added meanwhile. They catch different failures.
- **Pages.** GitHub returns at most 100 items a call. One label was on 114 issues: reading one page would have saved 100 and lost 14, with every check green, because the check would read the same page.
- **Numbers without `#`.** `#12` in an issue leaves a mention on issue 12. A list of 229 would have left up to that many.
- **Trust the author, not the text.** Anyone can comment in a public repo. A stranger's "already saved" line would make the script skip a real one, so only lines by its own account count.

## What testing it found
- **Tests that can't fail prove nothing.** After they passed, the script was broken in nine ways on purpose: one page only, no read-back, the raw error printed, and so on. Each break made at least one test fail.
- **Cutting at every write.** One test runs the script once for each of its 20 writes, makes that write fail, runs it again, and expects the same end.
- **The fake must fail like the real thing.** `gh` puts the whole address in its error, private repo's name included. A fake that returned only a status would have let the privacy test pass for the wrong reason.

## Where to look
- [`scripts/labels/set-labels.js`](../../scripts/labels/set-labels.js), from `plan()`.
- [`scripts/labels/set-labels.test.js`](../../scripts/labels/set-labels.test.js), the test named R6.
