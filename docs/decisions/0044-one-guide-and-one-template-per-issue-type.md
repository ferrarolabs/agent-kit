# 0044 · One guide and one template for each issue type

**Status:** accepted · 2026-12-29 · from [One GitHub issue template for each issue type](https://github.com/ferrarolabs/agent-kit/issues/147), part of [Issue standard](https://github.com/ferrarolabs/agent-kit/issues/224) · amends [ADR 0043](0043-every-text-has-a-part-for-people.md) (the sections), [ADR 0035](0035-the-prs-requirements-table-is-the-gate.md) (the forms, where `D` lines are) and [ADR 0041](0041-containers-and-work-how-issues-nest.md) (an Epic's or a story's Done when) and [ADR 0038](0038-the-kit-manifest-and-what-template-became.md) (where other repos get the templates)

## Context
Elia asked for the best way to write each type: what goes in, and what doesn't. Reading the 189 issues of agent-kit and the 21 open ones of jamly showed what was wrong:

- An Epic's or a story's Done when could only say "all sub-issues are closed", which a job already does. 8 of 11 Epics put real checks there, and nobody ran them.
- A Bug told the same thing in Problem, Actual and Impact.
- The skill asks what matters most in a Decision, but the body had no place for the answer.
- Nothing said what stays out, how to write a title, or showed a filled body.
- GitHub's "New issue" page offered three old forms, for types that had changed.

## Decision
Approved by Elia on [the plan](https://github.com/ferrarolabs/agent-kit/issues/147#issuecomment-8203472858).

- **The sections.** A Bug loses Problem. A Decision gains Criteria and loses What it blocks, which is GitHub's "blocked by". An Epic and a story lose Done when: their Goal ends with *Proven by the last sub-issue: …*.
- **Each type answers one question**, so the three containers no longer read the same. An Epic lists measurable results. A User story walks the user's path. A Technical story gives today's value and the value to reach, with no job story.
- **One guide per type**, `types/<type>.md` in the writing-issues skill: what goes in each section, what stays out, one filled example. It is the only home of that text. An agent reads only its type's guide.
- **Templates keep one short hint per section**, written for a person and an agent alike, because GitHub shows the same text to whoever opens an issue by hand.
- **GitHub's templates are the skill's**, word for word, but for a lint line. They are Markdown, not forms: a form can't give the bold labels or the closed block.
- **A Done when line can be checked before the merge**, or is the owner's. "The PR is merged" can't be true when the PR opens.

## Alternatives rejected
- **The long guidance inside the templates.** It would fill GitHub's text box, and stay hidden in every issue whose hints nobody deleted.
- **A fixed "No new access" line in every body.** A line that is almost always the same gets skipped. Access is named when there is some.
- **YAML forms with required fields.** They would give every issue opened by hand another shape.
- **One shared copy in the org's `.github` repo**, which GitHub shows in every repo with no template folder of its own. Elia chose the sync again on [the plan](https://github.com/ferrarolabs/agent-kit/issues/274#issuecomment-8280882439) (2027-01-01): agent-kit holds the original, and the same job carries it with the rest of the kit. What is lost: a repo that doesn't follow the kit gets no templates.
- **A private route for security reports, now.** New security work is parked by the [roadmap](../ROADMAP.md). It gets its own issue.

## Consequences
- **Other repos get the templates by the sync**, once Elia has seen them work here and a Task adds the six files, one by one, to the manifest. Each sync PR that carries them needs a careful review.
- **When a type's template or guide changes, its proof runs again**: two clean writers with the version before the change, two with the new, and a cold read of each body, without saying which is which. The counting rule is written before the run. That is 8 short agent runs.
- **The guides are not proven to leave fewer gaps than the old text.** Each type's last run, two writers a side, new against old: Task 16 and 19, Bug 28 and 28, Decision 13 and 16, Epic 15 and 16, User story 17 and 17, Technical story 14 and 18. No type is worse, but two bodies from the same skill can differ by 6, so this is close to a tie. What the guides give is the same shape, no repeated parts, and a place for what matters.
- **Bug lost three times before it passed**: 14 against 11, 21 against 16, 24 against 16. Its guide was then rewritten from the causes, and tested on two new requests. Look at it first when a real Bug issue goes wrong.
- **Some lines came after the last test.** A separate agent traced 32 of the first 99 remaining gaps to the guides, and 10 of the 28 in Bug's last run. The short fixes that followed, in all six guides, `SKILL.md` and `reference.md`, were not tested again.
- **This proof cost about 2.3 million tokens** in four rounds. Run it for one type at a time.
- **Titles are guidance.** Only the examples' titles are tested.
- **Issues already open stay valid.** The script never looks at the details' sections. [The one round](https://github.com/ferrarolabs/agent-kit/issues/270) brings them up to date.
