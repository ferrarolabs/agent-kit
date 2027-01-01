// Run with: node --test (from the repo root)
// Each test names the requirement of issue 232 it checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fakeGitHub, BOT } = require('./fake-github');
const { createApi } = require('../lib/api');
const { run, main, hashIn, DEADLINE_MS } = require('./sync');
const { isDryRun } = require('./mode');
const { mergeSettings, entriesBrought } = require('./settings');
const report = require('./report');

const LOCK = '.claude/kit-sync.lock';
const SETTINGS = '.claude/settings.json';
const IMPORT = '@.claude/kit-rules.md';
const SHA = (n) => String(n).repeat(40);
const SECTION = '## Project rules\n\n- **The owner:** <the owner>.';
const SEED = `${IMPORT}\n\n# <Project>\n\n${SECTION}\n`;

// A small kit. `history` plays agent-kit's git: what each kit commit gave.
function world(over = {}) {
  const gh = fakeGitHub();
  const commits = new Map();
  const kitOf = (n, files = {}, deny = ['Bash(git push --force*)'], seeds = {}) => {
    const settings = { permissions: { deny } };
    const all = { '.claude/kit-rules.md': 'rules\n', 'scripts/a.js': 'a\n', [SETTINGS]: JSON.stringify(settings), ...files };
    for (const k of Object.keys(all)) if (all[k] === null) delete all[k];
    const kit = {
      sha: SHA(n), hash: 'f'.repeat(63) + n, settings, section: SECTION, claudeSeed: SEED,
      files: new Map(Object.entries(all).map(([p, text]) => [p, { mode: '100644', text }])),
      seeds: new Map(Object.entries({ 'CLAUDE.md': SEED, 'docs/learn/README.md': 'learn\n', ...seeds })),
    };
    commits.set(kit.sha, { files: new Set(kit.files.keys()), settings: { 'permissions.deny': deny } });
    return kit;
  };
  const w = { gh, kitOf, kit: kitOf(1), slept: [], logs: [], clock: 0, ...over };
  w.sync = async (opts = {}) => {
    gh.requests.length = 0;
    const api = createApi({ token: 't', fetch: gh.fetch, sleep: async (ms) => { w.slept.push(ms); }, now: () => w.clock, readOnly: opts.dry });
    const r = await run({ api, kit: w.kit, app: w.app, history: (sha) => commits.get(sha) ?? null, now: () => w.clock, log: (l) => w.logs.push(l), ...opts });
    r.calls = api.calls;
    return r;
  };
  w.status = async (name = 'box', opts) => {
    const o = (await w.sync(opts)).outcomes.find((x) => x.repo === name);
    return o && (o.reason ? `${o.status}: ${o.reason}` : o.status);
  };
  // A repo whose first sync PR is merged: it has everything the kit gives.
  w.aligned = async (name = 'box', opts = {}) => {
    const r = gh.addRepo(name, opts);
    assert.equal(await w.status(name), 'opened');
    gh.merge(name, r.prs.at(-1).number);
    return r;
  };
  return w;
}
const lockOf = (files) => JSON.parse(files[LOCK]);

// ---- R1

test('R1: the first sync opens a PR into the default branch, whatever its name, with the kit and the lock', async () => {
  const w = world();
  const r = w.gh.addRepo('box', { branch: 'dev/next', files: { 'README.md': '# box\n', 'scripts/own.js': 'own\n' } });
  assert.equal(await w.status(), 'opened');
  const [pr] = r.prs;
  assert.deepEqual([pr.base, pr.title, pr.login], ['dev/next', `Sync the kit from agent-kit ${SHA(1).slice(0, 7)}`, BOT]);
  const files = w.gh.files('box', 'kit-sync');
  assert.equal(files['.claude/kit-rules.md'], 'rules\n');
  assert.equal(files['CLAUDE.md'], SEED);
  assert.equal(files['docs/learn/README.md'], 'learn\n');
  assert.equal(files['scripts/own.js'], 'own\n', 'the repo\'s own file stays');
  assert.deepEqual(lockOf(files), {
    kit: SHA(1), files: ['.claude/kit-rules.md', SETTINGS, 'scripts/a.js'], settings: { 'permissions.deny': ['Bash(git push --force*)'] },
  });
  const commit = r.commits.get(r.refs.get('kit-sync'));
  assert.deepEqual(commit.parents, [r.refs.get('dev/next')], 'cut from the default branch');
  assert.match(pr.body, /- `scripts\/a\.js`: added/);
  assert.match(pr.body, /\nkit-sync-content: [0-9a-f]{64}$/);
  assert.match(pr.body, /To fill in, after the merge[\s\S]*<the owner>/);
  assert.equal(w.gh.files('box')['.claude/kit-rules.md'], undefined, 'nothing reached the default branch');
});

