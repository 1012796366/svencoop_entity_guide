# 主题与布局维护指南

站点所有页面的外壳（`<head>`、顶部导航、页脚、移动端菜单、搜索框、脚本）只在 `theme/` 定义一次，`tools/build.mjs` 负责把每页的正文内容填进 `theme/layout.html`，输出到 `site/`。**改布局只改 `theme/`；不要改生成的 `site/*.html`（重新构建会被覆盖）。**

---

## 一、目录

```
theme/
├─ layout.html            整页骨架
├─ partials/
│  ├─ head.html           <head> 内容（meta / 样式 / canonical）
│  ├─ header.html         顶部栏（logo + 导航容器 + 移动汉堡）
│  ├─ nav.html            导航列表模板（桌面/移动共用）
│  ├─ mobile-menu.html    移动端抽屉
│  ├─ footer.html         页脚
│  ├─ scripts.html        页面底部脚本
│  └─ search-box.html     站内搜索框
├─ assets/
│  ├─ zh.css              中文排版与搜索/页脚补充样式
│  ├─ search-local.js     纯前端本地搜索
│  └─ no-preview.svg      缺失预览图占位（原站 176 个实体页图片失效）
└─ site.config.json       站点级配置（导航、专题名、标题/描述模板、样式脚本清单、页脚说明）
```

`theme/assets/*` 构建时复制到 `site/assets/site/`，因此 CSS 里引用主题资源请用相对 `assets/site/…` 的路径（与当前站点一致）。原始主题 CSS/JS/字体来自 `raw/assets/`，被复制到 `site/assets/`，路径保持原样。

---

## 二、模板语法（`tools/lib/template.mjs`）

极简 Mustache 风格，无第三方依赖：

| 语法 | 含义 |
| --- | --- |
| `{{var}}` | 取值并做 HTML 转义（`& < > " '`）；支持 `{{a.b}}` 点路径 |
| `{{{var}}}` | 原样插入 HTML（用于 `content`、`desktopNav`、`footerNote` 等渲染好的片段） |
| `{{#if cond}}…{{else}}…{{/if}}` | 条件；数组/对象非空为真 |
| `{{#unless cond}}…{{/unless}}` | 条件取反 |
| `{{#each list}}…{{/each}}` | 遍历数组（`this` 为当前项，`@index` 为序号）或对象（`this`/`value`、`key`、`@key`、`@index`）。内层可访问外层变量（作用域栈） |
| `{{> partialName}}` | 引入 `theme/partials/<partialName>.html` |
| `{{! 注释 }}` | 不输出 |

`theme/partials/nav.html` 是嵌套循环的示例：`nav` 里的项可以有 `children`，在 `{{#each nav}}` 内使用 `{{#if children}}{{#each children}}…`。

> 不支持任意 JS 表达式/函数调用。需要新数据字段时，在 `tools/build.mjs` 的 `renderShell()` 里向模板 `data` 增加变量即可。

---

## 三、`theme/site.config.json` 字段

| 字段 | 说明 |
| --- | --- |
| `htmlLang` | `<html lang="…">`，默认 `zh-CN` |
| `canonicalOrigin` | 英文原文站点根地址（生成 canonical 与页脚「查看原文」链接） |
| `siteName`、`logoAlt`、`logoPath`、`faviconPath` | 站点名称与 logo/favicon（`logoPath` 相对 `assets/`） |
| `searchPlaceholder`、`searchAriaLabel` | 搜索框占位与无障碍标签 |
| `nav.home`、`nav.guide`、`nav.about` | 顶部导航中文文案 |
| `guides` | 专题指南列表 `{slug, title}`；决定下拉菜单顺序与中文名，也用于所有标题/描述模板的 `{guide}`、专题页面判定 |
| `titles.home/about/index/guide/entity` | `<title>` 模板；`guide`/`entity` 支持 `{guide}`、`{slug}` 占位 |
| `descriptions.*` | meta description 模板（实体/专题页实际还会用译文首段覆盖为更具体摘要） |
| `searchKeywords.entity/guide/other` | 站内搜索索引的 `k` 字段模板，占位 `{slug}` |
| `footerNote` | 页脚说明 HTML；占位 `{originalUrl}` 会替换为当前页英文原址 |
| `stylesheets` | 样式表清单，相对 `assets/`（如 `site/zh.css` 指向 `theme/assets/zh.css` 的产物） |
| `scripts` | 页面底部脚本清单（相对 `assets/`）；`search-index.js`、`search-local.js` 由 `scripts.html` 额外固定引入 |

修改 `guides` 的 `title` 会同时更新导航、面包屑元信息与工作台页面标签（需重新构建）。增删专题页面还需有对应的 `raw/pages/entity-guide/<slug>.html` 源文件。

---

## 四、`tools/build.mjs` 传入模板的变量

`renderShell()` 组装了如下数据：

| 变量 | 值 / 来源 |
| --- | --- |
| `htmlLang` | `config.htmlLang` |
| `bodyClass` | 固定的 ` header-fixed header-animated sticky-footer` |
| `title`、`description` | 当前页计算出的标题/描述（`theme/site.config.json` 模板 + 译文摘要） |
| `canonical` | `canonicalOrigin + 页面路由` |
| `prefix` | 相对站点根前缀：首页 `""`，一级页 `"../"`，实体/专题页 `"../../"` |
| `faviconUrl`、`logoUrl`、`logoAlt` | 拼接后的资源 URL 与站点配置 |
| `stylesheets` | `[{href}]`，已加 `{{prefix}}assets/` 前缀 |
| `scripts` | `[{src}]`，已加 `{{prefix}}assets/` 前缀 |
| `footerNote` | `config.footerNote` 替换 `{originalUrl}` 后的 HTML |
| `searchRootJson` | `JSON.stringify(prefix)`，供 `window.__SC_SEARCH_ROOT__` 使用 |
| `content` | 当前页翻译并重写链接后的 `#body-wrapper` 内部 HTML（由 `translateBody` 生成） |
| `desktopNav`、`mobileNav` | 先渲染 `partials/nav.html` 得到的导航 HTML（`navUlClass` 分别为 `""` 与 `"tree"`） |
| `searchPlaceholder`、`searchAriaLabel` | 站点配置文案（供 search-box partial） |

