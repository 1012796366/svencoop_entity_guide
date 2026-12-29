# 人工翻译 / 校对指南

本指南面向参与翻译、校对与术语维护的人。你不需要改 HTML 模板，也不需要后端或数据库；**首选方式是通过内置的双语翻译工作台**，其次可以直接编辑 JSON。

---

## 一、快速开始

在仓库根目录（`package.json` 所在目录）执行：

```bash
npm install            # 首次需要（仅 cheerio）
node tools/serve.mjs   # 或 npm run serve
```

浏览器打开 <http://127.0.0.1:8080/studio/>。

> 工作台是纯静态页面，数据来自构建产物 `site/studio/data/`。如果刚修改过原文或译文源，请先运行 `node tools/build.mjs` 再打开/刷新。
> 直接双击 `site/studio/index.html` 走 `file://` 时浏览器会拦截 `fetch` 数据；请务必通过 `node tools/serve.mjs` 访问。

---

## 二、工作台界面

- **顶部栏**：已译进度、未保存数量、「丢弃修改」、「连接翻译目录」、「保存到磁盘」、「导出更改 ZIP」、「使用说明」。
- **状态条**：显示是否已连接目录、草稿/授权提示；右侧「刷新数据」会重新加载页面（先自动保存草稿）。
- **左侧栏**：
  - 页面筛选框 + 分组标签（全部 / 站点 / 专题 / 实体）；
  - 328 个页面列表，每项显示单元数和待译数，紫色 `●N` 表示该页有本次未保存修改；
  - 底部「界面零散文本」和「在指南中查看本页 ↗」。
- **主区域**：
  - 顶部全文搜索（英文原文 / 中文译文 / 单元 key 都能搜，空格分隔多关键词 AND 匹配）；
  - 「仅看本次修改」；
  - 单元卡片：左侧**英文原文**，右侧**中文译文预览** + **分段编辑器** + **实时校验** + **术语提示**。
  - 长页面与搜索结果按 30 条一批加载，「显示更多」。

### 单元卡片

- **标题行**：序号、单元 key、`共享 · 跨 N 页` 或 `仅本页`、状态徽章（已修改 / 待翻译 / 校验问题 / 校验通过）、对应的译文源文件路径、「还原」「高级 HTML」。
- **英文原文**：以站点实际样式渲染（深色背景）。
- **中文译文预览**：随编辑实时刷新。
- **分段编辑器**：
  - 蓝色虚线文字 = 可编辑文字片段，直接点击修改；
  - 灰色小块 = 不可编辑的 HTML 标签、`<kbd>` 键值名、标记名、实体类名、路径等受保护片段；
  - 标签块鼠标悬停显示原始 HTML；
  - 不要在可编辑片段里按回车（需要换行时保留原文的 `↵ br` 块，或在高级 HTML 中使用 `<br>`）。
- **高级 HTML**：直接编辑整段 HTML。必须保持标签种类、属性与顺序与原文完全一致；切换回「分段编辑」时会重新解析并校验。
- **实时校验**：与仓库 `tools/check-translations.mjs` 使用同一实现，问题类型：
  - `tags`：标签数量/属性/顺序不一致；
  - `token`：受保护文本（键值名、标记名、实体名、标识符）缺失或被改动；
  - `glossary`：原文使用了强制术语，但译文缺少首选译法或用了禁用译法；
  - `label`：键值显示名/选项标签未按 `glossary/labels.zh.json` 翻译；
  - `format` / `empty`：空译文、含真实换行或 BOM。
- **术语提示**：自动列出原文中出现的强制术语及其首选中文（仅供参考，鼠标悬停可看备注与允许变体）。
- **共享单元**：`共享 · 跨 N 页` 的单元保存在 `shared.json`，修改会同时影响所有引用它的页面；悬停徽章可看页面列表（最多前 25 个）。
- **搜索结果中的「页面：…」徽章**：点击跳转到该单元所在页面并高亮定位。

### 界面零散文本

点击左侧「界面零散文本」可校对 82 条不在段落里的文本（如 `Choices:` → `选项：`，`Render Keyvalues` → `渲染键值`，音效名 `: Access Denied` → `: 拒绝访问`）。它们保存在 `content/translations/ui-strings.json`，按英文 `src` 精确匹配替换。译文不能为空。

### 页面编辑模式（整页所见即所得，可增删段落/图片）

如果逐条校对不够自然，或你想**直接改写整段、补充说明、删除段落、添加图片**，点页面标题行的 **「页面编辑模式」**：

