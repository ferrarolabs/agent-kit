// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  TYPES, SKILL, PREFIXES, sectionsFromDoc, sectionsFromTemplate, compare, priorityLineErrors, idError,
  prefixesFromDoc, prefixesFromReference, parseForm, formErrors, frontmatter, load, run,
} = require('./issue-bodies');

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
const FEATURE = '.claude/skills/writing-issues/templates/feature.md';

test('the real repo passes every check', () => {
  assert.deepEqual(run(), []);
});

test('every type has a template, and its sections match the doc', () => {
  const { doc, templates, raw } = load();
  assert.deepEqual(Object.keys(doc).sort(), [...TYPES].sort());
  assert.deepEqual(compare(doc, templates), []);
  assert.deepEqual(priorityLineErrors(templates, raw), []);
});

// R7 of the issue that added the IDs: these rows don't change. A change here is a decision of its own.
test('the doc table "The body of each type" is pinned', () => {
  assert.deepEqual(load().doc, {
    Feature: ['Problem', 'Goal', 'Context', 'Functional requirements', 'Non-functional requirements', 'Out of scope', 'Done when', 'Open questions'],
    Bug: ['Problem', 'Steps to reproduce', 'Expected', 'Actual', 'Impact', 'Context', 'Out of scope', 'Done when', 'Open questions'],
    Task: ['Problem', 'Goal', 'Context', 'Requirements', 'Out of scope', 'Done when', 'Open questions'],
    Epic: ['Problem', 'Goal', 'Context', 'Sub-issues', 'Out of scope', 'Done when', 'Open questions'],
    Decision: ['Question', 'Why now', 'Context', 'Options', 'Recommendation', 'What it blocks', 'Done when', 'Open questions'],
  });
});

test('a renamed heading is caught', () => {
  const { doc, templates } = load();
  const broken = { ...templates, Feature: templates.Feature.map((s) => (s === 'Functional requirements' ? 'Requirements' : s)) };
  assert.match(compare(doc, broken).join('\n'), /Feature: doc says/);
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
  const raw = { Feature: '## Problem\n\n## Goal\n' };
  assert.match(priorityLineErrors({ Feature: ['Problem', 'Goal'] }, raw).join('\n'), /Priority line/);
});

test('the doc parser reads only its own table', () => {
  const text = '### The body of each type\n| Type | Sections |\n|---|---|\n| **Bug** | A · B |\n\n## 3. Next\n| **Task** | X |\n';
  assert.deepEqual(sectionsFromDoc(text), { Bug: ['A', 'B'] });
  assert.deepEqual(sectionsFromTemplate('## A\ntext\n### not this\n## B\n'), ['A', 'B']);
});

test('every template section with a prefix holds its ID skeleton line', () => {
  const { raw } = load();
  const want = { Feature: ['FR', 'NFR', 'D'], Bug: ['D'], Task: ['R', 'D'], Epic: ['D'], Decision: ['D'] };
  for (const [type, prefixes] of Object.entries(want)) {
    for (const p of prefixes) assert.match(raw[type], new RegExp(`^- \\*\\*${p}1\\*\\* · `, 'm'), `${type} has ${p}1`);
  }
});

test('a template with no ID placeholder fails', () => {
  const out = errorsAfter(FEATURE, (t) => t.replace(/^- \*\*NFR1\*\* · .*\n/m, ''));
  assert.match(out, /Feature template, Non-functional requirements: no ID placeholder/);
});

test('a template with the wrong prefix fails, and NFR never satisfies FR', () => {
  const out = errorsAfter(FEATURE, (t) => t.replace('- **FR1** · ', '- **NFR1** · '));
  assert.match(out, /Feature template, Functional requirements: wrong prefix: found NFR1, want FR1/);
  // The separator is the real one, taken from the template: a typed look-alike would fail for the wrong reason.
  const sep = fs.readFileSync(path.join(ROOT, FEATURE), 'utf8').match(/\*\*FR1\*\*( · )/)[1];
  assert.equal(sep, ' · ');
  assert.equal(idError('x', 'FR', `- **NFR1**${sep}…\n`), 'x: wrong prefix: found NFR1, want FR1');
  assert.equal(idError('x', 'FR', `- **FR1**${sep}…\n`), null);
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
