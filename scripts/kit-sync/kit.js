// The kit as the sync sees it: read once from agent-kit's checkout, through scripts/check/manifest.js.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const manifest = require('../check/manifest');
const { entriesOf } = require('./settings');

const ROOT = path.join(__dirname, '..', '..');

// The id git gives a file's content, so a file is compared with a repo's tree without reading it.
function blobSha(text) {
  const bytes = Buffer.from(text, 'utf8');
  return crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

// UTF-8 or null. Contents go inline in the tree call, which takes text only.
function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

// { sha, files: Map(path → { mode, text }), seeds: Map(path → text), settings, section, claudeSeed, hash }
function loadKit(root = ROOT) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const tracked = manifest.trackedFiles(root);
  const { files, seeds, settings, errors } = manifest.check(root, tracked);
  const modes = new Map(tracked.map((t) => [t.file, t.mode]));
  const read = (file) => {
    const text = decode(fs.readFileSync(path.join(root, file)));
    if (text === null) errors.push(`${file}: not UTF-8; the sync sends text only`);
    return text;
  };
  const kit = {
    sha: git('rev-parse', 'HEAD'),
    files: new Map(files.map((f) => [f, { mode: modes.get(f), text: read(f) }])),
    seeds: new Map(seeds.map((s) => [s, read(`${manifest.SEEDS_DIR}/${s}`)])),
    settings,
  };
  if (errors.length) throw new Error(`the kit manifest has errors:\n${errors.join('\n')}`);
  kit.claudeSeed = kit.seeds.get('CLAUDE.md') ?? '';
  kit.section = manifest.projectRules(kit.claudeSeed);
  // Everything that can change what a repo gets: the kit's content, and the code that carries it.
  const code = tracked.map((t) => t.file).filter((f) => f.startsWith('scripts/kit-sync/') && !f.endsWith('.test.js'));
  const parts = [[...kit.files], [...kit.seeds], settings, code.map((f) => [f, read(f)])];
  kit.hash = crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return kit;
}

// What the kit gave at an earlier commit of main: { files: Set, settings: entries }, or null when the
// commit is not in this branch's history. A repo's lock is believed only as far as this agrees with it.
function gitHistory(root = ROOT) {
  const cache = new Map();
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
  const show = (sha, file) => JSON.parse(git('show', `${sha}:${file}`));
  const look = (sha) => {
    try {
      git('merge-base', '--is-ancestor', sha, 'HEAD');
      const m = show(sha, manifest.MANIFEST);
      const all = manifest.expand(m.files || [], manifest.trackedFiles(root, sha)).files;
      const { held } = manifest.heldFiles(m.held || [], all);
      const files = all.filter((f) => !held.includes(f));
      const settings = files.includes(manifest.SETTINGS) ? manifest.syncedSettings(show(sha, manifest.SETTINGS), held) : null;
      return { files: new Set(files), settings: entriesOf(settings) };
    } catch {
      return null;
    }
  };
  return (sha) => {
    if (!cache.has(sha)) cache.set(sha, look(sha));
    return cache.get(sha);
  };
}

module.exports = { loadKit, gitHistory, blobSha, decode, ROOT };
