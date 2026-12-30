import { lstat } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getContentHealth } from '../../src/lib/server/operations/content-health';
import { healthFile, inspectHealthBitmap } from '../../src/lib/server/operations/health-media';
import { assetPath, assetRelativePath, imageResponse, prepareImageResolver } from '../../src/lib/server/content/assets';
import { fileContentFixture } from '../helpers/file-content';
import { seededRandom } from '../helpers/seeded-random';

afterEach(() => vi.unstubAllGlobals());
const now = new Date('2026-12-29T12:00:00Z');
const png = () =>
  sharp({ create: { width: 12, height: 8, channels: 3, background: '#abc' } })
    .png()
    .toBuffer();

describe('seeded content health safety properties', () => {
  it.each([0x9b1, 0xe35, 0x720])(
    'hides both roots and suspends every orphan decision on source failure, seed %i',
    async (seed) => {
      const random = seededRandom(seed),
        image = await png();
      const network = vi.fn(() => {
        throw new Error('体检不得访问网络');
      });
      vi.stubGlobal('fetch', network);
      for (let tree = 0; tree < 6; tree++) {
        const fixture = await fileContentFixture(),
          staticFixture = await fileContentFixture();
        await staticFixture.put('images/present.png', image);
        const sources: { path: string; text: string }[] = [];
        for (const [index, directory] of ['articles', 'notes', 'projects', 'clippings'].entries()) {
          const slug = `sample-${tree}-${index}`,
            path = `${directory}/${slug}/index.md`;
          const title = `标题 ${Math.floor(random() * 100)}`;
          const paths = [
            `${fixture.root}/missing.png`,
            `${staticFixture.root}/missing.png`,
            `${encodeURIComponent(fixture.root)}/missing.png`,
            `${encodeURIComponent(staticFixture.root)}/missing.png`,
            `assets/missing.png?private=${encodeURIComponent(fixture.root)}`,
            `../${fixture.root}/missing.png`,
            'assets/%252e%252e/secret.png',
            'assets/%00bad.png',
            'assets/%ZZbad.png',
            '/images/present.png',
            'assets/present.png',
            'assets/motion.gif'
          ];
          for (let position = paths.length - 1; position > 0; position--) {
            const other = Math.floor(random() * (position + 1));
            [paths[position], paths[other]] = [paths[other], paths[position]];
          }
          const body =
            `[definition]: assets/present.png\n\n# ${title}\n\n## 正文\n\n` +
            paths.map((url) => `![图](<${url}>)`).join('\n\n') +
            `\n\n[别名](/notes/alias-${tree}#heading-1) [自身](#heading-1) [缺页](/notes/missing?private=${encodeURIComponent(staticFixture.root)}) [下载](assets/manual.pdf)`;
          await fixture.document(
            path,
            {
              title,
              draft: index === 2,
              date: index === 0 ? '2099-01-01' : '2026-01-01',
              ...(directory === 'clippings' ? {} : { aliases: [`alias-${tree}`] })
            },
            body
          );
          sources.push({ path, text: body });
          await fixture.put(`${directory}/${slug}/assets/present.png`, image);
          await fixture.put(`${directory}/${slug}/assets/manual.pdf`, 'download');
          await fixture.put(`${directory}/${slug}/assets/unreferenced.png`, image);
          const pages = 2 + Math.floor(random() * 4),
            width = 5 + Math.floor(random() * 8),
            height = 7;
          const frames = Buffer.alloc(width * height * pages * 3);
          for (let page = 0; page < pages; page++)
            frames.fill(page * 50, page * width * height * 3, (page + 1) * width * height * 3);
          const animation = await sharp(frames, {
            raw: { width, height: height * pages, channels: 3, pageHeight: height }
          })
            .gif({ delay: Array<number>(pages).fill(100) })
            .toBuffer();
          const motion = `${directory}/${slug}/assets/motion.gif`;
          await fixture.put(motion, animation);
          const pathToMotion = resolve(fixture.root, motion);
          expect(await inspectHealthBitmap(pathToMotion, (await lstat(pathToMotion)).dev)).toEqual({
            width,
            height,
            pages,
            pixels: width * height * pages
          });
        }
        const complete = await getContentHealth(fixture.root, now, staticFixture.root);
        expect(complete.available).toBe(true);
        expect(complete.scanned).toBe(4);
        expect(complete.counts).toMatchObject({ orphanAssets: 4, drafts: 1, scheduled: 1, invalidImages: 0 });
        for (const root of [fixture.root, staticFixture.root]) {
          expect(JSON.stringify(complete)).not.toContain(root);
          expect(JSON.stringify(complete)).not.toContain(encodeURIComponent(root));
        }
        const broken = [
          '---\ntitle: "未结束"\n正文',
          '---\ntitle: "坏字段"\ndraft: "true"\n---\n正文',
          '> '.repeat(70) + '![保留](assets/unreferenced.png)',
          '---\ntitle: "重复"\ntitle: "重复"\n---\n正文',
          'x'.repeat(1024 * 1024 + 1),
          '[x](/notes/target) '.repeat(11000)
        ][tree];
        await fixture.put(`${tree % 2 ? 'notes' : 'articles'}/broken.md`, broken);
        const incomplete = await getContentHealth(fixture.root, now, staticFixture.root);
        expect(incomplete.available).toBe(false);
        expect(incomplete.counts.orphanAssets).toBe(0);
        expect(incomplete.issues.orphanAssets).toEqual([]);
        expect(incomplete.warnings.join('')).toContain('不判定孤儿资源');
        for (const root of [fixture.root, staticFixture.root]) expect(JSON.stringify(incomplete)).not.toContain(root);
        expect(sources).toHaveLength(4);
      }
      expect(network).not.toHaveBeenCalled();
    }
  );

  it('rejects 512 seeded malformed relative paths at the asset and health filesystem boundaries', async () => {
    const fixture = await fileContentFixture(),
      random = seededRandom(0xe36);
    await fixture.put('notes/paths/assets/present.png', await png());
    const base = resolve(fixture.root, 'notes/paths'),
      device = (await lstat(base)).dev;
    const asset = { directory: base, bundle: true, slug: 'paths' };
    const forbidden = [
      '..',
      '_hidden',
      '.hidden',
      '%2e%2e',
      '%252e%252e',
      '%00',
      '%7f',
      '%5c',
      '%2f',
      '%3a',
      '%3f',
      '%23',
      '%ZZ',
      '',
      '\\'
    ];
    for (let index = 0; index < 512; index++) {
      const part = forbidden[Math.floor(random() * forbidden.length)];
      const raw = Math.floor(random() * 2) ? `assets/${part}/present.png` : `${part}/assets/present.png`;
      expect(assetRelativePath(raw), raw).toBeNull();
      expect(await assetPath(asset, raw), raw).toBeNull();
      expect(await healthFile(base, raw, device), raw).toBeNull();
    }
    expect(assetRelativePath('assets/./present.png')).toBeNull();
    expect(assetRelativePath('./assets/present.png')).toBe('assets/present.png');
    expect(await assetPath(asset, './assets/present.png')).toBe(resolve(base, 'assets/present.png'));
    expect(await healthFile(base, './assets/present.png', device)).toBe(resolve(base, 'assets/present.png'));
    expect(await healthFile(base, 'assets/present.png', device)).toBe(resolve(base, 'assets/present.png'));
  });

  it('keeps frozen flat-document allowlists and private image responses intact across malformed queries and MIME names', async () => {
    const fixture = await fileContentFixture(),
      image = await png();
    await fixture.put('notes/assets/present.png', image);
    await fixture.put('notes/assets/disguised.jpg', image);
    const asset = Object.freeze({
      directory: resolve(fixture.root, 'notes'),
      bundle: false,
      slug: 'flat',
      allowedAssets: new Set(['assets/present.png', 'assets/disguised.jpg'])
    });
    const resolver = await prepareImageResolver(asset, '![图][pic]\n\n[pic]: assets/present.png');
    expect(resolver('assets/present.png')?.width).toBe(12);
    expect(resolver('assets/missing.png')).toBeNull();
    for (const query of [
      '?w=0480',
      '?w=480&w=800',
      '?v=' + '0'.repeat(24) + '&v=' + '1'.repeat(24),
      '?unknown=1',
      '?v=%ZZ',
      '?w=Infinity',
      '?w=480.0'
    ]) {
      const response = await imageResponse(
        asset,
        'assets/present.png',
        new Request('https://site.test/asset' + query),
        true
      );
      expect(response.status).toBe(400);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    }
    const disguised = await imageResponse(asset, 'assets/disguised.jpg', new Request('https://site.test/asset'), true);
    expect(disguised.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await disguised.arrayBuffer())).toEqual(image);
    const missing = await imageResponse(
      asset,
      'assets/present.png',
      new Request('https://site.test/asset?v=' + '0'.repeat(24)),
      true
    );
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBe('private, no-store');
  });
});
