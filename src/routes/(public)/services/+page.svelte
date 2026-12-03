<script lang="ts">
  import Metadata from '$lib/components/public/Metadata.svelte';
  import type { PublicService } from '$lib/server/public-services';
  let { data }: { data: { termix: PublicService | null } } = $props();
</script>

<Metadata title="服务" description="服务入口、运行状态和备份统一在 Termix 管理。" path="/services" />
<main class="public-services">
  <header class="directory-heading">
    <p class="eyebrow"><span aria-hidden="true"></span> SERVICE GATEWAY</p>
    <h1>服务入口<span>统一在 Termix 管理</span></h1>
    <p class="heading-intro">不再重复整理服务列表，一个入口就够了。</p>
  </header>

  {#if data.termix}
    <a
      class="service-card"
      href={data.termix.public_url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="打开 Termix（在新窗口打开）"
    >
      <div class="termix-mark" aria-hidden="true">
        <svg
          viewBox="0 0 48 48"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="5" y="8" width="38" height="32" rx="6" />
          <path d="M5 17h38M12 12.5h.01M17 12.5h.01m-4 11 6 5-6 5m12 0h10" />
        </svg>
      </div>
      <div class="card-body">
        <p class="service-category">服务管理中心</p>
        <h2>Termix</h2>
        <p class="service-description">{data.termix.public_description}</p>
        <span class="open-service">打开 Termix <span aria-hidden="true">↗</span></span>
      </div>
    </a>
    <p class="directory-note">仅通过 Tailscale 私网访问，请先连接 Tailscale。登录与访问权限由 Termix 管理。</p>
  {:else}
    <div class="empty" role="status">
      <h2>Termix 入口尚未配置</h2>
      <p>所有服务已统一交由 Termix 管理，本站不再展示独立服务目录。</p>
      <a href="/">返回首页</a>
    </div>
  {/if}
</main>

<style>
  .public-services {
    max-width: 1080px;
    min-width: 0;
    margin: auto;
    font-family: var(--font-display);
  }
  .directory-heading {
    padding: 8px 0 24px;
  }
  .eyebrow {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 12px;
    color: var(--focus);
    font: 0.6rem/1.5 var(--font-mono);
    letter-spacing: 0.13em;
  }
  .eyebrow > span {
    width: 6px;
    height: 6px;
    border-radius: 2px;
    background: currentColor;
  }
  h1 {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 12px;
    margin: 0;
    font: 600 1.65rem/1.4 var(--font-display);
  }
  h1 > span {
    color: var(--muted);
    font: 400 0.78rem/1.5 var(--font-display);
  }
  .heading-intro {
    margin: 9px 0 0;
    color: var(--muted);
    font: 0.8rem/1.7 var(--font-display);
  }
  .service-card {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr);
    max-width: 640px;
    min-width: 0;
    min-height: 190px;
    overflow: hidden;
    border: 1px solid var(--card-line);
    border-radius: 14px;
    background: var(--content-card);
    color: var(--text);
    text-decoration: none;
    box-shadow: var(--shadow-sm);
    transition: border-color 0.2s ease;
  }
  .service-card:hover {
    border-color: var(--focus);
  }
  .service-card:focus-visible,
  .empty a:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
  }
  .termix-mark {
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--focus) 9%, var(--content-card));
    color: var(--focus);
  }
  .termix-mark svg {
    width: 58px;
    height: 58px;
  }
  .card-body {
    min-width: 0;
    padding: 22px 24px;
  }
  .service-category {
    margin: 0 0 5px;
    color: var(--focus);
    font: 0.7rem/1.5 var(--font-display);
  }
  h2 {
    margin: 0;
    font: 600 1.2rem/1.4 var(--font-display);
  }
  .service-description {
    margin: 10px 0 18px;
    color: var(--text);
    font: 0.85rem/1.8 var(--font-display);
    overflow-wrap: anywhere;
  }
  .open-service {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--focus);
    font: 600 0.8rem/1.5 var(--font-display);
  }
  .directory-note {
    max-width: 640px;
    margin: 16px 0 0;
    color: var(--muted);
    font: 0.78rem/1.8 var(--font-display);
  }
  .empty {
    padding: 24px;
    border: 1px solid var(--card-line);
    border-radius: 14px;
    background: var(--content-card);
  }
  .empty p {
    color: var(--muted);
  }
  .empty a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--focus);
  }
  @media (max-width: 600px) {
    .service-card {
      grid-template-columns: 76px minmax(0, 1fr);
    }
    .termix-mark svg {
      width: 42px;
      height: 42px;
    }
    .card-body {
      padding: 18px 16px;
    }
  }
</style>
