import { test, expect } from '@playwright/test';
import { DOMParser } from '@xmldom/xmldom';
import { startRegressionSite, readingCode, unsafeTitle } from '../helpers/regression-site';
import { accessiblePage, layoutAndFonts, loadLazyImages, modalKeyboard, tabOrder } from '../helpers/browser-gates';

let site: Awaited<ReturnType<typeof startRegressionSite>>;
test.beforeAll(async () => {
  site = await startRegressionSite();
});
test.afterAll(async () => {
  await site?.stop();
});
test.beforeEach(async ({ context, page }) => {
  const unexpected: string[] = [],
    errors: string[] = [];
  context.on('serviceworker', (worker) => errors.push('Unexpected service worker: ' + worker.url()));
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (
      url.protocol === 'data:' ||
      url.protocol === 'blob:' ||
      [site.publicOrigin, site.privateOrigin].includes(url.origin)
    )
      await route.continue();
    else {
      unexpected.push(url.origin + url.pathname);
      await route.abort('blockedbyclient');
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      if (
        test.info().title.includes('HTTP/browser isolation matrix') &&
        /^Failed to load resource: the server responded with a status of 404 \(Not Found\)$/.test(message.text())
      )
        return;
      errors.push(message.text());
    }
  });
  await test.info().attach('offline-origins', {
    body: JSON.stringify([site.publicOrigin, site.privateOrigin]),
    contentType: 'application/json'
  });
  // The afterEach assertions include late network requests and errors after the last interaction.
  test.info().annotations.push({ type: 'offline' });
  (page as typeof page & { regressionErrors: string[]; unexpectedRequests: string[] }).regressionErrors = errors;
  (page as typeof page & { unexpectedRequests: string[] }).unexpectedRequests = unexpected;
});
test.afterEach(async ({ page }) => {
  const recorded = page as typeof page & { regressionErrors: string[]; unexpectedRequests: string[] };
  expect(recorded.unexpectedRequests).toEqual([]);
  expect(recorded.regressionErrors).toEqual([]);
});

test('home resource budgets and concurrent post-load idle music initialization', async ({ page }, info) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.addInitScript(() => {
    const original = window.requestIdleCallback.bind(window);
    const recorded = window as Window & { regressionIdleStarts?: number[] };
    const starts: number[] = [];
    recorded.regressionIdleStarts = starts;
    window.requestIdleCallback = (callback, options) =>
      original((deadline) => {
        starts.push(performance.now());
        callback(deadline);
      }, options);
  });
  const response = await page.goto(site.publicOrigin + '/');
  expect(response?.headers()['link']).toBeUndefined();
  await expect(page.locator('.compact-copy strong')).toHaveText('静音样本 A');
  await page.locator('.music-player img').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const timing = await page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return {
      load: navigation.loadEventEnd,
      idle: (window as Window & { regressionIdleStarts?: number[] }).regressionIdleStarts ?? [],
      music: performance
        .getEntriesByType('resource')
        .filter((entry) => /\/api\/music\/playlists?(?:\?|$)/.test(entry.name))
        .map((entry) => ({
          name: new URL(entry.name).pathname,
          start: entry.startTime,
          end: (entry as PerformanceResourceTiming).responseEnd
        }))
    };
  });
  expect(timing.load).toBeGreaterThan(0);
  expect(timing.music).toHaveLength(2);
  expect(
    timing.idle.some((start) => start >= timing.load && start <= Math.min(...timing.music.map((entry) => entry.start)))
  ).toBe(true);
  for (const entry of timing.music) expect(entry.start).toBeGreaterThanOrEqual(timing.load);
  expect(Math.max(...timing.music.map((entry) => entry.start))).toBeLessThan(
    Math.min(...timing.music.map((entry) => entry.end))
  );
  const fonts = requests.filter((url) => new URL(url).pathname.endsWith('.woff2'));
  expect(fonts.length).toBeGreaterThan(0);
  expect(fonts.length).toBeLessThanOrEqual(5);
  expect(fonts.every((url) => new URL(url).origin === site.publicOrigin)).toBe(true);
  const cards = page.locator('.card-visual img');
  expect(await cards.count()).toBeGreaterThan(0);
  const covers = requests.filter((url) => url.includes('/content-assets/articles/') && url.includes('/cover.png'));
  if (info.project.name === 'mobile') {
    expect(covers).toEqual([]);
    for (const image of await cards.all()) {
      expect(await image.evaluate((element) => (element as HTMLImageElement).currentSrc)).toMatch(/^data:image/);
    }
  } else expect(covers.length).toBeGreaterThan(0);
  const imageUrl = await cards.first().getAttribute('src');
  expect(imageUrl).toMatch(/[?&]v=[a-f0-9]+/);
  const image = await page.request.get(site.publicOrigin + imageUrl);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe('image/webp');
  expect(image.headers()['cache-control']).toContain('immutable');
  const conditional = await page.request.get(site.publicOrigin + imageUrl, {
    headers: { 'if-none-match': image.headers()['etag'] }
  });
  expect(conditional.status()).toBe(304);
  expect(await conditional.body()).toHaveLength(0);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  console.log(
    JSON.stringify({
      viewport: info.project.name,
      woff2Requests: fonts.length,
      cardCoverRequests: covers.length,
      linkHeaders: 0,
      musicRequestsAfterIdle: timing.music.length
    })
  );
  await info.attach('budgets', {
    body: JSON.stringify({ fonts: fonts.length, cardCoverRequests: covers.length, ...timing }),
    contentType: 'application/json'
  });
});

