# 文档导航

## 当前入口

- [本机 Docker 与 Node 环境定位](operations/local-environment.md)（先查已运行实例、PATH、配置来源与部署限制）

- [全项目审查与首轮优化](verification/2026-10-05-project-audit.md)（本轮问题、已实施改进和后续优先级）
- [模块边界与扩展约定](engineering/module-boundaries.md)（共享契约、查询、状态和测试的维护入口）

- [项目治理规则](engineering/project-governance.md)（当前长期规范）
- [正式设计规格统一审阅入口](design/outputs/个人综合站-正式设计规格-统一审阅入口.md)
- [实施计划阶段交接](design/outputs/个人综合站-实施计划阶段交接文档-2026-09-26.md)
- [当前视觉基线](design/design-system/personal-knowledge-hub/current-baseline.md)
- [实施计划索引（历史计划快照）](../outputs/个人综合站-实施计划索引-待审阅.md)

设计规格及静态画板已批准，Banner/作品素材后补。实施计划已执行，当前实现状态以代码、`main` 分支和验证报告为准；根目录 `outputs/` 中带“待审阅”名称的计划是历史计划快照，不是当前执行入口。P0 结果见 [验证报告](verification/P0.md)。P1 结果见 [内容生产链验证](verification/P1.md)；P2 结果见 [公开站与搜索验证](verification/P2.md)；P3 结果见 [工作台验证](verification/P3.md)；P4 结果见 [备份恢复验证](verification/P4.md)；P5 入口见 [全量验收与门禁](verification/P5.md)。上线仍受真实环境与人工验收门禁约束。旧文件中的阶段状态、原工作目录和后续操作指示仅为历史记录；最新用户指令优先。

## 目录职责

| 路径 | 内容 |
|---|---|
| design/outputs/ | 正式规格、交接、架构记录、线框、对比度记录及 visual-v1/v2 画板 |
| design/design-system/ | 当前基线、MASTER 历史稿、逐页规则 |
| research/work/ | 调研文本与原有调研脚本；脚本仅归档，本轮未执行 |
| archive/brainstorm/ | 历史 HTML 方案；不覆盖正式规格 |
| ../outputs/ | 本会话已有总计划和 P0–P5 子计划，保留既有位置 |
| import-manifest.json | 每份源文件与归档文件的对应路径、SHA-256 校验值 |

设计目录保留原 outputs 与 design-system 的相对关系，便于原有跨文档链接继续生效。指向已归档文件的旧绝对路径已转换为归档内相对路径。

## 归档与删除边界

来源：/Users/yyb/Documents/Codex/2026-09-24/new-chat。

本次执行复制归档，源文件全部保留。按用户删除限制，不批量删除源文件，也不删除任何目录。import-manifest.json 是源文件只读核对清单；若希望释放旧目录空间，需要用户自行处理，不提供批量删除命令。

预览服务 token、PID、端口、会话状态等运行文件未复制或提交。未创建外部仓库、推送或部署。

旧计划仍包含原设计位置的历史描述；后续阅读与维护以本导航链接的本仓库副本为入口。计划拆分不代表细化和工程验证已完成。
