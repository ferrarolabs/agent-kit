// An in-memory GitHub for the kit sync's tests: only the calls the sync makes. The shapes of trees,
// commits and PRs were taken from real answers for agent-kit (2026-12-23). An unknown call is a 404
// whose body and URL hold the repo's name, as GitHub's errors do.
'use strict';
const { blobSha } = require('./kit');

const BOT = 'ferrarolabs-agent[bot]';
const OPEN_BASE = 'https://api.github.com/';

class Refused extends Error {
  constructor(status, headers = {}) {
    super(String(status));
    this.status = status;
    this.headers = headers;
  }
}

function fakeGitHub() {
  let seq = 0;
  const id = () => (++seq).toString(16).padStart(40, 'c');
  const gh = {
    repos: new Map(), issues: [], requests: [], hook: null,
    // files: { path: text | { mode, text } }
    addRepo(name, { files = { 'README.md': '# x\n' }, branch = 'main', harness = 'agentic', visibility = 'public', archived = false, empty = false, listed = true } = {}) {
      const r = { name, branch, harness, visibility, archived, empty, listed, commits: new Map(), trees: new Map(), blobs: new Map(), refs: new Map(), prs: [], comments: [], mergeCommits: true, rulesets: [], environments: new Map(), closed: [], checks: new Map() };
      gh.repos.set(name, r);
      if (!empty) gh.commit(name, branch, files, { fresh: true });
      return r;
    },
    // A commit by a person: `files` over the branch's current ones; null deletes.
    commit(name, branch, files, { fresh = false, login = 'someone', committer = login, verified = false, message = 'x' } = {}) {
      const r = gh.repos.get(name);
      const tree = new Map(fresh ? [] : r.trees.get(r.commits.get(r.refs.get(branch) ?? r.refs.get(r.branch)).tree));
      for (const [p, f] of Object.entries(files)) {
        if (f === null) tree.delete(p);
        else tree.set(p, put(r, typeof f === 'string' ? { mode: '100644', text: f } : f));
      }
      const [t, c] = [id(), id()];
      r.trees.set(t, tree);
      r.commits.set(c, { sha: c, tree: t, parents: r.refs.has(branch) ? [r.refs.get(branch)] : [], login, committer, verified, message });
      r.refs.set(branch, c);
      return c;
    },
    // { path: text } of a branch.
    files(name, branch) {
      const r = gh.repos.get(name);
      const tree = r.trees.get(r.commits.get(r.refs.get(branch ?? r.branch)).tree);
      return Object.fromEntries([...tree].map(([p, e]) => [p, r.blobs.get(e.sha).toString('utf8')]));
    },
    merge(name, number) {
      const r = gh.repos.get(name);
      const pr = r.prs.find((p) => p.number === number);
      r.refs.set(pr.base, r.refs.get('kit-sync'));
      Object.assign(pr, { state: 'closed', merged_at: '2026-12-23T00:00:00Z', headSha: r.refs.get('kit-sync') });
      r.refs.delete('kit-sync');
    },
    writes: () => gh.requests.filter((q) => q.method !== 'GET'),
    callsTo: (name) => gh.requests.filter((q) => new RegExp(`^repos/ferrarolabs/${name}(/|$)`).test(q.path)),
    fetch: async (url, { method = 'GET', body } = {}) => {
      const path = url.slice(OPEN_BASE.length);
      const data = body ? JSON.parse(body) : undefined;
      gh.requests.push({ method, path, body: data });
      try {
        const forced = gh.hook?.({ method, path, body: data });
        if (forced) throw new Refused(forced.status, forced.headers);
        return answer(200, handle(gh, id, method, path, data));
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        return answer(e.status, { message: `refused ${method} ${url}` }, e.headers);
      }
    },
  };
  return gh;
}

function answer(status, data, headers = {}) {
  return { ok: status < 300, status, headers: new Headers(headers), text: async () => (data === undefined ? '' : JSON.stringify(data)) };
}

function put(r, { mode = '100644', text, bytes }) {
  const content = bytes ?? Buffer.from(text, 'utf8');
  const sha = bytes ? 'b'.repeat(40) : blobSha(text);
  r.blobs.set(sha, content);
  return { mode, type: 'blob', sha };
}

const prView = (r, p) => ({
  number: p.number, state: p.state, merged_at: p.merged_at ?? null, body: p.body, title: p.title, user: { login: p.login },
  html_url: `https://github.com/ferrarolabs/${r.name}/pull/${p.number}`, base: { ref: p.base },
  head: { ref: 'kit-sync', sha: p.state === 'open' ? r.refs.get('kit-sync') : p.headSha },
});
const commitView = (c) => ({
  sha: c.sha, author: { login: c.login }, committer: { login: c.committer }, parents: c.parents.map((sha) => ({ sha })),
  commit: { message: c.message, tree: { sha: c.tree }, verification: { verified: c.verified } },
});

