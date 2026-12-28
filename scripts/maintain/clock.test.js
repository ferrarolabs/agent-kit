// The clock that makes the maintenance job periodic. Each test names the requirement it proves.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApi } = require('../lib/api');
const { wind, keepWinding, PAUSES, CLOCK, ENVIRONMENT } = require('./clock');

const workflow = (name) => fs.readFileSync(path.join(__dirname, '../../.github/workflows', name), 'utf8').replace(/^\s*#.*\n/gm, '');

function github({ state = 'active', runs = [], environment = { protection_rules: [{ type: 'wait_timer', wait_timer: 10 }] }, refuse = null } = {}) {
  const dispatched = [];
  const answer = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, text: async () => (body ? JSON.stringify(body) : '') });
  const fetch = async (url, { method, body }) => {
    if (method === 'POST') {
      if (refuse) return answer(refuse, { message: 'secret words' });
      dispatched.push([url.split('/agent-kit/')[1], JSON.parse(body)]);
      return answer(204);
    }
    if (url.includes('/environments/')) return environment ? answer(200, environment) : answer(404, {});
    if (url.includes('/runs?')) return answer(200, { workflow_runs: runs });
    return answer(200, { state });
  };
  return { dispatched, api: createApi({ token: 't', fetch, sleep: async () => {} }) };
}

test('R1, R4: starts one clock, unless one is queued or waiting on main', async () => {
  const cases = [['queued', 0], ['waiting', 0], ['pending', 0], ['requested', 0], ['in_progress', 1], ['completed', 1]];
  for (const [status, starts] of cases) {
    const gh = github({ runs: [{ status: 'completed', head_branch: 'main' }, { status, head_branch: 'main' }] });
    await wind(gh.api);
    assert.equal(gh.dispatched.length, starts, status);
  }
  const branch = github({ runs: [{ status: 'waiting', head_branch: 'x' }] });
  await wind(branch.api);
  assert.deepEqual(branch.dispatched, [[`actions/workflows/${CLOCK}/dispatches`, { ref: 'main' }]]);
});

test('R5: no clock without a timer of at least 5 minutes', async () => {
  const timer = (n) => ({ protection_rules: [{ type: 'branch_policy' }, { type: 'wait_timer', wait_timer: n }] });
  for (const environment of [null, {}, { protection_rules: [] }, timer(4)]) {
    const gh = github({ environment });
    await assert.rejects(wind(gh.api), /needs a wait timer/);
    assert.equal(gh.dispatched.length, 0);
  }
  for (const n of [5, 10]) {
    const gh = github({ environment: timer(n) });
    assert.match(await wind(gh.api), new RegExp(`about ${n} minutes`));
    assert.equal(gh.dispatched.length, 1);
  }
});

test('R7: a disabled clock stays off, and it isn\'t an error', async () => {
  const gh = github({ state: 'disabled_manually' });
  assert.match(await wind(gh.api), /disabled/);
  assert.equal(gh.dispatched.length, 0);
});

test('a refusal is an error, without GitHub\'s words', async () => {
  await assert.rejects(wind(github({ refuse: 403 }).api), (e) => /403/.test(e.message) && !/secret/.test(e.message));
});

test('R1: a passing fault of GitHub\'s is tried again; a refusal or a missing timer isn\'t', async () => {
  const attempts = async (options, faults) => {
    const gh = github(options);
    let left = faults;
    let pauses = 0;
    const api = async (...call) => {
      if (left-- > 0) throw Object.assign(new Error('GET answered 502'), { status: faults % 2 ? 502 : 0 });
      return gh.api(...call);
    };
    const error = await keepWinding(api, async () => { pauses += 1; }).then(() => null, (e) => e);
    return [pauses, gh.dispatched.length, error === null];
  };
  assert.deepEqual(await attempts({}, 0), [0, 1, true]);
  assert.deepEqual(await attempts({}, 2), [2, 1, true]);
  assert.deepEqual(await attempts({}, PAUSES.length), [PAUSES.length, 1, true]);
  assert.deepEqual(await attempts({}, 99), [PAUSES.length, 0, false]);
  assert.deepEqual(await attempts({ refuse: 403 }, 0), [0, 0, false]);
  assert.deepEqual(await attempts({ environment: null }, 0), [0, 0, false]);
});

test('R1, R3, R6: the job ends by starting the clock, from a job of its own', () => {
  const [head, clock] = workflow('maintain.yml').split(/^ {2}clock:\n/m);
  assert.match(head, /^ {2}schedule:/m);
  assert.match(head, /types: \[closed, reopened\]/);
  assert.match(head, /^ {2}workflow_dispatch:/m);
  assert.match(head, /actions: read/);
  assert.doesNotMatch(head, /actions: write/);
  assert.match(clock, /needs: maintain\n/);
  assert.match(clock, /if: always\(\) && github\.ref == 'refs\/heads\/main' && needs\.maintain\.result != 'skipped'\n/);
  assert.match(clock, /run: node scripts\/maintain\/clock\.js/);
  assert.doesNotMatch(clock, /secrets\.|environment:/);
});

test('R2, R4, R6: the clock waits on its environment, starts the job to write, one at a time, with no secret', () => {
  const text = workflow(CLOCK);
  assert.match(text, /^on:\n {2}workflow_dispatch:\n\n/m);
  assert.match(text, /^concurrency:\n {2}group: maintain-clock\n {2}cancel-in-progress: false\n/m);
  assert.match(text, new RegExp(`environment: ${ENVIRONMENT}\n`));
  assert.match(text, /if: github\.ref == 'refs\/heads\/main'\n/);
  assert.match(text, /gh workflow run maintain\.yml --ref main -f write=true/);
  assert.match(text, /permissions:\n {6}actions: write\n {4}steps/);
  assert.doesNotMatch(text, /secrets\./);
});
