// Run with: node --test ".claude/**/*.test.js"
// The declared file's rules, each seen failing on its own case. Synced with the skill: it reads no
// file of the repo, so it runs the same in every repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const d = require('./declared');

const ids = (cfg, opts) => d.declaredErrors(cfg, opts).map((e) => e.id);

// A declared file with every rule passing.
function filled(over = {}) {
  return {
    userFacing: true,
    primary: 'phone',
    viewports: [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1366, height: 768 }],
    command: 'make pass --',
    testFolder: 'ui-tests',
    runFolder: 'ui-tests/tmp',
    helpers: { viewport: 'useViewport', shot: 'shot', failRequest: null },
    owner: 'someone',
    postCheck: null,
    notes: [],
    ...over,
  };
}

test('a filled-in declared file passes every rule', () => {
  assert.deepEqual(d.declaredErrors(filled()), []);
});

test('userFacing false skips every rule, whatever else is left in the file', () => {
  assert.deepEqual(d.declaredErrors({ userFacing: false }), []);
  assert.deepEqual(d.declaredErrors(filled({ userFacing: false, primary: 'nowhere', command: '<x>' })), []);
});

test('each declared-file rule fails on its own case', () => {
  const cases = {
    'primary-listed': filled({ primary: 'watch' }),
    'unique-names': filled({ viewports: [{ name: 'phone', width: 1, height: 1 }, { name: 'phone', width: 2, height: 2 }] }),
    'at-most-8': filled({ viewports: Array.from({ length: 9 }, (_, i) => ({ name: i ? `v${i}` : 'phone', width: 10, height: 10 })) }),
    'all-keys': filled({ owner: '' }),
    'no-placeholder': filled({ testFolder: '<the test folder>' }),
  };
  for (const [id, cfg] of Object.entries(cases)) assert.deepEqual(ids(cfg), [id], id);
  for (const bad of [0, -5, 390.5, '390']) {
    assert.deepEqual(ids(filled({ viewports: [{ name: 'phone', width: bad, height: 844 }] })), ['positive-sizes'], String(bad));
  }
  assert.deepEqual(ids(filled(), { ignored: () => false }), ['run-folder-ignored']);
});

test('run-folder-ignored asks git about a path inside the folder, which may not exist yet', () => {
  const asked = [];
  d.declaredErrors(filled(), { ignored: (f) => asked.push(f) || true });
  assert.deepEqual(asked, ['ui-tests/tmp/pass-1']);
});

test('the rules split into shape and filled-in, with no id in both', () => {
  assert.deepEqual([...d.RULES].sort(), [...new Set([...d.SHAPE_RULES, ...d.FILLED_RULES])].sort());
  assert.equal(d.RULES.length, d.SHAPE_RULES.length + d.FILLED_RULES.length);
});
