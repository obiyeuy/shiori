# 本机 Docker 与 Node 环境定位

> 2026-12-12 更新：本机 Docker 网站已按用户要求整体删除（容器、镜像、`personal-site-preview_preview-db` 卷），不再作为验收入口。正式环境与验收以 [腾讯云与 Tailscale 部署](tencent-tailscale.md) 为准；下文为历史记录，本机仅在需要时临时重建测试环境。

2026-11-24 更新：文章图片改为直接托管到兰空，Compose Web/worker 不再挂载本地媒体目录。图床设置入口为 `/workspace/settings/image-host`；旧媒体目录仅供一次性迁移和校验后清理，详见 [文章图片与图床设置](article-images.md)。下方 2026-10-02 快照中的媒体挂载记录是历史状态。

状态：当前本机操作入口。2026-10-02 在 `/Users/yyb/Projects/personal-site` 实测；路径与端口属于本机快照，其他机器先重新核验。配置密钥不写入本文。

## 先识别已运行的网站

网站已经部署在 Docker Desktop 的 `desktop-linux` context 中。不要因为宿主机 `node` 找不到或新开的 Vite 返回 500，就判断 Docker 网站缺少配置。

| 对象 | 实测位置或状态 |
| --- | --- |
| Docker CLI | `/Users/yyb/.docker/bin/docker` |
| Compose 项目 / 文件 | `personal-site` / 仓库根 `compose.yaml` |
| 本地配置 | `.local/site.env`，已被 Git 忽略 |
| Web | `personal-site-web`，镜像 `personal-site:latest`，healthy |
| 网站地址 | `http://localhost:5181`；端口 `127.0.0.1:5181 → 3000` |
| PostgreSQL | `personal-site-db`，healthy；`127.0.0.1:55433 → 5432` |
| 数据库卷 | `personal-site-preview_preview-db`，外部已有卷，保留 |
| 媒体 | `.local/docker-preview/media` 挂载到 `/data/media` |
| 独立测试数据库容器 | `personal-site-governance-test-20260930`；本次观察端口 61608，不属于网站运行实例，使用前重新核验 |

只读检查（在仓库根执行）：

```sh
docker context show
sh ops/site.sh status
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web config --quiet
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5181/articles
```

本次文章页 HTTP 200，Compose 配置校验通过。查看日志可用 `sh ops/site.sh logs`；分享日志前去除敏感值。不要输出完整 `docker inspect` 的环境变量或不带 `--quiet` 的解析配置，以免暴露口令。

## Node 与 pnpm 在哪里

宿主机已有 Codex 自带 Node，无需重新安装：

```sh
export PATH="/Users/yyb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
node --version
pnpm --version
```

本次实测为 Node `v24.19.0`、pnpm `11.19.0`，符合 `.nvmrc` 与 `package.json`。当前 pnpm 可执行文件为 `/Users/yyb/.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/fallback/pnpm`。若 pnpm 也不在 PATH，可直接使用该绝对路径；它启动的子进程仍需以上 Node PATH。

`NODE=/路径/node` 不是把 Node 加入 PATH；pnpm 子进程按名称执行 `node` 时仍会报 `exec: node: not found`。修改只需作用于当前命令或 shell，无需改全局配置。应用更新后若路径失效，先通过 Codex 的 `load_workspace_dependencies` 工具重新定位，再验证版本，不能直接断言机器未安装 Node。

容器内独立提供 `/usr/local/bin/node`，本次为 `v24.21.0`：

```sh
docker exec personal-site-web node --version
```

容器里的 Node 和宿主机 PATH 无关。

## 配置注入与 500 的原因

`.local/site.env` 是 Compose 插值配置。`compose.yaml` 向 Web 和 worker 分别注入 `PGHOST`、`PGPORT`、`PGDATABASE`、`PGUSER`、`PGPASSWORD`，以及 `SESSION_SECRET`、`PUBLIC_SITE_URL` 等。密码按原值传递，包含 `#`、`/`、`?`、`%` 等字符时也不拼接到 URL。容器内数据库地址为 `db:5432`，其中 `db` 是 Docker 网络服务名。完整 PG 配置优先于 `DATABASE_URL`；宿主机与测试仍兼容仅提供 URL 的方式，不能只设置部分 PG 字段。

上次新开的宿主机 Vite 没有继承 Compose 配置，服务端读取 `process.env` 时缺少 `DATABASE_URL`、`SESSION_SECRET`，所以返回 500。Docker Web 当时仍正常。这是启动方式错误，并非现有部署故障。

