import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { CaptureMode, ClippingCard, ClippingVersion, SourceSnapshot } from '../../clippings/types.js';
import { captureModes } from '../../clippings/types.js';
import { canonicalUrl, discourseTarget, sourceUrl } from './url.js';
import { readRemote, type RemoteReader } from './fetch.js';
import { extractDiscourse, extractWeb } from './extract.js';
import { prepareSnapshot, type ImageUploader } from './images.js';
import { MediaService } from '../media/service.js';
import { renderMarkdown } from '../markdown/render.js';
import { requireWorkspaceSession } from '../workspace/service.js';
import type { OwnerContext } from '../auth/service.js';
import { transaction } from '../db/transaction.js';
import { audit } from '../audit/events.js';
import { requireClippingActor, type ClippingActor } from './auth.js';

const uuid = z.string().uuid();
const webUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      sourceUrl(value);
      return true;
    } catch {
      return false;
    }
  }, '来源链接无效');
const snapshotSchema = z.object({
  format: z.literal(1),
  kind: z.enum(['discourse', 'web', 'manual']),
  title: z.string().min(1).max(300),
  author: z.string().max(120),
  url: webUrl,
  fetchedAt: z.string().max(80),
  updatedAt: z.string().max(80).nullable(),
  totalPosts: z.number().int().nonnegative().nullable(),
  requestedPosts: z.array(z.number().int().positive()).max(100),
  warnings: z.array(z.string().max(500)).max(100),
  incomplete: z.boolean().optional(),
  posts: z
    .array(
      z.object({
        number: z.number().int().positive(),
        author: z.string().max(120),
        name: z.string().max(120),
        html: z.string().max(1024 * 1024),
        markdown: z
          .string()
          .max(1024 * 1024)
          .optional(),
        url: webUrl,
        createdAt: z.string().max(80).nullable(),
        updatedAt: z.string().max(80).nullable()
      })
    )
    .min(1)
    .max(1100)
});
const editable = z.object({
  collection: z.string().trim().max(100),
  tags: z.array(z.string().trim().min(1).max(50)).max(30),
  notes: z.string().max(50_000),
  archived: z.boolean()
});
const cardColumns = `c.id,c.source_url,c.canonical_url,c.source_host,c.title,c.author,c.status,c.mode,c.selection,
 c.collection,c.tags,c.notes,c.archived,c.current_version_id,c.last_error,c.created_at,c.updated_at,
 left(COALESCE(v.body_text,''),200) excerpt,COALESCE(jsonb_array_length(v.manifest->'images'),0) image_count,
 (SELECT count(*)::int FROM jsonb_array_elements(COALESCE(v.manifest->'images','[]'::jsonb)) image WHERE image->>'state'='failed') failed_images`;
