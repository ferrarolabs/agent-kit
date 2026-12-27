// TEMPORARY: one branch run, removed before the PR. Tries the calls the job needs with its real token.
'use strict';
const { createApi } = require('../lib/api');
const { readFieldIds, readSnapshot } = require('./snapshot');
const { isContainer, isOpen } = require('./plan');
const api = createApi({ token: process.env.GH_TOKEN, agent: 'maintenance-job' });
const base = 'repos/ferrarolabs/agent-kit/issues';
const tryIt = async (what, fn) => { try { console.log(`${what}: ${JSON.stringify(await fn())}`); } catch (e) { console.log(`${what}: ${e.status ?? e.name}`); } };
(async () => {
  const ids = await readFieldIds(api, 'ferrarolabs');
  console.log('field ids', JSON.stringify(ids));
  const pick = async () => (await api('GET', `${base}/249`)).issue_field_values.filter((v) => /date/i.test(v.issue_field_name)).map(({ issue_field_name: n, value, data_type: t }) => ({ n, value, t }));
  await tryIt('before', pick);
  await tryIt('write Start date', async () => { await api('POST', `${base}/249/issue-field-values`, { issue_field_values: [{ field_id: ids.start, value: '2026-12-27' }] }); return pick(); });
  await tryIt('empty it', async () => { await api('DELETE', `${base}/249/issue-field-values/${ids.start}`); return pick(); });
  await tryIt('empty it again', () => api('DELETE', `${base}/249/issue-field-values/${ids.start}`));
  const order = async () => (await api('GET', `${base}/224/sub_issues?per_page=100`)).map((i) => ({ id: i.id, n: i.number }));
  await tryIt('move after, and back', async () => {
    const a = await order();
    await api('PATCH', `${base}/224/sub_issues/priority`, { sub_issue_id: a[0].id, after_id: a[1].id });
    const b = await order();
    await api('PATCH', `${base}/224/sub_issues/priority`, { sub_issue_id: a[0].id, before_id: a[1].id });
    return [a, b, await order()].map((l) => l.map((x) => x.n).join(' '));
  });
  await tryIt('timeline events of 224', async () => [...new Set((await api('GET', `${base}/224/timeline?per_page=100`)).map((e) => e.event))]);
  const s = await readSnapshot(api, 'ferrarolabs', () => false);
  for (const pub of [true, false]) {
    const repos = [...s.repos.values()].filter((r) => r.public === pub);
    const mine = [...s.issues.values()].filter((i) => repos.some((r) => r.name === i.repo));
    const open = mine.filter((i) => isContainer(i) && isOpen(i));
    console.log(`${pub ? 'public' : 'private'}: ${repos.length} repos, ${mine.length} issues, ${open.length} open containers, ${open.filter((i) => i.children.length).length} with sub-issues${pub ? ` (${repos.map((r) => r.name).join(', ')})` : ''}`);
  }
  console.log('unreadable:', s.problems.length);
})().catch((e) => { console.log(e.name, e.status ?? e.message); process.exitCode = 1; });
