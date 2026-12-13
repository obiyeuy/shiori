# 编辑接口运行时输入边界实施计划

> 按本轮授权直接实施并自行审查方案；遵循 systematic-debugging、TDD、executing-plans 和 verification-before-completion。保留分支和所有既有修改，不暂存、提交、推送、删除或清理资源。

**目标：** 非法编辑请求和直接仓储补丁在产生写效果前被拒绝；保留合法保存、409 冲突、预览、快照、完整恢复和 Markdown 导入行为。

**设计：** 小型 `content/editor-input.ts` 接收 unknown，按 save/preview/snapshot/restore 验证根对象、字段、补丁形状、非负安全整数修订和现有 UUID 格式。补丁字段值仍由现有 validateDraft 校验。repository 在事务前执行同一形状与修订检查，并拒绝非法 type 值被合并覆盖；合法空对象仍保持原行为。handler 保留鉴权、Origin hook 和大小检查，公开错误使用固定安全消息。

**依据：** 本轮编辑边界专项说明；不扩展至发布 API、worker、全库类型迁移或请求流大小限制。

- [x] 读取工作区与调用链，核验独立 PG 53589，运行四组相关基线（14 项通过）。
- [x] 用真实 handler/service 复现数组补丁递增修订、预览隐式转换、null 根请求泄漏错误；记录失败日志（最小 4 项及扩展 57 项 RED）。
- [x] 在现有规则上添加最小解析模块、repository 防御和 handler 安全错误映射（57 项 GREEN）。
- [x] 补真实 handler 输入表和 PG 状态不变/合法并发冲突/快照恢复；覆盖合法空预览与空补丁，不做源码字符串测试（最终边界 68 项通过）。
- [x] 运行相关 PG 回归、保留式全量单元/check/build 与 lint；独立只读代码复核（81 项相关 PG、最终 68 项边界 + 3 项浏览器、128 项单元通过；类型/lint/build 通过，复核无重要问题）。
- [x] 显式 Compose build/up 更新 5181，核对新镜像 b46c3a304fa2 / healthy / articles 与 login HTTP 200 和只读浏览器；编辑写入仅在隔离测试环境验收。
- [x] 更新验证记录，报告结果、限制和未提交状态。

审查要点：非法请求不能改变 drafts payload/revision/checkpoint、versions、媒体引用、公开指针或排期；不静默转换或清洗非法字段；错误响应不能泄漏 TypeError、JSON 解码或数据库详情。修订 0 是未保存草稿的合法初值；快照和恢复仍由服务检查该修订是否存在。
