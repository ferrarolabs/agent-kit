// Run with: node --test ".claude/**/*.test.js"
// Every rule of the writing standard, each seen failing one edit away from a text that passes.
// Synced with the skill: it reads no file of the repo, so it runs the same in every repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { KINDS, check, stripCode } = require('./check-text');

const SCRIPT = path.join(__dirname, 'check-text.js');
const DETAILS = '<details>\n<summary>Details for agents</summary>\n\n## Problem\nSee `src/a.js` and/or `<details>`.\n\n</details>\n';
const words = (n) => Array(n).fill('word').join(' ');

// A text of a kind with exactly `total` visible words.
function text(kind = 'task', total = 60) {
  const { labels } = KINDS[kind];
  const lines = labels.map((l) => `**${l}.** One.`);
  const used = labels.join(' ').split(' ').length + labels.length;
  return `${lines.join('\n\n')} ${words(total - used)}\n\n${DETAILS}`;
}
const errors = (t, kind = 'task') => check(kind, t).errors.join('\n');

// One edit on a passing text. The control is in here: the text passes before the edit.
function broken(from, to, kind = 'task') {
  const good = text(kind);
  assert.equal(errors(good, kind), '');
  assert.ok(good.includes(from), `nothing to edit: ${from}`);
  return errors(good.replace(from, to), kind);
}

test('a text of every kind passes, and its words are counted', () => {
  for (const kind of Object.keys(KINDS)) {
    const { errors: e, words: n, limit } = check(kind, text(kind, 99));
    assert.deepEqual([e, n, limit], [[], 99, kind === 'comment' ? 100 : 150], kind);
  }
});

test('the limit: 150 words pass, 151 fail', () => {
  assert.equal(errors(text('task', 150)), '');
  assert.match(errors(text('task', 151)), /151 words outside the block: at most 150/);
});

test('words below the block are visible too', () => {
  assert.match(errors(`${text('task', 150)}\nmore\n`), /151 words/);
});

test('a comment: whole under 100 words, two parts from 100, at most 100 on top', () => {
  assert.equal(errors(`${words(98)} \`a/b.js\``, 'comment'), '');
  assert.match(errors(words(100), 'comment'), /0 outer <details> blocks.*comment of 100 words or more/);
  assert.equal(errors(text('comment', 100), 'comment'), '');
  assert.match(errors(text('comment', 101), 'comment'), /101 words outside the block: at most 100/);
  assert.equal(errors(`Short.\n\n${DETAILS}`, 'comment'), '');
  assert.match(errors(`Short.\n\n${DETAILS.replace('</details>', `${words(100)}\n</details>`)}`, 'comment'), /label missing/);
});

test('exactly one outer block, closed', () => {
  assert.match(broken(DETAILS, ''), /^0 outer <details> blocks/);
  assert.match(broken(DETAILS, DETAILS + DETAILS), /^2 outer <details> blocks/);
  assert.match(broken('</details>', ''), /never closed/);
  assert.match(broken('Details for agents', 'More'), /title is "More"/);
  assert.match(broken('<summary>Details for agents</summary>', ''), /title is ""/);
});

test('the open attribute fails, however it is written', () => {
  for (const tag of ['<details open>', '<details open="">', '<details id="x" open>']) {
    assert.match(broken('<details>', tag), /open attribute/, tag);
  }
  assert.equal(broken('<details>', '<details id="open-questions">'), '');
});

test('blocks inside the details, and tags inside code, are fine', () => {
  assert.equal(broken('## Problem', '<details>\n<summary>Log</summary>\n\nx\n\n</details>\n\n## Problem'), '');
  assert.equal(broken('## Problem', '```html\n</details>\n<details open>\n```\n\n## Problem'), '');
  assert.equal(broken('## Problem', '`` `</details>` ``\n\n## Problem'), '');
});

