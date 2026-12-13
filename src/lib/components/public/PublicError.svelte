<script lang="ts">
  import { page } from '$app/state';

  const status = $derived(page.status);
  const title = $derived(
    status === 404 ? '这一页去散步了' : status === 403 ? '暂时没有访问权限' : '页面遇到了一点小问题'
  );
  const fallbackMessage = $derived(
    status === 404
      ? '链接可能已变更或内容尚未公开，可以回到首页或搜索想看的文章。'
      : '请稍后刷新重试，或先回到首页继续浏览。'
  );
  const detail = $derived(page.error?.message?.trim() || fallbackMessage);
</script>

<section class="error-card" aria-labelledby="error-status">
  <p class="error-kicker">PAGE STATUS</p>
  <h1 id="error-status">{status}</h1>
  <p class="error-title">{title}</p>
  <p class="error-message">{detail}</p>
  <div class="error-actions">
    <a class="primary-action" href="/">返回首页</a>
    <a class="secondary-action" href="/articles">浏览文章</a>
    <a class="secondary-action" href="/search">站内搜索</a>
  </div>
</section>

<style>
  .error-card {
    max-width: 720px;
    margin: 0 auto;
    padding: 40px 28px;
    border-radius: 18px;
    background: var(--content-card);
    text-align: center;
    font-family: var(--font-display);
  }
  .error-kicker {
    margin: 0 0 8px;
    color: var(--muted);
    font: 600 0.72rem/1 var(--font-accent);
    letter-spacing: 0.14em;
  }
  h1 {
    margin: 0;
    color: var(--primary);
    font: 700 clamp(2.6rem, 6vw, 3.8rem) / 1.05 var(--font-accent);
    letter-spacing: -0.02em;
  }
  .error-title {
    margin: 14px 0 8px;
    color: var(--text);
    font: 600 1.25rem/1.4 var(--font-display);
  }
  .error-message {
    max-width: 44ch;
    margin: 0 auto 24px;
    color: var(--muted);
    font: 400 0.94rem/1.7 var(--font-body);
  }
  .error-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .primary-action,
  .secondary-action {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    padding: 0 18px;
    border-radius: 11px;
    font: 500 0.88rem/1 var(--font-display);
    text-decoration: none;
    transition:
      background-color 140ms ease,
      color 140ms ease;
  }
  .primary-action {
    background: var(--primary);
    color: var(--on-primary);
  }
  .primary-action:hover {
    background: var(--focus);
  }
  .secondary-action {
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--text);
  }
  .secondary-action:hover {
    background: var(--soft);
    color: var(--primary);
  }
  @media (max-width: 767px) {
    .error-card {
      padding: 32px 20px;
    }
  }
</style>
