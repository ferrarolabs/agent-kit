// What the kit sync sets up in a repo besides its files (issue 233, ADR 0040): the ruleset on the default
// branch, and the `review-level` environment that holds the App's key. Private repos get neither, because
// GitHub Free can't protect them, and lose the environment if they have one.
// It writes no path or GitHub message into an error, like the rest of this folder.
'use strict';
const { spawnSync } = require('node:child_process');
const { ApiError } = require('../lib/api');
const { CHECK_NAME, MAX_GROUP } = require('../review-level/lib');

const RULESET = 'kit: default branch';
const ENVIRONMENT = 'review-level';
const SECRET = 'REVIEW_LEVEL_APP_KEY';
const VARIABLE = 'REVIEW_LEVEL_APP_ID';
const RECENT = 10; // merged PRs looked at for a first pass of the check
const MAX_PAGES = 3;

// ---- The ruleset

const requiredCheck = (appId) => ({ context: CHECK_NAME, integration_id: appId });

function wantedRuleset({ appId, required }) {
  return {
    name: RULESET, target: 'branch', enforcement: 'active',
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    bypass_actors: [{ actor_type: 'OrganizationAdmin', bypass_mode: 'always' }],
    rules: [
      {
        type: 'pull_request',
        parameters: {
          required_approving_review_count: 0, dismiss_stale_reviews_on_push: false, require_code_owner_review: false,
          require_last_push_approval: false, required_review_thread_resolution: false, allowed_merge_methods: ['merge'],
        },
      },
      {
        // The Review level check reads GitHub's merge commits, at most MAX_GROUP of them (ADR 0033).
        type: 'merge_queue',
        parameters: {
          merge_method: 'MERGE', max_entries_to_build: MAX_GROUP, min_entries_to_merge: 1, max_entries_to_merge: MAX_GROUP,
          min_entries_to_merge_wait_minutes: 5, grouping_strategy: 'ALLGREEN', check_response_timeout_minutes: 60,
        },
      },
      ...(required ? [{
        type: 'required_status_checks',
        parameters: { strict_required_status_checks_policy: false, required_status_checks: [requiredCheck(appId)] },
      }] : []),
    ],
  };
}

// Whether `have` is `want`, whatever fields GitHub adds of its own. A list must hold the same entries, in
// any order: one more rule, or one more bypass actor, is a difference.
function matches(want, have) {
  if (Array.isArray(want)) return Array.isArray(have) && have.length === want.length && want.every((w) => have.some((h) => matches(w, h)));
  if (want && typeof want === 'object') return Boolean(have) && typeof have === 'object' && Object.entries(want).every(([k, v]) => matches(v, have[k]));
  return want === have;
}

const requires = (ruleset, appId) => (ruleset?.rules || []).some((r) => r.type === 'required_status_checks'
  && (r.parameters?.required_status_checks || []).some((c) => matches(requiredCheck(appId), c)));

// The heads of the last RECENT PRs merged into the branch, newest first. GitHub can't sort by merge date,
// but a PR is never updated before it is merged: once a page ends before the oldest one kept, no later
// page can hold a newer merge.
async function lastMerged(api, repo, branch) {
  const merged = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const list = await api('GET', `${repo}/pulls?state=closed&base=${encodeURIComponent(branch)}&sort=updated&direction=desc&per_page=100&page=${page}`);
    merged.push(...list.filter((p) => p.merged_at));
    merged.sort((a, b) => b.merged_at.localeCompare(a.merged_at));
    if (list.length < 100 || (merged.length >= RECENT && list.at(-1).updated_at <= merged[RECENT - 1].merged_at)) break;
  }
  return merged.slice(0, RECENT).map((p) => p.head.sha);
}

async function hasPassed(api, repo, branch, appId) {
  for (const sha of await lastMerged(api, repo, branch)) {
    const { check_runs: runs } = await api('GET', `${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(CHECK_NAME)}&app_id=${appId}&filter=all&per_page=100`);
    if (runs.some((r) => r.name === CHECK_NAME && r.app?.id === appId && r.conclusion === 'success')) return true;
  }
  return false;
}

// ---- The environment

