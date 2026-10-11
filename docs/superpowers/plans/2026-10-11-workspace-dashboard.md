# 登录工作台视觉改造 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 把登录后的工作台改造成以写作和发布为中心、在桌面和窄屏都清晰可用的管理界面。

**Architecture:** 保留现有 SvelteKit 路由、服务端数据和权限校验，只重做工作台共享布局与概览页组件结构。布局层提供分组导航、响应式抽屉和统一视觉 token；概览页消费现有 `getWorkspaceOverview` 数据，增加快捷创建区并重排已有统计、草稿、排期、运行状态和服务入口。

**Tech Stack:** Svelte 5、SvelteKit、现有 CSS variables、原生 HTML/CSS、Docker Compose。

**Spec:** `docs/superpowers/specs/2026-10-11-workspace-dashboard-design.md`

## Global Constraints

- 公共页面的可见中文继续使用本地 `LXGW WenKai` 字体。
- 不改变登录、会话、权限、发布事务或评论数据存储方式。
- 不新增图标依赖；交互控件保持至少 44px 高度并提供可见焦点状态。
- 页面修改后执行项目要求的检查、Docker build/up、healthcheck、HTTP 和浏览器验收。
- 不提交、推送或清理工作区中与本任务无关的既有修改。

## Review Focus

- 窄屏抽屉导航的键盘焦点与关闭行为：布局文件中保留 skip link、`aria-current` 和关闭后焦点回到触发按钮。
- 没有草稿、排期或服务时的空状态：概览页必须显示可行动的空状态，而不是空白区域。
- 深色模式和主题色切换：所有新增面板、标签和按钮只使用现有 CSS 变量。
- 快捷创建表单提交失败：保留现有 `form` 错误与成功反馈，不隐藏服务端消息。
- 长标题和窄视口：草稿标题、导航文本和状态信息允许换行且不产生横向滚动。

### Task 1: 重做工作台共享布局

**Files:**
- Modify: `src/routes/workspace/+layout.svelte`

**Interfaces:**
- Consumes: `$app/state` 的当前路由、现有 `children` snippet。
- Produces: 分组导航、响应式抽屉、统一工作台壳层和顶部快捷动作。

- [ ] **Step 1: 重写布局导航结构**

将现有平铺链接改为“写作 / 资料 / 运行”分组，保留所有现有路由；桌面侧栏显示站点标识、分组导航和公开站/退出操作，窄屏顶部显示菜单按钮与当前工作台入口。

- [ ] **Step 2: 加入响应式和可访问性样式**

使用现有 CSS 变量实现侧栏、顶部栏、激活态、hover 态、focus-visible 态和抽屉背景；抽屉打开时支持点击链接关闭，关闭后将焦点交还菜单按钮，并保留 `prefers-reduced-motion`。

- [ ] **Step 3: 运行类型检查**

Run: `pnpm check`
Expected: Svelte 检查通过，无新增类型错误。

### Task 2: 重做概览页的写作优先信息架构

**Files:**
- Modify: `src/routes/workspace/+page.svelte`

**Interfaces:**
- Consumes: 现有 `data.counts`、`data.drafts`、`data.upcoming`、`data.services` 和五个运行状态字段。
- Produces: 快捷创建区、统计卡片、最近草稿、发布队列、系统状态和服务入口的新布局。

- [ ] **Step 1: 添加快捷创建区**

增加一个默认类型为文章的原生创建表单，并提供文章、笔记、动态、作品四个快捷链接；沿用现有 `?/create` action，保留 `form` 反馈位置。

- [ ] **Step 2: 重排现有数据卡片**

把统计卡片改成紧凑的状态摘要，把最近草稿和未来 24 小时排期放在首屏主要区域；草稿标题允许换行，空状态提供继续写作或查看排期的链接。

- [ ] **Step 3: 统一系统状态和服务入口的层级**

运行状态使用可折叠感的紧凑网格视觉但不改变内容，服务入口显示现有服务或添加入口；所有状态继续使用文字标签，不只依赖颜色。

- [ ] **Step 4: 运行 lint 与单元测试**

Run: `pnpm lint && pnpm test:unit`
Expected: lint 无错误，单元测试全部通过。

### Task 3: Docker 与浏览器验收

**Files:**
- No source changes.

- [ ] **Step 1: 构建并更新本机 Web 服务**

Run: `docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web`
Run: `docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web`

- [ ] **Step 2: 检查健康状态与 HTTP**

确认 `personal-site-web` healthcheck 为 `healthy`，`/workspace`、`/workspace/content` 和 `/workspace/settings` 返回 200。

- [ ] **Step 3: 浏览器检查桌面和窄屏布局**

在已登录工作台中检查：侧栏分组、快捷创建、草稿卡片、状态卡片、移动端抽屉、焦点可见性和长标题换行；确认公开站入口与退出登录仍可用。
