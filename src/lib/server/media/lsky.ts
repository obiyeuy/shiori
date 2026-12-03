import { createHash } from 'node:crypto';

export type LskyConfig = {
  uploadUrl: string;
  imageHost: string;
  token: string;
  albumId: number;
};

export type LskyUpload = {
  bytes: Buffer;
  mime: string;
  filename: string;
};

export type LskyRemoteImage = {
  remoteKey: string;
  url: string;
  md5: string;
};

function cleanUrl(value: string, label: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label}必须是有效的 HTTP(S) 地址`);
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error(`${label}必须是不带账号密码和查询参数的 HTTPS 地址`);
  return url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/$/, ''));
}

export function trustedImageUrl(value: string, imageHost = 'https://img.20031224.xyz') {
  try {
    const url = new URL(value);
    const host = new URL(imageHost);
    return (
      url.protocol === 'https:' &&
      host.protocol === 'https:' &&
      url.origin === host.origin &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith('/i/')
    );
  } catch {
    return false;
  }
}

export function lskyConfigFromEnv(input: Record<string, string | undefined> = process.env): LskyConfig | null {
  const token = input.LSKY_TOKEN?.trim() || '';
  const uploadUrl = input.LSKY_UPLOAD_URL?.trim() || '';
  const imageHost = input.LSKY_IMAGE_HOST?.trim() || '';
  const albumValue = input.LSKY_ALBUM_ID?.trim() || '';
  if (!token && !uploadUrl && !imageHost && !albumValue) return null;
  if (!token || !uploadUrl || !imageHost || !albumValue) throw new Error('图床设置不完整');
  const albumId = Number(albumValue);
  if (!Number.isSafeInteger(albumId) || albumId < 1) throw new Error('图床相册 ID 无效');
  return {
    token,
    albumId,
    uploadUrl: cleanUrl(uploadUrl, '图床上传地址'),
    imageHost: cleanUrl(imageHost, '图床图片域名')
  };
}

export async function uploadToLsky(
  file: LskyUpload,
  config: LskyConfig,
  request: typeof fetch = fetch
): Promise<LskyRemoteImage> {
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(file.bytes)], { type: file.mime }), file.filename);
  body.append('album_id', String(config.albumId));
  let response: Response;
  try {
    response = await request(config.uploadUrl, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.token}`, accept: 'application/json' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(30_000)
    });
  } catch {
    throw new Error('图床连接失败');
  }
  let payload: { status?: boolean; message?: string; data?: { key?: string; md5?: string; links?: { url?: string } } };
  try {
    payload = await response.json();
  } catch {
    throw new Error('图床返回了无效响应');
  }
  if (
    response.status === 429 ||
    (payload?.status !== true && /频率|频繁|每分钟|每小时|上传次数/.test(payload.message ?? ''))
  )
    throw new Error('图床上传频率受限，请稍后重试');
  if (!response.ok || payload?.status !== true) throw new Error('图床上传失败');
  const data = payload.data;
  const url = data?.links?.url;
  const remoteKey = typeof data?.key === 'string' ? data.key : '';
  const md5 = typeof data?.md5 === 'string' ? data.md5 : '';
  if (!remoteKey || !url || !trustedImageUrl(url, config.imageHost)) throw new Error('图床返回了不受信任的图片地址');
  const localMd5 = createHash('md5').update(file.bytes).digest('hex');
  if (md5 !== localMd5) throw new Error('图床返回的图片校验值不一致');
  return { remoteKey, url, md5: localMd5 };
}
