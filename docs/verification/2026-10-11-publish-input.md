# 发布 JSON API 输入与错误处理验证

日期：2026-10-11
分支：`fix/login-comments-integration`

## 真实失败证据与根因

原发布 POST handler 直接读取 `request.json()` 的 action，布尔值通过 `===true` 静默转换，withdraw 将缺失确认字段补为 null。GET 操作结果直接把 key 放进 UUID 查询；service 的旧 `/^[0-9a-f-]{36}$/` 检查允许 36 个连字符通过。catch 直接回传异常 message，并将非 PreflightError 分类为 503，页面随后执行结果查询。

最小真实 handler / 独立 PostgreSQL 回归的 5 项 RED：null 与非法 JSON 返回 503；`important:'true'` 返回 200；没有两项确认的撤回在公开指针/排期为空时返回 200；GET 的 36 个连字符 key 抛出 `invalid input syntax for type uuid`。这些分别证明不正确的结果分类、静默转换、隐式确认和数据库输入边界缺失。扩展 124 项 RED 还覆盖非法字段/UUID/修订/日期及直接 service 调用；部分失败仅为响应状态或错误消息不受控，不代表每项原请求都有写效果。

## 本轮修改与兼容性

- 新增 `src/lib/server/publish/input.ts`，接收 unknown，仅接受普通对象与 publish/schedule/withdraw 字段。操作键/确认版本使用现有小写 UUID 8-4-4-4-12 格式，草稿修订为非负安全整数；revision 0 保持合法格式，缺失草稿仍由现有 preflight 拒绝。排期确认必须明确 null 或正安全整数。
- `important`、`keepSchedule` 的非布尔值拒绝；HTTP 省略值仍默认 false。publish 兼容页面发送的 null 或合法带时区 ISO runAt，并保持不参与指纹；schedule 要求有效带时区 ISO 日期，显式核对日历、时分秒和偏移，防止 Date 自动滚动无效日期。过去的合法日期继续由 service 判为业务拒绝，已记录请求先重放结果。
- 撤回必须明确发送 expectedPublicVersionId 与 expectedScheduleRevision，不能把缺失值当作 null 确认。service 的必要入口守卫只验证原 options，不添加默认字段或改变属性顺序；原内容锁→排期锁、事务、PoolClient、预检与媒体授权不变。
- HTTP 保留旧 options 属性顺序和 false 默认值；3 个旧合同字面哈希夹具验证已有 publish/schedule/withdraw 操作记录仍可重放。直接调用省略布尔与显式 false 保留原来各自的指纹。同键不同请求仍拒绝；重复撤回不影响后来的公开版本。
- POST/GET 格式拒绝为 422“发布请求格式无效”；受控固定业务错误白名单保留，其他 PreflightError 为 422“发布确认未通过，请重新核对”。不把任意 PreflightError.message 当作可公开细节。未知异常为安全 503“发布未完成，请查询结果”。页面现有 422 分支直接显示失败，网络断开与未知 503 仍保留操作键及查询恢复；无需修改页面源码。
- GET 验证缺失/非法 key，合法未知 key 或其他内容的 key 仍返回 `{result:null}`。鉴权与 Origin hook 先于解析，保持原有 401/403。

## 写效果与浏览器验收

非法 handler 输入和必要的直接 service 调用均比较真实数据库的 content_items 公开指针、drafts、public_content、versions、media/media_variants 的公开状态、media_references、schedules、publication_operations、publication_events 与 url_aliases，确认无修改。夹具包括已有公开内容、媒体草稿，并在合法排期/撤回与旧指纹重放案例中包含冻结排期。另以真实已有冻结排期及正确确认 revision 1，验证非法 keepSchedule 字符串被拒绝且不能取消该排期。

真实 PG publication_events trigger 在媒体公开更新之后注入异常，确认全部事务副作用回滚，POST 返回安全 503，结果查询为 null。GET 使用真实已关闭 Pool 模拟存储不可用，返回安全 503。纯函数行为测试另验证任意 PreflightError/TypeError/其他异常不会被公开。

浏览器使用隔离 schema 和 Vite 5201。已有 `route.fetch()` 提交成功再 abort 响应用例证明结果查询恢复，且只有一次 publication event。新增用例把真实页面请求的 important 改成字符串，经真实 handler 返回 422，再将实际响应送回页面：显示确定失败，无 GET 查询，无公开指针和操作记录。没有在 5181 创建草稿、发布、撤回或调整排期。

## 实际检查与日志

独立容器 `personal-site-governance-test-20260930` 本轮重新核验端口 `127.0.0.1:53589`；测试入口确认 governance_test 可创建 schema。所有集成使用 `TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test`，网站 55433 数据库没有用于测试。验证产物、schema 和媒体夹具保留；未清理。

