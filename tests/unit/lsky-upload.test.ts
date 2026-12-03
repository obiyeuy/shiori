import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { lskyConfigFromEnv, uploadToLsky, trustedImageUrl } from '../../src/lib/server/media/lsky.js';

let mode: 'ok' | 'wrong-host' | 'failure' | 'wrong-bytes' = 'ok';
let uploads = 0;
const bytes = Buffer.from('synthetic-image-bytes');
const config = {
  token: 'deployment-test-token',
  albumId: 2,
  uploadUrl: 'https://img.20031224.xyz/api/v1/upload',
  imageHost: 'https://img.20031224.xyz'
};
const transport: typeof fetch = async (_url, options) => {
  uploads++;
  const form = options?.body as FormData;
  expect((options?.headers as Record<string, string>).authorization).toBe(`Bearer ${config.token}`);
  expect(form.get('album_id')).toBe('2');
  expect(Buffer.from(await (form.get('file') as File).arrayBuffer())).toEqual(bytes);
  const payload =
    mode === 'failure'
      ? { status: false, message: `untrusted error ${config.token}` }
      : {
          status: true,
          data: {
            key: 'remote-test-key',
            md5: createHash('md5')
              .update(mode === 'wrong-bytes' ? 'changed' : bytes)
              .digest('hex'),
            links: {
              url: mode === 'wrong-host' ? 'https://evil.test/a.png' : 'https://img.20031224.xyz/i/blog/test.png'
            }
          }
        };
  return new Response(JSON.stringify(payload), {
    status: mode === 'failure' ? 422 : 200,
    headers: { 'content-type': 'application/json' }
  });
};

describe('Lsky blog image hosting', () => {
  it('is disabled without credentials and rejects partial configuration', () => {
    expect(lskyConfigFromEnv({})).toBeNull();
    expect(() => lskyConfigFromEnv({ LSKY_TOKEN: config.token })).toThrow();
    expect(() => lskyConfigFromEnv({ LSKY_TOKEN: config.token, LSKY_ALBUM_ID: '-1' })).toThrow();
    expect(
      lskyConfigFromEnv({
        LSKY_TOKEN: config.token,
        LSKY_ALBUM_ID: '2',
        LSKY_UPLOAD_URL: config.uploadUrl,
        LSKY_IMAGE_HOST: config.imageHost
      })
    ).toEqual(config);
  });
  it('only trusts image URLs on the configured HTTPS image host', () => {
    expect(trustedImageUrl('https://img.20031224.xyz/i/blog/a.png')).toBe(true);
    for (const url of [
      'http://img.20031224.xyz/i/a.png',
      'https://img.20031224.xyz.evil.test/i/a.png',
      'https://img.20031224.xyz/login',
      'https://x:secret@img.20031224.xyz/i/a.png',
      'javascript:alert(1)'
    ])
      expect(trustedImageUrl(url)).toBe(false);
  });
  it('uploads to the requested album and checks original bytes before returning the remote mapping', async () => {
    mode = 'ok';
    const result = await uploadToLsky({ bytes, mime: 'image/png', filename: 'blog.png' }, config, transport);
    expect(result).toMatchObject({ remoteKey: 'remote-test-key', url: 'https://img.20031224.xyz/i/blog/test.png' });
    expect(uploads).toBe(1);
  });
  it('rejects untrusted URLs, failed uploads and changed bytes without exposing credentials', async () => {
    for (const next of ['wrong-host', 'failure', 'wrong-bytes'] as const) {
      mode = next;
      await expect(
        uploadToLsky({ bytes, mime: 'image/png', filename: 'blog.png' }, config, transport)
      ).rejects.toThrow();
      try {
        await uploadToLsky({ bytes, mime: 'image/png', filename: 'blog.png' }, config, transport);
      } catch (error) {
        expect(String(error)).not.toContain(config.token);
      }
    }
  });
});
