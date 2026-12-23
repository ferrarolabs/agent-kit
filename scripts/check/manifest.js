#!/usr/bin/env node
// The kit manifest (ADR 0038): which of agent-kit's live files the sync copies, and which seeds it
// writes once. This script expands it, checks it, and prints what it holds.
//
//   node scripts/check/manifest.js [root]
//
// Prints every expanded file, then every seed, one path per line, each list sorted, and exits 0.
// Any error is printed as `::error::<message>` on stderr, and the exit code is 1.
//
// Checks:
// - every `files` entry matches a git-tracked file; every seed has its content in kit-seeds/;
// - every `held` entry matches a synced file; a held file and the hooks that run it are not synced yet;
// - every hook in the synced settings runs a file that is synced or held;
// - the CLAUDE.md seed has the Project rules section the sync adds to a repo's own CLAUDE.md;
// - no path in both lists, no absolute path, no `..`, no symlink;
// - no project's name in a synced file or a seed (the kit's files are generic);
// - every relative require in a synced script reaches a synced file;
// - the red list seed is agent-kit's red list less agent-kit's own lines;
// - the use-as-user contract (ADR 0034): checks only agent-kit's own copy of the skill can pass.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { globToRegex } = require('../review-level/lib');
const { parseFrontmatter } = require('./agents');
const { declaredErrors, SHAPE_RULES, RULES } = require('../../.claude/skills/use-as-user/declared');

const ROOT = path.join(__dirname, '..', '..');
const MANIFEST = 'kit-manifest.json';
const SEEDS_DIR = 'kit-seeds';
const SETTINGS = '.claude/settings.json';

// Names of the projects the kit serves, and of its owner. A kit file that names one is no longer generic.
const PROJECT_NAMES = /jamly|EliaFerraro|\bElia\b/i;
// The one place a project's name may stand: ADR 0001's own URL, which the use-as-user skill links.
const ADR_0001_URL = 'https://github.com/ferrarolabs/agent-kit/blob/main/docs/decisions/0001-separate-kit-piloted-on-jamly.md';

// The red list lines that only make sense in agent-kit: its account layer and the manifest itself.
const RED_AGENT_KIT_ONLY = ['account/**', 'kit-manifest.json', 'kit-seeds/**'];
const RED_LIST = '.github/review-level-red.txt';

// The use-as-user contract. Its skill and agent name roles, never tools (ADR 0034): supabase and
// playwright (the pilot's backend and browser driver), e2e/ (its test folder), npm run (its command),
// test account (its sign-in).
const STACK_WORDS = /supabase|playwright|e2e\/|npm run|test account/i;
const SKILL_DIR = '.claude/skills/use-as-user';
const SKILL = `${SKILL_DIR}/SKILL.md`;
const AGENT = '.claude/agents/use-as-user-pass.md';
const DECLARED_SEED = `${SEEDS_DIR}/.claude/use-as-user.json`;
const DECLARED_OWN = '.claude/use-as-user.json';
const PASS_TOOLS = ['Read', 'Glob', 'Grep', 'Write', 'Bash'];
const PASS_MODEL = 'claude-sonnet-5-5';
const CONTRACT = [
  'Put the test environment in known data, or have the pass create data under unique names.',
  'Start the app.',
  'Sign in where the app needs it.',
  'Let the pass agent use the app at any declared viewport and save a screenshot of each screen it judges.',
  'Stop everything when the run ends, pass or fail.',
  'Exit non-zero when it can\'t start, naming what failed without printing a secret.',
];
// The places that must link the skill, and the inventory rows the port added.
const LINKS = [
  { file: `${SEEDS_DIR}/CLAUDE.md`, target: '.claude/skills/use-as-user/SKILL.md' },
  { file: 'docs/guides/work-flow.md', target: '../../.claude/skills/use-as-user/SKILL.md' },
];
const INVENTORY = 'docs/inventory.md';
const INVENTORY_ROWS = ['use-as-user/SKILL.md', 'use-as-user/pass-agent.md', 'agents/use-as-user-pass.md',
  'use-as-user.json', 'as-user', 'use-as-user-guard.js', 'check-post.js'];

const isGlob = (entry) => /[*?]/.test(entry);

// Git-tracked files, with their mode: [{ file, mode, symlink }]. With a commit, the files it holds.
function trackedFiles(root, commit = null) {
  const args = commit ? ['ls-tree', '-r', '-z', commit] : ['ls-files', '-s', '-z'];
  const out = execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  return out.split('\0').filter(Boolean).map((line) => {
    const [meta, file] = line.split('\t');
    const mode = meta.slice(0, 6);
    return { file, mode, symlink: mode === '120000' };
  });
}

