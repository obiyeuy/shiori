<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    title,
    eyebrow = '',
    description = '',
    count,
    meta = '',
    actions
  }: {
    title: string;
    eyebrow?: string;
    description?: string;
    count?: number;
    meta?: string;
    actions?: Snippet;
  } = $props();
</script>

<header class="workspace-page-heading workspace-heading-row">
  <div class="heading-copy">
    {#if eyebrow}<p class="workspace-eyebrow">{eyebrow}</p>{/if}
    <h1>
      {title}{#if count !== undefined}<span class="heading-count">{count}</span>{/if}
    </h1>
    {#if description}<p>{description}</p>{/if}
  </div>
  {#if actions}<div class="heading-actions">{@render actions()}</div>{:else if meta}<span class="workspace-heading-meta"
      >{meta}</span
    >{/if}
</header>

<style>
  .heading-copy {
    min-width: 0;
  }
  .heading-count {
    margin-inline-start: 12px;
    color: var(--muted);
    font-size: 1rem;
    font-weight: 400;
  }
  .heading-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px;
    flex-shrink: 0;
    max-width: 100%;
  }
  @media (max-width: 800px) {
    .heading-actions {
      flex-shrink: 1;
    }
  }
</style>
