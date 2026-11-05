import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { initializeOwner } from '../../src/lib/server/auth/service.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';

let db: Pool, server: ChildProcess, browser: BrowserContext, page: Page, id: string;
let serverLog = '';
const base = 'http://127.0.0.1:5224',
  evidence = resolve(process.env.SITE_VERIFY_ROOT ?? '.local', 'audit-history-browser');
beforeAll(async () => {
  db = await testDatabase();
  await initializeOwner(db, { password: 'audit-history-owner-password' });
  const repo = new ContentRepository(db);
  id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '当前编辑稿', slug: 'history-browser', body: '当前编辑正文' }, 0);
  await db.query(
    `INSERT INTO versions(id,content_id,revision,payload,published_at,created_at,source)
  SELECT gen_random_uuid(),$1,n,jsonb_build_object('type','article','title','历史版本 '||n,'slug','history-browser','body','PRIVATE_HISTORY_PAYLOAD_'||n||repeat('历史正文',2000)),now(),now()-interval '1 day'+n*interval '1 second','manual' FROM generate_series(1,101) n`,
    [id]
  );
  await mkdir(evidence, { recursive: true });
  server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5224', '--strictPort'],
    {
      env: {
        ...process.env,
        SITE_VERIFY_ROOT: resolve(evidence, 'server'),
        PGOPTIONS: db.options.options,
        NODE_ENV: 'development',
        PUBLIC_SITE_URL: base,
        SESSION_SECRET: 'audit-history-browser-secret-not-production'
      },
      stdio: 'pipe'
    }
  );
  server.stdout?.on('data', (chunk) => (serverLog += chunk));
  server.stderr?.on('data', (chunk) => (serverLog += chunk));
  for (let attempt = 0; attempt < 200; attempt++) {
    if (server.exitCode !== null) throw new Error(serverLog);
    try {
      if ((await fetch(base + '/login')).ok) break;
    } catch {
      /* starting */
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  browser = await chromium.launchPersistentContext(resolve(evidence, 'profile-' + randomUUID()), {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    viewport: { width: 1440, height: 1000 }
  });
  page = await browser.newPage();
  page.on('pageerror', (error) => (serverLog += ' CLIENT ' + error.stack));
  page.on('request', (request) => {
    if (request.url().includes('/edit/api')) serverLog += ' REQUEST ' + request.url();
  });
  page.on('response', (response) => {
    if (response.url().includes('/edit/api')) serverLog += ' RESPONSE ' + response.status() + ' ' + response.url();
  });
  await page.goto(base + '/login');
  await page.getByLabel('站长密码', { exact: true }).fill('audit-history-owner-password');
  await page.getByRole('button', { name: '进入工作台' }).click();
  await page.waitForURL(base + '/workspace');
}, 60000);
afterEach(async (context) => {
  if (context.task.result?.state === 'fail')
    await writeFile(
      resolve(evidence, 'failure-' + randomUUID() + '.txt'),
      serverLog + '\nPAGE\n' + (await page.locator('body').innerText())
    );
});
afterAll(async () => {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((resolveExit) => server.once('exit', () => resolveExit()));
  }
  await db?.end();
});

it('loads only history summaries initially and reaches the 101st snapshot for download', async () => {
  const response = await page.goto(`${base}/workspace/content/${id}/edit`);
  const html = await response!.text();
  expect(html).not.toContain('PRIVATE_HISTORY_PAYLOAD_');
  await page.getByRole('textbox', { name: 'Markdown 正文', exact: true }).waitFor();
  expect(await page.locator('.history details').count()).toBe(20);
  expect(await page.locator('.history pre').count()).toBe(0);
  for (const count of [40, 60, 80, 100, 101]) {
    await page.getByRole('button', { name: '加载更早版本', exact: true }).click();
    await expect.poll(() => page.locator('.history details').count()).toBe(count);
  }
  expect(await page.getByRole('button', { name: '加载更早版本', exact: true }).count()).toBe(0);
  const oldest = page.locator('.history details').last();
  expect(await oldest.locator('summary').innerText()).toContain('历史版本 1');
  await oldest.locator('summary').click();
  await expect.poll(() => oldest.locator('pre').count()).toBe(2);
  const download = await page.request.get(
    new URL((await oldest.getByRole('link', { name: '导出此版本' }).getAttribute('href'))!, base).href
  );
  expect(await download.text()).toContain('PRIVATE_HISTORY_PAYLOAD_1');
  await page.screenshot({ path: resolve(evidence, 'history-desktop.png'), fullPage: true });
}, 30000);

