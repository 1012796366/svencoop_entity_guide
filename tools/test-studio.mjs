// Integration test for the static translation studio (jsdom + fake File System Access handle).
// usage: node tools/build.mjs && node tools/test-studio.mjs
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import assert from 'node:assert';

const ROOT = process.cwd();
const dataDir = join(ROOT, 'site', 'studio', 'data');
assert.ok(existsSync(join(dataDir, 'units.json')), 'run `node tools/build.mjs` before this test');

const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8').replace(/<script type="module" src="\.\/studio\.js"><\/script>/, '');
const vc = new VirtualConsole();
const jsErrors = [];
vc.on('jsdomError', (e) => { jsErrors.push(e.message); });
vc.on('error', (...a) => { console.error('[console.error]', ...a); });
vc.on('warn', (...a) => { if (!String(a[0]).includes('cannot persist handle')) console.warn('[console.warn]', ...a); });
const dom = new JSDOM(html, { url: 'http://localhost:8080/studio/index.html', pretendToBeVisual: true, virtualConsole: vc });
const { window } = dom;
globalThis.window = window; globalThis.document = window.document;
globalThis.localStorage = window.localStorage; globalThis.history = window.history; globalThis.location = window.location;
globalThis.confirm = () => true;
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollIntoView = function () {};
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const s = String(url);
  if (s.startsWith('./data/')) {
    const p = join(ROOT, 'site', 'studio', s.slice(2));
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(p, 'utf8')) };
  }
  if (s.startsWith('../')) {
    let p = join(ROOT, 'site', s.slice(3).split('?')[0]);
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    return { ok: existsSync(p), status: existsSync(p) ? 200 : 404, text: async () => readFileSync(p, 'utf8') };
  }
  return origFetch(url, opts);
};
const wait = (ms = 80) => new Promise(r => setTimeout(r, ms));
const $ = (s) => window.document.querySelector(s);
const $$ = (s) => Array.from(window.document.querySelectorAll(s));

// Fake File System Access handles backed by a temp copy of content/translations
const tmp = join(ROOT, 'raw', '_studio_fs_test');
rmSync(tmp, { recursive: true, force: true });
cpSync(join(ROOT, 'content', 'translations'), tmp, { recursive: true });
class FakeFileHandle {
  constructor(p) { this.p = p; }
  async getFile() { return { text: async () => readFileSync(this.p, 'utf8') }; }
  async createWritable() { return { write: async (c) => { mkdirSync(dirname(this.p), { recursive: true }); writeFileSync(this.p, typeof c === 'string' ? c : Buffer.from(c), 'utf8'); }, close: async () => {} }; }
}
class FakeDirHandle {
  constructor(dir) { this.dir = dir; }
  async getFileHandle(name, opts = {}) {
    const p = join(this.dir, name);
    if (!existsSync(p)) { if (opts.create) writeFileSync(p, ''); else { const e = new Error('NotFound'); e.name = 'NotFoundError'; throw e; } }
    return new FakeFileHandle(p);
  }
  async getDirectoryHandle(name, opts = {}) {
    const p = join(this.dir, name);
    if (!existsSync(p)) { if (opts.create) mkdirSync(p, { recursive: true }); else { const e = new Error('NotFound'); e.name = 'NotFoundError'; throw e; } }
    return new FakeDirHandle(p);
  }
  async queryPermission() { return 'granted'; }
  async requestPermission() { return 'granted'; }
}
window.showDirectoryPicker = async () => new FakeDirHandle(tmp);

