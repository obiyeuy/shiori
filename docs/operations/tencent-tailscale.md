> 历史文档：2026-12-13 起个人站已迁至香港服务器且不再使用数据库，见 [香港服务器与 Tailscale 部署](hongkong-tailscale.md)。本文仅保留腾讯云时期的部署记录。

# 腾讯云与 Tailscale 部署

当前代码已移除数据库运行依赖，Compose 仅保留网站进程。部署新镜像前须设置 `OWNER_PASSWORD_DIGEST`（原有 Argon2 摘要）或 GitHub 站长凭据，并把内网入口写入 `PRIVATE_SITE_ORIGINS`。公网入口不提供登录和工作台；GitHub 回调使用当前私有入口。配置文件随镜像打包，生产主题页不能保存。

本次改造未连接或变更服务器。下文数据库容器、转储及正式备份描述记录既有部署状态；旧数据库资源和正式备份策略须独立核对并取得对应授权，不能在更新网站镜像时清理或调整。内容发布钩子及 `scripts/verify-export.ts` 保持可用。

2026-12-13 运行时依赖瘦身上线：`personal-site-web` 更新为 `personal-site:slim-deps-20261212`（`linux/amd64`，提交 `35a497e`，镜像 ID `sha256:36ad1ae3dd882789dcf0948ddc3a54548ef4bec77f03fa3f53aeeb075d2f963e`，归档 SHA-256 `ed9111ff76d31f8740bed384a94b514d3a8868517e3f964dd8156d440738e2cb`，已更新 `release/site-image.tar.gz`、`release/deployment.json` 与 `.env` 的 `SITE_IMAGE`；部署前材料保留于 `/opt/personal-site/release/slim-deps-pre-20261212/`，可回退到 `personal-site:refactor-clean-20261212-r2`）。`mermaid` 只在浏览器端动态引入，已由 Vite 打进客户端产物，服务端产物不引用该包，故移入开发依赖：运行时 `node_modules` 由 317 MB 降至 128 MB，镜像压缩体积由 190 MB 降至 148 MB。验收：镜像内服务端入口可正常加载，`mermaid` 客户端分片（22 个）仍由站点返回 `200`；内容发布钩子使用的 `verify-export.ts` 在新镜像中通过（`ok: true`）；Tailscale 入口桌面端（1384×900）与移动端（375×812）对 `/`、`/articles`、两篇长文、`/login`、`/nonexistent-404-check` 实测 `fontViol=0`、`overflow=false`、破图 0、请求失败 0、控制台错误 0（404 页主文档除外），公网 `https://<TX_PUBLIC_IP>:80` 返回 `200`。同日经授权停用并删除同机的 `zotero-pdf2zh-v3` 容器与镜像（3.36 GB；`/opt/zotero-pdf2zh` 与其配置卷保留）；其 17 条构建缓存记录在 Docker 29 containerd 存储下显示为不可回收，磁盘尚未释放。部署后磁盘余量 5.3 GB（86%）。

