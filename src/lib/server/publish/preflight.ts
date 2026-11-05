import type { PoolClient } from 'pg';
import { validateDraft } from '../content/validation.js';
import type { DraftInput } from '../content/types.js';
import { renderMarkdown, type MediaReference } from '../markdown/render.js';
import type { PreflightResult } from './types.js';
import { hasPendingInlineImages } from '../../content/upload-markers.js';

export type AuthorizePreflightMedia = (
  key: string,
  variant: MediaReference['variant'],
  client: PoolClient
) => Promise<unknown>;

// The caller owns the transaction and content lock; media authorization uses that same client.
export async function preflightPublication(
  c: PoolClient,
  id: string,
  payload: DraftInput,
  authorizeMedia: AuthorizePreflightMedia
): Promise<PreflightResult> {
  const validation = validateDraft(payload, 'publish');
  const errors = [...validation.errors];
  if (hasPendingInlineImages(payload.body ?? ''))
    errors.push({ field: 'body', message: '正文中仍有未完成的图片上传，请完成或移除后再发布' });
  const document = await renderMarkdown(payload.body ?? '', 'public');
  if (['article', 'note', 'moment', 'project'].includes(payload.type) && !document.hasContent)
    errors.push({ field: 'body', message: '正文没有可渲染内容' });
  for (const reference of document.unresolved)
    errors.push({ field: 'body', message: `未解析的媒体引用：${reference}` });
  const reserved = await c.query('SELECT content_id FROM url_aliases WHERE type=$1 AND slug=$2', [
    payload.type,
    payload.slug
  ]);
  if (reserved.rowCount && reserved.rows[0].content_id !== id)
    errors.push({ field: 'slug', message: '地址已被当前或历史内容使用' });
  const media = [
    ...document.media,
    ...(payload.cover ? [{ key: payload.cover, variant: 'display' as const, description: '封面' }] : []),
    ...(payload.gallery ?? []).map((key) => ({ key, variant: 'display' as const, description: '作品图' }))
  ];
  const alreadyPublic: string[] = [];
  for (const ref of media) {
    const row = (
      await c.query(
        'SELECT m.state,v.public_at FROM media m LEFT JOIN media_variants v ON v.media_key=m.key AND v.variant=$2 WHERE m.key=$1',
        [ref.key, ref.variant]
      )
    ).rows[0];
    if (!row || row.state !== 'ready') {
      errors.push({ field: 'body', message: `媒体 ${ref.key} 尚未就绪` });
      continue;
    }
    if (!ref.description.trim()) errors.push({ field: 'body', message: '图片需要描述；装饰图请明确填写“装饰图”' });
    try {
      await authorizeMedia(ref.key, ref.variant, c);
    } catch {
      errors.push({ field: 'body', message: `媒体 ${ref.key} 指定文件不可读取；动画或附件请明确选择原文件公开` });
    }
    if (row.public_at) alreadyPublic.push(ref.key);
  }
  for (const tag of payload.tags ?? [])
    if (!(await c.query('SELECT id FROM tags WHERE id=$1', [tag])).rowCount)
      errors.push({ field: 'tags', message: '标签不存在' });
  const summary = payload.summary?.trim() || payload.description?.trim() || [...document.text].slice(0, 160).join('');
  return { ok: !errors.length, errors, summary, document, media, alreadyPublic };
}
