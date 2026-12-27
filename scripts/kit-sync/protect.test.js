// Run with: node --test (from the repo root)
// What the sync sets up besides files. Each test names the requirement of issue 233 it checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { fakeGitHub } = require('./fake-github');
const { createApi } = require('../lib/api');
const { run, main } = require('./sync');
const { RULESET, wantedRuleset, matches } = require('./protect');
const { MAX_GROUP } = require('../review-level/lib');
const report = require('./report');

const APP = 5894017;
const SETTINGS = { permissions: { deny: ['Bash(rm -rf *)'] } };
const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86400e3).toISOString();

function world() {
  const gh = fakeGitHub();
  const kit = {
    sha: '1'.repeat(40), hash: 'f'.repeat(64), settings: SETTINGS, section: '## Project rules\n', claudeSeed: '@.claude/kit-rules.md\n\n## Project rules\n',
    files: new Map([['.claude/kit-rules.md', { mode: '100644', text: 'rules\n' }], ['.claude/settings.json', { mode: '100644', text: JSON.stringify(SETTINGS) }]]), seeds: new Map([['CLAUDE.md', '@.claude/kit-rules.md\n\n## Project rules\n']]),
  };
  const w = { gh, kit, sealed: 0, slept: [], seal: () => `sealed ${++w.sealed}` };
  const history = () => ({ files: new Set(kit.files.keys()), settings: { 'permissions.deny': SETTINGS.permissions.deny } });
  w.sync = async ({ dry = false } = {}) => {
    gh.requests.length = 0;
    const api = createApi({ token: 't', fetch: gh.fetch, sleep: async () => {}, readOnly: dry });
    const res = await run({ api, kit, history, app: { id: APP, seal: (repo) => w.seal(repo) }, dry, log: () => {} });
    return { ...res, calls: api.calls, lines: report.lines(res.outcomes, { dry }) };
  };
  // A repo whose files are aligned and whose protection is set up.
  w.ready = async (name = 'box', opts = {}) => {
    const r = gh.addRepo(name, opts);
    await w.sync();
    if (r.prs.length) gh.merge(name, r.prs.at(-1).number);
    await w.sync();
    return r;
  };
  return w;
}
// A closed PR with a Review level check run on its head.
function closedPr(r, n, { merged = n, updated = merged, base = r.branch, conclusion = 'success', app = APP, name = 'Review level' } = {}) {
  const sha = String(n).padStart(40, 'e');
  r.closed.push({ number: n, base: { ref: base }, head: { sha }, merged_at: merged === null ? null : day(merged), updated_at: day(updated) });
  if (conclusion) r.checks.set(sha, [{ name, conclusion, app: { id: app } }]);
}
const checks = (r) => r.rulesets.find((s) => s.name === RULESET).rules.find((x) => x.type === 'required_status_checks')?.parameters.required_status_checks;
const done = (res, name = 'box') => res.outcomes.find((o) => o.repo === name).protection.done;
const wrote = (w, re) => w.gh.writes().filter((q) => re.test(`${q.method} ${q.path}`));

test('R1: a public agentic repo gets the ruleset, whatever its default branch is called', async () => {
  const w = world();
  const r = w.gh.addRepo('box', { branch: 'dev' });
  const res = await w.sync();
  assert.equal(r.rulesets.length, 1);
  const [s] = r.rulesets;
  assert.deepEqual([s.name, s.target, s.enforcement, s.conditions.ref_name.include], ['kit: default branch', 'branch', 'active', ['~DEFAULT_BRANCH']]);
  assert.deepEqual(s.bypass_actors, [{ actor_type: 'OrganizationAdmin', bypass_mode: 'always' }]);
  assert.deepEqual(s.rules.map((x) => x.type), ['pull_request', 'merge_queue']);
  assert.deepEqual([s.rules[1].parameters.merge_method, s.rules[1].parameters.max_entries_to_merge, MAX_GROUP], ['MERGE', 5, 5]);
  assert.match(res.lines[0], /opened .* · ruleset created · Review level not required yet: no PR has passed it · review-level environment set up$/);
});

