// Adds to a repo's CLAUDE.md the two things the kit needs there, and nothing else (issue 232, R4):
// the import of the kit's rules, and the Project rules section those rules read. Pure.
'use strict';

const IMPORT = '@.claude/kit-rules.md';
const HEADING = /^#{1,6}[ \t]+Project rules[ \t]*#*[ \t]*\r?$/im;

function mergeClaudeMd(text, section) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let out = text;
  if (!text.split('\n').some((l) => l.trim() === IMPORT)) {
    const bom = out.startsWith('\uFEFF') ? '\uFEFF' : '';
    out = `${bom}${IMPORT}${eol}${eol}${out.slice(bom.length)}`;
  }
  if (section && !HEADING.test(out)) {
    const gap = out.endsWith(eol) ? eol : eol + eol;
    out = `${out}${gap}${section.split('\n').join(eol)}${eol}`;
  }
  return out;
}

const flat = (text) => text.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');

// The seed's own `<…>` slots that `text` still holds: what a person has to fill in.
function openSlots(seed, text) {
  const here = flat(text);
  return [...new Set(flat(seed).match(/<[^<>]+>/g) || [])].filter((slot) => here.includes(slot));
}

module.exports = { mergeClaudeMd, openSlots, IMPORT };
