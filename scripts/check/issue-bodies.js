// Keeps the issue bodies agents write in one shape (docs/issue-structure.md, ADR 0035):
// - each writing-issues template has the sections of the doc's table "The body of each type",
//   ends its closed block with the Priority line, and holds an ID skeleton line (`- **R1** · …`) in each section with a prefix;
// - the doc's list in "The writing standard" and each template's top part equal KINDS in the skill's
//   check-text.js, the one source of the labels and the limits (ADR 0043);
// - each template has one short hint per section, for a person or an agent alike;
// - GitHub's templates (.github/ISSUE_TEMPLATE/) are the skill's, word for word, under their front matter;
// - each type's guide (types/<type>.md) covers every section of its type, and its example follows the rules (ADR 0044);
// - the prefix list in the doc and in the skill's reference.md equals PREFIXES below.
// Run: node scripts/check/issue-bodies.js
const fs = require('node:fs');
const path = require('node:path');
const { KINDS, labelsOf, check: checkText } = require('../../.claude/skills/writing-issues/check-text');

const ROOT = path.join(__dirname, '..', '..');
const SKILL = path.join(ROOT, '.claude', 'skills', 'writing-issues');
const TYPES = ['Epic', 'User story', 'Technical story', 'Task', 'Bug', 'Decision'];

// Section heading → ID prefix. Containers have neither section: their checks are their last sub-issue (ADR 0044).
const PREFIXES = {
  Requirements: 'R',
  'Done when': 'D',
};
const CONTAINERS = ['Epic', 'User story', 'Technical story'];

// GitHub's templates: name and about, as the "New issue" page shows them. GitHub hides a name of 3
// characters or fewer, so Bug is "Bug report".
const GITHUB = {
  Task: { name: 'Task', about: 'One change, done in one go. Not sure? Pick this.' },
  Bug: { name: 'Bug report', about: 'Something that works wrongly today.' },
  Decision: { name: 'Decision', about: 'One question only the owner can answer.', title: '"Decide: "' },
  'User story': { name: 'User story', about: 'Groups the tasks behind one result a user notices.' },
  'Technical story': { name: 'Technical story', about: 'Groups the tasks behind one result no user notices.' },
  Epic: { name: 'Epic', about: 'Groups stories and tasks that reach a broad goal.' },
};
const LINT_LINE = '<!-- markdownlint-disable-file MD033 MD041 -->\n';
const PUBLIC_LINE = '<!-- This issue can be public: no passwords, keys or personal data. -->\n';
const PRIORITY_LINE = '**Priority**: <!-- 1 to 100 and why. By hand? Leave it empty: an agent sets it. -->\n';
const MAX_HINT = 200; // characters
const MAX_GUIDE = 700; // words
const MAX_TASK_GUIDE = 850; // a Task's also shows an Approach (ADR 0051)
const MAX_EXAMPLE = 300; // words in the example's details
const MAX_TASK_EXAMPLE = 400; // a Task's also holds its Approach (ADR 0051)
const MAX_TITLE = 80; // characters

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
    if (CONTAINERS.includes(type) && ID_ANY.test(text)) errors.push(`${type} template: an ID line, but a container has nothing to prove`);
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

const fileOf = (type) => `${type.toLowerCase().replace(/ /g, '-')}.md`;
const typeOf = (file) => file[0].toUpperCase() + file.slice(1, -3).replace(/-/g, ' ');
const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;

// Each hint of a skill template: one per section, short, and naming nothing a person on GitHub doesn't have.
function hintErrors(raw) {
  const errors = [];
  for (const [type, text] of Object.entries(raw)) {
    const where = `${type} template`;
    if (!text.startsWith(LINT_LINE + PUBLIC_LINE)) errors.push(`${where}: doesn't start with the lint line and the line on public issues`);
    if (!text.includes(`\n${PRIORITY_LINE}`)) errors.push(`${where}: the Priority hint isn't the agreed one`);
    for (const [heading, body] of sectionBodies(text)) {
      const hints = body.split('**Priority**')[0].match(/<!--[\s\S]*?-->/g) || [];
      if (hints.length !== 1) errors.push(`${where}, ${heading}: ${hints.length} hints, want 1`);
    }
    for (const [hint] of text.slice(LINT_LINE.length).matchAll(/<!--[\s\S]*?-->/g)) {
      const short = `${hint.slice(0, 40)}…`;
      if (hint.length > MAX_HINT) errors.push(`${where}: hint of ${hint.length} characters, at most ${MAX_HINT}: ${short}`);
      if (/\.(?:js|md)\b|SKILL|set by the agent/.test(hint)) errors.push(`${where}: a hint names what a person on GitHub doesn't have: ${short}`);
    }
  }
  return errors;
}

