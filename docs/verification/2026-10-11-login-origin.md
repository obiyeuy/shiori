# 本机登录跨站请求拦截验证

日期：2026-10-11
分支：`fix/login-comments-integration`

## 症状与根因

截图中的地址是 `http://127.0.0.1:5181/login`，而 Docker 注入的 `ORIGIN` / `PUBLIC_SITE_URL` 是 `http://localhost:5181`。GET 页面可以显示，但登录 POST 的请求来源为 `127.0.0.1:5181`，与规范 origin 不同，在 SvelteKit adapter 的 CSRF 检查阶段直接返回 `Cross-site POST form submissions are forbidden`，尚未进入登录 action。

真实 5181 空表单 POST（`Origin: http://127.0.0.1:5181`）保留为 `.local/verification/2026-10-11-login-origin/production-red.headers` / `.txt`，复现了原问题。容器环境核验确认规范地址为 localhost。

## 修复

`src/hooks.server.ts` 增加本机来源规范化：对 auth/private 相关 GET/HEAD，读取原始 `Host`，只接受 `localhost`、`127.0.0.1`、`[::1]` 的合法 host 形式，并要求与配置 origin 同为本机地址、端口一致且主机不同，然后 303 到 `PUBLIC_SITE_URL`，保留原 path/query 和 no-store 头。因为 adapter 的 `event.url` 可能已经被 `ORIGIN` 规范化，判断来源使用原始 Host；重定向目标仍来自受信配置。

POST/PUT/DELETE 不做重定向，仍由既有 `verifyCsrf` 拒绝别名/恶意/缺失 Origin；公网路径、生产域名、不同端口、畸形或带用户信息的 Host 不重定向。登录 action、密码校验、会话 Cookie、safe return path 均未改动。

## RED → GREEN 验证

- 单元初轮 12 项中 4 项失败：127.0.0.1、IPv6 别名、adapter ORIGIN 场景和 HEAD 没有重定向。
- 实现后 12 项通过；补充不同端口、路径拼接、用户信息 Host 后 3 项 RED，收紧 Host 正则与端口比较，最终 15 项通过。
- 集成使用独立 PostgreSQL `127.0.0.1:53589/governance_test`、真实 hooks、Vite server 和真实登录 action：4 个文件 / 10 项通过，覆盖别名 GET/HEAD、规范地址密码登录和受保护工作台、错误密码、恶意/别名/缺失 Origin 的表单与 JSON 请求。没有使用网站 55433 数据库，也没有在生产站点登录或写入。

验证日志：

- `.local/verification/2026-10-11-login-origin/red-production.log`：原始尝试的生产 adapter RED；该尝试还暴露了测试 harness 的两个限制（未设置 HTML accept 导致 action JSON 响应，以及独立 schema 未注入到该进程），不作为最终通过证据。
- `.local/verification/2026-10-11-login-origin/red-hooks.log`：单元 RED。
- `.local/verification/2026-10-11-login-origin/green-hooks.log`：初轮单元 GREEN。
- `.local/verification/2026-10-11-login-origin/green-integration.log`：最终认证集成 GREEN。
- `.local/verification/2026-10-11-login-origin/auth-integration-final.log`：4 文件 / 10 项认证回归 GREEN。

## 全量检查与 Docker 验收

保留式完整检查通过：41 个单元测试文件、145 项测试；svelte-check 0 error / 0 warning；生产构建成功；Lint 通过。输出位于 `.local/verification/2026-10-11-login-origin/final-build.log` 和 `final-lint.log`。构建只出现既有 generated tsconfig extends 与 chunk size 提示。

按项目规则显式执行 Compose `build web` 和 `up -d --wait web`，没有执行 deploy、down、prune、孤立容器移除或资源清理。最终 `personal-site-web` running / healthy，容器和 `personal-site:latest` 均为镜像 `sha256:9193b49cc31e84ea194c5d03c70389031a3e70a18b005d4967cc1b4331115ddb`。`http://localhost:5181/login` HTTP 200；`http://127.0.0.1:5181/login` HTTP 303，Location 为 `http://localhost:5181/login`；带 `next=/workspace/content` 时 query 保留。浏览器只读导航到 127 地址后，AX 状态确认最终 URL 为 `localhost:5181/login?next=%2Fworkspace%2Fcontent`，登录表单可见。HTTP/部署日志在 `.local/verification/2026-10-11-login-origin/docker-build-final.log`、`docker-up-final.log`、`alias-login.headers`。

独立只读复核未发现 Critical / Important / Minor 可操作问题，确认重定向目标来自配置 origin、Host 边界和端口检查、CSRF 未放宽、返回路径保留以及现有认证行为。复核未运行测试或修改文件。

## 范围与工作区

仅修复本机回环地址与配置规范 origin 不一致导致的登录入口问题；不接受任意代理头、不扩展跨站来源、不改变公开页面或生产域名行为。沿用 `fix/login-comments-integration`，既有修改与未跟踪文件保留；未暂存、提交、推送或创建 PR。最终 `git diff --check` 通过，暂存区为空。
