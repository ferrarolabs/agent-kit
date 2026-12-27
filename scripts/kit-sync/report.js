#!/usr/bin/env node
// Renders what a run did, and keeps the one `Kit sync report` issue in agent-kit up to date (issue 232, R10).
//
//   node report.js --check          before the sync: writes skip=true|false to $GITHUB_OUTPUT (R11)
//   node report.js <results.json>   after it, whatever happened: job summary, then the issue
//
// agent-kit is public: a repo is named only when GitHub said it is public. Runs with the job's own
// GITHUB_TOKEN, never the App's.
'use strict';
const fs = require('node:fs');
const { createApi } = require('../lib/api');
const { isDryRun } = require('./mode');

const REPO = 'ferrarolabs/agent-kit';
const TITLE = 'Kit sync report';
const MARKER = '<!-- kit-sync-report -->';
const AUTHOR = 'github-actions[bot]';
const SHOW_PRIVATE = 'node scripts/kit-sync/sync.js --dry-run --show-private';
const GUIDE = 'https://github.com/ferrarolabs/agent-kit/blob/main/docs/guides/kit-sync.md';

// Every reason a repo can be skipped for. `red` ends the run red, so it is noticed (R9).
const REASONS = {
  archived: { text: 'archived', red: false },
  empty: { text: 'empty, no default branch yet', red: false },
  unreadable: { text: "the App can't read it", red: true },
  foreignBranch: { text: 'kit-sync branch not made by the App', red: true },
  settings: { text: 'invalid .claude/settings.json', red: true },
  lock: { text: 'invalid .claude/kit-sync.lock', red: true },
  lockCommit: { text: ".claude/kit-sync.lock names a commit that isn't in agent-kit's main", red: true },
  symlink: { text: 'CLAUDE.md, the settings or the lock is a symlink', red: true },
  notText: { text: 'CLAUDE.md, the settings or the lock is not UTF-8', red: true },
  conflict: { text: 'a file stands where the kit needs a folder, or the reverse', red: true },
  truncated: { text: 'too many files for one tree call', red: true },
  rateLimited: { text: 'rate limited', red: true },
  notReached: { text: 'not reached, the run was out of time', red: true },
  api: { text: 'GitHub refused a call', red: true },
  internal: { text: 'the sync itself failed', red: true },
  mergeCommits: { text: 'merge commits off', red: true },
};
// The same for protection (protect.js), which has a result of its own next to the files'.
const UNPROTECTED = {
  protection: (p) => `protection failed: ${p.step} (${p.http || 'no answer'})`,
  globBranch: () => 'no key: the default branch\'s name holds a glob character',
  visibility: () => 'not protected: GitHub didn\'t say if the repo is public, or it changed during the run',
};
// key: [done, in a dry run]
const DONE = {
  rulesetCreated: ['ruleset created', 'would create the ruleset'],
  rulesetPutBack: ['ruleset put back', 'would put the ruleset back'],
  levelRequired: ['Review level now required', 'would require Review level'],
  levelNotYet: ['Review level not required yet: no PR has passed it', 'Review level not required yet: no PR has passed it'],
  environmentSet: ['review-level environment set up', 'would set up the review-level environment'],
  environmentRemoved: ['review-level environment removed', 'would remove the review-level environment'],
};
const UNREACHED = ['rateLimited', 'notReached'];
const DRY = { opened: 'would open', updated: 'would update', closed: 'would close' };

const isRed = (o) => Boolean((o.status === 'skipped' && REASONS[o.reason].red) || o.protection?.reason);
const protectionText = (p, dry) => (p ? [...p.done.map((k) => DONE[k][dry ? 1 : 0]), ...(p.reason ? [UNPROTECTED[p.reason](p)] : [])] : []);
const statusText = (o, dry) => {
  if (o.status === 'skipped') return `skipped: ${REASONS[o.reason].text}`;
  return (dry && DRY[o.status]) || o.status;
};

// An outcome is { repo, visibility, status, reason?, url?, slots? }. Anything not surely public is a count.
function lines(outcomes, { dry = false, showPrivate = false } = {}) {
  const named = (o) => showPrivate || o.visibility === 'public';
  const out = outcomes.filter(named).map((o) => {
    const slots = o.slots ? ` · CLAUDE.md has ${o.slots} value(s) to fill in` : '';
    return `- \`${o.repo}\`: ${statusText(o, dry)}${o.url ? ` ([PR](${o.url})${o.waiting ? ' waiting for a merge' : ''})` : ''}${slots}${protectionText(o.protection, dry).map((t) => ` · ${t}`).join('')}`;
  }).sort();
  // Agentic private repos are apart: GitHub Free can't protect them, so nothing checks their Review level.
  for (const [label, group] of [['private', (o) => !o.noCheck], ['private, no check', (o) => o.noCheck]]) {
    const counts = new Map();
    for (const o of outcomes.filter((x) => !named(x) && group(x))) {
      const s = o.status === 'skipped' ? `skipped (${REASONS[o.reason].text})` : statusText(o, dry);
      for (const t of [s, ...protectionText(o.protection, dry)]) counts.set(t, (counts.get(t) || 0) + 1);
    }
    if (counts.size) out.push(`- ${label}: ${[...counts].sort().map(([s, n]) => `${n} ${s}`).join(', ')}`);
  }
  return out;
}

