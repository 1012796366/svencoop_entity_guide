// Assemble the pure reading-site output for the `deployment` branch (and GitHub Pages).
// It copies site/ but excludes the translator workbench (site/studio/), adds .nojekyll,
// and merges any extra files from ./deploy-extra/ (e.g. CNAME, robots.txt).
// usage: node tools/make-deployment.mjs   → writes dist/deployment/
import { cpSync, rmSync, mkdirSync, writeFileSync, existsSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SITE = join(ROOT, 'site');
const OUT = join(ROOT, 'dist', 'deployment');
const EXTRA = join(ROOT, 'deploy-extra');

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(SITE, OUT, {
  recursive: true,
  filter: (src) => {
    const rel = relative(SITE, src).split('\\').join('/');
    return !(rel === 'studio' || rel.startsWith('studio/'));
  },
});
if (existsSync(EXTRA)) cpSync(EXTRA, OUT, { recursive: true });
writeFileSync(join(OUT, '.nojekyll'), '');

const files = walk(OUT);
const bytes = files.reduce((sum, f) => sum + statSync(f).size, 0);
const hasStudio = existsSync(join(OUT, 'studio'));
if (!existsSync(join(OUT, 'index.html'))) { console.error('deployment output missing index.html'); process.exit(1); }
if (hasStudio) { console.error('deployment output must not contain studio/'); process.exit(1); }
const htmlCount = files.filter(f => f.endsWith('.html')).length;
console.log(`deployment output: ${relative(ROOT, OUT)} · pages=${htmlCount} files=${files.length} size=${(bytes / 1024 / 1024).toFixed(1)} MB · studio excluded=${!hasStudio}`);
