# 公开文章目录锚点验证

状态：已验证。范围：公开文章详情页的 h2/h3 目录锚点分配。

## 问题证据

目录和正文分别从同一份 Markdown HTML 生成 ID。旧分配器只按标题文本计数：`Intro 2` 会与第二个 `Intro` 生成相同的 `intro-2`；空标题仍可能保留已有 ID，随后与非空标题冲突。渲染器为 h1/h4 等级保留的 ID 也可能与目录 slug 相撞。

## 修改与验收

- `src/lib/components/public/reading-context.ts` 使用共享分配器，同时保证不同 slug 的碰撞、重复标题和非目录标题既有 ID 不重复。
- 空 h2/h3 不进入目录，也会移除其既有锚点，避免占用或重复目标。
- `tests/unit/public/reading-context.test.ts` 覆盖重复标题、slug 碰撞、中文标题、空标题和跨级标题既有 ID。
- 普通标题和重复标题的现有 slug 规则保持兼容；未修改页面样式、字体、内容数据、权限或 URL 路由。

验证证据：

- 初始修复回归用例为 4 项失败；审查补充的 3 项既有 ID 边界回归随后失败；最终目录测试 10 项通过。
- 保留式全量单元验证：59 个文件、251 项通过；Svelte 检查 0 errors / 0 warnings；`pnpm lint` 和 `git diff --check` 通过。
- Docker `build web`、`up -d --wait web` 完成；Web/DB healthcheck 正常，公开文章 HTTP 200。
- Playwright 桌面 1440×900 与移动 375×844：可见目录各 13 个链接，正文 13 个唯一 ID，链接均能匹配正文锚点；点击目录链接可更新 URL hash；控制台无 warning/error，页面无横向溢出。

不在本轮范围：数据库、内容数据、公共字体、其他页面视觉、生产发布和外部服务配置。
