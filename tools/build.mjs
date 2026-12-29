// Build the localized static site into ./site
// usage: node tools/build.mjs [--partial]
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, statSync, cpSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';

const ROOT = process.cwd();
const RAW_PAGES = join(ROOT, 'raw', 'pages');
const RAW_ASSETS = join(ROOT, 'raw', 'assets');
const SITE = join(ROOT, 'site');
const ORIGIN = 'https://www.svenmanor.com';
const PARTIAL = process.argv.includes('--partial');
const strictValidation = !PARTIAL;

const NAV_GUIDES = [
  ['triggering_system', '触发系统'],
  ['trigger_filtering', '触发过滤'],
  ['entity_rendering', '实体渲染'],
  ['entity_keyvalues', '实体键值'],
  ['common_keyvalues', '通用键值'],
  ['custom_keyvalues', '自定义键值'],
  ['entity_cvars', '实体 CVAR'],
  ['triggering_reference', 'I/O 触发参考'],
  ['zhlt_keyvalues', 'ZHLT 键值'],
  ['material_sounds', '材质音效'],
  ['entity_sounds', '实体音效'],
];
const GUIDE_ZH = Object.fromEntries(NAV_GUIDES);
GUIDE_ZH['home'] = '首页';
GUIDE_ZH['about'] = '关于';
GUIDE_ZH['entity-guide'] = '实体指南';

const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,td,th,dt,dd,blockquote,figcaption,caption,summary';
const BLOCK_SET = new Set(BLOCK.split(','));
const SKIP_CLASSES = new Set(['entityname', 'entitylastmodified', 'search-wrapper']);

