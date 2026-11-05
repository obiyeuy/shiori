import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';

export const musicTracks = [
  { id: 'sample-a', title: '音频样本 A', artist: '浏览器测试', duration: 60, streamUrl: '/api/music/stream/sample-a' },
  { id: 'sample-b', title: '音频样本 B', artist: '浏览器测试', duration: 60, streamUrl: '/api/music/stream/sample-b' }
];
export type AudioTransfer = {
  id: string;
  range: string | null;
  bytes: number;
  started: number;
  closed?: number;
  finished?: boolean;
  status: number;
};

// Real browser audio decoding, backed by silent PCM rather than the user's Navidrome.
export async function mockMusic(page: Page) {
  const body = Buffer.alloc(44 + 60 * 8000 * 2);
  body.write('RIFF');
  body.writeUInt32LE(body.length - 8, 4);
  body.write('WAVEfmt ', 8);
  body.writeUInt32LE(16, 16);
  body.writeUInt16LE(1, 20);
  body.writeUInt16LE(1, 22);
  body.writeUInt32LE(8000, 24);
  body.writeUInt32LE(16000, 28);
  body.writeUInt16LE(2, 32);
  body.writeUInt16LE(16, 34);
  body.write('data', 36);
  body.writeUInt32LE(body.length - 44, 40);
  const transfers: AudioTransfer[] = [];
  let failNext = false,
    failPlaylistNext = false;
  const server: Server = createServer((req, res) => {
    const range = req.headers.range ?? null,
      start = Number(range?.match(/bytes=(\d+)-/)?.[1] ?? 0);
    const end = Math.min(Number(range?.match(/bytes=\d+-(\d+)/)?.[1] ?? body.length - 1), body.length - 1);
    const status = failNext ? 503 : range ? 206 : 200;
    failNext = false;
    const transfer: AudioTransfer = { id: req.url!.split('/').pop()!, range, bytes: 0, started: Date.now(), status };
    transfers.push(transfer);
    if (status === 503) {
      res.writeHead(503, { 'Access-Control-Allow-Origin': '*' });
      res.end();
      return;
    }
    res.writeHead(status, {
      'Content-Type': 'audio/wav',
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${body.length}` } : {})
    });
    let offset = start;
    const timer = setInterval(() => {
      const chunk = body.subarray(offset, Math.min(offset + 16384, end + 1));
      offset += chunk.length;
      transfer.bytes += chunk.length;
      res.write(chunk);
      if (offset > end) {
        clearInterval(timer);
        transfer.finished = true;
        res.end();
      }
    }, 20);
    res.on('close', () => {
      clearInterval(timer);
      transfer.closed = Date.now();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await page.route('**/api/music/playlist', (r) => {
    if (failPlaylistNext) {
      failPlaylistNext = false;
      return r.fulfill({ status: 503, json: { error: '音乐服务暂不可用' } });
    }
    return r.fulfill({ json: { items: musicTracks } });
  });
  await page.route('**/api/music/stream/**', (r) => r.continue({ url: origin + new URL(r.request().url()).pathname }));
  return {
    transfers,
    failNext: () => {
      failNext = true;
    },
    failPlaylistNext: () => {
      failPlaylistNext = true;
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    }
  };
}
