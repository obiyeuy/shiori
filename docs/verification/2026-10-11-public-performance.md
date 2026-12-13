# 公开首屏资源与字体加载验证

## 测量条件

- 页面：Docker `personal-site-web`，`http://127.0.0.1:5181`。
- 浏览器：本机 Chrome headless，每个页面使用新的浏览器上下文，避免缓存复用。
- 页面：`/`、`/articles`、`/articles/comfyui-beginner-guide`、`/workspace/content`。
- 指标：页面资源 Performance Timing 的 `transferSize`，以及实际请求 URL；不是构建产物大小推断。
- 页面更新使用显式 Compose `build web` 与 `up -d --wait web`，未执行清理、`down`、`prune` 或删除旧镜像。

## 首屏候选与结果

修改前，公开首页、栏目和详情页都会请求两套完整 TTF：

| 页面 | Regular | Medium | 两字体合计 | JS | CSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/` | 25,575,976 B | 25,380,148 B | 50,956,124 B | 82,891 B | 13,083 B |
| `/articles` | 25,575,976 B | 25,380,148 B | 50,956,124 B | 86,577 B | 13,884 B |
| 详情页 | 25,575,976 B | 25,380,148 B | 50,956,124 B | 100,989 B | 19,463 B |

唯一有明确收益且不改变字体覆盖范围的方案是将 LXGW WenKai TTF 转换为 WOFF2。仓库 `static/fonts/OFL.txt` 的附加许可明确允许为 Web 交付转换为 WOFF2；原始 TTF 保留，CSS 仍提供 TTF 回退。

更新后实际冷缓存请求：

| 页面 | Regular WOFF2 | Medium WOFF2 | 两字体合计 | JS | CSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/` | 8,016,876 B | 8,951,812 B | 16,968,688 B | 82,923 B | 13,103 B |
| `/articles` | 8,016,876 B | 8,951,812 B | 16,968,688 B | 86,609 B | 13,904 B |
| 详情页 | 8,016,876 B | 8,951,812 B | 16,968,688 B | 101,021 B | 19,483 B |

字体传输量从 50,956,124 B 降至 16,968,688 B，减少约 66.7%。这里的工作台测量页面是 `/workspace/content` 内容列表，不是 `/workspace/content/<id>/edit` 编辑器：该列表页约 41 KB JS、约 1 KB CSS，且没有字体请求。

冷缓存请求中没有出现包含 `mermaid`、`codemirror` 或 `katex` 的 URL。构建 manifest 仍包含 Mermaid、KaTeX 及编辑器相关潜在产物，因此本记录只证明这些依赖没有在采样的公开页面请求链中被触发，不宣称它们已经从所有路由构建中隔离。

## 字形与页面验收

- 桌面端 1440 px、移动端 375 px 的首页和详情页均请求 WOFF2，`document.fonts.check()` 对中文样本文字返回成功。
- 计算样式仍为 `LXGW WenKai, Songti SC, serif`，没有替换公共中文字体。
- 截图保留在：
  - `.local/verification/2026-10-10T23-59-33.011Z-d4be3cf3/font-home-1440.png`
  - `.local/verification/2026-10-10T23-59-33.011Z-d4be3cf3/font-home-375.png`
  - `.local/verification/2026-10-10T23-59-33.011Z-d4be3cf3/font-detail-1440.png`
  - `.local/verification/2026-10-10T23-59-33.011Z-d4be3cf3/font-detail-375.png`

本次只改字体格式和引用，没有做中文子集裁剪、没有删除原字体，也没有改动 Markdown、Mermaid、KaTeX 或编辑器逻辑。LCP 没有作为本次结论指标：当前浏览器采样未产生可用的 Largest Contentful Paint 条目，因此只报告可复现的实际请求字节和字体加载结果。