1. 工作台拉取该页当前构建结果，在带真实站点样式和页面相对路径的预览中打开正文（不显示站点导航/页脚，专注正文）。从此不需要手动写 HTML 标签：**点击任意段落直接改字**即可。
2. 鼠标移到段落/图片上（或点击进入该段）时，右上角出现工具条：
   - **＋段落**：在当前块后插入一个新段落（若当前块在表格单元格内，则插入到单元格末尾；若当前块是列表项，则新增同级列表项）。新段落用 `<p class="custom-paragraph">` 样式。
   - **＋图片**：打开图片对话框。可以**上传本地图片**（转为 data URL 内嵌进页面 HTML，不需要后端或额外文件；超过 8 MB 会被拒绝，建议先压缩），或填写**图片地址**（网络 URL 或相对当前页面的站内路径）。可同时填写 alt 与图片说明，生成 `<figure class="custom-figure"><img …><figcaption>…</figcaption></figure>`。
   - **↑ 上移 / ↓ 下移**：与同层相邻元素交换位置；到顶/到底时会提示。
   - **删除**：删除所选段落或图片（会二次确认；列表项被删空时自动清理空 `<li>`）。
3. **键盘与粘贴**：回车插入 `<br>`（不会拆坏段落结构，新增段落请用工具条）；粘贴自动转为纯文本；块内 `<kbd>` / `<code>` / 图片不可编辑；点击链接不会跳转。
4. **还原本页**：放弃本次进入页面编辑后的未保存改动，回到进入时的内容。
5. **恢复自动译文**：为已启用页面覆盖的页面写入 `html: null` 标记；保存并重新构建后，本页丢弃页面覆盖，重新完全使用逐条译文/共享译文（之后共享术语修改会继续自动生效）。
6. **保存页面到磁盘 / 退出页面编辑**：与顶部「保存到磁盘」「导出更改 ZIP」共用同一套持久化。页面修改同样计入顶部「未保存」数量、浏览器草稿与 ZIP。

页面级修改保存在 `content/translations/page-overrides/<pageKey>.json`（例如 `page-overrides/entity-guide/monster_zombie.json`）：

```json
{ "page": "entity-guide/monster_zombie", "html": "<section class=\"container grid-lg\">…整页正文 HTML…</section>" }
```

**重要取舍**：

- 没有做过页面覆盖的页面，继续使用逐条译文与 `shared.json`，共享修正照常全站生效。
- 一旦某页保存了页面覆盖并重新构建，该页正文就来自覆盖文件，**不再跟随之后对逐条译文的修改**（包括共享译文）；你可随时点「恢复自动译文」移除覆盖回到自动模式。也可以只对需要大幅改写的页面启用页面覆盖，其余页面继续用逐条模式。
- 页面覆盖保存的是**成品正文 HTML**，其中的链接/图片路径是相对于该页输出目录的（与构建结果一致）。新增图片若使用相对路径请按页面输出目录填写；上传图片走 data URL 最省心；也可使用完整 `https://` 地址。
- 页面编辑模式不做逐条术语校验（它是自由排版覆盖），但 `node tools/check-translations.mjs` 会检查覆盖 JSON 的合法性、是否残留 `⟦⟧` 占位符；`node tools/verify-site.mjs` 会检查生成站点的断链与资源。保存后请照常运行校验与构建。
- 删除/改写原有内容前请确认；未保存的页面修改在浏览器草稿中最多保存到 localStorage 容量上限（内嵌大图容易超限，工作台会提示，超限时请尽快保存到磁盘或导出 ZIP）。

---

## 三、保存修改（无后端方案）

修改（逐条译文、零散文本、页面编辑覆盖）会**立即**进入内存和浏览器 `localStorage` 草稿（键 `scguide-studio-draft-v2`，包含 `dirty` / `uiDirty` / `pageDirty`）。保存到仓库文件有三种方式：

### 方式 A：连接翻译目录，直接写回（推荐，Chrome / Edge 桌面版）

1. 点顶部 **「连接翻译目录」**；
2. 在系统文件夹选择框中选择：
   - 仓库根目录（包含 `content/translations/`），或
   - 直接选择 `content/translations/` 目录；
3. 浏览器会请求读写授权；同意后状态条变绿，显示「已连接翻译目录」；
4. 修改译文后点 **「保存到磁盘」**（或 `Ctrl+S`）。
   - 工作台会按改动所属文件读取磁盘上的原 JSON，只合并改动的单元（不会丢失文件里的其他单元）；页面覆盖写入 `page-overrides/<pageKey>.json`（`html: null` 表示移除覆盖）；
   - 若磁盘上还没有该页文件，会按工作台数据生成完整文件；
   - 成功后未保存计数清零，并提示你运行校验与构建。
