# 全文收藏与浏览器采集验收

分支：`codex/web-clippings`。本任务修改尚未提交。原有图床接入等未提交修改继续保留。

## 回复字号修正

- 原因：主楼正文在窄屏为 `0.88rem`，紧凑回复却被移动样式覆盖为 `1rem`，639px 宽度下实测分别为 15.488px / 17.6px。回复预览与完整正文现在统一继承回复容器的 `0.84rem` / 1.75 行高，去掉窄屏放大覆盖，不改变主楼字号。
- Svelte 检查 0 错误 / 0 警告，现有回复组件 2 项浏览器测试通过，范围 Prettier 和 `git diff --check` 通过；仅样式调整，没有新增测试或修改数据。
- 显式 Compose 构建 / 更新本机 5181 成功，Web healthy、HTTP 200，镜像 `sha256:f53c4d5cbc1ed8c1988b5b8ea6ad37da1f73c260acddaadeaea8ec1721939797`。1280px 下正文 16.016px、回复 14.784px，375px 下正文 15.488px、回复 14.784px；预览与完整回复一致，中文保持 LXGW WenKai、无横向溢出。实际手机截图已核对。
- 服务器沿用已校验的 amd64 运行依赖，复制本机验收过的 JavaScript / CSS 构建文件；358 项源码及 1447 项构建文件摘要与服务器运行内容匹配。首次以本地镜像的 digest 作构建基底时尝试读取未发布的远程元数据失败，随后核对本地基底标签的不可变摘要后构建成功；未改变运行依赖。
- 腾讯云 Web / scheduler 已更新为 `personal-site@sha256:7bef6bbd18473842fe693fda9c6f8e2484993a8f1d560c61980872f37aa59af5`。线上 639px 宽度正文 15.488px、回复 14.784px，展开后的回复也为 14.784px，展开 / 收起交互正常、无横向溢出，文章页 HTTP 200。
- 新完整恢复包摘要为 `f6275999eb4d040cafe9d6e77359df9484642c3a6125379013eec7aa8647bc24`，gzip / tar 与包内镜像清单摘要已验证，已登记到正式 `deployment.json`。无数据库迁移、收藏数据覆盖、Cookie 或备份策略更改。

本机材料在 `.local/clippings-reply-font-20261202/`，服务器回退配置、上一版正式包硬链接及构建核验材料在 `/opt/personal-site/release/clippings-reply-font-20261202/`。此次没有额外清理；这些材料保留到正式备份包含并校验新版、确认不再需要回退后按明确范围清理。下方为历史版本验收记录。

## 紧凑回复区与最终版本

- 原帖回复合并为一个列表，小头像、作者、楼主标记和短日期同行显示，楼层与原帖链接置于右侧，细线分隔；短回复直接阅读，长回复显示最多三行预览，展开 / 收起不丢失正文。图片、代码、表格回复可展开，从楼层链接定位时自动展开目标。该版手机回复曾设为 `1rem`，后续按用户要求修正，见上方记录；触控入口保持可点击范围。
- 新增 `SavedReply.svelte`，阅读数据增加预览与折叠判断，不修改原始快照、历史版本、图床映射或数据库结构。
- 最终 Svelte 检查 0 错误 / 0 警告，`clipping-reading.test.ts` 和 `saved-reply.browser.test.ts` 共 10 项通过，覆盖完整正文保留、短回复、展开 / 收起及楼层自动展开。范围 ESLint / Prettier 和 `git diff --check` 通过；没有将既有全量 Lint 问题记为通过。
- 本机 Docker Desktop 在磁盘不足后重新启动，显式 Compose 构建 / 更新最终通过，Web / DB healthy，5181 返回 200。最终本机镜像为 `sha256:2afb0af66a73202db5248106314956c50442a69a84257a2aefe2330072ed1b55`，已解决上一阶段本机未同步最终版本的限制。
- 本机 1280px / 375px 浏览器检查紧凑列表、长回复展开 / 收起、楼层自动展开、LXGW WenKai 与无横向溢出；服务器实际页面再次确认紧凑布局及展开 / 收起正常。
- 腾讯云 Web / scheduler 已更新为 `personal-site@sha256:61d80fad5ae52b4b8dfffd944b32870486d9197cee5e723634878029be4ef886`，Web healthy、scheduler 运行。358 项源码与 167 项静态资源的 SHA-256 与工作区一致，包含继承的实际字体；四篇前台阅读页、私有 HTML / 数据跳转与 no-store、图床链接、无 Giscus、前台入口及导入认证复验通过。四篇已保存回复分别为 5 / 8 / 56 / 1 条，用户补齐的服务器数据未被本机覆盖，已有用户会话保留。
- 新完整恢复包为 `/opt/personal-site/release/clippings-replies-20261202/site-image.tar.gz`，与上级正式恢复包硬链接。SHA-256 为 `2a56c73934b032346452de5530a42ee24abdae829510e35bd7b575825af98b5a`，gzip / tar 完整性与包内 OCI 镜像清单、配置及层列表均已核对；`deployment.json` 已登记新镜像、包摘要与源码清单。没有改变正式备份策略，也没有宣称新的 Restic 保存点已经完成。
- 清理仅覆盖用户批准的两份旧临时传输包、服务器两份构建字体副本，以及 `cache-cleanup-scope.json` 固定清单中的 35 条可回收缓存（包含此前单独批准的 ID）。按具体路径 / 缓存 ID 执行，没有删除运行镜像、容器、数据库卷、实际字体或正式备份；服务器生成恢复包后约余 1.4 GiB。

