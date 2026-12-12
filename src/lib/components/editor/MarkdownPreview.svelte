<script lang="ts">
  import 'katex/dist/katex.min.css';
  import './markdown-content.css';
  let { html }: { html: string } = $props();
  let host: HTMLDivElement;
  let sequence = 0;
  $effect(() => {
    void html;
    const current = ++sequence;
    queueMicrotask(() => void enhance(current));
  });
  async function enhance(current: number) {
    if (!host) return;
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
      const status = document.createElement('span');
      status.className = 'code-copy-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(pre.querySelector('code')?.textContent ?? pre.textContent ?? '');
          icon.innerHTML = icons.done;
          copy.dataset.state = 'done';
          copy.title = '已复制';
          status.textContent = '代码已复制';
        } catch {
          icon.innerHTML = icons.error;
          copy.dataset.state = 'error';
          copy.title = '复制失败，请选择代码复制';
          status.textContent = copy.title;
        }
        window.setTimeout(() => {
          if (copy.isConnected) {
            icon.innerHTML = icons.copy;
            delete copy.dataset.state;
            copy.title = '复制代码';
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
      maxTextSize: 50_000,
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
        block.querySelector('figcaption')!.textContent = '图表（下方可查看源码）';
      } catch {
        if (block.isConnected) block.querySelector('figcaption')!.textContent = '图表无法渲染，源码已保留';
      }
    }
  }
</script>

<div class="markdown markdown-content" bind:this={host}>{@html html}</div>

<style>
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
    display: grid;
    place-items: center;
    width: 36px;
    min-width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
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
  @media (max-width: 760px) {
    .markdown :global(.code-copy) {
      width: 44px;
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