function handle(gh, id, method, path, body) {
  const url = new URL(path, OPEN_BASE);
  const page = Number(url.searchParams.get('page') || 1);
  if (path.startsWith('orgs/ferrarolabs/repos')) {
    return [...gh.repos.values()].filter((r) => r.listed).slice((page - 1) * 100, page * 100).map((r) => ({
      name: r.name, visibility: r.visibility, archived: r.archived, default_branch: r.branch,
      ...(r.noProperties ? {} : { custom_properties: r.harness ? { harness: r.harness } : {} }),
    }));
  }
  if (path.startsWith('search/issues')) {
    const items = [...gh.repos.values()].flatMap((r) => r.prs.filter((p) => p.state === 'open' && p.login === BOT)
      .map((p) => ({ number: p.number, body: p.body, user: { login: p.login }, html_url: prView(r, p).html_url, repository_url: `${OPEN_BASE}repos/ferrarolabs/${r.name}` })));
    return { items };
  }
  const [, name, rest] = url.pathname.match(/^\/repos\/ferrarolabs\/([^/]+)(?:\/(.+))?$/) || [];
  if (name === 'agent-kit') return reportIssues(gh, method, rest, body);
  const r = gh.repos.get(name);
  if (!r) throw new Refused(404);
  const at = `${method} ${rest}`;
  let m;
  if (at === 'GET properties/values') return r.harness ? [{ property_name: 'harness', value: r.harness }] : [];
  if (rest === undefined && method === 'GET') return { name: r.name, visibility: r.nowVisibility ?? r.visibility, allow_merge_commit: r.mergeCommits };
  if (/^(rulesets|environments)/.test(rest)) return protection(r, method, url, rest, body);
  if (at === 'GET pulls' && url.searchParams.get('state') === 'closed') {
    const list = r.closed.filter((p) => p.base.ref === url.searchParams.get('base')).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return list.slice((page - 1) * 100, page * 100);
  }
  if ((m = at.match(/^GET commits\/(\w+)\/check-runs$/))) return { check_runs: r.checks.get(m[1]) || [] };
  if ((m = at.match(/^GET git\/trees\/(.+)$/))) {
    if (r.empty) throw new Refused(409);
    const ref = decodeURIComponent(m[1]);
    const sha = r.refs.get(ref) ?? ref; // asked by branch, GitHub answers with the commit's sha
    const tree = r.trees.get(r.commits.get(sha)?.tree ?? sha);
    if (!tree) throw new Refused(404);
    const dirs = new Set([...tree.keys()].flatMap((p) => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))));
    return { sha, truncated: Boolean(r.truncated), tree: [...[...dirs].map((path_) => ({ path: path_, mode: '040000', type: 'tree', sha: 'd'.repeat(40) })), ...[...tree].map(([p, e]) => ({ path: p, ...e }))] };
  }
  if ((m = at.match(/^GET git\/blobs\/(\w+)$/))) return { encoding: 'base64', content: r.blobs.get(m[1]).toString('base64') };
  if ((m = at.match(/^GET commits\/(.+)$/))) {
    const ref = decodeURIComponent(m[1]);
    const c = r.commits.get(r.refs.get(ref) ?? ref);
    if (!c) throw new Refused(404);
    return commitView(c);
  }
  if (at === 'GET pulls') return [...r.prs].reverse().slice(0, Number(url.searchParams.get('per_page'))).map((p) => prView(r, p));
  if (at === 'GET git/ref/heads/kit-sync') {
    if (!r.refs.has('kit-sync')) throw new Refused(404);
    return { object: { sha: r.refs.get('kit-sync') } };
  }
  if (at === 'POST git/trees') {
    const tree = new Map(r.trees.get(body.base_tree));
    for (const e of body.tree) {
      if (e.sha === null) {
        if (!tree.delete(e.path)) throw new Refused(422);
      } else tree.set(e.path, put(r, { mode: e.mode, text: e.content }));
    }
    const sha = id();
    r.trees.set(sha, tree);
    return { sha };
  }
  if (at === 'POST git/commits') {
    const sha = id();
    r.commits.set(sha, { sha, tree: body.tree, parents: body.parents, message: body.message, login: BOT, committer: 'web-flow', verified: true });
    return { sha };
  }
  if (at === 'POST git/refs') {
    if (r.refs.has('kit-sync')) throw new Refused(422);
    r.refs.set('kit-sync', body.sha);
    return {};
  }
  if (at === 'PATCH git/refs/heads/kit-sync') {
    if (!body.force) throw new Refused(422);
    r.refs.set('kit-sync', body.sha);
    return {};
  }
  if (at === 'POST pulls') {
    if (r.prs.some((p) => p.state === 'open')) throw new Refused(422);
    const pr = { number: r.prs.length + 1, state: 'open', login: BOT, body: body.body, title: body.title, base: body.base };
    r.prs.push(pr);
    return prView(r, pr);
  }
  if ((m = at.match(/^PATCH pulls\/(\d+)$/))) {
    const pr = r.prs.find((p) => p.number === Number(m[1]));
    if (body.state === 'closed') pr.headSha = r.refs.get('kit-sync');
    Object.assign(pr, body);
    return prView(r, pr);
  }
  if ((m = at.match(/^POST issues\/(\d+)\/comments$/))) {
    r.comments.push({ number: Number(m[1]), body: body.body });
    return {};
  }
  throw new Refused(404);
}

