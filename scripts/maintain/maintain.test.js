// The maintenance job end to end, on an in-memory GitHub. Each test names the requirement it proves
// (https://github.com/ferrarolabs/agent-kit/issues/249).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApi } = require('../lib/api');
const { fakeIssues } = require('./fake-issues');
const { run, canWrite, configError, MAX_WRITES } = require('./maintain');
const { summary, MARKER, TITLE } = require('./summary');
const { planChanges, movesFor, dayOf, STAGES, USED, WRITABLE } = require('./plan');
const realConfig = require('./config.json');

const CONFIG = { containers: true, since: '2026-12-20T00:00:00Z', guard: 'projects.yml' };
const BEFORE = '2026-12-10T10:00:00Z'; // before `since`
const AFTER = '2026-12-26T10:00:00Z';
const done = (closed = AFTER, more = {}) => ({ state: 'closed', reason: 'completed', closed, ...more });
const dropped = (closed = AFTER, more = {}) => ({ state: 'closed', reason: 'not_planned', closed, ...more });

function world(options) {
  const gh = fakeIssues(options);
  gh.addRepo('agent-kit');
  gh.go = async (opts = {}) => {
    const make = (readOnly) => createApi({ token: 't', fetch: gh.fetch, sleep: async () => {}, now: () => gh.time, readOnly });
    const write = opts.write ?? true;
    const r = await run({ api: make(!write), ownApi: make(true), config: { ...CONFIG, ...opts.config }, now: () => gh.time, write, runUrl: 'https://run' });
    // A crash writes nothing, so a test that expects no write would pass on it.
    assert.doesNotMatch(r.stopped || '', /in the job itself/);
    return r;
  };
  return gh;
}
const stageWrites = (gh) => gh.writes().filter((r) => /issue-field-values$/.test(r.path)).flatMap((r) => r.body.issue_field_values).filter((v) => v.field_id === 11).map((v) => v.value);

// ---- Order

test('R1, R2: open first by priority, then completed, then not planned; empty priority last; ties by number', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Feature', kids: [2, 3, 4, 5, 6, 7, 8, 9, 10] });
  gh.add('agent-kit', 2, dropped(AFTER, { priority: 99 }));
  gh.add('agent-kit', 3, done(AFTER, { priority: 10 }));
  gh.add('agent-kit', 4, { priority: null });
  gh.add('agent-kit', 5, { priority: 50 });
  gh.add('agent-kit', 6, { priority: 80 });
  gh.add('agent-kit', 7, done(AFTER, { reason: null, priority: 90 }));
  gh.add('agent-kit', 8, { priority: 50 });
  gh.add('agent-kit', 9, { state: 'closed', reason: 'duplicate', closed: AFTER, priority: 100 });
  gh.add('agent-kit', 10, { priority: 50 });
  await gh.go();
  assert.deepEqual(gh.order('agent-kit#1'), [6, 5, 8, 10, 4, 7, 3, 9, 2]);
});

test('R1: a sub-issue outside the org is sorted, and nothing is written on it', async () => {
  const gh = world();
  gh.add('other/thing', 7, done());
  gh.add('agent-kit', 1, { type: 'Feature', kids: ['other/thing#7', 2] });
  gh.add('agent-kit', 2);
  await gh.go();
  assert.deepEqual(gh.order('agent-kit#1'), [2, 'other/thing#7']);
  assert.equal(gh.get('other/thing#7').stage, null);
  assert.equal(gh.writes().length, 1);
});

test('moves: always reach the wanted order, and leave alone what is already in it', () => {
  const play = (list, moves) => {
    const l = [...list];
    for (const m of moves) {
      l.splice(l.indexOf(m.child), 1);
      l.splice(l.indexOf(m.after ?? m.before) + (m.after ? 1 : 0), 0, m.child);
    }
    return l;
  };
  let x = 7;
  const random = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
  for (let round = 0; round < 500; round++) {
    const wanted = Array.from({ length: 1 + Math.floor(random() * 12) }, (_, i) => `k${i}`);
    const current = wanted.map((k) => [random(), k]).sort().map(([, k]) => k);
    assert.deepEqual(play(current, movesFor(current, wanted)), wanted);
  }
  assert.equal(movesFor(['a', 'b', 'c', 'd'], ['b', 'c', 'd', 'a']).length, 1);
  assert.equal(movesFor(['a', 'b'], ['a', 'b']).length, 0);
});

// ---- Stage of work

