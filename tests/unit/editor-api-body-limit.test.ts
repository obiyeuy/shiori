import { expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({
  getDb: vi.fn(),
  ContentRepository: vi.fn(),
  EditorService: vi.fn(),
  renderMarkdown: vi.fn(),
  requireOwner: vi.fn()
}));

vi.mock('$lib/server/db/client', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/content/repository', () => ({ ContentRepository: dependencies.ContentRepository }));
vi.mock('$lib/server/content/editor', () => ({ EditorService: dependencies.EditorService }));
vi.mock('$lib/server/markdown/render', () => ({ renderMarkdown: dependencies.renderMarkdown }));
vi.mock('$lib/server/auth/require-owner', () => ({ requireOwner: dependencies.requireOwner }));
vi.mock('$lib/server/content/editor-input', () => ({
  EditorInputError: class EditorInputError extends Error {
    constructor() {
      super('编辑请求格式无效');
    }
  },
  parseEditRequest: vi.fn(() => {
    throw new Error('parse should not run for these tests');
  }),
  editorErrorMessage: vi.fn((error: unknown) => (error instanceof Error ? error.message : '编辑操作失败，请重试'))
}));

import { POST } from '../../src/routes/workspace/content/[id]/edit/api/+server.js';

const limit = 2 * 1024 * 1024;
type Event = Parameters<typeof POST>[0];

function event(
  chunks: string[] | null,
  headers: Record<string, string> = {}
): { event: Event; cancelled: () => boolean } {
  let index = 0;
  let cancelled = false;
  const init: RequestInit & { duplex: 'half' } = {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    duplex: 'half'
  };
  if (chunks) {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index < chunks.length) controller.enqueue(new TextEncoder().encode(chunks[index++]));
        else controller.close();
      },
      cancel() {
        cancelled = true;
      }
    });
    init.body = stream;
  }
  const request = new Request('http://editor.test/workspace/content/content-id/edit/api', init);
  return {
    event: {
      params: { id: 'content-id' },
      locals: { owner: { userId: 'owner', sessionId: 'session', reauthenticatedAt: new Date() } },
      request
    } as unknown as Event,
    cancelled: () => cancelled
  };
}

it('returns 413 and cancels the reader when an oversized JSON body omits content-length', async () => {
  const body = event(['{"action":"preview","body":"', 'x'.repeat(limit), '"}']);
  const response = await POST(body.event);
  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ error: '请求过大' });
  expect(body.cancelled()).toBe(true);
});

it('returns 413 when content-length claims less bytes than the actual JSON body', async () => {
  const body = event(['{"action":"preview","body":"', 'x'.repeat(limit), '"}'], { 'content-length': '1' });
  const response = await POST(body.event);
  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ error: '请求过大' });
  expect(body.cancelled()).toBe(true);
});

it('keeps malformed JSON as the existing 400 input error even with a malformed content-length', async () => {
  const response = await POST(event(['{'], { 'content-length': 'not-a-number' }).event);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: '编辑请求格式无效' });
});

it('keeps a null request body as the existing 400 input error', async () => {
  const response = await POST(event(null).event);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: '编辑请求格式无效' });
});