// result: { dry, outcomes, calls, kit, probe? }, or null when the sync died before writing it.
function render(result, { runUrl, now }) {
  const head = (text) => `**${text}** · ${now} · [run](${runUrl})`;
  if (!result) return `${head('Failed before it finished')}\n\nNothing below this line is known. Open the run's log. If *mint the App token* failed, the App lacks a permission: [what to check](${GUIDE}#when-the-run-fails-before-it-finishes).`;
  const { outcomes, dry, calls, kit } = result;
  const red = outcomes.filter(isRed).length;
  const parts = [head(red ? `${red} repo(s) need a look` : 'All good') + ` · agent-kit \`${kit.slice(0, 7)}\` · ${calls} API calls`];
  if (dry) parts.unshift('**Dry run: nothing was written.**');
  parts.push(lines(outcomes, { dry }).join('\n') || 'No repo has `harness` set to `agentic`.');
  if (outcomes.some((o) => o.status === 'declined')) parts.push('`declined`: the PR was closed without merging. Reopen it to accept it; a new one opens when what it proposes changes.');
  if (outcomes.some((o) => (o.status === 'skipped' || o.protection?.reason) && o.visibility !== 'public')) {
    parts.push(`To see which private repo needs it, run \`${SHOW_PRIVATE}\` in agent-kit on your computer, with your own \`gh\` login ([guide](${GUIDE})).`);
  }
  if (result.probe) parts.push(result.probe);
  return parts.join('\n\n');
}

const HASH = /^<!-- kit-sync-processed: ([0-9a-f]{64}) -->\r?$/m;
const readHash = (body) => String(body || '').match(HASH)?.[1] ?? null;
// The kit a run finished with. A run that didn't reach every repo saves none, so the next push runs in full.
const processed = (result) => (result && !result.outcomes.some((o) => UNREACHED.includes(o.reason)) ? result.hash : null);

function issueBody(result, ctx) {
  const hash = processed(result);
  return [
    MARKER, ...(hash ? [`<!-- kit-sync-processed: ${hash} -->`] : []),
    `The last run of the [kit sync](${GUIDE}). Every run rewrites this, opens the issue when something needs a look, and closes it when nothing does. Don't edit it.`, '', render(result, ctx),
  ].join('\n');
}

// By marker and author: anyone can open an issue that starts with the marker.
async function findReport(api) {
  const list = await api('GET', `repos/${REPO}/issues?creator=${encodeURIComponent(AUTHOR)}&state=all&per_page=100`);
  return list.find((i) => !i.pull_request && i.user.login === AUTHOR && String(i.body || '').startsWith(MARKER)) || null;
}

// Open means someone has something to do. Closed, the issue stays as the place that holds the hash.
async function writeReport(api, result, ctx) {
  const body = issueBody(result, ctx);
  const state = !result || result.outcomes.some(isRed) ? 'open' : 'closed';
  const issue = await findReport(api) ?? await api('POST', `repos/${REPO}/issues`, { title: TITLE, body });
  await api('PATCH', `repos/${REPO}/issues/${issue.number}`, { body, state });
  return issue.number;
}

// Compared with what the last finished run carried, not with the previous commit: a newer push cancels
// a pending run, and its kit change would be missed.
async function canSkip(api, event, hash) {
  if (event !== 'push') return false;
  return readHash((await findReport(api))?.body) === hash;
}

async function main(argv, env) {
  const api = createApi({ token: env.GITHUB_TOKEN });
  if (argv[0] === '--check') {
    const { loadKit } = require('./kit');
    const skip = await canSkip(api, env.GITHUB_EVENT_NAME, loadKit().hash);
    fs.appendFileSync(env.GITHUB_OUTPUT, `skip=${skip}\n`);
    console.log(skip ? 'no synced content changed since the last finished run: nothing to do' : 'running the sync');
    return;
  }
  const result = fs.existsSync(argv[0]) ? JSON.parse(fs.readFileSync(argv[0], 'utf8')) : null;
  const ctx = { runUrl: `https://github.com/${REPO}/actions/runs/${env.GITHUB_RUN_ID}`, now: new Date().toISOString().replace(/\.\d+Z$/, 'Z') };
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `### ${TITLE}\n\n${render(result, ctx)}\n`);
  if (isDryRun([], env)) console.log('dry run: the report issue is left alone');
  else console.log(`report: issue ${await writeReport(api, result, ctx)}`);
}

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((e) => {
    console.log(`::error::kit sync report: ${e.name === 'ApiError' ? e.message : 'failed'}`);
    process.exit(1);
  });
}

module.exports = {
  REPO, TITLE, MARKER, AUTHOR, REASONS, UNPROTECTED, DONE, isRed, lines, render, readHash, processed, issueBody, findReport, writeReport, canSkip,
};
