<script lang="ts">
  import Metadata from '$lib/components/public/Metadata.svelte';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import ServiceCover from '$lib/components/public/ServiceCover.svelte';
  import Status from '$lib/components/ui/Status.svelte';
  import { serviceStatus } from '$lib/workspace/service-status';
  import { formatDateTime as date } from '$lib/presentation/format';
  let { data } = $props();
  let query = $state('');
  let category = $state('全部');
  const categories = $derived(['全部', ...new Set<string>(data.services.map((service) => service.public_category))]);
  const services = $derived(
    data.services.filter(
      (service) =>
        (category === '全部' || service.public_category === category) &&
        `${service.public_name} ${service.public_description} ${service.public_category}`
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())
    )
  );
  function reset() {
    query = '';
    category = '全部';
  }
</script>

<Metadata title="服务" description="常用应用与服务，一张卡片直达。" path="/services" />
<main class="public-services">
  <header class="directory-heading">
    <p class="eyebrow"><span aria-hidden="true"></span> APPS & SERVICES</p>
    <h1>服务入口<span>我的应用书架</span></h1>
    <p class="heading-intro">音乐、创作与日常工具，都有一个顺手的入口。</p>
  </header>
  {#if data.services.length}
    <div class="directory-controls">
      <div class="directory-toolbar">
        <label class="service-search"
          ><NavIcon name="search" size={18} /><input
            type="search"
            aria-label="搜索服务"
            placeholder="搜索名称、用途或分类"
            bind:value={query}
          /></label
        >
        <span class="directory-count" aria-live="polite">{services.length} / {data.services.length} 个服务</span>
      </div>
      <div class="service-filters" role="group" aria-label="服务分类">
        {#each categories as item}<button
            type="button"
            class:active={category === item}
            aria-pressed={category === item}
            onclick={() => (category = item)}
            >{item}<span aria-hidden="true"
              >{item === '全部'
                ? data.services.length
                : data.services.filter((service) => service.public_category === item).length}</span
            ></button
          >{/each}
      </div>
    </div>
    {#if services.length}
      <ul class="public-service-list" aria-label="服务卡片">
        {#each services as service (service.id)}
          <li>
            <a
              class="service-card service-visual"
              data-service-category={service.public_category}
              href={service.public_url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`打开 ${service.public_name}（在新窗口打开）`}
            >
              <ServiceCover name={service.public_name} category={service.public_category} />
              <div class="card-body">
                <div class="card-top">
                  <div class="service-title">
                    <p class="service-category">{service.public_category}</p>
                    <h2>{service.public_name}</h2>
                  </div>
                  <svg
                    class="open-arrow"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    aria-hidden="true"><path d="M6 18 18 6M6 6h12v12" /></svg
                  >
                </div>
                <p class="service-description">{service.public_description}</p>
                <div class="card-bottom">
                  <span title={`人工更新于 ${date(service.status_updated_at)}`}
                    ><Status tone={serviceStatus(service.status).tone}>{serviceStatus(service.status).label}</Status
                    ></span
                  ><span class="open-service">打开应用</span>
                </div>
              </div>
            </a>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="empty" role="status">
        <h2>没有找到匹配的服务</h2>
        <p>换个关键词，或者查看全部分类。</p>
        <button type="button" onclick={reset}>重置筛选</button>
      </div>
    {/if}
    <p class="directory-note">登录与访问验证由各服务自行处理。状态为人工记录。</p>
  {:else}
    <div class="empty" role="status">
      <h2>暂时没有服务入口</h2>
      <p>服务入口整理后会出现在这里。</p>
      <a href="/">返回首页</a>
    </div>
  {/if}
</main>

<style>
  .public-services {
    max-width: 1080px;
    margin: auto;
    min-width: 0;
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
    font: 400 0.78rem/1.5 var(--font-display);
    color: var(--muted);
  }
  .heading-intro {
    margin: 9px 0 0;
    color: var(--muted);
    font: 0.8rem/1.7 var(--font-display);
  }
  .directory-controls {
    margin-bottom: 24px;
  }
  .directory-toolbar {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 14px;
  }
  .service-search {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1;
    min-width: 0;
    min-height: 46px;
    margin: 0;
    padding: 0 14px;
    border: 1px solid var(--card-line);
    border-radius: 11px;
    background: var(--content-card);
    color: var(--muted);
  }
  .service-search:focus-within {
    border-color: var(--focus);
    outline: 2px solid color-mix(in srgb, var(--focus) 18%, transparent);
    outline-offset: 2px;
  }
  .service-search input {
    width: 100%;
    min-width: 0;
    border: 0;
    outline: 0;
    padding: 12px 0;
    background: transparent;
    color: var(--text);
    font: 0.8rem/1.5 var(--font-display);
  }
  .directory-count {
    flex: none;
    color: var(--muted);
    font: 0.7rem/1.5 var(--font-display);
  }
  .service-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0 0 12px;
    border-bottom: 1px solid var(--line);
  }
  .service-filters button {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font: 0.78rem/1.4 var(--font-display);
    cursor: pointer;
  }
  .service-filters button > span {
    font: 0.6rem/1 var(--font-mono);
    opacity: 0.72;
  }
  .service-filters button:hover {
    background: color-mix(in srgb, var(--content-card) 65%, transparent);
    color: var(--focus);
  }
  .service-filters button.active {
    background: var(--content-card);
    border-color: var(--card-line);
    color: var(--focus);
    box-shadow: 0 2px 4px color-mix(in srgb, var(--text) 3%, transparent);
  }
  .public-service-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .public-service-list li {
    display: flex;
    min-width: 0;
  }
  .service-card {
    display: grid;
    grid-template-columns: 100px minmax(0, 1fr);
    flex: 1;
    min-width: 0;
    min-height: 176px;
    overflow: hidden;
    border: 1px solid var(--card-line);
    border-radius: 14px;
    background: var(--content-card);
    color: var(--text);
    text-decoration: none;
    box-shadow: 0 2px 5px color-mix(in srgb, var(--text) 2%, transparent);
    transition:
      border-color 0.2s ease,
      box-shadow 0.2s ease,
      transform 0.2s ease;
  }
  .service-card:hover {
    border-color: var(--app-line);
    box-shadow: var(--shadow-sm);
    transform: translateY(-2px);
  }
  .service-card:focus-visible,
  .service-filters button:focus-visible,
  .empty button:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
  }
  .card-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px 16px 13px;
  }
  .card-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }
  .service-title {
    min-width: 0;
  }
  .service-category {
    margin: 0 0 5px;
    font: 0.6rem/1.4 var(--font-display);
    color: var(--app-ink);
  }
  h2 {
    margin: 0;
    font: 600 0.94rem/1.35 var(--font-accent);
    letter-spacing: -0.025em;
    overflow-wrap: anywhere;
  }
  .open-arrow {
    width: 15px;
    height: 15px;
    flex: none;
    color: var(--app-ink);
    margin-top: 2px;
    transition: transform 0.2s;
  }
  .service-description {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    margin: 9px 0 14px;
    color: var(--muted);
    font: 0.72rem/1.7 var(--font-display);
    overflow-wrap: anywhere;
  }
  .card-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: auto;
    padding-top: 9px;
    border-top: 1px solid var(--card-line);
  }
  .card-bottom :global(.ui-status) {
    font-size: 0.6rem;
    gap: 5px;
  }
  .card-bottom :global(.ui-status::before) {
    width: 5px;
    height: 5px;
  }
  .card-bottom :global(.ui-status.success) {
    color: color-mix(in srgb, var(--success) 55%, var(--text));
  }
  .card-bottom :global(.ui-status.warning) {
    color: color-mix(in srgb, var(--warning) 55%, var(--text));
  }
  .card-bottom :global(.ui-status.error) {
    color: color-mix(in srgb, var(--error) 55%, var(--text));
  }
  .open-service {
    color: var(--focus);
    font: 0.6rem/1.5 var(--font-display);
  }
  .service-card:hover .open-arrow {
    transform: translate(1px, -1px);
  }
  .directory-note {
    margin: 20px 0 0;
    color: var(--muted);
    font: 0.72rem/1.8 var(--font-display);
  }
  .empty {
    padding: 32px 24px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--content-card);
  }
  .empty h2 {
    font-size: 1rem;
  }
  .empty p {
    color: var(--muted);
    font-size: 0.84rem;
    line-height: 1.7;
  }
  .empty a,
  .empty button {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 8px 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--soft);
    color: var(--focus);
    font: 0.82rem/1.5 var(--font-display);
    text-decoration: none;
    cursor: pointer;
  }
  @media (max-width: 640px) {
    .directory-heading {
      padding-top: 4px;
      padding-bottom: 20px;
    }
    h1 {
      font-size: 1.5rem;
    }
    .public-service-list {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .service-card {
      min-height: 162px;
      grid-template-columns: 96px minmax(0, 1fr);
    }
    .card-body {
      padding: 14px;
    }
    .directory-toolbar {
      align-items: stretch;
      flex-direction: column;
      gap: 9px;
    }
    .directory-count {
      align-self: flex-end;
    }
    .service-filters button {
      padding-inline: 10px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .service-card,
    .open-arrow {
      transition: none;
    }
    .service-card:hover,
    .service-card:hover .open-arrow {
      transform: none;
    }
  }
</style>
