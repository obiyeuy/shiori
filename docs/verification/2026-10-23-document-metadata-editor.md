# 文档元数据编辑器验收

日期：2026-10-23（Asia/Shanghai）。分支：`feature/document-metadata-editor`。本任务修改未提交；开始前已有的大量工作区修改保留，未执行提交、推送、PR 或数据库迁移。

## 功能与范围

- 工具目录 `/tools` 新增内置入口，页面地址为 `/tools/metadata-editor`；导航和 sitemap 纳入该工具。
- 支持 DOCX、XLSX、PPTX、PDF，单文件上限 50 MiB。读取、手动修改、清空、恢复原始值、生成及下载新文件完整可用。
- 文件在服务端请求和独立 worker 的内存中处理，处理模块不写文件、不记录文件名或元数据。浏览器下载使用 Blob URL，修改、换文件、重新解析或离开页面时撤销旧结果。
- Office 编辑核心属性及公司、负责人、生成应用，支持缺失属性部件、不同命名空间前缀、UTF-16LE/BE、Strict OOXML。
- PDF 编辑 Info 和 XMP 两处标准属性；显式清空包括被空 XMP 遮住的非空 Info 值。未编辑字段及无关 XMP 属性保留。
- 旧版 DOC/XLS/PPT、加密文件和部分不支持的 PDF 压缩方式会给出错误。带数字签名的文档可以查看，拒绝写回。不会处理正文内署名、批注、修订、嵌入文件或所有私有属性。

## 源码检查

执行 `node scripts/verify-retained.mjs --tests tests/unit --build`：

- Svelte/TypeScript：0 errors，0 warnings。
- Vitest：83 个文件、436 项测试通过，其中本工具核心和真实 worker HTTP 测试共 23 项。
- Vite 生产构建、adapter-node 输出、两个预编译 worker 均成功。
- 产物保留于 `.local/verification/2026-10-22T16-17-03.362Z-1ffbff29/`。
- `pnpm lint`、`git diff --check` 通过。Vite 仍有现有大 chunk 提示，不影响构建。

回归覆盖中文及 XML 转义、日期、空字段、缺失/非标准属性路径、Strict 新建部件、UTF-16 编码声明、PDF Info/XMP 同步、签名拒绝、伪扩展名、超大请求、ZIP/XML 解压限制和 PDF 结构流实际解压限制。

独立代码复核提出的问题均已修复并验证。PDF 结构流在 pdf-lib 解码前限制为单流 16 MiB、累计 64 MiB，并限制结构数量和范围；处理进程另有 20 秒超时、256 MiB JS 堆限制和最多两个并发请求。JS 堆限制不等于整个进程的总内存限制。固定版本 pdf-lib 1.17.1 的解析上下文构造适配封装在 `pdf-loader.ts`，升级库时需重验压缩结构流往返与构造语义。

## Docker 与浏览器

按仓库规则先检查，再依次执行显式 Compose `build web` 和 `up -d --wait web`。未使用 deploy/down/prune/remove-orphans 或清理命令。验收地址均为 Docker 的 `http://localhost:5181`。

Playwright 从工具目录卡片进入页面，在真实生产 worker 上完成四种格式的选择、读取、编辑、写回及浏览器下载。样本由 python-docx、openpyxl、python-pptx、ReportLab 生成，再由独立库重新打开结果：

| 格式 | 属性写回 | 正文保留证据 |
| --- | --- | --- |
| DOCX | 中文作者、带 XML 特殊字符标题正确 | 13 个非属性条目内容字节一致；python-docx 重新打开 |
| XLSX | 作者、标题正确 | 5 个非属性条目一致；公式 `=B1*2` 保留；openpyxl 重新打开 |
| PPTX | 作者、标题正确 | 34 个非属性条目一致；单页内容保留；python-pptx 重新打开 |
| PDF | Info 与 XMP 作者、标题一致 | 页数及解码后的页面内容流一致；pypdf 重新打开 |

另外验证：模拟一次 429 后可以直接重试；修改及重新解析使旧下载失效；空 XMP 与非空 Info 冲突时清空后两处作者、标题均消失；签名文件的字段和写回按钮禁用。控制台仅有故意模拟的 429 网络错误，无意外脚本错误。

桌面 1280px 和移动 375px 检查布局。375px 时文档宽度等于视口宽度、没有横向溢出；工具按钮至少 44px；Tab 从标题进入作者。标题和输入框实际字体为本地 LXGW WenKai，字体已加载。检查了浅色和深色模式，并为本页深色状态提示补充更清楚的颜色。

浏览器下载、截图及独立重读结果保留在 `output/playwright/metadata-editor/`；源码和部署日志保留在 `.local/metadata-editor/`。这些验收样本不属于上传处理模块的持久存储。未使用 Microsoft Office 或 Acrobat 桌面应用打开文件。

## 最终部署确认

- Web healthcheck：healthy。
- 运行镜像：`sha256:1afffe2cb997464e29792e9ecae58ff19a4cf5bd2f2bf54403e057ecb7e8a8ca`。
- 容器为 production，`workers/scripts/document-metadata-worker.js` 存在。
- `/tools`、`/tools/metadata-editor`、真实 PDF 分析接口均 HTTP 200；no-store、nosniff 与 sitemap 入口再次通过。
- 更新后重新执行浏览器读取：深色成功文字为 `rgb(139, 221, 176)`，本地字体正常，375px 视口与文档宽度均为 375px。
- 部署日志：`.local/metadata-editor/docker-build-final.log`、`docker-up-final.log`。
