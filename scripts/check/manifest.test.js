// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const m = require('./manifest');
const { globToRegex, parseGlobs, redFiles } = require('../review-level/lib');
const { declaredErrors, SHAPE_RULES, RULES } = require('../../.claude/skills/use-as-user/declared');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(__dirname, 'manifest.js');
const SKILL = '.claude/skills/use-as-user/SKILL.md';
const AGENT = '.claude/agents/use-as-user-pass.md';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const TRACKED = m.trackedFiles(ROOT);

// A git repo in a temp folder, from { path: text }, every file committed to the index.
function fixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-'));
  execFileSync('git', ['init', '-q', dir]);
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  execFileSync('git', ['add', '-A'], { cwd: dir });
  return dir;
}
const manifest = (files, seeds = []) => JSON.stringify({ files, seeds });
const errorsOf = (dir) => m.check(dir).errors.join('\n');

// A copy of agent-kit's checked folders, with one file changed. Tracked paths are agent-kit's own.
function repoWith(rel, change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-repo-'));
  for (const src of ['.claude', 'kit-seeds', 'docs', 'scripts', '.github', 'kit-manifest.json']) {
    fs.cpSync(path.join(ROOT, src), path.join(dir, src), { recursive: true });
  }
  const file = path.join(dir, rel);
  fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
  return dir;
}
const checkCopy = (dir) => m.check(dir, TRACKED).errors.join('\n');

test('agent-kit passes', () => {
  assert.deepEqual(m.check().errors, []);
});

// R1
test('R1: every file the issue\'s globs match is synced, account-floor.json the one exclusion', () => {
  const R1 = ['.claude/kit-rules.md', '.claude/settings.json', '.claude/agents/*.md', '.claude/skills/**',
    '.claude/hooks/**', 'scripts/review-level/**', 'scripts/probe/**', '.github/workflows/kit-review-level.yml'];
  const EXCLUDED = ['scripts/probe/account-floor.json'];
  const { files: net, held } = m.check();
  const files = [...net, ...held];
  const want = TRACKED.map((t) => t.file).filter((f) => R1.some((g) => globToRegex(g).test(f)));
  assert.ok(want.length > 20);
  for (const f of want) {
    if (EXCLUDED.includes(f)) assert.ok(!files.includes(f), `${f} is not synced`);
    else assert.ok(files.includes(f), `${f} is synced`);
  }
});

test('R1: the CLI prints the sorted files, then the sorted seeds, and exits 0', () => {
  const dir = fixture({
    'kit-manifest.json': manifest(['b/**', 'a.md'], ['z.md', 'c/y.md']),
    'b/2.js': '', 'b/.hidden/1.md': '', 'a.md': '', 'other.md': '',
    'kit-seeds/z.md': '', 'kit-seeds/c/y.md': '',
  });
  const out = execFileSync('node', [SCRIPT, dir], { encoding: 'utf8' });
  assert.equal(out, ['a.md', 'b/.hidden/1.md', 'b/2.js', 'c/y.md', 'z.md', ''].join('\n'));
});

test('R1: globs expand over tracked files only; an untracked file is not synced', () => {
  const dir = fixture({ 'kit-manifest.json': manifest(['b/**']), 'b/1.md': '' });
  fs.writeFileSync(path.join(dir, 'b', 'untracked.md'), '');
  assert.deepEqual(m.check(dir).files, ['b/1.md']);
});

// The issue templates (issue 274). Named one by one: a template that is agent-kit's own, or a seventh
// type, reaches the repos only by a line someone adds here and in the manifest.
const TEMPLATES = ['bug', 'decision', 'epic', 'task', 'technical-story', 'user-story'].map((t) => `.github/ISSUE_TEMPLATE/${t}.md`);

test('274 R1: the manifest names the six issue templates, no glob, no config.yml, and the CLI prints them', () => {
  const inFolder = (list) => list.filter((f) => f.startsWith('.github/ISSUE_TEMPLATE')).sort();
  assert.deepEqual(inFolder(JSON.parse(read('kit-manifest.json')).files), TEMPLATES);
  assert.deepEqual(inFolder(execFileSync('node', [SCRIPT], { encoding: 'utf8' }).split('\n')), TEMPLATES);
});

test('274 R2: a project\'s name in an issue template fails, and the error names the line', () => {
  const file = TEMPLATES[0];
  assert.equal(checkCopy(repoWith(file, (t) => t)), '', 'control: the unchanged copy passes');
  const line = read(file).split('\n').length;
  assert.equal(checkCopy(repoWith(file, (t) => `${t}Seen on jamly.\n`)).split(':').slice(0, 2).join(':'), `${file}:${line}`);
});

