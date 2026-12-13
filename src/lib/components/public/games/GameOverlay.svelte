<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    kicker,
    title,
    detail = '',
    children
  }: { kicker: string; title: string; detail?: string; children?: Snippet } = $props();
</script>

<div class="gk-overlay">
  <span class="kicker">{kicker}</span>
  <p class="title">{title}</p>
  {#if detail}<p class="detail">{detail}</p>{/if}
  {#if children}<div class="gk-actions">{@render children()}</div>{/if}
</div>
