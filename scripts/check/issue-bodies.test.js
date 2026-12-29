// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  TYPES, SKILL, PREFIXES, sectionsFromDoc, sectionsFromTemplate, compare, priorityLineErrors, kindsFromDoc, idError,
  prefixesFromDoc, prefixesFromReference, parseForm, formErrors, frontmatter, load, run,
} = require('./issue-bodies');

const { KINDS, check } = require('../../.claude/skills/writing-issues/check-text');
const { check: manifest } = require('./manifest');

const ROOT = path.join(__dirname, '..', '..');

// A copy of everything run() reads, in a temp folder, with one file changed by `edit`.
function brokenCopy(rel, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-bodies-'));
  for (const sub of ['.claude/skills/writing-issues/templates', '.github/ISSUE_TEMPLATE', 'docs']) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
  }
  const files = [
    'docs/issue-structure.md',
    '.claude/skills/writing-issues/reference.md',
    ...fs.readdirSync(path.join(SKILL, 'templates')).map((f) => `.claude/skills/writing-issues/templates/${f}`),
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

// A change here is a decision of its own. The last one: ADR 0043.
test('the doc table "The body of each type" is pinned', () => {
  assert.deepEqual(load().doc, {
    Bug: ['Problem', 'Steps to reproduce', 'Expected', 'Actual', 'Impact', 'Context', 'Out of scope', 'Done when', 'Open questions'],
    Task: ['Problem', 'Goal', 'Context', 'Requirements', 'Out of scope', 'Done when', 'Open questions'],
    Epic: ['Problem', 'Goal', 'Context', 'Out of scope', 'Done when', 'Open questions'],
    'User story': ['Problem', 'Goal', 'Context', 'Out of scope', 'Done when', 'Open questions'],
    'Technical story': ['Problem', 'Goal', 'Context', 'Out of scope', 'Done when', 'Open questions'],
    Decision: ['Question', 'Why now', 'Context', 'Options', 'Recommendation', 'What it blocks', 'Done when', 'Open questions'],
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
  const want = { Bug: ['D'], Task: ['R', 'D'], Epic: ['D'], 'User story': ['D'], 'Technical story': ['D'], Decision: ['D'] };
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

test('the kit forms carry their skeletons, and the owner field is gone', () => {
  const { forms } = load();
  assert.deepEqual(Object.keys(forms).sort(), ['bug.yml', 'decision.yml', 'feature.yml']);
  const feature = parseForm(forms['feature.yml']).fields;
  assert.equal(feature.find((f) => f.label === 'What Elia does by hand'), undefined);
  const done = feature.find((f) => f.label === 'Done when');
  assert.match(done.description, /Verified by: owner/);
  assert.match(done.value, /^- \*\*D1\*\* · /m);
  assert.match(parseForm(forms['bug.yml']).fields.find((f) => f.label === 'Fixed when').value, /^- \*\*D1\*\* · /m);
});

test('a form field with a placeholder and no value fails', () => {
  const out = errorsAfter('.github/ISSUE_TEMPLATE/bug.yml', (t) => t.replace('      value: |', '      placeholder: |'));
  assert.match(out, /bug\.yml, Fixed when: no "value:" skeleton/);
});

test('a form field with the wrong prefix fails', () => {
  const out = errorsAfter('.github/ISSUE_TEMPLATE/bug.yml', (t) => t.replace('- **D1** · ', '- **R1** · '));
  assert.match(out, /bug\.yml, Fixed when: wrong prefix: found R1, want D1/);
});

test('a form that loses its Done when field fails', () => {
  const out = errorsAfter('.github/ISSUE_TEMPLATE/feature.yml', (t) => t.replace('label: Done when', 'label: Proof'));
  assert.match(out, /feature\.yml: no field for D/);
});

test('a form read as no textarea, or with an unknown key, fails', () => {
  assert.match(formErrors('decision.yml', 'name: x\nbody:\n').join('\n'), /no textarea field read/);
  assert.match(formErrors('decision.yml', 'name: x\n').join('\n'), /no "body:"/);
  const odd = 'body:\n  - type: textarea\n    attributes:\n      label: Done when\n      render: shell\n';
  assert.match(formErrors('decision.yml', odd).join('\n'), /unexpected key "render"/);
  assert.match(formErrors('new.yml', 'body:\n').join('\n'), /a form FORM_EXPECT doesn't list/);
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
  const out = errorsAfter('.github/ISSUE_TEMPLATE/bug.yml', (t) => t.replace('- **D1** · ', '- D1 · '));
  assert.ok(!out.includes(os.tmpdir()), out);
});

// The cold reader's frontmatter is checked in agents.test.js, with every other agent.
test('the skill loads with what it needs', () => {
  const skill = frontmatter(fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8'));
  assert.equal(skill.name, 'writing-issues');
  assert.ok(skill.description.length > 0 && skill.description.length <= 1024, 'description is 1–1024 characters');
});