// R2
test('R2: a files entry that matches nothing fails, and names the entry', () => {
  const dir = fixture({ 'kit-manifest.json': manifest(['a.md', 'does/not/exist/*']), 'a.md': '' });
  assert.match(errorsOf(dir), /files entry "does\/not\/exist\/\*" matches no tracked file/);
  const r = (() => { try { execFileSync('node', [SCRIPT, dir], { stdio: 'pipe' }); return 0; } catch (e) { return e.status; } })();
  assert.equal(r, 1);
});

test('R2: a seed with no file under kit-seeds/ fails, and names the seed', () => {
  const dir = fixture({ 'kit-manifest.json': manifest(['a.md'], ['CLAUDE.md']), 'a.md': '' });
  assert.match(errorsOf(dir), /seed "CLAUDE\.md" has no file at kit-seeds\/CLAUDE\.md/);
});

test('R2: a path in both lists, an absolute path, .., a symlink and an unlisted seed file all fail', () => {
  const both = fixture({ 'kit-manifest.json': manifest(['a.md'], ['a.md']), 'a.md': '', 'kit-seeds/a.md': '' });
  assert.match(errorsOf(both), /"a\.md" is both a synced file and a seed/);
  const abs = fixture({ 'kit-manifest.json': manifest(['/etc/passwd', '../x/*', 'a.md']), 'a.md': '' });
  assert.match(errorsOf(abs), /"\/etc\/passwd" is absolute/);
  assert.match(errorsOf(abs), /"\.\.\/x\/\*" holds \.\./);
  const link = fixture({ 'kit-manifest.json': manifest(['l/*']), 'target.md': '' });
  fs.mkdirSync(path.join(link, 'l'));
  fs.symlinkSync('../target.md', path.join(link, 'l', 'link.md'));
  execFileSync('git', ['add', '-A'], { cwd: link });
  assert.match(errorsOf(link), /matches a symlink, l\/link\.md/);
  const stray = fixture({ 'kit-manifest.json': manifest(['a.md']), 'a.md': '', 'kit-seeds/orphan.md': '' });
  assert.match(errorsOf(stray), /kit-seeds\/orphan\.md: in kit-seeds\/ but not a seed/);
});

// Held files (ADR 0039)
const HOOKED = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/h/a.js"' }, { type: 'command', command: 'echo ok' }] }] } });

test('held: a held file is not synced, and neither is the hook that runs it', () => {
  const dir = fixture({
    'kit-manifest.json': JSON.stringify({ files: ['h/*', '.claude/settings.json'], held: ['h/*'], seeds: [] }),
    'h/a.js': '', '.claude/settings.json': HOOKED,
  });
  const r = m.check(dir);
  assert.deepEqual([r.errors, r.files, r.held], [[], ['.claude/settings.json'], ['h/a.js']]);
  assert.deepEqual(r.settings.hooks, { Stop: [{ hooks: [{ type: 'command', command: 'echo ok' }] }] });
});

test('held: a stale entry fails; so does a synced hook that runs a file no repo gets', () => {
  const stale = fixture({ 'kit-manifest.json': JSON.stringify({ files: ['a.md'], held: ['h/*', '../x'], seeds: [] }), 'a.md': '' });
  assert.match(errorsOf(stale), /held entry "h\/\*" matches no file/);
  assert.match(errorsOf(stale), /held entry "\.\.\/x" holds \.\./);
  const hook = fixture({ 'kit-manifest.json': manifest(['.claude/settings.json']), '.claude/settings.json': HOOKED });
  assert.match(errorsOf(hook), /a Stop hook runs h\/a\.js, which is neither synced nor held/);
});

test('held: agent-kit holds the command log, and gives repos no hook', () => {
  const { held, files, settings } = m.check();
  assert.deepEqual(held, ['.claude/hooks/command-log.js', '.claude/hooks/command-log.test.js']);
  assert.ok(!files.some((f) => f.startsWith('.claude/hooks/')));
  assert.equal(settings.hooks, undefined);
  assert.ok(settings.permissions.deny.length > 10);
});

test('the seed CLAUDE.md must keep its Project rules section', () => {
  const dir = repoWith('kit-seeds/CLAUDE.md', (t) => t.replace('## Project rules', '## Rules of the project'));
  assert.match(checkCopy(dir), /no "## Project rules" section/);
});

// R3
test('R3: each name is refused in a synced file and in a seed; ferrarolabs passes; a file outside the kit is not read', () => {
  for (const word of ['jamly', 'EliaFerraro', 'Elia']) {
    const dir = fixture({
      'kit-manifest.json': manifest(['kit/*'], ['CLAUDE.md']),
      'kit/a.md': `Ask ${word}.\n`, 'kit-seeds/CLAUDE.md': `Owner: ${word}\n`,
    });
    const errs = errorsOf(dir);
    assert.match(errs, new RegExp(`kit/a\\.md:1: names a project or the owner \\("${word}"\\)`), word);
    assert.match(errs, new RegExp(`kit-seeds/CLAUDE\\.md:1: names a project or the owner \\("${word}"\\)`), word);
  }
  const ok = fixture({
    'kit-manifest.json': manifest(['kit/*']),
    'kit/a.md': 'See https://github.com/ferrarolabs/agent-kit. Eliana and Delia pass.\n',
    'docs/outside.md': 'Proven on jamly by Elia.\n',
  });
  assert.equal(errorsOf(ok), '');
});