function pathError(entry) {
  if (typeof entry !== 'string' || !entry) return 'is not a path';
  if (path.isAbsolute(entry) || /^[a-z]:/i.test(entry)) return 'is absolute';
  if (entry.split('/').includes('..')) return 'holds ..';
  return null;
}

// The manifest's `files`, expanded over tracked files. Returns { files, errors }.
function expand(entries, tracked) {
  const files = new Set();
  const errors = [];
  for (const entry of entries) {
    const bad = pathError(entry);
    if (bad) {
      errors.push(`${MANIFEST}: files entry "${entry}" ${bad}`);
      continue;
    }
    const re = globToRegex(entry);
    const hits = tracked.filter((t) => (isGlob(entry) ? re.test(t.file) : t.file === entry));
    if (!hits.length) errors.push(`${MANIFEST}: files entry "${entry}" matches no tracked file`);
    for (const h of hits) {
      if (h.symlink) errors.push(`${MANIFEST}: files entry "${entry}" matches a symlink, ${h.file}`);
      else files.add(h.file);
    }
  }
  return { files: [...files].sort(), errors };
}

// The files of `held` (globs), which must all be among `files`. Returns { held, errors }.
function heldFiles(entries, files) {
  const held = new Set();
  const errors = [];
  for (const entry of entries) {
    const bad = pathError(entry);
    const hits = bad ? [] : files.filter((f) => (isGlob(entry) ? globToRegex(entry).test(f) : f === entry));
    if (bad) errors.push(`${MANIFEST}: held entry "${entry}" ${bad}`);
    else if (!hits.length) errors.push(`${MANIFEST}: held entry "${entry}" matches no file in \`files\``);
    hits.forEach((f) => held.add(f));
  }
  return { held: [...held].sort(), errors };
}

// The settings the sync gives a repo: agent-kit's, less every hook that runs a held file.
function syncedSettings(settings, held) {
  const runsHeld = (h) => held.some((f) => String(h.command || '').includes(f));
  const out = { ...settings };
  if (!settings.hooks) return out;
  out.hooks = {};
  for (const [event, groups] of Object.entries(settings.hooks)) {
    const kept = groups.map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !runsHeld(h)) })).filter((g) => g.hooks.length);
    if (kept.length) out.hooks[event] = kept;
  }
  if (!Object.keys(out.hooks).length) delete out.hooks;
  return out;
}

