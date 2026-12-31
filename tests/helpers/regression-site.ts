import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { createServer as portProbe, type AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import sharp from 'sharp';
import { fileContentFixture } from './file-content';

export const readingCode = 'const message = "你好，阅读";\nconsole.log(message);';
export const unsafeTitle = '<img src=x onerror=window.searchInjected=true> & "特别"';

async function freeOrigin() {
  const probe = portProbe();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((done) => probe.close(() => done()));
  return `http://127.0.0.1:${port}`;
}

function silentWave() {
  const body = Buffer.alloc(44 + 60 * 8000 * 2);
  body.write('RIFF');
  body.writeUInt32LE(body.length - 8, 4);
  body.write('WAVEfmt ', 8);
  body.writeUInt32LE(16, 16);
  body.writeUInt16LE(1, 20);
  body.writeUInt16LE(1, 22);
  body.writeUInt32LE(8000, 24);
  body.writeUInt32LE(16000, 28);
  body.writeUInt16LE(2, 32);
  body.writeUInt16LE(16, 34);
  body.write('data', 36);
  body.writeUInt32LE(body.length - 44, 40);
  return body;
}

/** Real HTTP applications with disposable content and a loopback-only Subsonic upstream. */
export async function startRegressionSite() {
  const fixture = await fileContentFixture();
  const image = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#89a9bc' } })
    .png()
    .toBuffer();
  const sections = Array.from(
    { length: 6 },
    (_, index) =>
      `## 阅读章节 ${index + 1}\n\n${'离线阅读样本，验证键盘导航、响应图片与本地字体。'.repeat(28)}\n\n![正文图片 ${index + 1}](assets/figure-${index}.png)`
  );
  await fixture.document(
    'articles/journey/index.md',
    {
      title: '本地阅读记录',
      summary: '阅读、搜索和图片测试样本',
      draft: false,
      tags: ['测试'],
      cover: 'assets/cover.png'
    },
    sections.join('\n\n') + '\n\n```js\n' + readingCode + '\n```\n\n[参考笔记](/notes/reference#heading-1)'
  );
  await fixture.put('articles/journey/assets/cover.png', image);
  for (let index = 0; index < sections.length; index++)
    await fixture.put(`articles/journey/assets/figure-${index}.png`, image);
  await fixture.document('articles/second/index.md', {
    title: '第二篇公开文章',
    draft: false,
    cover: 'assets/cover.png'
  });
  await fixture.put('articles/second/assets/cover.png', image);
  await fixture.document(
    'notes/reference/index.md',
    { title: '参考笔记', draft: false, tags: ['测试'] },
    '## 笔记标题\n\n阅读参考正文'
  );
  await fixture.document('notes/special.md', { title: unsafeTitle, draft: false }, '特别字符阅读样本 & < > " [ ] / 😀');
  await fixture.document('projects/offline.md', {
    title: '本地作品',
    draft: false,
    projectStatus: 'in-progress',
    description: '本地测试作品'
  });
  await fixture.document('moments/offline.md', { title: '本地动态', draft: false });
  await fixture.document('articles/draft.md', { title: '不公开草稿', draft: true });
  await fixture.document('articles/scheduled.md', { title: '不公开排期', draft: false, date: '2099-01-01' });
  await fixture.document(
    'clippings/private/index.md',
    { title: '私有收藏样本', sourceUrl: 'https://example.invalid/source', tags: ['私人'], collection: '离线' },
    '## 收藏正文\n\n![私有图片](assets/private.png)'
  );
  await fixture.put('clippings/private/assets/private.png', image);
  // Health findings stay in an unpublished document so public reading has no broken links or images.
  await fixture.document(
    'notes/health/index.md',
    { title: '草稿媒体体检', draft: true, cover: 'assets/missing.png' },
    '## 体检\n\n![大图](assets/large.png) [缺页](/notes/missing)'
  );
  await fixture.put(
    'notes/health/assets/large.png',
    await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#abc' } })
      .png()
      .toBuffer()
  );
  await fixture.put('notes/health/assets/orphan.png', image);

  const wave = silentWave();
  const cover = await sharp(image).resize(160, 160).webp().toBuffer();
  const songs = ['a', 'b', 'c'].map((id) => ({
    id: `sample-${id}`,
    title: `静音样本 ${id.toUpperCase()}`,
    artist: '本地样本',
    duration: 60,
    coverArt: `sample-${id}`
  }));
  const upstreamRequests: string[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const upstream: Server = createServer((request, response) => {
    const url = new URL(request.url!, 'http://127.0.0.1');
    const method = url.pathname.split('/').pop()!;
    upstreamRequests.push(method);
    if (method === 'stream') {
      const match = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      const start = Number(match?.[1] ?? 0),
        end = Math.min(Number(match?.[2] || wave.length - 1), wave.length - 1);
      response.writeHead(match ? 206 : 200, {
        'content-type': 'audio/wav',
        'accept-ranges': 'bytes',
        'content-length': end - start + 1,
        ...(match ? { 'content-range': `bytes ${start}-${end}/${wave.length}` } : {})
      });
      response.end(wave.subarray(start, end + 1));
      return;
    }
    if (method === 'getCoverArt') {
      response.writeHead(200, { 'content-type': 'image/webp', 'content-length': cover.length });
      response.end(cover);
      return;
    }
    const payload =
      method === 'getPlaylists'
        ? { playlists: { playlist: [{ id: 'reading', name: '阅读歌单', public: true, songCount: 2 }] } }
        : method === 'getPlaylist'
          ? { playlist: { id: 'reading', public: true, entry: songs.slice(1) } }
          : method === 'getRandomSongs'
            ? { randomSongs: { song: songs.slice(0, 2) } }
            : undefined;
    if (!payload) {
      response.writeHead(404).end();
      return;
    }
    // Both metadata responses remain in flight long enough to detect serialized initialization.
    const timer = setTimeout(() => {
      timers.delete(timer);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ 'subsonic-response': { status: 'ok', version: '1.16.1', ...payload } }));
    }, 250);
    timers.add(timer);
  });
  const children: ChildProcess[] = [];
  const publicOrigin = await freeOrigin(),
    privateOrigin = await freeOrigin();
  const credential = randomUUID();
  let output = '';
  async function stop() {
    await Promise.all(
      children.map(async (child) => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const stopped = once(child, 'exit');
        child.kill('SIGTERM');
        await stopped;
      })
    );
    for (const timer of timers) clearTimeout(timer);
    upstream.closeAllConnections();
    if (upstream.listening) await new Promise<void>((done) => upstream.close(() => done()));
  }
  try {
    await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', done));
    const digest = await hash(credential);
    const { ORIGIN: _origin, ...environment } = process.env;
    for (const origin of [publicOrigin, privateOrigin]) {
      const child = spawn(
        process.execPath,
        ['--max-old-space-size=256', resolve(process.env.CLIPPING_BUILD_ROOT ?? 'build', 'index.js')],
        {
          stdio: 'pipe',
          env: {
            ...environment,
            NODE_ENV: 'production',
            HOST: '127.0.0.1',
            PORT: new URL(origin).port,
            HOST_HEADER: 'host',
            PROTOCOL_HEADER: 'x-forwarded-proto',
            PUBLIC_SITE_URL: publicOrigin,
            PRIVATE_SITE_ORIGINS: privateOrigin,
            EXTRA_SITE_ORIGINS: '',
            FRAME_ANCESTORS: '',
            CONTENT_ROOT: fixture.root,
            BACKUP_STATUS_ROOT: resolve(fixture.root, 'status'),
            OWNER_PASSWORD_DIGEST: digest,
            SESSION_SECRET: randomUUID(),
            SESSION_COOKIE_NAME: 'personal_site_session',
            NAVIDROME_URL: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`,
            NAVIDROME_USER: 'offline',
            NAVIDROME_PASSWORD: randomUUID(),
            GITHUB_CLIENT_ID: '',
            GITHUB_CLIENT_SECRET: '',
            GITHUB_OWNER_ID: ''
          }
        }
      );
      children.push(child);
      child.stdout?.on('data', (chunk) => {
        output = (output + chunk).slice(-4000);
      });
      child.stderr?.on('data', (chunk) => {
        output = (output + chunk).slice(-4000);
      });
      let ready = false;
      for (let index = 0; index < 100; index++) {
        if (child.exitCode !== null) throw new Error('隔离应用退出：' + output);
        try {
          if ((await fetch(origin + '/', { headers: { 'x-forwarded-proto': 'http' } })).ok) {
            ready = true;
            break;
          }
        } catch {
          /* Local startup only. */
        }
        await new Promise((done) => setTimeout(done, 50));
      }
      if (!ready) throw new Error('隔离应用启动超时：' + output);
    }
    return { publicOrigin, privateOrigin, credential, root: fixture.root, upstreamRequests, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
