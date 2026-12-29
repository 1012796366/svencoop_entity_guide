# 架构说明

本仓库把原来的「按批次 TSV + 内嵌模板 + 一次性构建脚本」改造成了三层：

1. **源数据层**：`raw/`（原站快照）+ `content/translations/`（可人工编辑的译文源）+ `glossary/`（术语库）
2. **主题层**：`theme/`（统一的页面模板、局部模板、样式脚本与站点配置）
3. **工具层**：`tools/`（抓取、抽取、校验、构建）+ `studio/`（纯前端双语翻译工作台）

`site/` 是构建产物，永远由 `node tools/build.mjs` 生成，不需要手工修改。

```
raw/pages/*.html ──extract-units──▶ raw/units.json        （去重后的原文单元清单）
                                  raw/page-units.json     （每页的单元顺序）
                                  raw/leftover-text.json  （零散文本）
                                        │
content/translations/ ─── 人工编辑 / 翻译工作台 ───┘
  ├─ shared.json              多页共享译文（799 条）
  ├─ pages/**/*.json          页面专属译文（3879 条）
  ├─ ui-strings.json          零散 UI 文本（82 条）
  └─ _generated?              （无；studio 数据在 site/studio/data 中生成）
                                        │
theme/ ────────────────┐                ▼
  layout.html          ├──────▶ tools/build.mjs ──▶ site/            （328 个指南页面 + 资源 + 搜索）
  partials/*.html      │                     └────▶ site/studio/     （翻译工作台 + 数据包）
  assets/*             │
  site.config.json     ┘
                                        │
raw/units.json + content/translations/ ─┴──▶ tools/check-translations.mjs （逐单元校验）
```

## 1. 源数据层

### `raw/`
- `raw/pages/`、`raw/assets/`：原站 `https://www.svenmanor.com/entity-guide` 的英文快照（328 页、资源文件）。
- `raw/units.json`：由 `tools/extract-units.mjs` 从 `raw/pages/` 抽取的**块级译文单元**清单。每个单元：
  ```json
  { "key": "bf7bd775f4", "src": "被翻译的 innerHTML <br>…", "text": "纯文本摘要",
    "pages": ["entity-guide/monster_zombie"], "count": 1, "translatable": true }
  ```
  - `key` = `sha1(规范化 innerHTML).slice(0, 10)`，稳定、可重复。
  - `translatable: false` 表示纯代码/标识符单元（如 `targetname`、动画名），不需要翻译。
- `raw/page-units.json`：`{ "页面 key": ["单元 key", …] }`，工作台按此顺序展示页面内单元。
- `raw/ids.json`：受保护的实体类名 / 键值标识符列表（供 `studio/lib/unit-tools.mjs` 的保护与校验使用）。
- 其他 `raw/*.json`、`raw/*.txt` 为分析/报告产物（合并覆盖率、构建报告、站点校验报告等）。

### `content/translations/` —— 唯一译文源
| 文件 | 内容 | 说明 |
| --- | --- | --- |
| `shared.json` | `{ "scope": "shared", "units": [ {key, src, zh} ] }` | 被 2 个及以上页面引用的单元，改一处全站生效 |
| `pages/<pageKey>.json` | `{ "page": "<pageKey>", "units": [ … ] }` | 只出现在该页面的单元；`pages/entity-guide/_index.json` 是实体指南索引页 |
| `ui-strings.json` | `{ "scope": "ui-strings", "strings": [ {src, zh} ] }` | 零散文本节点（折叠标题 `Choices:`、音效名等），按 `src` 精确匹配 |
| `page-overrides/<pageKey>.json` | `{ "page": "<pageKey>", "html": "<整页正文 HTML>" }` | **页面级所见即所得覆盖**（由工作台「页面编辑模式」产生）。`html: null` 表示撤销覆盖、恢复逐条自动译文；`pages/entity-guide/_index.json` 对应 `entity-guide/_index.json` |