2026-12-12 代码精简与公开站解耦上线：`personal-site-web` 更新为 `personal-site:refactor-clean-20261212-r2`（`linux/amd64`，提交 `3b693de`，镜像 ID `sha256:48f988a171cb544c6ad6e23e7354bee668f91e7a6d8f650e72cb89431735372e`，归档 SHA-256 `fde8afe05cafb19fffec69ed3b38aae32483b242f941bf338d2c785a3678e0b8`，已更新 `release/site-image.tar.gz`、`release/deployment.json` 与 `.env` 的 `SITE_IMAGE`；部署前的 `.env`、`deployment.json` 与镜像链接保留于 `/opt/personal-site/release/refactor-clean-pre-20261212/`，可回退到服务器上仍保留的 `personal-site:perf-ux-20261212-r2`）。本轮 4 项：A) `tx-vm` Caddy 重建并释放 2.1 GB 磁盘；B) 后端精简废弃模块与旧字体（`0974fa7`）；C) 前端解耦公开站布局、拆分超大组件并统一导航与主题令牌（`b066a40`）；D) 内容仓库 10 篇 `local-demo-*` 设为草稿（内容提交 `f5b7113`，原子切换至 `slot-a`），`site_settings` 的 `featured-content` 与 `home-projects` 同步更新。首次上线的 `personal-site:refactor-clean-20261212`（提交 `b066a40`，镜像 ID `sha256:62350567…`，归档 SHA-256 `684a581b793cb1cb7c63d16d1107f61655377facd5085f3530d572c5e3c431e2`）验收发现：根布局解耦后未匹配地址落到 SvelteKit 默认错误页（裸 `<h1>404</h1>`，无公开站壳与霞鹜文楷），已由 `3b693de` 新增 `(public)/[...missing]` 兜底路由修复并以 `-r2` 重新上线；首版镜像 `personal-site:refactor-clean-20261212` 与归档 `site-image-refactor-clean-20261212.tar.gz` 已于同日经授权清理（清理后磁盘余量 5.8 GB，85%）；分支历史随后改写以移除提交信息中的工具署名，文中提交号均为改写后的值。桌面端（1384×900）与移动端（375×812）在 Tailscale 与公网两个入口 Playwright 冷加载实测：首页只显示 2 篇真实文章、无 `local-demo` 引用；`/`、`/articles`、两篇长文、`/login`、`/nonexistent-404-check` 均为 `fontViol=0`、`overflow=false`、`cspErrors=0`、`otherErrors=0`、`failedReqs=0`（404 页主文档除外），匿名 `/clippings` 链接为 0；两篇长文各 6 张配图的灯箱点击展开、Esc 关闭正常；404 页返回 `404` 并在公开站壳内渲染 `PublicError`（“这一页去散步了”）；`/login` 不渲染 `.site-header`，加载的 27 个 JS/CSS 中没有公开站壳标记。Tailscale 冷首屏传输：首页桌面 1,322 KB（字体 718 KB）/ 移动 1,034 KB（字体 666 KB），长文 1.3–1.6 MB，`/login` 643 KB；公网 HTTPS 入口约少 100 KB。`/fonts/Space-Grotesk-600.woff2` 与本次加载的 31 个 `/fonts/wenkai-v2/*` 切片均返回 `public, max-age=31536000, immutable`；公网 `https://<TX_PUBLIC_IP>:80` 返回 `HTTP/2 200`。Tailscale HTTP 入口上 Chrome 会输出“Cross-Origin-Opener-Policy header has been ignored”控制台提示，原因是非 HTTPS 源不可信，之前的版本也有，公网 HTTPS 入口为 0，不计为应用错误。部署后磁盘余量 7.5 GB（81%）。

2026-12-12 性能、安全与体验优化上线：`personal-site-web` 更新为 `personal-site:perf-ux-20261212-r2`（`linux/amd64`，提交 `b486eb6`，镜像 ID `sha256:b10f624f98d4bc0cbd9a5aa88270197e4fba5386d5dfdb4a8317b035b6f972d9`，归档 SHA-256 `17821cb42e22243db1436c1bb81b0d8719def5b736825d1902acdc226bd7e30f`，已更新 `release/site-image.tar.gz` 与 `release/deployment.json`）。服务器侧完成 3 项变更：1) `/opt/service-ip-gateway/port80.cfg` 后端启用 `send-proxy-v2`、`/opt/service-ip-gateway/Caddyfile` 的 `:15180` 启用 `proxy_protocol { allow 127.0.0.1/32 } tls` 修复公网登录限流真实 IP 透传（原配置已备份至 `/opt/personal-site/release/markdown-storage-pre-20261212/`）；2) Caddy 两个个人站站点块为 `/fonts/*` 与 `/_app/immutable/*` 下发 `Cache-Control: public, max-age=31536000, immutable`、为 `/images/*` 下发 `public, max-age=604800, stale-while-revalidate=86400`；3) 经授权清理闲置文件 `/opt/personal-site/rclone/rclone.conf`。应用侧完成霞鹜文楷按字频切片 `wenkai-v2`、公开页改为 `private, no-cache` 恢复 bfcache、`/content-assets/` 改为 `stat` 缓存 ETag + 流式响应、元数据工具补 30s 读取超时与按 IP 限流、CSP 精确哈希清零 Svelte 5 水合报错、文章图片灯箱放大、匿名隐藏导航 `/clippings`、`ContentStore` 后台重检与未来日期保护，以及本地采集脚本 `scripts/clip-url.ts`。线上桌面端与移动端 Playwright 复测通过：冷首屏字体由 2,778 KB 降至 927 KB（桌面）/ 901 KB（移动），`cspErrors=0`、`otherErrors=0`、`failedReqs=0`、`fontViol=0`、`overflow=false`、匿名 `/clippings` 链接为 0、文章灯箱展开/切换/Esc 关闭正常；公网 `https://<TX_PUBLIC_IP>:80` 返回 `HTTP/2 200`。部署后磁盘余量 6.8 GB（83%，含多份历史回退镜像，后续可经授权清理旧版）。