test('R2, as amended: a repo with its own ruleset gets the kit\'s too, and its own is not touched', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  const own = { id: 1, name: 'mine', target: 'branch', enforcement: 'active', bypass_actors: [{ actor_type: 'RepositoryRole', actor_id: 4, bypass_mode: 'always' }], rules: [{ type: 'pull_request', parameters: {} }] };
  r.rulesets.push(structuredClone(own));
  await w.sync();
  assert.deepEqual(r.rulesets.map((s) => s.name), ['mine', RULESET]);
  assert.deepEqual(r.rulesets[0], own);
});

const EDITS = {
  'turned off': (s) => { s.enforcement = 'disabled'; },
  'another bypass actor': (s) => { s.bypass_actors.push({ actor_type: 'RepositoryRole', actor_id: 4, bypass_mode: 'always' }); },
  'a rule dropped': (s) => { s.rules.shift(); },
  'a rule added': (s) => { s.rules.push({ type: 'deletion' }); },
  'a parameter changed': (s) => { s.rules[1].parameters.max_entries_to_merge = 50; },
  'another branch': (s) => { s.conditions.ref_name.include = ['refs/heads/x']; },
  'a branch let out': (s) => { s.conditions.ref_name.exclude = ['refs/heads/main']; },
};

test('R3: a kit ruleset edited by hand is put back, says so, and keeps the check it had earned', async () => {
  for (const [what, edit] of Object.entries(EDITS)) {
    const w = world();
    const r = await w.ready();
    closedPr(r, 1);
    await w.sync();
    const good = structuredClone(r.rulesets[0]);
    edit(r.rulesets[0]);
    r.closed.length = 0; // the check must stay because it is there, not because it is found again
    const res = await w.sync();
    assert.deepEqual(done(res), ['rulesetPutBack'], what);
    assert.match(res.lines[0], / · ruleset put back$/);
    assert.deepEqual(r.rulesets[0], good, what);
    await w.sync();
    assert.deepEqual(wrote(w, /rulesets/), [], `${what}: and then nothing`);
  }
});

test('R3: what GitHub adds to a ruleset is not a hand edit (agent-kit\'s real rules, read 2026-12-23)', () => {
  const real = [
    { type: 'pull_request', parameters: { required_approving_review_count: 0, dismiss_stale_reviews_on_push: false, required_reviewers: [], require_code_owner_review: false, dismissal_restriction: { enabled: false, allowed_actors: [] }, require_last_push_approval: false, required_review_thread_resolution: false, require_extra_approval_for_unattributed_changes: true, allowed_merge_methods: ['merge'] } },
    { type: 'merge_queue', parameters: { merge_method: 'MERGE', max_entries_to_build: 5, min_entries_to_merge: 1, max_entries_to_merge: 5, min_entries_to_merge_wait_minutes: 5, grouping_strategy: 'ALLGREEN', check_response_timeout_minutes: 60 } },
    { type: 'required_status_checks', parameters: { strict_required_status_checks_policy: false, do_not_enforce_on_create: false, required_status_checks: [{ context: 'Review level', integration_id: 5894017 }] } },
  ];
  const { rules } = wantedRuleset({ appId: APP, required: true });
  assert.ok(matches(rules, real));
  assert.ok(!matches(rules, real.slice(1)));
  real[2].parameters.required_status_checks[0].integration_id = 15368;
  assert.ok(!matches(rules, real), 'the same name from Actions is another check');
});

test('R4: with merge commits off nothing is written, not even the kit\'s PR', async () => {
  const w = world();
  w.gh.addRepo('box').mergeCommits = false;
  const res = await w.sync();
  assert.deepEqual(w.gh.writes(), []);
  assert.deepEqual(res.lines, ['- `box`: skipped: merge commits off']);
  assert.ok(report.isRed(res.outcomes[0]));
});

