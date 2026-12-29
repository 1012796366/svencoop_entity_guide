# 文档索引

- [架构说明](ARCHITECTURE.md)：数据流、目录职责、构建流程、无后端工作台的持久化与校验体系。
- [人工翻译 / 校对指南](TRANSLATION.md)：如何启动并使用双语翻译工作台、保存到磁盘或导出 ZIP、手动编辑 JSON、术语库维护、新增原文后的流程与 FAQ。
- [主题与布局维护指南](THEMING.md)：`theme/` 的模板语法、变量、`site.config.json` 字段、常见布局修改示例。
- [分支与部署模型](DEPLOYMENT.md)：`main`（完整源码 + 可读 `site/`）与 `deployment`（纯电子书产物）的分工、GitHub Actions 自动构建与 Pages 设置。
- [历史译者备注](translator-notes/)：旧批次翻译时记录的术语/校验/原文异常案例（已按新工作流整合）。

## 常用命令速查

```bash
node tools/serve.mjs                 # 预览站点；工作台在 http://127.0.0.1:8080/studio/
node tools/check-translations.mjs    # 校验 content/translations/
node tools/build.mjs                 # 重新生成 site/（含工作台数据）
node tools/verify-site.mjs           # 校验成品站点
node tools/make-studio-data.mjs      # 仅重建工作台数据
node tools/extract-units.mjs         # 原文单元清单（raw/units.json 等）
node tools/test-studio.mjs           # 工作台交互集成测试（jsdom）
npm run all                          # 校验译文 → 构建 → 校验成品
```
