<script lang="ts">
  import PageHeading from '$lib/components/public/PageHeading.svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
</script>

<Metadata
  title="隐私"
  description="说明浏览器本地设置、站长会话 Cookie、评论与外部服务如何使用信息。"
  path="/privacy"
/>
<main class="public-page legal-page">
  <PageHeading
    title="隐私说明"
    eyebrow="A QUIET PROMISE"
    icon="articles"
    intro="尽量少收集，清楚地说明；让你知道每一次连接发生了什么。"
  />
  <div class="legal-list">
    <section>
      <span>01</span>
      <div>
        <h2>浏览与本地设置</h2>
        <p>公开内容无需登录。主题偏好仅保存在浏览器本地；本站未接入访客统计或广告追踪脚本。</p>
      </div>
    </section>
    <section>
      <span>02</span>
      <div>
        <h2>站长登录</h2>
        <p>工作台使用必要的会话 Cookie 维持登录，Cookie 不向网页脚本开放。草稿和受保护媒体仅供已授权站长访问。</p>
      </div>
    </section>
    <section>
      <span>03</span>
      <div>
        <h2>评论与外部链接</h2>
        <p>评论使用 GitHub Discussions / Giscus。点击“加载评论”后，浏览器才连接 Giscus；外部链接会前往独立服务。</p>
      </div>
    </section>
  </div>
</main>

<style>
  .legal-page {
    max-width: 1080px;
    margin: auto;
    min-width: 0;
  }
  .legal-list {
    display: grid;
    gap: 14px;
  }
  .legal-list section {
    display: grid;
    grid-template-columns: 30px minmax(0, 1fr);
    gap: 12px;
    padding: 20px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .legal-list section > span {
    display: grid;
    place-items: center;
    align-self: start;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
    font: 0.78rem/1 var(--font-display);
  }
  .legal-list h2 {
    margin: 0 0 10px;
    font: 700 1.14rem/1.38 var(--font-display);
  }
  .legal-list p {
    margin: 0;
    color: var(--muted);
    font: 0.8rem/1.85 var(--font-display);
  }
  @media (max-width: 760px) {
    .legal-list {
      gap: 10px;
    }
    .legal-list section {
      padding: 18px 16px;
    }
  }
</style>
