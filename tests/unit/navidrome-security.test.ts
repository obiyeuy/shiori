import { createServer, type RequestListener } from 'node:http';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { musicEnv } = vi.hoisted(() => ({
  musicEnv: {
    NAVIDROME_URL: 'https://music.invalid',
    NAVIDROME_USER: 'test-user',
    NAVIDROME_PASSWORD: 'test-password',
    NAVIDROME_ALLOW_INSECURE_HTTP: ''
  }
}));
vi.mock('$env/dynamic/private', () => ({ env: musicEnv }));
import { coverSong, listSongs, streamSong } from '../../src/lib/server/music/navidrome';

const request = () => new Request('http://localhost/api/music/stream/song', { headers: { range: 'bytes=2-5' } });
const operations = [
  ['playlist', () => listSongs()],
  ['stream', () => streamSong('song', request())],
  ['cover', () => coverSong('song')]
] as const;
const playlistBody = { 'subsonic-response': { status: 'ok', randomSongs: { song: [] } } };

beforeEach(() => {
  musicEnv.NAVIDROME_URL = 'https://music.invalid';
  musicEnv.NAVIDROME_ALLOW_INSECURE_HTTP = '';
});
afterEach(() => vi.unstubAllGlobals());

async function withServer(handler: RequestListener, run: (url: string) => Promise<void>) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server did not start');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('music upstream credentials', () => {
  it('rejects compressed partial audio rather than presenting mismatched byte ranges', async () => {
    const compressed = gzipSync(Buffer.alloc(4096, 97));
    await withServer(
      (_req, res) => {
        res.writeHead(206, {
          'content-type': 'audio/mpeg',
          'content-encoding': 'gzip',
          'content-length': String(compressed.length),
          'content-range': `bytes 0-${compressed.length - 1}/${compressed.length}`
        });
        res.end(compressed);
      },
      async (upstream) => {
        musicEnv.NAVIDROME_URL = upstream;
        await expect(streamSong('song', request())).rejects.toMatchObject({ kind: 'invalid-response' });
      }
    );
  });
  it('does not forward compressed lengths or ranges for a decompressed audio response', async () => {
    const decoded = Buffer.alloc(4096, 97),
      compressed = gzipSync(decoded);
    let accepted = '';
    await withServer(
      (req, res) => {
        accepted = req.headers['accept-encoding'] ?? '';
        res.writeHead(200, {
          'content-type': 'audio/mpeg',
          'content-encoding': 'gzip',
          'content-length': String(compressed.length),
          'accept-ranges': 'bytes',
          'content-range': `bytes 0-${compressed.length - 1}/${compressed.length}`
        });
        res.end(compressed);
      },
      async (upstream) => {
        musicEnv.NAVIDROME_URL = upstream;
        const response = await streamSong('song', request());
        expect(response.headers.get('content-length')).toBeNull();
        expect(response.headers.get('content-range')).toBeNull();
        expect(response.headers.get('accept-ranges')).toBeNull();
        expect(Buffer.from(await response.arrayBuffer())).toEqual(decoded);
        expect(accepted.split(',').map((value) => value.trim())).toEqual(expect.arrayContaining(['identity']));
        expect(accepted.split(',').every((value) => value.trim() === 'identity')).toBe(true);
      }
    );
  });
  it.each([
    '',
    'http://203.0.113.10:4533',
    'http://127.0.0.1.attacker.invalid',
    'ftp://music.invalid',
    'not-a-url',
    'https://name:secret@music.invalid',
    'https://music.invalid?token=secret',
    'https://music.invalid#fragment'
  ])('rejects missing or unsafe configuration before sending credentials: %s', async (url) => {
    musicEnv.NAVIDROME_URL = url;
    let networkRequests = 0;
    vi.stubGlobal('fetch', async () => {
      networkRequests++;
      return Response.json(playlistBody);
    });
    for (const [, operation] of operations)
      await expect(operation()).rejects.toMatchObject({ kind: 'not-configured', message: '音乐服务尚未配置' });
    expect(networkRequests).toBe(0);
  });
  it.each(['', 'false', '1', 'TRUE'])(
    'does not mistake the insecure HTTP option %j for explicit true',
    async (option) => {
      musicEnv.NAVIDROME_URL = 'http://203.0.113.10:4533';
      musicEnv.NAVIDROME_ALLOW_INSECURE_HTTP = option;
      let networkRequests = 0;
      vi.stubGlobal('fetch', async () => {
        networkRequests++;
        return Response.json(playlistBody);
      });
      await expect(listSongs()).rejects.toMatchObject({ kind: 'not-configured' });
      expect(networkRequests).toBe(0);
    }
  );
  it.each(['https://music.invalid/prefix/', 'http://127.0.0.1:4533', 'http://localhost:4533', 'http://[::1]:4533'])(
    'allows HTTPS or an explicit loopback HTTP upstream: %s',
    async (url) => {
      musicEnv.NAVIDROME_URL = url;
      let requested: URL | undefined;
      vi.stubGlobal('fetch', async (input: string | URL) => {
        requested = new URL(input);
        return Response.json(playlistBody);
      });
      expect(await listSongs()).toEqual([]);
      expect(requested?.origin).toBe(new URL(url).origin);
      expect(requested?.pathname).toBe(new URL(url).pathname.replace(/\/$/, '') + '/rest/getRandomSongs');
      expect(requested?.searchParams.get('u')).toBe('test-user');
      expect(requested?.searchParams.get('size')).toBe('50');
    }
  );
  it('allows a public HTTP upstream only after explicit opt-in', async () => {
    musicEnv.NAVIDROME_URL = 'http://203.0.113.10:4533';
    musicEnv.NAVIDROME_ALLOW_INSECURE_HTTP = 'true';
    vi.stubGlobal('fetch', async () => Response.json(playlistBody));
    expect(await listSongs()).toEqual([]);
  });
  it.each(operations)(
    'prevents %s redirects from forwarding credentials to another origin',
    async (_name, operation) => {
      let redirectedRequests = 0;
      await withServer(
        (req, res) => {
          redirectedRequests++;
          if (req.url?.startsWith('/rest/getRandomSongs')) {
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(playlistBody));
          } else {
            res.setHeader('content-type', req.url?.startsWith('/rest/stream') ? 'audio/mpeg' : 'image/png');
            res.end('media');
          }
        },
        async (target) => {
          await withServer(
            (req, res) => {
              res.writeHead(302, { location: target + req.url });
              res.end();
            },
            async (source) => {
              musicEnv.NAVIDROME_URL = source;
              await expect(operation()).rejects.toMatchObject({ kind: 'unavailable', message: '音乐服务暂不可用' });
              expect(redirectedRequests).toBe(0);
            }
          );
        }
      );
    }
  );
  it.each(operations)('forbids automatic redirects on the HTTPS %s transport', async (_name, operation) => {
    let redirectPolicy: RequestRedirect | undefined;
    vi.stubGlobal('fetch', async (_input: string, init?: RequestInit) => {
      redirectPolicy = init?.redirect;
      throw new TypeError('redirect https://music.invalid to http://attacker.invalid?token=secret');
    });
    await expect(operation()).rejects.toMatchObject({ kind: 'unavailable', message: '音乐服务暂不可用' });
    expect(redirectPolicy).toBe('error');
  });
});

