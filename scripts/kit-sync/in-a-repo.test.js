// Run with: node --test (from the repo root)
// The kit's own tests travel with it, so they must pass in a repo that is not agent-kit. This one puts
// the real kit in an empty repo, as a merged sync PR would, and runs them there.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { loadKit } = require('./kit');
const { planRepo } = require('./plan');

test('a freshly synced repo with a CI workflow passes the kit\'s tests', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synced-'));
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  const { changes } = planRepo({ kit: loadKit(), tree: new Map(), texts: { lock: null, settings: null, claude: null }, history: () => null });
  changes.forEach((c) => write(c.path, c.text));
  write('.github/workflows/ci.yml', 'name: CI\non: pull_request\n');
  execFileSync('git', ['init', '-q', dir]);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // or the inner run reports to the outer one
  const r = spawnSync('node', ['--test', '--test-reporter=tap', '**/*.test.js', '.claude/**/*.test.js'], { cwd: dir, env, encoding: 'utf8' });
  assert.deepEqual(r.stdout.match(/^not ok .*/gm) ?? [], []);
  assert.ok(Number(r.stdout.match(/^# pass (\d+)/m)?.[1]) > 40, 'control: the tests ran');
  assert.equal(r.status, 0);
});

test('274 R3: a repo with no issue templates gets the six, equal to agent-kit\'s', () => {
  const dir = '.github/ISSUE_TEMPLATE/';
  const { changes } = planRepo({ kit: loadKit(), tree: new Map(), texts: { lock: null, settings: null, claude: null }, history: () => null });
  const got = changes.filter((c) => c.path.startsWith(dir)).map((c) => [c.path, c.action, c.text]);
  // Read from disk, not from the kit: the kit compared with itself would always agree.
  const want = ['bug', 'decision', 'epic', 'task', 'technical-story', 'user-story']
    .map((t) => [`${dir}${t}.md`, 'add', fs.readFileSync(path.join(__dirname, '..', '..', dir, `${t}.md`), 'utf8')]);
  assert.deepEqual(got, want);
});
