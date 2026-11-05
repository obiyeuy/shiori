<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Section from '$lib/components/workspace/Section.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  let { data, form } = $props();
  let theme = $derived(form?.theme ?? data.theme);
  let hue = $state(275);
  $effect(() => {
    hue = theme.hue;
  });
  const presetHues: Record<string, number> = { purple: 275, blue: 235, pink: 355, yellow: 85, graphite: 255 };
</script>

<svelte:head><title>公开外观 · 站长工作台</title></svelte:head>

<main class="appearance-page workspace-page workspace-settings">
  <PageHeading
    title="公开外观"
    eyebrow="PUBLIC SITE / APPEARANCE"
    description="这里的设置只改变访客看到的公开站。工作台始终使用固定的中性编辑界面。"
  >
    {#snippet actions()}<a class="secondary-action" href="/workspace/settings"
        >站点设置 <span aria-hidden="true">→</span></a
      ><a class="outline-action" href="/" target="_blank" rel="noopener noreferrer"
        >预览公开站 <span aria-hidden="true">↗</span></a
      >{/snippet}
  </PageHeading>

  <div class="scope-line">
    <span class="scope-dot" aria-hidden="true"></span><strong>当前范围：公开站</strong><span>不会改变后台工作台</span>
  </div>
  <Notice error={form?.error} success={form?.success} />

  <form method="post">
    <Section
      id="palette-title"
      title="品牌颜色"
      description="选择一个基调，再用色相微调公开站的强调色。"
      kicker="01 / PALETTE"
      bodyClass="section-fields palette-fields"
    >
      <Field label="配色预设"
        >{#snippet children(control)}<Select
            {...control}
            name="publicAccent"
            value={theme.accent}
            onchange={(event) => (hue = presetHues[event.currentTarget.value])}
            ><option value="purple">墨紫</option><option value="blue">海蓝</option><option value="pink">莓红</option
            ><option value="yellow">琥珀</option><option value="graphite">石墨</option></Select
          >{/snippet}</Field
      >
      <label
        >自定义色相（0–360）<output class="hue-output">{hue}°</output><input
          name="publicHue"
          type="range"
          min="0"
          max="360"
          step="1"
          bind:value={hue}
          aria-label="自定义色相（0–360）"
        /></label
      >
    </Section>
    <Section
      id="reading-title"
      title="阅读体验"
      description="设置公开站首次打开时的明暗和首页场景。"
      kicker="02 / READING"
      bodyClass="section-fields reading-fields"
    >
      <Field label="访客默认明暗"
        >{#snippet children(control)}<Select {...control} name="publicMode" value={theme.mode}
            ><option value="system">跟随访客系统</option><option value="light">浅色</option><option value="dark"
              >深色</option
            ></Select
          >{/snippet}</Field
      >
      <label class="check"
        ><input type="checkbox" name="sceneBackground" value="yes" checked={theme.sceneBackground} /><span
          >显示首页场景背景</span
        ></label
      >
    </Section>
    <footer class="form-footer">
      <p>保存公开外观需要最近 10 分钟内重新认证。<a href="/workspace/security">前往账号安全</a></p>
      <button class="primary" type="submit">保存公开外观</button>
    </footer>
  </form>
</main>

<style>
  .appearance-page {
    max-width: 1060px !important;
    min-width: 0;
  }
  .scope-dot {
    width: 7px;
    height: 7px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: var(--primary);
  }
  .appearance-page :global(.section-fields) {
    min-width: 0;
    display: grid;
    gap: 11px;
  }
  .appearance-page :global(.palette-fields) {
    grid-template-columns: 1fr 1.4fr;
    align-items: end;
  }
  label input {
    margin-top: 4px;
    font-size: 0.82rem;
  }
  input[type='range'] {
    height: 20px;
    min-height: 20px;
    padding: 0;
    border: 0;
    border-radius: 99px;
    accent-color: var(--primary);
  }
  .hue-output {
    float: right;
    color: var(--primary);
    font: 500 0.72rem/1.3 var(--font-mono);
  }
  .appearance-page :global(.reading-fields) {
    grid-template-columns: 1fr 1fr;
    align-items: end;
  }
  .check {
    display: flex !important;
    align-items: center;
    gap: 8px;
    min-height: 44px !important;
    color: var(--text) !important;
  }
  @media (max-width: 800px) {
    .appearance-page :global(.palette-fields),
    .appearance-page :global(.reading-fields) {
      grid-template-columns: 1fr;
    }
    .form-footer {
      display: grid;
      justify-items: start;
      gap: 12px;
    }
    .form-footer button {
      width: 100%;
    }
  }
  @media (max-width: 500px) {
    .scope-line {
      align-items: flex-start;
      flex-wrap: wrap;
    }
    .scope-line span:last-child {
      width: 100%;
      padding-left: 15px;
    }
    .outline-action,
    .secondary-action {
      justify-content: center;
    }
  }
</style>
