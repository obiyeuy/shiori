# 编辑接口运行时输入边界验证

日期：2026-10-11
分支：`fix/login-comments-integration`

## 症状、根因与行为变化

原编辑 handler 直接使用 `request.json()` 的结果，preview 对 body 执行 `String(...)`，save 不检查 patch 形状；repository 在读取 `patch.type` 和展开 patch 前也没有运行时对象校验。

真实 handler / PostgreSQL 失败证据：

- `save.patch=[]` 返回 HTTP 200，并把草稿修订从 2 增到 3；直接调用 repository 也返回修订 3，没有拒绝。空数组被展开成空补丁，还会追加当前稿媒体引用。
- preview 的对象 body 返回 HTTP 200，隐式转换为 Markdown 文本。
- `null` 根请求虽然返回 400，但错误内容为 `Cannot read properties of null (reading 'action')`。
- `patch.type=null/false/0/''` 被原 truthy 判断跳过，合并时被真实内容类型覆盖，未被拒绝。

新增 `src/lib/server/content/editor-input.ts`：接收 unknown，按 save / preview / snapshot / restore 验证根对象和动作字段。根输入、补丁必须是普通对象（允许 null prototype），拒绝数组、标量、缺失补丁及其他对象类型；未知动作仍返回“未知操作”，已知动作的未知字段会被拒绝。revision 必须是非负安全整数；0 保留为未保存草稿的合法初值。恢复版本 ID 使用现有小写 UUID 格式。preview body 必须为字符串，合法空字符串仍正常渲染。

repository 的 `saveDraft` 在进入事务前验证补丁形状及修订；非法 type 值不能再被覆盖掉。合法空对象补丁保留原有递增修订和更新时间行为。补丁字段值继续由现有 `validateDraft(...,'draft')` 检查，不清洗、过滤或忽略非法字段。现有调用者均传对象补丁，检查未发现显式空对象用途，但没有因此取消其原有合法行为。

handler 保留 `requireOwner`、原 Origin hook、大小检查与正常返回结构；解析成功后才创建所需服务。格式错误统一返回 400“编辑请求格式无效”；既有受控业务错误（如修订已变化、版本不存在、invalid draft）保留，其他异常统一为“编辑操作失败，请重试”，不回传 TypeError、JSON 解码或数据库细节。

## 写效果与兼容性

所有非法 HTTP 输入及非法直接仓储补丁均核对以下真实数据库状态保持不变：draft payload/revision/checkpoint/更新时间、versions、media_references、public_content、内容公开指针及排期。使用已公开内容、已有冻结排期和媒体草稿作为夹具，防止只验证空数据库。

合法路径覆盖：初始修订 0 保存、空补丁、空/文本预览、快照、完整 payload 恢复、过期恢复 409、两次并发保存中的一次成功和一次 409、十分钟检查点、媒体引用、Markdown 导入/导出及预检调用。鉴权通过实际 requireOwner 和 hooks 的 Origin/无会话分支验证。数据库异常在真实 drafts 写入 trigger 注入，响应脱敏且事务回滚。

`tests/integration/editor-input.test.ts` 调用实际 handler、repository、editor 和 renderer；只将 handler 的 getDb 接到独立测试 Pool，并转接测试环境无法解析的 `$lib` 导入，没有 mock 写入或渲染行为。浏览器测试仅把证据目录改为本轮 `SITE_VERIFY_ROOT/editor-browser`，避免覆盖旧截图。

## 实际验证

独立容器 `personal-site-governance-test-20260930` 本轮核验仍映射到 `127.0.0.1:53589`；入口 preflight 确认 `governance_test` 可创建 schema。所有数据库测试设置 `TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test`，未使用网站 55433 数据库。验证产物、临时文件与 schema 保留。