5. 下次打开时如果浏览器要求重新授权：状态条会显示「重新授权」按钮，点一次即可（目录句柄保存在 IndexedDB）。

> 浏览器需要支持 File System Access API（Chromium 内核桌面浏览器，`http://127.0.0.1` 或 HTTPS 为安全上下文）。不满足时请用方式 B。

### 方式 B：导出更改 ZIP（任何浏览器）

1. 点 **「导出更改 ZIP」**；
2. 得到 `scguide-translations-YYYYMMDD-HHmm.zip`，内含所有改动文件（`shared.json`、`pages/**.json`、`ui-strings.json`、`page-overrides/**.json` 中涉及的文件）和 `_IMPORT.txt` 说明；
3. 解压并**覆盖**仓库的 `content/translations/` 目录（保持 `pages/` 结构）；
4. 在仓库中运行校验与构建（见下）。

> ZIP 是浏览器端用无依赖的 STORE 方式生成的（`studio/lib/zip-store.mjs`），Windows 资源管理器 / 7-Zip / `unzip` 均可解压。

### 草稿、丢弃与恢复

- 刷新页面或意外关闭标签页后再次打开：工作台会提示「已从浏览器草稿恢复 N 处未保存的修改」。
- 顶部 **「丢弃修改」** 会清空所有未保存修改（已写入磁盘或已导出的文件不受影响），需确认。
- 保存到磁盘后，对应文件的改动会从草稿中移除；尚未保存的较新改动会保留。
- 草稿是按浏览器存储的（同源 `localStorage`），换浏览器/换电脑不会同步；长期保存请务必写回仓库文件。

### 保存后必须重建

工作台只能写 `content/translations/*.json`，**不会自动改网站/数据快照**。写回或覆盖文件后，在仓库根目录运行：

```bash
node tools/check-translations.mjs   # 校验译文
node tools/build.mjs                # 重新生成 site/ 与 site/studio/data/
node tools/verify-site.mjs          # 校验成品（可选但推荐）
```

然后在工作台点「刷新数据」或刷新浏览器。若保存后未重建就刷新工作台，你会看到旧的快照（磁盘上的改动还在，重建后即可）。

如果工作台已处于打开状态、你只想载入刚构建的数据：点状态条右侧的「刷新数据」（会先保存草稿再 `location.reload()`）。

---

## 四、手动编辑 JSON（不使用工作台）

所有译文都在 `content/translations/`，UTF-8 无 BOM、2 空格缩进、末尾换行。任意现代化编辑器或 GitHub 网页编辑器都可直接改。

### 单元文件格式

`shared.json`：

```json
{
  "scope": "shared",
  "units": [
    {
      "key": "8eb9a68028",
      "src": "<span style=\"color:#9fc5e8;\"><b>Render FX</b></span> <kbd ...>renderfx</kbd> : Set custom render FX effect…",
      "zh": "对应的中文 HTML"
    }
  ]
}
```

`pages/**/*.json`：

```json
{
  "page": "entity-guide/monster_zombie",
  "units": [
    { "key": "bf7bd775f4", "src": "Scientist possessed by headcrab…", "zh": "被猎头蟹寄生的科学家。…" }
  ]
}
```

规则：

- `key` 不要改；`src` 是原文 HTML，不要改；只改 `zh`。
- `zh` 必须保持与 `src` **相同的 HTML 标签**（标签名、属性、顺序、数量）；中文只填在文字部分。
- 不要翻译 `<kbd>` 内、标记名、实体类名、标识符、路径；不要给 `targetname` 等键值原名加中文。
- `zh` 中不要出现真实换行（换行用 `<br>`）。
- 单元放在哪个文件由其使用范围决定：多页共享放 `shared.json`，仅单页使用放对应页面文件。新增单元/页面建议用 `node tools/extract-units.mjs` 重新抽取后按提示补译，不要手工挪动已有条目的归属。
- `ui-strings.json` 为 `{ "scope": "ui-strings", "strings": [ { "src": "Choices:", "zh": "选项：" } ] }`，`src` 必须与页面中出现的完整英文文本节点完全一致。

### 常用命令