describe('music proxy media boundary', () => {
  it.each(['text/html', 'image/svg+xml', 'application/xml', 'application/octet-stream', '', 'audio/unknown'])(
    'rejects stream content %j and closes the upstream body',
    async (type) => {
      let cancelled = false;
      vi.stubGlobal(
        'fetch',
        async () =>
          new Response(
            new ReadableStream({
              cancel() {
                cancelled = true;
              }
            }),
            { headers: type ? { 'content-type': type } : {} }
          )
      );
      await expect(streamSong('song', request())).rejects.toMatchObject({
        kind: 'invalid-response',
        message: '音乐服务暂不可用'
      });
      expect(cancelled).toBe(true);
    }
  );
  it.each([
    'text/html',
    'image/svg+xml',
    'image/svg+xml; charset=utf-8',
    'image/unknown',
    '',
    'application/octet-stream'
  ])('rejects cover content %j and closes the upstream body', async (type) => {
    let cancelled = false;
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          new ReadableStream({
            cancel() {
              cancelled = true;
            }
          }),
          { headers: type ? { 'content-type': type } : {} }
        )
    );
    const response = await coverSong('song');
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
    expect(cancelled).toBe(true);
  });
  it.each([
    'audio/mpeg',
    'audio/mp4',
    'audio/flac',
    'audio/x-flac',
    'audio/ogg',
    'audio/wav',
    'audio/webm',
    'audio/aac'
  ])('streams safe audio %s with Range and response sandboxing', async (type) => {
    let receivedRange: string | null = null;
    vi.stubGlobal('fetch', async (_input: string, init?: RequestInit) => {
      receivedRange = new Headers(init?.headers).get('range');
      return new Response('song', {
        status: 206,
        headers: {
          'content-type': type,
          'content-length': '4',
          'content-range': 'bytes 2-5/10',
          'accept-ranges': 'bytes'
        }
      });
    });
    const response = await streamSong('song', request());
    expect(receivedRange).toBe('bytes=2-5');
    expect(response.status).toBe(206);
    expect(await response.text()).toBe('song');
    expect(response.headers.get('content-type')).toBe(type);
    expect(response.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(response.headers.get('content-length')).toBe('4');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toContain('sandbox');
  });
  it.each(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'])(
    'serves raster cover %s with response sandboxing',
    async (type) => {
      vi.stubGlobal('fetch', async () => new Response('cover', { headers: { 'content-type': type } }));
      const response = await coverSong('song');
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('cover');
      expect(response.headers.get('content-type')).toBe(type);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('content-security-policy')).toContain('sandbox');
    }
  );
  it('normalizes media types without trusting active MIME parameters', async () => {
    vi.stubGlobal(
      'fetch',
      async () => new Response('song', { headers: { 'content-type': 'Audio/MPEG; charset=utf-8' } })
    );
    const response = await streamSong('song', request());
    expect(response.headers.get('content-type')).toBe('audio/mpeg');
  });
});