本机日志和清单保留于 `.local/clippings-replies-20261202/`，服务器本次回退及构建核验材料保留于 `/opt/personal-site/release/clippings-replies-20261202/`，用途与清理条件见各目录 README。前两轮回退材料仍在 `clippings-20261202/`、`clippings-front-20261202/`；保留到正式备份包含并校验新版、确认不再需要回退后按明确范围清理。下方为前两阶段的历史记录，当时的磁盘阻塞与删除待确认状态均已解决。

## 前台收藏与原帖回复（上一阶段）

- 用户明确选择“前台入口，登录后仅自己可见”，并要求优化原帖链接、引用和回复；没有要求公开收藏或添加访客评论。
- 新增 `/clippings` 和 `/clippings/[id]`，复用前台导航、主题、搜索筛选和阅读样式，后台保留整理与导入。保存成功的油猴回执打开前台阅读页，原个人站脚本无需重新安装。
- 主楼、原帖回复、楼层、作者、时间和楼主标记独立展示，包含楼层导航、自己的笔记和同合集链接。引用和常见论坛表情按正文语义渲染；已保存目标链接优先打开前台副本，不将未保存的目标楼层误指向主楼。图床图片根据已有宽高预留位置，浏览器实测长帖“原帖回复”跳转后标题距顶部约 97px，未被图片加载推离视口。
- 前台正文和 Svelte 数据请求均受会话保护并返回 private/no-store；登录后可返回前台路径。页面 noindex/nofollow/noarchive，不加入公开内容索引或 Giscus；原论坛的回复范围按实际保存记录显示，不冒充完整实时评论。
- 类型检查 0 错误 / 0 警告，4 个相关单元文件最终 27 项通过。4 个独立数据库集成文件 13 项通过，覆盖前台 HTML / 数据权限、导入回执、阅读楼层、登录返回路径和原有 CSRF / 导出边界；首次数据请求测试预期修正为 SvelteKit 的 JSON redirect 包后复验通过，未放宽对正文泄露的断言。范围 ESLint、Prettier 和 git diff --check 通过。
- 本机首版显式 Compose build / up 成功，1280px / 375px 浏览器确认字体 LXGW WenKai、无横向溢出、引用和分层回复。后续图片尺寸 / 标题原作者的小修通过源码检查，但本机 Docker 最终构建因宿主磁盘不足报 BuildKit metadata read-only；本机仍运行首版前台阅读镜像 `sha256:e8582fafe4166c47ea4a8fc2b6855b73819785f38372e88e1cce0c147d77de22`，没有将其记录为最终版已同步。
- 腾讯云最终版在服务器原生 amd64 构建，复用已核验的运行依赖和 worker，容器源码 357 项 SHA-256 与最终工作区一致。最终镜像 `personal-site@sha256:2f008f2ac52189e67cde2c282efad022e6c6626f08074fb24b4a4158ec20f27b`，Web/DB healthy、scheduler 正常运行；四条阅读页、前台导航、私有数据跳转、图床地址和导入认证复验通过。保存了用户刚补齐的 56 条作者回复，未覆盖服务器收藏。
- 上线前后 22 张业务表指纹一致。本次没有改数据库结构、重新导入数据、撤销用户会话或更改备份策略；临时验收会话已撤销，用户已有浏览器登录保持原样。独立测试容器验收后停止并保留。
- 正式恢复包与 deployment.json 已更新，SHA-256 为 `9ddc66c6679b95519e1567b69cb745cd85542f43f296de39f399cce52220c55c`，压缩包校验通过。没有宣称新的 Restic 保存点已经完成。

