# 部署、备份与恢复运行手册

2026-11-24：已在腾讯云部署 Docker 网站、数据库与排期 worker，用户限定通过 Tailscale IP 访问。当前入口及备份、Termix 卡片收尾状态见 [腾讯云与 Tailscale 部署](tencent-tailscale.md)，没有开放公网或更改公网 DNS。本地和生产模板统一使用 `personal-site`，每台 Docker 主机二选一，不同时运行。其他目标的域名/TLS/Cloudflare、服务器空间与端口仍须在部署前核验。`SITE_IMAGE` 必须填写审阅后的 `仓库@sha256:摘要`，不可使用 latest。

## 本机当前入口

本机 Docker 网站继续运行，实际端口、配置与 Node 路径见 [本机环境定位](local-environment.md)。迁移到腾讯云没有删除或替换本机数据库。该文档也记录了部署脚本与删除限制的约束，优先按该约束执行。

## 生产准备

使用 `ops/compose/production.compose.yaml`，项目名 personal-site，独立网络和数据库卷，Web 默认仅绑定 127.0.0.1:5180。腾讯云显式设置 `SITE_BIND_HOST=100.127.175.51`，只发布 Tailscale IP。数据库不发布主机端口。模板不包含 Docker socket、SSH key 或 root Web；Web 只读挂载状态目录。腾讯云的镜像构建、数据库迁移、容器启动与 IP 入口已验证；其他目标的部署和入口切换仍需另行核验与授权。

文章图片使用兰空，生产模板不要求本地媒体目录或 `MEDIA_PATH`，详见 [文章图片与图床设置](article-images.md)。状态文件由备份专用账号创建，以组读权限 0750/0640 挂载给 Web。Web 账号不能写备份和回执。模板使用 `json-file`，不传入 Docker 拒绝的 `max-size: "-1"`；部署前核对 Docker daemon 未配置自动轮转，未设置限额时默认持续保留日志。通过 `docker compose logs --tail 200 web` 查看。日志持续占用 Docker 数据盘，需要容量监控。更新须核对当次授权及删除限制；历史授权不允许自动清理镜像、数据卷、媒体、备份或无关资源。

已有独立日志接收器时，可按顺序叠加 `-f ops/compose/production.compose.yaml -f ops/compose/external-logging.compose.yaml`，并设置 `SITE_SYSLOG_ADDRESS`（例如受控本机接收器 `tcp://127.0.0.1:514`）。覆盖文件需要 Compose 2.24.4 以上。先执行 `config --quiet`；应用后检查接收端能收到 Web、数据库、迁移、排期日志。覆盖文件不创建接收器，也不更改远端保留策略；接收器应配置权限、限额和容量告警。不要向公网明文发送日志；远端连接应使用受控加密网络或 Docker syslog TLS 配置。切换日志驱动需要重建相应容器，先核对当次部署范围。

先对全新目标执行受控迁移，再启动 Web；排期为独立 jobs profile，恢复验证时始终不启动。迁移从 0000 到 0004 按校验和执行。本机通过 `sh ops/site.sh status` 查看，不另起预览项目。`deploy` 脚本现仅执行配置校验、构建和更新 Web，保留旧镜像与其他服务；本机验收仍遵循显式 Compose 流程，详见本机环境定位。生产更新使用固定项目名 `personal-site` 与审阅后的镜像摘要，先审查更新步骤是否符合保留要求，不自动移除 orphan 容器；按需启用 jobs profile。迁移使用已有服务的 `exec` 或 maintenance profile 的 `up`，不要反复用 `run` 留下临时容器。已有生产数据库卷须通过 `DB_VOLUME_NAME` 指向原卷，不能因项目名变化创建空库。

