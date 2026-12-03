<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Pagination from '$lib/components/ui/Pagination.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { formatDate as displayDate, formatBytes } from '$lib/presentation/format';
  import { queryHref } from '$lib/presentation/query';
  import Select from '$lib/components/ui/Select.svelte';
  import { tick, onDestroy } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  let uploadOpen = $state(false);
  import { mergeMediaRetry, type MediaItem } from '$lib/components/media/retry-state';

  let { data } = $props();
  let activeFilter = $derived(
    data.filter ?? { usage: 'all', tag: '', minWidth: '', maxWidth: '', minHeight: '', maxHeight: '', q: '' }
  );
  let mediaItems = $state<MediaItem[]>([]);
  $effect(() => {
    mediaItems = data.items as MediaItem[];
  });
  let message = $state('');
  let messageRole = $state<'status' | 'alert'>('status');
  let busy = $state(false);
  let selectedFileName = $state('');
  let selectedFile = $state<File | null>(null);
  let uploadPreview = $state('');
  onDestroy(() => {
    if (uploadPreview) URL.revokeObjectURL(uploadPreview);
  });
  function chooseFile(file?: File) {
    if (!file) return;
    if (uploadPreview) URL.revokeObjectURL(uploadPreview);
    selectedFile = file;
    selectedFileName = file.name;
    uploadPreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
  }
  let mediaColumnCount = $state(4);
  let detailDialog = $state<HTMLDialogElement>();
  let detailOpener = $state<HTMLButtonElement | null>(null);
  let selectedItem = $state<MediaItem | null>(null);

  $effect(() => {
    if (typeof window === 'undefined') return;
    const updateColumnCount = () => {
      mediaColumnCount = window.innerWidth <= 420 ? 1 : window.innerWidth <= 760 ? 2 : 4;
    };
    updateColumnCount();
    window.addEventListener('resize', updateColumnCount);
    return () => window.removeEventListener('resize', updateColumnCount);
  });

  function mediaColumns() {
    const columns = Array.from({ length: mediaColumnCount }, () => [] as MediaItem[]);
    const estimatedHeights = Array.from({ length: mediaColumnCount }, () => 0);
    mediaItems.forEach((item) => {
      const target = estimatedHeights.indexOf(Math.min(...estimatedHeights));
      columns[target].push(item);
      const width = Number(item.width);
      const height = Number(item.height);
      const ratio =
        Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0 ? height / width : 0.75;
      estimatedHeights[target] += Math.min(Math.max(ratio, 0.45), 2.2) + 0.06;
    });
    return columns;
  }

  function isImage(item: MediaItem) {
    return String(item.mime ?? '').startsWith('image/') && item.state === 'ready';
  }
  function mediaState(item: MediaItem) {
    return item.state === 'ready'
      ? '已就绪'
      : item.state === 'failed'
        ? '处理失败'
        : item.state === 'processing'
          ? '处理中'
          : '等待处理';
  }
  const formatDate = (value: unknown) => displayDate(value, { dateStyle: 'medium' }, '未知时间');
  async function openDetail(item: MediaItem, opener: HTMLButtonElement) {
    selectedItem = item;
    detailOpener = opener;
    await tick();
    detailDialog?.showModal();
  }
  function handleDetailClose() {
    selectedItem = null;
    detailOpener?.focus();
    detailOpener = null;
  }
  function closeDetail() {
    detailDialog?.close();
  }
  function selectFile(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    chooseFile(file);
  }
  function filterHref(page: number) {
    return queryHref('/workspace/media', {
      ...activeFilter,
      page: page > 1 ? page : undefined,
      usage: activeFilter.usage === 'all' ? undefined : activeFilter.usage
    });
  }

  async function retry(key: string) {
    busy = true;
    message = '';
    try {
      const response = await fetch('/workspace/uploads?retry=' + encodeURIComponent(key), { method: 'POST' });
      const result = (await response.json()) as MediaItem;
      if (response.ok) {
        const next = mergeMediaRetry(mediaItems, selectedItem, key, result);
        mediaItems = next.items;
        selectedItem = next.selected;
        message = '处理结果：' + result.state;
        messageRole = 'status';
      } else {
        message = typeof result.error === 'string' ? result.error : '重试失败，请检查处理记录';
        messageRole = 'alert';
      }
    } catch {
      message = '请求失败，请重试';
      messageRole = 'alert';
    } finally {
      busy = false;
    }
  }

  async function upload(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    message = '';
    try {
      const file = selectedFile;
      if (!(file instanceof File) || !file.size) {
        message = '请选择文件';
        messageRole = 'alert';
        return;
      }
      const response = await fetch('/workspace/uploads', {
        method: 'POST',
        headers: {
          'x-file-name': encodeURIComponent(file.name),
          'content-type': file.type || 'application/octet-stream'
        },
        body: file
      });
      const result = await response.json();
      if (response.ok) {
        await invalidateAll();
        message =
          result.state === 'ready' ? '图片已上传，可以在编辑时选作封面。' : '图片已接收，可在详情中查看处理状态。';
        messageRole = 'status';
      } else {
        message = result.error ?? '上传失败，请重试';
        messageRole = 'alert';
      }
    } catch {
      message = '连接失败，文件选择已保留，请重试';
      messageRole = 'alert';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>图片库 · 站长工作台</title></svelte:head>

<main class="media-page workspace-page">
  <PageHeading
    title="图片库"
    eyebrow="IMAGE LIBRARY"
    description="提前准备封面，或查找写作时上传的图片。正文可以直接在编辑器中粘贴或拖入。"
  >
    {#snippet actions()}<button
        class="heading-upload"
        type="button"
        onclick={() => (uploadOpen = !uploadOpen)}
        aria-expanded={uploadOpen}>＋ 上传图片</button
      >{/snippet}
  </PageHeading>

  {#if uploadOpen}<section class="upload-panel" aria-labelledby="upload-title">
      <div class="upload-panel-heading">
        <span class="upload-panel-icon" aria-hidden="true">↥</span>
        <div>
          <span class="upload-panel-kicker">ADD TO LIBRARY</span>
          <h2 id="upload-title">上传图片</h2>
          <p>图片会自动生成适合工作台预览的缩略图。</p>
        </div>
        <span class="upload-panel-count">支持 4 种图片格式</span>
      </div>
      <form aria-busy={busy} aria-describedby="media-feedback" onsubmit={upload}>
        <label
          class="file-dropzone"
          for="media-file"
          ondragover={(event) => event.preventDefault()}
          ondrop={(event) => {
            event.preventDefault();
            chooseFile(event.dataTransfer?.files[0]);
          }}
        >
          <input
            id="media-file"
            class="file-input"
            type="file"
            name="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onchange={selectFile}
          />
          <span class="file-dropzone-icon" aria-hidden="true">＋</span>
          <span class="file-dropzone-copy"
            ><strong>{selectedFileName || '选择或拖入图片'}</strong><small
              >{selectedFileName ? '已选择，点击可更换' : 'JPG、PNG、WebP 或 GIF'}</small
            ></span
          >
          <span class="file-dropzone-action">浏览文件 <span aria-hidden="true">↗</span></span>
        </label>
        {#if uploadPreview}<img class="upload-preview" src={uploadPreview} alt="待上传图片预览" />{/if}
        <button aria-busy={busy} disabled={busy || !selectedFile}
          ><span aria-hidden="true">↑</span>{busy ? '上传中…' : '上传图片'}</button
        >
      </form>
    </section>{/if}

  {#if message}
    <p
      id="media-feedback"
      role={messageRole}
      aria-live={messageRole === 'alert' ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      {message}
    </p>
  {:else}
    <p id="media-feedback" class="sr-only" aria-live="polite">{busy ? '正在处理媒体，请稍候。' : ''}</p>
  {/if}

  <div class="library-meta">
    <p><strong>{data.total}</strong> 张图片</p>
    <span>点击缩略图查看详情</span>
  </div>

  <form class="media-filters" method="get" aria-label="筛选图片">
    <Field label="搜索图片" class="filename-search"
      >{#snippet children(control)}<input
          {...control}
          name="q"
          value={activeFilter.q ?? ''}
          placeholder="按文件名搜索"
        />{/snippet}</Field
    >
    <Field label="使用情况"
      >{#snippet children(control)}<Select {...control} name="usage" value={activeFilter.usage}>
          <option value="all">全部图片</option>
          <option value="cover">用作封面</option>
          <option value="content">用于正文</option>
          <option value="unused">未使用</option>
        </Select>{/snippet}</Field
    >
    <details class="advanced-filters">
      <summary>更多筛选</summary>
      <div class="advanced-fields">
        <Field label="关联内容的标签"
          >{#snippet children(control)}<Select {...control} name="tag" value={activeFilter.tag ?? ''}>
              <option value="">全部标签</option>
              {#each data.tags as tag}<option value={tag.id}>{tag.name}</option>{/each}
            </Select>{/snippet}</Field
        >
        <Field label="最小宽度"
          >{#snippet children(control)}<input
              {...control}
              name="minWidth"
              type="number"
              min="0"
              max="100000"
              step="1"
              value={activeFilter.minWidth}
              placeholder="像素"
            />{/snippet}</Field
        >
        <Field label="最大宽度"
          >{#snippet children(control)}<input
              {...control}
              name="maxWidth"
              type="number"
              min="0"
              max="100000"
              step="1"
              value={activeFilter.maxWidth}
              placeholder="像素"
            />{/snippet}</Field
        >
        <Field label="最小高度"
          >{#snippet children(control)}<input
              {...control}
              name="minHeight"
              type="number"
              min="0"
              max="100000"
              step="1"
              value={activeFilter.minHeight}
              placeholder="像素"
            />{/snippet}</Field
        >
        <Field label="最大高度"
          >{#snippet children(control)}<input
              {...control}
              name="maxHeight"
              type="number"
              min="0"
              max="100000"
              step="1"
              value={activeFilter.maxHeight}
              placeholder="像素"
            />{/snippet}</Field
        >
      </div>
    </details>
    <div class="media-filter-actions"><button type="submit">筛选</button><a href="/workspace/media">清除</a></div>
  </form>

  <div class="media-grid" aria-label="图片列表">
    {#each mediaColumns() as column}
      <div class="media-masonry-column">
        {#each column as item}
          <button
            type="button"
            class:failed={item.state === 'failed'}
            class="media-tile"
            aria-label={`查看图片详情：${item.name}`}
            onclick={(event) => openDetail(item, event.currentTarget as HTMLButtonElement)}
          >
            <span class="media-tile-visual">
              {#if isImage(item)}
                <img src={`/media/private/${item.key}?variant=display`} alt="" loading="lazy" />
              {:else}
                <span class="media-placeholder" aria-hidden="true"
                  >{String(item.mime ?? '文件')
                    .split('/')
                    .pop()
                    ?.toUpperCase() ?? 'FILE'}</span
                >
              {/if}
            </span>
          </button>
        {/each}
      </div>
    {/each}
  </div>

  {#if !mediaItems.length}<p class="empty-state" role="status" aria-live="polite">
      还没有图片。点击“上传图片”准备封面，或在编辑正文时直接粘贴图片。
    </p>{/if}

  <Pagination
    class="media-pagination"
    label="图片分页"
    previous={data.page > 1 ? filterHref(data.page - 1) : null}
    next={data.page * 20 < data.total ? filterHref(data.page + 1) : null}
    >{#snippet tail()}<a class="action-link" href="/workspace/media">刷新列表</a>{/snippet}</Pagination
  >

  <dialog
    bind:this={detailDialog}
    class="media-detail-dialog"
    aria-labelledby="media-detail-title"
    onclose={handleDetailClose}
  >
    {#if selectedItem}
      <div class="media-detail-shell">
        <header class="media-detail-header">
          <div>
            <span class="eyebrow">MEDIA DETAIL</span>
            <h2 id="media-detail-title">{selectedItem.name}</h2>
            <p>{String(selectedItem.mime ?? '未知类型')} · {formatBytes(selectedItem.bytes)}</p>
          </div>
          <button type="button" class="dialog-close" aria-label="关闭媒体详情" onclick={closeDetail}>×</button>
        </header>
        {#if isImage(selectedItem)}
          <img
            class="media-detail-preview"
            src={`/media/private/${selectedItem.key}?variant=display`}
            alt={`图片预览：${selectedItem.name}`}
          />
        {:else}
          <div class="media-detail-placeholder" aria-hidden="true">
            {String(selectedItem.mime ?? '文件')
              .split('/')
              .pop()
              ?.toUpperCase() ?? 'FILE'}
          </div>
        {/if}
        <dl class="media-detail-meta">
          <div>
            <dt>处理状态</dt>
            <dd>{mediaState(selectedItem)}</dd>
          </div>
          <div>
            <dt>公开策略</dt>
            <dd>{selectedItem.public_at ? '已授权公开' : '仅后台可见'}</dd>
          </div>
          <div>
            <dt>尺寸</dt>
            <dd>
              {selectedItem.width && selectedItem.height ? `${selectedItem.width} × ${selectedItem.height}` : '—'}
            </dd>
          </div>
          <div>
            <dt>上传时间</dt>
            <dd>{formatDate(selectedItem.created_at)}</dd>
          </div>
          <div class="wide">
            <dt>媒体键</dt>
            <dd>{selectedItem.key}</dd>
          </div>
        </dl>
        {#if selectedItem.error}<p class="detail-error" role="alert">处理失败：{selectedItem.error}</p>{/if}
        <footer class="media-detail-actions">
          {#if selectedItem.state !== 'ready'}<button
              type="button"
              class="retry-button"
              aria-busy={busy}
              disabled={busy}
              onclick={() => retry(String(selectedItem?.key))}>{busy ? '处理中…' : '重试处理'}</button
            >{/if}
          <button type="button" class="secondary" onclick={closeDetail}>关闭</button>
        </footer>
      </div>
    {/if}
  </dialog>
</main>

<style>
  .upload-preview {
    width: 120px;
    height: 90px;
    object-fit: contain;
    border-radius: 10px;
    background: var(--surface);
    grid-column: 1/-1;
  }
  .heading-upload {
    background: var(--primary);
    color: var(--on-primary);
  }
  .media-filters {
    display: flex !important;
    flex-wrap: wrap;
    align-items: end;
    gap: 14px !important;
  }
  .media-filters > :global(.ui-field) {
    flex: 1 1 160px;
  }
  .media-filter-actions {
    margin: 0 !important;
  }
  .advanced-filters {
    flex-basis: 100%;
    order: 3;
  }
  .advanced-filters summary {
    cursor: pointer;
    min-height: 44px;
    display: flex;
    align-items: center;
    color: var(--muted);
  }
  .advanced-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 12px;
  }
  .advanced-fields :global(.ui-field) {
    gap: 6px;
  }

  .media-page {
    max-width: 1100px !important;
  }
  .heading-upload {
    flex: none;
  }
  .media-filters > :global(.filename-search) {
    flex: 2 1 320px;
  }
  .advanced-filters[open] summary {
    margin-bottom: 12px;
  }
  .advanced-fields {
    padding-bottom: 8px;
  }
  .eyebrow {
    color: var(--primary);
    font:
      700 0.7rem/1.2 'JetBrains Mono',
      monospace;
    letter-spacing: 0.14em;
  }
  .upload-panel {
    position: relative;
    isolation: isolate;
    display: grid;
    gap: 14px;
    margin: 14px 0 18px;
    padding: 16px 18px;
    border: 1px solid var(--glass-border);
    border-radius: 15px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
    overflow: hidden;
  }
  .upload-panel-heading {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .upload-panel-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 42px;
    height: 42px;
    border-radius: 13px;
    background: var(--primary);
    color: var(--on-primary);
    font: 600 1.35rem/1 var(--font-accent);
    box-shadow: 0 8px 16px color-mix(in srgb, var(--primary) 22%, transparent);
  }
  .upload-panel-kicker {
    display: block;
    margin-bottom: 3px;
    color: var(--primary);
    font: 700 0.62rem/1.2 var(--font-mono);
    letter-spacing: 0.14em;
  }
  .upload-panel h2 {
    margin: 0;
    font-size: 1rem;
  }
  .upload-panel-heading p {
    margin: 3px 0 0;
    color: var(--muted);
    font-size: 0.7rem;
  }
  .upload-panel-count {
    margin-left: auto;
    padding: 6px 10px;
    border: 1px solid color-mix(in srgb, var(--primary) 22%, var(--line));
    border-radius: 999px;
    color: var(--muted);
    font: 500 0.62rem/1.2 var(--font-mono);
    white-space: nowrap;
  }
  .upload-panel form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: stretch;
    gap: 12px;
  }
  .file-dropzone {
    position: relative;
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
    min-height: 66px;
    margin: 0;
    padding: 9px 12px;
    border: 1px dashed color-mix(in srgb, var(--primary) 45%, var(--line));
    border-radius: 14px;
    background: color-mix(in srgb, var(--surface-raised) 65%, transparent);
    cursor: pointer;
    transition:
      background 0.18s ease,
      border-color 0.18s ease,
      transform 0.18s ease;
  }
  .file-dropzone:hover,
  .file-dropzone:focus-within {
    border-color: var(--primary);
    background: color-mix(in srgb, var(--primary) 8%, var(--surface-raised));
    transform: translateY(-1px);
  }
  .file-input {
    position: absolute !important;
    width: 1px !important;
    height: 1px !important;
    min-width: 1px !important;
    min-height: 1px !important;
    padding: 0 !important;
    margin: -1px !important;
    overflow: hidden !important;
    clip: rect(0 0 0 0) !important;
    white-space: nowrap !important;
    border: 0 !important;
  }
  .file-dropzone-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    border: 1px solid color-mix(in srgb, var(--primary) 35%, var(--line));
    border-radius: 10px;
    color: var(--primary);
    font-size: 1.25rem;
    line-height: 1;
  }
  .file-dropzone-copy {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .file-dropzone-copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.76rem;
  }
  .file-dropzone-copy small {
    color: var(--muted);
    font-size: 0.64rem;
  }
  .file-dropzone-action {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    color: var(--focus);
    font-size: 0.68rem;
    font-weight: 700;
  }
  .file-dropzone-action span {
    font: 600 0.88rem/1 var(--font-accent);
  }
  .upload-panel button,
  .action-link,
  .retry-button {
    min-height: 44px;
  }
  .upload-panel form > button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-width: 128px;
    padding-inline: 16px;
    border-color: transparent;
    border-radius: 13px;
    background: var(--text);
    color: var(--surface-raised);
    font-weight: 700;
    box-shadow: 0 8px 16px color-mix(in srgb, var(--text) 14%, transparent);
  }
  .upload-panel form > button:hover {
    background: var(--focus);
    color: var(--on-primary);
    transform: translateY(-1px);
  }
  .upload-panel form > button span {
    font: 600 1rem/1 var(--font-accent);
  }
  .dialog-close,
  .secondary {
    min-height: 44px;
  }
  .library-meta {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    margin: 26px 0 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
  }
  .library-meta p {
    margin: 0;
  }
  .library-meta p strong {
    font-size: 1.25rem;
  }
  .library-meta span {
    color: var(--muted);
    font-size: 0.75rem;
  }
  .media-filters {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    align-items: end;
    gap: 10px;
    margin: 0 0 18px;
    padding: 0 0 16px;
    border: 0;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    background: transparent;
  }
  .media-filters :global(.ui-field) {
    gap: 5px;
    font-size: 0.65rem;
  }
  .media-filters input {
    width: 100%;
    min-height: 40px;
    padding: 7px 9px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 0.72rem;
  }
  .media-filters input::placeholder {
    color: var(--muted);
  }
  .media-filter-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .media-filter-actions button,
  .media-filter-actions a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    padding: 7px 12px;
    border-radius: 9px;
    font-size: 0.7rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .media-filter-actions button {
    border: 1px solid var(--text);
    background: var(--text);
    color: var(--surface-raised);
  }
  .media-filter-actions a {
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .media-filter-actions a:hover {
    color: var(--text);
    background: var(--soft);
  }
  .media-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    align-items: start;
  }
  .media-masonry-column {
    display: grid;
    align-content: start;
    gap: 10px;
    min-width: 0;
  }
  .media-tile {
    position: relative;
    display: block;
    width: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--line) 78%, transparent);
    border-radius: 18px;
    background: var(--surface-raised);
    color: var(--text);
    text-align: left;
    box-shadow: 0 8px 20px color-mix(in srgb, var(--text) 7%, transparent);
    cursor: pointer;
    transition:
      transform 0.2s ease,
      box-shadow 0.2s ease,
      border-color 0.2s ease;
  }
  .media-tile:hover {
    border-color: color-mix(in srgb, var(--focus) 58%, var(--line));
    box-shadow: 0 16px 30px color-mix(in srgb, var(--focus) 15%, transparent);
    transform: translateY(-3px);
  }
  .media-tile:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--focus) 45%, transparent);
    outline-offset: 3px;
  }
  .media-tile.failed {
    border-color: color-mix(in srgb, var(--error) 62%, var(--line));
  }
  .media-tile-visual {
    position: relative;
    display: block;
    overflow: hidden;
    background: linear-gradient(
      135deg,
      color-mix(in srgb, var(--soft) 88%, var(--surface-raised)),
      var(--surface-raised)
    );
  }
  .media-tile-visual::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(180deg, rgba(18, 15, 27, 0.18), transparent 34%, rgba(18, 15, 27, 0.1));
    opacity: 0.66;
    transition: opacity 0.2s ease;
  }
  .media-tile:hover .media-tile-visual::after {
    opacity: 0.4;
  }
  .media-tile img {
    display: block;
    width: 100%;
    height: auto;
    object-fit: contain;
    background: var(--soft);
    transition: transform 0.35s ease;
  }
  .media-tile:hover img {
    transform: scale(1.035);
  }
  .media-placeholder {
    display: grid;
    place-items: center;
    width: 100%;
    aspect-ratio: 4 / 3;
    min-height: 0;
    background: linear-gradient(135deg, color-mix(in srgb, var(--primary) 12%, var(--soft)), var(--soft));
    color: var(--primary);
    font: 600 0.75rem/1 var(--font-mono);
  }
  :global(.media-pagination) {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 26px;
  }
  .action-link {
    display: inline-flex;
    align-items: center;
    padding: 8px 12px;
  }
  .empty-state {
    padding: 36px 0;
    color: var(--muted);
    line-height: 1.8;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  .media-detail-dialog {
    width: min(680px, calc(100% - 28px));
    max-height: min(90dvh, 820px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 18px;
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 24px 80px #17233b2b;
  }
  .media-detail-dialog::backdrop {
    background: #10162680;
    backdrop-filter: blur(4px);
  }
  .media-detail-shell {
    display: grid;
    gap: 18px;
    padding: 22px;
  }
  .media-detail-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line);
  }
  .media-detail-header h2 {
    margin: 6px 0 4px;
    overflow-wrap: anywhere;
    font-size: 1.2rem;
  }
  .media-detail-header p {
    margin: 0;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .dialog-close {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: transparent;
    color: var(--muted);
    font-size: 1.3rem;
  }
  .dialog-close:hover {
    background: var(--soft);
    color: var(--text);
  }
  .media-detail-preview {
    display: block;
    width: 100%;
    max-height: 46dvh;
    object-fit: contain;
    border-radius: 12px;
    background: var(--soft);
  }
  .media-detail-placeholder {
    display: grid;
    place-items: center;
    min-height: 220px;
    border-radius: 12px;
    background: var(--soft);
    color: var(--primary);
    font: 700 1rem/1 var(--font-mono);
  }
  .media-detail-meta {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1px;
    background: var(--line);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .media-detail-meta div {
    display: grid;
    gap: 4px;
    padding: 11px 12px;
    background: var(--surface);
  }
  .media-detail-meta .wide {
    grid-column: 1/-1;
  }
  .media-detail-meta dt {
    color: var(--muted);
    font-size: 0.68rem;
  }
  .media-detail-meta dd {
    margin: 0;
    overflow-wrap: anywhere;
    font-size: 0.78rem;
  }
  .detail-error {
    margin: 0;
    color: var(--error);
    font-size: 0.78rem;
  }
  .media-detail-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    padding-top: 2px;
  }
  .media-detail-actions button {
    min-height: 44px;
  }
  .secondary {
    padding: 8px 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: transparent;
    color: var(--text);
  }
  @media (max-width: 760px) {
    .media-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .media-masonry-column {
      gap: 8px;
    }
    .media-tile {
      border-radius: 14px;
    }
    .library-meta {
      align-items: flex-start;
      flex-direction: column;
      gap: 4px;
    }
    .media-filters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 9px;
    }
    .media-filter-actions {
      grid-column: 1/-1;
    }
    .media-filter-actions button,
    .media-filter-actions a {
      flex: 1;
    }
    .upload-panel form {
      grid-template-columns: 1fr;
    }
    .upload-panel button {
      width: 100%;
    }
    .action-link {
      justify-content: center;
    }
    .media-detail-shell {
      padding: 16px;
    }
    .media-detail-meta {
      grid-template-columns: 1fr;
    }
    .media-detail-meta .wide {
      grid-column: auto;
    }
  }
  @media (max-width: 520px) {
    .upload-panel {
      padding: 18px 0;
    }
    .upload-panel-heading {
      display: grid;
      grid-template-columns: 42px minmax(0, 1fr);
      align-items: start;
    }
    .upload-panel-count {
      grid-column: 2;
      justify-self: start;
      margin: 0;
      padding: 5px 9px;
    }
    .file-dropzone {
      padding-inline: 10px;
    }
    .file-dropzone-action {
      font-size: 0.64rem;
    }
  }
  @media (max-width: 420px) {
    .media-grid {
      grid-template-columns: 1fr;
      gap: 8px;
    }
    .media-masonry-column {
      gap: 8px;
    }
    .media-filters {
      grid-template-columns: 1fr;
    }
    .media-filter-actions {
      grid-column: auto;
    }
    .media-detail-actions {
      flex-direction: column-reverse;
    }
    .media-detail-actions button {
      width: 100%;
    }
  }
  @media (max-width: 600px) {
    .media-page .media-filters > :global(.ui-field) {
      flex: 1 1 100%;
      min-width: 0;
    }
    .media-page .media-filter-actions {
      width: 100%;
      display: flex;
    }
    .media-page .media-filter-actions > * {
      flex: 1;
      text-align: center;
    }
    .media-page .advanced-filters {
      width: 100%;
    }
  }
</style>