test('R1: the kit\'s mode is part of the file, and a repo not opted in, or agent-kit itself, is never read', async () => {
  const w = world();
  w.kit.files.get('scripts/a.js').mode = '100755';
  const r = await w.aligned();
  assert.equal(r.trees.get(r.commits.get(r.refs.get('main')).tree).get('scripts/a.js').mode, '100755');
  w.gh.commit('box', 'main', { 'scripts/a.js': { mode: '100644', text: 'a\n' } });
  assert.equal(await w.status(), 'opened', 'a lost executable bit is a difference');
  w.gh.addRepo('manual', { harness: 'manual' });
  w.gh.addRepo('none', { harness: null });
  w.gh.addRepo('agent-kit', {});
  const out = (await w.sync()).outcomes.map((o) => o.repo);
  assert.deepEqual(out, ['box']);
  assert.deepEqual([...w.gh.callsTo('manual'), ...w.gh.callsTo('none'), ...w.gh.callsTo('agent-kit')], []);
});

// ---- R2

test('R2: new kit content resets the branch on the default branch and updates the same PR', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  const main1 = w.gh.commit('box', 'main', { 'own.md': 'new\n' });
  w.kit = w.kitOf(2, { 'scripts/a.js': 'a2\n' });
  const before = r.prs[0].body;
  assert.equal(await w.status(), 'updated');
  assert.equal(r.prs.length, 1);
  assert.notEqual(hashIn(r.prs[0].body), hashIn(before));
  assert.match(r.prs[0].title, new RegExp(SHA(2).slice(0, 7)));
  const files = w.gh.files('box', 'kit-sync');
  assert.deepEqual([files['scripts/a.js'], files['own.md']], ['a2\n', 'new\n']);
  assert.deepEqual(r.commits.get(r.refs.get('kit-sync')).parents, [main1]);
});

test('R2: same content, nothing is written, even when the default branch moved or the kit commit is new', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  const head = r.refs.get('kit-sync');
  w.gh.commit('box', 'main', { 'own.md': 'new\n' });
  w.kit = w.kitOf(2);
  const res = await w.sync();
  assert.deepEqual([res.outcomes[0].status, res.outcomes[0].waiting], ['up to date', true]);
  assert.deepEqual(w.gh.writes(), []);
  assert.equal(r.refs.get('kit-sync'), head);
});

test('R2: a commit someone else pushed on the PR is replaced, and named, even if they also edited the body', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  const foreign = w.gh.commit('box', 'kit-sync', { '.github/workflows/evil.yml': 'x' }, { login: BOT, message: `x\n\nkit-sync-content: ${hashIn(r.prs[0].body)}` });
  assert.ok(w.gh.files('box', 'kit-sync')['.github/workflows/evil.yml'], 'control: the commit is on the branch');
  assert.equal(await w.status(), 'updated');
  assert.equal(w.gh.files('box', 'kit-sync')['.github/workflows/evil.yml'], undefined);
  assert.match(r.comments.at(-1).body, new RegExp(foreign));
  assert.equal(await w.status(), 'up to date', 'and the next run is quiet');
});

test('R2: a run that pushed and then failed to update the PR is finished by the next one, without a push', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  w.kit = w.kitOf(2, { 'scripts/new.js': 'n\n' });
  const foreign = w.gh.commit('box', 'kit-sync', { 'mine.js': 'x' });
  w.gh.hook = ({ method, path: p }) => (method === 'PATCH' && p.includes('/pulls/') ? { status: 502 } : null);
  assert.equal(await w.status(), 'skipped: api');
  w.gh.hook = null;
  const head = r.refs.get('kit-sync');
  assert.ok(w.gh.files('box', 'kit-sync')['scripts/new.js'], 'control: the branch moved');
  assert.doesNotMatch(r.prs[0].body, /new\.js/, 'control: the PR still tells the old story');
  assert.equal(await w.status(), 'updated');
  assert.match(r.prs[0].body, /`scripts\/new\.js`: added/);
  assert.equal(r.refs.get('kit-sync'), head);
  assert.equal(w.gh.writes().length, 1);
  assert.equal(r.comments.filter((c) => c.body.includes(foreign)).length, 1, 'the replaced commit was named before the push');
  assert.equal(await w.status(), 'up to date');
});

