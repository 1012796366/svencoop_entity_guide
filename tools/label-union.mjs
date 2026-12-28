import { readFileSync, writeFileSync } from 'node:fs';
const kv = JSON.parse(readFileSync('raw/labels.json', 'utf8'));
const ch = JSON.parse(readFileSync('raw/choice-labels.json', 'utf8'));
const m = new Map();
for (const [k, c] of kv) if (c >= 2) m.set(k, (m.get(k) || 0) + c);
for (const [k, c] of ch) if (c >= 3) m.set(k, (m.get(k) || 0) + c);
const list = [...m.entries()].sort((a, b) => b[1] - a[1]);
writeFileSync('raw/labels-union.json', JSON.stringify(list, null, 1));
console.log('union', list.length);
// print as TSV lines with index
console.log(list.map(([k, c], i) => `${i + 1}\t${c}\t${k}`).join('\n'));
