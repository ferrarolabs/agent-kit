// Reads every issue of the org's repos into the snapshot plan.js works on. Only GETs.
'use strict';
const { isContainer, isOpen } = require('./plan');

const FIELDS = { stage: 'Stage', priority: 'Priority', start: 'Start date', target: 'Target date' };
const PER_PAGE = 100;

async function readAll(api, path) {
  const out = [];
  for (let page = 1; ; page++) {
    const list = await api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=${PER_PAGE}&page=${page}`);
    out.push(...list);
    if (list.length < PER_PAGE) return out;
  }
}

const repoOf = (url) => url.split('/repos/')[1].split('/').slice(0, 2).join('/'); // "owner/repo"

function toIssue(raw, owner, repos) {
  const full = repoOf(raw.repository_url);
  const [org, name] = full.split('/');
  const known = org === owner && repos.has(name);
  const repo = org === owner ? name : full;
  const value = (field) => {
    const v = (raw.issue_field_values || []).find((x) => x.issue_field_name === FIELDS[field]);
    if (!v) return null;
    return v.single_select_option ? v.single_select_option.name : v.value ?? null;
  };
  const day = (field) => (value(field) ? String(value(field)).slice(0, 10) : null);
  return {
    key: `${repo}#${raw.number}`, repo, number: raw.number, id: raw.id, type: raw.type ? raw.type.name : null,
    state: raw.state, reason: raw.state_reason || null, closedAt: raw.closed_at, createdAt: raw.created_at, updatedAt: raw.updated_at,
    stage: value('stage'), priority: value('priority'), start: day('start'), target: day('target'),
    children: [], addedAt: {}, external: !known, incomplete: false,
  };
}

// The org's repos the job runs on: Map name → { name, public }. Public only when GitHub says so.
async function readRepos(api, owner) {
  const list = await readAll(api, `orgs/${owner}/repos`);
  return new Map(list.filter((r) => !r.archived && !r.disabled && r.has_issues)
    .map((r) => [r.name, { name: r.name, public: r.visibility === 'public' }]));
}

// Returns { repos, issues, reports, problems }. `reports`: repo → its open report issue, found by `isReport`.
// `problems`: [{ repo, key, what, status }], one per thing that couldn't be read.
async function readSnapshot(api, owner, isReport) {
  const repos = await readRepos(api, owner);
  const issues = new Map();
  const reports = new Map();
  const problems = [];
  const parents = [];
  const fail = (e, problem) => {
    if (e.limited || !('status' in e)) throw e;
    problems.push({ ...problem, status: e.status });
  };

  for (const { name } of [...repos.values()]) {
    let list;
    try {
      list = await readAll(api, `repos/${owner}/${name}/issues?state=all`);
    } catch (e) {
      fail(e, { repo: name, key: null, what: 'its issues can\'t be read' });
      repos.get(name).unread = true;
      continue;
    }
    for (const raw of list.filter((r) => !r.pull_request)) {
      const issue = toIssue(raw, owner, repos);
      issues.set(issue.key, issue);
      if (isReport(raw)) reports.set(name, { number: raw.number, body: raw.body });
      if (raw.sub_issues_summary && raw.sub_issues_summary.total > 0) parents.push([issue, raw.sub_issues_summary.total]);
    }
  }

  for (const [parent, total] of parents) {
    try {
      const children = await readAll(api, `repos/${owner}/${parent.repo}/issues/${parent.number}/sub_issues`);
      for (const raw of children) {
        const child = toIssue(raw, owner, repos);
        if (!issues.has(child.key)) issues.set(child.key, { ...child, external: true });
        parent.children.push(issues.get(child.key).key);
      }
      if (children.length < total) {
        parent.incomplete = true;
        parent.hidden = true;
      }
    } catch (e) {
      parent.incomplete = true;
      parent.children = [];
      fail(e, { repo: parent.repo, key: parent.key, what: 'its sub-issues can\'t be read' });
    }
  }

  // R15 needs to know when each open sub-issue was reopened or added. Only for a closed container with open work.
  // Reopening an issue moves its updated_at. Adding it to a parent doesn't, so that is always looked up.
  for (const c of [...issues.values()].filter((i) => !i.external && !i.incomplete && isContainer(i) && !isOpen(i))) {
    const closed = Date.parse(c.closedAt);
    const open = c.children.map((k) => issues.get(k)).filter(isOpen);
    if (!open.length) continue;
    try {
      for (const e of await eventsOf(api, owner, c, 'sub_issue_added')) {
        const full = e.sub_issue?.repository?.full_name;
        if (!full) continue; // a sub-issue GitHub no longer shows
        const [org, name] = full.split('/');
        c.addedAt[`${org === owner ? name : `${org}/${name}`}#${e.sub_issue.number}`] = e.created_at;
      }
      for (const k of open.filter((x) => !x.external && Date.parse(x.updatedAt) > closed)) {
        k.reopenedAt = (await eventsOf(api, owner, k, 'reopened')).at(-1)?.created_at || null;
      }
    } catch (e) {
      c.incomplete = true;
      fail(e, { repo: c.repo, key: c.key, what: 'its history can\'t be read' });
    }
  }
  return { repos, issues, reports, problems };
}

// The issue's events with that name, oldest first.
async function eventsOf(api, owner, issue, name) {
  const events = await readAll(api, `repos/${owner}/${issue.repo}/issues/${issue.number}/timeline`);
  return events.filter((e) => e.event === name).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

// { stage: id, start: id, target: id } from the org's fields, by name.
async function readFieldIds(api, owner) {
  const list = await api('GET', `orgs/${owner}/issue-fields?per_page=${PER_PAGE}`);
  const ids = {};
  for (const key of ['stage', 'start', 'target']) {
    const field = list.find((f) => f.name === FIELDS[key]);
    if (!field) throw new Error(`the org has no issue field "${FIELDS[key]}"`);
    ids[key] = field.id;
  }
  return ids;
}

module.exports = { readSnapshot, readFieldIds, FIELDS };