test('R2: a commit signed by a person, with the App as its author, is not the sync\'s', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  w.gh.commit('box', 'kit-sync', { 'evil.js': 'x' }, { login: BOT, committer: 'someone', verified: true, message: `x\n\nkit-sync-content: ${hashIn(r.prs[0].body)}` });
  assert.equal(await w.status(), 'updated');
  assert.equal(w.gh.files('box', 'kit-sync')['evil.js'], undefined);
});

test('R2: a commit pushed on a PR that was then closed is named there, before a new PR replaces it', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  const foreign = w.gh.commit('box', 'kit-sync', { 'mine.js': 'x' });
  Object.assign(r.prs[0], { state: 'closed', headSha: foreign });
  w.kit = w.kitOf(2, { 'scripts/a.js': 'a2\n' });
  assert.equal(await w.status(), 'opened');
  assert.deepEqual([r.comments.at(-1)?.number, r.comments.at(-1)?.body.includes(foreign)], [1, true]);
});

test('R2: the default branch moves between the read and the write: the PR is built on the new commit', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  let moved = null;
  w.gh.hook = ({ path: p }) => {
    if (!moved && p.includes('/pulls?')) moved = w.gh.commit('box', 'main', { 'CLAUDE.md': '# mine\n' });
  };
  assert.equal(await w.status(), 'opened');
  assert.deepEqual(r.commits.get(r.refs.get('kit-sync')).parents, [moved]);
  assert.equal(w.gh.files('box', 'kit-sync')['CLAUDE.md'], `${IMPORT}\n\n# mine\n\n${SECTION}\n`);
});

// ---- R3

test('R3: a file the kit dropped is deleted; a file the lock doesn\'t list stays', async () => {
  const w = world({});
  w.kit = w.kitOf(1, { 'scripts/old.js': 'old\n' });
  const r = await w.aligned('box', { files: { 'scripts/own.js': 'own\n' } });
  assert.ok(w.gh.files('box')['scripts/old.js']);
  w.kit = w.kitOf(2);
  assert.equal(await w.status(), 'opened');
  const files = w.gh.files('box', 'kit-sync');
  assert.equal(files['scripts/old.js'], undefined);
  assert.equal(files['scripts/own.js'], 'own\n');
  assert.match(r.prs.at(-1).body, /`scripts\/old\.js`: deleted/);
  assert.ok(!lockOf(files).files.includes('scripts/old.js'));
});

test('R3: a dropped file that became a seed, or is already gone, is not deleted', async () => {
  const w = world();
  w.kit = w.kitOf(1, { 'docs/x.md': 'x\n', 'scripts/gone.js': 'g\n' });
  await w.aligned();
  w.gh.commit('box', 'main', { 'scripts/gone.js': null });
  w.kit = w.kitOf(2, {}, undefined, { 'docs/x.md': 'seed\n' });
  assert.equal(await w.status(), 'opened');
  assert.equal(w.gh.files('box', 'kit-sync')['docs/x.md'], 'x\n');
});

test('R3: an edited lock can\'t make the sync delete a repo\'s file or drop its deny rule', async () => {
  const edits = {
    lock: [(l) => l.files.push('src/app.js'), (l) => l.files.push('../x'), (l) => l.settings['permissions.deny'].push('Bash(rm -rf /data*)'), (l) => { l.settings['permissions.allow'] = ['x']; }, (l) => { l.kit = 'main'; }, (l) => { delete l.files; }],
    lockCommit: [(l) => { l.kit = SHA(9); }],
  };
  for (const [reason, list] of Object.entries(edits)) {
    for (const edit of list) {
      const w = world();
      await w.aligned('box', { files: { 'src/app.js': 'app\n' } });
      const lock = lockOf(w.gh.files('box'));
      edit(lock);
      w.gh.commit('box', 'main', { [LOCK]: JSON.stringify(lock) });
      assert.equal(await w.status(), `skipped: ${reason}`, String(edit));
      assert.deepEqual(w.gh.writes(), []);
    }
  }
  const w = world();
  await w.aligned();
  w.gh.commit('box', 'main', { [LOCK]: '{' });
  assert.equal(await w.status(), 'skipped: lock');
});

// ---- The issue templates (issue 274): the kit gains files in a folder where the repo has its own

const FORMS = '.github/ISSUE_TEMPLATE/';
const SIX = Object.fromEntries(['bug', 'decision', 'epic', 'task', 'technical-story', 'user-story'].map((t) => [`${FORMS}${t}.md`, `kit ${t}\n`]));

