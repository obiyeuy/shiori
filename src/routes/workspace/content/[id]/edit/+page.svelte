<script lang="ts">
  import { publicLabels } from '$lib/content/public';
  import Field from '$lib/components/ui/Field.svelte';
  import { formatDateTime } from '$lib/presentation/format';
  import Select from '$lib/components/ui/Select.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { beforeNavigate, goto, invalidateAll } from '$app/navigation';
  import CodeEditor from '$lib/components/editor/CodeEditor.svelte';
  import Upload from '$lib/components/media/Upload.svelte';
  import { Autosave, type SaveState } from '$lib/editor/autosave';
  import { hasPendingInlineImages } from '$lib/content/upload-markers';
  import type { VersionHistoryPage, VersionDetail } from '$lib/editor/history';
  import type { CoverMedia, CoverMediaPage } from '$lib/editor/media-picker';
  import type { DraftInput } from '$lib/server/content/types';
  import '$lib/components/ui/tokens.css';
  const mediaCategoryOptions = [
    { value: 'cover', label: '封面' },
    { value: 'content', label: '内容' },
    { value: 'uncategorized', label: '未分类' }
  ] as const;
  type MediaCategory = (typeof mediaCategoryOptions)[number]['value'];
  let { data } = $props();
  let draft = $state<DraftInput>(untrack(() => ({ ...data.payload })));
  let status = $state<SaveState>('saved');
  let savedAt = $state<string | null>(untrack(() => data.updatedAt));
  let revision = $state(untrack(() => data.revision));
  let dirty = $state(false);
  let notice = $state('');
  let tagQuery = $state('');
  let tagsOpen = $state(false);
  let mediaQuery = $state('');
  let mediaMimeFilter = $state<'all' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'>('all');
  let mediaAuthFilter = $state<'all' | 'authorized' | 'pending'>('all');
  let mediaSort = $state<'recent' | 'name'>('recent');
  let mediaCategoryFilter = $state<MediaCategory[]>([]);
  let pendingCover = $state('');
  let previewMedia = $state<CoverMedia | null>(null);
  let mediaScrollTop = 0;
  let pageScrollTop = 0;
  let pageScrollLeft = 0;
  let focusMode = $state(false);
  let conflict = $state<{ serverRevision: number; serverDraft: unknown } | null>(null);
  let mediaItems = $state<CoverMedia[]>(untrack(() => data.media));
  let mediaHasMore = $state(untrack(() => data.mediaHasMore));
  let mediaNextOffset = $state(untrack(() => data.mediaNextOffset));
  let mediaLoading = $state(false);
  let mediaError = $state('');
  const mediaCache = new Map<string, CoverMedia>(
    untrack(() => [...data.media, ...(data.currentCover ? [data.currentCover] : [])].map((item) => [item.key, item]))
  );
  let mediaRequest: AbortController | undefined;
  let mediaTimer: ReturnType<typeof setTimeout> | undefined;
  let mediaGeneration = 0;
  let disposed = false;
  let lightbox = $state<HTMLDivElement>();
  let previewReturnFocus: HTMLElement | null = null;
  let historyItems = $state(untrack(() => data.history.items));
  let historyHasMore = $state(untrack(() => data.history.hasMore));
  let historyCursor = $state(untrack(() => data.history.nextCursor));
  let historyLoading = $state(false);
  let historyError = $state('');
  let versionPayloads = $state<Record<string, DraftInput>>({});
  let versionLoading = $state<Record<string, boolean>>({});
  let versionErrors = $state<Record<string, string>>({});
  let historyGeneration = 0;
  let historyContentId = untrack(() => data.id);
  let restoring = $state(false);
  $effect(() => {
    historyItems = data.history.items;
    historyHasMore = data.history.hasMore;
    historyCursor = data.history.nextCursor;
    historyGeneration++;
    historyLoading = false;
    historyError = '';
    if (historyContentId !== data.id) {
      historyContentId = data.id;
      versionPayloads = {};
      versionLoading = {};
      versionErrors = {};
    }
  });
  let coverUploading = $state(false);
  let inlineUploads = $state(0);
  const unresolvedUploads = $derived(coverUploading || inlineUploads > 0 || hasPendingInlineImages(draft.body ?? ''));
  async function uploadCover(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    coverUploading = true;
    mediaError = '';
    try {
      const response = await fetch('/workspace/uploads', {
        method: 'POST',
        headers: { 'x-file-name': encodeURIComponent(file.name), 'content-type': file.type },
        body: file
      });
      const result = await response.json();
      if (!response.ok || result.state !== 'ready') throw new Error(result.error ?? '图片尚未就绪');
      mediaCache.set(result.key, {
        key: result.key,
        name: file.name,
        mime: file.type,
        bytes: file.size,
        public_at: null,
        is_cover: false,
        is_content: false
      });
      draft.cover = result.key;
      pendingCover = result.key;
      changed();
      notice = '封面已上传并选用';
    } catch (error) {
      notice = error instanceof Error ? error.message : '上传失败，请重试';
    } finally {
      coverUploading = false;
    }
  }
  let auto: Autosave;
  let editor: CodeEditor;
  let conflictDialog: HTMLDialogElement;
  let mediaDialog: HTMLDialogElement;
  let tagDialog: HTMLDialogElement;
  let pageOverflow = '';
  const labels: Record<SaveState, string> = {
    saved: '已保存',
    unsaved: '未保存',
    saving: '保存中',
    offline: '离线',
    failed: '保存失败',
    expired: '会话过期',
    conflict: '冲突'
  };
  onMount(() => {
    let announcedConflict: Autosave['conflict'] = null;
    auto = new Autosave(
      data.revision,
      async (text, rev) => {
        const response = await fetch(`./edit/api`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'save', patch: JSON.parse(text), revision: rev })
        });
        if (response.status === 401) throw new Error('401');
        const result = await response.json();
        if (!response.ok && response.status !== 409) throw new Error(result.error);
        return result;
      },
      () => {
        status = auto.state;
        savedAt = auto.savedAt ?? savedAt;
        revision = auto.revision;
        dirty = auto.dirty;
        if (auto.conflict) {
          conflict = auto.conflict;
          if (auto.conflict !== announcedConflict) {
            announcedConflict = auto.conflict;
            if (!conflictDialog.open) conflictDialog.showModal();
          }
        } else announcedConflict = null;
      }
    );
    const unload = (event: BeforeUnloadEvent) => {
      if (auto.dirty || unresolvedUploads) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    return () => {
      disposed = true;
      cancelMediaRequest();
      auto.dispose();
      window.removeEventListener('beforeunload', unload);
      document.documentElement.style.overflow = pageOverflow;
    };
  });
  beforeNavigate(({ cancel }) => {
    if (
      (dirty || unresolvedUploads) &&
      !confirm(
        unresolvedUploads
          ? '图片尚未上传完成或需要重试，离开后需重新插入。仍要离开吗？'
          : '当前稿尚未保存。离开前可导出本地稿，仍要离开吗？'
      )
    )
      cancel();
  });
  function changed() {
    auto?.change(JSON.stringify(draft));
  }
  function exportLocal() {
    const a = document.createElement('a');
    const url = URL.createObjectURL(new Blob([draft.body ?? ''], { type: 'text/markdown;charset=utf-8' }));
    a.href = url;
    a.download = 'local-draft.md';
    a.click();
    URL.revokeObjectURL(url);
  }
  function toggleTag(id: string, checked: boolean) {
    draft.tags = checked ? [...(draft.tags ?? []), id] : (draft.tags ?? []).filter((tag) => tag !== id);
    changed();
  }
  function removeTag(id: string) {
    toggleTag(id, false);
  }
  function openTagDialog() {
    tagQuery = '';
    tagsOpen = true;
    tagDialog.showModal();
  }
  function closeTagDialog() {
    tagsOpen = false;
    if (tagDialog.open) tagDialog.close();
  }
  function restorePageScroll() {
    requestAnimationFrame(() => window.scrollTo(pageScrollLeft, pageScrollTop));
  }
  function cancelMediaRequest() {
    mediaGeneration++;
    clearTimeout(mediaTimer);
    mediaRequest?.abort();
    mediaRequest = undefined;
    mediaLoading = false;
  }
  function mediaInfo(key: string) {
    return mediaItems.find((item) => item.key === key) ?? mediaCache.get(key);
  }
  async function fetchMedia(append = false, generation = ++mediaGeneration) {
    if (disposed) return;
    mediaRequest?.abort();
    const request = new AbortController();
    mediaRequest = request;
    mediaLoading = true;
    mediaError = '';
    const params = new URLSearchParams({
      q: mediaQuery,
      mime: mediaMimeFilter,
      authorization: mediaAuthFilter,
      sort: mediaSort,
      offset: String(append ? mediaNextOffset : 0)
    });
    for (const category of mediaCategoryFilter) params.append('category', category);
    try {
      const response = await fetch(`./edit/media?${params}`, { signal: request.signal });
      if (!response.ok) throw new Error('图片列表加载失败，请重试');
      const result: CoverMediaPage = await response.json();
      if (disposed || generation !== mediaGeneration) return;
      for (const item of [...result.items, ...(result.currentCover ? [result.currentCover] : [])])
        mediaCache.set(item.key, item);
      mediaItems = append
        ? [...mediaItems, ...result.items.filter((item) => !mediaItems.some((existing) => existing.key === item.key))]
        : result.items;
      mediaHasMore = result.hasMore;
      mediaNextOffset = result.nextOffset;
    } catch (error) {
      if (!disposed && generation === mediaGeneration)
        mediaError = error instanceof Error ? error.message : '图片列表加载失败，请重试';
    } finally {
      if (generation === mediaGeneration) {
        mediaLoading = false;
        mediaRequest = undefined;
      }
    }
  }
  function reloadMedia() {
    cancelMediaRequest();
    mediaLoading = true;
    const generation = mediaGeneration;
    mediaTimer = setTimeout(() => void fetchMedia(false, generation), 180);
  }
  function openMediaDialog() {
    pageScrollTop = window.scrollY;
    pageScrollLeft = window.scrollX;
    pageOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    mediaQuery = '';
    mediaMimeFilter = 'all';
    mediaAuthFilter = 'all';
    mediaCategoryFilter = [];
    mediaSort = 'recent';
    pendingCover = draft.cover ?? '';
    previewMedia = null;
    mediaDialog.showModal();
    restorePageScroll();
    void fetchMedia();
  }
  function handleMediaDialogClose() {
    previewMedia = null;
    cancelMediaRequest();
    document.documentElement.style.overflow = pageOverflow;
    restorePageScroll();
  }
  function closeMediaDialog() {
    if (mediaDialog.open) mediaDialog.close();
    else handleMediaDialogClose();
  }
  async function openMediaPreview(key: string, trigger: HTMLElement) {
    mediaScrollTop = mediaDialog.scrollTop;
    previewReturnFocus = trigger;
    previewMedia = mediaInfo(key) ?? null;
    await tick();
    if (previewMedia && mediaDialog.open) {
      mediaDialog.scrollTop = 0;
      lightbox?.querySelector<HTMLButtonElement>('button')?.focus();
    }
  }
  async function closeMediaPreview() {
    previewMedia = null;
    await tick();
    if (mediaDialog.open) {
      mediaDialog.scrollTop = mediaScrollTop;
      if (previewReturnFocus?.isConnected) previewReturnFocus.focus({ preventScroll: true });
    }
  }
  function previewKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      void closeMediaPreview();
      return;
    }
    if (event.key !== 'Tab' || !lightbox) return;
    const controls = Array.from(lightbox.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  function usePreviewAsCover() {
    if (!previewMedia) return;
    pendingCover = previewMedia.key;
    void closeMediaPreview();
  }
  function confirmCover() {
    if (!pendingCover) return;
    draft.cover = pendingCover;
    mediaQuery = '';
    closeMediaDialog();
    changed();
  }
  function clearCover() {
    draft.cover = '';
    pendingCover = '';
    changed();
  }
  function toggleMediaCategory(category: MediaCategory) {
    mediaCategoryFilter = mediaCategoryFilter.includes(category)
      ? mediaCategoryFilter.filter((item) => item !== category)
      : [...mediaCategoryFilter, category];
    reloadMedia();
  }
  function mediaColumns() {
    const columns = [[], [], [], []] as CoverMedia[][];
    mediaItems.forEach((item, index) => columns[index % columns.length].push(item));
    return columns;
  }
  async function loadHistory() {
    if (historyLoading || !historyHasMore || !historyCursor) return;
    const generation = historyGeneration;
    historyLoading = true;
    historyError = '';
    try {
      const response = await fetch(`./edit/api?cursor=${encodeURIComponent(historyCursor)}`);
      if (!response.ok) throw new Error('历史版本加载失败，请重试');
      const page: VersionHistoryPage = await response.json();
      if (disposed || generation !== historyGeneration) return;
      const known = new Set(historyItems.map((item) => item.id));
      historyItems = [...historyItems, ...page.items.filter((item) => !known.has(item.id))];
      historyHasMore = page.hasMore;
      historyCursor = page.nextCursor;
    } catch (error) {
      if (!disposed && generation === historyGeneration)
        historyError = error instanceof Error ? error.message : '历史版本加载失败，请重试';
    } finally {
      if (!disposed && generation === historyGeneration) historyLoading = false;
    }
  }
  async function loadVersion(id: string) {
    if (versionPayloads[id] || versionLoading[id]) return;
    const contentId = data.id;
    versionLoading[id] = true;
    versionErrors[id] = '';
    // Immutable snapshots remain valid when the same content's history summaries refresh.
    try {
      const response = await fetch(`./edit/api?version=${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error('快照加载失败，请重试');
      const version: VersionDetail = await response.json();
      if (!disposed && contentId === data.id) versionPayloads[id] = version.payload;
    } catch (error) {
      if (!disposed && contentId === data.id)
        versionErrors[id] = error instanceof Error ? error.message : '快照加载失败，请重试';
    } finally {
      if (!disposed && contentId === data.id) versionLoading[id] = false;
    }
  }
  async function snapshot() {
    notice = '';
    if (unresolvedUploads) {
      notice = '请先完成或移除图片上传';
      return;
    }
    await auto.flush();
    if (auto.state !== 'saved') {
      notice = '请先处理保存状态';
      return;
    }
    const r = await fetch('./edit/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'snapshot', revision: auto.revision })
    });
    const result = await r.json();
    notice = r.ok ? '已保存不可变版本' : result.error;
    await invalidateAll();
  }
  async function restore(id: string) {
    if (restoring || !confirm('恢复将替换当前编辑稿，公开版和排期保持不变。请先导出需要保留的本地稿。继续？')) return;
    restoring = true;
    notice = '';
    try {
      await auto.flush();
      if (auto.state !== 'saved') {
        notice = '请先处理保存状态，再恢复版本';
        return;
      }
      const response = await fetch('./edit/api', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'restore', revision: auto.revision, versionId: id })
      });
      if (!response.ok) {
        notice = '修订已变化，请重新核对；本地稿仍保留';
        return;
      }
      await invalidateAll();
      draft = { ...data.payload };
      auto.rebase(data.revision);
      auto.change(JSON.stringify(draft));
      await auto.flush();
      notice = '已恢复为新稿';
    } catch {
      notice = '恢复结果尚未确认，请刷新核对；本地稿仍保留';
    } finally {
      restoring = false;
    }
  }
</script>

<svelte:head><title>编辑内容 · 工作台</title><meta name="robots" content="noindex" /></svelte:head>
<main class="page editor-page" inert={restoring} aria-busy={restoring}>
  <div class="editor-canvas">
    <header class="editor-header">
      <div class="editor-heading">
        <div class="editor-kicker">
          <a href="/workspace">工作台</a><span aria-hidden="true">/</span><span>内容编辑</span>
        </div>
        <div class="editor-title-row">
          <h1>编辑{publicLabels[draft.type]}</h1>
          <span
            class="save-status"
            class:error={['failed', 'expired', 'conflict'].includes(status)}
            class:busy={status === 'saving'}
            role="status"
            aria-live="polite"
            >{labels[status]}{status === 'saved' && savedAt
              ? ` · ${new Date(savedAt).toLocaleTimeString('zh-CN')}`
              : ''} · 修订 {revision}</span
          >
        </div>
        <p class="editor-subtitle">直接写作，即时排版；修改会自动保存。</p>
      </div>
      <div class="actions editor-actions">
        {#if !['saved', 'saving', 'conflict'].includes(status)}<button onclick={() => auto.retry()}>重试保存</button
          >{/if}<button onclick={snapshot} disabled={status === 'saving' || unresolvedUploads}>保存版本</button><button
          onclick={exportLocal}>导出</button
        ><button
          class="primary"
          disabled={status !== 'saved' || unresolvedUploads}
          onclick={() => goto(`/workspace/content/${data.id}/publish`)}>发布 / 排期</button
        >
      </div>
    </header>
    {#if status === 'expired'}<p class="error notice">
        请在新标签页<a href="/login" target="_blank" rel="noreferrer">重新登录</a>后重试；当前稿仍在内存中。
      </p>{/if}
    {#if notice}<p role="status" class="notice">{notice}</p>{/if}
    {#if data.importWarnings.length}<aside class="notice import-notice" role="status" aria-label="导入复核提示">
        <strong>导入后请复核</strong>
        <ul>
          {#each data.importWarnings as warning}<li>{warning}</li>{/each}
        </ul>
      </aside>{/if}
    <section class="title-section" aria-labelledby="title-label">
      <label
        ><span id="title-label" class="editor-section-label">页面标题</span><input
          class="title-input"
          value={draft.title ?? ''}
          placeholder="输入标题…"
          oninput={(e) => {
            draft.title = e.currentTarget.value;
            changed();
          }}
          maxlength="240"
        /></label
      >
    </section>
    <div class="layout" class:focus-mode={focusMode}>
      <div class="editor-grid">
        <div class="editor-view-controls">
          <div class="live-editor-label">
            <span class="editor-section-label">即时渲染编辑</span><span class="muted">输入即排版</span>
          </div>
          <button class="focus-trigger" aria-pressed={focusMode} onclick={() => (focusMode = !focusMode)}
            >{focusMode ? '退出专注' : '专注编辑'}</button
          >
        </div>
        <div class="toolbar-shell">
          <span class="editor-section-label">插入</span>
          <div class="actions toolbar">
            <button onclick={() => editor.insert('**粗体**')}>粗体</button><button
              onclick={() => editor.insert('\n## 标题\n')}>标题</button
            ><button onclick={() => editor.insert('\n| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |\n')}>表格</button
            ><button onclick={() => editor.insert('\n```\n代码\n```\n')}>代码</button>
          </div>
        </div>
        <section id="body-editor" class="source-card" aria-label="即时渲染 Markdown 编辑">
          <div class="section-heading">
            <span class="editor-section-label">Markdown 正文</span><span class="muted"
              >自动保存 · {new TextEncoder().encode(draft.body ?? '').length} 字节</span
            >
          </div>
          <CodeEditor
            bind:this={editor}
            value={draft.body ?? ''}
            onchange={(text) => {
              draft.body = text;
              changed();
            }}
            onuploadchange={(count) => (inlineUploads = count)}
          />
          <p class="muted source-note">直接输入 Markdown，标题、表格和代码会在原位排版。</p>
        </section>
      </div>
      <aside class="settings panel" aria-label="内容设置">
        <div class="section-heading">
          <span class="editor-section-label">内容设置</span><span class="muted">发布信息</span>
        </div>
        <p class="settings-intro">发布前在这里整理公开信息；修改会自动保存到当前草稿。</p>
        <div class="settings-body">{@render fields()}</div>
      </aside>
    </div>
    <section class="panel history">
      <div class="section-heading">
        <span class="editor-section-label">历史版本</span><span class="muted">可恢复为新稿</span>
      </div>
      <p class="muted">恢复只生成新稿。比较包含正文及发布字段；系列归属独立保存。</p>
      {#each historyItems as version (version.id)}<details
          ontoggle={(event) => {
            if (event.currentTarget.open) void loadVersion(version.id);
          }}
        >
          <summary
            >{version.source} · 修订 {version.revision} · {formatDateTime(version.created_at, { second: '2-digit' })} · {version.title}</summary
          >
          {#if versionPayloads[version.id]}<div class="compare">
              <div>
                <h3>当前稿</h3>
                <pre>{JSON.stringify(draft, null, 2)}</pre>
              </div>
              <div>
                <h3>历史快照</h3>
                <pre>{JSON.stringify(versionPayloads[version.id], null, 2)}</pre>
              </div>
            </div>
          {:else if versionErrors[version.id]}<p role="alert">{versionErrors[version.id]}</p>
            <button onclick={() => void loadVersion(version.id)}>重试加载快照</button>
          {:else}<p role="status">正在加载快照…</p>{/if}
          <div class="actions">
            <button onclick={() => restore(version.id)} disabled={restoring}>恢复为新稿</button><a
              href={`/workspace/import-export/download?id=${data.id}&version=${version.id}`}>导出此版本</a
            >
          </div>
        </details>{/each}
      {#if !historyItems.length}<p class="muted">还没有历史版本。</p>{/if}
      {#if historyError}<p role="alert">{historyError}</p>{/if}
      {#if historyHasMore}<button disabled={historyLoading} onclick={() => void loadHistory()}
          >{historyLoading ? '正在加载历史版本…' : historyError ? '重试加载历史版本' : '加载更早版本'}</button
        >{/if}
    </section>
  </div>
</main>
{#snippet fields()}
  <h2>内容设置</h2>
  <div class="settings-grid core-fields">
    <label class="slug-field"
      ><span class="field-label">公开地址 <small class="field-hint">slug</small></span><input
        value={draft.slug ?? ''}
        oninput={(e) => {
          draft.slug = e.currentTarget.value;
          changed();
        }}
      /></label
    >
    <label class="summary-field"
      ><span class="field-label">摘要</span><textarea
        rows="3"
        value={draft.summary ?? ''}
        oninput={(e) => {
          draft.summary = e.currentTarget.value;
          changed();
        }}></textarea></label
    >
    <div class="cover-field media-field">
      <span class="field-label">发布封面 <small class="field-hint">公开页顶部展示图</small></span>
      <div class="media-selection-shell">
        <label
          >上传封面<input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={coverUploading}
            onchange={uploadCover}
          /></label
        >{#if coverUploading}<span role="status">封面上传中…</span>{/if}
        {#if draft.cover}<button
            type="button"
            class="selected-media media-selection-trigger"
            aria-label="更换发布封面"
            onclick={openMediaDialog}
            ><img
              class="selected-media-thumb"
              src={`/media/private/${draft.cover}?variant=display`}
              alt="当前封面预览"
              loading="lazy"
            /><span class="selected-media-copy"
              ><strong>{mediaInfo(draft.cover)?.name ?? '已选图片'}</strong><small>点击预览或更换</small></span
            ></button
          ><button type="button" class="clear-media" aria-label="移除发布封面" onclick={clearCover}>×</button
          >{:else}<button
            type="button"
            class="media-empty media-selection-trigger"
            aria-label="选择发布封面"
            onclick={openMediaDialog}
            ><span class="media-empty-icon" aria-hidden="true">＋</span><span class="selected-media-copy"
              ><strong>选择发布封面</strong><small>从图片库选择</small></span
            ></button
          >{/if}
      </div>
    </div>
  </div>
  <fieldset class="tag-summary">
    <legend>标签</legend>
    <div class="tag-summary-row">
      <div class="tag-summary-copy">
        <span class="muted">{draft.tags?.length ?? 0} 个已选</span>{#if draft.tags?.length}<div class="selected-tags">
            {#each data.tags.filter((tag) => draft.tags?.includes(tag.id)) as tag}<button
                type="button"
                class="tag-chip"
                onclick={() => removeTag(tag.id)}
                aria-label={`移除标签 ${tag.name}`}>{tag.name}<span aria-hidden="true">×</span></button
              >{/each}
          </div>{:else}<span class="tag-empty">尚未选择标签</span>{/if}
      </div>
      <button type="button" class="tag-picker-toggle" aria-expanded={tagsOpen} onclick={openTagDialog}>管理标签</button>
    </div>
  </fieldset>
  <dialog
    class="picker-dialog media-dialog"
    bind:this={mediaDialog}
    aria-labelledby="media-dialog-title"
    onclose={handleMediaDialogClose}
    oncancel={(event) => {
      if (previewMedia) {
        event.preventDefault();
        void closeMediaPreview();
      }
    }}
  >
    <div inert={!!previewMedia}>
      <div class="picker-dialog-header">
        <div>
          <span class="editor-section-label">MEDIA LIBRARY</span>
          <h2 id="media-dialog-title">选择封面图片</h2>
          <p>选中的图片会用于发布页封面，原图仍受保护。</p>
        </div>
        <button type="button" class="dialog-close" aria-label="关闭媒体选择器" onclick={closeMediaDialog}>×</button>
      </div>
      <div class="media-dialog-layout">
        <aside class="media-dialog-preview">
          <span class="picker-label">当前选择</span>{#if pendingCover}<img
              src={`/media/private/${pendingCover}?variant=display`}
              alt="待使用的封面预览"
            /><strong>{mediaInfo(pendingCover)?.name ?? '已选图片'}</strong><small>发布页封面预览</small>{:else}<div
              class="preview-placeholder"
            >
              <span aria-hidden="true">▧</span><span>尚未选择图片</span>
            </div>{/if}
        </aside>
        <section class="media-dialog-browser" aria-label="媒体库列表">
          <label class="media-search"
            ><span class="picker-label">搜索媒体</span><input
              value={mediaQuery}
              oninput={(event) => {
                mediaQuery = event.currentTarget.value;
                reloadMedia();
              }}
              placeholder="按文件名或媒体键搜索"
            /></label
          >
          <div class="media-filters">
            <label
              ><span class="picker-label">格式</span><Select
                value={mediaMimeFilter}
                onchange={(event) => {
                  mediaMimeFilter = event.currentTarget.value as typeof mediaMimeFilter;
                  reloadMedia();
                }}
                ><option value="all">全部格式</option><option value="image/jpeg">JPEG</option><option value="image/png"
                  >PNG</option
                ><option value="image/webp">WebP</option><option value="image/gif">GIF</option></Select
              ></label
            ><label
              ><span class="picker-label">授权</span><Select
                value={mediaAuthFilter}
                onchange={(event) => {
                  mediaAuthFilter = event.currentTarget.value as typeof mediaAuthFilter;
                  reloadMedia();
                }}
                ><option value="all">全部状态</option><option value="authorized">已授权</option><option value="pending"
                  >待授权</option
                ></Select
              ></label
            ><label
              ><span class="picker-label">排序</span><Select
                value={mediaSort}
                onchange={(event) => {
                  mediaSort = event.currentTarget.value as typeof mediaSort;
                  reloadMedia();
                }}><option value="recent">最近添加</option><option value="name">文件名</option></Select
              ></label
            >
          </div>
          <div class="media-category-filter" aria-label="媒体用途">
            <div class="media-category-heading">
              <span class="picker-label">当前内容用途</span><small>可多选</small>
            </div>
            <div class="media-category-chips">
              <button
                type="button"
                class:active={!mediaCategoryFilter.length}
                aria-pressed={!mediaCategoryFilter.length}
                onclick={() => {
                  mediaCategoryFilter = [];
                  reloadMedia();
                }}>全部</button
              >{#each mediaCategoryOptions as option}<button
                  type="button"
                  class:active={mediaCategoryFilter.includes(option.value)}
                  aria-pressed={mediaCategoryFilter.includes(option.value)}
                  onclick={() => toggleMediaCategory(option.value)}>{option.label}</button
                >{/each}
            </div>
          </div>
          <div class="media-results-meta">已显示 {mediaItems.length} 张图片{mediaHasMore ? ' · 还有更多' : ''}</div>
          <div class="media-grid">
            {#each mediaColumns() as column}<div class="media-masonry-column">
                {#each column as item}<button
                    type="button"
                    class:active={pendingCover === item.key}
                    class="media-card"
                    aria-label={`预览并选择封面 ${item.name}`}
                    onclick={(event) => void openMediaPreview(item.key, event.currentTarget)}
                    ><span class="media-card-image"
                      ><img src={`/media/private/${item.key}?variant=display`} alt="" loading="lazy" /></span
                    ></button
                  >{/each}
              </div>{/each}{#if !mediaItems.length && !mediaLoading && !mediaError}<p class="muted media-empty-state">
                没有匹配的图片媒体。可调整筛选条件或先去媒体库上传。
              </p>{/if}
          </div>
          {#if mediaLoading}<p class="muted" role="status">正在加载图片…</p>{/if}{#if mediaError}<p role="alert">
              {mediaError}
            </p>
            <button type="button" onclick={() => void fetchMedia()}>重试加载图片</button>{/if}{#if mediaHasMore}<button
              type="button"
              disabled={mediaLoading}
              onclick={() => void fetchMedia(true)}>加载更多图片</button
            >{/if}
        </section>
      </div>
      <div class="picker-dialog-actions">
        <button type="button" onclick={closeMediaDialog}>取消</button><button
          type="button"
          class="primary"
          disabled={!pendingCover}
          onclick={confirmCover}>使用此封面</button
        >
      </div>
    </div>
    {#if previewMedia}<div
        bind:this={lightbox}
        tabindex="-1"
        onkeydown={previewKeydown}
        class="media-lightbox"
        role="dialog"
        aria-modal="true"
        aria-label="预览封面图片"
      >
        <button type="button" class="lightbox-close" aria-label="关闭图片预览" onclick={closeMediaPreview}>×</button
        ><img src={`/media/private/${previewMedia.key}?variant=display`} alt="封面图片预览" />
        <div class="lightbox-actions">
          <button type="button" onclick={closeMediaPreview}>返回媒体库</button><button
            type="button"
            class="primary"
            onclick={usePreviewAsCover}>使用此封面</button
          >
        </div>
      </div>{/if}
  </dialog>
  <dialog
    class="picker-dialog tag-dialog"
    bind:this={tagDialog}
    aria-labelledby="tag-dialog-title"
    onclose={() => (tagsOpen = false)}
  >
    <div class="picker-dialog-header">
      <div>
        <span class="editor-section-label">CONTENT TAXONOMY</span>
        <h2 id="tag-dialog-title">管理标签</h2>
        <p>用标签搜索和筛选内容，选择会自动保存到当前草稿。</p>
      </div>
      <button type="button" class="dialog-close" aria-label="关闭标签管理" onclick={closeTagDialog}>×</button>
    </div>
    <div class="tag-dialog-selected">
      <span class="picker-label">已选标签 · {draft.tags?.length ?? 0}</span>{#if draft.tags?.length}<div
          class="selected-tags"
        >
          {#each data.tags.filter((tag) => draft.tags?.includes(tag.id)) as tag}<button
              type="button"
              class="tag-chip"
              onclick={() => removeTag(tag.id)}
              aria-label={`移除标签 ${tag.name}`}>{tag.name}<span aria-hidden="true">×</span></button
            >{/each}
        </div>{:else}<span class="tag-empty">尚未选择标签</span>{/if}
    </div>
    <label class="tag-search"
      ><span class="picker-label">搜索标签</span><input
        value={tagQuery}
        oninput={(event) => (tagQuery = event.currentTarget.value)}
        placeholder="输入名称筛选"
      /></label
    >
    <div class="tag-options">
      {#each data.tags.filter((tag) => !tagQuery.trim() || tag.name
            .toLowerCase()
            .includes(tagQuery.trim().toLowerCase())) as tag}<label class="tag-option"
          ><input
            type="checkbox"
            checked={draft.tags?.includes(tag.id)}
            onchange={(event) => toggleTag(tag.id, event.currentTarget.checked)}
          /><span>{tag.name}</span></label
        >{/each}{#if !data.tags.length}<p class="muted">尚无标签</p>{/if}
    </div>
    <div class="picker-dialog-actions">
      <button type="button" class="primary" onclick={closeTagDialog}>完成</button>
    </div>
  </dialog>
  <div class="settings-meta-row">
    <label class="check"
      ><input
        type="checkbox"
        checked={draft.commentsEnabled ?? ['article', 'note', 'project'].includes(draft.type)}
        onchange={(e) => {
          draft.commentsEnabled = e.currentTarget.checked;
          changed();
        }}
      />开放评论</label
    >
    <p class="series-note">系列：{data.series ?? '未加入'}<span>独立管理</span></p>
  </div>
  {#if ['project', 'tool', 'resource'].includes(draft.type)}<div class="settings-grid type-fields">
      <label class="field-wide"
        >一句话说明 / 用途<input
          value={draft.description ?? ''}
          oninput={(e) => {
            draft.description = e.currentTarget.value;
            changed();
          }}
        /></label
      >
      {#if draft.type === 'project'}<Field label="作品状态"
          >{#snippet children(control)}<Select
              {...control}
              value={draft.projectStatus ?? ''}
              onchange={(e) => {
                draft.projectStatus = e.currentTarget.value as DraftInput['projectStatus'];
                changed();
              }}
              ><option value="">请选择</option><option value="in-progress">进行中</option><option value="completed"
                >已完成</option
              ><option value="paused">暂停</option><option value="stopped">已停止</option></Select
            >{/snippet}</Field
        ><label
          >演示 URL<input
            value={draft.demoUrl ?? ''}
            oninput={(e) => {
              draft.demoUrl = e.currentTarget.value;
              changed();
            }}
          /></label
        ><label
          >源码 URL<input
            value={draft.codeUrl ?? ''}
            oninput={(e) => {
              draft.codeUrl = e.currentTarget.value;
              changed();
            }}
          /></label
        >{/if}
      {#if draft.type === 'tool'}<Field label="工具状态"
          >{#snippet children(control)}<Select
              {...control}
              value={draft.toolStatus ?? 'unavailable'}
              onchange={(e) => {
                draft.toolStatus = e.currentTarget.value as DraftInput['toolStatus'];
                changed();
              }}
              ><option value="available">可用</option><option value="maintenance">维护中</option><option
                value="unavailable">暂不可用</option
              ><option value="retired">已停用</option></Select
            >{/snippet}</Field
        ><label
          >工具入口<input
            value={draft.toolUrl ?? ''}
            oninput={(e) => {
              draft.toolUrl = e.currentTarget.value;
              changed();
            }}
          /></label
        ><label class="field-wide"
          >不可用原因<input
            value={draft.unavailableReason ?? ''}
            oninput={(e) => {
              draft.unavailableReason = e.currentTarget.value;
              changed();
            }}
          /></label
        >{/if}
      {#if draft.type === 'resource'}<label
          >来源名称<input
            value={draft.sourceName ?? ''}
            oninput={(e) => {
              draft.sourceName = e.currentTarget.value;
              changed();
            }}
          /></label
        ><label
          >来源 URL<input
            value={draft.sourceUrl ?? ''}
            oninput={(e) => {
              draft.sourceUrl = e.currentTarget.value;
              changed();
            }}
          /></label
        >{/if}
    </div>{/if}
  <details>
    <summary>从文件插入图片或附件</summary><Upload
      oninsert={(text) => {
        editor.insert(text);
      }}
    />
  </details>
{/snippet}
<dialog bind:this={conflictDialog}>
  <h2>两份稿件发生冲突</h2>
  <p>本地稿已保留。先导出，再比较字段并决定如何合入；不会自动覆盖。</p>
  <div class="compare">
    <div>
      <h3>本地 · 修订 {revision}</h3>
      <pre>{JSON.stringify(draft, null, 2)}</pre>
    </div>
    <div>
      <h3>服务器 · 修订 {conflict?.serverRevision}</h3>
      <pre>{JSON.stringify(conflict?.serverDraft, null, 2)}</pre>
    </div>
  </div>
  <div class="actions">
    <button onclick={exportLocal}>导出本地稿</button><button onclick={() => conflictDialog.close()}
      >继续比较与编辑</button
    ><button
      onclick={() => {
        if (conflict) {
          auto.rebase(conflict.serverRevision);
          auto.change(JSON.stringify(draft));
          conflictDialog.close();
        }
      }}>以服务器修订为基线保存当前稿</button
    ><button
      onclick={() => {
        if (conflict && confirm('确认放弃本地修改，改用服务器稿？')) {
          draft = { ...(conflict.serverDraft as DraftInput) };
          auto.rebase(conflict.serverRevision);
          auto.change(JSON.stringify(draft));
          conflictDialog.close();
        }
      }}>明确放弃本地修改</button
    >
  </div>
</dialog>

<style>
  .editor-page {
    max-width: 1440px !important;
    padding: 0 0 64px;
    min-width: 0;
  }
  .editor-canvas {
    max-width: 1420px;
    margin: 0 auto;
    padding: 0;
    background: transparent;
  }
  .editor-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 24px;
    padding: 22px 26px;
    border: 1px solid var(--glass-border);
    border-radius: 22px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  .editor-heading {
    min-width: 0;
  }
  .editor-kicker {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--muted);
    font: 600 0.72rem/1.3 var(--font-mono);
    letter-spacing: 0.08em;
  }
  .editor-kicker a {
    color: var(--focus);
    text-decoration: none;
  }
  .editor-kicker a:hover {
    text-decoration: underline;
  }
  .editor-title-row {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    margin-top: 8px;
  }
  .editor-title-row h1 {
    margin: 0;
    font-size: clamp(1.55rem, 2.5vw, 2.05rem);
    line-height: 1.24;
  }
  .editor-subtitle {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 0.86rem;
  }
  .editor-actions {
    justify-content: flex-end;
    flex: 0 0 auto;
  }
  .editor-actions button {
    min-height: 38px;
    padding: 7px 14px;
    font-size: 0.84rem;
  }
  .save-status {
    display: inline-flex;
    align-items: center;
    min-height: 30px;
    padding: 4px 11px;
    border: 1px solid color-mix(in srgb, var(--primary) 24%, transparent);
    border-radius: 999px;
    background: var(--primary-soft);
    color: var(--focus);
    font-size: 0.76rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .save-status::before {
    content: '';
    width: 6px;
    height: 6px;
    margin-right: 7px;
    border-radius: 50%;
    background: var(--success);
  }
  .save-status.error {
    border-color: color-mix(in srgb, var(--error) 32%, transparent);
    background: var(--error-soft);
    color: var(--error);
  }
  .save-status.error::before {
    background: var(--error);
  }
  .save-status.busy {
    color: var(--muted);
  }
  .notice {
    margin: 14px 0 0;
    padding: 12px 16px;
    border: 1px solid var(--glass-border);
    border-radius: 14px;
    background: var(--glass-bg);
    font-size: 0.86rem;
    backdrop-filter: blur(12px);
  }
  .title-section {
    margin: 18px 0;
    padding: 20px 24px;
    border: 1px solid var(--glass-border);
    border-radius: 20px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  .title-section label {
    display: grid;
    gap: 8px;
    margin: 0;
  }
  .editor-section-label {
    color: var(--primary);
    font: 700 0.68rem/1.2 var(--font-mono);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .title-input {
    min-height: 50px;
    padding: 10px 14px;
    border: 1px solid var(--glass-line);
    border-radius: 13px;
    background: var(--surface-raised);
    font-size: 1.15rem !important;
    font-weight: 600;
  }
  .title-input:focus {
    border-color: var(--primary);
  }
  .editor-view-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 0 2px 12px;
    border-bottom: 1px solid var(--glass-line);
  }
  .live-editor-label {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .live-editor-label .muted {
    font-size: 0.78rem;
  }
  .focus-trigger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 6px 12px;
    border: 1px solid var(--glass-line);
    border-radius: 10px;
    background: var(--glass-bg-subtle);
    color: var(--muted);
    font-size: 0.8rem;
    white-space: nowrap;
  }
  .focus-trigger:hover,
  .focus-trigger[aria-pressed='true'] {
    background: var(--primary-soft);
    border-color: color-mix(in srgb, var(--primary) 30%, transparent);
    color: var(--focus);
  }
  .toolbar-shell {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 10px;
    border-radius: 12px;
    background: var(--glass-bg-subtle);
    border: 1px solid var(--glass-line);
  }
  .toolbar-shell > .editor-section-label {
    flex-shrink: 0;
    white-space: nowrap;
  }
  .toolbar {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
  }
  .toolbar button {
    min-height: 34px !important;
    padding: 5px 10px;
    border-color: transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 0.8rem !important;
  }
  .toolbar button:hover {
    border-color: var(--glass-line);
    background: var(--surface-raised);
    color: var(--text);
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }
  .editor-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    min-width: 0;
  }
  .source-card {
    min-width: 0;
    display: grid;
    gap: 14px;
    padding: 22px 24px;
    border: 1px solid var(--glass-border);
    border-radius: 22px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  .section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 28px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--glass-line);
  }
  .section-heading .muted {
    font-size: 0.78rem;
  }
  .source-note {
    margin: 0;
    padding: 0 3px;
    font-size: 0.78rem;
  }

  .settings {
    position: static;
    max-height: none;
    overflow: visible;
    padding: 24px 26px;
    border: 1px solid var(--glass-border);
    border-radius: 22px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  .settings > .section-heading {
    margin-bottom: 0;
  }
  .settings-intro {
    margin: 12px 0 18px;
    color: var(--muted);
    font-size: 0.75rem;
    line-height: 1.65;
  }
  .settings-body {
    min-width: 0;
  }
  .settings-body > h2 {
    display: none;
  }
  .settings-body label {
    display: grid;
    gap: 6px;
    margin: 0;
    color: var(--text);
    font: 600 0.8rem/1.4 var(--font-display);
  }
  .settings-body .field-label {
    display: flex;
    align-items: baseline;
    gap: 7px;
  }
  .settings-body .field-hint {
    color: var(--muted);
    font: 500 0.66rem/1.4 var(--font-mono);
    letter-spacing: 0.04em;
  }
  .settings-body input,
  .settings-body textarea {
    width: 100%;
    min-height: 44px;
    margin: 0;
    padding: 10px 11px;
    border: 1px solid color-mix(in srgb, var(--line) 86%, var(--primary));
    border-radius: 11px;
    background: color-mix(in srgb, var(--surface) 82%, transparent);
    font: 400 0.82rem/1.45 var(--font-body);
    transition:
      border-color 0.18s ease,
      box-shadow 0.18s ease,
      background 0.18s ease;
  }
  .settings-body textarea {
    min-height: 96px;
    resize: vertical;
  }
  .settings-body input:focus,
  .settings-body textarea:focus {
    border-color: var(--focus);
    background: var(--surface-raised);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 16%, transparent);
    outline: none;
  }
  .settings-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px 12px;
  }
  .core-fields {
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 14px 16px;
    align-items: start;
    grid-auto-rows: max-content;
  }
  .core-fields > label,
  .core-fields > .media-field {
    align-self: start;
  }
  .core-fields .slug-field {
    grid-column: 1 / span 6;
    grid-row: 1;
  }
  .core-fields .cover-field {
    grid-column: 7 / span 6;
    grid-row: 1;
  }
  .core-fields .summary-field {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .media-field {
    display: grid;
    gap: 8px;
  }
  .media-empty {
    margin: 0;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 11px;
    border: 1px dashed var(--line);
    border-radius: 11px;
    color: var(--muted);
    font-size: 0.78rem;
  }
  .selected-media {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    min-height: 52px;
    padding: 8px 10px;
    border: 1px solid color-mix(in srgb, var(--primary) 38%, var(--line));
    border-radius: 11px;
    background: color-mix(in srgb, var(--primary) 7%, var(--surface));
  }
  .selected-media-copy {
    display: grid;
    min-width: 0;
    gap: 2px;
    flex: 1;
  }
  .selected-media-copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.76rem;
  }
  .selected-media-copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font: 500 0.62rem/1.4 var(--font-mono);
  }
  .clear-media {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    min-width: 32px;
    height: 32px;
    min-height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--muted);
    font-size: 1.1rem;
  }
  .clear-media:hover {
    background: var(--soft);
    color: var(--error);
  }
  .media-search input {
    min-height: 40px;
  }
  .settings-grid .field-wide {
    grid-column: 1/-1;
  }
  .type-fields {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }
  .settings-body fieldset {
    margin: 20px 0 0;
    padding: 16px;
    border: 1px solid color-mix(in srgb, var(--line) 84%, var(--primary));
    border-radius: 14px;
    background: color-mix(in srgb, var(--soft) 26%, transparent);
  }
  .settings-body legend {
    padding: 0 8px;
    color: var(--text);
    font: 700 0.78rem/1.4 var(--font-display);
  }
  .settings-meta-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-top: 14px;
  }
  .settings-meta-row > .check,
  .settings-meta-row > .series-note {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 52px;
    margin: 0;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--line) 82%, var(--primary));
    border-radius: 12px;
    background: color-mix(in srgb, var(--surface) 62%, transparent);
    color: var(--text);
    font-size: 0.8rem;
  }
  .settings-meta-row > .check input {
    width: 20px;
    min-width: 20px;
    height: 20px;
    min-height: 20px;
    margin: 0;
    accent-color: var(--primary);
  }
  .settings-meta-row > .series-note {
    gap: 8px;
    color: var(--muted);
    font-size: 0.74rem;
    line-height: 1.6;
  }
  .settings-meta-row .series-note span {
    padding: 3px 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--muted);
    font: 500 0.64rem/1.3 var(--font-mono);
  }
  .settings-body :global(.media-insert) {
    margin-top: 20px;
    padding: 16px;
    border: 1px solid color-mix(in srgb, var(--line) 84%, var(--primary));
    border-radius: 14px;
    background: color-mix(in srgb, var(--soft) 18%, transparent);
  }
  .settings-body :global(.media-insert h3) {
    margin: 0 0 8px;
    font-size: 0.95rem;
  }
  .settings-body :global(.media-insert > p) {
    margin: 0 0 12px;
    font-size: 0.74rem;
    line-height: 1.65;
  }
  .settings-body :global(.media-insert > label) {
    margin-top: 12px;
  }
  .tag-picker-toggle {
    min-height: 40px;
    padding: 7px 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: color-mix(in srgb, var(--soft) 58%, transparent);
    color: var(--focus);
    font-size: 0.72rem;
  }
  .tag-picker-toggle:hover {
    border-color: var(--focus);
    background: var(--soft);
  }
  .selected-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tag-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 34px;
    padding: 5px 9px;
    border: 1px solid var(--soft-strong);
    border-radius: 999px;
    background: var(--soft);
    color: var(--text);
    font-size: 0.72rem;
  }
  .tag-chip span {
    font-size: 1rem;
    line-height: 1;
    color: var(--muted);
  }
  .tag-search {
    display: grid;
    gap: 4px;
  }
  .tag-search input {
    min-height: 40px;
    font-size: 0.76rem;
  }
  .tag-options {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 2px 6px;
    max-height: 180px;
    overflow: auto;
    padding-top: 4px;
  }
  .tag-option {
    display: flex !important;
    align-items: center;
    gap: 7px;
    min-height: 40px;
    margin: 0;
    color: var(--text);
    font-size: 0.72rem !important;
  }
  .tag-option input {
    width: 18px !important;
    min-width: 18px !important;
    min-height: 18px !important;
    margin: 0;
  }
  .history {
    margin-top: 32px;
    padding-top: 18px;
    border-top: 1px solid var(--line);
    background: transparent;
  }
  .history .section-heading {
    margin-bottom: 9px;
  }
  .history > p {
    margin: 0 0 10px;
    font-size: 0.74rem;
  }
  .history details {
    border-top: 1px solid var(--line);
  }
  .history summary {
    min-height: 44px;
    cursor: pointer;
  }
  .history .compare {
    margin: 10px 0;
  }
  .compare {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px;
  }
  .compare pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  dialog {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 12px;
    max-width: 760px;
    width: calc(100% - 32px);
    max-height: 90dvh;
    padding: 24px;
    box-shadow: var(--shadow-md);
  }
  dialog::backdrop {
    background: rgba(20, 15, 30, 0.52);
    backdrop-filter: blur(3px);
  }
  dialog .actions {
    justify-content: space-between;
    margin-bottom: 16px;
  }
  dialog h2 {
    margin: 0;
    font-size: 1.15rem;
  }
  .focus-mode {
    grid-template-columns: 1fr;
  }
  .focus-mode .editor-grid {
    grid-template-columns: 1fr;
  }
  .focus-mode .settings {
    display: none;
  }
  @media (max-width: 767px) {
    .editor-page {
      padding: 18px 10px 44px;
    }
    .editor-header {
      flex-direction: column;
      align-items: flex-start;
      gap: 18px;
      padding-bottom: 18px;
    }
    .editor-title-row {
      align-items: flex-start;
      flex-direction: column;
      gap: 10px;
    }
    .editor-title-row h1 {
      font-size: 1.8rem;
    }
    .editor-actions {
      width: 100%;
    }
    .editor-actions button {
      flex: 1 1 auto;
    }
    .toolbar-shell {
      gap: 8px;
    }
    .toolbar {
      width: 100%;
      overflow-x: auto;
      flex-wrap: nowrap;
      padding-bottom: 2px;
    }
    .toolbar button {
      flex: 0 0 auto;
    }
    .editor-view-controls {
      gap: 8px;
      padding-bottom: 8px;
    }
    .live-editor-label {
      gap: 7px;
      flex-wrap: wrap;
    }
    .focus-trigger {
      min-height: 44px;
      padding: 6px 4px;
      font-size: 0.7rem;
    }
    .title-input {
      font-size: 1rem;
    }
    .settings {
      padding: 16px;
      border-radius: 16px;
    }
    .settings-grid,
    .core-fields {
      grid-template-columns: 1fr;
    }
    .core-fields .slug-field,
    .core-fields .cover-field,
    .core-fields .summary-field {
      grid-column: auto;
      grid-row: auto;
    }
    .settings-grid .field-wide {
      grid-column: auto;
    }
    .settings-meta-row {
      grid-template-columns: 1fr;
    }
    .tag-options {
      grid-template-columns: 1fr;
    }
    dialog {
      width: 100%;
      max-width: 100%;
      max-height: 100dvh;
      border-radius: 0;
      padding: 16px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .editor-canvas {
      backdrop-filter: none;
    }
  }

  .selected-media-thumb {
    flex: none;
    width: 68px;
    height: 52px;
    object-fit: cover;
    border-radius: 8px;
    background: var(--soft);
  }
  .media-empty-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    background: var(--soft);
    color: var(--primary);
    font-size: 1.1rem;
  }
  .tag-summary {
    display: grid;
    gap: 10px;
  }
  .tag-summary-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .tag-summary-copy {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    min-width: 0;
  }
  .tag-summary-copy > .muted {
    white-space: nowrap;
  }
  .tag-empty {
    color: var(--muted);
    font-size: 0.74rem;
  }
  .picker-dialog {
    width: min(980px, calc(100% - 32px));
    max-width: 980px;
    padding: 22px;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 18px;
    box-shadow: var(--shadow-md);
  }
  .picker-dialog::backdrop {
    background: rgba(20, 15, 30, 0.58);
    backdrop-filter: blur(5px);
  }
  .picker-dialog-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 18px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--line);
  }
  .picker-dialog-header h2 {
    margin: 7px 0 5px;
    font-size: 1.35rem;
    letter-spacing: -0.03em;
  }
  .picker-dialog-header p {
    margin: 0;
    color: var(--muted);
    font-size: 0.76rem;
    line-height: 1.6;
  }
  .dialog-close {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    min-width: 40px;
    height: 40px;
    min-height: 40px;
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
  .media-dialog-layout {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    gap: 18px;
    margin-top: 18px;
  }
  .media-dialog-preview {
    display: grid;
    align-content: start;
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: color-mix(in srgb, var(--soft) 34%, transparent);
  }
  .media-dialog-preview img {
    display: block;
    width: 100%;
    aspect-ratio: 4/3;
    object-fit: cover;
    border-radius: 10px;
    background: var(--soft);
  }
  .media-dialog-preview strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.78rem;
  }
  .media-dialog-preview small {
    overflow-wrap: anywhere;
    color: var(--muted);
    font: 500 0.62rem/1.4 var(--font-mono);
  }
  .preview-placeholder {
    display: grid;
    place-items: center;
    gap: 5px;
    aspect-ratio: 4/3;
    border: 1px dashed var(--line);
    border-radius: 10px;
    color: var(--muted);
    font-size: 0.72rem;
  }
  .preview-placeholder span:first-child {
    font-size: 1.5rem;
    color: var(--primary);
  }
  .media-dialog-browser {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .picker-label {
    color: var(--muted);
    font: 700 0.66rem/1.3 var(--font-mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .media-search {
    display: grid;
    gap: 6px;
  }
  .media-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    grid-auto-rows: minmax(150px, auto);
    gap: 10px;
    max-height: 52vh;
    overflow: auto;
    padding: 2px;
  }
  .media-card {
    display: grid;
    grid-template-rows: 110px auto auto auto;
    gap: 5px;
    min-width: 0;
    min-height: 0 !important;
    height: auto !important;
    overflow: hidden;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: color-mix(in srgb, var(--soft) 20%, transparent);
    color: var(--text);
    text-align: left;
  }
  .media-card:hover,
  .media-card.active {
    border-color: var(--focus);
    background: color-mix(in srgb, var(--focus) 8%, var(--surface));
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--focus) 14%, transparent);
  }
  .media-card-image {
    display: block;
    height: 110px;
    overflow: hidden;
    border-radius: 8px;
    background: var(--soft);
  }
  .media-card-image img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .media-empty-state {
    grid-column: 1/-1;
    padding: 20px 8px;
  }
  .picker-dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  .tag-dialog {
    max-width: 680px;
  }
  .tag-dialog-selected {
    display: grid;
    gap: 8px;
    margin-top: 18px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: color-mix(in srgb, var(--soft) 26%, transparent);
  }
  .tag-dialog .tag-search {
    margin-top: 14px;
  }
  .tag-dialog .tag-options {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    max-height: 280px;
  }
  .tag-dialog .tag-option {
    min-height: 44px;
    padding: 4px 6px;
    border-radius: 8px;
  }
  .tag-dialog .tag-option:hover {
    background: var(--soft);
  }
  @media (max-width: 767px) {
    .picker-dialog {
      width: calc(100% - 20px);
      max-width: none;
      max-height: calc(100dvh - 20px);
      padding: 16px;
    }
    .media-dialog-layout {
      grid-template-columns: 1fr;
    }
    .media-dialog-preview {
      grid-template-columns: 92px minmax(0, 1fr);
      align-items: center;
    }
    .media-dialog-preview > .picker-label {
      grid-column: 1/-1;
    }
    .media-dialog-preview img,
    .media-dialog-preview .preview-placeholder {
      grid-row: 2 / span 2;
      width: 92px;
    }
    .media-dialog-preview strong,
    .media-dialog-preview small {
      grid-column: 2;
    }
    .media-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: minmax(136px, auto);
      max-height: 42dvh;
    }
    .media-card {
      grid-template-rows: 96px auto auto auto;
    }
    .media-card-image {
      height: 96px;
    }
    .tag-dialog .tag-options {
      grid-template-columns: 1fr;
      max-height: 42dvh;
    }
    .picker-dialog-actions {
      position: sticky;
      bottom: 0;
      margin-inline: -16px;
      margin-bottom: -16px;
      padding: 12px 16px;
      background: var(--surface);
    }
    .tag-summary-row {
      align-items: flex-start;
    }
  }

  .media-dialog-preview img {
    height: auto;
    aspect-ratio: auto;
    object-fit: contain;
    max-height: 280px;
  }
  .media-dialog-preview small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .media-filters {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .media-filters label {
    display: grid;
    gap: 5px;
    margin: 0;
  }
  .media-results-meta {
    color: var(--muted);
    font-size: 0.68rem;
  }
  .media-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    height: min(40vh, 360px);
    max-height: none;
    overflow-y: auto;
    overflow-x: hidden;
    gap: 10px;
    align-items: start;
    padding: 2px;
  }
  .media-masonry-column {
    display: grid;
    align-content: start;
    gap: 10px;
    min-width: 0;
  }
  .media-card {
    display: grid;
    grid-template-rows: auto;
    width: 100%;
    min-height: 0 !important;
    height: auto !important;
    overflow: hidden;
  }
  .media-card-image {
    height: auto;
    aspect-ratio: auto;
  }
  .media-card-image img {
    height: auto;
    aspect-ratio: auto;
    object-fit: contain;
  }
  .media-empty-state {
    grid-column: 1/-1;
    display: block;
  }
  @media (max-width: 767px) {
    .media-filters {
      grid-template-columns: 1fr;
    }
    .media-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      height: 34dvh;
      max-height: none;
      overflow-y: auto;
      overflow-x: hidden;
      gap: 8px;
    }
    .media-masonry-column {
      gap: 8px;
    }
    .media-card {
      grid-template-rows: auto;
      margin: 0;
    }
    .media-card-image {
      height: auto;
    }
    .media-card-image img {
      height: auto;
    }
  }
  .media-dialog {
    position: fixed;
    inset: 0;
    margin: auto;
  }
  .media-grid {
    gap: 6px;
  }
  .media-masonry-column {
    gap: 6px;
  }
  .media-card {
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    box-shadow: none;
  }
  .media-card:hover {
    border: 0;
    background: transparent;
    box-shadow: none;
  }
  .media-card.active {
    border: 0;
    background: transparent;
    box-shadow: 0 0 0 2px var(--focus);
    outline: 1px solid color-mix(in srgb, var(--focus) 30%, transparent);
    outline-offset: 1px;
  }
  .media-card-image {
    border-radius: 8px;
    background: transparent;
  }
  .media-category-filter {
    display: grid;
    gap: 6px;
    padding-top: 2px;
  }
  .media-category-heading {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .media-category-heading small {
    color: var(--muted);
    font-size: 0.66rem;
  }
  .media-category-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .media-category-chips button {
    min-height: 32px;
    padding: 5px 10px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: transparent;
    color: var(--muted);
    font-size: 0.7rem;
  }
  .media-category-chips button:hover {
    border-color: var(--focus);
    color: var(--focus);
  }
  .media-category-chips button.active {
    border-color: var(--focus);
    background: color-mix(in srgb, var(--focus) 12%, transparent);
    color: var(--focus);
  }
  .media-lightbox {
    position: absolute;
    inset: 0;
    z-index: 4;
    display: grid;
    place-items: center;
    gap: 14px;
    padding: 28px;
    background: var(--surface);
    border-radius: inherit;
  }
  .media-lightbox img {
    display: block;
    max-width: 100%;
    max-height: calc(100% - 74px);
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 12px;
    background: var(--soft);
  }
  .lightbox-close {
    position: absolute;
    top: 18px;
    right: 18px;
    display: grid;
    place-items: center;
    width: 40px;
    min-width: 40px;
    height: 40px;
    min-height: 40px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--surface);
    color: var(--muted);
    font-size: 1.3rem;
  }
  .lightbox-close:hover {
    background: var(--soft);
    color: var(--text);
  }
  .lightbox-actions {
    display: flex;
    justify-content: center;
    gap: 8px;
  }
  .lightbox-actions button {
    min-height: 40px;
  }
  @media (max-width: 767px) {
    .media-grid {
      gap: 4px;
    }
    .media-masonry-column {
      gap: 4px;
    }
    .media-lightbox {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100dvh;
      padding: 20px 14px;
      border-radius: 0;
    }
    .media-lightbox img {
      max-height: calc(100% - 70px);
    }
    .lightbox-actions {
      width: 100%;
    }
    .lightbox-actions button {
      flex: 1;
    }
  }

  .media-selection-shell {
    position: relative;
    min-width: 0;
  }
  .media-selection-trigger {
    width: 100%;
    cursor: pointer;
    text-align: left;
    appearance: none;
    font: inherit;
  }
  .media-selection-trigger:hover {
    border-color: var(--focus);
    background: color-mix(in srgb, var(--primary) 11%, var(--surface));
  }
  .media-selection-trigger:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--focus) 34%, transparent);
    outline-offset: 2px;
  }
  .selected-media.media-selection-trigger {
    padding-right: 52px;
  }
  .media-selection-trigger .selected-media-copy small {
    color: var(--muted);
    font-size: 0.66rem;
  }
  .media-selection-shell > .clear-media {
    position: absolute;
    top: 50%;
    right: 10px;
    transform: translateY(-50%);
    z-index: 1;
  }
  .media-empty.media-selection-trigger {
    justify-content: flex-start;
    padding: 10px 11px;
    border-style: dashed;
    background: transparent;
  }
  .media-empty.media-selection-trigger .selected-media-copy {
    gap: 3px;
  }
  .media-empty.media-selection-trigger .selected-media-copy strong {
    font-size: 0.78rem;
  }
  .media-empty.media-selection-trigger .selected-media-copy small {
    font-size: 0.66rem;
  }
  .media-dialog {
    max-height: min(88dvh, 860px);
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
    touch-action: pan-y;
    scrollbar-gutter: stable;
  }
  .media-grid {
    height: auto;
    max-height: none;
    overflow: visible;
  }
  .media-dialog .media-grid {
    padding-bottom: 2px;
  }
  .picker-dialog-actions {
    position: sticky;
    bottom: -1px;
    z-index: 2;
    background: var(--surface);
  }
  @media (max-width: 767px) {
    .media-dialog {
      width: calc(100% - 20px);
      max-width: none;
      max-height: calc(100dvh - 20px);
      padding: 16px;
    }
    .media-grid {
      height: auto;
      max-height: none;
      overflow: visible;
    }
    .picker-dialog-actions {
      margin-inline: -16px;
      margin-bottom: -16px;
      padding: 12px 16px;
    }
  }
</style>
