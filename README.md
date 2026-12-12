# 个人综合站

SvelteKit 个人站。文章、笔记、动态、作品、工具、资源和私密收藏均从 Markdown 内容目录读取；运行时无需数据库。站点设置随镜像打包，会话使用签名 Cookie，限流保存在单进程内存中，审计事件以单行 JSON 输出到 stdout。

使用 Node 24.19.0、pnpm 11.19.0。正式页面验收入口及服务器部署步骤见 [腾讯云与 Tailscale 部署](docs/operations/tencent-tailscale.md)。本机只用于临时验证。

## 本地运行

1. 复制 `.env.example` 为私有环境文件，设置独立的 `SESSION_SECRET`，长度至少 32 字符。
2. 按需配置 `OWNER_PASSWORD_DIGEST` 或完整的 GitHub 登录变量；两种凭据都未配置时无法登录。密码摘要沿用 Argon2 格式，可直接使用原有摘要。不要将明文密码或真实摘要提交到仓库。
3. `pnpm install --frozen-lockfile`。
4. 在 shell 加载自己创建的可信环境文件：`set -a`、`source .env`、`set +a`。
5. `pnpm dev --host 127.0.0.1`。默认内容目录为 `site-content`，可通过 `CONTENT_ROOT` 指定。

`PUBLIC_SITE_URL` 用于公开链接和订阅的规范地址。`PRIVATE_SITE_ORIGINS` 是逗号分隔的私有入口白名单；工作台、收藏、登录、退出和认证路由仅在这些入口存在。开发环境未配置时回退到 `PUBLIC_SITE_URL`；生产环境未配置时私有区全部返回纯 404。HTTP Tailscale 地址在生产中还须设置 `TAILSCALE_HTTP=true`。反向代理须覆盖转发协议和主机头，不能信任外部直接提供的头。

GitHub OAuth App 的回调地址需对应实际私有入口下的 `/auth/github/callback`。不再将登录重定向到公网地址。

## 内容与站点配置

内容保持现有 Markdown / page bundle 结构。给文章或笔记增加 `featured: true` 会进入首页精选，给作品增加同一字段会进入首页作品；各最多三篇，按发布日期倒序，草稿及未来日期内容不参与。

项目内配置文件为：

- `src/lib/config/site.json`：站点名称、简介、状态、社交链接、横幅及 Giscus。
- `src/lib/config/services.json`：服务导航，当前为 Termix。
- `src/lib/config/theme-studio.json`：主题工作室与公开站默认外观。读取时校验并为无效字段回退默认值。

工作台保留概览、外观和运行记录。外观页仅在开发模式允许保存，校验后通过临时文件与原子重命名更新项目内配置；生产模式返回 403。发布配置需重新构建镜像。

会话最长七天，空闲二十四小时失效，每次私有入口请求续签但不延长绝对有效期；敏感操作的重认证窗口为十分钟。退出清除浏览器 Cookie，全体下线通过轮换 `SESSION_SECRET` 并重启进程完成。限流进程重启后重置，目前仅适用单进程部署。

## 验证

```sh
pnpm check
pnpm lint
pnpm test:unit
pnpm build
node scripts/test-integration.mjs
node scripts/verify-retained.mjs --smoke
```

单元及集成测试无需数据库。浏览器测试默认使用 macOS Chrome，可用 `CHROME_EXECUTABLE` 指定其他 Chromium。集成 HTTP 测试读取 `build`，或通过 `CLIPPING_BUILD_ROOT` 指定已构建目录。保留式检查入口支持 `--tests tests/unit --build`；`--smoke` 构建后实际验证无数据库启动、文件内容、私有入口、签名登录、生产主题保存限制和 CSRF。

内容发布钩子仍使用 `scripts/verify-export.ts --structure-only`，保留原有 Markdown 与图片验证。旧数据库迁出、排期、媒体迁移及数据库验收脚本已移除。现有备份集的签名校验、拉取、回执与评论导出工具保留；数据库备份创建和数据库恢复连接入口已移除。正式备份范围、保留策略与已有恢复点由既定运维系统管理。

## 容器部署

Compose 仅包含 `personal-site-web`，内容与状态目录只读挂载。镜像在本机构建后按不可变摘要部署，部署前核对服务器磁盘余量；不得使用清理命令影响既有卷、备份或媒体。删除旧数据库容器、卷、运行环境及调整正式备份任务均须另行按具体对象授权。
