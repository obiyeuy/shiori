import { afterEach, describe, expect, it, vi } from 'vitest';
import MusicPlayer from '$lib/components/public/MusicPlayer.svelte';
import { MUSIC_PREFERENCES_KEY } from '$lib/client/music';
import { render } from '../helpers/render';

const first = { id: 'one', title: '曲目一', artist: '测试歌手', streamUrl: '/api/music/stream/one' };
const second = { id: 'two', title: '曲目二', artist: '测试歌手', streamUrl: '/api/music/stream/two' };
const list = {
  playlists: [
    { id: 'a', name: '清晨' },
    { id: 'b', name: '晚间' }
  ]
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('playlist switching', () => {
  it('keeps the current audio and position when switching queues and persists playlist and volume', async () => {
    vi.stubGlobal('fetch', async (input: string) =>
      Response.json(input.endsWith('/playlists') ? list : { items: input.includes('id=a') ? [second] : [first] })
    );
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('play'));
    });
    const view = render(MusicPlayer, {});
    await vi.waitFor(() => expect(view.querySelector('.compact-copy strong')?.textContent).toBe('曲目一'));
    const audio = view.querySelector('audio')!;
    view.querySelector<HTMLButtonElement>('[aria-label="播放当前曲目"]')!.click();
    await vi.waitFor(() => expect(audio.getAttribute('src')).toBe('/api/music/stream/one'));
    audio.currentTime = 8;
    view.querySelector<HTMLButtonElement>('[aria-label="打开歌曲列表"]')!.click();
    await vi.waitFor(() => expect(view.querySelector('dialog')?.open).toBe(true));
    const select = view.querySelector<HTMLSelectElement>('#music-playlist')!;
    select.value = 'a';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(view.querySelector('.track-list')?.textContent).toContain('曲目二'));
    expect(view.querySelector('audio')).toBe(audio);
    expect(audio.getAttribute('src')).toBe('/api/music/stream/one');
    expect(audio.currentTime).toBe(8);
    expect(view.querySelector('.compact-copy strong')?.textContent).toBe('曲目一');
    view.querySelector<HTMLButtonElement>('.player-tabs button')!.click();
    await vi.waitFor(() => expect(view.querySelector('[aria-label="音量"]')).not.toBeNull());
    const volume = view.querySelector<HTMLInputElement>('[aria-label="音量"]')!;
    volume.value = '0.35';
    volume.dispatchEvent(new Event('input', { bubbles: true }));
    expect(JSON.parse(localStorage.getItem(MUSIC_PREFERENCES_KEY)!)).toEqual({ playlistId: 'a', volume: 0.35 });
  });
  it('ignores late queue responses and preserves the last successful queue on failure', async () => {
    let late: (value: Response) => void = () => {};
    let failed = false;
    vi.stubGlobal('fetch', async (input: string) => {
      if (input.endsWith('/playlists')) return Response.json(list);
      if (input.includes('id=a'))
        return failed
          ? Response.json({ error: 'https://private.invalid' }, { status: 503 })
          : new Promise<Response>((resolve) => {
              late = resolve;
            });
      return Response.json({ items: input.includes('id=b') ? [second] : [first] });
    });
    const view = render(MusicPlayer, {});
    await vi.waitFor(() => expect(view.querySelector('audio')).not.toBeNull());
    view.querySelector<HTMLButtonElement>('[aria-label="打开歌曲列表"]')!.click();
    await vi.waitFor(() => expect(view.querySelector('dialog')?.open).toBe(true));
    const select = view.querySelector<HTMLSelectElement>('#music-playlist')!;
    const change = (id: string) => {
      select.value = id;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    change('a');
    change('b');
    await vi.waitFor(() => expect(view.querySelector('.track-list')?.textContent).toContain('曲目二'));
    late(Response.json({ items: [first] }));
    await vi.waitFor(() => expect(select.value).toBe('b'));
    expect(view.querySelector('.track-list')?.textContent).toContain('曲目二');
    failed = true;
    change('a');
    await vi.waitFor(() => expect(view.querySelector('[role="alert"]')?.textContent).toContain('音乐服务暂不可用'));
    expect(select.value).toBe('b');
    expect(view.textContent).not.toContain('private.invalid');
  });
  it('restores the preferred playlist and handles unavailable storage and catalog gracefully', async () => {
    localStorage.setItem(MUSIC_PREFERENCES_KEY, JSON.stringify({ playlistId: 'b', volume: 0.25 }));
    const fetcher = vi.fn(async (input: string) =>
      Response.json(input.endsWith('/playlists') ? list : { items: [second] })
    );
    vi.stubGlobal('fetch', fetcher);
    const view = render(MusicPlayer, {});
    await vi.waitFor(() => expect(view.querySelector('audio')?.volume).toBe(0.25));
    expect(fetcher.mock.calls.some(([input]) => input.includes('id=b'))).toBe(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.stubGlobal('fetch', async (input: string) =>
      input.endsWith('/playlists')
        ? Response.json({ error: 'unavailable' }, { status: 503 })
        : Response.json({ items: [first] })
    );
    const fallback = render(MusicPlayer, {});
    await vi.waitFor(() => expect(fallback.querySelector('.compact-copy strong')?.textContent).toBe('曲目一'));
    expect(fallback.querySelector('#music-playlist')?.textContent).toContain('随心听');
  });
});

