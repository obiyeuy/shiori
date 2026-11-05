<script lang="ts">
  import { serviceStatus } from '$lib/workspace/service-status';
  import Status from '$lib/components/ui/Status.svelte';
  import Section from '$lib/components/workspace/Section.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { formatDateTime as date } from '$lib/presentation/format';
  import ServiceForm from '$lib/components/workspace/ServiceForm.svelte';
  import ServiceMark from '$lib/components/public/ServiceMark.svelte';
  let { data, form } = $props();
</script>

<svelte:head><title>服务入口 · 站长工作台</title></svelte:head>

<main class="services-page workspace-page">
  <PageHeading
    title="服务入口"
    eyebrow="SERVICE DIRECTORY"
    description="以卡片整理服务入口，展开后可编辑地址、展示信息与部署记录。"
    meta={`${data.services.length} 个入口 · 前台展示名称与访问地址`}
  />
  <Notice error={form?.error} success={form?.success} />

  <Section id="directory-title" title="常用服务" description="状态由你手动记录，本站不会自动探测服务的可用性。">
    {#if data.services.length}
      <ul class="service-list service-card-grid" aria-label="服务列表">
        {#each data.services as service (service.id)}
          <li>
            <div class="service-row">
              <div class="service-identity">
                <ServiceMark name={service.public_name || service.name} category={service.public_category} />
                <div class="service-copy">
                  <p class="service-category">{service.public_category || '其他'}</p>
                  <h3>
                    <a href={service.url} target="_blank" rel="noopener noreferrer" aria-label={`打开 ${service.name}`}
                      >{service.public_name || service.name} <span aria-hidden="true">↗</span></a
                    >
                  </h3>
                </div>
              </div>
              <div class="service-statuses">
                <Status tone={service.is_public ? 'success' : 'neutral'}>{service.is_public ? '公开' : '私有'}</Status
                ><Status tone={serviceStatus(service.status).tone}>{serviceStatus(service.status).label}</Status>
              </div>
            </div>
            <p class="service-url">{service.url}</p>
            <p class="service-private">
              内部：{service.host || '未填写主机'} · {service.deployment || '未填写部署方式'}{#if service.compose_path}
                · {service.compose_path}{/if}
            </p>
            {#if service.is_public && service.public_url}<p class="service-public">
                公开地址：{service.public_url} · {service.public_category}
              </p>{/if}
            <div class="service-meta">人工更新于 {date(service.status_updated_at)}</div>
            <details class="service-editor" open={form?.input?.id === service.id}>
              <summary>编辑入口</summary>
              <ServiceForm
                value={form?.input?.id === service.id ? form.input : service}
                title={`编辑 ${service.name}`}
              />
            </details>
          </li>
        {/each}
      </ul>
    {:else}<div class="workspace-empty">
        <strong>还没有服务入口</strong>
        <p>在下方添加第一个常用链接。</p>
      </div>{/if}
  </Section>

  <Section
    id="new-service-title"
    title="添加服务"
    description="新服务默认私有；需要访客使用时，在编辑表单中单独开启公开展示。"
  >
    <details class="new-service" open={!data.services.length || (!!form?.input && !form.input.id)}>
      <summary>添加新入口 <span aria-hidden="true">＋</span></summary>
      <ServiceForm value={!form?.input?.id ? form?.input : undefined} />
    </details>
  </Section>
</main>

<style>
  .service-identity {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .service-category {
    margin: 0 0 2px;
    color: var(--focus);
    font-size: 0.68rem;
  }
  .service-identity h3 {
    margin: 0;
    font-size: 1rem;
  }
  .service-identity h3 a {
    min-height: 0;
    line-height: 1.5;
  }
  .services-page .service-card-grid > li {
    box-shadow: 0 2px 5px color-mix(in srgb, var(--text) 2%, transparent);
  }
  .service-card-grid .service-row {
    gap: 14px;
  }
  .service-card-grid .service-url {
    margin-top: 14px;
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: color-mix(in srgb, var(--soft) 35%, var(--surface));
    font: 0.68rem/1.6 var(--font-mono);
  }
  .service-card-grid .service-private {
    font-size: 0.72rem;
  }
  .service-card-grid .service-editor > summary {
    font-size: 0.76rem;
  }
  .service-card-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .services-page .service-card-grid > li,
  .services-page .service-card-grid > li:first-child,
  .services-page .service-card-grid > li:last-child {
    min-width: 0;
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--surface);
  }
  .service-card-grid > li:has(details[open]) {
    grid-column: 1/-1;
  }
  .service-card-grid .service-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 10px;
  }
  .service-card-grid .service-statuses {
    justify-content: flex-start;
  }
  .service-card-grid .service-private {
    margin-top: 12px;
  }
  .service-card-grid .service-editor {
    margin-top: 14px;
    border-top: 1px solid var(--line);
  }
  @media (max-width: 700px) {
    .service-card-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .service-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .service-list > li {
    padding: 20px 0;
    border-bottom: 1px solid var(--line);
  }
  .service-list > li:first-child {
    padding-top: 0;
  }
  .service-list > li:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }
  .service-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }
  .service-copy {
    min-width: 0;
  }
  h3 {
    margin: 0 0 5px;
  }
  h3 a {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    color: var(--text);
    text-decoration: none;
  }
  h3 a:hover {
    color: var(--focus);
  }
  h3 a span {
    color: var(--muted);
    font-weight: 400;
  }
  .service-url,
  .service-private,
  .service-public {
    margin: 0;
    color: var(--muted);
    overflow-wrap: anywhere;
    line-height: 1.7;
  }
  .service-private {
    font-size: 0.76rem;
  }
  .service-public {
    color: var(--focus);
    font-size: 0.76rem;
  }
  .service-meta {
    margin-top: 10px;
    color: var(--muted);
    font-size: 0.72rem;
  }
  .service-statuses {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    color: var(--focus);
    cursor: pointer;
    list-style: none;
    font-size: 0.82rem;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  .service-editor > summary::after {
    content: '＋';
    margin-left: auto;
  }
  .service-editor[open] > summary::after {
    content: '−';
  }
  .service-editor[open] > summary {
    margin-bottom: 14px;
  }
  .new-service > summary {
    justify-content: space-between;
  }
  .new-service[open] > summary {
    margin-bottom: 18px;
  }
  .new-service[open] > summary > span {
    font-size: 0;
  }
  .new-service[open] > summary > span::after {
    content: '−';
    font-size: 0.82rem;
  }
  @media (max-width: 520px) {
    .service-row {
      align-items: flex-start;
      gap: 10px;
    }
    .service-copy h3 {
      font-size: 0.95rem;
    }
    .service-statuses {
      align-items: flex-start;
      gap: 5px;
      flex-direction: column;
    }
    .service-meta {
      line-height: 1.7;
    }
  }
</style>
