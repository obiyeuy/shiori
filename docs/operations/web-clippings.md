# 全文收藏与剪藏导入

收藏正文与图片存放在独立内容 Git 仓库的 `clippings/<slug>/` 中，入口为 `/clippings`。收藏页面、图片与数据请求只在 `PRIVATE_SITE_ORIGINS` 允许的入口中向已登录站长开放，响应使用 `private, no-store`，不进入公开搜索、RSS 或 sitemap。公开入口返回 `404`；图片访问规则见 [文章图片](article-images.md)。

## 当前入口与运行边界

无数据库版本已移除旧工作台编辑器、`/workspace/clippings/connector` 配对页、数据库导入令牌与不可变版本接口。站点 Web 自身的 `POST /api/clippings/import` 仍返回 `404`。不要照旧文档执行数据库迁移、安装旧服务器脚本或寻找后台配对入口。

`ops/clipping-importer/` 提供独立的 Python 3.9+ 导入服务，兼容已有“Discourse Saver · 个人站收藏版”的 `format: 1` 请求协议。本目录是待安装的实现与服务模板；仓库测试通过不表示已在服务器部署。需要启用时，在私有网关中只将精确路径 `/api/clippings/import` 转发到 `127.0.0.1:5182`，其余路径继续交给站点。公网入口不得转发此接口，站点私有页面的登录与同源 CSRF 规则保持有效。

导入器拒绝绑定非回环地址；如需改变入口，只改私有网关。转发连接必须在同机或可信加密隧道内，避免令牌经过明文公网。用户脚本仍在原页面用浏览器已有权限读取帖子，不向导入器发送论坛 Cookie。

## 令牌与服务配置

令牌格式为 `clip_` 加 64 位随机十六进制字符。用密码学安全随机源在私有环境生成，将原令牌配置到用户脚本；服务端的 `CLIPPING_IMPORT_TOKEN_SHA256` 只填该令牌的 SHA-256 十六进制摘要，多个摘要用逗号分隔。不填写、含无效摘要或存储路径配置不安全时服务拒绝启动。原令牌、摘要及真实服务地址均不写入仓库。

服务模板读取 `/etc/personal-site/clipping-importer.env`，该文件应仅允许管理员读取。可配置的变量如下；路径均须为无符号链接的绝对路径，并保持彼此独立。

| 变量 | 默认值或要求 |
| --- | --- |
| `CLIPPING_IMPORT_TOKEN_SHA256` | 必填，逗号分隔的摘要；删除摘要并重启服务即可撤销令牌 |
| `CLIPPING_IMPORTER_HOST` / `CLIPPING_IMPORTER_PORT` | `127.0.0.1` / `5182`；仅接受回环 IP 与有效端口 |
| `CONTENT_BARE_REPO` | `/opt/personal-site/content.git` |
| `CONTENT_GIT_BRANCH` | `main`；专用克隆须位于同名分支 |
| `CONTENT_WORKTREE` | `/var/lib/personal-site-clipping-importer/content-worktree`；仅供导入器使用 |
| `CLIPPING_UPLOAD_DIR` | `/var/lib/personal-site-clipping-importer/uploads` |
| `CLIPPING_LOCK_FILE` | `/var/lib/personal-site-clipping-importer/importer.lock` |
| `CONTENT_HOST_ROOT` | `/opt/personal-site/content-root`；用于核对活动槽中的实际文件 |
| `CONTENT_VERIFY_IMAGE` | 建议显式指定当前部署镜像，供内容钩子校验；不要为此放宽站点 `.env` 的读取权限 |
| `CLIPPING_FETCH_IMAGES` | 默认 `0`；明确设为 `1` 才启用服务端 HTTPS 公网图片补抓 |
| `GIT_AUTHOR_NAME` / `GIT_AUTHOR_EMAIL` | 可配置内容提交身份；默认 `Personal Site` / `content@example.invalid` |
| `GIT_COMMITTER_NAME` / `GIT_COMMITTER_EMAIL` | 可配置提交者身份；默认同上 |

模板使用独立的 `personal-site-importer` 系统账户、`0077` umask 与 `0700` 状态目录，限制内存、线程、文件描述符、可写目录和 capabilities。`ExecStart` 使用安装树中的 `ops/clipping-importer/clipping_importer.py`，不能遗漏中间目录。安装时先准备模板声明的内容仓库、活动槽及状态目录，并核对账户权限。

现有 `post-receive` 钩子会运行容器内内容校验；服务账户还需要具备执行这一部署流程的权限。模板不会自动授予 Docker 组权限，也不自动创建账户、修改网关或安装服务。部署前应确定受控的验证权限与资源余量；不要为解决权限报错直接改成 root。服务限制为 256 MiB，仍须在目标主机核查与网站容器共存时的余量。

