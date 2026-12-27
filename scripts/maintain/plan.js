// What the maintenance job should change (ADR 0042). Pure: a snapshot and the time in, a list of changes out.
//
// A snapshot is a Map of issues by key ("repo#12"). An issue is:
//   { key, repo, number, id, type, state, reason, stage, priority, start, target, closedAt, createdAt,
//     children: [keys, in order], external, incomplete, reopenedAt, childAddedAt }
// `external`: in a repo the job doesn't run on, so nothing is written on it.
// `incomplete`: its sub-issues couldn't all be read, so it is never moved, closed or sorted.
// `reopenedAt`, `childAddedAt`: read only where R15 needs them.
//
// Each step changes the snapshot, so the next one sees it, and one run is enough for every level.
'use strict';
const spec = require('../projects/project-template.json');

const STAGES = spec.stage.options.map((o) => o.name); // in the board's order
const USED = { idle: 'Inbox', working: 'Working', done: 'Done', started: ['Working', 'Asking', 'In validation'] };
// The only values the job may write. Never `Ready`: that one is the owner's.
const WRITABLE = [USED.idle, USED.working, USED.done];
const CONTAINERS = ['Epic', 'User story', 'Technical story'];
const DATED = ['Task', 'Bug'];
const DISCARDED = ['not_planned', 'duplicate'];

const isContainer = (i) => CONTAINERS.includes(i.type);
const isOpen = (i) => i.state === 'open';
// Closed with no reason counts as completed.
const isCompleted = (i) => !isOpen(i) && !DISCARDED.includes(i.reason);
const pastInbox = (i) => STAGES.indexOf(i.stage || USED.idle) > STAGES.indexOf(USED.idle);
const isStarted = (i) => isOpen(i) && USED.started.includes(i.stage);

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (time) => DAY.format(new Date(time)); // YYYY-MM-DD

// ---- Order of sub-issues

function compare(a, b) {
  const group = (i) => (isOpen(i) ? 0 : isCompleted(i) ? 1 : 2);
  const priority = (i) => i.priority ?? -Infinity;
  if (group(a) !== group(b)) return group(a) - group(b);
  if (priority(a) !== priority(b)) return priority(b) - priority(a);
  return a.number - b.number || a.repo.localeCompare(b.repo);
}

// The keys that can stay where they are: the longest run already in the wanted order.
function staying(current, wanted) {
  const at = new Map(wanted.map((k, i) => [k, i]));
  const best = current.map(() => ({ length: 1, from: -1 }));
  let end = -1;
  current.forEach((k, i) => {
    for (let j = 0; j < i; j++) {
      if (at.get(current[j]) < at.get(k) && best[j].length + 1 > best[i].length) best[i] = { length: best[j].length + 1, from: j };
    }
    if (end < 0 || best[i].length > best[end].length) end = i;
  });
  const stay = new Set();
  for (let i = end; i >= 0; i = best[i].from) stay.add(current[i]);
  return stay;
}

// The fewest moves from `current` to `wanted`: [{ child, after }] or [{ child, before }], applied in order.
function movesFor(current, wanted) {
  const stay = staying(current, wanted);
  const moves = [];
  let first = current[0];
  wanted.forEach((child, i) => {
    if (stay.has(child)) return;
    if (i > 0) moves.push({ child, after: wanted[i - 1] });
    else {
      moves.push({ child, before: first });
      first = child;
    }
  });
  return moves;
}

// ---- The plan

function planChanges(issues, { now, since, containers }) {
  const changes = [];
  const today = dayOf(now);
  const recent = (i) => !isOpen(i) && Date.parse(i.closedAt) >= Date.parse(since);
  const kids = (i) => i.children.map((k) => issues.get(k));

  const set = (i, field, to) => {
    if (i.external || (i[field] ?? null) === to) return;
    changes.push({ kind: field === 'stage' ? 'stage' : 'date', key: i.key, field, from: i[field] ?? null, to });
    i[field] = to;
  };

  const all = [...issues.values()].filter((i) => !i.external);

  // 1. A closed issue is Done, whatever its type and reason.
  for (const i of all) if (!isOpen(i)) set(i, 'stage', USED.done);

  // 2. Dates of the work itself, before the containers that read them.
  for (const i of all.filter((x) => DATED.includes(x.type))) {
    if (isOpen(i)) {
      set(i, 'target', null);
      if (!i.start && isStarted(i)) set(i, 'start', today);
    } else if (recent(i)) {
      set(i, 'target', dayOf(i.closedAt));
      if (!i.start && isCompleted(i)) set(i, 'start', dayOf(i.closedAt));
    }
  }

  // 3. Containers, the deepest first, whatever their types.
  const moveContainer = (c) => {
    const children = kids(c);
    const open = children.filter(isOpen);

    if (isOpen(c) && !open.length) {
      const reason = children.some(isCompleted) ? 'completed' : 'not_planned';
      const done = children.filter(isCompleted).length;
      changes.push({ kind: 'close', key: c.key, reason, done, discarded: children.length - done });
      Object.assign(c, { state: 'closed', reason, closedAt: new Date(now).toISOString() });
      set(c, 'stage', USED.done);
    } else if (!isOpen(c) && open.length) {
      const closed = Date.parse(c.closedAt);
      const after = (t) => Boolean(t) && Date.parse(t) > closed;
      const cause = open.find((k) => after(k.createdAt) || after(k.reopenedAt)) || (after(c.childAddedAt) ? open[0] : null);
      if (!cause) return; // closed by hand over open work, or before this job: left alone
      changes.push({ kind: 'reopen', key: c.key, child: cause.key });
      Object.assign(c, { state: 'open', reason: null, closedAt: null, reopenedAt: new Date(now).toISOString() });
    }

    if (isOpen(c)) {
      set(c, 'stage', children.some((k) => !isOpen(k) || pastInbox(k)) ? USED.working : USED.idle);
      set(c, 'target', null);
    } else if (recent(c)) {
      set(c, 'target', dayOf(Math.max(...children.map((k) => Date.parse(k.closedAt)))));
    } else return;

    if (!c.start && children.some((k) => isStarted(k) || isCompleted(k) || k.start)) {
      const days = [today, ...children.filter(isCompleted).map((k) => dayOf(k.closedAt)), ...children.map((k) => k.start).filter(Boolean)];
      set(c, 'start', days.sort()[0]);
    }
  };
  const seen = new Set();
  const visit = (i) => {
    if (seen.has(i.key)) return;
    seen.add(i.key);
    kids(i).forEach(visit);
    if (containers && isContainer(i) && i.children.length && !i.external && !i.incomplete) moveContainer(i);
  };
  all.forEach(visit);

  // 4. The order of every parent's sub-issues, last: closing a story moves it down in its Epic.
  for (const p of all.filter((i) => i.children.length > 1 && !i.incomplete)) {
    const wanted = kids(p).sort(compare).map((k) => k.key);
    for (const m of movesFor(p.children, wanted)) changes.push({ kind: 'move', key: p.key, ...m });
    p.children = wanted;
  }
  return changes;
}

// Every issue above `key`, itself left out.
function ancestorsOf(issues, key) {
  const up = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const i of issues.values()) {
      if (!up.has(i.key) && i.children.some((k) => k === key || up.has(k))) {
        up.add(i.key);
        grew = true;
      }
    }
  }
  return up;
}

module.exports = { planChanges, movesFor, ancestorsOf, dayOf, isContainer, isOpen, STAGES, USED, WRITABLE, CONTAINERS };
