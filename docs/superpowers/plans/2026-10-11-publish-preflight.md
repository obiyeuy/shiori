# 发布预检职责拆分实施计划

> 按本轮授权由当前会话直接实施并自审方案；执行时使用 executing-plans，完成后进行一次独立只读代码复核。用户约束优先：不提交、不切分支、不删除或清理资源。

**目标：** 将现有发布预检规则提取为独立函数，保持所有发布、排期、worker 和路由行为等价。

**架构：** `PublicationService` 继续拥有内容锁、排期锁、修订检查、事务、快照及发布写入。`publish/preflight.ts` 接收调用者的 `PoolClient`、内容 ID、payload 和明确的媒体授权回调，执行原有校验及渲染。`publish/types.ts` 承载 `PreflightResult` 和唯一 `PreflightError` 类，原 service 入口继续重导出以兼容调用者。

**技术栈：** 现有 TypeScript、PostgreSQL、Markdown 渲染与 MediaService；不增加依赖。

**依据：** 本轮任务说明及 `docs/verification/2026-10-05-project-audit.md` 的架构后续项。

## 约束与审查重点

- 沿用 `fix/login-comments-integration`，保护全部既有工作区和暂存区修改。
- 同一个 `PoolClient` 贯穿 SQL 和 `authorizeMedia(true,key,variant,c)`；预检模块不获取连接或启动事务。
- 内容锁→排期锁顺序、公开旧版保护、操作键重放和结果查询、排期修订、worker 失败分类保持原样。
- 保持错误字段、文本和顺序，以及摘要、渲染结果、media / alreadyPublic 数组语义。
- 媒体服务在每次实际授权时惰性构造，并留在原有 try/catch 内；无媒体时不能因缺少 MEDIA_ROOT 失败。
- 测试仅使用已核验的独立 `127.0.0.1:53589/governance_test`，保留测试 schema、文件和构建产物；不触及网站数据。
- 不拆 worker，不改 UI、字体、音乐、事务或仓储，不提交、推送或清理。

## 单项实施：提取现有预检

**文件与接口：**

- 新建 `src/lib/server/publish/preflight.ts`：`preflightPublication(c:PoolClient,id:string,payload:DraftInput,authorizeMedia:AuthorizePreflightMedia):Promise<PreflightResult>`；回调签名为 `(key:string,variant:MediaReference['variant'],client:PoolClient)=>Promise<unknown>`。
- 新建 `src/lib/server/publish/types.ts`：迁移原 `PreflightResult` 和 `PreflightError`，不改结构或继承关系。
- 修改 `src/lib/server/publish/service.ts`：移除规则实现，原 private preflight 成为薄委托，所有上层调用不变；重导出类型和错误类。
- 新建 `tests/integration/publish-preflight.test.ts`：仅补现有集成覆盖缺口，直接通过 PublicationService 和真实 PG / 文件授权验证行为。
- 新建 `docs/verification/2026-10-11-publish-preflight.md`：记录前后职责、连接/锁边界及实际验证。

- [x] 运行迁移前既有六组集成基线：publish-races、schedule-worker、media-authorization、editor-conflict、content-repository、public-pages（23 项通过）。
- [x] 补预检输出、slug/标签/未解析引用/描述、单连接媒体授权及原件/已公开变体、排期更新和 worker 终止错误的真实集成用例；先在迁移前实现运行，确认这些是既有行为契约（5 项通过）。
- [x] 最小迁移并对照源码快照，保持规则正文与所有上层事务方法不变。
- [x] 运行适用集成回归、全量单元、保留式 check/build、lint（28 项集成、128 项单元通过，类型检查/构建/lint 通过）。
- [x] 独立只读复核本任务差异和既有修改保护（未发现重要/严重问题）；没有扩展功能。
- [x] 更新验证记录，说明未验证范围；本轮无页面行为变化，不重复视觉改版/截图。显式 Compose 构建/更新后 Web healthy，公开页 HTTP 200。

方案自审：原 MediaService constructor 会在 MEDIA_ROOT 为空时抛错，故使用惰性回调而不提前构造实例。错误类只定义一次并从 service 重导出；预检不导入 service，不形成循环依赖。既有行为等价重构采用迁移前/后真实集成契约，不为文件拆分增加源码字符串测试。