Compose 将数据库地址、用户和原始密码通过 `PGHOST`、`PGPORT`、`PGDATABASE`、`PGUSER`、`PGPASSWORD` 独立注入，特殊字符不需要 URL 编码。完整 PG 字段优先于 `DATABASE_URL`；仅有部分 PG 字段会拒绝启动。开发工具仍可只提供 `DATABASE_URL`，URL 中的保留字符须编码。排期镜像在构建阶段预编译 TypeScript，生产运行 `node workers/scripts/schedule-worker.js`，不会启动 tsx、建立 IPC socket 或写运行时转译缓存，因此保持根文件系统只读。

CI 使用独立 PostgreSQL，除单元、集成和构建外，还执行 `node scripts/verify-retained.mjs --smoke`：保留独立 schema，验证到期发布、生产首页、构建资源、登录及会话。CI 通过 `SMOKE_WORKER_IMAGE` 指向刚构建的镜像，worker 在 `--read-only` 容器中真实运行一轮；停止的测试容器保留。手动本机执行同一入口时默认以 Node 文件权限禁止所有写入，无需创建额外容器。

## 密钥与备份

备份 CLI 使用 Node 标准 AES-256-GCM 加密每个文件，每文件随机 nonce；Ed25519 签名清单。`BACKUP_ENCRYPTION_KEY_FILE` 是 32 字节随机密钥文件；`BACKUP_SIGNING_KEY_FILE` 是 Ed25519 私钥 PEM；`BACKUP_VERIFY_KEY_FILE` 是对应公钥 PEM。私钥/加密密钥权限必须 0600，位于工作区及备份目录之外，独立加密保存副本。仅在备份专用账号环境设置路径，不能传给 Web，不能把密钥正文写进日志或命令行。

配置完整 PG 连接字段（或 `DATABASE_URL`）、`BACKUP_ROOT`、`BACKUP_STATUS_ROOT`、`BACKUP_KEY_ID` 后运行 `sh ops/backup/server-backup.sh`。全部媒体已迁移兰空时无需 `MEDIA_ROOT`；若仍有历史本地 `file_key`，备份会要求明确提供旧媒体目录。每次创建 UUID 目录，所有写入为独占新文件。失败集保留，不写 complete 标记。只有文件加密、校验、签名通过后写 complete 与成功记录。

数据库转储采用本应用的版本化逻辑格式：在同一 REPEATABLE READ 事务中导出所有当前 schema 业务表、不可变迁移 SQL、媒体清单与 pg_export_snapshot 标识。它不是 pg_dump，也不覆盖 PostgreSQL 全局角色、扩展或其他 schema；恢复工具按迁移重建表和约束，再以类型化 JSON 导入，未知表直接拒绝而不忽略。可选 pg_trgm 索引需恢复后单独启用。数据库账号、SESSION_SECRET、OAuth 密钥等运行环境通过独立密码管理器恢复；keyId 仅为密钥引用。创建时通过 SQL 游标每批最多 250 行串行生成 JSON，并流式加密及计算校验和；媒体文件、校验和与 SSH 拉取也使用流，不再保留全部媒体字节或施加 512 MiB 单文件上限。签名清单仍为 format 1，兼容旧 database.json。验证不保留媒体明文；恢复先验证整个备份集，再将媒体流式解密到私有待认证文件，只有 GCM 标签、字节数和校验和均通过后才发布到目标路径，发布使用不覆盖已有目标的硬链接；私有暂存文件在成功或失败后均保留，成功时两个路径共用文件字节。验证和恢复仍会在内存中解析完整 database.json，且单行、迁移 SQL 与清单大小仍影响峰值内存；数据库达到 GiB 级前须按代表性数据演练，不能据此宣称恢复内存已恒定。

media_variants 的远程 URL、key、相册和引用均随数据库备份，图床原图及其数据库、配置需要由图床正式备份单独保护。仍有历史本地文件时，所有非空 file_key 都纳入，包括未引用、历史及原图；快照后上传属于下一集。当前磁盘空间不足时不运行真实大体量备份；测试使用隔离小语料。

