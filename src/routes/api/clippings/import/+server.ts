import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { getDb } from '$lib/server/db/client';
import { authenticateImport, ImportAuthError } from '$lib/server/clippings/auth';
import { importFromBrowser, uploadImportImage } from '$lib/server/clippings/import';
import type { RequestHandler } from './$types';
const headers = { 'cache-control': 'private, no-store' };
export const POST: RequestHandler = async (event) => {
  try {
    const pool = getDb(),
      actor = await authenticateImport(pool, event.request.headers.get('authorization'));
    if (event.request.headers.get('content-type')?.startsWith('application/octet-stream')) {
      if (Number(event.request.headers.get('content-length')) > 21 * 1024 * 1024)
        return json({ error: '单张图片最大 20 MiB' }, { status: 413, headers });
      const bytes = await boundedBody(event.request, 20 * 1024 * 1024);
      if (!bytes.byteLength) throw new Error('图片文件不能为空');
      return json(
        await uploadImportImage(
          pool,
          actor,
          event.url.searchParams.get('source') ?? '',
          Buffer.from(bytes),
          event.url.searchParams.get('name') || 'clipping-image'
        ),
        { headers }
      );
    }
    if (!event.request.headers.get('content-type')?.includes('application/json'))
      return json({ error: '请发送 JSON 正文或图片文件' }, { status: 415, headers });
    if (Number(event.request.headers.get('content-length')) > 8 * 1024 * 1024)
      return json({ error: '正文数据最大 8 MiB' }, { status: 413, headers });
    const bytes = await boundedBody(event.request, 8 * 1024 * 1024);
    if (bytes.byteLength > 8 * 1024 * 1024) return json({ error: '正文数据最大 8 MiB' }, { status: 413, headers });
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (payload?.action === 'ping') return json({ ok: true, format: 1, message: '收藏库连接成功' }, { headers });
    return json(await importFromBrowser(pool, actor, payload), { headers });
  } catch (e) {
    const status = e instanceof ImportAuthError ? e.status : 400;
    const message =
      e instanceof z.ZodError
        ? `导入数据有误：${e.issues[0]?.message}`
        : e instanceof SyntaxError
          ? 'JSON 格式无效'
          : e instanceof Error
            ? e.message
            : '收藏导入失败';
    return json({ error: message }, { status, headers });
  }
};
async function boundedBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw new Error('上传内容超过大小限制');
    }
    chunks.push(value);
  }
  const result = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
