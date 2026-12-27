#!/usr/bin/env node
// The kit sync (ADR 0036, ADR 0039): one PR in every repo whose `harness` property is `agentic` and whose
// kit files differ from agent-kit's, into that repo's default branch. It also protects that branch and
// sets up the Review level check (protect.js, ADR 0040). Run by kit-sync.yml, as the App `ferrarolabs-agent`.
//
//   node sync.js [--dry-run] [--out results.json] [--show-private]
//
// Outside Actions it only does dry runs. Exit 1 when a repo was skipped for a reason that needs a look.
// It prints no API error, no path of a repo and no stack message: this log is public (R10).
'use strict';
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { createApi } = require('../lib/api');
const { loadKit, gitHistory, decode } = require('./kit');
const { planRepo, LOCK, SETTINGS, CLAUDE } = require('./plan');
const { REPO: SOURCE, isRed, lines } = require('./report');
const { isDryRun } = require('./mode');
const { protect, removeEnvironment, sealWithGh, SECRET, VARIABLE } = require('./protect');

const ORG = 'ferrarolabs';
// Repos match these two to know the sync's PR (jamly's Requirements check does): a rename breaks them.
const BRANCH = 'kit-sync';
const BOT = 'ferrarolabs-agent[bot]';
const COMMITTERS = ['web-flow', BOT];
const DEADLINE_MS = 20 * 60 * 1000;
const HASH_LINE = /^kit-sync-content: ([0-9a-f]{64})\r?$/m;
const hashIn = (text) => String(text || '').match(HASH_LINE)?.[1] ?? null;

class Skip extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

// ---- What the PR says

const code = (s) => `\`${String(s).replace(/[`\r\n]/g, "'")}\``;

function prBody(plan, kit) {
  const verb = { add: 'added', update: 'updated', delete: 'deleted, the kit no longer has it' };
  const parts = [
    `The files of [agent-kit](https://github.com/${SOURCE}) at [\`${kit.sha.slice(0, 7)}\`](https://github.com/${SOURCE}/commit/${kit.sha}).`,
    '**This branch is rewritten by the sync.** To change a kit file, change it in agent-kit. To refuse this PR, close it: it comes back only when what it proposes changes.',
    `## Files\n${plan.changes.map((c) => `- ${code(c.path)}: ${verb[c.action]}`).join('\n')}`,
  ];
  if (plan.removed.length) {
    parts.push(`## Settings entries removed\nThe kit gave these and no longer has them.\n${plan.removed.map((r) => `- ${code(r.id)}: ${code(JSON.stringify(r.entry))}`).join('\n')}`);
  }
  if (plan.slots.length) {
    parts.push(`## To fill in, after the merge\nValues left open in ${code(CLAUDE)}:\n${plan.slots.map((s) => `- ${code(s)}`).join('\n')}`);
  }
  parts.push(`kit-sync-content: ${plan.hash}`);
  return parts.join('\n\n');
}

const title = (kit) => `Sync the kit from agent-kit ${kit.sha.slice(0, 7)}`;

// ---- One repo

async function snapshot(api, name, ref) {
  let res;
  try {
    res = await api('GET', `repos/${ORG}/${name}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  } catch (e) {
    if (e.status === 409) throw new Skip('empty');
    if ((e.status === 403 || e.status === 404) && !e.limited) throw new Skip('unreadable');
    throw e;
  }
  if (res.truncated) throw new Skip('truncated');
  const tree = new Map(res.tree.map((t) => [t.path, { mode: t.mode, type: t.type, sha: t.sha }]));
  const text = async (path) => {
    const entry = tree.get(path);
    if (!entry || entry.type !== 'blob') return null;
    const blob = await api('GET', `repos/${ORG}/${name}/git/blobs/${entry.sha}`);
    return decode(Buffer.from(blob.content, 'base64')) ?? undefined;
  };
  return { sha: res.sha, tree, texts: { lock: await text(LOCK), settings: await text(SETTINGS), claude: await text(CLAUDE) } };
}

// GitHub signs a commit an App makes through the API, as its own committer, `web-flow`. The author alone
// is free text: a person can sign, with their own key, a commit that names the App as its author.
// Not a wall: see ADR 0039 for what a determined writer can still do, and why the review is the backstop.
async function appCommit(api, name, sha) {
  const c = await api('GET', `repos/${ORG}/${name}/commits/${sha}`);
  return c.commit.verification?.verified === true && c.author?.login === BOT && COMMITTERS.includes(c.committer?.login) ? c.commit.message : null;
}

const byApp = (pr) => pr.user?.login === BOT;
const say = (api, name, number, body) => api('POST', `repos/${ORG}/${name}/issues/${number}/comments`, { body });

// The body loses its hash: a PR the sync closed was not refused by anyone, so it must never read as declined.
async function closePr(api, name, pr, why) {
  await api('PATCH', `repos/${ORG}/${name}/pulls/${pr.number}`, { state: 'closed', body: String(pr.body || '').replace(HASH_LINE, 'Closed by the sync.') });
  await say(api, name, pr.number, why);
}

async function branchHead(api, name) {
  try {
    return (await api('GET', `repos/${ORG}/${name}/git/ref/heads/${BRANCH}`)).object.sha;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

async function push(api, name, { base, plan, kit, exists }) {
  const tree = await api('POST', `repos/${ORG}/${name}/git/trees`, {
    base_tree: base.commit.tree.sha,
    tree: plan.changes.map((c) => ({ path: c.path, mode: c.mode, type: 'blob', ...(c.action === 'delete' ? { sha: null } : { content: c.text }) })),
  });
  const commit = await api('POST', `repos/${ORG}/${name}/git/commits`, {
    message: `${title(kit)}\n\nkit-sync-content: ${plan.hash}`, tree: tree.sha, parents: [base.sha],
  });
  if (exists) await api('PATCH', `repos/${ORG}/${name}/git/refs/heads/${BRANCH}`, { sha: commit.sha, force: true });
  else await api('POST', `repos/${ORG}/${name}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha: commit.sha });
}

