<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { untrack, onMount } from 'svelte';

  type SeriesValue = {
    id?: string;
    name: string;
    description: string;
    cover?: string | null;
    status: string;
    archived: boolean;
    members: string[];
    sortOrder?: string;
  };
  type ContentItem = { id: string; title: string };
  let {
    value,
    content,
    kind = 'series'
  }: { value: SeriesValue; content: ContentItem[]; kind?: 'series' | 'collection' } = $props();
  const label = $derived(kind === 'series' ? '系列' : '合集');
  let ready = $state(false);
  onMount(() => {
    ready = true;
  });
  let fields = $state(untrack(() => ({ ...value })));
  let members = $state(untrack(() => [...value.members]));
  let selection = $state('');

  function titleFor(id: string) {
    return content.find((item) => item.id === id)?.title ?? id;
  }
  function move(index: number, direction: number) {
    const next = [...members];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    members = next;
  }
  function remove(id: string) {
    members = members.filter((item) => item !== id);
  }
  function addMember() {
    if (!selection) return;
    members = [...members, selection];
    selection = '';
  }
</script>

<form method="post" class="series-form">
  <fieldset class="editor">
    {#if value.id}<input type="hidden" name="id" value={value.id} />{/if}

    <section class="form-section" aria-labelledby={`series-details-${value.id ?? 'new'}`}>
      <div class="section-copy">
        <h2 id={`series-details-${value.id ?? 'new'}`}>{label}信息</h2>
        <p>把阅读入口整理成一个清楚的主题，公开状态会影响访客是否能找到它。</p>
      </div>
      <div class="field-grid">
        <Field label="{label}名称" class="field-wide"
          >{#snippet children(control)}<input
              {...control}
              name="name"
              bind:value={fields.name}
              maxlength="100"
              required
              autocomplete="off"
            />{/snippet}</Field
        >
        <Field label="简介" class="field-wide"
          >{#snippet children(control)}<textarea
              {...control}
              name="description"
              maxlength="2000"
              bind:value={fields.description}></textarea>{/snippet}</Field
        >
        <input type="hidden" name="cover" value={fields.cover ?? ''} />
        {#if kind === 'collection'}<Field label="内容排序"
            >{#snippet children(control)}<Select {...control} name="sortOrder" bind:value={fields.sortOrder}
                ><option value="newest">最新发布在前</option><option value="manual">手动排列</option></Select
              >{/snippet}</Field
          >{/if}
        <Field label="公开状态"
          >{#snippet children(control)}<Select
              {...control}
              class="select-field"
              name="status"
              bind:value={fields.status}
              ><option value="draft">草稿，仅自己可见</option><option value="public">公开，公开成员可被阅读</option
              ></Select
            >{/snippet}</Field
        >
        <label class="check"
          ><input type="checkbox" name="archived" value="yes" bind:checked={fields.archived} /><span
            >归档{label}（仍可公开阅读，退出主动推荐）</span
          ></label
        >
      </div>
    </section>

    <section class="form-section member-section" aria-labelledby={`series-members-${value.id ?? 'new'}`}>
      <div class="section-copy">
        <h2 id={`series-members-${value.id ?? 'new'}`}>{kind === 'series' ? '章节顺序' : '收录内容'}</h2>
        <p>同一篇内容可以加入多个合集与系列。移出只解除当前关联，不会删除内容。</p>
      </div>
      <div class="member-editor">
        {#if members.length}
          <ol class="member-list" aria-label={`${label}内容顺序`}>
            {#each members as id, index (id)}
              <li class="member-row">
                <input type="hidden" name="member" value={id} />
                <span class="member-position" aria-hidden="true"
                  >{kind === 'series' ? String(index + 1).padStart(2, '0') : '•'}</span
                >
                <span class="member-title">{titleFor(id)}</span>
                <div class="member-actions">
                  {#if kind === 'series' || fields.sortOrder === 'manual'}<button
                      type="button"
                      class="quiet-button"
                      disabled={!ready || index === 0}
                      onclick={() => move(index, -1)}
                      aria-label={`上移 ${titleFor(id)}`}>上移</button
                    >
                    <button
                      type="button"
                      class="quiet-button"
                      disabled={!ready || index === members.length - 1}
                      onclick={() => move(index, 1)}
                      aria-label={`下移 ${titleFor(id)}`}>下移</button
                    >{/if}
                  <button type="button" class="remove-button" disabled={!ready} onclick={() => remove(id)}>移出</button>
                </div>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="empty-members" role="status">尚无成员。先从下方选择文章或笔记。</p>
        {/if}

        <div class="member-add">
          <Field label="添加文章或笔记"
            >{#snippet children(control)}<Select
                {...control}
                class="select-field"
                aria-label="添加文章或笔记"
                bind:value={selection}
                disabled={!ready}
                ><option value="">请选择</option
                >{#each content.filter((item) => !members.includes(item.id)) as item}<option value={item.id}
                    >{item.title}</option
                  >{/each}</Select
              >{/snippet}</Field
          >
          <button type="button" class="secondary-button" disabled={!ready || !selection} onclick={addMember}
            >添加成员</button
          >
        </div>
      </div>
    </section>

    <footer class="form-footer">
      <p>只有点击保存后才生效。</p>
      <button type="submit" class="primary">保存{label}</button>
    </footer>
  </fieldset>
</form>

<style>
  .series-form {
    margin: 0;
    padding: 0;
  }
  .editor {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .form-section {
    display: grid;
    grid-template-columns: 1fr;
    gap: 20px;
    padding: 28px 0;
    border-top: 1px solid var(--line);
  }
  .section-copy h2 {
    margin: 6px 0 5px;
    font-size: 1.05rem;
    letter-spacing: -0.02em;
  }
  .form-section:first-of-type {
    padding-top: 0;
    border-top: 0;
  }
  .section-copy > p:last-child {
    max-width: 640px;
    margin: 0;
    color: var(--muted);
    font-size: 0.75rem;
    line-height: 1.65;
  }
  .field-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
    min-width: 0;
  }
  .series-form label {
    display: grid;
    gap: 8px;
    margin: 0;
    min-width: 0;
    color: var(--muted);
    font-size: 0.74rem;
  }
  label input,
  label :global(.ui-select) {
    width: 100%;
    min-width: 0;
    margin: 0;
    font-size: 0.82rem;
  }
  :global(.ui-field.field-wide) {
    grid-column: 1/-1;
  }
  .series-form textarea {
    min-height: 96px;
    resize: vertical;
  }
  .series-form .check {
    display: flex;
    grid-column: 1/-1;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    color: var(--text);
  }
  .series-form .check input {
    width: 18px;
    height: 18px;
    min-height: 18px;
    min-width: 18px;
    margin: 0;
    flex: none;
  }
  .member-section {
    padding-bottom: 28px;
  }
  .member-editor {
    min-width: 0;
  }
  .member-list {
    margin: 0;
    padding: 0;
    list-style: none;
    border-bottom: 1px solid var(--line);
  }
  .member-row {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    padding: 12px 8px;
    border-top: 1px solid var(--line);
  }
  .member-position {
    color: var(--muted);
    font: 600 0.68rem/1 var(--font-mono);
  }
  .member-title {
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--text);
    font-size: 0.82rem;
  }
  .member-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  .quiet-button,
  .remove-button,
  .secondary-button {
    min-height: 40px;
    padding: 7px 11px;
    border-color: var(--line);
    background: transparent;
    color: var(--focus);
    font-size: 0.74rem;
    font-weight: 700;
  }
  .quiet-button:hover,
  .secondary-button:hover {
    background: var(--soft);
    border-color: var(--focus);
  }
  .remove-button {
    border-color: transparent;
    color: var(--muted);
  }
  .remove-button:hover {
    background: color-mix(in srgb, var(--error) 9%, transparent);
    border-color: var(--error);
    color: var(--error);
  }
  .member-add {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 10px;
    align-items: end;
    padding-top: 16px;
  }
  .empty-members {
    margin: 0;
    padding: 24px;
    border: 1px dashed var(--line);
    border-radius: 12px;
    background: var(--surface);
    color: var(--muted);
    font-size: 0.8rem;
  }
  .form-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding: 20px 0 8px;
    border-top: 1px solid var(--line);
  }
  .form-footer p {
    margin: 0;
    color: var(--muted);
    font-size: 0.74rem;
  }
  .primary {
    min-height: 44px;
    padding-inline: 16px;
    background: var(--primary);
    border-color: transparent;
    color: var(--on-primary);
    font-weight: 700;
  }
  .primary:hover {
    background: var(--focus);
  }
  @media (max-width: 800px) {
    .form-section {
      grid-template-columns: 1fr;
      gap: 14px;
      padding: 21px 0;
    }
    .section-copy > p:last-child {
      max-width: 600px;
    }
  }
  @media (max-width: 560px) {
    .field-grid {
      grid-template-columns: 1fr;
    }
    .field-wide,
    .check {
      grid-column: auto;
    }
    .member-row {
      grid-template-columns: 28px minmax(0, 1fr);
      gap: 8px;
    }
    .member-actions {
      grid-column: 2;
      justify-content: flex-start;
    }
    .member-add {
      grid-template-columns: 1fr;
    }
    .member-add button,
    .form-footer button {
      width: 100%;
    }
    .form-footer {
      display: grid;
      justify-items: start;
      gap: 12px;
    }
  }
</style>
