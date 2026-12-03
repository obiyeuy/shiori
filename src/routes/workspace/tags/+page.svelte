<script lang="ts">
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { enhance } from '$app/forms';
  import { tick } from 'svelte';
  let { data, form } = $props();
  let selected = $state<string | null>(null),
    editing = $state<string | null>(null),
    adding = $state(false),
    query = $state(''),
    busy = $state(false);
  let nameInput = $state<HTMLInputElement>();
  let deletion = $state<(typeof data.tags)[number] | null>(null);
  let confirmDialog: HTMLDialogElement;
  async function edit(id: string | null) {
    selected = null;
    editing = id;
    adding = id === null;
    await tick();
    nameInput?.focus();
    nameInput?.select();
  }
  function close() {
    selected = null;
    editing = null;
    adding = false;
  }
  async function confirmDelete(tag: (typeof data.tags)[number]) {
    selected = null;
    deletion = tag;
    await tick();
    confirmDialog.showModal();
  }
  const filtered = $derived(
    data.tags.filter((tag) => tag.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  );
</script>

<svelte:head><title>标签 · 站长工作台</title></svelte:head>
<svelte:window
  onclick={(event) => {
    if (!(event.target instanceof Element) || !event.target.closest('.tag-item')) selected = null;
  }}
  onkeydown={(event) => {
    if (event.key === 'Escape') close();
  }}
/>
<main class="tags-page workspace-page">
  <PageHeading
    title="标签"
    eyebrow="TAGS"
    description="用简短的词语连接内容。点击标签，可以重命名或删除。"
    count={data.tags.length}
  />
  <Notice error={form?.error} success={form?.success} />
  <section class="tag-surface" aria-label="标签管理">
    <label class="search">查找标签<input type="search" bind:value={query} placeholder="输入标签名称…" /></label>
    <div class="tag-cloud">
      {#each filtered as tag (tag.id)}
        <div class="tag-item">
          {#if editing === tag.id}
            <form
              method="post"
              class="inline-form"
              use:enhance={() => {
                busy = true;
                return async ({ result, update }) => {
                  await update();
                  busy = false;
                  if (result.type === 'success') close();
                };
              }}
            >
              <input type="hidden" name="id" value={tag.id} /><input
                bind:this={nameInput}
                name="name"
                value={tag.name}
                aria-label="重命名标签"
                required
                maxlength="100"
              /><button disabled={busy}>保存</button><button type="button" onclick={close}>取消</button>
            </form>
          {:else}
            <button
              class="chip"
              class:active={selected === tag.id}
              aria-expanded={selected === tag.id}
              onclick={() => (selected = selected === tag.id ? null : tag.id)}
              >{tag.name}<span>{tag.count}</span></button
            >
            {#if selected === tag.id}<div class="tag-menu">
                <button onclick={() => edit(tag.id)}>重命名</button><button
                  class="danger"
                  onclick={() => confirmDelete(tag)}>删除标签</button
                >
              </div>{/if}
          {/if}
        </div>
      {/each}
      {#if adding}
        <form
          method="post"
          class="inline-form"
          use:enhance={() => {
            busy = true;
            return async ({ result, update }) => {
              await update();
              busy = false;
              if (result.type === 'success') {
                await tick();
                nameInput?.focus();
              }
            };
          }}
        >
          <input
            bind:this={nameInput}
            name="name"
            aria-label="新标签名称"
            placeholder="标签名称"
            required
            maxlength="100"
          /><button disabled={busy}>添加</button><button type="button" onclick={close}>取消</button>
        </form>
      {:else}<button class="chip add" onclick={() => edit(null)}>＋ 新标签</button>{/if}
    </div>
    {#if query && !filtered.length}<p class="muted">没有匹配的标签。</p>{/if}
    <p class="hint">标签旁的数字表示关联内容数量。重命名会同步更新当前展示。</p>
  </section>
</main>
<dialog bind:this={confirmDialog} aria-labelledby="delete-title" onclose={() => (deletion = null)}>
  {#if deletion}<h2 id="delete-title">删除“{deletion.name}”？</h2>
    <p>将解除 {deletion.count} 篇内容的标签关联。内容本身和历史版本不会删除。</p>
    <form
      method="post"
      use:enhance={() => {
        busy = true;
        return async ({ result, update }) => {
          await update();
          busy = false;
          if (result.type === 'success') confirmDialog.close();
        };
      }}
    >
      <input type="hidden" name="id" value={deletion.id} /><input
        type="hidden"
        name="operation"
        value="delete"
      /><Notice error={form?.error} />
      <div class="dialog-actions">
        <button type="button" onclick={() => confirmDialog.close()}>取消</button><button class="danger" disabled={busy}
          >确认删除</button
        >
      </div>
    </form>{/if}
</dialog>

<style>
  .tags-page {
    max-width: 1080px !important;
  }
  .muted,
  .hint {
    color: var(--muted);
  }
  .tag-surface {
    padding: 18px 20px;
    border: 1px solid var(--glass-border);
    border-radius: 15px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  .search {
    display: grid;
    gap: 5px;
    max-width: 300px;
    font-size: 12px;
    color: var(--muted);
  }
  .search input {
    width: 100%;
    background: var(--surface-raised);
  }
  .tag-cloud {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 16px 0 20px;
    min-height: 64px;
    align-content: flex-start;
  }
  .tag-item {
    position: relative;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px !important;
    padding: 4px 12px;
    border: 1px solid var(--glass-line);
    border-radius: 999px;
    background: var(--surface-raised);
    color: var(--text);
    font-size: 12.5px !important;
  }
  .chip span {
    color: var(--muted);
    font-size: 11px;
    font-family: var(--font-mono);
  }
  .chip:hover,
  .chip.active {
    border-color: var(--primary);
    background: var(--primary-soft);
    color: var(--focus);
  }
  .add {
    border-style: dashed;
    color: var(--primary);
  }
  .tag-menu {
    position: absolute;
    z-index: 5;
    top: calc(100% + 5px);
    left: 0;
    display: grid;
    min-width: 132px;
    padding: 5px;
    border: 1px solid var(--glass-border);
    border-radius: 11px;
    background: var(--surface-raised);
    box-shadow: var(--shadow-md);
  }
  .tag-menu button {
    text-align: left;
    background: transparent;
    border: 0;
    min-height: 32px !important;
    font-size: 12.5px !important;
  }
  .tag-menu button:hover {
    background: var(--soft);
  }
  .danger {
    color: var(--error);
  }
  .inline-form {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    align-items: center;
  }
  .inline-form input {
    width: 160px;
    min-width: 0;
  }
  .hint {
    font-size: 0.78rem;
    margin: 0;
    padding-top: 20px;
    border-top: 1px solid var(--line);
    line-height: 1.7;
  }
  .dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }
  dialog {
    max-width: 480px;
    width: calc(100% - 32px);
    background: var(--surface-raised);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 18px;
    padding: 24px;
  }
  dialog::backdrop {
    background: #0006;
  }
  @media (max-width: 600px) {
    .tag-cloud {
      gap: 10px;
    }
    .chip {
      padding: 9px 14px;
    }
    .search {
      max-width: none;
    }
  }
</style>
