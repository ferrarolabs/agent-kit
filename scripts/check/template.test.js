// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const t = require('./template');

const ROOT = path.join(__dirname, '..', '..');
const SKILL = path.join('template', '.claude', 'skills', 'use-as-user', 'SKILL.md');
const AGENT = path.join('template', '.claude', 'agents', 'use-as-user-pass.md');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ids = (cfg, opts) => t.declaredErrors(cfg, opts).map((e) => e.id);

// A declared file with every rule passing.
function filled(over = {}) {
  return {
    userFacing: true,
    primary: 'phone',
    viewports: [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1366, height: 768 }],
    command: 'make pass --',
    testFolder: 'ui-tests',
    runFolder: 'ui-tests/tmp',
    helpers: { viewport: 'useViewport', shot: 'shot', failRequest: null },
    owner: 'someone',
    postCheck: null,
    notes: [],
    ...over,
  };
}

// A copy of the repo's checked files in a temp folder, with one file changed.
function repoWith(rel, change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-check-'));
  for (const src of ['template', 'docs']) fs.cpSync(path.join(ROOT, src), path.join(dir, src), { recursive: true });
  const file = path.join(dir, rel);
  fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
  return dir;
}

test('the repo passes', () => {
  assert.deepEqual(t.check(), []);
});

test('the walker reads dot-folders, where the skill and the agent live', () => {
  const files = t.walk(ROOT, 'template');
  assert.ok(files.includes(SKILL));
  assert.ok(files.includes(AGENT));
});

// Project names
test('a planted project name inside the skill folder is refused', () => {
  const dir = repoWith(SKILL, (s) => `${s}\nRun it as on jamly.\n`);
  assert.match(t.check(dir).join('\n'), /SKILL\.md:\d+: names a project \("jamly"\)/);
});

test('the owner\'s name and login are refused anywhere in template/, its README aside', () => {
  const files = [
    { file: path.join('template', 'CLAUDE.md.template'), text: 'Ask Elia.' },
    { file: path.join('template', '.claude', 'use-as-user.json'), text: '"owner": "EliaFerraro"' },
    { file: path.join('template', 'README.md'), text: 'Proven on jamly.' },
  ];
  const errs = t.nameErrors(files).join('\n');
  assert.match(errs, /CLAUDE\.md\.template:1: names a project \("Elia"\)/);
  assert.match(errs, /use-as-user\.json:1: names a project \("EliaFerraro"\)/);
  assert.doesNotMatch(errs, /README/);
});

test('ADR 0001\'s URL is the one exception, and only that exact URL', () => {
  assert.deepEqual(t.nameErrors([{ file: SKILL, text: `See [ADR 0001](${t.ADR_0001_URL}).` }]), []);
  const other = t.ADR_0001_URL.replace('decisions/0001', 'decisions/0002');
  assert.equal(t.nameErrors([{ file: SKILL, text: `See [x](${other}).` }]).length, 1);
});

test('ADR 0001\'s URL must name a real ADR file', () => {
  const dir = repoWith(SKILL, (s) => s);
  fs.rmSync(path.join(dir, 'docs', 'decisions', path.basename(t.ADR_0001_URL)));
  assert.match(t.check(dir).join('\n'), /names no file in docs\/decisions/);
});

