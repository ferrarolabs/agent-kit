// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  TYPES, SKILL, PREFIXES, sectionsFromDoc, sectionsFromTemplate, compare, priorityLineErrors, kindsFromDoc, idError,
  prefixesFromDoc, prefixesFromReference, parseGuide, frontmatter, load, run,
} = require('./issue-bodies');

const { KINDS, check } = require('../../.claude/skills/writing-issues/check-text');
const { check: manifest } = require('./manifest');

const ROOT = path.join(__dirname, '..', '..');

// A copy of everything run() reads, in a temp folder, with one file changed by `edit`.
function brokenCopy(rel, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-bodies-'));
  for (const sub of ['.claude/skills/writing-issues/templates', '.claude/skills/writing-issues/types', '.github/ISSUE_TEMPLATE', 'docs']) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
  }
  const files = [
    'docs/issue-structure.md',
    '.claude/skills/writing-issues/reference.md',
    ...fs.readdirSync(path.join(SKILL, 'templates')).map((f) => `.claude/skills/writing-issues/templates/${f}`),
    ...fs.readdirSync(path.join(SKILL, 'types')).map((f) => `.claude/skills/writing-issues/types/${f}`),
    ...fs.readdirSync(path.join(ROOT, '.github/ISSUE_TEMPLATE')).map((f) => `.github/ISSUE_TEMPLATE/${f}`),
  ];
  for (const f of files) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  const target = path.join(dir, rel);
  const before = fs.readFileSync(target, 'utf8');
  const after = edit(before);
  assert.notEqual(after, before, `the edit to ${rel} changed nothing`);
  fs.writeFileSync(target, after);
  return dir;
}

const errorsAfter = (rel, edit) => run(brokenCopy(rel, edit)).join('\n');
const TASK = '.claude/skills/writing-issues/templates/task.md';
const DOC = 'docs/issue-structure.md';

test('the real repo passes every check', () => {
  assert.deepEqual(run(), []);
});

test('every type has a template, and its sections match the doc', () => {
  const { doc, templates, raw } = load();
  assert.deepEqual(Object.keys(doc).sort(), [...TYPES].sort());
  assert.deepEqual(compare(doc, templates), []);
  assert.deepEqual(priorityLineErrors(templates, raw), []);
});

// A change here is a decision of its own. The last one: ADR 0051.
test('the doc table "The body of each type" is pinned', () => {
  assert.deepEqual(load().doc, {
    Bug: ['Steps to reproduce', 'Expected', 'Actual', 'Impact', 'Context', 'Out of scope', 'Done when', 'Open questions'],
    Task: ['Problem', 'Goal', 'Context', 'Approach', 'Requirements', 'Out of scope', 'Done when', 'Open questions'],
    Epic: ['Problem', 'Goal', 'Context', 'Out of scope', 'Open questions'],
    'User story': ['Problem', 'Goal', 'Context', 'Out of scope', 'Open questions'],
    'Technical story': ['Problem', 'Goal', 'Context', 'Out of scope', 'Open questions'],
    Decision: ['Question', 'Why now', 'Criteria', 'Context', 'Options', 'Recommendation', 'Done when', 'Open questions'],
  });
});

test('a renamed heading is caught', () => {
  const { doc, templates } = load();
  const broken = { ...templates, 'User story': templates['User story'].map((s) => (s === 'Goal' ? 'Aim' : s)) };
  assert.match(compare(doc, broken).join('\n'), /User story: doc says/);
});

test('a missing template, a missing row and an unknown type are caught', () => {
  const { doc, templates } = load();
  const { Bug, ...noBug } = templates;
  assert.match(compare(doc, noBug).join('\n'), /Bug: no template/);
  const { Task, ...noTaskRow } = doc;
  assert.match(compare(noTaskRow, templates).join('\n'), /Task: no row/);
  assert.match(compare(doc, { ...templates, Story: ['Goal'] }).join('\n'), /Story: template for a type/);
});

test('a template without the Priority line is caught', () => {
  const raw = { Task: '## Problem\n\n## Goal\n' };
  assert.match(priorityLineErrors({ Task: ['Problem', 'Goal'] }, raw).join('\n'), /Priority line/);
  const below = (t) => t.replace(/(\*\*Priority\*\*:.*\n)\n<\/details>\n$/, '</details>\n\n$1');
  assert.match(errorsAfter(TASK, below), /Task: the template's closed block doesn't end with the Priority line/);
});

