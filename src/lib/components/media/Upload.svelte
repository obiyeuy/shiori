<script lang="ts">
  import { onDestroy } from 'svelte';
  let { oninsert }: { oninsert: (text: string) => void } = $props();
  let uploadStatus = $state('尚未选择文件');
  let progress = $state(0);
  let description = $state('');
  let original = $state(false);
  let selectedName = $state('');
  let dragging = $state(false);
  let item = $state<{ key: string; mime: string; animated: boolean; state: string; error: string | null } | null>(null);
  let xhr: XMLHttpRequest | undefined;
  let generation = 0;
  let disposed = false;
  let retryRequest: AbortController | undefined;
  function invalidateRequests() {
    generation++;
    const previous = xhr;
    xhr = undefined;
    retryRequest?.abort();
    retryRequest = undefined;
    previous?.abort();
    return generation;
  }
  onDestroy(() => {
    disposed = true;
    invalidateRequests();
  });
  function upload(file: File) {
    const attempt = invalidateRequests();
    const request = new XMLHttpRequest();
    xhr = request;
    const current = () => !disposed && attempt === generation;
    item = null;
    selectedName = file.name;
    uploadStatus = '上传中';
    progress = 0;
    request.open('POST', '/workspace/uploads');
    request.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    request.upload.onprogress = (e) => {
      if (current() && e.lengthComputable) progress = Math.round((e.loaded / e.total) * 100);
    };
    request.upload.onload = () => {
      if (current()) uploadStatus = '处理中';
    };
    request.onload = () => {
      if (!current()) return;
      xhr = undefined;
      try {
        const data = JSON.parse(request.responseText);
        if (request.status >= 400) {
          uploadStatus = data.error ?? '上传失败';
          return;
        }
        item = data;
        uploadStatus = data.state === 'ready' ? '就绪' : '失败';
      } catch {
        uploadStatus = '响应无法确认，请核对媒体记录，文件未自动删除';
      }
    };
    request.onerror = () => {
      if (current()) {
        xhr = undefined;
        uploadStatus = '上传结果待确认，文件可能已接收；请核对媒体记录';
      }
    };
    request.onabort = () => {
      if (current()) {
        xhr = undefined;
        uploadStatus = '传输已取消，已接收文件不会删除';
      }
    };
    request.send(file);
  }
  function cancelUpload() {
    invalidateRequests();
    uploadStatus = '传输已取消，已接收文件不会删除';
  }
  function handleDrop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) upload(file);
  }
  async function retry() {
    if (!item) return;
    const key = item.key;
    const attempt = invalidateRequests();
    const request = new AbortController();
    retryRequest = request;
    uploadStatus = '处理中';
    try {
      const response = await fetch(`/workspace/uploads?retry=${encodeURIComponent(key)}`, {
        method: 'POST',
        signal: request.signal
      });
      const data = await response.json();
      if (disposed || attempt !== generation) return;
      if (!response.ok) throw new Error(data.error);
      item = data;
      uploadStatus = data.state === 'ready' ? '就绪' : '失败';
    } catch (error) {
      if (!disposed && attempt === generation) uploadStatus = error instanceof Error ? error.message : '重试失败';
    } finally {
      if (attempt === generation) retryRequest = undefined;
    }
  }
  function insert() {
    if (!item) return;
    const download = !item.mime.startsWith('image/') || item.animated || original;
    oninsert(
      `${download ? '' : '!'}[${description.replace(/[[\]\\]/g, '') || '附件'}](media:${item.key}${download ? '/original' : ''})`
    );
  }
</script>

