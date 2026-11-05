import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { transaction } from '../db/transaction.js';
import { audit } from '../audit/events.js';
import type { OwnerContext } from '../auth/service.js';
import { contentTypes } from '../content/types.js';
import { publicThemeSchema } from './identity.js';
const uuid = z.string().uuid();
const name = z.string().trim().min(1).max(100);
const safeUrl = z
  .string()
  .url()
  .max(2048)
  .refine((value) => {
    try {
      const u = new URL(value);
      return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password;
    } catch {
      return false;
    }
  }, '仅允许不含账号密码的 HTTP(S) 地址');
const safePublicUrl = safeUrl;
const textField = (max: number) => z.string().trim().max(max);
export async function requireWorkspaceSession(db: PoolClient, owner: OwnerContext, recent = false) {
  const result = await db.query(
    `SELECT s.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND u.role='owner' AND s.revoked_at IS NULL AND s.created_at>now()-interval '7 days' AND s.last_seen_at>now()-interval '24 hours' AND (NOT $3::boolean OR s.reauthenticated_at>now()-interval '10 minutes') FOR UPDATE OF s`,
    [owner.sessionId, owner.userId, recent]
  );
  if (!result.rowCount) throw new Error(recent ? '请先重新认证，再执行此操作' : '站长会话已失效，请重新登录');
}
export type ContentFilter = {
  type?: string;
  published?: string;
  archived?: string;
  schedule?: string;
  editing?: string;
  tags?: string[];
  q?: string;
  page?: number;
};
export type WorkspaceContent = {
  id: string;
  type: string;
  archived: boolean;
  public_version_id: string | null;
  title: string;
  excerpt: string;
  revision: number | null;
  updated_at: Date | null;
  schedule_status: string | null;
  schedule_id: string | null;
  editing: string;
  first_published_at: string | null;
  slug: string | null;
};
export class WorkspaceService {
  constructor(private pool: Pool) {}
  async contents(input: ContentFilter = {}) {
    const filter = z
      .object({
        type: z.enum(contentTypes).optional(),
        published: z.enum(['yes', 'no']).optional(),
        archived: z.enum(['yes', 'no', 'all']).default('no'),
        editing: z.enum(['changed', 'same', 'draft']).optional(),
        tags: z.array(uuid).max(100).default([]),
        q: z.string().max(100).default(''),
        schedule: z.enum(['pending', 'running', 'retrying', 'failed', 'none']).optional(),
        page: z.number().int().min(1).max(10000).default(1)
      })
      .parse(input);
    const result = await this.pool.query(
      `WITH matching AS (SELECT c.*,p.slug,CASE WHEN c.public_version_id IS NULL THEN 'draft' WHEN d.payload IS DISTINCT FROM p.payload THEN 'changed' ELSE 'same' END editing,COALESCE(NULLIF(btrim(d.payload->>'title'),''),CASE WHEN c.type='moment' THEN NULLIF(left(btrim(d.payload->>'body'),60),'') END,'未命名内容') title,left(COALESCE(NULLIF(btrim(d.payload->>'summary'),''),NULLIF(btrim(d.payload->>'description'),''),d.payload->>'body',''),160) excerpt,d.revision,d.updated_at,s.status schedule_status,s.id schedule_id FROM content_items c LEFT JOIN drafts d ON d.content_id=c.id LEFT JOIN public_content p ON p.version_id=c.public_version_id LEFT JOIN schedules s ON s.content_id=c.id AND s.status IN ('pending','running','retrying','failed') WHERE ($1::text IS NULL OR c.type=$1) AND ($2::text IS NULL OR (c.public_version_id IS NOT NULL)=($2='yes')) AND ($3::text='all' OR c.archived=($3='yes')) AND ($4::text IS NULL OR s.status=$4 OR ($4='none' AND s.id IS NULL)) AND ($6::text IS NULL OR (CASE WHEN c.public_version_id IS NULL THEN 'draft' WHEN d.payload IS DISTINCT FROM p.payload THEN 'changed' ELSE 'same' END)=$6) AND (cardinality($7::text[])=0 OR d.payload->'tags' ?| $7::text[]) AND ($8::text='' OR strpos(lower(COALESCE(d.payload->>'title','')||' '||COALESCE(d.payload->>'summary','')||' '||COALESCE(d.payload->>'body','')),lower($8))>0)) SELECT (SELECT count(*) FROM matching) total,COALESCE((SELECT json_agg(items) FROM (SELECT * FROM matching ORDER BY (schedule_status='failed') DESC NULLS LAST,(public_version_id IS NULL) DESC,updated_at DESC NULLS LAST,id LIMIT 20 OFFSET $5) items),'[]') items`,
      [
        filter.type ?? null,
        filter.published ?? null,
        filter.archived,
        filter.schedule ?? null,
        (filter.page - 1) * 20,
        filter.editing ?? null,
        filter.tags,
        filter.q
      ]
    );
    return {
      items: result.rows[0].items as WorkspaceContent[],
      total: Number(result.rows[0].total),
      page: filter.page
    };
  }
  async create(owner: OwnerContext, type: string) {
    const valid = z.enum(contentTypes).parse(type);
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      const id = randomUUID();
      await db.query('INSERT INTO content_items(id,type) VALUES($1,$2)', [id, valid]);
      await audit(db, 'content.created', { id, type: valid }, owner.userId);
      return id;
    });
  }
  async archive(owner: OwnerContext, id: string, archived: boolean) {
    uuid.parse(id);
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      if (!(await db.query('UPDATE content_items SET archived=$2 WHERE id=$1 RETURNING id', [id, archived])).rowCount)
        throw new Error('内容不存在');
      await audit(db, archived ? 'content.archived' : 'content.unarchived', { id }, owner.userId);
    });
  }
  async saveTag(owner: OwnerContext, input: unknown) {
    const value = z.object({ id: uuid.optional(), name }).strict().parse(input);
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      const id = value.id ?? randomUUID();
      if (value.id) {
        if (
          !(await db.query('UPDATE tags SET name=$2 WHERE id=$1 AND deleted_at IS NULL RETURNING id', [id, value.name]))
            .rowCount
        )
          throw new Error('标签不存在');
      } else await db.query('INSERT INTO tags(id,name) VALUES($1,$2)', [id, value.name]);
      await audit(db, 'tag.saved', { id }, owner.userId);
      return id;
    });
  }
  async deleteTag(owner: OwnerContext, id: string) {
    uuid.parse(id);
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      await db.query('SELECT pg_advisory_xact_lock(71624614)');
      if (
        !(await db.query('UPDATE tags SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING id', [id]))
          .rowCount
      )
        throw new Error('标签不存在');
      await db.query(
        "UPDATE drafts SET payload=jsonb_set(payload,'{tags}',(payload->'tags') - $1::text),revision=revision+1,updated_at=now() WHERE payload->'tags' ? $1",
        [id]
      );
      await audit(db, 'tag.deleted', { id }, owner.userId);
    });
  }
  async saveSeries(owner: OwnerContext, input: unknown) {
    const value = z
      .object({
        id: uuid.optional(),
        name,
        description: z.string().max(2000),
        cover: uuid.nullable().optional(),
        status: z.enum(['draft', 'public']),
        archived: z.boolean(),
        members: z.array(uuid).max(1000),
        kind: z.enum(['series', 'collection']).default('series'),
        sortOrder: z.enum(['manual', 'newest']).default('manual')
      })
      .strict()
      .parse(input);
    if (new Set(value.members).size !== value.members.length) throw new Error('系列成员不能重复');
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      await db.query('SELECT pg_advisory_xact_lock(71624613)');
      const id = value.id ?? randomUUID();

      const members = await db.query(
        "SELECT id FROM content_items WHERE id=ANY($1::uuid[]) AND type IN ('article','note')",
        [value.members]
      );
      if (members.rowCount !== value.members.length) throw new Error('系列只接受现有文章和笔记');
      if (value.cover) {
        const cover = await db.query(
          "SELECT 1 FROM media_variants WHERE media_key=$1 AND variant='display' AND public_at IS NOT NULL",
          [value.cover]
        );
        if (!cover.rowCount) throw new Error('封面须先具有公开展示授权');
      }
      if (value.id) {
        if (
          !(
            await db.query(
              'UPDATE series SET name=$2,description=$3,cover=$4,status=$5,archived=$6,sort_order=$7 WHERE id=$1 AND kind=$8 RETURNING id',
              [
                id,
                value.name,
                value.description,
                value.cover ?? null,
                value.status,
                value.archived,
                value.sortOrder,
                value.kind
              ]
            )
          ).rowCount
        )
          throw new Error('系列不存在');
      } else
        await db.query(
          'INSERT INTO series(id,name,description,cover,status,archived,sort_order,kind) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            id,
            value.name,
            value.description,
            value.cover ?? null,
            value.status,
            value.archived,
            value.sortOrder,
            value.kind
          ]
        );
      await db.query('DELETE FROM series_members WHERE series_id=$1', [id]);
      for (let index = 0; index < value.members.length; index++)
        await db.query('INSERT INTO series_members(content_id,series_id,position) VALUES($1,$2,$3)', [
          value.members[index],
          id,
          index
        ]);
      await audit(
        db,
        'series.saved',
        { id, members: value.members, status: value.status, archived: value.archived },
        owner.userId
      );
      return id;
    });
  }
  async saveService(owner: OwnerContext, input: unknown) {
    const value = z
      .object({
        id: uuid.optional(),
        name,
        url: safeUrl,
        status: z.enum(['unchecked', 'available', 'maintenance', 'unavailable']),
        host: textField(120).default(''),
        deployment: textField(120).default(''),
        composePath: textField(1000).default(''),
        isPublic: z.boolean().default(false),
        publicName: textField(100).default(''),
        publicDescription: textField(1000).default(''),
        publicUrl: z
          .union([safePublicUrl, z.literal('')])
          .transform((value) => value || null)
          .default(null),
        publicCategory: textField(80).default('其他'),
        sortOrder: z.coerce.number().int().min(-100000).max(100000).default(0)
      })
      .strict()
      .parse(input);
    if (value.isPublic && (!value.publicName || !value.publicDescription || !value.publicUrl))
      throw new Error('公开服务必须填写公开名称、公开说明和 HTTP(S) 地址');
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner);
      const id = value.id ?? randomUUID();
      const params = [
        id,
        value.name,
        value.url,
        value.status,
        value.host,
        value.deployment,
        value.composePath,
        value.isPublic,
        value.publicName || null,
        value.publicDescription,
        value.publicUrl,
        value.publicCategory,
        value.sortOrder
      ];
      if (value.id) {
        if (
          !(
            await db.query(
              'UPDATE service_links SET name=$2,url=$3,status=$4,status_updated_at=clock_timestamp(),host=$5,deployment=$6,compose_path=$7,is_public=$8,public_name=$9,public_description=$10,public_url=$11,public_category=$12,sort_order=$13 WHERE id=$1 RETURNING id',
              params
            )
          ).rowCount
        )
          throw new Error('服务不存在');
      } else
        await db.query(
          'INSERT INTO service_links(id,name,url,status,host,deployment,compose_path,is_public,public_name,public_description,public_url,public_category,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
          params
        );
      await audit(db, 'service.saved', { id, status: value.status, isPublic: value.isPublic }, owner.userId);
      return id;
    });
  }
  async saveSettings(owner: OwnerContext, input: unknown) {
    const value = z
      .object({
        siteName: name,
        intro: z.string().max(1000),
        publicTheme: publicThemeSchema.optional(),
        banner: z
          .object({
            desktop: uuid.nullable(),
            mobile: uuid.nullable(),
            x: z.number().min(0).max(100),
            y: z.number().min(0).max(100),
            credit: z.string().max(200),
            source: z.union([safeUrl, z.literal('')])
          })
          .optional(),
        grantBanner: z.boolean().default(false),
        featured: z.array(uuid).max(3),
        projects: z.array(uuid).max(3),
        giscus: z
          .object({
            enabled: z.boolean(),
            repo: z
              .string()
              .regex(/^[\w.-]+\/[\w.-]+$/)
              .optional(),
            repoId: z
              .string()
              .regex(/^[\w=-]{1,200}$/)
              .optional(),
            categoryId: z
              .string()
              .regex(/^[\w=-]{1,200}$/)
              .optional()
          })
          .strict()
      })
      .strict()
      .parse(input);
    if (value.giscus.enabled && (!value.giscus.repo || !value.giscus.repoId || !value.giscus.categoryId))
      throw new Error('启用评论需要完整配置');
    if (
      new Set(value.featured).size !== value.featured.length ||
      new Set(value.projects).size !== value.projects.length
    )
      throw new Error('首页内容不能重复');
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner, true);
      if (value.banner) {
        for (const key of [...new Set([value.banner.desktop, value.banner.mobile].filter(Boolean))]) {
          const media = (
            await db.query(
              "SELECT v.public_at FROM media_variants v JOIN media m ON m.key=v.media_key WHERE m.key=$1 AND m.state='ready' AND v.variant='display' FOR UPDATE OF v",
              [key]
            )
          ).rows[0];
          if (!media) throw new Error('Banner 图片尚未就绪');
          if (!media.public_at && !value.grantBanner) throw new Error('Banner 需要明确公开授权');
          await db.query(
            "UPDATE media_variants SET public_at=COALESCE(public_at,now()) WHERE media_key=$1 AND variant='display'",
            [key]
          );
        }
        await db.query(
          "INSERT INTO site_settings(key,value) VALUES('banner',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
          [JSON.stringify(value.banner)]
        );
      }
      for (const [ids, types] of [
        [value.featured, ['article', 'note']],
        [value.projects, ['project']]
      ] as const) {
        const found = await db.query(
          'SELECT id FROM content_items WHERE id=ANY($1::uuid[]) AND type=ANY($2::text[]) AND public_version_id IS NOT NULL',
          [ids, types]
        );
        if (found.rowCount !== ids.length) throw new Error('首页只能选择对应类型的公开内容');
      }
      await db.query(
        "INSERT INTO site_settings(key,value) VALUES('identity',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=(CASE WHEN jsonb_typeof(site_settings.value)='object' THEN site_settings.value ELSE '{}'::jsonb END)||excluded.value",
        [JSON.stringify({ siteName: value.siteName, intro: value.intro })]
      );
      for (const [key, data] of [
        ['featured-content', value.featured],
        ['home-projects', value.projects],
        ['giscus', value.giscus]
      ])
        await db.query(
          'INSERT INTO site_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
          [key, JSON.stringify(data)]
        );
      if (value.publicTheme)
        await db.query(
          "INSERT INTO site_settings(key,value) VALUES('public_theme',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
          [JSON.stringify(value.publicTheme)]
        );
      await audit(db, 'site.settings.saved', {}, owner.userId);
    });
  }

  async savePublicTheme(owner: OwnerContext, input: unknown) {
    const value = publicThemeSchema.parse(input);
    return transaction(this.pool, async (db) => {
      await requireWorkspaceSession(db, owner, true);
      await db.query(
        "INSERT INTO site_settings(key,value) VALUES('public_theme',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [JSON.stringify(value)]
      );
      await audit(db, 'site.public_theme.saved', {}, owner.userId);
    });
  }
}
