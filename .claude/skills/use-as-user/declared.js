#!/usr/bin/env node
// The declared file's checks (SKILL.md, "The declared file's checks"), as a function a test can break.
// Run in a project: node .claude/skills/use-as-user/declared.js .claude/use-as-user.json
// Prints one line per failed rule, "<id>: <message>", and exits 1 if any failed.
'use strict';
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const MAX_VIEWPORTS = 8;
const SHAPE_RULES = ['primary-listed', 'unique-names', 'positive-sizes', 'at-most-8'];
const FILLED_RULES = ['all-keys', 'no-placeholder', 'run-folder-ignored'];
const RULES = [...SHAPE_RULES, ...FILLED_RULES];

// Returns [{ id, message }]. `ignored(path)` says whether git ignores the path.
function declaredErrors(cfg, { ignored = () => true } = {}) {
  if (cfg && cfg.userFacing === false) return [];
  const errors = [];
  const add = (id, message) => errors.push({ id, message });
  const vps = Array.isArray(cfg?.viewports) ? cfg.viewports : [];
  const names = vps.map((v) => v?.name);
  if (!names.includes(cfg?.primary)) add('primary-listed', `primary "${cfg?.primary ?? ''}" is not one of the viewports`);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  if (dup.length) add('unique-names', `viewport names repeat: ${[...new Set(dup)].join(', ')}`);
  for (const v of vps) {
    for (const k of ['width', 'height']) {
      if (!Number.isInteger(v?.[k]) || v[k] <= 0) add('positive-sizes', `${v?.name ?? '?'}: ${k} ${JSON.stringify(v?.[k])} is not a positive integer`);
    }
  }
  if (vps.length > MAX_VIEWPORTS) add('at-most-8', `${vps.length} viewports; at most ${MAX_VIEWPORTS}`);
  const required = { command: cfg?.command, testFolder: cfg?.testFolder, runFolder: cfg?.runFolder,
    'helpers.viewport': cfg?.helpers?.viewport, 'helpers.shot': cfg?.helpers?.shot, owner: cfg?.owner };
  for (const [k, v] of Object.entries(required)) if (typeof v !== 'string' || !v.trim()) add('all-keys', `${k} is not set`);
  const placeholders = JSON.stringify(cfg ?? {}).match(/<[^<>"]*>/g);
  if (placeholders) add('no-placeholder', `still a placeholder: ${placeholders[0]}`);
  // A path inside the folder: git can't match a pattern such as `runs/` against a folder that doesn't exist yet.
  const probe = typeof cfg?.runFolder === 'string' ? `${cfg.runFolder.replace(/\/+$/, '')}/pass-1` : null;
  if (probe && !placeholders && !ignored(probe)) add('run-folder-ignored', `${cfg.runFolder} is not git-ignored`);
  return errors;
}

function gitIgnored(file) {
  try {
    execFileSync('git', ['check-ignore', '-q', file], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (require.main === module) {
  const file = process.argv[2] || '.claude/use-as-user.json';
  const errors = declaredErrors(JSON.parse(fs.readFileSync(file, 'utf8')), { ignored: gitIgnored });
  for (const e of errors) console.error(`${e.id}: ${e.message}`);
  if (errors.length) process.exit(1);
  console.log(`${file}: every rule passes`);
}

module.exports = { MAX_VIEWPORTS, SHAPE_RULES, FILLED_RULES, RULES, declaredErrors, gitIgnored };
