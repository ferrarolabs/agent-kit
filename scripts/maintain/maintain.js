#!/usr/bin/env node
// The maintenance job (ADR 0042): keeps every issue of the org tidy, with nobody touching a field.
//
//   node scripts/maintain/maintain.js
//
// It writes only in Actions, on main, with MAINTAIN_WRITE=true. Anywhere else it shows what it would change.
// GH_TOKEN: the org token. GITHUB_TOKEN: the run's own, to see whether the board sync is running.
// Exit 0: done, stopped for the sync, or an error already reported. Exit 1: a new error.
// This log is public: no private repo's name, no title, no error text from GitHub.
'use strict';
const fs = require('node:fs');
const { createApi } = require('../lib/api');
const { planChanges, ancestorsOf, isOpen, WRITABLE } = require('./plan');
const { readSnapshot, readFieldIds } = require('./snapshot');
const { summary, reportLines, reportBody, isReport, TITLE } = require('./summary');

const OWNER = 'ferrarolabs';
const HOME = 'agent-kit'; // where the guarded workflow runs, and errors about unreadable repos go
// Changes tried in one run; the next goes on. It keeps a run under its timeout, and the guard's calls, one per
// write, under the 1,000 an hour a workflow's own token has.
const MAX_WRITES = 150;

class Stop extends Error {}

const canWrite = (env) => env.GITHUB_ACTIONS === 'true' && env.GITHUB_REF === 'refs/heads/main' && env.MAINTAIN_WRITE === 'true';

function configError(config, now) {
  const since = Date.parse(config.since);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(config.since || '') || Number.isNaN(since)) return 'config.json: since must be a UTC time like 2026-01-31T08:00:00Z';
  if (since > now) return 'config.json: since is in the future';
  if (typeof config.containers !== 'boolean') return 'config.json: containers must be true or false';
  if (!/^[\w.-]+\.yml$/.test(config.guard || '')) return 'config.json: guard must be a workflow file name';
  return null;
}

// A run of the guarded workflow that isn't over. On a branch, one that waits for the owner's approval, or behind
// one that does, isn't running, and could wait for days.
const isBusy = (run) => run.status !== 'completed' && !(['waiting', 'pending'].includes(run.status) && run.head_branch !== 'main');

