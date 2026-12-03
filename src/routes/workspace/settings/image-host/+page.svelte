<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Section from '$lib/components/workspace/Section.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  let { data, form } = $props();
</script>

<svelte:head><title>图床设置 · 站长工作台</title></svelte:head>
<main class="workspace-page image-host-page">
  <PageHeading
    title="图床设置"
    eyebrow="SITE / IMAGE HOST"
    description="文章封面和正文图片直接存入兰空图床。本站仅保存图片元数据，不保留本地图片文件。"
  >
    {#snippet actions()}<a href="/workspace/settings">返回站点设置 →</a>{/snippet}
  </PageHeading>
  <Notice error={form?.error} success={form?.success} />
  <form method="post" action="?/save">
    <Section
      id="connection"
      title="兰空连接"
      description="草稿上传后也可通过图片直链公开访问。更换地址不会搬迁已有图片。"
      kicker="01 / CONNECTION"
      bodyClass="host-fields"
    >
      <Field label="上传 API 地址"
        >{#snippet children(control)}<input
            {...control}
            name="uploadUrl"
            type="url"
            value={data.imageHost.uploadUrl}
            required
          />{/snippet}</Field
      >
      <Field label="图片域名"
        >{#snippet children(control)}<input
            {...control}
            name="imageHost"
            type="url"
            value={data.imageHost.imageHost}
            required
          />{/snippet}</Field
      >
      <Field label="目标相册 ID"
        >{#snippet children(control)}<input
            {...control}
            name="albumId"
            type="number"
            min="1"
            step="1"
            value={data.imageHost.albumId}
            required
          />{/snippet}</Field
      >
      <Field label="API 令牌"
        >{#snippet children(control)}<input
            {...control}
            name="token"
            type="password"
            autocomplete="new-password"
            placeholder={data.imageHost.tokenConfigured ? '已配置；留空保留现有令牌' : '填写兰空 API Token'}
          />{/snippet}</Field
      >
      <p class="host-note">
        令牌加密保存在服务端，不回显到页面。当前默认相册为“博客”；相册 ID 可在兰空 API
        中查询。更换上传地址时请同时填写新令牌。
      </p>
    </Section>
    <footer>
      <p>保存或测试需要最近 10 分钟内重新认证。<a href="/workspace/security">前往账号安全</a></p>
      <div>
        <button type="submit" formaction="?/test">测试连接</button><button class="primary" type="submit"
          >保存图床设置</button
        >
      </div>
    </footer>
  </form>
</main>

<style>
  .image-host-page {
    max-width: 1060px;
  }
  .image-host-page :global(.host-fields) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .host-note {
    grid-column: 1/-1;
    color: var(--muted);
    line-height: 1.6;
    font-size: 0.85rem;
    margin: 0;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 20px 0;
  }
  footer p {
    color: var(--muted);
    font-size: 0.85rem;
  }
  footer div {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  button {
    min-height: 44px;
    padding: 0 18px;
  }
  @media (max-width: 640px) {
    .image-host-page :global(.host-fields) {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