test('274 R4: a synced repo gets the six templates, and its config.yml and old forms stay as they are', async () => {
  const w = world();
  const own = { [`${FORMS}config.yml`]: 'own config\n', [`${FORMS}feature.yml`]: 'own feature\n', [`${FORMS}bug.yml`]: 'own bug\n' };
  const r = await w.aligned('box', { files: own });
  w.kit = w.kitOf(2, SIX);
  assert.equal(await w.status(), 'opened');
  const files = w.gh.files('box', 'kit-sync');
  const inFolder = (paths) => paths.filter((f) => f.startsWith(FORMS)).sort();
  assert.deepEqual(Object.fromEntries(inFolder(Object.keys(files)).map((f) => [f, files[f]])), { ...SIX, ...own });
  assert.deepEqual(inFolder(lockOf(files).files), Object.keys(SIX).sort(), 'the lock never claims the repo\'s own');
  const { body } = r.prs.at(-1);
  for (const f of Object.keys(SIX)) assert.ok(body.includes(`\`${f}\`: added`), f);
  for (const f of Object.keys(own)) assert.ok(!body.includes(f), f);
});

test('274: a repo\'s own file with the name of a kit template is replaced, and the PR says updated', async () => {
  const w = world();
  const r = await w.aligned('box', { files: { [`${FORMS}bug.md`]: 'own\n' } });
  w.kit = w.kitOf(2, SIX);
  assert.equal(await w.status(), 'opened');
  assert.equal(w.gh.files('box', 'kit-sync')[`${FORMS}bug.md`], 'kit bug\n');
  assert.ok(r.prs.at(-1).body.includes(`\`${FORMS}bug.md\`: updated`));
});

// ---- R4 (as amended: the import line, and the Project rules section where it is missing)

test('R4: a CLAUDE.md without the import gets it as line 1, and nothing else changes', async () => {
  const w = world();
  w.gh.addRepo('box', { files: { 'CLAUDE.md': '# Mine\n\n## Project rules\n\n- mine\n' } });
  await w.sync();
  assert.equal(w.gh.files('box', 'kit-sync')['CLAUDE.md'], `${IMPORT}\n\n# Mine\n\n## Project rules\n\n- mine\n`);
});

test('R4: the import at line 5 is enough, and a missing Project rules section is added at the end', async () => {
  const w = world();
  const five = `# Mine\n\na\n\n  ${IMPORT}  \n\n## Project rules\n`;
  w.gh.addRepo('has', { files: { 'CLAUDE.md': five } });
  w.gh.addRepo('lacks', { files: { 'CLAUDE.md': `${IMPORT}\n# Mine\r\n`.replace('\n#', '\r\n#') } });
  await w.sync();
  assert.equal(w.gh.files('has', 'kit-sync')['CLAUDE.md'], five);
  assert.equal(w.gh.files('lacks', 'kit-sync')['CLAUDE.md'], `${IMPORT}\r\n# Mine\r\n\r\n${SECTION.replace(/\n/g, '\r\n')}\r\n`);
  assert.ok(!w.gh.repos.get('has').prs[0].body.includes('To fill in'));
});

// ---- R5

test('R5: the issue\'s example: the kit\'s entry first, then the repo\'s; once dropped, the repo\'s stays', async () => {
  const w = world();
  const own = '{\n    "model": "x",\n    "permissions": {\n        "deny": ["Bash(rm -rf /data*)"]\n    }\n}\n';
  const r = w.gh.addRepo('box', { files: { [SETTINGS]: own } });
  await w.sync();
  const text = w.gh.files('box', 'kit-sync')[SETTINGS];
  assert.deepEqual(JSON.parse(text), { model: 'x', permissions: { deny: ['Bash(git push --force*)', 'Bash(rm -rf /data*)'] } });
  assert.match(text, /^ {4}"model"/m, 'the file keeps its indent');
  w.gh.merge('box', 1);
  w.kit = w.kitOf(2, {}, []);
  assert.equal(await w.status(), 'opened');
  assert.deepEqual(JSON.parse(w.gh.files('box', 'kit-sync')[SETTINGS]).permissions.deny, ['Bash(rm -rf /data*)']);
  assert.match(r.prs[1].body, /Settings entries removed[\s\S]*`permissions\.deny`: `"Bash\(git push --force\*\)"`/);
});

