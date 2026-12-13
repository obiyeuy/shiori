# 工作台细节优化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 在现有后台视觉方案上统一交互细节、可访问性和窄屏表现。

**Architecture:** 继续使用现有工作台布局、背景和主题控件；把跨页面的细节收敛到工作台 layout 的共享样式，再对内容库、站点设置和公开外观补充局部状态语义。

**Tech Stack:** SvelteKit、Svelte 5、原生 CSS、Vitest。

## Global Constraints

- 不更换现有背景、配色方向或页面结构。
- 不改变服务端 action、权限、字段和数据流程。
- 公共页面字体和主题保持不变。
- 所有交互控件保持键盘可达，触控目标至少 44px。

## Review Focus

- 键盘焦点在侧栏、表单、折叠区和弹层内清晰可见。
- 长标题、媒体键、URL 和错误文案在窄屏可换行，不产生横向溢出。
- 保存、筛选和认证反馈对读屏用户有明确的 live region。
- 移动端顶部命令栏换行后不遮挡内容。
- 评论设置能从工作台导航直接到达。

### Task 1: Shared interaction details

- [ ] Add scroll padding, visible focus rings, 44px touch targets, wrapping and mobile command-bar rules to `src/routes/workspace/+layout.svelte`.
- [ ] Add the comments settings link to the existing site navigation.

### Task 2: Form and status semantics

- [ ] Mark content, settings and appearance feedback as polite/assertive live regions.
- [ ] Keep the existing fields and actions unchanged.

### Task 3: Verification

- [ ] Run focused regression tests, `pnpm check`, `pnpm lint`, and `git diff --check`.
- [ ] Build and restart the Docker web service, then inspect desktop and mobile workspace routes.