// ---------- helpers ----------
const sha1 = (s) => createHash('sha1').update(s).digest('hex');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function walkFiles(dir, out = [], ext = '.html') {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkFiles(p, out, ext);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}
function escHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function stripTags(s) { return String(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim(); }
function restoreTokens(s, tokens) { return s.replace(/⟦(\d+)⟧/g, (m, n) => tokens[Number(n) - 1] !== undefined ? tokens[Number(n) - 1] : m); }
function tagMultiset(html) { const m = new Map(); for (const t of (html.match(/<[^>]+>/g) || [])) { const k = t.replace(/\s+/g, ' ').replace(/\s*\/>/g, '>').trim(); m.set(k, (m.get(k) || 0) + 1); } return m; }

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
const ROUTES = new Map();
for (const f of walkFiles(RAW_PAGES)) { const r = routeOf(f); ROUTES.set(r.route, r); }
const pageFiles = walkFiles(RAW_PAGES).map(f => ({ file: f, ...routeOf(f) }));

// ---------- directory catalog (point / solid / guide groups & prev/next) ----------
function buildCatalog() {
  const indexFile = join(RAW_PAGES, 'entity-guide.html');
  const $idx = cheerio.load(readFileSync(indexFile, 'utf8'));
  const groups = {
    point: { id: 'point', name: '点实体', anchor: '#point-entities', items: [] },
    solid: { id: 'solid', name: '固体实体', anchor: '#solid-entities', items: [] },
    guide: { id: 'guide', name: '专题指南', anchor: '#guide-topics', items: NAV_GUIDES.map(([slug, label]) => ({ slug, label })) },
    other: { id: 'other', name: '实体词条', anchor: '', items: [] },
  };
  const seen = new Set();

  $idx('.columnrefs').each((i, pre) => {
    const heading = $idx(pre).find('h3.entitygroup').first().text().trim();
    const key = heading === 'Point Entities' ? 'point' : (heading === 'Solid Entities' ? 'solid' : null);
    if (!key) return;
    $idx(pre).find('a[href]').each((j, a) => {
      const href = ($idx(a).attr('href') || '').trim();
      const m = href.match(/^\/entity-guide\/([^/?#]+)/);
      if (!m) return;
      const slug = m[1];
      if (!ROUTES.has('/entity-guide/' + slug) || seen.has(slug)) return;
      seen.add(slug);
      let label = $idx(a).text().trim() || slug;
      if (label === 'worldspawn (Map Settings)') label = 'worldspawn（地图设置）';
      groups[key].items.push({ slug, label });
    });
  });

  // Any entity page not listed on entity-guide.html falls back to "other"
  for (const p of pageFiles) {
    if (p.kind === 'entity' && !seen.has(p.slug)) {
      seen.add(p.slug);
      groups.other.items.push({ slug: p.slug, label: p.slug });
    }
  }
  groups.other.items.sort((a, b) => a.slug.localeCompare(b.slug));

  const bySlug = new Map();
  for (const g of Object.values(groups)) {
    for (let i = 0; i < g.items.length; i++) {
      const item = g.items[i];
      bySlug.set(item.slug, {
        ...item,
        group: g,
        index: i,
        prev: i > 0 ? g.items[i - 1] : null,
        next: i + 1 < g.items.length ? g.items[i + 1] : null,
      });
    }
  }

  // Group entities by underscore prefix (e.g. ambient_*, func_*, trigger_*)
  const allEntities = [...groups.point.items, ...groups.solid.items, ...groups.other.items];
  const byPrefix = new Map();
  for (const item of allEntities) {
    const idx = item.slug.indexOf('_');
    if (idx <= 0) continue;
    const pref = item.slug.slice(0, idx);
    if (!byPrefix.has(pref)) byPrefix.set(pref, []);
    byPrefix.get(pref).push(item);
  }
  for (const arr of byPrefix.values()) arr.sort((a, b) => a.slug.localeCompare(b.slug));

  return { groups, bySlug, byPrefix };
}

const CATALOG = buildCatalog();

function extractMentionedEntries(bodyHtml, selfSlug) {
  const $b = cheerio.load(bodyHtml);
  const found = [];
  const seen = new Set([selfSlug]);
  $b('a[href]').each((i, el) => {
    const href = ($b(el).attr('href') || '').trim();
    const m = href.match(/entity-guide\/([^/?#]+)\/index\.html/);
    if (!m) return;
    const slug = m[1];
    if (seen.has(slug)) return;
    const entry = CATALOG.bySlug.get(slug);
    if (!entry) return;
    seen.add(slug);
    found.push({ slug, label: entry.label, isGuide: entry.group.id === 'guide' });
  });
  return found;
}

function renderEntityNav(page, bodyHtml) {
  const entry = CATALOG.bySlug.get(page.slug);
  if (!entry) return { hasSidebar: false, html: bodyHtml };

  const prefix = page.prefix;
  const dirHref = `${prefix}entity-guide/index.html`;
  const groupHref = `${dirHref}${entry.group.anchor}`;
  const entryHref = (slug) => `${prefix}entity-guide/${slug}/index.html`;

  // Unwrap duplicate inner <section class="container grid-lg"> from raw page so the right column keeps full width
  const $b = cheerio.load(bodyHtml);
  const innerContainer = $b('section.container.grid-lg').first();
  const mainInnerHtml = innerContainer.length ? (innerContainer.html() || '') : bodyHtml;

  // 1) Breadcrumb + quick return bar
  const breadcrumbHtml = `<nav class="sc-breadcrumb" aria-label="页面路径">
  <a class="sc-bc-back" href="${dirHref}"><span aria-hidden="true">←</span> 返回目录</a>
  <span class="sc-bc-trail">
    <a href="${dirHref}">实体指南</a>
    <span class="sc-bc-sep" aria-hidden="true">/</span>
    <a href="${groupHref}">${escHtml(entry.group.name)}</a>
    <span class="sc-bc-sep" aria-hidden="true">/</span>
    <span class="sc-bc-current">${escHtml(entry.label)}</span>
  </span>
</nav>`;

  // 2) Sidebar prev/next card
  const prevSide = entry.prev
    ? `<a class="sc-pager-link" href="${entryHref(entry.prev.slug)}" title="${escHtml(entry.prev.label)}"><span class="sc-pager-dir">← 上一条</span><span class="sc-pager-name">${escHtml(entry.prev.label)}</span></a>`
    : `<span class="sc-pager-link is-disabled"><span class="sc-pager-dir">← 上一条</span><span class="sc-pager-name">已是第一条</span></span>`;
  const nextSide = entry.next
    ? `<a class="sc-pager-link" href="${entryHref(entry.next.slug)}" title="${escHtml(entry.next.label)}"><span class="sc-pager-dir">下一条 →</span><span class="sc-pager-name">${escHtml(entry.next.label)}</span></a>`
    : `<span class="sc-pager-link is-disabled"><span class="sc-pager-dir">下一条 →</span><span class="sc-pager-name">已是最后一条</span></span>`;

  // 3) Related entries mentioned in body text
  const mentioned = extractMentionedEntries(mainInnerHtml, page.slug).slice(0, 16);
  const mentionedCard = mentioned.length
    ? `<div class="sc-side-card">
    <div class="sc-side-head"><span>关联词条</span><span class="sc-side-badge">${mentioned.length}</span></div>
    <ul class="sc-side-list">
      ${mentioned.map(it => `<li><a href="${entryHref(it.slug)}">${escHtml(it.label)}${it.isGuide ? '<span class="sc-side-tag">专题</span>' : ''}</a></li>`).join('\n      ')}
    </ul>
  </div>`
    : '';

  // 4) Same-series / Guide list / Nearby entries card
  let groupCardTitle = '';
  let groupList = [];
  if (page.kind === 'guide') {
    groupCardTitle = '专题指南';
    groupList = CATALOG.groups.guide.items;
  } else {
    const uIdx = page.slug.indexOf('_');
    const pref = uIdx > 0 ? page.slug.slice(0, uIdx) : '';
    const samePrefix = pref ? (CATALOG.byPrefix.get(pref) || []) : [];
    if (samePrefix.length >= 2) {
      groupCardTitle = `同系列 · ${pref}_*`;
      groupList = samePrefix;
    } else {
      groupCardTitle = `${entry.group.name} · 邻近词条`;
      const items = entry.group.items;
      const start = Math.max(0, entry.index - 5);
      const end = Math.min(items.length, entry.index + 6);
      groupList = items.slice(start, end);
    }
  }
  const scrollCls = groupList.length > 10 ? ' sc-side-scroll' : '';
  const groupCard = groupList.length
    ? `<div class="sc-side-card">
    <div class="sc-side-head"><span>${escHtml(groupCardTitle)}</span><span class="sc-side-badge">${groupList.length}</span></div>
    <ul class="sc-side-list${scrollCls}">
      ${groupList.map(it => {
        const cur = it.slug === page.slug;
        return `<li><a href="${entryHref(it.slug)}"${cur ? ' class="is-current" aria-current="page"' : ''}>${escHtml(it.label)}</a></li>`;
      }).join('\n      ')}
    </ul>
  </div>`
    : '';

  // 5) Bottom prev/next bar
  const bottomPrev = entry.prev
    ? `<a class="sc-bp-card sc-bp-prev" href="${entryHref(entry.prev.slug)}"><span class="sc-bp-label">← 上一个词条</span><span class="sc-bp-title">${escHtml(entry.prev.label)}</span></a>`
    : `<span class="sc-bp-card sc-bp-prev is-disabled"><span class="sc-bp-label">← 上一个词条</span><span class="sc-bp-title">已是第一条</span></span>`;
  const bottomNext = entry.next
    ? `<a class="sc-bp-card sc-bp-next" href="${entryHref(entry.next.slug)}"><span class="sc-bp-label">下一个词条 →</span><span class="sc-bp-title">${escHtml(entry.next.label)}</span></a>`
    : `<span class="sc-bp-card sc-bp-next is-disabled"><span class="sc-bp-label">下一个词条 →</span><span class="sc-bp-title">已是最后一条</span></span>`;
  const bottomPagerHtml = `<nav class="sc-bottom-pager" aria-label="上下词条翻页">
  ${bottomPrev}
  <a class="sc-bp-index" href="${dirHref}" title="返回实体目录">返回目录</a>
  ${bottomNext}
</nav>`;

  const sidebarHtml = `<aside class="sc-sidebar" aria-label="词条导航">
  <a class="sc-back-btn" href="${dirHref}"><span aria-hidden="true">←</span> 返回实体目录</a>
  <div class="sc-side-card sc-side-pager">
    <div class="sc-side-head"><span>上下词条</span><span class="sc-side-badge">${escHtml(entry.group.name)}</span></div>
    <div class="sc-pager-links">
      ${prevSide}
      ${nextSide}
    </div>
  </div>
  ${mentionedCard}
  ${groupCard}
</aside>`;

  const layoutHtml = `<div class="sc-doc-layout">
${sidebarHtml}
<div class="sc-doc-main">
${breadcrumbHtml}
${mainInnerHtml}
${bottomPagerHtml}
</div>
</div>`;

  return { hasSidebar: true, html: layoutHtml };
}

// ---------- translation registry ----------
const registry = JSON.parse(readFileSync(join(ROOT, 'i18n', 'work', 'units.json'), 'utf8'));
const zhMap = new Map(); // unit id -> protected zh
const batchFiles = existsSync(join(ROOT, 'i18n', 'zh')) ? readdirSync(join(ROOT, 'i18n', 'zh')).filter(f => /^batch-\d+\.tsv$/.test(f)) : [];
for (const bf of batchFiles) {
  const raw = readFileSync(join(ROOT, 'i18n', 'zh', bf), 'utf8').replace(/^\uFEFF/, '');
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf('\t'); if (i < 0) continue;
    zhMap.set(line.slice(0, i).trim(), line.slice(i + 1));
  }
}
const byHash = new Map();
let missing = 0; const missingIds = [];
for (const u of registry) {
  let zhHtml = null;
  if (u.auto) zhHtml = u.zh;
  else if (u.skip) zhHtml = null;
  else {
    const z = zhMap.get(u.id);
    if (z === undefined) { missing++; if (missingIds.length < 20) missingIds.push(u.id); }
    else {
      const restored = restoreTokens(z, u.tokens || []);
      // safety: only use if tags match source
      const a = tagMultiset(u.html), b = tagMultiset(restored);
      let same = a.size === b.size; if (same) for (const [k, v] of a) if (b.get(k) !== v) { same = false; break; }
      if (same) zhHtml = restored; else { missing++; if (missingIds.length < 20) missingIds.push(u.id + '(tags)'); }
    }
  }
  byHash.set(u.hash, zhHtml);
}
console.log(`Translations: registry=${registry.length} batches=${batchFiles.length} missing=${missing}`);
if (missing && !PARTIAL) { console.error('Missing translations for ids:', missingIds); console.error('Re-run with --partial to preview with English fallback, or finish batches first.'); process.exit(1); }
if (missing) console.warn('PARTIAL build: missing translations fall back to English:', missingIds);
console.log('missing ids sample:', missingIds.join(','));

// leftovers dictionary
const leftovers = JSON.parse(readFileSync(join(ROOT, 'glossary', 'leftovers.zh.json'), 'utf8'));
const labels = JSON.parse(readFileSync(join(ROOT, 'glossary', 'labels.zh.json'), 'utf8'));

// ---------- shell template ----------
function navLists(activeKind, activeSlug, prefix) {
  const isHome = activeKind === 'home', isAbout = activeKind === 'about', inGuide = ['index', 'guide', 'entity'].includes(activeKind);
  const guides = NAV_GUIDES.map(([slug, zh]) => `<li><a href="${prefix}entity-guide/${slug}/index.html" class="${activeSlug === slug ? 'active' : ''}">${zh}</a></li>`).join('\n');
  return `
<ul>
  <li><a href="${prefix}index.html" class="${isHome ? 'active' : ''}">首页</a></li>
  <li><a href="${prefix}entity-guide/index.html" class="${inGuide ? 'active' : ''}">实体指南</a>
    <ul>
${guides}
    </ul>
  </li>
  <li><a href="${prefix}about/index.html" class="${isAbout ? 'active' : ''}">关于</a></li>
</ul>`;
}

function searchBoxHtml() {
  return `<div class="search-wrapper local-search-box">
  <form class="search" data-local-search-form role="search">
    <input name="searchfield" class="search-input" aria-label="搜索实体指南" type="text" placeholder="搜索实体 / 键值 / 内容…" autocomplete="off" spellcheck="false">
  </form>
  <div class="local-search-results" hidden></div>
</div>`;
}

function shell(meta, bodyHtml) {
  const { title, desc, prefix, activeKind, activeSlug, canonical, hasSidebar } = meta;
  const logo = `${prefix}assets/user/themes/darkquark/images/logo/customLogoprojektrebirth.png`;
  const desktopNav = navLists(activeKind, activeSlug, prefix);
  const bodyCls = hasSidebar ? ' header-fixed header-animated sticky-footer sc-has-sidebar' : ' header-fixed header-animated sticky-footer';
  const cssLinks = [
    'user/themes/darkquark/css/all.min.css', 'user/themes/darkquark/css/line-awesome.min.css',
    'user/plugins/markdown-notices/assets/notices.css', 'user/plugins/form/assets/form-styles.css',
    'user/plugins/simplesearch/css/simplesearch.css', 'user/plugins/login/css/login.css',
    'user/themes/darkquark/css-compiled/spectre.min.css', 'user/themes/darkquark/css-compiled/spectre-exp.min.css',
    'user/themes/darkquark/css-compiled/spectre-icons.min.css', 'user/themes/darkquark/css-compiled/theme.min.css',
    'user/themes/darkquark/css/custom.css',
  ].map(p => `<link href="${prefix}assets/${p}" type="text/css" rel="stylesheet">`).join('\n    ');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8" />
    <title>${escHtml(title)}</title>
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="${escHtml(desc)}">
    <link rel="icon" type="image/png" href="${prefix}assets/user/themes/darkquark/images/favicon.png" />
    <link rel="canonical" href="${canonical || ORIGIN + meta.route}">
    ${cssLinks}
    <link href="${prefix}assets/site/zh.css" type="text/css" rel="stylesheet">
</head>
<body id="top" class="${bodyCls}">
    <div id="page-wrapper">
        <section id="header" class="section">
            <section class="container grid-lg">
                <nav class="navbar">
                    <section class="navbar-section logo">
                        <a href="${prefix}index.html" class="navbar-brand mr-10">
                            <img src="${logo}" alt="Sven Coop Manor" />
                        </a>
                    </section>
                    <section class="navbar-section desktop-menu">
                        <nav class="dropmenu animated">
${desktopNav}
                        </nav>
                    </section>
                </nav>
            </section>
        </section>
        <div class="mobile-menu">
            <div class="button_container" id="toggle">
                <span class="top"></span>
                <span class="middle"></span>
                <span class="bottom"></span>
            </div>
        </div>
        <section id="start">
            <section id="body-wrapper" class="section">
                <section class="container grid-lg">
${bodyHtml}
                </section>
            </section>
        </section>
    </div>
    <section id="footer" class="section bg-gray">
        <section class="container grid-lg">
            <div class="theme-switch">
                <div class="switch"></div>
            </div>
            <p class="footer-badges">
                <a href="http://www.svencoop.com/" target="_blank" rel="noopener"><img src="${prefix}assets/site/svenbutton.gif" alt="Sven Co-op" /></a>
                <a href="http://scmapdb.com/" target="_blank" rel="noopener"><img src="${prefix}assets/site/scmapdb.svg" alt="Sven Co-Op Map Database" /></a>
                <a href="https://svencoopedia.fandom.com/" target="_blank" rel="noopener"><img alt="Sven Co-Opedia" src="${prefix}assets/user/pages/images/scpedia.png" /></a>
            </p>
            <p class="footer-note">中文离线汉化版 · 内容译自 <a href="https://www.svenmanor.com/entity-guide">Sven Co-op Manor</a>，原文版权归原作者所有 · <a href="${canonical || ORIGIN + meta.route}" target="_blank" rel="noopener">查看本页英文原文</a></p>
        </section>
    </section>
    <div class="mobile-container">
        <div class="overlay" id="overlay">
            <div class="mobile-logo">
                <a href="${prefix}index.html" class="navbar-brand mr-10">
                    <img src="${logo}" alt="Sven Coop Manor" />
                </a>
            </div>
            <nav class="overlay-menu">
${desktopNav.replace('<ul>', '<ul class="tree">')}
            </nav>
        </div>
    </div>
    <script>window.__SC_SEARCH_ROOT__ = ${JSON.stringify(prefix)};</script>
    <script src="${prefix}assets/system/assets/jquery/jquery-3.x.min.js"></script>
    <script src="${prefix}assets/user/themes/darkquark/js/jquery.treemenu.js"></script>
    <script src="${prefix}assets/user/themes/darkquark/js/site.js"></script>
    <script src="${prefix}assets/user/themes/darkquark/js/checkboxCommon.js"></script>
    <script src="${prefix}assets/site/search-index.js"></script>
    <script src="${prefix}assets/site/search-local.js"></script>
</body>
</html>
`;
}

// ---------- URL rewriter ----------
function rewriteUrl(href, prefix, pageRoute, log) {
  if (href === undefined || href === null) return href;
  let h = String(href).trim();
  if (!h || h.startsWith('#') || h.startsWith('data:') || h.startsWith('mailto:') || h.startsWith('javascript:')) return href;
  let u;
  try { u = new URL(h, ORIGIN + pageRoute); } catch { return href; }
  if (u.origin !== ORIGIN) return href;
  let p = decodeURIComponent(u.pathname);
  if (p.length > 1) p = p.replace(/\/+$/, '');
  // known broken links on the source site → nearest valid page
  if (p === '/entity-guide/light_spotlight') p = '/entity-guide/light_spot';
  if (p === '/entity-guide/entitykeyvalues') p = '/entity-guide/entity_keyvalues';
  // source-site typo: "/entity-guide/func_tracktrain/..path_track"
  const dotdot = p.match(/^\/entity-guide\/[^/]+\/\.\.([a-z0-9_]+)$/i);
  if (dotdot) p = '/entity-guide/' + dotdot[1];
  let target;
  if (p.startsWith('/user/') || p.startsWith('/system/')) {
    target = prefix + 'assets' + p;
    if (!existsSync(join(SITE, decodeURIComponent(target.slice(prefix.length))))) log?.missingAssets?.add(p);
  } else {
    const r = ROUTES.get(p);
    if (!r) {
      // The source site itself is broken for many entity preview images
      // (/entity-guide/<slug>/preview.png returns 404 there): use a local placeholder.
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
  let applied = 0;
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
    const hash = sha1(normHtml).slice(0, 10);
    if (byHash.has(hash)) {
      const zh = byHash.get(hash);
      if (zh !== null && zh !== undefined && zh !== normHtml) { $el.html(zh); applied++; stats.unitsApplied++; }
    } else {
      stats.unmatchedUnits.push({ page: page.key, html: normHtml.slice(0, 120) });
    }
  });

  // 2) leftovers (text nodes not inside block units)
  const replaceTextNodes = (node) => {
    if (node.type === 'text') {
      const data = node.data;
      const trimmed = data.replace(/\s+/g, ' ').trim();
      if (!trimmed) return;
      let zh = leftovers[trimmed];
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

  // 3) index page extras (inside <pre> lists)
  if (page.kind === 'index') {
    body.find('.rowsubpages').first().attr('id', 'guide-topics');
    body.find('.columnrefs h3.entitygroup').each((i, el) => {
      const t = $(el).text().trim();
      if (t === 'Point Entities') $(el).text('点实体').attr('id', 'point-entities');
      else if (t === 'Solid Entities') $(el).text('固体实体').attr('id', 'solid-entities');
    });
    body.find('.columnrefs a').each((i, el) => {
      if ($(el).text().trim() === 'worldspawn (Map Settings)') $(el).text('worldspawn（地图设置）');
    });
    // replace search wrapper (original AJAX search is not available offline)
    const sw = body.find('.search-wrapper');
    if (sw.length) {
      const p = sw.closest('p');
      if (p.length && p.text().trim() === '') p.replaceWith(searchBoxHtml());
      else sw.replaceWith(searchBoxHtml());
    }
  } else {
    // inject a compact search box at top of content for every other page
    const container = body.find('.container').first();
    if (container.length && !container.find('[data-local-search-form]').length) container.prepend(searchBoxHtml());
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
  // any inline style url(/user/...) or poster
  body.find('[poster]').each((i, el) => { const h = $(el).attr('poster'); const n = rewriteUrl(h, prefix, pageRoute, stats); if (n !== h) $(el).attr('poster', n); });
}

// ---------- fallback mapdb badge: create a tiny SVG if gif unavailable ----------
function ensureBadge() {
  const dir = join(RAW_ASSETS, 'site');
  mkdirSync(dir, { recursive: true });
  if (!existsSync(join(dir, 'scmapdb.gif'))) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="31" viewBox="0 0 88 31"><rect width="88" height="31" rx="3" fill="#1b2a3a" stroke="#5e87ad"/><text x="44" y="13" font-family="Arial,Helvetica,sans-serif" font-size="8" font-weight="bold" fill="#e6eef7" text-anchor="middle">SCMapDB</text><text x="44" y="23" font-family="Arial,Helvetica,sans-serif" font-size="6.5" fill="#9fc5e8" text-anchor="middle">Sven Co-op Map Database</text></svg>`;
    writeFileSync(join(dir, 'scmapdb.svg'), svg);
  } else {
    cpSync(join(dir, 'scmapdb.gif'), join(dir, 'scmapdb.gif'));
  }
}

// ---------- build pages ----------
ensureBadge();
rmSync(SITE, { recursive: true, force: true });
mkdirSync(SITE, { recursive: true });
cpSync(RAW_ASSETS, join(SITE, 'assets'), { recursive: true });
// make sure generated svg is in site assets
if (existsSync(join(RAW_ASSETS, 'site', 'scmapdb.svg'))) cpSync(join(RAW_ASSETS, 'site', 'scmapdb.svg'), join(SITE, 'assets', 'site', 'scmapdb.svg'));

const stats = { unitsApplied: 0, leftoversApplied: 0, unmatchedUnits: [], missingAssets: new Set(), unknownLinks: new Set(), untranslated: [] };
const searchItems = [];
const builtPages = [];

for (const page of pageFiles) {
  page.prefix = '../'.repeat(page.depth);
  const rawHtml = readFileSync(page.file, 'utf8');
  const $ = cheerio.load(rawHtml);
  // remove original scripts safely; we build our own shell
  $('script').remove();
  translateBody($, page, stats);
  const bodyInner = $('body') ? '' : '';
  // get inner HTML of #body-wrapper
  let bodyHtml = $('#body-wrapper').html() || '';
  // resolve any remaining absolute /user/ or /system/ refs in inline styles or data attributes (rare)
  bodyHtml = bodyHtml.replace(/(["'(])\/(user|system)\//g, (m, q, p) => q + page.prefix + 'assets/' + p + '/');

  // final untranslated English scan
  const $c = cheerio.load(bodyHtml);
  const skipCls = new Set(['entityname', 'entitylastmodified', 'search-wrapper']);
  const scan = (node, skipped) => {
    if (node.type === 'text') {
      if (skipped) return;
      const t = node.data.replace(/\s+/g, ' ').trim();
      // flag only text that is (almost) entirely English and contains at least one real word
      if (t && /[A-Za-z]{3,}/.test(t) && !/[\u4e00-\u9fff]/.test(t)) {
        if (/^[A-Za-z0-9_.\/#:&;'"()\-+]+$/.test(t) && !/\s/.test(t)) return;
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
      if (cls.some(c => skipCls.has(c))) sk = true;
    }
    for (const c of (node.children || [])) scan(c, sk);
  };
  scan($c.root()[0], false);

  // meta
  let title, desc;
  if (page.kind === 'home') { title = '首页 · Sven Co-op Manor 中文实体指南'; desc = 'Sven Co-op Manor 实体指南中文离线版：Sven Co-op（GoldSrc 引擎）地图实体文档、触发系统与键值参考。'; }
  else if (page.kind === 'about') { title = '关于 · Sven Co-op Manor 中文实体指南'; desc = '关于 Sven Co-op Manor 站点与实体指南中文离线版。'; }
  else if (page.kind === 'index') { title = '实体指南 · Sven Co-op Manor 中文'; desc = 'Sven Co-op 实体指南索引：点实体、固体实体、触发系统、实体渲染、键值与 I/O 触发参考。'; }
  else if (page.kind === 'guide') { title = `${GUIDE_ZH[page.slug]} · 实体指南 · Sven Co-op Manor 中文`; desc = `${GUIDE_ZH[page.slug]}：Sven Co-op 实体指南中文翻译。`; }
  else { title = `${page.slug} · Sven Co-op 实体指南（中文）`; desc = `${page.slug} 实体的中文参考文档。`; }
  // extract translated description for entity pages / guides
  const $t = cheerio.load(bodyHtml);
  const previewText = $t('.previewimg .entityentry').first().text().replace(/\s+/g, ' ').trim();
  if (page.kind === 'entity' && previewText) desc = previewText.slice(0, 160);
  else if (page.kind === 'guide') {
    const firstP = $t('#body-wrapper p, .container p').first().text().replace(/\s+/g, ' ').trim();
    if (firstP) desc = (GUIDE_ZH[page.slug] + '：' + firstP).slice(0, 160);
  } else if (page.kind === 'home' || page.kind === 'about' || page.kind === 'index') {
    const firstP = $t('.container p').first().text().replace(/\s+/g, ' ').trim();
    if (firstP) desc = firstP.slice(0, 160);
  }

  let finalBodyHtml = bodyHtml;
  let hasSidebar = false;
  if (page.kind === 'entity' || page.kind === 'guide') {
    const navRes = renderEntityNav(page, bodyHtml);
    finalBodyHtml = navRes.html;
    hasSidebar = navRes.hasSidebar;
  }

  const html = shell({ title, desc, prefix: page.prefix, activeKind: page.kind, activeSlug: page.slug, route: page.route, canonical: ORIGIN + page.route, hasSidebar }, finalBodyHtml);
  const outFile = join(SITE, page.out);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, html);
  builtPages.push({ ...page, title, desc, out: page.out });

  // search index item
  let k = '';
  if (page.kind === 'entity') {
    const cat = CATALOG.bySlug.get(page.slug)?.group?.name || '点实体 固体实体';
    k = `实体 ${cat} entity guide ` + page.slug;
  } else if (page.kind === 'guide') k = '指南 教程 专题 guide ' + page.slug;
  else k = '实体指南 首页 关于 ' + page.slug;
  searchItems.push({ t: page.kind === 'entity' ? `${page.slug} 实体` : (page.kind === 'guide' ? GUIDE_ZH[page.slug] : (page.kind === 'index' ? '实体指南' : (page.kind === 'home' ? '首页' : '关于'))), e: page.slug === 'home' ? '' : page.slug, d: desc, k, u: page.out });
}

// ---------- static assets written by build (css/js/search index) ----------
const assetsSrc = join(ROOT, 'assets-src');
for (const f of readdirSync(assetsSrc)) cpSync(join(assetsSrc, f), join(SITE, 'assets', 'site', f));

// search index data
const searchJs = 'window.__SC_SEARCH__ = ' + JSON.stringify(searchItems) + ';\n';
writeFileSync(join(SITE, 'assets', 'site', 'search-index.js'), searchJs);

// ---------- report ----------
const report = {
  builtAt: new Date().toISOString(),
  pages: builtPages.length,
  unitsApplied: stats.unitsApplied,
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
