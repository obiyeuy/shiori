import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';
import { MediaService } from '../../src/lib/server/media/service.js';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  return { ...real, statfs: async (path: string) => ({ ...(await real.statfs(path)), blocks: 100, bavail: 50 }) };
});

let db: Pool, server: ChildProcess, browser: BrowserContext, page: Page, cover: string;
const base = 'http://127.0.0.1:5210';
const root = resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification', 'public-metadata-browser');
const siteName = '好奇手记',
  intro = '记录正在理解的事。';
const clientErrors: string[] = [];
let log = '';

beforeAll(async () => {
  db = await testDatabase();
  await db.query("INSERT INTO site_settings(key,value) VALUES('identity',$1)", [JSON.stringify({ siteName, intro })]);
  const mediaRoot = resolve(root, 'media');
  await mkdir(mediaRoot, { recursive: true, mode: 0o700 });
  const media = new MediaService(db, mediaRoot);
  const uploaded = await media.stageUpload({
    name: '真实封面.png',
    bytes: await sharp({ create: { width: 4, height: 4, channels: 3, background: '#336677' } })
      .png()
      .toBuffer()
  });
  await media.process(uploaded.key);
  cover = uploaded.key;
  const repo = new ContentRepository(db),
    publish = new PublicationService(db, mediaRoot);
  for (const fixture of [
    {
      title: '带封面的记录',
      slug: 'with-cover',
      body: `公开正文\n\n![正文图片](media:${cover})`,
      summary: '明确的内容摘要。',
      cover
    },
    { title: '没有封面的记录', slug: 'without-cover', body: '公开正文', summary: '无封面摘要。' }
  ]) {
    const id = await repo.createContent('article');
    await repo.saveDraft(id, fixture, 0);
    await publish.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  }
  // Existing publications may predate the image presentation attributes.
  await db.query('UPDATE public_content SET rendered_html=$1 WHERE slug=$2', [
    `<p>公开正文</p><p><img src="/media/public/${cover}" alt="正文图片"></p>`,
    'with-cover'
  ]);
  await mkdir(resolve(root, 'server'), { recursive: true });
  server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5210', '--strictPort'],
    {
      env: {
        ...process.env,
        SITE_VERIFY_ROOT: resolve(root, 'server'),
        PGOPTIONS: db.options.options,
        NODE_ENV: 'development',
        PUBLIC_SITE_URL: base,
        MEDIA_ROOT: mediaRoot,
        SESSION_SECRET: 'metadata-browser-test-only-session-secret-123456'
      },
      stdio: 'pipe'
    }
  );
  server.stdout?.on('data', (value) => {
    log += value;
  });
  server.stderr?.on('data', (value) => {
    log += value;
  });
  let started = false;
  for (let attempt = 0; attempt < 200; attempt++) {
    if (server.exitCode !== null) throw new Error(log);
    try {
      if ((await fetch(base)).ok) {
        started = true;
        break;
      }
    } catch {
      /* startup */
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  if (!started) throw new Error('Metadata browser server did not start: ' + log);
  browser = await chromium.launchPersistentContext(resolve(root, `profile-${randomUUID()}`), {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    viewport: { width: 1440, height: 900 }
  });
  page = await browser.newPage();
  page.on('pageerror', (error) => clientErrors.push(error.message));
}, 60000);

afterAll(async () => {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((resolveExit) => server.once('exit', () => resolveExit()));
  }
  await db?.end();
});

async function metadata() {
  return page.evaluate(() => ({
    title: document.title,
    description: document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content,
    canonical: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href,
    openGraph: Object.fromEntries(
      Array.from(document.querySelectorAll<HTMLMetaElement>('meta[property^="og:"]'), (meta) => [
        meta.getAttribute('property'),
        meta.content
      ])
    )
  }));
}

it('uses the custom site identity in every public page title and sharing card', async () => {
  for (const [path, title] of [
    ['/', '记录好奇，慢慢生长'],
    ['/articles', '文章'],
    ['/notes', '笔记'],
    ['/moments', '动态'],
    ['/projects', '作品'],
    ['/tools', '工具'],
    ['/resources', '资源'],
    ['/updates', '全部更新'],
    ['/about', '关于'],
    ['/privacy', '隐私'],
    ['/tags', '标签'],
    ['/series', '系列'],
    ['/search', '搜索']
  ]) {
    await page.goto(base + path);
    const head = await metadata();
    expect(head.title, path).toBe(`${title} · ${siteName}`);
    expect(head.canonical, path).toBe(base + path);
    expect(head.description?.length, path).toBeGreaterThan(0);
    expect(head.openGraph, path).toMatchObject({
      'og:title': head.title,
      'og:description': head.description,
      'og:site_name': siteName,
      'og:url': base + path,
      'og:type': 'website'
    });
  }
  expect(clientErrors).toEqual([]);
}, 40000);

it('keeps paginated canonical addresses and search noindex metadata', async () => {
  await page.goto(base + '/articles?page=2');
  expect((await metadata()).canonical).toBe(base + '/articles?page=2');
  await page.goto(base + '/search?q=正文&type=article&page=2');
  expect((await metadata()).canonical).toBe(base + '/search?q=%E6%AD%A3%E6%96%87&type=article&page=2');
  expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex,follow');
});

it('shares the detail summary and actual public cover, then removes image metadata on navigation', async () => {
  await page.goto(base + '/articles/with-cover');
  expect(await metadata()).toMatchObject({
    title: `带封面的记录 · ${siteName}`,
    description: '明确的内容摘要。',
    canonical: base + '/articles/with-cover',
    openGraph: { 'og:type': 'article', 'og:image': `${base}/media/public/${cover}` }
  });
  expect((await fetch(`${base}/media/public/${cover}`)).status).toBe(200);
  await page.getByRole('link', { name: '没有封面的记录', exact: true }).first().click();
  await page.waitForURL('**/articles/without-cover');
  await expect.poll(async () => (await metadata()).title).toBe(`没有封面的记录 · ${siteName}`);
  expect((await metadata()).openGraph).not.toHaveProperty('og:image');
  expect(clientErrors).toEqual([]);
});

it('decorates legacy body images and reserves the actual cover dimensions', async () => {
  await page.goto(base + '/articles/with-cover');
  const bodyImage = page.locator('#reading-body img[alt="正文图片"]'),
    coverImage = page.locator('img.cover');
  for (const [image, loading] of [
    [bodyImage, 'lazy'],
    [coverImage, 'eager']
  ] as const) {
    expect(await image.getAttribute('loading')).toBe(loading);
    expect(await image.getAttribute('decoding')).toBe('async');
    expect(await image.getAttribute('width')).toBe('4');
    expect(await image.getAttribute('height')).toBe('4');
  }
  expect(clientErrors).toEqual([]);
});
