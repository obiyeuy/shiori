<script lang="ts">
  import { onMount } from 'svelte';
  import { mapTextOffset, textRange } from '$lib/editor/selection';
  import { uploadInlineImage } from '$lib/editor/inline-image-upload';
  import type VditorType from 'vditor';
  import { fromEditorMarkdown, toEditorMarkdown } from '$lib/editor/media';
  import 'vditor/dist/index.css';
  import './markdown-content.css';
  let {
    value,
    onchange,
    onuploadchange
  }: { value: string; onchange: (text: string) => void; onuploadchange?: (unresolved: number) => void } = $props();
  let host: HTMLDivElement;
  let instance: VditorType | undefined;
  let ready = $state(false);
  let loadError = $state('');
  let lastMarkdown = '';
  let uploads = $state<{ id: string; file: File; marker: string; error: string; busy: boolean }[]>([]);
  $effect(() => {
    onuploadchange?.(uploads.length);
  });
  function removeUpload(entry: (typeof uploads)[number]) {
    if (!instance || entry.busy) return;
    lastMarkdown = fromEditorMarkdown(instance.getValue()).replace(entry.marker, '');
    instance.setValue(toEditorMarkdown(lastMarkdown), true);
    onchange(lastMarkdown);
    uploads = uploads.filter((item) => item.id !== entry.id);
  }
  async function uploadImage(entry: (typeof uploads)[number]) {
    entry.busy = true;
    entry.error = '';
    try {
      const markdown = await uploadInlineImage(entry.file);
      if (!instance) return;
      const root = host.querySelector('.vditor-ir [contenteditable=true]');
      if (root) {
        const before = root.textContent ?? '',
          index = before.indexOf(entry.marker),
          selection = window.getSelection();
        if (index >= 0 && selection) {
          const active = document.activeElement;
          let saved: { start: number; end: number } | undefined;
          if (selection.rangeCount) {
            const range = selection.getRangeAt(0);
            if (root.contains(range.commonAncestorContainer)) {
              const pre = range.cloneRange();
              pre.selectNodeContents(root);
              pre.setEnd(range.startContainer, range.startOffset);
              saved = { start: pre.toString().length, end: pre.toString().length + range.toString().length };
            }
          }
          selection.removeAllRanges();
          selection.addRange(textRange(root, index, index + entry.marker.length));
          instance.insertMD(toEditorMarkdown(markdown));
          if (saved) {
            const after = root.textContent ?? '';
            selection.removeAllRanges();
            selection.addRange(
              textRange(root, mapTextOffset(before, after, saved.start), mapTextOffset(before, after, saved.end))
            );
          } else if (active instanceof HTMLElement) active.focus();
          lastMarkdown = fromEditorMarkdown(instance.getValue());
          onchange(lastMarkdown);
        }
      }
      uploads = uploads.filter((item) => item.id !== entry.id);
    } catch (error) {
      entry.error = error instanceof Error ? error.message : '上传失败，请重试';
    } finally {
      entry.busy = false;
    }
  }
  async function uploadImages(files: File[]) {
    const entries = files.map((file) => {
      const id = crypto.randomUUID();
      return { id, file, marker: `图片上传中_${id}`, error: '', busy: true };
    });
    uploads = [...uploads, ...entries];
    instance?.insertMD(entries.map((entry) => entry.marker).join('\n\n'));
    for (const entry of entries) {
      const pending = uploads.find((item) => item.id === entry.id);
      if (pending) await uploadImage(pending);
    }
    return null;
  }
  onMount(() => {
    let disposed = false;
    void (async () => {
      try {
        const { default: Vditor } = await import('vditor');
        if (disposed) return;
        lastMarkdown = value;
        instance = new Vditor(host, {
          value: toEditorMarkdown(value),
          mode: 'ir',
          cdn: '/workspace/editor-assets',
          height: '100%',
          minHeight: 480,
          lang: 'zh_CN',
          placeholder: '开始写作…',
          cache: { enable: false },
          toolbar: [],
          upload: { accept: 'image/*', multiple: true, handler: uploadImages },
          link: { isOpen: false },
          preview: { delay: 120, hljs: { style: 'github', lineNumber: false }, render: { media: { enable: false } } },
          after: () => {
            if (disposed) return;
            const editable = host.querySelector('.vditor-ir [contenteditable=true]');
            editable?.classList.add('markdown-content');
            editable?.setAttribute('aria-label', 'Markdown 正文');
            editable?.setAttribute('role', 'textbox');
            editable?.setAttribute('aria-multiline', 'true');
            ready = true;
          },
          input: (text) => {
            if (disposed || !ready) return;
            lastMarkdown = fromEditorMarkdown(text);
            onchange(lastMarkdown);
          }
        });
      } catch {
        loadError = '编辑器加载失败，请刷新页面重试。';
      }
    })();
    return () => {
      disposed = true;
      instance?.destroy();
      instance = undefined;
    };
  });
  $effect(() => {
    const text = value;
    if (ready && instance && lastMarkdown !== text) {
      lastMarkdown = text;
      instance.setValue(toEditorMarkdown(text), true);
    }
  });
  export function insert(text: string) {
    if (ready && instance) {
      instance.focus();
      instance.insertMD(toEditorMarkdown(text));
    }
  }
</script>

<div class="code-editor" data-editor-mode="vditor-ir" bind:this={host}></div>
<div class="upload-feedback" aria-live="polite">
  {#each uploads as entry (entry.id)}<p>
      {entry.file.name} · {entry.busy ? '上传中…' : entry.error}{#if !entry.busy}<button
          type="button"
          onclick={() => uploadImage(entry)}>重试</button
        ><button type="button" onclick={() => removeUpload(entry)}>移除</button>{/if}
    </p>{/each}
</div>
{#if !ready}<p class:error={!!loadError} role="status">{loadError || '正在加载即时渲染编辑器…'}</p>{/if}

<style>
  .code-editor {
    --content-card: var(--surface-raised);
    min-width: 0;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--line) 65%, transparent);
    border-radius: 16px;
    background: linear-gradient(
      145deg,
      color-mix(in srgb, var(--surface-raised) 88%, transparent),
      color-mix(in srgb, var(--surface) 82%, transparent)
    );
    backdrop-filter: blur(14px);
    box-shadow: 0 8px 28px color-mix(in srgb, var(--text) 4%, transparent);
  }
  .code-editor {
    height: clamp(480px, 64vh, 760px);
  }
  .code-editor:focus-within {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .code-editor :global(.vditor) {
    border: 0;
    background: transparent;
    font-family: var(--font-body);
  }
  .code-editor :global(.vditor-toolbar) {
    display: none;
  }
  .code-editor :global(.vditor-ir) {
    background: transparent;
    color: var(--text);
    font-family: var(--font-body);
  }
  .code-editor :global(.vditor-ir .vditor-reset) {
    min-height: 100%;
    padding: 32px clamp(20px, 4vw, 56px) !important;
    background: transparent;
    caret-color: var(--primary);
  }
  .code-editor :global(.vditor-ir .vditor-reset > *) {
    max-width: 708px;
    margin-inline: auto;
  }
  .code-editor :global(.vditor-ir pre code) {
    padding: 0;
    background: transparent;
    max-height: 300px !important;
  }
  .code-editor :global(.vditor-ir__preview) {
    border: 1px solid var(--line);
  }
  @media (max-width: 767px) {
    .code-editor {
      height: 58vh;
      min-height: 360px;
    }
    .code-editor :global(.vditor-ir .vditor-reset) {
      padding: 20px 16px !important;
    }
  }
</style>
