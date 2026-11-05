import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { beforeAll, afterAll, it, expect } from 'vitest';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { mockMusic, musicTracks, type AudioTransfer } from '../helpers/music-browser.js';
import { randomUUID } from 'node:crypto';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';

let db: Pool,
  server: ChildProcess,
  browser: BrowserContext,
  log = '';
const base = process.env.MUSIC_BROWSER_BASE_URL ?? 'http://127.0.0.1:5209',
  root = resolve(process.env.SITE_VERIFY_ROOT ?? '.local', 'music-browser');
const records: { test: string; transfers: AudioTransfer[] }[] = [];
beforeAll(async () => {
  await mkdir(root, { recursive: true });
  if (!process.env.MUSIC_BROWSER_BASE_URL) {
    db = await testDatabase();
    server = spawn(
      process.execPath,
      ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5209', '--strictPort'],
      {
        env: {
          ...process.env,
          SITE_VERIFY_ROOT: resolve(root, 'server'),
          PGOPTIONS: db.options.options,
          NODE_ENV: 'development',
          PUBLIC_SITE_URL: base,
          SESSION_SECRET: 'music-browser-test-session-secret-1234567890'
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
        /* startup */
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!started) throw new Error(log);
  }
  browser = await chromium.launchPersistentContext(resolve(root, 'profile'), {
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio'],
    viewport: { width: Number(process.env.MUSIC_BROWSER_WIDTH ?? 1440), height: 1000 },
    reducedMotion: 'reduce'
  });
}, 60000);
afterAll(async () => {
  await writeFile(resolve(root, 'transfers.json'), JSON.stringify(records, null, 2));
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((r) => server.once('exit', () => r()));
  }
  await db?.end();
});
async function sample(saved = false) {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ saved, track }) => {
      if (sessionStorage.getItem('music-test-initialized')) return;
      sessionStorage.setItem('music-test-initialized', '1');
      localStorage.removeItem('personal-site:music:v1');
      if (saved) localStorage.setItem('personal-site:music:v1', JSON.stringify({ track, progress: 12, volume: 0.35 }));
    },
    { saved, track: musicTracks[0] }
  );
  const mock = await mockMusic(page);
  await page.goto(base + '/articles');
  await page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).waitFor();
  if (process.env.MUSIC_BROWSER_BASE_URL)
    await page.screenshot({ path: resolve(root, `deployment-${process.env.MUSIC_BROWSER_WIDTH ?? 1440}.png`) });
  return { page, errors, ...mock };
}
async function audioState(page: Page) {
  return page.locator('audio').evaluate((e: HTMLAudioElement) => ({
    time: e.currentTime,
    volume: e.volume,
    paused: e.paused,
    src: e.currentSrc,
    readyState: e.readyState
  }));
}
async function setRange(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).evaluate((element, next) => {
    const input = element as HTMLInputElement;
    input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

it.skipIf(!!process.env.MUSIC_BROWSER_BASE_URL)(
  'keeps playing the same audio element through search and a search result detail',
  async () => {
    const repo = new ContentRepository(db),
      id = await repo.createContent('article');
    await repo.saveDraft(
      id,
      { title: '播放器连续导航', body: '用于搜索结果导航的正文', slug: 'music-search-navigation' },
      0
    );
    await new PublicationService(db).publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
    const s = await sample();
    try {
      await s.page.getByRole('button', { name: '播放当前曲目', exact: true }).click();
      await expect.poll(async () => (await audioState(s.page)).paused).toBe(false);
      const element = await s.page.locator('audio').elementHandle();
      await s.page
        .getByRole('navigation', { name: '主要导航' })
        .getByRole('link', { name: '搜索', exact: true })
        .click();
      await s.page.waitForURL('**/search');
      expect(await element!.evaluate((e) => e === document.querySelector('audio'))).toBe(true);
      expect((await audioState(s.page)).paused).toBe(false);
      await s.page.getByRole('textbox', { name: '关键词', exact: true }).fill('播放器连续导航');
      await s.page.getByRole('button', { name: '搜索', exact: true }).click();
      await s.page.getByRole('link', { name: '播放器连续导航', exact: true }).click();
      await s.page.waitForURL('**/articles/music-search-navigation');
      expect(await element!.evaluate((e) => e === document.querySelector('audio'))).toBe(true);
      expect((await audioState(s.page)).paused).toBe(false);
      expect(s.errors).toEqual([]);
    } finally {
      records.push({ test: 'search-detail-navigation', transfers: s.transfers });
      await s.page.close();
      await s.close();
    }
  }
);

it('retains saved progress after changing volume before first play and reloading', async () => {
  const s = await sample(true);
  try {
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await setRange(s.page, '音量', '.4');
    expect(await s.page.evaluate(() => JSON.parse(localStorage.getItem('personal-site:music:v1')!).progress)).toBe(12);
    await s.page.reload();
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).waitFor();
    expect(s.transfers).toHaveLength(0);
    expect(await s.page.evaluate(() => JSON.parse(localStorage.getItem('personal-site:music:v1')!).progress)).toBe(12);
    await s.page.getByRole('button', { name: '播放当前曲目', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).time).toBeGreaterThanOrEqual(12);
    expect((await audioState(s.page)).volume).toBe(0.4);
    expect(s.errors).toEqual([]);
  } finally {
    records.push({ test: 'persist-before-play-reload', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
it('replaces a saved seek with a pre-play seek to the beginning', async () => {
  const s = await sample(true);
  try {
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await setRange(s.page, '播放进度', '0');
    expect(s.transfers).toHaveLength(0);
    await s.page.getByRole('button', { name: '播放', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).readyState).toBeGreaterThanOrEqual(1);
    expect((await audioState(s.page)).time).toBeLessThan(5);
  } finally {
    records.push({ test: 'seek-to-beginning-before-play', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});

it.each([false, true])('does not fetch audio while reading or opening the list (saved=%s)', async (saved) => {
  const s = await sample(saved);
  try {
    // Fixed observation window measures unsolicited preload; network idle alone can miss it.
    await s.page.waitForTimeout(1500);
    expect(s.transfers, 'audio must wait for a playback action').toHaveLength(0);
    await s.page.getByRole('button', { name: '歌曲列表 2', exact: true }).first().click();
    await s.page.getByLabel('查找歌曲').fill('样本');
    await s.page.getByRole('button', { name: '收起音乐播放器' }).click();
    await s.page.waitForTimeout(500);
    expect(s.transfers).toHaveLength(0);
    expect((await audioState(s.page)).paused).toBe(true);
    expect(s.errors).toEqual([]);
  } finally {
    records.push({ test: `reading-saved-${saved}`, transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
it('restores volume and progress on first play and keeps the same audio element during navigation', async () => {
  const s = await sample(true);
  try {
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await setRange(s.page, '音量', '.4');
    await s.page.getByRole('button', { name: '收起音乐播放器' }).click();
    expect(s.transfers).toHaveLength(0);
    await s.page.getByRole('button', { name: '播放当前曲目', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).paused).toBe(false);
    await expect.poll(async () => (await audioState(s.page)).time).toBeGreaterThanOrEqual(12);
    expect((await audioState(s.page)).volume).toBe(0.4);
    expect(s.transfers.length).toBeGreaterThan(0);
    const element = await s.page.locator('audio').elementHandle();
    await s.page.getByRole('navigation', { name: '主要导航' }).getByRole('link', { name: '笔记', exact: true }).click();
    await s.page.waitForURL('**/notes');
    expect(await element!.evaluate((e) => e === document.querySelector('audio'))).toBe(true);
    expect((await audioState(s.page)).paused).toBe(false);
    await s.page.getByRole('button', { name: '暂停当前曲目' }).click();
    expect((await audioState(s.page)).paused).toBe(true);
    await s.page.getByRole('button', { name: '播放当前曲目' }).click();
    await expect.poll(async () => (await audioState(s.page)).paused).toBe(false);
    expect(s.errors).toEqual([]);
  } finally {
    records.push({ test: 'restored-play-navigation', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
it('queues a pre-play seek without downloading and starts the selected song from its beginning', async () => {
  const s = await sample(true);
  try {
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await setRange(s.page, '播放进度', '20');
    await s.page.waitForTimeout(300);
    expect(s.transfers).toHaveLength(0);
    await s.page.getByRole('button', { name: '播放', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).time).toBeGreaterThanOrEqual(20);
    await s.page.getByRole('button', { name: '下一首', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).src).toContain('/sample-b');
    await expect.poll(async () => (await audioState(s.page)).paused).toBe(false);
    expect((await audioState(s.page)).time).toBeLessThan(5);
    await s.page.getByRole('button', { name: '上一首', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).src).toContain('/sample-a');
    await s.page.getByRole('button', { name: '歌曲列表 2', exact: true }).last().click();
    await s.page.getByRole('button', { name: /音频样本 B 浏览器测试/ }).click();
    await expect.poll(async () => (await audioState(s.page)).src).toContain('/sample-b');
    await expect.poll(async () => (await audioState(s.page)).paused).toBe(false);
    await s.page.locator('audio').dispatchEvent('ended');
    await expect.poll(async () => (await audioState(s.page)).src).toContain('/sample-a');
    expect(s.errors).toEqual([]);
  } finally {
    records.push({ test: 'seek-select-ended', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
it('honors the final song after quick changes and retries a failed stream', async () => {
  const s = await sample();
  try {
    s.failNext();
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await s.page.getByRole('button', { name: '播放', exact: true }).click();
    await s.page.getByRole('button', { name: '重试', exact: true }).waitFor();
    s.failPlaylistNext();
    await s.page.getByRole('button', { name: '重试', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).readyState).toBeGreaterThanOrEqual(1);
    const dialog = s.page.locator('dialog.player-dialog');
    for (const name of ['下一首', '上一首', '下一首']) {
      await dialog.getByRole('button', { name, exact: true }).click();
      await s.page.waitForTimeout(30);
    }
    await expect.poll(async () => (await audioState(s.page)).src).toContain('/sample-b');
    await expect.poll(async () => (await audioState(s.page)).paused).toBe(false);
    expect(await s.page.getByRole('button', { name: '重试', exact: true }).count()).toBe(0);
    expect(s.errors).toEqual([]);
  } finally {
    records.push({ test: 'quick-change-retry', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
it('retries a failed playlist load when a saved track is present', async () => {
  const s = await sample(true);
  try {
    s.failPlaylistNext();
    await s.page.reload();
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await s.page.getByRole('button', { name: '重试', exact: true }).waitFor();
    await s.page.getByRole('button', { name: '重试', exact: true }).click();
    await s.page.getByRole('button', { name: '歌曲列表 2', exact: true }).first().waitFor();
    expect(s.transfers).toHaveLength(0);
    expect((await audioState(s.page)).paused).toBe(true);
    expect(s.errors).toEqual([]);
  } finally {
    records.push({ test: 'playlist-retry-saved-track', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
it('keeps playlist recovery available while playing a saved track', async () => {
  const s = await sample(true);
  try {
    s.failPlaylistNext();
    await s.page.reload();
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await s.page.getByRole('button', { name: '重试', exact: true }).waitFor();
    await s.page.getByRole('button', { name: '播放', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).paused).toBe(false);
    expect(await s.page.getByRole('button', { name: '重试', exact: true }).count()).toBe(1);
    await s.page.getByRole('button', { name: '重试', exact: true }).click();
    await s.page.getByRole('button', { name: '歌曲列表 2', exact: true }).first().waitFor();
    expect((await audioState(s.page)).paused).toBe(false);
    expect(s.errors).toEqual([]);
  } finally {
    records.push({ test: 'playlist-retry-while-playing', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
it('retains saved progress when the first stream fails before metadata', async () => {
  const s = await sample(true);
  try {
    s.failNext();
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).click();
    await s.page.getByRole('button', { name: '播放', exact: true }).click();
    await s.page.getByRole('button', { name: '重试', exact: true }).waitFor();
    expect(await s.page.evaluate(() => JSON.parse(localStorage.getItem('personal-site:music:v1')!).progress)).toBe(12);
    await s.page.reload();
    await s.page.getByRole('button', { name: '展开播放器：音频样本 A', exact: true }).waitFor();
    await s.page.getByRole('button', { name: '播放当前曲目', exact: true }).click();
    await expect.poll(async () => (await audioState(s.page)).time).toBeGreaterThanOrEqual(12);
  } finally {
    records.push({ test: 'persist-failed-first-stream', transfers: s.transfers });
    await s.page.close();
    await s.close();
  }
});
