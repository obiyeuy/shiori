import { describe, expect, it } from 'vitest';
import { formatBytes, formatDate, formatDateTime } from '../../src/lib/presentation/format';
import { queryHref } from '../../src/lib/presentation/query';

describe('shared presentation formatting', () => {
  it('formats a UTC instant as the next calendar day in Beijing', () => {
    expect(formatDate('2026-10-20T17:30:00Z')).toBe('2026/10/21');
    expect(formatDateTime('2026-10-20T17:30:00Z')).toBe('2026/10/21 01:30');
    expect(formatDate('2026-10-20T17:30:00Z', { month: 'numeric', day: 'numeric' })).toBe('10/21');
  });
  it('handles absent and invalid dates with a caller-specific fallback', () => {
    for (const value of [null, undefined, '', 'invalid', new Date(NaN), {}])
      expect(formatDate(value, {}, '尚未保存')).toBe('尚未保存');
    expect(formatDate(0)).toBe('1970/1/1');
  });
  it('formats byte boundaries and rejects unknown sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes('1024')).toBe('1.0 KB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
    for (const value of [null, undefined, '', -1, Infinity, 'unknown']) expect(formatBytes(value)).toBe('未知大小');
  });
});

describe('shared query links', () => {
  it('preserves repeated tags and encodes text without losing zero or false', () => {
    const href = queryHref('/articles', {
      tag: ['甲 乙', 'a&b'],
      q: 'a+b / 文',
      page: 2,
      width: 0,
      archived: false,
      empty: '',
      missing: undefined
    });
    const url = new URL(href, 'https://example.com');
    expect(url.pathname).toBe('/articles');
    expect(url.searchParams.getAll('tag')).toEqual(['甲 乙', 'a&b']);
    expect(url.searchParams.get('q')).toBe('a+b / 文');
    expect(url.searchParams.get('width')).toBe('0');
    expect(url.searchParams.get('archived')).toBe('false');
    expect(url.searchParams.has('empty')).toBe(false);
    expect(url.searchParams.has('missing')).toBe(false);
  });
  it('returns an unmodified path for empty filters and supports relative page links', () => {
    expect(queryHref('/workspace/media', { tag: [], q: null })).toBe('/workspace/media');
    expect(queryHref('', { page: 1 })).toBe('?page=1');
  });
});
