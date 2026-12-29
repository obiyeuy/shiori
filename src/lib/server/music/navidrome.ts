import { createHash, randomBytes } from 'node:crypto';
import { env } from '$env/dynamic/private';
import { fetchStreamResponse } from './stream.js';
import {
  MusicServiceError,
  parseRandomSongsResponse,
  parsePublicPlaylistsResponse,
  parseSavedPlaylistResponse,
  type TrackSummary
} from './playlist.js';
import { validPlaylistId, type PlaylistSummary } from '../../music/types.js';
export { MusicServiceError, parseRandomSongsResponse, type TrackSummary } from './playlist.js';

const audioTypes = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/x-aac',
  'audio/flac',
  'audio/x-flac',
  'audio/ogg',
  'application/ogg',
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/vnd.wave',
  'audio/aiff',
  'audio/x-aiff'
]);
const coverTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif']);
export const mediaSecurityHeaders = {
  'x-content-type-options': 'nosniff',
  'content-security-policy': "sandbox; default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer'
};

function base(): string {
  let url: URL;
  try {
    url = new URL(env.NAVIDROME_URL || '');
  } catch {
    throw new MusicServiceError('not-configured');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const allowHttp = loopback || env.NAVIDROME_ALLOW_INSECURE_HTTP === 'true';
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && allowHttp)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new MusicServiceError('not-configured');
  }
  return url.href.replace(/\/+$/, '');
}

function upstreamUrl(method: string, params: Record<string, string> = {}): string {
  // Validate transport before generating or sending reusable Subsonic credentials.
  const upstream = base();
  const user = env.NAVIDROME_USER;
  const password = env.NAVIDROME_PASSWORD;
  if (!user || !password) throw new MusicServiceError('not-configured');
  const salt = randomBytes(8).toString('hex');
  const token = createHash('md5')
    .update(password + salt)
    .digest('hex');
  const query = new URLSearchParams({
    v: '1.16.1',
    c: 'personal-site',
    f: 'json',
    u: user,
    s: salt,
    t: token,
    ...params
  });
  return `${upstream}/rest/${method}?${query}`;
}

async function metadataResponse(url: string): Promise<Response> {
  try {
    // Even a same-origin redirect could downgrade transport or forward the query elsewhere.
    return await fetch(url, { signal: AbortSignal.timeout(7000), redirect: 'error' });
  } catch {
    throw new MusicServiceError('unavailable');
  }
}

async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => {});
}

function mediaType(response: Response): string {
  return (response.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
}

export const MAX_MUSIC_METADATA_BYTES = 1024 * 1024;
async function boundedJson(response: Response): Promise<unknown> {
  if (Number(response.headers.get('content-length')) > MAX_MUSIC_METADATA_BYTES) {
    await discard(response);
    throw new Error('响应过大');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('响应为空');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_MUSIC_METADATA_BYTES) {
        await reader.cancel();
        throw new Error('响应过大');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
}

async function call(method: string, params: Record<string, string> = {}): Promise<unknown> {
  const response = await metadataResponse(upstreamUrl(method, params));
  if (!response.ok) {
    await discard(response);
    throw new MusicServiceError(response.status === 401 || response.status === 403 ? 'authentication' : 'unavailable');
  }
  try {
    return await boundedJson(response);
  } catch {
    throw new MusicServiceError('invalid-response');
  }
}

export async function listSongs(): Promise<TrackSummary[]> {
  return parseRandomSongsResponse(await call('getRandomSongs', { size: '50' }));
}

export async function listPublicPlaylists(): Promise<PlaylistSummary[]> {
  return parsePublicPlaylistsResponse(await call('getPlaylists'));
}

export async function playlistSongs(id: string): Promise<TrackSummary[]> {
  if (!validPlaylistId(id)) throw new MusicServiceError('unavailable');
  return parseSavedPlaylistResponse(await call('getPlaylist', { id }), id);
}

export async function streamSong(id: string, request: Request): Promise<Response> {
  const url = upstreamUrl('stream', { id });
  const headers = new Headers({ 'accept-encoding': 'identity' });
  const range = request.headers.get('range');
  if (range) headers.set('range', range);
  let response: Response;
  try {
    response = await fetchStreamResponse(url, { headers, signal: request.signal, redirect: 'error' });
  } catch {
    throw new MusicServiceError('unavailable');
  }
  if (!response.ok) {
    await discard(response);
    return new Response(JSON.stringify({ error: '曲目暂不可播放' }), {
      status: response.status,
      headers: { 'content-type': 'application/json', ...mediaSecurityHeaders }
    });
  }
  const type = mediaType(response);
  if (!audioTypes.has(type)) {
    await discard(response);
    throw new MusicServiceError('invalid-response');
  }
  const encoded =
    !!response.headers.get('content-encoding') &&
    response.headers.get('content-encoding')!.toLowerCase() !== 'identity';
  if (encoded && response.status === 206) {
    await discard(response);
    throw new MusicServiceError('invalid-response');
  }
  const output = new Headers({ 'content-type': type, 'cache-control': 'private, max-age=60', ...mediaSecurityHeaders });
  for (const name of encoded ? [] : ['content-length', 'content-range', 'accept-ranges']) {
    const value = response.headers.get(name);
    if (value) output.set(name, value);
  }
  return new Response(response.body, { status: response.status, headers: output });
}

export async function coverSong(id: string): Promise<Response> {
  const response = await metadataResponse(upstreamUrl('getCoverArt', { id, size: '240' }));
  const type = mediaType(response);
  if (!response.ok || !coverTypes.has(type)) {
    await discard(response);
    return new Response(null, { status: 404, headers: mediaSecurityHeaders });
  }
  return new Response(response.body, {
    headers: { 'content-type': type, 'cache-control': 'private, max-age=3600', ...mediaSecurityHeaders }
  });
}
