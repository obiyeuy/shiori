# 工作台主题分离与编辑室视觉改造 Implementation Plan

> 评审修订：后台不再提供主题选择器或本地主题偏好。公开站品牌设置仍保存在 `site_settings.public_theme`，后台使用固定的编辑室界面；站点内容、评论、媒体和安全设置仍由同一套站点设置入口管理。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将公开站品牌主题与站长工作台主题彻底分离，并把工作台改造成更适合写作与发布的编辑室界面。

**Architecture:** 公开站主题由 `site_settings.public_theme` 提供默认品牌设置，公开布局继续负责访客本地明暗偏好；工作台使用固定的编辑室语义变量，不提供主题选择器或本地主题偏好。保留现有内容查询、编辑、发布和权限接口。

**Tech Stack:** Svelte 5、SvelteKit、PostgreSQL JSONB `site_settings`、原生 CSS、自有 LXGW WenKai 字体。

**Spec:** `docs/superpowers/specs/2026-10-11-workspace-editorial-studio-redesign.md`

## Global Constraints

- 公共页面的可见中文继续使用本地 `LXGW WenKai` 字体。
- 公开站品牌设置保存到 `site_settings.public_theme`；工作台不保存主题偏好。
- 公开站和工作台不共享主题色 CSS 自定义属性，不修改登录、会话、权限、发布事务和 Giscus 数据存储方式。
- 不新增图标依赖；交互控件保持至少 44px 高度并提供可见焦点状态。
- 不提交、推送、合并或清理与本任务无关的工作区修改。
- 页面修改后运行 `pnpm check`、`pnpm lint`、相关单元/集成测试，并按 AGENTS.md 更新 Docker Web 服务和浏览器验收。

## Review Focus

- 公开站通过客户端跳转到工作台后，公开色相不能污染工作台外观。
- 直接刷新工作台和切换浏览器时，工作台应使用同一套固定编辑室界面，不依赖公开站 `localStorage`。
- 旧数据库没有 `public_theme` 时，公开站仍使用紫色默认值，设置页不会出现空控件。
- 深色模式和 200% 字号下，工作台侧栏、状态文字、表单和焦点环仍有足够对比度。
- 移动端打开工作台主题设置时，不产生横向滚动或被底部安全区遮挡。

### Task 1: 主题 Token 与工作台偏好边界

**Files:**
- Modify: `src/lib/components/ui/tokens.css`
- Create: `src/lib/components/workspace/WorkspaceAppearance.svelte`
- Modify: `src/routes/workspace/+layout.svelte`
- Test: `tests/unit/workspace-theme.test.ts`

**Interfaces:**
- Consumes: 现有 CSS 变量、工作台 `children` snippet。
- Produces: `WorkspaceAppearance` 组件；工作台壳层上的 `data-workspace-theme` 与 `workspace-*` 变量；公开站变量保持兼容。

- [ ] **Step 1: Write the failing theme boundary test**

在 `tests/unit/workspace-theme.test.ts` 断言：

- 工作台布局包含 `data-workspace-theme` 和 `WorkspaceAppearance`。
- Token 文件包含 `--workspace-canvas`、`--workspace-sidebar`、`--workspace-accent`，并且工作台变量位于工作台选择器作用域内。
- 组件包含 `workspace-theme` 存储键以及“纸张编辑室”“石墨工作台”“夜间写作”三个选项。

- [ ] **Step 2: Run the focused test and verify it fails**

Run: `pnpm vitest run tests/unit/workspace-theme.test.ts`
Expected: FAIL because the new component and scoped variables do not exist.

- [ ] **Step 3: Implement scoped workspace theme**

在 `tokens.css` 增加工作台语义变量和三套主题值；在 `WorkspaceAppearance.svelte` 中使用 `onMount` 读取 `workspace-theme`，更新父级工作台壳层的 `data-workspace-theme`，提供三个至少 44px 高的选择按钮和 `aria-pressed`；在布局中为工作台根节点加 `data-workspace-theme`，并在侧栏底部放置组件。

- [ ] **Step 4: Run the focused test and type check**

Run: `pnpm vitest run tests/unit/workspace-theme.test.ts && pnpm check`
Expected: focused tests pass and `svelte-check` reports 0 errors and 0 warnings.

### Task 2: 公开站品牌主题设置

