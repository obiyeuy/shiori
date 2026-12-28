# Navidrome 音乐代理配置

音乐服务是可选功能。服务端必须同时配置 `NAVIDROME_URL`、`NAVIDROME_USER` 和 `NAVIDROME_PASSWORD`；缺少或不符合传输规则时，歌单和音频接口返回“音乐服务尚未配置”，不会向上游发送凭证。地址不再回退到任何公网 IP。

推荐配置：

```dotenv
NAVIDROME_URL=https://music.example.com
NAVIDROME_USER=专用只读账号
NAVIDROME_PASSWORD=账号密码
NAVIDROME_ALLOW_INSECURE_HTTP=false
```

URL 可以包含 Navidrome 的部署路径，不要携带用户名、密码、查询参数或片段。上游必须直接提供 Subsonic 接口；代理拒绝所有重定向，包括同源重定向和 HTTPS 降级，避免查询参数中的认证信息转发到其他位置。请填写重定向后的规范地址。

HTTP 仅默认允许 `localhost`、`127.0.0.1` 和 `[::1]`。使用 Docker 时，回环地址指的是 Web 容器自身；外部服务通常应提供 HTTPS 地址。

如果明确接受现有公网 HTTP 的传输风险，可以保留公网 IP 地址并单独启用：

```dotenv
NAVIDROME_URL=http://203.0.113.10:4533
NAVIDROME_ALLOW_INSECURE_HTTP=true
```

只有小写字符串 `true` 启用此例外，缺省值、`false`、`1` 和 `TRUE` 均不启用。公网 HTTP 会明文传输 Subsonic 的用户名、盐和认证 token；这些信息可以被监听和重放。该选项不改变媒体校验或重定向规则。凭证仅保留在服务器的本机配置，不写入仓库或浏览器。

代理只接受明确列出的常见音频 MIME 和 JPEG、PNG、GIF、WebP、AVIF 栅格封面。HTML、SVG、未知类型、缺少 Content-Type 和通用二进制类型均拒绝。上游应返回与实际文件匹配的媒体类型；音频类型不合规时显示“曲目暂不可播放”，封面类型不合规时返回空 404。成功的媒体响应均设置 `nosniff` 和含 `sandbox` 的 CSP，避免作为同源主动内容运行；仍保留音频 Range、分段响应和流式取消。

本机 Compose 从 `.local/site.env` 注入上述变量，生产 Compose 同样透传这些配置，公网 HTTP 例外默认关闭。修改后按 [本机环境定位](local-environment.md) 的顺序先验证源码，再构建和更新 `web` 服务，最后核对 healthcheck、HTTP 与浏览器播放效果。不要输出解析后的完整 Compose 配置或带认证参数的上游 URL。

## 多歌单切换

播放器通过本站 `/api/music/playlists` 获取歌单摘要，通过 `/api/music/playlist?id=<歌单编号>` 读取所选歌单。上游使用 [getPlaylists](https://opensubsonic.github.io/docs/endpoints/getplaylists/) 与 [getPlaylist](https://opensubsonic.github.io/docs/endpoints/getplaylist/)，不向浏览器传递上游地址、认证参数、歌单所有者或文件路径。

仅展示 Navidrome 中明确标记 `public: true` 的歌单，私有歌单不能通过手填编号访问。`music-center` 同步的智能歌单也需在 Navidrome 设置为公开，并允许站点专用账号读取。无需在个人站维护第二份歌曲清单；同步后随缓存更新自动可见。单独获取歌单内容时再次检查公开标记。

歌单列表与每份待播队列在进程内缓存 5 分钟，同一请求合并，最多保留 32 份队列；浏览器成功接口响应最多缓存 1 分钟，上游错误不缓存。接口错误仅返回固定中文提示。歌单服务失败时仍可尝试原有“随心听”，切换失败保留原队列和当前播放。切换成功只更换待播队列，正在播放的曲目继续播放，下一首进入新队列；空歌单不打断当前音频。

浏览器分别保存上次歌单、音量和原有曲目进度。存储不可用时保持本次会话可用；刷新后不会自动播放。已经删除或转为私有的偏好歌单会回退到“随心听”。
