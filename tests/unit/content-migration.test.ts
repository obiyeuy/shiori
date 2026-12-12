import { expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { gunzipSync } from 'node:zlib';
import {
  migrationTables,
  exportFromDatabase,
  exportSnapshot,
  readMigrationSnapshot,
  sha256,
  type MigrationSnapshot
} from '../../src/lib/server/migration/export.js';
import { verifyExport, verifyContentTree } from '../../src/lib/server/migration/verify.js';
import { ContentStore } from '../../src/lib/server/content/store.js';

const keys = [
  '01234567-89ab-4def-8123-456789abcdef',
  '11234567-89ab-4def-8123-456789abcdef',
  '21234567-89ab-4def-8123-456789abcdef'
];
const clippingId = '31234567-89ab-4def-8123-456789abcdef';
async function root() {
  const base = resolve('.local/verification');
  await mkdir(base, { recursive: true });
  return mkdtemp(resolve(base, 'content-migration-'));
}
async function data() {
  const png = await sharp({ create: { width: 12, height: 8, channels: 3, background: '#f00' } })
    .png()
    .toBuffer();
  const snapshot = Object.fromEntries(migrationTables.map((table) => [table, []])) as unknown as MigrationSnapshot;
  const payload = {
    title: '迁出文章',
    slug: 'published',
    body: `# 迁出文章\n\n![引用](media:${keys[0]})\n\n![网址](https://img.20031224.xyz/display.png)\n\n[大图](https://site.test/media/public/${keys[0]}?variant=original)`,
    tags: ['tag-id'],
    cover: keys[0],
    commentsEnabled: true
  };
  snapshot.content_items = [
    { id: 'article-id', type: 'article', public_version_id: 'version-id', first_published_at: '2024-01-01' },
    { id: 'draft-id', type: 'note' }
  ];
  snapshot.public_content = [
    {
      content_id: 'article-id',
      version_id: 'version-id',
      type: 'article',
      slug: 'published',
      title: payload.title,
      payload,
      rss_id: 'urn:uuid:article-id',
      published_at: '2024-01-01'
    }
  ];
  snapshot.versions = [{ id: 'version-id', content_id: 'article-id', payload }];
  snapshot.drafts = [
    { content_id: 'article-id', payload: { ...payload, body: payload.body + '\n未发布修订' } },
    { content_id: 'draft-id', payload: { title: '草稿', slug: 'draft', body: '尚未公开' } }
  ];
  snapshot.tags = [{ id: 'tag-id', name: '迁移' }];
  snapshot.version_tags = [{ version_id: 'version-id', tag_id: 'tag-id', name_snapshot: '迁移' }];
  snapshot.url_aliases = [{ content_id: 'article-id', type: 'article', slug: 'old-published' }];
  snapshot.publication_events = [{ content_id: 'article-id', kind: 'important', created_at: '2024-02-01' }];
  snapshot.media = keys.map((key) => ({ key, state: 'ready' }));
  snapshot.media_variants = [
    { media_key: keys[0], variant: 'display', remote_url: 'https://img.20031224.xyz/display.png' },
    { media_key: keys[0], variant: 'original', remote_url: 'https://img.20031224.xyz/original.png' },
    { media_key: keys[1], variant: 'original', remote_url: 'https://img.20031224.xyz/clipping.png' },
    { media_key: keys[2], variant: 'original', remote_url: 'https://img.20031224.xyz/orphan.png' }
  ];
  snapshot.clippings = [
    {
      id: clippingId,
      title: '私人收藏',
      source_url: 'https://source.test/post',
      canonical_url: 'https://source.test/post',
      current_version_id: 'cv',
      mode: 'main',
      tags: ['私有'],
      collection: '收集',
      created_at: '2024-03-01'
    }
  ];
  snapshot.clipping_versions = [
    {
      id: 'cv',
      clipping_id: clippingId,
      title: '私人收藏',
      body_markdown: `![图](media:${keys[1]})`,
      manifest: {
        images: [
          {
            state: 'ready',
            mediaKey: keys[1],
            url: `media:${keys[1]}`,
            source: 'https://source.test/image.png',
            sha256: sha256(png)
          }
        ]
      }
    }
  ];
  snapshot.site_settings = [
    { key: 'featured-content', value: ['article-id', 'missing'] },
    { key: 'home-projects', value: [] }
  ];
  return { snapshot, png };
}
it('exports in one read-only snapshot, rewrites all media, preserves unpublished changes and accounts for every image', async () => {
  const { snapshot, png } = await data(),
    directory = await root();
  const query = vi.fn(async (sql: string) => ({
    rows: /^SELECT/.test(sql) ? snapshot[sql.match(/"(\w+)"/)![1] as keyof MigrationSnapshot] : []
  }));
  const release = vi.fn(),
    pool = { connect: async () => ({ query, release }) } as unknown as Pool;
  const download = vi.fn(async (_url: string) => new Response(new Uint8Array(png)));
  const out = resolve(directory, 'export'),
    unreferencedOut = resolve(directory, 'unreferenced');
  const report = await exportFromDatabase(pool, { out, unreferencedOut, fetch: download });
  expect(query.mock.calls[0][0]).toBe('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  expect(query.mock.calls.at(-1)![0]).toBe('COMMIT');
  expect(release).toHaveBeenCalledOnce();
  expect(query.mock.calls.filter(([sql]) => sql.startsWith('SELECT'))).toHaveLength(migrationTables.length);
  expect(report.counts).toEqual({
    content: 2,
    published: 1,
    drafts: 1,
    clippings: 1,
    media: 3,
    unpublishedDraftDiffs: 1
  });
  expect(report.media).toHaveLength(3);
  expect(report.media.filter((media) => !media.referenced).map((media) => media.key)).toEqual([keys[2]]);
  expect(download.mock.calls).toHaveLength(3);
  const body = await readFile(resolve(out, 'articles/published/index.md'), 'utf8');
  expect(body).not.toMatch(/media:|\/media\/public\/|img\.20031224\.xyz|site\.test\/assets/);
  expect(body).toContain(`assets/${keys[0]}.png`);
  expect(body).toContain('cover: "cover.png"');
  expect(body).toContain('rssId: "urn:uuid:article-id"');
  expect(await readFile(resolve(out, 'unpublished-draft-diffs/articles/published/index.md'), 'utf8')).toContain(
    '未发布修订'
  );
  expect(JSON.parse(await readFile(resolve(out, 'site-settings-migration.json'), 'utf8'))[0].value).toEqual([
    'article/published'
  ]);
  expect(
    JSON.parse(gunzipSync(await readFile(resolve(unreferencedOut, 'source-snapshot.json.gz'))).toString()).versions
  ).toHaveLength(1);
  const verification = await verifyExport(out, unreferencedOut);
  expect(verification.errors).toEqual([]);
  expect(verification.ok).toBe(true);
  const store = await new ContentStore(out).getSnapshot();
  expect(store.documents[0].row.tag_names).toEqual(['迁移']);
  expect(store.drafts).toBe(1);
  await writeFile(resolve(out, report.images.find((image) => image.clipping)!.path), 'corrupt');
  expect((await verifyExport(out)).ok).toBe(false);
});
it('rejects SHA-256 changes in saved clipping images', async () => {
  const { snapshot, png } = await data(),
    directory = await root();
  (snapshot.clipping_versions[0].manifest as { images: { sha256: string }[] }).images[0].sha256 = '0'.repeat(64);
  await expect(
    exportSnapshot(snapshot, {
      out: resolve(directory, 'export'),
      unreferencedOut: resolve(directory, 'orphan'),
      fetch: async () => new Response(new Uint8Array(png))
    })
  ).rejects.toThrow(/SHA-256/);
});
it('rolls back and releases the connection on a failed snapshot read', async () => {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('public_content')) throw new Error('db read failed');
    return { rows: [] };
  });
  const release = vi.fn();
  await expect(readMigrationSnapshot({ connect: async () => ({ query, release }) } as unknown as Pool)).rejects.toThrow(
    'db read failed'
  );
  expect(query.mock.calls.at(-1)![0]).toBe('ROLLBACK');
  expect(release).toHaveBeenCalledOnce();
});
it('refuses nonempty output and keeps existing files intact', async () => {
  const { snapshot } = await data(),
    directory = await root();
  const out = resolve(directory, 'export');
  await mkdir(out);
  await writeFile(resolve(out, 'existing.md'), 'original');
  await expect(exportSnapshot(snapshot, { out, unreferencedOut: resolve(directory, 'orphan') })).rejects.toThrow(
    /为空/
  );
  expect(await readFile(resolve(out, 'existing.md'), 'utf8')).toBe('original');
});

