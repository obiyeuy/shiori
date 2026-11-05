import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, it, expect } from 'vitest';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { initializeOwner } from '../../src/lib/server/auth/service.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
let db: Pool, server: ChildProcess, browser: BrowserContext, page: Page;
let log = '';
const base = 'http://127.0.0.1:5203',
  evidence = resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification/workspace-browser', 'screenshots');
const errors: string[] = [];
beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  db = await testDatabase();
  await initializeOwner(db, { password: 'workspace-browser-password' });
  const repo = new ContentRepository(db);
  for (const title of ['第一篇', '第二篇']) {
    const id = await repo.createContent('note');
    await repo.saveDraft(id, { title }, 0);
  }
  const root = process.env.SITE_VERIFY_ROOT ? resolve(process.env.SITE_VERIFY_ROOT, 'workspace-browser') : undefined;
  if (root) await mkdir(root, { recursive: true });
  server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5203', '--strictPort'],
    {
      env: {
        ...process.env,
        ...(root ? { SITE_VERIFY_ROOT: root } : {}),
        PGOPTIONS: db.options.options,
        NODE_ENV: 'development',
        PUBLIC_SITE_URL: base,
        SESSION_SECRET: 'browser-test-only-session-secret-1234567890'
      },
      stdio: 'pipe'
    }
  );
  server.stdout?.on('data', (x) => {
    log += x;
  });
  server.stderr?.on('data', (x) => {
    log += x;
  });
  for (let i = 0; i < 200; i++) {
    if (server.exitCode !== null) throw new Error(log);
    try {
      if ((await fetch(base + '/login')).ok) break;
    } catch {
      /* startup */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launchPersistentContext(`.local/browser-profiles/p3-${randomUUID()}`, {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    viewport: { width: 1440, height: 1000 }
  });
  page = await browser.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/login');
  await page.getByLabel('站长密码', { exact: true }).fill('workspace-browser-password');
  await page.getByRole('button', { name: '进入工作台', exact: true }).click();
  await page.waitForURL('**/workspace');
}, 60000);
afterAll(async () => {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((r) => server.once('exit', () => r()));
  }
  await db?.end();
});
it('protects every workspace page and renders meaningful empty operational states', async () => {
  for (const route of [
    'content',
    'media',
    'schedules',
    'tags',
    'collections',
    'series',
    'comments',
    'services',
    'settings',
    'security'
  ]) {
    expect((await fetch(base + '/workspace/' + route, { redirect: 'manual' })).status).toBe(303);
    await page.goto(base + '/workspace/' + route);
    expect(await page.locator('h1').count()).toBe(1);
  }
  await page.goto(base + '/workspace');
  await page.locator('summary').filter({ hasText: '运行状态' }).click();
  await page.getByText('未配置', { exact: true }).first().waitFor();
  await page.getByText('尚无记录', { exact: true }).first().waitFor();
  const response = await page.request.post(base + '/workspace/tags', {
    headers: { origin: 'https://evil.example' },
    form: { name: '不应写入' }
  });
  expect(response.status()).toBe(403);
  expect((await db.query("SELECT count(*) FROM tags WHERE name='不应写入'")).rows[0].count).toBe('0');
  expect(errors).toEqual([]);
});
it('saves forms, retains invalid inputs and reorders series using accessible buttons', async () => {
  await page.goto(base + '/workspace/tags');
  await page.getByRole('button', { name: '＋ 新标签', exact: true }).click();
  await page.getByLabel('新标签名称', { exact: true }).fill('浏览器标签');
  await page.getByRole('button', { name: '添加', exact: true }).click();
  await page.getByText('标签已保存，已有关联保持不变').waitFor();
  // Exercise server-side rejection and input retention independently of native URL validation.
  await page.goto(base + '/workspace/services');
  await page.getByLabel('服务名称', { exact: true }).fill('私人服务');
  await page.getByLabel('地址', { exact: true }).fill('ftp://example.com');
  await page
    .locator('form')
    .first()
    .evaluate((form) => {
      (form as HTMLFormElement).noValidate = true;
    });
  await page.getByRole('button', { name: '保存服务入口', exact: true }).click();
  await page.getByRole('alert').waitFor();
  expect(await page.getByLabel('服务名称', { exact: true }).inputValue()).toBe('私人服务');
  await page.goto(base + '/workspace/series?edit=new');
  await page.getByLabel('系列名称', { exact: true }).fill('键盘系列');
  await page.getByLabel('添加文章或笔记', { exact: true }).selectOption({ label: '第一篇' });
  await page.getByRole('button', { name: '添加成员', exact: true }).click();
  await page.getByLabel('添加文章或笔记', { exact: true }).selectOption({ label: '第二篇' });
  await page.getByRole('button', { name: '添加成员', exact: true }).click();
  expect(await page.getByRole('button', { name: '上移 第一篇', exact: true }).isDisabled()).toBe(true);
  expect(await page.getByRole('button', { name: '下移 第二篇', exact: true }).isDisabled()).toBe(true);
  await page.getByRole('button', { name: '上移 第二篇', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '保存系列', exact: true }).click();
  await page.waitForURL('**/workspace/series').catch(async () => {
    throw new Error(
      (await page.locator('body').innerText()) +
        ' INPUTS ' +
        JSON.stringify(
          await page.locator('input').evaluateAll((nodes) =>
            nodes.map((element) => {
              const n = element as HTMLInputElement;
              return { name: n.name, value: n.value, valid: n.validity.valid, message: n.validationMessage };
            })
          )
        ) +
        ' ' +
        log
    );
  });
  expect(
    (
      await db.query(
        "SELECT d.payload->>'title' title FROM series_members m JOIN series s ON s.id=m.series_id JOIN drafts d ON d.content_id=m.content_id WHERE s.name='键盘系列' ORDER BY position"
      )
    ).rows.map((r) => r.title)
  ).toEqual(['第二篇', '第一篇']);
});
it('keeps system pages readable as rows and exposes service editing on demand', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/workspace/services');
  await page.getByLabel('服务名称', { exact: true }).fill('常用测试服务');
  await page.getByLabel('地址', { exact: true }).fill('https://example.com/status');
  await page.getByRole('button', { name: '保存服务入口', exact: true }).click();
  const directory = page.getByRole('list', { name: '服务列表', exact: true });
  await directory.getByRole('link', { name: '打开 常用测试服务', exact: true }).waitFor();
  expect(await directory.getByLabel('服务名称', { exact: true }).isVisible()).toBe(false);
  await directory.getByText('编辑入口', { exact: true }).click();
  expect(await directory.getByLabel('地址', { exact: true }).inputValue()).toBe('https://example.com/status');
  await directory.getByLabel('地址', { exact: true }).fill('ftp://example.com');
  await directory.getByRole('button', { name: '保存服务入口', exact: true }).click();
  await page.getByRole('alert').waitFor();
  expect(await page.getByRole('list', { name: '服务列表' }).getByLabel('地址', { exact: true }).inputValue()).toBe(
    'ftp://example.com'
  );
  await page.goto(base + '/workspace/security');
  await page.getByRole('heading', { name: '最近安全事件', exact: true }).waitFor();
  expect(await page.getByRole('list', { name: '安全事件', exact: true }).innerText()).toContain('登录成功');
  expect(await page.getByRole('list', { name: '安全事件', exact: true }).innerText()).not.toContain('session.created');
  await page.goto(base + '/workspace/operations');
  await page.getByRole('heading', { name: '运行记录', exact: true }).waitFor();
  expect(await page.getByText('事件发生于', { exact: true }).first().isVisible()).toBe(false);
  await page.getByText('查看记录详情', { exact: true }).first().click();
  expect(await page.getByText('事件发生于', { exact: true }).first().isVisible()).toBe(true);
  for (const route of ['services', 'security', 'operations', 'import-export']) {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(base + '/workspace/' + route);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: resolve(evidence, `system-${route}-mobile.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/workspace/import-export');
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: 'wrong.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
  expect(await page.getByRole('button', { name: '导入为新稿' }).isDisabled()).toBe(true);
  expect(await page.getByRole('alert').innerText()).toContain('请选择 .md');
  expect(await page.getByText('已准备导入', { exact: false }).count()).toBe(0);
  await file.setInputFiles({ name: 'valid.md', mimeType: 'text/markdown', buffer: Buffer.from('# Markdown') });
  expect(await page.getByRole('button', { name: '导入为新稿' }).isEnabled()).toBe(true);
  await page.getByRole('button', { name: '移除', exact: true }).click();
  expect(await page.getByRole('button', { name: '导入为新稿' }).isDisabled()).toBe(true);
  await db.query('UPDATE service_links SET name=$1,url=$2 WHERE name=$3', [
    '较长的常用服务名称'.repeat(8),
    'https://example.com/' + 'long-path-'.repeat(30),
    '常用测试服务'
  ]);
  for (const route of ['services', 'security', 'operations', 'import-export']) {
    await page.setViewportSize({ width: 320, height: 812 });
    await page.goto(base + '/workspace/' + route);
    if (route === 'services') await page.getByText('编辑入口', { exact: true }).click();
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    const clipped = await page.locator('main button,main input,main select,main a,main summary').evaluateAll((nodes) =>
      nodes
        .filter((node) => node.getClientRects().length)
        .filter((node) => node.getBoundingClientRect().right > innerWidth + 1 || node.getBoundingClientRect().left < -1)
        .map((node) => node.tagName)
    );
    expect(clipped).toEqual([]);
  }
  expect(errors).toEqual([]);
});
it('uses a separate mobile drawer with focus return and tolerates enlarged text', async () => {
  await page.goto(base + '/workspace');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: '打开工作台导航' }).click();
  expect(await page.locator('dialog[open]').count()).toBe(1);
  await page.keyboard.press('Escape');
  expect(await page.getByRole('button', { name: '打开工作台导航' }).evaluate((e) => e === document.activeElement)).toBe(
    true
  );
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: resolve(evidence, 'workspace-mobile.png'), fullPage: true });
  expect(errors).toEqual([]);
});
it('separates expired and revoked history from every valid login session', async () => {
  const current = (
    await db.query('SELECT id,user_id FROM sessions WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 1')
  ).rows[0];
  for (const [created, lastSeen, revoked] of [
    ["now()-interval '6 days'", "now()-interval '1 hour'", 'NULL'],
    ["now()-interval '7 days'", "now()-interval '1 hour'", 'NULL'],
    ["now()-interval '2 days'", "now()-interval '24 hours'", 'NULL'],
    ["now()+interval '1 day'", "now()+interval '1 day'", 'NULL'],
    ["now()-interval '1 hour'", "now()+interval '1 day'", 'NULL'],
    ["now()-interval '1 hour'", 'now()', 'now()']
  ])
    await db.query(
      `INSERT INTO sessions(id,user_id,token_digest,created_at,last_seen_at,reauthenticated_at,revoked_at) VALUES($1,$2,$3,${created},${lastSeen},now(),${revoked})`,
      [randomUUID(), current.user_id, randomUUID()]
    );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/workspace/security');
  expect((await page.locator('.session-list').allTextContents()).join('\n')).toContain('已过期');
  const active = page.getByRole('list', { name: '有效登录会话', exact: true });
  expect(await active.getByRole('listitem').count()).toBe(2);
  expect(await active.getByRole('listitem').first().innerText()).toContain('当前会话');
  expect(await active.getByRole('button', { name: '撤销此会话', exact: true }).count()).toBe(1);
  const history = page.getByRole('list', { name: '历史登录会话', exact: true });
  expect(await history.isVisible()).toBe(false);
  await page.getByText('查看历史会话', { exact: false }).click();
  expect(await history.getByText('已过期', { exact: true }).count()).toBe(4);
  expect(await history.getByText('已撤销', { exact: true }).count()).toBe(1);
  expect(await history.getByRole('button').count()).toBe(0);
  expect(await history.locator('.ui-status.success').count()).toBe(0);
  await db.query("UPDATE sessions SET created_at=now()-interval '6 days' WHERE id=$1", [current.id]);
  await db.query(
    "INSERT INTO sessions(id,user_id,token_digest,created_at,last_seen_at,reauthenticated_at,revoked_at) SELECT gen_random_uuid(),$1,gen_random_uuid()::text,now()-interval '5 minutes',now(),now(),now() FROM generate_series(1,25)",
    [current.user_id]
  );
  await page.reload();
  expect(await active.getByRole('listitem').count()).toBe(2);
  expect(await active.getByRole('listitem').first().innerText()).toContain('当前会话');
  await page.getByText('查看历史会话', { exact: false }).click();
  expect(await history.getByRole('listitem').count()).toBe(20);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: resolve(evidence, 'security-session-states-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: resolve(evidence, 'security-session-states-mobile.png'), fullPage: true });
  expect(errors).toEqual([]);
});
it('preserves native select values, bindings, events and aligned fields through shared controls', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/workspace/services');
  await expect.poll(() => page.locator('.menu-button').isEnabled()).toBe(true);
  if (await page.locator('.new-service:not([open])').count()) await page.locator('.new-service summary').click();
  const form = page.getByRole('form', { name: '新建服务', exact: true });
  const name = form.getByLabel('服务名称', { exact: true });
  const status = form.getByLabel('人工状态', { exact: true });
  const bounds = await Promise.all([name.boundingBox(), status.boundingBox()]);
  expect(bounds[0]?.height).toBe(44);
  expect(bounds[1]?.height).toBe(44);
  expect(bounds[0]?.y).toBe(bounds[1]?.y);
  expect(await status.inputValue()).toBe('unchecked');
  await status.selectOption('maintenance');
  expect(await form.evaluate((node) => new FormData(node as HTMLFormElement).get('status'))).toBe('maintenance');
  await status.press('Space');
  await status.press('ArrowDown');
  await status.press('Escape');
  expect(await status.inputValue()).toBe('maintenance');
  await form.evaluate((node) => (node as HTMLFormElement).reset());
  expect(await status.inputValue()).toBe('unchecked');
  await page.goto(base + '/workspace/appearance');
  await expect.poll(() => page.locator('.menu-button').isEnabled()).toBe(true);
  await page.getByLabel('配色预设', { exact: true }).selectOption('blue');
  await expect.poll(() => page.locator('.hue-output').innerText()).toBe('235°');
  await page.goto(base + '/workspace/media?usage=unused');
  expect(await page.getByLabel('使用情况', { exact: true }).inputValue()).toBe('unused');
  const mediaFields = await Promise.all([
    page.getByLabel('搜索图片', { exact: true }).boundingBox(),
    page.getByLabel('使用情况', { exact: true }).boundingBox()
  ]);
  expect(mediaFields[0]?.height).toBe(44);
  expect(mediaFields[1]?.height).toBe(44);
  expect(mediaFields[0]?.y).toBe(mediaFields[1]?.y);
  await page.setViewportSize({ width: 375, height: 812 });
  const mobileMedia = await Promise.all([
    page.getByLabel('搜索图片', { exact: true }).boundingBox(),
    page.getByLabel('使用情况', { exact: true }).boundingBox()
  ]);
  expect(mobileMedia[0]?.width).toBe(mobileMedia[1]?.width);
  expect(mobileMedia[0]?.x).toBe(mobileMedia[1]?.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const noJs = await browser.browser()!.newContext({ javaScriptEnabled: false });
  try {
    await noJs.addCookies(await browser.cookies());
    const serverPage = await noJs.newPage();
    await serverPage.goto(base + '/workspace/content?type=note');
    expect(await serverPage.locator('select[name="type"]').last().inputValue()).toBe('note');
  } finally {
    await noJs.close();
  }
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of ['settings', 'appearance']) {
    await page.goto(base + '/workspace/' + route);
    expect(await page.locator('.form-footer').evaluate((node) => getComputedStyle(node).display)).toBe('grid');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(errors).toEqual([]);
});
it('recovers a file selected before hydration instead of losing its validation feedback', async () => {
  const early = await browser.newPage();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  early.setDefaultTimeout(5000);
  await early.route('**/generated/client/app.js*', async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  try {
    await early.goto(base + '/workspace/import-export', { waitUntil: 'commit' });
    await early.locator('input[type="file"]').waitFor({ state: 'attached', timeout: 5000 });
    expect(await early.locator('.menu-button').isEnabled()).toBe(false);
    await early.locator('input[type="file"]').evaluate((node) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['invalid markdown extension'], 'early.txt', { type: 'text/plain' }));
      (node as HTMLInputElement).files = transfer.files;
      node.dispatchEvent(new Event('change', { bubbles: true }));
    });
    release();
    await expect.poll(() => early.locator('.menu-button').isEnabled()).toBe(true);
    expect(await early.getByRole('alert').innerText()).toContain('请选择 .md');
  } finally {
    release();
    await early.close();
  }
});
it('submits series and collection metadata without JavaScript while retaining members', async () => {
  const context = await browser.browser()!.newContext({ javaScriptEnabled: false });
  try {
    await context.addCookies(await browser.cookies());
    const serverPage = await context.newPage();
    const member = (await db.query("SELECT id FROM content_items WHERE type='note' LIMIT 1")).rows[0].id;
    for (const kind of ['series', 'collection']) {
      const id = randomUUID(),
        route = kind === 'series' ? 'series' : 'collections',
        label = kind === 'series' ? '系列' : '合集';
      await db.query("INSERT INTO series(id,name,description,status,kind) VALUES($1,$2,'原简介','draft',$3)", [
        id,
        `无脚本${label}`,
        kind
      ]);
      await db.query('INSERT INTO series_members(series_id,content_id,position) VALUES($1,$2,0)', [id, member]);
      await serverPage.goto(`${base}/workspace/${route}?edit=${id}`);
      const name = serverPage.getByRole('textbox', { name: `${label}名称`, exact: true });
      expect(await name.isEnabled()).toBe(true);
      await name.fill(`原生保存${label}`);
      await serverPage.getByRole('button', { name: `保存${label}`, exact: true }).click();
      await serverPage.waitForURL(`${base}/workspace/${route}`);
      expect((await db.query('SELECT name FROM series WHERE id=$1', [id])).rows[0].name).toBe(`原生保存${label}`);
      expect(
        (await db.query('SELECT content_id FROM series_members WHERE series_id=$1', [id])).rows.map(
          (row) => row.content_id
        )
      ).toEqual([member]);
    }
  } finally {
    await context.close();
  }
});
it('saves site identity and preserves settings when reauthentication is required', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/workspace/settings');
  await expect.poll(() => page.locator('.menu-button').isEnabled()).toBe(true);
  await page.getByLabel('站点名称', { exact: true }).fill('浏览器站点');
  await page.getByRole('button', { name: '保存站点设置', exact: true }).click();
  await page
    .getByText('站点设置已保存', { exact: true })
    .waitFor()
    .catch(async () => {
      throw new Error((await page.locator('body').innerText()) + ' SERVER ' + log);
    });
  await page.goto(base);
  expect(await page.getByRole('link', { name: '浏览器站点首页', exact: true }).count()).toBe(1);
  await db.query("UPDATE sessions SET reauthenticated_at=now()-interval '11 minutes'");
  await page.goto(base + '/workspace/settings');
  await expect.poll(() => page.locator('.menu-button').isEnabled()).toBe(true);
  await page.getByLabel('站点名称', { exact: true }).fill('保留输入');
  await page.getByRole('button', { name: '保存站点设置', exact: true }).click();
  await page.getByRole('alert').waitFor();
  expect(await page.getByLabel('站点名称', { exact: true }).inputValue()).toBe('保留输入');
});