describe('music proxy stream lifecycle compatibility', () => {
  it('propagates downstream stream cancellation without buffering the audio', async () => {
    let cancelled = false;
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          new ReadableStream({
            cancel() {
              cancelled = true;
            }
          }),
          { headers: { 'content-type': 'audio/mpeg' } }
        )
    );
    const response = await streamSong('song', request());
    await response.body?.cancel();
    expect(cancelled).toBe(true);
  });
  it('keeps request cancellation active after proxy response headers arrive', async () => {
    await withServer(
      (_req, res) => {
        res.writeHead(200, { 'content-type': 'audio/mpeg' });
        res.flushHeaders();
      },
      async (source) => {
        musicEnv.NAVIDROME_URL = source;
        const controller = new AbortController();
        const response = await streamSong(
          'song',
          new Request('http://localhost/api/music/stream/song', { signal: controller.signal })
        );
        controller.abort();
        await expect(response.text()).rejects.toHaveProperty('name', 'AbortError');
      }
    );
  });
});

it('cancels unbounded metadata streams and returns no upstream credentials in the failure', async () => {
  let cancelled = false;
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            controller.enqueue(new Uint8Array(1024 * 1024 + 1));
          },
          cancel() {
            cancelled = true;
          }
        })
      )
  );
  await expect(listSongs()).rejects.toMatchObject({ kind: 'invalid-response', message: '音乐服务暂不可用' });
  expect(cancelled).toBe(true);
});

