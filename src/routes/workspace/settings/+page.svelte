<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Section from '$lib/components/workspace/Section.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  let { data, form } = $props();
  let input = $derived(form?.input ?? data.input);
</script>

<svelte:head><title>站点设置 · 站长工作台</title></svelte:head>

<main class="settings-page workspace-page workspace-settings">
  <PageHeading
    title="站点设置"
    eyebrow="SITE / SETTINGS"
    description="管理网站共享的身份、首页编排和评论连接。横幅与插画请在「外观与主题」中管理。"
  >
    {#snippet actions()}
      <a class="secondary-action" href="/workspace/appearance">公开外观 <span aria-hidden="true">→</span></a>
      <a class="outline-action" href="/" target="_blank" rel="noopener noreferrer"
        >预览公开站 <span aria-hidden="true">↗</span></a
      >
    {/snippet}
  </PageHeading>

  <div class="scope-line">
    <span class="scope-dot" aria-hidden="true"></span><strong>当前范围：站点内容与连接</strong><span
      >保存后对公开站生效</span
    >
  </div>

  <Notice error={form?.error} success={form?.success} />

  <form method="post">
    <Section
      id="identity-title"
      title="站点身份"
      description="所有公开页面共用的名称和简介。"
      kicker="01 / IDENTITY"
      bodyClass="section-fields identity-fields"
    >
      <Field label="站点名称"
        >{#snippet children(control)}<input
            {...control}
            name="siteName"
            value={input.siteName}
            maxlength="100"
            required
          />{/snippet}</Field
      >
      <Field label="首页介绍"
        >{#snippet children(control)}<textarea {...control} name="intro" maxlength="1000">{input.intro}</textarea
          >{/snippet}</Field
      >
    </Section>

    <Section
      id="home-title"
      title="首页编排"
      description="选择首页展示的精选阅读和作品，留空即可隐藏。"
      kicker="02 / HOME"
      bodyClass="section-fields ordered-fields"
    >
      <div class="ordered-column">
        <p class="field-title">精选阅读</p>
        {#each [0, 1, 2] as index}<Field label="第 {index + 1} 项"
            >{#snippet children(control)}<Select {...control} name="featured" value={input.featured[index] ?? ''}
                ><option value="">不展示</option
                >{#each data.content.filter((item) => item.type === 'article' || item.type === 'note') as item}<option
                    value={item.id}>{item.title}</option
                  >{/each}</Select
              >{/snippet}</Field
          >{/each}
      </div>
      <div class="ordered-column">
        <p class="field-title">首页作品</p>
        {#each [0, 1, 2] as index}<Field label="第 {index + 1} 项"
            >{#snippet children(control)}<Select {...control} name="project" value={input.projects[index] ?? ''}
                ><option value="">不展示</option
                >{#each data.content.filter((item) => item.type === 'project') as item}<option value={item.id}
                    >{item.title}</option
                  >{/each}</Select
              >{/snippet}</Field
          >{/each}
      </div>
    </Section>

    <Section
      id="comments-title"
      title="评论连接"
      description="评论内容存储在 GitHub Discussions；本站只保存连接配置。"
      kicker="03 / COMMENTS"
      bodyClass="section-fields comments-fields"
    >
      <label class="check"
        ><input type="checkbox" name="enabled" value="yes" checked={input.giscus.enabled} /><span>启用公开站评论</span
        ></label
      >
      <Field label="GitHub 仓库（owner/repo）"
        >{#snippet children(control)}<input {...control} name="repo" value={input.giscus.repo ?? ''} />{/snippet}</Field
      >
      <Field label="仓库 ID"
        >{#snippet children(control)}<input
            {...control}
            name="repoId"
            value={input.giscus.repoId ?? ''}
          />{/snippet}</Field
      >
      <Field label="Discussion 分类 ID"
        >{#snippet children(control)}<input
            {...control}
            name="categoryId"
            value={input.giscus.categoryId ?? ''}
          />{/snippet}</Field
      >
      <p class="helper">仅配置既有仓库；本站不会创建仓库、OAuth 应用或 Discussion。</p>
    </Section>

    <footer class="form-footer">
      <p>保存站点设置需要最近 10 分钟内重新认证。<a href="/workspace/security">前往账号安全</a></p>
      <button class="primary" type="submit">保存站点设置</button>
    </footer>
  </form>
</main>

<style>
  .settings-page {
    max-width: 1060px !important;
    min-width: 0;
  }
  .scope-dot {
    width: 7px;
    height: 7px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: var(--workspace-text);
  }
  .settings-page :global(.section-fields) {
    min-width: 0;
    display: grid;
    gap: 11px;
  }
  .settings-page :global(.identity-fields) {
    grid-template-columns: 1fr 1.6fr;
  }
  .settings-page :global(.ordered-fields) {
    grid-template-columns: 1fr 1fr;
    gap: 24px;
  }
  .ordered-column {
    min-width: 0;
    display: grid;
    align-content: start;
    gap: 8px;
  }
  .field-title {
    margin: 0 0 5px;
    color: var(--text);
    font-size: 0.78rem;
    font-weight: 700;
  }
  label input {
    margin-top: 4px;
    font-size: 0.82rem;
  }
  textarea {
    min-height: 76px;
  }
  .check {
    display: flex !important;
    align-items: center;
    gap: 8px;
    min-height: 40px !important;
    color: var(--text) !important;
  }
  .settings-page :global(.comments-fields) {
    grid-template-columns: 1.3fr 1fr 1fr;
    align-items: start;
  }
  .settings-page :global(.comments-fields .check) {
    grid-column: 1/-1;
  }
  .helper {
    grid-column: 1/-1;
    margin: 0;
    color: var(--muted);
    font-size: 0.72rem;
    line-height: 1.6;
  }
  @media (max-width: 800px) {
    .settings-page :global(.identity-fields),
    .settings-page :global(.ordered-fields),
    .settings-page :global(.comments-fields) {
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
