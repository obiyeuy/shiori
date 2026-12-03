import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { MediaService } from '../../src/lib/server/media/service.js';
export const fakeLskyConfig = {
  uploadUrl: 'https://images.test/api/v1/upload',
  imageHost: 'https://images.test',
  albumId: 2,
  token: 'independent-test-token'
};
export function testMediaService(pool: Pool, request?: typeof fetch) {
  return new MediaService(pool, {
    config: fakeLskyConfig,
    request:
      request ??
      (async (_url, options) => {
        const file = (options!.body as FormData).get('file') as File;
        const bytes = Buffer.from(await file.arrayBuffer());
        const key = randomUUID();
        return Response.json({
          status: true,
          data: {
            key,
            links: { url: `https://images.test/i/${key}.png` },
            md5: createHash('md5').update(bytes).digest('hex')
          }
        });
      })
  });
}