// A hook in the synced settings that runs a file no repo gets would fail there on every call.
function hookErrors(settings, files) {
  const errors = [];
  for (const [event, groups] of Object.entries(settings.hooks || {})) {
    for (const h of groups.flatMap((g) => g.hooks || [])) {
      for (const m of String(h.command || '').matchAll(/\$\{?CLAUDE_PROJECT_DIR\}?\/([^"'\s]+)/g)) {
        if (!files.includes(m[1])) errors.push(`${SETTINGS}: a ${event} hook runs ${m[1]}, which is neither synced nor held`);
      }
    }
  }
  return errors;
}

// The seed's Project rules section, heading included, or null.
function projectRules(seed) {
  const m = String(seed).match(/^## Project rules\n[\s\S]*?(?=^## |(?![\s\S]))/m);
  return m ? m[0].trimEnd() : null;
}

function seedErrors(seeds, files, tracked) {
  const errors = [];
  const byFile = new Map(tracked.map((t) => [t.file, t]));
  for (const seed of seeds) {
    const bad = pathError(seed);
    if (bad) {
      errors.push(`${MANIFEST}: seed "${seed}" ${bad}`);
      continue;
    }
    if (isGlob(seed)) errors.push(`${MANIFEST}: seed "${seed}" is a glob; a seed names one file`);
    const content = byFile.get(`${SEEDS_DIR}/${seed}`);
    if (!content) errors.push(`${MANIFEST}: seed "${seed}" has no file at ${SEEDS_DIR}/${seed}`);
    else if (content.symlink) errors.push(`${MANIFEST}: seed "${seed}" is a symlink`);
    if (files.includes(seed)) errors.push(`${MANIFEST}: "${seed}" is both a synced file and a seed`);
  }
  for (const t of tracked) {
    if (!t.file.startsWith(`${SEEDS_DIR}/`)) continue;
    const seed = t.file.slice(SEEDS_DIR.length + 1);
    if (!seeds.includes(seed)) errors.push(`${t.file}: in ${SEEDS_DIR}/ but not a seed in ${MANIFEST}`);
  }
  return errors;
}

// files: [{ file, text }]
function nameErrors(files) {
  const errors = [];
  for (const { file, text } of files) {
    String(text).split('\n').forEach((line, i) => {
      const m = line.split(ADR_0001_URL).join('').match(PROJECT_NAMES);
      if (m) errors.push(`${file}:${i + 1}: names a project or the owner ("${m[0]}"); the kit's files are generic, say "the owner"`);
    });
  }
  return errors;
}

// A synced script that requires a file the sync doesn't copy breaks in every repo.
function requireErrors(files, read) {
  const synced = new Set(files);
  const errors = [];
  for (const file of files.filter((f) => f.endsWith('.js'))) {
    for (const m of String(read(file)).matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      let target = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1]));
      if (!target.endsWith('.js') && !target.endsWith('.json')) target += '.js';
      if (!synced.has(target)) errors.push(`${file}: requires ${m[1]}, which the manifest doesn't sync`);
    }
  }
  return errors;
}

const redLines = (text) => String(text).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

function redSeedErrors(live, seed) {
  if (live === null || seed === null) return [];
  const want = redLines(live).filter((l) => !RED_AGENT_KIT_ONLY.includes(l));
  const got = redLines(seed);
  return want.join('\n') === got.join('\n')
    ? []
    : [`${SEEDS_DIR}/${RED_LIST}: must be ${RED_LIST} less ${RED_AGENT_KIT_ONLY.join(', ')}; it has [${got.join(', ')}], expected [${want.join(', ')}]`];
}

function stackErrors(files) {
  const errors = [];
  for (const { file, text } of files) {
    String(text).split('\n').forEach((line, i) => {
      const m = line.match(STACK_WORDS);
      if (m) errors.push(`${file}:${i + 1}: names the pilot's stack ("${m[0]}"); the skill names roles, not tools`);
    });
  }
  return errors;
}

function agentErrors(text) {
  const { fields } = parseFrontmatter(text);
  if (!fields) return [`${AGENT}: no frontmatter`];
  const errors = [];
  const tools = (fields.tools || '').split(',').map((t) => t.trim()).filter(Boolean);
  if ([...tools].sort().join(', ') !== [...PASS_TOOLS].sort().join(', ')) errors.push(`${AGENT}: tools are "${tools.join(', ')}", must be exactly ${PASS_TOOLS.join(', ')}`);
  if (fields.model !== PASS_MODEL) errors.push(`${AGENT}: model is "${fields.model ?? ''}", must be ${PASS_MODEL}`);
  return errors;
}

// The numbered lines of the skill's "The as-user contract" section.
function contractLines(skill) {
  const m = skill.match(/^## \d+\. The as-user contract\n([\s\S]*?)(?=^## )/m);
  if (!m) return null;
  return m[1].split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, ''));
}

