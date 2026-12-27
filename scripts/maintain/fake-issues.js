// An in-memory GitHub for the maintenance job's tests: only the calls the job makes, answering over `fetch`.
// Shapes were taken from real answers for agent-kit (2026-12-27). An unknown call is a 404.
'use strict';

const OWNER = 'ferrarolabs';
const FIELDS = [
  { id: 11, name: 'Stage', type: 'single_select' }, { id: 12, name: 'Priority', type: 'number' },
  { id: 13, name: 'Start date', type: 'date' }, { id: 14, name: 'Target date', type: 'date' },
];
const STAGES = ['Inbox', 'Ready', 'Working', 'Asking', 'In validation', 'Done'];

function fakeIssues({ time = '2026-12-28T10:00:00Z' } = {}) {
  let seq = 1000;
  const gh = {
    time: Date.parse(time), repos: [], issues: [], runs: [], requests: [], hook: null,
    addRepo(name, extra = {}) { gh.repos.push({ name, visibility: 'public', archived: false, disabled: false, has_issues: true, listed: true, ...extra }); },
    // An added event, as GitHub writes it on the parent. It doesn't move the child's updated_at.
    added: (repo, number, at) => ({ event: 'sub_issue_added', created_at: at, sub_issue: { number, repository: { full_name: `${OWNER}/${repo}` } } }),
    // `kids`: numbers in the same repo, or "repo#n". `total`: what GitHub counts, when a sub-issue is hidden.
    add(repo, number, o = {}) {
      const { type = 'Task', state = 'open', reason = null, closed = null, created = '2026-12-01T10:00:00Z', kids = [], events = [], assoc = 'MEMBER', ...rest } = o;
      const issue = {
        repo, number, id: ++seq, type, state, reason, closed, created, updated: rest.updated || closed || created, body: '', events, assoc,
        pr: false, stage: null, priority: null, start: null, target: null, comments: [], ...rest,
        kids: kids.map((k) => (typeof k === 'number' ? `${repo}#${k}` : k)),
      };
      gh.issues.push(issue);
      return issue;
    },
    get: (key) => gh.issues.find((i) => `${i.repo}#${i.number}` === key),
    writes: () => gh.requests.filter((r) => r.method !== 'GET'),
    order: (key) => gh.get(key).kids.map((k) => (k.startsWith(`${key.split('#')[0]}#`) ? Number(k.split('#')[1]) : k)),
    fetch: async (url, { method = 'GET', body } = {}) => {
      const path = url.replace('https://api.github.com/', '');
      const request = { method, path, body: body ? JSON.parse(body) : null };
      gh.requests.push(request);
      const refused = gh.hook && gh.hook(request);
      const [status, answer] = refused ? [refused, { message: `no ${path}` }] : handle(request);
      return {
        ok: status < 300, status, headers: { get: () => null },
        text: async () => (answer === null ? '' : JSON.stringify(answer)),
      };
    },
  };

  const iso = () => new Date(gh.time).toISOString().replace('.000Z', 'Z');
  const fullOf = (i) => (i.repo.includes('/') ? i.repo : `${OWNER}/${i.repo}`);
  const raw = (i) => ({
    id: i.id, number: i.number, title: `Title of ${i.number}`, body: i.body, state: i.state, state_reason: i.reason,
    created_at: i.created, updated_at: i.updated, closed_at: i.closed, author_association: i.assoc,
    type: i.type ? { name: i.type } : null, repository_url: `https://api.github.com/repos/${fullOf(i)}`,
    ...(i.pr ? { pull_request: {} } : {}),
    sub_issues_summary: { total: i.total ?? i.kids.length },
    issue_field_values: FIELDS.map((f) => [f, i[{ 11: 'stage', 12: 'priority', 13: 'start', 14: 'target' }[f.id]]]).filter(([, v]) => v !== null)
      .map(([f, v]) => ({ issue_field_id: f.id, issue_field_name: f.name, data_type: f.type, ...(f.type === 'single_select' ? { value: 1, single_select_option: { name: v } } : { value: v }) })),
  });

  function handle({ method, path, body }) {
    const [p, query = ''] = path.split('?');
    const q = new URLSearchParams(query);
    const page = (list) => {
      const size = Number(q.get('per_page') || 30);
      const n = Number(q.get('page') || 1);
      return [200, list.slice((n - 1) * size, n * size)];
    };
    if (p === `orgs/${OWNER}/repos`) return page(gh.repos.filter((r) => r.listed));
    if (p === `orgs/${OWNER}/issue-fields`) return page(FIELDS);
    if (p === `repos/${OWNER}/agent-kit/actions/workflows/projects.yml/runs`) return [200, { workflow_runs: gh.runs }];
    const m = /^repos\/ferrarolabs\/([^/]+)\/issues(?:\/(\d+)(?:\/(.+))?)?$/.exec(p);
    if (!m) return [404, { message: 'Not Found' }];
    const [, repo, number, rest] = m;
    const inRepo = gh.issues.filter((i) => i.repo === repo);
    if (!number) {
      if (method === 'GET') return page(inRepo.map(raw));
      const issue = gh.add(repo, 1 + Math.max(0, ...inRepo.map((i) => i.number)), { type: null, created: iso(), title: body.title });
      issue.body = body.body;
      return [201, raw(issue)];
    }
    const i = inRepo.find((x) => x.number === Number(number));
    if (!i) return [404, { message: 'Not Found' }];
    const touch = () => { i.updated = iso(); };
    if (!rest) {
      if (method === 'PATCH') {
        if (body.state === 'closed') Object.assign(i, { state: 'closed', reason: body.state_reason, closed: iso() });
        if (body.state === 'open') Object.assign(i, { state: 'open', reason: 'reopened', closed: null, events: [...i.events, { event: 'reopened', created_at: iso() }] });
        if (body.body) i.body = body.body;
        touch();
      }
      return [200, raw(i)];
    }
    if (rest === 'comments') { i.comments.push(body.body); return [201, {}]; }
    if (rest === 'timeline') return page(i.events);
    if (rest === 'sub_issues') return page(i.kids.map((k) => gh.get(k)).filter((k) => !k.unlisted).map(raw));
    if (rest === 'sub_issues/priority') {
      const key = (id) => i.kids.find((k) => gh.get(k).id === id);
      const child = key(body.sub_issue_id);
      const ref = key(body.after_id ?? body.before_id);
      if (!child || !ref || child === ref) return [422, {}];
      i.kids.splice(i.kids.indexOf(child), 1);
      i.kids.splice(i.kids.indexOf(ref) + (body.after_id ? 1 : 0), 0, child);
      return [200, raw(i)];
    }
    const field = { 11: 'stage', 13: 'start', 14: 'target' };
    if (rest === 'issue-field-values') {
      for (const v of body.issue_field_values) {
        if (v.field_id === 11 && !STAGES.includes(v.value)) return [422, {}];
        i[field[v.field_id]] = v.value;
      }
      touch();
      return [200, []];
    }
    const d = /^issue-field-values\/(\d+)$/.exec(rest);
    if (d && method === 'DELETE') {
      if (i[field[d[1]]] === null) return [404, {}];
      i[field[d[1]]] = null;
      touch();
      return [204, null];
    }
    return [404, { message: 'Not Found' }];
  }
  return gh;
}

module.exports = { fakeIssues };
