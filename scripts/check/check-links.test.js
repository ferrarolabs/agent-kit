// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { slug, anchorsOf, linksOf, check } = require('./check-links');

function repo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-links-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

test('slug follows GitHub: lower case, punctuation dropped, spaces to hyphens', () => {
  assert.equal(slug('Final layout of this repo'), 'final-layout-of-this-repo');
  assert.equal(slug('3.4 Size S / M / L'), '34-size-s--m--l');
  assert.equal(slug('`template/` and **bold**'), 'template-and-bold');
  assert.equal(slug('Phase 0 · Plan ✅'), 'phase-0--plan-');
});

test('repeated headings get -1, -2', () => {
  assert.deepEqual([...anchorsOf('# A\n## A\n### A\n')], ['a', 'a-1', 'a-2']);
});

test('links inside code are not links', () => {
  const text = 'see [x](a.md)\n```md\n[y](b.md)\n```\nand `[z](c.md)`';
  assert.deepEqual(
    linksOf(text).map((l) => l.target),
    ['a.md'],
  );
});

test('a link to a file that exists passes', () => {
  const dir = repo({ 'README.md': '[plan](docs/PLAN.md)', 'docs/PLAN.md': '# Plan' });
  assert.deepEqual(check(dir), []);
});

test('a link to a missing file fails with file:line', () => {
  const dir = repo({ 'README.md': 'intro\n\n[plan](docs/PLAN.md)' });
  assert.deepEqual(check(dir), ['README.md:3  missing file: docs/PLAN.md']);
});

test('a link to a missing anchor fails; a present one passes', () => {
  const dir = repo({
    'README.md': '[ok](docs/PLAN.md#goal) [bad](docs/PLAN.md#goals) [self](#intro)',
    'docs/PLAN.md': '## Goal',
  });
  assert.deepEqual(check(dir), ['README.md:1  missing anchor: docs/PLAN.md#goals', 'README.md:1  missing anchor: #intro']);
});

test('external links are not checked', () => {
  const dir = repo({ 'README.md': '[gh](https://github.com/nope) [mail](mailto:x@y.z)' });
  assert.deepEqual(check(dir), []);
});

// R5 (ADR 0038): a synced file or a seed lands in another repo, so its relative links must reach the kit.
test('a synced file or a seed links only synced files or seeds; absolute agent-kit URLs pass', () => {
  const fsx = require('node:fs');
  const os = require('node:os');
  const p = require('node:path');
  const root = fsx.mkdtempSync(p.join(os.tmpdir(), 'links-kit-'));
  const put = (rel, text) => {
    fsx.mkdirSync(p.dirname(p.join(root, rel)), { recursive: true });
    fsx.writeFileSync(p.join(root, rel), text);
  };
  put('.claude/skills/a/SKILL.md', '# A\n');
  put('docs/guide.md', '# Guide\n');
  put('kit-seeds/docs/decisions/README.md', '# Decisions\n');
  put('.claude/kit-rules.md', [
    '[ok synced](skills/a/SKILL.md#a)',
    '[ok absolute](https://github.com/ferrarolabs/agent-kit/blob/main/docs/guide.md)',
    '[bad outside](../docs/guide.md)',
    '',
  ].join('\n'));
  put('kit-seeds/CLAUDE.md', [
    '[ok seed](docs/decisions/README.md)',
    '[ok synced](.claude/skills/a/SKILL.md)',
    '[bad outside](docs/guide.md)',
    '',
  ].join('\n'));
  put('docs/other.md', '[a project file may link anything](guide.md)\n');
  const kit = { files: ['.claude/kit-rules.md', '.claude/skills/a/SKILL.md'], seeds: ['CLAUDE.md', 'docs/decisions/README.md'] };
  const broken = check(root, kit);
  assert.equal(broken.length, 2, broken.join('\n'));
  assert.match(broken.join('\n'), /\.claude\/kit-rules\.md:3 {2}links outside the kit: \.\.\/docs\/guide\.md/);
  assert.match(broken.join('\n'), /kit-seeds\/CLAUDE\.md:3 {2}links outside the kit: docs\/guide\.md/);
  // Control: without the kit lists, the synced file's outside link passes: the rule is what fails it.
  assert.doesNotMatch(check(root).join('\n'), /kit-rules\.md/);
  fsx.rmSync(root, { recursive: true });
});