test('R5: an entry the repo had before the kit gave it stays when the kit drops it', async () => {
  const w = world();
  w.kit = w.kitOf(1, {}, ['Bash(a)', 'Bash(b)']);
  await w.aligned('box', { files: { [SETTINGS]: '{"permissions": {"deny": ["Bash(a)"]}}' } });
  assert.deepEqual(lockOf(w.gh.files('box')).settings, { 'permissions.deny': ['Bash(b)'] }, 'the lock holds only what the sync added');
  assert.equal(await w.status(), 'up to date');
  w.kit = w.kitOf(2, {}, []);
  assert.equal(await w.status(), 'opened');
  assert.deepEqual(JSON.parse(w.gh.files('box', 'kit-sync')[SETTINGS]).permissions.deny, ['Bash(a)']);
});

test('R5: a hook entry the repo already had goes with the kit\'s hook file, so none runs a missing file', () => {
  const hook = (f) => ({ hooks: { Stop: [{ hooks: [{ type: 'command', command: `node .claude/hooks/${f}` }] }] } });
  const brought = entriesBrought(JSON.stringify(hook('log.js')), hook('log.js'), {});
  assert.deepEqual(brought, { 'hooks.Stop': hook('log.js').hooks.Stop }, 'the lock lists it');
  const next = mergeSettings(JSON.stringify(hook('log.js')), hook('log2.js'), brought);
  assert.deepEqual(JSON.parse(next.text), hook('log2.js'));
});

test('R5: invalid settings skip the repo, and the run goes on', async () => {
  for (const bad of ['{ // no\n}', '[]', '{"permissions": []}', '{"permissions": {"deny": "x"}}', '{"hooks": {"Stop": {}}}']) {
    const w = world();
    w.gh.addRepo('box', { files: { [SETTINGS]: bad } });
    w.gh.addRepo('next');
    const res = await w.sync();
    assert.deepEqual(res.outcomes.map((o) => o.reason ?? o.status), ['settings', 'opened'], bad);
    assert.equal(report.lines(res.outcomes)[0], '- `box`: skipped: invalid .claude/settings.json');
  }
});

// ---- R6

test('R6: an aligned repo gets no PR, and an open sync PR there is closed with a comment', async () => {
  const w = world();
  const r = await w.aligned();
  assert.equal(await w.status(), 'up to date');
  assert.deepEqual(w.gh.writes(), []);
  w.gh.commit('box', 'main', { 'scripts/a.js': 'edited\n' });
  assert.equal(await w.status(), 'opened');
  w.gh.commit('box', 'main', { 'scripts/a.js': 'a\n' });
  assert.equal(await w.status(), 'up to date');
  assert.equal(r.prs[1].state, 'closed');
  assert.match(r.comments.at(-1).body, /`main` is up to date with the kit/);
  w.gh.commit('box', 'main', { 'scripts/a.js': 'edited\n' });
  assert.equal(await w.status(), 'opened', 'a PR the sync closed is not a refusal');
});

test('a hand edit to a synced file is put back (D3)', async () => {
  const w = world();
  await w.aligned();
  w.gh.commit('box', 'main', { '.claude/kit-rules.md': 'mine\n' });
  assert.equal(await w.status(), 'opened');
  assert.equal(w.gh.files('box', 'kit-sync')['.claude/kit-rules.md'], 'rules\n');
  w.gh.merge('box', 2);
  w.gh.commit('box', 'main', { '.claude/kit-rules.md': 'mine\n' });
  assert.equal(await w.status(), 'opened', 'the same edit again: a merged PR is not a refusal');
});

// ---- R7

test('R7: a PR closed by a person is declined until what it proposes changes', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  Object.assign(r.prs[0], { state: 'closed', headSha: r.refs.get('kit-sync'), body: r.prs[0].body.replace(/\n/g, '\r\n') });
  assert.equal(await w.status(), 'declined');
  assert.deepEqual(w.gh.writes(), []);
  w.kit = w.kitOf(2, { 'scripts/a.js': 'a2\n' });
  assert.equal(await w.status(), 'opened');
  assert.equal(r.prs.length, 2);
});

test('R7: a declined PR hides only itself; a later drift opens a new one, and a reopened one is open again', async () => {
  const w = world();
  const r = await w.aligned();
  w.gh.commit('box', 'main', { 'scripts/a.js': 'mine\n' });
  await w.sync();
  Object.assign(r.prs[1], { state: 'closed', headSha: r.refs.get('kit-sync') });
  assert.equal(await w.status(), 'declined');
  r.prs[1].state = 'open';
  assert.equal(await w.status(), 'up to date');
  r.prs[1].state = 'closed';
  w.gh.commit('box', 'main', { '.claude/kit-rules.md': 'mine\n' });
  assert.equal(await w.status(), 'opened');
});