test('R5: the environment lets in the default branch only, and the secret goes in last', async () => {
  const w = world();
  const r = w.gh.addRepo('box', { branch: 'dev/next' });
  await w.sync();
  const env = r.environments.get('review-level');
  assert.deepEqual(env.policies.map(({ name, type }) => [name, type]), [['dev/next', 'branch']]);
  assert.deepEqual([env.reviewers, env.policy], [[], { protected_branches: false, custom_branch_policies: true }]);
  assert.deepEqual([...env.variables, ...env.secrets], [['REVIEW_LEVEL_APP_ID', '5894017'], ['REVIEW_LEVEL_APP_KEY', 'sealed 1']]);
  const order = wrote(w, /rulesets|environments/).map((q) => q.path.split('/').slice(3).join('/').replace('environments/review-level', 'env'));
  assert.deepEqual(order, ['rulesets', 'env', 'env/deployment-branch-policies', 'env/variables', 'env/secrets/REVIEW_LEVEL_APP_KEY']);
});

test('R5: hand edits are undone, other secrets stay, and a second run writes the secret only', async () => {
  const w = world();
  const r = await w.ready();
  const env = r.environments.get('review-level');
  env.secrets.set('OTHER', 'theirs');
  await w.sync();
  assert.deepEqual(w.gh.writes().map((q) => q.path), ['repos/ferrarolabs/box/environments/review-level/secrets/REVIEW_LEVEL_APP_KEY']);
  for (const [key, bad, good] of [['reviewers', [{ type: 'User', id: 1 }], []], ['wait', 30, 0]]) {
    env[key] = bad;
    await w.sync();
    assert.deepEqual(env[key], good, key);
  }
  env.policies.unshift({ id: 90, name: 'main', type: 'tag' }, { id: 91, name: '*', type: 'branch' });
  env.variables.set('REVIEW_LEVEL_APP_ID', '1');
  assert.deepEqual(done(await w.sync()), ['levelNotYet', 'environmentSet']);
  assert.deepEqual(env.policies.map((p) => [p.name, p.type]), [['main', 'branch']], 'a tag named like the branch goes too');
  assert.deepEqual([env.variables.get('REVIEW_LEVEL_APP_ID'), env.secrets.get('OTHER')], ['5894017', 'theirs']);
  env.policy = null;
  await w.sync();
  assert.ok(env.policy.custom_branch_policies);
});