async function run({ api, ownApi, config, now = Date.now, write = false, runUrl = null, facts = [] }) {
  const started = now();
  const bad = configError(config, started);
  if (bad) throw new Error(bad);
  const result = { owner: OWNER, dry: !write, repos: new Map(), issues: new Map(), changes: [], problems: [], skipped: [], stopped: null, facts, red: false };
  let tried = 0;

  const guard = async () => {
    const { workflow_runs: runs } = await ownApi('GET', `repos/${OWNER}/${HOME}/actions/workflows/${config.guard}/runs?per_page=30`);
    if (runs.some(isBusy)) throw new Stop('the board sync is running or about to. The next run goes on.');
  };
  // Every write of the job goes through here, except the comment that follows a close or a reopen.
  const send = async (method, path, body) => {
    await guard();
    return api(method, `repos/${OWNER}/${path}`, body);
  };
  const at = (i) => `${i.repo}/issues/${i.number}`;
  // Not guarded: the state is already written, and without its comment nobody would know why.
  const comment = (i, text) => api('POST', `repos/${OWNER}/${at(i)}/comments`, { body: `**Maintenance job:** ${text}${runUrl ? ` ([run](${runUrl}))` : ''}` });

  let ids;
  const setField = (i, field, value) => {
    if (field === 'stage' && !WRITABLE.includes(value)) throw new Error(`the job never writes Stage ${value}`);
    if (value === null) return send('DELETE', `${at(i)}/issue-field-values/${ids[field]}`);
    return send('POST', `${at(i)}/issue-field-values`, { issue_field_values: [{ field_id: ids[field], value }] });
  };

  // Does one change, and lists it as soon as it is written. Returns false when the issue moved meanwhile: the next
  // run sees it as it is.
  const apply = async (c, issues) => {
    const i = issues.get(c.key);
    if (c.kind === 'stage' && c.to === 'Done') {
      const live = await api('GET', `repos/${OWNER}/${at(i)}`);
      if (live.state !== 'closed') return false;
    }
    if (c.kind === 'stage' || c.kind === 'date') await setField(i, c.field, c.to);
    if (c.kind === 'move') {
      const ref = c.after ? { after_id: issues.get(c.after).id } : { before_id: issues.get(c.before).id };
      await send('PATCH', `${at(i)}/sub_issues/priority`, { sub_issue_id: issues.get(c.child).id, ...ref });
    }
    if (c.kind === 'close' || c.kind === 'reopen') {
      const live = await api('GET', `repos/${OWNER}/${at(i)}/sub_issues?per_page=100`);
      const open = live.filter(isOpen).length;
      if (live.length !== i.children.length || (c.kind === 'close' ? open > 0 : open === 0)) return false;
      // The state first: a comment that fails is lost, not repeated at every run.
      await send('PATCH', at(i), c.kind === 'close' ? { state: 'closed', state_reason: c.reason } : { state: 'open' });
      result.changes.push(c);
      if (c.kind === 'close') {
        await comment(i, `every sub-issue is closed: ${c.done} completed, ${c.discarded} not planned or duplicate. So this is closed too.`);
      } else {
        const child = issues.get(c.child);
        await comment(i, `${child.repo === i.repo ? `#${child.number}` : 'a sub-issue in another repo'} was reopened or added after this closed. So this is open again.`);
      }
    } else result.changes.push(c);
    return true;
  };

  try {
    if (write) await guard();
    ids = await readFieldIds(api, OWNER);
    const snapshot = await readSnapshot(api, OWNER, isReport);
    Object.assign(result, { repos: snapshot.repos, issues: snapshot.issues, problems: snapshot.problems });
    const planned = planChanges(snapshot.issues, { now: started, since: config.since, containers: config.containers });
    if (!write) result.changes = planned;
    else {
      const blocked = new Set(); // what failed or moved, and everything above it
      const denied = new Set(); // repos that refuse a write: the token doesn't cover them
      const block = (key) => { blocked.add(key); for (const k of ancestorsOf(snapshot.issues, key)) blocked.add(k); };
      for (const p of snapshot.problems) if (p.key) block(p.key);
      for (const c of planned) {
        const { repo } = snapshot.issues.get(c.key);
        if (denied.has(repo)) block(c.key); // so nothing above it is written as if this had been
        if (blocked.has(c.key)) continue;
        if (tried >= MAX_WRITES) throw new Stop(`${MAX_WRITES} changes tried, the most for one run. The next run goes on.`);
        tried += 1;
        try {
          if (!await apply(c, snapshot.issues)) {
            result.skipped.push({ key: c.key, why: 'it changed during the run, so it waits for the next one' });
            block(c.key);
          }
        } catch (e) {
          if (e instanceof Stop || e.limited || !('status' in e)) throw e;
          block(c.key);
          if (e.status === 403) {
            denied.add(repo);
            result.problems.push({ repo, key: null, what: NO_WRITE, status: 403 });
          } else result.problems.push({ repo, key: c.key, what: `${WHAT[c.kind]} failed`, status: e.status });
        }
      }
      result.red = await report(result, snapshot, send, ids);
    }
  } catch (e) {
    if (e instanceof Stop) {
      result.stopped = e.message;
      // Not reported on an issue yet, so say it here.
      if (result.problems.length) result.red = true;
    } else {
      result.red = true;
      result.stopped = e.limited ? 'GitHub\'s rate limit was reached' : 'status' in e ? `${e.message}, so nothing else was done` : `${e.name} in the job itself: ${e.message}`;
    }
  }
  if (!write && result.problems.length) result.red = true;
  return { ...result, calls: api.calls + ownApi.calls, writes: api.writes, seconds: Math.round((now() - started) / 1000) };
}

const WHAT = { stage: 'writing Stage', date: 'writing a date', close: 'closing it', reopen: 'reopening it', move: 'sorting its sub-issues' };

const NO_WRITE = 'its issues can\'t be changed';

// One open issue per repo that has something wrong, in that repo. Returns true when an error is new.
async function report(result, { repos, issues, reports }, send, ids) {
  // A repo that can't be read or written has nowhere to report: HOME says so, without a private repo's name.
  const atHome = (p) => ({ ...p, repo: HOME, what: `${repos.get(p.repo).public ? p.repo : 'a private repo'}: ${p.what}` });
  const problems = result.problems.map((p) => (!p.key && p.repo !== HOME ? atHome(p) : p));
  let red = false;
  // HOME last, so it can still take what the others refuse.
  for (const repo of [...repos.keys()].sort((a, b) => (a === HOME) - (b === HOME))) {
    if (repos.get(repo).unread) {
      if (repo === HOME) red = true;
      continue;
    }
    const { errors, all } = reportLines(repo, { problems, issues });
    const open = reports.get(repo);
    const before = open ? open.body.split('\n') : [];
    try {
      if (!all.length) {
        if (!open) continue;
        await send('POST', `${repo}/issues/${open.number}/comments`, { body: 'Nothing is left to do, so the job closes this.' });
        await send('PATCH', `${repo}/issues/${open.number}`, { state: 'closed', state_reason: 'completed' });
      } else if (!open) {
        const issue = await send('POST', `${repo}/issues`, { title: TITLE, body: reportBody(all, OWNER) });
        // `Asking` puts it in the owner's "Needs me". Only on this issue, which is the job's own.
        await send('POST', `${repo}/issues/${issue.number}/issue-field-values`, { issue_field_values: [{ field_id: ids.stage, value: 'Asking' }] });
      } else if (reportBody(all, OWNER) !== open.body) {
        await send('PATCH', `${repo}/issues/${open.number}`, { body: reportBody(all, OWNER) });
      }
      if (errors.some((line) => !before.includes(line))) red = true;
    } catch (e) {
      if (e instanceof Stop || e.limited || !('status' in e)) throw e;
      if (e.status === 403 && repo !== HOME) problems.push(atHome({ repo, key: null, what: NO_WRITE, status: 403 }));
      else red = true; // nobody would hear of it otherwise
    }
  }
  return red;
}

async function main(env) {
  const config = require('./config.json');
  const write = canWrite(env);
  const api = createApi({ token: env.GH_TOKEN, readOnly: !write, agent: 'maintenance-job' });
  const ownApi = createApi({ token: env.GITHUB_TOKEN, readOnly: true, agent: 'maintenance-job' });
  const facts = [];
  if (!write && env.GITHUB_ACTIONS) {
    const { resources: { core } } = await api('GET', 'rate_limit');
    facts.push(`The token's limit: ${core.limit} calls an hour, ${core.remaining} left.`);
  }
  const runUrl = env.GITHUB_RUN_ID ? `https://github.com/${OWNER}/${HOME}/actions/runs/${env.GITHUB_RUN_ID}` : null;
  const result = await run({ api, ownApi, config, write, runUrl, facts });
  if (!write) {
    const priv = [...result.repos.values()].filter((r) => !r.public).length;
    result.facts.push(`Repos read: ${result.repos.size - priv} public, ${priv} private.`);
  }
  const text = summary(result);
  console.log(text);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, text);
  if (result.red) {
    console.log('::error::The maintenance job has a new error: see the run\'s summary');
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main(process.env).catch((e) => {
    console.log(`::error::${e.name}: ${e.message}`);
    process.exitCode = 1;
  });
}

module.exports = { run, canWrite, configError, isBusy, OWNER, HOME, MAX_WRITES };
