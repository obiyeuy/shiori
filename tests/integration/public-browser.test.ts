import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, it, expect } from 'vitest';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';
let db: Pool, server: ChildProcess, browser: BrowserContext, page: Page, publish: PublicationService, id: string;
const base = 'http://127.0.0.1:5202',
  evidence = resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification/public-browser', 'screenshots');
const clientErrors: string[] = [];
let log = '';
beforeAll(async () => {
  db = await testDatabase();
  const repo = new ContentRepository(db);
  publish = new PublicationService(db);
  id = await repo.createContent('article');
  await repo.saveDraft(
    id,
    {
      title: '公开浏览测试',
      slug: 'browser-old',
      body: '# 公开正文\n\n关键词紫杉\n\n| 表格 | 内容 |\n| --- | --- |\n| 中文 | 正文 |',
      commentsEnabled: true
    },
    0
  );
  await publish.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await repo.saveDraft(id, { slug: 'browser-new' }, 1);
  await publish.publishNow(id, { key: randomUUID(), revision: 2, expectedScheduleRevision: null });
  for (const fixture of [
    { title: '有封面文章', slug: 'local-demo-0', summary: '用完整宽度阅读标题、摘要与标签。', body: '正文' },
    { title: '无封面文章', slug: 'no-cover-layout', summary: '没有封面时，文字应使用整行空间。', body: '正文' },
    { title: '中文图表', slug: 'mermaid-font', body: '```mermaid\nflowchart LR\n A[中文起点] --> B[中文终点]\n```' }
  ]) {
    const content = await repo.createContent('article');
    await repo.saveDraft(content, fixture, 0);
    await publish.publishNow(content, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  }
  const tool = await repo.createContent('tool');
  await repo.saveDraft(
    tool,
    {
      title: '目录浏览器工具',
      slug: 'browser-directory-tool',
      description: '验证独立外链入口',
      toolStatus: 'available',
      toolUrl: 'https://example.com/browser-tool'
    },
    0
  );
  await publish.publishNow(tool, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await mkdir(evidence, { recursive: true });
  const root = process.env.SITE_VERIFY_ROOT ? resolve(process.env.SITE_VERIFY_ROOT, 'public-browser') : undefined;
  if (root) await mkdir(root, { recursive: true });
  server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5202', '--strictPort'],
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
      if ((await fetch(base)).ok) break;
    } catch {
      /* startup */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  await mkdir('.local/browser-profiles', { recursive: true });
  browser = await chromium.launchPersistentContext(`.local/browser-profiles/p2-${randomUUID()}`, {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    viewport: { width: 1440, height: 1000 }
  });
  page = await browser.newPage();
  page.on('pageerror', (error) => clientErrors.push(error.message));
}, 60000);
afterAll(async () => {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((r) => server.once('exit', () => r()));
  }
  await db?.end();
});
it('serves public pages, canonical pagination, aliases and private isolation', async () => {
  await page.goto(base);
  expect(
    await page
      .getByRole('navigation', { name: '主要导航' })
      .getByRole('link', { name: '工具', exact: true })
      .getAttribute('href')
  ).toBe('/tools');
  for (const route of [
    '/articles',
    '/notes',
    '/moments',
    '/projects',
    '/tools',
    '/resources',
    '/about',
    '/privacy',
    '/tags',
    '/series',
    '/updates'
  ])
    expect((await fetch(base + route)).status, route).toBe(200);
  const redirect = await fetch(base + '/articles/browser-old', { redirect: 'manual' });
  expect(redirect.status).toBe(308);
  expect(redirect.headers.get('location')).toBe('/articles/browser-new');
  await page.goto(base + '/tools');
  expect(await page.locator('.directory-link').filter({ hasText: '目录浏览器工具' }).getAttribute('href')).toBe(
    '/tools/browser-directory-tool'
  );
  const external = page.getByRole('link', { name: /打开工具/ });
  expect(await external.getAttribute('href')).toBe('https://example.com/browser-tool');
  expect(await external.getAttribute('rel')).toContain('noopener');
  await page.goto(base + '/articles?page=2');
  expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toBe(base + '/articles?page=2');
  expect((await fetch(base + '/articles?page=-1')).status).toBe(400);
  await page.goto(base + '/articles/browser-new');
  await page.getByText('评论尚未配置。', { exact: true }).waitFor();
  expect(await page.locator('script[src*="giscus"]').count()).toBe(0);
  expect(clientErrors).toEqual([]);
});
it('keeps article copy wide on desktop and places its cover first on mobile', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/articles');
  const covered = page
    .locator('.article-link')
    .filter({ has: page.getByRole('heading', { name: '有封面文章', exact: true }) });
  const plain = page
    .locator('.article-link')
    .filter({ has: page.getByRole('heading', { name: '无封面文章', exact: true }) });
  await covered.locator('img').evaluate(async (image) => {
    await (image as HTMLImageElement).decode();
  });
  const copy = await covered.locator('.article-copy').boundingBox(),
    cover = await covered.locator('img').boundingBox();
  expect(copy!.width).toBeGreaterThan(cover!.width * 2);
  expect(copy!.x + copy!.width).toBeLessThanOrEqual(cover!.x);
  const plainBox = await plain.boundingBox(),
    plainCopy = await plain.locator('.article-copy').boundingBox();
  expect(plainCopy!.width).toBeGreaterThan(plainBox!.width - 2);
  await page.screenshot({ path: resolve(evidence, 'articles-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 375, height: 900 });
  const mobileCopy = await covered.locator('.article-copy').boundingBox(),
    mobileCover = await covered.locator('img').boundingBox();
  expect(mobileCover!.y + mobileCover!.height).toBeLessThanOrEqual(mobileCopy!.y);
  expect(mobileCopy!.width).toBeGreaterThan(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: resolve(evidence, 'articles-mobile.png'), fullPage: true });
  await page.route('**/images/anime-demo-covers/summer-rooftop.webp', (route) => route.abort());
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await expect.poll(() => covered.locator('img').count()).toBe(0);
  expect((await covered.locator('.article-copy').boundingBox())!.width).toBeGreaterThan(
    (await covered.boundingBox())!.width - 2
  );
  await page.unroute('**/images/anime-demo-covers/summer-rooftop.webp');
});
it('renders Mermaid labels with the local Chinese serif font at desktop and mobile sizes', async () => {
  await page.goto(base + '/articles/mermaid-font');
  const label = page.locator('.mermaid-block svg text').filter({ hasText: '中文起点' }).first();
  await label.waitFor();
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => document.fonts.ready);
    const font = await label.evaluate((element) => getComputedStyle(element).fontFamily);
    expect(font).toContain('LXGW WenKai');
    expect(font).not.toMatch(/sans-serif|trebuchet|arial/i);
    expect(await page.evaluate(() => document.fonts.check('16px "LXGW WenKai"'))).toBe(true);
    await page.screenshot({ path: resolve(evidence, `mermaid-${width}.png`), fullPage: true });
  }
  expect(clientErrors).toEqual([]);
});
it('restores search filters on back and remains readable at 320px, dark theme and 200% text', async () => {
  await page.goto(base + '/search?q=紫杉&type=article');
  await page.getByRole('link', { name: '公开浏览测试', exact: true }).click();
  await page.waitForURL('**/articles/browser-new');
  await page.goBack();
  expect(await page.getByLabel('关键词').inputValue()).toBe('紫杉');
  expect(await page.getByLabel('文章', { exact: true }).isChecked()).toBe(true);
  expect(await page.locator('meta[name="robots"]').getAttribute('content')).toBe('noindex,follow');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: '当前：跟随系统；点击切换为浅色', exact: true }).click();
  await page.getByRole('button', { name: '当前：浅色；点击切换为深色', exact: true }).click();
  expect(await page.locator('html').getAttribute('data-theme')).toBe('dark');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${evidence}/public-search-mobile.png`, fullPage: true });
  await page.goto(base);
  await page.keyboard.press('Tab');
  expect(await page.getByRole('link', { name: '跳到主要内容' }).evaluate((e) => e === document.activeElement)).toBe(
    true
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: '当前：深色；点击切换为跟随系统', exact: true }).click();
  await page.getByRole('button', { name: '当前：跟随系统；点击切换为浅色', exact: true }).click();
  await page.screenshot({ path: `${evidence}/public-home-desktop.png`, fullPage: true });
});
it('resets the loaded discussion when navigating between two public articles', async () => {
  const repo = new ContentRepository(db);
  const first = await repo.createContent('article');
  await repo.saveDraft(
    first,
    { title: '第一篇讨论', slug: 'first-discussion', body: '正文', commentsEnabled: true },
    0
  );
  await publish.publishNow(first, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  const next = await repo.createContent('article');
  await repo.saveDraft(
    next,
    { title: '第二篇讨论', slug: 'second-discussion', body: '正文', commentsEnabled: true },
    0
  );
  await publish.publishNow(next, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await db.query(
    "INSERT INTO site_settings(key,value) VALUES('giscus',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [{ enabled: true, repo: 'test-owner/test-repo', repoId: 'R_test', categoryId: 'DIC_test' }]
  );
  await page.route('https://giscus.app/client.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `(()=>{const script=document.currentScript;const frame=document.createElement('iframe');frame.setAttribute('data-discussion',script.dataset.term);script.parentNode.append(frame);})();`
    })
  );
  await page.goto(base + '/articles/first-discussion');
  await page.getByRole('button', { name: '加载评论', exact: true }).click();
  await page.locator('iframe[data-discussion]').waitFor();
  expect(await page.locator('iframe[data-discussion]').getAttribute('data-discussion')).toBe(first);
  await page.getByRole('link', { name: '第二篇讨论', exact: true }).click();
  await page.waitForURL('**/second-discussion');
  expect(await page.locator('iframe[data-discussion]').count()).toBe(0);
  await page.getByRole('button', { name: '加载评论', exact: true }).click();
  await page.locator('iframe[data-discussion]').waitFor();
  expect(await page.locator('iframe[data-discussion]').getAttribute('data-discussion')).toBe(next);
  await page.unroute('https://giscus.app/client.js');
});
it('loads Giscus only after an explicit click and distinguishes a third-party error', async () => {
  await db.query(
    "INSERT INTO site_settings(key,value) VALUES('giscus',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [{ enabled: true, repo: 'test-owner/test-repo', repoId: 'R_test', categoryId: 'DIC_test' }]
  );
  let requests = 0;
  await page.route('https://giscus.app/**', async (route) => {
    requests++;
    await route.abort();
  });
  await page.goto(base + '/articles/browser-new');
  await page
    .getByRole('button', { name: '加载评论', exact: true })
    .waitFor({ timeout: 5000 })
    .catch(async () => {
      throw new Error('Giscus button: ' + (await page.locator('body').innerText()) + ' ' + log);
    });
  expect(requests).toBe(0);
  await page.getByRole('button', { name: '加载评论', exact: true }).click();
  await page
    .getByText('评论暂时无法加载。', { exact: true })
    .waitFor({ timeout: 5000 })
    .catch(async () => {
      throw new Error('Giscus requests ' + requests + ' ' + (await page.locator('body').innerText()));
    });
  expect(requests).toBe(1);
  const current = (await db.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0]
    .public_version_id;
  await publish.withdrawPublication(id, {
    key: randomUUID(),
    expectedPublicVersionId: current,
    expectedScheduleRevision: null
  });
  expect((await fetch(base + '/articles/browser-new')).status).toBe(404);
  expect((await fetch(base + '/articles/browser-old')).status).toBe(404);
  expect(await (await fetch(base + '/rss.xml')).text()).not.toContain('公开浏览测试');
  expect(await (await fetch(base + '/sitemap.xml')).text()).not.toContain('browser-new');
  expect(clientErrors).toEqual([]);
});

it('gives search a usable query row and keeps the query when clearing filters', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/search?q=紫杉&type=article');
  const input = page.getByLabel('关键词');
  const box = await input.boundingBox();
  expect(box!.width).toBeGreaterThan(300);
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/search' && url.search === '?q=%E7%B4%AB%E6%9D%89'),
    page.getByRole('link', { name: '清除筛选，保留关键词' }).click()
  ]);
  expect(await input.inputValue()).toBe('紫杉');
  await page.locator('summary').filter({ hasText: '更多筛选' }).click();
  expect(await page.getByLabel('文章', { exact: true }).isChecked()).toBe(false);
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
it('renders one series title and labels its manually ordered reading list', async () => {
  const seriesId = randomUUID();
  const repo = new ContentRepository(db);
  const article = await repo.createContent('note');
  await repo.saveDraft(article, { title: '系列公开笔记', slug: 'ordered-series-note', body: '正文' }, 0);
  await publish.publishNow(article, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await db.query("INSERT INTO series(id,name,description,status) VALUES($1,'阅读系列','从概念到实践','public')", [
    seriesId
  ]);
  await db.query('INSERT INTO series_members(series_id,content_id,position) VALUES($1,$2,0)', [seriesId, article]);
  await page.goto(base + '/series/' + seriesId);
  expect(await page.locator('h1').count()).toBe(1);
  expect(await page.locator('h1').innerText()).toBe('阅读系列');
  await page.getByRole('list', { name: '按系列阅读顺序', exact: true }).waitFor();
  await page.getByRole('link', { name: '全部系列' }).click();
  await page.waitForURL('**/series');
  await page.getByText('从概念到实践', { exact: true }).waitFor();
});

it('shows a game entrance before opening the standalone game', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/games');
  expect(await page.getByRole('grid').count()).toBe(0);
  const entry = page.getByRole('link', { name: /进入 2048/ });
  expect(await entry.getAttribute('href')).toBe('/games/2048');
  await entry.click();
  await page.getByRole('grid', { name: '4 行 4 列游戏棋盘' }).waitFor();
  expect(await page.getByRole('navigation', { name: '主要导航' }).count()).toBe(0);
  expect(await page.getByRole('link', { name: '返回小游戏' }).getAttribute('href')).toBe('/games');
  await page.getByRole('button', { name: '向左移动' }).click();
  expect(await page.getByRole('gridcell').count()).toBe(16);
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(clientErrors).toEqual([]);
});

it('supports WASD moves while leaving browser shortcuts alone', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/games/2048');
  for (const fixture of [
    { board: [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], keys: ['a', 'D'] },
    { board: [2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], keys: ['w', 'S'] }
  ]) {
    await page.evaluate(
      (board) => localStorage.setItem('public-tool-2048', JSON.stringify({ board, score: 0, won: false })),
      fixture.board
    );
    await page.reload();
    const score = page.locator('.scores strong').first();
    await expect
      .poll(() =>
        page.getByRole('gridcell').evaluateAll((cells) => cells.filter((cell) => cell.textContent?.trim()).length)
      )
      .toBe(2);
    await expect.poll(() => score.innerText()).toBe('0');
    const before = await page.getByRole('gridcell').allTextContents();
    await page.keyboard.press('Control+a');
    expect(await page.getByRole('gridcell').allTextContents()).toEqual(before);
    for (const key of fixture.keys) {
      await page.getByRole('grid').focus();
      await page.keyboard.press(key);
      await expect.poll(() => score.innerText()).toBe('4');
      await page.getByRole('button', { name: '撤销一步' }).click();
      await expect.poll(() => score.innerText()).toBe('0');
    }
  }
  expect(clientErrors).toEqual([]);
});

it('plays, pauses, restarts and remembers the runner record', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/games');
  await page.getByRole('link', { name: '进入 逐风', exact: true }).click();
  await page.getByRole('button', { name: '开始逐风', exact: true }).waitFor();
  await expect.poll(() => page.getByRole('button', { name: '开始逐风', exact: true }).isEnabled()).toBe(true);
  expect(await page.getByRole('navigation', { name: '主要导航' }).count()).toBe(0);
  await page.keyboard.press('Space');
  await expect.poll(() => page.locator('.scores strong').first().innerText()).not.toBe('0000');
  await page.keyboard.press('p');
  await page.getByRole('button', { name: '继续奔跑', exact: true }).first().waitFor();
  const pausedScore = await page.locator('.scores strong').first().innerText();
  await page.waitForTimeout(200);
  expect(await page.locator('.scores strong').first().innerText()).toBe(pausedScore);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: '暂停游戏', exact: true }).waitFor();
  await page.getByRole('button', { name: '重新奔跑', exact: true }).waitFor({ timeout: 10000 });
  const record = await page.locator('.scores strong').last().innerText();
  expect(Number(record)).toBeGreaterThan(0);
  await page.getByRole('button', { name: '重新奔跑', exact: true }).click();
  await page.getByRole('button', { name: '轻触画面跳跃', exact: true }).waitFor();
  await page.reload();
  await expect.poll(() => page.locator('.scores strong').last().innerText()).toBe(record);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.getByRole('button', { name: '开始奔跑', exact: true }).click();
  await page.getByRole('button', { name: '轻触画面跳跃', exact: true }).waitFor();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(clientErrors).toEqual([]);
});

it('offers one Termix gateway without duplicating legacy services or manual status', async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  await db.query(
    "INSERT INTO service_links(id,name,url,status,is_public,public_name,public_description,public_url,public_category) VALUES($1,'内部音乐','http://10.0.0.1','available',true,'音乐空间','收藏的音乐','http://music.example.test:4533','音乐'),($2,'内部 Termix','http://10.0.0.2:8080','unchecked',true,'Termix','服务入口、运行状态和备份统一在 Termix 管理。','http://100.127.175.51:8080/','运维'),($3,'内部草稿','http://10.0.0.3','unchecked',false,NULL,'',NULL,'其他')",
    ids
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/services');
  await expect.poll(() => page.locator('.service-card').count()).toBe(1);
  const gateway = page.getByRole('link', { name: '打开 Termix（在新窗口打开）', exact: true });
  expect(await gateway.getAttribute('href')).toBe('http://100.127.175.51:8080/');
  expect(await gateway.getAttribute('target')).toBe('_blank');
  expect(await gateway.getAttribute('rel')).toContain('noopener');
  expect(await gateway.getAttribute('rel')).toContain('noreferrer');
  expect(await page.getByText('内部草稿').count()).toBe(0);
  expect(await page.locator('.public-services').getByText('音乐空间', { exact: true }).count()).toBe(0);
  expect(await page.getByRole('searchbox', { name: '搜索服务' }).count()).toBe(0);
  expect(await page.getByRole('group', { name: '服务分类' }).count()).toBe(0);
  expect(await page.locator('.ui-status').count()).toBe(0);
  expect(await page.locator('.public-services').innerText()).toContain('Tailscale');
  const response = await fetch(base + '/services');
  const html = await response.text();
  expect(html).not.toContain('music.example.test');
  expect(html).not.toContain('10.0.0.');
  await gateway.focus();
  expect(await gateway.evaluate((element) => getComputedStyle(element).outlineWidth)).not.toBe('0px');
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(
    await page
      .getByRole('navigation', { name: '内容分类' })
      .getByRole('link', { name: '服务', exact: true })
      .isVisible()
  ).toBe(true);
  await page.getByRole('button', { name: '打开菜单' }).click();
  const menu = page.getByRole('navigation', { name: '移动端导航' });
  const menuBox = await menu.boundingBox();
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(900);
  const login = menu.getByRole('link', { name: '登录', exact: true });
  await login.scrollIntoViewIfNeeded();
  const loginBox = await login.boundingBox();
  expect(loginBox!.y + loginBox!.height).toBeLessThanOrEqual(900);
  await page.getByRole('button', { name: '关闭菜单' }).click();
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  const descriptionContrast = await page.locator('.service-description').evaluateAll((elements) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d')!;
    function luminance(color: string) {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const rgb = Array.from(context.getImageData(0, 0, 1, 1).data)
        .slice(0, 3)
        .map((value) => {
          const c = value / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    }
    return elements.map((element) => {
      const foreground = luminance(getComputedStyle(element).color),
        background = luminance(getComputedStyle(element.closest('.service-card')!).backgroundColor);
      return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    });
  });
  for (const contrast of descriptionContrast) expect(contrast).toBeGreaterThanOrEqual(4.5);
});

it('keeps fixed navigation readable when the scene reaches the content', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/services');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.sceneBackground)).toBe('true');
  await page.evaluate(() =>
    window.scrollTo({ top: document.querySelector('.scene')!.getBoundingClientRect().height - 50, behavior: 'instant' })
  );
  await expect
    .poll(() => page.locator('.site-header').getAttribute('class'))
    .not.toContain('over-scene')
    .catch(async (error) => {
      throw new Error(
        String(error) +
          ' ' +
          JSON.stringify(
            await page.evaluate(() => ({
              scrollY,
              sceneHeight: document.querySelector('.scene')!.getBoundingClientRect().height,
              sceneBottom: document.querySelector('.scene')!.getBoundingClientRect().bottom,
              wrapperHeight: document.querySelector('.scene')!.parentElement!.getBoundingClientRect().height,
              shoreHeight: document.querySelector('.shore')!.getBoundingClientRect().height,
              hydrated: document.documentElement.dataset.sceneBackground
            }))
          )
      );
    });
});
