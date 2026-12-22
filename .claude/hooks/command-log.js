#!/usr/bin/env node
// Command log: a record of every Bash command an agent ran in this repo.
//
// Claude Code runs this script as a hook (see .claude/settings.json) and passes the
// event as JSON on stdin. One JSON line per event goes to .claude/logs/<session>.jsonl:
//   session   SessionStart: which settings this session loaded (the config log)
//   attempt   PreToolUse: the agent asked to run a command
//   ok        PostToolUse: it ran and exited 0
//   failed    PostToolUseFailure: it ran and failed, with the error ("Exit code 1")
// A denied command fires PreToolUse and nothing after it, so an attempt without an
// outcome reads as "denied, or the session ended first".
//
// On Stop, the log is upserted as one comment on the issue named by the branch, so
// it outlives a cloud container. The first Stop on an issue branch creates the comment
// and stores its id with the issue; later Stops PATCH that id, with no list call. Only a
// 404 sends one search, of the hook's own comments. The log folder ignores itself
// (.claude/logs/.gitignore): a committed log would dirty the tree after every command,
// and the cloud Stop hook would never let the session end. Logs older than 14 days are
// pruned at SessionStart. A repo opts out of publishing with COMMAND_LOG_PUBLISH=0.
//
// Every line carries the join key (session id + issue). Secrets are redacted before
// anything is written: the repo is public. A logging hook must never stop the agent,
// so every error goes to stderr and the script exits 0.

const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SECRET_PATTERNS = [
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{10,}/g, // Anthropic
  /\bsk-[A-Za-z0-9]{20,}/g,
  /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}/g, // Supabase keys
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWTs, incl. Supabase anon keys
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /(authorization:\s*(?:bearer|token|basic)\s+)[^\s'"]+/gi,
  /((?:password|passwd|secret|token|api[_-]?key)\s*[=:]\s*)[^\s'"&]+/gi,
  /(--(?:password|token|api-key)[= ])[^\s'"]+/gi,
  /(:\/\/[^/\s:@]+:)[^@\s/]+@/g, // credentials in a URL
];

function redact(text) {
  let out = String(text);
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (match, prefix) =>
      typeof prefix === 'string' && match.startsWith(prefix)
        ? `${prefix}[REDACTED]${match.endsWith('@') ? '@' : ''}`
        : '[REDACTED]',
    );
  }
  return out;
}

// feat/12-sign-in → 12. Branches without an issue number give null.
function issueFromBranch(branch) {
  const match = /^[a-z]+\/(\d+)-/.exec(branch || '');
  return match ? Number(match[1]) : null;
}

// https://github.com/owner/repo(.git), git@github.com:owner/repo.git, or a
// proxy URL ending in /owner/repo → "owner/repo".
function repoFromRemote(url) {
  const match = /[/:]([^/:\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec((url || '').trim());
  return match ? `${match[1]}/${match[2]}` : null;
}

function entryFor(event, now = new Date()) {
  const base = { ts: now.toISOString(), session: event.session_id };
  switch (event.hook_event_name) {
    case 'PreToolUse':
      return {
        ...base,
        kind: 'attempt',
        id: event.tool_use_id,
        command: redact(event.tool_input?.command ?? ''),
      };
    case 'PostToolUse':
      return { ...base, kind: 'ok', id: event.tool_use_id, ms: event.duration_ms };
    case 'PostToolUseFailure':
      return {
        ...base,
        kind: event.is_interrupt ? 'interrupted' : 'failed',
        id: event.tool_use_id,
        error: redact(event.error ?? ''),
        ms: event.duration_ms,
      };
    default:
      return null;
  }
}

// Where the session started, relative to the repo: a home path names the machine's user.
function relativeCwd(projectDir, cwd) {
  if (!cwd) return null;
  return path.relative(projectDir, cwd).split(path.sep).join('/') || '.';
}

function settingsSummary(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const json = JSON.parse(raw);
    const p = json.permissions || {};
    return {
      sha256: crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12),
      allow: (p.allow || []).length,
      ask: (p.ask || []).length,
      deny: (p.deny || []).length,
      hooks: Object.keys(json.hooks || {}),
    };
  } catch {
    return null;
  }
}

