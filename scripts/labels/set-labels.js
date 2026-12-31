#!/usr/bin/env node
// Gives one repo of the org the 13 labels and no other (ADR 0048). Run once per repo, not by a job.
//
//   node scripts/labels/set-labels.js <repo> [--write]
//
// Without --write it only reads, and prints what it would do. Show that to the owner first: GitHub can't
// restore a deleted label. With --write it saves who has which old label in an issue of that same repo, reads
// it back, and only then deletes. Cut off at any point, run it again: it goes on from what the repo has.
// A private repo is never named in the output, nor are its labels. Needs `gh` with Issues write on the repo.
'use strict';
const { ghApi } = require('../review-level/gh');

const OWNER = 'ferrarolabs';
const PREFIX = 'Area: ';
const TITLE = 'Old labels, saved before they were deleted';
const MARKER = '<!-- saved-labels -->';
const MAX_SAVE = 60000; // characters; GitHub's limit is 65,536
const PER_PAGE = 100;
const WRITE_GAP_MS = 1000; // GitHub asks for a second between writes

class Stop extends Error {} // its message is ours, so it can be printed

function labelsError(list, count = 13) {
  if (!Array.isArray(list) || list.length !== count) return `labels.json must have ${count} labels`;
  if (new Set(list.map((l) => l.name)).size !== count) return 'labels.json has a name twice';
  const bad = list.find((l) => !/^[a-z]+$/.test(l.name || '') || !/^[0-9a-f]{6}$/.test(l.color || '')
    || !(l.description || '').startsWith(PREFIX) || l.description.length > 100);
  return bad ? `labels.json: the name, colour or description of "${bad.name}" is wrong` : null;
}

// What to delete, create and correct. `now`: the repo's labels.
function plan(now, wanted) {
  const ours = new Map(wanted.map((l) => [l.name, l]));
  const twin = (l) => ours.get(l.name.toLowerCase());
  // Our prefix on one label with our name is enough: later edits to the set never make a repo look untouched.
  const untouched = !now.some((l) => twin(l) && (l.description || '').startsWith(PREFIX));
  const old = now.filter((l) => !twin(l) || untouched);
  const kept = now.filter((l) => !old.includes(l));
  return {
    // Ours first: while one is left, the repo still counts as untouched, because creating comes last.
    remove: [...old.filter(twin), ...old.filter((l) => !twin(l))].map((l) => l.name),
    create: wanted.filter((w) => !kept.some((l) => twin(l) === w)),
    fix: kept.filter((l) => !same(l, twin(l))).map((l) => ({ from: l.name, to: twin(l) })),
  };
}
const same = (a, b) => a.name === b.name && a.description === b.description && a.color.toLowerCase() === b.color;

// Map: old label → the numbers of the issues and PRs that have it.
function usesOf(issues, names) {
  const uses = new Map();
  for (const i of issues) for (const { name } of i.labels) if (names.includes(name)) uses.set(name, [...(uses.get(name) || []), i.number]);
  for (const list of uses.values()) list.sort((a, b) => a - b);
  return uses;
}

