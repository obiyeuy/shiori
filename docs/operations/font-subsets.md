# 本地文楷分片

公共中文继续使用本地 LXGW WenKai。`tokens.css` 引入生成的 `fonts.css`，浏览器根据互斥的 `unicode-range` 下载当前页面需要的字体分片。400、700 两个字重各覆盖原字体的 46,490 个字符，原始 TTF、WOFF2 均保留。

生成工具为 `scripts/subset-fonts.py`，需要 Python、FontTools 4.67.0 与 Brotli 1.2.0；生成结果直接随站点发布，运行和 Docker 构建不依赖 Python。

```sh
python3 scripts/subset-fonts.py
python3 scripts/subset-fonts.py --verify
```

脚本先分配西文、标点和界面常用汉字，再分配其余字符。生成的 manifest 记录每片字符与字节数；验证会检查分片实际 cmap、覆盖完整性与互斥性。重建不清理旧文件。改变分片策略或源字体时应使用新的资源目录，避免已缓存资源被同名覆盖。

分片总大小会因字形表重复而增加；收益是首屏按需下载，而非压缩整个字体库。页面更新后须在 Docker 网站检查桌面和移动中文，以及实际字体请求和总传输量。