async function orNull(call) {
  try {
    return await call;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

const hasOnlyPolicies = (env) => env?.deployment_branch_policy?.custom_branch_policies === true
  && !(env.protection_rules || []).some((r) => r.type === 'required_reviewers' || r.type === 'wait_timer');

// `gh` only encrypts: Node has no libsodium sealed box, and this job installs no package. With --no-store
// it reads the environment's public key, prints the ciphertext and writes nothing (protect.test.js).
function sealWithGh({ repo, key, token }) {
  const { PATH, HOME } = process.env;
  const r = spawnSync('gh', ['secret', 'set', SECRET, '--no-store', '--env', ENVIRONMENT, '--repo', repo], {
    input: key, encoding: 'utf8', timeout: 60_000, env: { PATH, HOME, GH_TOKEN: token, GH_PROMPT_DISABLED: '1' },
  });
  const text = String(r.stdout || '').trim();
  // Never printed: only asked whether it is about the rate limit, which has to stop the run.
  if (r.status !== 0) throw new ApiError('GET', 0, /rate limit/i.test(String(r.stderr)));
  if (!/^[A-Za-z0-9+/]{64,}={0,2}$/.test(text)) throw new ApiError('GET', 0);
  return text;
}

// ---- One repo

// Runs `work`, which names its step as it goes. What GitHub refuses becomes a result, so the files' own
// result still shows. A rate limit goes on up: it stops the run.
async function guarded(work) {
  const out = { done: [] };
  const at = (step) => { out.step = step; };
  try {
    await work(out, at);
    delete out.step;
  } catch (e) {
    if (e.name !== 'ApiError' || e.limited) throw e;
    Object.assign(out, { reason: 'protection', http: e.status });
  }
  return out;
}

async function dropEnvironment({ api, dry }, repo) {
  // 404 is "none". 403 is not: it would hide a key.
  if (!await orNull(api('GET', `${repo}/environments/${ENVIRONMENT}`))) return [];
  if (!dry) await api('DELETE', `${repo}/environments/${ENVIRONMENT}`);
  return ['environmentRemoved'];
}

function removeEnvironment(ctx, repo) {
  return guarded(async (out, at) => {
    at('environment');
    out.done.push(...await dropEnvironment(ctx, repo));
  });
}

function protect({ api, dry, app }, repo, branch) {
  return guarded(async (out, at) => {
    const write = async (...call) => (dry ? null : api(...call));
    at('ruleset');
    const listed = (await api('GET', `${repo}/rulesets?includes_parents=false&per_page=100`)).find((r) => r.name === RULESET);
    const have = listed && await api('GET', `${repo}/rulesets/${listed.id}`);
    const already = requires(have, app.id);
    const required = already || await hasPassed(api, repo, branch, app.id);
    const want = wantedRuleset({ appId: app.id, required });
    // Asked with the check left out when it is new, so a first pass doesn't read as a hand edit.
    const intact = have && matches(wantedRuleset({ appId: app.id, required: already }), have);
    if (!have) await write('POST', `${repo}/rulesets`, want);
    else if (!intact || required !== already) await write('PUT', `${repo}/rulesets/${listed.id}`, want);
    if (!have) out.done.push('rulesetCreated');
    else if (!intact) out.done.push('rulesetPutBack');
    if (required !== already) out.done.push('levelRequired');
    if (!required) out.done.push('levelNotYet');

    at('environment');
    const path = `${repo}/environments/${ENVIRONMENT}`;
    // From here on the branch is protected: any failure above has already left.
    // A policy's name is a pattern: one that isn't literal could let another branch reach the key.
    if (/[*?[\]{}\\]/.test(branch)) {
      out.done.push(...await dropEnvironment({ api, dry }, repo)); // it may still let in the branch's old name
      out.reason = 'globBranch';
      return;
    }
    const env = await orNull(api('GET', path));
    let changed = !hasOnlyPolicies(env);
    if (changed) {
      await write('PUT', path, { wait_timer: 0, prevent_self_review: false, reviewers: null, deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } });
    }
    at('branch policy');
    // A dry run has no environment to ask about, or one whose policies GitHub doesn't list yet.
    const found = dry && changed ? { total_count: 0, branch_policies: [] } : await api('GET', `${path}/deployment-branch-policies?per_page=100`);
    const ours = found.branch_policies.find((p) => p.type === 'branch' && p.name === branch);
    const extra = found.branch_policies.filter((p) => p !== ours);
    if (!ours) await write('POST', `${path}/deployment-branch-policies`, { name: branch, type: 'branch' });
    for (const p of extra) await write('DELETE', `${path}/deployment-branch-policies/${p.id}`);
    if (found.total_count > found.branch_policies.length) throw new ApiError('GET', 200); // more than a page: the next run goes on
    changed ||= !ours || extra.length > 0;
    if (changed) out.done.push('environmentSet');
    at('variable');
    const variable = dry && !env ? null : await orNull(api('GET', `${path}/variables/${VARIABLE}`));
    if (!variable) await write('POST', `${path}/variables`, { name: VARIABLE, value: String(app.id) });
    else if (variable.value !== String(app.id)) await write('PATCH', `${path}/variables/${VARIABLE}`, { name: VARIABLE, value: String(app.id) });
    if (dry) return;
    // A secret can't be read back, so it is written every time. Last: by now only the default branch gets it.
    at('secret');
    api.calls += 1; // the read `gh` makes
    const encrypted = app.seal(repo.replace(/^repos\//, ''));
    const { key_id: keyId } = await api('GET', `${path}/secrets/public-key`);
    await api('PUT', `${path}/secrets/${SECRET}`, { encrypted_value: encrypted, key_id: keyId });
  });
}

module.exports = { RULESET, ENVIRONMENT, SECRET, VARIABLE, wantedRuleset, matches, protect, removeEnvironment, sealWithGh };
