// Extract translatable text nodes from all crawled pages and report volume.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as cheerio from 'cheerio';

const RAW = join(process.cwd(), 'raw', 'pages');
const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'kbd', 'code', 'pre', 'textarea', 'svg']);
const SKIP_CLASSES = new Set(['entityname', 'entitylastmodified', 'search-wrapper']);

function walkFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkFiles(p, out);
    else if (p.endsWith('.html')) out.push(p);
  }
  return out;
}

const files = walkFiles(RAW);
const occurrences = [];
const pageTexts = {};
let totalNodes = 0, totalChars = 0;

for (const file of files) {
  const rel = relative(RAW, file).split('\\').join('/');
  const html = readFileSync(file, 'utf8');
  const $ = cheerio.load(html);
  const root = $('#body-wrapper');
  if (!root.length) { console.log('NO BODY', rel); continue; }
  // remove elements we never translate
  root.find('script,style,noscript,pre,textarea').remove();
  let pageChars = 0;
  root.find('*').contents().each((i, node) => {
    if (node.type !== 'text') return;
    const parent = node.parent;
    if (!parent || parent.type !== 'tag') return;
    // skip if inside skipped tags/classes (cheerio removal already dropped some)
    let skip = false;
    let cur = parent;
    while (cur && cur.type === 'tag') {
      const cls = (cur.attribs?.class || '').split(/\s+/);
      if (SKIP_TAGS.has(cur.tagName) || cls.some(c => SKIP_CLASSES.has(c))) { skip = true; break; }
      cur = cur.parent;
    }
    if (skip) return;
    const raw = node.data;
    if (!raw || !raw.trim()) return;
    const core = raw.replace(/\s+/g, ' ').trim();
    // skip strings with no latin letters (pure numbers/punctuation/CJK)
    if (!/[A-Za-z]/.test(core)) return;
    totalNodes++;
    totalChars += core.length;
    pageChars += core.length;
    occurrences.push({ page: rel, text: core, lead: raw.slice(0, raw.indexOf(core[0]) >= 0 ? raw.indexOf(core[0]) : 0), trail: raw.slice(raw.lastIndexOf(core[core.length - 1]) + 1) });
  });
  pageTexts[rel] = pageChars;
}

const unique = new Map();
for (const o of occurrences) {
  const e = unique.get(o.text) || { text: o.text, count: 0, pages: new Set() };
  e.count++; e.pages.add(o.page);
  unique.set(o.text, e);
}
const list = [...unique.values()].sort((a, b) => b.text.length * b.count - a.text.length * a.count);
const totalUniqueChars = list.reduce((s, e) => s + e.text.length, 0);
console.log('pages', files.length, 'nodes', totalNodes, 'chars', totalChars);
console.log('unique strings', unique.size, 'unique chars', totalUniqueChars);
console.log('top 15 pages by chars:');
for (const [p, c] of Object.entries(pageTexts).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(' ', c, p);
console.log('top 40 repeated strings:');
for (const e of list.slice(0, 40)) console.log(`  x${e.count} [${e.text.length}] ${e.text.slice(0, 110)}`);
writeFileSync(join(process.cwd(), 'raw', 'text-occurrences.json'), JSON.stringify(occurrences.map(o => ({ page: o.page, text: o.text })), null, 0));
writeFileSync(join(process.cwd(), 'raw', 'text-unique.json'), JSON.stringify(list.map(e => ({ text: e.text, count: e.count, pages: [...e.pages] })), null, 1));
