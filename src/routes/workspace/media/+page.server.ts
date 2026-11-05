import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { workspaceList, type MediaUsage } from '$lib/server/workspace/lists';
import { error } from '@sveltejs/kit';
import { z } from 'zod';
import type { PageServerLoad } from './$types';

const uuid = z.string().uuid();
const usage = z.enum(['all', 'cover', 'content', 'unused']);
function pixel(value: string | null) {
  if (value === null || value.trim() === '') return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 100000) throw new Error('像素范围无效');
  return parsed;
}

export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const query = event.url.searchParams;
  const page = Number(query.get('page') ?? 1);
  const rawUsage = query.get('usage') ?? 'all';
  const rawTag = query.get('tag') ?? '';
  let filter: {
    q?: string;
    usage: MediaUsage;
    tag?: string;
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
  };
  try {
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new Error('无效页码');
    const parsedUsage = usage.parse(rawUsage);
    const tag = rawTag ? uuid.parse(rawTag) : undefined;
    const minWidth = pixel(query.get('minWidth'));
    const maxWidth = pixel(query.get('maxWidth'));
    const minHeight = pixel(query.get('minHeight'));
    const maxHeight = pixel(query.get('maxHeight'));
    if (minWidth !== undefined && maxWidth !== undefined && minWidth > maxWidth) throw new Error('宽度范围无效');
    if (minHeight !== undefined && maxHeight !== undefined && minHeight > maxHeight) throw new Error('高度范围无效');
    filter = {
      q: (query.get('q') ?? '').slice(0, 200),
      usage: parsedUsage,
      tag,
      minWidth,
      maxWidth,
      minHeight,
      maxHeight
    };
  } catch {
    error(400, '筛选条件无效');
  }
  const [result, tags] = await Promise.all([
    workspaceList(getDb(), 'media', page, filter!),
    getDb().query<{ id: string; name: string }>('SELECT id,name FROM tags WHERE deleted_at IS NULL ORDER BY name')
  ]);
  return { ...result, tags: tags.rows };
};
