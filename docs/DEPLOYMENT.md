# 分支与部署模型（main / deployment）

## 结论：这样分是合理的

这是静态文档站点常见的 **源码分支 + 纯产物分支** 模式：

| 分支 | 内容 | 给谁用 |
| --- | --- | --- |
| `main` | 完整项目：`raw/` 原文快照、`content/translations/` 可编辑译文源、`theme/` 统一模板、`studio/` 翻译工作台、`tools/`、`glossary/`、`docs/`，以及已构建好的 `site/`（含 `site/studio/`） | 贡献者 / 译者 / 维护者；克隆后既能继续翻译（改源数据、用工作台），也能直接打开 `site/index.html` 或 `node tools/serve.mjs` 当电子书读 |
| `deployment` | **只包含纯阅读站点**：`site/` 的构建产物放在分支根目录（`index.html`、`about/`、`entity-guide/`、`assets/` 等），**不包含** `studio/`、`raw/`、`content/`、`tools/`、`theme/`、`docs/` | GitHub Pages / 在线阅读用户；克隆这个分支只能看到网页 |

优点：

1. **贡献者体验与读者体验分离**：`main` 可以随便放构建脚本、测试、译文源；`deployment` 干净，Pages 直接从根目录发布。
2. **部署分支不会因历史膨胀**：`deployment` 每次由 CI 以孤儿提交（orphan，无父提交）强制推送，始终只有一个提交，体积就是当前站点大小（约 15–20 MB，不含工作台数据）。
3. **main 中的预构建 `site/` 可直接离线阅读**：即使不跑 Node，克隆后也能阅读 `site/index.html`。CI 会检查 `main` 的 `site/` 与源码重建结果是否一致，防止漂移。
4. **纯阅读站点不暴露翻译工作台和译文编辑源数据**：`deployment` 里没有 `studio/` 和 `content/translations/`，读者克隆后只能读网页。

> 如果你更希望 `main` 也不保留 `site/`（只留源码），也是可行变体：那样贡献者必须 `npm install && npm run build` 才能阅读。当前选择保留预构建 `site/`，因为它满足「克隆下来就能当电子书读」，代价是提交时需一起提交重建后的 `site/`（CI 会提醒/检查）。

## 自动化流程

工作流：[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)

- **触发**：推送到 `main`，或手动 `workflow_dispatch`
- **步骤**：
  1. `npm ci`
  2. `node tools/check-translations.mjs`（译文/覆盖文件校验）
  3. `node tools/build.mjs`（从源码重建 `site/`）
  4. `node tools/verify-site.mjs`（断链/资源/搜索索引）
  5. 检查 `main` 里提交的 `site/` 是否与重建结果一致（不一致则失败，提示你在本地运行 `node tools/build.mjs` 并提交）
  6. `node tools/test-studio.mjs`（jsdom 工作台回归）
  7. `node tools/make-deployment.mjs`（生成 `dist/deployment/`：复制 `site/` 但排除 `studio/`，加 `.nojekyll`，可合并 `deploy-extra/`）
  8. 在 `dist/deployment/` 新建孤儿 Git 仓库，提交后以 `--force` 推送到 `deployment` 分支（使用 `GITHUB_TOKEN`）
- **权限**：workflow 顶部 `permissions: contents: write`，用来推送 `deployment` 分支；若仓库/组织限制了 `GITHUB_TOKEN` 写入，请到 Settings → Actions → General → Workflow permissions 允许读写，或使用自己的 PAT/Deploy Key。
- **注意**：由 `GITHUB_TOKEN` 推送到 `deployment` 不会再递归触发本 workflow（只有 `main` 的 push 才触发）。

### 一次性设置

1. 把本地 `main` 与 `deployment` 推到远端（首次）：
   ```bash
   git push origin main
   git push origin deployment
   ```
   之后 `deployment` 只由 CI 更新，**不要手工往它提交**。
2. 打开 GitHub 仓库 **Settings → Pages**：
   - Source 选择 **Deploy from a branch**
   - Branch 选择 **`deployment`**，目录 **`/ (root)`**，保存。