2026-12-12 Markdown 文件系统存储重构与 Tailscale Git 发布上线：`personal-site-web` 更新为 `personal-site:markdown-storage-20261212`（`linux/amd64`，镜像 ID `sha256:025ffe9d2d7e65d2fd871cee618434a2f25e72494bebff61095e51da9707a1bc`，归档 SHA-256 `1dac862d13499da461619947d8de602fe334f9a525884e61345373daa7b2e647`，已更新 `release/site-image.tar.gz` 与 `release/deployment.json`；部署前配置与数据库转储回退材料保留于 `/opt/personal-site/release/markdown-storage-pre-20261212/`）。6 类公开内容与站长私有 `/clippings` 彻底迁出为自包含 Markdown + 同目录 `assets/` 原图（20 篇 `content_items` 含 12 篇公开与 8 篇草稿、4 篇收藏、30 张兰空原图全部无损拉回并通过 `sharp` 校验，线上页面 0 兰空外链）；原 PostgreSQL 旧内容/媒体/收藏表暂完整保留以便回退，仅将 `site_settings` 中 `featured-content` 与 `home-projects` 迁移为 `type/slug`。内容发布采用内网裸 Git 仓库 `/opt/personal-site/content.git`（仅走 Tailscale SSH，自动随 `/opt/personal-site` 进入每日 Restic 备份）：本机 `/Users/yyb/Projects/personal-site-content` 推送至 `main` 后，由 `/opt/personal-site/ops/deploy-content-git.sh`（`post-receive` 钩子）写入非活动槽、经只读容器（`--user 1000:1000`）执行 `verify-export.ts` 全量校验后 `mv -Tf` 原子切换 `/opt/personal-site/content-root/current`，并写入 `/opt/personal-site/status/content-sync/` 状态记录（首次推送 `14e6fd8` 已成功切换至 `slot-b`）。桌面端（1384×900）与移动端（375×812）9 个核心页面 Playwright 实测通过：0 溢出、0 破图（两篇长文 14 张 `/content-assets/` 配图正常加载）、所有可见中文均为本地 `LXGW WenKai`；草稿页与草稿图片返回 `404`，未登录 `/clippings` 返回 `303`、`/clippings-assets` 返回 `401`，已下线旧路由返回 `404`；公网 `https://<TX_PUBLIC_IP>:80` 与 Tailscale `http://<TX_TAILSCALE_IP>:5180` 均返回 `200`。部署后磁盘余量 8.2 GB（79%）。