test('labels: missing, repeated, out of order, empty, of another kind', () => {
  assert.match(broken('**What it solves.** One.', 'One.'), /label missing.*What it solves/);
  assert.match(broken('**What it solves.** One.', '**What it solves.** One.\n\n**What it solves.** One.'), /repeated: "What it solves"/);
  assert.match(broken('**Why.** One.\n\n**What we\'ll do.** One.', '**What we\'ll do.** One.\n\n**Why.** One.'), /out of order/);
  assert.match(broken('**Why.** One.', '**Why.**'), /label empty.*Why/);
  assert.match(broken('**Why.** One.', '**Why.** <!-- one -->'), /label empty.*Why/);
  assert.match(broken('**Why.** One.', '**Why.** One.\n\n**What breaks.** One.'), /another kind: "What breaks"/);
  assert.match(broken('**Why.** One.', 'So **Why.** One.'), /label missing.*Why/);
});

test('a label only in the details is missing', () => {
  const moved = text().replace('**Why.** One.\n\n', '').replace('## Problem', '**Why.** One.\n\n## Problem');
  assert.match(errors(moved), /label missing.*Why/);
});

test('labels: a colon, no mark, or a curly apostrophe pass, and so does "Nothing."', () => {
  assert.equal(broken('**Why.**', '**Why:**'), '');
  assert.equal(broken('**Why.**', '**Why**'), '');
  assert.equal(broken('What we\'ll do', 'What we’ll do'), '');
  assert.equal(broken('**What you do.** One.', '**What you do.** Nothing.'), '');
});

test('a common command in the top part passes and is counted; a file in code fails there, not in the details', () => {
  assert.equal(check('task', text('task', 60).replace('**Why.** One.', '**Why.** `npm test`')).words, 61);
  assert.equal(broken('**Why.** One.', '**Why.** Run `npm test` now.'), '');
  assert.match(broken('**Why.** One.', '**Why.** Run `node x.js` now.'), /file name in the top part: x\.js/);
  assert.match(broken('**Why.** One.', '**Why.** One.\n\n```sh\nnode scripts/x\n```'), /word with a "\/".*scripts\/x/);
  const fence = `\n\n\`\`\`\n${words(300)}\n\`\`\``;
  assert.match(broken('**Why.** One.', `**Why.** One.${fence}`), /words outside the block: at most 150/);
  assert.equal(broken('## Problem', `Run \`node scripts/x.js\`.${fence}\n\n## Problem`), '');
});

test('a "/" or a file name in the top part fails, and the error names the word', () => {
  for (const w of ['and/or', '24/7', 'docs/PLAN', '(src/a)', 'docs/', '/etc']) assert.match(broken('One.', `One ${w}.`), /word with a "\/".*Write it in words/, w);
  for (const w of ['README.md', 'Node.js', '"ci.yml"', 'a.ts:12', '.env', '.claude', 'README.md\'s']) assert.match(broken('One.', `One ${w}.`), /file name in the top part/, w);
  assert.match(broken('One.', 'One and/or.'), /: and\/or\./);
  for (const w of ['e.g. this', 'version 1.5', 'claude.ai', 'a / b']) assert.equal(broken('One.', `One ${w}.`), '', w);
});

test('a URL is neither counted nor checked, but a link\'s text is', () => {
  const link = (t) => `**Why.** One. [${t}](https://github.com/a/b/blob/main/c.md)`;
  assert.equal(broken('**Why.** One.', link('the guide')), '');
  assert.equal(broken('**Why.** One.', '**Why.** One. ([the guide](https://a.b/c_(d)/e.md))'), '');
  assert.equal(broken('**Why.** One.', '**Why.** One. https://github.com/a/b.md <https://a.b/c.js>'), '');
  assert.match(broken('**Why.** One.', link('c.md')), /file name in the top part: c\.md/);
  assert.equal(check('task', text('task', 60).replace('**Why.** One.', link('the guide'))).words, 62);
  assert.equal(check('task', text('task', 60).replace('**Why.** One.', '**Why.** One. ![a b](https://a.b/c.png)')).words, 60);
});

