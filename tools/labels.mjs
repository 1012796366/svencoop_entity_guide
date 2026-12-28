// Collect keyvalue labels + choice labels frequencies for glossary building.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as cheerio from 'cheerio';

const RAW = join(process.cwd(), 'raw', 'pages');
function walkFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkFiles(p, out);
    else if (p.endsWith('.html')) out.push(p);
  }
  return out;
}
const labelCount = new Map();
const kbdCount = new Map();
const liLabels = new Map();
const headings = new Map();
for (const file of walkFiles(RAW)) {
  const $ = cheerio.load(readFileSync(file, 'utf8'));
  const root = $('#body-wrapper');
  root.find('p').each((i, p) => {
    const kbd = $(p).find('kbd').first();
    if (!kbd.length) return;
    const id = kbd.text().trim();
    if (id) kbdCount.set(id, (kbdCount.get(id) || 0) + 1);
    const b = $(p).find('span b, b').first();
    if (b.length) {
      const label = b.text().trim();
      if (label) labelCount.set(label, (labelCount.get(label) || 0) + 1);
    }
  });
  root.find('li').each((i, li) => {
    const firstB = $(li).children('b').first();
    if (!firstB.length) return;
    const rest = $(li).text().replace(/^[\s\S]*?<b>.*?<\/b>/, '');
    const txt = $(li).text().trim();
    const m = txt.match(/^\S+\s*:\s*(.+)$/);
    if (!m) return;
    const parts = m[1].split(/\s+:\s+/);
    const label = parts[0].trim();
    if (label && label.length < 80) liLabels.set(label, (liLabels.get(label) || 0) + 1);
  });
  root.find('h1,h2,h3,h4').each((i, h) => {
    const t = $(h).text().trim();
    if (t) headings.set(t, (headings.get(t) || 0) + 1);
  });
}
const dump = (m, f) => writeFileSync(join(process.cwd(), 'raw', f), JSON.stringify([...m.entries()].sort((a, b) => b[1] - a[1]), null, 1));
dump(labelCount, 'labels.json'); dump(kbdCount, 'kbds.json'); dump(liLabels, 'choice-labels.json'); dump(headings, 'headings.json');
console.log('kv labels', labelCount.size, 'kbd ids', kbdCount.size, 'choice labels', liLabels.size, 'headings', headings.size);
console.log('top KV labels:', [...labelCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, v]) => `${k}×${v}`).join(' | '));
console.log('top choice labels:', [...liLabels.entries()].sort((a, b) => b[1] - a[1]).slice(0, 80).map(([k, v]) => `${k}×${v}`).join(' | '));