test('R3: every closed issue gets Done, whatever the reason, the type and the Stage; pull requests don\'t', async () => {
  const gh = world();
  gh.add('agent-kit', 1, done(BEFORE, { stage: 'In validation' }));
  gh.add('agent-kit', 2, dropped(BEFORE));
  gh.add('agent-kit', 3, done(BEFORE, { type: null, stage: 'Ready' }));
  gh.add('agent-kit', 4, done(BEFORE, { type: 'Epic', stage: 'Working' }));
  gh.add('agent-kit', 5, done(BEFORE, { pr: true, stage: 'Working' }));
  await gh.go();
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => gh.get(`agent-kit#${n}`).stage), ['Done', 'Done', 'Done', 'Done', 'Working']);
});

test('R3: an issue reopened while the job runs doesn\'t get Done', async () => {
  const gh = world();
  const i = gh.add('agent-kit', 1, done(BEFORE, { stage: 'Working' }));
  gh.hook = (r) => { if (r.path.endsWith('/issues/1')) i.state = 'open'; };
  const r = await gh.go();
  assert.equal(i.stage, 'Working');
  assert.equal(r.skipped.length, 1);
});

test('R4: the Stage of open work never changes, and Ready is never written', async () => {
  const gh = world();
  let n = 10;
  for (const type of ['Task', 'Bug', 'Decision', 'Feature', null]) for (const stage of [null, ...STAGES]) gh.add('agent-kit', ++n, { type, stage });
  const before = gh.issues.map((i) => i.stage);
  gh.add('agent-kit', 1, { type: 'Epic', stage: 'Ready', kids: [2] });
  gh.add('agent-kit', 2, { stage: 'Ready' });
  await gh.go();
  assert.deepEqual(gh.issues.slice(0, before.length).map((i) => i.stage), before);
  assert.deepEqual(stageWrites(gh), ['Working']); // the Epic only
  assert.ok(!WRITABLE.includes('Ready'));
});

test('the Stage names the job uses are the board spec\'s', () => {
  for (const name of [...WRITABLE, ...USED.started, 'Ready']) assert.ok(STAGES.includes(name), name);
});

// ---- Running

function messy(gh) {
  gh.add('agent-kit', 1, { type: 'Epic', kids: [2, 3, 4] });
  gh.add('agent-kit', 2, { type: 'User story', kids: [5, 6], priority: 10 });
  gh.add('agent-kit', 3, { type: 'Technical story', kids: [7], priority: 90 });
  gh.add('agent-kit', 4, { priority: 95 });
  gh.add('agent-kit', 5, done(AFTER, { stage: 'Working' }));
  gh.add('agent-kit', 6, { stage: 'Asking', target: '2026-12-01' });
  gh.add('agent-kit', 7, done());
  gh.add('agent-kit', 8, { type: 'Epic', ...done(AFTER), kids: [9] });
  gh.add('agent-kit', 9, { created: '2026-12-27T10:00:00Z' });
}

test('R5: a second run right after the first makes no write', async () => {
  const gh = world();
  messy(gh);
  await gh.go();
  assert.ok(gh.writes().length > 10);
  gh.requests.length = 0;
  gh.time += 600000;
  const r = await gh.go();
  assert.deepEqual(gh.writes(), []);
  assert.equal(r.changes.length, 0);
});

