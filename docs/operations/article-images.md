# 文章图片

2026-12-13 起，文章、动态、作品等内容及其图片都存放在独立内容仓库（本机通常为 `~/Projects/personal-site-content`，发布方式见 [香港服务器与 Tailscale 部署](hongkong-tailscale.md)）。站点直接读取仓库里的图片文件，不再使用兰空图床、`media:<UUID>` 引用和后台图床设置。

## 存放位置

推荐一篇内容一个目录，图片和正文放在一起：

```text
articles/comfyui-beginner-guide/
├── index.md        # 正文
├── cover.jpg       # 封面（可选）
└── assets/         # 正文图片
    └── workflow.webp
```

- 正文用相对路径引用：`![工作流](assets/workflow.webp)`，也可写成 `./assets/workflow.webp`。
- 单文件内容（如 `notes/foo.md`）只能引用同级 `assets/` 下、且被正文实际引用的图片。
- 也可以直接写 `https://` 外链图片，但外链不随仓库备份，失效后会破图，不推荐。

## 封面

- frontmatter 写 `cover: "cover.jpg"` 时使用指定文件。
- 未写 `cover` 时，自动查找目录根或 `assets/` 下的 `cover.webp`、`cover.avif`、`cover.png`、`cover.jpg`、`cover.jpeg`、`cover.gif`，按此顺序取第一个。
- 都没有则不显示封面。

## 格式与限制

- 支持 JPEG、PNG、WebP、GIF、AVIF，按实际文件内容识别格式。
- 单张图片超过 25 MiB 时不提供访问。
- 路径中任何一段以 `.` 或 `_` 开头的文件不会被访问；不允许符号链接跳出内容目录。
- 建议发布前压缩：优先 WebP，宽度不超过 2000 px，单张控制在几百 KB。图片进入 Git 历史后会一直占用仓库空间，删除文件也不会释放。

## 访问地址与权限

- 公开内容的图片地址为 `/content-assets/<类型目录>/<slug>/<相对路径>`，例如 `/content-assets/articles/comfyui-beginner-guide/assets/workflow.webp`，缓存 1 小时。
- 草稿（`draft: true`）的图片与正文一样返回 `404`。注意 `draft` 缺省为 `false`，未写即公开。
- 私密收藏的图片走 `/clippings-assets/<slug>/...`，仅在私有入口向已登录站长提供，响应不缓存；导入与暂存规则见 [全文收藏与剪藏导入](web-clippings.md)。

## 历史

2026-11-24 至 2026-12-12 期间，图片托管在兰空图床，正文使用 `media:<UUID>` 逻辑引用。迁移到 Markdown 文件存储时，30 张兰空原图已全部拉回内容仓库，线上页面不再引用兰空。`ops/patch-lsky-album.py` 只与旧图床有关，当前站点不再使用。
