// Merges the kit's permission and hook entries into a repo's .claude/settings.json (issue 232, R5).
// Pure. The kit's entries come first, then the repo's own; every other key is the repo's.
'use strict';
const { isDeepStrictEqual } = require('node:util');

const PERMISSIONS = ['allow', 'ask', 'deny'];
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const has = (list, x) => list.some((y) => isDeepStrictEqual(x, y));
const dedupe = (list) => list.reduce((out, x) => (has(out, x) ? out : [...out, x]), []);

// The kit's entries per array, as the lock stores them: { 'permissions.deny': […], 'hooks.Stop': […] }.
function entriesOf(settings) {
  const out = {};
  for (const [group, value] of [['permissions', settings?.permissions], ['hooks', settings?.hooks]]) {
    if (!isObject(value)) continue;
    for (const [key, list] of Object.entries(value)) {
      if (Array.isArray(list) && list.length && (group === 'hooks' || PERMISSIONS.includes(key))) out[`${group}.${key}`] = list;
    }
  }
  return out;
}

function parse(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  for (const group of ['permissions', 'hooks']) {
    if (data[group] === undefined) continue;
    if (!isObject(data[group])) return null;
    for (const [key, list] of Object.entries(data[group])) {
      if ((group === 'hooks' || PERMISSIONS.includes(key)) && !Array.isArray(list)) return null;
    }
  }
  return data;
}

// text: the repo's file, or null. kit: the settings the kit gives, or null when it no longer syncs them.
// locked: the entries earlier syncs brought. Returns { text, removed } or { invalid: true }.
function mergeSettings(text, kit, locked = {}) {
  if (text === null) return { text: kit ? `${JSON.stringify(kit, null, 2)}\n` : null, removed: [] };
  const before = parse(text);
  if (!before) return { invalid: true };
  const after = structuredClone(before);
  const wanted = entriesOf(kit);
  const removed = [];
  for (const id of new Set([...Object.keys(wanted), ...Object.keys(locked)])) {
    const [group, key] = [id.slice(0, id.indexOf('.')), id.slice(id.indexOf('.') + 1)];
    const mine = wanted[id] || [];
    const now = before[group]?.[key] || [];
    const own = now.filter((x) => !has(mine, x) && !has(locked[id] || [], x));
    removed.push(...now.filter((x) => !has(mine, x) && has(locked[id] || [], x)).map((entry) => ({ id, entry })));
    const list = dedupe([...mine, ...own]);
    if (list.length) {
      after[group] = after[group] || {};
      after[group][key] = list;
    } else if (now.length) {
      delete after[group][key];
      if (!Object.keys(after[group]).length) delete after[group];
    }
  }
  if (isDeepStrictEqual(before, after)) return { text, removed: [] };
  const indent = text.match(/^([ \t]+)\S/m)?.[1] ?? '  ';
  return { text: `${JSON.stringify(after, null, indent)}\n`, removed };
}

// The kit's entries the sync brought, for the lock: those an earlier sync recorded, and those the repo
// doesn't have yet. A permission the repo already had is its own, so it stays when the kit drops it. A hook
// is always the kit's: its file is, and an entry left behind would run a file that is gone.
function entriesBrought(text, kit, locked) {
  const now = text === null ? {} : entriesOf(parse(text));
  return Object.fromEntries(Object.entries(entriesOf(kit))
    .map(([id, list]) => [id, list.filter((x) => id.startsWith('hooks.') || has(locked[id] || [], x) || !has(now[id] || [], x))])
    .filter(([, list]) => list.length));
}

module.exports = { mergeSettings, entriesOf, entriesBrought };
