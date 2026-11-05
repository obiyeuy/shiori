import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RequestEvent } from '@sveltejs/kit';

const state = vi.hoisted(() => ({
  root: '',
  row: null as null | {
    media_key: string;
    variant: string;
    file_key: string;
    mime: string;
    bytes: number | string;
    public_at: Date | null;
    name: string;
  }
}));
vi.mock('../../src/lib/server/db/client.js', () => ({
  getDb: () => ({ query: async () => ({ rows: state.row ? [state.row] : [] }) })
}));
vi.mock('../../src/lib/server/config.js', () => ({ runtimeConfigFromEnv: () => ({ mediaRoot: state.root }) }));

import { serveMedia } from '../../src/lib/server/media/http';

const key = '38631485-3946-4c6e-941d-e64047e70a6e';
function event(owner = false, range?: string): RequestEvent {
  const url = new URL(`http://localhost/media/${owner ? 'private' : 'public'}/${key}`);
  return {
    request: new Request(url, { headers: range ? { range } : undefined }),
    params: { key },
    url,
    locals: { owner: owner ? {} : null }
  } as unknown as RequestEvent;
}
async function fixture(content: string, recordedBytes: number | string, publicAt: Date | null = new Date()) {
  state.root = await mkdtemp(join(tmpdir(), 'personal-site-media-integrity-'));
  await writeFile(join(state.root, 'display.bin'), content);
  state.row = {
    media_key: key,
    variant: 'display',
    file_key: 'display.bin',
    mime: 'application/octet-stream',
    bytes: recordedBytes,
    public_at: publicAt,
    name: 'display.bin'
  };
}

beforeEach(() => {
  state.row = null;
});

describe('media response file integrity', () => {
  it.each([
    { content: '012', recordedBytes: 10, label: 'truncated' },
    { content: '0123456789', recordedBytes: 3, label: 'larger than registered' },
    { content: '012', recordedBytes: -1, label: 'negative metadata' },
    { content: '012', recordedBytes: 'not-a-number', label: 'invalid metadata' },
    { content: '012', recordedBytes: 9007199254740992, label: 'unsafe metadata' }
  ])('rejects a $label file before returning successful download headers', async ({ content, recordedBytes }) => {
    await fixture(content, recordedBytes);
    const response = await serveMedia(event(), false);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('accept-ranges')).toBeNull();
    expect(await response.text()).toBe('媒体不存在或无法读取');
  });

  it('preserves a complete file and PostgreSQL bigint string metadata', async () => {
    await fixture('0123456789', '10');
    const response = await serveMedia(event(), false);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-length')).toBe('10');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await response.text()).toBe('0123456789');
  });

  it('preserves legal ranges for a complete file', async () => {
    await fixture('0123456789', 10);
    const response = await serveMedia(event(false, 'bytes=2-5'), false);
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(response.headers.get('content-length')).toBe('4');
    expect(await response.text()).toBe('2345');
  });

  it('keeps a registered empty file readable without a stream', async () => {
    await fixture('', 0);
    const response = await serveMedia(event(), false);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-length')).toBe('0');
    expect(await response.text()).toBe('');
  });

  it('retains the public authorization boundary and owner access', async () => {
    await fixture('012', 3, null);
    const denied = await serveMedia(event(), false);
    expect(denied.status).toBe(404);
    const response = await serveMedia(event(true), true);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('012');
  });

  it('rejects a corrupt private file even for its owner', async () => {
    await fixture('012', 10, null);
    const response = await serveMedia(event(true), true);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('媒体不存在或无法读取');
  });
});