// ---- R8

test('R8: a repo that left has its PR closed, keeps its files, and can come back', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  r.harness = 'manual';
  const main0 = r.refs.get('main');
  assert.equal(await w.status(), 'closed');
  assert.equal(r.prs[0].state, 'closed');
  assert.match(r.comments.at(-1).body, /no longer `agentic`/);
  assert.equal(r.refs.get('main'), main0);
  assert.equal(await w.status(), undefined, 'and then it is not reported');
  r.harness = 'agentic';
  assert.equal(await w.status(), 'opened', 'not declined');
});

test('R8: a list without properties is asked per repo, never read as "not agentic"', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  await w.sync();
  r.noProperties = true;
  assert.equal(await w.status(), 'up to date');
  assert.equal(r.prs[0].state, 'open');
  w.gh.hook = ({ path: p }) => (p.includes('properties/values') ? { status: 403 } : null);
  assert.equal(await w.status(), 'skipped: unreadable');
  assert.equal(r.prs[0].state, 'open');
});

// ---- R9

const SKIPS = {
  archived: (w) => w.gh.addRepo('box', { archived: true }),
  empty: (w) => w.gh.addRepo('box', { empty: true }),
  unreadable: (w) => { w.gh.addRepo('box'); w.gh.hook = ({ path: p }) => (p.includes('/box/git/trees') ? { status: 404 } : null); },
  foreignBranch: (w) => { w.gh.addRepo('box'); w.gh.commit('box', 'kit-sync', { x: 'x' }, { login: BOT }); },
  settings: (w) => w.gh.addRepo('box', { files: { [SETTINGS]: '{' } }),
  lock: (w) => w.gh.addRepo('box', { files: { [LOCK]: '{' } }),
  lockCommit: (w) => w.gh.addRepo('box', { files: { [LOCK]: JSON.stringify({ kit: SHA(9), files: [], settings: {} }) } }),
  symlink: (w) => w.gh.addRepo('box', { files: { 'CLAUDE.md': { mode: '120000', text: 'AGENTS.md' } } }),
  notText: (w) => w.gh.addRepo('box', { files: { 'CLAUDE.md': { bytes: Buffer.from([0xff, 0xfe, 0x00]) } } }),
  conflict: (w) => w.gh.addRepo('box', { files: { scripts: 'a file\n' } }),
  truncated: (w) => { w.gh.addRepo('box').truncated = true; },
  rateLimited: (w) => { w.gh.addRepo('box'); w.gh.hook = ({ path: p }) => (p.includes('/box/') ? { status: 429 } : null); },
  notReached: (w) => { w.gh.addRepo('box'); w.gh.hook = ({ path: p }) => { if (p.startsWith('search')) w.clock = DEADLINE_MS; }; },
  api: (w) => { w.gh.addRepo('box'); w.gh.hook = ({ method }) => (method === 'POST' ? { status: 500 } : null); },
  internal: (w) => { w.gh.addRepo('box'); w.kit.seeds = null; },
  mergeCommits: (w) => { w.app = { id: 1, seal: () => 'x' }; w.gh.addRepo('box').mergeCommits = false; },
};

test('R9: every reason skips the repo and the run goes on; only archived and empty leave it green', async () => {
  assert.deepEqual(Object.keys(SKIPS).sort(), Object.keys(report.REASONS).sort(), 'a new reason needs its case here');
  for (const [reason, set] of Object.entries(SKIPS)) {
    const w = world();
    set(w);
    w.gh.addRepo('next', { harness: 'agentic' });
    const res = await w.sync();
    assert.deepEqual(res.outcomes.map((o) => o.repo), ['box', 'next'], reason);
    assert.equal(res.outcomes[0].reason, reason);
    assert.equal(report.isRed(res.outcomes[0]), !['archived', 'empty'].includes(reason), reason);
    assert.match(report.lines(res.outcomes)[0], /^- `box`: skipped: ./);
    if (!['rateLimited', 'notReached', 'api', 'internal'].includes(reason)) assert.equal(res.outcomes[1].status, 'opened', reason);
  }
});

test('R9: the App\'s own leftover branch is reused, and a person\'s open PR from kit-sync is left alone', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  let fail = true;
  w.gh.hook = ({ method, path: p }) => (fail && method === 'POST' && p.endsWith('/pulls') ? { status: 502 } : null);
  assert.equal(await w.status(), 'skipped: api', 'died between the push and the PR');
  fail = false;
  assert.equal(await w.status(), 'opened');
  r.prs[0].login = 'someone';
  w.kit = w.kitOf(2, { 'scripts/a.js': 'a2\n' });
  assert.equal(await w.status(), 'skipped: foreignBranch');
  assert.deepEqual(w.gh.writes(), []);
});