export class ClippingService {
  private read: RemoteReader;
  private upload: ImageUploader;
  constructor(
    private pool: Pool,
    options: { read?: RemoteReader; upload?: ImageUploader } = {}
  ) {
    this.read = options.read ?? readRemote;
    this.upload = options.upload ?? ((input) => new MediaService(this.pool).stageUpload(input));
  }
  async add(
    owner: ClippingActor,
    input: { url: string; mode?: CaptureMode; selection?: number[]; collection?: string }
  ) {
    const canonical = canonicalUrl(input.url),
      target = discourseTarget(input.url);
    const mode = z.enum(captureModes).parse(input.mode ?? (target?.post ? 'selected' : 'author'));
    const selection = z
      .array(z.number().int().positive())
      .max(100)
      .parse(input.selection ?? (target?.post ? [target.post] : []));
    if (mode === 'selected' && !selection.length) throw new Error('请填写需要收藏的楼层');
    const collection = z
      .string()
      .trim()
      .max(100)
      .parse(input.collection ?? '');
    return transaction(this.pool, async (db) => {
      await requireClippingActor(db, owner);
      const id = randomUUID();
      const result = await db.query(
        `INSERT INTO clippings(id,canonical_url,source_url,source_host,title,mode,selection,collection)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(canonical_url) DO NOTHING RETURNING id`,
        [
          id,
          canonical,
          sourceUrl(input.url).href,
          new URL(canonical).hostname,
          target
            ? `Linux.do · ${target.topic}${target.post ? ` · 第 ${target.post} 楼` : ''}`
            : new URL(canonical).hostname,
          mode,
          JSON.stringify(selection),
          collection
        ]
      );
      if (!result.rowCount)
        return {
          id: (await db.query('SELECT id FROM clippings WHERE canonical_url=$1', [canonical])).rows[0].id as string,
          duplicate: true
        };
      await audit(db, 'clipping.created', { id, url: canonical }, owner.userId);
      return { id, duplicate: false };
    });
  }
  async list(
    input: {
      q?: string;
      host?: string;
      tag?: string;
      collection?: string;
      status?: string;
      archived?: boolean;
      page?: number;
    } = {}
  ) {
    const q = z
      .string()
      .max(200)
      .parse(input.q ?? '')
      .trim();
    const page = z
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(input.page ?? 1);
    const status = z.enum(['', 'pending', 'capturing', 'saved', 'partial', 'failed']).parse(input.status ?? '');
    const args = [q, input.host ?? '', input.tag ?? '', input.collection ?? '', status, input.archived ?? false];
    const where = `c.archived=$6 AND ($1='' OR strpos(lower(c.title||' '||c.notes||' '||c.author||' '||COALESCE(v.body_text,'')),lower($1))>0)
      AND ($2='' OR c.source_host=$2) AND ($3='' OR c.tags ? $3) AND ($4='' OR c.collection=$4) AND ($5='' OR c.status=$5)`;
    const result = await this.pool.query(
      `SELECT ${cardColumns} FROM clippings c LEFT JOIN clipping_versions v ON v.id=c.current_version_id
      WHERE ${where} ORDER BY c.updated_at DESC,c.id LIMIT 20 OFFSET $7`,
      [...args, (page - 1) * 20]
    );
    const total = await this.pool.query(
      `SELECT count(*) FROM clippings c LEFT JOIN clipping_versions v ON v.id=c.current_version_id WHERE ${where}`,
      args
    );
    const facets = await this.pool.query(`SELECT
      (SELECT COALESCE(json_agg(h),'[]') FROM (SELECT DISTINCT source_host FROM clippings ORDER BY source_host) h) hosts,
      (SELECT COALESCE(json_agg(g),'[]') FROM (SELECT DISTINCT collection FROM clippings WHERE collection<>'' ORDER BY collection) g) collections,
      (SELECT COALESCE(json_agg(t),'[]') FROM (SELECT DISTINCT jsonb_array_elements_text(tags) tag FROM clippings ORDER BY tag) t) tags,
      (SELECT count(*)::int FROM clippings WHERE NOT archived) count,
      (SELECT count(*)::int FROM clippings WHERE NOT archived AND status IN ('partial','failed')) attention`);
    return {
      items: result.rows as ClippingCard[],
      total: Number(total.rows[0].count),
      page,
      facets: facets.rows[0] as {
        hosts: { source_host: string }[];
        collections: { collection: string }[];
        tags: { tag: string }[];
        count: number;
        attention: number;
      }
    };
  }
  async get(id: string, versionId?: string | null) {
    uuid.parse(id);
    if (versionId) uuid.parse(versionId);
    const clipping = (
      await this.pool.query(
        `SELECT ${cardColumns} FROM clippings c LEFT JOIN clipping_versions v ON v.id=c.current_version_id WHERE c.id=$1`,
        [id]
      )
    ).rows[0] as ClippingCard | undefined;
    if (!clipping) throw new Error('收藏不存在');
    const chosen = versionId || clipping.current_version_id;
    const version = chosen
      ? ((await this.pool.query('SELECT * FROM clipping_versions WHERE id=$1 AND clipping_id=$2', [chosen, id]))
          .rows[0] as ClippingVersion | undefined)
      : undefined;
    if (versionId && !version) throw new Error('收藏版本不存在');
    const history = (
      await this.pool.query(
        'SELECT id,title,created_at FROM clipping_versions WHERE clipping_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100',
        [id]
      )
    ).rows as { id: string; title: string; created_at: string }[];
    const related = (
      await this.pool.query(
        "SELECT id,title FROM clippings WHERE id<>$1 AND NOT archived AND collection<>'' AND collection=$2 ORDER BY updated_at DESC LIMIT 12",
        [id, clipping.collection]
      )
    ).rows as { id: string; title: string }[];
    return { clipping, version: version ?? null, history, related };
  }
  async edit(owner: OwnerContext, id: string, input: unknown) {
    uuid.parse(id);
    const value = editable.parse(input);
    await transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      if (
        !(
          await db.query(
            'UPDATE clippings SET collection=$2,tags=$3,notes=$4,archived=$5,updated_at=now() WHERE id=$1 RETURNING id',
            [id, value.collection, JSON.stringify([...new Set(value.tags)]), value.notes, value.archived]
          )
        ).rowCount
      )
        throw new Error('收藏不存在');
      await audit(db, 'clipping.organized', { id }, owner.userId);
    });
  }
  async capture(
    owner: ClippingActor,
    id: string,
    options: {
      mode?: CaptureMode;
      selection?: number[];
      snapshot?: SourceSnapshot;
      retryImages?: boolean;
      importedImages?: import('../../clippings/types.js').ClippingImage[];
    } = {}
  ) {
    uuid.parse(id);
    const token = randomUUID();
    const leased = await transaction(this.pool, async (db) => {
      await requireClippingActor(db, owner);
      const row = (
        await db.query(
          `UPDATE clippings SET status='capturing',capture_token=$2,capture_started_at=now(),last_error=NULL
        WHERE id=$1 AND (capture_token IS NULL OR capture_started_at<now()-interval '10 minutes') RETURNING *`,
          [id, token]
        )
      ).rows[0];
      if (!row) throw new Error('收藏正在保存中，请稍后再试');
      return row as ClippingCard;
    });
    try {
      const previous = (await this.get(id)).version;
      const mode = z.enum(captureModes).parse(options.mode ?? leased.mode);
      const selection = z
        .array(z.number().int().positive())
        .max(100)
        .parse(options.selection ?? leased.selection);
      const extracted =
        options.snapshot ??
        (options.retryImages && previous
          ? previous.raw_snapshot
          : discourseTarget(leased.source_url)
            ? await extractDiscourse(leased.source_url, mode, selection, this.read)
            : await (async () => {
                const page = await this.read(leased.source_url);
                if (!/html|xhtml/i.test(page.contentType)) throw new Error('链接不是 HTML 网页，请导入正文');
                return extractWeb(page.bytes.toString('utf8'), page.url);
              })());
      if (Buffer.byteLength(JSON.stringify(extracted)) > 8 * 1024 * 1024)
        throw new Error('原始快照超过 8 MiB，请缩小保存范围');
      const snapshot = snapshotSchema.parse(extracted);
      if (canonicalUrl(snapshot.url) !== leased.canonical_url) throw new Error('快照来源与收藏链接不一致');
      const prepared = await prepareSnapshot(
        snapshot,
        mode,
        this.read,
        this.upload,
        previous?.manifest.images,
        options.retryImages,
        options.importedImages
      );
      const rendered = await renderMarkdown(prepared.body, 'preview');
      if (!rendered.hasContent) throw new Error('没有可保存的正文');
      const hash = createHash('sha256')
        .update(
          JSON.stringify({
            body: prepared.body,
            manifest: { ...prepared.manifest, sourceFetchedAt: '' },
            title: snapshot.title,
            author: snapshot.author
          })
        )
        .digest('hex');
      const partial =
        prepared.manifest.images.some((i) => i.state === 'failed') ||
        (snapshot.incomplete ?? snapshot.warnings.some((w) => !w.startsWith('仅保存当前页面正文')));
      const version = randomUUID();
      return await transaction(this.pool, async (db) => {
        await requireClippingActor(db, owner);
        const live = (await db.query('SELECT capture_token FROM clippings WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (live?.capture_token !== token) throw new Error('保存任务已由新的请求接管，请刷新查看');
        const unchanged = previous?.content_hash === hash;
        const versionId = unchanged ? previous.id : version;
        if (!unchanged)
          await db.query(
            `INSERT INTO clipping_versions(id,clipping_id,title,author,body_markdown,body_text,raw_snapshot,manifest,content_hash)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [
              version,
              id,
              snapshot.title,
              snapshot.author,
              prepared.body,
              rendered.text,
              JSON.stringify(snapshot),
              JSON.stringify(prepared.manifest),
              hash
            ]
          );
        await db.query(
          `UPDATE clippings SET title=$2,author=$3,current_version_id=$4,status=$5,mode=$6,selection=$7,
          capture_token=NULL,capture_started_at=NULL,last_error=NULL,updated_at=now() WHERE id=$1`,
          [
            id,
            snapshot.title,
            snapshot.author,
            versionId,
            partial ? 'partial' : 'saved',
            mode,
            JSON.stringify(selection)
          ]
        );
        await audit(db, 'clipping.captured', { id, version: versionId, unchanged, partial }, owner.userId);
        return { id, versionId, partial, unchanged };
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : '收藏保存失败';
      await this.pool.query(
        `UPDATE clippings SET status=CASE WHEN current_version_id IS NULL THEN 'failed' ELSE
        CASE WHEN EXISTS(SELECT 1 FROM clipping_versions v WHERE v.id=current_version_id AND
          (EXISTS(SELECT 1 FROM jsonb_array_elements(v.manifest->'images') i WHERE i->>'state'='failed') OR
          COALESCE((v.raw_snapshot->>'incomplete')::boolean,EXISTS(SELECT 1 FROM jsonb_array_elements_text(v.manifest->'warnings') warning WHERE warning NOT LIKE '仅保存当前页面正文%')))) THEN 'partial' ELSE 'saved' END END,
        last_error=$3,capture_token=NULL,capture_started_at=NULL,updated_at=now() WHERE id=$1 AND capture_token=$2`,
        [id, token, message.slice(0, 500)]
      );
      throw new Error(message, { cause: e });
    }
  }
  async makeResourceDraft(owner: OwnerContext, id: string) {
    const { clipping, version } = await this.get(id);
    if (!version) throw new Error('请先保存正文');
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      const contentId = randomUUID();
      const payload = {
        type: 'resource',
        title: version.title.slice(0, 120),
        slug: `saved-${contentId.slice(0, 8)}`,
        author: version.author,
        sourceName: clipping.source_host,
        sourceUrl: clipping.source_url,
        description: version.body_text.slice(0, 180),
        commentsEnabled: false,
        body: `> 本文为收藏副本。原作者：${version.author || '见来源'}；[原文](${clipping.source_url})；保存于 ${version.created_at}。\n\n${version.body_markdown}`
      };
      await db.query("INSERT INTO content_items(id,type) VALUES($1,'resource')", [contentId]);
      await db.query('INSERT INTO drafts(id,content_id,revision,payload) VALUES($1,$2,1,$3)', [
        randomUUID(),
        contentId,
        JSON.stringify(payload)
      ]);
      await audit(db, 'clipping.resource-draft', { id, contentId }, owner.userId);
      return contentId;
    });
  }
}