try {
  await import(pathToFileURL(join(ROOT, 'studio', 'studio.js')).href + '?test=' + Date.now());
  await wait(400);

  // 1) initial load
  assert.equal($$('#pageList .page-item').length, 328, 'sidebar should list 328 pages');
  assert.equal($('#statUnits').textContent, '4678', 'stat units');
  assert.equal($('#statTranslated').textContent, '4678', 'stat translated');
  assert.ok($$('.unit-card').length > 0, 'default page renders cards');
  console.log('ok: initial load', $$('.unit-card').length, 'cards on default page');

  // 2) open monster_zombie page and edit a segment
  const pageBtn = $$('#pageList .page-item').find(b => b.dataset.page === 'entity-guide/monster_zombie');
  assert.ok(pageBtn, 'monster_zombie page exists');
  pageBtn.click();
  await wait(120);
  assert.ok($('#pageHeader').textContent.includes('monster_zombie'), 'page header updated');
  const cards = $$('.unit-card');
  assert.ok(cards.length > 0, 'monster_zombie cards');
  const firstCard = cards[0];
  const seg = firstCard.querySelector('.edit-seg');
  assert.ok(seg, 'editable segment exists');
  const originalZh = firstCard.querySelector('.zh-preview').textContent;
  assert.ok(originalZh.length > 0, 'preview initially rendered');
  seg.textContent = seg.textContent + '【测试】';
  seg.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  assert.equal($('#statDirty').textContent, '1', 'dirty count after edit');
  assert.ok(firstCard.querySelector('.badge.dirty'), 'dirty badge');
  assert.ok(firstCard.querySelector('.zh-preview').textContent.includes('【测试】'), 'preview updated');
  await wait(350);
  assert.ok((localStorage.getItem('scguide-studio-draft-v2') || '').includes('【测试】'), 'draft saved');
  console.log('ok: segment edit + preview + draft');

  // 3) advanced HTML mode + validation error + revert
  const advBtn = Array.from(firstCard.querySelectorAll('.unit-head button')).find(b => b.textContent.includes('高级'));
  advBtn.click();
  const ta = firstCard.querySelector('.raw-editor');
  assert.ok(!ta.hidden && ta.value.includes('【测试】'), 'advanced textarea shows html');
  ta.value = ta.value.replace('<br>', '<hr>');
  ta.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  assert.ok(firstCard.querySelectorAll('.val-line.err').length > 0, 'tag mismatch flagged');
  assert.ok(firstCard.querySelector('.badge.err'), 'error badge');
  advBtn.click();
  await wait(40);
  const revertBtn = Array.from(firstCard.querySelectorAll('.unit-head button')).find(b => b.textContent.includes('还原'));
  revertBtn.click();
  await wait(80);
  assert.equal($('#statDirty').textContent, '0', 'dirty cleared after revert');
  assert.equal(firstCard.querySelector('.zh-preview').textContent, originalZh, 'preview restored');
  console.log('ok: advanced html validation + revert');

  // 4) global search
  const gs = $('#globalSearch');
  gs.value = 'headcrab';
  gs.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(300);
  assert.ok($('#pageHeader').textContent.includes('搜索'), 'search mode header');
  assert.ok($$('.unit-card').length > 0, 'search results rendered');
  assert.ok($('.page-badge'), 'search result shows page badge');
  console.log('ok: global search', $$('.unit-card').length, 'results on first batch');
  $('#clearSearch').click();
  await wait(120);
  assert.ok($('#pageHeader').textContent.includes('monster_zombie'), 'back to page after clear search');

  // 5) connect + save through fake FSA handle
  $('#btnConnect').click();
  await wait(150);
  assert.ok($('#statusStrip').classList.contains('connected'), 'status connected');
  const seg2 = $$('.unit-card')[0].querySelector('.edit-seg');
  seg2.textContent = seg2.textContent + '【保存测试】';
  seg2.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(80);
  assert.equal($('#statDirty').textContent, '1', 'dirty before save');
  assert.ok(!$('#btnSave').disabled, 'save enabled when connected and dirty');
  $('#btnSave').click();
  await wait(350);
  assert.equal($('#statDirty').textContent, '0', 'dirty cleared after save');
  const savedPage = JSON.parse(readFileSync(join(tmp, 'pages', 'entity-guide', 'monster_zombie.json'), 'utf8'));
  const firstUnit = savedPage.units[0];
  assert.ok(firstUnit.zh.includes('【保存测试】'), 'canonical json file updated by save');
  // saved file should be valid again
  assert.ok(JSON.parse(readFileSync(join(tmp, 'pages', 'entity-guide', 'monster_zombie.json'), 'utf8')).units.length > 0);
  console.log('ok: FSA connect + save wrote canonical JSON');

  // 6) ui strings mode
  $('#openUiStrings').click();
  await wait(100);
  assert.equal($$('#uiTbody tr').length, 82, 'ui rows rendered');
  const uiInput = $('#uiTbody tr .zh-input');
  const uiOriginal = uiInput.value;
  uiInput.value = uiOriginal + 'X';
  uiInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  assert.equal($('#statDirty').textContent, '1', 'ui dirty');
  uiInput.value = uiOriginal;
  uiInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  assert.equal($('#statDirty').textContent, '0', 'ui dirty cleared');
  console.log('ok: ui strings editing');

  // 7) discard flow
  const pageBtn2 = $$('#pageList .page-item').find(b => b.dataset.page === 'entity-guide/monster_zombie');
  pageBtn2.click();
  await wait(100);
  const seg3 = $$('.unit-card')[0].querySelector('.edit-seg');
  seg3.textContent += '【丢弃测试】';
  seg3.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  assert.equal($('#statDirty').textContent, '1');
  $('#btnDiscard').click();
  await wait(120);
  assert.equal($('#statDirty').textContent, '0', 'discard clears dirty');
  console.log('ok: discard flow');

  // 8) WYSIWYG page editor
  const pageBtn3 = $$('#pageList .page-item').find(b => b.dataset.page === 'entity-guide/monster_zombie');
  pageBtn3.click();
  await wait(120);
  const peBtn = $('#pageHeader [data-action="page-editor"]');
  assert.ok(peBtn, 'page editor entry button exists');
  peBtn.click();
  await wait(400);
  assert.ok(!$('#pageEditorPanel').hidden, 'page editor panel visible');
  const iframe = $('#pageEditorFrame');
  assert.ok(iframe && iframe.contentDocument, 'iframe created');
  const idoc = iframe.contentDocument;
  const iwin = iframe.contentWindow;
  const blocks = Array.from(idoc.querySelectorAll('.sc-edit-block'));
  assert.ok(blocks.length > 3, 'editable blocks rendered in page editor');
  const firstBlock = blocks[0];
  firstBlock.dispatchEvent(new iwin.Event('focusin', { bubbles: true }));
  await wait(20);
  const tb = idoc.querySelector('.sc-block-toolbar');
  assert.ok(tb && !tb.hidden, 'block toolbar shown on focusin');
  // add paragraph
  const addPBtn = Array.from(tb.querySelectorAll('button')).find(b => b.textContent.includes('段落'));
  addPBtn.click();
  await wait(50);
  const newP = idoc.querySelector('.custom-paragraph');
  assert.ok(newP, 'new paragraph inserted');
  newP.textContent = '这是新增的测试段落。';
  newP.dispatchEvent(new iwin.Event('input', { bubbles: true }));
  await wait(300);
  assert.equal($('#statDirty').textContent, '1', 'page editor edit counted as dirty');
  // add image
  newP.dispatchEvent(new iwin.Event('focusin', { bubbles: true }));
  await wait(20);
  const addImgBtn = Array.from(tb.querySelectorAll('button')).find(b => b.textContent.includes('图片'));
  addImgBtn.click();
  await wait(40);
  assert.ok(!$('#imageModal').hidden, 'image modal open');
  $('#imgUrl').value = 'https://example.com/test.png';
  $('#imgAlt').value = '测试图片';
  $('#imgCaption').value = '图片说明';
  $('#imgInsert').click();
  await wait(80);
  const fig = idoc.querySelector('.custom-figure');
  assert.ok(fig, 'figure inserted');
  assert.equal(fig.querySelector('img').getAttribute('src'), 'https://example.com/test.png', 'image src');
  assert.equal(fig.querySelector('figcaption').textContent, '图片说明', 'caption inserted');
  // save page override through fake FSA handle
  $('#btnSave').click();
  await wait(400);
  assert.equal($('#statDirty').textContent, '0', 'dirty cleared after page save');
  const ovFile = join(tmp, 'page-overrides', 'entity-guide', 'monster_zombie.json');
  assert.ok(existsSync(ovFile), 'page override JSON written');
  const ov = JSON.parse(readFileSync(ovFile, 'utf8'));
  assert.equal(ov.page, 'entity-guide/monster_zombie');
  assert.ok(ov.html.includes('这是新增的测试段落。') && ov.html.includes('custom-figure'), 'override html saved');
  assert.ok(!ov.html.includes('contenteditable'), 'editor attributes stripped on save');
  assert.ok(!ov.html.includes('sc-block-toolbar'), 'toolbar stripped on save');
  console.log('ok: WYSIWYG page editor (paragraph + image + save override)');

  const fatalJsErrors = jsErrors.filter(m => !/Not implemented: Window's focus/.test(m));
  assert.equal(fatalJsErrors.length, 0, 'no jsdom errors: ' + fatalJsErrors.join(' | '));
  console.log('ALL STUDIO TESTS PASSED');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(0);