该阶段未执行删除：服务器回退材料与构建输入保留于 `/opt/personal-site/release/clippings-front-20261202/`（previous.env / previous-compose.yaml / previous-deployment.json / previous-site-image.tar.gz / pre-deployment.pgdump / final-build）。该阶段最终恢复包是 site-image-v2.tar.gz；同目录已被替代的首轮 site-image.tar.gz 后经用户批准删除。服务器当时约剩 193MB，回复区更新时已按批准范围释放空间。

本机过程日志在 `.local/clippings-front-20261202/`，本机此前传输包 `.local/clippings-work-20261202/site-image-amd64.tar.gz` 后经用户批准删除。回退材料保留到正式备份包含并校验新版本、确认不再需要回退后再按明确范围清理；既有正式备份、数据库卷与镜像均未清理。

## 腾讯云上线

- 2026-12-02 已更新 `tx-vm` 的 Web / scheduler。正式入口为 `http://<TX_TAILSCALE_IP>:5180/workspace/clippings`，配对页为 `/workspace/clippings/connector`，继续只在 Tailscale 内访问。
- 构建 `linux/amd64` 镜像成功，不可变引用为 `personal-site@sha256:a8bab496171575c7239f6716b64852ab561b5b7c75fd9f96ad7721fdd516df19`。首次构建因 Mermaid 下载超时失败，复验使用同一锁文件的已下载生产依赖缓存后通过；未修改业务源码和依赖版本。容器内 350 个源码 / 脚本 / 迁移文件与已验证工作区逐项 SHA-256 一致。
- 先完成 `pg_dump --format=custom` 并用 `pg_restore --list` 验证回退档，再由独立迁移容器执行旧迁移校验、新增 `0009_web_clippings` 与 `0010_clipping_import`。旧迁移均为 `already-applied`，新迁移成功。
- 单独事务导入本任务的 4 条收藏、3 个不可变版本、7 条媒体及 14 条图床变体。每条导入记录与源数据逐字段校验；未复制本机整库、会话、论坛 Cookie 或配对令牌。原有 16 张稳定业务表的行数和指纹保持一致（媒体表扣除本次新增记录后比较）。
- 显式 Compose `up -d --wait --wait-timeout 120 --pull never web scheduler` 成功。Web / DB healthy，scheduler 正常运行，首页 HTTP 200；端口、Compose、图床配置及正式备份策略保持不变。
- 线上 11 项检查通过：迁移状态、首批收藏与全部 7 张图片可读、公开页面、匿名私有页跳转与 no-store、无令牌导入 401、脚本服务器默认地址、CSRF、临时会话下私有页面、包含正文 / HTML / 4 张图片的离线 ZIP、配对连通与撤销、兰空“博客”相册连接。
- 实际浏览器检查服务器配对页、4 条收藏列表和首篇正文；1280px 下无横向溢出，中文为 LXGW WenKai，安装链接指向服务器，视口中的兰空图片正常加载，控制台无错误。其余图片为懒加载，全部图片可读已由服务器检查确认。临时登录会话和配对令牌均已撤销，浏览器验收 Cookie 已移除；没有修改站长密码。
- `/opt/personal-site/release/site-image.tar.gz` 与 `deployment.json` 已更新，恢复包 SHA-256 为 `6927685b6704ecc10aee0cb1b1e6c07cef0bf42b7d02469e62534535eda36d03`。上线后的独立数据库档也已通过 `pg_restore --list` 校验；没有宣称新的定时 Restic 保存点已完成。

