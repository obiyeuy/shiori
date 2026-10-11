# 本机登录来源冲突修复计划

**目标：** 从 127.0.0.1 打开本机登录页能够正常登录，保持现有 CSRF 和规范站点地址。

**根因：** Docker ORIGIN / PUBLIC_SITE_URL 为 http://localhost:5181；127.0.0.1 的 GET 页面不被拦截，而 POST 的 Origin 与 adapter-node 的固定 origin 不同，SvelteKit 在 hooks 前返回 403。

**设计：** 在 auth/private GET 或 HEAD、读取会话之前，将明确的本机回环别名转到配置的规范来源，保留 path/query。只识别 localhost、127.0.0.1、[::1]，匹配协议与端口；不信任转发头、不放宽 verifyCsrf、不允许外部域名或通配来源。实际 Host 从请求头读取，因为 adapter-node ORIGIN 会使 event.url 的来源固定。POST 不重定向或重放。

**约束：** 沿用 fix/login-comments-integration，保留所有既有修改；不提交、不清理。使用独立 PG 53589，不在网站 55433 写入。规范地址不改、不重置密码。

- [x] 核对 Git/AGENTS/本机环境和实际容器来源；真实 5181 空表单 POST 复现 Cross-site 403（认证逻辑前拒绝）。
- [x] 写真实 hooks 和本机 HTTP 回归，先观察别名 GET 没有重定向的 RED；单元初轮 4 项 RED。
- [x] 最小实现本机规范地址重定向，保持会话/CSRF/返回路径；补充端口/畸形 Host 3 项 RED 后收紧为固定本机 Host 与同端口。
- [x] 用独立 PG 完成正确/错误密码、Cookie、回到工作台、恶意来源拒绝与已有鉴权回归；认证集成 4 文件 / 10 项，全量单元 41 文件 / 145 项、类型、Lint、保留构建通过。
- [x] 独立只读复核无可操作问题；显式 Docker build/up，5181 镜像 `9193b49cc31e` healthy，别名 HTTP 303、规范登录 HTTP 200，浏览器确认 URL 已到 localhost 规范地址。
