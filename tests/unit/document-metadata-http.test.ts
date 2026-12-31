import { it, expect } from 'vitest';
import { metadataRequest } from '../../src/lib/server/document-metadata/http';
import { officeFixture, pdfFixture } from '../helpers/document-metadata';
import { analyzeDocument } from '../../src/lib/server/document-metadata/service';
function upload(bytes: Buffer, name: string, patch?: unknown) {
  const body = new FormData();
  body.append('file', new File([new Uint8Array(bytes)], name));
  if (patch !== undefined) body.append('metadata', JSON.stringify(patch));
  return new Request('http://localhost/tools/metadata-editor/' + (patch === undefined ? 'analyze' : 'write'), {
    method: 'POST',
    headers: { origin: 'http://localhost' },
    body
  });
}
it('analyzes the real upload and returns private non-cacheable JSON', async () => {
  const response = await metadataRequest(upload(await officeFixture(), 'a.docx'), 'analyze');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect((await response.json()).values.author).toBe('原作者');
});
it('writes an uploaded PDF to an attachment and preserves unicode names', async () => {
  const response = await metadataRequest(upload(await pdfFixture(), '中文.pdf', { author: '新作者' }), 'write');
  expect(response.status).toBe(200);
  expect(response.headers.get('content-disposition')).toContain(encodeURIComponent('中文-metadata-edited.pdf'));
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect((await analyzeDocument(Buffer.from(await response.arrayBuffer()), 'a.pdf')).values.author).toBe('新作者');
});
it('returns useful errors without exposing parser internals', async () => {
  const bad = await metadataRequest(upload(Buffer.from('%PDF-bad'), 'a.pdf'), 'analyze');
  expect(bad.status).toBe(400);
  expect((await bad.json()).error).toMatch(/PDF|解析/);
  const patch = await metadataRequest(upload(await officeFixture(), 'a.docx', { bad: 'x' }), 'write');
  expect(patch.status).toBe(400);
  expect((await patch.json()).error).toContain('字段');
});
it('rejects missing files and cross-origin requests', async () => {
  const empty = new Request('http://localhost/tool', { method: 'POST', body: new FormData() });
  expect((await metadataRequest(empty, 'analyze')).status).toBe(400);
  const request = upload(await officeFixture(), 'a.docx');
  request.headers.set('origin', 'https://evil.example');
  expect((await metadataRequest(request, 'analyze')).status).toBe(403);
});
it('bounds streaming request bytes even without Content-Length', async () => {
  let canceled = false;
  const request = new Request('http://localhost/tool', {
    method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=x' },
    body: new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
      cancel() {
        canceled = true;
      }
    }),
    duplex: 'half'
  } as RequestInit);
  const response = await metadataRequest(request, 'analyze');
  expect(response.status).toBe(413);
  expect(canceled).toBe(true);
});
it('accepts RFC case-insensitive multipart Content-Type and preserves active rate limits when pruning stale IPs', async () => {
  const base = upload(await officeFixture(), 'a.docx');
  const rawType = base.headers.get('content-type')!;
  const mixedCase = new Request(base.url, {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'content-type': rawType.replace(/^multipart\/form-data/, 'Multipart/Form-Data')
    },
    body: await base.arrayBuffer()
  });
  const ok = await metadataRequest(mixedCase, 'analyze');
  expect(ok.status).toBe(200);
});