test('home to article list, lazy responsive images, TOC and real clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.publicOrigin });
  await page.goto(site.publicOrigin + '/');
  const menu = page.getByRole('button', { name: '打开菜单' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: '文章', exact: true }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(site.publicOrigin + '/articles');
  await page
    .getByRole('link', { name: /本地阅读记录/ })
    .first()
    .click();
  await expect(page).toHaveURL(site.publicOrigin + '/articles/journey');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('本地阅读记录');
  const images = page.locator('#reading-body img');
  await expect(images).toHaveCount(6);
  for (const image of await images.all()) {
    await expect(image).toHaveAttribute('loading', 'lazy');
    await expect(image).toHaveAttribute('srcset', /w=360/);
  }
  await loadLazyImages(page, '#reading-body img');
  for (const image of await images.all()) {
    const response = await page.request.get(
      await image.evaluate((element) => (element as HTMLImageElement).currentSrc)
    );
    expect(response.headers()['content-type']).toBe('image/webp');
    expect(response.headers()['cache-control']).toContain('immutable');
  }
  const outline = page.locator('details.outline').filter({ visible: true }).first();
  if (!(await outline.evaluate((element) => (element as HTMLDetailsElement).open)))
    await outline.locator('summary').click();
  const anchor = outline.getByRole('link', { name: '阅读章节 4', exact: true });
  await anchor.click();
  await expect(anchor).toHaveAttribute('aria-current', 'location');
  await expect(page.locator('#reading-body h2').nth(3)).toBeInViewport();
  const copy = page.getByRole('button', { name: '复制代码', exact: true });
  await copy.click();
  await expect(page.getByRole('button', { name: '代码已复制', exact: true })).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe(readingCode);
  await accessiblePage(page);
  await layoutAndFonts(page);
});

test('article image preview opens by keyboard, traps focus and restores its trigger', async ({ page }) => {
  await page.goto(site.publicOrigin + '/articles/journey');
  const image = page.getByRole('button', { name: '放大图片：正文图片 1', exact: true });
  await image.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: '图片放大预览' });
  await modalKeyboard(page, dialog);
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('img')).toHaveAttribute('alt', '正文图片 2');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(image).toBeFocused();
});

test('skip links transfer keyboard navigation to the page content', async ({ page }) => {
  await page.goto(site.publicOrigin + '/articles/journey');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '跳到主要内容', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  expect(await page.getByRole('main').evaluate((element) => element.contains(document.activeElement))).toBe(true);
});