test('R6: only a run on main told to write can write; any other shows the same changes', async () => {
  const on = { GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main', MAINTAIN_WRITE: 'true' };
  assert.equal(canWrite(on), true);
  for (const off of [{ GITHUB_ACTIONS: undefined }, { GITHUB_REF: 'refs/heads/x' }, { MAINTAIN_WRITE: 'false' }, { MAINTAIN_WRITE: undefined }]) assert.equal(canWrite({ ...on, ...off }), false);
  const [dry, wet] = [world(), world()];
  messy(dry);
  messy(wet);
  const shown = await dry.go({ write: false });
  assert.deepEqual(dry.writes(), []);
  assert.deepEqual(shown.changes, (await wet.go()).changes);
});

const workflow = fs.readFileSync(path.join(__dirname, '../../.github/workflows/maintain.yml'), 'utf8');

test('R6, R9: the workflow: every 10 minutes, dry by hand, its own group, nothing from the event in a script', () => {
  assert.match(workflow, /cron: "7-59\/10 \* \* \* \*"/);
  assert.match(workflow, /types: \[closed, reopened\]/);
  assert.match(workflow, /write:\n(?:.*\n)*?\s+default: false/);
  assert.match(workflow, /MAINTAIN_WRITE: \$\{\{ github\.event_name != 'workflow_dispatch' \|\| inputs\.write \}\}/);
  assert.match(workflow, /group: \$\{\{ github\.ref == 'refs\/heads\/main' && 'maintain' \|\| 'maintain-branch' \}\}/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /environment: \$\{\{ github\.ref == 'refs\/heads\/main' && 'projects' \|\| 'projects-branch' \}\}/);
  assert.doesNotMatch(workflow, /cancel-in-progress: true|group: projects\b/);
  const scripts = [...workflow.matchAll(/run: (.*)/g)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  for (const s of scripts) assert.doesNotMatch(s, /\$\{\{|^[|>]/);
  assert.ok(fs.existsSync(path.join(__dirname, '../../.github/workflows', realConfig.guard)));
});

test('R7: the summary names every change, and nothing of a private repo', async () => {
  const gh = world();
  gh.addRepo('secret-app', { visibility: 'private' });
  gh.addRepo('odd-app', { visibility: undefined });
  messy(gh);
  for (const repo of ['secret-app', 'odd-app']) {
    gh.add(repo, 71, done(AFTER, { stage: 'Working' }));
    gh.add(repo, 72, { type: 'Epic', kids: [71], total: 2 });
  }
  gh.hook = (r) => (r.path.includes('/secret-app/issues/71/') ? 500 : null);
  const r = await gh.go();
  const text = summary(r);
  const mine = r.changes.filter((c) => c.key.startsWith('agent-kit'));
  assert.equal((text.match(/^- \[agent-kit#\d+\]/gm) || []).length, mine.length);
  assert.match(text, /\[agent-kit#5\]\(https:\/\/github\.com\/ferrarolabs\/agent-kit\/issues\/5\): Stage `Working` → `Done`/);
  assert.match(text, /in private repos/);
  assert.match(text, /an issue in a private repo: writing Stage failed \(500\)/);
  assert.doesNotMatch(text, /secret-app|odd-app|#7[12]\b|Title of/);
  assert.ok(text.indexOf('#### Errors') < text.indexOf('Stage (') || text.indexOf('#### Errors') < text.indexOf('#### Stage'));
});

test('R8: one failing issue doesn\'t stop the others; what is above it waits', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', kids: [2] });
  gh.add('agent-kit', 2, done(AFTER, { stage: 'Working' }));
  gh.add('agent-kit', 3, done(AFTER, { stage: 'Working' }));
  gh.hook = (r) => (r.path.includes('/issues/2/issue-field-values') ? 500 : null);
  const r = await gh.go();
  assert.equal(r.red, true);
  assert.equal(gh.get('agent-kit#3').stage, 'Done');
  assert.equal(gh.get('agent-kit#1').state, 'open');
  const report = gh.issues.find((i) => i.title === TITLE);
  assert.ok(report.body.startsWith(MARKER));
  assert.match(report.body, /- #2: writing Stage failed \(500\)/);
});

test('R8: a new error is red, the same one is green and still listed, another is red, none closes the issue', async () => {
  const gh = world();
  gh.add('agent-kit', 2, done(AFTER, { stage: 'Working' }));
  let broken = [2];
  gh.hook = (r) => (broken.some((n) => r.path.includes(`/issues/${n}/issue-field-values`)) ? 500 : null);
  const report = () => gh.issues.filter((i) => i.title === TITLE);
  assert.equal((await gh.go()).red, true);
  gh.requests.length = 0;
  assert.equal((await gh.go()).red, false);
  assert.equal(gh.writes().filter((w) => !/issues\/2\//.test(w.path)).length, 0);
  assert.equal(report().length, 1);
  assert.match(report()[0].body, /#2:/);
  gh.add('agent-kit', 5, done(AFTER, { stage: 'Working' }));
  broken = [2, 5];
  assert.equal((await gh.go()).red, true);
  assert.match(report()[0].body, /#2:[^]*#5:/);
  broken = [];
  assert.equal((await gh.go()).red, false);
  assert.equal(report()[0].state, 'closed');
  await gh.go();
  assert.equal(report().length, 1);
  assert.equal(report()[0].stage, 'Done');
});

test('R8: the report is in the repo it is about; an unreadable private repo is told without its name', async () => {
  const gh = world();
  gh.addRepo('secret-app', { visibility: 'private' });
  gh.addRepo('lost-app', { visibility: 'private' });
  gh.add('agent-kit', 1);
  gh.add('secret-app', 2, done(AFTER, { stage: 'Working' }));
  gh.hook = (r) => (/secret-app\/issues\/2\/issue-field/.test(r.path) ? 500 : /lost-app\/issues\?/.test(r.path) ? 403 : null);
  const r = await gh.go();
  assert.equal(r.red, true);
  const reports = gh.issues.filter((i) => i.title === TITLE);
  assert.deepEqual(reports.map((i) => i.repo).sort(), ['agent-kit', 'secret-app']);
  assert.match(reports.find((i) => i.repo === 'secret-app').body, /#2: writing Stage failed/);
  const home = reports.find((i) => i.repo === 'agent-kit').body;
  assert.match(home, /a private repo: its issues can't be read \(403\)/);
  assert.doesNotMatch(home + summary(r), /secret-app|lost-app/);
});

test('R8: a report that can\'t be written is red at every run; a stranger\'s issue with the marker isn\'t the report', async () => {
  const gh = world();
  gh.add('agent-kit', 2, done(AFTER, { stage: 'Working' }));
  gh.hook = (r) => (r.path.includes('/issues/2/issue-field-values') || (r.method === 'POST' && r.path.endsWith('/issues')) ? 403 : null);
  assert.equal((await gh.go()).red, true);
  assert.equal((await gh.go()).red, true);
  const other = world();
  other.add('agent-kit', 3, { type: null, assoc: 'NONE', body: `${MARKER}\n- #2: writing Stage failed (403)` });
  await other.go();
  assert.equal(other.get('agent-kit#3').state, 'open');
});

test('R8: a report that can\'t be closed is red', async () => {
  const gh = world();
  gh.add('agent-kit', 3, { type: null, body: `${MARKER}\n- #2: writing Stage failed (403)` });
  gh.hook = (r) => (r.method === 'PATCH' && r.path.endsWith('/issues/3') ? 403 : null);
  assert.equal((await gh.go()).red, true);
});

test('R8: a repo that refuses writes is tried once a run, and told in agent-kit; red the first time only', async () => {
  for (const [visibility, name] of [['public', 'app'], ['private', 'a private repo']]) {
    const gh = world();
    gh.addRepo('app', { visibility });
    for (let n = 1; n <= 20; n++) gh.add('app', n, done(BEFORE, { stage: 'Working' }));
    gh.add('agent-kit', 1, done(BEFORE, { stage: 'Working' }));
    gh.hook = (r) => (r.method !== 'GET' && r.path.includes('/app/') ? 403 : null);
    const first = await gh.go();
    assert.equal(first.red, true);
    assert.equal(gh.writes().filter((w) => w.path.includes('/app/')).length, 1);
    assert.equal(gh.get('agent-kit#1').stage, 'Done');
    const report = gh.issues.find((i) => i.title === TITLE);
    assert.equal(report.repo, 'agent-kit');
    assert.match(report.body, new RegExp(`This repo: ${name}: its issues can't be changed \\(403\\)`));
    assert.equal((await gh.go()).red, false);
    gh.hook = null;
    await gh.go();
    assert.equal(report.state, 'closed');
  }
});

test('R8: what a refusing repo keeps from changing isn\'t taken as changed by the Epic above', async () => {
  const gh = world();
  gh.addRepo('app');
  gh.add('app', 1, done(BEFORE, { stage: 'Working' })); // refused first
  gh.add('app', 2, { type: 'User story', priority: 9, stage: 'Working', kids: [3] });
  gh.add('app', 3, done(BEFORE, { stage: 'Done' }));
  gh.add('agent-kit', 5, { type: 'Epic', stage: 'Working', start: '2026-12-02', kids: ['app#2', 6] });
  gh.add('agent-kit', 6, { priority: 1 });
  gh.hook = (r) => (r.method !== 'GET' && r.path.includes('/app/') ? 403 : null);
  await gh.go();
  assert.deepEqual(gh.get('agent-kit#5').kids, ['app#2', 'agent-kit#6']);
});

test('R8: a repo with nothing to write but a refused report is told in agent-kit too', async () => {
  const gh = world();
  gh.addRepo('app');
  gh.add('app', 1, { type: 'Epic', kids: [2], total: 2, stage: 'Inbox' });
  gh.add('app', 2);
  gh.hook = (r) => (r.method !== 'GET' && r.path.includes('/app/') ? 403 : null);
  assert.equal((await gh.go()).red, true);
  assert.match(gh.issues.find((i) => i.title === TITLE).body, /app: its issues can't be changed/);
  assert.equal((await gh.go()).red, false);
});

test('changes that fail count too, so a broken GitHub can\'t keep a run going', async () => {
  const gh = world();
  for (let n = 1; n <= MAX_WRITES + 50; n++) gh.add('agent-kit', n, done(BEFORE, { stage: 'Inbox' }));
  gh.hook = (r) => (r.path.endsWith('/issue-field-values') ? 500 : null);
  await gh.go();
  assert.equal(gh.writes().filter((w) => w.path.endsWith('/issue-field-values')).length, MAX_WRITES);
});

test('a malformed answer stops the run without its text', async () => {
  const api = createApi({ token: 't', fetch: async () => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => '[{"name":secret-app' }) });
  await assert.rejects(api('GET', 'x'), (e) => e.name === 'ApiError' && !/secret/.test(e.message));
});

test('R8: a rate limit stops the run, red', async () => {
  const gh = world();
  messy(gh);
  gh.hook = (r) => (r.method === 'POST' ? 429 : null);
  const r = await gh.go();
  assert.equal(r.red, true);
  assert.match(r.stopped, /rate limit/);
  assert.equal(gh.writes().filter((w) => w.method === 'POST').length, 1);
});

test('R9: no write while a board sync is running or waiting; one on a branch that waits for approval doesn\'t count', async () => {
  const runs = [
    [{ status: 'in_progress', head_branch: 'main' }, true], [{ status: 'queued', head_branch: 'main' }, true],
    [{ status: 'pending', head_branch: 'main' }, true], [{ status: 'waiting', head_branch: 'main' }, true],
    [{ status: 'in_progress', head_branch: 'x' }, true], [{ status: 'waiting', head_branch: 'x' }, false],
    [{ status: 'pending', head_branch: 'x' }, false], [{ status: 'completed', head_branch: 'main' }, false],
  ];
  for (const [sync, stops] of runs) {
    const gh = world();
    messy(gh);
    gh.runs = [sync];
    const r = await gh.go();
    assert.equal(gh.writes().length === 0, stops, JSON.stringify(sync));
    assert.equal(Boolean(r.stopped), stops);
    assert.equal(r.red, false);
  }
});

test('R9: a sync that starts during the run stops the rest, and no call ever cancels a run', async () => {
  const gh = world();
  messy(gh);
  gh.hook = (r) => { if (r.method !== 'GET') gh.runs = [{ status: 'queued', head_branch: 'main' }]; };
  const r = await gh.go();
  assert.equal(gh.writes().length, 1);
  assert.match(r.stopped, /board sync/);
  assert.ok(gh.requests.every((q) => !/cancel/.test(q.path)));
});

test('R7, R9, R10: a sync that starts right after a close: the close is listed, and has its comment', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', stage: 'Working', kids: [2] });
  gh.add('agent-kit', 2, done(BEFORE, { stage: 'Done' }));
  gh.hook = (r) => { if (r.method === 'PATCH') gh.runs = [{ status: 'queued', head_branch: 'main' }]; };
  const r = await gh.go();
  assert.match(r.stopped, /board sync/);
  assert.deepEqual(r.changes.map((c) => c.kind), ['close']);
  assert.equal(gh.get('agent-kit#1').comments.length, 1);
});

test('a run makes at most so many changes, and the next goes on', async () => {
  const gh = world();
  for (let n = 1; n <= MAX_WRITES + 5; n++) gh.add('agent-kit', n, done(BEFORE, { stage: 'Inbox' }));
  const r = await gh.go();
  assert.equal(r.changes.length, MAX_WRITES);
  assert.equal(r.red, false);
  assert.equal((await gh.go()).changes.length, 5);
});

// ---- Containers

test('R10: a container with every sub-issue closed closes, as completed or as not planned, with a comment', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'User story', kids: [3, 4] });
  gh.add('agent-kit', 2, { type: 'Epic', kids: [5] });
  gh.add('agent-kit', 3, done());
  gh.add('agent-kit', 4, dropped());
  gh.add('agent-kit', 5, { state: 'closed', reason: 'duplicate', closed: AFTER });
  await gh.go();
  const [a, b] = [gh.get('agent-kit#1'), gh.get('agent-kit#2')];
  assert.deepEqual([a.state, a.reason, a.stage], ['closed', 'completed', 'Done']);
  assert.deepEqual([b.state, b.reason, b.stage], ['closed', 'not_planned', 'Done']);
  assert.deepEqual(a.comments, ['**Maintenance job:** every sub-issue is closed: 1 completed, 1 not planned or duplicate. So this is closed too. ([run](https://run))']);
});

test('R10: a sub-issue reopened during the run keeps the container open', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', stage: 'Working', kids: [2] });
  gh.add('agent-kit', 2, done(AFTER, { stage: 'Done', start: '2026-12-26', target: '2026-12-26' }));
  let reads = 0;
  gh.hook = (r) => { if (/issues\/1\/sub_issues/.test(r.path) && ++reads === 2) gh.get('agent-kit#2').state = 'open'; };
  await gh.go();
  assert.equal(gh.get('agent-kit#1').state, 'open');
  assert.deepEqual(gh.writes(), []);
});

test('R10: a comment that fails is not repeated, and the container stays closed', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', kids: [2] });
  gh.add('agent-kit', 2, done());
  gh.hook = (r) => (/issues\/1\/comments/.test(r.path) ? 500 : null);
  assert.equal((await gh.go()).red, true);
  gh.requests.length = 0;
  await gh.go();
  assert.equal(gh.get('agent-kit#1').state, 'closed');
  assert.equal(gh.get('agent-kit#1').stage, 'Done');
  assert.equal(gh.writes().filter((w) => /issues\/1\/comments/.test(w.path)).length, 0);
});

test('R11: a container without sub-issues, and work with sub-issues, are left alone', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', stage: 'Working' });
  gh.add('agent-kit', 2, { type: 'Task', stage: 'Inbox', kids: [3] });
  gh.add('agent-kit', 3, done(AFTER, { stage: 'Done', start: '2026-12-26', target: '2026-12-26' }));
  gh.add('agent-kit', 4, { type: 'Feature', kids: [5] });
  gh.add('agent-kit', 5, done(BEFORE, { stage: 'Done' }));
  await gh.go();
  assert.deepEqual(gh.writes(), []);
});

test('a container with a sub-issue the job can\'t read is left alone, and the repo\'s report says so', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', stage: 'Inbox', kids: [2], total: 2 });
  gh.add('agent-kit', 2, done(BEFORE, { stage: 'Done' }));
  const r = await gh.go();
  assert.equal(gh.get('agent-kit#1').state, 'open');
  assert.equal(gh.get('agent-kit#1').stage, 'Inbox');
  assert.equal(r.red, false);
  assert.match(gh.issues.at(-1).body, /- #1: a sub-issue is where the job can't read it/);
});

test('R13: with the switch off, no container is touched, and work still is', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', stage: 'Ready', kids: [2] });
  gh.add('agent-kit', 2, done(BEFORE));
  gh.add('agent-kit', 3, { type: 'Epic', ...done(BEFORE, { stage: 'Done' }), kids: [4] });
  gh.add('agent-kit', 4);
  await gh.go({ config: { containers: false } });
  assert.equal(gh.get('agent-kit#1').state, 'open');
  assert.equal(gh.get('agent-kit#1').stage, 'Ready');
  assert.equal(gh.get('agent-kit#3').state, 'closed');
  assert.equal(gh.get('agent-kit#2').stage, 'Done');
  assert.equal(gh.writes().length, 1);
});

test('R14: Working once a sub-issue is past Inbox or closed, else Inbox', async () => {
  const cases = [
    [[{}, { stage: 'Inbox' }], 'Working', 'Inbox'], [[{}, { stage: 'Ready' }], null, 'Working'],
    [[{}, { stage: 'Asking' }], 'Ready', 'Working'], [[{}, dropped()], 'Inbox', 'Working'],
  ];
  for (const [kids, from, to] of cases) {
    const gh = world();
    gh.add('agent-kit', 1, { type: 'Technical story', stage: from, kids: [2, 3] });
    kids.forEach((k, n) => gh.add('agent-kit', n + 2, k));
    await gh.go();
    assert.equal(gh.get('agent-kit#1').stage, to, JSON.stringify(kids));
  }
});

test('R15: a closed container reopens for work reopened, added or created after it closed', async () => {
  const later = '2026-12-27T10:00:00Z';
  const { added } = world();
  const cases = {
    created: [{ created: later }, []],
    reopened: [{ updated: later, events: [{ event: 'reopened', created_at: later }] }, []],
    added: [{}, [added('agent-kit', 2, later)]],
  };
  for (const [name, [kid, events]] of Object.entries(cases)) {
    for (const closed of [BEFORE, AFTER]) {
      const gh = world();
      gh.add('agent-kit', 1, { type: 'Epic', ...done(closed, { stage: 'Done', start: '2026-12-02', target: '2026-12-26' }), kids: [2], events });
      gh.add('agent-kit', 2, { stage: 'Ready', ...kid });
      await gh.go();
      const c = gh.get('agent-kit#1');
      assert.deepEqual([c.state, c.stage, c.start, c.target], ['open', 'Working', '2026-12-02', null], name); // R18 too
      assert.match(c.comments[0], /#2 was reopened or added after this closed/);
    }
  }
});

test('R15: a container closed over work already open stays closed', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', ...done(AFTER, { stage: 'Done' }), kids: [2] });
  gh.add('agent-kit', 2, { updated: '2026-12-27T10:00:00Z', events: [{ event: 'reopened', created_at: BEFORE }] });
  await gh.go();
  assert.equal(gh.get('agent-kit#1').state, 'closed');
  assert.deepEqual(gh.writes(), []);
});

test('R15: only the sub-issue that came back reopens it, and the comment names that one', async () => {
  const later = '2026-12-27T10:00:00Z';
  const make = (added, two) => {
    const gh = world();
    gh.addRepo('app');
    gh.add('agent-kit', 1, { type: 'Epic', ...done(AFTER, { stage: 'Done', start: '2026-12-02', target: '2026-12-26' }), kids: [2, 3, 'app#2'], events: added.map(([r, n]) => gh.added(r, n, later)) });
    gh.add('agent-kit', 2, { updated: later });
    gh.add('agent-kit', 3, two);
    gh.add('app', 2);
    return gh;
  };
  // #3 was added, but closed: the work left open was already there.
  const a = make([['agent-kit', 3]], done(AFTER, { stage: 'Done' }));
  await a.go();
  assert.equal(a.get('agent-kit#1').state, 'closed');
  const b = make([['agent-kit', 3]], {});
  await b.go();
  assert.match(b.get('agent-kit#1').comments[0], /\*\* #3 was reopened or added/);
  // app#2, not agent-kit#2.
  const c = make([['app', 2]], {});
  await c.go();
  assert.match(c.get('agent-kit#1').comments[0], /\*\* a sub-issue in another repo was/);
});

test('R15: an added event with no sub-issue in it is skipped, and the others still count', async () => {
  const later = '2026-12-27T10:00:00Z';
  const gh = world();
  const odd = [{ sub_issue: null }, { sub_issue: { number: 9, repository: null } }].map((e) => ({ event: 'sub_issue_added', created_at: later, ...e }));
  gh.add('agent-kit', 1, { type: 'Epic', ...done(AFTER), kids: [2], events: [...odd, gh.added('agent-kit', 2, later)] });
  gh.add('agent-kit', 2);
  await gh.go();
  assert.equal(gh.get('agent-kit#1').state, 'open');
});

test('R16: the last Task closes its story and the Epic above in one run, in any order and any depth', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', kids: [2, 5] });
  gh.add('agent-kit', 2, { type: 'Epic', kids: [3] });
  gh.add('agent-kit', 3, { type: 'User story', kids: [4] });
  gh.add('agent-kit', 4, done());
  gh.add('agent-kit', 5, done());
  await gh.go();
  for (const n of [1, 2, 3]) assert.equal(gh.get(`agent-kit#${n}`).state, 'closed', String(n));
});

test('R15, R16: a reopened Task reopens its story and the Epic above in one run', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', ...done(AFTER), kids: [2] });
  gh.add('agent-kit', 2, { type: 'User story', ...done(AFTER), kids: [3] });
  gh.add('agent-kit', 3, { stage: 'Working', updated: '2026-12-27T10:00:00Z', events: [{ event: 'reopened', created_at: '2026-12-27T10:00:00Z' }] });
  await gh.go();
  for (const n of [1, 2]) assert.deepEqual([gh.get(`agent-kit#${n}`).state, gh.get(`agent-kit#${n}`).stage], ['open', 'Working']);
});

// ---- Dates

test('R17: a container starts on the earliest of today, completions and starts of its sub-issues; once', async () => {
  const today = '2026-12-28';
  const cases = [
    [[{ stage: 'Working', start: today }], today], [[{ type: 'Decision', stage: 'Asking' }], today], [[{ type: 'Feature', stage: 'In validation' }], today],
    [[done(BEFORE), {}], '2026-12-10'], [[{ start: '2026-12-05' }, done(BEFORE)], '2026-12-05'],
    [[{ stage: 'Ready' }], null], [[dropped(), {}], null],
  ];
  for (const [kids, start] of cases) {
    const gh = world();
    gh.add('agent-kit', 1, { type: 'Epic', kids: kids.map((_, n) => n + 2) });
    kids.forEach((k, n) => gh.add('agent-kit', n + 2, k));
    await gh.go();
    assert.equal(gh.get('agent-kit#1').start, start, JSON.stringify(kids));
  }
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', start: '2026-12-15', kids: [2, 3] });
  gh.add('agent-kit', 2, done(BEFORE));
  gh.add('agent-kit', 3);
  await gh.go();
  assert.equal(gh.get('agent-kit#1').start, '2026-12-15');
});

test('R18: a closed container ends the day its last sub-issue closed; one closed before the job gets no dates', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'Epic', kids: [2, 3] });
  gh.add('agent-kit', 2, done('2026-12-22T10:00:00Z'));
  gh.add('agent-kit', 3, done('2026-12-24T10:00:00Z'));
  gh.add('agent-kit', 4, { type: 'Epic', ...done(BEFORE), kids: [5] });
  gh.add('agent-kit', 5, done(BEFORE));
  await gh.go();
  const dates = (n) => [gh.get(`agent-kit#${n}`).start, gh.get(`agent-kit#${n}`).target];
  assert.deepEqual(dates(1), ['2026-12-22', '2026-12-24']);
  assert.deepEqual(dates(4), [null, null]);
});

test('R19: days are Rome\'s, winter and summer, on a machine in any time zone', () => {
  const { execFileSync } = require('node:child_process');
  const times = ['2027-01-10T23:30:00Z', '2027-01-10T22:30:00Z', '2027-07-10T22:30:00Z', '2027-07-10T21:30:00Z'];
  const wanted = ['2027-01-11', '2027-01-10', '2027-07-11', '2027-07-10'];
  assert.deepEqual(times.map(dayOf), wanted);
  for (const TZ of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
    const out = execFileSync(process.execPath, ['-p', `JSON.stringify(${JSON.stringify(times)}.map(require('./plan').dayOf))`], { cwd: __dirname, env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.deepEqual(JSON.parse(out), wanted, TZ);
  }
});

test('R20: open work gets its Start date once it is started, and keeps it', async () => {
  const gh = world();
  const cases = [['Task', 'Working', null, '2026-12-28'], ['Bug', 'Asking', null, '2026-12-28'], ['Task', 'In validation', null, '2026-12-28'],
    ['Task', 'Working', '2026-12-03', '2026-12-03'], ['Task', 'Ready', null, null], ['Bug', null, null, null], ['Feature', 'Working', null, null]];
  cases.forEach(([type, stage, start], n) => gh.add('agent-kit', n + 1, { type, stage, start }));
  await gh.go();
  assert.deepEqual(cases.map((_, n) => gh.get(`agent-kit#${n + 1}`).start), cases.map((c) => c[3]));
});

test('R21: closed work ends the day it closed; reopened, it has no end; closed before the job, no dates', async () => {
  const gh = world();
  gh.add('agent-kit', 1, done('2026-12-26T23:30:00Z'));
  gh.add('agent-kit', 2, { type: 'Bug', ...dropped() });
  gh.add('agent-kit', 3, done(AFTER, { start: '2026-12-21', target: '2026-12-23' })); // closed, reopened and closed again
  gh.add('agent-kit', 4, { target: '2026-12-23', start: '2026-12-21' });
  gh.add('agent-kit', 5, done(BEFORE));
  await gh.go();
  const dates = [1, 2, 3, 4, 5].map((n) => [gh.get(`agent-kit#${n}`).start, gh.get(`agent-kit#${n}`).target]);
  assert.deepEqual(dates, [['2026-12-27', '2026-12-27'], [null, '2026-12-26'], ['2026-12-21', '2026-12-26'], ['2026-12-21', null], [null, null]]);
});

test('R22: a Decision never gets a date; a story reads the dates its Tasks got in the same run', async () => {
  const gh = world();
  gh.add('agent-kit', 1, { type: 'User story', kids: [2] });
  gh.add('agent-kit', 2, done('2026-12-23T10:00:00Z'));
  gh.add('agent-kit', 3, { type: 'Decision', ...done() });
  gh.add('agent-kit', 4, { type: 'Decision', stage: 'Working' });
  await gh.go();
  assert.deepEqual([3, 4].map((n) => [gh.get(`agent-kit#${n}`).start, gh.get(`agent-kit#${n}`).target]), [[null, null], [null, null]]);
  assert.deepEqual([gh.get('agent-kit#1').start, gh.get('agent-kit#1').target], ['2026-12-23', '2026-12-23']);
});

// ---- The org and the settings

test('every repo of the org: private too, past a page, but not archived or without issues', async () => {
  const gh = world();
  for (let n = 0; n < 100; n++) gh.addRepo(`r${n}`);
  gh.addRepo('last', { visibility: 'private' });
  gh.addRepo('old', { archived: true });
  gh.addRepo('mute', { has_issues: false });
  for (const repo of ['last', 'old', 'mute']) gh.add(repo, 1, done(BEFORE));
  for (let n = 1; n <= 101; n++) gh.add('agent-kit', n, done(BEFORE, { stage: n === 101 ? null : 'Done' }));
  await gh.go();
  assert.equal(gh.get('last#1').stage, 'Done');
  assert.equal(gh.get('agent-kit#101').stage, 'Done');
  assert.equal(gh.get('old#1').stage, null);
  assert.equal(gh.get('mute#1').stage, null);
});

test('config: a missing, malformed or future `since` stops the job before any call', async () => {
  assert.equal(configError(realConfig, Date.parse('2030-01-01T00:00:00Z')), null);
  for (const since of [undefined, '2026-12-20', 'soon', '2027-06-01T00:00:00Z']) {
    const gh = world();
    messy(gh);
    await assert.rejects(gh.go({ config: { since } }), /since/);
    assert.equal(gh.requests.length, 0);
  }
});

test('the plan on its own result is empty', () => {
  const issues = new Map([['a#1', { key: 'a#1', repo: 'a', number: 1, type: 'Task', state: 'open', stage: 'Working', children: [] }]]);
  const opts = { now: Date.parse('2026-12-28T10:00:00Z'), since: CONFIG.since, containers: true };
  assert.equal(planChanges(issues, opts).length, 1);
  assert.equal(planChanges(issues, opts).length, 0);
});

test('it knows four fields only, so Review level is out of reach', () => {
  assert.deepEqual(Object.values(require('./snapshot').FIELDS), ['Stage', 'Priority', 'Start date', 'Target date']);
});
