import { beginOAuth, githubAuthorization } from '$lib/server/auth/oauth';
import { requireWorkspaceSession } from '$lib/server/workspace/service';
import { transaction } from '$lib/server/db/transaction';
import { sessionPolicy } from '$lib/server/auth/session';
import { fail, redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { reauthenticate, changePassword, unbindGithubOwner, revokeSession } from '$lib/server/auth/service';
import { allowLogin } from '$lib/server/auth/rate-limit';
import { runtimeConfigFromEnv } from '$lib/server/config';
import type { PageServerLoad, Actions } from './$types';
export const load: PageServerLoad = async (event) => {
  const owner = requireOwner(event);
  const sessions = (
    await getDb().query<{
      id: string;
      created_at: Date;
      last_seen_at: Date;
      revoked_at: Date | null;
      status: 'active' | 'expired' | 'revoked';
    }>(
      `
  WITH classified AS (
   SELECT id,created_at,last_seen_at,revoked_at,
    CASE WHEN revoked_at IS NOT NULL THEN 'revoked'
     WHEN created_at<=statement_timestamp() AND last_seen_at<=statement_timestamp()
      AND created_at>statement_timestamp()-$3::double precision*interval '1 millisecond'
      AND last_seen_at>statement_timestamp()-$4::double precision*interval '1 millisecond'
     THEN 'active' ELSE 'expired' END AS status
   FROM sessions WHERE user_id=$1
  )
  SELECT * FROM classified
  WHERE status='active' OR id=$2 OR id IN (
   SELECT id FROM classified WHERE status<>'active' ORDER BY created_at DESC LIMIT 20
  )
  ORDER BY (id=$2) DESC,created_at DESC
 `,
      [owner.userId, owner.sessionId, sessionPolicy.maxAgeMs, sessionPolicy.idleMs]
    )
  ).rows;
  return {
    events: (
      await getDb().query<{ action: string; created_at: Date }>(
        "SELECT action,created_at FROM audit_events WHERE user_id=$1 AND action IN ('session.created','session.revoked','session.reauthenticated','password.changed','github.bound','github.unbound') ORDER BY created_at DESC LIMIT 20",
        [owner.userId]
      )
    ).rows,
    currentId: owner.sessionId,
    reauthenticatedAt: owner.reauthenticatedAt,
    user: (
      await getDb().query<{ github_numeric_id: string | null; has_password: boolean }>(
        'SELECT github_numeric_id,password_digest IS NOT NULL has_password FROM users WHERE id=$1',
        [owner.userId]
      )
    ).rows[0],
    sessions,
    githubConfigured: !!runtimeConfigFromEnv().github
  };
};
export const actions: Actions = {
  bind: async (event) => {
    const owner = requireOwner(event),
      config = runtimeConfigFromEnv();
    if (!config.github) return fail(400, { error: 'GitHub 尚未配置' });
    try {
      await transaction(getDb(), (db) => requireWorkspaceSession(db, owner, true));
    } catch {
      return fail(400, { error: '请先重新认证' });
    }
    const attempt = await beginOAuth(getDb(), owner.sessionId);
    const options = {
      path: '/auth/github',
      httpOnly: true,
      secure: config.publicSiteUrl.startsWith('https:'),
      sameSite: 'lax' as const,
      maxAge: 600
    };
    event.cookies.set('oauth_state', attempt.state, options);
    event.cookies.set('oauth_next', '/workspace/security', options);
    redirect(303, githubAuthorization(config, attempt.state, attempt.challenge));
  },
  reauthenticate: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    try {
      if (
        !(await allowLogin(
          getDb(),
          event.getClientAddress(),
          'reauthenticate',
          10,
          runtimeConfigFromEnv().sessionSecret
        ))
      )
        return fail(429, { error: '尝试过多，请稍后重试' });
      await reauthenticate(getDb(), owner, String(f.get('password') ?? ''));
      return { success: '重新认证成功，有效期 10 分钟' };
    } catch {
      return fail(400, { error: '密码校验失败，请重试' });
    }
  },
  password: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    if (f.get('password') !== f.get('confirm')) return fail(400, { error: '两次新密码不一致' });
    try {
      await changePassword(getDb(), owner, String(f.get('password') ?? ''));
      return { success: '密码已更新，其他会话已撤销' };
    } catch {
      return fail(400, { error: '修改失败，请先重新认证并使用至少 12 字符的密码' });
    }
  },
  unbind: async (event) => {
    const owner = requireOwner(event);
    try {
      await unbindGithubOwner(getDb(), owner);
      return { success: 'GitHub 绑定已移除，其他会话已撤销' };
    } catch {
      return fail(400, { error: '解绑失败，请重新认证并确认仍有密码登录方式' });
    }
  },
  revoke: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    const id = String(f.get('id'));
    if (!/^[0-9a-f-]{36}$/.test(id) || id === owner.sessionId) return fail(400, { error: '请用退出登录结束当前会话' });
    await revokeSession(getDb(), id, owner.userId);
    return { success: '所选会话已撤销' };
  }
};