// Rule ids the skill lists, as "- `id`:" lines in its "The declared file's checks" section.
function skillRuleIds(skill) {
  const m = skill.match(/^### The declared file's checks\n([\s\S]*?)(?=^##)/m);
  return m ? [...m[1].matchAll(/^- `([a-z0-9-]+)`:/gm)].map((x) => x[1]) : [];
}

function skillErrors(skill, root = ROOT) {
  const errors = [];
  if (!/\bprovisional\b/i.test(skill)) errors.push(`${SKILL}: doesn't say the contract is provisional`);
  if (!skill.includes(ADR_0001_URL)) errors.push(`${SKILL}: doesn't link ADR 0001 by its absolute URL`);
  if (!fs.existsSync(path.join(root, 'docs', 'decisions', path.posix.basename(ADR_0001_URL)))) {
    errors.push(`${SKILL}: ADR 0001's URL names no file in docs/decisions/`);
  }
  const lines = contractLines(skill);
  if (!lines) errors.push(`${SKILL}: no "The as-user contract" section`);
  else {
    if (lines.length !== CONTRACT.length) errors.push(`${SKILL}: the contract has ${lines.length} lines, must have ${CONTRACT.length}`);
    CONTRACT.forEach((want, i) => {
      if (lines[i] !== undefined && lines[i] !== want) errors.push(`${SKILL}: contract line ${i + 1} differs from the issue's R4: "${lines[i]}"`);
    });
  }
  const ids = skillRuleIds(skill);
  for (const id of RULES) if (!ids.includes(id)) errors.push(`${SKILL}: rule ${id} is not listed`);
  for (const id of ids) if (!RULES.includes(id)) errors.push(`${SKILL}: lists rule ${id}, which declared.js doesn't know`);
  if (!skill.includes('PreToolUse') || !skill.includes('use-as-user-pass')) errors.push(`${SKILL}: the gate doesn't name the PreToolUse guard for use-as-user-pass`);
  if (!/no pass, set `Asking`/.test(skill)) errors.push(`${SKILL}: the gate doesn't fall back to \`Asking\``);
  return errors;
}

function wiringErrors(read) {
  const errors = [];
  for (const { file, target } of LINKS) {
    const text = read(file);
    if (text === null || !text.includes(`](${target})`)) errors.push(`${file}: doesn't link the use-as-user skill (${target})`);
  }
  const inv = read(INVENTORY) ?? '';
  for (const row of INVENTORY_ROWS) {
    if (!inv.split('\n').some((l) => l.startsWith('|') && l.includes(row))) errors.push(`${INVENTORY}: no row for ${row}`);
  }
  return errors;
}

function userPassErrors(read, root) {
  const passFiles = [SKILL, `${SKILL_DIR}/pass-agent.md`, AGENT].map((file) => ({ file, text: read(file) ?? '' }));
  const errors = [...stackErrors(passFiles), ...agentErrors(read(AGENT) ?? ''), ...skillErrors(read(SKILL) ?? '', root), ...wiringErrors(read)];
  // The seed keeps its placeholders, so only the shape rules can pass on it.
  const seed = read(DECLARED_SEED);
  if (seed === null) errors.push(`${DECLARED_SEED}: missing`);
  else {
    for (const e of declaredErrors(JSON.parse(seed)).filter((x) => SHAPE_RULES.includes(x.id))) errors.push(`${DECLARED_SEED}: ${e.id}: ${e.message}`);
  }
  const own = read(DECLARED_OWN);
  if (own === null || JSON.parse(own).userFacing !== false) errors.push(`${DECLARED_OWN}: agent-kit's own file must say "userFacing": false`);
  return errors;
}

// Everything: { files, held, seeds, settings, errors }. `files` leaves the held ones out; `settings` is
// what a repo gets, or null when the manifest doesn't sync it. `tracked` defaults to git's list in root.
function check(root = ROOT, tracked = trackedFiles(root)) {
  const read = (rel) => (fs.existsSync(path.join(root, rel)) ? fs.readFileSync(path.join(root, rel), 'utf8') : null);
  const raw = read(MANIFEST);
  if (raw === null) return { files: [], held: [], seeds: [], settings: null, errors: [`${MANIFEST}: missing`] };
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (e) {
    return { files: [], held: [], seeds: [], settings: null, errors: [`${MANIFEST}: ${e.message}`] };
  }
  const entries = Array.isArray(manifest.files) ? manifest.files : [];
  const seeds = Array.isArray(manifest.seeds) ? [...manifest.seeds].sort() : [];
  const { files: all, errors } = expand(entries, tracked);
  const { held, errors: heldErrors } = heldFiles(Array.isArray(manifest.held) ? manifest.held : [], all);
  errors.push(...heldErrors);
  const files = all.filter((f) => !held.includes(f));
  let settings = null;
  if (files.includes(SETTINGS)) {
    try {
      settings = syncedSettings(JSON.parse(read(SETTINGS)), held);
      errors.push(...hookErrors(settings, all));
    } catch (e) {
      errors.push(`${SETTINGS}: ${e.message}`);
    }
  }
  if (seeds.includes('CLAUDE.md') && files.includes('.claude/kit-rules.md') && !projectRules(read(`${SEEDS_DIR}/CLAUDE.md`) ?? '')) {
    errors.push(`${SEEDS_DIR}/CLAUDE.md: no "## Project rules" section; the sync adds it to a repo's CLAUDE.md`);
  }
  errors.push(...seedErrors(seeds, all, tracked));
  const seedFiles = tracked.filter((t) => t.file.startsWith(`${SEEDS_DIR}/`)).map((t) => t.file);
  errors.push(...nameErrors([...all, ...seedFiles].map((file) => ({ file, text: read(file) ?? '' }))));
  errors.push(...requireErrors(files, read));
  errors.push(...redSeedErrors(read(RED_LIST), read(`${SEEDS_DIR}/${RED_LIST}`)));
  if (files.includes(SKILL)) errors.push(...userPassErrors(read, root));
  return { files, held, seeds, settings, errors };
}

if (require.main === module) {
  const root = path.resolve(process.argv[2] || ROOT);
  const { files, seeds, errors } = check(root);
  for (const e of errors) console.error(`::error::${e}`);
  if (errors.length) process.exit(1);
  for (const f of [...files, ...seeds]) console.log(f);
}

module.exports = {
  MANIFEST, SEEDS_DIR, SETTINGS, PROJECT_NAMES, ADR_0001_URL, RED_AGENT_KIT_ONLY, STACK_WORDS, PASS_TOOLS, PASS_MODEL, CONTRACT,
  trackedFiles, expand, heldFiles, syncedSettings, hookErrors, projectRules, seedErrors, nameErrors, requireErrors, redSeedErrors, stackErrors, agentErrors,
  contractLines, skillRuleIds, skillErrors, wiringErrors, check,
};