2026-12-12 合并为单个网站容器：`personal-site-web`（`personal-site:single-web-20261212`，提交 `1b7fe80`）同时服务公网 `https://<TX_PUBLIC_IP>:80`（haproxy:80 → Caddy:15180）与 Tailscale `http://<TX_TAILSCALE_IP>:5180`（Caddy 新增仅绑定 tailnet 地址的站点块），网站只监听 `127.0.0.1:5181`。两个入口都可登录后台，CSRF 要求 Origin 与当前入口一致。排期发布改在网站进程内运行，不再有 `personal-site-web-public` 与 `personal-site-scheduler` 容器；回退材料见 `/opt/personal-site/release/single-web-20261212/`。同日修复音乐下载器过期删歌不清理 `tmp` 的问题并清除 4.81 GB 残留，磁盘余量 8.8 GB（77%）。上一条记录中“公网入口为 15180”的说法有误：15180 是 Caddy 内部端口，公网地址是 `:80`。

2026-12-12 审查修复部署：Web、公网入口 `personal-site-web-public` 与 scheduler 统一更新为 `personal-site:review-fixes-20261212`（提交 `f8ef223`，镜像 ID `sha256:615eef73…`，归档 SHA-256 `41740998627eae97dd8dd5f8f87a397dcee437d6334082af8bd8cecea207f469`，已链接为 `release/site-image.tar.gz`）。此前公网入口仍停留在 12/02 的 `7bef6bbd`，现与 Tailscale 入口一致。执行了 `0011_public_read_indexes`（仅新增 3 个索引）。部署前磁盘仅余 1.6 GB（96%），经授权删除未使用的旧网站镜像 `tx-20261124-01a20c6e`、`clippings-20261202` 及两个已退出的迁移容器，并将 journal 压缩到 100 MB，部署后剩余 2.4 GB（94%），仍需关注；`/opt/music-discovery/tmp`（5.4 GB，下载器按设计保留的每次下载尝试）未处理。回退材料与部署前数据库转储在 `/opt/personal-site/release/review-fixes-20261212/`。公网入口实际为 `https://<TX_PUBLIC_IP>:15180`（Caddy → 127.0.0.1:5181）。

2026-12-02 字号修正：去掉窄屏回复被放大为 `1rem` 的覆盖规则，回复预览和完整正文统一为 `0.84rem`。本机与腾讯云已同步；手机正文实测约 15.5px、回复约 14.8px，桌面正文约 16px，展开后字号一致。当前 Web / scheduler 镜像为 `personal-site@sha256:7bef6bbd18473842fe693fda9c6f8e2484993a8f1d560c61980872f37aa59af5`，正式恢复包 SHA-256 为 `f6275999eb4d040cafe9d6e77359df9484642c3a6125379013eec7aa8647bc24`。本次回退材料在 `/opt/personal-site/release/clippings-reply-font-20261202/`；下方回复区版本为历史记录。

2026-12-02 回复区更新：原帖回复改为紧凑列表，长回复显示三行预览并支持展开 / 收起，定位楼层时自动展开。当前 Web / scheduler 镜像为 `personal-site@sha256:61d80fad5ae52b4b8dfffd944b32870486d9197cee5e723634878029be4ef886`；正式恢复包 SHA-256 为 `2a56c73934b032346452de5530a42ee24abdae829510e35bd7b575825af98b5a`，已登记到 `/opt/personal-site/release/deployment.json`。本机 5181 已同步最终版本，桌面 / 手机及线上展开交互验收通过；没有数据库迁移或收藏数据覆盖。用户批准的临时包、构建字体副本和固定清单缓存已精确清理，回退材料保留于 `/opt/personal-site/release/clippings-replies-20261202/`。正式备份策略未改变，尚未确认新版进入新的 Restic 保存点。详见 [验收记录](../verification/2026-12-02-web-clippings.md)。

