# 部署、备份与恢复运行手册

当前代码以单个网站进程运行，内容从 Markdown 目录读取，站点配置随镜像打包，无数据库连接、迁移、站长初始化或排期服务。真实部署状态、磁盘检查、不可变镜像摘要和回退步骤见 [腾讯云与 Tailscale 部署](tencent-tailscale.md)。代码更新不代表服务器已部署。

## 生产准备

使用 `ops/compose/production.compose.yaml`，只更新 `personal-site-web`，监听地址由 `SITE_BIND_HOST` 和 `SITE_PORT` 明确指定。内容与状态目录只读挂载，进程没有 Docker socket 或 SSH key。镜像必须使用审核后的不可变摘要；启动前核对服务器磁盘余量。

设置独立的 `SESSION_SECRET`，并配置 `OWNER_PASSWORD_DIGEST` 或完整的 GitHub 客户端与站长数字 ID。摘要兼容原有 Argon2 格式；含 `$` 的摘要在 Compose 环境文件中使用单引号，避免插值。真实凭据不得提交到 Git。

`PUBLIC_SITE_URL` 是规范公网地址。`PRIVATE_SITE_ORIGINS` 仅列出允许工作台、收藏、登录、退出及认证的私有入口，逗号分隔，必须是完整 origin。生产未配置时私有区全部为纯 404，公网页面也不显示私有入口。HTTP Tailscale origin 还需要 `TAILSCALE_HTTP=true`。代理必须覆盖转发协议、主机和客户端地址头，且只能由受信入口访问网站监听端口。

GitHub OAuth 回调为当前白名单私有入口下的 `/auth/github/callback`，在 OAuth App 中配置对应地址。登录不跳到公网入口。无状态会话最长七天，空闲二十四小时失效；退出仅清除 Cookie，全部下线通过轮换 `SESSION_SECRET` 并重启进程完成。登录限流只在单进程内有效，进程重启会重置计数。

站点名称、简介、横幅和评论配置在 `src/lib/config/site.json`；服务导航在 `services.json`；主题配置在 `theme-studio.json`。开发模式可在外观页保存主题，生产模式仅供预览。更新这些配置后重新构建镜像。

审计事件为 stdout 单行 JSON。Compose 默认使用 `json-file`；日志存储和保留由既定运维策略管理，不在网站更新时调整。独立日志接收器可用 `ops/compose/external-logging.compose.yaml` 叠加配置，该覆盖文件只针对网站服务，不创建接收器。

部署不得执行 `down`、`prune`、批量镜像清理或数据库/媒体清理；不得自动移除其他容器。旧数据库容器、卷、导出、媒体与正式恢复点均需单独按具体对象核对授权。不要直接使用 `ops/site.sh deploy` 作为腾讯云部署入口，遵循服务器文档中的显式流程。

## 内容校验与验证

内容发布流程继续调用 `scripts/verify-export.ts --structure-only --allow-draft-errors`，校验受支持目录、Frontmatter、图片与路径边界，不依赖旧数据库导出模块。

`pnpm check`、`pnpm lint`、`pnpm test:unit` 和 `pnpm build` 无需数据库。集成测试在构建后运行；`CLIPPING_BUILD_ROOT` 可指定 adapter-node 输出目录。`node scripts/verify-retained.mjs --smoke` 构建并验证生产 HTTP、私有入口 404、签名登录、禁止生产主题保存及同源 CSRF。文档元数据 worker 保留独立构建与只读运行测试。

## 现有备份集兼容工具

正式长期保护继续由既定备份系统管理。本次代码改造不改变备份范围、调度、保留策略，也不删除任何恢复点。数据库备份创建与数据库连接恢复代码已经移除，旧的 `server-backup.sh` 入口随之移除；部署时由操作者核对现有独立任务，不能把缺失脚本当作已完成备份。

`node node_modules/tsx/dist/cli.mjs scripts/backup.ts` 保留 `pull`、`verify`、`receipt` 和 `giscus`：

- `pull` 只读拉取既有签名备份集，保留不一致文件供核对。
- `verify` 检查既有 format 1 清单、签名、密文校验和及 GCM，不连接数据库。
- `receipt` 接受与完整备份集一致的回执。
- `giscus` 使用专用令牌导出 Discussions、评论及回复，失败不记录成功。

AES-256-GCM 加密密钥为 32 字节，Ed25519 密钥用于清单签名。密钥文件置于仓库与备份目录之外，私钥及加密密钥权限为 0600，仅供专用账号使用，不传给网站进程。format 1 清单限制为 8 MiB。校验旧备份时仍会在内存中解析完整 `database.json`，这是离线兼容能力，不提供应用数据库恢复入口。

Mac 拉取及回执继续使用 `ops/backup/mac-pull.sh` 与 `receipt-command.sh`。只读账户与 forced command 回执账户分别授权，禁用 PTY、转发和通用 shell；回执不证明远端磁盘永久可靠。现存备份资源不因移除网站数据库依赖而获得删除授权。

## 运行记录与容量

状态文件使用独占写入的不可变 JSON，网站只读展示。历史摘要缓存按目录变化增量读取，最长五分钟重建；损坏文件显示读取失败，修复后重试，不自动清理历史。

`scripts/collect-storage.ts` 采集 `CONTENT_ROOT`、`BACKUP_ROOT`，按设备号去重；任一文件系统可用比例低于 10% 即记录失败。Docker 数据目录及其他服务容量由既有外部监控覆盖，不能因为本脚本不再读取旧数据库变量而取消监控。评论导出、Mac 拉取和正式备份的调度仍由运维系统管理。
