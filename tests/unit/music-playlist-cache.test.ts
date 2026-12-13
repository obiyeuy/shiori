import { describe, expect, it, vi } from 'vitest';
vi.mock('$env/dynamic/private', () => ({ env: {} }));
import { createPlaylistCache } from '../../src/lib/server/music/playlist-cache';

const song = { id: 'a', title: '晚风', artist: '歌手', streamUrl: '/api/music/stream/a' };

describe('playlist cache', () => {
  it('shares one upstream request between concurrent and repeated callers within the TTL', async () => {
    const load = vi.fn().mockResolvedValue([song]);
    const cached = createPlaylistCache(load, 1000);
    const [a, b] = await Promise.all([cached(), cached()]);
    expect(await cached()).toEqual([song]);
    expect(a).toBe(b);
    expect(load).toHaveBeenCalledOnce();
  });

  it('reloads after expiry and never caches failures', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue([song]);
    const cached = createPlaylistCache(load, 1000);
    await expect(cached()).rejects.toThrow('down');
    expect(await cached()).toEqual([song]);
    await cached(Date.now() + 5000);
    expect(load).toHaveBeenCalledTimes(3);
  });
});
