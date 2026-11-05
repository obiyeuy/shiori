# 全站审核问题修复 Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans，按任务顺序在当前会话实现并回归，最后执行一次独立审阅。不执行提交、推送或目录清理。

**Goal:** 修复全站审核报告的 F01–F12，升级 Vite 安全补丁，定位已发现的浏览器测试不稳定问题，并更新本机 5181。

**Architecture:** 延续现有 Svelte 5/TypeScript 组件分层。修复状态、数据投影及生命周期的实际边界，不改变视觉体系。搜索与其他公开页面由根布局承载同一 PublicLayout，保留现有路由文件以避免文件删除。

**Tech Stack:** SvelteKit、Svelte 5、TypeScript、PostgreSQL、Vitest、Playwright、Docker Compose。

**Spec:** `.local/full-audit-20261021/report.md`，用户已授权依次修复报告中的问题。

## Global Constraints

- 保留当前 `feature/workspace-organizing` 工作区全部已有修改，不提交、推送、stash 或重写历史。
- 不删除文件或目录；所有验证通过保留产物入口运行，测试仅使用独立数据库。
- 不增加卡片或新组件库；保留公开中文 LXGW WenKai 字体及现有路由 URL。
- 页面修改必须检查后构建并更新 Docker 5181，再检查 healthcheck、HTTP 和实际浏览器效果。

## Review Focus

- 上传失败、延迟和多个文件并行时，不能发布未解决占位符；离开应明确提醒。
- 保存请求忙碌期间到期、失败、冲突、销毁后，不能重叠请求或虚假确认新输入。
- 设置保存保留表单不负责的字段，并使用数据库原子合并避免丢更新。
- 公开布局跨搜索和详情导航持续存在，私有页面不加载公开布局；SSR 与脚本加载失败时表单可提交。
- 压缩和 Range 元信息必须与实际音频正文一致；测试最终连接目标必须和安全预检一致。

## Tasks

### Task 1: 行内图片上传与发布保护（F01）

Files: `src/lib/content/upload-markers.ts`、`src/lib/components/editor/CodeEditor.svelte`、编辑页、`publish/preflight.ts`；测试 `publish-preflight.test.ts`、`editor-browser.test.ts`。

接口：共用 `hasPendingInlineImages(body:string):boolean`；CodeEditor 回调报告未解决上传数，父页据此控制发布、beforeunload 和站内离开。

- [x] 补充待上传占位符的服务端拒绝与延迟上传浏览器回归，先运行确认失败。
- [x] 实现上传状态通知及预检保护；保留自动保存草稿能力。
- [x] 运行对应单元/集成/浏览器回归确认通过。

### Task 2: 保留设置字段（F02）

Files: `workspace/service.ts`；测试 `workspace-actions.test.ts`。

- [x] 在已有 status/socialLinks 的情况下保存其他设置，断言字段保留；先确认失败。
- [x] 将 identity 更新改为数据库原子 JSON 对象合并，保留其他设置键的语义。
- [x] 运行工作台服务回归。

### Task 3: 自动保存期限（F03）

Files: `editor/autosave.ts`；测试 `autosave.test.ts`。

- [x] 补忙碌超过 15 秒且持续输入的 fake timer 用例，确认失败。
- [x] 清空已触发 timer 并记录到期补送状态；保留顺序修订、冲突及销毁边界。
- [x] 运行自动保存测试。

### Task 4: 动态登录回跳（F04）

Files: `hooks.server.ts`；测试 `http-auth.test.ts`。

- [x] 覆盖真实 UUID 编辑地址及查询参数的匿名访问、登录回跳，确认失败。
- [x] 权限分类使用 route id，回跳使用 URL pathname/search。
- [x] 运行认证 HTTP 回归。

### Task 5: 新稿发布预检（F05）

Files: `publish/service.ts`；测试 `publish-preflight.test.ts`、`editor-browser.test.ts`。

- [x] 覆盖无草稿修订 0 的新稿预检和发布页 HTTP 200，确认失败。
- [x] 将无草稿修订 0 转换为对应类型的空稿预检；不放宽已有草稿修订检查。
- [x] 运行发布与编辑浏览器回归。

