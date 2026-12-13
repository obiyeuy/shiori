# 本地字体交付验收

## 范围与条件

- 目标服务：Docker `personal-site-web`，`http://localhost:5181`。
- 验收时间：2026-10-11。
- 浏览器：本机 Google Chrome headless，新的持久化上下文；桌面视口 `1440×1000`，移动视口 `375×1000`。
- 页面：`/`、`/articles`、`/articles/azure-students-3x-ui-guide`、`/workspace/content`，以及一个已有内容的真实 `/workspace/content/<id>/edit` 编辑器路由。
- 浏览器脚本阻断 `https://fonts.googleapis.com/` 和 `https://fonts.gstatic.com/`，同时监听资源请求、字体响应、page error、request failure 和页面横向溢出。
- 工作台页面使用现有登录会话；脚本只登录和读取页面，不提交编辑器表单、不改文章或草稿内容。

## 本地化内容

`src/lib/components/ui/tokens.css` 已删除 Google Fonts `@import`，并增加本地 `@font-face`：

- `LXGWWenKai-Regular.woff2`、`LXGWWenKai-Medium.woff2`
- `DM-Mono-400.woff2`、`DM-Mono-500.woff2`
- `JetBrains-Mono-400.woff2`、`JetBrains-Mono-500.woff2`、`JetBrains-Mono-600.woff2`
- `Space-Grotesk-500.woff2`、`Space-Grotesk-600.woff2`、`Space-Grotesk-700.woff2`

原始 LXGW WenKai TTF 仍保留为回退资源。LXGW 的 `static/fonts/OFL.txt` 附加许可允许将修改版本转换为 WOFF/WOFF2，仅用于 Web 字体交付；三套英文字体各自的 OFL 文本也随资源保留。

转换验收对每个 TTF/WOFF2 配对比较了 glyph 数量、cmap 映射和 `unitsPerEm`，结果一致。抽样记录如下：

| 字体 | TTF glyph/cmap | WOFF2 glyph/cmap | 结果 |
| --- | ---: | ---: | --- |
| DM Mono 400 | 383 / 381 | 383 / 381 | 一致 |
| JetBrains Mono 400 | 1167 / 976 | 1167 / 976 | 一致 |
| Space Grotesk 500 | 818 / 735 | 818 / 735 | 一致 |

## 实际浏览器结果

所有五个页面、两个视口均返回 HTTP 200，`pageerror` 和 `console` error 均为 0，页面 `scrollWidth` 没有超过 `innerWidth`。请求中没有 `fonts.googleapis.com` 或 `fonts.gstatic.com`。公开页面还会启动音乐流；隔离浏览器上下文关闭时该流可能报告预期的 `net::ERR_ABORTED`，与字体加载无关；本地字体请求没有失败。

公开文章详情页冷缓存实际请求：

| 资源 | transferSize |
| --- | ---: |
| LXGW WenKai Regular WOFF2 | 8,016,876 B |
| LXGW WenKai Medium WOFF2 | 8,951,812 B |
| JetBrains Mono 400 WOFF2 | 38,264 B |
| JetBrains Mono 500 WOFF2 | 39,108 B |
| DM Mono 400 WOFF2 | 19,372 B |
| 合计 | 17,065,432 B |

工作台内容列表和编辑器只请求 `localhost` 下的本地 WOFF2；页面没有第三方字体请求。编辑器样本中，`font-family: "JetBrains Mono", "DM Mono", "LXGW WenKai", monospace` 的中文占位符由 Chrome 的 `LXGW WenKai` 实际承载，英文和数字由 `JetBrains Mono` 承载。正文、标题和导航的实际平台字体分别为 `LXGW WenKai` / `LXGW WenKai Medium`。

验收输出保存在 `.local/verification/2026-10-11-local-fonts/`，其中 `results.json` 记录了每个页面的请求、字体平台信息、错误和布局结果，PNG 是对应页面及中文代码样本截图。

## 验证命令

- `pnpm check`：通过，0 errors、0 warnings。
- `pnpm lint`：通过。
- `pnpm test:unit`：35 个文件、113 个测试通过。
- `TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test pnpm test:integration -- tests/integration/public-browser.test.ts`：1 个文件、6 个测试通过。
- `git diff --check`：通过。
- Docker `build web` 与 `up -d --wait web`：通过。
- `personal-site-web`：healthy。
- `curl http://127.0.0.1:5181/articles`：HTTP 200。

本轮没有重新运行完整集成套件；字体专项使用独立 Chrome 验收覆盖了公开页面、工作台内容列表和真实编辑器路由。没有测量 LCP，也没有据此宣称 LCP 改善。构建 manifest 仍包含编辑器、KaTeX 和 Mermaid 的潜在产物，因此本报告只记录采样页面实际未触发这些外部字体/资源请求，不推断所有路由都已从构建中移除。
