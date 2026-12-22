// Run with: node --test ".claude/**/*.test.js"
// node:test, not a project's test runner: the hook is plain Node and must be testable
// in any project, with no dependency.
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  redact,
  issueFromBranch,
  repoFromRemote,
  entryFor,
  buildReport,
  renderComment,
  handle,
  markerFor,
  publish,
  prune,
  MAX_COMMENT,
} = require('./command-log');
const { execFileSync } = require('node:child_process');

const NOW = new Date('2026-11-01T10:00:00Z');
const event = (name, extra = {}) => ({ hook_event_name: name, session_id: 's1', ...extra });

describe('redact', () => {
  // Each case names the exact text that must disappear. Each one is caught by a
  // different pattern, so removing any pattern turns one case red.
  const cases = [
    ['echo ghp_abcdefghijklmnopqrstuvwxyz0123', 'ghp_abcdefghijklmnopqrstuvwxyz0123'],
    [
      'echo github_pat_11ABCDEFG0123456789_abcdefghij',
      'github_pat_11ABCDEFG0123456789_abcdefghij',
    ],
    ['echo sk-ant-api03-abcdefghijklmnop', 'sk-ant-api03-abcdefghijklmnop'],
    ['echo sk-abcdefghijklmnopqrstuvwx', 'sk-abcdefghijklmnopqrstuvwx'],
    ['echo sb_secret_abcdefghijkl', 'sb_secret_abcdefghijkl'],
    [
      'curl -H "X-Client: eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJlc2ln"',
      'c2lnbmF0dXJlc2ln',
    ],
    ['aws configure set aws_access_key_id AKIAABCDEFGHIJKLMNOP', 'AKIAABCDEFGHIJKLMNOP'],
    ['curl -H "Authorization: Bearer opaque-value-123"', 'opaque-value-123'],
    ['curl "https://x.test/?password=hunter2&user=me"', 'hunter2'],
    ['some-cli login --token tok_0123456789abcdef', 'tok_0123456789abcdef'],
    ['psql postgres://admin:hunter2@db.example.com/app', 'hunter2'],
  ];
  for (const [command, secret] of cases) {
    it(`hides the secret in ${command}`, () => {
      const out = redact(command);
      assert.ok(!out.includes(secret), out);
      assert.ok(out.includes('[REDACTED]'), out);
    });
  }

  it('leaves a command without secrets as it is', () => {
    const command = 'npm test -- --watch=false && git push -u origin feat/12-sign-in';
    assert.equal(redact(command), command);
  });

  it('keeps a variable name, which is not its value', () => {
    assert.ok(redact('gh api -H "Authorization: Bearer $GH_TOKEN" user').includes('[REDACTED]'));
    assert.equal(redact('echo $GH_TOKEN'), 'echo $GH_TOKEN');
  });
});

describe('issueFromBranch', () => {
  it('reads the issue from <type>/<issue>-<slug>', () => {
    assert.equal(issueFromBranch('feat/12-sign-in'), 12);
    assert.equal(issueFromBranch('chore/30-command-log'), 30);
  });
  it('gives null when the branch names no issue', () => {
    assert.equal(issueFromBranch('dev'), null);
    assert.equal(issueFromBranch('claude/magical-brown-uxcnx6'), null);
    assert.equal(issueFromBranch(''), null);
  });
});

describe('repoFromRemote', () => {
  const cases = [
    ['https://github.com/owner/repo', 'owner/repo'],
    ['https://github.com/owner/repo.git', 'owner/repo'],
    ['git@github.com:owner/repo.git', 'owner/repo'],
    ['http://local_proxy@127.0.0.1:41047/git/owner/repo', 'owner/repo'],
  ];
  for (const [url, repo] of cases) {
    it(`${url} → ${repo}`, () => assert.equal(repoFromRemote(url), repo));
  }
  it('gives null for no remote', () => assert.equal(repoFromRemote(''), null));
});

describe('entryFor', () => {
  it('records an attempt with the redacted command and the join key', () => {
    const entry = entryFor(
      event('PreToolUse', {
        tool_use_id: 't1',
        tool_input: { command: 'echo ghp_abcdefghijklmnopqrstuvwxyz0123' },
      }),
      NOW,
    );
    assert.deepEqual(entry, {
      ts: '2026-11-01T10:00:00.000Z',
      session: 's1',
      kind: 'attempt',
      id: 't1',
      command: 'echo [REDACTED]',
    });
  });
  it('records a failure with its error', () => {
    const entry = entryFor(
      event('PostToolUseFailure', { tool_use_id: 't1', error: 'Exit code 1' }),
      NOW,
    );
    assert.equal(entry.kind, 'failed');
    assert.equal(entry.error, 'Exit code 1');
  });
  it('ignores events it does not log', () => {
    assert.equal(entryFor(event('Notification'), NOW), null);
  });
});

