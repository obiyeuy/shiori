import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { cpus } from 'node:os';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { testDatabase } from '../tests/helpers/database.js';
import { ContentRepository } from '../src/lib/server/content/repository.js';
import { PublicationService } from '../src/lib/server/publish/service.js';
const root = process.env.SITE_VERIFY_ROOT;
if (!root) throw new Error('retained verification required');
const output = resolve(root, 'acceptance', randomUUID());
await mkdir(output, { recursive: true, mode: 0o700 });
console.log('Retained acceptance output:', output);
const db = await testDatabase(),
  repo = new ContentRepository(db),
  pub = new PublicationService(db);
const base = 'http://127.0.0.1:5204';
let server: ChildProcess | undefined, browser: BrowserContext | undefined;
let log = '';
const failures: string[] = [];
const results: unknown[] = [];
const palettes = new Map<number, { light?: string; dark?: string }>();
async function selectTheme(page: Page, theme: string) {
  const control = page.getByRole('button', { name: /^当前：.+；点击切换为/ });
  await control.waitFor();
  for (let attempt = 0; attempt < 3; attempt++) {
    if ((await page.locator('html').getAttribute('data-theme')) === theme) return;
    await control.click();
  }
  if ((await page.locator('html').getAttribute('data-theme')) !== theme)
    throw new Error(`Theme cycle did not reach ${theme}`);
}
try {
  const featured: string[] = [],
    projects: string[] = [];
  for (let i = 0; i < 12; i++) {
    const type = i < 6 ? (i % 2 ? 'note' : 'article') : i < 9 ? 'project' : 'tool';
    const id = await repo.createContent(type);
    const title = i === 0 ? '长标题验证：'.repeat(12) : `${type} ${i}`;
    await repo.saveDraft(
      id,
      {
        title,
        slug: `acceptance-${i}`,
        body: '中文长文与公开内容。\n\n' + '可读正文 English text。 '.repeat(40),
        ...(type === 'project' ? { description: '作品说明', projectStatus: 'completed' as const } : {}),
        ...(type === 'tool'
          ? { description: '工具用途', toolStatus: 'unavailable' as const, unavailableReason: '维护中' }
          : {})
      },
      0
    );
    await pub.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
    if (i < 3) featured.push(id);
    if (type === 'project') projects.push(id);
  }
  for (const [key, value] of [
    ['featured-content', featured],
    ['home-projects', projects]
  ])
    await db.query('INSERT INTO site_settings(key,value) VALUES($1,$2)', [key, JSON.stringify(value)]);
  server = spawn(process.execPath, [resolve(root, 'app/index.js')], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '5204',
      ORIGIN: base,
      PUBLIC_SITE_URL: base,
      NODE_ENV: 'production',
      PGOPTIONS: db.options.options
    },
    stdio: 'pipe'
  });
  server.stdout?.on('data', (x) => {
    log += x;
  });
  server.stderr?.on('data', (x) => {
    log += x;
  });
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(log);
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* startup */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launchPersistentContext(resolve(output, 'profile'), {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1
  });
  const page = await browser.newPage();
  page.on('pageerror', (e) => failures.push('client: ' + e.message));
  for (const width of [320, 375, 768, 1099, 1100, 1440])
    for (const theme of ['light', 'dark', 'system']) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await page.goto(base);
      await selectTheme(page, theme);
      await page.screenshot({ path: resolve(output, `home-${width}-${theme}.png`), fullPage: true });
      const metrics = await page.evaluate(() => {
        const probe = document.createElement('div');
        probe.style.backgroundColor = 'var(--canvas)';
        document.body.append(probe);
        const canvasColor = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          mode: document.documentElement.dataset.theme,
          colorScheme: getComputedStyle(document.documentElement).colorScheme,
          canvas: getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim(),
          canvasColor,
          background: getComputedStyle(document.body).backgroundColor,
          overflow: document.documentElement.scrollWidth > innerWidth,
          h1: document.querySelectorAll('h1').length,
          main: document.querySelectorAll('main').length,
          links: Array.from(document.querySelectorAll('a')).filter(
            (a) => !a.textContent?.trim() && !a.getAttribute('aria-label')
          ).length,
          unnamedButtons: Array.from(document.querySelectorAll('button')).filter(
            (a) => !a.textContent?.trim() && !a.getAttribute('aria-label')
          ).length,
          sections: Array.from(document.querySelectorAll('main h2')).map((h) => h.textContent)
        };
      });
      const palette = palettes.get(width) ?? {};
      if (theme === 'light' || theme === 'dark') palette[theme] = metrics.background;
      palettes.set(width, palette);
      if (
        metrics.mode !== theme ||
        metrics.colorScheme !== (theme === 'light' ? 'light' : 'dark') ||
        !metrics.canvas ||
        metrics.background !== metrics.canvasColor ||
        (theme === 'dark' && palette.light === palette.dark) ||
        (theme === 'system' && metrics.background !== palette.dark)
      )
        failures.push(`theme background ${width} ${theme}: ${JSON.stringify(metrics)}`);
      if (metrics.overflow || metrics.h1 !== 1 || metrics.main !== 1 || metrics.links || metrics.unnamedButtons)
        failures.push(`layout ${width} ${theme}: ${JSON.stringify(metrics)}`);
      results.push({ width, theme, ...metrics });
    }
  const performanceResults = [];
  const cdp = await browser.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 200000,
    uploadThroughput: 93750
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    const metrics = { lcp: 0, cls: 0, events: [] as number[] };
    (window as unknown as { acceptanceMetrics: typeof metrics }).acceptanceMetrics = metrics;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) metrics.lcp = entry.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[])
        if (!entry.hadRecentInput) metrics.cls += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) metrics.events.push(entry.duration);
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
  for (let run = 0; run < 3; run++) {
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    await selectTheme(page, 'light');
    await page.waitForTimeout(200);
    performanceResults.push(
      await page.evaluate(() => (window as unknown as { acceptanceMetrics: unknown }).acceptanceMetrics)
    );
  }
  const report = {
    at: new Date().toISOString(),
    node: process.version,
    chrome: browser.browser()?.version(),
    cpu: cpus()[0].model,
    productionApp: resolve(root, 'app'),
    dataset: { updates: 6, featured: 3, projects: 3, tools: 3 },
    results,
    performance: {
      viewport: '375x812',
      dpr: 1,
      latencyMs: 150,
      downloadBytesPerSecond: 200000,
      uploadBytesPerSecond: 93750,
      cpuSlowdown: 4,
      runs: performanceResults,
      limitation:
        'Synthetic event duration is not field INP. Samples cover an initial observation window after DOM readiness and may precede completion of font/image loading. No real mobile hardware.'
    },
    failures
  };
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((r) => server!.once('exit', () => r()));
  }
  await db.end();
}
