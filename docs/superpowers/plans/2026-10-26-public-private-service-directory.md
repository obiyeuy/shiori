# 公私服务目录 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 在个人站中增加公开服务目录，同时保留登录后的完整私有服务管理能力。

**Architecture:** 在现有 `service_links` 单表上增加私有运维字段和公开展示字段，默认 `is_public=false`。owner 工作台读取完整记录并编辑所有字段；公开 `/services` 路由通过独立查询只返回公开 DTO，公共布局仅在存在公开服务时显示入口。

**Tech Stack:** SvelteKit、Svelte 5、TypeScript、PostgreSQL、Drizzle schema、Vitest、现有 Docker Compose 验收流程。

**Spec:** `docs/superpowers/specs/2026-10-26-public-private-service-directory-design.md`

## Global Constraints

- 默认全部私有，公开操作必须显式开启。
- 公开记录必须有公开名称、公开说明和独立 HTTPS 地址。
- 公开页面不返回主机、内部 URL、部署方式、Compose 路径或管理入口。
- 不自动探测服务健康状态，不接入 Docker socket，不从 Portainer 自动同步。
- 不执行删除目录、批量删除、`down`、`prune`、`--remove-orphans` 或镜像/卷清理。
- 不提交、推送、合并或创建 PR。

## Review Focus

- 旧服务记录迁移后必须仍为私有且能继续编辑：由 Task 1 的迁移和集成测试覆盖。
- `is_public=true` 缺少公开名称或 HTTPS 地址时必须拒绝保存：由 Task 2 的服务保存测试覆盖。
- 公开查询不能把内部字段带入结果：由 Task 2 的公开查询测试覆盖。
- 访客没有公开服务时不能看到空的主导航入口：由 Task 3 的布局/路由测试覆盖。
- 工作台提交失败时表单必须保留用户输入并显示错误：由 Task 3 的 action 测试覆盖。

### Task 1: 扩展服务目录数据模型

**Files:**
- Create: `drizzle/0006_public_private_services.sql`
- Modify: `src/lib/server/db/schema.ts: serviceLinks`
- Test: `tests/integration/workspace-actions.test.ts`

**Interfaces:**
- Produces `service_links` columns `host`, `deployment`, `compose_path`, `is_public`, `public_name`, `public_description`, `public_url`, `public_category`, `sort_order`.
- Existing rows receive empty private metadata, empty public metadata, `is_public=false`, and `sort_order=0`.

- [ ] **Step 1: Add an additive SQL migration**

  Add the nine columns with safe defaults. Keep `public_url` nullable and add a check that `sort_order` is an integer. Do not rewrite or delete existing rows.

- [ ] **Step 2: Mirror the columns in `serviceLinks`**

  Update the Drizzle declaration with matching names, nullability, defaults, and types. SQL remains authoritative for migration behavior.

- [ ] **Step 3: Extend the existing service integration test**

  Assert that a service saved with the old minimal input remains private, and that its new columns have the expected defaults.

- [ ] **Step 4: Run the focused database test**

  Run `pnpm vitest run tests/integration/workspace-actions.test.ts` with the repository's configured test database. Expected: existing service and migration assertions pass.

### Task 2: Enforce private/public service boundaries in server code

**Files:**
- Create: `src/lib/server/public-services.ts`
- Modify: `src/lib/server/workspace/service.ts: saveService`
- Modify: `src/routes/workspace/services/+page.server.ts`
- Modify: `src/lib/server/workspace/overview.ts`
- Test: `tests/integration/workspace-actions.test.ts`
- Test: `tests/integration/public-pages.test.ts`

**Interfaces:**
- `getPublicServices(pool: Pool): Promise<PublicService[]>` returns only `id`, `public_name`, `public_description`, `public_url`, `public_category`, `status`, `status_updated_at` for rows where `is_public=true`.
- `WorkspaceService.saveService(owner, input)` accepts private metadata and public metadata, rejects incomplete public records, and audits `isPublic` without exposing private values in the audit payload.

- [ ] **Step 1: Add failing service boundary tests**

  Cover successful private save, successful public save with HTTPS, rejection of public save without `public_name` or `public_url`, rejection of an HTTP public URL, and the fact that `getPublicServices` results contain no `url`, `host`, `deployment`, or `compose_path` properties.