it('accounts for all thirty media records and falls back from an unavailable original', async () => {
  const { snapshot, png } = await data();
  snapshot.media = Array.from({ length: 30 }, (_, index) => ({
    key: `${index.toString(16).padStart(8, '0')}-89ab-4def-8123-456789abcdef`,
    state: 'ready'
  }));
  snapshot.media_variants = snapshot.media.flatMap((media) => [
    { media_key: media.key, variant: 'original', remote_url: `https://img.20031224.xyz/${media.key}/original.png` },
    { media_key: media.key, variant: 'display', remote_url: `https://img.20031224.xyz/${media.key}/display.png` }
  ]);
  for (const name of [
    'content_items',
    'public_content',
    'versions',
    'drafts',
    'clippings',
    'clipping_versions',
    'site_settings'
  ] as const)
    snapshot[name] = [];
  const directory = await root();
  const report = await exportSnapshot(snapshot, {
    out: resolve(directory, 'export'),
    unreferencedOut: resolve(directory, 'orphan'),
    fetch: async (url) =>
      url.endsWith('/original.png') ? new Response('missing', { status: 404 }) : new Response(new Uint8Array(png))
  });
  expect(report.media).toHaveLength(30);
  expect(report.images).toHaveLength(30);
  expect(report.media.every((media) => !media.referenced && media.paths.length === 1)).toBe(true);
  expect((await verifyExport(resolve(directory, 'export'))).errors).toEqual([]);
});