`src` 与 `zh` 都是**还原后的真实 HTML**（例如 `<kbd>targetname</kbd>`），没有旧版 `⟦n⟧` 占位符，便于人工阅读和修改。标识符保护、标签比对在构建与校验时重新计算。

> 新增/删改原文后：`node tools/extract-units.mjs` 重新生成清单；缺失译文会在 `node tools/check-translations.mjs` 与工作台中标为「待译」。在旧版 `i18n/` 工作流中生成的译文已迁移进此目录，旧批次 TSV 已移除（需要回看可在 Git 历史中找到）。

### `glossary/`
- `glossary.json`：核心术语，`en / aliases / zh / forbidden / allowed / enforce / note / category`。
- `labels.zh.json`：543 条键值显示名、选项与标记标签（精确英文键 → 中文，强制应用）。
- `术语库.md` / `glossary.csv`：由 `node tools/gen-glossary-doc.mjs` 生成的人读文档和表格。
- 零散 UI 文本已迁入 `content/translations/ui-strings.json`。

## 2. 主题层 `theme/`

| 文件 | 作用 |
| --- | --- |
| `theme/layout.html` | 整页骨架：`<head>`、导航、内容容器、页脚、移动菜单、脚本 |
| `theme/partials/head.html` | meta、title、canonical、样式表循环 |
| `theme/partials/header.html` | 顶部 Logo + 桌面导航容器 |
| `theme/partials/nav.html` | 导航列表模板（桌面与移动端共用，`navUlClass` 控制 `tree` 类） |
| `theme/partials/mobile-menu.html` | 移动端抽屉与汉堡按钮 |
| `theme/partials/footer.html` | 页脚徽章与说明 |
| `theme/partials/scripts.html` | 页面底部脚本 |
| `theme/partials/search-box.html` | 站内搜索框局部模板 |
| `theme/assets/` | 自定义 CSS（`zh.css`）、本地搜索脚本（`search-local.js`）、无预览占位图（`no-preview.svg`），构建时复制到 `site/assets/site/` |
| `theme/site.config.json` | 站点标题/描述模板、导航与专题列表、样式与脚本清单、页脚说明等 |

页面壳（header/footer/head/scripts）只在这里定义一次。模板语法见 `docs/THEMING.md`。

## 3. 构建流程 `tools/build.mjs`

1. 读取 `theme/site.config.json`、`theme/partials/*`；
2. 读取 `content/translations/` 全部译文、`page-overrides/` 页面覆盖与 `raw/units.json` 清单；若有可译单元缺译文，严格模式下直接报错退出（`--partial` 用于预览回退英文）；
3. 复制 `raw/assets/` 与 `theme/assets/` 到 `site/assets/`；
4. 对每个 `raw/pages/*.html`：
   - **若该页存在有效页面覆盖**：直接使用 `page-overrides` 中的正文 HTML（已是成品相对路径、已含新增段落/图片）；仅清理旧搜索框并在第一个 `.container` 内注入本地搜索框；不再执行逐条译文替换（因此页面覆盖与该页的共享译文相互独立）；
   - **否则走自动译文路径**：用 cheerio 解析 `#body-wrapper`，按与原站抽取完全相同的规则遍历叶子块级元素，以 `sha1(innerHTML)` 查译文并替换；替换零散文本节点（`ui-strings.json`，以及模板级的 `Modified` → `最后修改`）；注入本地搜索框（索引页替换原 AJAX 搜索框，其余页面顶部插入）；重写链接与资源路径（相对路径、失效预览图占位、原站死链修复）；
   - 计算标题/描述/关键词（模板来自 `theme/site.config.json`）；
   - 用 `theme/layout.html` + partials 渲染整页，写入 `site/.../index.html`；
5. 生成 `site/assets/site/search-index.js`；
6. 复制 `studio/` → `site/studio/`，并由 `tools/make-studio-data.mjs` 生成 `site/studio/data/{index,units,rules,ui}.json`；
7. 写 `raw/build-report.json`（替换数量、未匹配单元、缺失资源、未译提示）。

