import { lookup } from 'node:dns/promises';
import { isIP, BlockList } from 'node:net';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib';
import { setTimeout, clearTimeout } from 'node:timers';
import { sourceUrl } from './url.js';

export type RemotePage = { bytes: Buffer; url: string; contentType: string };
export type RemoteReader = (url: string, limit?: number) => Promise<RemotePage>;
const reservedIpv6 = new BlockList();
reservedIpv6.addSubnet('2001::', 23, 'ipv6');
reservedIpv6.addSubnet('2001:db8::', 32, 'ipv6');
reservedIpv6.addSubnet('2002::', 16, 'ipv6');
reservedIpv6.addSubnet('3fff::', 20, 'ipv6');
export function publicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  // Only global-unicast IPv6. Block transition, documentation and special-use ranges.
  return isIP(address) === 6 && /^[23]/i.test(address) && !reservedIpv6.check(address, 'ipv6');
}
export const readRemote: RemoteReader = async (input, limit = 8 * 1024 * 1024) => {
  let url = sourceUrl(input);
  for (let redirects = 0; redirects <= 5; redirects++) {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local'))
      throw new Error('不能收藏本机或内网地址');
    const addresses = isIP(hostname)
      ? [{ address: hostname, family: isIP(hostname) }]
      : await lookup(hostname, { all: true });
    if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
      throw new Error('不能访问本机、内网或保留网络地址');
    const pinned = addresses.find((a) => a.family === 4) ?? addresses[0];
    const result = await new Promise<{ bytes: Buffer; status: number; location?: string; type: string }>(
      (resolve, reject) => {
        const makeRequest = url.protocol === 'https:' ? httpsRequest : httpRequest;
        const req = makeRequest(
          url,
          {
            family: pinned.family,
            lookup: (_host, _options, callback) => callback(null, pinned.address, pinned.family),
            headers: {
              'user-agent': 'PersonalSiteClippings/1.0',
              accept: '*/*',
              'accept-encoding': 'gzip, deflate, br'
            }
          },
          (res) => {
            const status = res.statusCode ?? 0;
            if (status >= 300 && status < 400) {
              res.resume();
              resolve({ bytes: Buffer.alloc(0), status, location: res.headers.location, type: '' });
              return;
            }
            if (status < 200 || status >= 300) {
              res.resume();
              reject(
                new Error(
                  status === 404
                    ? '来源返回 404：帖子可能已删除或需要登录，尚未保存正文'
                    : status === 403
                      ? '来源拒绝匿名访问或要求浏览器验证，请使用手动导入'
                      : `来源返回 HTTP ${status}，请稍后重试`
                )
              );
              return;
            }
            if (Number(res.headers['content-length']) > limit) {
              res.destroy();
              reject(new Error('来源内容超过保存大小限制'));
              return;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            res.on('data', (chunk: Buffer) => {
              size += chunk.length;
              if (size > limit) {
                res.destroy(new Error('来源内容超过保存大小限制'));
                return;
              }
              chunks.push(chunk);
            });
            res.on('error', reject);
            res.on('end', () => {
              try {
                const encoded = Buffer.concat(chunks),
                  encoding = res.headers['content-encoding'];
                const options = { maxOutputLength: limit };
                const bytes =
                  encoding === 'gzip'
                    ? gunzipSync(encoded, options)
                    : encoding === 'deflate'
                      ? inflateSync(encoded, options)
                      : encoding === 'br'
                        ? brotliDecompressSync(encoded, options)
                        : encoded;
                if (bytes.length > limit) throw new Error('来源内容超过保存大小限制');
                resolve({ bytes, status, type: String(res.headers['content-type'] ?? '') });
              } catch {
                reject(new Error('来源内容解码失败或超过保存大小限制'));
              }
            });
          }
        );
        // Pin the resolved address to prevent DNS rebinding, including every redirect.
        const timer = setTimeout(() => req.destroy(new Error('来源响应超时，请稍后重试')), 25_000);
        req.on('close', () => clearTimeout(timer));
        req.on('error', reject);
        req.end();
      }
    );
    if (result.status >= 300 && result.status < 400) {
      if (!result.location) throw new Error('来源跳转地址无效');
      url = sourceUrl(new URL(result.location, url).href);
      continue;
    }
    return { bytes: result.bytes, url: url.href, contentType: result.type };
  }
  throw new Error('来源跳转次数过多');
};
