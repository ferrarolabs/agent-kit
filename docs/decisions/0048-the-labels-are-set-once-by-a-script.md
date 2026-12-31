# 0048 · The labels are set once, by a script

**Status:** accepted · 2026-12-31 · from [Every repo has the 13 labels and no other](https://github.com/ferrarolabs/agent-kit/issues/279), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · carries out [ADR 0047](0047-one-closed-set-of-labels-the-part-of-the-project.md)

## Context
ADR 0047 chose the 13 labels. No repo had them. All 7 had old ones: GitHub's defaults or their own. The issue first asked [the maintenance job](0042-the-maintenance-job.md) to create them, delete the rest, and keep it so in every repo.

## Decision
- **Once, not kept right by a job.** Elia, 2026-12-31: "I don't need it to look at labels after their definition." The maintenance job doesn't change.
- **[`set-labels.js`](../../scripts/labels/set-labels.js) does one repo**: it saves which issue or PR had which old label, deletes the old ones, creates the 13. Without `--write` it only shows.
- **Saved before deleted, in the same repo.** GitHub can't restore a label. The list goes in a closed, locked issue, is read back, and compared with a second reading of the uses. Any doubt stops the run with nothing deleted.
- **Our descriptions start with `Area:`.** That is how the script tells our `documentation` from GitHub's, and how the skill sees that a repo has the set. It survives a later change of the texts.
- **The writing-issues skill sets the labels** on each new issue, by the rules in [issue structure](../issue-structure.md#5-labels-the-part-of-the-project).

Elia approved the deletions, repo by repo, in [the plan](https://github.com/ferrarolabs/agent-kit/issues/279#issuecomment-8252623469), and the script ran on the 7 repos the same day.

## Alternatives rejected
- **The maintenance job keeps them right.** It would put deletions in a job that runs unattended every 10 minutes, for something that changes when a repo is born.
- **Commands typed once.** The next repo would need them again, and a deletion deserves tests.
- **Take the label off issue by issue.** Hundreds of calls for what one deletion does.

## Consequences
- **A new repo starts with GitHub's labels**, until someone asks an agent to run the script there. In such a repo the skill sets none, and says so.
- **A label added by hand stays.** Nothing watches.
- **A few seconds stay open**: an old label put on an issue between the last reading and its deletion is lost unsaved. Run it when nobody is labelling. Nobody added a label in the 7 repos while it ran: checked in their events.
- **The script runs with the session's own access**, on repos attached to it. Nothing technical holds an agent back from `--write`; the rule does.
- Old labels can be put back only from the saved lists: [agent-kit](https://github.com/ferrarolabs/agent-kit/issues/281), [jamly](https://github.com/ferrarolabs/jamly/issues/69), [bnb-booking-platform](https://github.com/ferrarolabs/bnb-booking-platform/issues/42). The other repos had none in use.