test('R5: no key where a step before it failed, or where the branch\'s name is a pattern', async () => {
  const fails = { ruleset: /POST .*\/rulesets$/, environment: /PUT .*\/environments\/review-level$/, 'branch policy': /POST .*policies$/, variable: /POST .*variables$/ };
  for (const [step, re] of Object.entries(fails)) {
    const w = world();
    const r = w.gh.addRepo('box');
    w.gh.addRepo('next');
    w.gh.hook = ({ method, path }) => (path.includes('/box/') && re.test(`${method} ${path}`) ? { status: 403 } : null);
    const res = await w.sync();
    assert.equal(r.environments.get('review-level')?.secrets.size ?? 0, 0, step);
    assert.deepEqual(wrote(w, /box.*secrets/), []);
    assert.match(res.lines[0], new RegExp(`opened .* · protection failed: ${step} \\(403\\)$`), 'the files\' result still shows');
    assert.ok(report.isRed(res.outcomes[0]) && !report.isRed(res.outcomes[1]), 'and the run goes on');
  }
  const w = world();
  const r = w.gh.addRepo('box', { branch: 'v{1}' });
  const res = await w.sync();
  assert.deepEqual([r.rulesets.length, r.environments.size], [1, 0]);
  assert.match(res.lines[0], /no key: the default branch's name holds a glob character$/);
  assert.ok(report.isRed(res.outcomes[0]));
});

test('R5: over a page of extra policies takes two runs, red until the last is gone', async () => {
  const w = world();
  const r = await w.ready();
  const env = r.environments.get('review-level');
  for (let i = 0; i < 130; i++) env.policies.push({ id: 100 + i, name: `b${i}`, type: 'branch' });
  const first = await w.sync();
  assert.ok(report.isRed(first.outcomes[0]));
  assert.deepEqual(wrote(w, /secrets/), []);
  assert.ok(!report.isRed((await w.sync()).outcomes[0]));
  assert.deepEqual(env.policies.map((p) => p.name), ['main']);
});

test('files that can\'t be synced don\'t leave the branch open; an empty repo is left alone', async () => {
  const w = world();
  const r = await w.ready();
  r.rulesets[0].enforcement = 'disabled';
  w.gh.hook = ({ path }) => (path.includes('/git/trees') ? { status: 500 } : null);
  let res = await w.sync();
  assert.equal(r.rulesets[0].enforcement, 'active');
  assert.match(res.lines[0], /skipped: GitHub refused a call · ruleset put back/);
  w.gh.hook = null;
  const bad = w.gh.addRepo('bad', { files: { '.claude/settings.json': '{' } });
  res = await w.sync();
  assert.deepEqual([bad.rulesets.length, bad.environments.get('review-level').secrets.size], [1, 1]);
  const e = world();
  const empty = e.gh.addRepo('box');
  e.gh.hook = ({ path }) => (path.includes('/git/trees') ? { status: 409 } : null);
  res = await e.sync();
  assert.deepEqual([res.outcomes[0].reason, empty.rulesets.length], ['empty', 0]);
});

test('R5: a branch renamed to a pattern loses the environment, which still let in the old name', async () => {
  const w = world();
  const r = await w.ready();
  r.branch = 'v{1}';
  w.gh.hook = ({ path }) => (path.includes('/git/trees') ? { status: 500 } : null);
  assert.match((await w.sync()).lines[0], /review-level environment removed · no key/);
  assert.equal(r.environments.size, 0);
});

test('a repo made private since the list was read gets no key, and is not named', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  r.nowVisibility = 'private';
  const res = await w.sync();
  assert.deepEqual([r.rulesets.length, r.environments.size, w.sealed], [0, 0, 0]);
  assert.ok(!res.lines.join().includes('box'));
  assert.ok(report.isRed(res.outcomes[0]));
});

test('a repo made private since the list was read, with merge commits off, still gets its files and is not named', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  Object.assign(r, { nowVisibility: 'private', mergeCommits: false });
  const res = await w.sync();
  assert.deepEqual([r.prs.length, r.rulesets.length, r.environments.size, w.sealed], [1, 0, 0, 0]);
  assert.deepEqual(res.lines, ['- private: 1 not protected: GitHub didn\'t say if the repo is public, or it changed during the run, 1 opened']);
});

test('R6: the check is required once it has passed on a merged PR, said once', async () => {
  const w = world();
  const r = await w.ready();
  assert.equal(checks(r), undefined);
  closedPr(r, 1);
  const res = await w.sync();
  assert.deepEqual(checks(r), [{ context: 'Review level', integration_id: APP }]);
  assert.deepEqual(done(res), ['levelRequired'], 'not as a hand edit');
  assert.match(res.lines[0], / · Review level now required$/);
  const next = await w.sync();
  assert.deepEqual(next.lines, ['- `box`: up to date']);
  assert.deepEqual(wrote(w, /rulesets/), []);
});

const NO_PASS = {
  'no check': (r) => closedPr(r, 1, { conclusion: null }),
  'from another App': (r) => closedPr(r, 1, { app: 15368 }),
  'another check of the App': (r) => closedPr(r, 1, { name: 'other' }),
  failed: (r) => closedPr(r, 1, { conclusion: 'failure' }),
  'into another branch': (r) => closedPr(r, 1, { base: 'x' }),
  'closed unmerged': (r) => closedPr(r, 1, { merged: null, updated: 1 }),
  'the 11th': (r) => { for (let i = 1; i <= 11; i++) closedPr(r, i, { conclusion: i === 1 ? 'success' : null }); },
  'the 11th, commented on last': (r) => { for (let i = 1; i <= 11; i++) closedPr(r, i, { conclusion: i === 1 ? 'success' : null, updated: i === 1 ? 99 : i }); },
};

