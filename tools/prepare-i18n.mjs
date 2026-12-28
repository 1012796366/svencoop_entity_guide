// Prepare translation units: protect identifiers, auto-translate dictionary hits,
// and split the rest into TSV batches under i18n/work/batches.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const unitsRaw = JSON.parse(readFileSync(join(ROOT, 'raw', 'units.json'), 'utf8'));
const labels = existsSync(join(ROOT, 'glossary', 'labels.zh.json')) ? JSON.parse(readFileSync(join(ROOT, 'glossary', 'labels.zh.json'), 'utf8')) : {};
const pageOrder = JSON.parse(readFileSync(join(ROOT, 'raw', 'manifest.json'), 'utf8')).pages;

// All identifiers that must never be translated
const ids = new Set();
for (const p of pageOrder) {
  const m = p.match(/^\/entity-guide\/(.+)$/);
  if (!m) continue;
  const slug = m[1];
  // only underscore-style entity classnames are safe to protect everywhere
  if (slug.includes('_') && !['triggering_system', 'trigger_filtering', 'entity_rendering', 'entity_keyvalues', 'common_keyvalues', 'custom_keyvalues', 'entity_cvars', 'triggering_reference', 'zhlt_keyvalues', 'material_sounds', 'entity_sounds'].includes(slug)) ids.add(slug);
}
for (const u of unitsRaw) for (const m of u.html.matchAll(/<kbd[^>]*>([^<]+)<\/kbd>/g)) {
  const t = m[1].trim();
  if (t.includes('_') && /^[A-Za-z_!][A-Za-z0-9_!]*$/.test(t) && t.length > 3) ids.add(t);
}
const idList = [...ids].sort((a, b) => b.length - a.length);
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const idRe = new RegExp('(?<![A-Za-z0-9_])(' + idList.map(escapeRe).join('|') + ')(?![A-Za-z0-9_])', 'g');
// generic technical tokens
const snakeRe = /(?<![A-Za-z0-9_])([a-z][a-z0-9]*(?:_[a-z0-9]+)+)(?![A-Za-z0-9_])/g;
const camelRe = /(?<![A-Za-z0-9_])([A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+)(?![A-Za-z0-9_])/g;
const capsRe = /(?<![A-Za-z0-9_])([A-Z]{2,}[A-Z0-9_]*)(?![A-Za-z0-9_'])/g;
const pathRe = /(?<![A-Za-z0-9_\/])([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+(?:\.[A-Za-z0-9]+)?)(?![A-Za-z0-9_\/])/g;

function protectHtml(html) {
  const tokens = [];
  const tok = (orig) => { const n = tokens.length + 1; tokens.push(orig); return `⟦${n}⟧`; };
  let s = html;
  // kbd / code content (tags kept, content substituted)
  s = s.replace(/<(kbd|code)\b([^>]*)>([\s\S]*?)<\/\1>/gi, (m, tag, attrs, inner) => `<${tag}${attrs}>${tok(inner)}</${tag}>`);
  // flag identifier span right after "<b>N</b> : "
  s = s.replace(/^(<b>[^<]*<\/b>\s*:\s*)<span style="color:#9fc5e8;">([^<]+)<\/span>/, (m, pre, inner) => `${pre}<span style="color:#9fc5e8;">${tok(inner)}</span>`);
  // entity-name link text
  s = s.replace(/<a\b([^>]*)>([^<]+)<\/a>/g, (m, attrs, inner) => {
    const t = inner.trim();
    if (/^[A-Za-z][A-Za-z0-9_]*$/.test(t) || /^[A-Za-z][A-Za-z0-9_]*\s*\([^)]*\)$/.test(t)) return `<a${attrs}>${tok(inner)}</a>`;
    return m;
  });
  // protect technical tokens in text segments outside tags and outside existing tokens
  s = s.split(/(<[^>]+>)/).map(seg => {
    if (seg.startsWith('<')) return seg;
    // split out existing tokens
    return seg.split(/(⟦\d+⟧)/).map(part => {
      if (/^⟦\d+⟧$/.test(part)) return part;
      let t = part;
      t = t.replace(idRe, (m) => tok(m));
      t = t.replace(pathRe, (m) => tok(m));
      t = t.replace(snakeRe, (m) => tok(m));
      t = t.replace(camelRe, (m) => tok(m));
      t = t.replace(capsRe, (m) => tok(m));
      return t;
    }).join('');
  }).join('');
  return { html: s, tokens };
}

function restoreTokens(s, tokens) {
  return s.replace(/⟦(\d+)⟧/g, (m, n) => (tokens[Number(n) - 1] !== undefined ? tokens[Number(n) - 1] : m));
}
function stripTags(s) { return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }

const outDir = join(ROOT, 'i18n', 'work');
const batchDir = join(outDir, 'batches');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(batchDir, { recursive: true });
mkdirSync(join(ROOT, 'i18n', 'zh'), { recursive: true });

// order units by first page appearance (manifest order), then by descending count
const pageRank = new Map(pageOrder.map((p, i) => [p.replace(/^\//, '').replace(/\/$/, '') || 'home', i]));
const rankOf = (u) => pageRank.get(u.pages[0].replace(/\.html$/, '')) ?? 9999;
const ordered = [...unitsRaw].sort((a, b) => rankOf(a) - rankOf(b) || b.count - a.count || a.id.localeCompare(b.id));

const units = [];
const work = [];
let skippedIdOnly = 0, autoDict = 0;
for (const u of ordered) {
  const text = stripTags(u.html);
  let handled = false;
  // exact dictionary hit (short heading / label)
  if (labels[u.text] !== undefined && u.html === u.text) {
    units.push({ id: '', hash: u.id, html: u.html, zh: labels[u.text], auto: true, text: u.text, pages: u.pages, count: u.count });
    autoDict++; continue;
  }
  // identifier-only units: leave untouched (code names, constants, quoted placeholders)
  const bare = text.trim();
  const singleTokenCode = /^[a-z][A-Za-z0-9_]*$/.test(bare) || /^[A-Z][A-Z0-9_]*$/.test(bare) || /^["'][^"']*["']$/.test(bare);
  const words = (text.match(/[A-Za-z][A-Za-z0-9_]*/g) || []).filter(w => !ids.has(w) && !/^[A-Z0-9_]+$/.test(w) && !/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(w) && !/^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+$/.test(w));
  if (singleTokenCode || words.length === 0) {
    units.push({ id: '', hash: u.id, html: u.html, zh: null, skip: true, text: u.text, pages: u.pages, count: u.count });
    skippedIdOnly++; continue;
  }
  const { html, tokens } = protectHtml(u.html);
  units.push({ id: '', hash: u.id, html: u.html, protectedHtml: html, tokens, zh: null, text: u.text, pages: u.pages, count: u.count });
  work.push({ html, tokens, ref: units[units.length - 1] });
}
// assign ids in doc order among work units
work.forEach((w, i) => { const id = 'u' + String(i + 1).padStart(4, '0'); w.ref.id = id; });

// batches
const MAX_UNITS = 85, MAX_CHARS = 19000;
const batches = [];
let cur = [], curChars = 0;
for (const w of work) {
  const len = w.html.length;
  if (cur.length && (cur.length >= MAX_UNITS || curChars + len > MAX_CHARS)) {
    batches.push(cur); cur = []; curChars = 0;
  }
  cur.push(w); curChars += len;
}
if (cur.length) batches.push(cur);

const batchMeta = [];
for (let i = 0; i < batches.length; i++) {
  const name = 'batch-' + String(i + 1).padStart(3, '0');
  const lines = batches[i].map(w => `${w.ref.id}\t${w.html.replace(/\t/g, ' ')}`);
  writeFileSync(join(batchDir, name + '.tsv'), lines.join('\n') + '\n');
  const pages = [...new Set(batches[i].flatMap(w => w.ref.pages))];
  const chars = batches[i].reduce((s, w) => s + w.html.length, 0);
  batchMeta.push({ name, units: batches[i].length, chars, pages: pages.slice(0, 8) });
}

// store unit registry including per-unit token maps
writeFileSync(join(outDir, 'index.json'), JSON.stringify({
  createdAt: new Date().toISOString(),
  counts: { total: units.length, llm: work.length, auto: autoDict, skipped: skippedIdOnly, batches: batches.length },
  batches: batchMeta,
}, null, 1));
writeFileSync(join(outDir, 'units.json'), JSON.stringify(units, null, 0));
console.log('units total', units.length, 'llm', work.length, 'autoDict', autoDict, 'skippedIdOnly', skippedIdOnly, 'batches', batches.length);
console.log('batch sizes', batches.map(b => b.length).join(','));
console.log('sample protected:', work.slice(0, 3).map(w => w.html.slice(0, 220)));
