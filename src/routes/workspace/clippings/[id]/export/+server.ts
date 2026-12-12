import { error } from '@sveltejs/kit';
import { ZodError } from 'zod';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { ClippingService } from '$lib/server/clippings/service';
import { exportClipping } from '$lib/server/clippings/export';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = async (event) => {
  requireOwner(event);
  let found;
  try {
    found = await new ClippingService(getDb()).get(event.params.id, event.url.searchParams.get('version'));
  } catch (cause) {
    // Malformed ids fail UUID validation; unknown ids throw '收藏不存在'. Both are a missing resource.
    if (cause instanceof ZodError || (cause instanceof Error && cause.message === '收藏不存在'))
      throw error(404, '收藏不存在');
    throw cause;
  }
  const { clipping, version } = found;
  if (!version) throw error(404, '此收藏尚未保存正文');
  if (event.url.searchParams.get('format') === 'snapshot')
    return new Response(JSON.stringify(version.raw_snapshot, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="clipping-${clipping.id}.json"`
      }
    });
  try {
    const bytes = await exportClipping(clipping, version);
    return new Response(new Uint8Array(bytes), {
      headers: {
        'content-type': 'application/zip',
        'content-disposition': `attachment; filename="clipping-${clipping.id}.zip"`
      }
    });
  } catch (e) {
    throw error(409, e instanceof Error ? e.message : '完整导出失败，请稍后重试');
  }
};
