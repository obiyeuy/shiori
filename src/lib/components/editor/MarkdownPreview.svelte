<script lang="ts">
  import { tick } from 'svelte';
  import { trapFocus } from '$lib/actions/trap-focus';
  import 'katex/dist/katex.min.css';
  import './markdown-content.css';
  let { html }: { html: string } = $props();
  let host: HTMLDivElement;
  let dialog: HTMLDialogElement;
  let imageOpener: HTMLButtonElement | null = null;
  let sequence = 0;
  type LightboxImage = { src: string; alt: string; width: number; height: number };
  let gallery = $state<LightboxImage[]>([]);
  let activeIndex = $state(-1);
  const activeImage = $derived(activeIndex >= 0 ? (gallery[activeIndex] ?? null) : null);

  async function openLightbox(target: HTMLImageElement) {
    if (!host || !dialog) return;
    const imgs = Array.from(host.querySelectorAll<HTMLImageElement>('img')).filter((img) => {
      if (img.closest('a[href]')) return false;
      const src = img.currentSrc || img.getAttribute('src') || '';
      return Boolean(src);
    });
    const idx = imgs.indexOf(target);
    if (idx < 0) return;
    gallery = imgs.map((img) => ({
      src: img.currentSrc || img.getAttribute('src') || '',
      alt: (img.getAttribute('alt') || '').trim(),
      width: img.naturalWidth || Number(img.getAttribute('width')) || 0,
      height: img.naturalHeight || Number(img.getAttribute('height')) || 0
    }));
    activeIndex = idx;
    imageOpener = target.closest('button');
    await tick();
    if (!dialog.open) dialog.showModal();
  }

  function closeLightbox() {
    activeIndex = -1;
    if (dialog?.open) dialog.close();
  }

  function stepLightbox(delta: number) {
    if (gallery.length <= 1 || activeIndex < 0) return;
    activeIndex = (activeIndex + delta + gallery.length) % gallery.length;
  }

  function handleContentClick(event: MouseEvent) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const image =
      target instanceof HTMLImageElement ? target : target.closest('.image-preview-trigger')?.querySelector('img');
    if (!image || image.closest('a[href]')) return;
    void openLightbox(image);
  }

  function lightboxTrigger(node: HTMLElement) {
    node.addEventListener('click', handleContentClick);
    return {
      destroy() {
        node.removeEventListener('click', handleContentClick);
      }
    };
  }

  function handleDialogKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepLightbox(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepLightbox(1);
    }
  }
  $effect(() => {
    void html;
    activeIndex = -1;
    gallery = [];
    imageOpener = null;
    if (dialog?.open) dialog.close();
    const current = ++sequence;
    queueMicrotask(() => void enhance(current));
  });
  async function enhance(current: number) {
    if (current !== sequence || !host) return;
    for (const image of host.querySelectorAll<HTMLImageElement>('img')) {
      if (image.closest('a[href], button')) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'image-preview-trigger';
      button.setAttribute('aria-label', `放大图片：${image.alt.trim() || '正文图片'}`);
      button.setAttribute('aria-haspopup', 'dialog');
      image.before(button);
      button.append(image);
    }
    for (const pre of host.querySelectorAll<HTMLPreElement>('pre')) {
      if (pre.closest('.mermaid-block,.code-block')) continue;
      const block = document.createElement('div');
      block.className = 'code-block';
      const toolbar = document.createElement('div');
      toolbar.className = 'code-toolbar';
      const label = document.createElement('span');
      label.className = 'code-label';
      label.textContent = 'CODE';
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'code-copy';
      copy.title = '复制代码';
      copy.setAttribute('aria-label', '复制代码');
      const icons = {
        copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
        done: '<path d="m5 12 4 4L19 6"/>',
        error: '<path d="m6 6 12 12M18 6 6 18"/>'
      };
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('fill', 'none');
      icon.setAttribute('stroke', 'currentColor');
      icon.setAttribute('stroke-width', '1.7');
      icon.setAttribute('stroke-linecap', 'round');
      icon.setAttribute('stroke-linejoin', 'round');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = icons.copy;
      copy.append(icon);
      const copyLabel = document.createElement('span');
      copyLabel.textContent = '复制';
      copy.append(copyLabel);
      const status = document.createElement('span');
      status.className = 'code-copy-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      let resetTimer: number | undefined;
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(pre.querySelector('code')?.textContent ?? pre.textContent ?? '');
          icon.innerHTML = icons.done;
          copy.dataset.state = 'done';
          copy.title = '已复制';
          copy.setAttribute('aria-label', '代码已复制');
          copyLabel.textContent = '已复制';
          status.textContent = '代码已复制';
        } catch {
          icon.innerHTML = icons.error;
          copy.dataset.state = 'error';
          copy.title = '复制失败，请选择代码复制';
          copy.setAttribute('aria-label', copy.title);
          copyLabel.textContent = '重试';
          status.textContent = copy.title;
        }
        window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          if (copy.isConnected) {
            icon.innerHTML = icons.copy;
            delete copy.dataset.state;
            copy.title = '复制代码';
            copy.setAttribute('aria-label', '复制代码');
            copyLabel.textContent = '复制';
            status.textContent = '';
          }
        }, 2000);
      };
      toolbar.append(label, copy, status);
      pre.before(block);
      block.append(toolbar, pre);
    }
    const blocks = host.querySelectorAll<HTMLElement>('.mermaid-block');
    if (!blocks.length) return;
    // Both are only needed when the document actually contains diagrams.
    const [{ default: mermaid }, { default: DOMPurify }] = await Promise.all([import('mermaid'), import('dompurify')]);
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      fontFamily: '"LXGW WenKai", serif',
      htmlLabels: false,
      maxTextSize: 16_384,
      maxEdges: 500,
      suppressErrorRendering: true,
      flowchart: { htmlLabels: false }
    });
    for (const block of blocks) {
      if (current !== sequence || !block.isConnected) return;
      const source = block.querySelector('code')?.textContent ?? '';
      try {
        if (/%%\{|^---/m.test(source)) throw new Error('不接受图表配置覆盖');
        const result = await mermaid.render(`diagram-${crypto.randomUUID()}`, source);
        if (current !== sequence || !block.isConnected) return;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = DOMPurify.sanitize(result.svg, {
          USE_PROFILES: { svg: true, svgFilters: true },
          FORBID_TAGS: ['foreignObject', 'script', 'a']
        });
        block.prepend(wrapper);
        const caption = block.querySelector('figcaption');
        if (caption) caption.textContent = '图表（下方可查看源码）';
      } catch {
        if (current === sequence && block.isConnected) {
          const caption = block.querySelector('figcaption');
          if (caption) caption.textContent = '图表无法渲染，源码已保留';
        }
      }
    }
  }