// What to do with a plan, given the repo's latest sync PRs. Reads only.
async function decide(api, name, branch, plan, prs) {
  const open = prs.find((p) => p.state === 'open');
  if (!plan.hash) return { act: open && byApp(open) ? 'close' : 'none', status: 'up to date', open };
  if (open && !byApp(open)) throw new Skip('foreignBranch');
  if (open) {
    const message = await appCommit(api, name, open.head.sha);
    const same = hashIn(message) === plan.hash && open.base.ref === branch;
    // The branch moved and the PR's text didn't: a run died between the two.
    if (same && hashIn(open.body) !== plan.hash) return { act: 'describe', status: 'updated', open };
    return same ? { act: 'none', status: 'up to date', open, waiting: true } : { act: 'update', status: 'updated', open, foreign: message === null ? open.head.sha : null, told: open.number };
  }
  const last = prs.find(byApp);
  if (last && !last.merged_at && hashIn(last.body) === plan.hash) return { act: 'none', status: 'declined', open: last };
  const head = await branchHead(api, name);
  const foreign = head && (await appCommit(api, name, head)) === null ? head : null;
  const from = prs.find((p) => byApp(p) && p.head.sha === head);
  if (foreign && !from) throw new Skip('foreignBranch');
  return { act: 'open', status: 'opened', exists: head !== null, foreign, told: from?.number };
}

async function syncRepo(ctx, repo) {
  const { api, kit, history, dry } = ctx;
  const { name, default_branch: branch } = repo;
  if (!branch) throw new Skip('empty');
  const planOf = async (ref) => {
    const snap = await snapshot(api, name, ref);
    const plan = planRepo({ kit, tree: snap.tree, texts: snap.texts, history });
    if (plan.skip) throw new Skip(plan.skip);
    return { snap, plan };
  };
  let { snap, plan } = await planOf(branch);
  const prs = await api('GET', `repos/${ORG}/${name}/pulls?state=all&head=${ORG}:${BRANCH}&sort=created&direction=desc&per_page=10`);
  let todo = await decide(api, name, branch, plan, prs);
  let base = null;
  if (!dry && (todo.act === 'open' || todo.act === 'update')) {
    // The branch may have moved since its tree was read: propose against the commit the PR starts from.
    base = await api('GET', `repos/${ORG}/${name}/commits/${encodeURIComponent(branch)}`);
    if (![base.sha, base.commit.tree.sha].includes(snap.sha)) {
      ({ snap, plan } = await planOf(base.sha));
      todo = await decide(api, name, branch, plan, prs);
    }
  }
  const done = { status: todo.status, waiting: todo.waiting, url: todo.open?.html_url, slots: plan.slots.length };
  if (dry || todo.act === 'none') return done;
  if (todo.act === 'close') {
    await closePr(api, name, todo.open, `\`${branch}\` is up to date with the kit, so this PR has nothing left to bring. Closed by the kit sync.`);
    return done;
  }
  // The branch first, then the PR: a run that dies in between is repaired by the next one.
  const body = prBody(plan, kit);
  // Named before it is replaced: after, a run that dies would leave nobody told.
  if (todo.foreign) {
    await say(api, name, todo.told, `The branch holds a commit the sync didn't make, ${todo.foreign}. It is being replaced: this branch is rewritten by the sync. Make the change in agent-kit, or in a branch of your own.`);
  }
  if (todo.act === 'open') {
    await push(api, name, { base, plan, kit, exists: todo.exists });
    const pr = await api('POST', `repos/${ORG}/${name}/pulls`, { title: title(kit), head: BRANCH, base: branch, body });
    return { ...done, url: pr.html_url };
  }
  if (todo.act === 'update') await push(api, name, { base, plan, kit, exists: true });
  await api('PATCH', `repos/${ORG}/${name}/pulls/${todo.open.number}`, { title: title(kit), body, base: branch });
  return done;
}

