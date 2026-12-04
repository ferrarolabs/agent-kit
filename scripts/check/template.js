// Keeps template/ generic and the user pass's contract whole (ADR 0034).
// - No project's name in any file under template/, but its README (the kit's own file, not copied).
// - No stack's name in the use-as-user skill or its agent: the kit holds the contract, not the tech.
// - The pass agent's tools and model are exactly the ones ADR 0034 records.
// - The declared file's rules, as a function a test can break; the template's file keeps its shape.
// - The skill states the contract, the rule ids and the gate; the kit links it where it should.
// Run: node scripts/check/template.js
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parseFrontmatter } = require('./agents');

const ROOT = path.join(__dirname, '..', '..');
const TEMPLATE = 'template';
const SKILL_DIR = path.join(TEMPLATE, '.claude', 'skills', 'use-as-user');
const SKILL = path.join(SKILL_DIR, 'SKILL.md');
const AGENT = path.join(TEMPLATE, '.claude', 'agents', 'use-as-user-pass.md');
const DECLARED = path.join(TEMPLATE, '.claude', 'use-as-user.json');

// Names of the projects the kit serves. A template file that names one is no longer generic.
const PROJECT_NAMES = /jamly|EliaFerraro|\bElia\b/i;
// The one place a project's name may stand: ADR 0001's own URL, which R7 asks the skill to link.
const ADR_0001_URL = 'https://github.com/ferrarolabs/agent-kit/blob/main/docs/decisions/0001-separate-kit-piloted-on-jamly.md';
// Words of the pilot's stack. The skill and its agent name roles, never tools (ADR 0034):
// supabase and playwright (the pilot's backend and browser driver), e2e/ (its test folder),
// npm run (its command), test account (its sign-in).
const STACK_WORDS = /supabase|playwright|e2e\/|npm run|test account/i;

const PASS_TOOLS = ['Read', 'Glob', 'Grep', 'Write', 'Bash'];
const PASS_MODEL = 'claude-sonnet-5-5';
const MAX_VIEWPORTS = 8;

// The as-user contract, as the issue's R4 lists it. The skill holds these six lines, word for word.
const CONTRACT = [
  'Put the test environment in known data, or have the pass create data under unique names.',
  'Start the app.',
  'Sign in where the app needs it.',
  'Let the pass agent use the app at any declared viewport and save a screenshot of each screen it judges.',
  'Stop everything when the run ends, pass or fail.',
  'Exit non-zero when it can\'t start, naming what failed without printing a secret.',
];

const SHAPE_RULES = ['primary-listed', 'unique-names', 'positive-sizes', 'at-most-8'];
const FILLED_RULES = ['all-keys', 'no-placeholder', 'run-folder-ignored'];
const RULES = [...SHAPE_RULES, ...FILLED_RULES];

// The kit's places that must link the skill, and the inventory rows the port adds.
const LINKS = [
  { file: path.join(TEMPLATE, 'CLAUDE.md.template'), target: '.claude/skills/use-as-user/SKILL.md' },
  { file: path.join('docs', 'guides', 'work-flow.md'), target: '../../template/.claude/skills/use-as-user/SKILL.md' },
];
const INVENTORY = path.join('docs', 'inventory.md');
const INVENTORY_ROWS = ['use-as-user/SKILL.md', 'use-as-user/pass-agent.md', 'agents/use-as-user-pass.md',
  'use-as-user.json', 'as-user', 'use-as-user-guard.js', 'check-post.js'];

// Every file under dir, dot-folders included (node --test and most globs skip them).
function walk(root, dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(root, rel));
    else out.push(rel);
  }
  return out;
}

// files: [{ file, text }]
function nameErrors(files) {
  const errors = [];
  for (const { file, text } of files) {
    if (file === path.join(TEMPLATE, 'README.md')) continue;
    text.split('\n').forEach((line, i) => {
      const m = line.split(ADR_0001_URL).join('').match(PROJECT_NAMES);
      if (m) errors.push(`${file}:${i + 1}: names a project ("${m[0]}"); template/ holds only generic files`);
    });
  }
  return errors;
}