test('the closing signature is free only as the last line', () => {
  const sign = '---\n_Generated by [Claude Code](https://claude.ai/code)_\n';
  assert.equal(check('task', `${text('task', 150)}\n${sign}`).words, 150);
  const pr = '\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nhttps://claude.ai/code/session_1\n';
  assert.equal(check('pr', text('pr', 150) + pr).words, 150);
  assert.equal(check('task', `${text('task', 150)}\n${sign}\nBye\n`).words, 155);
});

test('Windows line ends change nothing', () => {
  assert.equal(errors(text().replace(/\n/g, '\r\n')), '');
});

test('stripCode blanks code in place', () => {
  const t = 'a `b` c\n```md\n[y](b.md)\n```\n  ~~~\nx\n  ~~~\n``d ` e`` f';
  const out = stripCode(t);
  assert.equal(out.length, t.length);
  assert.equal(out.split('\n').length, t.split('\n').length);
  assert.equal(out.replace(/\s+/g, ' ').trim(), 'a c f');
});

const run = (args, input) => spawnSync(process.execPath, [SCRIPT, ...args], { input, encoding: 'utf8' });

test('the command: 0 with the count, 1 with the errors, 2 with the kinds', () => {
  const ok = run(['task'], text());
  assert.deepEqual([ok.status, ok.stdout], [0, 'ok: task, 60 of 150 words\n']);
  const bad = run(['task'], text('bug'));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /error: label missing[\s\S]*Labels of task: Why · /);
  for (const [args, input] of [[['nope'], text()], [['toString'], text()], [['task'], ' \n']]) {
    const r = run(args, input);
    assert.equal(r.status, 2, args[0]);
    for (const kind of Object.keys(KINDS)) assert.match(r.stderr, new RegExp(`^ {2}${kind}, at most`, 'm'));
    assert.match(r.stderr, /shape only, not who wrote/);
  }
});

test('with no kind it lists the kinds at once, with stdin left open', async () => {
  const child = spawn(process.execPath, [SCRIPT], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const timer = setTimeout(() => child.kill(), 10000);
  const code = await new Promise((done) => { child.on('close', done); });
  clearTimeout(timer);
  assert.equal(code, 2);
  assert.match(err, /^Usage/);
});

// Choice lines under "What we'll do", and an Approach that lists as many.
function withChoices(top, listed = top.length) {
  const approach = `## Approach\n1. Build it.\n\n${'- **A, not B.** Because.\n'.repeat(listed)}\n## Requirements\n- **R1** · x\n`;
  return text('task', 150)
    .replace("**What we'll do.** One.", `**What we'll do.** One.\n${top.map((c) => `${c}\n`).join('')}`)
    .replace('</details>', `${approach}\n</details>`);
}
const choice = (n) => `- **A, not B.** ${words(n - 3)}`;

test('choice lines are outside the limit: five of 25 words pass, a sixth or a longer one fails', () => {
  assert.equal(errors(withChoices([])), '');
  assert.deepEqual(check('task', withChoices(Array(5).fill(choice(25)))), { errors: [], words: 150, limit: 150 });
  assert.match(errors(withChoices(Array(6).fill(choice(25)))), /^6 choice lines: at most 5/);
  assert.match(errors(withChoices([choice(26)])), /^choice line of 26 words, at most 25/);
});

test('a choice missing from the top part, or only there, fails', () => {
  assert.match(errors(withChoices([choice(5)], 2)), /^the Approach lists 2 choices, the top part has 1/);
  assert.match(errors(withChoices([choice(5)], 0)), /^the Approach lists 0 choices, the top part has 1/);
});

test('a bullet with no bold start is no choice: it counts in the limit', () => {
  assert.match(errors(withChoices(['- plain'])), /151 words/);
});
