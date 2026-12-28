# 内容生产链与历史 P1 接口

> 历史文档：2026-12-13 起站点已去掉数据库，内容与图片改为独立 Git 内容仓库中的 Markdown 与位图文件，下方历史 P1 章节中的编辑器、排期、媒体服务与兰空图床描述均不再适用。现行图片说明见 [文章图片](../operations/article-images.md)，部署与发布见 [香港服务器与 Tailscale 部署](../operations/hongkong-tailscale.md)。

## 当前生产链

内容与图片在独立 Git 仓库中维护。手工发布通过 `ops/publish-content.sh` 抓取、提交、普通合并并推送；剪藏导入器使用专用克隆与文件锁，生成 Markdown 和本地图片后推送同一内容分支。部署钩子验证非活动槽中的结构、frontmatter、正文和位图解码，通过后原子切换活动槽；Git 接受提交与活动槽切换成功是两个独立结果。导入器只有核对回执及实际文件后才确认成功，失败保留提交与恢复记录，不回退远端引用。

站点 Web 只读内容文件，私有收藏与图片由私有入口和站长会话保护；独立导入接口使用 Bearer 令牌，服务模板默认回环监听，不恢复旧配对页或数据库接口。实现、限制与安装前提见 [全文收藏与剪藏导入](../operations/web-clippings.md)。服务模板尚需目标服务器部署与权限验收，不能将仓库测试解释为线上已启用。

## 历史 P1 范围

本阶段增加编辑器和生产链；公开详情、搜索、RSS 页面由 P2 消费 `public_content`，工作台列表和共享布局由 P3 实现。新建/导入入口为 `/workspace/import-export`，编辑入口为 `/workspace/content/<UUID>/edit`。账号沿用 P0 唯一站长，所有工作台写请求检查同源 Origin。

## 服务接口

导入/导出当前是 Markdown 正文交换契约：导入读取首个 H1 作为标题并保留正文，导出返回正文 Markdown；slug、类型、标签、封面、描述和评论设置等元数据不保证往返。需要可重新发布的完整内容包时，必须先定义并验证版本化 frontmatter 格式，不得把当前正文导出误用为完整备份。

| 服务 | 契约 |
|---|---|
| `renderMarkdown(source, mode)` | UTF-8 正文 ≤1 MiB；返回清理 HTML、可读文本、目录、媒体引用和未解析引用；preview/public 仅媒体 URL 权限面不同 |
| `MediaService.stageUpload({name,bytes})` | 校验图片后直接上传兰空，成功登记远程映射并返回 ready；上传失败不登记，站点不写图片文件 |
| `MediaService.process(key)` | 兼容旧调用，确认媒体已 ready；本地 pending/failed 文件不再处理，需重新上传 |
| `MediaService.authorizeMedia(owner,key,variant)` | variant 为 display/original；返回已登记且校验有效的远程 URL；匿名别名仍要求 public_at |
| `Autosave.change/flush/rebase` | 单个请求在途，2 秒空闲、15 秒输入上限；CAS 冲突保留本地；手动核对服务器后 rebase |
| `EditorService.snapshot/restoreVersion` | 快照不可变；restore 需预期修订，仅生成新编辑稿，不改公开或排期 |
| `PublicationService.runPreflight` | 锁定内容读取确认修订，校验字段/slug/标签/媒体可读性；不请求外部资源 |
| `publishNow(id, options)` | options 含随机 UUID key、revision、expectedScheduleRevision、important、keepSchedule；同 key 同参数返回原结果，不同参数拒绝 |
| `createSchedule` | 另含带时区 Date runAt，必须晚于服务端当前时刻；固定快照；排期确认号在同一内容历代任务间不重复 |
| `updateSchedule` | 需排期 id/revision，cancel/retry/time/version 为显式操作；拒绝已结束任务 |
| `withdrawPublication` | 内容锁下移除公开指针/检索投影并取消全部未结束排期，保留历史及已公开媒体 |
| `scanDueSchedules` | 最多取 100 个到期任务，内容锁→任务锁，事务提交发布事件/投影/授权/结果，自动补发有效任务 |

