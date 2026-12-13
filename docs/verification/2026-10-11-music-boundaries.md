# 音乐列表数据边界与失败恢复验证

日期：2026-10-11
分支：`fix/login-comments-integration`

## 根因与修复

- `src/lib/server/music/navidrome.ts` 先把上游 JSON 直接断言成 Subsonic 响应，再对 `song` 调用 `map`；缺少 envelope、非数组列表、空记录、缺失 ID 和重复 ID 都可能把异常或无效 keyed 数据传入播放器。
- `MusicPlayer.svelte` 把 `/api/music/playlist` 的 `items` 直接断言为 `Track[]`；因此外部流地址、重复 ID 和非法字段没有在浏览器边界被拦截。
- 保存曲目存在时，旧的“重试”只调用 `playCurrent()`，歌单请求失败后不会恢复完整列表。只按是否有 current 决定重放，还会在从未播放时隐式发起流请求；流重试与歌单重试需要区分。
- 播放保存曲目会清除同一 error 中的歌单错误，让恢复入口消失。现在分别保存列表和流错误，列表错误保留到成功重新加载。
- 未绑定音频源或 metadata 尚未到达时，audio.currentTime 为 0；调音量、pagehide 或首次流失败会把恢复进度覆盖为 0。现在持久化待恢复位置，并在有效 metadata 到达后读取音频进度。
- 保存进度 12 秒后首次播放前拖到 0 秒，旧 pendingSeek 仍是 12，导致首次播放回到旧位置；现在播放前 seek 会更新待恢复位置，包括 0。

新增服务端 Subsonic 列表解析器和客户端歌单解析器：校验 envelope/list，过滤坏记录（包含无法 URL 编码的 ID），保持原顺序，稳定去重，保留合法字段和 URL 编码，只接受本地流/封面 URL，并将 duration 限制为有限非负数。认证失败、服务不可用、结构错误和合法空列表分别处理；公开 API 只返回固定安全错误文本。歌单重试只重新加载列表；流重试直接重播并保留进度，不依赖歌单服务。

## 验证命令与结果

- `node scripts/verify-retained.mjs --tests <全部单元测试文件> --build`：类型检查通过，0 error、0 warning。保留式生产构建通过，最终输出位于 `.local/verification/2026-10-11T03-08-29.209Z-618fc0b0`；控制台出现既有 SvelteKit 临时配置 extends 提示，未发生编译错误。
- `pnpm lint`：通过。
- 全量单元测试：39 个文件、128 个测试通过；包含 mocked fetch 调用实际 `listSongs()`、playlist/stream HTTP 路由，以及 normal、partial、duplicate、empty、malformed、authentication、local URL、duration、stream timeout/cancellation 和媒体 HTTP 回归。
- `TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test pnpm test:integration -- tests/integration/music-browser.test.ts`：10 个测试通过。浏览器使用静音 WAV，覆盖无播放请求、保存进度/音量、刷新、导航续播、切歌、ended、快速切换、流失败重试、歌单失败重试，以及列表失败时播放 saved 后仍保留恢复入口。记录位于 `.local/verification/2026-10-11T03-07-04.340Z-fe3f4a6d/music-browser/transfers.json`。
- 媒体授权集成回归：`TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test pnpm test:integration -- tests/integration/music-browser.test.ts tests/integration/media-authorization.test.ts`：当时的 6 个音乐用例和 4 个媒体授权用例共 10 个测试通过，记录位于 `.local/verification/2026-10-11T02-43-41.436Z-c15abc1d`。后来增加的音乐用例已包含在上述最终 10 个音乐测试中。
- 旧重试逻辑在 `-t 'retries a failed playlist load'` 下复现 20 秒超时；恢复新逻辑后同一用例通过。
- 额外失败证据：未播放调音量的 storage progress 为 0（期望 12）；歌单失败后重试产生 1 次流请求（期望 0）；流重试依赖歌单时 readyState 始终为 0；播放 saved 后重试按钮消失；首次流失败 storage progress 为 0；播放前 seek 到起点却从 12 秒开始。修复后上述用例全部通过。
- 较早的部署 smoke：`GET /articles` 为 200，`GET /api/music/playlist` 为 200，Compose config 校验通过。Codex 浏览器桌面端打开 `http://localhost:5181/articles`，显示 201 首歌单；未播放时 audio 没有 `src`，打开播放器只显示列表和控制面板。该 smoke 请求沿用了站点现有音乐配置读取歌单，但没有请求任何音频流，也没有主动播放。

## 最终 Docker 部署与浏览器验收

源码检查完成后，依次执行以下命令并通过：

```sh
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web build web
/Users/yyb/.docker/bin/docker compose --project-name personal-site --env-file .local/site.env -f compose.yaml --profile web up -d --wait web
```

构建日志：`.local/verification/2026-10-11-music-boundaries/docker-build-final.log`。最终部署镜像为 `sha256:af7be5aec70fac51c700a4fb9cc68d8d4446444b7bdc7063b1c929e2102db6d4`；`personal-site-web` healthcheck 为 healthy，`GET http://localhost:5181/articles` 为 200。未执行 down、prune、孤立容器移除或镜像/数据库/媒体清理。

最终浏览器测试直接访问 5181 的 Docker 网站，拦截歌单请求并使用本地静音 WAV：

```sh
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test MUSIC_BROWSER_BASE_URL=http://localhost:5181 pnpm test:integration -- tests/integration/music-browser.test.ts
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:53589/governance_test MUSIC_BROWSER_BASE_URL=http://localhost:5181 MUSIC_BROWSER_WIDTH=375 pnpm test:integration -- tests/integration/music-browser.test.ts -t 'retains saved progress|pre-play seek to the beginning'
```

- 桌面端 1440px：10 个测试通过，记录位于 `.local/verification/2026-10-11T03-10-27.937Z-b5d1a835/music-browser`。无保存状态、有保存状态及保存曲目歌单重试的音频请求均为 0。
- 移动端 375px：筛选的 3 个测试通过，其余 7 个未执行；覆盖首次播放前调音量及刷新、首次流失败前的进度保留、首次播放前 seek 到起点。记录位于 `.local/verification/2026-10-11T03-10-56.724Z-c28d1305/music-browser`。
- 已打开并检查桌面与移动端截图：原有布局和字体保持不变，桌面侧栏播放器与移动端底部播放器显示正常。

截图：[桌面端](../../.local/verification/2026-10-11T03-10-27.937Z-b5d1a835/music-browser/deployment-1440.png)、[移动端](../../.local/verification/2026-10-11T03-10-56.724Z-c28d1305/music-browser/deployment-375.png)。

## 未验证范围

自动化集成测试使用本地 mock HTTP 和静音 WAV；除上述部署 smoke 读取已配置歌单外，未验证真实 Navidrome 的具体 Range 分段大小、认证实现差异或实际曲库字段分布，也没有主动播放真实音乐。生产数据库、文章、草稿和音乐库均未修改。
