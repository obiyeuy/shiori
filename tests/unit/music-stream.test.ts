import { describe, expect, it } from 'vitest';
import { createServer, type RequestListener } from 'node:http';
import { fetchStreamResponse } from '../../src/lib/server/music/stream';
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
describe('music stream lifecycle', () => {
  it('does not abort a delayed body after the header timeout, retaining Range', async () => {
    await withServer(
      (req, res) => {
        res.writeHead(206, { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-9/10' });
        res.flushHeaders();
        expect(req.headers.range).toBe('bytes=0-9');
        setTimeout(() => res.end('late-audio'), 400);
      },
      async (url) => {
        const response = await fetchStreamResponse(url, { headers: { range: 'bytes=0-9' } }, 200);
        expect(response.status).toBe(206);
        expect(response.headers.get('content-range')).toBe('bytes 0-9/10');
        expect(await response.text()).toBe('late-audio');
      }
    );
  });
  it('times out while headers are still pending', async () => {
    await withServer(
      () => {},
      async (url) => {
        await expect(fetchStreamResponse(url, {}, 30)).rejects.toHaveProperty('name', 'TimeoutError');
      }
    );
  });
  it('keeps caller cancellation active after receiving headers', async () => {
    await withServer(
      (_, res) => {
        res.writeHead(200);
        res.flushHeaders();
      },
      async (url) => {
        const controller = new AbortController();
        const response = await fetchStreamResponse(url, { signal: controller.signal }, 1000);
        controller.abort();
        await expect(response.text()).rejects.toHaveProperty('name', 'AbortError');
      }
    );
  });
});
