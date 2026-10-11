# 模块边界与扩展约定

本项目保持单实例 SvelteKit + PostgreSQL。先复用现有模块，再按实际变更拆分；不为扩展预先引入通用插件框架或微服务。

## 职责与依赖方向

```mermaid
flowchart LR
  UI[页面与组件] --> Shared[共享内容契约与纯函数]
  Route[服务端路由：请求解析与响应] --> Service[领域服务：业务规则与事务]
  Service --> DB[数据库与媒体存储]
  Route --> Query[公开读取与搜索查询]
  Query --> Shared
  Service --> Shared
```

- `src/lib/content/`：浏览器和服务端共享的类型、内容种类、路径、标签和阅读时间规则。不得导入数据库、密钥或服务器实现。
- `src/lib/client/`、`src/lib/editor/`、`src/lib/components/`：界面状态和交互；服务端运行时依赖不能进入这些模块。
- `src/routes/**/+page.server.ts`、`+server.ts`：请求参数、鉴权入口、HTTP 错误与响应。复杂 SQL 和事务规则放入服务端模块。
- `src/lib/server/public-card.ts`：公开读取使用的 SQL 片段，要求固定 `p`/`c` 别名。列表只返回 `PublicCard`；详情才返回完整 `PublicRow`。搜索正文只在服务器生成片段时使用，不传给浏览器。
- `src/lib/server/public-queries.ts`、`search/`：读取查询与排序，不改变发布状态。
- `content/`、`publish/`、`media/`、`auth/`：领域规则。多个写操作必须在同一个事务和明确锁顺序下完成。
- `src/lib/server/db/`、`backup/`、`ops/`：连接、迁移、恢复和运行入口；Web 启动不隐式迁移，更新脚本不清理资源。

`pnpm lint` 现在解析 Svelte 与 TypeScript。在共享、组件、客户端及通用路由中，ESLint 拦截 `$lib/server/**`、相对 server 路径、私有环境变量、Node 和数据库运行时导入。纯 `import type` 可保留；新公共接口优先定义在共享模块。该规则是第一道检查，SvelteKit 的服务端模块保护和生产构建仍须执行。

## 增加内容类型

1. 在共享 `content/types.ts` 定义类型；`publicPaths`、`publicLabels` 的穷尽映射会提示遗漏。
2. 同步数据库允许值、受控 SQL 迁移和 Drizzle 映射。不能只改 TypeScript 即认为数据库兼容。
3. 明确草稿和发布必填字段、媒体与 URL 规则、摘要规则、发布/RSS/搜索行为。
4. 公共查询先确定卡片需要的字段；不要恢复列表 `p.*`。再连接栏目、导航和状态显示。
5. 用真实数据库覆盖新建、保存、发布、撤回、搜索、列表和详情；检查桌面/移动端和中文字体。

## 修改写操作

发布、撤回和排期以内容行锁为串行入口，随后锁排期；不要在路由实现另一个写法。客户端提交所确认的修订/公开版本/排期版本及操作键。重复请求重放记录结果，网络失败保留“结果未知”，由结果查询恢复，不把传输失败当作业务失败。

预检、排期执行和即时发布复用 `publish/preflight.ts` 的规则函数；该函数接收调用者已持有的 `PoolClient` 和媒体授权回调，不获取连接或开启事务。`PublicationService` 继续拥有锁与事务，媒体授权沿用同一连接；`PreflightError` 从 `publish/types.ts` 定义并通过原 service 入口重导出。后续若提取 worker，仍须保持这条事务边界及锁顺序，不要拆成多个互相无法回滚的事务。提取验证见 [发布预检职责拆分](../verification/2026-10-11-publish-preflight.md)。

## 验证与交付

- 纯逻辑、状态机：单元行为测试；数据库约束、事务、竞态：独立 PostgreSQL 集成测试。
- SQL 投影与序列化：用真实长正文验证标签、日期、阅读时间及正文不泄漏，避免只匹配 SQL 字符串。
- 网络流：本地 HTTP 服务验证等待超时、慢正文、取消及 Range，无需播放真实音乐。
- 工程规则：实际 ESLint 输入验证依赖约束，替代 Docker 可执行文件验证部署命令，不在测试里操作网站资源。
- `node scripts/verify-retained.mjs --tests <测试文件>`、`--build` 保留验证产物；`pnpm lint` 检查全部源码。数据库测试只使用独立库。
- 页面修改通过检查后，显式 Compose 构建/更新 Web，核对 healthcheck、HTTP 和浏览器。保留镜像、测试 schema 和验证产物，不自动删除。

优先改进顺序与当前验证范围见 [全项目审查](../verification/2026-10-05-project-audit.md)。
