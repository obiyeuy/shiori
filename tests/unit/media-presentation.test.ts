import { expect, it } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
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

it('adds native deferred loading to newly rendered public and preview images', async () => {
  for (const mode of ['public', 'preview'] as const) {
    const result = await renderMarkdown(`![图片](media:${key})`, mode);
    expect(result.html).toContain('loading="lazy"');
    expect(result.html).toContain('decoding="async"');
  }
});

it('sizes old HTML and covers from actual published variant bytes, including EXIF rotation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'site-image-layout-'));
  const bytes = await sharp({ create: { width: 12, height: 8, channels: 3, background: '#fff' } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  await writeFile(join(root, 'original.jpg'), bytes);
  let queries = 0;
  const pool = {
    query: async () => {
      queries++;
      return {
        rows: [
          { media_key: key, variant: 'original', file_key: 'original.jpg', mime: 'image/jpeg', bytes: bytes.length }
        ]
      };
    }
  } as unknown as Pool;
  const source = item(
    `<p><img src="/media/public/${key}?variant=original" alt="a > b width='1' loading='eager'" width="1"></p>`
  );
  const originalHtml = source.rendered_html;
  const result = await decoratePublicMedia(pool, source, root);
  expect(queries).toBe(1);
  expect(result.rendered_html).toContain('width="8"');
  expect(result.rendered_html).toContain('height="12"');
  expect(result.rendered_html).toContain('loading="lazy" decoding="async"');
  expect(result.rendered_html).toContain("alt=\"a > b width='1' loading='eager'\"");
  expect(result.rendered_html).not.toContain('width="1"');
  expect(source.rendered_html).toBe(originalHtml);
});

it('only sizes authorized controlled images and batches repeated references', async () => {
  const root = await mkdtemp(join(tmpdir(), 'site-image-boundary-'));
  const bytes = await sharp({ create: { width: 10, height: 5, channels: 3, background: '#fff' } })
    .webp()
    .toBuffer();
  await writeFile(join(root, 'display.webp'), bytes);
  const pool = {
    query: async (sql: string) => {
      expect(sql).toContain('public_at IS NOT NULL');
      return {
        rows: [
          { media_key: key, variant: 'display', file_key: 'display.webp', mime: 'image/webp', bytes: bytes.length }
        ]
      };
    }
  } as unknown as Pool;
  const external = '<img src="https://other.test/a.png" alt="external">';
  const source = item(
    `<img src="/media/public/${key}"><img src="/media/public/${key}">${external}<img src="/media/private/${key}">`
  );
  const result = await decoratePublicMedia(pool, source, root);
  expect(result.rendered_html.match(/width="10" height="5"/g)).toHaveLength(2);
  expect(result.rendered_html).toContain(external);
  expect(result.media_dimensions?.[key]).toEqual({ width: 10, height: 5 });
});

it('keeps text readable when a public image file is missing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'site-image-missing-'));
  const pool = {
    query: async () => ({
      rows: [{ media_key: key, variant: 'display', file_key: 'missing.webp', mime: 'image/webp', bytes: 10 }]
    })
  } as unknown as Pool;
  const result = await decoratePublicMedia(pool, item(`<img src="/media/public/${key}">`), root);
  expect(result.rendered_html).toContain('loading="lazy"');
  expect(result.rendered_html).not.toContain('width=');
});
