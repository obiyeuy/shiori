# 移动端页脚与固定音乐播放器间距验证

状态：本轮验证记录。范围仅限公开页面 `PublicLayout.svelte` 的移动端页脚底部间距、直接相关 CSS 级联回归，以及 Docker 网站验收证据。

## 范围与验收标准

- 移动端页脚在固定迷你播放器和 `safe-area-inset-bottom` 下方保留可读、可操作的底部余量。
- 滚动到页面底部后，页脚导航和版权文本不被播放器遮挡，且可获得焦点并操作。
- 桌面端页脚间距保持原值；本轮不改变字体、播放器播放行为、导航链接、权限或其他页面。
- 回归验证必须按 CSS 最终级联计算 `padding-bottom`，不能只断言目标字符串存在。

## 当前根因证据

`PublicLayout.svelte` 的 `max-width:760px` 规则先声明了播放器余量，后续 `.footer-inner` 的 `padding` 简写会覆盖 `padding-bottom`。工作树中已有的目标差异将后续简写改为同时保留 `calc(110px + env(safe-area-inset-bottom))`；本轮只保留该既有差异并新增最终级联回归。

## 验证结果

- `node scripts/verify-retained.mjs --tests tests/unit/public-footer-spacing.test.ts tests/unit/public-layout.test.ts`：通过，Svelte 检查 0 errors / 0 warnings，2 个文件、11 个测试通过。
- 新增回归使用 Svelte CSS AST 遍历所有适用媒体规则，在 320、375、480、760px 计算 `padding` 简写与 `padding-bottom` 的最终级联；工作树最终值为 `calc(110px + env(safe-area-inset-bottom))`，对 `HEAD` 基线的红测得到 `22px`。761px 与 1440px 仍为桌面 `24px`；播放器移动规则仍为 `position:fixed` 且底部使用 `calc(10px + env(safe-area-inset-bottom))`。
- `node scripts/verify-retained.mjs --build`：通过，Svelte 检查 0 errors / 0 warnings，生产构建完成。保留产物：`.local/verification/2026-10-13T05-14-05.345Z-6da363df`。
- `pnpm lint`：通过。
- `git diff --check`：通过。
- 全量单元套件通过：保留式入口 `node scripts/verify-retained.mjs --tests <59 个 tests/unit 文件>` 为 59 个文件、240 个测试通过。
- Docker 已按显式顺序执行：`docker compose ... --profile web build web` 和 `docker compose ... --profile web up -d --wait web`。镜像 digest：`sha256:0ff84b341db53aa5ce6d58f6dc6e672d3d89947f4b217dfd80e57b22062d83f3`；`personal-site-web` 和 `personal-site-db` 均为 `running / healthy`。
- 通过 `curl` 核对 `http://localhost:5181/`、`/articles`、`/notes`、`/projects`、`/about` 均为 HTTP 200；部署产出的 `PublicLayout` CSS 最终移动级联同样解析为 `calc(110px + env(safe-area-inset-bottom))`。
- `PublicLayout.svelte` 的既有工作树差异只有移动页脚这一行；本轮未改动字体、播放器、导航、权限或其他页面。公共字体仍由 `src/lib/components/ui/tokens.css` 提供本地 `LXGW WenKai`。

一次先执行的普通 `pnpm test:unit` 也返回 59 个文件、236 个测试通过，但其中 `tests/unit/media-http.test.ts` 的 `afterEach` 会 unlink 运行时临时文件；这次调用没有走保留入口，属于本轮执行偏差，不能作为防删除合规验证。之后的全量和专项测试均改用 `verify-retained.mjs`。

## 未完成验收

父会话此前访问 `localhost:5181` 的浏览器工具被明确拒绝，且本轮没有用户重新授权。因此没有再次尝试替代浏览器、CDP 或 CLI 绕过，也没有用旧截图宣称桌面/移动端视觉验收完成。静态级联、构建、容器 healthcheck 和 HTTP 已完成；桌面/移动浏览器滚动到底部后页脚导航与版权的实际可读、可操作效果仍待用户重新授权浏览器后验收。

