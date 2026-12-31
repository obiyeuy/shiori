import { expect, it } from 'vitest';
import sharp from 'sharp';
import { open, stat, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileContentFixture } from '../helpers/file-content';
import {
  getContentHealth,
  LARGE_IMAGE_WARNING_BYTES,
  localImageReferences
} from '../../src/lib/server/operations/content-health';
import { MAX_SERVED_IMAGE_BYTES } from '../../src/lib/server/content/assets';

it('extracts only local image references and used image definitions without fetching remote URLs', () => {
  expect(
    localImageReferences(
      '![内图](assets/a.png) ![外图](https://example.com/a.png) ![引用][pic] [普通链接][unused]\n\n[pic]: ./assets/b.png\n[unused]: assets/not-image.png\n\n`![代码](assets/code.png)`'
    )
  ).toEqual(['assets/a.png', './assets/b.png']);
});

it('reports drafts, future schedules, article metadata, image limits and broken references without modifying content', async () => {
  const fixture = await fileContentFixture();
  await fixture.document(
    'articles/complete/index.md',
    { title: '完整', summary: '摘要', tags: ['标签'] },
    '![图](assets/ok.png) ![丢失][pic]\n\n[pic]: missing.png'
  );
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  await fixture.put('articles/complete/cover.png', png);
  await fixture.put('articles/complete/assets/ok.png', png);
  await fixture.document(
    'articles/draft.md',
    { title: '私有草稿', draft: true, date: '2099-01-01' },
    '![越界](../secret.png)'
  );
  await fixture.document('notes/scheduled.md', { title: '未来笔记', date: '2099-01-01' });
  await fixture.document('articles/exact.md', {
    title: '临界日期',
    date: '2026-12-29T00:00:00Z',
    summary: '   ',
    tags: []
  });
  await fixture.document('articles/invalid.md', { title: '无效数据', draft: 'true' });
  for (const [name, bytes] of [
    ['near', LARGE_IMAGE_WARNING_BYTES],
    ['limit', MAX_SERVED_IMAGE_BYTES],
    ['over', MAX_SERVED_IMAGE_BYTES + 1],
    ['small', LARGE_IMAGE_WARNING_BYTES - 1]
  ] as const) {
    const file = await open(resolve(fixture.root, `articles/${name}.png`), 'w');
    await file.write(png);
    await file.truncate(bytes);
    await file.close();
  }
  const before = await stat(resolve(fixture.root, 'articles/draft.md'));
  const health = await getContentHealth(fixture.root, new Date('2026-12-29T00:00:00Z'));
  expect(health.available).toBe(false);
  expect(health.scanned).toBe(4);
  expect(health.counts).toEqual({
    drafts: 1,
    scheduled: 2,
    missingSummary: 2,
    missingTags: 2,
    missingCover: 2,
    largeImages: 3,
    brokenImages: 2,
    missingDraft: 3,
    invalidImages: 0,
    orphanAssets: 0,
    brokenLinks: 0
  });
  expect(health.issues.largeImages.filter((issue) => issue.detail.includes('超过'))).toHaveLength(1);
  expect(health.warnings).toEqual(['articles/invalid.md：无法读取或解析，未计入完整统计；本次不判定孤儿资源']);
  expect((await stat(resolve(fixture.root, 'articles/draft.md'))).mtimeMs).toBe(before.mtimeMs);
  const snapshot = await fixture.store.getSnapshot();
  expect(JSON.stringify(snapshot.documents)).not.toContain('私有草稿');
  expect(JSON.stringify(snapshot.documents)).not.toContain('未来笔记');
});

it('ignores symbolic links, bounds private issue details and reports unreadable roots without invented success', async () => {
  const fixture = await fileContentFixture();
  const outside = await fileContentFixture();
  await outside.put('outside.png', 'outside');
  await fixture.document('articles/linked/index.md', { title: '链接' }, '![图](outside.png)');
  await symlink(resolve(outside.root, 'outside.png'), resolve(fixture.root, 'articles/linked/outside.png'));
  for (let i = 0; i < 12; i++) await fixture.document(`articles/draft-${i}.md`, { title: '草稿', draft: true });
  const health = await getContentHealth(fixture.root);
  expect(health.counts.drafts).toBe(12);
  expect(health.issues.drafts).toHaveLength(10);
  expect(health.counts.brokenImages).toBe(1);
  expect(health.counts.largeImages).toBe(0);
  expect(JSON.stringify(health)).not.toContain(outside.root);
  const unavailable = await getContentHealth(resolve(fixture.root, 'absent'));
  expect(unavailable.available).toBe(false);
  expect(unavailable.warnings).toHaveLength(1);
});
