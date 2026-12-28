// Crawl svenmanor.com /entity-guide section (+ home, about) into raw/pages,
// and download referenced assets into raw/assets. Concurrent + resumable.
import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const ORIGIN = 'https://www.svenmanor.com';
const ROOT = process.cwd();
const PAGES_DIR = join(ROOT, 'raw', 'pages');
const ASSETS_DIR = join(ROOT, 'raw', 'assets');
const manifestPath = join(ROOT, 'raw', 'manifest.json');
const CONCURRENCY = Number(process.env.CONCURRENCY || 8);

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const SEEDS = ['/', '/about', '/entity-guide'];
const ALLOW_EXACT = new Set(['/']);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function exists(p) { try { await access(p); return true; } catch { return false; } }

async function fetchBuf(url, tries = 5) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 40000);
      const res = await fetch(url, {
        signal: ctrl.signal, redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9' },
      });
      clearTimeout(timer);
      const buf = Buffer.from(await res.arrayBuffer());
      if (res.status >= 500 || res.status === 429) throw new Error(`HTTP ${res.status}`);
      return { status: res.status, headers: res.headers, buf };
    } catch (e) {
      lastErr = e;
      await sleep(600 * i);
    }
  }
  throw lastErr;
}

function pageKey(urlPath) {
  let p = urlPath.replace(/^\/+|\/+$/g, '');
  if (!p) p = 'home';
  return p;
}
function normalizeUrlPath(href) {
  try {
    const u = new URL(href, ORIGIN);
    if (u.origin !== ORIGIN) return null;
    let p = decodeURIComponent(u.pathname);
    if (p.length > 1) p = p.replace(/\/+$/, '');
    return p;
  } catch { return null; }
}
function isPagePath(p) {
  if (!p) return false;
  if (ALLOW_EXACT.has(p)) return true;
  if (p === '/about' || p === '/entity-guide') return true;
  if (p.startsWith('/entity-guide/') && p.split('/').length === 3) return true;
  return false;
}

const seenPages = new Set();
const assetQueue = [];
const seenAssets = new Set();
const failed = [];

function enqueueAsset(rawHref) {
  if (!rawHref) return;
  let href = rawHref.trim();
  if (href.startsWith('data:') || href.startsWith('#')) return;
  let abs;
  try { abs = new URL(href, ORIGIN); } catch { return; }
  if (abs.origin !== ORIGIN) return;
  if (!abs.pathname.startsWith('/user/') && !abs.pathname.startsWith('/system/')) return;
  const p = decodeURIComponent(abs.pathname);
  if (!seenAssets.has(p)) { seenAssets.add(p); assetQueue.push(p); }
}

function scanHtml(html) {
  const links = [];
  let m;
  const reHref = /href\s*=\s*["']([^"']+)["']/gi;
  while ((m = reHref.exec(html))) links.push(m[1]);
  const refs = [];
  const reSrc = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  while ((m = reSrc.exec(html))) refs.push(m[1]);
  const reSrcset = /srcset\s*=\s*["']([^"']+)["']/gi;
  while ((m = reSrcset.exec(html))) for (const part of m[1].split(',')) refs.push(part.trim().split(/\s+/)[0]);
  for (const ref of refs) {
    if (/\.(css|js|png|jpe?g|gif|svg|woff2?|ttf|eot|ico|webp)(\?.*)?$/i.test(ref) || ref.startsWith('/user/')) enqueueAsset(ref);
  }
  return links;
}

// ---- pages ----
let queue = [...SEEDS];
let done = 0;
async function pageWorker() {
  while (queue.length) {
    const next = queue.shift();
    const p = normalizeUrlPath(next);
    if (!p || seenPages.has(p)) continue;
    seenPages.add(p);
    const key = pageKey(p);
    const out = join(PAGES_DIR, key + '.html');
    let html;
    try {
      if (await exists(out)) {
        html = await readFile(out, 'utf8');
      } else {
        const r = await fetchBuf(ORIGIN + p);
        if (r.status !== 200) { failed.push({ url: ORIGIN + p, status: r.status }); continue; }
        html = r.buf.toString('utf8');
        await mkdir(dirname(out), { recursive: true });
        await writeFile(out, html);
        await sleep(120);
      }
    } catch (e) {
      failed.push({ url: ORIGIN + p, error: e.message });
      console.error('FAIL page', p, e.message);
      continue;
    }
    done++;
    for (const href of scanHtml(html)) {
      const lp = normalizeUrlPath(href);
      if (lp && isPagePath(lp) && !seenPages.has(lp)) queue.push(lp);
    }
    if (done % 40 === 0) console.log(`pages done=${done} queued=${queue.length}`);
  }
}

await mkdir(PAGES_DIR, { recursive: true });
await mkdir(ASSETS_DIR, { recursive: true });
console.log('Crawling pages...');
await Promise.all(Array.from({ length: CONCURRENCY }, pageWorker));
console.log(`Pages done: ${done}, assets queued: ${assetQueue.length}`);

// ---- assets ----
let assetDone = 0;
async function assetWorker() {
  while (assetQueue.length) {
    const p = assetQueue.shift();
    const out = join(ASSETS_DIR, p.replace(/^\/+/, ''));
    try {
      if (!(await exists(out))) {
        const r = await fetchBuf(ORIGIN + p);
        if (r.status !== 200) { failed.push({ url: ORIGIN + p, status: r.status }); continue; }
        await mkdir(dirname(out), { recursive: true });
        await writeFile(out, r.buf);
        await sleep(60);
        if (/\.css(\?.*)?$/i.test(p)) {
          const css = r.buf.toString('utf8');
          let m;
          const urlRe = /url\(\s*['"]?([^'")]+)['"]?\s*\)/gi;
          while ((m = urlRe.exec(css))) {
            const ref = m[1].trim();
            if (ref.startsWith('data:') || ref.startsWith('#')) continue;
            let abs; try { abs = new URL(ref, ORIGIN + p); } catch { continue; }
            if (abs.origin !== ORIGIN) continue;
            const ap = decodeURIComponent(abs.pathname);
            if (!seenAssets.has(ap)) { seenAssets.add(ap); assetQueue.push(ap); }
          }
          const impRe = /@import\s+(?:url\()?\s*['"]?([^'")]+)['"]?\s*\)?/gi;
          while ((m = impRe.exec(css))) {
            let abs; try { abs = new URL(m[1], ORIGIN + p); } catch { continue; }
            if (abs.origin === ORIGIN) {
              const ap = decodeURIComponent(abs.pathname);
              if (!seenAssets.has(ap)) { seenAssets.add(ap); assetQueue.push(ap); }
            }
          }
        }
      }
      assetDone++;
      if (assetDone % 80 === 0) console.log(`assets done=${assetDone} queued=${assetQueue.length}`);
    } catch (e) {
      failed.push({ url: ORIGIN + p, error: e.message });
      console.warn('asset err', p, e.message);
    }
  }
}
console.log('Crawling assets...');
await Promise.all(Array.from({ length: CONCURRENCY }, assetWorker));

const manifest = {
  crawledAt: new Date().toISOString(),
  origin: ORIGIN,
  pages: [...seenPages].sort(),
  assets: [...seenAssets].sort(),
  failed,
};
await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
console.log(`DONE pages=${seenPages.size} assets=${assetDone} failed=${failed.length}`);
if (failed.length) console.log(failed.slice(0, 30));
