// Run with: node --test (from the repo root)
// The cases where an agent stops after `Ready` are written twice (ADR 0051): in the account rules, for every repo,
// and in the kit rules, for the repos that follow the kit. This keeps the two blocks equal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = ['account/CLAUDE.md', '.claude/kit-rules.md'];

function stopErrors(texts) {
  const blocks = FILES.map((f) => texts[f].match(/<!-- stops:start -->\n([\s\S]*?)<!-- stops:end -->/)?.[1]);
  const errors = FILES.filter((f, i) => !blocks[i]?.trim()).map((f) => `${f}: no stops block`);
  if (!errors.length && blocks[0] !== blocks[1]) errors.push(`the stops block differs between ${FILES.join(' and ')}`);
  return errors;
}

const read = () => Object.fromEntries(FILES.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));

test('the two stops blocks are equal', () => {
  assert.deepEqual(stopErrors(read()), []);
});

test('a word changed in either copy fails, and so does a lost block', () => {
  for (const f of FILES) {
    const texts = read();
    const changed = texts[f].replace('a secret.', 'a token.');
    assert.notEqual(changed, texts[f]);
    assert.match(stopErrors({ ...texts, [f]: changed }).join(), /the stops block differs/);
    assert.deepEqual(stopErrors({ ...texts, [f]: texts[f].replace('<!-- stops:end -->', '') }), [`${f}: no stops block`]);
  }
});
