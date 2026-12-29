// Keeps the issue bodies agents write in one shape (docs/issue-structure.md, ADR 0035):
// - each writing-issues template has the sections of the doc's table "The body of each type",
//   ends its closed block with the Priority line, and holds an ID skeleton line (`- **R1** · …`) in each section with a prefix;
// - the doc's list in "The writing standard" and each template's top part equal KINDS in the skill's
//   check-text.js, the one source of the labels and the limits (ADR 0043);
// - each kit issue form prefills its fields that have a prefix with that skeleton, through `value:`;
// - the prefix list in the doc and in the skill's reference.md equals PREFIXES below.
// Run: node scripts/check/issue-bodies.js
const fs = require('node:fs');
const path = require('node:path');
const { KINDS, labelsOf } = require('../../.claude/skills/writing-issues/check-text');

const ROOT = path.join(__dirname, '..', '..');
const SKILL = path.join(ROOT, '.claude', 'skills', 'writing-issues');
const TYPES = ['Epic', 'User story', 'Technical story', 'Task', 'Bug', 'Decision'];

// Section heading → ID prefix. Keyed by template headings only.
const PREFIXES = {
  Requirements: 'R',
  'Done when': 'D',
};

// Form labels that differ from the template heading they stand for. The forms' fields belong to
// "Define the issue body for each issue type, as issue forms" (ferrarolabs/agent-kit#147, ADR 0030):
// once it aligns the labels with the headings, this table empties.
const FORM_LABELS = { 'Fixed when': 'Done when' };

// The prefixes each form must carry at least. Every field whose label maps to a prefix is checked
// anyway; this list makes a removed or renamed field fail. A form missing from it is an error.
const FORM_EXPECT = { 'feature.yml': ['D'], 'bug.yml': ['D'], 'decision.yml': [] };

const ID_ANY = /^- \*\*([A-Z]+)(\d+)\*\* · /m;
const idLine = (prefix) => new RegExp(`^- \\*\\*${prefix}1\\*\\* · `, 'm');

// The doc's table: | **Type** | A · B · C |  →  { Type: ['A', 'B', 'C'] }
function sectionsFromDoc(text) {
  const start = text.indexOf('### The body of each type');
  if (start < 0) return {};
  const block = text.slice(start).split('\n## ')[0];
  const out = {};
  for (const line of block.split('\n')) {
    const m = line.match(/^\|\s*\*\*(\w[\w ]*)\*\*\s*\|\s*(.+?)\s*\|\s*$/);
    if (m) out[m[1]] = m[2].split('·').map((s) => s.trim());
  }
  return out;
}

// A template's level-2 sections, in order: [[heading, body], …].
function sectionBodies(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) out.push([line.slice(3).trim(), '']);
    else if (out.length) out[out.length - 1][1] += `${line}\n`;
  }
  return out;
}

function sectionsFromTemplate(text) {
  return sectionBodies(text).map(([heading]) => heading);
}

// One section (or form field) with a prefix: it needs a `- **<prefix>1** · ` line.
function idError(where, prefix, body) {
  if (idLine(prefix).test(body)) return null;
  const other = body.match(ID_ANY);
  if (other) return `${where}: wrong prefix: found ${other[1]}${other[2]}, want ${prefix}1`;
  return `${where}: no ID placeholder; want a line starting "- **${prefix}1** · "`;
}

function templateIdErrors(raw) {
  const errors = [];
  for (const [type, text] of Object.entries(raw)) {
    for (const [heading, body] of sectionBodies(text)) {
      const prefix = PREFIXES[heading];
      if (!prefix) continue;
      const e = idError(`${type} template, ${heading}`, prefix, body);
      if (e) errors.push(e);
    }
  }
  return errors;
}

function compare(doc, templates) {
  const errors = [];
  for (const type of TYPES) {
    const want = doc[type];
    const got = templates[type];
    if (!want) errors.push(`${type}: no row in the doc's table`);
    if (!got) errors.push(`${type}: no template`);
    if (want && got && want.join(' · ') !== got.join(' · ')) {
      errors.push(`${type}: doc says "${want.join(' · ')}", template has "${got.join(' · ')}"`);
    }
  }
  for (const type of Object.keys(templates)) {
    if (!TYPES.includes(type)) errors.push(`${type}: template for a type that doesn't exist`);
  }
  return errors;
}

