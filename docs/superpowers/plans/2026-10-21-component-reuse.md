# 全站组件复用 Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. 用户已同意全站范围、后台优先，当前会话连续执行。

**Goal:** 收拢全站重复控件、后台结构和展示逻辑，使后续页面可组合扩展。

**Architecture:** 基础组件与纯函数在全站共享，后台结构与公开站展示各自维护。原生表单语义和现有视觉约束保留。

**Tech Stack:** Svelte 5、TypeScript、CSS、Vitest、Playwright。

**Spec:** `docs/engineering/components.md` 与本会话已确认的分层方案。

## Global Constraints

- 继续 `feature/workspace-organizing`，保留用户已有修改；不提交、推送或创建 PR。
- 不删除文件、目录或清理 Docker；验证使用保留产物入口。
- 不增加卡片；公开站中文保留本地 LXGW WenKai。
- 字段维持 44px 并与输入框对齐；菜单按内容独立定宽，桌面选项 32px、触屏 44px。

## Review Focus

- select 的 value、绑定、事件、表单重置与服务端初始值需要保持正确。
- 子组件边界不能使页面 scoped CSS 丢失后改变字段宽度和对齐。
- 筛选分页保留多个 tag 参数、编码特殊字符及边界页行为。
- 空值、非法时间和跨日期的时区转换需要明确降级。
- 全站共用基础能力不能混淆前后台视觉、业务状态或弹窗生命周期。

### Task 1: 展示函数与查询链接

**Files:** `src/lib/presentation/{format,query}.ts`、相关前后台调用点、`tests/unit/presentation.test.ts`。

**Interfaces:** `formatDate(value, options?, fallback?)`、`formatDateTime(value, options?, fallback?)`、`formatBytes(value)`；`queryHref(path, values)` 支持重复数组参数。

- [x] 先测试时区跨日、空值与非法值、大小单位和编码/多标签参数，运行并确认缺少实现。
- [x] 实现纯函数，替换后台日期/大小与分页查询构造；公开站日期和旧列表使用现有 listing-utils 组合纯函数。
- [x] 运行针对性单测。

### Task 2: 基础控件与后台结构

**Files:** `src/lib/components/ui/{Select,Field,Notice,Status,Pagination}.svelte`、`select.css`、`src/lib/components/workspace/{PageHeading,Section}.svelte`、后台调用点。

**Interfaces:** Select 透传原生属性并提供 `bind:value`；Field 通过 snippet 传入 id/说明/错误关联属性；Notice 接收 error/success 或 children；Status 接收 tone/children；Pagination 接收 previous/next/children；后台标题接收 title/description/actions/count，分区接收 id/title/description/kicker/children。

- [x] 为共用选择框增加浏览器契约，验证原生表单、绑定、尺寸和键盘行为。
- [x] 抽取选择框样式，替换后台全部 select；移除页面中重复的箭头与控件外观声明。
- [x] 将重复提示、状态、分页、标题与行式分区接到公共入口，保持业务逻辑在原页面。
- [x] 运行 Svelte 检查、相关单测和浏览器测试，核对 scoped CSS 边界。

### Task 3: 公开站收拢与交付

**Files:** 公开站列表、详情、侧栏、个人空间；`docs/engineering/components.md`。

- [x] 公开站复用日期与查询函数、分页组件，旧 ContentList 收拢到 listing-utils，保留各类展示组件。
- [x] 运行完整单测、相关浏览器测试、Lint、保留产物生产构建。
- [x] 独立代码复核，修复实际问题；记录修改和验证。
- [x] 按规定 build web、up -d --wait web，核对镜像、healthcheck、HTTP 和桌面/手机实际页面。

## 执行记录

- 已保存本轮修改前的 79 个源码/测试快照到 `.local/component-reuse-20261021/before/`。保留该目录，不做清理。
- 延续同一后台任务的当前分支；新 worktree 不包含现有大量未提交实现，因此本次原地逐文件整理。
- 按用户授权连续执行，无提交操作；独立复核在源码与行为检查之后进行。

- 最终组件复用单测 397 项、浏览器回归 19 项已通过；补充图片筛选桌面/手机对齐检查，确认修复前失败、修复后通过。独立源码复核未发现阻塞问题；修复标签危险色、媒体 Field 宽度/手机换行及悬空 CSS 前缀。复核后的 397 项单测、Svelte 检查、Lint 与生产构建通过；Docker 已更新，镜像/源码一致，桌面与 375px 手机实机浏览器验收完成，详情见 `docs/verification/2026-10-21-component-reuse.md`。