`site/` 不需要手工修改。主题、译文或源数据变化后重新执行 `node tools/build.mjs` 即可。

## 4. 双语翻译工作台 `studio/`（无后端）

`studio/` 是纯静态 ESM 应用，构建后位于 `site/studio/`，也可以用 `node tools/serve.mjs` 后访问 <http://127.0.0.1:8080/studio/>。

- **数据加载**：启动时 `fetch('./data/index.json')` 等 4 个 JSON（页面清单、4678 个单元、82 条 UI 文本、术语/标签规则）。
- **编辑**：每个单元显示英文原文（渲染）、中文预览（渲染）与分段编辑器。分段编辑器把 HTML 拆成「不可编辑的标签/受保护标识符块」和「可编辑文字片段」；`studio/lib/unit-tools.mjs` 的 `protectHtml()` 用于确定哪些片段锁定（`<kbd>` 内容、标记名 span、实体名链接、snake_case / CamelCase / 全大写标识符、路径等）。高级模式可直接编辑整段 HTML。
- **页面编辑模式（WYSIWYG）**：每个页面标题行可切换到「页面编辑模式」。工作台拉取该页已构建的 `site/.../index.html`，把正文放入一个 `iframe`（`<base href>` 指向该页输出目录 + 复用构建页面的样式表），在真实页面样式里逐段 `contenteditable` 编辑。叶子块（`p/li/h2-h6/td/th/…`）以及新增的 `.custom-figure` 都是可编辑块；`<kbd>`、`<code>`、`<img>` 设为不可编辑，`<a>` 点击被拦截。悬停/聚焦块时显示浮动工具条：`＋段落`、`＋图片`、`↑/↓ 同层移动`、`删除`。回车被替换为 `<br>`；粘贴按纯文本插入。上传图片默认转为 data URL 内嵌（≤8 MB），也可填图片 URL；新增段落/图片使用 `.custom-paragraph` / `.custom-figure`，样式定义在 `theme/assets/zh.css`。序列化时剥离所有编辑器属性，只保留内容 HTML，存入 `page-overrides/<pageKey>.json`；`html: null` 表示恢复自动译文。页面覆盖在下次构建时生效。
- **实时校验**：`studio/lib/unit-tools.mjs` 的 `validateUnit()` 与 `tools/check-translations.mjs` 共用同一份实现（浏览器与 Node 均可运行），检查 HTML 标签顺序、受保护标识符、术语库首选/禁用译法、标签词典与空译文。
- **无后端持久化**（三种方式并存）：
  1. **localStorage 草稿**：每次修改后自动保存 `{dirty, uiDirty, pageDirty}`，刷新/误关可恢复；顶部「丢弃修改」清空。
  2. **File System Access API（推荐）**：`showDirectoryPicker()` 选择仓库根目录或 `content/translations/`，保存时读取原 JSON、合并改动后的单元、写回磁盘（`shared.json` / `pages/**.json` / `ui-strings.json` / `page-overrides/**.json`）；目录句柄保存在 IndexedDB，下次可重新授权。需要 Chromium 桌面浏览器与安全上下文（`http://127.0.0.1` 或 HTTPS）。
  3. **导出更改 ZIP**：`studio/lib/zip-store.mjs` 在浏览器内生成无压缩 ZIP（仅包含改动过的完整 JSON 文件与 `_IMPORT.txt` 说明），解压覆盖 `content/translations/` 即可；适用于 Firefox/Safari、直接双击 `file://` 打开或不想授权目录的场景。页面覆盖会导出到 `page-overrides/`。
- **保存后必须重建**：工作台数据是构建时快照，写回 JSON 后需运行 `node tools/check-translations.mjs && node tools/build.mjs`，再刷新工作台/站点。界面状态栏与帮助中都有提示。
- **安全/稳健**：预览渲染会移除脚本、iframe、事件属性与 `javascript:` 链接；草稿损坏不影响加载；遇到无效 JSON、目录选错、写入失败均有 toast 提示且不会清空草稿。

