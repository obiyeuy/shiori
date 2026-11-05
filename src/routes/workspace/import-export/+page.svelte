<script lang="ts">
  import { onMount } from 'svelte';
  import Field from '$lib/components/ui/Field.svelte';
  import Section from '$lib/components/workspace/Section.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { formatDate as displayDate, formatBytes as formatSize } from '$lib/presentation/format';
  import { publicLabels, type PublicType } from '$lib/content/public';
  import Select from '$lib/components/ui/Select.svelte';
  import '$lib/components/ui/tokens.css';
  let { data, form } = $props();
  let fileInput = $state<HTMLInputElement>();
  let selectedFile = $state<File | null>(null);
  let fileError = $state('');
  onMount(() => inspectFile(fileInput?.files?.[0] ?? null));

  const formatDate = (value: Date | string | null) =>
    displayDate(value, { month: 'numeric', day: 'numeric' }, '尚未保存');
  const contentLabel = (type: string) => publicLabels[type as PublicType] ?? type;

  function inspectFile(file: File | null) {
    selectedFile = file;
    fileError = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.md')) fileError = '请选择 .md Markdown 文件。';
    else if (file.size > 1024 * 1024) fileError = '文件不能超过 1 MiB，请拆分后再导入。';
  }
  function chooseFile(event: Event) {
    inspectFile((event.currentTarget as HTMLInputElement).files?.[0] ?? null);
  }
  function dropFile(event: DragEvent) {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0] ?? null;
    if (file && fileInput) {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      fileInput.files = transfer.files;
    }
    inspectFile(file);
  }
  function clearFile() {
    if (fileInput) fileInput.value = '';
    inspectFile(null);
  }
  function isImportReady() {
    return !!selectedFile && !fileError;
  }
</script>

<svelte:head><title>导入与导出 · 工作台</title></svelte:head>

