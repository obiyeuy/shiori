# 全站组件复用验收

分支：`feature/workspace-organizing`。本轮修改未提交，保留工作区原有改动。

## 范围

- 全站基础层：Select、Field、Notice、Status、Pagination，以及日期、大小和查询参数展示函数。
- 后台结构层：PageHeading、Section、设置页共享样式；服务状态的文案和色调归业务模块维护。
- 公开站：复用日期、分页和查询参数，保留已有列表组件与阅读逻辑；中文继续使用本地 LXGW WenKai。
- 使用约定与示例见 `docs/engineering/components.md`。

## 源码与行为检查

- 保留产物入口 `node scripts/verify-retained.mjs --tests tests/unit --build`：397 项单测通过，Svelte 检查 0 错误、0 警告，生产网站与 worker 构建通过。
- `pnpm lint` 与 `git diff --check`：通过。
- workspace、public、public-metadata 浏览器回归：19 项通过，使用独立测试数据库，未使用网站数据库。
- 图片筛选的桌面/手机对齐契约：修复前失败，修复后通过；同时覆盖原生选择值、FormData、键盘取消、reset、事件、SSR 初始值和手机设置页布局。
- 独立源码复核未发现阻塞问题。修复复核发现的标签危险色、Field 布局边界和媒体页悬空 CSS 前缀。

完整日志保留在 `.local/component-reuse-20261021/`；生产构建会报告已有的客户端分块体积提示。

## Docker 与实际页面

依次执行指定的 Compose `build web` 和 `up -d --wait web`，Web healthcheck 为 healthy。运行容器与 latest 镜像一致：

`sha256:6c16cd0fbd0cc31cb8e1d0e13fca2e6cd160e825cabcbbc5f4f44c064dadbe7f`

另核对 Select、Field、选择框 CSS、媒体页、标签页和格式化函数的部署源码哈希与工作区一致。

- `http://localhost:5181/articles` 返回 200；匿名工作台返回 303。
- 桌面服务字段与选择框均为 44px，同一行顶部一致；菜单按内容独立定宽。
- 桌面图片筛选输入框与选择框同高同顶；375px 下两者均为 343px 宽、左侧 16px，无横向溢出。
- 服务、安全、记录、导入导出与设置页在桌面和手机下无横向溢出，保持行式布局；设置和外观的手机按钮区使用网格。
- 公开列表在桌面和手机下无横向溢出，中文标题与导航的字体为 LXGW WenKai，字体加载完成；公开搜索编码中文参数并返回匹配结果。
- 当前网站暂无公开系列，系列详情与分页使用浏览器测试中的数据验证。

代表截图保留于 `.local/component-reuse-20261021/screenshots/`。浏览器已恢复默认视口；未提交表单或修改网站业务数据。未单独验收 Safari/Firefox 和真实屏幕阅读器。
