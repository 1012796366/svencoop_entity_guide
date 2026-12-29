// Extract block-level translation units (innerHTML of leaf block elements) from all raw pages.
// Outputs:
//   raw/units.json       — de-duplicated source units: { key, src, text, pages, count, translatable }
//   raw/page-units.json  — { pageKey: [unitKey, ...] } in document order (for the studio UI)
//   raw/leftover-text.json — loose text nodes not covered by block units (glossary/analysis use)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';

const ROOT = process.cwd();
const RAW = join(ROOT, 'raw', 'pages');
const SKIP_ANCESTOR = '.entityname,.entitylastmodified,.search-wrapper,pre,code,script,style,noscript,textarea,svg';
const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,blockquote,figcaption,caption,summary';
const BLOCK_SET = new Set(BLOCK.split(','));
const GUIDE_SLUGS = new Set(['triggering_system', 'trigger_filtering', 'entity_rendering', 'entity_keyvalues', 'common_keyvalues', 'custom_keyvalues', 'entity_cvars', 'triggering_reference', 'zhlt_keyvalues', 'material_sounds', 'entity_sounds']);

function walkFiles(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkFiles(p, out);
    else if (p.endsWith('.html')) out.push(p);
  }
  return out;
}
function pageKeyOf(rel) {
  if (rel === 'home.html') return 'home';
  if (rel === 'about.html') return 'about';
  if (rel === 'entity-guide.html') return 'entity-guide';
  const m = rel.match(/^entity-guide\/(.+)\.html$/);
  return m ? 'entity-guide/' + m[1] : rel.replace(/\.html$/, '');
}

function insideSkipped($, $el, root) {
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

// 1) Collect all pages + identifier set used to classify identifier-only units.
const files = walkFiles(RAW).filter(f => !f.includes('__'));
const pages = [];
const ids = new Set();
for (const file of files) {
  const rel = relative(RAW, file).split('\\').join('/');
  const rawHtml = readFileSync(file, 'utf8');
  const slug = (rel.match(/^entity-guide\/(.+)\.html$/) || [])[1];
  if (slug && slug.includes('_') && !GUIDE_SLUGS.has(slug)) ids.add(slug);
  for (const m of rawHtml.matchAll(/<kbd[^>]*>([^<]+)<\/kbd>/g)) {
    const t = m[1].trim();
    if (t.includes('_') && /^[A-Za-z_!][A-Za-z0-9_!]*$/.test(t) && t.length > 3) ids.add(t);
  }
  pages.push({ file, rel, pageKey: pageKeyOf(rel), rawHtml });
}

function isTranslatable(text) {
  const bare = text.trim();
  if (/^[a-z][A-Za-z0-9_]*$/.test(bare) || /^[A-Z][A-Z0-9_]*$/.test(bare) || /^["'][^"']*["']$/.test(bare)) return false;
  const words = (text.match(/[A-Za-z][A-Za-z0-9_]*/g) || []).filter(w => !ids.has(w) && !/^[A-Z0-9_]+$/.test(w) && !/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(w) && !/^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+$/.test(w));
  return words.length > 0;
}

// 2) Extract units & leftovers.
const units = new Map();
const pageUnits = {};
const leftovers = [];
for (const page of pages) {
  const $ = cheerio.load(page.rawHtml);
  const root = $('#body-wrapper');
  if (!root.length) { console.warn('NO BODY', page.rel); continue; }
  root.find('script,style,noscript,textarea,svg').remove();
  const chosen = new Set();
  const order = [];
  pageUnits[page.pageKey] = order;
  root.find(BLOCK).each((i, el) => {
    const $el = $(el);
    if (insideSkipped($, $el, root)) return;
    let hasBlockChild = false;
    $el.find('*').each((j, d) => { if (BLOCK_SET.has((d.tagName || '').toLowerCase())) { hasBlockChild = true; return false; } });
    if (hasBlockChild) return;
    const text = $el.text();
    if (!/[A-Za-z]/.test(text)) return;
    const html = ($el.html() || '').replace(/\s+/g, ' ').trim();
    if (!html) return;
    const key = createHash('sha1').update(html).digest('hex').slice(0, 10);
    chosen.add(el);
    if (!order.includes(key)) order.push(key);
    const u = units.get(key);
    if (u) {
      u.count++;
      if (!u.pages.includes(page.pageKey)) u.pages.push(page.pageKey);
    } else {
      const t = text.replace(/\s+/g, ' ').trim();
      units.set(key, { key, src: html, text: t, pages: [page.pageKey], count: 1, translatable: isTranslatable(t) });
    }
  });

  const walk = (node) => {
    if (node.type === 'text') {
      const d = node.data;
      if (!d || !/[A-Za-z]/.test(d)) return;
      let p = node.parent, covered = false;
      while (p && p.type === 'tag') {
        if (chosen.has(p)) { covered = true; break; }
        if (p === root[0]) break;
        p = p.parent;
      }
      if (!covered) {
        let q = node.parent, skip = false;
        while (q && q.type === 'tag') {
          const name = (q.tagName || '').toLowerCase();
          if (['pre', 'code', 'script', 'style', 'noscript', 'textarea', 'svg', 'kbd'].includes(name)) { skip = true; break; }
          const cls = (q.attribs?.class || '').split(/\s+/);
          if (cls.includes('entityname') || cls.includes('entitylastmodified') || cls.includes('search-wrapper')) { skip = true; break; }
          if (q === root[0]) break;
          q = q.parent;
        }
        if (!skip) leftovers.push({ page: page.pageKey, text: d.replace(/\s+/g, ' ').trim() });
      }
    } else if (node.children) {
      for (const c of node.children) walk(c);
    }
  };
  walk(root[0]);
}

const list = [...units.values()];
writeFileSync(join(ROOT, 'raw', 'units.json'), JSON.stringify(list, null, 1));
writeFileSync(join(ROOT, 'raw', 'page-units.json'), JSON.stringify(pageUnits, null, 1));
writeFileSync(join(ROOT, 'raw', 'leftover-text.json'), JSON.stringify(leftovers, null, 1));
writeFileSync(join(ROOT, 'raw', 'ids.json'), JSON.stringify([...ids].sort(), null, 1));
const translatable = list.filter(u => u.translatable).length;
console.log(`pages=${pages.length} units=${list.length} translatable=${translatable} skipped=${list.length - translatable} leftovers=${leftovers.length}`);
