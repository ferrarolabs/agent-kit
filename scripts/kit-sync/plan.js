// What the sync would change in one repo. Pure: the kit, the repo's tree and three of its files go in,
// the changes come out. No network, no git.
'use strict';
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { blobSha } = require('./kit');
const { mergeSettings, entriesBrought } = require('./settings');
const { mergeClaudeMd, openSlots } = require('./claude-md');

// Repos read its `files` list to keep their formatter and test runner off the kit's files (jamly does).
// Renaming the file or the key turns their CI red.
const LOCK = '.claude/kit-sync.lock';
const SETTINGS = '.claude/settings.json';
const CLAUDE = 'CLAUDE.md';
const LINK = '120000';

// The lock is the repo's file, so anyone who writes there can edit it, and it decides what is deleted.
// It is believed only when all it lists is what the kit gave at the commit it names.
function readLock(text, history) {
  if (text === null) return { files: [], settings: {}, none: true };
  let lock;
  try {
    lock = JSON.parse(text);
  } catch {
    return { skip: 'lock' };
  }
  const list = (x) => Array.isArray(x);
  if (!lock || typeof lock !== 'object' || !/^[0-9a-f]{40}$/.test(lock.kit) || !list(lock.files)
    || !lock.settings || typeof lock.settings !== 'object' || !Object.values(lock.settings).every(list)) return { skip: 'lock' };
  const then = history(lock.kit);
  if (!then) return { skip: 'lockCommit' };
  const known = lock.files.every((f) => then.files.has(f))
    && Object.entries(lock.settings).every(([id, entries]) => Object.hasOwn(then.settings, id)
      && entries.every((e) => then.settings[id].some((x) => isDeepStrictEqual(x, e))));
  return known ? lock : { skip: 'lock' };
}

// tree: Map(path → { mode, type, sha }). texts: { lock, settings, claude }, null where the file is missing.
// Returns { skip } or { changes: [{ path, action, mode, text }], hash, removed, slots }.
function planRepo({ kit, tree, texts, history }) {
  for (const p of [CLAUDE, SETTINGS, LOCK]) if (tree.get(p)?.mode === LINK) return { skip: 'symlink' };
  if ([texts.claude, texts.settings, texts.lock].includes(undefined)) return { skip: 'notText' };
  const lock = readLock(texts.lock, history);
  if (lock.skip) return { skip: lock.skip };
  const kitSettings = kit.files.has(SETTINGS) ? kit.settings : null;
  const settings = mergeSettings(texts.settings, kitSettings, lock.settings);
  if (settings.invalid) return { skip: 'settings' };

  const want = new Map([...kit.files].filter(([p]) => p !== SETTINGS));
  const keepMode = (p) => tree.get(p)?.mode ?? '100644';
  if (settings.text !== null) want.set(SETTINGS, { mode: keepMode(SETTINGS), text: settings.text });
  for (const [p, text] of kit.seeds) if (!tree.has(p)) want.set(p, { mode: '100644', text });
  const claude = texts.claude === null ? kit.claudeSeed : mergeClaudeMd(texts.claude, kit.section);
  if (texts.claude !== null) want.set(CLAUDE, { mode: keepMode(CLAUDE), text: claude });

  const changes = [];
  for (const [p, { mode, text }] of want) {
    const now = tree.get(p);
    if (now && now.type !== 'blob') return { skip: 'conflict' };
    const parts = p.split('/');
    for (let i = 1; i < parts.length; i++) {
      const parent = tree.get(parts.slice(0, i).join('/'));
      if (parent && parent.type !== 'tree') return { skip: 'conflict' };
    }
    if (!now || now.sha !== blobSha(text) || now.mode !== mode) changes.push({ path: p, action: now ? 'update' : 'add', mode, text });
  }
  // A path that became a seed is the repo's own from then on. The rest of the list is never the kit's to delete.
  const never = (p) => [CLAUDE, SETTINGS, LOCK].includes(p) || kit.seeds.has(p);
  for (const p of lock.files) {
    if (!kit.files.has(p) && !never(p) && tree.get(p)?.type === 'blob') changes.push({ path: p, action: 'delete', mode: tree.get(p).mode });
  }

  const next = { files: [...kit.files.keys()].sort(), settings: entriesBrought(texts.settings, kitSettings, lock.settings) };
  const lockSame = !lock.none && isDeepStrictEqual({ files: lock.files, settings: lock.settings }, next);
  if (!changes.length && lockSame) return { changes, hash: null, removed: [], slots: openSlots(kit.claudeSeed, claude) };

  // The hash says what the PR proposes: each path and what it becomes. The lock counts without its `kit`,
  // so a kit commit that changes no synced file proposes nothing new.
  const digest = changes.map((c) => [c.path, c.mode, c.action === 'delete' ? 'deleted' : blobSha(c.text)]);
  if (!lockSame) digest.push([LOCK, next]);
  digest.sort(([a], [b]) => (a < b ? -1 : 1));
  const hash = crypto.createHash('sha256').update(JSON.stringify(digest)).digest('hex');
  changes.push({ path: LOCK, action: tree.has(LOCK) ? 'update' : 'add', mode: '100644', text: `${JSON.stringify({ kit: kit.sha, ...next }, null, 2)}\n` });
  changes.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { changes, hash, removed: settings.removed, slots: openSlots(kit.claudeSeed, claude) };
}

module.exports = { planRepo, readLock, LOCK, SETTINGS, CLAUDE };
