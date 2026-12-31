// set-labels.js on an in-memory GitHub. Each test names the requirement it proves
// (https://github.com/ferrarolabs/agent-kit/issues/279, in the approved plan).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { fakeIssues } = require('../maintain/fake-issues');
const { ghApi } = require('../review-level/gh');
const { check } = require('../../.claude/skills/writing-issues/check-text');
const { setLabels, labelsError, line, parse, saveBody, TITLE, MARKER, Stop } = require('./set-labels');
const { labels: WANTED } = require('./labels.json');

const ROOT = path.join(__dirname, '../..');
const DOCS = { name: 'documentation', color: '0075ca', description: 'Improvements or additions to documentation' };
const label = (name, more = {}) => ({ name, color: 'ededed', description: null, ...more });

function world(labels = [], extra = {}) {
  const gh = fakeIssues();
  gh.addRepo('r', { labels: labels.map((l) => ({ ...l })), ...extra });
  gh.calls = [];
  gh.errors = [];
  // The shape of gh.js, and its failures: an error that holds the whole address, as `gh` prints it.
  const call = async ([method, p, ...flags], body) => {
    gh.calls.push({ method, path: p, flags });
    const res = await gh.fetch(`https://api.github.com/${p}`, { method, body: body && JSON.stringify(body) });
    if (!res.ok) {
      gh.errors.push(Object.assign(new Error(`Command failed: gh api -X ${method} ${p}`), { stderr: `gh: Not Found (HTTP ${res.status}) https://api.github.com/${p}` }));
      throw gh.errors.at(-1);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  gh.go = (opts = {}) => setLabels({ repo: 'r', write: true, call, wanted: WANTED, sleep: async () => {}, ...opts });
  gh.names = () => gh.repos[0].labels.map((l) => l.name).sort();
  gh.saves = () => gh.issues.filter((i) => i.title === TITLE);
  gh.savedUses = () => Object.fromEntries([...parse(gh.saves().flatMap((i) => [i.body, ...i.comments]))].map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
  gh.labelsOf = (n) => gh.get(`r#${n}`).labels;
  return gh;
}
const ALL = WANTED.map((l) => l.name).sort();
const isStop = (e) => e instanceof Stop;

// The names in the table of issue structure §5 with that second column.
function tableNames(text) {
  const section = text.split('\n## 5. ')[1].split('\n## ')[0];
  const rows = section.split('| Label | The issue changes |\n')[1].split('\n\n')[0].split('\n').slice(1);
  return rows.map((row) => /^\| `([^`]+)` \|/.exec(row)[1]);
}

test('R1: labels.json has the names of issue structure, in its order; one changed name is seen', () => {
  const text = fs.readFileSync(path.join(ROOT, 'docs/issue-structure.md'), 'utf8');
  const names = WANTED.map((l) => l.name);
  assert.equal(names.length, 13);
  assert.deepEqual(names, tableNames(text));
  assert.notDeepEqual(names, tableNames(text.replace('| `backend` |', '| `server` |')));
});

test('R1: a wrong labels file is refused before any call', async () => {
  assert.equal(labelsError(WANTED), null);
  const edit = (change) => WANTED.map((l, i) => (i === 3 ? { ...l, ...change } : l));
  for (const bad of [undefined, [], WANTED.slice(1), edit({ name: 'agents' }), edit({ name: '' }), edit({ name: 'Two words' }), edit({ color: 'red' }), edit({ description: 'No prefix' }), edit({ description: `Area: ${'x'.repeat(95)}` })]) {
    const gh = world([label('old')]);
    await assert.rejects(gh.go({ wanted: bad }), isStop);
    assert.equal(gh.calls.length, 0);
  }
});

test('R2: an empty repo gets the 13; a wrong colour, text or letter case is corrected, and stays on its issues', async () => {
  const empty = world();
  assert.equal((await empty.go()).ok, true);
  assert.deepEqual(empty.repos[0].labels, WANTED);
  assert.equal(empty.saves().length, 0);

  const gh = world(WANTED.map((l) => (l.name === 'frontend' ? { ...l, name: 'Frontend' } : l.name === 'design' ? { ...l, color: '000000' } : l)));
  gh.add('r', 1, { labels: ['Frontend', 'design'] });
  assert.equal((await gh.go()).ok, true);
  assert.deepEqual(gh.names(), ALL);
  assert.deepEqual(gh.labelsOf(1), ['frontend', 'design']);
});

test('R3: 250 uses of one label, on open and closed issues and PRs, are all saved, then the label goes', async () => {
  const gh = world([label('area:harness'), label('good first issue')]);
  for (let n = 1; n <= 250; n++) gh.add('r', n, { labels: ['area:harness'], pr: n % 5 === 0, state: n % 2 ? 'open' : 'closed' });
  const r = await gh.go();
  assert.equal(r.ok, true);
  assert.deepEqual(gh.savedUses(), { 'area:harness': Array.from({ length: 250 }, (_, i) => i + 1) });
  assert.deepEqual(gh.names(), ALL);
  assert.deepEqual([gh.saves().length, gh.saves()[0].state, gh.saves()[0].locked, gh.labelsOf(7)], [1, 'closed', true, []]);
  // The script asks for each page itself: gh's own paging would never be tested here.
  const pages = gh.calls.filter((c) => /issues\?state=all/.test(c.path)).map((c) => /&page=(\d+)/.exec(c.path)[1]);
  assert.deepEqual(pages.slice(0, 3), ['1', '2', '3']);
  assert.ok(!gh.calls.some((c) => c.flags.includes('--paginate')));
});

test('R3: nothing is deleted when the save is refused, reads back different, or is too long', async () => {
  const start = () => {
    const gh = world([label('old')]);
    gh.add('r', 1, { labels: ['old'] });
    return gh;
  };
  const refused = start();
  refused.hook = (r) => r.method === 'POST' && r.path.endsWith('/issues') && 500;
  const cut = start();
  cut.hook = (r) => { if (r.path.endsWith('/lock')) cut.saves()[0].body = `${MARKER}\nold: 2`; };
  const long = world([label('old')]);
  for (let n = 100000; n < 109000; n++) long.add('r', n, { labels: ['old'] });
  for (const gh of [refused, cut, long]) {
    await assert.rejects(gh.go(), isStop);
    assert.deepEqual(gh.names(), ['old']);
    assert.ok(!gh.calls.some((c) => c.method === 'DELETE'));
  }
});

test('R3: a use added while the list is saved stops the deletion, and the next run saves it', async () => {
  const gh = world([label('old')]);
  gh.add('r', 1, { labels: ['old'] });
  const late = gh.add('r', 2);
  gh.hook = (r) => { if (r.path.endsWith('/lock')) late.labels = ['old']; };
  await assert.rejects(gh.go(), /doesn't have every use/);
  assert.deepEqual(gh.names(), ['old']);
  gh.hook = null;
  await gh.go();
  assert.deepEqual(gh.savedUses(), { old: [1, 2] });
  assert.equal(gh.saves().length, 1);
});

test('R3: the same when no old label was in use at the first reading', async () => {
  const gh = world([label('old')]);
  const late = gh.add('r', 1);
  let reads = 0;
  gh.hook = (r) => { if (/issues\?state=all/.test(r.path) && ++reads === 2) late.labels = ['old']; };
  await assert.rejects(gh.go(), /just added/);
  assert.deepEqual(gh.names(), ['old']);
  await gh.go();
  assert.deepEqual(gh.savedUses(), { old: [1] });
});

test('R3: odd names are saved and deleted as they are', async () => {
  const names = ['a ``` b', 'a/b?c#d', '🛠️ tooling', 'type:docs', 'x: 5', '100%'];
  const gh = world(names.map((n) => label(n)));
  names.forEach((n, i) => gh.add('r', i + 1, { labels: [n] }));
  assert.equal((await gh.go()).ok, true);
  assert.deepEqual(gh.savedUses(), Object.fromEntries(names.map((n, i) => [n, [i + 1]])));
  assert.match(gh.saves()[0].body, /\n````text\n/);
});

test('R3: only what this account wrote counts: a stranger\'s lines are ignored and the real ones are saved', async () => {
  const gh = world([label('old')]);
  gh.add('r', 1, { labels: ['old'] });
  gh.add('r', 2, { title: TITLE, body: saveBody(['old: 1']), login: 'stranger' });
  const mine = gh.add('r', 3, { title: TITLE, body: saveBody(['other: 9']), login: 'me' });
  mine.comments.push({ body: 'old: 1', user: { login: 'stranger' } });
  await gh.go();
  assert.equal(mine.comments.length, 2);
  assert.match(mine.comments[1], /old: 1/);
  assert.equal(mine.locked, true);
  assert.equal(gh.get('r#2').locked, false);
});

test('R4: an old documentation is taken off; once ours exists it stays, whatever changes in the file', async () => {
  const gh = world([DOCS, label('old')]);
  gh.add('r', 1, { labels: ['documentation'] });
  gh.add('r', 2);
  await gh.go();
  assert.deepEqual(gh.labelsOf(1), []);
  assert.deepEqual(gh.savedUses(), { documentation: [1] });
  gh.get('r#2').labels = ['documentation', 'agents'];
  const reworded = WANTED.map((l) => ({ ...l, description: `${l.description.slice(0, 90)} (new)` }));
  const renamed = reworded.map((l) => (l.name === 'hardware' ? { ...l, name: 'objects' } : l));
  const r = await gh.go({ wanted: renamed });
  assert.deepEqual(r.remove, ['hardware']);
  assert.deepEqual(gh.labelsOf(2), ['documentation', 'agents']);
});

test('R5: without --write nothing but GET, and the same plan; with it, writes are seen', async () => {
  const gh = world([DOCS, label('old')]);
  gh.add('r', 1, { labels: ['old'] });
  const dry = await gh.go({ write: false });
  assert.ok(gh.calls.length && gh.calls.every((c) => c.method === 'GET'));
  assert.deepEqual(dry.remove, ['documentation', 'old']);
  assert.match(line(dry), /^\| r \| `documentation`, `old` \| `old` 1 \| 13 created, 0 corrected \| nothing written \|$/);
  await gh.go();
  assert.ok(gh.calls.some((c) => c.method !== 'GET'));
});

test('R6: cut at any write, a second run ends with the 13, one save issue, every use once', async () => {
  const start = () => {
    const gh = world([DOCS, label('Design'), label('old'), label('type:docs')]);
    gh.add('r', 1, { labels: ['documentation', 'old'] });
    gh.add('r', 2, { labels: ['old', 'Design', 'type:docs'], state: 'closed' });
    return gh;
  };
  const whole = start();
  await whole.go();
  const writes = whole.writes().length;
  assert.equal(writes, 3 + 4 + 13); // create, lock and close the save issue; 4 deleted; 13 created
  for (let n = 1; n <= writes; n++) {
    const gh = start();
    let seen = 0;
    gh.hook = (r) => r.method !== 'GET' && ++seen === n && 502;
    await assert.rejects(gh.go(), isStop, `write ${n}`);
    assert.equal((await gh.go()).ok, true, `write ${n}`);
    assert.deepEqual(gh.names(), ALL, `write ${n}`);
    assert.deepEqual(gh.savedUses(), { documentation: [1], old: [1, 2], Design: [2], 'type:docs': [2] }, `write ${n}`);
    assert.deepEqual([gh.saves().length, gh.saves()[0].state, gh.saves()[0].comments.length], [1, 'closed', 0], `write ${n}`);
  }
});

test('R9: a second run writes nothing', async () => {
  const gh = world([label('old')]);
  gh.add('r', 1, { labels: ['old'] });
  await gh.go();
  const before = gh.writes().length;
  assert.equal((await gh.go()).ok, true);
  assert.equal(gh.writes().length, before);
});

test('R10: a private repo and its labels are never named, errors included', async () => {
  const gh = world([label('secret')], { visibility: 'private' });
  gh.add('r', 1, { labels: ['secret'] });
  const hidden = /secret|\br\b/;
  assert.doesNotMatch(line(await gh.go({ write: false })), hidden);
  gh.hook = (r) => r.method === 'DELETE' && 500;
  await assert.rejects(gh.go(), (e) => isStop(e) && !hidden.test(e.message) && !/ferrarolabs/.test(e.message));
  gh.hook = null;
  assert.doesNotMatch(line(await gh.go()), hidden);
  // The control: the error the script got did hold the names, so printing it would fail above.
  assert.ok(gh.errors.some((e) => /labels\/secret/.test(e.message) && /ferrarolabs\/r\b/.test(e.stderr)));
});

test('only a repo name is taken: no owner, no path', async () => {
  for (const repo of ['', undefined, 'other/thing', '../x', 'a b']) {
    const gh = world();
    await assert.rejects(gh.go({ repo }), isStop);
    assert.equal(gh.calls.length, 0);
  }
  for (const args of [[], ['a', 'b'], ['a', '--wirte']]) assert.match(spawnSync(process.execPath, [path.join(__dirname, 'set-labels.js'), ...args], { encoding: 'utf8' }).stdout, /^stopped: usage/);
});

test('the save issue follows the writing standard, however long its list', () => {
  const lines = [`old: ${Array.from({ length: 300 }, (_, i) => i + 1).join(' ')}`];
  assert.deepEqual(check('comment', saveBody(lines)).errors, []);
});

test('the gh helper takes an answer over 1 MB', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-'));
  fs.writeFileSync(path.join(dir, 'gh'), '#!/bin/sh\nprintf \'["\'; head -c 3000000 /dev/zero | tr "\\0" x; printf \'"]\'\n', { mode: 0o755 });
  const before = process.env.PATH;
  process.env.PATH = `${dir}:${before}`;
  try {
    assert.equal(ghApi()(['GET', 'x'])[0].length, 3000000);
  } finally {
    process.env.PATH = before;
    fs.rmSync(dir, { recursive: true });
  }
});
