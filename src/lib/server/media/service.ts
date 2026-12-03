import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { inspectUpload } from './validation.js';
import { uploadToLsky, type LskyConfig } from './lsky.js';
import { loadImageHost } from './settings.js';

export type Media = {
  key: string;
  name: string;
  mime: string;
  bytes: number;
  state: 'pending' | 'processing' | 'ready' | 'failed';
  error: string | null;
  animated: boolean;
  width: number | null;
  height: number | null;
  url?: string;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export class MediaService {
  constructor(
    private pool: Pool,
    private options: { config?: LskyConfig; request?: typeof fetch } | string = {}
  ) {}
  async stageUpload(input: { name: string; bytes: Buffer }): Promise<Media> {
    const meta = await inspectUpload(input.bytes, input.name);
    if (!meta.mime.startsWith('image/')) throw new Error('图床仅接受图片，PDF 和视频请使用外部附件链接');
    const options = typeof this.options === 'string' ? {} : this.options;
    const config = options.config ?? (await loadImageHost(this.pool));
    const remote = await uploadToLsky({ ...input, mime: meta.mime, filename: input.name }, config, options.request);
    const key = randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "INSERT INTO media(key,name,mime,bytes,state,width,height,animated,processed_at,processor) VALUES($1,$2,$3,$4,'ready',$5,$6,$7,now(),$8)",
        [
          key,
          input.name.slice(0, 200),
          meta.mime,
          input.bytes.length,
          meta.width ?? null,
          meta.height ?? null,
          meta.animated,
          JSON.stringify({ provider: 'lsky' })
        ]
      );
      for (const variant of ['original', 'display']) {
        await client.query(
          "INSERT INTO media_variants(media_key,variant,file_key,mime,bytes,provider,remote_key,remote_url,remote_album_id) VALUES($1,$2,NULL,$3,$4,'lsky',$5,$6,$7)",
          [key, variant, meta.mime, input.bytes.length, remote.remoteKey, remote.url, config.albumId]
        );
      }
      await client.query('COMMIT');
    } catch {
      await client.query('ROLLBACK');
      throw new Error('图床已接收图片，但本站登记失败；请先核对图床相册再重试');
    } finally {
      client.release();
    }
    return { ...(await this.get(key)), url: remote.url };
  }
  async get(key: string, db: Pool | PoolClient = this.pool): Promise<Media> {
    if (!uuid.test(key)) throw new Error('无效媒体键');
    const row = (
      await db.query(
        "SELECT m.*,v.remote_url AS url FROM media m LEFT JOIN media_variants v ON v.media_key=m.key AND v.variant='display' WHERE m.key=$1",
        [key]
      )
    ).rows[0];
    if (!row) throw new Error('媒体不存在');
    return row;
  }
  async process(key: string): Promise<void> {
    if ((await this.get(key)).state !== 'ready') throw new Error('请重新选择图片上传，本站不保留本地待处理文件');
  }
  async authorizeMedia(
    owner: boolean,
    key: string,
    variant: string,
    db: Pool | PoolClient = this.pool
  ): Promise<{ url: string; mime: string; bytes: number; name: string }> {
    if (!uuid.test(key) || !['display', 'original'].includes(variant)) throw new Error('无效媒体键');
    const row = (
      await db.query(
        'SELECT v.*,m.name FROM media_variants v JOIN media m ON m.key=v.media_key WHERE media_key=$1 AND variant=$2',
        [key, variant]
      )
    ).rows[0];
    if (!row || (!owner && !row.public_at)) throw new Error('媒体不存在或未公开');
    let url: URL;
    try {
      url = new URL(row.remote_url);
    } catch {
      throw new Error('图片尚未迁移到图床');
    }
    if (row.provider !== 'lsky' || url.protocol !== 'https:' || url.username || url.password)
      throw new Error('图床图片地址无效');
    const bytes = Number(row.bytes);
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || !String(row.mime).startsWith('image/'))
      throw new Error('图床图片元数据无效');
    return { url: url.href, mime: row.mime, bytes, name: row.name };
  }
}
