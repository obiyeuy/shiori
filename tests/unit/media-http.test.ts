import { describe, expect, it, vi } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RequestEvent } from '@sveltejs/kit';

const state = vi.hoisted(() => ({ file: null as null | { path: string; bytes: number; mime: string; name: string } }));
vi.mock('../../src/lib/server/db/client.js', () => ({ getDb: () => ({}) }));
vi.mock('../../src/lib/server/config.js', () => ({ runtimeConfigFromEnv: () => ({ mediaRoot: '/tmp/media-test' }) }));
vi.mock('../../src/lib/server/media/service.js', () => ({
  MediaService: class {
    async authorizeMedia() {
      if (!state.file) throw new Error('missing fixture');
      return state.file;
    }
  }
}));
const { parseByteRange, serveMedia } = await import('../../src/lib/server/media/http');

function event(method: 'GET' | 'HEAD', range?: string): RequestEvent {
  const headers = range ? { range } : undefined;
  return {
    request: new Request('http://localhost/media/public/demo', { method, headers }),
    params: { key: 'demo' },
    url: new URL('http://localhost/media/public/demo'),
    locals: { owner: null }
  } as unknown as RequestEvent;
}
async function fixture(bytes: Uint8Array) {
  const root = await mkdtemp(join(tmpdir(), 'personal-site-media-http-'));
  const path = join(root, 'demo.bin');
  await writeFile(path, bytes);
  state.file = { path, bytes: bytes.byteLength, mime: 'application/octet-stream', name: 'demo.bin' };
  return path;
}

describe('media byte range parsing', () => {
  it('supports open ended and suffix ranges while clamping explicit ends', () => {
    expect(parseByteRange('bytes=2-', 10)).toEqual({ start: 2, end: 9 });
    expect(parseByteRange('bytes=-4', 10)).toEqual({ start: 6, end: 9 });
    expect(parseByteRange('bytes=2-99', 10)).toEqual({ start: 2, end: 9 });
  });
  it('rejects malformed, empty and unsatisfiable ranges', () => {
    for (const value of ['bytes=', 'bytes=-0', 'bytes=10-', 'bytes=8-2', 'bytes=0-1,3-4'])
      expect(parseByteRange(value, 10)).toBe(false);
    expect(parseByteRange('bytes=-1', 0)).toBe(false);
  });
});

describe('media HTTP responses', () => {
  it('serves a suffix range with a correct 206 response', async () => {
    await fixture(new TextEncoder().encode('0123456789'));
    const response = await serveMedia(event('GET', 'bytes=-4'), false);
    expect(response.status).toBe(206);
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('content-range')).toBe('bytes 6-9/10');
    expect(response.headers.get('content-length')).toBe('4');
    expect(await response.text()).toBe('6789');
  });
  it('clamps a legal suffix range larger than JavaScript safe integers', async () => {
    await fixture(new TextEncoder().encode('0123456789'));
    const response = await serveMedia(event('GET', 'bytes=-999999999999999999999'), false);
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 0-9/10');
    expect(await response.text()).toBe('0123456789');
  });
  it('returns headers without a body for HEAD and preserves the range status', async () => {
    await fixture(new TextEncoder().encode('0123456789'));
    const response = await serveMedia(event('HEAD', 'bytes=-3'), false);
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 7-9/10');
    expect(response.headers.get('content-length')).toBe('3');
    expect(await response.text()).toBe('');
  });
  it('returns 416 with a satisfiable size marker for invalid ranges', async () => {
    await fixture(new TextEncoder().encode('0123456789'));
    const response = await serveMedia(event('GET', 'bytes=10-'), false);
    expect(response.status).toBe(416);
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('content-range')).toBe('bytes */10');
    expect(response.headers.get('content-length')).toBe('0');
    expect(await response.text()).toBe('');
  });
  it('serves an empty file without creating an invalid stream range', async () => {
    await fixture(new Uint8Array());
    const response = await serveMedia(event('GET'), false);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-length')).toBe('0');
    expect((await response.arrayBuffer()).byteLength).toBe(0);
  });
});
