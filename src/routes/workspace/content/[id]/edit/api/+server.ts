import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { ContentRepository } from '$lib/server/content/repository';
import { EditorService } from '$lib/server/content/editor';
import { renderMarkdown } from '$lib/server/markdown/render';
import { requireOwner } from '$lib/server/auth/require-owner';
import { EditorInputError, parseEditRequest, editorErrorMessage } from '$lib/server/content/editor-input';
import type { RequestHandler } from './$types';

const maxBodyBytes = 2 * 1024 * 1024;
class RequestBodyTooLargeError extends Error {}

function declaredBodyIsTooLarge(request: Request): boolean {
  const value = request.headers.get('content-length')?.trim();
  return !!value && /^\d+$/.test(value) && Number(value) > maxBodyBytes;
}

async function readJsonWithinLimit(request: Request): Promise<unknown> {
  if (declaredBodyIsTooLarge(request)) throw new RequestBodyTooLargeError();
  if (!request.body) return JSON.parse('');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    bytes += value.byteLength;
    if (bytes > maxBodyBytes) {
      try {
        await reader.cancel();
      } catch (error) {
        void error;
      }
      throw new RequestBodyTooLargeError();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(body));
}

export const POST: RequestHandler = async (event) => {
  requireOwner(event);
  const id = event.params.id;
  try {
    let raw: unknown;
    try {
      raw = await readJsonWithinLimit(event.request);
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) return json({ error: '请求过大' }, { status: 413 });
      throw new EditorInputError();
    }
    const input = parseEditRequest(raw);
    if (input.action === 'preview') return json(await renderMarkdown(input.body, 'preview'));
    if (input.action === 'save') {
      const result = await new ContentRepository(getDb()).saveDraft(id, input.patch, input.revision);
      return json({ ...result, savedAt: new Date().toISOString() }, { status: 'kind' in result ? 409 : 200 });
    }
    const editor = new EditorService(getDb());
    if (input.action === 'snapshot') return json({ versionId: await editor.snapshot(id, input.revision, 'manual') });
    const result = await editor.restoreVersion(id, input.versionId, input.revision);
    return json(result, { status: 'kind' in result ? 409 : 200 });
  } catch (e) {
    return json({ error: editorErrorMessage(e) }, { status: 400 });
  }
};

export const GET: RequestHandler = async (event) => {
  requireOwner(event);
  const headers = { 'cache-control': 'private, no-store' };
  const version = event.url.searchParams.get('version'),
    cursor = event.url.searchParams.get('cursor');
  const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  if (
    !uuid.test(event.params.id) ||
    (version !== null && !uuid.test(version)) ||
    (cursor !== null && !uuid.test(cursor)) ||
    (version !== null && cursor !== null)
  )
    return json({ error: '历史请求格式无效' }, { status: 400, headers });
  try {
    const editor = new EditorService(getDb());
    return json(
      version ? await editor.version(event.params.id, version) : await editor.history(event.params.id, cursor),
      { headers }
    );
  } catch (cause) {
    if (cause instanceof Error && cause.message === '版本不存在')
      return json({ error: '版本不存在' }, { status: 404, headers });
    if (cause instanceof Error && cause.message === '历史游标无效')
      return json({ error: '历史游标无效' }, { status: 400, headers });
    return json({ error: '历史版本加载失败，请重试' }, { status: 500, headers });
  }
};
