import { test, expect, type Page } from '@playwright/test';
import { startHealthSite } from '../helpers/health-site';

let site: Awaited<ReturnType<typeof startHealthSite>>;
test.beforeAll(async () => {
  site = await startHealthSite();
});
test.afterAll(async () => {
  await site?.stop();
});
test.beforeEach(async ({ context }) => {
  // This content fixture has no music upstream; keep the player idle with empty local catalogs.
  await context.route(site.origin + '/api/music/playlists', (route) => route.fulfill({ json: { playlists: [] } }));
  await context.route(site.origin + '/api/music/playlist', (route) => route.fulfill({ json: { items: [] } }));
});

async function inspectLayoutAndFonts(page: Page) {
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => {}))
    );
    await document.fonts.ready;
  });
  const layout = await page.evaluate(() => {
    const elements = [...document.body.querySelectorAll<HTMLElement>('*')].filter(
      (element) =>
        element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
        [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && /\p{Script=Han}/u.test(node.textContent ?? '')
        )
    );
    elements.forEach((element) => element.setAttribute('data-font-probe', ''));
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      probes: elements.length,
      families: elements.map((element) => getComputedStyle(element).fontFamily)
    };
  });
  expect(layout.overflow).toBe(false);
  expect(layout.probes).toBeGreaterThan(10);
  for (const family of layout.families) {
    expect(family).toContain('LXGW WenKai');
    expect(family).not.toMatch(/Noto Sans|PingFang|Microsoft YaHei|Heiti/i);
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-font-probe]' });
    for (const nodeId of nodeIds) {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      expect(fonts.some((font) => font.isCustomFont && font.familyName.includes('LXGW WenKai'))).toBe(true);
      expect(fonts.filter((font) => !font.isCustomFont)).toEqual([]);
    }
  } finally {
    await cdp.detach();
  }
  return layout;
}

test('private health panel filters real findings with local fonts and no viewport overflow', async ({
  page
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const authorities: Record<string, string>[] = [
    { host: 'public.invalid' },
    { host: 'public.invalid', 'x-forwarded-host': new URL(site.origin).host }
  ];
  for (const path of ['/workspace/operations', '/workspace/operations/__data.json']) {
    for (const headers of authorities) {
      const forbidden = await page.request.get(site.origin + path, { headers, maxRedirects: 0 });
      expect(forbidden.status()).toBe(404);
      expect(forbidden.headers()['cache-control']).toBe('private, no-store');
      expect(await forbidden.text()).toBe('Not Found');
    }
  }
  const anonymous = await page.request.get(site.origin + '/workspace/operations', { maxRedirects: 0 });
  expect(anonymous.status()).toBe(303);
  expect(anonymous.headers()['cache-control']).toBe('private, no-store');
  const anonymousHead = await page.request.head(site.origin + '/workspace/operations');
  expect(anonymousHead.status()).toBe(401);
  await page
    .context()
    .addCookies([
      { name: 'personal_site_session', value: site.token, url: site.origin, httpOnly: true, sameSite: 'Lax' }
    ]);
  const response = await page.goto(site.origin + '/workspace/operations');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['cache-control']).toBe('private, no-store');
  const mutation = await page.request.post(site.origin + '/workspace/operations', { maxRedirects: 0 });
  expect(mutation.status()).toBe(403);
  expect(mutation.headers()['cache-control']).toBe('private, no-store');
  await expect(page.getByRole('heading', { name: '内容健康体检' })).toBeVisible();
  await page.getByRole('button', { name: /^媒体资源/ }).click();
  await expect(page.getByRole('button', { name: /^媒体资源/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.health-checks details')).toHaveCount(4);
  await page.getByText('待优化位图', { exact: true }).click();
  await expect(page.getByText(/2400 × 1800 像素/)).toBeVisible();
  await expect(page.getByText(/建议宽度 ≤ 1600px/)).toBeVisible();
  await page.getByText('疑似孤儿资源', { exact: true }).click();
  await expect(page.getByText(/unreferenced-resource/)).toBeVisible();
  await page.getByRole('button', { name: /^站内链接/ }).click();
  await expect(page.locator('.health-checks details')).toHaveCount(1);
  await page.getByText('站内链接断链', { exact: true }).click();
  await expect(page.getByText(/目标标题锚点不存在/)).toBeVisible();
  await page.getByRole('button', { name: /^文头规范/ }).click();
  await page.getByLabel('只显示有提示的类别').check();
  await expect(page.locator('.health-checks details')).toHaveCount(1);
  await expect(page.getByText('未显式标记 draft', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^发布状态/ }).click();
  await expect(page.locator('.health-checks details')).toHaveCount(2);
  await page.getByRole('button', { name: /^全部/ }).click();
  await page.getByLabel('只显示有提示的类别').uncheck();
  await page.evaluate(() => {
    document.querySelectorAll<HTMLDetailsElement>('.health-checks details').forEach((details) => {
      details.open = true;
    });
  });
  const layout = await inspectLayoutAndFonts(page);
  await page.locator('.content-health').screenshot({ path: testInfo.outputPath('health-panel.png') });
  expect(await page.content()).not.toContain(site.root);
  expect(await page.content()).not.toContain(site.token);
  await testInfo.attach('layout-and-fonts', { body: JSON.stringify(layout), contentType: 'application/json' });
  expect(errors).toEqual([]);
});

test('public titles, metadata, tags and navigation use local WenKai without errors or overflow', async ({
  page
}, testInfo) => {
  const errors: string[] = [],
    fontUrls: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (response.url().includes('/fonts/wenkai-v2/')) fontUrls.push(response.url());
  });
  for (const path of ['/', '/notes/target', '/articles/health']) {
    expect((await page.goto(site.origin + path))?.status()).toBe(200);
    await expect(page.locator('.compact-copy strong')).toHaveText('听一首喜欢的歌');
    const layout = await inspectLayoutAndFonts(page);
    await testInfo.attach('public-layout-' + (path.split('/').pop() || 'home'), {
      body: JSON.stringify({ path, ...layout }),
      contentType: 'application/json'
    });
    expect(
      await page.evaluate(() => (window as Window & { untrustedMarkup?: boolean }).untrustedMarkup)
    ).toBeUndefined();
  }
  expect(fontUrls.length).toBeGreaterThan(0);
  expect(fontUrls.every((url) => url.startsWith(site.origin + '/fonts/wenkai-v2/'))).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('public-article.png'), fullPage: true });
  expect(errors).toEqual([]);
});
