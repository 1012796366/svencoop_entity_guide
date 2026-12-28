// Validate glossary/labels.zh.json against raw/labels-union.txt
import fs from 'node:fs';

const rawBuf = fs.readFileSync('raw/labels-union.txt');
const raw = rawBuf.toString('utf16le').replace(/^\uFEFF/, '');
const rows = raw.split(/\r?\n/).slice(1).filter((l) => l.length > 0);
const labels = rows.map((l) => l.split('\t').slice(2).join('\t'));
if (labels.length !== 543) throw new Error('raw label count is ' + labels.length);

const buf = fs.readFileSync('glossary/labels.zh.json');
if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) throw new Error('BOM present');
const text = buf.toString('utf8');
if (Buffer.byteLength(text, 'utf8') !== buf.length) throw new Error('not valid UTF-8');
const obj = JSON.parse(text);
if (obj === null || Array.isArray(obj) || typeof obj !== 'object') throw new Error('not a JSON object');

const keys = Object.keys(obj);
const rawSet = new Set(labels);
const keySet = new Set(keys);
const missing = labels.filter((l) => !keySet.has(l));
const extra = keys.filter((k) => !rawSet.has(k));
const dupsExact = labels.length - rawSet.size;
const empty = keys.filter((k) => typeof obj[k] !== 'string' || obj[k].trim() === '');

// normalized duplicates inherent to the input (case-only variants)
const norm = new Map();
for (const k of labels) {
  const n = k.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!norm.has(n)) norm.set(n, []);
  norm.get(n).push(k);
}
const normDups = [...norm.values()].filter((v) => v.length > 1);

// values that contain no CJK characters (identifiers/numbers/abbreviations only)
const cjk = /[\u4e00-\u9fff]/;
const nonChinese = keys.filter((k) => !cjk.test(obj[k]));
// forbidden glossary variants (word-level heuristic)
const forbidden = ['血量', '道具', '纹理', '关卡', '刷新', '旗帜', '激活器', '呼叫者', '使用方式', '靶子', '延时', '船体', '外壳', '包体', '实心实体', '扳机', '游戏者', '怪兽', '同盟', '友军', '团队', '班组', '盔甲', '装甲', '预加载'];
const badFound = [];
for (const k of keys) for (const w of forbidden) if (obj[k].includes(w)) badFound.push(k + ' -> ' + obj[k] + ' [' + w + ']');

console.log('raw labels:', labels.length, '| raw unique:', rawSet.size, '| exact duplicate raw labels:', dupsExact);
console.log('json entries:', keys.length, '| unique keys:', keySet.size);
console.log('missing:', missing.length, missing.slice(0, 10));
console.log('extra:', extra.length, extra.slice(0, 10));
console.log('empty/non-string values:', empty.length, empty.slice(0, 10));
console.log('duplicate exact keys:', keys.length - keySet.size);
console.log('input case-normalized collisions (pre-existing in raw):', normDups.map((v) => v.join(' / ')));
console.log('forbidden word hits:', badFound.length, badFound);
console.log('values with no CJK (identifiers/numbers):', nonChinese.length, nonChinese.map((k) => k + ' => ' + obj[k]).join('; '));
// spot-check some keys
for (const k of ['Yes', 'No (Default)', 'No (default)', 'R Player', 'R Human Military', 'Custom Min Hull Size (X Y Z)', '[ Unset ]', 'ZHLT Embed Light Map (when translucent)', '0', 'Rocket Launcher + HG'])
  console.log(JSON.stringify(k), '=>', obj[k]);

if (missing.length || extra.length || empty.length || keys.length !== 543 || keySet.size !== 543 || badFound.length) {
  process.exitCode = 1;
}