### Task 6: 共享公开布局（F06）

Files: `src/routes/+layout.svelte`、`(public)/+layout.svelte`、`search/+page.svelte`；测试 `music-browser.test.ts`。

- [x] 补 articles→search→articles 的 audio 身份/连续播放测试，确认失败。
- [x] 根布局仅在公开路由和搜索中承载 PublicLayout，使用合并页面数据提供身份和搜索上下文；原公开布局变为透传、搜索去掉重复壳。
- [x] 检查公开 SSR、元信息、搜索失败回退、后台布局隔离和音乐浏览器测试。

### Task 7: 压缩音乐响应（F07）

Files: `music/navidrome.ts`；测试 `music-stream.test.ts` 或独立 `navidrome-compression.test.ts`。

- [x] 本地 HTTP gzip 上游复现正文与长度不一致，确认失败。
- [x] 请求 identity；对仍返回编码的响应不复制无效长度/Range 元信息。
- [x] 运行压缩、普通 Range、取消和流生命周期测试。

### Task 8: 原生系列/合集表单（F08）

Files: `SeriesForm.svelte`；测试 `workspace-browser.test.ts`。

- [x] 关闭 JavaScript，编辑系列名称并提交验证成员保留，确认失败。
- [x] 基础元信息保持可提交，仅禁用需脚本的成员交互。
- [x] 运行原生提交及已有排序测试。

### Task 9: 测试数据库环境（F09）

Files: `scripts/integration-database.mjs`、`test-integration.mjs`、`tests/helpers/integration-guard.ts`；测试 `integration-database.test.ts`。

- [x] 以冲突完整 PG 字段和 PGOPTIONS 构造环境，断言实际应用仍使用受检 URL，确认失败。
- [x] 统一生成测试环境，覆盖冲突配置；子测试的独立 schema PGOPTIONS 仍由测试显式配置。
- [x] 运行数据库配置与集成入口回归。

### Task 10: 公开详情字段（F10）

Files: `public-queries.ts`；测试 `public-card-data.test.ts` 或 `audit-public-data.test.ts`。

- [x] 实际数据库详情返回值不包含 search_*，确认失败。
- [x] 使用明确公开详情字段投影，保留正文、标签和媒体所需字段。
- [x] 运行公开详情与导航测试。

### Task 11: Unicode 搜索片段（F11）

Files: `search/normalize.ts`；测试现有搜索规范化单测。

- [x] 覆盖组合附加符、韩文分解、emoji 和原文截取偏移，确认失败。
- [x] 按字素簇规范化并维护原文偏移。
- [x] 运行搜索单元与数据库搜索测试。

### Task 12: 工具状态映射（F12）

Files: `listing-utils.ts`、`DirectoryList.svelte`；测试公开列表行为。

- [x] 对四种工具状态的显示补回归，确认失败。
- [x] 分离项目与工具的明确映射，保留有效工具外链约束。
- [x] 运行公开列表测试。

### Task 13: 依赖与完整验收

Files: `package.json`、`pnpm-lock.yaml`；必要时定向修复 hydration 等待和共享样式的级联边界。

- [x] 将 Vite 升级至审核公告的修复补丁 7.3.7，运行 pnpm audit。
- [x] 针对已有文件提示/移动 footer 失败收集证据并修根因，保留有意义断言。
- [x] 运行全量单测、类型检查、Lint、全量集成和生产构建。
- [x] 一次独立代码审阅；修复重要发现并回归。
- [x] 阅读本机环境文档，按显式 Compose 顺序 build/up，不执行清理；检查 healthy、HTTP、桌面/手机实际效果。
- [x] 记录各项结果、分支及未提交状态，保留计划和验证产物。

待测量的首页查询、媒体扫描与镜像瘦身不作为已确认缺陷盲目改造；后续若测得需要改动，先记录证据和具体方案。本轮完成全部明确修复及依赖、测试稳定性处理。
