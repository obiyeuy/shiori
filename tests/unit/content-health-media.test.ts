import { lstat, symlink, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { expect, it, vi, afterEach } from 'vitest';
import { fileContentFixture } from '../helpers/file-content';
import { getContentHealth } from '../../src/lib/server/operations/content-health';
import { healthReferences } from '../../src/lib/server/operations/health-references';
import { renderMarkdown } from '../../src/lib/server/markdown/render';
import { scanContentDirectories } from '../../src/lib/server/content/files';

afterEach(() => vi.unstubAllGlobals());
const png = (width = 16, height = 8) =>
  sharp({ create: { width, height, channels: 3, background: '#abc' } })
    .png()
    .toBuffer();

it('reports missing covers, high pixel images, invalid formats and only genuinely unreferenced assets without writing', async () => {
  const fixture = await fileContentFixture();
  await fixture.document(
    'articles/health/index.md',
    { title: '体检', cover: 'assets/absent-cover.png', draft: false },
    '![存在](assets/large.png) ![损坏](assets/invalid.png) ![缺失][missing]\n\n[missing]: assets/missing.png\n\n[下载](assets/manual.pdf)\n\n`![示例](assets/example.png)`'
  );
  await fixture.put('articles/health/assets/large.png', await png(2400, 1800));
  await fixture.put('articles/health/assets/invalid.png', '<svg/>');
  await fixture.put('articles/health/assets/manual.pdf', 'document');
  await fixture.put('articles/health/assets/orphan.webp', await png());
  await fixture.put('articles/health/assets/example.png', await png());
  const before = await readFile(resolve(fixture.root, 'articles/health/index.md'));
  const health = await getContentHealth(fixture.root);
  expect(health.available).toBe(true);
  expect(health.counts).toMatchObject({
    brokenImages: 2,
    largeImages: 1,
    invalidImages: 1,
    orphanAssets: 2,
    missingDraft: 0
  });
  expect(health.issues.orphanAssets.map((issue) => issue.path)).toEqual([
    'articles/health/assets/example.png',
    'articles/health/assets/orphan.webp'
  ]);
  expect(health.issues.largeImages[0]).toMatchObject({ width: 2400, height: 1800, suggestedWidth: 1600 });
  expect(health.issues.largeImages[0].bytes).toBe(
    (await lstat(resolve(fixture.root, 'articles/health/assets/large.png'))).size
  );
  expect(await readFile(resolve(fixture.root, 'articles/health/index.md'))).toEqual(before);
  expect(JSON.stringify(health)).not.toContain(fixture.root);
});

it('matches renderer heading anchors, resolves aliases and relative source links, and detects unpublished targets', async () => {
  const fixture = await fileContentFixture();
  const body = '# 目标\n\n## 正文\n\n### 细节';
  await fixture.document('notes/target/index.md', { title: '目标', aliases: ['old'], draft: false }, body);
  await fixture.document('notes/draft.md', { title: '草稿', draft: true });
  await fixture.document('projects/future.md', { title: '未来', date: '2099-01-01', draft: false });
  await fixture.document(
    'articles/source/index.md',
    { title: '来源', draft: false },
    '[正常](/notes/target#heading-1) [别名](/notes/old#heading-2) [文件](../../notes/target/index.md#heading-2) [自身](#heading-1) [缺页](/articles/absent) [缺锚点](/notes/target#absent) [草稿](/notes/draft) [未来](/projects/future) [外链](https://example.com/absent)\n\n## 自身标题'
  );
  const refs = healthReferences(body, '目标');
  expect([...refs.anchors]).toEqual(
    (await renderMarkdown(body, { stripMatchingH1: '目标' })).toc.map((item) => item.id)
  );
  const health = await getContentHealth(fixture.root);
  expect(health.counts.brokenLinks).toBe(4);
  expect(health.issues.brokenLinks.map((issue) => issue.detail)).toEqual(
    expect.arrayContaining([
      expect.stringContaining('/articles/absent'),
      expect.stringContaining('#absent'),
      expect.stringContaining('/notes/draft'),
      expect.stringContaining('/projects/future')
    ])
  );
});

it('inspects private clippings, shared flat assets and static images without following links or fetching remote references', async () => {
  const fixture = await fileContentFixture(),
    staticFixture = await fileContentFixture(),
    outside = await fileContentFixture();
  await fixture.document(
    'notes/flat.md',
    { title: '共享', draft: false },
    '![共享](assets/shared.png) ![静态](/images/static.png) ![远程](https://invalid.test/x.png)'
  );
  await fixture.document('notes/other.md', { title: '另一篇', draft: false }, '![共享](assets/shared.png)');
  await fixture.put('notes/assets/shared.png', await png());
  await fixture.document(
    'clippings/saved/index.md',
    { title: '收藏', collection: '资料' },
    '![私图](assets/private.png)'
  );
  await fixture.put('clippings/saved/assets/private.png', await png());
  await fixture.put('clippings/saved/assets/orphan.png', await png());
  await fixture.put('notes/assets/linked.png', await png());
  await staticFixture.put('images/static.png', await png(2400, 1800));
  await outside.put('hidden.png', await png());
  await symlink(resolve(outside.root, 'hidden.png'), resolve(fixture.root, 'notes/assets/escape.png'));
  const network = vi.fn(() => {
    throw new Error('诊断不得访问网络');
  });
  vi.stubGlobal('fetch', network);
  const health = await getContentHealth(fixture.root, new Date(), staticFixture.root);
  expect(health.scanned).toBe(3);
  expect(health.counts.brokenImages).toBe(0);
  expect(health.counts.orphanAssets).toBe(2);
  expect(health.issues.largeImages[0].path).toBe('static/images/static.png');
  expect(health.scannedAssets).toBe(5);
  expect(network).not.toHaveBeenCalled();
  expect(JSON.stringify(health)).not.toContain(outside.root);
});

it('hides filesystem-looking absolute references and query secrets, and never labels uncertain resources as orphaned', async () => {
  const fixture = await fileContentFixture();
  await fixture.document(
    'articles/unsafe/index.md',
    { title: '隐私', draft: false },
    `![路径](${fixture.root}/private.png) ![编码路径](${encodeURIComponent(fixture.root)}/private.png) [缺页](/notes/absent?token=do-not-display)`
  );
  await fixture.document('notes/invalid.md', { title: '错误', draft: 'true' }, '![图](assets/keep.png)');
  await fixture.put('notes/assets/keep.png', await png());
  const health = await getContentHealth(fixture.root);
  expect(JSON.stringify(health)).not.toContain(fixture.root);
  expect(JSON.stringify(health)).not.toContain(encodeURIComponent(fixture.root));
  expect(JSON.stringify(health)).not.toContain('do-not-display');
  expect(health.counts.orphanAssets).toBe(0);
  expect(health.warnings.some((warning) => warning.includes('不判定孤儿'))).toBe(true);
});

it('fails a bounded tree scan explicitly instead of reporting an incomplete tree as healthy', async () => {
  const fixture = await fileContentFixture();
  await fixture.put('articles/deep/nested/index.md', '# 深层内容');
  await expect(scanContentDirectories(fixture.root, ['articles'], { maxDepth: 1 })).rejects.toThrow('内容扫描超过预算');
  await expect(scanContentDirectories(fixture.root, ['articles'], { maxEntries: 1 })).rejects.toThrow(
    '内容扫描超过预算'
  );
});

it('bounds diagnostic parsing before traversing adversarially dense Markdown', () => {
  expect(() => healthReferences('[x](/notes/target) '.repeat(11000))).toThrow('正文结构超过体检预算');
});

it('checks source-file anchors and publishing state before treating an existing Markdown file as a download', async () => {
  const fixture = await fileContentFixture();
  await fixture.document('notes/target.md', { title: '目标', draft: false }, '## 正文');
  await fixture.document('notes/draft.md', { title: '草稿', draft: true });
  await fixture.document(
    'notes/source.md',
    { title: '来源', draft: false },
    '[缺锚点](target.md#absent) [草稿](draft.md) [绝对文件](/notes/target.md#heading-1) [正常](target.md#heading-1)'
  );
  const health = await getContentHealth(fixture.root);
  expect(health.counts.brokenLinks).toBe(2);
  expect(health.issues.brokenLinks.map((issue) => issue.detail)).toEqual([
    expect.stringContaining('目标标题锚点不存在'),
    expect.stringContaining('公网不可访问')
  ]);
});

it('merges versioned media and download references without orphan false positives and reports missing downloads', async () => {
  const fixture = await fileContentFixture(),
    staticFixture = await fileContentFixture();
  await fixture.document(
    'notes/source/index.md',
    { title: '来源', draft: false },
    '![静态](/images/static.png?v=revision) ![接口](/content-assets/notes/source/assets/local.png?v=revision) [下载](assets/manual.pdf?download=1#page=2) [缺下载](assets/absent.pdf)'
  );
  await fixture.put('notes/source/assets/local.png', await png());
  await fixture.put('notes/source/assets/manual.pdf', 'document');
  await staticFixture.put('images/static.png', await png());
  const health = await getContentHealth(fixture.root, undefined, staticFixture.root);
  expect(health.available).toBe(true);
  expect(health.scannedAssets).toBe(2);
  expect(health.counts).toMatchObject({ orphanAssets: 0, brokenImages: 0, brokenLinks: 1 });
  expect(health.issues.brokenLinks[0].detail).toContain('assets/absent.pdf');
});

it('reports public references to private media while preserving their reference for orphan checks', async () => {
  const fixture = await fileContentFixture();
  await fixture.document('clippings/saved/index.md', { title: '收藏' });
  await fixture.put('clippings/saved/assets/private.png', await png());
  await fixture.document(
    'notes/source.md',
    { title: '来源', draft: false },
    '![私图](/clippings-assets/saved/assets/private.png) [私图下载](/clippings-assets/saved/assets/private.png) [收藏](/clippings/saved)'
  );
  const health = await getContentHealth(fixture.root);
  expect(health.counts).toMatchObject({ brokenImages: 1, brokenLinks: 2, orphanAssets: 0 });
});

it('rejects aliases in asset URLs while accepting canonical media URLs and aliased page links', async () => {
  const fixture = await fileContentFixture();
  await fixture.document('notes/target/index.md', { title: '目标', aliases: ['old'], draft: false });
  await fixture.put('notes/target/assets/photo.png', await png());
  await fixture.put('notes/target/assets/alias-only.png', await png());
  await fixture.document(
    'notes/source.md',
    { title: '来源', draft: false },
    '![规范](/content-assets/notes/target/assets/photo.png) ![别名](/content-assets/notes/old/assets/alias-only.png) [规范下载](/content-assets/notes/target/assets/photo.png) [别名下载](/content-assets/notes/old/assets/photo.png) [别名页面](/notes/old)'
  );
  const health = await getContentHealth(fixture.root);
  expect(health.available).toBe(true);
  expect(health.counts).toMatchObject({ brokenImages: 1, brokenLinks: 1, orphanAssets: 1 });
  expect(health.issues.brokenImages[0].detail).toBe('/content-assets/notes/old/assets/alias-only.png');
  expect(health.issues.brokenLinks[0].detail).toContain('/content-assets/notes/old/assets/photo.png');
  expect(health.issues.orphanAssets[0].path).toBe('notes/target/assets/alias-only.png');
});

it.each([5, 9])('accounts for all %i animation frames when suggesting a smaller image', async (pages) => {
  const fixture = await fileContentFixture();
  const width = 1000,
    height = 1000;
  const frames = Buffer.alloc(width * height * pages * 3);
  for (let frame = 0; frame < pages; frame++)
    frames.fill(frame * 20, frame * width * height * 3, (frame + 1) * width * height * 3);
  await fixture.put(
    'notes/motion.gif',
    await sharp(frames, { raw: { width, height: height * pages, channels: 3, pageHeight: height } })
      .gif({ delay: Array<number>(pages).fill(100), loop: 0 })
      .toBuffer()
  );
  const health = await getContentHealth(fixture.root);
  expect(health.counts).toMatchObject({ largeImages: 1, invalidImages: 0 });
  const issue = health.issues.largeImages[0];
  expect(issue).toMatchObject({ width, height });
  expect(issue.suggestedWidth).toBeLessThan(width);
  expect(issue.suggestedWidth! ** 2 * pages).toBeLessThan(4_000_000);
  expect(issue.detail).toContain(`${pages} 帧`);
  expect(issue.detail).toContain(`${width * height * pages} 总像素`);
  expect(issue.detail).toContain('精简帧数或改用静态封面');
  if (pages === 9) expect(issue.detail).toContain('总像素超过 800 万，无法公开读取');
});

it('suspends orphan checks across directories when any source cannot supply its references', async () => {
  const fixture = await fileContentFixture();
  await fixture.document('notes/broken.md', { title: '错误', draft: 'true' }, 'unreadable references');
  await fixture.put('articles/other/assets/keep.png', await png());
  const health = await getContentHealth(fixture.root);
  expect(health.available).toBe(false);
  expect(health.counts.orphanAssets).toBe(0);
  expect(health.scannedAssets).toBe(1);
  expect(health.warnings.join('')).toContain('本次不判定孤儿资源');
});

it('coalesces concurrent refreshes, releases completed results and preserves explicit scheduling clocks', async () => {
  const fixture = await fileContentFixture();
  await fixture.document('notes/scheduled.md', { title: '排期', date: '2026-12-29T12:00:00Z', draft: false });
  const first = getContentHealth(fixture.root),
    second = getContentHealth(fixture.root);
  expect(first).toBe(second);
  await first;
  const refreshed = getContentHealth(fixture.root);
  expect(refreshed).not.toBe(first);
  await refreshed;
  const [early, late] = await Promise.all([
    getContentHealth(fixture.root, new Date('2026-12-29T11:00:00Z')),
    getContentHealth(fixture.root, new Date('2026-12-29T13:00:00Z'))
  ]);
  expect(early.counts.scheduled).toBe(1);
  expect(late.counts.scheduled).toBe(0);
});
