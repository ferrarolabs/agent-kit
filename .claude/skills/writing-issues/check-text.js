#!/usr/bin/env node
// Checks the shape of a text before it is posted on GitHub: a short top part for people, then one
// closed <details> block for agents. The standard, with the reasons:
// https://github.com/ferrarolabs/agent-kit/blob/main/docs/issue-structure.md#the-writing-standard
//
//   node .claude/skills/writing-issues/check-text.js <kind> < <draft>
//
// Prints `ok: <kind>, N of LIMIT words` and exits 0, or one line per error and exits 1. With no
// kind, a wrong one or no text, it lists the kinds and exits 2.
// It checks shape only: not whether the text is clear or true, nor who wrote it.
'use strict';
const fs = require('node:fs');

const TITLE = 'Details for agents';
const TASK = ['Why', 'What we\'ll do', 'What it solves', 'What you do'];
const GROUP = ['Why', 'The goal', 'What it covers', 'What you do'];

// The one source of the labels and the limits. The standard's list and the templates are compared with it.
const KINDS = {
  task: { limit: 150, labels: TASK },
  bug: { limit: 150, labels: ['What breaks', 'Who it hits and how badly', 'What you do'] },
  decision: { limit: 150, labels: ['The question', 'The options', 'What I recommend'] },
  epic: { limit: 150, labels: GROUP },
  'user-story': { limit: 150, labels: GROUP },
  'technical-story': { limit: 150, labels: GROUP },
  plan: { limit: 150, labels: TASK },
  pr: { limit: 150, labels: ['What changes', 'How it was proven', 'What to look at'] },
  comment: { limit: 100, labels: ['What you do', 'What happened'] },
};
// A comment with fewer words than this, all of it counted, stays whole: no labels, no block.
const WHOLE_COMMENT = 100;
// The choice lines: `- **this, not that.** because` under "What we'll do". They don't count in the limit.
const CHOICES = { label: 'What we\'ll do', max: 5, words: 25 };

const EXTENSIONS = 'md|js|cjs|mjs|jsx|ts|tsx|json|jsonc|jsonl|ya?ml|toml|sh|py|rb|go|rs|java|kt|swift|sql|css|scss|html|xml|csv|txt|log|lock|env|png|jpe?g|svg|pdf';
const FILE_NAME = new RegExp(`\\.(?:${EXTENSIONS})(?::\\d+)*(?:['’]s)?$`, 'i');

const blank = (s) => s.replace(/[^\n]/g, ' ');