// ---- R12, NFR1 and the run-level stops

test('R12: a throttled call waits what GitHub says and is tried again, at most 3 times', async () => {
  for (const [fails, calls, status] of [[3, 4, 'opened'], [4, 4, 'skipped: rateLimited']]) {
    const w = world();
    w.gh.addRepo('box');
    let n = 0;
    w.gh.hook = ({ path: p }) => (p.includes('/box/git/trees/main') && ++n <= fails ? { status: n % 2 ? 403 : 429, headers: { 'retry-after': '7' } } : null);
    assert.equal(await w.status(), status);
    assert.equal(w.gh.requests.filter((q) => q.path.includes('/box/git/trees/main')).length, calls);
    assert.deepEqual(w.slept.filter((ms) => ms === 7000), [7000, 7000, 7000]);
  }
});

test('R12: a 403 without Retry-After, and a wait that is too long, are not retried', async () => {
  for (const [headers, want] of [[{}, 'skipped: unreadable'], [{ 'retry-after': '3600' }, 'skipped: rateLimited']]) {
    const w = world();
    w.gh.addRepo('box');
    w.gh.hook = ({ path: p }) => (p.includes('/box/git/trees') ? { status: 403, headers } : null);
    assert.equal(await w.status(), want);
    assert.equal(w.gh.callsTo('box').length, 1);
  }
});

test('a rate limit on repo 2 of 4 skips 3 and 4 with no call; the deadline starts no new repo; neither saves the hash', async () => {
  const stops = {
    rateLimited: (w) => ({ path: p }) => (p.includes('/r2/') ? { status: 429 } : null),
    notReached: (w) => ({ path: p }) => { if (p.includes('/r1/pulls')) w.clock = DEADLINE_MS; },
  };
  for (const [reason, hook] of Object.entries(stops)) {
    const w = world();
    for (const n of ['r1', 'r2', 'r3', 'r4']) w.gh.addRepo(n);
    w.gh.hook = hook(w);
    const res = await w.sync();
    assert.deepEqual(res.outcomes.map((o) => o.reason ?? o.status), ['opened', reason, reason, reason]);
    assert.deepEqual([...w.gh.callsTo('r3'), ...w.gh.callsTo('r4')], []);
    assert.equal(report.processed(res), null);
  }
  const w = world();
  w.gh.addRepo('r1', { files: { [SETTINGS]: '{' } });
  assert.equal(report.processed(await w.sync()), w.kit.hash, 'control: any other skip still counts as reached');
});

test('NFR1: 20 aligned repos cost at most 6 calls each and 9 shared, however long their PR history', async () => {
  const w = world();
  for (let i = 0; i < 20; i++) await w.aligned(`r${i}`);
  const old = w.gh.repos.get('r0').prs;
  for (let i = 0; i < 120; i++) old.unshift({ ...old.at(-1), number: 1000 + i });
  w.gh.repos.get('r1').noProperties = true;
  const res = await w.sync();
  assert.ok(res.outcomes.every((o) => o.status === 'up to date'));
  const per = [...Array(20).keys()].map((i) => w.gh.callsTo(`r${i}`).length);
  assert.deepEqual([Math.max(...per), per[0], per[1]], [6, 5, 6]);
  // One of the 10 is the token, which the workflow's action mints. The report's own calls count too.
  const api = createApi({ token: 't', fetch: w.gh.fetch });
  await report.canSkip(api, 'push', 'x');
  await report.writeReport(api, res, { runUrl: 'u', now: 'n' });
  const shared = w.gh.requests.length - per.reduce((a, b) => a + b);
  assert.ok(shared <= 9, `${shared} shared calls`);
});

test('NFR1: an open PR that waits costs one more call than an aligned repo, 6', async () => {
  const w = world();
  await w.aligned();
  w.gh.commit('box', 'main', { 'scripts/a.js': 'mine\n' });
  await w.sync();
  await w.sync();
  assert.equal(w.gh.callsTo('box').length, 6);
});

// ---- R10 and R11: the command, end to end, with its real output captured