test('R6: a check of the same name required by hand, from Actions, is not the App\'s: it is taken out', async () => {
  const w = world();
  const r = await w.ready();
  r.rulesets[0].rules.push({ type: 'required_status_checks', parameters: { strict_required_status_checks_policy: false, required_status_checks: [{ context: 'Review level', integration_id: 15368 }] } });
  assert.deepEqual(done(await w.sync()), ['rulesetPutBack', 'levelNotYet']);
  assert.equal(checks(r), undefined);
});

test('R6: anything else doesn\'t count', async () => {
  for (const [what, set] of Object.entries(NO_PASS)) {
    const w = world();
    const r = await w.ready();
    set(r);
    assert.deepEqual(done(await w.sync()), ['levelNotYet'], what);
    assert.equal(checks(r), undefined, what);
  }
});

test('R6: the 10th counts, also behind a page of PRs closed unmerged; 3 pages at most', async () => {
  for (const [closed, want] of [[0, true], [150, true], [320, false]]) {
    const w = world();
    const r = await w.ready();
    for (let i = 1; i <= 10; i++) closedPr(r, i, { conclusion: i === 1 ? 'success' : null });
    for (let i = 0; i < closed; i++) closedPr(r, 1000 + i, { merged: null, updated: 50 + i });
    await w.sync();
    assert.equal(Boolean(checks(r)), want, `${closed}`);
    assert.ok(w.gh.requests.filter((q) => q.path.includes('state=closed')).length <= 3);
  }
});

test('R7: a private or internal agentic repo gets files only, and loses the environment it had', async () => {
  for (const visibility of ['private', 'internal']) {
    const w = world();
    const r = w.gh.addRepo('secret-app', { visibility });
    let res = await w.sync();
    assert.deepEqual(res.lines, ['- private, no check: 1 opened']);
    assert.deepEqual(wrote(w, /rulesets|environments/), []);
    r.environments.set('review-level', { reviewers: [], policies: [] });
    r.environments.set('theirs', { reviewers: [], policies: [] });
    res = await w.sync();
    assert.deepEqual(wrote(w, /rulesets|environments/).map((q) => q.method), ['DELETE']);
    assert.deepEqual([...r.environments.keys()], ['theirs']);
    assert.deepEqual(res.lines, ['- private, no check: 1 review-level environment removed, 1 up to date']);
    assert.equal(w.sealed, 0);
  }
});

test('R7: the key leaves a private repo even when its files are skipped; an unknown visibility gets and loses nothing', async () => {
  const w = world();
  const r = w.gh.addRepo('box', { visibility: 'private', files: { '.claude/settings.json': '{' } });
  r.environments.set('review-level', { reviewers: [], policies: [] });
  await w.sync();
  assert.equal(r.environments.size, 0);
  const u = world();
  const x = u.gh.addRepo('box');
  x.visibility = undefined;
  x.environments.set('review-level', { reviewers: [], policies: [] });
  const res = await u.sync();
  assert.deepEqual([x.environments.size, x.rulesets.length, u.sealed], [1, 0, 0]);
  assert.ok(report.isRed(res.outcomes[0]));
  assert.ok(!res.lines.join().includes('box'));
});

test('R8: a repo that isn\'t agentic loses the environment and keeps its rulesets', async () => {
  const w = world();
  const r = await w.ready();
  for (const n of ['none', 'old']) w.gh.addRepo(n, { harness: null, archived: n === 'old' });
  w.gh.addRepo('hidden', { harness: 'manual', visibility: 'private' }).environments.set('review-level', { reviewers: [], policies: [] });
  r.harness = 'manual';
  const res = await w.sync();
  assert.deepEqual([r.environments.size, r.rulesets.length], [0, 1]);
  assert.deepEqual(res.lines, ['- `box`: not agentic · review-level environment removed', '- private: 1 not agentic, 1 review-level environment removed']);
  assert.deepEqual([w.gh.callsTo('none').length, w.gh.callsTo('old').length], [1, 0]);
  assert.deepEqual((await w.sync()).outcomes, [], 'and then it is not reported');
  w.gh.hook = ({ path }) => (path.includes('/hidden/environments') ? { status: 403 } : null);
  const refused = await w.sync();
  assert.match(refused.lines[0], /- private: 1 not agentic, 1 protection failed: environment \(403\)/, '403 is never read as "none"');
  assert.ok(report.isRed(refused.outcomes[0]));
});