不要仅 source `.local/site.env` 就认为宿主机配置齐全：该文件可能只有 Compose 插值字段；也不要把容器内的 `db:5432` 原样拿到宿主机。确需宿主机开发时，需从可信配置安全加载完整 PG 字段、使用 `127.0.0.1:55433` 的数据库连接，并核对站点 origin、媒体目录与独立开发端口。测试应使用独立测试数据库，不把网站数据库当测试库。不打印连接串、会话密钥或密码。

当前工作流优先复用 Docker 网站。`pnpm dev --host 127.0.0.1 --port <已核验空闲端口>` 才是项目文档约定的参数形式；不要机械多加一层 `--`。启动后以 Vite 实际输出和监听地址为准。`package.json` 没有 `preview` script，不能直接假定 `pnpm preview` 可用。

## 源码检查、构建与 Docker 更新是三件事

Web 只挂载媒体目录，没有挂载工作区源码。Dockerfile 将构建产物复制进镜像，再运行 `node build`。因此：

- 修改 Svelte 文件不会自动改变 5181 上的网站。
- 宿主机构建通过不等于 Docker 已更新，也不等于页面视觉已验收。
- 验收要确认实际容器镜像和待验收版本，再访问 5181；不能把旧容器截图当新实现证据。

本项目已有保留产物的验证入口，避免普通构建的自动目录清理：

```sh
node scripts/verify-retained.mjs --tests tests/unit/public-home.test.ts tests/unit/public/moments-layout.test.ts
node scripts/verify-retained.mjs --build
node scripts/verify-retained.mjs --smoke
pnpm lint
```

`--tests` 后的参数会原样传给 Vitest，因此既可以传单个测试文件，也可以传 `tests/unit` 或其他目录筛选；`--build`、`--acceptance` 仍作为验证入口选项处理。

该脚本为每次验证创建新的 `.local/verification/` 输出，并通过 `scripts/retain-generated.cjs` 拦截删除请求。`--build` 同时生成 adapter-node 网站和预编译 worker；`--smoke` 另需独立 `TEST_DATABASE_URL`，会保留新 schema，实际运行禁止文件写入的 worker 并验收生产 HTTP、登录与静态资源。CI 的 `SMOKE_WORKER_IMAGE` 选择刚构建的镜像，以真实只读容器运行 worker；本机默认使用 Node 文件权限限制，无需启动额外容器。全量测试需先配置独立数据库；只改本文档无需运行应用构建。

### 部署脚本与验收边界

`sh ops/site.sh status` 可用于只读核查。2026-10-05 已将 `deploy` 改为配置校验、`build web`、`up -d --wait --wait-timeout 120 web` 和状态查询；不再移除孤立容器或旧镜像。命令轨迹由独立测试验证。根 `AGENTS.md` 仍要求页面验收使用显式 Compose 顺序，本次继续按该顺序操作，不直接调用 deploy。Dockerfile 已将构建输出隔离到 `/app/.local/docker-build`，使用 `retain-generated.cjs` 拦截清理请求，并从该目录复制运行产物。容器内的临时 TypeScript 配置也指向同一输出目录；宿主机配置不变。

页面更新使用项目协作规则中的 Compose `build web` 和 `up -d --wait web`。不直接执行 `sh ops/site.sh deploy`，不执行 down、prune 或镜像/卷清理。后续部署仍需核对实际操作授权、目标镜像和保留规则。

## 后续会话起手顺序

1. 阅读本文和根 README；先查 Docker 状态及 5181 的 HTTP 响应。
2. 需要宿主机工具时先补 Node PATH、核对 Node/pnpm 版本。
3. 区分容器运行配置、宿主机开发配置、独立测试配置。
4. 源码检查使用保留产物入口；页面验收先确认容器版本。
5. 若失败，记录具体命令、目标进程和缺少的变量名，不将新进程配置遗漏归因于整个部署。

## 页面修改后的查看规则

源码修改、构建检查和 Docker 部署是三个不同状态。要让 `http://localhost:5181` 显示新页面，必须在源码检查通过后重新构建 `personal-site:latest`，再用 Compose 重建 `personal-site-web` 并等待 healthcheck；只运行 `pnpm check`、`pnpm build` 或刷新浏览器都不会更新容器内的构建产物。本次已按保留资源的方式执行 `build web` 与 `up -d --wait web`，未执行 `--remove-orphans`、`down`、`prune` 或数据库/媒体清理。
