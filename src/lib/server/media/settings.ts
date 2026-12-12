import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { lskyConfigFromEnv, type LskyConfig } from './lsky.js';
import type { Pool, PoolClient } from 'pg';

export type ImageHostSettings = {
  uploadUrl: string;
  imageHost: string;
  albumId: number;
  tokenConfigured: boolean;
  tokenCiphertext?: string;
};

const keyFor = (secret: string) => createHash('sha256').update(secret).digest();
const normalizeUrl = (value: string, label: string) => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label}必须是有效的 HTTP(S) 地址`);
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error(`${label}必须是不带账号密码和查询参数的 HTTPS 地址`);
  return url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/$/, ''));
};

export function validateImageHost(input: { uploadUrl: string; imageHost: string; albumId: number }) {
  if (!Number.isSafeInteger(input.albumId) || input.albumId < 1) throw new Error('图床相册 ID 无效');
  const uploadUrl = normalizeUrl(input.uploadUrl, '图床上传地址');
  const imageHost = normalizeUrl(input.imageHost, '图床图片域名');
  if (new URL(imageHost).protocol !== 'https:') throw new Error('图床图片域名必须使用 HTTPS');
  return { uploadUrl, imageHost, albumId: input.albumId };
}

export function encryptImageHostToken(token: string, sessionSecret: string) {
  if (!token || sessionSecret.length < 32) throw new Error('图床 token 或会话密钥无效');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(sessionSecret), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url')
  ].join(':');
}

export function decryptImageHostToken(ciphertext: string, sessionSecret: string) {
  const [version, ivValue, tagValue, encryptedValue] = ciphertext.split(':');
  if (version !== 'v1' || !ivValue || !tagValue || !encryptedValue || sessionSecret.length < 32)
    throw new Error('图床 token 存储值无效');
  const decipher = createDecipheriv('aes-256-gcm', keyFor(sessionSecret), Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64url')), decipher.final()]).toString('utf8');
}

export function publicImageHostSettings(value: Partial<ImageHostSettings> | null | undefined) {
  return {
    uploadUrl: value?.uploadUrl ?? 'https://img.20031224.xyz/api/v1/upload',
    imageHost: value?.imageHost ?? 'https://img.20031224.xyz',
    albumId: value?.albumId ?? 2,
    tokenConfigured: Boolean(value?.tokenCiphertext || value?.tokenConfigured)
  };
}

export function imageHostFromStored(
  value: Partial<ImageHostSettings> | null | undefined,
  sessionSecret: string
): LskyConfig | null {
  if (!value?.tokenCiphertext) return lskyConfigFromEnv();
  const normalized = validateImageHost({
    uploadUrl: String(value.uploadUrl),
    imageHost: String(value.imageHost),
    albumId: Number(value.albumId)
  });
  return { ...normalized, token: decryptImageHostToken(String(value.tokenCiphertext), sessionSecret) };
}

export async function loadImageHost(db: Pool | PoolClient): Promise<LskyConfig> {
  const value = (await db.query("SELECT value FROM site_settings WHERE key='image-host'")).rows[0]?.value;
  let config: LskyConfig | null;
  try {
    config = imageHostFromStored(value, process.env.SESSION_SECRET ?? '');
  } catch {
    throw new Error('图床配置无法读取，请在站点设置中重新保存令牌');
  }
  if (!config) throw new Error('请先在站点设置中配置图床，本站不再保存本地图片');
  return config;
}

export function prepareImageHostSettings(
  input: { uploadUrl: string; imageHost: string; albumId: number; token: string },
  old: Partial<ImageHostSettings> | null | undefined,
  secret: string
): ImageHostSettings {
  const value = validateImageHost(input);
  if (!input.token && old?.uploadUrl !== value.uploadUrl) throw new Error('更换上传地址时需要填写该图床的新令牌');
  const tokenCiphertext = input.token ? encryptImageHostToken(input.token.trim(), secret) : old?.tokenCiphertext;
  if (!tokenCiphertext) throw new Error('首次配置需要填写图床 API 令牌');
  return { ...value, tokenConfigured: true, tokenCiphertext };
}

export async function testImageHost(config: LskyConfig, request: typeof fetch = fetch) {
  // One overall budget for all album pages, so a slow host cannot hold the request for minutes.
  const deadline = AbortSignal.timeout(20_000);
  try {
    for (let page = 1; page <= 10; page++) {
      const url = new URL('albums', config.uploadUrl);
      url.searchParams.set('page', String(page));
      const response = await request(url, {
        headers: { authorization: `Bearer ${config.token}`, accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)])
      });
      const result = await response.json();
      if (!response.ok || result.status !== true || !Array.isArray(result.data?.data)) break;
      const album = result.data.data.find((item: { id: number }) => Number(item.id) === config.albumId);
      if (album) return String(album.name);
      if (!result.data.next_page_url) break;
    }
  } catch {
    /* Do not echo upstream errors or credentials. */
  }
  throw new Error('连接测试失败，请检查上传 API 地址、令牌和相册 ID 是否属于同一账户');
}