公开查询必须同时遵守 `content_items.public_version_id`；严禁查询草稿作为公开回退。`versions.published_at` 是 P0 历史字段，P1 非公开快照也需写它，不应用于计划发布时间或实际公开时间；实际公开时间读 `public_content.published_at` / `publication_events.created_at`，首次公开读 content_items。RSS ID 固定为 `urn:uuid:<content UUID>`。历史 alias 只解析当前公开指针。

`media_references` 保留每次修订和版本记录；当前稿引用用 content_id + drafts.revision 匹配，历史记录不自动清理。媒体 ready 与站内别名 public_at 是不同维度；发布授权与公开指针同事务。兰空直链在草稿上传时即公开，撤回文章不删除图床图片。

## 媒体存储

- 文章封面、正文和图库图片直接托管兰空，后台 `/workspace/settings/image-host` 配置上传地址、图片域名、相册与加密令牌。项目静态图和字体继续由 `static/` 提供，详见 [现行文章图片说明](../operations/article-images.md)。
- 本机和生产 Compose 均不挂载媒体目录，不要求 `MEDIA_ROOT`、`MEDIA_ROOT_PATH` 或 `MEDIA_PATH`。旧媒体根路径仅用于显式一次性迁移及校验后清理。
- PNG/JPEG/WebP/GIF/AVIF ≤20 MiB，总解码像素 ≤40MP。站点检查格式和尺寸后上传原始字节，核对兰空返回的 MD5，不生成本地压缩图。新媒体的 original/display 映射指向同一图床文件；历史迁移仍保留已有两种变体。PDF 和视频使用外部附件链接。
- `media:<UUID>` 指向展示图；`media:<UUID>/original` 指向原文件；有意义图片需 alt，装饰图写 `![](media:<UUID> "decorative")`。逻辑引用用于站内元数据和引用管理，浏览器实际请求 HTTPS 图床直链；标准 HTTPS Markdown 图片可直接渲染。
- 工作台媒体别名保留认证与 no-store，公开别名检查发布授权后跳转到图床；直链可公开读取，撤回或移除引用不自动删除图片。
- Compose 保留 `BODY_SIZE_LIMIT=110M`，图片上传端点独立限制 20 MiB。上传失败不会在正文中插入不可用引用。

## 排期 worker

加载可信环境文件后运行 `pnpm worker:schedules`；每轮结束后约 30 秒再扫描，`pnpm worker:schedules --once` 仅运行一轮。不要在每次 HTTP 请求触发排期。SIGTERM 等待在途事务后关闭；断连自动释放数据库锁，未提交操作回滚，重启重试仍有效任务。

首次瞬时失败后分别等待 1/5/15 分钟，最多三次自动重试（总计四次尝试）。校验错误立即 failed，失败任务仍占该内容未结束排期位置。手动 retry 明确重启有限尝试周期并审计。处理期间没有已提交的永久 running 标记；worker 崩溃不留下无限期占用。

`compose.yaml` 的 pipeline profile 提供独立 worker 配置；默认不启用。本轮仅编辑配置，不运行 Compose up 改变原有服务。服务器部署/监控/备份由 P4 与用户后续部署流程处理。

## 验证约束

`pnpm test` 使用实际 PostgreSQL，新 schema 永久保留。浏览器测试使用安装的 Chrome（可通过 `CHROME_EXECUTABLE` 指定绝对路径）和端口 5201，P0 HTTP 测试用 5199。浏览器 profile、截图、上传测试文件保留；不执行清理目录。

本机磁盘曾测得可用 9.9%，故生产保护正确拒绝新媒体。媒体成功路径测试只替换 statfs 容量采样，仍用实际 sharp、文件系统和数据库；不能把它解释为服务器资源验收通过。P5 仍需实际 IME、读屏和完整站点验收，P4 需恢复演练。
