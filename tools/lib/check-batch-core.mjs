// Core batch validator (library). Returns structured results; no process.exit.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function parseTSV(file) {
  const map = new Map(); const dup = []; const bad = [];
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf('\t');
    if (i < 0) { bad.push(line.slice(0, 60)); continue; }
    const id = line.slice(0, i).trim();
    const val = line.slice(i + 1);
    if (map.has(id)) dup.push(id);
    map.set(id, val);
  }
  return { map, dup, bad };
}
const tags = (html) => (html.match(/<[^>]+>/g) || []).map(t => t.replace(/\s+/g, ' ').replace(/\s*\/>/g, '>').trim());
function tagMultiset(arr) { const m = new Map(); for (const t of arr) m.set(t, (m.get(t) || 0) + 1); return m; }
function tokenCounts(html) { const m = new Map(); for (const x of html.matchAll(/⟦(\d+)⟧/g)) m.set(x[1], (m.get(x[1]) || 0) + 1); return m; }
function stripTags(s) { return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim(); }
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function checkBatch(name, opts = {}) {
  const ROOT = opts.root || process.cwd();
  const srcFile = join(ROOT, 'i18n', 'work', 'batches', name + '.tsv');
  const outFile = join(ROOT, 'i18n', 'zh', name + '.tsv');
  if (!existsSync(srcFile)) return { name, missing: true, checked: 0, total: 0, problems: ['source batch missing'], warnings: [], text: `${name}: source batch missing` };
  if (!existsSync(outFile)) return { name, missing: true, checked: 0, total: 0, problems: ['output file missing'], warnings: [], text: `${name}: MISSING output file` };

  const glossary = JSON.parse(readFileSync(join(ROOT, 'glossary', 'glossary.json'), 'utf8'));
  const labels = existsSync(join(ROOT, 'glossary', 'labels.zh.json')) ? JSON.parse(readFileSync(join(ROOT, 'glossary', 'labels.zh.json'), 'utf8')) : {};
  const units = JSON.parse(readFileSync(join(ROOT, 'i18n', 'work', 'units.json'), 'utf8'));
  const byId = new Map(units.filter(u => u.id).map(u => [u.id, u]));

  const src = parseTSV(srcFile);
  const out = parseTSV(outFile);
  const problems = [];
  const warnings = [];
  const err = (id, kind, detail) => problems.push(`${id} [${kind}] ${detail}`);
  if (out.bad.length) err('-', 'format', `lines without a tab: ${out.bad.slice(0, 3).join(' | ')}`);
  if (out.dup.length) err('-', 'format', `duplicate ids: ${out.dup.join(',')}`);
  for (const id of src.map.keys()) if (!out.map.has(id)) err(id, 'missing', 'not translated');
  for (const id of out.map.keys()) if (!src.map.has(id)) err(id, 'extra', 'unknown id');
  for (const [id, val] of out.map) if (val.includes('\uFEFF')) err(id, 'format', 'BOM inside value');

  const enforc = glossary.entries.filter(e => e.enforce);
  const labelPairs = Object.entries(labels).filter(([en, zh]) => zh && zh !== en);
  const enforcChecks = enforc.map(e => ({
    e, re: new RegExp('(?<![A-Za-z0-9_])(' + [e.en, ...(e.aliases || [])].map(esc).join('|') + ')(?![A-Za-z0-9_])', 'gi'),
  }));
  const allow = new Set(['the', 'a', 'an', 'and', 'or', 'in', 'on', 'of', 'to', 'is', 'are', 'it', 'this', 'that', 'by', 'for', 'with', 'as', 'at', 'be', 'if', 'not', 'no', 'yes', 'all', 'any', 'from', 'can', 'will', 'only', 'use', 'used', 'using', 'new', 'set', 'entity', 'entities', 'target', 'name', 'names', 'but', 'has', 'have', 'into', 'out', 'up', 'down', 'off', 'when', 'than', 'then', 'there', 'their', 'they', 'them', 'its', 'one', 'two', 'map', 'game', 'player', 'monster']);
  const proper = new Set(['sven', 'co-op', 'coop', 'half-life', 'goldsrc', 'hammer', 'zhlt', 'vhlt', 'zombie', 'headcrab', 'barnacle', 'gargantua', 'vortigaunt', 'hud', 'npc', 'cvar', 'camera', 'script', 'scripts', 'model', 'models', 'sound', 'sounds', 'trigger', 'triggered', 'targetname', 'classname', 'soundlist', 'precache', 'predicted', 'spawnflag', 'spawnflags', 'multi_manager', 'func_button', 'monster_zombie']);

  let checked = 0;
  for (const [id, zhHtml] of out.map) {
    const u = byId.get(id);
    if (!u) continue;
    const srcHtml = u.protectedHtml;
    if (!zhHtml || !zhHtml.trim()) { err(id, 'empty', 'translation is empty'); continue; }
    if (/[\r\n]/.test(zhHtml)) err(id, 'format', 'translation contains a newline');
    checked++;
    // 1) tokens
    const sc = tokenCounts(srcHtml), zc = tokenCounts(zhHtml);
    for (const [t, c] of sc) if ((zc.get(t) || 0) !== c) err(id, 'token', `token ⟦${t}⟧ expected ${c}× got ${zc.get(t) || 0}× (${u.tokens[Number(t) - 1]?.slice(0, 40)})`);
    for (const t of zc.keys()) if (!sc.has(t)) err(id, 'token', `unknown token ⟦${t}⟧`);
    // 2) tags
    const ts = tags(srcHtml), tz = tags(zhHtml);
    if (ts.join('\u0001') !== tz.join('\u0001')) {
      if (ts.length !== tz.length) err(id, 'tags', `tag count ${ts.length} → ${tz.length}`);
      const ms = tagMultiset(ts), mz = tagMultiset(tz);
      let n = 0;
      for (const [t, c] of ms) if ((mz.get(t) || 0) !== c) { if (n++ < 3) err(id, 'tags', `tag mismatch: ${t.slice(0, 70)} expected ${c}× got ${mz.get(t) || 0}×`); }
      if (n === 0) err(id, 'tags', 'tag order changed');
    }
    // 3) visible text + glossary (protected identifiers are removed, not restored)
    const srcVis = stripTags(srcHtml.replace(/⟦\d+⟧/g, ' '));
    const zhVis = stripTags(zhHtml.replace(/⟦\d+⟧/g, ' '));
    const srcForTerm = srcVis
      // fixed phrases where a glossary word is used in a non-technical sense
      .replace(/\blight\s+maps?\b/gi, ' ')
      .replace(/\benvironment\s+maps?\b/gi, ' ')
      .replace(/\bbump\s+maps?\b/gi, ' ')
      .replace(/\btexture\s+maps?\b/gi, ' ')
      .replace(/\bkeep(?:ing|s|t)?\s+track\s+of\b/gi, ' ')
      .replace(/\bplay(?:ing|s|ed)?\s+tracks?\b/gi, ' ')
      .replace(/\brender(?:s|ed|ing)?\s+(?:them|it|him|her|us)?\s*useless\b/gi, ' ')
      .replace(/\bfunction(?:s|ed|ing)?\s+the\s+same(?:\s+as)?\b/gi, ' ')
      .replace(/\bfunction(?:s|ed|ing)?\s+as\b/gi, ' ')
      .replace(/\bplay(?:ing|s|ed)?\s+button\b/gi, ' ')
      .replace(/\bmouse\s+buttons?\b/gi, ' ')
      .replace(/\bsingle[- ]player\b/gi, ' ')
      .replace(/![a-z]+/gi, ' ')
      .replace(/\bmouse\s+cursor\s+function(?:ality)?\b/gi, ' ')
      .replace(/\bsky\s?maps?\b/gi, ' ')
      .replace(/\bsquad\s+automatic\s+weapon\b/gi, ' ')
      .replace(/"[^"\n]{1,100}"/g, ' ')
      .replace(/(?<![A-Za-z])'[^'\n]{1,80}'(?![A-Za-z])/g, ' ')
      .replace(/`[^`\n]*`/g, ' ')
      .replace(/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.\/.-]+/g, ' ')
      .replace(/[A-Za-z0-9]+_[A-Za-z0-9_]+/g, ' ')
      .replace(/\b[a-z]+[A-Z][A-Za-z0-9]*\b/g, ' ')
      .replace(/\b[A-Z]{2,}[A-Z0-9_]*\b/g, ' ');
    for (const { e, re } of enforcChecks) {
      re.lastIndex = 0;
      if (!re.test(srcForTerm)) continue;
      const okZh = [e.zh, ...(e.allowed || [])].some(t => zhVis.includes(t));
      if (!okZh) err(id, 'glossary', `source has “${e.en}” → expected “${e.zh}” | ${srcVis.slice(0, 70)} || ${zhVis.slice(0, 70)}`);
      for (const f of (e.forbidden || [])) {
        if (e.zh.includes(f)) continue;
        if (zhVis.includes(f)) err(id, 'forbidden', `“${f}” is forbidden for “${e.en}” (use “${e.zh}”) | ${zhVis.slice(0, 80)}`);
      }
    }
    // 4) label dictionary checks
    for (const [en, zh] of labelPairs) {
      if (en.length < 2) continue;
      let hit = false;
      if (srcHtml.includes(' : ' + en + ' : ') || srcHtml.includes(' : ' + en + '</li>') || srcHtml.includes('<b>' + en + '</b>') || srcHtml.includes('<b>' + en + ' </b>') || srcHtml.includes('<b> ' + en + '</b>')) hit = true;
      if (!hit) continue;
      if (!zhVis.includes(zh)) err(id, 'label', `label “${en}” should contain “${zh}” | ${zhVis.slice(0, 90)}`);
    }
    // 5) untranslated English words (warning only)
    if (u.text.length > 120) {
      const srcWords = new Set((srcVis.match(/[A-Za-z][A-Za-z'-]{3,}/g) || []).map(w => w.toLowerCase()).filter(w => !allow.has(w)));
      const zhLower = zhVis.toLowerCase();
      const kept = [...srcWords].filter(w => new RegExp('(?<![a-z])' + esc(w) + '(?![a-z])').test(zhLower));
      const suspicious = kept.filter(w => !proper.has(w));
      if (suspicious.length >= 4 && suspicious.length / Math.max(1, srcWords.size) > 0.35) warnings.push(`${id} [english?] kept ${suspicious.length}/${srcWords.size}: ${suspicious.slice(0, 8).join(', ')}`);
    }
  }

  const verbose = opts.verbose;
  let text = `${name}: checked ${checked}/${src.map.size} units, problems=${problems.length}, warnings=${warnings.length}\n`;
  const limit = verbose ? 200 : 25;
  if (problems.length) { text += '--- problems ---\n' + problems.slice(0, limit).join('\n') + '\n'; if (problems.length > limit) text += `... and ${problems.length - limit} more\n`; }
  if (warnings.length) {
    const wl = verbose ? 50 : 8;
    text += '--- warnings ---\n' + warnings.slice(0, wl).join('\n') + '\n';
    if (warnings.length > wl) text += `... and ${warnings.length - wl} more warnings\n`;
  }
  return { name, checked, total: src.map.size, problems, warnings, text };
}
