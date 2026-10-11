# 全项目首轮优化 Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans inline, task by task. 用户已授权本轮优化，沿用当前分支；不自动提交新优化。

**Goal:** 减少公开页不必要的正文传输，修复音乐下载超时和旧确认撤回。

**Architecture:** 列表与详情分离数据契约；音乐代理区分响应头等待与流生命周期；撤回沿用现有事务锁和操作结果表。

**Tech Stack:** Svelte 5、SvelteKit、TypeScript、PostgreSQL、Vitest、Node fetch。

**Spec:** `docs/verification/2026-10-05-project-audit.md`

## Global Constraints

- 首页视觉保持现状，播放由用户主动触发。
- 不迁移或清理数据库/媒体/目录，使用独立测试数据库并保留产物。
- 已确认版本为 `54f6ad2`；新优化不提交或推送。

## Review Focus

- 长正文及 emoji：数据精简且阅读分钟一致。
- stale public pointer：拒绝撤回新版本。
- 排期替换与 worker 竞争：旧确认不能取消新状态。
- 结果未知重试：操作键可重放，不撤回之后重新发布的版本。
- 音频慢流与用户取消：正文不受响应头超时误伤，取消仍释放连接。

## Task 1: 公开卡片数据

修改 `src/lib/content/public.ts`、`src/lib/server/public-queries.ts`、`src/lib/server/search/query.ts`、`src/lib/server/public-feed.ts`、`src/routes/(public)/updates/+page.server.ts`、卡片/搜索消费者。新增 `tests/integration/public-card-data.test.ts`。

- [x] 写真实 PostgreSQL 回归：所有列表无全文/搜索字段，标签/更新时间保留，搜索片段安全且阅读分钟正确，详情有全文。
- [x] 运行确认失败；引入 `PublicCard` 与共用 SQL 卡片字段，更新页卡片查询；详情补 `update_at`。
- [x] 删除过时的 SQL 字符串测试断言，用行为测试替代；验证已有公开页与搜索排序。

## Task 2: 音乐流生命周期

新增 `src/lib/server/music/stream.ts` 与 `tests/unit/music-stream.test.ts`；修改 `navidrome.ts`。

- [x] 用本地 HTTP 惰性字节流证明响应头之后仍能读取正文、响应头超时、Range 和请求取消。
- [x] 先确认失败，再实现 `fetchStreamResponse(input,init,headerTimeout=15000)`；清除响应头计时器，保留请求取消。
- [x] 不播放真实音乐，运行回归。

## Task 3: 撤回确认与结果查询

修改 `src/lib/server/publish/service.ts`、publish API/loader/Svelte、撤回测试调用；补充 `tests/integration/publish-races.test.ts`。

- [x] 在旧接口上复现新发布/新排期被旧标签页撤回。
- [x] 实现必填 `WithdrawOptions={key,expectedPublicVersionId,expectedScheduleRevision}` 与 `WithdrawalResult={withdrawn:true}`；复用重放和记忆机制。
- [x] 页面发送确认状态、区分业务失败与未知结果；发布成功刷新确认，未知撤回结果可查询。
- [x] 更新竞争测试，允许“先撤回则不发布”或“worker先发布则旧撤回冲突”两种合法串行结果。
- [x] 全量单元与适用集成、Lint、构建；独立代码复核后 Compose 更新，HTTP/桌面/移动端验收。

验证细节以审查报告为准：基线故障通过代码与本地慢流复现，新增 API 的第一轮检查是缺少接口的编译失败；最终行为回归使用真实数据库和本地 HTTP。

## 用户补充：整体工程质量

在已授权优化内追加局部改进，不引入新框架或拆分服务：

- [x] 内容类型采用共享单一定义；路径/标签映射受穷尽类型约束，发布地址复用公开地址函数。
- [x] 阅读导航契约移到共享模块；统一当前公开版本 join、卡片字段、标签和更新日期查询；updates loader 只解析请求并调用查询函数。
- [x] 将 Svelte 纳入 ESLint；共享/客户端/组件和通用路由禁止服务端运行时导入，允许被擦除的类型依赖；实际 lintText 回归证明规则生效。
- [x] 部署脚本取消自动清理，仅更新 Web；用替代 Docker 可执行文件验证真实脚本命令轨迹，不操作资源。
- [x] 修复新纳入检查的 7 项无效声明/表达式，保持 CSS 和视觉设计。
- [x] 补充模块职责、扩展检查清单与全方面审查矩阵，重新运行验证和镜像更新。

新增工程回归在修复前确实失败：客户端导入未被拦截、Svelte 被忽略、部署含 orphan 清理；修复后 6 项通过。契约与查询合并为行为等价重构，使用已有数据库回归及扩展的 updates 断言验证。