- [ ] **Step 2: Implement strict save validation**

  Extend the Zod input schema. Keep internal URLs on the existing HTTP(S) rule; require HTTPS for `public_url` only when `is_public` is true. Use empty strings for optional private metadata and require public name/description/category plus URL only for public records.

- [ ] **Step 3: Implement the public DTO query**

  Add a parameterized query ordered by `sort_order`, then public name, then id. Select only public columns and map database names to the `PublicService` type.

- [ ] **Step 4: Update workspace load/action and overview types**

  Load all new columns for the owner page, parse checkbox and numeric fields from `FormData`, and keep the overview query compatible while showing the existing private target URL only to owners.

- [ ] **Step 5: Run focused integration tests**

  Run `pnpm vitest run tests/integration/workspace-actions.test.ts tests/integration/public-pages.test.ts`. Expected: boundary tests pass and existing public content tests remain green.

### Task 3: Add workspace editor and public services page

**Files:**
- Modify: `src/lib/components/workspace/ServiceForm.svelte`
- Modify: `src/routes/workspace/services/+page.svelte`
- Create: `src/routes/(public)/services/+page.server.ts`
- Create: `src/routes/(public)/services/+page.svelte`
- Modify: `src/routes/(public)/+layout.server.ts`
- Modify: `src/routes/+layout.svelte`
- Modify: `src/lib/components/public/PublicLayout.svelte`
- Test: `tests/unit/public-layout.test.ts`
- Test: `tests/integration/workspace-browser.test.ts`

**Interfaces:**
- Workspace form fields use names `host`, `deployment`, `compose_path`, `is_public`, `public_name`, `public_description`, `public_url`, `public_category`, `sort_order`.
- Public page consumes only `data.services: PublicService[]` and renders links with `target="_blank"` and `rel="noopener noreferrer"`.
- Public layout receives `hasPublicServices:boolean` and renders `/services` only when true.

- [ ] **Step 1: Add the failing route and form tests**

  Assert that the public layout hides the service navigation when `hasPublicServices=false`, displays it when true, and that the workspace page exposes separate private and public field groups.

- [ ] **Step 2: Extend the workspace form**

  Add compact private deployment fields and a public visibility section. Make the public URL field visibly HTTPS-oriented and explain that enabling publication requires a separate visitor address. Preserve existing status controls and validation error behavior.

- [ ] **Step 3: Update the workspace list**

  Show a public/private status label, public URL when configured, and the private URL only inside the owner page. Keep the existing manual status and edit flow.

- [ ] **Step 4: Add `/services` server load and page**

  Load public services with `getPublicServices`. Render category, description, manual status, and the public link. Include an empty state when no service is public and do not use the existing content listing query.

- [ ] **Step 5: Wire conditional public navigation**

  Add `hasPublicServices` to the public layout load, pass it through the root layout, and add `/services` to desktop, mobile, and footer navigation only when at least one public service exists.

- [ ] **Step 6: Run focused UI tests**

  Run `pnpm vitest run tests/unit/public-layout.test.ts tests/integration/workspace-browser.test.ts`. Expected: public navigation and workspace form assertions pass.

### Task 4: Verify the deployed site and update documentation

**Files:**
- Modify: `docs/design/outputs/个人综合站-新会话交接文档.md` or the current service-directory documentation location, only where it still states services are private-only.
- Test: relevant existing unit/integration tests and browser smoke checks.

**Interfaces:**
- Documentation describes `/workspace/services` as the complete owner directory and `/services` as the opt-in public directory.

- [ ] **Step 1: Run source checks**

  Run `pnpm lint` and the focused Vitest suites from Tasks 1–3. Fix only failures caused by this feature.

- [ ] **Step 2: Build and update the local Docker website**

  Run the repository-required commands:

  ```sh
  docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web
  docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web
  ```

  Do not run `down`, `prune`, `--remove-orphans`, or cleanup commands.

- [ ] **Step 3: Verify HTTP and browser behavior**

  Confirm Web healthcheck and HTTP responses for `/services`, `/workspace/services`, and an existing public page. Verify that with no public rows `/services` is empty and navigation is hidden; use the owner form to create a controlled public row only if the local data allows it.

- [ ] **Step 4: Record final status**

  Report changed files, checks run, Docker deployment result, and whether any unrelated worktree changes remain. Do not commit or push.

