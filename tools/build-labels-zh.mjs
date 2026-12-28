// Build glossary/labels.zh.json from raw/labels-union.txt + tools/_labels-zh.txt (index|translation)
import fs from 'node:fs';

const raw = fs.readFileSync('raw/labels-union.txt', 'utf16le').replace(/^\uFEFF/, '');
const lines = raw.split(/\r?\n/).slice(1).filter((l) => l.length > 0);
const rows = lines.map((l) => {
  const [idx, freq, ...rest] = l.split('\t');
  return { idx: Number(idx), freq: Number(freq), label: rest.join('\t') };
});
if (rows.length !== 543) throw new Error('expected 543 rows, got ' + rows.length);

const tr = new Map();
for (const line of fs.readFileSync('tools/_labels-zh.txt', 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  if (!line.trim()) continue;
  const i = line.indexOf('|');
  const idx = Number(line.slice(0, i));
  const zh = line.slice(i + 1);
  if (tr.has(idx)) throw new Error('duplicate index ' + idx);
  tr.set(idx, zh);
}
if (tr.size !== 543) throw new Error('expected 543 translations, got ' + tr.size);

const out = {};
for (const r of rows) {
  const zh = tr.get(r.idx);
  if (!zh || !zh.trim()) throw new Error('missing/empty translation for index ' + r.idx + ' ' + r.label);
  if (r.label in out) throw new Error('duplicate label ' + r.label);
  out[r.label] = zh;
}

fs.writeFileSync('glossary/labels.zh.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log('written entries:', Object.keys(out).length);
