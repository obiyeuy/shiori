# 本机 Docker 与 Node 环境定位

当前站点采用 Markdown 文件与独立内容 Git 仓库，不依赖 PostgreSQL、数据库迁移、排期 worker 或兰空图床。开发配置见 [README](../../README.md)，图片规则见 [文章图片](article-images.md)，剪藏服务见 [全文收藏与剪藏导入](web-clippings.md)。不因代码升级清理已有数据库、卷或正式备份。

## 运行与验收入口

正式运行与页面验收以 [香港服务器与 Tailscale 部署](hongkong-tailscale.md) 为准：`personal-site-web` 只监听服务器回环 `127.0.0.1:5181`，同机网关提供公网与私有入口；真实地址保留在服务器私有配置中。腾讯云部署与本机 Docker 快照均为历史记录。

本机 Docker 网站已于 2026-12-12 按授权移除，不是当前验收入口。需要时可以建立独立临时测试容器；先查 Docker context、目标容器和端口，避免把其他实例当作本项目。不要将 Vite 预览、宿主机测试或旧容器截图当作线上部署结果。

```sh
docker context show
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

不要打印完整 `docker inspect` 环境或解析后的 Compose 配置，以免暴露凭据。本文不记录真实 IP、私有服务域名与密钥。

## Node 与包管理器

Node 版本要求由 `.nvmrc` 和 `package.json` 决定，当前为 `>=24.19.0 <25`，包管理器为 pnpm `11.19.0`。运行检查前核对当前 shell 实际解析到的程序；机器上其他项目使用的 Node 版本不代表适合本仓库。

```sh
command -v node
node --version
command -v npm
corepack pnpm --version
```

找不到合适版本时，先核对已有 nvm、fnm 或包管理器的运行时目录，将实际 Node 24 的 `bin` 加入本次命令的 `PATH`，再确认版本。仅设置 `NODE=/路径/node` 不会改变子进程按名称查找 `node` 的结果；无需为一次检查修改全局配置。容器里的 Node 与宿主机 PATH 独立。

## 本机配置与内容

站点需要 `SESSION_SECRET`、站长登录配置与 `PRIVATE_SITE_ORIGINS`。只按 README 和 `.env.example` 的变量说明加载可信私有配置，不照旧快照补 PostgreSQL 连接串。配置缺失造成的新开发进程启动失败，不等于已部署网站出现故障。不要把生产会话密钥或凭据用于测试，也不要在终端输出原值。

本机内容仓库独立于代码仓库，惯用位置为 `~/Projects/personal-site-content`。`ops/publish-content.sh` 支持 `CONTENT_REPO`（绝对路径）和 `CONTENT_BRANCH`，默认发布内容仓库的 `main`。脚本会提交该内容仓库中的全部改动，应先核对内容与暂存区；它拒绝在代码仓库根目录执行发布。抓取失败不暂存，合并冲突保留供人工处理，不自动丢弃修改或重写历史。

## 检查、产物与清理

常规检查：

```sh
npm run check
npm run lint
npm test
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s ops/clipping-importer -v
bash -n ops/publish-content.sh
```

全量 Vitest 同时包含 Node 与无头 Chrome 测试，Chrome 路径可由 `CHROME_EXECUTABLE` 指定；当前无需网站数据库。Python 剪藏测试只使用 `.local/verification/` 中自己创建的目录，不连接生产内容 Git 远端。

遵守仓库产物保留规则时，为本轮创建独立的 `.local/verification/` 目录，并设置 `SITE_VERIFY_ROOT`、`TMPDIR` 与 `NODE_OPTIONS=--require=<仓库绝对路径>/scripts/retain-generated.cjs`。该拦截器阻止框架删除目录，并保护本轮以外的文件。`npm run check` 仍读取根 `tsconfig.json` 的 `.svelte-kit/tsconfig.json`；新建验证目录前应先核对该配置。使用仓库现有的独立配置入口也可执行检查：

```sh
node scripts/verify-retained.mjs --tests tests/unit
node scripts/verify-retained.mjs --build
```

`--tests` 后参数传给 Vitest；`--build` 的网站构建产物位于本轮目录。`--smoke` 等历史选项仍可能引用已移除的 worker 或数据库流程，使用前先核对脚本，不作为当前常规验收入口。不得为一次文档或脚本检查自动部署服务器。

本任务生成且已核对归属的 `.local/verification/` 产物可按仓库例外清理，其他文件遵守逐个确认与禁止批量删除的规则。失败且仍需排查的材料暂时保留，交付时说明具体位置与清理条件。

## 部署边界与历史

源码检查通过、镜像构建成功、线上部署验收是三个不同结果。页面修改需要遵守根 `AGENTS.md`：从已合入 `main` 的提交构建并部署到香港服务器，再核对真实入口；不从功能分支部署生产。不直接执行 `sh ops/site.sh deploy`，服务器不得执行 `down`、`prune` 或批量镜像清理。

2026-10 至 2026-12 的本机 Docker、PostgreSQL、媒体挂载与数据库配置定位保留在 Git 历史中；这些快照不再描述当前运行环境。旧环境资料不授权删除任何仍有价值的数据或恢复材料。
