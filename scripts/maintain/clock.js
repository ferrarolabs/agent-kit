#!/usr/bin/env node
// Starts the clock of the maintenance job (ADR 0042), if none is waiting: the job → the clock → the job.
//
//   node scripts/maintain/clock.js
//
// GITHUB_TOKEN: the run's own token, with actions: write.
// Exit 1: the clock couldn't be started, or its environment has no timer, and runs would follow with no pause.
'use strict';
const { createApi } = require('../lib/api');

const REPO = 'repos/ferrarolabs/agent-kit';
const CLOCK = 'maintain-clock.yml';
const ENVIRONMENT = 'maintain-clock';
const MIN_WAIT = 5; // minutes
const PAUSES = [10, 30, 60]; // seconds, before trying again

// `in_progress` doesn't count: its wait is over, and it is starting the job right now.
const isWaiting = (run) => run.head_branch === 'main' && !['completed', 'in_progress'].includes(run.status);

const timerOf = (environment) => Math.max(0, ...(environment.protection_rules || []).map((r) => r.wait_timer || 0));

// Returns what it did, in one line.
async function wind(api) {
  const { state } = await api('GET', `${REPO}/actions/workflows/${CLOCK}`);
  if (state !== 'active') return 'The clock is disabled, so the next run is left to GitHub\'s schedule.';
  const { workflow_runs: runs } = await api('GET', `${REPO}/actions/workflows/${CLOCK}/runs?per_page=20`);
  if (runs.some(isWaiting)) return 'A clock is already waiting.';
  let timer = 0;
  try {
    timer = timerOf(await api('GET', `${REPO}/environments/${ENVIRONMENT}`));
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  if (timer < MIN_WAIT) throw new Error(`the environment ${ENVIRONMENT} needs a wait timer of at least ${MIN_WAIT} minutes. No clock was started`);
  await api('POST', `${REPO}/actions/workflows/${CLOCK}/dispatches`, { ref: 'main' });
  return `Clock started: the next run is in about ${timer} minutes.`;
}

// A passing fault of GitHub's must not break the chain. Trying again is safe: clocks started twice queue.
async function keepWinding(api, sleep = (s) => new Promise((r) => { setTimeout(r, s * 1000); })) {
  for (const pause of PAUSES) {
    try {
      return await wind(api);
    } catch (e) {
      if (e.status !== 0 && !(e.status >= 500)) throw e;
      await sleep(pause);
    }
  }
  return wind(api);
}

if (require.main === module) {
  keepWinding(createApi({ token: process.env.GITHUB_TOKEN, agent: 'maintenance-job' })).then(console.log, (e) => {
    console.log(`::error::The maintenance clock: ${e.message}`);
    process.exitCode = 1;
  });
}

module.exports = { wind, keepWinding, PAUSES, CLOCK, ENVIRONMENT };