2026-12-02 前台更新（历史）：收藏阅读入口已移至 [前台收藏](http://<TX_TAILSCALE_IP>:5180/clippings)，仍为登录后仅站长可见；后台保留整理和脚本配对。当时 Web / scheduler 镜像为 `personal-site@sha256:2f008f2ac52189e67cde2c282efad022e6c6626f08074fb24b4a4158ec20f27b`，恢复包 SHA-256 为 `9ddc66c6679b95519e1567b69cb745cd85542f43f296de39f399cce52220c55c`。本次无数据库迁移或数据覆盖，22 张业务表指纹不变。回退材料在 `/opt/personal-site/release/clippings-front-20261202/`；当时的本机磁盘同步限制已在上述回复区更新中解决。下方更早的镜像和入口为历史部署记录。

2026-12-02 更新：全文收藏与油猴接入已上线，入口为 [收藏库](http://<TX_TAILSCALE_IP>:5180/workspace/clippings) 和 [油猴配对页](http://<TX_TAILSCALE_IP>:5180/workspace/clippings/connector)。当前 Web / scheduler 使用 `personal-site@sha256:a8bab496171575c7239f6716b64852ab561b5b7c75fd9f96ad7721fdd516df19`（`linux/amd64`）；正式恢复包 SHA-256 为 `6927685b6704ecc10aee0cb1b1e6c07cef0bf42b7d02469e62534535eda36d03`。仅新增 `0009` / `0010` 迁移及本任务的 4 条收藏、3 个版本、7 张兰空图片的元数据；原有 16 张稳定业务表指纹保持一致。详细验收和回退材料见 [本次记录](../verification/2026-12-02-web-clippings.md)。下方 11/25 部署与备份记录为历史状态。

2026-11-25：腾讯云 `tx-vm` 的 Docker 网站、PostgreSQL 和排期 worker 正常运行，每日备份及首份隔离恢复验收已完成。按用户要求通过 Tailscale IP 访问，使用私网 HTTP，不开放公网，也不再需要登录 Tailscale 管理台启用 HTTPS。Termix 链接、同主机分组和个人站图标已保存，个人站与兰空图床的进程及 HTTP 检查均显示健康。

## 部署对象

- 主机：`tx-vm`，Tailscale IPv4 `<TX_TAILSCALE_IP>`。
- 入口：[个人站](http://<TX_TAILSCALE_IP>:5180/)，仅 tailnet 内访问，不启用 Funnel。
- 配置：`/opt/personal-site/compose.yaml`、`/opt/personal-site/.env`。环境文件权限 `0600`，不写入 Git 或交付截图。
- Compose 项目：`personal-site`；Web 只监听 `<TX_TAILSCALE_IP>:5180`，数据库没有主机端口。
- 运行配置：`PUBLIC_SITE_URL=http://<TX_TAILSCALE_IP>:5180`、`TAILSCALE_HTTP=true`、`SITE_BIND_HOST=<TX_TAILSCALE_IP>`。HTTP 流量由 Tailscale 隧道加密；这不是浏览器 HTTPS，浏览器也不会将其视为 HTTPS 安全上下文。
- `TAILSCALE_HTTP` 默认关闭，只对 `100.64.0.0/10` 数字 IP 的 HTTP origin 放行；公网、局域网和普通域名仍要求 HTTPS。生产环境、同源 CSRF、HttpOnly 与 SameSite 保护保留，登录 Cookie 的 Secure 标志按 origin 协议设置。
- 容器：`personal-site-web`、`personal-site-db`、`personal-site-scheduler`。
- 数据库卷：`personal-site-db`，独立于音乐、订单和 Termix。
- Web/worker 使用 UID/GID `1000:1000`、只读根文件系统、移除 capabilities 和 `no-new-privileges`。
- 当前镜像：`personal-site@sha256:7bef6bbd18473842fe693fda9c6f8e2484993a8f1d560c61980872f37aa59af5`，`linux/amd64`；当前恢复包 SHA-256 为 `f6275999eb4d040cafe9d6e77359df9484642c3a6125379013eec7aa8647bc24`。此前正式恢复材料继续保留。

`amd64` 是 x86_64 的镜像平台名称，不是另一种部署方案。Mac 构建腾讯云 CPU 能运行的 Linux 镜像，再由腾讯云 Docker 运行；本机 ARM 镜像与腾讯云镜像分别保留。

服务器恢复所需的不可变镜像包保存在 `/opt/personal-site/release/site-image.tar.gz`，和 `deployment.json` 一起进入正式备份。这个文件是正式部署材料，不是待删除的临时传输包。

## 数据迁移

只迁移本机运行站点的 `public` schema，不迁移历史测试 schema。使用同一 PostgreSQL REPEATABLE READ 快照导出并采集表指纹，25 张表的行数和 SHA-256 已与目标逐项核对一致。

站长身份、密码摘要、文章、版本、草稿、服务配置和图床元数据保留。腾讯云上的旧会话已撤销，站长需要重新登录；本机数据库与登录状态不变。图床令牌的加密密钥保留，实际解密和“博客”相册 API 连接已验证。

所有文章图片继续使用兰空直链；服务器不挂载本地媒体目录。音乐接口沿用腾讯云 Navidrome，服务端接口已返回 HTTP 200。

上述25表指纹是首次迁移时的历史验证。11/25按用户的新要求，将站内 `service_links` 中16条旧目录记录（其中11条公开）替换为唯一的公开Termix入口；精确ID及整表指纹变化均有事务保护和回归验证。没有删除实际服务器服务、容器、文章、图床文件或正式备份，没有重新迁移其他业务表。

## 个人站服务页

`/services` 保留单张Termix卡片，入口为 [Termix](http://<TX_TAILSCALE_IP>:8080/)。服务端只返回入口名称、说明和地址，不再公开旧服务列表、主机/部署路径或人工状态；搜索、分类和服务计数已移除。页面注明仅Tailscale访问，登录和权限仍由Termix处理。

本机5181与腾讯云5180均已更新Docker网站。真实浏览器在本机638px、移动375px及腾讯云1384px下确认单入口、不溢出、霞鹜文楷；实际点击在新窗口进入已登录的Termix。其他服务的新增、分组、状态和备份都在Termix中管理，本站只维护这一入口。

## 运维入口

在腾讯云执行：

```sh
cd /opt/personal-site
docker compose --project-name personal-site --env-file .env -f compose.yaml --profile jobs ps
docker compose --project-name personal-site --env-file .env -f compose.yaml logs --tail 100 web scheduler
tailscale serve status
```

现有端口 `3000`、`18317` 的 TCP 转发已核对保持不变；本轮没有新增 Serve 转发，网站使用 Docker 的 Tailscale IP 绑定。原先等待 HTTPS 启用的本任务 CLI 已取消。不要执行 `tailscale serve reset` 或 `tailscale funnel`，不要将 `SITE_BIND_HOST` 改为 `0.0.0.0`。

检查网站使用 `curl --noproxy '*' http://<TX_TAILSCALE_IP>:5180/`，而不是原来的服务器 loopback 5180。容器内部 healthcheck 继续使用 `127.0.0.1:3000`。

Termix 服务目录按分组字符串排列，不会因关联同一主机自动合并。个人站已并入“腾讯云 · 音乐与工具”（6项），兰空图床已并入“日本西部 · AI 服务”（4项）；原14个服务和关联主机保留，不再为这两个服务单独分组。个人站链接使用上述 IP 地址，图标使用 `http://<TX_TAILSCALE_IP>:5180/apple-touch-icon.png`，浏览器确认180×180图标正常加载。图床保留原有HTTPS地址和图标，不迁移图床主机或重复新增服务。

Docker 日志使用 `json-file` 默认持续保留；腾讯云 daemon 未配置自动轮转。模板不再传入 Docker 拒绝的 `max-size: "-1"`，没有改变其他服务日志。磁盘余量仍需通过 Termix 指标关注，不自动清理数据库卷、旧镜像或正式备份。

## 正式备份

Termix 服务 ID 为 `personal-site`，沿用每天北京时间 22:00、目的地 Windows `F:\ServerBackups`、最近1/日7/周4/月6的保留策略。原有服务范围和策略不变。

- `/opt/personal-site` 保护 Compose、运行环境、状态目录和固定镜像包。
- PostgreSQL 使用容器内 `pg_dump --format=custom --no-owner --no-acl --schema=public`，不复制正在写入的数据目录。
- 导出在私有临时文件中完成，同步后验证 `PGDMP` 和 `pg_restore --list`，通过才原子发布；失败不覆盖上一个有效导出。
- 导出与 `restore-map.json` 一并进入加密 Restic 仓库；manifest 标记为 `postgres-pg-dump`。
- 图床自身的原图、数据库和配置由日本西部 `lsky-pro` 备份独立保护，站点备份不能代替它。

恢复先选择明确保存点并恢复到隔离目录，验证文件和镜像包哈希，再导入一个全新、独立的 PostgreSQL 数据库。核对业务表、站长身份和图床令牌解密后，才按受控切换方案恢复服务；不要直接覆盖运行中的生产数据库，不在隔离恢复库启动排期 worker。

首份站点保存点 `7ce6b4b29fa91edbbd753880984170f3047bf10d6a1f6ffc98136aec5561a04e` 于北京时间 22:13 完成，共 233,925,891 字节，保留处理成功。实际隔离恢复于 22:16 完成，Restic 校验、PostgreSQL 导入、完整数据库档哈希、20 张稳定业务表指纹、图床密钥解密和部署配置核对均通过。其余5张会话、审计、限流和状态表可能在快照后变化，不与运行时逐行比较；完整数据库档仍逐字节核对。临时恢复数据库和目录已清理。

IP配置与新镜像的保存点 `3bae5a3b2551cd6eac344b4c432d2a807bd6ec74ddf39fa185bd5e1276c20fc2` 于11/25 00:04完成，共233,914,355字节，保留和仓库回收成功。再次读取保存点确认 `.env`、Compose和部署元数据逐字节匹配运行文件，镜像恢复包存在且大小一致，PostgreSQL自定义档可列出25张表，恢复映射正确。此轮没有重复完整数据库恢复；首次隔离恢复仍作为原保存点的历史证据。

新版单入口保存点 `80cd8c26185ac1afab8fc7875de7370fcb4921ff881ccd70932da81ff264c2b8` 于11/25 01:34成功，共233,902,331字节；控制任务及仓库回收01:35结束，均为ok，计划和保留策略不变。01:42读取保存点验证 `.env`、Compose和部署元数据逐字节匹配，镜像包存在且大小正确，运行包哈希匹配元数据；PG自定义档25表清单与恢复映射正确，实际提取的服务目录只有公开Termix及正确私网地址。没有重复完整数据库恢复或完整读取已保存镜像包的哈希。旧保存点ID是历史证据，不承诺始终处于保留期内；恢复时以Termix当前保存点列表为准。

实际 IP 页面和新版 Termix 界面已通过浏览器验收：文章的7张图床图片均加载成功，个人站与图床卡片均显示健康。首页、文章、登录、RSS、sitemap 和图标均返回200；匿名后台303跳转并保持 `private, no-store`，外部及同IP其他端口的Origin登录403。没有执行站长实际密码登录，也没有修改原密码。

服务页本次检查：相关4文件16测试、类型与范围Lint/Prettier通过；完整142文件900测试实际为897通过、3失败，失败为文章封面断言、搜索后退超时、后台编辑等待超时，没有把全套描述为通过，也未修改这些非本次范围的行为。新增单入口整页浏览器回归通过。新版本7项HTTP入口200，匿名后台服务页303和外域/跨端口Origin403再次验证；旧TCP转发及除镜像外的完整Compose配置保持不变。

任务临时传输、原目录/配置回退材料、独立测试数据库和缓存已在新版备份读取验证后按明确范围清理。正式镜像包、原Docker镜像、业务卷、正式备份和有用的检查日志/截图继续保留；没有额外待保留的临时恢复目录。
