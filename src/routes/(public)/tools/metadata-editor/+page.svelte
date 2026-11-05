<script lang="ts">
  import { onDestroy } from 'svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  import PageHeading from '$lib/components/public/PageHeading.svelte';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import Field from '$lib/components/ui/Field.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import {
    fieldsFor,
    metadataPatch,
    localDateInput,
    maxDocumentBytes,
    type MetadataDocument,
    type MetadataValues,
    type MetadataKey
  } from '$lib/document-metadata';
  let file = $state<File | null>(null),
    analysis = $state<MetadataDocument | null>(null),
    values = $state<MetadataValues>({});
  let busy = $state<'' | 'analyze' | 'write'>(''),
    error = $state(''),
    success = $state(''),
    dragging = $state(false),
    outputUrl = $state(''),
    outputName = $state('');
  let fileError = $state(''),
    explicit = $state<MetadataKey[]>([]);
  let controller: AbortController | undefined;
  let sequence = 0;
  const fields = $derived(analysis ? fieldsFor(analysis.format) : []);
  const patch = $derived(analysis ? metadataPatch(analysis.format, values, analysis.values, explicit) : {});
  const changes = $derived(Object.keys(patch).length);
  const step = $derived(outputUrl ? 3 : analysis ? 2 : 1);
  function invalidate() {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    outputUrl = '';
    outputName = '';
    success = '';
  }
  function choose(next?: File) {
    if (!next) return;
    controller?.abort();
    sequence++;
    busy = '';
    invalidate();
    analysis = null;
    values = {};
    explicit = [];
    error = '';
    fileError = '';
    file = next;
    if (!/\.(docx|xlsx|pptx|pdf)$/i.test(next.name))
      fileError = '仅支持 DOCX、XLSX、PPTX 和 PDF。旧版 DOC、XLS、PPT 请先另存为新格式。';
    else if (!next.size) fileError = '请选择非空文件。';
    else if (next.size > maxDocumentBytes) fileError = '文件不能超过 50 MiB。';
    error = fileError;
  }
  function edit(key: MetadataKey, value: string) {
    values[key] = value;
    if (!value && !explicit.includes(key)) explicit = [...explicit, key];
    else if (value) explicit = explicit.filter((item) => item !== key);
    invalidate();
    error = '';
  }
  function reset() {
    values = { ...analysis?.values };
    explicit = [];
    invalidate();
    error = '';
  }
  function clearAll() {
    values = Object.fromEntries(fields.map((field) => [field.key, '']));
    explicit = fields.map((field) => field.key);
    invalidate();
    error = '';
  }
  async function send(mode: 'analyze' | 'write') {
    if (!file || fileError || busy) return;
    if (mode === 'analyze') invalidate();
    error = '';
    success = '';
    busy = mode;
    controller = new AbortController();
    const current = ++sequence;
    try {
      const body = new FormData();
      body.append('file', file);
      if (mode === 'write') body.append('metadata', JSON.stringify(patch));
      const response = await fetch(`/tools/metadata-editor/${mode}`, {
        method: 'POST',
        body,
        signal: controller.signal
      });
      if (!response.ok) {
        let message = '处理失败，请稍后重试。';
        try {
          message = (await response.json()).error ?? message;
        } catch {
          if (response.status === 413) message = '文件不能超过 50 MiB。';
        }
        throw new Error(message);
      }
      if (mode === 'analyze') {
        const result = (await response.json()) as MetadataDocument;
        if (current !== sequence) return;
        analysis = result;
        values = { ...result.values };
        explicit = [];
        success = result.signed ? '已读取元数据；文件带有数字签名，无法在此写回。' : '元数据已读取，可以开始编辑。';
      } else {
        const blob = await response.blob();
        if (current !== sequence) return;
        invalidate();
        outputUrl = URL.createObjectURL(blob);
        const encoded = /filename\*=UTF-8''([^;]+)/i.exec(response.headers.get('content-disposition') ?? '')?.[1];
        outputName = encoded
          ? decodeURIComponent(encoded)
          : file.name.replace(/\.[^.]+$/, '') + '-metadata-edited.' + analysis!.format;
        success = '新文件已生成，点击下方按钮下载。';
      }
    } catch (cause) {
      if (current === sequence && !(cause instanceof DOMException && cause.name === 'AbortError'))
        error = cause instanceof Error ? cause.message : '处理失败，请重新尝试。';
    } finally {
      if (current === sequence) busy = '';
    }
  }
  onDestroy(() => {
    controller?.abort();
    if (outputUrl) URL.revokeObjectURL(outputUrl);
  });
