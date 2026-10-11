# 发布预检职责拆分验证

日期：2026-10-11
分支：`fix/login-comments-integration`

## 范围与职责

依据 [全项目审查](2026-10-05-project-audit.md) 的架构后续项，本轮只提取发布预检；没有同时拆 worker，也没有重写事务、仓储、页面或增加发布功能。

- `src/lib/server/publish/preflight.ts`：独立 `preflightPublication` 函数，接收 `PoolClient`、内容 ID、payload 和媒体授权回调；承接原 `validateDraft`、Markdown 渲染、正文/未解析引用、历史 slug 占用、媒体就绪与文件授权、标签和摘要规则。
- `src/lib/server/publish/types.ts`：原样迁移 `PreflightResult` 和唯一的 `PreflightError` 类，不改变字段、继承关系或错误文本。
- `src/lib/server/publish/service.ts`：保留事务、锁、修订校验、幂等记录、快照、发布写入、撤回、排期和 worker；private preflight 仅委托规则函数。原 service 入口继续导出类型和错误类，constructor 与公开 API 不变，路由及脚本无需迁移。

开始时的服务快照保留于 `.local/verification/2026-10-11-publish-preflight/service-before.ts`，其中包括本任务开始前的 publicHref 和撤回幂等修改。提取后逐段对照：预检规则正文只替换媒体调用为注入回调；从 `runPreflight` 到 worker 的所有方法正文与快照逐字一致。已有修改没有还原到 HEAD 或被覆盖。

## 事务、锁与授权边界

预检模块不创建 pool、不获取连接、不启动事务，也不自行取得或释放行锁。五条调用路径继续复用原事务连接：

| 调用路径 | 原有读取与锁边界 |
| --- | --- |
| `runPreflight` | 内容行锁后，在同一事务读取已确认修订并预检 |
| `publishNow` | 内容锁、操作键重放、排期锁与确认、草稿修订、预检、快照和公开写入 |
| `createSchedule` | 内容锁、操作键重放、排期确认、草稿修订、预检、冻结快照和排期写入 |
| `updateSchedule('version')` | 原有内容 ID 查询后，事务内先锁内容再锁排期，校验修订后预检与更新快照 |
| `scanDueSchedules` | 原有候选扫描后，每个候选事务内先锁内容再锁排期，读取冻结版本并预检与发布 |

媒体回调在每次实际授权时调用 `new MediaService(this.pool,this.mediaRoot).authorizeMedia(true,key,variant,client)`，client 就是预检所收到的连接。构造发生在原授权 try/catch 内；无媒体内容仍不要求配置媒体目录，配置缺失仍转换为原字段错误，不提前抛出构造异常。

公开变体与原件分别授权；缺失 display 不自动授权 original。`media` 和 `alreadyPublic` 保留原顺序及重复记录。摘要仍依次采用 trim 后的手写摘要、描述、渲染文本前 160 个 Unicode 码点。错误字段、文本和累积顺序保持原样。

操作键指纹、重放及未知结果查询没有改变。预检失败仍抛同一个 `PreflightError`：HTTP 入口的 instanceof 判断及 worker 的终止/暂时故障判断保持一致；失败不会改写旧公开版。

## 迁移前后验证

测试入口重新确认独立容器 `personal-site-governance-test-20260930` 的映射为 `127.0.0.1:53589`，数据库 `governance_test` 可创建测试 schema。所有数据库测试设置 `TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test`，未使用网站 55433 数据库。

```sh
pnpm test:integration -- tests/integration/publish-races.test.ts tests/integration/schedule-worker.test.ts tests/integration/media-authorization.test.ts tests/integration/editor-conflict.test.ts tests/integration/content-repository.test.ts tests/integration/public-pages.test.ts
pnpm test:integration -- tests/integration/publish-preflight.test.ts
pnpm test:integration -- tests/integration/publish-preflight.test.ts tests/integration/publish-races.test.ts tests/integration/schedule-worker.test.ts tests/integration/media-authorization.test.ts tests/integration/editor-conflict.test.ts tests/integration/content-repository.test.ts tests/integration/public-pages.test.ts
```

- 原实现六组基线：6 个文件、23 项通过，输出 `.local/verification/2026-10-11T03-26-38.177Z-b341cd05`。
- 原实现新增契约：1 个文件、5 项通过，输出 `.local/verification/2026-10-11T03-28-02.471Z-398bc897`。
- 提取后相同契约及回归：7 个文件、28 项通过，输出 `.local/verification/2026-10-11T03-28-47.455Z-119ad928`。

新增测试直接调用 `PublicationService` 和真实 PostgreSQL/文件授权，补足现有覆盖缺口：渲染及摘要优先级/Unicode 截断；历史 slug、标签及未解析引用的有序错误；所有预检路径在 max=1 连接池下使用媒体、幂等重放和结果查询；公开变体/原件隔离、描述及缺失媒体目录错误；排期版本更新回滚和 worker 终止错误保护旧公开版。没有增加只匹配新模块源码的测试。

完整命令与日志保留于 `.local/verification/2026-10-11-publish-preflight/`：`baseline.log`、`contracts-before.log`、`contracts-after.log`。

## 源码检查与独立复核

```sh
node scripts/verify-retained.mjs --tests $(rg --files tests/unit -g '*.test.ts') --build
pnpm lint
git diff --check
```

- 保留式类型检查通过，svelte-check 为 0 error、0 warning；39 个文件、128 项单元测试通过；生产构建成功。输出 `.local/verification/2026-10-11T03-29-44.784Z-c0e83b1c`，日志 `final-build.log`。控制台有既有 generated tsconfig extends 提示，无编译失败。
- Lint 通过，日志 `lint.log`。
- 独立只读代码复核未发现本次拆分引入的重要/严重问题；确认同一连接、锁与事务正文、惰性媒体构造、唯一错误类、错误顺序及输出语义不变。复核者没有运行测试或修改文件。

## 本机运行版本

源码检查和独立复核完成后，显式执行并通过：

```sh
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web config --quiet
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web
```

本机 `personal-site-web` 已运行镜像 `sha256:b96d4bd3ec648b44882046425c106047c6c63f0faee99059edc834586d444a7f`，healthcheck 为 healthy，`GET http://localhost:5181/articles` 返回 200。日志为 `docker-build.log` 与 `docker-up.log`。本轮未改变页面行为，未额外执行视觉截图验收；运行更新只为使 Web 包含已验证的服务重构。

最终 `git diff --check` 通过，暂存区为空；所有本轮变更仍未提交。没有执行 reset、stash、提交、推送、PR、目录/批量文件删除、数据库/媒体/镜像清理。

## 验证限制

本轮验证的是职责提取和既有行为契约，不能视为完成全部发布架构优化。临时故障测试注入于真实发布写入阶段，没有另外注入 Markdown 渲染或预检 SQL 的异常；源码保持这些异常的原有传播路径。worker 拆分、额外可观测性和其他既有规则问题留给后续专项。本轮没有在真实网站发布草稿或操纵真实排期；没有改变页面外观、字体或播放器，也没有重复进行视觉改版或截图。
