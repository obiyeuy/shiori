import { maxDocumentBytes } from '../../document-metadata.js';
import { processDocument } from './process.js';
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const BODY_READ_TIMEOUT_MS = 30_000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const MAX_RATE_KEYS = 2048;
const rateBuckets = new Map<string, number[]>();
let active = 0;

function checkIpRateLimit(ip: string | undefined): number {
  if (!ip) return 0;
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (rateBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.delete(ip);
    rateBuckets.set(ip, recent);
    return Math.max(1, Math.ceil((recent[0] + RATE_WINDOW_MS - now) / 1000));
  }
  recent.push(now);
  rateBuckets.delete(ip);
  if (rateBuckets.size >= MAX_RATE_KEYS) {
    for (const [key, timestamps] of rateBuckets) {
      if (!timestamps.length || timestamps[timestamps.length - 1] <= cutoff) rateBuckets.delete(key);
    }
    while (rateBuckets.size >= MAX_RATE_KEYS) {
      const oldest = rateBuckets.keys().next().value;
      if (!oldest) break;
      rateBuckets.delete(oldest);
    }
  }
  rateBuckets.set(ip, recent);
  return 0;
}
class RequestFailure extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const actual = new URL(origin),
      expected = new URL(request.url);
    if (actual.origin === expected.origin) return true;
    const local = new Set(['localhost', '127.0.0.1', '[::1]']);
    return (
      local.has(actual.hostname) &&
      local.has(expected.hostname) &&
      actual.protocol === expected.protocol &&
      actual.port === expected.port
    );
  } catch {
    return false;
  }
}
async function formData(request: Request) {
  const max = maxDocumentBytes + 1024 * 1024;
  if (Number(request.headers.get('content-length')) > max) throw new RequestFailure(413, '文件不能超过 50 MiB');
  const type = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data\s*;/i.test(type)) throw new RequestFailure(400, '请使用文件上传表单');
  const reader = request.body?.getReader();
  if (!reader) throw new RequestFailure(400, '请选择文件');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const deadline = Date.now() + BODY_READ_TIMEOUT_MS;
  try {
    while (true) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        await reader.cancel().catch(() => undefined);
        throw new RequestFailure(408, '文件上传超时，请重试');
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new RequestFailure(408, '文件上传超时，请重试')), remaining);
        })
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });
      if (result.done) break;
      size += result.value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => undefined);
        throw new RequestFailure(413, '文件不能超过 50 MiB');
      }
      chunks.push(result.value);
    }
  } catch (error) {
    if (error instanceof RequestFailure && error.status === 408) {
      await reader.cancel().catch(() => undefined);
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
  try {
    return await new Response(Buffer.concat(chunks), { headers: { 'content-type': type } }).formData();
  } catch {
    throw new RequestFailure(400, '文件上传表单无效，请重新选择文件');
  }
}
export async function metadataRequest(
  request: Request,
  mode: 'analyze' | 'write',
  clientIp?: string
): Promise<Response> {
  if (!sameOrigin(request)) return Response.json({ error: '请求来源无效' }, { status: 403, headers });
  const retryAfter = checkIpRateLimit(clientIp);
  if (retryAfter > 0)
    return Response.json(
      { error: '请求过于频繁，请稍后重试' },
      { status: 429, headers: { ...headers, 'retry-after': String(retryAfter) } }
    );
  if (active >= 2)
    return Response.json(
      { error: '正在处理其他文档，请稍后重试' },
      { status: 429, headers: { ...headers, 'retry-after': '5' } }
    );
  active++;
  try {
    const form = await formData(request);
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) throw new RequestFailure(400, '请选择非空文件');
    if (file.size > maxDocumentBytes) throw new RequestFailure(413, '文件不能超过 50 MiB');
    if (form.getAll('file').length !== 1) throw new RequestFailure(400, '每次只能处理一个文件');
    let patch: unknown;
    if (mode === 'write') {
      const text = form.get('metadata');
      if (typeof text !== 'string' || text.length > 100000) throw new RequestFailure(400, '元数据字段格式无效');
      try {
        patch = JSON.parse(text);
      } catch {
        throw new RequestFailure(400, '元数据字段格式无效');
      }
    }
    const result = await processDocument(mode, Buffer.from(await file.arrayBuffer()), file.name, patch);
    if ('bytes' in result) {
      const rawExt = result.name.includes('.') ? (result.name.split('.').at(-1) ?? '') : '';
      const ext = /^[a-z0-9]{1,10}$/i.test(rawExt) ? rawExt.toLowerCase() : 'bin';
      return new Response(new Uint8Array(result.bytes), {
        headers: {
          ...headers,
          'content-type': result.mime,
          'content-disposition': `attachment; filename="document-metadata-edited.${ext}"; filename*=UTF-8''${encodeURIComponent(result.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`
        }
      });
    }
    return Response.json(result, { headers });
  } catch (error) {
    const message =
      error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
        ? error.message
        : '文档处理失败，请确认文件完整且未加密';
    return Response.json({ error: message }, { status: error instanceof RequestFailure ? error.status : 400, headers });
  } finally {
    active--;
  }
}