function priorityLineErrors(templates, raw) {
  return Object.keys(templates)
    .filter((type) => !/\n\*\*Priority\*\*:[^\n]*\n\n<\/details>\n?$/.test(raw[type]))
    .map((type) => `${type}: the template's closed block doesn't end with the Priority line`);
}

// The doc's list in "The writing standard": - **Task** (`task`), 150: Why · …  →  [['task', 150, 'Why · …'], …]
function kindsFromDoc(text) {
  const start = text.indexOf('## The writing standard');
  if (start < 0) return [];
  const block = text.slice(start + 1).split('\n## ')[0];
  return [...block.matchAll(/^- \*\*[^*]+\*\* \(`([\w-]+)`\), (\d+): (.+)$/gm)].map((m) => [m[1], Number(m[2]), m[3].trim()]);
}

const kindOf = (type) => type.toLowerCase().replace(/ /g, '-');

// KINDS against the doc's list, both ways, and against each template's top part.
function kindErrors(docText, raw) {
  const errors = [];
  const doc = kindsFromDoc(docText);
  const want = Object.entries(KINDS).map(([kind, k]) => [kind, k.limit, k.labels.join(' · ')]);
  for (const [kind, limit, labels] of want) {
    const rows = doc.filter(([k]) => k === kind);
    if (rows.length !== 1) errors.push(`docs/issue-structure.md: ${rows.length} lines for the kind ${kind} in the writing standard, want 1`);
    else if (rows[0][1] !== limit || rows[0][2] !== labels) {
      errors.push(`docs/issue-structure.md: ${kind} is "${rows[0][1]}: ${rows[0][2]}", check-text.js has "${limit}: ${labels}"`);
    }
  }
  for (const [kind] of doc) {
    if (!Object.hasOwn(KINDS, kind)) errors.push(`docs/issue-structure.md: the kind ${kind} isn't in check-text.js`);
  }
  for (const [type, text] of Object.entries(raw)) {
    const labels = KINDS[kindOf(type)]?.labels.join(' · ');
    const got = labelsOf(text.split('<details>')[0]).map((l) => l.label).join(' · ');
    if (labels !== undefined && got !== labels) errors.push(`${type} template: the top part's labels are "${got}", want "${labels}"`);
  }
  return errors;
}

// The doc's table "IDs of checkable lines": | Requirements | `R` | … |  →  { heading: prefix }
function prefixesFromDoc(text) {
  const start = text.indexOf('### IDs of checkable lines');
  if (start < 0) return {};
  const block = text.slice(start + 1).split('\n#')[0];
  const out = {};
  for (const line of block.split('\n')) {
    const m = line.match(/^\|\s*([A-Z][\w -]*?)\s*\|\s*`([A-Z]+)`\s*\|/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

// reference.md's line "- **IDs.** … `R` (Requirements), …"  →  { heading: prefix }
function prefixesFromReference(text) {
  const line = text.split('\n').find((l) => l.startsWith('- **IDs.**'));
  if (!line) return {};
  const out = {};
  for (const m of line.matchAll(/`([A-Z]+)` \(([^)]+)\)/g)) out[m[2]] = m[1];
  return out;
}

function prefixListErrors(where, got) {
  const show = (map) => Object.entries(map).map(([h, p]) => `${p}=${h}`).sort().join(', ') || 'nothing';
  return show(got) === show(PREFIXES) ? [] : [`${where}: prefix list says ${show(got)}; PREFIXES says ${show(PREFIXES)}`];
}

// Reads only what the kit's issue forms use: `body:`, then `- type: <t>` items whose `attributes:`
// hold `key: text` or `key: |` blocks. Anything else under an item is an error, not a skip.
function parseForm(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l === 'body:');
  if (start < 0) return { fields: [], errors: ['no "body:"'] };
  const fields = [];
  const errors = [];
  let field = null;
  let block = null; // [key, indent]
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    const indent = line.length - line.trimStart().length;
    if (block && (line.trim() === '' || indent > block[1])) {
      field[block[0]] += `${line.slice(block[1] + 2)}\n`;
      continue;
    }
    block = null;
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const item = line.match(/^ {2}- type: (\w+)\s*$/);
    if (item) {
      field = { type: item[1] };
      fields.push(field);
      continue;
    }
    const kv = line.match(/^( {4,})([\w-]+):\s?(.*)$/);
    if (!field || !kv) {
      errors.push(`line ${i + 1}: unexpected "${line.trim()}"`);
      continue;
    }
    const [, sp, key, val] = kv;
    if (['attributes', 'validations', 'id', 'required'].includes(key)) continue;
    if (!['label', 'description', 'placeholder', 'value'].includes(key)) {
      errors.push(`line ${i + 1}: unexpected key "${key}"`);
      continue;
    }
    if (val === '|' || val === '|-') {
      field[key] = '';
      block = [key, sp.length];
    } else {
      field[key] = val.replace(/^(["'])(.*)\1$/, '$2');
    }
  }
  return { fields, errors };
}

function formErrors(name, text) {
  const where = `.github/ISSUE_TEMPLATE/${name}`;
  if (!(name in FORM_EXPECT)) return [`${where}: a form FORM_EXPECT doesn't list; add it with the prefixes it must carry`];
  const { fields, errors } = parseForm(text);
  const out = errors.map((e) => `${where}: ${e}`);
  const textareas = fields.filter((f) => f.type === 'textarea');
  if (!textareas.length) out.push(`${where}: no textarea field read`);
  const seen = new Set();
  for (const f of textareas) {
    const heading = FORM_LABELS[f.label] || f.label;
    const prefix = PREFIXES[heading];
    if (!prefix) continue;
    seen.add(prefix);
    if (f.value === undefined) {
      out.push(`${where}, ${f.label}: no "value:" skeleton (a placeholder isn't kept in the body)`);
      continue;
    }
    const e = idError(`${where}, ${f.label}`, prefix, f.value);
    if (e) out.push(e);
  }
  for (const prefix of FORM_EXPECT[name]) {
    if (!seen.has(prefix)) out.push(`${where}: no field for ${prefix}`);
  }
  return out;
}

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2];
  }
  return out;
}

