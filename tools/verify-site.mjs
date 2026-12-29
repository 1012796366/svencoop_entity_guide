// Verify the built static site: links, assets, language, leftover tokens, terminology.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import * as cheerio from 'cheerio';

const ROOT = process.cwd();
const SITE = join(ROOT, 'site');
const ORIGIN_HOST = 'www.svenmanor.com';
function walk(dir, out = []) { for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p, out); else if (p.endsWith('.html')) out.push(p); } return out; }
// site/studio is the static translation workbench (generated separately), not a guide page
const files = walk(SITE).filter(f => !relative(SITE, f).split('\\').join('/').startsWith('studio/'));
const glossary = JSON.parse(readFileSync(join(ROOT, 'glossary', 'glossary.json'), 'utf8'));
const enforced = glossary.entries.filter(e => e.enforce);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const broken = [], absRefs = [], tokenLeft = [], langBad = [], missingTitle = [], lowCjk = [], englishNodes = [];
let textTotal = 0, cjkTotal = 0;
const perPageCjk = [];

for (const file of files) {
  const rel = relative(SITE, file).split('\\').join('/');
  const html = readFileSync(file, 'utf8');
  if (/[⟦⟧]/.test(html)) tokenLeft.push(rel);
  const $ = cheerio.load(html);
  if (($('html').attr('lang') || '') !== 'zh-CN') langBad.push(rel);
  if (!($('title').text() || '').trim()) missingTitle.push(rel);
  // references
  const refs = [];
  $('a[href],link[href],script[src],img[src],source[src],audio[src],video[src],iframe[src]').each((i, el) => {
    const attr = $(el).attr('src') !== undefined ? 'src' : 'href';
    // links to the original site in the footer and canonical are intentional
    if ($(el).closest('#footer').length || $(el).attr('rel') === 'canonical') return;
    refs.push({ tag: el.tagName, attr, val: $(el).attr(attr), rel: $(el).attr('rel') || '' });
  });
  // also check inline style urls
  $('[style*="url("]').each((i, el) => {
    for (const m of $(el).attr('style').matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) refs.push({ tag: el.tagName, attr: 'style-url', val: m[1], rel: '' });
  });
  for (const r of refs) {
    const v = (r.val || '').trim();
    if (!v || v.startsWith('#') || v.startsWith('data:') || v.startsWith('mailto:') || v.startsWith('javascript:')) continue;
    if (v.startsWith('//')) continue;
    if (/^https?:\/\//i.test(v)) {
      try { const u = new URL(v); if (u.hostname === ORIGIN_HOST && !r.rel.includes('canonical')) absRefs.push({ page: rel, ref: v.slice(0, 120) }); } catch {}
      continue;
    }
    if (v.startsWith('/')) { absRefs.push({ page: rel, ref: v.slice(0, 120) }); continue; }
    let target = decodeURIComponent(v.split('#')[0].split('?')[0]);
    if (!target) continue;
    let resolved = resolve(dirname(file), target);
    if (target.endsWith('/')) resolved = join(resolved, 'index.html');
    else if (existsSync(resolved) && statSync(resolved).isDirectory()) resolved = join(resolved, 'index.html');
    if (!existsSync(resolved)) broken.push({ page: rel, ref: v.slice(0, 140), tag: r.tag });
  }
  // visible text stats
  const bodyText = $('body').clone().find('script,style').remove().end().text().replace(/\s+/g, ' ').trim();
  const cjk = (bodyText.match(/[\u4e00-\u9fff]/g) || []).length;
  const letters = (bodyText.match(/[A-Za-z]/g) || []).length;
  textTotal += bodyText.length; cjkTotal += cjk;
  perPageCjk.push({ page: rel, cjk, letters, len: bodyText.length });
  if (cjk < 20 && !rel.startsWith('assets/')) lowCjk.push({ page: rel, cjk, letters });
  // NOTE: terminology/forbidden-variant rules are enforced per translation unit
  // (studio/lib/unit-tools.mjs + tools/check-translations.mjs) where the English
  // source and its aligned Chinese translation are both available; a context-blind site scan would
  // produce false positives (e.g. "子弹" for bullets on ammo pages).
  // english-only text nodes in main content
  const bw = $('#body-wrapper');
  if (bw.length) {
    bw.find('script,style,kbd,code,pre').remove();
    bw.find('*').contents().each((i, node) => {
      if (node.type !== 'text') return;
      const t = node.data.replace(/\s+/g, ' ').trim();
      if (!t || !/[A-Za-z]{3,}/.test(t) || /[\u4e00-\u9fff]/.test(t)) return;
      if (/^[A-Za-z0-9_.\/#:&;'"()\-+]+$/.test(t) && !/\s/.test(t)) return;
      englishNodes.push({ page: rel, text: t.slice(0, 120) });
    });
  }
}

// search index check
const searchItems = [];
if (existsSync(join(SITE, 'assets', 'site', 'search-index.js'))) {
  const js = readFileSync(join(SITE, 'assets', 'site', 'search-index.js'), 'utf8');
  const m = js.match(/window\.__SC_SEARCH__\s*=\s*(\[[\s\S]*?\]);/);
  if (m) { try { searchItems.push(...JSON.parse(m[1])); } catch (e) { console.error('search index parse failed', e.message); } }
}
const searchMissing = searchItems.filter(it => !existsSync(join(SITE, decodeURIComponent(it.u))));
const searchStatic = searchItems.filter(it => it.u !== 'index.html' && !files.some(f => relative(SITE, f).split('\\').join('/') === it.u));

const report = {
  pages: files.length,
  hardFailures: {
    brokenLinks: broken.length,
    rootAbsoluteRefs: absRefs.length,
    leftoverTokens: tokenLeft.length,
    wrongLang: langBad.length,
    missingTitle: missingTitle.length,
    searchIndexMissingTargets: searchMissing.length,
  },
  terminology: 'enforced per translation unit; see raw/translation-check-report.txt',
  englishOnlyNodes: englishNodes.length,
  englishSamples: englishNodes.slice(0, 40),
  lowCjkPages: lowCjk.length,
  searchItems: searchItems.length,
  cjkChars: cjkTotal,
  textChars: textTotal,
  brokenSamples: broken.slice(0, 30),
  absRefSamples: absRefs.slice(0, 20),
  perPageCjk: perPageCjk.filter(p => p.cjk < 200).slice(0, 20),
};
writeFileSync(join(ROOT, 'raw', 'site-verify.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, englishSamples: undefined, brokenSamples: undefined, absRefSamples: undefined, perPageCjk: undefined }, null, 1));
if (broken.length) { console.log('Broken links sample:'); broken.slice(0, 12).forEach(b => console.log(' ', b.page, '→', b.ref)); }
if (absRefs.length) { console.log('Root-absolute refs sample:'); absRefs.slice(0, 8).forEach(b => console.log(' ', b.page, '→', b.ref)); }
if (tokenLeft.length) console.log('Token leftovers:', tokenLeft.slice(0, 10));
const hard = broken.length + absRefs.length + tokenLeft.length + langBad.length + missingTitle.length + searchMissing.length;
if (hard > 0) { console.error('HARD FAILURES:', hard); process.exit(1); }
console.log('SITE VERIFY OK (0 hard failures).');