// ---- The run

async function listRepos(api) {
  const repos = [];
  for (let page = 1; ; page++) {
    const list = await api('GET', `orgs/${ORG}/repos?per_page=100&page=${page}`);
    repos.push(...list);
    if (list.length < 100) return repos;
  }
}

// The list carries each repo's properties. Where it doesn't, ask the repo: a missing answer must never
// read as "not agentic", which would close its PR.
async function harnessOf(api, repo) {
  if (repo.custom_properties) return repo.custom_properties.harness ?? null;
  const values = await api('GET', `repos/${ORG}/${repo.name}/properties/values`);
  return values.find((v) => v.property_name === 'harness')?.value ?? null;
}

// Only file names and lines of this folder: a message could hold a private repo's name.
const frames = (e) => (String(e.stack).match(/kit-sync\/[\w-]+\.js:\d+/g) || []).slice(0, 4).join(' < ');

async function run({ api, kit, history, app = null, dry = false, now = Date.now, log = console.log }) {
  const start = now();
  const repos = (await listRepos(api)).filter((r) => r.name !== SOURCE.split('/')[1]);
  const q = `org:${ORG} is:pr is:open head:${BRANCH} author:app/${BOT.replace('[bot]', '')}`;
  const found = (await api('GET', `search/issues?q=${encodeURIComponent(q)}&per_page=100`)).items.filter(byApp);
  const openIn = new Map(found.map((i) => [i.repository_url.split('/').pop(), i]));
  const outcomes = [];
  let stop = null;
  const visit = async (name, visibility, work) => {
    let o;
    const seen = {}; // what is known even if the files' half fails
    if (!stop && now() - start >= DEADLINE_MS) stop = 'notReached';
    try {
      if (stop) throw new Skip(stop);
      o = await work(seen);
    } catch (e) {
      let reason = e instanceof Skip ? e.reason : e.name === 'ApiError' ? 'api' : 'internal';
      if (e.limited) reason = stop = 'rateLimited';
      if (reason === 'internal') log(`internal error at ${frames(e)}`);
      o = { status: 'skipped', reason };
    }
    if (o) outcomes.push({ repo: name, visibility: visibility ?? 'unknown', ...seen, ...o });
  };
  for (const repo of repos) {
    await visit(repo.name, repo.visibility, async (seen) => {
      let harness;
      try {
        harness = await harnessOf(api, repo);
      } catch (e) {
        if ((e.status === 403 || e.status === 404) && !e.limited) throw new Skip('unreadable');
        throw e;
      }
      const pr = openIn.get(repo.name);
      const path = `repos/${ORG}/${repo.name}`;
      const agentic = harness === 'agentic';
      if (!agentic && !pr && repo.archived) return null;
      if (repo.archived) throw new Skip('archived');
      // The key leaves first, whatever happens to the files. An unknown visibility deletes nothing.
      const isPrivate = ['private', 'internal'].includes(repo.visibility);
      if (app && (isPrivate || !agentic)) seen.protection = await removeEnvironment({ api, dry }, path);
      if (!agentic && !pr) return seen.protection?.done.length || seen.protection?.reason ? { status: 'not agentic' } : null;
      if (!agentic) {
        if (!dry) await closePr(api, repo.name, pr, 'This repo\'s `harness` property is no longer `agentic`, so the kit sync closed its PR. The kit\'s files stay as they are.');
        return { status: 'closed', url: pr.html_url };
      }
      if (app && isPrivate) seen.noCheck = true;
      if (app && !isPrivate && repo.visibility !== 'public') seen.protection = { done: [], reason: 'visibility' };
      let guard = app?.id && repo.visibility === 'public' && repo.default_branch;
      if (guard) {
        const fresh = await api('GET', path);
        // Made private since the list was read: the next run removes the key, this one doesn't bring it.
        guard = fresh.visibility === 'public';
        // The queue makes merge commits: where they are off, nothing would merge any more. Only a repo that
        // is still public gets the queue, and only its name may be printed.
        if (guard && fresh.allow_merge_commit === false) throw new Skip('mergeCommits');
        if (!guard) Object.assign(seen, { visibility: fresh.visibility ?? 'unknown', protection: { done: [], reason: 'visibility' } });
      }
      let files, failed;
      try {
        files = await syncRepo({ api, kit, history, dry }, repo);
      } catch (e) {
        // Files that can't be synced don't leave the branch open. An empty repo is left alone: with the
        // ruleset nobody could push its first commit.
        if (!guard || e.limited || e.reason === 'empty') throw e;
        failed = e;
      }
      if (guard) seen.protection = await protect({ api, dry, app }, path, repo.default_branch);
      if (failed) throw failed;
      return files;
    });
  }
  // A PR in a repo the list doesn't show: the App can't read it any more.
  for (const name of openIn.keys()) {
    if (!repos.some((r) => r.name === name)) await visit(name, null, async () => { throw new Skip('unreadable'); });
  }
  return { dry, outcomes, kit: kit.sha, hash: kit.hash };
}