test('R3: ADR 0001\'s URL is the one exception, and only that exact URL', () => {
  assert.deepEqual(m.nameErrors([{ file: SKILL, text: `See [ADR 0001](${m.ADR_0001_URL}).` }]), []);
  const other = m.ADR_0001_URL.replace('decisions/0001', 'decisions/0002');
  assert.equal(m.nameErrors([{ file: SKILL, text: `See [x](${other}).` }]).length, 1);
});

// Synced scripts
test('a synced script that requires a file the manifest doesn\'t sync fails', () => {
  const dir = fixture({
    'kit-manifest.json': manifest(['kit/*.js']),
    'kit/a.js': "require('./b');\nrequire('../lib/c');\nrequire('node:fs');\n", 'kit/b.js': '', 'lib/c.js': '',
  });
  const errs = errorsOf(dir);
  assert.match(errs, /kit\/a\.js: requires \.\.\/lib\/c/);
  assert.doesNotMatch(errs, /requires \.\/b/);
});

// The red list seed
test('agent-kit\'s red list holds the kit\'s globs and its own (ADR 0033, ADR 0038)', () => {
  const red = parseGlobs(read('.github/review-level-red.txt'));
  assert.deepEqual(red, ['.claude/**', 'account/**', '.github/**', 'scripts/**', 'kit-manifest.json', 'kit-seeds/**', '**/CLAUDE.md']);
  for (const f of ['kit-manifest.json', 'kit-seeds/CLAUDE.md', 'account/settings.json', 'scripts/kit-sync/sync.js']) assert.equal(redFiles([{ filename: f }], red).length, 1, f);
});

test('the red list seed is the live list less agent-kit\'s own lines, and drift fails', () => {
  const live = read('.github/review-level-red.txt');
  const seed = read('kit-seeds/.github/review-level-red.txt');
  assert.deepEqual(m.redSeedErrors(live, seed), []);
  for (const line of m.RED_AGENT_KIT_ONLY) assert.ok(!seed.includes(`\n${line}\n`), line);
  assert.equal(m.redSeedErrors(`${live}docs/**\n`, seed).length, 1, 'a line added to the live list only');
  assert.equal(m.redSeedErrors(live, seed.replace('scripts/**\n', '')).length, 1, 'a line dropped from the seed');
});

// The use-as-user contract (ADR 0034), checked only here: agent-kit writes the skill.
test('the seed declared file: six common sizes, primary phone, shape passes, filled-in fails', () => {
  const cfg = JSON.parse(read('kit-seeds/.claude/use-as-user.json'));
  assert.deepEqual(cfg.viewports.map((v) => v.name),
    ['phone', 'tablet-portrait', 'tablet-landscape', 'desktop-small', 'desktop-fhd', 'tv-4k']);
  assert.equal(cfg.primary, 'phone');
  const ids = declaredErrors(cfg).map((e) => e.id);
  assert.deepEqual(ids.filter((id) => SHAPE_RULES.includes(id)), []);
  assert.ok(ids.includes('no-placeholder'), 'a fresh repo must be stopped until it fills the file in');
});

