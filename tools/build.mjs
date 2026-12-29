// Build the Chinese offline static site into ./site
//   content = raw/pages (source snapshot) + content/translations (translations)
//   theme   = theme/layout.html + theme/partials/* + theme/assets/* + theme/site.config.json
// usage: node tools/build.mjs [--partial]
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, statSync, cpSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';
import { renderTemplate, renderFile, loadPartials } from './lib/template.mjs';
import { loadTranslations, loadPageOverrides } from './lib/translations.mjs';
import { generateStudioData } from './make-studio-data.mjs';

const ROOT = process.cwd();
const RAW_PAGES = join(ROOT, 'raw', 'pages');
const RAW_ASSETS = join(ROOT, 'raw', 'assets');
const SITE = join(ROOT, 'site');
const THEME = join(ROOT, 'theme');
const ORIGIN = 'https://www.svenmanor.com';
const PARTIAL = process.argv.includes('--partial');

const config = JSON.parse(readFileSync(join(THEME, 'site.config.json'), 'utf8'));
const partials = loadPartials(join(THEME, 'partials'));
const NAV_GUIDES = config.guides.map(g => [g.slug, g.title]);
const GUIDE_ZH = Object.fromEntries(NAV_GUIDES);
const ORIGIN_HOST = config.canonicalOrigin || ORIGIN;

const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,blockquote,figcaption,caption,summary';
const BLOCK_SET = new Set(BLOCK.split(','));
const SKIP_CLASSES = new Set(['entityname', 'entitylastmodified', 'search-wrapper']);

