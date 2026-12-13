# 依赖安全审计记录

审计日期：2026-10-11（Asia/Shanghai）
分支：`fix/login-comments-integration`

## 处理结果

- `sharp`：`0.35.4` → `0.35.5`，修复已知高危版本范围。
- `source-map-js`：通过 pnpm override 固定为 `1.2.2`，修复 PostCSS/Vite 工具链中的高危版本。
- `cookie`：通过 pnpm override 固定为 `0.7.2`，修复 SvelteKit 传递依赖中的低危版本；API 兼容性通过类型、构建和测试验证。
- `katex`：通过 pnpm override 统一为直接依赖已有的 `0.18.9`，覆盖 Mermaid、remark-math 和 rehype-katex 的旧传递版本。
- `esbuild`：仅将 Drizzle Kit 的旧 `@esbuild-kit/core-utils` 子依赖从 `0.18.20` 定向替换为 `0.25.12`；Vite 和 tsx 继续使用 `0.28.2`，没有覆盖整个工具链。

## 审计结果

`pnpm audit --json`：

```text
info 0 · low 0 · moderate 0 · high 0 · critical 0
```

依赖树确认不再包含 `sharp@0.35.4`、`source-map-js@1.2.1`、`cookie@0.6.0`、`katex@0.16.47` 或 `esbuild@0.18.20`。

## 验证

- `pnpm check`：通过，0 错误、0 警告。
- `pnpm lint`：通过。
- `pnpm test:unit`：34 个文件、99 项通过。
- `pnpm vitest run tests/unit/media-http.test.ts tests/unit/markdown.test.ts`：12 项通过。
- `sharp` 实际转换测试：4×4 PNG → 2×2 WebP 成功，运行版本 `0.35.5`。
- `pnpm build`：通过，KaTeX 字体、Markdown 预览和 Mermaid 相关产物正常生成。
- Docker Web build：通过。
- Docker Web healthcheck：`personal-site-web` healthy。
- 5181 HTTP：`/` 返回 200，`/articles` 返回 200；未认证的 `/workspace` 返回 303，符合登录保护。
- 浏览器复核：已登录的 `/workspace/settings` 正常渲染，公开站主题与后台固定编辑室样式隔离。
- `git diff --check`：通过。

## 限制

本次没有运行需要独立测试数据库的完整集成测试套件，也没有升级 SvelteKit、Drizzle Kit 或 Mermaid 主版本。`@esbuild-kit/core-utils` 和 `@esbuild-kit/esm-loader` 仍被 Drizzle Kit 依赖声明为弃用传递包，但其使用的 esbuild 已替换为修复版本；后续可在上游移除这组包后再清理 override。