describe('music stream input, range and upstream status boundaries', () => {
  it.each(['', '   ', 'x'.repeat(257), 'bad\nid', 'bad\x00id'])(
    'rejects invalid track id %j before calling upstream',
    async (id) => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      const response = await streamSong(id, request());
      expect(response.status).toBe(400);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.headers.get('content-security-policy')).toContain('sandbox');
      expect(fetchSpy).not.toHaveBeenCalled();
    }
  );

  it.each([
    'bytes=10-5',
    'bytes=0-1, 2-3',
    'bytes=-0',
    'bytes=-',
    'items=0-10',
    'bytes=abc-def',
    'bytes=0-1' + '0'.repeat(40)
  ])('rejects invalid or multi-range Range header %j before calling upstream', async (range) => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const response = await streamSong(
      'song',
      new Request('http://localhost/api/music/stream/song', { headers: { range } })
    );
    expect(response.status).toBe(416);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-security-policy')).toContain('sandbox');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(['bytes=0-', 'bytes=0-0', 'bytes=-512'])('forwards valid single byte range %s', async (range) => {
    let forwarded: string | null = null;
    vi.stubGlobal('fetch', async (_input: string, init?: RequestInit) => {
      forwarded = new Headers(init?.headers).get('range');
      return new Response('audio', { status: 206, headers: { 'content-type': 'audio/mpeg' } });
    });
    const response = await streamSong(
      'song',
      new Request('http://localhost/api/music/stream/song', { headers: { range } })
    );
    expect(response.status).toBe(206);
    expect(forwarded).toBe(range);
  });

  it('maps upstream 401/403 to authentication error, handles 304/204 safely, and marks 404/416 no-store', async () => {
    for (const status of [401, 403]) {
      vi.stubGlobal('fetch', async () => new Response('denied', { status }));
      await expect(streamSong('song', request())).rejects.toMatchObject({ kind: 'authentication' });
    }
    vi.stubGlobal('fetch', async () => new Response(null, { status: 304 }));
    await expect(streamSong('song', request())).rejects.toMatchObject({ kind: 'unavailable' });

    vi.stubGlobal('fetch', async () => new Response(null, { status: 204, headers: { 'content-type': 'audio/mpeg' } }));
    await expect(streamSong('song', request())).rejects.toMatchObject({ kind: 'invalid-response' });

    vi.stubGlobal(
      'fetch',
      async () => new Response('not satisfiable', { status: 416, headers: { 'content-range': 'bytes */1024' } })
    );
    const rangeErr = await streamSong('song', request());
    expect(rangeErr.status).toBe(416);
    expect(rangeErr.headers.get('cache-control')).toBe('private, no-store');
    expect(rangeErr.headers.get('content-range')).toBe('bytes */1024');
  });

  it('validates cover track ids, forwards content-length, and distinguishes upstream cover auth/availability failures', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    for (const id of ['', '   ', 'x'.repeat(257), 'bad\nid']) {
      const bad = await coverSong(id);
      expect(bad.status).toBe(400);
      expect(bad.headers.get('cache-control')).toBe('private, no-store');
      expect(bad.headers.get('content-security-policy')).toContain('sandbox');
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    for (const status of [401, 403]) {
      vi.stubGlobal('fetch', async () => new Response('denied', { status }));
      await expect(coverSong('song')).rejects.toMatchObject({ kind: 'authentication' });
    }
    for (const status of [500, 502, 503, 304]) {
      vi.stubGlobal('fetch', async () => new Response(status === 304 ? null : 'error', { status }));
      await expect(coverSong('song')).rejects.toMatchObject({ kind: 'unavailable' });
    }
    vi.stubGlobal(
      'fetch',
      async () => new Response('cover', { headers: { 'content-type': 'image/png', 'content-length': '5' } })
    );
    const ok = await coverSong('song');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-length')).toBe('5');
  });
});