**Files:**
- Modify: `src/lib/server/workspace/identity.ts`
- Modify: `src/routes/(public)/+layout.server.ts`
- Modify: `src/routes/(public)/+layout.svelte`
- Modify: `src/lib/components/public/PublicLayout.svelte`
- Modify: `src/routes/workspace/settings/+page.server.ts`
- Modify: `src/routes/workspace/settings/+page.svelte`
- Modify: `src/lib/server/workspace/service.ts`
- Test: `tests/unit/public/personal-space.test.ts`
- Test: `tests/integration/workspace-actions.test.ts`

**Interfaces:**
- Consumes: 现有 `siteIdentity`、`saveSettings` 和 `site_settings` JSONB。
- Produces: `identity.publicTheme` 默认 `{accent:'purple',hue:275,mode:'system',sceneBackground:true}`；设置页可保存主题；公开布局接收默认主题而不改变现有访客本地偏好。

- [ ] **Step 1: Add failing persistence and fallback tests**

增加测试覆盖：

- `siteIdentity` 没有 `public_theme` 时返回紫色默认主题。
- `siteIdentity` 读取合法主题时返回保存的预设和色相。
- `WorkspaceService.saveSettings` 保存 `public_theme`，非法色相和非法预设被拒绝。

- [ ] **Step 2: Run focused tests and verify they fail**

Run: `pnpm vitest run tests/unit/public/personal-space.test.ts tests/integration/workspace-actions.test.ts`
Expected: new assertions fail because identity 和 saveSettings 尚未处理 `public_theme`。

- [ ] **Step 3: Implement validated public theme settings**

在服务端用 Zod 校验 `accent`、`hue`、`mode` 和 `sceneBackground`，写入 `site_settings`；身份读取对旧数据库提供默认值。设置页新增“公开站外观”分组并保留最近重新认证要求。公开布局将默认主题传给 `PublicLayout`，由客户端作为无闪烁默认值，现有本地访客主题偏好仍可覆盖。

- [ ] **Step 4: Run focused tests and type check**

Run: `pnpm vitest run tests/unit/public/personal-space.test.ts tests/integration/workspace-actions.test.ts && pnpm check`
Expected: tests pass and `svelte-check` 0 errors/0 warnings。

### Task 3: 编辑室工作台壳层

**Files:**
- Modify: `src/routes/workspace/+layout.svelte`
- Modify: `src/routes/workspace/+page.svelte`
- Modify: `src/routes/workspace/content/+page.svelte`
- Test: `tests/unit/workspace-dashboard.test.ts`

**Interfaces:**
- Consumes: Task 1 的工作台主题属性与现有概览数据。
- Produces: 深色侧栏、暖纸色主区、紧凑命令栏、编辑式内容列表和响应式工作台布局；所有现有链接、表单和状态字段保持可用。

- [ ] **Step 1: Add failing visual structure assertions**

扩展工作台单元测试，断言布局包含 `workspace-shell`、`command-bar`，概览与内容页包含 `editorial-list`、`status-tabs`、`publish-queue` 语义类名。

- [ ] **Step 2: Run focused tests and verify they fail**

Run: `pnpm vitest run tests/unit/workspace-dashboard.test.ts`
Expected: FAIL because the editorial shell class names do not exist.

- [ ] **Step 3: Implement the editorial studio shell**

重做布局 CSS，桌面侧栏使用 `workspace-sidebar`，主内容使用 `workspace-canvas`，移除大面积浅紫卡片和重复阴影；概览页与内容页改用分隔线、紧凑状态行和明确的主动作。移动端保留抽屉导航，筛选区域收进折叠/抽屉式容器，不改变现有查询参数。

- [ ] **Step 4: Run focused tests and type check**

Run: `pnpm vitest run tests/unit/workspace-dashboard.test.ts && pnpm check`
Expected: focused tests pass and type check 0 errors/0 warnings。

### Task 4: 全量验证与 Docker 浏览器验收

**Files:**
- No additional source changes unless Task 1–3 expose a defect.

- [ ] **Step 1: Run lint and unit tests**

Run: `pnpm lint && pnpm test:unit`
Expected: lint passes; all unit tests pass。

- [ ] **Step 2: Build and update Docker Web service**

Run: `docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web`
Run: `docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web`
Expected: `personal-site-web` healthcheck is healthy。

- [ ] **Step 3: Verify HTTP and browser behavior**

Check `/workspace`, `/workspace/content`, `/workspace/settings` and public article routes; login redirects remain 303 when unauthenticated. In the browser verify public theme and workspace theme can differ, refresh does not erase workspace appearance, and 375px layout has no horizontal overflow。