test('public navigation disclosures and theme dialog support keyboard dismissal and focus return', async ({
  page
}, info) => {
  await page.goto(site.publicOrigin + '/');
  await expect(page.locator('.compact-copy strong')).toHaveText('静音样本 A');
  const trigger =
    info.project.name === 'mobile'
      ? page.locator('button[aria-controls="mobile-menu"]')
      : page.getByRole('button', { name: '更多', exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  const menu = page.locator(info.project.name === 'mobile' ? '#mobile-menu' : '#more-links');
  await expect(menu.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  const color = page.getByRole('button', { name: '主题颜色', exact: true });
  await color.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: '主题与配色', exact: true });
  await modalKeyboard(page, dialog);
  await layoutAndFonts(page);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(color).toBeFocused();
});

test('search safely highlights literal markup and preserves special-character queries', async ({ page }, info) => {
  await page.goto(site.publicOrigin + '/search');
  await expect(page.locator('.compact-copy strong')).toHaveText('静音样本 A');
  const input = page.getByRole('searchbox', { name: '关键词' });
  if (info.project.name === 'desktop') await page.keyboard.press('/');
  else await input.click();
  await expect(input).toBeFocused();
  await input.fill('阅读');
  await input.press('Enter');
  await expect(page.locator('.search-results mark').first()).toHaveText('阅读');
  await page.locator('summary').filter({ hasText: '更多筛选' }).click();
  await page.getByLabel('文章', { exact: true }).check();
  await expect(page).toHaveURL(/type=article/);
  await expect(page.locator('.result-title')).toHaveCount(1);
  for (const query of ['特别', unsafeTitle, '<script>window.searchInjected=true</script>', '" & <> [ ] / 😀']) {
    await input.fill(query);
    await input.press('Enter');
    await expect(page).toHaveURL((url) => url.searchParams.get('q') === query);
    await expect(input).toHaveValue(query);
    expect(new URL(page.url()).searchParams.get('q')).toBe(query);
    await expect(page.locator('.search-results img, .search-results script')).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { searchInjected?: boolean }).searchInjected)).toBeUndefined();
    await layoutAndFonts(page);
  }
  await page.goto(site.publicOrigin + '/search?q=' + encodeURIComponent('特别'));
  await expect(page.locator('.result-title')).toHaveText(unsafeTitle);
  await expect(page.locator('.result-title mark')).toHaveText('特别');
  await accessiblePage(page);
});