// .github/ISSUE_TEMPLATE/: the six files and nothing else, each the skill's template under its front matter.
function githubErrors(github, raw) {
  const errors = [];
  const at = (file) => `.github/ISSUE_TEMPLATE/${file}`;
  for (const file of Object.keys(github)) {
    if (file !== 'config.yml' && !TYPES.some((t) => fileOf(t) === file)) errors.push(`${at(file)}: not a template of a type`);
  }
  for (const type of TYPES) {
    const file = fileOf(type);
    const text = github[file];
    if (text === undefined) {
      errors.push(`${at(file)}: missing`);
      continue;
    }
    const want = { ...GITHUB[type], type };
    const got = frontmatter(text) || {};
    for (const key of new Set([...Object.keys(want), ...Object.keys(got)])) {
      if (got[key] !== want[key]) errors.push(`${at(file)}: front matter ${key} is ${got[key] ?? 'missing'}, want ${want[key] ?? 'none'}`);
    }
    const body = text.replace(/^---\n[\s\S]*?\n---\n\n/, '');
    if (raw[type] !== undefined && LINT_LINE + body !== raw[type]) errors.push(`${at(file)}: the text isn't the skill's template`);
  }
  return errors;
}

// A guide: { items: { section: text }, title, example }.
function parseGuide(text) {
  const [list, rest = ''] = text.split('\n## Example\n');
  const items = {};
  for (const m of (list.split('\n## What goes in, what stays out\n')[1] || '').matchAll(/^- \*\*([^*]+)\.\*\* (.+)$/gm)) items[m[1]] = m[2];
  return {
    items,
    title: rest.match(/^Title: \*\*(.+)\*\*$/m)?.[1] ?? '',
    example: rest.match(/^````markdown\n([\s\S]*?)^````$/m)?.[1] ?? '',
  };
}

// The sections whose guide must also say what stays out. The others have nothing people put there by mistake.
const NO_OUT = {
  Task: ['Out of scope'],
  Bug: ['Impact', 'Out of scope', 'Open questions'],
  Decision: ['Recommendation', 'Open questions'],
  Epic: ['Out of scope', 'Open questions'],
  'User story': ['Out of scope', 'Open questions'],
  'Technical story': ['Out of scope', 'Open questions'],
};

function guideErrors(guides, doc) {
  const errors = [];
  for (const type of Object.keys(guides)) {
    if (!TYPES.includes(type)) errors.push(`${type} guide: a guide for a type that doesn't exist`);
  }
  for (const type of TYPES) {
    const where = `${type} guide`;
    if (guides[type] === undefined) {
      errors.push(`${where}: missing`);
      continue;
    }
    const { items, title, example } = parseGuide(guides[type]);
    const sections = doc[type] || [];
    if (Object.keys(items).join(' · ') !== sections.join(' · ')) errors.push(`${where}: covers "${Object.keys(items).join(' · ')}", the doc has "${sections.join(' · ')}"`);
    for (const [section, item] of Object.entries(items)) {
      if (!/^In: \S/.test(item)) errors.push(`${where}, ${section}: doesn't start with "In:"`);
      if (!NO_OUT[type].includes(section) && !/ Out: \S/.test(item)) errors.push(`${where}, ${section}: doesn't say what stays out`);
    }
    const words = wordCount(guides[type]);
    const most = type === 'Task' ? MAX_TASK_GUIDE : MAX_GUIDE;
    if (words > most) errors.push(`${where}: ${words} words, at most ${most}`);
    errors.push(...exampleErrors(type, title, example, sections).map((e) => `${type} example: ${e}`));
  }
  return errors;
}