</script>

<Metadata
  title="文档元数据编辑器"
  description="上传 DOCX、XLSX、PPTX 或 PDF，查看并手动修改作者、标题、创建时间等常用元数据，下载修改后的文件。"
  path="/tools/metadata-editor"
/>
<main class="metadata-editor">
  <a class="back" href="/tools">← 全部工具</a>
  <PageHeading
    title="文档元数据编辑器"
    eyebrow="DOCUMENT METADATA"
    icon="tools"
    intro="给文件里的作者、标题和时间，一个重新整理的机会。"
  />
  <ol class="steps" aria-label="处理步骤">
    {#each ['选择文件', '编辑属性', '下载文件'] as label, i}<li
        class:current={step === i + 1}
        class:done={step > i + 1}
        aria-current={step === i + 1 ? 'step' : undefined}
      >
        <span>{String(i + 1).padStart(2, '0')}</span>{label}
      </li>{/each}
  </ol>
  <section class="upload-panel" aria-labelledby="upload-heading">
    <div class="section-heading">
      <h2 id="upload-heading">选择一份文档</h2>
      <span>最大 50 MiB</span>
    </div>
    <label
      class="dropzone"
      class:dragging
      for="document-file"
      ondragover={(event) => {
        event.preventDefault();
        dragging = true;
      }}
      ondragleave={() => (dragging = false)}
      ondrop={(event) => {
        event.preventDefault();
        dragging = false;
        choose(event.dataTransfer?.files[0]);
      }}
    >
      <span class="upload-icon" aria-hidden="true"><NavIcon name="articles" size={28} /></span>
      <strong>{file ? file.name : '拖放文件到这里，或点击选择'}</strong>
      <span>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MiB · 点击更换文件` : 'DOCX、XLSX、PPTX、PDF'}</span>
      <input
        id="document-file"
        type="file"
        accept=".docx,.xlsx,.pptx,.pdf"
        onchange={(event) => choose(event.currentTarget.files?.[0])}
        aria-describedby="upload-help"
      />
    </label>
    <p id="upload-help" class="help">文件会发送至本站服务器，仅在内存中处理，不保存原文件或处理结果。</p>
    <div class="upload-actions">
      <button
        class="primary"
        disabled={!file || !!fileError || !!busy}
        aria-busy={busy === 'analyze'}
        onclick={() => send('analyze')}
        >{busy === 'analyze' ? '正在解析…' : analysis ? '重新解析' : '读取元数据'}</button
      ><span>旧版 DOC / XLS / PPT 请先另存为新格式</span>
    </div>
  </section>
  <div class="feedback" aria-live="polite"><Notice {error} {success} /></div>
  {#if analysis}
    <section class="properties" aria-labelledby="properties-heading">
      <header class="section-heading">
        <div>
          <span class="format-label">{analysis.format.toUpperCase()} · 文档属性</span>
          <h2 id="properties-heading">编辑元数据</h2>
        </div>
        <span>{changes ? `${changes} 项修改` : '尚未修改'}</span>
      </header>
      <p class="help">留空并写回即可清除对应属性。日期按你的设备本地时区显示，写入时转换为标准时间。</p>
      {#if analysis.signed}<p class="signature-note">这份文件带有数字签名。修改属性会使签名失效，当前仅供查看。</p>{/if}
      <form
        onsubmit={(event) => {
          event.preventDefault();
          void send('write');
        }}
      >
        <fieldset disabled={!!busy || analysis.signed}>
          <legend class="sr-only">可编辑文档属性</legend>
          <div class="fields">
            {#each fields as field}<div class:wide={field.kind === 'long'}>
                <Field
                  label={field.label}
                  id={`metadata-${field.key}`}
                  description={field.kind === 'date' && values[field.key] && !localDateInput(values[field.key]!)
                    ? `原始值：${values[field.key]}；可重新指定或清空。`
                    : ''}
                >
                  {#snippet children(control)}
                    {#if field.kind === 'long'}<textarea
                        {...control}
                        rows="3"
                        maxlength="4000"
                        value={values[field.key] ?? ''}
                        oninput={(event) => edit(field.key, event.currentTarget.value)}></textarea>
                    {:else if field.kind === 'date'}<input
                        {...control}
                        type="datetime-local"
                        step="0.001"
                        min="0001-01-01T00:00"
                        max="9999-12-31T23:59:59.999"
                        value={localDateInput(values[field.key] ?? '')}
                        oninput={(event) => {
                          const value = event.currentTarget.value;
                          if (!value) edit(field.key, '');
                          else if (Number.isFinite(new Date(value).getTime()))
                            edit(field.key, new Date(value).toISOString());
                        }}
                      />
                    {:else}<input
                        {...control}
                        type="text"
                        maxlength="4000"
                        value={values[field.key] ?? ''}
                        oninput={(event) => edit(field.key, event.currentTarget.value)}
                      />{/if}
                  {/snippet}
                </Field>
              </div>{/each}
          </div>
          <div class="edit-actions">
            <button type="button" onclick={reset}>恢复原始值</button><button type="button" onclick={clearAll}
              >清空全部字段</button
            >
          </div>
        </fieldset>
        <footer class="write-actions">
          <div><strong>生成一份新文件</strong><span>保留原文件，文件名自动添加后缀</span></div>
          <button class="primary" disabled={!!busy || analysis.signed || !changes} aria-busy={busy === 'write'}
            >{busy === 'write' ? '正在写回…' : '写回并生成文件'}</button
          >
        </footer>
      </form>
    </section>
  {/if}
  {#if outputUrl}<section class="download" aria-label="下载结果">
      <span class="ready-icon" aria-hidden="true">✓</span>
      <div>
        <h2>文件准备好了</h2>
        <p>{outputName}</p>
      </div>
      <a class="download-button" href={outputUrl} download={outputName}>下载新文件 ↓</a>
    </section>{/if}
  <details class="scope">
    <summary>会修改哪些内容？</summary>
    <p>只处理上方列出的标准文档属性。PDF 同步更新文档信息和 XMP；Office 更新核心属性及公司、生成应用等扩展属性。</p>
    <p>正文、批注、修订记录、自定义属性和嵌入文件中的信息不属于本工具的处理范围。暂不支持加密或带密码的文件。</p>
  </details>
</main>

<style>
  :global(html[data-theme='dark']) .metadata-editor {
    --success: #8bddb0;
    --error: #ffb3c4;
  }
  @media (prefers-color-scheme: dark) {
    :global(html:not([data-theme='light'])) .metadata-editor {
      --success: #8bddb0;
      --error: #ffb3c4;
    }
  }
  .metadata-editor {
    min-width: 0;
    font-family: var(--font-display);
  }
  .back {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin-bottom: 8px;
    color: var(--muted);
    font-size: 0.8rem;
    text-decoration: none;
  }
  .back:hover {
    color: var(--primary);
  }
  .steps {
    display: flex;
    list-style: none;
    padding: 0;
    margin: 22px 0;
    gap: 8px;
  }
  .steps li {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 9px;
    padding: 12px 0;
    border-bottom: 2px solid var(--line);
    font-size: 0.82rem;
    color: var(--muted);
  }
  .steps li span {
    font: 0.7rem var(--font-mono);
  }
  .steps .current {
    color: var(--focus);
    border-color: var(--primary);
  }
  .steps .done {
    color: var(--success);
    border-color: var(--success);
  }
  .upload-panel,
  .properties {
    padding: 24px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .section-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 14px;
    margin-bottom: 16px;
  }
  .section-heading h2 {
    margin: 0;
    font-size: 1.04rem;
  }
  .section-heading > span {
    flex: none;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .dropzone {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 200px;
    padding: 24px 18px;
    margin: 0;
    border: 1px dashed color-mix(in srgb, var(--primary) 50%, var(--line));
    border-radius: 12px;
    background: color-mix(in srgb, var(--primary) 4%, var(--content-card));
    text-align: center;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .dropzone:hover,
  .dropzone.dragging {
    border-color: var(--primary);
    background: var(--soft);
  }
  .dropzone:focus-within {
    outline: 2px solid var(--primary);
    outline-offset: 3px;
  }
  .upload-icon {
    color: var(--primary);
    margin-bottom: 6px;
  }
  .dropzone strong {
    font-size: 1rem;
    font-weight: 500;
    max-width: 100%;
  }
  .dropzone > span:last-of-type {
    color: var(--muted);
    font-size: 0.78rem;
  }
  .dropzone input {
    position: absolute;
    width: 1px;
    height: 1px;
    min-height: 0;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .help {
    color: var(--muted);
    font-size: 0.78rem;
    line-height: 1.8;
    margin: 12px 0;
  }
  .upload-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 18px;
  }
  .upload-actions > span {
    font-size: 0.72rem;
    color: var(--muted);
  }
  button,
  .download-button {
    min-height: 44px;
    font-family: var(--font-display);
    font-size: 0.84rem;
    border-radius: 9px;
  }
  .primary {
    padding: 10px 20px;
  }
  .feedback {
    margin-top: 20px;
    font-size: 0.85rem;
  }
  .feedback :global(.ui-notice) {
    margin-bottom: 20px;
  }
  .properties {
    margin-top: 20px;
  }
  .format-label {
    display: block;
    margin-bottom: 6px;
    color: var(--focus);
    font-size: 0.72rem;
  }
  .signature-note {
    padding: 12px;
    border-left: 2px solid var(--warning);
    color: var(--warning);
    font-size: 0.82rem;
    line-height: 1.8;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px 20px;
    margin-top: 24px;
  }
  .fields > div {
    min-width: 0;
  }
  .fields .wide {
    grid-column: 1/-1;
  }
  .fields :global(.ui-field) {
    gap: 7px;
    color: var(--text);
    font-size: 0.82rem;
  }
  .fields input,
  .fields textarea {
    min-height: 44px;
    border: 1px solid var(--border);
    background: var(--surface-raised);
    color: var(--text);
    border-radius: 8px;
    font: inherit;
    padding: 10px 12px;
    width: 100%;
    min-width: 0;
  }
  .fields input[type='datetime-local'] {
    font-size: 0.76rem;
    padding-inline: 8px;
  }
  .fields textarea {
    resize: vertical;
  }
  .edit-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 22px;
  }
  .edit-actions button {
    background: transparent;
    color: var(--muted);
    border: 1px solid var(--line);
    padding: 8px 12px;
  }
  .write-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    margin-top: 24px;
    padding-top: 22px;
    border-top: 1px solid var(--line);
  }
  .write-actions > div {
    display: grid;
    gap: 5px;
  }
  .write-actions strong {
    font-size: 0.9rem;
  }
  .write-actions span {
    color: var(--muted);
    font-size: 0.73rem;
  }
  .write-actions button {
    flex: none;
  }
  .download {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-top: 20px;
    padding: 22px;
    border: 1px solid color-mix(in srgb, var(--success) 35%, var(--line));
    border-radius: 14px;
    background: var(--content-card);
  }
  .download h2 {
    font-size: 1rem;
    margin: 0 0 6px;
  }
  .download p {
    font-size: 0.75rem;
    color: var(--muted);
    margin: 0;
    overflow-wrap: anywhere;
  }
  .download > div {
    min-width: 0;
  }
  .ready-icon {
    color: var(--success);
    font-size: 1.5rem;
  }
  .download-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-left: auto;
    flex: none;
    text-decoration: none;
    background: var(--primary);
    color: var(--on-primary);
    padding: 10px 16px;
  }
  .scope {
    margin-top: 24px;
    color: var(--muted);
    font-size: 0.78rem;
    line-height: 1.8;
  }
  .scope summary {
    cursor: pointer;
    min-height: 44px;
    display: flex;
    align-items: center;
    color: var(--text);
  }
  .scope summary::before {
    content: '+';
    margin-right: 10px;
    color: var(--primary);
  }
  .scope[open] summary::before {
    content: '−';
  }
  .scope p {
    margin: 8px 0;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @media (max-width: 620px) {
    .upload-panel,
    .properties {
      padding: 20px 16px;
    }
    .steps {
      gap: 12px;
    }
    .steps li {
      font-size: 0.75rem;
      gap: 6px;
    }
    .fields {
      grid-template-columns: 1fr;
      gap: 18px;
    }
    .fields .wide {
      grid-column: auto;
    }
    .write-actions {
      flex-direction: column;
      align-items: stretch;
    }
    .write-actions button {
      width: 100%;
    }
    .download {
      flex-wrap: wrap;
      padding: 18px;
    }
    .download-button {
      width: 100%;
      margin: 4px 0 0;
    }
    .section-heading > span {
      font-size: 0.68rem;
    }
    .dropzone {
      min-height: 180px;
    }
    .upload-actions button {
      width: 100%;
    }
  }
</style>