服务器回退材料保留在 `/opt/personal-site/release/clippings-20261202/`：`previous.env`、`previous-compose.yaml`、`previous-deployment.json`、`previous-site-image.tar.gz` 和 `pre-migration.pgdump`。同目录有上线后的 `post-deployment.pgdump`、迁移 / 验收脚本及本次收藏传输数据；镜像包使用硬链接避免额外复制。目录权限 `0700`，敏感材料 `0600`。至少保留到正式备份包含并验证新版网站、镜像及数据库，且用户确认不再需要本次回退后，才按具体范围清理；旧镜像和正式保存点未删除。

本机传输包及日志保留在 `.local/clippings-work-20261202/`，采用相同复核和清理条件。停止的专用迁移容器 `personal-site-migrate-clippings-20261202` 保留供审计；没有执行 down、prune、目录 / 镜像 / 卷清理。首批帖子的正文完整程度与下方表格一致，仍需用户在已登录论坛的浏览器内用脚本补全；脚本安装及真实浏览器一键采集尚未代替用户执行。

## 本机运行版本

- 显式应用 `0009_web_clippings`、`0010_clipping_import`；旧迁移摘要校验通过。
- 按项目约定执行 Compose `build web`、`up -d --wait web`。本机 `http://localhost:5181` 返回 200，Web healthcheck 为 healthy。
- 当前镜像 `sha256:a342af738e8df31e4a8d7ceb9e271b893085e5ce7e5baee6debd33c1b793cc9d`；已核对容器内导入模块与最终工作区 SHA-256 一致。
- 脚本安装入口 `/integrations/discourse-saver-personal.user.js` 返回 200；未认证的导入请求返回 401，私有页面转向登录。

## 源码与回归

- Svelte 类型检查：0 错误、0 警告。
- 2 个单元测试文件，15 项通过：链接身份、SSRF 边界、楼层分页、指定回复、图片失败与去重、Markdown 保真、用户脚本构建与采集。
- 独立 PostgreSQL 中 4 个集成文件，10 项通过：收藏去重 / 版本 / 搜索 / 笔记保护、导入令牌和撤销、图床上传凭证归属、构建后 HTTP 权限边界与导出、隔离恢复。
- 后续楼层来源校验的 3 项集成复验通过，HTTP 图片类型检查加入后的 2 项复验通过。
- adapter-node 与 worker 构建通过，最终 Docker 构建通过。范围 ESLint、Prettier 和 `git diff --check` 通过。
- 仓库全量 ESLint 仍失败：已有 `tests/helpers/app-page.svelte.ts` 解析错误、`vitest.integration.config.ts` 未使用变量，以及 `tests/helpers/render.ts` 现有警告。未将全量检查记为通过。

## 浏览器与真实图片

- 浏览器实查 1280px 桌面、375px 手机的收藏列表、配对说明和实际阅读页；没有横向溢出，中文字体为本地 LXGW WenKai。
- 实际读取首篇帖子 PNG，经既有 MediaService 上传兰空成功；随后首两篇已保存内容中的 7 张图片（含引用头像）均登记为图床副本。阅读页的图片与放大链接均指向 `img.20031224.xyz`。
- 浏览器直接确认进入视口的图床图片加载成功，其他图片使用懒加载。临时 QA 登录会话与图床链路验证令牌在验收后撤销，不改站长密码。

## 用户给定的首批收藏

全部放入“境外支付资料”合集。匿名读取有权限和连接限制，没有将失败或部分结果标为完整：

| 帖子 | 当前保存范围 |
| --- | --- |
| `3106413` | 主楼与已读取到的 5 条作者补充；4 张图片已转存；后续作者回复待登录浏览器补全 |
| `3180855` | 主楼与已读取到的 8 条作者补充；3 张图片已转存；后续回复待登录浏览器补全 |
| `1493353` | 用户已通过脚本补齐到服务器，当前保存主楼、56 条作者回复及 2 张图床图片；本机仍为首次匿名失败记录，未覆盖服务器 |
| `3091331/8` | 主楼上下文与第 8 楼已完整保存 |

配对和扩展安装页面已可使用；用户当前浏览器中的油猴安装 / 配对仍由用户完成，尚未将真实用户浏览器的一键采集记为已实测。

验证产物在 `.local/verification/`，本次过程日志集中在 `.local/clippings-work-20261202/`。独立测试容器 `personal-site-clippings-test-20261202` 在验收后停止，测试 schema 和构建产物按仓库保留规则保留供复核；不执行目录、镜像、卷或正式备份清理。
