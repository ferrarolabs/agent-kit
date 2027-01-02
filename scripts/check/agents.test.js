// Run with: node --test (from the repo root)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseFrontmatter, agentErrors, refuterErrors, check } = require('./agents');

const ROOT = path.join(__dirname, '..', '..');

const RULES = '<!-- refuter:rules:start -->\nRules.\n<!-- refuter:rules:end -->';
function agent(name, { fm, body = `\n${RULES}\n` } = {}) {
  const front = fm ?? `name: ${name}\ndescription: Test agent.\nmodel: claude-opus-5-5\ntools: Read, Grep, Glob`;
  return { file: `${name}.md`, text: `---\n${front}\n---\n${body}` };
}
const errs = (fn, ...a) => fn(...a).join('\n');

test('the repo passes', () => {
  assert.deepEqual(check(), []);
});

test('the cold reader keeps Read only: no shell, no network, no MCP', () => {
  const text = fs.readFileSync(path.join(ROOT, '.claude', 'agents', 'cold-reader.md'), 'utf8');
  const { fields } = parseFrontmatter(text);
  assert.equal(fields.name, 'cold-reader');
  assert.match(fields.model, /^claude-[a-z]+-\d+-\d+$/, 'model is a full id (model policy)');
  assert.equal(fields.tools, 'Read', 'Read only: no shell, no network, no MCP');
});

test('a missing tools line is caught: without it an agent gets every tool', () => {
  const a = agent('x', { fm: 'name: x\ndescription: d\nmodel: claude-opus-5-5' });
  assert.match(errs(agentErrors, [a]), /x\.md: tools is missing/);
});

test('tools as a YAML list is caught', () => {
  const a = agent('x', { fm: 'name: x\ndescription: d\nmodel: claude-opus-5-5\ntools:\n  - Read' });
  const out = errs(agentErrors, [a]);
  assert.match(out, /tools is missing or empty/);
  assert.match(out, /not "key: value" on one line: "- Read"/);
});

test('an alias or a missing model is caught', () => {
  assert.match(errs(agentErrors, [agent('x', { fm: 'name: x\ndescription: d\nmodel: sonnet\ntools: Read' })]), /model "sonnet" is not a full id/);
  assert.match(errs(agentErrors, [agent('x', { fm: 'name: x\ndescription: d\ntools: Read' })]), /model "" is not a full id/);
});

test('a name that differs from the file, and a bad description, are caught', () => {
  assert.match(errs(agentErrors, [agent('x', { fm: 'name: y\ndescription: d\nmodel: claude-opus-5-5\ntools: Read' })]), /name is "y", must be "x"/);
  assert.match(errs(agentErrors, [agent('x', { fm: 'name: x\ndescription:\nmodel: claude-opus-5-5\ntools: Read' })]), /description is missing/);
  const long = 'a'.repeat(251);
  assert.match(errs(agentErrors, [agent('x', { fm: `name: x\ndescription: ${long}\nmodel: claude-opus-5-5\ntools: Read` })]), /251 characters/);
});

test('no frontmatter is caught', () => {
  assert.match(errs(agentErrors, [{ file: 'x.md', text: 'just text' }]), /x\.md: no frontmatter/);
});

test('a non-refuter agent may have other keys and tools', () => {
  const critic = agent('critic', { fm: 'name: critic\ndescription: d\nmodel: claude-opus-5-5\ntools: Read, Bash\npermissionMode: plan' });
  assert.deepEqual(agentErrors([critic]), []);
  assert.deepEqual(refuterErrors([critic, agent('refuter')]), []);
});

const refuter = (fm, body) => agent('refuter', { fm: fm && `name: refuter\ndescription: d\nmodel: claude-opus-5-5\n${fm}`, body });

test('the refuter with any tool beyond Read, Grep and Glob is caught', () => {
  assert.deepEqual(refuterErrors([refuter('tools: Read, Grep, Glob')]), []);
  for (const t of ['Bash', 'WebFetch', 'Write', 'mcp__x__y']) {
    assert.match(errs(refuterErrors, [refuter(`tools: Read, ${t}`)]), new RegExp(`refuter\\.md: tool "${t}" is not allowed`));
  }
});

test('the refuter with an extra key is caught', () => {
  assert.match(errs(refuterErrors, [refuter('tools: Read\npermissionMode: bypassPermissions')]), /a refuter has exactly name, description, model, tools/);
});

test('a missing or empty rules block is caught', () => {
  assert.match(errs(refuterErrors, [refuter(null, '\nno block\n')]), /refuter\.md: no rules block/);
  assert.match(errs(refuterErrors, [refuter(null, '\n<!-- refuter:rules:start -->\n<!-- refuter:rules:end -->\n')]), /no rules block/);
});

test('no refuter, or a refuter-*.md beside it, is caught', () => {
  assert.deepEqual(refuterErrors([agent('cold-reader')]), ['refuter.md: missing']);
  assert.match(errs(refuterErrors, [refuter(), agent('refuter-offline')]), /^refuter-offline\.md: there is one refuter/);
});

test('the real refuter, given a shell or a second file, fails the check of the repo', () => {
  const os = require('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-'));
  const dir = path.join(root, '.claude', 'agents');
  fs.mkdirSync(dir, { recursive: true });
  const real = fs.readFileSync(path.join(ROOT, '.claude', 'agents', 'refuter.md'), 'utf8');
  const file = path.join(dir, 'refuter.md');
  fs.writeFileSync(file, real);
  assert.deepEqual(check(root), []);
  fs.writeFileSync(file, real.replace('tools: Read, Grep, Glob', 'tools: Read, Grep, Glob, Bash'));
  assert.match(check(root).join('\n'), /refuter\.md: tool "Bash" is not allowed/);
  fs.writeFileSync(file, real);
  fs.writeFileSync(path.join(dir, 'refuter-x.md'), real);
  assert.match(check(root).join('\n'), /refuter-x\.md: there is one refuter/);
  fs.rmSync(root, { recursive: true });
});
