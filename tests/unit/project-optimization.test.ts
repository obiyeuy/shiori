import { describe, expect, it } from 'vitest';
import { readingMinutes, type PublicCard } from '../../src/lib/content/public';

import { publicCardColumns } from '../../src/lib/server/public-card';

describe('public card projection', () => {
  it('keeps list fields small and computes a bounded reading duration', () => {
    expect(publicCardColumns).not.toContain('p.*');
    expect(publicCardColumns).toContain('reading_minutes');
    const card: PublicCard = {
      content_id: '1',
      version_id: '2',
      type: 'article',
      slug: 'a',
      title: '标题',
      summary: '摘要',
      payload: {},
      tag_names: [],
      published_at: '2026-01-01',
      first_published_at: '2026-01-01',
      rss_id: 'r',
      reading_minutes: readingMinutes('😀'.repeat(349))
    };
    expect(card.reading_minutes).toBe(2);
    expect(readingMinutes('a'.repeat(351))).toBe(2);
  });
});