test('a broken shape in the seed fails; agent-kit\'s own file must say userFacing false', () => {
  const seed = repoWith('kit-seeds/.claude/use-as-user.json', (s) => s.replace('"primary": "phone"', '"primary": "watch"'));
  assert.match(checkCopy(seed), /use-as-user\.json: primary-listed/);
  const own = repoWith('.claude/use-as-user.json', () => '{ "userFacing": true }\n');
  assert.match(checkCopy(own), /agent-kit's own file must say "userFacing": false/);
});

test('a stack name in the skill is refused, every word, case aside', () => {
  const dir = repoWith(SKILL, (s) => `${s}\nSee [Supabase](https://example.com).\n`);
  assert.match(checkCopy(dir), /names the pilot's stack \("Supabase"\)/);
  for (const w of ['Playwright', 'e2e/', 'NPM RUN', 'test account', 'supabase']) {
    assert.equal(m.stackErrors([{ file: AGENT, text: `use ${w} here` }]).length, 1, w);
  }
});

test('the pass agent: an extra tool, a missing tool or another model is refused', () => {
  const fm = (tools, model) => `---\nname: use-as-user-pass\ndescription: d\ntools: ${tools}\nmodel: ${model}\n---\n`;
  assert.deepEqual(m.agentErrors(fm('Read, Glob, Grep, Write, Bash', 'claude-sonnet-5-5')), []);
  assert.match(m.agentErrors(fm('Read, Glob, Grep, Write, Bash, WebFetch', 'claude-sonnet-5-5')).join(), /must be exactly/);
  assert.match(m.agentErrors(fm('Read, Glob, Grep, Bash', 'claude-sonnet-5-5')).join(), /must be exactly/);
  assert.match(m.agentErrors(fm('Read, Glob, Grep, Write, Bash', 'claude-opus-5-5')).join(), /model is "claude-opus-5-5"/);
});

test('the contract is R4\'s six lines, word for word; reworded, missing or extra lines fail', () => {
  assert.deepEqual(m.contractLines(read(SKILL)), m.CONTRACT);
  const line6 = m.CONTRACT[5];
  assert.match(m.skillErrors(read(SKILL).replace(line6, line6.replace(' without printing a secret', ''))).join('\n'), /contract line 6 differs/);
  assert.match(m.skillErrors(read(SKILL).replace(`5. ${m.CONTRACT[4]}\n`, '')).join('\n'), /has 5 lines, must have 6/);
  assert.match(m.skillErrors(read(SKILL).replace(`6. ${line6}\n`, `6. ${line6}\n7. Also tidy up.\n`)).join('\n'), /has 7 lines, must have 6/);
});

test('the skill and declared.js list the same rule ids, both ways', () => {
  assert.deepEqual([...m.skillRuleIds(read(SKILL))].sort(), [...RULES].sort());
  assert.match(m.skillErrors(read(SKILL).replace(/^- `at-most-8`:.*$/m, '')).join('\n'), /rule at-most-8 is not listed/);
  const extra = read(SKILL).replace('- `at-most-8`:', '- `no-emoji`: none.\n- `at-most-8`:');
  assert.match(m.skillErrors(extra).join('\n'), /lists rule no-emoji, which declared\.js doesn't know/);
});

test('the skill says provisional, links ADR 0001, and gates the pass on the guard with Asking', () => {
  assert.match(m.skillErrors(read(SKILL).replace(/provisional/gi, 'final')).join('\n'), /provisional/);
  assert.match(m.skillErrors(read(SKILL).replace(/PreToolUse/g, 'some')).join('\n'), /PreToolUse guard/);
  assert.match(m.skillErrors(read(SKILL).replace('no pass, set `Asking`', 'go on')).join('\n'), /fall back to `Asking`/);
  const dir = repoWith(SKILL, (s) => s);
  fs.rmSync(path.join(dir, 'docs', 'decisions', path.basename(m.ADR_0001_URL)));
  assert.match(checkCopy(dir), /names no file in docs\/decisions/);
});

test('a missing link from the seed CLAUDE.md or the work-flow guide, or a missing inventory row, fails', () => {
  const unlink = (s) => s.split('](.claude/skills/use-as-user/SKILL.md)').join('](elsewhere.md)');
  assert.match(checkCopy(repoWith('kit-seeds/CLAUDE.md', unlink)), /kit-seeds\/CLAUDE\.md: doesn't link/);
  const unlinkGuide = (s) => s.split('](../../.claude/skills/use-as-user/SKILL.md)').join('](elsewhere.md)');
  assert.match(checkCopy(repoWith('docs/guides/work-flow.md', unlinkGuide)), /work-flow\.md: doesn't link/);
  const noRow = (s) => s.split('\n').filter((l) => !l.includes('check-post.js')).join('\n');
  assert.match(checkCopy(repoWith('docs/inventory.md', noRow)), /no row for check-post\.js/);
});

// The rules both files hold (R4): kit-rules.md and account/CLAUDE.md link the same ADR for each.
test('kit-rules.md and account/CLAUDE.md link the same ADR for the three rules they share', () => {
  const kit = read('.claude/kit-rules.md');
  const account = read('account/CLAUDE.md');
  for (const adr of ['0010-agents-recover-before-they-escalate.md', '0012-agents-own-their-pr-to-the-end.md', '0051-one-stop-the-approach-is-attacked-before-ready.md']) {
    assert.ok(kit.includes(`docs/decisions/${adr}`), `kit-rules.md links ${adr}`);
    assert.ok(account.includes(`docs/decisions/${adr}`), `account/CLAUDE.md links ${adr}`);
  }
});

test('CLAUDE.md and the seed both import kit-rules.md on line 1', () => {
  assert.equal(read('CLAUDE.md').split('\n')[0], '@.claude/kit-rules.md');
  assert.equal(read('kit-seeds/CLAUDE.md').split('\n')[0], '@.claude/kit-rules.md');
});
