# 香港服务器与 Tailscale 部署

2026-12-13 起，个人站运行在华为云香港 `hw-hongkong`（Tailscale `<HK_TAILSCALE_IP>`，公网 `<HK_PUBLIC_IP>`），不再使用数据库。腾讯云 `tx-vm` 上的个人站已下线，历史记录见 [腾讯云与 Tailscale 部署](tencent-tailscale.md)。

## 部署对象

- 目录：`/opt/personal-site`（`compose.yaml` 来自仓库 `ops/compose/production.compose.yaml`，`.env` 权限 `0600`，不进入 Git）。
- 容器：仅 `personal-site-web`，只监听 `127.0.0.1:5181`，内存上限 `SITE_MEM_LIMIT`（默认 384 MiB），Node 堆上限 256 MiB；UID `1000:1000`、只读根文件系统、移除 capabilities。
- 入口（由同机网关 `service-ip-gateway` 的 Caddy 提供，配置在 `/opt/service-ip-gateway/Caddyfile`）：
  - 公网：`https://<HK_PUBLIC_IP>:8443`，IP 证书由 ACME 短期证书自动续期；转发时固定 `Host`、`X-Forwarded-Host` 与 `X-Forwarded-Proto`，客户端无法伪造成私有入口。
  - 私有：`http://<HK_TAILSCALE_IP>:5180`，只绑定 tailnet 地址。
- 私有区：`/workspace`、`/clippings`、`/clippings-assets`、`/login`、`/logout`、`/auth/*` 只在 `PRIVATE_SITE_ORIGINS`（即 Tailscale 入口）可用，公网入口一律返回 `404`；进入后仍需站长登录。
- 音乐：`NAVIDROME_URL` 经 Tailscale 调用腾讯云上的 Navidrome。
- Termix：`hw-hongkong` 主机的 Web UI 端点“个人站”指向 `http://<HK_TAILSCALE_IP>:5180/`，在 Termix 标签页内嵌打开。`.env` 的 `FRAME_ANCESTORS=http://<TERMIX_TAILSCALE_IP>:8080` 只允许 Termix 嵌入公开页面；登录、工作台与收藏仍禁止嵌入，需在新窗口打开。

## 状态与配置

- 站点不使用数据库。站点信息、评论与主题在仓库 `src/lib/config/*.json`，随镜像发布；服务导航入口支持通过服务器 `.env` 的 `PUBLIC_SERVICES_JSON` 注入（避免将私网地址写入公开仓库），未设置时回退到 `src/lib/config/services.json`。主题编辑器只在本机开发环境保存。
- 首页精选与首页作品由内容 frontmatter 的 `featured: true` 决定。
- 站长会话为 `SESSION_SECRET` 签名的 Cookie；轮换该值即可让所有登录失效。密码摘要在 `.env` 的 `OWNER_PASSWORD_DIGEST`（Argon2 PHC 字符串，必须用单引号包住，避免 Compose 展开 `$`）。

## 内容发布

- 内容仓库：本机 `/Users/yyb/Projects/personal-site-content`，远程 `hw-hongkong:/opt/personal-site/content.git`。
- 推送 `main` 后，`post-receive` 钩子运行 `/opt/personal-site/ops/deploy-content-git.sh`：把提交写入非活动槽，用当前站点镜像在无网络只读容器中执行 `scripts/verify-export.ts` 校验，通过后原子切换 `/opt/personal-site/content-root/current`，状态写入 `/opt/personal-site/status/content-sync/`。校验失败时活动槽保持不变。

## 发布站点镜像

1. 本机：`docker buildx build --platform linux/amd64 -t personal-site:<tag> --load .`
2. 传输：`docker save personal-site:<tag> | gzip -1 | ssh hw-hongkong docker load`
3. 服务器：如仓库中的 `ops/compose/production.compose.yaml` 有变化，先同步到 `/opt/personal-site/compose.yaml`；再修改 `/opt/personal-site/.env` 的 `SITE_IMAGE`，执行 `cd /opt/personal-site && docker compose up -d web`，确认容器 `healthy`，两个入口返回 `200`。
4. 回退：把 `SITE_IMAGE` 改回上一版标签再执行第 3 步。服务器上保留上一版镜像，确认新版稳定后再删除更旧的版本。

不要在服务器上执行 `docker compose down`、`prune` 或批量镜像清理；同机还有青龙等其他服务。

## 部署记录

2026-12-13 首次上线：镜像 `personal-site:no-db-20261213`（`linux/amd64`，代码提交 `b4708b6` 与 `126a402`，镜像 ID `sha256:c1ddc352192ccf0ad6e4d849b2aeaa7073897a3fd2627f2c667eea69b6c353a4`），内容提交 `a7b337e`（公开 2 篇、草稿 18 篇、收藏 4 篇、图片 35 张，校验通过）。运行内存约 87 MiB。Tailscale 入口桌面端（1384×900）与移动端（375×812）对 `/`、`/articles`、两篇长文、`/services`、`/search`、`/login`、404 页实测：字体违规、横向溢出、破图、失败请求与公网私有链接均为 0；控制台错误为 0（404 页主文档除外）。公网入口的私有路径均返回 `404`。网关修改前的 Caddyfile 回退副本已在验收通过后删除。

2026-12-13 腾讯云下线：经授权删除 `tx-vm` 上的 `personal-site-web`、`personal-site-db` 容器、`personal-site-db` 数据卷、`personal-site:*` 镜像与 `/opt/personal-site`（含旧内容 Git 仓库与回退材料，未下载到本机）；网关 Caddyfile 移除个人站的 `:15180` 监听配置与两个站点块，`service-ip-port80` 的 haproxy 移除 TLS 转发（HTTP 证书校验转发保留）；Termix 备份配置移除 `personal-site` 服务，Windows Restic 仓库中已有的历史保存点保留不动。同机其他服务（Termix、Navidrome、Immich、order-aggregator 等）运行正常，香港站经 Tailscale 调用 Navidrome 返回 `200`。公网 `8443` 需在华为云安全组放行入方向 TCP 后才能从外部访问。

2026-12-13 Termix 嵌入：从 `main` 的 `9c71fa7` 构建并部署 `personal-site:main-9c71fa7`（镜像 ID `sha256:86752c9d5b8ee83d9946999ff94249fc566ccf0a302e9a2f204cd71ff79a5494`），同步新版 Compose 并设置 `FRAME_ANCESTORS`。Tailscale 入口实测：`/`、`/articles` 返回 `frame-ancestors http://<TERMIX_TAILSCALE_IP>:8080` 且无 `X-Frame-Options`；`/login` 仍为 `frame-ancestors 'none'` 与 `X-Frame-Options: DENY`，`/workspace` 仍为 `DENY`。上一版 `personal-site:no-db-20261213` 保留在服务器上用于回退。