test('a dry run says what it would do, writes nothing and never encrypts the key', async () => {
  const w = world();
  const r = w.gh.addRepo('box');
  closedPr(r, 1);
  w.gh.addRepo('gone', { harness: null }).environments.set('review-level', { reviewers: [], policies: [] });
  let res = await w.sync({ dry: true });
  assert.deepEqual([w.gh.writes(), w.sealed], [[], 0]);
  assert.match(res.lines[0], /would open · would create the ruleset · would require Review level · would set up the review-level environment$/);
  assert.match(res.lines[1], /`gone`: not agentic · would remove the review-level environment/);
  await w.sync();
  r.rulesets[0].enforcement = 'disabled';
  r.environments.get('review-level').policies.push({ id: 9, name: 'x', type: 'branch' });
  res = await w.sync({ dry: true });
  assert.match(res.lines[0], / · would put the ruleset back · would set up the review-level environment$/);
  assert.deepEqual(w.gh.writes(), []);
});

test('a rate limit while protecting stops the run, from GitHub or from gh', async () => {
  const { ApiError } = require('../lib/api');
  const stops = {
    github: (w) => { w.gh.hook = ({ path }) => (path.includes('/a/rulesets') ? { status: 429 } : null); },
    gh: (w) => { w.seal = () => { throw new ApiError('GET', 0, true); }; },
  };
  for (const [what, set] of Object.entries(stops)) {
    const w = world();
    w.gh.addRepo('a');
    w.gh.addRepo('b');
    set(w);
    const res = await w.sync();
    assert.deepEqual(res.outcomes.map((o) => o.reason), ['rateLimited', 'rateLimited'], what);
    assert.deepEqual(w.gh.callsTo('b'), []);
  }
});

test('calls per repo per run, the one gh makes included', async () => {
  const w = world();
  const r = await w.ready('pub');
  closedPr(r, 1);
  await w.sync();
  await w.ready('priv', { visibility: 'private' });
  w.gh.addRepo('none', { harness: null });
  const all = await w.sync();
  assert.equal(all.calls, w.gh.requests.length + 1, 'the run counts the call gh makes');
  assert.deepEqual(['pub', 'priv', 'none'].map((n) => w.gh.callsTo(n).length), [13, 6, 1], 'pub makes one more, through gh');
  // The most it takes to look for a first pass: 3 pages and 10 heads.
  const s = world();
  const q = await s.ready();
  for (let i = 1; i <= 10; i++) closedPr(q, i, { conclusion: null });
  for (let i = 0; i < 320; i++) closedPr(q, 1000 + i, { merged: null, updated: 50 + i });
  for (let i = 11; i <= 20; i++) closedPr(q, i, { conclusion: null, updated: 380 + i });
  await s.sync();
  assert.ok(s.gh.callsTo('box').length <= 13 + 13, `${s.gh.callsTo('box').length}`);
});

// ---- The key

async function command(w, over = {}, deps = {}) {
  const fs = require('node:fs');
  const file = `${fs.mkdtempSync(`${require('node:os').tmpdir()}/protect-`)}/r.json`;
  const env = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GH_TOKEN: 't', REVIEW_LEVEL_APP_KEY: 'the-key', REVIEW_LEVEL_APP_ID: String(APP), ...over };
  const log = [];
  const status = await main(['--out', file], env, { fetch: w.gh.fetch, sleep: async () => {}, loadKit: () => w.kit, gitHistory: () => () => null, log: (l) => log.push(l), ...deps });
  const result = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  return { status, env, result, all: [...log, result, JSON.stringify(w.gh.requests)].join('\n') };
}

