# 发布 JSON API 输入边界实施计划

> 使用 writing-plans / executing-plans 按授权直接实施，TDD 验证每个行为。用户明确要求自主完成，无需方案批准；沿用现有分支，不提交、不清理、不改写历史。记录保留于本计划及验证文档。

**目标：** 发布、创建排期、撤回及 GET 操作结果在运行时拒绝非法输入，公开安全错误；正常幂等重放和未知结果恢复保持兼容。

**设计：** 新增 `src/lib/server/publish/input.ts`，解析 unknown 为三种请求，并为必要的直接 service 调用提供只验证、不规范化的守卫。handler 在调用 service 前校验，输入/已知业务拒绝返回 422，未知故障返回安全 503。保持现有请求指纹字段、默认值及属性顺序，锁和事务不变。固定业务消息使用白名单，其他 PreflightError 使用受控通用消息。

**依据：** 本轮发布 JSON 边界专项授权；不扩展 schedules 表单、worker、数据库 schema、流式体积限制或视觉功能。

**兼容约定：** 小写 UUID 使用现有 8-4-4-4-12 格式；草稿修订为非负安全整数（0 不做格式拒绝，由现有 draft/preflight 判定），排期确认明确 null 或正安全整数。HTTP 的 optional important/keepSchedule 仍默认 false；直接调用仅验证，不添加字段。publish 的 runAt 允许 null/合法带时区 ISO 字符串且继续忽略，schedule 要求合法带时区 ISO 字符串。撤回的两项确认必须明确存在。

## 执行与验收

- [x] 检查 Git 工作区/暂存区、AGENTS 与本机环境；独立 PG 仍为 53589，相关基线 5 文件 / 85 项通过。
- [x] 添加真实 handler + PG 最小失败测试：null/非法 JSON、布尔静默转换、缺失撤回确认、GET 非 UUID；5 项 RED。
- [x] 扩展非法形状、UUID、修订、布尔、日期、明确确认和直接 service 调用测试；比较公开指针/public_content/versions/媒体公开状态与引用/排期/操作记录，124 项 RED。
- [x] 添加最小 parser、handler 错误分类和 service 守卫；相同边界测试 124 项 GREEN。
- [x] 验证合法发布/排期/撤回、历史指纹重放、同键不同请求、旧确认、GET 与错误脱敏/真实事务回滚；浏览器格式拒绝不查询及响应丢失查询恢复通过（初轮 135 项输入 + 4 项浏览器）。
- [x] 运行 publish-races/schedule-worker/publish-preflight/media-authorization/editor-input 和浏览器：最终 7 文件 / 226 项（137 发布输入、68 编辑输入、17 相关回归、4 浏览器）；130 单元、类型、Lint、保留式构建通过，独立只读复核无可操作问题。
- [x] 显式 Compose build/up 更新 5181，镜像 36770e8e5b91 / healthy，articles 与 login HTTP 200，浏览器只读登录页验收；验证记录更新，暂存区空、差异检查通过、未提交。

## 复核重点

1. 必须验证日期真实日历，不能让 Date 自动滚动无效日；重放合法已过期的排期请求仍由旧操作记录返回成功。
2. HTTP omitted optional 布尔仍 false，直接调用 omitted 与 false 仍有原来各自的指纹；runAt 不进入 publish 指纹。
3. 撤回缺失/null/旧确认须区别，重复撤回不得撤掉后来的公开版本。
4. 非法 key 不进入 UUID 查询；合法未知 key 为 result:null；真实 503 与网络断开保留查询恢复。
5. 不能把任意 PreflightError.message 直接输出；注入真实 PG 异常核对 rollback 和脱敏。