it('rejects Markdown outside the supported content structure before a slot can be published', async () => {
  const directory = await root();
  await mkdir(resolve(directory, 'unknown'));
  await writeFile(resolve(directory, 'unknown/readme.md'), '# 错误目录');
  const result = await verifyContentTree(directory);
  expect(result.ok).toBe(false);
  expect(result.errors.join(' ')).toContain('不符合内容目录结构');
});

it('prioritizes published slugs over colliding drafts and tolerates failed unreferenced media', async () => {
  const { snapshot, png } = await data();
  const directory = await root();
  // Put draft BEFORE published item with the exact same slug.
  snapshot.content_items = [{ id: 'draft-collision', type: 'article' }, ...snapshot.content_items];
  snapshot.drafts.push({
    content_id: 'draft-collision',
    payload: { title: '抢占草稿', slug: 'published', body: '草稿正文' }
  });
  snapshot.media.push({ key: '99999999-89ab-4def-8123-456789abcdef', state: 'failed' });
  const out = resolve(directory, 'export');
  const unreferencedOut = resolve(directory, 'orphan');
  const report = await exportSnapshot(snapshot, {
    out,
    unreferencedOut,
    fetch: async () => new Response(new Uint8Array(png))
  });
  expect(report.documents.find((d) => d.id === 'article-id')?.key).toBe('article/published');
  expect(report.documents.find((d) => d.id === 'draft-collision')?.key).toBe('article/legacy-draft-collision');
  expect(report.media.find((m) => m.key === '99999999-89ab-4def-8123-456789abcdef')?.error).toBeTruthy();
  expect((await verifyExport(out, unreferencedOut)).errors).toEqual([]);
});

it('allows broken drafts when verifyContentTree runs with allowDraftErrors for sync', async () => {
  const directory = await root();
  await mkdir(resolve(directory, 'articles'), { recursive: true });
  await writeFile(resolve(directory, 'articles/live.md'), '# 正常文章\n\n正文');
  await writeFile(resolve(directory, 'articles/wip.md'), '---\ndraft: true\n---\n# 草稿\n\n![缺失](assets/todo.png)');
  expect((await verifyContentTree(directory)).ok).toBe(false);
  expect((await verifyContentTree(directory, { allowDraftErrors: true })).ok).toBe(true);
});