`studio/` 还包含 `package.json`（`"type":"module"`）以便 Node 测试直接导入；浏览器端不依赖它。`studio/lib/zip-store.mjs` 与 `unit-tools.mjs` 均无第三方依赖。

## 5. 校验体系

| 命令 | 作用 |
| --- | --- |
| `node tools/check-translations.mjs [--verbose]` | 校验 `content/translations/` 全部 4678 个单元 + 82 条 UI 文本 + `page-overrides/` 覆盖文件（JSON 合法、`page` 字段、`html` 为字符串或 null、无 `⟦⟧` 残留）：缺译/多余 key、`src` 漂移、HTML 标签、受保护标识符、术语库与标签词典；输出 `raw/translation-check.json` 与 `raw/translation-check-report.txt` |
| `node tools/verify-site.mjs` | 校验生成的 `site/`（不含 studio）：断链、根绝对路径、残留 `⟦⟧`、`lang`/标题、搜索索引目标；输出 `raw/site-verify.json` |
| `node tools/english-audit.mjs` | 列出成品中仍为纯英文的文本节点（复核是否为应保留的标识符/专名） |
| `npm run all` | 依次执行译文校验 → 构建 → 成品校验 |
| `node tools/make-studio-data.mjs` | 单独重建工作台数据（`site/studio/data/`），通常由 build 自动调用 |
| `node tools/test-studio.mjs` | 用 jsdom + 模拟目录句柄测试工作台（加载、分段编辑、高级 HTML 校验、搜索、FSA 保存、零散文本、丢弃、页面编辑模式新增段落/图片并写入 page-overrides）；需先 build |

## 6. 目录总览

```
.
├─ .github/workflows/         CI：main 推送后校验/构建并强制更新 deployment 分支
├─ content/translations/     译文源（可人工编辑）
├─ docs/                     架构、翻译工作台、主题维护文档
├─ glossary/                 术语库与标签词典
├─ raw/                      原站快照、抽取清单、构建与校验报告
├─ site/                     构建产物（含 studio/ 工作台）
├─ studio/                   ★ 双语翻译工作台源文件
├─ theme/                    ★ 统一模板与主题资源
├─ tools/                    抽取、校验、构建、服务脚本
├─ deploy-extra/             （可选）合并进 deployment 根目录的额外文件，如 CNAME
├─ theme/site.config.json    站点配置
├─ package.json / package-lock.json
├─ README.md                 （由仓库维护者维护，未在本次重构中改动）
└─ .gitignore
```

分支与部署（`main` = 完整项目 + 预构建站点；`deployment` = 仅纯阅读站点）见 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 7. 常见维护任务

| 任务 | 操作 |
| --- | --- |
| 改一条译文 | 逐条模式用工作台；或直接编辑 `content/translations/` 中对应 JSON，然后 `npm run check && npm run build` |
| 页面整页改写 / 增删段落与图片 | 工作台页面标题行「页面编辑模式」→ 改完保存 → `node tools/check-translations.mjs && node tools/build.mjs`；或在 `content/translations/page-overrides/` 编辑/删除对应 JSON（`"html": null` 恢复自动译文） |
| 改导航 / 页脚 / 整体布局 | 只改 `theme/` 下对应文件或 `theme/site.config.json`，然后 `node tools/build.mjs` |
| 改专题中文名 | 改 `theme/site.config.json` → `guides` |
| 增加/修改术语 | 改 `glossary/glossary.json` 或 `glossary/labels.zh.json`，执行 `node tools/gen-glossary-doc.mjs`、`node tools/check-translations.mjs`、`node tools/build.mjs` |
| 原站更新 | 重新 `node tools/crawl.mjs` → `node tools/extract-units.mjs` → 在 `check-translations` / studio 中处理新增或变更的单元 → `build` |
| 只预览站点 | `node tools/serve.mjs`（默认 <http://127.0.0.1:8080/>；工作台在 `/studio/`） |