test('music survives modal and playlist changes, persists preferences, and revalidates cover', async ({ page }) => {
  await page.goto(site.publicOrigin + '/');
  const opener = page.getByRole('button', { name: '展开播放器：静音样本 A', exact: true });
  await opener.waitFor();
  await page.getByRole('button', { name: '播放当前曲目', exact: true }).click();
  await expect
    .poll(() => page.locator('audio').evaluate((element) => (element as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0.2);
  await page.locator('audio').evaluate((element) => {
    element.dataset.identity = 'original';
    element.addEventListener('loadstart', () => {
      element.dataset.reloads = String(Number(element.dataset.reloads ?? 0) + 1);
    });
  });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: '音乐空间', exact: true });
  await modalKeyboard(page, dialog);
  const before = await page.locator('audio').evaluate((element) => ({
    src: (element as HTMLAudioElement).currentSrc,
    time: (element as HTMLAudioElement).currentTime
  }));
  await dialog.getByLabel('选择歌单').selectOption('reading');
  await expect(dialog.getByLabel('选择歌单')).toHaveValue('reading');
  await expect(dialog.getByText('正在切换歌单…')).toHaveCount(0);
  const after = await page.locator('audio').evaluate((element) => ({
    src: (element as HTMLAudioElement).currentSrc,
    time: (element as HTMLAudioElement).currentTime,
    paused: (element as HTMLAudioElement).paused,
    identity: element.dataset.identity,
    reloads: element.dataset.reloads
  }));
  expect(after).toMatchObject({ src: before.src, paused: false, identity: 'original' });
  expect(after.time).toBeGreaterThan(before.time);
  expect(after.reloads).toBeUndefined();
  await dialog.getByLabel('音量', { exact: true }).fill('0.32');
  await dialog.getByLabel('播放进度', { exact: true }).fill('12');
  await dialog.getByRole('button', { name: '暂停', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await page.reload();
  await page.getByRole('button', { name: '展开播放器：静音样本 A', exact: true }).click();
  await expect(dialog.getByLabel('选择歌单')).toHaveValue('reading');
  await expect(dialog.getByLabel('音量', { exact: true })).toHaveValue('0.32');
  const progress = Number(await dialog.getByLabel('播放进度', { exact: true }).inputValue());
  expect(progress).toBeGreaterThanOrEqual(12);
  expect(progress).toBeLessThan(14);
  expect(await page.locator('audio').evaluate((element) => (element as HTMLAudioElement).paused)).toBe(true);
  await dialog.getByRole('button', { name: '下一首', exact: true }).click();
  await expect(dialog.locator('.now-playing h3')).toHaveText('静音样本 B');
  const cover = await page.request.get(site.publicOrigin + '/api/music/cover/sample-a');
  expect(cover.status()).toBe(200);
  expect(cover.headers()['etag']).toBeTruthy();
  const cached = await page.request.get(site.publicOrigin + '/api/music/cover/sample-a', {
    headers: { 'if-none-match': cover.headers()['etag'] }
  });
  expect(cached.status()).toBe(304);
  expect(await cached.body()).toHaveLength(0);
  await layoutAndFonts(page);
});

test('public and anonymous private HTTP/browser isolation matrix', async ({ page, context }) => {
  const paths = [
    '/login',
    '/login/__data.json',
    '/workspace',
    '/workspace/operations',
    '/workspace/operations/__data.json',
    '/workspace/unknown',
    '/clippings',
    '/clippings/private',
    '/clippings-assets/private/assets/private.png'
  ];
  for (const path of paths) {
    for (const method of ['GET', 'HEAD']) {
      const response = await page.request.fetch(site.publicOrigin + path, { method, maxRedirects: 0 });
      expect(response.status(), `${method} ${path}`).toBe(404);
      expect(response.headers()['cache-control']).toBe('private, no-store');
      if (method === 'GET') expect(await response.text()).toBe('Not Found');
    }
    const response = await page.goto(site.publicOrigin + path);
    expect(response?.status(), path).toBe(404);
    expect(await page.locator('body').innerText()).toBe('Not Found');
  }
  await context.clearCookies();
  const privateAsset = await page.request.get(site.privateOrigin + '/clippings-assets/private/assets/private.png', {
    maxRedirects: 0
  });
  expect(privateAsset.status()).toBe(401);
  expect(privateAsset.headers()['cache-control']).toBe('private, no-store');
  await page.goto(site.privateOrigin + '/workspace');
  await expect(page).toHaveURL(site.privateOrigin + '/login?next=%2Fworkspace');
  await accessiblePage(page);
  await layoutAndFonts(page);
});

test('private login, content and media filters, modal focus, private image and logout', async ({ page }, info) => {
  await page.goto(site.privateOrigin + '/workspace');
  await page.getByLabel('站长密码').fill(site.credential);
  await page.getByRole('button', { name: '进入工作台' }).click();
  await expect(page).toHaveURL(site.privateOrigin + '/workspace');
  await expect(page.getByRole('heading', { name: '站点概览' })).toBeVisible();
  await expect(page.locator('.stat-card.warning strong')).toHaveText('3');
  await accessiblePage(page);
  await layoutAndFonts(page);
  const publicWorkspace = await page.request.get(site.publicOrigin + '/workspace', { maxRedirects: 0 });
  expect(publicWorkspace.status()).toBe(404);
  await page.getByRole('link', { name: '跳到工作台内容', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  expect(await page.getByRole('main').evaluate((element) => element.contains(document.activeElement))).toBe(true);
  const trigger = page.locator('.theme-trigger');
  await trigger.focus();
  await page.keyboard.press('Enter');
  const theme = page.getByRole('dialog', { name: '切换工作台主题与外观' });
  await modalKeyboard(page, theme);
  await layoutAndFonts(page);
  await page.keyboard.press('Escape');
  await expect(theme).not.toBeVisible();
  await expect(trigger).toBeFocused();
  if (info.project.name === 'mobile') {
    const menu = page.getByRole('button', { name: '打开工作台导航' });
    await menu.click();
    const drawer = page.getByRole('dialog', { name: '工作台导航', exact: true });
    await modalKeyboard(page, drawer);
    await page.keyboard.press('Escape');
    await expect(drawer).not.toBeVisible();
    await expect(menu).toBeFocused();
  }
  await page.goto(site.privateOrigin + '/workspace/operations');
  await page.getByRole('button', { name: /^媒体资源/ }).click();
  await expect(page.getByRole('button', { name: /^媒体资源/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByText('待优化位图', { exact: true }).click();
  await expect(page.getByText(/2400 × 1800 像素/).first()).toBeVisible();
  await page.getByRole('button', { name: /^站内链接/ }).click();
  await page.getByText('站内链接断链', { exact: true }).click();
  await expect(page.getByText(/目标内容不存在/).first()).toBeVisible();
  await page.getByRole('button', { name: /^发布状态/ }).click();
  await page.getByLabel('只显示有提示的类别').check();
  await expect(page.locator('.health-checks details')).not.toHaveCount(0);
  await accessiblePage(page);
  await layoutAndFonts(page);
  await page.goto(site.privateOrigin + '/clippings/private');
  await loadLazyImages(page);
  const image = page.getByRole('img', { name: '私有图片', exact: true });
  const url = await image.evaluate((element) => (element as HTMLImageElement).currentSrc);
  const asset = await page.request.get(url);
  expect(asset.status()).toBe(200);
  expect(asset.headers()['cache-control']).toBe('private, no-store');
  expect(asset.headers()['content-type']).toBe('image/webp');
  await page.goto(site.privateOrigin + '/workspace');
  if (info.project.name === 'mobile') await page.getByRole('button', { name: '打开工作台导航' }).click();
  await page.getByRole('button', { name: '退出', exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(site.privateOrigin + '/login');
  expect((await page.context().cookies()).some((cookie) => cookie.name === 'personal_site_session')).toBe(false);
  const denied = await page.request.get(url, { maxRedirects: 0 });
  expect(denied.status()).toBe(401);
  expect(denied.headers()['cache-control']).toBe('private, no-store');
});

test('RSS is well formed, public-only and links to real entries', async ({ request }) => {
  const response = await request.get(site.publicOrigin + '/rss.xml');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/rss+xml');
  const issues: string[] = [];
  const document = new DOMParser({
    onError: (level, message) => {
      issues.push(`${level}: ${message}`);
    }
  }).parseFromString(await response.text(), 'text/xml');
  expect(issues).toEqual([]);
  expect(document.documentElement?.nodeName).toBe('rss');
  expect(document.documentElement?.getAttribute('version')).toBe('2.0');
  const items = Array.from(document.getElementsByTagName('item'));
  expect(items.length).toBeGreaterThan(0);
  const titles = items.map((item) => item.getElementsByTagName('title')[0].textContent);
  expect(titles).toContain('本地阅读记录');
  expect(titles).not.toContain('不公开草稿');
  expect(titles).not.toContain('不公开排期');
  expect(titles).not.toContain('私有收藏样本');
  for (const item of items) {
    const link = item.getElementsByTagName('link')[0].textContent!;
    expect(new URL(link).origin).toBe(site.publicOrigin);
    expect((await request.get(link)).status()).toBe(200);
    expect(Number.isFinite(Date.parse(item.getElementsByTagName('pubDate')[0].textContent!))).toBe(true);
  }
});

const paths = [
  '/',
  '/articles',
  '/notes',
  '/notes/reference',
  '/projects',
  '/projects/offline',
  '/moments',
  '/tools',
  '/resources',
  '/tags',
  '/series',
  '/collections',
  '/updates',
  '/about',
  '/search'
];
for (const path of paths) {
  test(`public keyboard, landmarks, fonts, images and links: ${path}`, async ({ page }, info) => {
    const response = await page.goto(site.publicOrigin + path);
    expect(response?.status()).toBe(200);
    expect(response?.headers()['x-content-type-options']).toBe('nosniff');
    expect(response?.headers()['x-frame-options']).toBe('DENY');
    expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    await expect(page.locator('.compact-copy strong')).toHaveText('静音样本 A');
    await accessiblePage(page);
    await tabOrder(page);
    await loadLazyImages(page);
    await info.attach('layout-and-fonts', {
      body: JSON.stringify(await layoutAndFonts(page)),
      contentType: 'application/json'
    });
    const hrefs = await page
      .locator('a[href]')
      .evaluateAll((links) => [...new Set(links.map((link) => (link as HTMLAnchorElement).href))]);
    for (const href of hrefs) {
      const url = new URL(href);
      if (url.origin !== site.publicOrigin) continue;
      expect(url.pathname).not.toMatch(/^\/(login|workspace|clippings)/);
      if (url.pathname === path && url.hash) {
        expect(
          await page.locator(`[id=${JSON.stringify(decodeURIComponent(url.hash.slice(1)))}]`).count()
        ).toBeGreaterThan(0);
      } else {
        const linked = await page.request.head(url.href, { maxRedirects: 0 });
        expect(linked.status(), url.pathname).toBe(200);
      }
    }
    expect(await page.locator('body').innerText()).not.toMatch(/不公开草稿|不公开排期/);
  });
}
