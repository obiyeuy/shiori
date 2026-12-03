import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { SourceSnapshot, ClippingImage, CaptureMode } from '../../clippings/types.js';
import { captureModes } from '../../clippings/types.js';
import { sourceUrl, canonicalUrl, discourseTarget } from './url.js';
import { MediaService } from '../media/service.js';
import { requireClippingActor, type ImportActor } from './auth.js';
import { transaction } from '../db/transaction.js';
import { ClippingService } from './service.js';
import { renderMarkdown } from '../markdown/render.js';

const webUrl = z
  .string()
  .max(2048)
  .refine((url) => {
    try {
      sourceUrl(url);
      return true;
    } catch {
      return false;
    }
  }, '网页地址无效');
const postSchema = z
  .object({
    number: z.number().int().positive(),
    author: z.string().max(120),
    name: z.string().max(120).optional(),
    html: z
      .string()
      .max(1024 * 1024)
      .optional(),
    markdown: z
      .string()
      .max(1024 * 1024)
      .optional(),
    url: webUrl,
    createdAt: z.string().max(80).nullable().optional(),
    updatedAt: z.string().max(80).nullable().optional()
  })
  .refine((post) => Boolean(post.html?.trim() || post.markdown?.trim()), '楼层正文不能为空');
export const importPayload = z
  .object({
    format: z.literal(1),
    url: webUrl,
    title: z.string().trim().min(1).max(300),
    author: z.string().max(120),
    mode: z.enum(captureModes),
    selection: z.array(z.number().int().positive()).max(100),
    posts: z.array(postSchema).min(1).max(1100),
    totalPosts: z.number().int().nonnegative().nullable(),
    fetchedAt: z.string().datetime(),
    warnings: z.array(z.string().max(500)).max(100).default([]),
    incomplete: z.boolean().default(false),
    collection: z.string().trim().max(100).default(''),
    tags: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
    uploads: z.array(z.string().uuid()).max(100).default([])
  })
  .strict()
  .superRefine((value, ctx) => {
    if (new Set(value.posts.map((post) => post.number)).size !== value.posts.length)
      ctx.addIssue({ code: 'custom', message: '楼层重复' });
    const origin = new URL(value.url).origin;
    const topic = discourseTarget(value.url)?.topic;
    for (const post of value.posts)
      if (new URL(post.url).origin !== origin || (topic && discourseTarget(post.url)?.topic !== topic))
        ctx.addIssue({ code: 'custom', message: '楼层来源不一致' });
    if (!value.posts.some((post) => post.number === 1)) ctx.addIssue({ code: 'custom', message: '缺少主楼上下文' });
    if (
      value.mode === 'selected' &&
      (!value.selection.length || !value.selection.every((n) => value.posts.some((post) => post.number === n)))
    )
      ctx.addIssue({ code: 'custom', message: '未包含指定楼层正文' });
  });
export async function importFromBrowser(
  pool: Pool,
  actor: ImportActor,
  input: unknown,
  service = new ClippingService(pool)
) {
  const value = importPayload.parse(input);
  if (Buffer.byteLength(JSON.stringify(value)) > 8 * 1024 * 1024) throw new Error('正文数据超过 8 MiB，请缩小收藏范围');
  const images = await importedImages(pool, actor, value.uploads);
  const added = await service.add(actor, {
    url: value.url,
    mode: value.mode,
    selection: value.selection,
    collection: value.collection
  });
  if (!added.duplicate)
    await transaction(pool, async (db) => {
      await requireClippingActor(db, actor);
      await db.query('UPDATE clippings SET tags=$2 WHERE id=$1', [added.id, JSON.stringify([...new Set(value.tags)])]);
    });
  const posts = await Promise.all(
    value.posts.map(async (post) => ({
      number: post.number,
      author: post.author,
      name: post.name || post.author,
      html: post.html ?? (await renderMarkdown(post.markdown!, 'preview')).html,
      ...(post.markdown !== undefined ? { markdown: post.markdown } : {}),
      url: post.url,
      createdAt: post.createdAt ?? null,
      updatedAt: post.updatedAt ?? null
    }))
  );
  const snapshot: SourceSnapshot = {
    format: 1,
    kind: 'discourse',
    title: value.title,
    author: value.author,
    url: canonicalUrl(value.url),
    fetchedAt: value.fetchedAt,
    updatedAt: posts.find((post) => post.number === 1)?.updatedAt ?? null,
    posts,
    totalPosts: value.totalPosts,
    requestedPosts: value.selection,
    warnings: value.warnings,
    incomplete: value.incomplete
  };
  const result = await service.capture(actor, added.id, {
    mode: value.mode,
    selection: value.selection,
    snapshot,
    importedImages: images
  });
  const { version } = await service.get(added.id);
  return {
    ...result,
    duplicate: added.duplicate,
    href: `/clippings/${added.id}`,
    posts: version?.manifest.posts.length ?? 0,
    images: {
      saved: version?.manifest.images.filter((image) => image.state === 'ready').length ?? 0,
      total: version?.manifest.images.length ?? 0,
      failed:
        version?.manifest.images
          .filter((image) => image.state === 'failed')
          .map((image) => ({ source: image.source, error: image.error })) ?? []
    },
    warnings: version?.manifest.warnings ?? []
  };
}
export async function uploadImportImage(pool: Pool, actor: ImportActor, source: string, bytes: Buffer, name: string) {
  sourceUrl(source);
  if (bytes.length > 20 * 1024 * 1024) throw new Error('单张图片最大 20 MiB');
  await transaction(pool, (db) => requireClippingActor(db, actor));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const cached = (
    await pool.query(
      `SELECT u.id,v.remote_url url FROM clipping_import_uploads u JOIN media_variants v ON v.media_key=u.media_key AND v.variant='display'
    WHERE u.token_id=$1 AND u.source_url=$2 AND u.sha256=$3 AND u.expires_at>now() ORDER BY u.created_at DESC LIMIT 1`,
      [actor.tokenId, source, sha256]
    )
  ).rows[0];
  if (cached) return { id: cached.id, url: cached.url };
  const media = await new MediaService(pool).stageUpload({ name: name.slice(0, 150), bytes });
  const id = randomUUID();
  await transaction(pool, async (db) => {
    await requireClippingActor(db, actor);
    await db.query(
      'INSERT INTO clipping_import_uploads(id,token_id,source_url,media_key,sha256) VALUES($1,$2,$3,$4,$5)',
      [id, actor.tokenId, source, media.key, sha256]
    );
  });
  return { id, url: media.url };
}
async function importedImages(pool: Pool, actor: ImportActor, ids: string[]): Promise<ClippingImage[]> {
  if (!ids.length) return [];
  const rows = (
    await pool.query(
      `SELECT u.id,u.source_url,u.sha256,u.media_key,m.name,m.mime,m.bytes,v.remote_url
    FROM clipping_import_uploads u JOIN media m ON m.key=u.media_key JOIN media_variants v ON v.media_key=m.key AND v.variant='display'
    WHERE u.id=ANY($1::uuid[]) AND u.token_id=$2 AND u.expires_at>now() AND m.state='ready'`,
      [ids, actor.tokenId]
    )
  ).rows;
  if (rows.length !== new Set(ids).size) throw new Error('部分图片上传凭证无效或已过期，请重新保存');
  return rows.map((row) => ({
    source: row.source_url,
    alt: row.name,
    state: 'ready',
    mediaKey: row.media_key,
    url: row.remote_url,
    sha256: row.sha256,
    bytes: Number(row.bytes),
    mime: row.mime,
    name: row.name
  }));
}
export type BrowserCaptureMode = CaptureMode;