it('keeps current edits and revision while an expanded immutable snapshot is loading', async () => {
  await page.goto(`${base}/workspace/content/${id}/edit`);
  await page.getByRole('textbox', { name: 'Markdown 正文', exact: true }).waitFor();
  let release: () => void = () => {},
    started: () => void = () => {};
  const held = new Promise<void>((resolveWait) => (release = resolveWait)),
    requested = new Promise<void>((resolveWait) => (started = resolveWait));
  await page.route(
    '**/edit/api?version=*',
    async (route) => {
      const response = await route.fetch();
      started();
      await held;
      await route.fulfill({ response }).catch(() => {});
    },
    { times: 1 }
  );
  const before = (await db.query('SELECT revision FROM drafts WHERE content_id=$1', [id])).rows[0].revision;
  try {
    await page.locator('.history details summary').first().click();
    await requested;
    await page.getByRole('textbox', { name: '页面标题', exact: true }).fill('展开期间继续编辑');
    release();
    await expect.poll(() => page.locator('.history pre').count()).toBe(2);
    expect(await page.getByRole('textbox', { name: '页面标题', exact: true }).inputValue()).toBe('展开期间继续编辑');
    await expect
      .poll(async () => (await db.query('SELECT revision FROM drafts WHERE content_id=$1', [id])).rows[0].revision, {
        timeout: 10000
      })
      .toBe(before + 1);
    expect((await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.body).toBe(
      '当前编辑正文'
    );
  } finally {
    release();
    await page.unroute('**/edit/api?version=*');
  }
});

it('restores a lazily loaded snapshot using the confirmed revision and keeps stale restore conflicts local', async () => {
  await page.goto(`${base}/workspace/content/${id}/edit`);
  await page.getByRole('textbox', { name: 'Markdown 正文', exact: true }).waitFor();
  await page.locator('.history details summary').first().click();
  await expect.poll(() => page.locator('.history pre').count()).toBe(2);
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('.history details').first().getByRole('button', { name: '恢复为新稿', exact: true }).click();
  await page.getByText('已恢复为新稿', { exact: true }).waitFor();
  expect((await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.body).toContain(
    'PRIVATE_HISTORY_PAYLOAD_101'
  );
  await page.getByRole('textbox', { name: '页面标题', exact: true }).fill('保留的本地稿');
  await expect
    .poll(async () => (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.title, {
      timeout: 10000
    })
    .toBe('保留的本地稿');
  if ((await page.locator('.history details').first().getAttribute('open')) === null)
    await page.locator('.history details summary').first().click();
  await page.route(
    '**/edit/api',
    async (route) => {
      const input = route.request().postDataJSON();
      if (input.action === 'restore') {
        const revision = (await db.query('SELECT revision FROM drafts WHERE content_id=$1', [id])).rows[0].revision;
        await new ContentRepository(db).saveDraft(id, { title: '其他标签页稿件' }, revision);
      }
      await route.continue();
    },
    { times: 1 }
  );
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('.history details').first().getByRole('button', { name: '恢复为新稿', exact: true }).click();
  await page.getByText('修订已变化，请重新核对；本地稿仍保留', { exact: true }).waitFor();
  expect(await page.getByRole('textbox', { name: '页面标题', exact: true }).inputValue()).toBe('保留的本地稿');
});

it('keeps an in-flight immutable snapshot when saving a version refreshes history', async () => {
  const repo = new ContentRepository(db),
    racedId = await repo.createContent('article');
  await repo.saveDraft(racedId, { title: '历史刷新竞态', slug: 'history-refresh-race', body: '刷新期间的当前稿' }, 0);
  const versionId = (
    await db.query(
      `INSERT INTO versions(id,content_id,revision,payload,published_at,source)
  SELECT gen_random_uuid(),content_id,revision,payload,now(),'manual' FROM drafts WHERE content_id=$1 RETURNING id`,
      [racedId]
    )
  ).rows[0].id as string;
  await page.goto(`${base}/workspace/content/${racedId}/edit`);
  await page.getByRole('textbox', { name: 'Markdown 正文', exact: true }).waitFor();
  let release: () => void = () => {},
    started: () => void = () => {};
  const held = new Promise<void>((resolveWait) => (release = resolveWait)),
    requested = new Promise<void>((resolveWait) => (started = resolveWait));
  await page.route(
    '**/edit/api?version=*',
    async (route) => {
      const response = await route.fetch();
      started();
      await held;
      await route.fulfill({ response }).catch(() => {});
    },
    { times: 1 }
  );
  const original = page.locator(`.history details:has(a[href*="version=${versionId}"])`);
  try {
    await original.locator('summary').click();
    await requested;
    await page.getByRole('button', { name: '保存版本', exact: true }).click();
    await expect.poll(() => page.locator('.history details').count(), { timeout: 10000 }).toBe(2);
    expect(await original.getAttribute('open')).not.toBeNull();
    release();
    await expect.poll(() => original.locator('pre').count(), { timeout: 5000 }).toBe(2);
    expect(await original.getByRole('status').count()).toBe(0);
  } finally {
    release();
    await page.unroute('**/edit/api?version=*');
  }
});

it('shows import review warnings once on the new draft at mobile width', async () => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto(base + '/workspace/import-export', { waitUntil: 'networkidle' });
  await page.locator('input[type=file]').setInputFiles({
    name: 'frontmatter.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('---\nunknown: 保留\n---\n# 导入标题\n\n导入正文')
  });
  await page.getByRole('button', { name: '导入为新稿' }).click();
  await page.waitForURL('**/edit');
  const warnings = page.getByRole('status', { name: '导入复核提示' });
  await warnings.waitFor();
  expect(await warnings.innerText()).toContain('未解析的元数据已原样保留在正文中。');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: resolve(evidence, 'import-mobile.png'), fullPage: true });
  await page.reload();
  expect(await page.getByRole('status', { name: '导入复核提示' }).count()).toBe(0);
}, 30000);
