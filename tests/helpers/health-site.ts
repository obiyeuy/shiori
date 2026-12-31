import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { fileContentFixture } from './file-content';
import { newSession } from '../../src/lib/server/auth/session';

/** Start a built application with disposable content; no production services are consulted. */
export async function startHealthSite() {
  const fixture = await fileContentFixture();
  await fixture.document(
    'articles/health/index.md',
    { title: '媒体体检样本', summary: '用于验收的摘要', tags: ['测试'], cover: 'assets/missing-cover.png' },
    '## 正文\n\n![大图](assets/large.png) ![缺图](assets/missing.png) [缺页](/notes/absent) [缺锚点](/notes/target#absent) [正常](/notes/target#heading-1)\n\n<script>window.untrustedMarkup=true</script>'
  );
  await fixture.document(
    'notes/target/index.md',
    { title: '目标', draft: false, tags: ['验收标签'] },
    '## 正确标题\n\n正文'
  );
  await fixture.document('notes/draft.md', { title: '草稿', draft: true, date: '2099-01-01' });
  await fixture.put(
    'articles/health/assets/large.png',
    await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#abc' } })
      .png()
      .toBuffer()
  );
  await fixture.put(
    'articles/health/assets/' + 'unreferenced-resource-'.repeat(5) + '.png',
    await sharp({ create: { width: 16, height: 16, channels: 3, background: '#fff' } })
      .png()
      .toBuffer()
  );
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('测试端口分配失败');
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  const origin = `http://127.0.0.1:${address.port}`,
    secret = randomUUID();
  const { ORIGIN: _origin, PROTOCOL_HEADER: _protocolHeader, ...environment } = process.env;
  const child = spawn(
    process.execPath,
    ['--max-old-space-size=256', resolve(process.env.CLIPPING_BUILD_ROOT ?? 'build', 'index.js')],
    {
      stdio: 'pipe',
      env: {
        ...environment,
        HOST_HEADER: 'host',
        PROTOCOL_HEADER: 'x-forwarded-proto',
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(address.port),
        PUBLIC_SITE_URL: 'http://127.0.0.1:1',
        PRIVATE_SITE_ORIGINS: origin,
        OWNER_PASSWORD_DIGEST: '$argon2id$fixture',
        SESSION_SECRET: secret,
        CONTENT_ROOT: fixture.root,
        BACKUP_STATUS_ROOT: fixture.root + '/status',
        NAVIDROME_URL: '',
        NAVIDROME_USER: '',
        NAVIDROME_PASSWORD: '',
        GITHUB_CLIENT_ID: '',
        GITHUB_CLIENT_SECRET: '',
        GITHUB_OWNER_ID: ''
      }
    }
  );
  let output = '',
    readiness = '';
  child.stdout?.on('data', (chunk) => {
    output = (output + chunk).slice(-4000);
  });
  child.stderr?.on('data', (chunk) => {
    output = (output + chunk).slice(-4000);
  });
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit');
      child.kill('SIGTERM');
      await stopped;
    }
  }
  try {
    for (let index = 0; index < 100; index++) {
      if (child.exitCode !== null) throw new Error('隔离应用启动失败：' + output);
      try {
        const response = await fetch(origin + '/login', {
          redirect: 'manual',
          headers: { 'x-forwarded-proto': 'http' }
        });
        if (response.ok) return { origin, root: fixture.root, pid: child.pid!, token: newSession(secret).token, stop };
        readiness = `HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`;
      } catch {
        /* poll only during local process startup */
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('隔离应用启动超时：' + readiness + '\n' + output);
  } catch (error) {
    await stop();
    throw error;
  }
}