describe('buildReport', () => {
  const lines = [
    {
      kind: 'session',
      session: 's1',
      cwd: '/repo',
      project: { deny: 3, ask: 1, allow: 2, sha256: 'abc' },
    },
    { kind: 'attempt', id: 'a', ts: '2026-11-01T10:00:01Z', command: 'echo hi' },
    { kind: 'ok', id: 'a' },
    { kind: 'attempt', id: 'b', ts: '2026-11-01T10:00:02Z', command: 'false' },
    { kind: 'failed', id: 'b', error: 'Exit code 1' },
    { kind: 'attempt', id: 'c', ts: '2026-11-01T10:00:03Z', command: 'git push origin dev' },
  ];

  it('gives each command its outcome, and a denied one none', () => {
    assert.deepEqual(
      buildReport(lines).rows.map((r) => [r.command, r.outcome]),
      [
        ['echo hi', 'ok'],
        ['false', 'failed (Exit code 1)'],
        ['git push origin dev', 'no result: denied, or the session ended'],
      ],
    );
  });

  it('renders a comment that counts failures and denials and carries its marker', () => {
    const text = renderComment('s1', 30, buildReport(lines));
    assert.ok(text.startsWith(markerFor('s1')));
    assert.ok(text.includes('3 commands · 1 failed · 1 with no result'));
    assert.ok(text.includes('project 3 deny / 1 ask / 2 allow'));
    assert.ok(text.includes('| `git push origin dev` | no result: denied, or the session ended |'));
  });

  it('says when no project settings were loaded', () => {
    const text = renderComment('s1', 30, buildReport([{ ...lines[0], project: null }]));
    assert.ok(text.includes('project **none**'));
  });

  it('keeps a comment under GitHub’s size limit by dropping the oldest rows', () => {
    const many = Array.from({ length: 2000 }, (_, i) => [
      {
        kind: 'attempt',
        id: `x${i}`,
        ts: '2026-11-01T10:00:00Z',
        command: `echo ${'y'.repeat(50)} ${i}`,
      },
      { kind: 'ok', id: `x${i}` },
    ]).flat();
    const text = renderComment('s1', 30, buildReport(many));
    assert.ok(text.length <= 60000);
    assert.ok(text.includes('echo yyyy'));
    assert.ok(text.includes(' 1999`'));
    assert.ok(text.includes('older rows cut'));
  });

  it('trims a 5,000-row log in one pass, newest rows kept', () => {
    const many = Array.from({ length: 5000 }, (_, i) => [
      { kind: 'attempt', id: `x${i}`, ts: '2026-11-01T10:00:00Z', command: `echo ${'z'.repeat(40)} ${i}` },
      { kind: 'ok', id: `x${i}` },
    ]).flat();
    const started = process.hrtime.bigint();
    const text = renderComment('s1', 30, buildReport(many));
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(text.length <= MAX_COMMENT, `${text.length}`);
    assert.ok(text.includes(' 4999`'));
    assert.ok(!text.includes(' 0`'));
    assert.ok(ms < 500, `took ${ms} ms`);
  });

  it('keeps every row, with no cut line, when the log fits', () => {
    const text = renderComment('s1', 30, buildReport(lines));
    assert.ok(!text.includes('older rows cut'));
  });
});

describe('handle', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'command-log-'));
    fs.mkdirSync(path.join(dir, '.claude'));
    fs.writeFileSync(
      path.join(dir, '.claude', 'settings.json'),
      JSON.stringify({ permissions: { deny: ['x', 'y'] } }),
    );
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const env = () => ({ CLAUDE_PROJECT_DIR: dir, HOME: dir, COMMAND_LOG_PUBLISH: '0' });
  const log = () =>
    fs
      .readFileSync(path.join(dir, '.claude', 'logs', 's1.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));

  it('writes the config line, then one line per event, to the session file', () => {
    handle(event('SessionStart', { cwd: dir, source: 'startup' }), env());
    handle(event('PreToolUse', { tool_use_id: 't', tool_input: { command: 'ls' } }), env());
    handle(event('PostToolUse', { tool_use_id: 't', duration_ms: 5 }), env());
    const [session, attempt, ok] = log();
    assert.equal(session.kind, 'session');
    assert.equal(session.cwd, '.', 'relative to the repo, never a home path');
    assert.deepEqual(
      { deny: session.project.deny, ask: session.project.ask, allow: session.project.allow },
      { deny: 2, ask: 0, allow: 0 },
    );
    assert.equal(attempt.kind, 'attempt');
    assert.equal(attempt.command, 'ls');
    assert.equal(attempt.session, 's1');
    assert.equal(ok.kind, 'ok');
    assert.equal(ok.id, 't');
  });

  it('does not publish when told not to', () => {
    assert.equal(handle(event('Stop'), env()), 'not published: COMMAND_LOG_PUBLISH=0');
  });
});

