import { resolve } from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, afterEach, it, expect } from 'vitest';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { initializeOwner } from '../../src/lib/server/auth/service.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
let db: Pool;
let server: ChildProcess;
let browser: BrowserContext;
let page: Page;
let id: string;
let serverLog = '';
let oldestKey: string;
let newestKey: string;
let mediaId: string;
const base = 'http://127.0.0.1:5201';
const evidence = resolve(process.env.SITE_VERIFY_ROOT ?? '.local', 'editor-browser');
async function openEditor(target: Page, contentId: string) {
  await target.goto(`${base}/workspace/content/${contentId}/edit`, { waitUntil: 'networkidle' });
  await target.getByRole('textbox', { name: 'Markdown 正文', exact: true }).waitFor();
}
beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  db = await testDatabase();
  await initializeOwner(db, { password: 'p1-browser-owner-password' });
  const repo = new ContentRepository(db);
  id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '浏览器测试', body: '# 正文\n\n开始', slug: 'browser-example' }, 0);
  const media = (
    await db.query(
      `INSERT INTO media(key,name,mime,bytes,state,created_at) SELECT gen_random_uuid(),CASE WHEN i=65 THEN '最早的完整封面.png' ELSE '图库-'||lpad(i::text,2,'0')||'.png' END,'image/png',100,'ready',now()-i*interval '1 minute' FROM generate_series(1,65) i RETURNING key,name,created_at`
    )
  ).rows;
  for (const item of media)
    await db.query(
      "INSERT INTO media_variants(media_key,variant,file_key,mime,bytes) VALUES($1,'display',$2,'image/webp',100)",
      [item.key, item.key + '-display']
    );
  oldestKey = media.find((item) => item.name === '最早的完整封面.png')!.key;
  newestKey = media.find((item) => item.name === '图库-01.png')!.key;
  await db.query("UPDATE media SET name='图库-03%.png' WHERE name='图库-03.png'");
  await db.query("UPDATE media SET name='AAAA.png' WHERE name='图库-04.png'");
  await db.query('UPDATE media_variants SET public_at=now() WHERE media_key=$1', [newestKey]);
  mediaId = await repo.createContent('article');
  await repo.saveDraft(mediaId, { title: '媒体选择', cover: oldestKey, body: `![图库图片](media:${newestKey})` }, 0);
  const verificationRoot = process.env.SITE_VERIFY_ROOT
    ? resolve(process.env.SITE_VERIFY_ROOT, 'editor-browser')
    : undefined;
  if (verificationRoot) await mkdir(verificationRoot, { recursive: true });
  server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5201', '--strictPort'],
    {
      env: {
        ...process.env,
        ...(verificationRoot ? { SITE_VERIFY_ROOT: verificationRoot } : {}),
        PGOPTIONS: db.options.options,
        NODE_ENV: 'development',
        PUBLIC_SITE_URL: base,
        SESSION_SECRET: 'browser-test-secret-not-production-12345'
      },
      stdio: 'pipe'
    }
  );
  server.stdout?.on('data', (x) => {
    serverLog += x;
  });
  server.stderr?.on('data', (x) => {
    serverLog += x;
  });
  for (let i = 0; i < 200; i++) {
    if (server.exitCode !== null) throw new Error(serverLog);
    try {
      if ((await fetch(base + '/login')).ok) break;
    } catch {
      /* startup */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  await mkdir('.local/browser-profiles', { recursive: true });
  browser = await chromium.launchPersistentContext(`.local/browser-profiles/p1-${randomUUID()}`, {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    viewport: { width: 1440, height: 1000 }
  });
  const previewFixture = await readFile('static/images/demo-covers/writing-workspace.webp');
  await browser.route('**/media/private/**', (route) =>
    route.fulfill({ contentType: 'image/webp', body: previewFixture })
  );
  page = await browser.newPage();
  page.on('pageerror', (e) => {
    serverLog += ' CLIENT ' + e.message;
  });
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/login')) serverLog += ' Login Origin: ' + r.headers().origin;
  });
  await page.goto(base + '/login', { waitUntil: 'networkidle' });
  await page.getByLabel('站长密码', { exact: true }).fill('p1-browser-owner-password');
  await page.getByRole('button', { name: '进入工作台' }).click();
  await page.waitForURL(base + '/workspace', { timeout: 10000, waitUntil: 'networkidle' }).catch(async () => {
    throw new Error(
      'Login result ' + page.url() + ' ' + (await page.locator('body').innerText()) + ' Server: ' + serverLog
    );
  });
}, 60000);
afterEach(async (context) => {
  if (context.task.result?.state !== 'fail') return;
  const state = await page
    .evaluate(() => ({
      url: location.href,
      body: document.body.innerText,
      dialogs: Array.from(document.querySelectorAll('dialog[open]'), (dialog) => ({
        label: dialog.getAttribute('aria-label'),
        text: dialog.textContent
      }))
    }))
    .catch((error) => ({ error: String(error) }));
  await writeFile(
    resolve(evidence, `failure-${randomUUID()}.json`),
    JSON.stringify({ test: context.task.name, serverLog, state }, null, 2)
  );
});
afterAll(async () => {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((r) => server.once('exit', () => r()));
  }
  await db?.end();
});
it('edits with real Vditor, saves confirmed revisions and keeps content in mobile focus mode', async () => {
  await openEditor(page, id);
  const source = page.getByRole('textbox', { name: 'Markdown 正文' });
  await source.waitFor({ timeout: 10000 }).catch(async () => {
    throw new Error('Editor result ' + (await page.locator('body').innerText()) + ' Log ' + serverLog);
  });
  await source.fill('# 浏览器正文\n\n自动保存验证');
  await page.waitForFunction(() => document.querySelector('[role="status"]')?.textContent?.includes('已保存'));
  await expect
    .poll(async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.body, {
      timeout: 10000
    })
    .toContain('自动保存验证');
  expect(await source.getAttribute('class')).toContain('vditor-reset');
  await page.screenshot({ path: `${evidence}/editor-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole('button', { name: '专注编辑', exact: true }).click();
  expect(await source.isVisible()).toBe(true);
  await page.getByRole('button', { name: '退出专注', exact: true }).click();
  expect(await source.innerText()).toContain('自动保存验证');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: '选择发布封面', exact: true }).click();
  await page.keyboard.press('Escape');
  expect(await page.locator('dialog[open]').count()).toBe(0);
  await page.screenshot({ path: `${evidence}/editor-mobile.png`, fullPage: true });
}, 60000);
it('handles a committed publication with a lost HTTP response by querying its result', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: '发布 / 排期' }).click();
  await page.waitForURL(`**/publish`, { waitUntil: 'networkidle' });
  await page.route(
    '**/publish/api',
    async (route) => {
      await route.fetch();
      await route.abort('failed');
    },
    { times: 1 }
  );
  await page.getByRole('button', { name: '确认发布', exact: true }).click();
  await page.getByText('已确认操作成功', { exact: true }).waitFor();
  expect((await db.query('SELECT * FROM publication_events WHERE content_id=$1', [id])).rowCount).toBe(1);
  await page.screenshot({ path: `${evidence}/publish-result.png`, fullPage: true });
}, 30000);
it('keeps two-tab conflicts and server restore from leaving stale metadata in a new draft', async () => {
  await openEditor(page, id);
  const other = await browser.newPage();
  await openEditor(other, id);
  await page.getByRole('textbox', { name: '页面标题', exact: true }).fill('first tab title');
  await expect
    .poll(async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.title, {
      timeout: 10000
    })
    .toBe('first tab title');
  await other.getByRole('textbox', { name: '页面标题', exact: true }).fill('second tab local');
  await other.getByRole('heading', { name: '两份稿件发生冲突' }).waitFor();
  expect(await other.getByRole('textbox', { name: '页面标题', exact: true }).inputValue()).toBe('second tab local');
  await other.getByRole('button', { name: '继续比较与编辑' }).click();
  await other.getByRole('textbox', { name: '页面标题', exact: true }).fill('second tab still local');
  expect(await other.locator('dialog[open]').count()).toBe(0);
  expect((await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.title).toBe(
    'first tab title'
  );
  await other.getByRole('textbox', { name: 'Markdown 正文' }).fill('继续本地写作');
  expect(await other.locator('dialog[open]').count()).toBe(0);
  await other.close();
});
it('shows malformed publication input as a definite rejection without querying an operation result', async () => {
  const repo = new ContentRepository(db);
  const rejectedId = await repo.createContent('article');
  await repo.saveDraft(rejectedId, { title: '格式拒绝验收', slug: 'browser-invalid-publication', body: '不能公开' }, 0);
  await page.goto(`${base}/workspace/content/${rejectedId}/publish`, { waitUntil: 'networkidle' });
  const requests: string[] = [];
  const track = (request: import('@playwright/test').Request) => {
    if (request.url().includes(`/content/${rejectedId}/publish/api`)) requests.push(request.method());
  };
  page.on('request', track);
  try {
    await page.route(
      '**/publish/api',
      async (route) => {
        const input = JSON.parse(route.request().postData()!);
        const response = await route.fetch({ postData: JSON.stringify({ ...input, important: 'true' }) });
        await route.fulfill({ response });
      },
      { times: 1 }
    );
    await page.getByRole('button', { name: '确认发布', exact: true }).click();
    await page.getByText('发布请求格式无效', { exact: true }).waitFor();
    expect(requests).toEqual(['POST']);
    expect(await page.getByRole('button', { name: '再次查询操作结果' }).count()).toBe(0);
    expect(
      (await db.query('SELECT public_version_id FROM content_items WHERE id=$1', [rejectedId])).rows[0]
        .public_version_id
    ).toBeNull();
    expect((await db.query('SELECT * FROM publication_operations WHERE content_id=$1', [rejectedId])).rowCount).toBe(0);
  } finally {
    page.off('request', track);
  }
});

it('finds old cover metadata and pages through server-side filename, full key and usage filters', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openEditor(page, mediaId);
  expect(await page.getByRole('button', { name: '更换发布封面' }).innerText()).toContain('最早的完整封面.png');
  const endpoint = `${base}/workspace/content/${mediaId}/edit/media`;
  const first = await page.request.get(endpoint);
  expect(first.status()).toBe(200);
  expect(first.headers()['cache-control']).toContain('no-store');
  const anonymous = await fetch(endpoint, { redirect: 'manual' });
  expect(anonymous.status).toBe(303);
  expect(anonymous.headers.get('location')).toContain('/login?next=');
  for (const params of [
    'offset=-1',
    'offset=1.5',
    'mime=text/html',
    'category=bogus',
    'authorization=bogus',
    'sort=bogus'
  ])
    expect((await page.request.get(endpoint + '?' + params)).status()).toBe(400);
  expect((await page.request.get(`${base}/workspace/content/${randomUUID()}/edit/media`)).status()).toBe(404);
  const result = await first.json();
  expect(result.items).toHaveLength(60);
  expect(result.hasMore).toBe(true);
  expect(result.currentCover).toMatchObject({ key: oldestKey, name: '最早的完整封面.png' });
  const second = await (await page.request.get(endpoint + '?offset=' + result.nextOffset)).json();
  expect(second.items).toHaveLength(5);
  expect(second.items.some((item: { key: string }) => item.key === oldestKey)).toBe(true);
  expect(second.hasMore).toBe(false);
  for (const q of ['最早的完整封面', oldestKey]) {
    const found = await (await page.request.get(endpoint + '?q=' + encodeURIComponent(q))).json();
    expect(found.items.map((item: { key: string }) => item.key)).toEqual([oldestKey]);
  }
  const cover = await (await page.request.get(endpoint + '?category=cover')).json();
  expect(cover.items.map((item: { key: string }) => item.key)).toEqual([oldestKey]);
  const wrongMime = await (await page.request.get(endpoint + '?mime=image/jpeg')).json();
  expect(wrongMime.items).toEqual([]);
  const authorized = await (await page.request.get(endpoint + '?authorization=authorized')).json();
  expect(authorized.items.map((item: { key: string }) => item.key)).toEqual([newestKey]);
  const content = await (await page.request.get(endpoint + '?category=content')).json();
  expect(content.items.map((item: { key: string }) => item.key)).toEqual([newestKey]);
  const both = await (await page.request.get(endpoint + '?category=cover&category=content')).json();
  expect(both.items.map((item: { key: string }) => item.key).sort()).toEqual([oldestKey, newestKey].sort());
  const unused = await (
    await page.request.get(endpoint + '?category=uncategorized&q=' + encodeURIComponent('图库-01.png'))
  ).json();
  expect(unused.items).toEqual([]);
  const percent = await (await page.request.get(endpoint + '?q=%25')).json();
  expect(percent.items.map((item: { name: string }) => item.name)).toEqual(['图库-03%.png']);
  const named = await (await page.request.get(endpoint + '?sort=name')).json();
  expect(named.items[0].name).toBe('AAAA.png');
  await page.getByRole('button', { name: '更换发布封面' }).click();
  await page.getByRole('button', { name: '加载更多图片' }).click();
  await page.getByRole('button', { name: '预览并选择封面 最早的完整封面.png' }).waitFor();
  const search = page.getByPlaceholder('按文件名或媒体键搜索');
  await search.fill(oldestKey);
  await page.waitForFunction(() => document.querySelectorAll('.media-card').length === 1);
  expect(await page.getByRole('button', { name: '预览并选择封面 最早的完整封面.png' }).count()).toBe(1);
  await page.keyboard.press('Escape');
});
it('keeps preview focus inside the image overlay and restores the card on desktop and mobile Escape', async () => {
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await openEditor(page, mediaId);
    await page.getByRole('button', { name: '更换发布封面' }).click();
    const card = page.getByRole('button', { name: '预览并选择封面 图库-01.png' });
    await card.click();
    const preview = page.getByRole('dialog', { name: '预览封面图片' });
    await preview.waitFor();
    expect(await preview.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Shift+Tab');
    expect(await preview.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      expect(await preview.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    }
    await page.screenshot({ path: `${evidence}/cover-preview-${width}.png` });
    await page.keyboard.press('Escape');
    expect(await preview.count()).toBe(0);
    expect(await page.locator('dialog.media-dialog[open]').count()).toBe(1);
    expect(await card.evaluate((element) => document.activeElement === element)).toBe(true);
    await page.keyboard.press('Escape');
  }
});
it('selects a server-searched old image and saves its cover reference', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openEditor(page, id);
  await page.getByRole('button', { name: '选择发布封面', exact: true }).click();
  await page.getByPlaceholder('按文件名或媒体键搜索').fill(oldestKey);
  await page.getByRole('button', { name: '预览并选择封面 最早的完整封面.png' }).click();
  await page
    .getByRole('dialog', { name: '预览封面图片' })
    .getByRole('button', { name: '使用此封面', exact: true })
    .click();
  await page.locator('dialog.media-dialog').getByRole('button', { name: '使用此封面', exact: true }).click();
  await expect
    .poll(async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.cover, {
      timeout: 10000
    })
    .toBe(oldestKey);
  expect(await page.getByRole('button', { name: '更换发布封面' }).innerText()).toContain('最早的完整封面.png');
});
it('ignores an obsolete media search response after a newer query has completed', async () => {
  await openEditor(page, mediaId);
  let release: () => void = () => {};
  let started: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const requested = new Promise<void>((resolve) => (started = resolve));
  await page.route('**/edit/media?**', async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q');
    const response = await route.fetch();
    if (query === '图库') {
      started();
      await held;
    }
    await route.fulfill({ response }).catch(() => {});
  });
  try {
    await page.getByRole('button', { name: '更换发布封面' }).click();
    const search = page.getByPlaceholder('按文件名或媒体键搜索');
    await search.fill('图库');
    await requested;
    await search.fill(oldestKey);
    await page.waitForFunction(() => document.querySelectorAll('.media-card').length === 1);
    release();
    await page.waitForTimeout(250);
    expect(await page.locator('.media-card').count()).toBe(1);
    expect(await page.getByRole('button', { name: '预览并选择封面 最早的完整封面.png' }).count()).toBe(1);
    await page.keyboard.press('Escape');
  } finally {
    release();
    await page.unroute('**/edit/media?**');
  }
});
it('ignores obsolete upload completion, progress and retry results after selecting another file', async () => {
  await openEditor(page, id);
  await page.getByText('从文件插入图片或附件', { exact: true }).click();
  await page.evaluate(() => {
    const Native = window.XMLHttpRequest;
    const requests: XMLHttpRequest[] = [];
    Object.assign(window, { auditUploads: requests });
    class UploadRequest extends Native {
      audit = false;
      auditStatus = 0;
      auditResponse = '';
      auditAborted = false;
      open(method: string, url: string | URL, async = true, user?: string | null, password?: string | null) {
        this.audit = String(url) === '/workspace/uploads';
        if (!this.audit) super.open(method, url, async, user, password);
      }
      setRequestHeader(name: string, value: string) {
        if (!this.audit) super.setRequestHeader(name, value);
      }
      send(body?: Document | XMLHttpRequestBodyInit | null) {
        if (this.audit) requests.push(this);
        else super.send(body);
      }
      abort() {
        if (this.audit) {
          this.auditAborted = true;
          this.onabort?.call(this, new ProgressEvent('abort'));
        } else super.abort();
      }
      get responseText() {
        return this.audit ? this.auditResponse : super.responseText;
      }
      get status() {
        return this.audit ? this.auditStatus : super.status;
      }
    }
    window.XMLHttpRequest = UploadRequest;
  });
  const input = page.locator('.upload-input');
  const file = (name: string) => ({ name, mimeType: 'image/png', buffer: Buffer.from('upload boundary') });
  const finish = async (index: number, key: string, state = 'ready') =>
    page.evaluate(
      ({ index, key, state }) => {
        const request = (window as any).auditUploads[index];
        request.auditStatus = 200;
        request.auditResponse = JSON.stringify({
          key,
          mime: 'image/png',
          animated: false,
          state,
          error: state === 'failed' ? '处理失败' : null
        });
        request.onload?.call(request, new ProgressEvent('load'));
      },
      { index, key, state }
    );
  await input.setInputFiles(file('first.png'));
  await input.setInputFiles(file('second.png'));
  await finish(0, oldestKey);
  expect(await page.locator('.upload-status').innerText()).toContain('上传中');
  await finish(1, newestKey);
  expect(await page.locator('.uploaded-media-copy').innerText()).toContain('second.png');
  await page.evaluate(() => {
    const request = (window as any).auditUploads[0];
    request.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded: 1, total: 2 }));
    request.onerror?.call(request, new ProgressEvent('error'));
  });
  expect(await page.locator('.upload-status').innerText()).toContain('就绪');
  expect(await page.locator('.uploaded-media-preview img').getAttribute('src')).toContain(newestKey);
  await input.setInputFiles(file('failed.png'));
  await finish(2, oldestKey, 'failed');
  let release: () => void = () => {};
  let started: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const requested = new Promise<void>((resolve) => (started = resolve));
  await page.route('**/workspace/uploads?retry=*', async (route) => {
    started();
    await held;
    await route
      .fulfill({ json: { key: oldestKey, mime: 'image/png', animated: false, state: 'ready', error: null } })
      .catch(() => {});
  });
  try {
    await page.locator('.upload-status').getByRole('button', { name: '重试', exact: true }).click();
    await requested;
    await input.setInputFiles(file('latest.png'));
    await finish(3, newestKey);
    release();
    await page.waitForTimeout(150);
    expect(await page.locator('.uploaded-media-preview img').getAttribute('src')).toContain(newestKey);
    expect(await page.locator('.uploaded-media-copy').innerText()).toContain('latest.png');
  } finally {
    release();
    await page.unroute('**/workspace/uploads?retry=*');
  }
  await input.setInputFiles(file('cancelled.png'));
  await page.locator('.upload-status').getByRole('button', { name: '取消', exact: true }).click();
  await finish(4, oldestKey);
  expect(await page.locator('.upload-status').innerText()).toContain('传输已取消');
  await input.setInputFiles(file('unmounted.png'));
  await page.locator('.editor-kicker a').click();
  await page.waitForURL(base + '/workspace', { waitUntil: 'networkidle' });
  expect(await page.evaluate(() => (window as any).auditUploads[5].auditAborted)).toBe(true);
  await finish(5, oldestKey);
  expect(await page.getByRole('heading', { name: '写作概览', exact: true }).count()).toBe(1);
});
it('shows publication field errors for a newly created unsaved draft', async () => {
  const repo = new ContentRepository(db);
  const content = await repo.createContent('article');
  const response = await page.goto(`${base}/workspace/content/${content}/publish`, { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(200);
  expect(await page.getByRole('button', { name: '确认发布', exact: true }).isDisabled()).toBe(true);
  expect(await page.locator('body').innerText()).toContain('slug');
});
it('pastes multiple inline images at the original position and preserves following typing', async () => {
  const repo = new ContentRepository(db);
  const content = await repo.createContent('note');
  await repo.saveDraft(content, { title: '行内上传', body: '开始\n\n结尾' }, 0);
  await openEditor(page, content);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let calls = 0;
  await page.route('**/workspace/uploads', async (route) => {
    calls++;
    await gate;
    await route.fulfill({ json: { key: calls === 1 ? oldestKey : newestKey, state: 'ready', mime: 'image/png' } });
  });
  try {
    const editor = page.getByRole('textbox', { name: 'Markdown 正文', exact: true });
    await editor.click();
    await editor.evaluate((element) => {
      const range = document.createRange();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const text = walker.nextNode()!;
      range.setStart(text, 0);
      range.collapse(true);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await editor.evaluate((element) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['a'], 'first.png', { type: 'image/png' }));
      transfer.items.add(new File(['b'], 'second.png', { type: 'image/png' }));
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
    });
    await expect.poll(() => calls).toBe(1);
    await expect
      .poll(
        async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload.body,
        { timeout: 10000 }
      )
      .toContain('图片上传中_');
    await expect.poll(() => page.locator('.save-status').innerText()).toContain('已保存');
    expect(await page.getByRole('button', { name: '发布 / 排期', exact: true }).isDisabled()).toBe(true);
    expect(await page.getByRole('button', { name: '保存版本', exact: true }).isDisabled()).toBe(true);
    await editor.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await page.keyboard.type('继续写作');
    release();
    await expect
      .poll(
        async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload.body,
        { timeout: 10000 }
      )
      .toContain('second.png');
    await page.keyboard.type('光标保留');
    await expect
      .poll(
        async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload.body,
        { timeout: 10000 }
      )
      .toContain('继续写作光标保留');
    const body = (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload.body;
    expect(body.indexOf('first.png')).toBeLessThan(body.indexOf('second.png'));
    expect(body.indexOf('second.png')).toBeLessThan(body.indexOf('结尾'));
    expect(body).not.toContain('图片上传中_');
  } finally {
    release();
    await page.unroute('**/workspace/uploads');
  }
});
it('keeps failed inline uploads blocked until removal and warns before leaving', async () => {
  const repo = new ContentRepository(db);
  const content = await repo.createContent('note');
  await repo.saveDraft(content, { title: '失败上传处理', body: '原始正文' }, 0);
  await openEditor(page, content);
  await page.route('**/workspace/uploads', (route) => route.fulfill({ status: 500, json: { error: '测试上传失败' } }));
  const editor = page.getByRole('textbox', { name: 'Markdown 正文', exact: true });
  try {
    await editor.click();
    await editor.evaluate((element) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['a'], 'failed.png', { type: 'image/png' }));
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
    });
    await expect.poll(() => page.locator('.upload-feedback').innerText()).toContain('failed.png · 测试上传失败');
    await expect
      .poll(
        async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload.body,
        { timeout: 10000 }
      )
      .toContain('图片上传中_');
    await expect.poll(() => page.locator('.save-status').innerText()).toContain('已保存');
    expect(await page.getByRole('button', { name: '发布 / 排期', exact: true }).isDisabled()).toBe(true);
    expect(await page.getByRole('button', { name: '保存版本', exact: true }).isDisabled()).toBe(true);
    const dialog = page.waitForEvent('dialog');
    const navigating = page.evaluate(() => {
      const link = document.createElement('a');
      link.href = '/workspace/content';
      document.body.append(link);
      link.click();
      link.remove();
    });
    const warning = await dialog;
    expect(warning.message()).toContain('图片尚未上传完成');
    await warning.dismiss();
    await navigating;
    expect(page.url()).toContain(`/workspace/content/${content}/edit`);
    await page.locator('.upload-feedback').getByRole('button', { name: '移除', exact: true }).click();
    await expect
      .poll(
        async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload.body,
        { timeout: 10000 }
      )
      .not.toContain('图片上传中_');
    await expect
      .poll(() => page.getByRole('button', { name: '发布 / 排期', exact: true }).isEnabled(), { timeout: 10000 })
      .toBe(true);
  } finally {
    await page.unroute('**/workspace/uploads');
  }
});