## 请求与大小限制

- `POST /api/clippings/import`，`application/json`：`{"action":"ping"}` 检查令牌，或提交 `format: 1` 的来源、标题、作者、保存模式和帖子列表。
- `POST /api/clippings/import?source=<图片原地址>&name=<名称>`，`application/octet-stream`：提交单张图片，返回绑定令牌、来源与内容哈希的 UUID 凭证。名称不用于磁盘路径。
- 每次请求只接受一个 Bearer 令牌、一个 `Content-Type` 与一个明确的 `Content-Length`；拒绝重复长度、`Transfer-Encoding`、截断正文、重复 JSON 字段和非有限数字。最多同时处理 4 个连接，正文读取总时限 15 秒。
- 源数据最多 8 MiB；单楼层 UTF-8 正文和最终 Markdown 各最多 1 MiB；最多 1100 楼，指定楼层最多 100 个。楼层编号、来源与时间必须有效，指定回复同时包含主楼上下文。
- 每张图片最多 20 MiB，每次最多 100 张、总计 100 MiB。暂存区最多 256 MiB / 512 个目录项，满额返回 `507`。只接受位图文件头；完整解码与内容结构仍由部署钩子的 `verify-export.ts` 校验，通过后才切换活动槽。

浏览器上传图片优先于补抓。补抓关闭或失败时保留正文及安全的 HTTPS 外链，结果标记 `partial`；这不表示图片已离线保存。开启补抓后，每一跳只连接已检查的公网 IP，保留原域名的 TLS 验证，忽略系统 HTTP 代理，拒绝私网、CGNAT、混合 DNS、HTTP 降级与过多重定向；单图抓取预算 15 秒，整次补抓预算 60 秒（域名解析仍受系统解析器超时约束）。不递归保存其他网页、视频或附件。

上传凭证有效期 24 小时；导入前重新核对归属、创建时间、长度、位图格式和 SHA-256。成功后保留有效凭证，重复请求仍可安全重试。服务不会批量删除过期上传；暂存目录满额时，先只读核对具体 UUID 对应的元数据、二进制文件与未完成发布，再按仓库删除规则授权逐个清理。损坏或中断写入留下的文件也计入容量，不能仅凭后缀认定可删。

## 去重、发布与失败恢复

导入器对同一规范来源复用目录；Discourse 单楼层链接保留楼层身份。slug 只由规范来源生成，校验后写入；已有不安全目录、符号链接、单文件同源收藏或重复规范来源会阻止导入，保留原件供人工核对。更新保留自己的笔记、归档状态、既有标签与未被替换的合集；标题或标签变化也会产生提交。只改变采集时间的相同正文与图片不重复提交。

导入与上传各有跨进程锁。图片使用内容哈希命名并原子写入，正文在图片完成后原子替换；旧图片原件继续保留，不自动清空图片目录。Markdown 是 Git 内容仓库中的现行文件，历史以 Git 提交保存；没有旧数据库中的独立版本、资源草稿或完整副本导出接口。

专用克隆只接受匹配的本地裸仓库、分支与干净工作区；同步只做快进，拒绝清空目录、丢弃本地改动或改写提交历史。推送后同时核对部署成功回执与活动槽中的 Git 对象内容，确认后才返回成功。具体发布机制见 [香港服务器与 Tailscale 部署](hongkong-tailscale.md)。

推送被拒绝或部署未确认时返回 `503`，提交保留在专用克隆，恢复记录位于 `<CLIPPING_LOCK_FILE>.pending.json`。`post-receive` 失败可能已经接受远端 Git 引用，导入器不会据此倒退远端历史，也不会把“文件存在”当作部署成功。修复钩子并完成保留提交的部署后重试：尚未接受的提交重新推送；已接受的提交核对活动槽后继续。远端分叉、恢复记录不匹配或工作区变脏时需人工核查，不自动 reset、rebase、stash 或清理。回执、克隆和未完成的上传仍有恢复价值，故障解决前保留。

本机通过 `sh ops/publish-content.sh "content: 发布说明"` 发布手工修改；脚本先抓取，再提交并普通合并远端提交，兼容导入器并发写入，保留本地提交哈希。冲突时停止推送并保留冲突现场，处理后重试；远端不可用时不提前暂存本地修改。

## 仓库验收

在代码仓库根运行：

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s ops/clipping-importer -v
bash -n ops/publish-content.sh
npm run check && npm run lint && npm test
```

Python 测试使用 `.local/verification/` 下的独立临时 Git 仓库和回环 HTTP 服务，结束时清理自身测试目录，不访问真实内容仓库或服务器。Node 检查使用项目要求的 Node 24；文件保留机制与测试输出范围见 [本机环境](local-environment.md)。这些检查不代替生产网关、systemd 和真实部署钩子的验收。
