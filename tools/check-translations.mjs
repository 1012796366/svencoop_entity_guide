// Validate the canonical translation files under content/translations/.
// usage: node tools/check-translations.mjs [--verbose]
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { validateUnit } from '../studio/lib/unit-tools.mjs';

const ROOT = process.cwd();
const verbose = process.argv.includes('--verbose');
const TR = join(ROOT, 'content', 'translations');
const inv = JSON.parse(readFileSync(join(ROOT, 'raw', 'units.json'), 'utf8'));
const ids = JSON.parse(readFileSync(join(ROOT, 'raw', 'ids.json'), 'utf8'));
const glossary = JSON.parse(readFileSync(join(ROOT, 'glossary', 'glossary.json'), 'utf8'));
const labels = JSON.parse(readFileSync(join(ROOT, 'glossary', 'labels.zh.json'), 'utf8'));
const invByKey = new Map(inv.map(u => [u.key, u]));

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.json')) out.push(p);
  }
  return out;
}

const entries = [];
const uiStrings = [];
const problems = [];
const warnings = [];
const seen = new Map();
const files = walk(TR);
let pageOverrides = 0;

for (const file of files) {
  const rel = relative(TR, file).split('\\').join('/');
  if (rel.startsWith('page-overrides/')) {
    let obj;
    try { obj = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { problems.push(`${rel}: JSON parse error: ${e.message}`); continue; }
    if (!obj || typeof obj.page !== 'string' || !obj.page) problems.push(`${rel}: missing "page"`);
    if (!(obj && (typeof obj.html === 'string' || obj.html === null))) problems.push(`${rel}: "html" must be a string or null`);
    if (obj && typeof obj.html === 'string' && obj.html.trim()) {
      pageOverrides++;
      if (/[⟦⟧]/.test(obj.html)) problems.push(`${rel}: page override still contains ⟦n⟧ placeholders`);
    }
    continue;
  }
  if (rel === 'ui-strings.json') {
    const obj = JSON.parse(readFileSync(file, 'utf8'));
    if (!obj.strings || !Array.isArray(obj.strings)) { problems.push(`${rel}: missing "strings" array`); continue; }
    const uiSeen = new Set();
    for (const s of obj.strings) {
      if (!s || typeof s.src !== 'string' || typeof s.zh !== 'string') { problems.push(`${rel}: invalid entry`); continue; }
      if (!s.zh.trim()) problems.push(`${rel}: empty translation for ${JSON.stringify(s.src.slice(0, 50))}`);
      if (uiSeen.has(s.src)) problems.push(`${rel}: duplicate src ${JSON.stringify(s.src.slice(0, 50))}`);
      uiSeen.add(s.src);
      uiStrings.push(s);
    }
    continue;
  }
  let obj;
  try { obj = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { problems.push(`${rel}: JSON parse error: ${e.message}`); continue; }
  if (!Array.isArray(obj.units)) { problems.push(`${rel}: missing "units" array`); continue; }
  const isShared = rel === 'shared.json';
  if (isShared && obj.scope !== 'shared') problems.push(`${rel}: expected scope "shared"`);
  if (!isShared && typeof obj.page !== 'string') problems.push(`${rel}: missing "page"`);
  for (const u of obj.units) {
    if (!u || typeof u.key !== 'string') { problems.push(`${rel}: unit without key`); continue; }
    if (seen.has(u.key)) problems.push(`${rel}: duplicate key ${u.key} (already in ${seen.get(u.key)})`);
    seen.set(u.key, rel);
    entries.push({ ...u, file: rel, isShared });
  }
}

const translatable = inv.filter(u => u.translatable);
const translatableKeys = new Set(translatable.map(u => u.key));
const missing = translatable.filter(u => !seen.has(u.key));
const stale = entries.filter(u => !translatableKeys.has(u.key));
const sharedCount = entries.filter(u => u.isShared).length;

for (const u of missing) problems.push(`missing translation: ${u.key} (${u.text.slice(0, 60)})`);
for (const u of stale) problems.push(`stale entry ${u.key} in ${u.file}: no longer a translatable source unit`);

for (const u of entries) {
  const source = invByKey.get(u.key);
  if (!source) continue; // stale already reported
  if (u.src !== source.src) problems.push(`${u.file} ${u.key}: "src" differs from the current source snapshot (re-run sync tools)`);
  const res = validateUnit({ src: source.src, zh: u.zh, ids, glossary, labels });
  for (const p of res.problems) problems.push(`${u.file} ${u.key} [${p.kind}] ${p.detail}`);
  for (const w of res.warnings) warnings.push(`${u.file} ${u.key} [${w.kind}] ${w.detail}`);
}

const report = {
  files: files.length,
  units: entries.length,
  sharedUnits: sharedCount,
  pageUnits: entries.length - sharedCount,
  uiStrings: uiStrings.length,
  pageOverrides,
  problems: problems.length,
  warnings: warnings.length,
};
writeFileSync(join(ROOT, 'raw', 'translation-check.json'), JSON.stringify({ ...report, problemList: problems, warningList: warnings, missingKeys: missing.map(u => u.key) }, null, 1));
writeFileSync(join(ROOT, 'raw', 'translation-check-report.txt'),
  `译文校验\n单元 ${report.units}（共享 ${sharedCount} / 按页 ${report.pageUnits}）· 零散文本 ${report.uiStrings} · 页面覆盖 ${pageOverrides} · 文件 ${files.length}\nproblems=${report.problems} warnings=${report.warnings}\n\n` +
  (problems.length ? '--- problems ---\n' + problems.join('\n') + '\n\n' : '') +
  (warnings.length ? '--- warnings ---\n' + warnings.join('\n') + '\n' : ''), 'utf8');

console.log(`files=${files.length} units=${entries.length} (shared=${sharedCount}, page=${entries.length - sharedCount}) uiStrings=${uiStrings.length} pageOverrides=${pageOverrides} missing=${missing.length} stale=${stale.length}`);
console.log(`problems=${problems.length} warnings=${warnings.length}`);
if (problems.length) {
  console.log('--- problems (first ' + Math.min(problems.length, verbose ? 100000 : 25) + ') ---');
  for (const p of problems.slice(0, verbose ? 100000 : 25)) console.log(' ', p.length > 260 ? p.slice(0, 260) + '…' : p);
  if (!verbose && problems.length > 25) console.log(`  ... and ${problems.length - 25} more (use --verbose)`);
}
if (warnings.length && verbose) {
  console.log('--- warnings ---');
  for (const w of warnings.slice(0, 100)) console.log(' ', w.length > 200 ? w.slice(0, 200) + '…' : w);
}
process.exit(problems.length ? 1 : 0);
