import { expect, it } from 'vitest';
import { renderMarkdown } from '../../src/lib/server/markdown/render.js';

const key = '01234567-89ab-4def-8123-456789abcdef';

it('adds native deferred loading and dimensions to resolved content images and rejects legacy media protocol', async () => {
  const resolved = await renderMarkdown('![图片](assets/a.png)', {
    resolveImage: () => ({ src: '/content-assets/articles/images/assets/a.png', width: 320, height: 180 })
  });
  expect(resolved.html).toContain('src="/content-assets/articles/images/assets/a.png?w=1200"');
  expect(resolved.html).toContain('loading="lazy"');
  expect(resolved.html).toContain('decoding="async"');
  expect(resolved.html).toContain('width="320"');
  expect(resolved.html).toContain('height="180"');
  const legacy = await renderMarkdown(`![图片](media:${key})`, 'public');
  expect(legacy.unresolved).toContain(`media:${key}`);
  expect(legacy.html).not.toContain('<img');
});
