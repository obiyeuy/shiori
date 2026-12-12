import { expect, it } from 'vitest';
import type { Pool } from 'pg';
import type { PublicRow } from '../../src/lib/content/public.js';
import { decoratePublicMedia } from '../../src/lib/server/media/presentation.js';
import { renderMarkdown } from '../../src/lib/server/markdown/render.js';

const key = '01234567-89ab-4def-8123-456789abcdef';
const item = (html: string): PublicRow => ({
  content_id: key,
  version_id: key,
  type: 'article',
  slug: 'images',
  title: '图片',
  summary: '',
  body_text: '',
  rendered_html: html,
  payload: { cover: key },
  published_at: new Date(),
  first_published_at: new Date(),
  rss_id: key
});

it('adds native deferred loading and dimensions to resolved content images and rejects legacy media protocol', async () => {
  const resolved = await renderMarkdown('![图片](assets/a.png)', {
    resolveImage: () => ({ src: '/content-assets/articles/images/assets/a.png', width: 320, height: 180 })
  });
  expect(resolved.html).toContain('src="/content-assets/articles/images/assets/a.png"');
  expect(resolved.html).toContain('loading="lazy"');
  expect(resolved.html).toContain('decoding="async"');
  expect(resolved.html).toContain('width="320"');
  expect(resolved.html).toContain('height="180"');
  const legacy = await renderMarkdown(`![图片](media:${key})`, 'public');
  expect(legacy.unresolved).toContain(`media:${key}`);
  expect(legacy.html).not.toContain('<img');
});

it('rewrites old controlled HTML using registered remote metadata without a media directory', async () => {
  const pool = {
    query: async () => ({
      rows: [
        { media_key: key, variant: 'display', remote_url: 'https://images.test/i/display.webp', width: 8, height: 12 }
      ]
    })
  } as unknown as Pool;
  const source = item(`<p><img src="/media/public/${key}" alt="a > b width='1' loading='eager'" width="1"></p>`);
  const original = source.rendered_html;
  const result = await decoratePublicMedia(pool, source);
  expect(result.rendered_html).toContain('src="https://images.test/i/display.webp"');
  expect(result.rendered_html).toContain('width="8"');
  expect(result.rendered_html).toContain('height="12"');
  expect(result.rendered_html).toContain("alt=\"a > b width='1' loading='eager'\"");
  expect(source.rendered_html).toBe(original);
});

it('only sizes authorized controlled images and batches repeated references', async () => {
  const pool = {
    query: async (sql: string) => {
      expect(sql).toContain('public_at IS NOT NULL');
      return {
        rows: [
          { media_key: key, variant: 'display', remote_url: 'https://images.test/i/display.webp', width: 10, height: 5 }
        ]
      };
    }
  } as unknown as Pool;
  const external = '<img src="https://other.test/a.png" alt="external">';
  const source = item(
    `<img src="/media/public/${key}"><img src="/media/public/${key}">${external}<img src="/media/private/${key}">`
  );
  const result = await decoratePublicMedia(pool, source);
  expect(result.rendered_html.match(/width="10" height="5"/g)).toHaveLength(2);
  expect(result.rendered_html).toContain(external);
  expect(result.media_dimensions?.[key]).toEqual({ width: 10, height: 5 });
});

it('keeps text readable when a public image file is missing', async () => {
  const pool = {
    query: async () => ({
      rows: [{ media_key: key, variant: 'display', remote_url: null }]
    })
  } as unknown as Pool;
  const result = await decoratePublicMedia(pool, item(`<img src="/media/public/${key}">`));
  expect(result.rendered_html).toContain('loading="lazy"');
  expect(result.rendered_html).not.toContain('width=');
});
