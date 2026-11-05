import type { PoolClient } from 'pg';
import type { DraftInput } from './types';
/** Called under the shared tag-lifecycle lock before writing mutable drafts. */
export async function withoutDeletedTags<T extends Pick<DraftInput, 'tags'>>(db: PoolClient, payload: T): Promise<T> {
  if (!payload.tags?.length) return payload;
  const removed = new Set(
    (
      await db.query<{ id: string }>('SELECT id FROM tags WHERE id=ANY($1::uuid[]) AND deleted_at IS NOT NULL', [
        payload.tags
      ])
    ).rows.map((t) => t.id)
  );
  return { ...payload, tags: payload.tags.filter((id) => !removed.has(id)) };
}