```sh
pnpm test:integration -- tests/integration/publish-races.test.ts tests/integration/schedule-worker.test.ts tests/integration/publish-preflight.test.ts tests/integration/media-authorization.test.ts tests/integration/editor-input.test.ts
pnpm test:integration -- tests/integration/publish-input.test.ts
pnpm test:integration -- tests/integration/publish-input.test.ts tests/integration/editor-browser.test.ts
pnpm test:integration -- tests/integration/publish-input.test.ts tests/integration/publish-races.test.ts tests/integration/schedule-worker.test.ts tests/integration/publish-preflight.test.ts tests/integration/media-authorization.test.ts tests/integration/editor-input.test.ts tests/integration/editor-browser.test.ts
node scripts/verify-retained.mjs --tests $(rg --files tests/unit -g '*.test.ts') --build
pnpm lint
```

| 检查 | 结果 | 保留输出目录 |
| --- | --- | --- |
| 修改前相关基线 | 5 文件 / 85 项通过 | `.local/verification/2026-10-11T04-27-01.763Z-79a44d85` |
| 最小 RED | 5 项失败，原因如上 | `.local/verification/2026-10-11T04-28-23.102Z-b0b724dc` |
| 扩展 RED | 124 项失败，包括错误分类/脱敏 | `.local/verification/2026-10-11T04-29-46.808Z-1c2b233f` |
| 相同边界 GREEN | 124 项通过 | `.local/verification/2026-10-11T04-31-12.392Z-e7c2be65` |
| 初轮兼容性与浏览器 | 135 输入 + 4 浏览器，共 139 项通过 | `.local/verification/2026-10-11T04-33-07.036Z-68d1d8b0` |
| 完整集成与浏览器 | 7 文件 / 225 项通过：136 发布输入、68 编辑输入、17 相关回归、4 浏览器 | `.local/verification/2026-10-11T04-34-31.494Z-bd3f66c9` |
| 最终集成（补冻结排期非法旗标） | 7 文件 / 226 项通过：137 发布输入、68 编辑输入、17 相关回归、4 浏览器 | `.local/verification/2026-10-11T04-37-33.425Z-82427765` |
| 全量单元、类型、生产构建 | 40 文件 / 130 项单元通过，svelte-check 0 error / 0 warning，构建成功 | `.local/verification/2026-10-11T04-34-32.233Z-aa7371bd` |
| Lint | 初轮与补测试后的最终检查均通过 | `.local/verification/2026-10-11-publish-input/lint.log`、`final-lint.log` |

本轮命令日志位于 `.local/verification/2026-10-11-publish-input/`。测试组重叠，不将多轮数字累加。保留式构建存在既有 generated tsconfig extends 提示和大 chunk 提示，无类型/编译失败。

## 本机运行验收

检查通过后重新阅读本机环境定位，显式执行 Compose 配置校验、build 与 up：

```sh
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web config --quiet
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web
```

均退出 0；build/up 日志分别位于 `.local/verification/2026-10-11-publish-input/docker-build.log`、`docker-up.log`。未执行 deploy、down、prune、孤立容器移除或资源清理。

`personal-site-web` 为 running / healthy，实际运行镜像与 `personal-site:latest` 同为 `sha256:36770e8e5b91a67cddf69de1e8f0b667881d9da4f19430c4bf8c2e8b367c61e8`。`http://127.0.0.1:5181/articles` 和 `/login` 均 HTTP 200；Codex 浏览器在 `http://localhost:5181/login` 核对实际可见的“欢迎回来”、密码框和登录按钮及截图。真实站点只做读取，写操作仍仅在隔离测试 schema 验收。

独立只读代码复核未发现本轮范围内 Critical / Important / Minor 的可操作问题。复核确认根/action/字段/UUID/修订/确认/布尔/日历日期校验、过去排期请求重放顺序、HTTP false 默认值与旧指纹、GET 422/null/503、撤回重放和 PreflightError 脱敏符合要求；另检查真实页面的三种 JSON 形状及既有 422/401 与未知 503 查询分支，兼容性保持。复核者未运行检查或修改工作区，通过结果以上述主任务日志为证据。

复核排除既有预检抽取、撤回 CAS/replay 的独立重构、页面 UI 设计、编辑截图路径变更和其他既有工作区变更；这些行为在本轮相关回归中继续通过。直接调用 service 的额外 options 属性仍按旧语义进入指纹，守卫只验证声明的字段；HTTP publish 则继续排除 runAt。没有因此增加 service 全字段规范化或迁移历史记录。

## 范围与工作区

仅修改发布 JSON API、其 parser、安全错误映射和必要 service 守卫；没有修改 schedules 表单、worker、数据库 schema、锁/事务顺序、全库类型或请求体流式大小限制。页面视觉、音乐和本地 LXGW WenKai 字体未改变。本轮不表示全站所有输入边界均已完成。

沿用 `fix/login-comments-integration`，所有既有修改和未跟踪文件保留。未暂存、提交、推送或创建 PR；最终 `git diff --check` 通过，暂存区为空，本轮源码、测试与文档保持未提交。