test('the doc parser reads only its own table', () => {
  const text = '### The body of each type\n| Type | Sections |\n|---|---|\n| **Bug** | A · B |\n\n## 3. Next\n| **Task** | X |\n';
  assert.deepEqual(sectionsFromDoc(text), { Bug: ['A', 'B'] });
  assert.deepEqual(sectionsFromTemplate('## A\ntext\n### not this\n## B\n'), ['A', 'B']);
});

test('every template section with a prefix holds its ID skeleton line', () => {
  const { raw } = load();
  const want = { Bug: ['D'], Task: ['R', 'D'], Epic: [], 'User story': [], 'Technical story': [], Decision: ['D'] };
  for (const [type, prefixes] of Object.entries(want)) {
    for (const p of prefixes) assert.match(raw[type], new RegExp(`^- \\*\\*${p}1\\*\\* · `, 'm'), `${type} has ${p}1`);
  }
});

test('a template with no ID placeholder fails', () => {
  const out = errorsAfter(TASK, (t) => t.replace(/^- \*\*R1\*\* · .*\n/m, ''));
  assert.match(out, /Task template, Requirements: no ID placeholder/);
});

test('a template with the wrong prefix fails, and a longer prefix never satisfies a shorter one', () => {
  const out = errorsAfter(TASK, (t) => t.replace('- **R1** · ', '- **XR1** · '));
  assert.match(out, /Task template, Requirements: wrong prefix: found XR1, want R1/);
  // The separator is the real one, taken from the template: a typed look-alike would fail for the wrong reason.
  const sep = fs.readFileSync(path.join(ROOT, TASK), 'utf8').match(/\*\*R1\*\*( · )/)[1];
  assert.equal(sep, ' · ');
  assert.equal(idError('x', 'R', `- **XR1**${sep}…\n`), 'x: wrong prefix: found XR1, want R1');
  assert.equal(idError('x', 'R', `- **R1**${sep}…\n`), null);
});

const GH = '.github/ISSUE_TEMPLATE/';
const TYPES_DIR = '.claude/skills/writing-issues/types/';

test('a container template with an ID line fails', () => {
  const out = errorsAfter('.claude/skills/writing-issues/templates/epic.md', (t) => t.replace('## Out of scope\n', '## Out of scope\n- **D1** · x\n'));
  assert.match(out, /Epic template: an ID line/);
});