test('the key leaves the environment, reaches only the seal, and is in no output or request', async () => {
  const w = world();
  w.gh.addRepo('box');
  const got = [];
  const ok = await command(w, {}, { seal: (a) => { got.push([a.repo, a.key]); return 'c2VhbGVk'; } });
  assert.deepEqual([ok.status, got], [0, [['ferrarolabs/box', 'the-key']]]);
  assert.equal(ok.env.REVIEW_LEVEL_APP_KEY, undefined);
  assert.ok(ok.all.includes('c2VhbGVk') && !ok.all.includes('the-key'));
  const bad = await command(w, {}, { seal: (a) => { throw new Error(`gh said ${a.key}`); } });
  assert.equal(bad.status, 1);
  assert.ok(!bad.all.includes('the-key'));
});

test('in Actions, no key or a wrong App ID stops the run before any call', async () => {
  for (const over of [{ REVIEW_LEVEL_APP_KEY: '' }, { REVIEW_LEVEL_APP_ID: undefined }, { REVIEW_LEVEL_APP_ID: 'x' }]) {
    const w = world();
    w.gh.addRepo('box');
    const r = await command(w, over);
    assert.deepEqual([r.status, w.gh.requests], [1, []]);
    assert.match(r.all, /check the kit-sync environment/);
  }
});

test('a private repo whose key could not be removed is red in the report too, and not named', async () => {
  const w = world();
  w.gh.addRepo('secret-app', { visibility: 'private' });
  w.gh.hook = ({ path }) => (path.includes('/environments/') ? { status: 403 } : null);
  const r = await command(w);
  const res = JSON.parse(r.result);
  assert.equal(r.status, 1);
  assert.ok(res.outcomes.some(report.isRed));
  const body = report.issueBody(res, { runUrl: 'u', now: 'n' });
  assert.match(body, /1 repo\(s\) need a look[\s\S]*private, no check: 1 opened, 1 protection failed: environment \(403\)/);
  assert.match(body, /--show-private/);
  assert.ok(!body.includes('secret-app') && !r.result.includes('secret-app'));
});

// The real gh, against a stand-in for GitHub: what it calls, and what it prints.
const noGh = spawnSync('gh', ['--version']).status !== 0;
function realSeal(status) {
  const { publicKey } = crypto.generateKeyPairSync('x25519');
  const key = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
  const calls = [];
  const server = http.createServer((q, s) => {
    calls.push(`${q.method} ${new URL(q.url, 'http://x').pathname}`);
    s.writeHead(status, { 'content-type': 'application/json' });
    s.end(JSON.stringify(status === 200 ? { key_id: 'k1', key } : { message: 'API rate limit exceeded' }));
  });
  const code = `
    const cp = require('node:child_process'); const real = cp.spawnSync;
    cp.spawnSync = (c, a, o) => real(c, a, { ...o, env: { ...o.env, HTTP_PROXY: process.env.FAKE, GH_HOST: 'github.localhost' } });
    const { sealWithGh } = require('./protect');
    try { console.log(JSON.stringify({ text: sealWithGh({ repo: 'ferrarolabs/box', key: 'marker-key-long-enough\\n', token: 't' }) })); }
    catch (e) { console.log(JSON.stringify({ name: e.name, limited: e.limited })); }`;
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const p = spawn('node', ['-e', code], { cwd: __dirname, env: { PATH: process.env.PATH, HOME: '/nonexistent', FAKE: `http://127.0.0.1:${server.address().port}` } });
      let out = '';
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { out += d; });
      p.on('close', () => { server.close(); resolve({ calls, out, ...JSON.parse(out) }); });
    });
  });
}

test('gh --no-store reads the public key, writes nothing, and prints a sealed box of the key', { skip: noGh && 'no gh here' }, async () => {
  const r = await realSeal(200);
  assert.deepEqual(r.calls, ['GET /repos/ferrarolabs/box/environments/review-level/secrets/public-key']);
  assert.equal(Buffer.from(r.text, 'base64').length, 48 + 'marker-key-long-enough'.length);
});

test('gh stopped by the rate limit stops the run, and its message stays inside', { skip: noGh && 'no gh here' }, async () => {
  const r = await realSeal(403);
  assert.deepEqual([r.name, r.limited], ['ApiError', true]);
  assert.ok(!r.out.includes('exceeded'));
});