3. 之后每次推送 `main`，CI 会自动重建并覆盖 `deployment`，Pages 随之更新；推 `deployment` 本身不触发构建。
4. 如果仓库已有自己的监控/构建在监听 `main` 并生成 `deployment`，二选一即可：要么使用本仓库的 workflow（删掉旧监控），要么保留旧监控并删除 `.github/workflows/deploy.yml`；两者同时跑会互相覆盖 `deployment`。

## 本地生成 deployment 内容（预览/手动发布）

```bash
node tools/build.mjs                    # 先构建 site/
node tools/make-deployment.mjs          # 生成 dist/deployment/（不含 studio/）
```

`dist/deployment/` 与 `deployment` 分支内容一致，可用任意静态服务器预览（例如 `cd dist/deployment && python -m http.server 8080`，或 `npx serve dist/deployment`）。

### 自定义域名 / robots.txt / 额外文件

在仓库根目录建 `deploy-extra/`，把希望随部署上线的文件放进去（如 `CNAME`、`robots.txt`、自定义 `404.html`），`make-deployment.mjs` 会把它合并到部署根目录。该目录不在 `site/` 内，因此不会影响 `main` 的 ebook 预览。

### 部署分支包含 / 不包含

**包含**：`index.html`、`about/`、`entity-guide/`（314 个实体页 + 11 篇指南 + 索引）、`assets/`（CSS/JS/字体/图片/音效/搜索索引）、`.nojekyll`、`deploy-extra/` 中的文件。

**不包含**：`studio/`（翻译工作台及其 3 MB+ 数据包）、`raw/`、`content/`、`glossary/`、`tools/`、`theme/`、`docs/`、`node_modules/`、测试与脚本。

> 在线读者只需要阅读站点；翻译工作台仍在 `main` 的 `site/studio/`，克隆仓库后 `node tools/serve.mjs` 访问 `/studio/` 即可使用。如果你希望在线部署里也带上工作台（只读浏览，保存仍需本地目录授权），可以把 `tools/make-deployment.mjs` 里的 `studio` 过滤去掉，或把 `site/studio` 复制进 `deploy-extra/` 并在 workflow 中调整。

## 先在本地创建好 deployment 分支

本仓库已经用孤儿提交创建了本地 `deployment` 分支（内容由 `node tools/make-deployment.mjs` 生成），与 `main` 互不干扰：

```bash
git checkout deployment      # 只会看到纯电子书网站
git checkout main            # 回到完整项目
```

检查 deployment 分支内容：

```bash
git ls-tree --name-only deployment
# .nojekyll  about  assets  entity-guide  index.html
```

`deployment` 分支不包含 `studio/` 与任何源文件；每次 CI 或手动运行 `make-deployment` 后更新。修改 `main` 不会自动改 `deployment`（要等 CI 或你手动更新）。

## 为什么不建议反过来（main 纯产物 + deployment 全源码）

- `main` 是默认分支，克隆者默认看到全部源码才方便翻译、提 PR；纯产物分支当默认分支会让贡献者困惑。
- 监控/Pages 通常只应对纯产物做部署，避免把 `node_modules`、测试、译文源暴露给部署环境，也避免构建产物和源码混在一起。

## 常见问题

| 问题 | 解决 |
| --- | --- |
| 推送 main 后 workflow 失败在 "committed site/ is up to date" | 本地运行 `node tools/build.mjs`（或 `npm run all`）后把更新的 `site/` 一起提交再推 |
| Pages 仍是旧页面 | 确认 Pages 源是 `deployment` 分支 `/ (root)`；Actions 是否成功；首次需先有 `deployment` 分支（本地已建，推送一次或用 workflow） |
| `deployment` 里找不到 `/studio/` | 设计如此：工作台只在 `main` 的 `site/studio/`；需要在线工作台请参考上文调整 |
| 想临时手动更新 `deployment` | `node tools/make-deployment.mjs`，然后在 `dist/deployment` 建临时 git 仓库并强制推送到 `deployment`；或直接推 `main` 让 CI 构建（推荐） |