<section class="media-insert" aria-label="正文媒体">
  <div class="media-insert-header">
    <div>
      <span class="media-insert-kicker">BODY MEDIA</span>
      <h3>正文媒体</h3>
      <p class="muted">上传后会生成可插入 Markdown 的引用，不会自动出现在正文；发布封面请在上方单独选择。</p>
    </div>
    <span class="media-insert-badge">正文引用</span>
  </div>
  <label
    class:dragging
    class="upload-dropzone"
    ondragover={(event) => {
      event.preventDefault();
      dragging = true;
    }}
    ondragleave={() => (dragging = false)}
    ondrop={handleDrop}
  >
    <input
      class="upload-input"
      type="file"
      accept="image/jpeg,image/png,image/webp,image/gif,image/avif,application/pdf,video/mp4,video/webm"
      onchange={(e) => {
        const f = e.currentTarget.files?.[0];
        if (f) upload(f);
      }}
    />
    <span class="upload-drop-icon" aria-hidden="true">＋</span><span class="upload-drop-copy"
      ><strong>{selectedName || '选择或拖入文件'}</strong><small>图片、PDF、视频 · 单次上传一个文件</small></span
    ><span class="upload-drop-action">浏览文件</span>
  </label>
  <div class="upload-status" class:error={['失败', '上传失败'].includes(uploadStatus)} role="status" aria-live="polite">
    <span class="upload-status-dot" aria-hidden="true"></span><span
      >{uploadStatus}{uploadStatus === '上传中' ? ` · ${progress}%` : ''}</span
    >{#if uploadStatus === '上传中'}<button type="button" class="upload-status-action" onclick={cancelUpload}
        >取消</button
      >{/if}{#if item?.state === 'failed'}<button type="button" class="upload-status-action" onclick={retry}
        >重试</button
      >{/if}
  </div>
  {#if uploadStatus === '上传中'}<div class="upload-progress" aria-hidden="true">
      <span style={`width:${progress}%`}></span>
    </div>{/if}
  {#if item}<div class="uploaded-media">
      <div class="uploaded-media-preview">
        {#if item.mime.startsWith('image/') && item.state === 'ready'}<img
            src={`/media/private/${item.key}?variant=display`}
            alt="已上传图片预览"
          />{:else}<span aria-hidden="true">▧</span>{/if}
      </div>
      <div class="uploaded-media-copy">
        <strong>{selectedName || '已接收文件'}</strong><small
          >{item.mime}{item.animated ? ' · 动画' : ''} · {item.state === 'ready' ? '可插入正文' : '等待处理'}</small
        >
      </div>
    </div>
    {#if item.error}<p class="upload-error">{item.error}</p>{/if}
    <div class="upload-options">
      <label>图片描述 / 附件说明<input bind:value={description} placeholder="例如：ComfyUI 工作流示意图" /></label
      ><label class="check"
        ><input type="checkbox" bind:checked={original} />确认发布时公开原文件 <small>附件或动画必须开启</small></label
      >
    </div>
    <button
      type="button"
      class="upload-insert"
      disabled={item.state !== 'ready' ||
        !description.trim() ||
        ((!item.mime.startsWith('image/') || item.animated) && !original)}
      onclick={insert}>插入到正文</button
    >{/if}
</section>

<style>
  .media-insert {
    display: grid;
    gap: 14px;
  }
  .media-insert-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 18px;
  }
  .media-insert-kicker {
    display: block;
    margin-bottom: 5px;
    color: var(--muted);
    font: 700 0.62rem/1.2 var(--font-mono);
    letter-spacing: 0.12em;
  }
  .media-insert h3 {
    margin: 0 0 6px;
  }
  .media-insert-header p {
    max-width: 760px;
    margin: 0;
    font-size: 0.74rem;
    line-height: 1.65;
  }
  .media-insert-badge {
    flex: none;
    padding: 5px 9px;
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--muted);
    font: 600 0.62rem/1.2 var(--font-mono);
  }
  .upload-dropzone {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 74px;
    margin: 0;
    padding: 13px 14px;
    border: 1px dashed color-mix(in srgb, var(--primary) 48%, var(--line));
    border-radius: 13px;
    background: color-mix(in srgb, var(--soft) 30%, transparent);
    cursor: pointer;
    transition:
      border-color 0.18s ease,
      background 0.18s ease,
      transform 0.18s ease;
  }
  .upload-dropzone:hover,
  .upload-dropzone.dragging {
    border-color: var(--focus);
    background: color-mix(in srgb, var(--focus) 8%, var(--surface));
    transform: translateY(-1px);
  }
  .upload-input {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .upload-input:focus-visible + .upload-drop-icon {
    outline: 3px solid color-mix(in srgb, var(--focus) 32%, transparent);
    outline-offset: 3px;
  }
  .upload-drop-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: var(--soft);
    color: var(--primary);
    font-size: 1.35rem;
  }
  .upload-drop-copy {
    display: grid;
    min-width: 0;
    gap: 3px;
    flex: 1;
  }
  .upload-drop-copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.78rem;
  }
  .upload-drop-copy small {
    color: var(--muted);
    font-size: 0.66rem;
  }
  .upload-drop-action {
    flex: none;
    color: var(--focus);
    font-size: 0.72rem;
    font-weight: 700;
  }
  .upload-status {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 22px;
    color: var(--muted);
    font-size: 0.7rem;
  }
  .upload-status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--primary);
  }
  .upload-status.error {
    color: var(--error);
  }
  .upload-status.error .upload-status-dot {
    background: var(--error);
  }
  .upload-status-action {
    min-height: 26px;
    margin-left: auto;
    padding: 3px 8px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: transparent;
    color: var(--focus);
    font-size: 0.66rem;
  }
  .upload-status-action:hover {
    border-color: var(--focus);
    background: var(--soft);
  }
  .upload-progress {
    height: 4px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--soft);
  }
  .upload-progress span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--primary);
    transition: width 0.18s ease;
  }
  .uploaded-media {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 9px 10px;
    border: 1px solid var(--line);
    border-radius: 11px;
    background: color-mix(in srgb, var(--soft) 20%, transparent);
  }
  .uploaded-media-preview {
    display: grid;
    place-items: center;
    flex: none;
    width: 58px;
    height: 46px;
    overflow: hidden;
    border-radius: 8px;
    background: var(--soft);
    color: var(--primary);
    font-size: 1.2rem;
  }
  .uploaded-media-preview img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .uploaded-media-copy {
    display: grid;
    min-width: 0;
    gap: 3px;
  }
  .uploaded-media-copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.76rem;
  }
  .uploaded-media-copy small {
    color: var(--muted);
    font-size: 0.64rem;
  }
  .upload-error {
    margin: 0;
    color: var(--error);
    font-size: 0.7rem;
  }
  .upload-options {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(230px, 0.7fr);
    gap: 12px;
  }
  .upload-options label {
    display: grid;
    gap: 6px;
    margin: 0;
  }
  .upload-options .check {
    display: flex;
    align-items: center;
    align-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: color-mix(in srgb, var(--soft) 20%, transparent);
    font-size: 0.72rem;
  }
  .upload-options .check input {
    width: 18px;
    min-width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--primary);
  }
  .upload-options .check small {
    color: var(--muted);
    font-size: 0.62rem;
  }
  .upload-insert {
    justify-self: end;
    min-height: 40px;
    padding: 8px 13px;
    border: 1px solid var(--primary);
    border-radius: 9px;
    background: var(--primary);
    color: var(--surface);
    font-size: 0.72rem;
    font-weight: 700;
  }
  .upload-insert:disabled {
    opacity: 0.46;
    cursor: not-allowed;
  }
  .upload-insert:not(:disabled):hover {
    background: var(--focus);
  }
  @media (max-width: 767px) {
    .media-insert-header {
      display: grid;
      gap: 10px;
    }
    .media-insert-badge {
      justify-self: start;
    }
    .upload-dropzone {
      align-items: flex-start;
      flex-wrap: wrap;
    }
    .upload-drop-copy strong {
      white-space: normal;
      line-height: 1.4;
    }
    .upload-drop-copy small {
      line-height: 1.4;
    }
    .upload-drop-action {
      margin-left: 48px;
    }
    .upload-options {
      grid-template-columns: 1fr;
    }
    .upload-insert {
      justify-self: stretch;
    }
  }
</style>
