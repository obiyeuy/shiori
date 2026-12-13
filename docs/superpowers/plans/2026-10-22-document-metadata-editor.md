# Document Metadata Editor Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans inline. Steps use checkbox syntax for tracking. User explicitly requested implementation; continue through deployment without another approval gate.

**Goal:** 在个人网站工具栏目提供 DOCX/XLSX/PPTX/PDF 元数据解析、编辑和下载。

**Architecture:** 无持久存储的分析与写回 HTTP 接口；OOXML 使用受限 ZIP 读取与 XML 命名空间操作，PDF 使用 pdf-lib 同步 Info 与 XMP。Svelte 5 页面保存浏览器原文件，在写回时重新发送文件及编辑字段。

**Tech Stack:** SvelteKit、TypeScript、yauzl/yazl、@xmldom/xmldom、pdf-lib、Vitest。

**Spec:** ../specs/2026-10-22-document-metadata-editor-design.md

## Global Constraints

- 50 MiB 文件上限；请求允许 1 MiB 封装开销；XML 上限 2 MiB；ZIP 最多 10000 条目、总解压不超过 200 MiB。
- 文件不落盘、不记录元数据；不修改数据库；拒绝加密、损坏和签名文件写回。
- 已有工作区变更保留，不自动提交、推送、清理或删除。
- 中文沿用 LXGW WenKai；完成后更新 localhost:5181 的 Docker 实例。

## Review Focus

- PDF 同字段存在 Info/XMP 两个来源，写回后不能继续读到旧值。
- Office 属性文件缺失或关系指向非默认路径时，应补齐标准关系并保持其他内容。
- XML 命名空间前缀不同、文本含中文和 XML 特殊字符时应正确往返。
- 文件伪装、ZIP 声明大小与实际输出不符、请求无 Content-Length 时不能绕过限制。
- 用户换文件或修改表单后不应下载过期结果；日期转换要保留时区和未改字段。

### Task 1: 文档读写内核

**Files:** Create `src/lib/document-metadata.ts`, `src/lib/server/document-metadata/{xml,office,pdf,service}.ts`; create `tests/helpers/document-metadata.ts`, `tests/unit/document-metadata.test.ts`; modify package manifests.

**Interfaces:** `analyzeDocument(bytes:Buffer,name:string):Promise<MetadataDocument>`; `writeDocument(bytes:Buffer,name:string,patch:unknown):Promise<{bytes:Buffer;name:string;mime:string}>`. Shared field definitions and types live outside server directory.

- [x] Add real OOXML/PDF memory fixtures and failing tests for roundtrip, field clear, dates, XMP, special XML, missing properties and rejected inputs.
- [x] Run retained Vitest entry with expected missing implementation failures.
- [x] Add exact dependency versions and implement bounded ZIP/XML and PDF operations.
- [x] Run tests; compare unchanged document entries/page streams and verify no auto metadata is introduced.

### Task 2: HTTP boundaries

**Files:** Create `src/lib/server/document-metadata/http.ts`; create analyze/write `+server.ts` beneath `src/routes/(public)/tools/metadata-editor`; create `tests/unit/document-metadata-http.test.ts`.

**Interfaces:** `metadataRequest(request:Request, mode:'analyze'|'write'):Promise<Response>`; routes delegate to this handler.

- [x] Add failing tests for valid analyze/write, error JSON, original file reupload, byte limits without Content-Length, bad fields/origin and download headers.
- [x] Implement bounded body streaming before multipart parsing, global concurrency cap, input/error translation, no-store and safe download headers.
- [x] Run API and core tests.

### Task 3: Public tool UI and discovery

**Files:** Create metadata editor page and `src/lib/components/public/BuiltinTools.svelte`; modify tools page, public layout data, search load, listing optional header snippet, and sitemap; add focused route/metadata client tests where meaningful.

**Interfaces:** UI consumes shared definitions and the two HTTP endpoints. Built-in tools have a shared registry reused for discovery.

- [x] Implement file selection/drop, explicit parse action, editable labels, dates, reset/clear actions, output download, busy/error states and stale-result invalidation.
- [x] Add built-in card inside the existing tools listing; keep database pagination/count separate; always show tools navigation; sitemap includes editor.
- [x] Run typecheck, scoped tests, unit suite, lint and retained build.

### Task 4: Review, deployment and browser acceptance

**Files:** Create `docs/verification/2026-10-23-document-metadata-editor.md`; retain browser artifacts in `output/playwright/metadata-editor/`.

- [x] Independent review of only this task's files/delta; fix material findings with focused tests.
- [x] Re-read local environment guide, Compose build web then up -d --wait web; no cleanup commands.
- [x] Confirm healthcheck and HTTP; browser desktop/mobile upload/edit/download flows for all four formats; reparse downloads and compare content.
- [x] Record branch, actual checks, limitations and uncommitted state; report usable URL.

## Execution notes

- Ruling: Work in the existing checkout on `feature/document-metadata-editor` from the current task baseline; no new worktree because the intended site includes extensive uncommitted local work and deployment is tied to this checkout. Preserve baseline in `.local/metadata-editor/`.
- Ruling: No commits or plan-workspace cleanup: user explicitly forbids unrequested commits and batch/directory deletion.
