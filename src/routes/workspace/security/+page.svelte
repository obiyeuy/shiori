<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Status from '$lib/components/ui/Status.svelte';
  import Section from '$lib/components/workspace/Section.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { formatDateTime as date } from '$lib/presentation/format';
  let { data, form } = $props();
  const activeSessions = $derived(data.sessions.filter((session) => session.status === 'active'));
  const historySessions = $derived(data.sessions.filter((session) => session.status !== 'active'));
  const eventLabels: Record<string, string> = {
    'session.created': '登录成功',
    'session.revoked': '撤销登录会话',
    'session.reauthenticated': '完成重新认证',
    'password.changed': '修改登录密码',
    'github.bound': '绑定 GitHub 账号',
    'github.unbound': '解绑 GitHub 账号'
  };
</script>

<svelte:head><title>账号安全 · 站长工作台</title></svelte:head>

<main class="security-page workspace-page">
  <PageHeading
    title="账号安全"
    eyebrow="ACCOUNT SECURITY"
    description="管理登录方式、登录会话与安全事件。敏感操作前，请先重新认证。"
    meta={'仅站长可见'}
  />
  <Notice error={form?.error} success={form?.success} />

  <Section id="reauth-title" title="重新认证" description="验证当前密码后，可在 10 分钟内修改密码或管理账号绑定。">
    <p class="auth-time">
      最近认证 <time datetime={new Date(data.reauthenticatedAt).toISOString()}>{date(data.reauthenticatedAt)}</time>
    </p>
    <form method="post" action="?/reauthenticate">
      <div class="workspace-fields">
        <Field label="当前密码"
          >{#snippet children(control)}<input
              {...control}
              type="password"
              name="password"
              autocomplete="current-password"
              required
            />{/snippet}</Field
        >
      </div>
      <div class="workspace-actions"><button class="primary">重新认证</button></div>
    </form>
  </Section>

  <Section
    id="password-title"
    title="修改密码"
    description="使用至少 12 个字符的新密码。修改成功后，其他登录会话会自动撤销。"
  >
    <form method="post" action="?/password">
      <div class="workspace-fields workspace-field-pair">
        <Field label="新密码"
          >{#snippet children(control)}<input
              {...control}
              type="password"
              name="password"
              minlength="12"
              autocomplete="new-password"
              required
            />{/snippet}</Field
        >
        <Field label="确认新密码"
          >{#snippet children(control)}<input
              {...control}
              type="password"
              name="confirm"
              minlength="12"
              autocomplete="new-password"
              required
            />{/snippet}</Field
        >
      </div>
      <div class="workspace-actions"><button class="primary">修改密码并撤销其他会话</button></div>
    </form>
  </Section>

  <Section id="github-title" title="GitHub 登录" description="绑定后可使用配置的 GitHub 账号登录，密码登录仍然保留。">
    <div class="github-state">
      <Status tone={data.user.github_numeric_id ? 'success' : 'neutral'}
        >{data.user.github_numeric_id ? '已绑定' : '尚未绑定'}</Status
      >{#if data.user.github_numeric_id}<span class="github-id">ID {data.user.github_numeric_id}</span>{/if}
    </div>
    {#if data.user.github_numeric_id}
      <p class="workspace-help">解绑后将撤销其他会话，请确认仍有可用的密码登录方式。</p>
      <form method="post" action="?/unbind" class="workspace-actions">
        <button class="workspace-action danger">解绑 GitHub</button>
      </form>
    {:else if data.githubConfigured}
      <form method="post" action="?/bind" class="workspace-actions">
        <button class="workspace-action">绑定配置的 GitHub 账号 <span aria-hidden="true">↗</span></button>
      </form>
    {:else}<p class="workspace-help">未配置 GitHub OAuth，当前可继续使用密码登录。</p>{/if}
  </Section>

  <Section
    id="sessions-title"
    title="登录会话"
    description="当前有效 {activeSessions.length} 个。登录满 7 天或连续 24 小时无活动会自动失效，历史记录仍会保留。"
  >
    <ul class="session-list" aria-label="有效登录会话">
      {#each activeSessions as session (session.id)}
        <li>
          <div class="session-heading">
            <strong>{session.id === data.currentId ? '当前会话' : '其他会话'}</strong><Status tone="success"
              >{session.id === data.currentId ? '正在使用' : '有效'}</Status
            >
          </div>
          <dl>
            <div>
              <dt>最近活动</dt>
              <dd>{date(session.last_seen_at)}</dd>
            </div>
            <div>
              <dt>创建时间</dt>
              <dd>{date(session.created_at)}</dd>
            </div>
          </dl>
          {#if session.id !== data.currentId}<form method="post" action="?/revoke">
              <input type="hidden" name="id" value={session.id} /><button class="workspace-action danger"
                >撤销此会话</button
              >
            </form>{/if}
        </li>
      {/each}
    </ul>
    <p class="workspace-help">每次成功登录都会新增会话，刷新页面不会。当前会话可通过导航中的“退出登录”结束。</p>
    {#if historySessions.length}
      <details class="session-history">
        <summary>查看历史会话 · 最近 {historySessions.length} 条</summary>
        <ul class="session-list" aria-label="历史登录会话">
          {#each historySessions as session (session.id)}
            <li>
              <div class="session-heading">
                <strong>历史会话</strong><Status>{session.status === 'revoked' ? '已撤销' : '已过期'}</Status>
              </div>
              <dl>
                <div>
                  <dt>最近活动</dt>
                  <dd>{date(session.last_seen_at)}</dd>
                </div>
                <div>
                  <dt>创建时间</dt>
                  <dd>{date(session.created_at)}</dd>
                </div>
              </dl>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
  </Section>

  <Section id="events-title" title="最近安全事件" description="保留最近 20 条登录、认证与账号变更记录。">
    {#if data.events.length}
      <ul class="event-list" aria-label="安全事件">
        {#each data.events as event}<li>
            <span>{eventLabels[event.action] ?? event.action}</span><time
              datetime={new Date(event.created_at).toISOString()}>{date(event.created_at)}</time
            >
          </li>{/each}
      </ul>
    {:else}<div class="workspace-empty"><p>暂无安全事件。</p></div>{/if}
  </Section>
  <p class="workspace-footnote">页面时间均为北京时间（UTC+8）。</p>
</main>

<style>
  .session-history {
    margin-top: 20px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .session-history summary {
    min-height: 44px;
    padding: 12px 0;
    color: var(--muted);
    font-size: 0.8rem;
    cursor: pointer;
  }
  .session-history[open] summary {
    margin-bottom: 12px;
  }
  form {
    margin: 0;
    min-width: 0;
  }
  .auth-time {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    margin: 0 0 16px;
    color: var(--muted);
  }
  .auth-time time {
    color: var(--text);
  }
  .github-state {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 44px;
  }
  .github-id {
    color: var(--muted);
    font: 0.75rem var(--font-mono);
  }
  .session-list,
  .event-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .session-list li {
    padding: 18px 0;
    border-bottom: 1px solid var(--line);
  }
  .session-list li:first-child {
    padding-top: 0;
  }
  .session-list li:last-child {
    border: 0;
    padding-bottom: 0;
  }
  .session-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 28px;
  }
  .session-heading strong {
    font-size: 0.86rem;
    font-weight: 600;
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
    margin: 10px 0 0;
  }
  dl > div {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
  }
  dt,
  dd {
    margin: 0;
    font-size: 0.75rem;
  }
  dt {
    color: var(--muted);
  }
  .event-list li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px 24px;
    padding: 14px 0;
    border-bottom: 1px solid var(--line);
  }
  .event-list li:first-child {
    padding-top: 0;
  }
  .event-list li:last-child {
    border: 0;
    padding-bottom: 0;
  }
  .event-list time {
    color: var(--muted);
    font-size: 0.75rem;
    white-space: nowrap;
  }
  @media (max-width: 520px) {
    .event-list li {
      flex-wrap: wrap;
      gap: 4px;
    }
    dl {
      display: grid;
      gap: 6px;
    }
  }
</style>