format 1 的 `manifest.json` 统一限定为 8 MiB；创建端在签名及 complete 标记之前检查，拉取与本地验证使用同一边界。超过边界会保留未完成集并报告失败，不再把 Mac 无法拉取的集合宣布为成功。这个限制取决于清单条目与迁移元数据数量，与单个媒体文件大小无关；接近边界时需先升级受控格式与两端工具，不能通过清理已有媒体绕过。

## Mac 拉取与回执

配置专用只读 SSH 别名 `BACKUP_READ_HOST`，固定 `BACKUP_REMOTE_ROOT`，本地 `BACKUP_ROOT`、待拉取 `BACKUP_SET_ID`，以及受限接收账户 `BACKUP_RECEIPT_HOST`。执行 `sh ops/backup/mac-pull.sh`：只读 cat 传输，验证签名/密文校验/GCM，再生成 pending-receipts 文件，最后通过 SSH stdin 发送。没有 rsync --delete 或目录清理。现存文件与远端不同立即失败并保留，须人工核对；不覆盖已存在的不同产物。

接收账户必须配置 forced command 为 `ops/backup/receipt-command.sh`，禁用 PTY、转发、通用 shell，不解释 SSH_ORIGINAL_COMMAND；读账户与回执账户分别最小授权。接收只认已有完整集 ID、清单摘要、数量和字节数。重复成功幂等，最新恢复点按服务器签名的 snapshotAt 排序，不按 Mac 自报时间。回执提交失败时保留本地 pending 文件，重新发送同一文件即可；服务端成功只说明受信 Mac 报告已验证，不证明远端磁盘永久可靠。

## 评论导出与容量

`node node_modules/tsx/dist/cli.mjs scripts/backup.ts giscus` 使用 `GISCUS_REPOSITORY` 与 0600 `GISCUS_TOKEN_FILE`，按 GraphQL 分页导出 Discussions、评论及回复，任何限流/分页失败不记成功，独立写 giscus-export 状态。令牌仅 CLI 使用，没有创建 OAuth 应用。当前未配置真实令牌，网络行为仅模拟验证。

`node node_modules/tsx/dist/cli.mjs scripts/collect-storage.ts` 采集 MEDIA_ROOT、BACKUP_ROOT、DATABASE_STORAGE_PATH，按设备号去重，任一文件系统可用比例低于 10% 即写入失败状态；每分钟调度由部署操作者配置。还应将 Docker 数据目录纳入 DATABASE_STORAGE_PATH 或另行监控，避免保留日志占满宿主机。每日服务器备份/评论导出、Mac 拉取同样由部署操作者配置。未安装系统定时任务。

## 隔离恢复

设置本机 `DATABASE_URL`（需有创建独立数据库的权限）、`RESTORE_ROOT` 及备份密钥路径，执行 `node node_modules/tsx/dist/cli.mjs scripts/backup.ts restore <备份集UUID>`。只接受 loopback 数据库，创建随机 restore_ 数据库与全新目录；绝不覆盖原数据库，不删除旧文件。校验失败则不导入。

恢复后所有会话撤销、OAuth attempt 消耗、未完成排期取消、Giscus 禁用；不启动任何 worker/备份服务。恢复报告记录快照点、目标数据库、媒体目录、实际耗时及成功/失败。人工核对内容、媒体、版本、权限，再决定正式切换，不能把“能读取 JSON”当作完成恢复。失败数据库和文件保留供排查。

## 尚需真实环境验证

服务器硬件/容量、独立端口、域名/TLS/Cloudflare、SSH 权限、Mac 回执实际链路、真实 Giscus API 权限、代表性数据规模与性能尚未验证。这些是上线门禁，不因本机测试通过而自动通过。

状态文件使用追加且不可变的独占文件。Web 缓存历史摘要，目录变化时仅解析新增记录，最长五分钟重建一次以发现人工修改；每次读取仍按当前时间判断过期和未来时间。损坏记录保留并显示读取失败，修复后会重试，不自动清理历史文件。