// ---------- helpers ----------
const sha1 = (s) => createHash('sha1').update(s).digest('hex');
function walkFiles(dir, out = [], ext = '.html') {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkFiles(p, out, ext);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function fill(tpl, vars) { return String(tpl).replace(/\{(\w+)\}/g, (m, k) => vars[k] !== undefined ? vars[k] : m); }

// ---------- page registry ----------
function routeOf(file) {
  const rel = relative(RAW_PAGES, file).split('\\').join('/');
  if (rel === 'home.html') return { route: '/', out: 'index.html', depth: 0, key: 'home', kind: 'home', slug: '' };
  if (rel === 'about.html') return { route: '/about', out: 'about/index.html', depth: 1, key: 'about', kind: 'about', slug: 'about' };
  if (rel === 'entity-guide.html') return { route: '/entity-guide', out: 'entity-guide/index.html', depth: 1, key: 'entity-guide', kind: 'index', slug: 'entity-guide' };
  const m = rel.match(/^entity-guide\/(.+)\.html$/);
  if (m) {
    const slug = m[1];
    const kind = GUIDE_ZH[slug] !== undefined ? 'guide' : 'entity';
    return { route: '/entity-guide/' + slug, out: `entity-guide/${slug}/index.html`, depth: 2, key: slug, kind, slug };
  }
  throw new Error('unknown page ' + rel);
}
const pageFiles = walkFiles(RAW_PAGES).map(f => ({ file: f, ...routeOf(f) }));
const ROUTES = new Map();
for (const p of pageFiles) ROUTES.set(p.route, p);

// ---------- translations ----------
const tr = loadTranslations(ROOT);
const pageOverrides = loadPageOverrides(ROOT);
const inventory = JSON.parse(readFileSync(join(ROOT, 'raw', 'units.json'), 'utf8'));
const inventoryByKey = new Map(inventory.map(u => [u.key, u]));
const missingKeys = inventory.filter(u => u.translatable && !(tr.units.get(u.key)?.zh));
console.log(`Translations: units=${tr.units.size} ui=${tr.ui.size} missing=${missingKeys.length}`);
console.log(`Page overrides: ${pageOverrides.size}`);
if (missingKeys.length && !PARTIAL) {
  console.error('Missing translations for:', missingKeys.slice(0, 20).map(u => `${u.key} (${u.text.slice(0, 50)})`).join('; '));
  console.error('Finish the translations (see docs/TRANSLATION.md) or run with --partial for a preview build.');
  process.exit(1);
}

// ---------- theme template helpers ----------
function navItems(prefix, activeKind, activeSlug) {
  const isHome = activeKind === 'home', isAbout = activeKind === 'about', inGuide = ['index', 'guide', 'entity'].includes(activeKind);
  const guides = NAV_GUIDES.map(([slug, title]) => ({ href: `${prefix}entity-guide/${slug}/index.html`, class: activeSlug === slug ? 'active' : '', label: title }));
  return [
    { href: `${prefix}index.html`, class: isHome ? 'active' : '', label: config.nav.home },
    { href: `${prefix}entity-guide/index.html`, class: inGuide ? 'active' : '', label: config.nav.guide, children: guides },
    { href: `${prefix}about/index.html`, class: isAbout ? 'active' : '', label: config.nav.about },
  ];
}
function renderSearchBoxHtml() {
  return renderTemplate(partials['search-box'], { searchPlaceholder: config.searchPlaceholder, searchAriaLabel: config.searchAriaLabel }, partials);
}
function renderShell(meta, bodyHtml) {
  const prefix = meta.prefix;
  const data = {
    htmlLang: config.htmlLang || 'zh-CN',
    bodyClass: ' header-fixed header-animated sticky-footer',
    title: meta.title,
    description: meta.desc,
    canonical: ORIGIN_HOST + meta.route,
    prefix,
    faviconUrl: `${prefix}assets/${config.faviconPath}`,
    logoUrl: `${prefix}assets/${config.logoPath}`,
    logoAlt: config.logoAlt,
    stylesheets: config.stylesheets.map(p => ({ href: `${prefix}assets/${p}` })),
    scripts: config.scripts.map(p => ({ src: `${prefix}assets/${p}` })),
    footerNote: String(config.footerNote).replace(/\{originalUrl\}/g, ORIGIN_HOST + meta.route),
    searchRootJson: JSON.stringify(prefix),
    searchPlaceholder: config.searchPlaceholder,
    searchAriaLabel: config.searchAriaLabel,
    content: bodyHtml,
    desktopNav: renderTemplate(partials['nav'], { nav: navItems(prefix, meta.activeKind, meta.activeSlug), navUlClass: '' }, partials),
    mobileNav: renderTemplate(partials['nav'], { nav: navItems(prefix, meta.activeKind, meta.activeSlug), navUlClass: 'tree' }, partials),
  };
  return renderFile(join(THEME, 'layout.html'), data, partials);
}

// ---------- URL rewriter ----------
function rewriteUrl(href, prefix, pageRoute, log) {
  if (href === undefined || href === null) return href;
  const h = String(href).trim();
  if (!h || h.startsWith('#') || h.startsWith('data:') || h.startsWith('mailto:') || h.startsWith('javascript:')) return href;
  let u;
  try { u = new URL(h, ORIGIN_HOST + pageRoute); } catch { return href; }
  if (u.origin !== ORIGIN_HOST && u.origin !== ORIGIN) return href;
  let p = decodeURIComponent(u.pathname);
  if (p.length > 1) p = p.replace(/\/+$/, '');
  // known broken links on the source site → nearest valid page
  if (p === '/entity-guide/light_spotlight') p = '/entity-guide/light_spot';
  if (p === '/entity-guide/entitykeyvalues') p = '/entity-guide/entity_keyvalues';
  const dotdot = p.match(/^\/entity-guide\/[^/]+\/\.\.([a-z0-9_]+)$/i);
  if (dotdot) p = '/entity-guide/' + dotdot[1];
  let target;
  if (p.startsWith('/user/') || p.startsWith('/system/')) {
    target = prefix + 'assets' + p;
    if (!existsSync(join(SITE, decodeURIComponent(target.slice(prefix.length))))) log?.missingAssets?.add(p);
  } else {
    const r = ROUTES.get(p);
    if (!r) {
      if (/^\/entity-guide\/[^/]+\/preview\.png$/i.test(p)) return prefix + 'assets/site/no-preview.svg';
      log?.unknownLinks?.add(p);
      return href;
    }
    target = prefix + r.out;
  }
  if (u.hash) target += u.hash;
  return target;
}

// ---------- body translation ----------
function translateBody($, page, stats) {
  const body = $('#body-wrapper');
  const pageRoute = page.route;
  const prefix = page.prefix;
  const insideSkipped = (el) => {
    let cur = $(el);
    while (cur && cur.length) {
      const name = (cur[0].tagName || '').toLowerCase();
      if (['pre', 'code', 'script', 'style', 'noscript', 'textarea', 'svg', 'kbd'].includes(name)) return true;
      const cls = (cur.attr('class') || '').split(/\s+/);
      if (cls.some(c => SKIP_CLASSES.has(c))) return true;
      if (cur[0] === body[0]) break;
      cur = cur.parent();
    }
    return false;
  };
  body.find('script,style,noscript,textarea,svg').remove();

  // 1) block units
  body.find(BLOCK).each((i, el) => {
    const $el = $(el);
    if (insideSkipped(el)) return;
    let hasBlockChild = false;
    $el.find('*').each((j, d) => { if (BLOCK_SET.has((d.tagName || '').toLowerCase())) { hasBlockChild = true; return false; } });
    if (hasBlockChild) return;
    const text = $el.text();
    if (!/[A-Za-z]/.test(text)) return;
    const normHtml = ($el.html() || '').replace(/\s+/g, ' ').trim();
    if (!normHtml) return;
    const key = sha1(normHtml).slice(0, 10);
    const entry = tr.units.get(key);
    if (entry) {
      if (entry.zh && entry.zh !== normHtml) { $el.html(entry.zh); stats.unitsApplied++; }
    } else {
      const invUnit = inventoryByKey.get(key);
      if (!invUnit || invUnit.translatable) stats.unmatchedUnits.push({ page: page.key, html: normHtml.slice(0, 120) });
    }
  });

  // 2) loose UI strings (text nodes not covered by block units)
  const replaceTextNodes = (node) => {
    if (node.type === 'text') {
      const data = node.data;
      const trimmed = data.replace(/\s+/g, ' ').trim();
      if (!trimmed) return;
      let zh = tr.ui.get(trimmed);
      if (zh === undefined && trimmed === 'Modified') zh = '最后修改';
      if (zh !== undefined) {
        const lead = (data.match(/^\s*/) || [''])[0];
        const trail = (data.match(/\s*$/) || [''])[0];
        node.data = lead + zh + trail;
        stats.leftoversApplied++;
      }
    } else if (node.children) {
      if (node.type === 'tag' && ['script', 'style', 'kbd', 'code', 'pre', 'noscript', 'textarea'].includes((node.tagName || '').toLowerCase())) return;
      if (node.type === 'tag') { const cls = (node.attribs?.class || '').split(/\s+/); if (cls.some(c => ['entityname', 'search-wrapper'].includes(c))) return; }
      for (const c of node.children) replaceTextNodes(c);
    }
  };
  replaceTextNodes(body[0]);

  // 3) search box injection + index page extras
  if (page.kind === 'index') {
    body.find('.columnrefs h3.entitygroup').each((i, el) => {
      const t = $(el).text().trim();
      if (t === 'Point Entities') $(el).text('点实体');
      else if (t === 'Solid Entities') $(el).text('固体实体');
    });
    body.find('.columnrefs a').each((i, el) => {
      if ($(el).text().trim() === 'worldspawn (Map Settings)') $(el).text('worldspawn（地图设置）');
    });
    const sw = body.find('.search-wrapper');
    if (sw.length) {
      const p = sw.closest('p');
      if (p.length && p.text().trim() === '') p.replaceWith(renderSearchBoxHtml());
      else sw.replaceWith(renderSearchBoxHtml());
    }
  } else {
    const container = body.find('.container').first();
    if (container.length && !container.find('[data-local-search-form]').length) container.prepend(renderSearchBoxHtml());
  }

  // 4) rewrite URLs in body
  body.find('a[href]').each((i, el) => { const h = $(el).attr('href'); const n = rewriteUrl(h, prefix, pageRoute, stats); if (n !== h) $(el).attr('href', n); });
  body.find('img[src],source[src],audio[src],video[src]').each((i, el) => {
    const h = $(el).attr('src');
    let n = rewriteUrl(h, prefix, pageRoute, stats);
    if (n === prefix + 'assets/site/no-preview.svg') {
      $(el).attr('class', ((el.attribs.class || '') + ' sc-no-preview').trim());
      $(el).attr('alt', '暂无预览图');
    }
    if (n && typeof n === 'string' && n.startsWith(prefix + 'assets/') && !/^(https?:|data:)/.test(h) && n !== prefix + 'assets/site/no-preview.svg') {
      const rel = decodeURIComponent(n.slice(prefix.length).split('#')[0].split('?')[0]);
      if (!existsSync(join(SITE, rel))) {
        if (/\/entity-guide\/[^/]+\/preview\.png$/.test(String(h)) || /^preview\.png$/.test(String(h))) {
          n = prefix + 'assets/site/no-preview.svg';
          $(el).attr('class', ((el.attribs.class || '') + ' sc-no-preview').trim());
          $(el).attr('alt', '暂无预览图');
        } else {
          stats.missingAssets.add(rel);
        }
      }
    }
    if (n !== h) $(el).attr('src', n);
  });
  body.find('img[srcset]').each((i, el) => { $(el).removeAttr('srcset'); });
  body.find('[poster]').each((i, el) => { const h = $(el).attr('poster'); const n = rewriteUrl(h, prefix, pageRoute, stats); if (n !== h) $(el).attr('poster', n); });
}

// ---------- fallback mapdb badge ----------
function ensureBadge() {
  const dir = join(RAW_ASSETS, 'site');
  mkdirSync(dir, { recursive: true });
  if (!existsSync(join(dir, 'scmapdb.gif')) && !existsSync(join(dir, 'scmapdb.svg'))) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="31" viewBox="0 0 88 31"><rect width="88" height="31" rx="3" fill="#1b2a3a" stroke="#5e87ad"/><text x="44" y="13" font-family="Arial,Helvetica,sans-serif" font-size="8" font-weight="bold" fill="#e6eef7" text-anchor="middle">SCMapDB</text><text x="44" y="23" font-family="Arial,Helvetica,sans-serif" font-size="6.5" fill="#9fc5e8" text-anchor="middle">Sven Co-op Map Database</text></svg>`;
    writeFileSync(join(dir, 'scmapdb.svg'), svg);
  }
}

// ---------- build ----------
ensureBadge();
rmSync(SITE, { recursive: true, force: true });
mkdirSync(SITE, { recursive: true });
cpSync(RAW_ASSETS, join(SITE, 'assets'), { recursive: true });
cpSync(join(THEME, 'assets'), join(SITE, 'assets', 'site'), { recursive: true });

const stats = { unitsApplied: 0, overridesApplied: 0, leftoversApplied: 0, unmatchedUnits: [], missingAssets: new Set(), unknownLinks: new Set(), untranslated: [] };
const searchItems = [];
const builtPages = [];
function pageKeyFromRoute(route) {
  if (route === '/') return 'home';
  if (route === '/about') return 'about';
  if (route === '/entity-guide') return 'entity-guide';
  return route.replace(/^\//, '');
}

for (const page of pageFiles) {
  page.prefix = '../'.repeat(page.depth);
  page.pageKey = pageKeyFromRoute(page.route);
  const overrideHtml = pageOverrides.get(page.pageKey);
  let bodyHtml;
  if (overrideHtml !== undefined) {
    // WYSIWYG page override (content/translations/page-overrides/**.json):
    // the HTML is already translated and uses page-relative URLs, so we only
    // strip any stale search box and inject the fresh one.
    const $ov = cheerio.load('<div id="__sc_override_root__">' + overrideHtml + '</div>');
    $ov('.local-search-box').each((i, el) => {
      const $el = $ov(el); const $p = $el.closest('p');
      if ($p.length && $p.children().length === 1 && !$p.text().trim()) $p.remove(); else $el.remove();
    });
    const $root = $ov('#__sc_override_root__');
    const $container = $root.find('.container').first();
    if ($container.length) $container.prepend(renderSearchBoxHtml());
    else $root.prepend(renderSearchBoxHtml());
    bodyHtml = $root.html() || '';
    stats.overridesApplied++;
  } else {
    const rawHtml = readFileSync(page.file, 'utf8');
    const $ = cheerio.load(rawHtml);
    $('script').remove();
    translateBody($, page, stats);
    bodyHtml = $('#body-wrapper').html() || '';
    bodyHtml = bodyHtml.replace(/(["'(])\/(user|system)\//g, (m, q, p) => q + page.prefix + 'assets/' + p + '/');
  }

  // final untranslated-English scan (identifiers/proper nouns stay English on purpose)
  const $c = cheerio.load(bodyHtml);
  const scan = (node, skipped) => {
    if (node.type === 'text') {
      if (skipped) return;
      const t = node.data.replace(/\s+/g, ' ').trim();
      if (t && /[A-Za-z]{3,}/.test(t) && !/[\u4e00-\u9fff]/.test(t)) {
        if (/^[A-Za-z0-9_./#:&;'"()\-+]+$/.test(t) && !/\s/.test(t)) return;
        stats.untranslated.push({ page: page.key, text: t.slice(0, 200) });
      }
      return;
    }
    if (node.type !== 'tag' && node.type !== 'root') return;
    let sk = skipped;
    if (node.type === 'tag') {
      const tag = (node.tagName || '').toLowerCase();
      if (['script', 'style', 'kbd', 'code', 'pre', 'noscript', 'textarea', 'svg'].includes(tag)) sk = true;
      const cls = (node.attribs?.class || '').split(/\s+/);
      if (cls.some(c => (c === 'entityname' || c === 'entitylastmodified' || c === 'search-wrapper'))) sk = true;
    }
    for (const c of (node.children || [])) scan(c, sk);
  };
  scan($c.root()[0], false);

  // meta data (templates live in theme/site.config.json)
  const guideTitle = GUIDE_ZH[page.slug] || page.slug;
  let title, desc;
  if (page.kind === 'home') { title = config.titles.home; desc = config.descriptions.home; }
  else if (page.kind === 'about') { title = config.titles.about; desc = config.descriptions.about; }
  else if (page.kind === 'index') { title = config.titles.index; desc = config.descriptions.index; }
  else if (page.kind === 'guide') { title = fill(config.titles.guide, { guide: guideTitle }); desc = fill(config.descriptions.guide, { guide: guideTitle }); }
  else { title = fill(config.titles.entity, { slug: page.slug }); desc = fill(config.descriptions.entity, { slug: page.slug }); }

  const $t = cheerio.load(bodyHtml);
  const previewText = $t('.previewimg .entityentry').first().text().replace(/\s+/g, ' ').trim();
  if (page.kind === 'entity' && previewText) desc = previewText.slice(0, 160);
  else if (page.kind === 'guide') {
    const firstP = $t('#body-wrapper p, .container p').first().text().replace(/\s+/g, ' ').trim();
    if (firstP) desc = (guideTitle + '：' + firstP).slice(0, 160);
  } else if (page.kind === 'home' || page.kind === 'about' || page.kind === 'index') {
    const firstP = $t('.container p').first().text().replace(/\s+/g, ' ').trim();
    if (firstP) desc = firstP.slice(0, 160);
  }

  const html = renderShell({ title, desc, prefix: page.prefix, activeKind: page.kind, activeSlug: page.slug, route: page.route }, bodyHtml);
  const outFile = join(SITE, page.out);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, html);
  page.hasOverride = overrideHtml !== undefined;
  builtPages.push({ ...page, title, desc });

  // search index
  const kTemplate = page.kind === 'entity' ? config.searchKeywords.entity : page.kind === 'guide' ? config.searchKeywords.guide : config.searchKeywords.other;
  const k = fill(kTemplate, { slug: page.slug });
  const searchTitle = page.kind === 'entity' ? `${page.slug} 实体`
    : page.kind === 'guide' ? guideTitle
    : page.kind === 'index' ? (config.nav.guide || '实体指南')
    : page.kind === 'home' ? (config.nav.home || '首页') : (config.nav.about || '关于');
  searchItems.push({ t: searchTitle, e: page.slug === 'home' ? '' : page.slug, d: desc, k, u: page.out });
}

// search index data
writeFileSync(join(SITE, 'assets', 'site', 'search-index.js'), 'window.__SC_SEARCH__ = ' + JSON.stringify(searchItems) + ';\n');

// studio (static bilingual translation workbench) + its generated data bundle
cpSync(join(ROOT, 'studio'), join(SITE, 'studio'), { recursive: true });
generateStudioData({ root: ROOT, outDir: join(SITE, 'studio', 'data'), pages: builtPages, config, overrides: pageOverrides });

// ---------- report ----------
const report = {
  pages: builtPages.length,
  unitsApplied: stats.unitsApplied,
  overridesApplied: stats.overridesApplied,
  leftoversApplied: stats.leftoversApplied,
  unmatchedUnits: stats.unmatchedUnits.length,
  missingAssets: [...stats.missingAssets].sort(),
  unknownLinks: [...stats.unknownLinks].sort(),
  untranslatedNodes: stats.untranslated.length,
};
writeFileSync(join(ROOT, 'raw', 'build-report.json'), JSON.stringify({ ...report, untranslated: stats.untranslated, unmatchedUnits: stats.unmatchedUnits }, null, 1));
console.log(JSON.stringify(report, null, 1));
console.log('Untranslated text nodes (sample):');
for (const u of stats.untranslated.slice(0, 40)) console.log(' ', u.page, '|', u.text.slice(0, 110));
