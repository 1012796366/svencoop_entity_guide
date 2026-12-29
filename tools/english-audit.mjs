// Audit English-only text nodes left in the built site (identifiers, flags, proper nouns).
// usage: node tools/english-audit.mjs   → writes raw/english-audit.txt
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as cheerio from 'cheerio';

const SITE = join(process.cwd(), 'site');
function walk(d, o = []) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p, o); else if (p.endsWith('.html')) o.push(p); } return o; }
const m = new Map();
for (const file of walk(SITE)) {
  const rel = relative(SITE, file).split('\\').join('/');
  if (rel.startsWith('studio/')) continue; // translation workbench UI, not guide content
  const $ = cheerio.load(readFileSync(file, 'utf8'));
  const bw = $('#body-wrapper');
  bw.find('script,style,kbd,code,pre').remove();
  const walkNodes = (node, skipped) => {
    if (node.type === 'text') {
      if (skipped) return;
      const t = node.data.replace(/\s+/g, ' ').trim();
      if (!t || !/[A-Za-z]{3,}/.test(t) || /[\u4e00-\u9fff]/.test(t)) return;
      if (/^[A-Za-z0-9_.\/#:&;'"()\-+]+$/.test(t) && !/\s/.test(t)) return;
      const e = m.get(t) || { count: 0, pages: [] };
      e.count++; if (e.pages.length < 4) e.pages.push(rel.replace('/index.html', '')); m.set(t, e);
    } else if (node.children) {
      for (const c of node.children) {
        let sk = skipped;
        if (c.type === 'tag') {
          const tag = (c.tagName || '').toLowerCase();
          if (['script', 'style', 'kbd', 'code', 'pre'].includes(tag)) sk = true;
          const cls = (c.attribs?.class || '').split(/\s+/);
          if (cls.some(x => ['entityname', 'entitylastmodified'].includes(x))) sk = true;
        }
        walkNodes(c, sk);
      }
    }
  };
  walkNodes(bw[0], false);
}
const list = [...m.entries()].sort((a, b) => b[1].count - a[1].count);
let out = 'unique english-only texts: ' + list.length + '\n';
for (const [t, e] of list) out += `${e.count}\t${JSON.stringify(t)}\t${e.pages.join(',')}\n`;
writeFileSync(join(process.cwd(), 'raw', 'english-audit.txt'), out, 'utf8');
console.log('unique', list.length, 'total occurrences', list.reduce((s, [, e]) => s + e.count, 0));
