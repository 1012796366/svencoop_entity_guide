// Segment-level helper for a batch (used to translate text segments while keeping tags intact).
// usage:
//   node tools/segment-helper.mjs print batch-053
//   node tools/segment-helper.mjs assemble batch-053 <segments.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , mode, batch, mapFile] = process.argv;
const ROOT = process.cwd();
const srcFile = join(ROOT, 'i18n', 'work', 'batches', batch + '.tsv');
const outFile = join(ROOT, 'i18n', 'zh', batch + '.tsv');

function splitSegments(html) {
  // returns array alternating text / tag; tags are /<[^>]+>/
  return html.split(/(<[^>]+>)/);
}

if (mode === 'print') {
  for (const line of readFileSync(srcFile, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf('\t');
    const id = line.slice(0, i), html = line.slice(i + 1);
    const segs = splitSegments(html);
    console.log('## ' + id);
    segs.forEach((s, idx) => {
      if (s.startsWith('<')) return;
      if (!/[A-Za-z]/.test(s)) return;
      console.log(`  [${idx}] ${JSON.stringify(s)}`);
    });
  }
} else if (mode === 'assemble') {
  const map = JSON.parse(readFileSync(mapFile, 'utf8'));
  const out = [];
  for (const line of readFileSync(srcFile, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf('\t');
    const id = line.slice(0, i), html = line.slice(i + 1);
    const segs = splitSegments(html);
    const m = map[id];
    if (!m) { out.push(line); continue; }
    for (const [idx, val] of Object.entries(m)) {
      const n = Number(idx);
      if (segs[n] === undefined) throw new Error(`bad segment index ${id} ${idx}`);
      segs[n] = val;
    }
    out.push(id + '\t' + segs.join(''));
  }
  writeFileSync(outFile, out.join('\n') + '\n', 'utf8');
  console.log('wrote', outFile, out.length, 'units');
}
