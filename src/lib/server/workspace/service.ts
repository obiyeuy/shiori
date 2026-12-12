import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { transaction } from '../db/transaction.js';
import { audit } from '../audit/events.js';
import type { OwnerContext } from '../auth/service.js';
import { getContentStore } from '../content/store.js';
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
export class WorkspaceService {
  constructor(private pool: Pool) {}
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
        featured: z.array(z.string().regex(/^(article|note)\/[a-z0-9]+(?:-[a-z0-9]+)*$/)).max(3),
        projects: z.array(z.string().regex(/^project\/[a-z0-9]+(?:-[a-z0-9]+)*$/)).max(3),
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
      const snapshot = await getContentStore().getSnapshot();
      for (const id of [...value.featured, ...value.projects]) {
        if (!snapshot.documents.some((doc) => doc.key === id)) throw new Error('首页只能选择对应类型的公开内容');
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
