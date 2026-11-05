import { describe, expect, it } from 'vitest';
import { mergeMediaRetry, type MediaItem } from '../../src/lib/components/media/retry-state';

const failed: MediaItem = { key: 'cover', name: 'cover.png', state: 'failed', error: '处理失败' };

describe('media retry state', () => {
  it('updates both the library item and open detail record', () => {
    const result = mergeMediaRetry([failed], failed, 'cover', {
      state: 'ready',
      error: null,
      width: 1200,
      height: 800
    });
    expect(result.items[0]).toMatchObject({ key: 'cover', state: 'ready', error: null, width: 1200, height: 800 });
    expect(result.selected).toMatchObject({ key: 'cover', state: 'ready', error: null, width: 1200, height: 800 });
  });

  it('leaves unrelated items and details untouched', () => {
    const other = { key: 'avatar', state: 'ready' };
    const result = mergeMediaRetry([failed, other], other, 'cover', { state: 'ready', error: null });
    expect(result.items[1]).toBe(other);
    expect(result.selected).toBe(other);
  });
});
