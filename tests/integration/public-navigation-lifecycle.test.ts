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

let db: Pool, server: ChildProcess, browser: BrowserContext;
const base = 'http://127.0.0.1:5208';
const errors: string[] = [];
let log = '';
const evidence = resolve(process.env.SITE_VERIFY_ROOT ?? '.local', 'navigation-lifecycle');

beforeAll(async () => {
  db = await testDatabase();
  const repo = new ContentRepository(db);
  const publish = new PublicationService(db);
  const longBody = Array.from(
    { length: 45 },
    (_, i) => `第 ${i + 1} 段正文。这里是足够长的阅读内容，用于验证滚动与切换目录时的进度。`
  ).join('\n\n');
  for (const [slug, title, body] of [
    ['without-outline', '无目录文章', '正文\n\n[前往第一篇](/articles/outline-one)'],
    [
      'outline-one',
      '第一篇目录',
      '## 第一节\n\n' +
        longBody +
        '\n\n## 第二节\n\n[前往无目录](/articles/without-outline)\n\n[前往第二篇](/articles/outline-two)'
    ],
    [
      'outline-two',
      '第二篇目录',
      '## 第三节\n\n' +
        longBody +
        '\n\n## 第四节\n\n[前往第一篇](/articles/outline-one)\n\n[前往无目录](/articles/without-outline)'
    ]
  ]) {
    const id = await repo.createContent('article');
    await repo.saveDraft(id, { title, slug, body, commentsEnabled: false }, 0);
    await publish.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  }
  await mkdir(evidence, { recursive: true });
  server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5208', '--strictPort'],
    {
      env: {
        ...process.env,
        SITE_VERIFY_ROOT: resolve(evidence, 'server'),
        PGOPTIONS: db.options.options,
        NODE_ENV: 'development',
        PUBLIC_SITE_URL: base,
        SESSION_SECRET: 'navigation-test-only-session-secret-1234567890'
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
  let started = false;
  for (let i = 0; i < 200; i++) {
    if (server.exitCode !== null) throw new Error(log);
    try {
      if ((await fetch(base)).ok) {
        started = true;
        break;
      }
    } catch {
      /* wait for startup */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!started) throw new Error('Test server did not start');
  browser = await chromium.launchPersistentContext(resolve(evidence, 'profile'), {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'no-preference'
  });
  await browser.addInitScript(() => {
    const listeners = new Map<EventListenerOrEventListenerObject, { type: string; source: string }>();
    const timers = new Map<number, string>();
    const add = window.addEventListener.bind(window),
      remove = window.removeEventListener.bind(window);
    Object.assign(window, {
      addEventListener: (
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | AddEventListenerOptions
      ) => {
        const source = new Error().stack ?? '';
        if (listener && (type === 'scroll' || type === 'resize') && source.includes('reading-progress'))
          listeners.set(listener, { type, source });
        if (listener) add(type, listener, options);
      }
    });
    Object.assign(window, {
      removeEventListener: (
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | EventListenerOptions
      ) => {
        if (listener) listeners.delete(listener);
        if (listener) remove(type, listener, options);
      }
    });
    const timeout = window.setTimeout.bind(window),
      clear = window.clearTimeout.bind(window);
    Object.assign(window, {
      setTimeout: (handler: TimerHandler, delay?: number, ...args: unknown[]) => {
        if (typeof handler !== 'function') return timeout(handler, delay, ...args);
        const source = new Error().stack ?? '';
        const id = timeout(() => {
          timers.delete(id);
          if (typeof handler === 'function') handler(...args);
        }, delay);
        if (/SceneBanner|scene-title/.test(source)) timers.set(id, source);
        return id;
      }
    });
    Object.assign(window, {
      clearTimeout: (id?: number) => {
        if (id !== undefined) timers.delete(id);
        clear(id);
      }
    });
    Object.assign(window, { lifecycleProbe: { listeners, timers, documentToken: Math.random() } });
  });
}, 60000);
afterAll(async () => {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((r) => server.once('exit', () => r()));
  }
  await db?.end();
});
async function newPage(path: string) {
  const page = await browser.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base + path);
  await page.locator('.scene').waitFor();
  await page.waitForLoadState('networkidle');
  return page;
}
async function go(page: Page, path: string) {
  const token = await page.evaluate(
    () => (window as unknown as { lifecycleProbe: { documentToken: number } }).lifecycleProbe.documentToken
  );
  await page.locator(`a[href="${path}"]`).filter({ visible: true }).first().click();
  await page.waitForURL(base + path);
  expect(
    await page.evaluate(
      () => (window as unknown as { lifecycleProbe: { documentToken: number } }).lifecycleProbe.documentToken
    )
  ).toBe(token);
}
async function wheel(page: Page) {
  return page.evaluate(() => {
    window.scrollTo(0, 0);
    const event = new WheelEvent('wheel', { deltaY: -160, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
}
async function timerCount(page: Page) {
  return page.evaluate(
    () => (window as unknown as { lifecycleProbe: { timers: Map<number, string> } }).lifecycleProbe.timers.size
  );
}
async function progress(page: Page) {
  return page.locator('.reading-context:visible .context-head span').innerText();
}

it('stops home timers and gestures on navigation before typing finishes', async () => {
  const page = await newPage('/');
  await expect.poll(() => timerCount(page)).toBeGreaterThan(0);
  await go(page, '/articles');
  expect(await timerCount(page)).toBe(0);
  expect(await wheel(page)).toBe(false);
  await page.close();
});
it('starts typing and gestures when returning from a section to home', async () => {
  const page = await newPage('/articles');
  expect(await timerCount(page)).toBe(0);
  expect(await wheel(page)).toBe(false);
  await go(page, '/');
  await expect.poll(() => timerCount(page)).toBeGreaterThan(0);
  expect(await wheel(page)).toBe(true);
  await go(page, '/articles');
  expect(await timerCount(page)).toBe(0);
  expect(await wheel(page)).toBe(false);
  await page.close();
});
it('reacts to live reduced motion changes and leaves the full title readable', async () => {
  const page = await newPage('/');
  await expect.poll(() => timerCount(page)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => timerCount(page)).toBe(0);
  expect(await page.locator('.home-title').innerText()).toContain('慢慢生长。');
  expect(await wheel(page)).toBe(false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => timerCount(page)).toBeGreaterThan(0);
  await page.evaluate(() => (document.documentElement.dataset.motion = 'reduced'));
  await expect.poll(() => timerCount(page)).toBe(0);
  expect(await page.locator('.home-title').innerText()).toContain('慢慢生长。');
  await page.close();
});
it('binds newly appearing outlines, follows article changes and releases absent outlines', async () => {
  const page = await newPage('/articles/without-outline');
  expect(await page.locator('.outline').count()).toBe(0);
  await go(page, '/articles/outline-one');
  await expect.poll(() => progress(page)).toMatch(/\d+%/);
  await page.evaluate(() => {
    const body = document.getElementById('reading-body')!;
    window.scrollTo(0, scrollY + body.getBoundingClientRect().top + body.clientHeight * 0.5);
  });
  await expect.poll(() => progress(page)).toMatch(/(?:[4-8]\d)%/);
  await go(page, '/articles/outline-two');
  await expect.poll(() => progress(page)).toMatch(/\d+%/);
  expect(await page.locator('.reading-context:visible nav').innerText()).toContain('第三节');
  await go(page, '/articles/without-outline');
  expect(await page.locator('.outline').count()).toBe(0);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { lifecycleProbe: { listeners: Map<unknown, unknown> } }).lifecycleProbe.listeners.size
    )
  ).toBe(0);
  await go(page, '/articles/outline-one');
  await expect.poll(() => progress(page)).toMatch(/\d+%/);
  await page.close();
});
it('uses one visible outline across desktop and mobile widths and preserves keyboard links', async () => {
  const page = await newPage('/articles/outline-one');
  for (const width of [1440, 375, 1440, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.locator('.reading-context:visible .outline').count()).toBe(1);
    await expect.poll(() => progress(page)).toMatch(/\d+%/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const summary = page.locator('.reading-context:visible summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await page.screenshot({ path: resolve(evidence, `outline-${width}.png`), fullPage: false });
  }
  expect(errors).toEqual([]);
  await page.close();
});
