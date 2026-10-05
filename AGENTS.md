# 项目协作规则

## 页面修改后的验收入口

- 任何影响页面外观、交互或内容展示的修改，完成源码检查后必须更新本机 Docker 网站，供用户通过 `http://localhost:5181` 查看。
- 更新顺序：先运行适用的检查，再执行 `docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web`，然后执行 `docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web`，最后核对 Web healthcheck 和页面 HTTP 响应，并用浏览器检查实际效果。
- 不直接使用 `sh ops/site.sh deploy`：该分支包含 `--remove-orphans` 和旧镜像清理步骤，可能违反本项目的删除限制。部署时不得执行 `down`、`prune`、批量镜像清理或数据库/媒体清理。
- 开始工作和部署前阅读 [本机环境定位](docs/operations/local-environment.md)，不要把宿主机 Vite 预览当作 5181 的部署结果。

## 文件删除限制

- 禁止批量删除文件、删除目录或递归删除目录内容。
- 禁止使用 `rm -rf`、`rmdir`、`Remove-Item -Recurse`、通配符删除、批量清理工具或等效操作。
- 如确实需要删除，只能在明确授权后逐个确认具体文件路径；Git、构建、缓存和 Docker 清理同样遵守此限制。

## Git

- 修改前检查 `git status`、当前分支以及已有 diff，不覆盖、暂存、丢弃或提交与本任务无关的修改。
- 用户未明确要求时不提交、推送、合并或创建 Pull Request。

## 公共页面字体规则

- 公共页面的可见中文统一使用本地 `LXGW WenKai`（霞鹜文楷）字体。
- 不使用 `Noto Sans SC`、系统无衬线中文字体或其他无衬线中文字体作为公共页面中文字体。
- 英文、数字和代码可以使用专用英文字体或等宽字体，但不得导致中文回退到被禁止的字体。
- 修改字体后必须在桌面端和移动端检查标题、日期、标签、导航与元信息的实际渲染效果。
