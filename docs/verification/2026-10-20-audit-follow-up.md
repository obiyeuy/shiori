# 全项目审查修复验收

日期：2026-10-20；分支：`fix/project-audit`。本轮在原有未提交工作上实施，未执行暂存、提交、推送或 PR 操作。

## 修改范围

1. 登录正文流式限制为 8 KiB，覆盖缺少或不真实 Content-Length、超限取消读取与畸形表单。
2. 来源登录额度保持 10 次/15 分钟；账户额度 100 次；已超限来源不再持续消耗共享账户额度。
3. 构建时编译 scheduler，生产直接运行 Node，避免只读文件系统中的 tsx 临时文件问题。
4. Compose 使用独立 PG 字段，密码不拼接到 URL；兼容 DATABASE_URL 和明确配置的空密码测试环境。
5. 历史版本每页 20 条摘要，按需读取不可变快照；第 101 个版本可下载和恢复；修复展开详情跨列表刷新的竞态。
6. 创建、读取和拉取备份统一使用 8 MiB 清单边界。
7. 文楷两个字重共 104 个按需分片，每个字重完整覆盖 46,490 个字符；保留原字体。
8. 正文图片使用 lazy/async，封面 eager；新旧 HTML 都补实际媒体尺寸，处理 EXIF、variant、缺失文件和路径边界。
9. 公开列表与更新先分页 ID，再计算卡片标签和阅读时间；查询计划验证标签投影仅对选定 20 条运行。
10. 媒体用途按草稿/历史快照集合扫描，保留历史裸 UUID 与标签语义；查询计划验证不再按媒体重复扫描历史表。
11. Markdown 导入警告通过短期 HttpOnly flash cookie 显示于新草稿。
12. 公共页面统一动态站点名、描述、绝对 canonical 和 Open Graph，保留搜索 noindex 与分页地址。
13. CI 增加生产 HTTP、登录、静态资源和真实只读 Docker worker 冒烟。

## 检查结果

| 检查 | 结果 | 保留产物 |
| --- | --- | --- |
| 类型检查 | 0 错误，0 警告 | `.local/verification/2026-10-20T14-17-37.904Z-cb8aecff` |
| 全量单元 | 77 文件，390 测试通过 | 同上 |
| 全量独立 PostgreSQL/浏览器集成 | 34 文件，330 测试通过 | `.local/verification/2026-10-20T14-18-46.304Z-1e234bd3` |
| Lint、git diff --check | 通过 | 本机会话输出 |
| 字体 cmap 验证 | 400/700 各 46,490 字符，分片互斥、覆盖完整 | `scripts/subset-fonts.py --verify` |
| 生产构建、worker 编译与冒烟 | 通过；禁止文件写入的 worker 完成排期发布；HTTP/资源 200、登录 303、授权工作台 200 | `.local/verification/2026-10-20T14-12-19.886Z-f01f8d7e/production-smoke/report.json` |
| Docker build web / up -d --wait web | 通过，Web healthy | `.local/audit-docker-build-20261020-2219.log` |

测试只使用 `personal-site-governance-test-20260930` 的独立 `governance_test` 数据库与随机 schema，没有向网站数据库写测试内容。所有验证输出保留，未执行清理。

## 5181 实际验收

- 容器镜像与新构建镜像相同：`sha256:3f88cf4fd2d70ed94abcfc2c112d356fef170e06d7d69409e88de907b90280bc`。
- `http://localhost:5181/articles` HTTP 200，canonical/OG 使用正确 origin；127.0.0.1 的私有入口按既有规则跳转 localhost。
- 实际浏览器检查 1440×1000 与 375×812 视口，文章列表、标题、日期、导航和长文无横向溢出，中文字体仍为 LXGW WenKai。
- 既有 ComfyUI 长文的封面 eager/async、690×388；6 张正文图全部 lazy/async 并有实际宽高。未进入视口的图保留懒加载状态。
- 浏览器资源清单中累计观察到 22 个文楷分片，源文件合计 2,188,976 字节；原两个完整 WOFF2 合计 16,968,088 字节。这是本次列表/长文浏览所用文件的名义大小，非精确网络传输量。
- 字体分片总文件大小为 20,359,368 字节，比整库略大；优化收益来自按需加载，缓存与文章用字会影响实际下载量。
- 浏览器临时视口已恢复，验收标签页已关闭。

本机已执行 Node 禁止写入的生产 worker 冒烟；CI 中新增的 Linux 真实只读 Docker 容器步骤需等待托管 CI 运行，本轮未声称远端 CI 已通过。
