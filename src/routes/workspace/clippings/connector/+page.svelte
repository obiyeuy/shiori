<script lang="ts">
  import { enhance } from '$app/forms';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { formatDate } from '$lib/presentation/format';
  import '$lib/components/workspace/clippings.css';
  let { data, form } = $props();
  let busy = $state(false);
  let copyState = $state('复制配对信息');
  const pairing = $derived(form?.created ? JSON.stringify({ siteUrl: data.siteUrl, token: form.created.token }) : '');
  async function copy() {
    try {
      await navigator.clipboard.writeText(pairing);
      copyState = '已复制';
    } catch {
      copyState = '请选中下方内容手动复制';
    }
  }
</script>

<svelte:head><title>连接油猴脚本 · 收藏库</title></svelte:head>
<main class="clippings-page workspace-page">
  <a class="clipping-back" href="/clippings">← 返回前台收藏</a>
  <PageHeading
    title="从浏览器，存进收藏库"
    eyebrow="ONE CLICK TO KEEP"
    description="在论坛里读，在自己的站里留下副本。"
  />
  {#if form?.error}<p role="alert" class="clipping-notice error">
      {form.error} <a href="/workspace/security">前往账号安全重新认证</a>
    </p>{/if}
  {#if form?.message}<p role="status" class="clipping-notice">{form.message}</p>{/if}
  <div class="clipping-layout">
    <section class="clipping-panel">
      <h2>1. 安装个人站版脚本</h2>
      <p>以你提供的 Discourse Saver 为基础，增加了个人站保存和 Markdown 导出入口。</p>
      <a
        class="clipping-action primary"
        href="/integrations/discourse-saver-personal.user.js"
        target="_blank"
        rel="noopener noreferrer">安装 Discourse Saver · 个人站版</a
      >
      <p class="clipping-help">
        这是独立安装的个人站版本。安装后可停用原版，避免重复的悬浮按钮；原有保存目标仍然保留。
      </p>
      <hr />
      <h2>2. 生成配对信息</h2>
      <p class="clipping-help">
        配对只授予收藏导入和图片上传权限，有效期 180 天，可随时撤销。生成和撤销需要最近 10 分钟内重新认证。
      </p>
      <form
        method="POST"
        action="?/create"
        use:enhance={() => {
          busy = true;
          return async ({ update }) => {
            try {
              await update({ reset: false });
            } finally {
              busy = false;
            }
          };
        }}
      >
        <label>设备名称<input name="name" value="我的浏览器" maxlength="80" required /></label>
        <button class="clipping-action" disabled={busy}>{busy ? '正在生成…' : '生成配对信息'}</button>
      </form>
      {#if pairing}<div class="clipping-notice" style="margin-top:20px">
          <label>配对信息（仅显示一次）<textarea readonly rows="5" value={pairing} spellcheck="false"></textarea></label
          ><button type="button" class="clipping-action" onclick={copy}>{copyState}</button>
          <p class="clipping-help">在论坛打开油猴菜单“个人站设置与配对”，粘贴这一段信息。</p>
        </div>{/if}
      <hr />
      <h2>3. 看到有用的内容，点一下保存</h2>
      <p>选择“仅保存到个人站”，可保存主楼、作者补充、指定楼层或全部可见楼层；也能单独导出 Markdown。</p>
      <p>保存后，在前台导航的“收藏”中阅读；原帖回复会分楼层显示。<a href="/clippings">打开我的收藏 →</a></p>
      <p class="clipping-help">
        图片由浏览器读取后转存至本站配置的兰空图床，站点不保存图片文件。上传失败会保留正文并明确提示，重复保存可补全。
      </p>
      <a href="/workspace/settings/image-host">检查图床配置 →</a>
    </section>
    <aside class="clipping-panel">
      <h2>已配对的设备</h2>
      {#each data.tokens as token}
        <article class="clipping-entry">
          <strong>{token.name}</strong>
          <p class="clipping-help">
            {token.revoked_at ? '已撤销' : new Date(token.expires_at).getTime() < Date.now() ? '已过期' : '有效'} · 到期 {formatDate(
              token.expires_at,
              { year: 'numeric', month: 'numeric', day: 'numeric' }
            )}
          </p>
          {#if token.last_used_at}<p class="clipping-help">
              最近使用：{formatDate(token.last_used_at, {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}
            </p>{/if}
          {#if !token.revoked_at}<form method="POST" action="?/revoke" use:enhance>
              <input type="hidden" name="id" value={token.id} /><button class="clipping-action">撤销此设备</button>
            </form>{/if}
        </article>
      {:else}<p class="clipping-help">还没有配对的设备。</p>{/each}
    </aside>
  </div>
</main>