<main class="transfer-page workspace-page">
  <PageHeading
    title="导入与导出"
    eyebrow="TRANSFER DESK"
    description="把 Markdown 带进工作台，也把草稿带到本地继续编辑。"
    meta={'Markdown · UTF-8 · 最大 1 MiB'}
  />

  <Notice error={form?.error} />

  <Section
    id="import-title"
    title="导入 Markdown"
    description="导入会创建一个新的草稿，不会覆盖现有内容。Front matter 和站内媒体引用会保留并提示你在编辑器中复核。"
  >
    <ol class="steps" aria-label="导入步骤">
      <li><span>1</span><strong>选择类型</strong><small>决定草稿的发布字段</small></li>
      <li><span>2</span><strong>添加文件</strong><small>只接受 UTF-8 .md</small></li>
      <li><span>3</span><strong>检查草稿</strong><small>导入后继续编辑</small></li>
    </ol>
    <form class="import-form" method="POST" enctype="multipart/form-data">
      <Field label="内容类型" id="content-type"
        >{#snippet children(control)}<Select {...control} name="type"
            ><option value="article">文章</option><option value="note">笔记</option><option value="moment">动态</option
            ><option value="project">作品</option><option value="tool">工具</option><option value="resource"
              >资源</option
            ></Select
          >{/snippet}</Field
      >
      <div class="file-field">
        <span class="field-label">Markdown 文件</span>
        <label
          class="dropzone"
          class:has-file={!!selectedFile}
          class:has-error={!!fileError}
          for="markdown-file"
          ondragover={(event) => event.preventDefault()}
          ondrop={dropFile}
        >
          <input
            id="markdown-file"
            bind:this={fileInput}
            name="file"
            type="file"
            accept=".md,text/markdown"
            onchange={chooseFile}
            aria-invalid={!!fileError}
            aria-describedby={fileError ? 'markdown-file-error' : undefined}
          />
          {#if selectedFile}<span class="file-icon" aria-hidden="true">{fileError ? '!' : '✓'}</span><span
              class="file-copy"
              ><strong>{selectedFile.name}</strong><small
                >{formatSize(selectedFile.size)} · {fileError ? '请重新选择文件' : '已准备导入'}</small
              ></span
            ><button
              type="button"
              class="clear-file"
              onclick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                clearFile();
              }}>移除</button
            >
          {:else}<span class="file-icon" aria-hidden="true">＋</span><span class="file-copy"
              ><strong>选择文件或拖到这里</strong><small>支持 .md，文件大小不超过 1 MiB</small></span
            >{/if}
        </label>
        {#if fileError}<p id="markdown-file-error" class="field-error" role="alert">{fileError}</p>{/if}
      </div>
      <div class="form-actions">
        <button name="action" value="import" class="primary" disabled={!isImportReady()}
          >导入为新稿 <span aria-hidden="true">→</span></button
        ><button name="action" value="create" class="quiet-button">新建空白稿</button>
      </div>
    </form>
  </Section>

  <Section
    id="export-title"
    title="导出 Markdown"
    description="这里集中显示最近编辑的内容。下载草稿用于本地备份；需要历史版本时，打开编辑器后从版本记录导出。"
  >
    {#if data.items.length}
      <div class="export-list" aria-label="最近内容">
        {#each data.items as item (item.id)}
          <article class="export-row">
            <div class="export-copy">
              <div class="export-kicker">
                <span>{contentLabel(item.type)}</span><span
                  >{item.updated_at ? `最近编辑 ${formatDate(item.updated_at)}` : '新建草稿'}</span
                >
              </div>
              <h3>{item.title === '未命名内容' ? `未命名${contentLabel(item.type)}` : item.title}</h3>
              <p>{item.public_version_id ? '已公开 · 仍可导出当前草稿' : '尚未公开 · 当前为草稿'}</p>
            </div>
            <div class="row-actions">
              <a class="text-action" href={`/workspace/import-export/download?id=${item.id}&version=draft`}
                >下载草稿 <span aria-hidden="true">↓</span></a
              ><a class="text-action secondary" href={`/workspace/content/${item.id}/edit`}
                >打开编辑器 <span aria-hidden="true">→</span></a
              >
            </div>
          </article>
        {/each}
      </div>
      <div class="export-footer">
        <span>显示最近 {data.items.length} 条未归档内容</span><a href="/workspace/content"
          >打开完整内容库 <span aria-hidden="true">→</span></a
        >
      </div>
    {:else}
      <div class="empty-export">
        <span class="empty-mark" aria-hidden="true">↗</span>
        <div>
          <h3>还没有可导出的内容</h3>
          <p>先创建一篇草稿，保存后就能从这里下载 Markdown。</p>
        </div>
        <a class="text-action" href="/workspace/content">打开内容库 <span aria-hidden="true">→</span></a>
      </div>
    {/if}
  </Section>

  <footer class="transfer-note workspace-footnote">
    <span aria-hidden="true">i</span>
    <p>
      导入不会自动下载远程图片，也不会覆盖已有稿件。下载文件只包含正文 Markdown；标题、标签和发布设置仍保存在工作台中。
    </p>
  </footer>
</main>

<style>
  .transfer-page {
    min-width: 0;
  }

  .steps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0;
    margin: 0 0 24px;
    padding: 0;
    list-style: none;
    border-bottom: 1px solid var(--line);
  }
  .steps li {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: 8px;
    align-items: center;
    min-width: 0;
    padding: 0 12px 16px 0;
  }
  .steps li + li {
    padding-left: 12px;
    border-left: 1px solid var(--line);
  }
  .steps li > span {
    grid-row: span 2;
    color: var(--focus);
    font: 600 0.78rem var(--font-mono);
  }
  .steps strong {
    font-size: 0.78rem;
  }
  .steps small {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .import-form {
    display: grid;
    gap: 18px;
  }
  .field-label {
    display: grid;
    gap: 7px;
    margin: 0;
    color: var(--muted);
    font-size: 0.82rem;
  }
  .file-field {
    display: grid;
    gap: 7px;
  }
  .dropzone {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 88px;
    margin: 0;
    padding: 16px;
    border: 1px dashed var(--border);
    cursor: pointer;
    transition:
      border-color 0.18s ease,
      background 0.18s ease;
  }
  .dropzone:hover,
  .dropzone:focus-within {
    border-color: var(--focus);
    background: var(--soft);
  }
  .dropzone.has-file {
    border-style: solid;
    border-color: var(--success);
  }
  .dropzone.has-error {
    border-color: var(--error);
  }
  .dropzone input {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .file-icon {
    flex: 0 0 auto;
    color: var(--focus);
    font-size: 1.25rem;
  }
  .has-file .file-icon {
    color: var(--success);
  }
  .has-error .file-icon {
    color: var(--error);
  }
  .file-copy {
    display: grid;
    min-width: 0;
    gap: 4px;
  }
  .file-copy strong {
    overflow-wrap: anywhere;
    font-size: 0.82rem;
  }
  .file-copy small {
    color: var(--muted);
    font-size: 0.72rem;
  }
  .clear-file {
    margin-left: auto;
    min-height: 44px;
    padding: 8px 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 0.78rem;
    flex: 0 0 auto;
  }
  .clear-file:hover {
    color: var(--error);
    background: transparent;
  }
  .field-error {
    margin: 0;
    color: var(--error);
    font-size: 0.78rem;
  }
  .form-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .form-actions button {
    min-height: 44px;
  }
  .quiet-button {
    background: transparent;
    border-color: var(--line);
    color: var(--muted);
  }
  .quiet-button:hover {
    background: var(--soft);
    color: var(--text);
  }
  .export-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding: 18px 0;
    border-bottom: 1px solid var(--line);
  }
  .export-row:first-child {
    padding-top: 0;
  }
  .export-copy {
    min-width: 0;
  }
  .export-kicker {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 0.72rem;
  }
  .export-kicker span:first-child {
    color: var(--focus);
    font-weight: 600;
  }
  .export-copy h3 {
    margin: 5px 0;
    overflow-wrap: anywhere;
  }
  .export-copy p {
    margin: 0;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .row-actions {
    display: flex;
    align-items: center;
    gap: 20px;
    flex: 0 0 auto;
  }
  .text-action {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    color: var(--focus);
    font-size: 0.78rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  .text-action:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .text-action.secondary {
    color: var(--muted);
    font-weight: 400;
  }
  .export-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 16px;
    padding-top: 14px;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .export-footer a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--focus);
    text-decoration: none;
  }
  .empty-export {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    flex-wrap: wrap;
    padding: 12px 0;
  }
  .empty-mark {
    color: var(--muted);
    font-size: 1.25rem;
  }
  .empty-export h3 {
    margin: 0 0 6px;
  }
  .empty-export p {
    margin: 0;
    color: var(--muted);
  }
  .empty-export .text-action {
    margin-left: auto;
  }
  .transfer-note {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  .transfer-note > span {
    display: grid;
    place-items: center;
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    border: 1px solid var(--border);
    border-radius: 50%;
    font: 600 0.65rem var(--font-mono);
  }
  .transfer-note p {
    margin: 0;
    max-width: 80ch;
  }
  @media (max-width: 1100px) {
    .export-row {
      align-items: flex-start;
      display: grid;
      gap: 8px;
    }
  }
  @media (max-width: 520px) {
    .steps {
      grid-template-columns: 1fr;
      gap: 0;
      margin-bottom: 20px;
    }
    .steps li,
    .steps li + li {
      grid-template-columns: auto 1fr;
      padding: 10px 0;
      border-left: 0;
      border-bottom: 1px solid var(--line);
    }
    .steps li:last-child {
      border-bottom: 0;
    }
    .dropzone {
      padding: 12px;
    }
    .form-actions {
      display: grid;
    }
    .form-actions button {
      width: 100%;
    }
    .row-actions {
      flex-wrap: wrap;
      gap: 0 20px;
    }
    .text-action {
      justify-content: flex-start;
    }
    .empty-export .text-action {
      margin-left: 0;
    }
  }
</style>