</script>

<div class="markdown markdown-content" bind:this={host} use:lightboxTrigger>{@html html}</div>

<dialog
  class="image-lightbox"
  use:trapFocus
  bind:this={dialog}
  aria-label="图片放大预览"
  onclose={() => {
    activeIndex = -1;
    if (imageOpener?.isConnected) imageOpener.focus();
  }}
  onkeydown={handleDialogKeydown}
  onclick={(event) => {
    if (event.target === dialog) closeLightbox();
  }}
>
  {#if activeImage}
    <div class="lightbox-frame">
      <div class="lightbox-bar">
        <span class="lightbox-meta">
          {#if gallery.length > 1}<span>{activeIndex + 1} / {gallery.length}</span>{/if}
          {#if activeImage.width && activeImage.height}<span>{activeImage.width} × {activeImage.height}</span>{/if}
        </span>
        <div class="lightbox-actions">
          <a class="lightbox-btn" href={activeImage.src} target="_blank" rel="noopener noreferrer">原图 ↗</a>
          <button class="lightbox-btn" type="button" onclick={closeLightbox} aria-label="关闭预览">关闭</button>
        </div>
      </div>
      <div class="lightbox-stage">
        {#if gallery.length > 1}
          <button class="lightbox-nav prev" type="button" onclick={() => stepLightbox(-1)} aria-label="上一张图片"
            >‹</button
          >
        {/if}
        <img src={activeImage.src} alt={activeImage.alt} />
        {#if gallery.length > 1}
          <button class="lightbox-nav next" type="button" onclick={() => stepLightbox(1)} aria-label="下一张图片"
            >›</button
          >
        {/if}
      </div>
      {#if activeImage.alt}<p class="lightbox-caption">{activeImage.alt}</p>{/if}
    </div>
  {/if}
</dialog>

<style>
  .markdown :global(.image-preview-trigger) {
    display: inline-block;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: zoom-in;
  }
  .markdown :global(.image-preview-trigger:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 3px;
  }
  .markdown :global(.code-block) {
    position: relative;
    margin: 16px 0 20px;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--markdown-code-bg);
    color: var(--markdown-code-text);
  }
  .markdown :global(.code-toolbar) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    padding: 0 4px 0 14px;
    border-bottom: 1px solid color-mix(in srgb, var(--muted) 10%, transparent);
  }
  .markdown :global(.code-label) {
    color: #57606a;
    font: 500 10px/1 var(--font-mono);
    letter-spacing: 0.1em;
  }
  .markdown :global(.code-copy) {
    display: flex;
    align-items: center;
    gap: 5px;
    width: auto;
    min-width: 70px;
    height: 36px;
    min-height: 36px;
    padding: 0 9px;
    font: 0.75rem/1.5 var(--font-display);
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: #57606a;
  }
  .markdown :global(.code-copy:hover) {
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 9%, transparent);
  }
  .markdown :global(.code-copy:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: -3px;
  }
  .markdown :global(.code-copy[data-state='done']) {
    color: var(--primary);
  }
  .markdown :global(.code-copy[data-state='error']) {
    color: var(--error);
  }
  .markdown :global(.code-copy svg) {
    display: block;
    width: 16px;
    height: 16px;
  }
  .markdown :global(.code-copy-status) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .markdown :global(.code-block pre) {
    margin: 0 !important;
    padding: 12px 14px !important;
    max-height: 300px;
    overflow: auto;
    border-radius: 0;
    background: transparent !important;
    font: 13px/1.6 var(--font-mono) !important;
    tab-size: 2;
  }
  .markdown :global(.code-block code) {
    font: inherit;
  }
  .markdown :global(img) {
    cursor: zoom-in;
  }
  .markdown :global(a img) {
    cursor: pointer;
  }
  .image-lightbox {
    max-width: min(96vw, 1360px);
    max-height: 94vh;
    margin: auto;
    padding: 0;
    border: 0;
    background: transparent;
    color: #f6f8fc;
    overflow: visible;
  }
  .image-lightbox::backdrop {
    background: rgba(11, 15, 25, 0.84);
    backdrop-filter: blur(8px);
  }
  .lightbox-frame {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border-radius: 16px;
    background: rgba(18, 22, 34, 0.94);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  }
  .lightbox-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font: 500 0.82rem/1 var(--font-display);
  }
  .lightbox-meta {
    display: inline-flex;
    gap: 10px;
    color: rgba(240, 244, 252, 0.76);
    font-family: var(--font-mono);
    font-size: 0.76rem;
  }
  .lightbox-actions {
    display: inline-flex;
    gap: 8px;
  }
  .lightbox-btn {
    display: inline-flex;
    align-items: center;
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.08);
    color: #f6f8fc;
    font: 500 0.8rem/1 var(--font-display);
    text-decoration: none;
    cursor: pointer;
  }
  .lightbox-btn:hover {
    background: rgba(255, 255, 255, 0.16);
  }
  .lightbox-stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .lightbox-stage img {
    display: block;
    max-width: min(90vw, 1280px);
    max-height: 78vh;
    width: auto;
    height: auto;
    border-radius: 10px;
    object-fit: contain;
    background: rgba(255, 255, 255, 0.04);
  }
  .lightbox-nav {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 40px;
    height: 40px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 50%;
    background: rgba(18, 22, 34, 0.72);
    color: #fff;
    font-size: 1.5rem;
    line-height: 1;
    cursor: pointer;
  }
  .lightbox-nav:hover {
    background: rgba(18, 22, 34, 0.92);
  }
  .lightbox-nav.prev {
    left: 10px;
  }
  .lightbox-nav.next {
    right: 10px;
  }
  .lightbox-caption {
    margin: 0;
    text-align: center;
    color: rgba(240, 244, 252, 0.88);
    font: 400 0.86rem/1.5 var(--font-display);
  }
  @media (max-width: 760px) {
    .lightbox-frame {
      padding: 8px;
      border-radius: 12px;
    }
    .lightbox-stage img {
      max-width: 92vw;
      max-height: 74vh;
    }
    .markdown :global(.code-copy) {
      width: auto;
      min-width: 44px;
      height: 44px;
      min-height: 44px;
    }
    .markdown :global(.code-block pre) {
      padding: 10px 12px !important;
      font-size: 12px !important;
      max-height: 260px;
    }
  }
</style>
