// Keeps the subagent definitions honest (ADR 0031, model policy ADR 0021).
// Every agent: name = file, a short description, a full-id model, a one-line tools list.
// There is one refuter, refuter.md (ADR 0051): exactly those four keys, read-only local tools, its rules block.
// A refuter-*.md fails: a theme is a target in the prompt, not a file.
// Run: node scripts/check/agents.js
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const AGENT_DIRS = [path.join('.claude', 'agents')];
const REFUTER = 'refuter.md';

const FULL_ID = /^claude-[a-z]+-\d+-\d+$/;
const MAX_DESCRIPTION = 250; // about 60 tokens: every session lists it (docs/tools.md)
// Set by the Grep probe of 2026-11-20: Grep obeys the Read(.env*) deny, so it stays (ADR 0031).
const REFUTER_TOOLS = ['Read', 'Grep', 'Glob'];
const REFUTER_KEYS = ['name', 'description', 'model', 'tools'];
const RULES = /<!-- refuter:rules:start -->\n[\s\S]*?\S[\s\S]*?<!-- refuter:rules:end -->/;

// Frontmatter as { key: value }, with every line that isn't `key: value` reported.
// A YAML list (`tools:` then `- Read`) shows up as an empty value plus bad lines.
function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return { fields: null, bad: [] };
  const fields = {};
  const bad = [];
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):[ \t]*(.*?)\s*$/);
    if (kv) fields[kv[1]] = kv[2];
    else if (line.trim()) bad.push(line);
  }
  return { fields, bad };
}

function tools(value) {
  return value.split(',').map((t) => t.trim()).filter(Boolean);
}

// agents: [{ file: 'refuter-x.md', text }]
function agentErrors(agents) {
  const errors = [];
  for (const { file, text } of agents) {
    const { fields, bad } = parseFrontmatter(text);
    if (!fields) {
      errors.push(`${file}: no frontmatter`);
      continue;
    }
    for (const line of bad) errors.push(`${file}: frontmatter line is not "key: value" on one line: "${line.trim()}"`);
    const base = path.basename(file).replace(/\.md$/, '');
    if (fields.name !== base) errors.push(`${file}: name is "${fields.name ?? ''}", must be "${base}"`);
    if (!fields.description) errors.push(`${file}: description is missing or empty`);
    else if (fields.description.length > MAX_DESCRIPTION) {
      errors.push(`${file}: description is ${fields.description.length} characters, at most ${MAX_DESCRIPTION}`);
    }
    if (!FULL_ID.test(fields.model ?? '')) errors.push(`${file}: model "${fields.model ?? ''}" is not a full id (model policy)`);
    if (!fields.tools || tools(fields.tools).length === 0) {
      errors.push(`${file}: tools is missing or empty; without it an agent gets every tool`);
    }
  }
  return errors;
}

function refuterErrors(agents) {
  const errors = [];
  for (const { file } of agents) {
    if (/^refuter-/.test(path.basename(file))) errors.push(`${file}: there is one refuter, ${REFUTER}; a theme is a target in its prompt`);
  }
  const refuter = agents.find(({ file }) => path.basename(file) === REFUTER);
  if (!refuter) return [...errors, `${REFUTER}: missing`];
  const { fields } = parseFrontmatter(refuter.text);
  if (!fields) return errors; // reported by agentErrors
  if (Object.keys(fields).sort().join(',') !== [...REFUTER_KEYS].sort().join(',')) {
    errors.push(`${REFUTER}: keys are ${Object.keys(fields).join(', ')}; a refuter has exactly ${REFUTER_KEYS.join(', ')}`);
  }
  for (const t of tools(fields.tools ?? '')) {
    if (!REFUTER_TOOLS.includes(t)) errors.push(`${REFUTER}: tool "${t}" is not allowed; a refuter has only ${REFUTER_TOOLS.join(', ')}`);
  }
  if (!RULES.test(refuter.text)) errors.push(`${REFUTER}: no rules block`);
  return errors;
}

function load(root = ROOT) {
  const all = [];
  for (const dir of AGENT_DIRS) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const file of fs.readdirSync(abs).filter((f) => f.endsWith('.md')).sort()) {
      // Kit files keep their bare name; others carry their folder, so an error names the right file.
      const shown = dir === AGENT_DIRS[0] ? file : path.join(dir, file);
      all.push({ dir, file: shown, text: fs.readFileSync(path.join(abs, file), 'utf8') });
    }
  }
  return all;
}

function check(root = ROOT) {
  const all = load(root);
  return [...agentErrors(all), ...refuterErrors(all)];
}

if (require.main === module) {
  const errors = check();
  for (const e of errors) console.error(`::error::${e}`);
  if (errors.length) process.exit(1);
  console.log('agents: every frontmatter holds, and the one refuter is read-only with its rules');
}

module.exports = { REFUTER_TOOLS, parseFrontmatter, agentErrors, refuterErrors, load, check };
