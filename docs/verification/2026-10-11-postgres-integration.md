# PostgreSQL 集成测试隔离与复现记录

## 目的

集成测试必须显式使用独立 PostgreSQL 实例。未提供测试连接串时，入口在加载 Vitest 之前失败；普通 Vitest、测试辅助函数和迁移/约束测试也不能退回使用网站的 `DATABASE_URL`。

## 数据库边界

- 独立测试实例：`127.0.0.1:53589/governance_test`，角色 `postgres`。
- 网站运行实例：`127.0.0.1:55433`，未用于本次测试。
- 测试连接串通过 `TEST_DATABASE_URL` 提供；密码不会写入输出。
- 连接串禁止查询参数，避免 `pg` 的 `host`、`port`、`database` 等参数覆盖 URL 中已检查的目标。
- 入口拒绝网站常见主机、端口和数据库名前缀，并检查数据库级 `CREATE` 权限、只读状态和当前数据库。
- 恢复演练在 `CREATE DATABASE` 前另行检查当前角色的 `CREATEDB` 或超级用户权限；该权限要求与普通测试创建 schema 的权限分开诊断。

## 实际验证

源码回归：

```text
node scripts/verify-retained.mjs --tests tests/unit/integration-entry.test.ts
14 tests passed
```

无连接串时：

```text
pnpm test:integration
失败（预期）：TEST_DATABASE_URL is required
```

独立 PostgreSQL 分组：

```text
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test \
  pnpm exec vitest run tests/integration/migrations.test.ts tests/integration/postgres-contracts.test.ts \
  --config vitest.integration.config.ts
6 tests passed

TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test \
  pnpm exec vitest run tests/integration/media-authorization.test.ts \
  --config vitest.integration.config.ts
4 tests passed

TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test \
  pnpm exec vitest run tests/integration/recovery-drill.test.ts \
  --config vitest.integration.config.ts
1 test passed

TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test \
  pnpm test:integration -- tests/integration/search-samples.test.ts
3 tests passed
```

入口会为每次运行创建新的 `.local/verification/` 目录，并加载 `scripts/retain-generated.cjs` 保留生成物；未执行清理、删除数据库或删除目录。

首次完整运行曾为 **23 个文件、76 个测试通过，3 个测试失败**，失败路径为：

- `tests/integration/public-browser.test.ts:69`：`waitForURL('**/search?q=*')` 会匹配点击前的旧 URL，导致在导航完成前读取筛选状态。
- `tests/integration/workspace-browser.test.ts:16`：运行状态位于默认折叠的 `details`，测试直接等待隐藏的“未配置”文本。
- `tests/integration/public-navigation-lifecycle.test.ts:52`：高并发下页面 hydration 尚未完成就点击链接，触发整页导航，文档生命周期 token 随之变化。

处理后再次完整运行：**23 个文件、79 个测试全部通过**。搜索测试等待精确的无筛选 URL，工作台测试先展开“运行状态”，导航测试等待 `networkidle` 后再执行客户端导航断言。

## 入口覆盖

- `scripts/test-integration.mjs`：前置检查、独立输出目录、保留式 `NODE_OPTIONS`、参数转发。
- `vitest.integration.config.ts`：明确只匹配 `tests/integration/**/*.test.ts`，不会通过 `mergeConfig` 拼回 `tests/**/*.test.ts`。
- `tests/helpers/database.ts`、迁移测试、PostgreSQL 约束测试、媒体测试和恢复演练：统一读取 `TEST_DATABASE_URL`。
- `tests/unit/integration-entry.test.ts`：覆盖查询参数覆盖、等价受保护目标、只设置 `DATABASE_URL` 不触网，以及实际收集文件范围。
