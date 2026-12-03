import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Pool, PoolClient } from 'pg';
import type { OwnerContext } from '../auth/service.js';
import { requireWorkspaceSession } from '../workspace/service.js';
import { transaction } from '../db/transaction.js';
import { audit } from '../audit/events.js';

export type ImportActor = { kind: 'clipping-import'; tokenId: string; userId: string };
export type ClippingActor = OwnerContext | ImportActor;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export async function requireClippingActor(db: PoolClient, actor: ClippingActor) {
  if (!('kind' in actor)) return requireWorkspaceSession(db, actor);
  if (
    !(
      await db.query(
        `SELECT t.id FROM clipping_import_tokens t JOIN users u ON u.id=t.user_id
    WHERE t.id=$1 AND t.user_id=$2 AND t.revoked_at IS NULL AND t.expires_at>now() AND u.role='owner' FOR SHARE OF t`,
        [actor.tokenId, actor.userId]
      )
    ).rowCount
  )
    throw new Error('收藏导入令牌已失效，请重新配对');
}
export async function createImportToken(pool: Pool, owner: OwnerContext, name: string) {
  const label = z.string().trim().min(1).max(80).parse(name);
  const token = 'clip_' + randomBytes(32).toString('hex'),
    id = randomUUID();
  return transaction(pool, async (db) => {
    await requireWorkspaceSession(db, owner, true);
    await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner.userId]);
    const count = Number(
      (
        await db.query(
          'SELECT count(*) FROM clipping_import_tokens WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()',
          [owner.userId]
        )
      ).rows[0].count
    );
    if (count >= 10) throw new Error('最多保留 10 个有效导入令牌，请先撤销旧设备');
    const row = (
      await db.query(
        'INSERT INTO clipping_import_tokens(id,user_id,name,token_hash) VALUES($1,$2,$3,$4) RETURNING expires_at',
        [id, owner.userId, label, digest(token)]
      )
    ).rows[0];
    await audit(db, 'clipping.token.created', { id, name: label }, owner.userId);
    return { id, token, expiresAt: row.expires_at };
  });
}
export async function revokeImportToken(pool: Pool, owner: OwnerContext, id: string) {
  z.string().uuid().parse(id);
  await transaction(pool, async (db) => {
    await requireWorkspaceSession(db, owner, true);
    if (
      !(
        await db.query(
          'UPDATE clipping_import_tokens SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1 AND user_id=$2 RETURNING id',
          [id, owner.userId]
        )
      ).rowCount
    )
      throw new Error('导入设备不存在');
    await audit(db, 'clipping.token.revoked', { id }, owner.userId);
  });
}
export class ImportAuthError extends Error {
  constructor(
    public status: 401 | 429,
    message: string
  ) {
    super(message);
  }
}
export async function authenticateImport(pool: Pool, authorization: string | null): Promise<ImportActor> {
  const token = /^Bearer (clip_[a-f0-9]{64})$/.exec(authorization ?? '')?.[1];
  if (!token) throw new ImportAuthError(401, '请先在收藏库配对油猴脚本');
  return transaction(pool, async (db) => {
    const row = (
      await db.query(
        `SELECT t.*,u.role FROM clipping_import_tokens t JOIN users u ON u.id=t.user_id
      WHERE token_hash=$1 FOR UPDATE OF t`,
        [digest(token)]
      )
    ).rows[0];
    if (!row || row.role !== 'owner' || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now())
      throw new ImportAuthError(401, '收藏导入令牌无效或已过期，请重新配对');
    const reset = Date.now() - new Date(row.rate_window).getTime() >= 60_000;
    if (!reset && row.rate_count >= 120) throw new ImportAuthError(429, '保存过于频繁，请稍等一分钟再试');
    await db.query(
      'UPDATE clipping_import_tokens SET last_used_at=now(),rate_window=CASE WHEN $2 THEN now() ELSE rate_window END,rate_count=CASE WHEN $2 THEN 1 ELSE rate_count+1 END WHERE id=$1',
      [row.id, reset]
    );
    return { kind: 'clipping-import', tokenId: row.id, userId: row.user_id };
  });
}