```bash
node tools/check-translations.mjs          # 校验；失败会列出 file key [kind] 详情
node tools/check-translations.mjs --verbose
node tools/build.mjs                       # 严格模式：有可译单元缺失会退出
node tools/build.mjs --partial             # 允许缺译时回退英文，仅供预览
node tools/verify-site.mjs
node tools/english-audit.mjs               # 列出仍为纯英文的文本节点，复核是否有漏译
node tools/serve.mjs                       # 本地预览 http://127.0.0.1:8080/
```

---

## 五、术语库与标签词典

- 核心术语：`glossary/glossary.json`（108 条；字段 `en`、`aliases`、`zh`、`allowed`、`forbidden`、`enforce`、`note`、`category`）。
- 键值/选项标签：`glossary/labels.zh.json`（543 条，精确英文键 → 中文）。
- 规则：
  - `enforce: true` 的术语：原文正文出现时，译文必须包含 `zh`（或 `allowed` 中的变体），且不得包含 `forbidden` 中的词。
  - 标签词典：原文处于 `<b>标签</b>` 或 ` : 标签 : ` 位置时，译文必须包含词典的中文值；词典中中文与英文相同的条目是必须保留的标识符。
  - 受保护片段（`<kbd>` 内、标记标识符、实体链接文字、snake_case/CamelCase/全大写标识符、路径）不参与术语检查，也不能翻译。
- 修改术语库后：

```bash
node tools/gen-glossary-doc.mjs      # 重新生成 glossary/术语库.md 与 glossary.csv
node tools/check-translations.mjs    # 现有译文可能需要同步更新
node tools/build.mjs
```

- 校验器在 `studio/lib/unit-tools.mjs`（浏览器与 Node 共用）；新增术语/标签会自动在工作台生效（重建后刷新）。
- 如果某个术语在普通语境中被误强制（如 `keep track of`、`mouse button`、`light map`），优先在 `tools` 共享校验器里加短语豁免，或把该术语改为 `enforce: false` 并在 `note` 写清语境。

历史译者备注见 `docs/translator-notes/`，术语演变与豁免原因可参考其中的记录。

---

## 六、新增/更新原文后的流程

1. `node tools/crawl.mjs` 抓取最新原文快照（已有文件会跳过，可手动删除 `raw/pages/` 下对应文件强制刷新）；
2. `node tools/extract-units.mjs` 重新生成 `raw/units.json`、`raw/page-units.json`、`raw/ids.json`；
3. 运行 `node tools/check-translations.mjs`：
   - `missing translation` → 新单元缺译；
   - `stale entry` → 旧单元不再存在于原文（可删除对应条目）；
   - `"src" differs` → 原文 HTML 变了（把条目 `src` 更新为清单里的新值，并检查/更新 `zh`）；
4. 工作台里处理新增/变更单元（或手动编辑 JSON）；
5. `node tools/build.mjs` → 校验成品 → 提交。

> 目前 `tools/extract-units.mjs` 不会自动写入新的空译文条目。可以直接在 `content/translations/` 对应文件中按相同结构新增 `{key, src, zh: ""}`，或在工作台待译列表中（重建后）补充；缺少的条目会在校验与严格构建中列明 key 和文本。

---

## 七、常见问题

| 问题 | 处理 |
| --- | --- |
| 打开 `/studio/` 显示「无法加载翻译工作台数据」 | 先 `node tools/build.mjs`；确认通过 `node tools/serve.mjs` 以 HTTP 访问，而不是 `file://` |
| 点「连接翻译目录」没反应 / 报不支持 | 用桌面版 Chrome/Edge；或改用「导出更改 ZIP」 |
| 选了目录提示找不到 `shared.json` | 选择**仓库根目录**或 `content/translations/` 本身 |
| 保存后刷新又变回旧译文 | 工作台数据是构建快照：先运行 `node tools/check-translations.mjs && node tools/build.mjs`，再刷新工作台 |
| 浏览器要求重新授权目录 | 点击状态条里的「重新授权」；这是浏览器安全策略，不是数据丢失 |
| 编辑后出现「校验问题」 | 看卡片下方红色提示；最常见的是删改了 `<kbd>`/标签，或改了标签词典规定的显示名。点「还原」可恢复上次构建时的译文 |
| 想一次看所有未保存改动 | 勾选顶部「仅看本次修改」；草稿会跨刷新恢复，也可导出 ZIP 备份 |
| 搜索不到某个中文词 | 全文搜索基于原文/译文 HTML 字符串；确认词已保存进 JSON 且工作台数据已重建刷新 |
| 快捷键 | `Ctrl/Cmd + S` 保存到磁盘（已连接时）；`/` 聚焦搜索；`Esc` 关闭帮助/清空搜索 |
