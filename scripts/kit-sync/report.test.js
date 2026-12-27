// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const report = require('./report');
const { loadKit, gitHistory, blobSha } = require('./kit');
const { fakeGitHub } = require('./fake-github');
const { createApi } = require('../lib/api');

const ROOT = path.join(__dirname, '..', '..');
const HASH = 'a'.repeat(64);
const CTX = { runUrl: 'https://run', now: '2026-12-23T03:17:00Z' };
const result = (over = {}) => ({ dry: false, kit: 'b'.repeat(40), hash: HASH, calls: 12, outcomes: [], ...over });
const api = (gh) => createApi({ token: 't', fetch: gh.fetch, sleep: async () => {} });

test('R10: one line per public repo, one line of counts for the rest', () => {
  const o = (repo, visibility, status, more = {}) => ({ repo, visibility, status, ...more });
  assert.deepEqual(report.lines([
    o('b', 'public', 'opened', { url: 'https://pr' }), o('a', 'public', 'declined'),
    o('x', 'private', 'up to date'), o('y', 'internal', 'up to date'), o('z', 'unknown', 'opened'),
  ]), ['- `a`: declined', '- `b`: opened ([PR](https://pr))', '- private: 1 opened, 2 up to date']);
});

test('R10: the report is one issue, made once and then rewritten; an outsider\'s copy of the marker is not it', async () => {
  const gh = fakeGitHub();
  gh.issues.push({ number: 1, user: { login: 'outsider' }, body: `${report.MARKER}\nmine` });
  await report.writeReport(api(gh), result(), CTX);
  await report.writeReport(api(gh), result({ calls: 99 }), CTX);
  assert.equal(gh.issues.length, 2);
  assert.equal(gh.issues[0].body, `${report.MARKER}\nmine`);
  assert.equal(gh.issues[1].title, 'Kit sync report');
  assert.match(gh.issues[1].body, /\*\*All good\*\* · 2026-12-23T03:17:00Z · \[run\]\(https:\/\/run\)[\s\S]*99 API calls/);
});

test('R10: the report is open only while something needs a look, and closed again by the next clean run', async () => {
  const gh = fakeGitHub();
  const skipped = (reason) => result({ outcomes: [{ repo: 'r', visibility: 'private', status: 'skipped', reason }] });
  const after = async (r) => {
    const n = await report.writeReport(api(gh), r, CTX);
    return gh.issues[n - 1].state;
  };
  assert.equal(await after(result()), 'closed', 'a first report with nothing to do');
  assert.equal(await after(skipped('settings')), 'open');
  assert.equal(await after(skipped('archived')), 'closed', 'a reason that needs nobody');
  assert.equal(await after(null), 'open', 'a run that died');
  const waiting = { repo: 'r', visibility: 'public', status: 'up to date', waiting: true, url: 'u' };
  assert.equal(await after(result({ outcomes: [waiting] })), 'closed', 'a PR to merge shows in its own repo');
  assert.equal(gh.issues.length, 1);
  assert.equal(await report.canSkip(api(gh), 'push', HASH), true, 'a closed report still holds the hash');
});

test('a run that died says so, and saves no hash', () => {
  const body = report.issueBody(null, CTX);
  assert.match(body, /Failed before it finished/);
  assert.equal(report.readHash(body), null);
});

test('R11: a push exits early only when the last finished run carried this very kit', async () => {
  const gh = fakeGitHub();
  assert.equal(await report.canSkip(api(gh), 'push', HASH), false, 'no report yet: a full run');
  await report.writeReport(api(gh), result(), CTX);
  assert.equal(await report.canSkip(api(gh), 'push', HASH), true);
  assert.equal(await report.canSkip(api(gh), 'push', 'c'.repeat(64)), false, 'also when the run that had it was cancelled');
  for (const event of ['schedule', 'workflow_dispatch']) assert.equal(await report.canSkip(api(gh), event, HASH), false, event);
  await report.writeReport(api(gh), result({ outcomes: [{ visibility: 'public', repo: 'r', status: 'skipped', reason: 'notReached' }] }), CTX);
  assert.equal(await report.canSkip(api(gh), 'push', HASH), false, 'a run cut short is not finished');
});

test('R11: the workflow\'s triggers, group, environment and guard rails', () => {
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'kit-sync.yml'), 'utf8');
  const code = wf.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
  const on = code.split(/^on:\s*$/m)[1].split(/^\S/m)[0];
  assert.deepEqual([...on.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]), ['push', 'schedule', 'workflow_dispatch']);
  assert.match(on, /push:\n {4}branches: \[main\]\n/);
  assert.match(on, /cron: "17 3 \* \* \*"/);
  assert.match(on, /dry-run:\n[\s\S]*type: boolean\n\s+default: true/);
  assert.match(code, /concurrency:\n {2}group: kit-sync\n {2}cancel-in-progress: false/);
  assert.match(code, /^ {4}environment: kit-sync$/m);
  assert.match(code, /^permissions: \{\}$/m);
  assert.match(code, /permissions:\n {6}contents: read\n {6}issues: write\n {4}env:/);
  assert.match(code, /persist-credentials: false/);
  assert.match(code, /fetch-depth: 0/);
  assert.match(code, /if: always\(\) && steps\.check\.outputs\.skip != 'true'/);
  assert.ok(!code.includes('show-private'));
  assert.deepEqual(code.match(/secrets\.\w+/g), ['secrets.AGENT_APP_KEY', 'secrets.REVIEW_LEVEL_APP_KEY'], 'one step reads each key');
  assert.deepEqual([...code.matchAll(/permission-([\w-]+): (\w+)/g)].map((m) => `${m[1]}:${m[2]}`), [
    'contents:write', 'pull-requests:write', 'workflows:write', 'administration:write', 'environments:write', 'actions:read', 'repository-custom-properties:read',
  ]);
  for (const m of code.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, 'pinned by sha: this job holds the App key');
});

test('the real kit loads, and its history agrees with it', () => {
  const kit = loadKit();
  assert.ok(kit.files.has('.claude/kit-rules.md') && !kit.files.has('kit-manifest.json'));
  assert.ok(![...kit.files.keys()].some((f) => f.startsWith('.claude/hooks/')), 'the command log is held');
  assert.match(kit.section, /^## Project rules\n/);
  const file = 'scripts/review-level/lib.js';
  assert.equal(blobSha(kit.files.get(file).text), execFileSync('git', ['hash-object', file], { cwd: ROOT, encoding: 'utf8' }).trim());
  const then = gitHistory()(kit.sha);
  assert.ok(then.files.has('.claude/kit-rules.md') && then.settings['permissions.deny'].length > 10);
  assert.equal(gitHistory()('0'.repeat(40)), null);
});

test('neither script starts with a warning, such as a circular require', () => {
  const { spawnSync } = require('node:child_process');
  for (const file of ['report.js', 'sync.js']) {
    const env = { PATH: process.env.PATH, GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', DRY_RUN: 'true' };
    const r = spawnSync('node', [`${__dirname}/${file}`, 'no-such-results.json'], { env, encoding: 'utf8' });
    assert.doesNotMatch(r.stderr, /Warning/, file);
  }
});
