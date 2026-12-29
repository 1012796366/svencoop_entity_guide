// Generate the static data bundle consumed by the browser translation studio.
// Output: site/studio/data/{index.json,units.json,ui.json,rules.json}
// Called by build.mjs, or standalone: node tools/make-studio-data.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadTranslations, pageFileFor, loadPageOverrides } from './lib/translations.mjs';

function pageKeyFromRoute(route) {
  if (route === '/') return 'home';
  if (route === '/about') return 'about';
  if (route === '/entity-guide') return 'entity-guide';
  return route.replace(/^\//, '');
}
function outForPageKey(key) {
  if (key === 'home') return 'index.html';
  if (key === 'about') return 'about/index.html';
  if (key === 'entity-guide') return 'entity-guide/index.html';
  if (key.startsWith('entity-guide/')) return key + '/index.html';
  return key + '.html';
}

/**
 * @param {{root?:string, outDir:string, pages?:any[], config:any}} opts
 */
export function generateStudioData({ root = process.cwd(), outDir, pages, config, overrides }) {
  const inv = JSON.parse(readFileSync(join(root, 'raw', 'units.json'), 'utf8'));
  const pageUnitsRaw = JSON.parse(readFileSync(join(root, 'raw', 'page-units.json'), 'utf8'));
  const tr = loadTranslations(root);
  const guideList = config.guides || [];
  const guideTitle = Object.fromEntries(guideList.map(g => [g.slug, g.title]));

  // Page metadata: either passed by build.mjs or derived from page-units keys.
  let pageMeta;
  if (Array.isArray(pages) && pages.length) {
    pageMeta = pages.map(p => {
      const key = p.pageKey || pageKeyFromRoute(p.route);
      const label = p.kind === 'home' ? (config.nav?.home || '首页')
        : p.kind === 'about' ? (config.nav?.about || '关于')
        : p.kind === 'index' ? (config.nav?.guide || '实体指南')
        : p.kind === 'guide' ? (guideTitle[p.slug] || p.slug)
        : p.slug;
      const group = p.kind === 'entity' ? 'entity' : p.kind === 'guide' ? 'guide' : 'site';
      return { key, label, group, out: p.out || outForPageKey(key), route: p.route || '/' };
    });
  } else {
    const keys = Object.keys(pageUnitsRaw);
    pageMeta = keys.map(key => {
      let group = 'site', label = key;
      const slug = key.replace(/^entity-guide\//, '');
      if (key === 'home') label = config.nav?.home || '首页';
      else if (key === 'about') label = config.nav?.about || '关于';
      else if (key === 'entity-guide') { label = config.nav?.guide || '实体指南'; group = 'site'; }
      else if (guideTitle[slug] !== undefined) { label = guideTitle[slug]; group = 'guide'; }
      else if (key.startsWith('entity-guide/')) label = slug;
      return { key, label, group, out: outForPageKey(key), route: key === 'home' ? '/' : '/' + key };
    });
  }
  const siteOrder = { home: 0, about: 1, 'entity-guide': 2 };
  const guideOrder = new Map(guideList.map((g, i) => [g.slug, i]));
  pageMeta.sort((a, b) => {
    const ga = a.group === 'entity' ? 2 : a.group === 'guide' ? 1 : 0;
    const gb = b.group === 'entity' ? 2 : b.group === 'guide' ? 1 : 0;
    if (ga !== gb) return ga - gb;
    if (ga === 0) return (siteOrder[a.key] ?? 9) - (siteOrder[b.key] ?? 9);
    if (ga === 1) return (guideOrder.get(a.key.replace(/^entity-guide\//, '')) ?? 99) - (guideOrder.get(b.key.replace(/^entity-guide\//, '')) ?? 99);
    return a.key.localeCompare(b.key);
  });

  const invByKey = new Map(inv.map(u => [u.key, u]));
  const translatable = inv.filter(u => u.translatable);
  const units = translatable.map(u => {
    const entry = tr.units.get(u.key);
    const file = u.pages.length > 1 ? 'shared.json' : pageFileFor(u.pages[0]);
    return { key: u.key, src: u.src, zh: entry?.zh ?? '', pages: u.pages, file };
  });
  // Order per page (document order) using page-units.json, restricted to translatable units
  const pageUnits = {};
  for (const [pageKey, keys] of Object.entries(pageUnitsRaw)) {
    pageUnits[pageKey] = keys.filter(k => invByKey.get(k)?.translatable);
  }
  const missing = units.filter(u => !u.zh).length;
  const pagesOut = pageMeta.map(p => ({
    ...p,
    unitCount: (pageUnits[p.key] || []).length,
    missingCount: (pageUnits[p.key] || []).filter(k => { const e = tr.units.get(k); return !e || !e.zh; }).length,
    hasOverride: !!(overrides && overrides.has(p.key)),
  }));

  const index = {
    app: {
      title: 'Sven Co-op 实体指南 · 双语翻译工作台',
      subtitle: '对照原文校对译文 · 无需后端，直接读写 content/translations/',
    },
    stats: {
      pages: pagesOut.length,
      units: units.length,
      translated: units.length - missing,
      missing,
      uiStrings: tr.uiEntries.length,
      sharedUnits: units.filter(u => u.file === 'shared.json').length,
    },
    pages: pagesOut,
    pageUnits,
    groups: { site: '站点页面', guide: '专题指南', entity: '实体页' },
  };

  const ui = tr.uiEntries.map(s => ({ src: s.src, zh: s.zh }));
  const glossary = JSON.parse(readFileSync(join(root, 'glossary', 'glossary.json'), 'utf8'));
  const labels = JSON.parse(readFileSync(join(root, 'glossary', 'labels.zh.json'), 'utf8'));
  const ids = JSON.parse(readFileSync(join(root, 'raw', 'ids.json'), 'utf8'));
  const rules = {
    ids,
    glossary: { entries: glossary.entries.map(e => ({ en: e.en, aliases: e.aliases || [], zh: e.zh, allowed: e.allowed || [], forbidden: e.forbidden || [], enforce: !!e.enforce, note: e.note || '', category: e.category || '' })) },
    labels,
    conventions: glossary.meta?.conventions || [],
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.json'), JSON.stringify(index), 'utf8');
  writeFileSync(join(outDir, 'units.json'), JSON.stringify(units), 'utf8');
  writeFileSync(join(outDir, 'ui.json'), JSON.stringify(ui), 'utf8');
  writeFileSync(join(outDir, 'rules.json'), JSON.stringify(rules), 'utf8');
  return { index, units, ui, rules };
}

// ---- CLI ----
if (process.argv[1] && decodeURIComponent(process.argv[1]).replace(/\\/g, '/').endsWith('/make-studio-data.mjs')) {
  const ROOT = process.cwd();
  const config = JSON.parse(readFileSync(join(ROOT, 'theme', 'site.config.json'), 'utf8'));
  const outDir = join(ROOT, 'site', 'studio', 'data');
  const r = generateStudioData({ root: ROOT, outDir, config, overrides: loadPageOverrides(ROOT) });
  console.log(`studio data: pages=${r.index.pages.length} units=${r.units.length} missing=${r.index.stats.missing} ui=${r.ui.length}`);
}