it('waits for idle after page load, then fetches the catalog and queue concurrently', async () => {
  let start: IdleRequestCallback | undefined;
  vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
    start = callback;
    return 17;
  });
  vi.stubGlobal('cancelIdleCallback', vi.fn());
  let catalog: (response: Response) => void = () => {};
  const fetcher = vi.fn((input: string) =>
    input.endsWith('/playlists')
      ? new Promise<Response>((resolve) => {
          catalog = resolve;
        })
      : Promise.resolve(Response.json({ items: [first] }))
  );
  vi.stubGlobal('fetch', fetcher);
  const view = render(MusicPlayer, {});
  await vi.waitFor(() => expect(start).toBeTypeOf('function'));
  expect(fetcher).not.toHaveBeenCalled();
  start!({ didTimeout: false, timeRemaining: () => 50 });
  await vi.waitFor(() => expect(view.querySelector('.compact-copy strong')?.textContent).toBe('曲目一'));
  expect(fetcher.mock.calls.map(([input]) => input)).toEqual(['/api/music/playlists', '/api/music/playlist']);
  catalog(Response.json(list));
  await vi.waitFor(() => expect(view.querySelector('#music-playlist')?.textContent).toContain('清晨'));
});

it('ignores aborted or stale catalog responses when retrying playlists concurrently', async () => {
  let attempt = 0;
  let releaseThird: ((response: Response) => void) | undefined;
  let rejectSecond: ((reason?: unknown) => void) | undefined;
  vi.stubGlobal('fetch', (input: string) => {
    if (input.endsWith('/playlists')) {
      attempt++;
      if (attempt === 1) {
        return Promise.resolve(Response.json({ error: 'unavailable' }, { status: 503 }));
      }
      if (attempt === 2) {
        return new Promise<Response>((_resolve, reject) => {
          rejectSecond = reject;
        });
      }
      return new Promise<Response>((resolve) => {
        releaseThird = resolve;
      });
    }
    return Promise.resolve(Response.json({ items: [first] }));
  });
  const view = render(MusicPlayer, {});
  await vi.waitFor(() => expect(view.querySelector('.compact-copy strong')?.textContent).toBe('曲目一'));
  view.querySelector<HTMLButtonElement>('[aria-label="打开歌曲列表"]')!.click();
  await vi.waitFor(() => expect(view.textContent).toContain('重试歌单'));

  const retryBtn = [...view.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.includes('重试歌单')
  )!;
  retryBtn.click();
  await vi.waitFor(() => expect(attempt).toBe(2));
  retryBtn.click();
  await vi.waitFor(() => expect(attempt).toBe(3));
  releaseThird!(Response.json(list));
  await vi.waitFor(() => expect(view.querySelector('#music-playlist')?.textContent).toContain('清晨'));
  // Even if the superseded attempt rejects after the newer retry already succeeded, it must not restore catalogError.
  rejectSecond!(new DOMException('aborted', 'AbortError'));
  await new Promise((r) => setTimeout(r, 20));
  expect(view.textContent).not.toContain('重试歌单');
});
