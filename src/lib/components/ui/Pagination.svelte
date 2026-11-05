<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    previous,
    next,
    label = '分页',
    previousLabel = '上一页',
    nextLabel = '下一页',
    children,
    tail,
    class: className = ''
  }: {
    previous?: string | null;
    next?: string | null;
    label?: string;
    previousLabel?: string;
    nextLabel?: string;
    children?: Snippet;
    tail?: Snippet;
    class?: string;
  } = $props();
</script>

<nav class={['ui-pagination', className]} aria-label={label}>
  {#if previous}<a rel="prev" href={previous}>{previousLabel}</a>{/if}
  {#if children}{@render children()}{/if}
  {#if next}<a rel="next" href={next}>{nextLabel}</a>{/if}
  {#if tail}{@render tail()}{/if}
</nav>

<style>
  .ui-pagination {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 10px 24px;
    margin-top: 24px;
    min-width: 0;
  }
  .ui-pagination > a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 8px 0;
    text-decoration: none;
  }
  .ui-pagination > a:hover {
    text-decoration: underline;
  }
</style>