function load(root = ROOT) {
  const skill = path.join(root, '.claude', 'skills', 'writing-issues');
  const dir = path.join(skill, 'templates');
  const templates = {};
  const raw = {};
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const type = file[0].toUpperCase() + file.slice(1, -3).replace(/-/g, ' ');
    raw[type] = fs.readFileSync(path.join(dir, file), 'utf8');
    templates[type] = sectionsFromTemplate(raw[type]);
  }
  const docText = fs.readFileSync(path.join(root, 'docs', 'issue-structure.md'), 'utf8');
  const reference = fs.readFileSync(path.join(skill, 'reference.md'), 'utf8');
  const formDir = path.join(root, '.github', 'ISSUE_TEMPLATE');
  const forms = {};
  for (const file of fs.readdirSync(formDir).filter((f) => /\.ya?ml$/.test(f) && f !== 'config.yml')) {
    forms[file] = fs.readFileSync(path.join(formDir, file), 'utf8');
  }
  return { doc: sectionsFromDoc(docText), docText, templates, raw, reference, forms };
}

// Every error, for the repo at root. Messages name files by their path in the repo.
function run(root = ROOT) {
  const { doc, docText, templates, raw, reference, forms } = load(root);
  return [
    ...compare(doc, templates),
    ...priorityLineErrors(templates, raw),
    ...kindErrors(docText, raw),
    ...templateIdErrors(raw),
    ...prefixListErrors('docs/issue-structure.md', prefixesFromDoc(docText)),
    ...prefixListErrors('.claude/skills/writing-issues/reference.md', prefixesFromReference(reference)),
    ...Object.entries(forms).flatMap(([name, text]) => formErrors(name, text)),
  ];
}

if (require.main === module) {
  const errors = run();
  for (const e of errors) console.error(`::error::${e}`);
  if (errors.length) process.exit(1);
  console.log(`issue bodies: ${TYPES.length} templates and ${Object.keys(KINDS).length} kinds of text match docs/issue-structure.md; ID placeholders, prefix lists and forms are in place`);
}

module.exports = {
  TYPES, SKILL, PREFIXES, FORM_LABELS, FORM_EXPECT,
  sectionsFromDoc, sectionBodies, sectionsFromTemplate, compare, priorityLineErrors, kindsFromDoc, kindErrors,
  idError, templateIdErrors, prefixesFromDoc, prefixesFromReference, prefixListErrors,
  parseForm, formErrors, frontmatter, load, run,
};
