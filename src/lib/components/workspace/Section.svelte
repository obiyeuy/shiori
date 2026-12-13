<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    id,
    title,
    description = '',
    kicker = '',
    children,
    bodyClass = '',
    class: className = ''
  }: {
    id: string;
    title: string;
    description?: string;
    kicker?: string;
    children: Snippet;
    bodyClass?: string;
    class?: string;
  } = $props();
</script>

<section class={['workspace-section', className]} aria-labelledby={id}>
  <div class="workspace-section-intro">
    {#if kicker}<p class="section-kicker">{kicker}</p>{/if}
    <h2 {id}>{title}</h2>
    {#if description}<p>{description}</p>{/if}
  </div>
  <div class={['workspace-section-body', bodyClass]}>{@render children()}</div>
</section>

<style>
  .section-kicker {
    margin: 0 0 6px;
    color: var(--muted);
    font: 600 0.62rem/1.4 var(--font-mono);
    letter-spacing: 0.15em;
  }
</style>
