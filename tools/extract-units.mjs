// Extract block-level translation units (innerHTML of leaf block elements) from all pages.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';

const RAW = join(process.cwd(), 'raw', 'pages');
const OUT = join(process.cwd(), 'raw', 'units.json');
const SKIP_ANCESTOR = '.entityname,.entitylastmodified,.search-wrapper,pre,code,script,style,noscript,textarea,svg';
const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,blockquote,figcaption,caption,summary';
const BLOCK_SET = new Set(BLOCK.split(','));

function walkFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkFiles(p, out);
    else if (p.endsWith('.html')) out.push(p);
  }
  return out;
}
const files = walkFiles(RAW).filter(f => !f.includes('__'));
const units = new Map();
const leftovers = [];
const pageUnitCounts = {};

function insideSkipped($el, root) {
  let cur = $el;
  while (cur && cur.length && cur[0] !== root[0]) {
    const name = (cur[0].tagName || '').toLowerCase();
    if (['pre', 'code', 'script', 'style', 'noscript', 'textarea', 'svg', 'kbd'].includes(name)) return true;
    const cls = (cur.attr('class') || '').split(/\s+/);
    if (cls.includes('entityname') || cls.includes('entitylastmodified') || cls.includes('search-wrapper')) return true;
    cur = cur.parent();
  }
  return false;
}

for (const file of files) {
  const rel = relative(RAW, file).split('\\').join('/');
  const $ = cheerio.load(readFileSync(file, 'utf8'));
  const root = $('#body-wrapper');
  if (!root.length) { console.log('NO BODY', rel); continue; }
  root.find('script,style,noscript,textarea,svg').remove();
  const chosen = new Set();
  let count = 0;
  // deep traversal in document order via find('*') is document order (preorder) in cheerio
  root.find(BLOCK).each((i, el) => {
    const $el = $(el);
    if (insideSkipped($el, root)) return;
    // skip if it has a descendant block element (that descendant will be processed)
    let hasBlockChild = false;
    $el.find('*').each((j, d) => { if (BLOCK_SET.has((d.tagName || '').toLowerCase())) { hasBlockChild = true; return false; } });
    if (hasBlockChild) return;
    const text = $el.text();
    if (!/[A-Za-z]/.test(text)) return;
    let html = $el.html() || '';
    html = html.replace(/\s+/g, ' ').trim();
    if (!html) return;
    const id = createHash('sha1').update(html).digest('hex').slice(0, 10);
    chosen.add(el);
    count++;
    const u = units.get(id);
    if (u) { u.count++; if (!u.pages.includes(rel)) u.pages.push(rel); }
    else units.set(id, { id, html, text: text.replace(/\s+/g, ' ').trim(), count: 1, pages: [rel] });
  });
  pageUnitCounts[rel] = count;
  // leftover text nodes not covered by chosen units and not skipped
  const walk = (node) => {
    if (node.type === 'text') {
      const d = node.data;
      if (!d || !/[A-Za-z]/.test(d)) return;
      let p = node.parent;
      let covered = false;
      while (p && p.type === 'tag') {
        if (chosen.has(p)) { covered = true; break; }
        if (p === root[0]) break;
        p = p.parent;
      }
      if (!covered) {
        // check skipped ancestors
        let q = node.parent, skip = false;
        while (q && q.type === 'tag') {
          const name = (q.tagName || '').toLowerCase();
          if (['pre', 'code', 'script', 'style', 'noscript', 'textarea', 'svg', 'kbd'].includes(name)) { skip = true; break; }
          const cls = (q.attribs?.class || '').split(/\s+/);
          if (cls.includes('entityname') || cls.includes('entitylastmodified') || cls.includes('search-wrapper')) { skip = true; break; }
          if (q === root[0]) break;
          q = q.parent;
        }
        if (!skip) leftovers.push({ page: rel, text: d.replace(/\s+/g, ' ').trim() });
      }
    } else if (node.children) {
      for (const c of node.children) walk(c);
    }
  };
  walk(root[0]);
}

const list = [...units.values()].sort((a, b) => b.count * b.html.length - a.count * a.html.length || a.id.localeCompare(b.id));
writeFileSync(OUT, JSON.stringify(list, null, 1));
const totalChars = list.reduce((s, u) => s + u.html.length, 0);
const proseChars = list.reduce((s, u) => s + u.text.length, 0);
console.log('pages', files.length, 'units', list.length, 'html chars', totalChars, 'text chars', proseChars);
console.log('leftover nodes', leftovers.length);
const byPage = Object.fromEntries(Object.entries(pageUnitCounts).sort((a, b) => b[1] - a[1]).slice(0, 12));
console.log('most units per page', byPage);
writeFileSync(join(process.cwd(), 'raw', 'leftover-text.json'), JSON.stringify(leftovers, null, 1));
if (process.env.SHOW_LEFTOVERS) console.log(leftovers.slice(0, 60));
