// Shared pure-JS helpers used by the Node build/validation tools AND the browser
// translation studio. No Node/DOM dependencies — keep it that way.

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Protect non-translatable pieces of an HTML fragment with ⟦n⟧ placeholders.
 * The token list records which original text each placeholder stands for.
 * @param {string} html normalized innerHTML
 * @param {string[]} ids entity classnames / kbd identifiers that must never be translated
 * @returns {{html: string, tokens: string[]}}
 */
export function protectHtml(html, ids = []) {
  const idList = [...ids].sort((a, b) => b.length - a.length);
  const idRe = idList.length
    ? new RegExp('(?<![A-Za-z0-9_])(' + idList.map(escapeRe).join('|') + ')(?![A-Za-z0-9_])', 'g')
    : null;
  const snakeRe = /(?<![A-Za-z0-9_])([a-z][a-z0-9]*(?:_[a-z0-9]+)+)(?![A-Za-z0-9_])/g;
  const camelRe = /(?<![A-Za-z0-9_])([A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+)(?![A-Za-z0-9_])/g;
  const capsRe = /(?<![A-Za-z0-9_])([A-Z]{2,}[A-Z0-9_]*)(?![A-Za-z0-9_'])/g;
  const pathRe = /(?<![A-Za-z0-9_/])([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+(?:\.[A-Za-z0-9]+)?)(?![A-Za-z0-9_/])/g;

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
    return seg.split(/(⟦\d+⟧)/).map(part => {
      if (/^⟦\d+⟧$/.test(part)) return part;
      let t = part;
      if (idRe) t = t.replace(idRe, (m) => tok(m));
      t = t.replace(pathRe, (m) => tok(m));
      t = t.replace(snakeRe, (m) => tok(m));
      t = t.replace(camelRe, (m) => tok(m));
      t = t.replace(capsRe, (m) => tok(m));
      return t;
    }).join('');
  }).join('');
  return { html: s, tokens };
}

export function restoreTokens(s, tokens) {
  return s.replace(/⟦(\d+)⟧/g, (m, n) => tokens[Number(n) - 1] !== undefined ? tokens[Number(n) - 1] : m);
}

export function tagsOf(html) {
  return (html.match(/<[^>]+>/g) || []).map(t => t.replace(/\s+/g, ' ').replace(/\s*\/>/g, '>').trim());
}

export function tokenCounts(html) {
  const m = new Map();
  for (const x of html.matchAll(/⟦(\d+)⟧/g)) m.set(x[1], (m.get(x[1]) || 0) + 1);
  return m;
}

export function stripTags(s) {
  return s.replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
}

export function htmlToText(html) { return stripTags(String(html || '')); }

function countMap(values) {
  const m = new Map();
  for (const v of values) m.set(v, (m.get(v) || 0) + 1);
  return m;
}
function countIn(haystack, needle) {
  if (!needle) return 0;
  let n = 0, i = 0;
  while ((i = haystack.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
}

const ENFORCE_ALLOW = new Set(['the', 'a', 'an', 'and', 'or', 'in', 'on', 'of', 'to', 'is', 'are', 'it', 'this', 'that', 'by', 'for', 'with', 'as', 'at', 'be', 'if', 'not', 'no', 'yes', 'all', 'any', 'from', 'can', 'will', 'only', 'use', 'used', 'using', 'new', 'set', 'entity', 'entities', 'target', 'name', 'names', 'but', 'has', 'have', 'into', 'out', 'up', 'down', 'off', 'when', 'than', 'then', 'there', 'their', 'they', 'them', 'its', 'one', 'two', 'map', 'game', 'player', 'monster']);
const PROPER_WORDS = new Set(['sven', 'co-op', 'coop', 'half-life', 'goldsrc', 'hammer', 'zhlt', 'vhlt', 'zombie', 'headcrab', 'barnacle', 'gargantua', 'vortigaunt', 'hud', 'npc', 'cvar', 'camera', 'script', 'scripts', 'model', 'models', 'sound', 'sounds', 'trigger', 'triggered', 'targetname', 'classname', 'soundlist', 'precache', 'predicted', 'spawnflag', 'spawnflags', 'multi_manager', 'func_button', 'monster_zombie']);

const LINK_RE = /<a\b([^>]*)>([^<]+)<\/a>/g;
const FLAG_RE = /^(<b>[^<]*<\/b>\s*:\s*)<span style="color:#9fc5e8;">([^<]+)<\/span>/;
const ID_TEXT_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const ID_TEXT_PAREN_RE = /^[A-Za-z][A-Za-z0-9_]*\s*\([^)]*\)$/;

function maskLabels(html) {
  // Label text (bold display labels & option labels) is translated by dictionary,
  // so code-like fragments inside labels must not be required verbatim.
  let s = html.replace(/<b\b[^>]*>[\s\S]*?<\/b>/gi, '<b></b>');
  s = s.replace(/(<b>\s*<\/b>\s*:\s*)([^<]+?)(\s*:\s*)/g, '$1 $3');
  s = s.replace(/(<b>\s*<\/b>\s*:\s*)([^<]+?)(<\/li>)/g, '$1 $3');
  return s;
}

function structuralParts(html) {
  const kbds = [], codes = [], links = [];
  let m;
  const kbdRe = /<kbd\b[^>]*>([\s\S]*?)<\/kbd>/gi;
  while ((m = kbdRe.exec(html))) kbds.push(m[1]);
  const codeRe = /<code\b[^>]*>([\s\S]*?)<\/code>/gi;
  while ((m = codeRe.exec(html))) codes.push(m[1]);
  const linkRe = new RegExp(LINK_RE.source, 'g');
  while ((m = linkRe.exec(html))) {
    const inner = m[2];
    const t = inner.trim();
    if (ID_TEXT_RE.test(t) || ID_TEXT_PAREN_RE.test(t)) links.push({ inner, raw: m[0] });
  }
  const flagM = html.match(FLAG_RE);
  return { kbds, codes, links, flag: flagM ? flagM[2] : null };
}

/**
 * Validate one unit (source HTML vs translated HTML, both with real inline tags).
 * @returns {{ok: boolean, problems: {kind: string, detail: string}[], warnings: {kind: string, detail: string}[]}}
 */
export function validateUnit({ src, zh, ids = [], glossary, labels = {} }) {
  const problems = [];
  const warnings = [];
  const err = (kind, detail) => problems.push({ kind, detail });
  const warn = (kind, detail) => warnings.push({ kind, detail });

  if (!zh || !String(zh).trim()) {
    return { ok: false, problems: [{ kind: 'empty', detail: '译文为空' }], warnings };
  }
  if (/[\r\n]/.test(zh)) err('format', '译文含真实换行，请使用 <br>');
  if (zh.includes('\uFEFF')) err('format', '译文含 BOM 字符');

  // exact-label dictionary hits (auto translated labels such as "Render FX" → "渲染特效")
  const exactLabelZh = Object.prototype.hasOwnProperty.call(labels, src) ? labels[src] : undefined;
  const isExactLabel = exactLabelZh !== undefined && zh === exactLabelZh;

  // 0) HTML tags & attributes must be identical, in the same order
  const ts = tagsOf(src), tz = tagsOf(zh);
  if (!isExactLabel && ts.join('\u0001') !== tz.join('\u0001')) {
    if (ts.length !== tz.length) err('tags', `HTML 标签数量不一致：原文 ${ts.length} 个，译文 ${tz.length} 个`);
    const ms = countMap(ts), mz = countMap(tz);
    let n = 0;
    for (const [t, c] of ms) if ((mz.get(t) || 0) !== c && n++ < 3) err('tags', `标签不一致：${t.slice(0, 80)}（原文 ${c} 处）`);
    if (n === 0) err('tags', '标签顺序或位置发生了变化');
  }

  const ss = structuralParts(src);
  const zs = structuralParts(zh);

  // 1) structural protected elements
  if (!isExactLabel) {
    const eqList = (a, b, kind, label) => {
      if (a.length !== b.length) { err(kind, `${label} 数量不一致：原文 ${a.length} 处，译文 ${b.length} 处`); return false; }
      let ok = true;
      for (let i = 0; i < a.length; i++) {
        const x = a[i].replace(/\s+/g, ' ').trim(), y = b[i].replace(/\s+/g, ' ').trim();
        if (x !== y) { err(kind, `${label} 内容被改动：应保留 ${JSON.stringify(x.slice(0, 60))}，实际为 ${JSON.stringify(y.slice(0, 60))}`); ok = false; break; }
      }
      return ok;
    };
    eqList(ss.kbds, zs.kbds, 'token', '<kbd> 键值名');
    eqList(ss.codes, zs.codes, 'token', '<code> 代码');
    if ((ss.flag === null) !== (zs.flag === null)) err('token', '标记名结构被改动');
    else if (ss.flag !== null && ss.flag.trim() !== zs.flag.trim()) err('token', `标记标识符应保留 ${JSON.stringify(ss.flag)}，实际为 ${JSON.stringify(zs.flag)}`);
    // identifier-like link texts, paired by anchor index
    const srcLinks = [...src.matchAll(new RegExp(LINK_RE.source, 'g'))].map(m => m[2]);
    const zhLinks = [...zh.matchAll(new RegExp(LINK_RE.source, 'g'))].map(m => m[2]);
    for (let i = 0; i < srcLinks.length; i++) {
      const t = srcLinks[i].trim();
      if (!(ID_TEXT_RE.test(t) || ID_TEXT_PAREN_RE.test(t))) continue;
      if (zhLinks[i] === undefined || zhLinks[i].trim() !== t) err('token', `链接文字应保留 ${JSON.stringify(t)}，实际为 ${JSON.stringify((zhLinks[i] || '').trim())}`);
    }

    // 2) identifier tokens inside ordinary prose (labels are masked out: their wording comes from the label dictionary)
    const masked = maskLabels(src);
    const ps = protectHtml(masked, ids);
    const allTokens = countMap(ps.tokens);
    const sm = structuralParts(masked);
    const structural = countMap([
      ...sm.kbds, ...sm.codes,
      ...(sm.flag !== null ? [sm.flag] : []),
      ...sm.links.map(l => l.inner),
    ]);
    // remove structural protected parts from the translated HTML, then look for the remaining identifiers
    let zhProse = zh.replace(/<kbd\b[^>]*>[\s\S]*?<\/kbd>/gi, ' ').replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, ' ');
    if (sm.flag !== null) zhProse = zhProse.replace(/<span style="color:#9fc5e8;">[^<]*<\/span>/, ' ');
    for (const l of sm.links) zhProse = zhProse.replace(l.raw, ' ');
    zhProse = stripTags(zhProse);
    for (const [value, count] of allTokens) {
      const structuralCount = structural.get(value) || 0;
      const needed = count - structuralCount;
      if (needed <= 0) continue;
      const actual = countIn(zhProse, value);
      if (actual < needed) err('token', `正文中的标识符应保留 ${JSON.stringify(value.slice(0, 60))}（需要 ${needed} 处，实际 ${actual} 处）`);
    }
  }

  // 3) visible text-based terminology checks
  const srcVis = htmlToText(protectHtml(src, ids).html.replace(/⟦\d+⟧/g, ' '));
  const zhVis = htmlToText(zh);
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
    .replace(/[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+/g, ' ')
    .replace(/[A-Za-z0-9]+_[A-Za-z0-9_]+/g, ' ')
    .replace(/\b[a-z]+[A-Z][A-Za-z0-9]*\b/g, ' ')
    .replace(/\b[A-Z]{2,}[A-Z0-9_]*\b/g, ' ');

  for (const e of (glossary?.entries || [])) {
    if (!e.enforce) continue;
    const re = new RegExp('(?<![A-Za-z0-9_])(' + [e.en, ...(e.aliases || [])].map(escapeRe).join('|') + ')(?![A-Za-z0-9_])', 'gi');
    if (!re.test(srcForTerm)) continue;
    const okZh = [e.zh, ...(e.allowed || [])].some(t => zhVis.includes(t));
    if (!okZh) err('glossary', `原文使用了 “${e.en}”，译文应包含 “${e.zh}”（原文片段：${srcVis.slice(0, 70)}…）`);
    for (const f of (e.forbidden || [])) {
      if (e.zh.includes(f)) continue;
      if (zhVis.includes(f)) err('forbidden', `“${f}” 是 “${e.en}” 的禁用译法，请改用 “${e.zh}”`);
    }
  }

  // 4) label dictionary checks
  for (const [en, zhLabel] of Object.entries(labels || {})) {
    if (!zhLabel || zhLabel === en || en.length < 2) continue;
    const hit = src.includes(' : ' + en + ' : ') || src.includes(' : ' + en + '</li>') || src.includes('<b>' + en + '</b>') || src.includes('<b>' + en + ' </b>') || src.includes('<b> ' + en + '</b>');
    if (!hit) continue;
    if (!zhVis.includes(zhLabel)) err('label', `标签 “${en}” 应使用词典译法 “${zhLabel}”`);
  }

  // 5) untranslated-English heuristic (warning only, only for long prose)
  if (srcVis.length > 120) {
    const srcWords = new Set((srcVis.match(/[A-Za-z][A-Za-z'-]{3,}/g) || []).map(w => w.toLowerCase()).filter(w => !ENFORCE_ALLOW.has(w)));
    const zhLower = zhVis.toLowerCase();
    const kept = [...srcWords].filter(w => new RegExp('(?<![a-z])' + escapeRe(w) + '(?![a-z])').test(zhLower));
    const suspicious = kept.filter(w => !PROPER_WORDS.has(w));
    if (suspicious.length >= 4 && suspicious.length / Math.max(1, srcWords.size) > 0.35) {
      warn('english?', `译文似乎保留了大量英文词：${suspicious.slice(0, 8).join(', ')}`);
    }
  }
  return { ok: problems.length === 0, problems, warnings };
}

/** Escape HTML for safe insertion into innerHTML. */
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