// One row per command, in the order they were attempted.
function buildReport(lines) {
  const rows = [];
  const byId = new Map();
  let config = null;
  for (const line of lines) {
    if (line.kind === 'session') config = line;
    if (line.kind === 'attempt') {
      const row = {
        ts: line.ts,
        command: line.command,
        outcome: 'no result: denied, or the session ended',
      };
      rows.push(row);
      if (line.id) byId.set(line.id, row);
    }
    const row = line.id && line.kind !== 'attempt' ? byId.get(line.id) : null;
    if (row && line.kind === 'ok') row.outcome = 'ok';
    if (row && line.kind === 'failed') row.outcome = `failed (${line.error || 'error'})`;
    if (row && line.kind === 'interrupted') row.outcome = 'interrupted';
  }
  return { config, rows };
}

function markerFor(session) {
  return `<!-- command-log:${session} -->`;
}

const MAX_COMMENT = 60000;

function renderComment(session, issue, report) {
  const { config, rows } = report;
  const denied = rows.filter((r) => r.outcome.startsWith('no result')).length;
  const failed = rows.filter((r) => r.outcome.startsWith('failed')).length;
  const cell = (s) =>
    String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ⏎ ').replace(/`/g, "'");
  const header = [
    markerFor(session),
    `### Command log · session \`${session}\` · #${issue}`,
    '',
    `${rows.length} commands · ${failed} failed · ${denied} with no result (denied, or the session ended).`,
    config
      ? `Settings loaded: project ${config.project ? `${config.project.deny} deny / ${config.project.ask} ask / ${config.project.allow} allow, sha ${config.project.sha256}` : '**none**'} · user ${config.user ? `${config.user.deny} deny` : 'none'} · started in \`${config.cwd}\` (relative to the repo).`
      : 'No session line: the log started mid-session.',
    '',
    '<details><summary>Every command</summary>',
    '',
    '| time (UTC) | command | outcome |',
    '|---|---|---|',
  ];
  const footer = [
    '',
    '</details>',
    '',
    '_Written by `.claude/hooks/command-log.js`, upserted at every Stop._',
  ];
  const row = (r) => `| ${r.ts.slice(11, 19)} | \`${cell(r.command)}\` | ${cell(r.outcome)} |`;
  const cut = '| … | _older rows cut to fit a comment_ | |';
  // One pass, newest first: keep rows while they fit, then build the text once.
  const fixed = [...header, ...footer].join('\n').length + cut.length + 1;
  const kept = [];
  let size = fixed;
  for (let i = rows.length - 1; i >= 0; i--) {
    const line = row(rows[i]);
    if (size + line.length + 1 > MAX_COMMENT && kept.length > 0) break;
    kept.push(line);
    size += line.length + 1;
  }
  kept.reverse();
  const body = kept.length < rows.length ? [cut, ...kept] : kept;
  return [...header, ...body, ...footer].join('\n');
}

function git(cwd, args) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

const LOG_DIR = path.join('.claude', 'logs');
const KEEP_DAYS = 14;

function logPath(projectDir, session) {
  return path.join(projectDir, LOG_DIR, `${session}.jsonl`);
}

// The comment this session posted, with the issue it is on: { repo, issue, id }.
function statePath(projectDir, session) {
  return path.join(projectDir, LOG_DIR, `${session}.comment.json`);
}

// The folder ignores itself, so no repo needs a .gitignore line for it.
function ensureLogDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(dir, '.gitignore');
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '*\n');
}

function append(file, entry) {
  ensureLogDir(path.dirname(file));
  fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
}

// Deletes the session files not touched for KEEP_DAYS days. Returns the names it deleted.
function prune(dir, now = Date.now()) {
  if (!fs.existsSync(dir)) return [];
  const limit = now - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const gone = [];
  for (const name of fs.readdirSync(dir)) {
    if (!/\.(jsonl|comment\.json)$/.test(name)) continue;
    const file = path.join(dir, name);
    if (fs.statSync(file).mtimeMs < limit) {
      fs.unlinkSync(file);
      gone.push(name);
    }
  }
  return gone;
}

function readLog(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function gh(args, input) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 20000,
  });
}

const is404 = (error) => /HTTP 404/.test(`${error?.stderr ?? ''} ${error?.message ?? ''}`);

