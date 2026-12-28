// Fetch helper with retries: node tools/fetch.mjs <url> <outFile>
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const [, , url, out] = process.argv;
if (!url) {
  console.error('usage: node tools/fetch.mjs <url> [outFile]');
  process.exit(1);
}

async function fetchWithRetry(target, tries = 6) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 45000);
      const res = await fetch(target, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      clearTimeout(timer);
      const buf = Buffer.from(await res.arrayBuffer());
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      return { status: res.status, headers: res.headers, buf };
    } catch (e) {
      lastErr = e;
      console.error(`[retry ${i}/${tries}] ${target}: ${e.message}`);
      await new Promise(r => setTimeout(r, 1200 * i));
    }
  }
  throw lastErr;
}

const r = await fetchWithRetry(url);
if (out) {
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, r.buf);
  console.log(`${r.status} ${r.buf.length} -> ${out}`);
} else {
  process.stdout.write(r.buf.toString('utf8'));
}
