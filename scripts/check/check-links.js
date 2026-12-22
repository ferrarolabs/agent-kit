#!/usr/bin/env node
// Checks every relative link in the repo's Markdown: the file must exist, and an anchor
// (#section) must match a heading in that file. External links (http, mailto) are not
// checked: they fail for reasons that have nothing to do with a PR (rate limits, outages).
//
//   node scripts/check/check-links.js [root]
//
// A synced file or a seed (kit-manifest.json) may link only synced files or seeds, relatively.
//
// Prints one line per broken link, file:line first. Exit 1 if any is broken.

const fs = require('node:fs');
const path = require('node:path');

const SKIP_DIRS = new Set(['.git', 'node_modules']);

function markdownFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...markdownFiles(full));
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

// GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens.
function slug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-');
}

// Code blocks and inline code hold examples, not links.
function stripCode(text) {
  return text
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/`[^`\n]*`/g, (code) => ' '.repeat(code.length));
}

function anchorsOf(text) {
  const anchors = new Set();
  const seen = new Map();
  for (const line of stripCode(text).split('\n')) {
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = slug(m[1]);
    const n = seen.get(base) || 0;
    anchors.add(n ? `${base}-${n}` : base);
    seen.set(base, n + 1);
  }
  return anchors;
}

function linksOf(text) {
  const links = [];
  const lines = stripCode(text).split('\n');
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      links.push({ target: m[1], line: i + 1 });
    }
  });
  return links;
}

// A synced file or a seed lands in another repo, where only the kit's files exist (ADR 0038).
// Its relative links must reach a synced file or a seed; anything else is an absolute URL.
// A seed is read at its target path: kit-seeds/CLAUDE.md as if it were CLAUDE.md.
// kit: { files: [...], seeds: [...] }, repo-relative with forward slashes.
const SEEDS_DIR = 'kit-seeds';

function check(root, kit = { files: [], seeds: [] }) {
  const broken = [];
  const synced = new Set(kit.files);
  const seeds = new Set(kit.seeds);
  const anchorCache = new Map();
  const anchors = (file) => {
    if (!anchorCache.has(file)) anchorCache.set(file, anchorsOf(fs.readFileSync(file, 'utf8')));
    return anchorCache.get(file);
  };
  for (const file of markdownFiles(root)) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const seedOf = seeds.size && rel.startsWith(`${SEEDS_DIR}/`) ? rel.slice(SEEDS_DIR.length + 1) : null;
    const isKit = seedOf !== null || synced.has(rel);
    const asIf = seedOf ?? rel;
    const text = fs.readFileSync(file, 'utf8');
    for (const { target, line } of linksOf(text)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // http:, https:, mailto:
      const [rawPath, anchor] = target.split('#');
      const linkPath = decodeURIComponent(rawPath);
      const where = `${rel}:${line}`;
      let resolved = linkPath ? path.resolve(path.dirname(path.join(root, asIf)), linkPath) : file;
      if (isKit && linkPath) {
        const targetRel = path.relative(root, resolved).split(path.sep).join('/');
        if (seeds.has(targetRel)) resolved = path.join(root, SEEDS_DIR, targetRel);
        else if (!synced.has(targetRel)) {
          broken.push(`${where}  links outside the kit: ${target} (a synced file links only synced files or seeds; use an absolute https://github.com/ferrarolabs/agent-kit/ URL)`);
          continue;
        }
      }
      if (!fs.existsSync(resolved)) {
        broken.push(`${where}  missing file: ${target}`);
        continue;
      }
      if (anchor && resolved.endsWith('.md') && !anchors(resolved).has(anchor.toLowerCase())) {
        broken.push(`${where}  missing anchor: ${target}`);
      }
    }
  }
  return broken;
}

// The kit's lists, from the manifest, when the root has one.
function kitOf(root) {
  if (!fs.existsSync(path.join(root, 'kit-manifest.json'))) return { files: [], seeds: [] };
  const { check: manifest } = require('./manifest');
  const { files, seeds } = manifest(root);
  return { files, seeds };
}

if (require.main === module) {
  const root = path.resolve(process.argv[2] || '.');
  const broken = check(root, kitOf(root));
  for (const b of broken) console.log(b);
  console.log(broken.length ? `\n${broken.length} broken link(s).` : 'All relative links resolve.');
  process.exit(broken.length ? 1 : 0);
}

module.exports = { slug, anchorsOf, linksOf, check, kitOf, stripCode };