`layout.html` L.5 起的 `{{> header}}` 等引入的 partial 与主模板共享同一作用域。`search-box.html` 不直接被 layout 引用，而是由 `build.mjs` 在正文中注入（索引页替换原搜索框，其他页插入到正文容器顶部）。

新增页面级数据/配置时：
1. 在 `theme/site.config.json` 加配置项；
2. 在 `tools/build.mjs` 的 `renderShell()` 数据对象里读取并暴露给模板；
3. 在 partials/layout 中使用；样式放 `theme/assets/zh.css`。

---

## 五、常见布局修改示例

### 1. 改导航文案/顺序/专题名
编辑 `theme/site.config.json`：`nav.*`、`guides` 数组。无需改模板。
导航的 HTML 结构（激活态 class、嵌套 `<ul>`）在 `theme/partials/nav.html`。

### 2. 改页脚
编辑 `theme/partials/footer.html`（结构）或 `site.config.json` 的 `footerNote`（文案）。示例：添加一条备案/许可说明，直接在 `footer.html` 加 `<p>`。

### 3. 加一个 CSS 覆盖
在 `theme/assets/zh.css` 末尾追加规则即可（它已在 `stylesheets` 清单中，最后加载）。若新建 `theme/assets/foo.css`，把 `"site/foo.css"` 加入 `config.stylesheets`。
不要直接编辑 `raw/assets/` 下的原主题 CSS（升级/重抓会被覆盖），除非确实要改基础主题。

### 4. 改搜索框样式或文案
- 文案：`config.searchPlaceholder` / `config.searchAriaLabel`
- 结构：`theme/partials/search-box.html`
- 样式：`theme/assets/zh.css` 的 `.local-search-box` 部分；搜索逻辑在 `theme/assets/search-local.js`。

### 5. 改头部/底部脚本
- `<head>`：`theme/partials/head.html`
- `</body>` 前脚本：`theme/partials/scripts.html` 与 `config.scripts`（顺序即加载顺序）
- `window.__SC_SEARCH_ROOT__` 的赋值在 `layout.html` 中，依赖 `searchRootJson`；修改时保留它。

### 6. 改页面标题/描述格式
编辑 `theme/site.config.json` 的 `titles` / `descriptions`，占位符 `{guide}`、`{slug}`。专项摘要（实体简介、专题首段）由 `build.mjs` 从译文里提取，逻辑无需改。

### 7. 改 EN/原文入口
`footerNote` 中的 `{originalUrl}` 会被替换为 `canonicalOrigin + route`。若想改链接文案/位置，改 `theme/partials/footer.html` 或整个 `footerNote`。

### 8. 页面编辑模式新增的段落 / 图片样式

页面编辑模式允许逐页插入 `<p class="custom-paragraph">…</p>` 与 `<figure class="custom-figure"><img …><figcaption>…</figcaption></figure>`。它们的样式在 `theme/assets/zh.css` 的「页面编辑器新增的段落 / 图片块」一节（`.custom-paragraph`、`.custom-figure`、`.custom-figure img`、`.custom-figure figcaption`），改这里会同时作用于成品页与工作台内的页面编辑 iframe（iframe 会加载构建页面使用的样式表，其中已包含构建后的 `zh.css`）。

页面覆盖文件（`content/translations/page-overrides/**.json`）中的正文 HTML 已经是**成品相对路径**（由工作台从已构建页面中提取/编辑后保存），`build.mjs` 不再对它做链接重写，只会清理搜索框并重新注入站内搜索框；图片既可以是页面相对路径，也可以是 `https://` 地址或 data URL。因此若手动编辑 `page-overrides`，请使用与成品页面相同深度的相对路径。

---

## 六、构建与校验

```bash
node tools/build.mjs          # 生成 site/（同时复制 studio 并生成 site/studio/data）
node tools/verify-site.mjs    # 检查 328 个指南页面的链接/路径/语言/标题/搜索索引
node tools/serve.mjs          # http://127.0.0.1:8080/ 预览
```

- `site/` 是构建产物；排版修改只保留在 `theme/`，`git diff` 里只需看 `theme/` 与重新生成的 `site/`。
- 如果新增了 `theme/assets/` 文件，记得确认 `build.mjs` 的 `cpSync(join(THEME, 'assets'), join(SITE, 'assets', 'site'))` 会把它复制过去（默认会复制整个目录）。
- `site/studio/` 由 `studio/` 复制生成；`site/studio/data/` 由 `tools/make-studio-data.mjs` 生成。修改工作台 UI 请改 `studio/` 源文件，不要改 `site/studio/`。
- 专题/实体页面的正文内容来自 `raw/pages/` 译文替换，不在主题里。正文区域的容器结构（`#start > #body-wrapper.section > .container.grid-lg`）由 `layout.html` 定义，主题 CSS 的原站规则依赖于这些选择器，若重命名请同步检查 `theme/assets/zh.css`。
- 主题不引用任何 CDN / 远程字体；离线可用。外部链接只有页脚徽章、原文链接和原文中本身的外链。
