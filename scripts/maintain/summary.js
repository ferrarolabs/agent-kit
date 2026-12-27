// What a run says in public: its summary page, and the issue that lists what needs someone (ADR 0042).
// agent-kit is public, so an issue of a repo GitHub doesn't call public is counted, never named.
'use strict';

const MARKER = '<!-- maintenance-report -->';
const TITLE = 'Maintenance job: action needed';
const GUIDE = 'https://github.com/ferrarolabs/agent-kit/blob/main/docs/guides/maintenance-job.md';
const WARN_CALLS = 500;
const WRITERS = ['OWNER', 'MEMBER', 'COLLABORATOR'];

// Anyone can open an issue in a public repo, so the marker alone proves nothing.
const isReport = (raw) => raw.state === 'open' && (raw.body || '').startsWith(MARKER) && WRITERS.includes(raw.author_association);

const FIELD = { stage: 'Stage', start: 'Start date', target: 'Target date' };
const show = (v) => (v === null || v === undefined ? 'empty' : `\`${v}\``);

function changeText(c, name) {
  if (c.kind === 'close') return `${name(c.key)}: closed as ${c.reason === 'completed' ? 'completed' : 'not planned'}`;
  if (c.kind === 'reopen') return `${name(c.key)}: reopened`;
  if (c.kind === 'move') return `${name(c.key)}: ${name(c.child)} moved ${c.after ? `after ${name(c.after)}` : `before ${name(c.before)}`}`;
  return `${name(c.key)}: ${FIELD[c.field]} ${show(c.from)} → ${show(c.to)}`;
}

const SECTIONS = [
  ['Closed and reopened', (c) => c.kind === 'close' || c.kind === 'reopen'],
  ['Stage', (c) => c.kind === 'stage'],
  ['Dates', (c) => c.kind === 'date'],
  ['Order of sub-issues', (c) => c.kind === 'move'],
];

// `result`: { owner, repos, issues, changes, problems, skipped, stopped, dry, calls, writes, seconds, facts }
function summary(r) {
  const repoIn = (key) => key.split('#')[0];
  const isPublic = (repo) => Boolean(r.repos.get(repo)?.public);
  const name = (key) => (isPublic(repoIn(key)) ? `[${key}](https://github.com/${r.owner}/${key.replace('#', '/issues/')})` : 'an issue in a private repo');
  const hidden = [...r.issues.values()].filter((i) => i.hidden);
  const repoName = (repo) => (isPublic(repo) ? repo : 'a private repo');
  const out = [`### Maintenance job${r.dry ? ' · nothing written, this is what it would change' : ''}`, ''];
  out.push(`${r.changes.length} change(s), ${r.problems.length} error(s) · ${r.repos.size} repos · ${r.calls} API calls, ${r.writes} writes, ${r.seconds} s`);
  if (r.stopped) out.push('', `**Stopped:** ${r.stopped}`);
  if (r.calls > WARN_CALLS) out.push('', `**Warning:** more than ${WARN_CALLS} API calls in one run. Time to read less at each run.`);
  for (const f of r.facts || []) out.push('', f);
  if (r.problems.length) out.push('', '#### Errors', ...r.problems.map((p) => `- ${p.key ? name(p.key) : repoName(p.repo)}: ${p.what} (${p.status || 'no answer'})`));
  if (hidden.length || r.skipped.length) {
    out.push('', '#### Needs attention');
    for (const i of hidden) out.push(`- ${name(i.key)}: a sub-issue is where the job can't read it, so this issue is left as it is`);
    for (const s of r.skipped) out.push(`- ${name(s.key)}: ${s.why}`);
  }
  for (const [title, is] of SECTIONS) {
    const mine = r.changes.filter(is);
    if (!mine.length) continue;
    const named = mine.filter((c) => isPublic(repoIn(c.key)));
    const lines = named.map((c) => `- ${changeText(c, name)}`);
    if (mine.length > named.length) lines.push(`- ${mine.length - named.length} in private repos`);
    const long = lines.length > 10;
    out.push('', ...(long ? [`<details><summary>${title} (${mine.length})</summary>`] : [`#### ${title}`]), '', ...lines, ...(long ? ['', '</details>'] : []));
  }
  return `${out.join('\n')}\n`;
}

// The report issue's lines for one repo. Inside the repo, so its own issues can be named.
// `errors` are the lines that make a run red the first time they appear.
function reportLines(repo, { problems, issues }) {
  const where = (key) => (key ? `#${key.split('#')[1]}` : 'This repo');
  const errors = [...new Set(problems.filter((p) => p.repo === repo).map((p) => `- ${where(p.key)}: ${p.what} (${p.status || 'no answer'})`))].sort();
  const hidden = [...issues.values()].filter((i) => i.repo === repo && i.hidden)
    .map((i) => `- ${where(i.key)}: a sub-issue is where the job can't read it. Its state, Stage and order are yours to keep until the job's token can read that repo.`).sort();
  return { errors, all: [...errors, ...hidden] };
}

function reportBody(lines, owner) {
  return [MARKER, `The [maintenance job](${GUIDE}) of ${owner} can't finish these by itself. It tries again at every run, and closes this issue when nothing is left. Don't edit it.`, '', ...lines].join('\n');
}

module.exports = { summary, reportLines, reportBody, isReport, MARKER, TITLE, WARN_CALLS };