test('a long hint, a second one, one that names a script, or another Priority or first line fails', () => {
  const hint = (to) => errorsAfter(TASK, (t) => t.replace(/<!-- What a reader would expect[^>]*-->/, to));
  assert.match(hint(`<!-- ${'x'.repeat(200)} -->`), /Task template: hint of 209 characters, at most 200/);
  assert.doesNotMatch(hint(`<!-- ${'x'.repeat(191)} -->`), /hint of/);
  assert.match(hint('<!-- a --> <!-- b -->'), /Task template, Out of scope: 2 hints, want 1/);
  assert.match(hint('no hint'), /Task template, Out of scope: 0 hints, want 1/);
  assert.match(hint('<!-- Run check-text.js -->'), /a hint names what a person on GitHub doesn't have/);
  assert.match(errorsAfter(TASK, (t) => t.replace('By hand? ', '')), /Task template: the Priority hint/);
  assert.match(errorsAfter(TASK, (t) => t.replace('can be public', 'is public')), /Task template: doesn't start with/);
});

test('a Task copy without Approach fails, whichever it is', () => {
  const drop = (t) => t.replace(/^## Approach\n<!--.*-->\n\n/m, '');
  assert.match(errorsAfter(TASK, drop), /Task: doc says .*Approach/);
  assert.match(errorsAfter(`${GH}task.md`, drop), /task\.md: the text isn't the skill's template/);
  assert.match(errorsAfter(`${TYPES_DIR}task.md`, (t) => t.replace(/^- \*\*Approach\.\*\*.*\n/m, '')), /Task guide: covers/);
  assert.match(errorsAfter(DOC, (t) => t.replace('Context · Approach · ', 'Context · ')), /Task: doc says/);
});

test('a GitHub template that differs from the skill in one word of a hint fails, whichever side changed', () => {
  const want = /ISSUE_TEMPLATE\/task\.md: the text isn't the skill's template/;
  assert.match(errorsAfter(`${GH}task.md`, (t) => t.replace('would expect here', 'might expect here')), want);
  assert.match(errorsAfter(TASK, (t) => t.replace('would expect here', 'might expect here')), want);
});

test('GitHub front matter: a wrong type, a label, a name GitHub hides, a lost title', () => {
  assert.match(errorsAfter(`${GH}epic.md`, (t) => t.replace('type: Epic', 'type: Task')), /epic\.md: front matter type is Task, want Epic/);
  assert.match(errorsAfter(`${GH}task.md`, (t) => t.replace('type: Task', 'labels: x\ntype: Task')), /task\.md: front matter labels is x, want none/);
  assert.match(errorsAfter(`${GH}bug.md`, (t) => t.replace('name: Bug report', 'name: Bug')), /bug\.md: front matter name is Bug, want Bug report/);
  assert.match(errorsAfter(`${GH}decision.md`, (t) => t.replace(/title: .*\n/, '')), /decision\.md: front matter title is missing/);
});

test('the GitHub folder holds the six templates, and config.yml if there is one', () => {
  const dir = brokenCopy(`${GH}task.md`, (t) => t.replace('type: Task', 'type: Taskx'));
  fs.writeFileSync(path.join(dir, GH, 'config.yml'), 'blank_issues_enabled: true\n');
  assert.doesNotMatch(run(dir).join('\n'), /config\.yml/);
  fs.writeFileSync(path.join(dir, GH, 'feature.yml'), 'name: x\n');
  fs.unlinkSync(path.join(dir, GH, 'bug.md'));
  const out = run(dir).join('\n');
  assert.match(out, /feature\.yml: not a template of a type/);
  assert.match(out, /bug\.md: missing/);
});

test('a guide that misses a section, an "In" or an "Out", or is too long, fails', () => {
  const guide = (edit) => errorsAfter(`${TYPES_DIR}task.md`, edit);
  assert.match(guide((t) => t.replace(/^- \*\*Goal\.\*\*.*\n/m, '')), /Task guide: covers "Problem · Context/);
  assert.match(guide((t) => t.replace('**Goal.** In: ', '**Goal.** ')), /Task guide, Goal: doesn't start with "In:"/);
  assert.match(guide((t) => t.replace(' Out: how.', '')), /Task guide, Goal: doesn't say what stays out/);
  assert.match(guide((t) => `${t}${'word '.repeat(700)}`), /Task guide: \d+ words, at most 850/);
});

test('an example that breaks a rule fails', () => {
  const task = (from, to) => errorsAfter(`${TYPES_DIR}task.md`, (t) => t.replace(from, to));
  assert.match(task('says: "The name is who added the item."', 'is merged.'), /Task example: Done when speaks of the PR/);
  assert.match(task('**What you do.** Nothing.', ''), /Task example: label missing/);
  assert.match(task('- **R1** · ', '- **D1** · '), /Task example: Requirements: wrong prefix/);
  assert.match(task(' · Verified by: test — a list with one member has no names.', ''), /Task example: a requirement without "Verified by"/);
  assert.match(task('## Out of scope\n- ', '## Depends on\n- '), /Task example: sections are .*Depends on/);
  assert.match(task('## Goal\n', '## Goal\n<!-- x -->\n'), /Task example: a hint is left/);
  assert.match(task('## Goal\n', '## Goal\n…\n'), /Task example: a skeleton line is left/);
  assert.match(task('**Priority**: 60, set by the agent: it', '**Priority**: it'), /Task example: no Priority/);
  assert.match(task('## Goal\n', `## Goal\n${'word '.repeat(150)}\n`), /Task example: \d+ words in the details, at most 400/);
  assert.match(task('- **The name on every item, not behind a tap.** In', 'In'), /Task example: the Approach lists 1 choices, the top part has 0/);
  assert.match(task('Title: **The', 'Title: **feat(list): The'), /Task example: title .*only a Decision has a prefix/);
  assert.match(task('Title: **The', `Title: **${'x'.repeat(60)} The`), /Task example: title of \d+ characters/);
  assert.match(errorsAfter(`${TYPES_DIR}decision.md`, (t) => t.replace('**Decide: do', '**Do')), /Decision example: title/);
  assert.match(errorsAfter(`${TYPES_DIR}epic.md`, (t) => t.replace(/^Proven by.*\n/m, '')), /Epic example: the Goal has no "Proven by/);
});

test('the guide parser reads the list, the title and the example', () => {
  const { items, title, example } = parseGuide('# X\n\n## What goes in, what stays out\n- **A.** In: b.\n\n## Example\nTitle: **T**\n\n````markdown\n```text\nx\n```\n````\n');
  assert.deepEqual([items, title, example], [{ A: 'In: b.' }, 'T', '```text\nx\n```\n']);
});

test('the prefix lists in the doc and reference.md equal PREFIXES, and a drift fails', () => {
  const { docText, reference } = load();
  assert.deepEqual(prefixesFromDoc(docText), PREFIXES);
  assert.deepEqual(prefixesFromReference(reference), PREFIXES);
  assert.match(errorsAfter('docs/issue-structure.md', (t) => t.replace('| Requirements | `R` |', '| Requirements | `T` |')),
    /docs\/issue-structure\.md: prefix list says/);
  assert.match(errorsAfter('.claude/skills/writing-issues/reference.md', (t) => t.replace('`D` (Done when)', '`DW` (Done when)')),
    /reference\.md: prefix list says/);
});

test('the standard\'s list equals KINDS, and a drift either way fails', () => {
  const { docText } = load();
  assert.deepEqual(kindsFromDoc(docText).map(([k]) => k).sort(), Object.keys(KINDS).sort());
  const line = /^- \*\*Plan\*\* \(`plan`\), 150: .*\n/m;
  assert.match(errorsAfter(DOC, (t) => t.replace(line, '')), /0 lines for the kind plan/);
  assert.match(errorsAfter(DOC, (t) => t.replace(line, (l) => l + l)), /2 lines for the kind plan/);
  assert.match(errorsAfter(DOC, (t) => t.replace(line, (l) => l + l.replace('`plan`', '`memo`'))), /the kind memo isn't in check-text\.js/);
  assert.match(errorsAfter(DOC, (t) => t.replace(line, (l) => l.replace('150', '200'))), /plan is "200: /);
  assert.match(errorsAfter(DOC, (t) => t.replace(line, (l) => l.replace('What it solves · ', ''))), /plan is "150: Why · What we'll do · What you do"/);
  assert.match(errorsAfter(DOC, (t) => t.replace('## The writing standard', '## Other')), /0 lines for the kind task/);
});

test('a template with a label removed, or two swapped, fails', () => {
  assert.match(errorsAfter(TASK, (t) => t.replace('**What it solves.** ', '')), /Task template: the top part's labels are "Why · What we'll do · What you do"/);
  assert.match(errorsAfter(TASK, (t) => t.replace('**Why.**', '**X.**').replace('**What you do.**', '**Why.**').replace('**X.**', '**What you do.**')), /Task template: the top part's labels/);
});

test('every template, filled in, passes the script', () => {
  for (const [type, text] of Object.entries(load().raw)) {
    const filled = text.replace(/^<!--.*-->\n/gm, '').replace(/<!--[\s\S]*?-->/g, 'word');
    assert.deepEqual(check(type.toLowerCase().replace(/ /g, '-'), filled).errors, [], type);
  }
});

test('the issue that defined the standard passes it, at exactly 150 words', () => {
  const body = fs.readFileSync(path.join(__dirname, 'fixtures', 'issue-269.txt'), 'utf8');
  assert.deepEqual(check('task', body), { errors: [], words: 150, limit: 150 });
});

test('the kit rules give the script\'s path, and it is a synced file', () => {
  const rules = fs.readFileSync(path.join(ROOT, '.claude/kit-rules.md'), 'utf8');
  const [, script] = rules.match(/`node (\S+check-text\.js) <kind> < <draft>`/);
  assert.ok(manifest(ROOT).files.includes(script), script);
});

test('error messages name files by their path in the repo', () => {
  const out = errorsAfter(`${GH}bug.md`, (t) => t.replace('type: Bug', 'type: Task'));
  assert.ok(out && !out.includes(os.tmpdir()), out);
});

// The cold reader's frontmatter is checked in agents.test.js, with every other agent.
test('the skill loads with what it needs', () => {
  const skill = frontmatter(fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8'));
  assert.equal(skill.name, 'writing-issues');
  assert.ok(skill.description.length > 0 && skill.description.length <= 1024, 'description is 1–1024 characters');
});