describe('the log folder', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'command-log-git-'));
    execFileSync('git', ['init', '-q', dir]);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = () => ({ CLAUDE_PROJECT_DIR: dir, HOME: dir, COMMAND_LOG_PUBLISH: '0' });
  const status = () => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' });

  it('ignores itself: the log is written and the tree stays clean', () => {
    handle(event('SessionStart', { cwd: dir }), env());
    handle(event('PreToolUse', { tool_use_id: 't', tool_input: { command: 'ls' } }), env());
    const log = path.join(dir, '.claude', 'logs', 's1.jsonl');
    assert.ok(fs.statSync(log).size > 0);
    assert.equal(status(), '');
  });

  it('control: without its .gitignore, the same log dirties the tree', () => {
    handle(event('PreToolUse', { tool_use_id: 't', tool_input: { command: 'ls' } }), env());
    fs.unlinkSync(path.join(dir, '.claude', 'logs', '.gitignore'));
    assert.match(status(), /\.claude\/logs\/s1\.jsonl/);
  });

  it('prunes logs older than 14 days and keeps a 13-day-old one', () => {
    const logs = path.join(dir, '.claude', 'logs');
    fs.mkdirSync(logs, { recursive: true });
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    for (const [name, age] of [['old.jsonl', 15], ['old.comment.json', 15], ['recent.jsonl', 13]]) {
      fs.writeFileSync(path.join(logs, name), '{}');
      const t = new Date(now - age * day);
      fs.utimesSync(path.join(logs, name), t, t);
    }
    assert.deepEqual(prune(logs, now).sort(), ['old.comment.json', 'old.jsonl']);
    assert.ok(fs.existsSync(path.join(logs, 'recent.jsonl')));
  });
});

describe('publish', () => {
  let dir;
  let branch;
  let calls;
  let replies;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'command-log-pub-'));
    branch = 'chore/30-command-log';
    calls = [];
    replies = [];
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const gitIn = (_cwd, args) =>
    args[0] === 'rev-parse' ? branch : 'https://github.com/owner/repo.git';
  // Each call takes the next scripted reply: a string, or an Error to throw.
  const run = (args) => {
    calls.push(args.filter((a) => !a.startsWith('.[]')).join(' '));
    const r = replies.shift();
    if (r instanceof Error) throw r;
    return r ?? '';
  };
  const http = (code) => Object.assign(new Error(`gh: HTTP ${code}`), { stderr: `gh: Not Found (HTTP ${code})` });
  const go = () => publish(dir, 's1', { run, gitIn });

  it('creates the comment at the first Stop, then PATCHes its id with no list call', () => {
    replies = ['101\n', ''];
    assert.match(go(), /posted/);
    assert.match(go(), /updated/);
    assert.deepEqual(calls, [
      'api -X POST repos/owner/repo/issues/30/comments --input - --jq .id',
      'api -X PATCH repos/owner/repo/issues/comments/101 --input -',
    ]);
  });

  it('a 404 makes one search, of the hook\'s own comments, and skips an outsider\'s', () => {
    replies = ['101\n'];
    go();
    const marker = 'true';
    replies = [
      http(404),
      'me\n',
      `555\tstranger\thttps://api.github.com/repos/owner/repo/issues/30\t${marker}\n` +
        `202\tme\thttps://api.github.com/repos/owner/repo/issues/30\t${marker}\n`,
      '',
    ];
    calls = [];
    assert.match(go(), /updated/);
    assert.equal(calls.filter((c) => c.includes('issues/comments?')).length, 1, 'one search');
    assert.equal(calls.at(-1), 'api -X PATCH repos/owner/repo/issues/comments/202 --input -');
  });

  it('a 500 makes no search and fails', () => {
    replies = ['101\n'];
    go();
    replies = [http(500)];
    calls = [];
    assert.throws(go, /HTTP 500/);
    assert.equal(calls.length, 1);
  });

  it('a branch change creates the comment on the new issue', () => {
    replies = ['101\n'];
    go();
    branch = 'chore/31-other';
    replies = ['102\n'];
    calls = [];
    assert.match(go(), /posted the command log on owner\/repo#31/);
    assert.deepEqual(calls, ['api -X POST repos/owner/repo/issues/31/comments --input - --jq .id']);
  });

  it('publishes nothing on a branch that names no issue', () => {
    branch = 'claude/some-session';
    assert.match(go(), /not published/);
    assert.deepEqual(calls, []);
  });
});