// Rulesets and environments. A ruleset comes back with what GitHub adds, copied from agent-kit's own
// `Protect main` as read on 2026-12-23. Without write access GitHub hides bypass_actors.
const ADDED = {
  pull_request: { required_reviewers: [], dismissal_restriction: { enabled: false, allowed_actors: [] }, require_extra_approval_for_unattributed_changes: true },
  required_status_checks: { do_not_enforce_on_create: false },
};
function rulesetView(r, s) {
  return {
    ...s, source_type: 'Repository', source: `ferrarolabs/${r.name}`, node_id: 'RRS_x', current_user_can_bypass: 'never',
    bypass_actors: s.bypass_actors.map((a) => ({ actor_id: null, ...a })),
    rules: s.rules.map((x) => ({ ...x, parameters: { ...ADDED[x.type], ...x.parameters } })),
  };
}

function protection(r, method, url, rest, body) {
  const at = `${method} ${rest}`;
  let m;
  if (at === 'GET rulesets') return r.rulesets.map(({ id, name, enforcement }) => ({ id, name, enforcement }));
  if (at === 'POST rulesets') {
    if (r.rulesets.some((s) => s.name === body.name)) throw new Refused(422);
    r.rulesets.push({ id: r.rulesets.length + 1, ...structuredClone(body) });
    return rulesetView(r, r.rulesets.at(-1));
  }
  if ((m = rest.match(/^rulesets\/(\d+)$/))) {
    const s = r.rulesets.find((x) => x.id === Number(m[1]));
    if (method === 'PUT') Object.assign(s, structuredClone(body));
    return rulesetView(r, s);
  }
  if (at === 'GET environments') return { environments: [...r.environments.keys()].map((name) => ({ name })) };
  const [, name, sub] = rest.match(/^environments\/([^/]+)(?:\/(.+))?$/);
  if (at === `PUT environments/${name}`) {
    const e = r.environments.get(name) ?? { policies: [], variables: new Map(), secrets: new Map(), seq: 0 };
    r.environments.set(name, Object.assign(e, { reviewers: body.reviewers || [], wait: body.wait_timer, policy: body.deployment_branch_policy }));
    return {};
  }
  const e = r.environments.get(name);
  if (!e) throw new Refused(404);
  if (!sub && method === 'DELETE') {
    r.environments.delete(name);
    return undefined;
  }
  if (!sub) {
    return {
      name, deployment_branch_policy: e.policy,
      protection_rules: [...(e.reviewers.length ? [{ type: 'required_reviewers' }] : []), ...(e.wait ? [{ type: 'wait_timer' }] : []), ...(e.policy ? [{ type: 'branch_policy' }] : [])],
    };
  }
  const on = `${method} ${sub}`;
  if (on === 'GET deployment-branch-policies') return { total_count: e.policies.length, branch_policies: e.policies.slice(0, 100) };
  if (on === 'POST deployment-branch-policies') {
    e.policies.push({ id: ++e.seq, ...body });
    return {};
  }
  if ((m = on.match(/^DELETE deployment-branch-policies\/(\d+)$/))) {
    e.policies = e.policies.filter((p) => p.id !== Number(m[1]));
    return undefined;
  }
  if (on === 'POST variables') {
    e.variables.set(body.name, body.value);
    return {};
  }
  if ((m = sub.match(/^variables\/(\w+)$/))) {
    if (!e.variables.has(m[1])) throw new Refused(404);
    if (method === 'PATCH') e.variables.set(m[1], body.value);
    return { name: m[1], value: e.variables.get(m[1]) };
  }
  if (on === 'GET secrets/public-key') return { key_id: 'k1', key: 'x' };
  if ((m = on.match(/^PUT secrets\/(\w+)$/)) && body.key_id === 'k1') {
    e.secrets.set(m[1], body.encrypted_value);
    return {};
  }
  throw new Refused(404);
}

// agent-kit's own issues, for the report.
function reportIssues(gh, method, rest, body) {
  let m;
  if (method === 'GET' && rest === 'issues') return gh.issues;
  if (method === 'POST' && rest === 'issues') {
    const issue = { number: gh.issues.length + 1, state: 'open', user: { login: 'github-actions[bot]' }, ...body };
    gh.issues.push(issue);
    return issue;
  }
  if (method === 'PATCH' && (m = rest.match(/^issues\/(\d+)$/))) return Object.assign(gh.issues.find((i) => i.number === Number(m[1])), body);
  throw new Refused(404);
}

module.exports = { fakeGitHub, BOT };