// ---- The saved list: `label: 12 14 15`, with no "#", which would leave a mention on every issue.
const linesOf = (uses) => [...uses].map(([name, numbers]) => `${name}: ${numbers.join(' ')}`);
function parse(texts) {
  const uses = new Map();
  for (const text of texts) {
    for (const line of (text || '').split(/\r?\n/)) {
      const m = /^(.+): (\d+(?: \d+)*)$/.exec(line);
      if (m) uses.set(m[1], new Set([...(uses.get(m[1]) || []), ...m[2].split(' ').map(Number)]));
    }
  }
  return uses;
}
function missing(uses, saved) {
  const left = new Map();
  for (const [name, numbers] of uses) {
    const rest = numbers.filter((n) => !saved.get(name)?.has(n));
    if (rest.length) left.set(name, rest);
  }
  return left;
}
function fenced(lines) {
  const longest = Math.max(2, ...lines.flatMap((l) => (l.match(/`+/g) || []).map((run) => run.length)));
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${lines.join('\n')}\n${fence}`;
}
const saveBody = (lines) => `${MARKER}
**What you do.** Nothing. Keep this issue: GitHub can't restore a deleted label.

**What happened.** This repo's old labels were deleted, and the organization's 13 took their place. The list of which issue had which is in the details.

<details>
<summary>Details for agents</summary>

One line per label: its name, then the numbers of the issues and PRs that had it. To bring one back, create the label and add it to those numbers. Written by [set-labels.js](https://github.com/${OWNER}/agent-kit/blob/main/scripts/labels/set-labels.js).

${fenced(lines)}

</details>`;

// ---- One repo. `call` has gh.js's shape: call([method, path, ...flags], body).
async function setLabels({ repo, write = false, call, wanted, sleep = (ms) => new Promise((r) => { setTimeout(r, ms); }) }) {
  if (!/^[\w.-]+$/.test(repo || '')) throw new Stop('give one repo name, without the owner');
  const bad = labelsError(wanted);
  if (bad) throw new Stop(bad);
  const base = `repos/${OWNER}/${repo}`;

  // Every call goes through here. An error keeps the method and the status only: gh's own text has the address.
  const api = async (method, path, body, flags = []) => {
    if (method !== 'GET') {
      if (!write) throw new Error('a dry run tried to write');
      await sleep(WRITE_GAP_MS);
    }
    try {
      return await call([method, path, ...flags], body);
    } catch (e) {
      const status = /HTTP (\d{3})/.exec(`${e.stderr || ''} ${e.message || ''}`);
      throw new Stop(`${method} failed (${status ? status[1] : 'no answer'}). Run it again: it goes on from here`);
    }
  };
  // Page by page, and only the fields used: whole issues could be over what one call can return.
  const readAll = async (path, jq) => {
    const out = [];
    for (let page = 1; ; page++) {
      const list = await api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=${PER_PAGE}&page=${page}`, undefined, ['--jq', jq]);
      if (!Array.isArray(list)) throw new Stop('GitHub sent something that isn\'t a list');
      out.push(...list);
      if (list.length < PER_PAGE) return out;
    }
  };
  const readLabels = () => readAll(`${base}/labels`, '[.[] | {name, color, description}]');
  const readIssues = () => readAll(`${base}/issues?state=all`, '[.[] | {number, title, user: {login: .user.login}, labels: [.labels[] | {name}]}]');

  const { private: hidden, visibility } = await api('GET', base);
  const isPublic = hidden === false && visibility === 'public';
  const todo = plan(await readLabels(), wanted);
  let issues = await readIssues();
  const uses = usesOf(issues, todo.remove);
  const result = { repo, isPublic, write, ...todo, uses, saved: null, ok: null };
  if (!write) return result;

  if (uses.size) result.saved = await save();
  // Nothing to save at the first reading: read again, for a label added meanwhile. save() does the same.
  else if (todo.remove.length && usesOf(await readIssues(), todo.remove).size) throw new Stop('an old label was just added to an issue, so nothing was deleted. Run it again');
  for (const name of todo.remove) await api('DELETE', `${base}/labels/${encodeURIComponent(name)}`);
  for (const { from, to } of todo.fix) await api('PATCH', `${base}/labels/${encodeURIComponent(from)}`, { new_name: to.name, color: to.color, description: to.description });
  for (const l of todo.create) await api('POST', `${base}/labels`, l);
  const end = await readLabels();
  result.ok = end.length === wanted.length && wanted.every((w) => end.some((l) => same(l, w)));
  return result;

  async function save() {
    const { login } = await api('GET', 'user');
    // Only what this account wrote counts: in a public repo anyone can comment, then delete the comment.
    const readSaved = async (number) => {
      const issue = await api('GET', `${base}/issues/${number}`);
      const comments = await readAll(`${base}/issues/${number}/comments`, '[.[] | {body, user: {login: .user.login}}]');
      return { issue, saved: parse([issue, ...comments].filter((x) => x.user?.login === login).map((x) => x.body)) };
    };
    const room = (text) => {
      if (text.length > MAX_SAVE) throw new Stop('the list is too long for one issue, so nothing was deleted');
      return text;
    };

    let found = null;
    for (const i of issues.filter((x) => x.title === TITLE && x.user?.login === login)) {
      const read = await readSaved(i.number);
      if ((read.issue.body || '').startsWith(MARKER)) found = read;
    }
    if (found) {
      const left = missing(uses, found.saved);
      if (left.size) await api('POST', `${base}/issues/${found.issue.number}/comments`, { body: room(fenced(linesOf(left))) });
    } else found = { issue: await api('POST', `${base}/issues`, { title: TITLE, body: room(saveBody(linesOf(uses))) }) };
    const { number } = found.issue;
    if (!found.issue.locked) await api('PUT', `${base}/issues/${number}/lock`, { lock_reason: 'resolved' });

    // Read the list back, then the uses again: a label may have been added meanwhile.
    const { issue, saved } = await readSaved(number);
    issues = await readIssues();
    if (missing(usesOf(issues, todo.remove), saved).size) throw new Stop('the saved list doesn\'t have every use, so nothing was deleted. Run it again');
    if (issue.state !== 'closed') await api('PATCH', `${base}/issues/${number}`, { state: 'closed', state_reason: 'completed' });
    return issue.html_url;
  }
}

// One line of a table. A private repo gives counts only.
function line(r) {
  const used = [...r.uses].map(([name, n]) => `\`${name}\` ${n.length}`).join(', ');
  const total = [...r.uses.values()].reduce((sum, n) => sum + n.length, 0);
  const cells = r.isPublic
    ? [r.repo, r.remove.map((n) => `\`${n}\``).join(', ') || 'none', used || 'none']
    : ['a private repo', `${r.remove.length} labels`, total ? `${total} uses` : 'none'];
  cells.push(`${r.create.length} created, ${r.fix.length} corrected`);
  if (!r.write) cells.push('nothing written');
  else cells.push(`${r.ok ? 'exactly the 13' : 'NOT the 13'}${r.saved ? `, ${r.isPublic ? `[saved list](${r.saved})` : 'list saved in the repo'}` : ''}`);
  return `| ${cells.join(' | ')} |`;
}

async function main(args) {
  const known = args.filter((a) => a !== '--write');
  if (known.length !== 1) throw new Stop('usage: node scripts/labels/set-labels.js <repo> [--write]');
  const r = await setLabels({ repo: known[0], write: args.includes('--write'), call: ghApi(), wanted: require('./labels.json').labels });
  console.log(line(r));
  if (r.ok === false) process.exitCode = 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.log(`stopped: ${e instanceof Stop ? e.message : `${e.name} in the script itself`}`);
    process.exitCode = 1;
  });
}

module.exports = { setLabels, plan, labelsError, line, parse, saveBody, fenced, Stop, TITLE, MARKER, PREFIX };
