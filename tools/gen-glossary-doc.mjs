// Generate human-readable glossary docs from the machine-readable term bases.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const glossary = JSON.parse(readFileSync(join(ROOT, 'glossary', 'glossary.json'), 'utf8'));
const labels = JSON.parse(readFileSync(join(ROOT, 'glossary', 'labels.zh.json'), 'utf8'));
const uiStringsPath = join(ROOT, 'content', 'translations', 'ui-strings.json');
const leftoversArr = existsSync(uiStringsPath) ? (JSON.parse(readFileSync(uiStringsPath, 'utf8')).strings || []) : [];
const leftovers = Object.fromEntries(leftoversArr.map(s => [s.src, s.zh]));
const freqPath = join(ROOT, 'raw', 'labels-union.json');
const freq = new Map(existsSync(freqPath) ? JSON.parse(readFileSync(freqPath, 'utf8')) : []);

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const entries = glossary.entries;
const enforced = entries.filter(e => e.enforce);
const cats = [...new Set(entries.map(e => e.category))];
const missingLabel = Object.keys(labels).filter(k => !labels[k]);

let md = `# ${glossary.meta.name}\n\n`;
md += `- 版本：${glossary.meta.version}　·　更新日期：${glossary.meta.updated}　·　目标语言：简体中文（zh-CN）\n`;
md += `- 来源站点：[Sven Co-op Manor · Entity Guide](https://www.svenmanor.com/entity-guide)\n`;
md += `- 机器可读文件：\`glossary/glossary.json\`（核心术语）、\`glossary/labels.zh.json\`（键值与选项标签）、\`content/translations/ui-strings.json\`（零散文本）、\`glossary/glossary.csv\`（表格版）\n\n`;
md += `## 一、使用约定\n\n`;
glossary.meta.conventions.forEach((c, i) => { md += `${i + 1}. ${c}\n`; });
md += `\n## 二、术语统计\n\n`;
md += `| 项目 | 数量 |\n| --- | ---: |\n`;
md += `| 核心术语条目 | ${entries.length} |\n`;
md += `| 其中强制校验（enforce） | ${enforced.length} |\n`;
md += `| 键值 / 选项标签 | ${Object.keys(labels).length} |\n`;
md += `| 零散 UI 文本 | ${Object.keys(leftovers).length} |\n`;
md += `| 术语类别 | ${cats.length} |\n\n`;
md += `> 校验方式：\`tools/check-translations.mjs\` 逐条扫描 \`content/translations/\`（HTML 标签、受保护标识符、核心术语首选译法与禁用译法、标签词典一致性）；静态双语翻译工作台使用同一份校验逻辑（\`studio/lib/unit-tools.mjs\`）实时提示；全部页面再由 \`tools/verify-site.mjs\` 扫描最终站点。\n\n`;

for (const cat of cats) {
  md += `## 三、核心术语：${cat}\n\n`;
  md += `| 英文术语（含别名） | 中文首选译法 | 禁用译法 | 强制校验 | 备注 |\n| --- | --- | --- | :---: | --- |\n`;
  for (const e of entries.filter(x => x.category === cat)) {
    const en = [e.en, ...(e.aliases || [])].map(s => `\`${esc(s)}\``).join(' / ');
    md += `| ${en} | **${esc(e.zh)}** | ${(e.forbidden || []).map(f => esc(f)).join('、') || '—'} | ${e.enforce ? '是' : '否'} | ${esc(e.note || '') || '—'} |\n`;
  }
  md += `\n`;
}

md += `## 四、键值与选项标签词典（labels.zh.json）\n\n`;
md += `以下 543 条标签取自全站高频键值显示名、选项标签（Choices）、标记名称等，按英文原名精确保留（区分大小写）。译文为强制统一译法：只要原文出现该标签，译文必须包含对应中文；中文与原英文相同者表示必须保留原文的引擎标识符（如动画名、武器缩写）。\n\n`;
md += `| # | 英文标签 | 中文 | 出现次数 |\n| ---: | --- | --- | ---: |\n`;
const labelKeys = Object.keys(labels);
labelKeys.forEach((k, i) => { md += `| ${i + 1} | \`${esc(k)}\` | ${esc(labels[k])} | ${freq.get(k) ?? ''} |\n`; });
md += `\n## 五、零散 UI 文本（content/translations/ui-strings.json）\n\n`;
md += `用于原站未被段落包裹的直接文本节点（折叠面板标题、音效名称等），按完整文本精确匹配。\n\n`;
md += `| 英文原文 | 中文 |\n| --- | --- |\n`;
for (const [k, v] of Object.entries(leftovers)) md += `| \`${esc(k)}\` | ${esc(v)} |\n`;

md += `\n## 六、维护流程\n\n`;
md += `1. 新增或修改术语：编辑 \`glossary/glossary.json\`（核心术语）或 \`glossary/labels.zh.json\`（标签词典）；禁止直接改生成的 Markdown。\n`;
md += `2. 重新生成文档：\`node tools/gen-glossary-doc.mjs\`。\n`;
md += `3. 修改译文（推荐使用 \`site/studio/\` 双语翻译工作台，或直接编辑 \`content/translations/\`）后，运行 \`node tools/check-translations.mjs\`、\`node tools/build.mjs\` 与 \`node tools/verify-site.mjs\`。\n`;
md += `4. 如发现术语冲突：优先修改术语库并全局重译，不要只改单页——一致性优先于局部措辞。\n`;

writeFileSync(join(ROOT, 'glossary', '术语库.md'), md, 'utf8');

// CSV (Excel-friendly, UTF-8 BOM)
const rows = [['类别', '英文术语', '别名', '中文首选译法', '禁用译法', '强制校验', '备注']];
for (const e of entries) rows.push([e.category, e.en, (e.aliases || []).join(' / '), e.zh, (e.forbidden || []).join(' / '), e.enforce ? '是' : '否', e.note || '']);
const csvCell = (s) => '"' + String(s).replace(/"/g, '""') + '"';
writeFileSync(join(ROOT, 'glossary', 'glossary.csv'), '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n', 'utf8');

console.log('glossary/术语库.md written:', md.length, 'chars;', 'entries', entries.length, 'labels', labelKeys.length, 'leftovers', Object.keys(leftovers).length);