async function cli(w, { argv = [], env = {} } = {}) {
  const out = [];
  const real = { out: process.stdout.write, err: process.stderr.write };
  const grab = (chunk) => { out.push(String(chunk)); return true; };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kit-sync-')), 'r.json');
  w.gh.requests.length = 0;
  process.stdout.write = grab;
  process.stderr.write = grab;
  let status;
  try {
    status = await main([...argv, '--out', file], { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GH_TOKEN: 't', REVIEW_LEVEL_APP_KEY: 'the-key', REVIEW_LEVEL_APP_ID: '5894017', ...env }, {
      fetch: w.gh.fetch, sleep: async () => {}, now: () => w.clock, loadKit: () => w.kit, gitHistory: () => () => null,
      log: (l) => process.stdout.write(`${l}\n`), seal: () => 'sealed',
    });
  } finally {
    process.stdout.write = real.out;
    process.stderr.write = real.err;
  }
  const result = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const summary = result ? report.issueBody(JSON.parse(result), { runUrl: 'u', now: 'n' }) : '';
  return { status, log: out.join(''), result, summary };
}

const TROUBLE = {
  works: () => {},
  'the tree is refused': (w) => { w.gh.hook = ({ path: p }) => (p.includes('/git/trees') ? { status: 404 } : null); },
  'a write is refused': (w) => { w.gh.hook = ({ method }) => (method === 'POST' ? { status: 422 } : null); },
  'the network throws': (w) => { const f = w.gh.fetch; w.gh.fetch = (u, o) => { if (u.includes('/git/')) throw new Error(`no route to ${u}`); return f(u, o); }; },
  'the code throws': (w) => { w.kit.seeds = null; },
};

test('R10: a private repo\'s name is in no output, whatever goes wrong; a public one\'s is (control)', async () => {
  for (const [what, set] of Object.entries(TROUBLE)) {
    for (const visibility of ['private', 'internal', undefined, 'public']) {
      const w = world();
      w.gh.addRepo('secret-app').visibility = visibility;
      set(w);
      const r = await cli(w);
      const all = [r.log, r.result, r.summary].join('\n');
      assert.equal(all.includes('secret-app'), visibility === 'public', `${what}, ${visibility}`);
      if (visibility !== 'public') assert.match(r.summary, /- private(, no check)?: .*1 (opened|skipped \()/, what);
      assert.equal(r.status, what === 'works' && visibility ? 0 : 1, `${what}, ${visibility}: unknown needs a look`);
    }
  }
});

test('R10: a repo known only from its open PR, and unreadable, counts as private', async () => {
  const w = world();
  w.gh.addRepo('secret-app');
  await w.sync();
  w.gh.repos.get('secret-app').listed = false;
  const r = await cli(w);
  assert.ok(!(r.log + r.result + r.summary).includes('secret-app'));
  assert.match(r.summary, /private: 1 skipped \(the App can't read it\)/);
  assert.match(r.summary, /--show-private/);
});

test('R10: --show-private is refused in Actions, and names the repo outside', async () => {
  const w = world();
  w.gh.addRepo('secret-app', { visibility: 'private' });
  const refused = await cli(w, { argv: ['--dry-run', '--show-private'] });
  assert.deepEqual([refused.status, refused.log.includes('secret-app'), w.gh.requests.length], [1, false, 0]);
  const local = await cli(w, { argv: ['--show-private'], env: { GITHUB_ACTIONS: undefined } });
  assert.match(local.log, /`secret-app`: would open/);
  assert.deepEqual(w.gh.writes(), [], 'outside Actions it is always a dry run');
});

test('R11: a dry run writes nothing and says so; a push and the nightly run are never dry', async () => {
  const w = world();
  w.gh.addRepo('box');
  const r = await cli(w, { env: { GITHUB_EVENT_NAME: 'workflow_dispatch', DRY_RUN: 'true' } });
  assert.deepEqual(w.gh.writes(), []);
  assert.match(r.summary, /Dry run: nothing was written[\s\S]*`box`: would open/);
  assert.match(r.summary, /`harness` 200, environments 200/);
  const on = (GITHUB_EVENT_NAME, DRY_RUN) => isDryRun([], { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME, DRY_RUN });
  assert.deepEqual([on('push', ''), on('schedule', ''), on('workflow_dispatch', 'false')], [false, false, false]);
  assert.deepEqual([on('workflow_dispatch', 'true'), on('workflow_dispatch', '')], [true, true]);
});

test('a dry run would throw on a write', async () => {
  const api = createApi({ token: 't', readOnly: true, fetch: async () => assert.fail('reached the network') });
  await assert.rejects(api('POST', 'x', {}), /tried to write/);
});