// Stack names
test('a stack name in a link\'s text, in the skill, is refused', () => {
  const dir = repoWith(SKILL, (s) => `${s}\nSee [Supabase](https://example.com).\n`);
  assert.match(t.check(dir).join('\n'), /names the pilot's stack \("Supabase"\)/);
});

test('every stack word is caught, case aside', () => {
  for (const w of ['Playwright', 'e2e/', 'NPM RUN', 'test account', 'supabase']) {
    assert.equal(t.stackErrors([{ file: AGENT, text: `use ${w} here` }]).length, 1, w);
  }
});

// The pass agent
test('the pass agent: an extra tool, a missing tool or another model is refused', () => {
  const fm = (tools, model) => `---\nname: use-as-user-pass\ndescription: d\ntools: ${tools}\nmodel: ${model}\n---\n`;
  assert.deepEqual(t.agentErrors(fm('Read, Glob, Grep, Write, Bash', 'claude-sonnet-5-5')), []);
  assert.match(t.agentErrors(fm('Read, Glob, Grep, Write, Bash, WebFetch', 'claude-sonnet-5-5')).join(), /must be exactly/);
  assert.match(t.agentErrors(fm('Read, Glob, Grep, Bash', 'claude-sonnet-5-5')).join(), /must be exactly/);
  assert.match(t.agentErrors(fm('Read, Glob, Grep, Write, Bash', 'claude-opus-5-5')).join(), /model is "claude-opus-5-5"/);
});

// The declared file
test('a filled-in declared file passes every rule', () => {
  assert.deepEqual(t.declaredErrors(filled()), []);
});

test('the template\'s declared file: six common sizes, primary phone, shape passes, filled in fails', () => {
  const cfg = JSON.parse(read(path.join('template', '.claude', 'use-as-user.json')));
  assert.deepEqual(cfg.viewports.map((v) => v.name),
    ['phone', 'tablet-portrait', 'tablet-landscape', 'desktop-small', 'desktop-fhd', 'tv-4k']);
  assert.equal(cfg.primary, 'phone');
  const got = ids(cfg);
  assert.deepEqual(got.filter((id) => t.SHAPE_RULES.includes(id)), []);
  assert.ok(got.includes('no-placeholder'), 'a fresh project must be stopped until it fills the file in');
});

test('userFacing false skips every rule, whatever else is left in the file', () => {
  assert.deepEqual(t.declaredErrors({ userFacing: false }), []);
  assert.deepEqual(t.declaredErrors(filled({ userFacing: false, primary: 'nowhere', command: '<x>' })), []);
});

test('each declared-file rule fails on its own case', () => {
  const cases = {
    'primary-listed': filled({ primary: 'watch' }),
    'unique-names': filled({ viewports: [{ name: 'phone', width: 1, height: 1 }, { name: 'phone', width: 2, height: 2 }] }),
    'at-most-8': filled({ viewports: Array.from({ length: 9 }, (_, i) => ({ name: i ? `v${i}` : 'phone', width: 10, height: 10 })) }),
    'all-keys': filled({ owner: '' }),
    'no-placeholder': filled({ testFolder: '<the test folder>' }),
  };
  for (const [id, cfg] of Object.entries(cases)) assert.deepEqual(ids(cfg), [id], id);
  for (const bad of [0, -5, 390.5, '390']) {
    assert.deepEqual(ids(filled({ viewports: [{ name: 'phone', width: bad, height: 844 }] })), ['positive-sizes'], String(bad));
  }
  assert.deepEqual(ids(filled(), { ignored: () => false }), ['run-folder-ignored']);
});

test('run-folder-ignored asks git about a path inside the folder, which may not exist yet', () => {
  const asked = [];
  t.declaredErrors(filled(), { ignored: (f) => asked.push(f) || true });
  assert.deepEqual(asked, ['ui-tests/tmp/pass-1']);
});

// The skill
test('the contract is R4\'s six lines, word for word', () => {
  assert.deepEqual(t.contractLines(read(SKILL)), t.CONTRACT);
});

test('a reworded, missing or extra contract line is refused', () => {
  const line6 = t.CONTRACT[5];
  const reworded = read(SKILL).replace(line6, line6.replace(' without printing a secret', ''));
  assert.match(t.skillErrors(reworded).join('\n'), /contract line 6 differs from R4/);
  const five = read(SKILL).replace(`5. ${t.CONTRACT[4]}\n`, '');
  assert.match(t.skillErrors(five).join('\n'), /has 5 lines, must have 6/);
  const seven = read(SKILL).replace(`6. ${line6}\n`, `6. ${line6}\n7. Also tidy up.\n`);
  assert.match(t.skillErrors(seven).join('\n'), /has 7 lines, must have 6/);
});

test('the skill and the check list the same rule ids, both ways', () => {
  assert.deepEqual([...t.skillRuleIds(read(SKILL))].sort(), [...t.RULES].sort());
  const missing = read(SKILL).replace(/^- `at-most-8`:.*$/m, '');
  assert.match(t.skillErrors(missing).join('\n'), /rule at-most-8 is not listed/);
  const extra = read(SKILL).replace('- `at-most-8`:', '- `no-emoji`: none.\n- `at-most-8`:');
  assert.match(t.skillErrors(extra).join('\n'), /lists rule no-emoji, which the check doesn't know/);
});

test('the skill says provisional, and gates the pass on the guard with Asking', () => {
  assert.match(t.skillErrors(read(SKILL).replace(/provisional/gi, 'final')).join('\n'), /provisional/);
  assert.match(t.skillErrors(read(SKILL).replace(/PreToolUse/g, 'some')).join('\n'), /PreToolUse guard/);
  assert.match(t.skillErrors(read(SKILL).replace('no pass, set `Asking`', 'go on')).join('\n'), /fall back to `Asking`/);
});

// Wiring
test('a missing link from the template CLAUDE.md or the work-flow guide is refused', () => {
  const unlink = (s) => s.split('](.claude/skills/use-as-user/SKILL.md)').join('](elsewhere.md)');
  assert.match(t.check(repoWith(path.join('template', 'CLAUDE.md.template'), unlink)).join('\n'), /CLAUDE\.md\.template: doesn't link/);
  const unlinkGuide = (s) => s.split('](../../template/.claude/skills/use-as-user/SKILL.md)').join('](elsewhere.md)');
  assert.match(t.check(repoWith(path.join('docs', 'guides', 'work-flow.md'), unlinkGuide)).join('\n'), /work-flow\.md: doesn't link/);
});

test('a missing inventory row is refused', () => {
  const dir = repoWith(path.join('docs', 'inventory.md'), (s) => s.split('\n').filter((l) => !l.includes('check-post.js')).join('\n'));
  assert.match(t.check(dir).join('\n'), /no row for check-post\.js/);
});