function stackErrors(files) {
  const errors = [];
  for (const { file, text } of files) {
    text.split('\n').forEach((line, i) => {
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
  const want = [...PASS_TOOLS].sort().join(', ');
  if ([...tools].sort().join(', ') !== want) errors.push(`${AGENT}: tools are "${tools.join(', ')}", must be exactly ${PASS_TOOLS.join(', ')}`);
  if (fields.model !== PASS_MODEL) errors.push(`${AGENT}: model is "${fields.model ?? ''}", must be ${PASS_MODEL}`);
  return errors;
}

// The declared file's rules. Returns [{ id, message }]. `ignored(folder)` says whether git ignores it.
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
  if (!fs.existsSync(path.join(root, 'docs', 'decisions', path.basename(ADR_0001_URL)))) {
    errors.push(`${SKILL}: ADR 0001's URL names no file in docs/decisions/`);
  }
  const lines = contractLines(skill);
  if (!lines) errors.push(`${SKILL}: no "The as-user contract" section`);
  else {
    if (lines.length !== CONTRACT.length) errors.push(`${SKILL}: the contract has ${lines.length} lines, must have ${CONTRACT.length}`);
    CONTRACT.forEach((want, i) => {
      if (lines[i] !== undefined && lines[i] !== want) errors.push(`${SKILL}: contract line ${i + 1} differs from R4: "${lines[i]}"`);
    });
  }
  const ids = skillRuleIds(skill);
  for (const id of RULES) if (!ids.includes(id)) errors.push(`${SKILL}: rule ${id} is not listed`);
  for (const id of ids) if (!RULES.includes(id)) errors.push(`${SKILL}: lists rule ${id}, which the check doesn't know`);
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

function check(root = ROOT) {
  const read = (rel) => (fs.existsSync(path.join(root, rel)) ? fs.readFileSync(path.join(root, rel), 'utf8') : null);
  const files = walk(root, TEMPLATE).map((file) => ({ file, text: read(file) }));
  const passFiles = files.filter((f) => f.file.startsWith(SKILL_DIR + path.sep) || f.file === AGENT);
  const declared = JSON.parse(read(DECLARED));
  const shape = declaredErrors(declared).filter((e) => SHAPE_RULES.includes(e.id));
  return [
    ...nameErrors(files),
    ...stackErrors(passFiles),
    ...agentErrors(read(AGENT) ?? ''),
    ...shape.map((e) => `${DECLARED}: ${e.id}: ${e.message}`),
    ...skillErrors(read(SKILL) ?? '', root),
    ...wiringErrors(read),
  ];
}

// For a project: `node template.js --declared .claude/use-as-user.json` runs every rule on its file.
function gitIgnored(file) {
  try {
    execFileSync('git', ['check-ignore', '-q', file], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (require.main === module) {
  const i = process.argv.indexOf('--declared');
  const errors = i > 0
    ? declaredErrors(JSON.parse(fs.readFileSync(process.argv[i + 1], 'utf8')), { ignored: gitIgnored }).map((e) => `${e.id}: ${e.message}`)
    : check();
  for (const e of errors) console.error(`::error::${e}`);
  if (errors.length) process.exit(1);
  console.log(i > 0 ? 'declared file: every rule passes' : 'template: generic, and the user pass contract is whole');
}

module.exports = {
  PROJECT_NAMES, STACK_WORDS, ADR_0001_URL, PASS_TOOLS, PASS_MODEL, MAX_VIEWPORTS, CONTRACT, SHAPE_RULES, FILLED_RULES, RULES,
  walk, nameErrors, stackErrors, agentErrors, declaredErrors, contractLines, skillRuleIds, skillErrors, wiringErrors, check,
};
