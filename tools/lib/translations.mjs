// Load / locate / save helpers for the canonical translation files (content/translations).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';

export const TR_REL_DIR = join('content', 'translations');

export function pageFileFor(pageKey) {
  if (pageKey === 'home') return 'pages/home.json';
  if (pageKey === 'about') return 'pages/about.json';
  if (pageKey === 'entity-guide') return 'pages/entity-guide/_index.json';
  if (pageKey.startsWith('entity-guide/')) return 'pages/' + pageKey + '.json';
  return 'pages/' + pageKey.replace(/[^a-z0-9/_-]/gi, '_') + '.json';
}

/** Relative path (under content/translations/) of the page-level WYSIWYG override file. */
export function overrideFileFor(pageKey) {
  if (pageKey === 'home') return 'page-overrides/home.json';
  if (pageKey === 'about') return 'page-overrides/about.json';
  if (pageKey === 'entity-guide') return 'page-overrides/entity-guide/_index.json';
  if (pageKey.startsWith('entity-guide/')) return 'page-overrides/' + pageKey + '.json';
  return 'page-overrides/' + pageKey.replace(/[^a-z0-9/_-]/gi, '_') + '.json';
}

export function pageKeyFromOverrideFile(rel) {
  let s = rel.replace(/^page-overrides\//, '').replace(/\.json$/, '');
  if (s === 'entity-guide/_index') return 'entity-guide';
  return s;
}

/**
 * Load active page-level overrides (content/translations/page-overrides/**.json).
 * A file with `"html": null` (or empty) means "reverted to automatic translations".
 * @returns {Map<string,string>} pageKey → body inner HTML
 */
export function loadPageOverrides(root = process.cwd()) {
  const dir = join(root, TR_REL_DIR, 'page-overrides');
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const file of walkJson(dir)) {
    const rel = relative(join(root, TR_REL_DIR), file).split('\\').join('/');
    let obj;
    try { obj = JSON.parse(readFileSync(file, 'utf8')); } catch { continue; }
    const key = obj.page || pageKeyFromOverrideFile(rel);
    if (typeof obj.html === 'string' && obj.html.trim()) out.set(key, obj.html);
  }
  return out;
}

function walkJson(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkJson(p, out);
    else if (p.endsWith('.json')) out.push(p);
  }
  return out;
}

/**
 * @returns {{ units: Map<string,{key:string,src:string,zh:string,file:string}>, ui: Map<string,string>, uiEntries: {src:string,zh:string}[], files: string[] }}
 */
export function loadTranslations(root = process.cwd()) {
  const dir = join(root, TR_REL_DIR);
  const units = new Map();
  const ui = new Map();
  let uiEntries = [];
  const files = [];
  if (!existsSync(dir)) return { units, ui, uiEntries, files };
  for (const file of walkJson(dir)) {
    const rel = relative(dir, file).split('\\').join('/');
    if (rel.startsWith('_')) continue; // generated files such as _inventory.json
    const obj = JSON.parse(readFileSync(file, 'utf8'));
    if (rel === 'ui-strings.json') {
      uiEntries = Array.isArray(obj.strings) ? obj.strings : [];
      for (const s of uiEntries) ui.set(s.src, s.zh);
      files.push(rel);
      continue;
    }
    if (!Array.isArray(obj.units)) continue;
    for (const u of obj.units) units.set(u.key, { key: u.key, src: u.src, zh: u.zh, file: rel });
    files.push(rel);
  }
  return { units, ui, uiEntries, files };
}

export function saveTranslations(root, tr) {
  const dir = join(root, TR_REL_DIR);
  const files = new Set();
  for (const u of tr.units.values()) files.add(u.file);
  for (const rel of files) {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    const list = [...tr.units.values()].filter(u => u.file === rel).map(u => ({ key: u.key, src: u.src, zh: u.zh }));
    let obj;
    if (rel === 'shared.json') obj = { scope: 'shared', units: list };
    else obj = { page: JSON.parse(readFileSync(p, 'utf8')).page, units: list };
    writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  }
  if (tr.uiEntries && tr.uiEntries.length) {
    writeFileSync(join(dir, 'ui-strings.json'), JSON.stringify({ scope: 'ui-strings', strings: tr.uiEntries }, null, 2) + '\n', 'utf8');
  }
}