```sh
pnpm test:integration -- tests/integration/editor-conflict.test.ts tests/integration/content-repository.test.ts tests/integration/media-authorization.test.ts tests/integration/publish-preflight.test.ts
pnpm test:integration -- tests/integration/editor-input.test.ts
pnpm test:integration -- tests/integration/editor-input.test.ts tests/integration/editor-conflict.test.ts tests/integration/content-repository.test.ts tests/integration/media-authorization.test.ts tests/integration/publish-preflight.test.ts
pnpm test:integration -- tests/integration/editor-input.test.ts tests/integration/editor-browser.test.ts
node scripts/verify-retained.mjs --tests $(rg --files tests/unit -g '*.test.ts') --build
pnpm lint
```

| 验证 | 实际结果 | 保留输出 |
| --- | --- | --- |
| 迁移前相关基线 | 4 个文件、14 项通过 | `.local/verification/2026-10-11T03-58-32.709Z-3e3409f4` |
| 最小症状测试 RED | 4 项按上述原因失败 | `.local/verification/2026-10-11T03-59-27.267Z-b6c0e461` |
| 扩展非法请求 RED | 57 项失败，包含误写、转换和错误消息边界；不代表每项原来都会写入 | `.local/verification/2026-10-11T04-00-19.635Z-221509e9` |
| 相同非法请求 GREEN | 57 项通过 | `.local/verification/2026-10-11T04-01-32.789Z-d555049d` |
| 输入/合法流程与四组回归 | 5 个文件、81 项通过 | `.local/verification/2026-10-11T04-03-08.275Z-9a0e5752` |
| 最终输入边界与隔离浏览器 | 68 项输入测试 + 3 项浏览器测试，共 71 项通过 | `.local/verification/2026-10-11T04-04-27.146Z-2c4d6a1a` |
| 单元、类型检查、生产构建 | 39 个文件、128 项单元通过；svelte-check 0 error / 0 warning；构建成功 | `.local/verification/2026-10-11T04-04-26.769Z-d028947b` |
| Lint | 通过 | `.local/verification/2026-10-11-editor-input/lint.log` |

输入组在最后一轮新增了一项直接仓储非法修订测试；两次回归组有重叠，未将 81 与 71 累加计算。日志位于 `.local/verification/2026-10-11-editor-input/`。保留式构建出现既有 generated tsconfig extends 提示，无类型或编译失败。

独立只读代码复核未发现重要/严重的可操作问题，确认四种客户端请求兼容、仓储检查与原 draft 校验、错误脱敏和真实状态断言有效；复核者没有运行测试或修改文件。编辑器桌面/移动端截图及隔离发布结果位于 `.local/verification/2026-10-11T04-04-27.146Z-2c4d6a1a/editor-browser/`。

## 本机 Docker 与最终验收

源码检查通过后重新阅读本机环境定位，并按项目约定顺序执行：

```sh
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web config --quiet
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web
```

三项命令均退出 0；build/up 日志分别保留为 `.local/verification/2026-10-11-editor-input/docker-build.log` 和 `docker-up.log`。未执行 deploy、down、prune、孤立容器移除或资源清理。

最终 `personal-site-web` 为 running / healthy，容器镜像与 `personal-site:latest` 同为 `sha256:b46c3a304fa2fca14a900e33e231789df9ae9be03c97ddd6250398ef210ba366`。`http://127.0.0.1:5181/articles` 与 `/login` 均返回 HTTP 200。Codex 浏览器在 `http://localhost:5181/login` 确认“欢迎回来”、站长密码输入框和登录按钮可见，并核对实际截图；没有登录真实站点或提交编辑请求。隔离测试产物中的编辑器桌面与移动端截图另已人工查看。

最终分支仍为 `fix/login-comments-integration`，暂存区为空，`git diff --check` 通过。本轮源码、测试及验证文档保持未提交，既有工作区修改保留；没有暂存、提交、推送、创建 PR 或执行清理。

## 验证范围

编辑写入、恢复及浏览器发布测试只操作独立测试 schema；没有在真实网站创建草稿、发布内容或操纵排期。未扩展到发布 API 输入、全库类型迁移或请求流大小限制；没有改变 UI、音乐或中文字体。本轮只证明编辑输入边界及上述合法回归，不代表全站所有输入已完成运行时校验。