// Fenced and inline code, blanked in place: offsets and line numbers don't move.
function stripCode(text) {
  return text
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[^\n]*$/gm, blank)
    .replace(/(?<!`)(`+)(?!`)[^\n]*?[^`\n]\1(?!`)/g, blank);
}

// What a reader sees of a Markdown text: a link's text without its URL, no image, no tag.
// A URL may hold one pair of parentheses.
function rendered(text) {
  return text
    .replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, ' ')
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/<?https?:\/\/[^\s)>]+>?/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ');
}

const wordsOf = (text) => rendered(text).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

// The closing signature some tools add, with the session's link if there is one. It doesn't count when it comes last.
const dropSignature = (text) => text.replace(/\n[^\n]*Generated (?:by|with)\b[^\n]*Claude Code[^\n]*(?:\s+https?:\/\/\S+)?\s*$/, '\n');

// The outer <details> blocks: [{ start, end, attrs, title }]. `end` is null when one never closes.
// `code` is the text with its code blanked, so a tag inside code is not a tag.
function outerBlocks(code) {
  const blocks = [];
  let depth = 0;
  for (const m of code.matchAll(/<(\/?)details\b([^>]*)>/gi)) {
    if (!m[1]) {
      if (depth === 0) {
        const summary = code.slice(m.index + m[0].length).match(/^\s*<summary[^>]*>([\s\S]*?)<\/summary>/i);
        blocks.push({ start: m.index, end: null, attrs: m[2], title: summary ? summary[1].trim() : null });
      }
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0) blocks[blocks.length - 1].end = m.index + m[0].length;
    }
  }
  return blocks;
}

const ALL_LABELS = new Set(Object.values(KINDS).flatMap((k) => k.labels));

// The standard's labels in a top part, in order: a bold label at the start of a line, with the text after it.
function labelsOf(top) {
  const found = [];
  for (const m of top.matchAll(/^[ \t]*\*\*([^*\n]+)\*\*/gm)) {
    const label = m[1].replace(/’/g, '\'').replace(/[.?:]\s*$/, '').trim();
    if (ALL_LABELS.has(label)) found.push({ label, at: m.index, from: m.index + m[0].length });
  }
  return found.map((f, i) => ({ label: f.label, text: top.slice(f.from, found[i + 1]?.at) }));
}

function labelErrors(top, labels) {
  const found = labelsOf(top);
  const names = found.map((f) => f.label);
  const errors = [];
  for (const label of labels) {
    const n = names.filter((x) => x === label).length;
    if (!n) errors.push(`label missing: start a line of the top part with "**${label}.**"`);
    if (n > 1) errors.push(`label repeated: "${label}" is there ${n} times`);
  }
  for (const label of new Set(names)) {
    if (!labels.includes(label)) errors.push(`label of another kind: "${label}"`);
  }
  if (!errors.length && names.join() !== labels.join()) errors.push(`labels out of order: want ${labels.join(' · ')}`);
  for (const { label, text } of found) {
    if (!wordsOf(text).length) errors.push(`label empty: write something after "${label}" ("Nothing." when there is nothing to do)`);
  }
  return errors;
}

// Code is fine here when anyone knows it, such as `npm test`. A file's name or path is not, in code or out.
function wordErrors(visible) {
  const errors = [];
  for (const word of wordsOf(visible)) {
    const bare = word.replace(/^[^\p{L}\p{N}.]+|[^\p{L}\p{N}]+$/gu, '');
    if (/[\p{L}\p{N}]\/|\/[\p{L}\p{N}]/u.test(word)) errors.push(`word with a "/" in the top part: ${bare}. Write it in words`);
    else if (FILE_NAME.test(bare) || /^\.[a-z]/.test(bare)) errors.push(`file name in the top part: ${bare}. Say what it is, in words (for a product, write "Node")`);
  }
  return errors;
}

const CHOICE_LINE = /^- \*\*[^*\n]+\*\*[^\n]*$/gm;

// The choice lines of the top part, as written.
function choicesOf(top) {
  return labelsOf(top).filter((l) => l.label === CHOICES.label).flatMap((l) => l.text.match(CHOICE_LINE) || []);
}

// Few and short; and as many as the "## Approach" section of the details lists, when there is one.
function choiceErrors(choices, details) {
  const errors = [];
  if (choices.length > CHOICES.max) errors.push(`${choices.length} choice lines: at most ${CHOICES.max}. The issue is too big: split it`);
  for (const c of choices) {
    const n = wordsOf(c).length;
    if (n > CHOICES.words) errors.push(`choice line of ${n} words, at most ${CHOICES.words}: ${c.slice(0, 50)}…`);
  }
  const approach = details.split(/^## /m).find((s) => /^Approach\s*\n/.test(s));
  const listed = approach === undefined ? null : (approach.match(CHOICE_LINE) || []).length;
  if (listed !== null && listed !== choices.length) {
    errors.push(`the Approach lists ${listed} choices, the top part has ${choices.length} choice lines: want one each`);
  }
  return errors;
}

// { errors, words, limit } for a text of a kind.
function check(kind, text) {
  const { limit, labels } = KINDS[kind];
  let source = text.replace(/\r\n?/g, '\n');
  let code = stripCode(source);
  // HTML comments aren't shown. They are found outside code, and blanked in both copies.
  for (const m of [...code.matchAll(/<!--[\s\S]*?-->/g)]) {
    const cut = (s) => s.slice(0, m.index) + blank(m[0]) + s.slice(m.index + m[0].length);
    source = cut(source);
    code = cut(code);
  }

  if (kind === 'comment') {
    const words = wordsOf(dropSignature(source)).length;
    if (words < WHOLE_COMMENT) return { errors: [], words, limit };
  }

  const blocks = outerBlocks(code);
  if (blocks.length !== 1) {
    const why = kind === 'comment' ? ` (a comment of ${WHOLE_COMMENT} words or more needs it)` : '';
    return { errors: [`${blocks.length} outer <details> blocks: want exactly one${why}`], words: null, limit };
  }
  const [block] = blocks;
  if (block.end === null) return { errors: ['the <details> block is never closed'], words: null, limit };

  const errors = [];
  if (block.title !== TITLE) errors.push(`the block's title is "${block.title ?? ''}": want <summary>${TITLE}</summary>`);
  if (/(?:^|\s)open(?:[\s=/]|$)/i.test(block.attrs)) errors.push('the block has the open attribute: it must start closed');

  const top = source.slice(0, block.start);
  const visible = dropSignature(`${top}\n${source.slice(block.end)}`);
  errors.push(...labelErrors(top, labels), ...wordErrors(visible));
  let words = wordsOf(visible).length;
  if (labels.includes(CHOICES.label)) {
    const choices = choicesOf(top);
    errors.push(...choiceErrors(choices, code.slice(block.start, block.end)));
    words -= choices.reduce((n, c) => n + wordsOf(c).length, 0);
  }
  if (words > limit) errors.push(`${words} words outside the block: at most ${limit}`);
  return { errors, words, limit };
}

function usage() {
  return [
    'Usage: node check-text.js <kind> < <draft>',
    `The top part has these labels, each in bold at the start of a line. Then one <details> block titled "${TITLE}".`,
    ...Object.entries(KINDS).map(([kind, k]) => `  ${kind}, at most ${k.limit} words: ${k.labels.join(' · ')}`),
    `A choice line, "- **this, not that.** because", goes under "${CHOICES.label}": at most ${CHOICES.max}, of ${CHOICES.words} words each, not counted in the limit.`,
    'In the top part: no file name or path, no internal term. A common command is fine.',
    `A comment under ${WHOLE_COMMENT} words needs no labels and no block.`,
    'This checks shape only, not who wrote the text or whether it is clear.',
  ].join('\n');
}

function main() {
  const kind = process.argv[2];
  // Before reading: with no kind and an open stdin, a read would wait forever.
  if (!Object.hasOwn(KINDS, kind ?? '')) {
    console.error(kind ? `unknown kind: ${kind}\n${usage()}` : usage());
    return 2;
  }
  const text = fs.readFileSync(0, 'utf8');
  if (!text.trim()) {
    console.error(`no text on stdin\n${usage()}`);
    return 2;
  }
  const { errors, words, limit } = check(kind, text);
  if (errors.length) {
    for (const e of errors) console.error(`error: ${e}`);
    console.error(`Labels of ${kind}: ${KINDS[kind].labels.join(' · ')}`);
    return 1;
  }
  console.log(`ok: ${kind}, ${words} of ${limit} words`);
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { KINDS, TITLE, CHOICES, check, labelsOf, stripCode };
