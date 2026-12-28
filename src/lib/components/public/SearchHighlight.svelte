<script lang="ts">
  import { highlightSegments } from '$lib/search/text';
  let { text, terms }: { text: string; terms: readonly string[] } = $props();
  const segments = $derived(highlightSegments(text, terms));
</script>

{#each segments as segment}{#if segment.matched}<mark>{segment.text}</mark>{:else}{segment.text}{/if}{/each}

<style>
  mark {
    padding: 0 2px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--primary) 15%, var(--content-card));
    color: var(--focus);
    font: inherit;
  }
</style>