// A filled body: what an agent copies, so it breaks no rule. Open questions and Context may be absent.
function exampleErrors(type, title, text, sections) {
  if (!text) return ['none found'];
  const errors = [...checkText(kindOf(type), text).errors];
  if (!title || title.length > MAX_TITLE) errors.push(`title of ${title.length} characters, want 1 to ${MAX_TITLE}`);
  if (/^\w+(\([^)]*\))?!?: /.test(title) !== (type === 'Decision') || (type === 'Decision' && !title.startsWith('Decide: '))) {
    errors.push(`title "${title}": only a Decision has a prefix, "Decide: "`);
  }
  const optional = ['Context', 'Open questions'];
  const got = sectionBodies(text);
  const want = sections.filter((s) => !optional.includes(s) || got.some(([h]) => h === s));
  if (got.map(([h]) => h).join(' · ') !== want.join(' · ')) errors.push(`sections are "${got.map(([h]) => h).join(' · ')}", want "${want.join(' · ')}"`);
  if (/<!--/.test(text)) errors.push('a hint is left');
  if (/…/.test(text)) errors.push('a skeleton line is left');
  for (const [heading, body] of got) {
    const e = PREFIXES[heading] && idError(heading, PREFIXES[heading], body);
    if (e) errors.push(e);
    if (heading === 'Requirements' && body.split('\n').some((l) => l.startsWith('- ') && !/ · Verified by: (?:test|e2e|owner) — \S/.test(l))) errors.push('a requirement without "Verified by"');
    if (heading === 'Done when' && /\bPRs?\b|\bmerged\b|\bCI\b/.test(body)) errors.push('Done when speaks of the PR, which can\'t be true when it opens');
    if (heading === 'Goal' && CONTAINERS.includes(type) && !/^Proven by the last sub-issue: \S/m.test(body)) errors.push('the Goal has no "Proven by the last sub-issue:" line');
  }
  if (!/^\*\*Priority\*\*: \d{1,3}, set by the agent: \S/m.test(text)) errors.push('no Priority with its number and reason');
  const details = wordCount(text.slice(text.indexOf('<details>')));
  const most = type === 'Task' ? MAX_TASK_EXAMPLE : MAX_EXAMPLE;
  if (details > most) errors.push(`${details} words in the details, at most ${most}`);
  return errors;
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
    const type = typeOf(file);
    raw[type] = fs.readFileSync(path.join(dir, file), 'utf8');
    templates[type] = sectionsFromTemplate(raw[type]);
  }
  const docText = fs.readFileSync(path.join(root, 'docs', 'issue-structure.md'), 'utf8');
  const reference = fs.readFileSync(path.join(skill, 'reference.md'), 'utf8');
  const guides = {};
  for (const file of fs.readdirSync(path.join(skill, 'types'))) guides[typeOf(file)] = fs.readFileSync(path.join(skill, 'types', file), 'utf8');
  const githubDir = path.join(root, '.github', 'ISSUE_TEMPLATE');
  const github = {};
  for (const file of fs.readdirSync(githubDir)) github[file] = fs.readFileSync(path.join(githubDir, file), 'utf8');
  return { doc: sectionsFromDoc(docText), docText, templates, raw, reference, guides, github };
}

// Every error, for the repo at root. Messages name files by their path in the repo.
function run(root = ROOT) {
  const { doc, docText, templates, raw, reference, guides, github } = load(root);
  return [
    ...compare(doc, templates),
    ...priorityLineErrors(templates, raw),
    ...kindErrors(docText, raw),
    ...templateIdErrors(raw),
    ...prefixListErrors('docs/issue-structure.md', prefixesFromDoc(docText)),
    ...prefixListErrors('.claude/skills/writing-issues/reference.md', prefixesFromReference(reference)),
    ...hintErrors(raw),
    ...githubErrors(github, raw),
    ...guideErrors(guides, doc),
  ];
}

if (require.main === module) {
  const errors = run();
  for (const e of errors) console.error(`::error::${e}`);
  if (errors.length) process.exit(1);
  console.log(`issue bodies: ${TYPES.length} templates and ${Object.keys(KINDS).length} kinds of text match docs/issue-structure.md; GitHub's templates equal the skill's, and each type has its guide`);
}

module.exports = {
  TYPES, SKILL, PREFIXES, GITHUB,
  sectionsFromDoc, sectionBodies, sectionsFromTemplate, compare, priorityLineErrors, kindsFromDoc, kindErrors,
  idError, templateIdErrors, prefixesFromDoc, prefixesFromReference, prefixListErrors,
  hintErrors, githubErrors, parseGuide, guideErrors, frontmatter, load, run,
};