function readState(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// After a 404: the newest 100 comments of the repo, this hook's own only (same author,
// same marker, on this issue). An outsider's comment with the marker is never taken.
function findOwnComment(run, repo, issue, marker) {
  let login;
  try {
    login = run(['api', 'user', '--jq', '.login']).trim();
  } catch {
    return null;
  }
  if (!login) return null;
  const out = run([
    'api',
    `repos/${repo}/issues/comments?sort=created&direction=desc&per_page=100`,
    '--jq',
    '.[] | [.id, .user.login, .issue_url, (.body | startswith("' + marker + '"))] | @tsv',
  ]);
  for (const line of out.split('\n').filter(Boolean)) {
    const [id, author, issueUrl, marked] = line.split('\t');
    if (marked === 'true' && author === login && issueUrl.endsWith(`/${repo}/issues/${issue}`)) {
      return Number(id);
    }
  }
  return null;
}

function publish(projectDir, session, { run = gh, gitIn = git } = {}) {
  const branch = gitIn(projectDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const issue = issueFromBranch(branch);
  const repo = repoFromRemote(gitIn(projectDir, ['remote', 'get-url', 'origin']));
  if (!issue || !repo) return `not published: branch "${branch}" names no issue, or no origin`;
  const body = renderComment(
    session,
    issue,
    buildReport(readLog(logPath(projectDir, session))),
  );
  const marker = markerFor(session);
  const payload = JSON.stringify({ body });
  const stateFile = statePath(projectDir, session);
  const save = (id) => {
    ensureLogDir(path.dirname(stateFile));
    fs.writeFileSync(stateFile, JSON.stringify({ repo, issue, id }));
  };
  const patch = (id) =>
    run(['api', '-X', 'PATCH', `repos/${repo}/issues/comments/${id}`, '--input', '-'], payload);
  const state = readState(stateFile);
  // The same issue: PATCH the stored id. A branch change to another issue starts a new comment.
  if (state && state.repo === repo && state.issue === issue && state.id) {
    try {
      patch(state.id);
      return `updated the command log on ${repo}#${issue}`;
    } catch (error) {
      if (!is404(error)) throw error;
      const found = findOwnComment(run, repo, issue, marker);
      if (found) {
        patch(found);
        save(found);
        return `updated the command log on ${repo}#${issue}`;
      }
    }
  }
  const created = run(
    ['api', '-X', 'POST', `repos/${repo}/issues/${issue}/comments`, '--input', '-', '--jq', '.id'],
    payload,
  );
  save(Number(String(created).trim()));
  return `posted the command log on ${repo}#${issue}`;
}

function handle(event, env = process.env, deps = {}) {
  const projectDir = env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  const session = event.session_id || 'unknown-session';
  const file = logPath(projectDir, session);
  if (event.hook_event_name === 'SessionStart') {
    const home = env.HOME || env.USERPROFILE || '';
    prune(path.dirname(file));
    append(file, {
      ts: new Date().toISOString(),
      session,
      kind: 'session',
      source: event.source,
      cwd: relativeCwd(projectDir, event.cwd),
      branch: git(projectDir, ['rev-parse', '--abbrev-ref', 'HEAD']),
      project: settingsSummary(path.join(projectDir, '.claude', 'settings.json')),
      user: home ? settingsSummary(path.join(home, '.claude', 'settings.json')) : null,
    });
    return null;
  }
  if (event.hook_event_name === 'Stop') {
    if (env.COMMAND_LOG_PUBLISH === '0') return 'not published: COMMAND_LOG_PUBLISH=0';
    return publish(projectDir, session, deps);
  }
  const entry = entryFor(event);
  if (entry) append(file, entry);
  return null;
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

if (require.main === module) {
  try {
    if (process.argv[2] === 'report') {
      const { config, rows } = buildReport(readLog(process.argv[3]));
      if (config)
        console.log(
          `session ${config.session} · started in ${config.cwd} · project settings: ${config.project ? 'loaded' : 'NONE'}`,
        );
      for (const r of rows) console.log(`${r.ts}  ${r.outcome.padEnd(40)}  ${r.command}`);
    } else {
      const note = handle(JSON.parse(readStdin() || '{}'));
      if (note) process.stderr.write(`command-log: ${note}\n`);
    }
  } catch (error) {
    process.stderr.write(`command-log: ${error.message}\n`);
  }
  process.exit(0);
}

module.exports = {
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
  relativeCwd,
  MAX_COMMENT,
};