// A dry run also proves the App can read `harness` and a repo's environments (issue 230, issue 232 R13).
async function probe(api) {
  const repo = (await listRepos(api)).find((r) => r.visibility === 'public' && !r.archived && r.name !== SOURCE.split('/')[1]);
  if (!repo) return 'Access check: no other public repo to read.';
  const status = async (path) => {
    try {
      await api('GET', `repos/${ORG}/${repo.name}/${path}`);
      return 200;
    } catch (e) {
      return e.status ?? 'an error';
    }
  };
  return `Access check on \`${repo.name}\`: \`harness\` ${await status('properties/values')}, environments ${await status('environments')}.`;
}

async function main(argv, env, deps = {}) {
  const log = deps.log || console.log;
  const showPrivate = argv.includes('--show-private');
  if (showPrivate && env.GITHUB_ACTIONS) {
    log('::error::--show-private prints private names: it never runs in Actions');
    return 1;
  }
  const dry = isDryRun(argv, env);
  if (dry && !argv.includes('--dry-run') && !env.GITHUB_ACTIONS) log('outside Actions: a dry run');
  const token = env.GH_TOKEN || (env.GITHUB_ACTIONS ? '' : execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim());
  if (!token) {
    log('::error::no App token: is the job in the kit-sync environment?');
    return 1;
  }
  // Out of the environment at once: from here on the key is in one closure, and reaches `gh` on stdin only.
  const { [SECRET]: key, [VARIABLE]: id } = env;
  delete env[SECRET];
  if (env.GITHUB_ACTIONS && !(key && /^[1-9]\d*$/.test(id || ''))) {
    log(`::error::no ${SECRET}, or ${VARIABLE} is not a number: check the kit-sync environment`);
    return 1;
  }
  if (!id) log(`no ${VARIABLE}: how public repos are protected is not checked`);
  const seal = deps.seal || sealWithGh;
  const app = { id: Number(id) || null, seal: (repo) => seal({ repo, key, token }) };
  const api = createApi({ token, readOnly: dry, ...deps });
  const kit = (deps.loadKit || loadKit)();
  const result = await run({ api, kit, history: (deps.gitHistory || gitHistory)(), app, dry, now: deps.now, log });
  if (dry) result.probe = await probe(api);
  result.calls = api.calls;
  log(`agent-kit ${kit.sha.slice(0, 7)}, ${api.calls} API calls${dry ? ', dry run: nothing was written' : ''}`);
  lines(result.outcomes, { dry, showPrivate }).forEach((l) => log(l));
  if (result.probe) log(result.probe);
  const out = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : null;
  if (out) {
    const outcomes = result.outcomes.map((o) => (o.visibility === 'public' ? o : { visibility: 'private', status: o.status, reason: o.reason, noCheck: o.noCheck, protection: o.protection }));
    fs.writeFileSync(out, JSON.stringify({ ...result, outcomes }));
  }
  return result.outcomes.some(isRed) ? 1 : 0;
}

if (require.main === module) {
  main(process.argv.slice(2), process.env).then((status) => { process.exitCode = status; }).catch((e) => {
    // The kit's own errors name only agent-kit's files; anything else is reduced to where it happened.
    const kitError = String(e.message).startsWith('the kit manifest has errors');
    console.log(`::error::kit sync: ${kitError || e.name === 'ApiError' ? e.message.replace(/\n/g, '%0A') : `failed at ${frames(e)}`}`);
    process.exitCode = 1;
  });
}

module.exports = { main, run, prBody, hashIn, ORG, BRANCH, BOT, DEADLINE_MS };
