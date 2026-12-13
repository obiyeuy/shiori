<script lang="ts">
  import type { Snippet } from 'svelte';
  let { tone = 'neutral', children }: { tone?: 'neutral' | 'success' | 'warning' | 'error'; children: Snippet } =
    $props();
</script>

<span class={['ui-status', tone]}>{@render children()}</span>

<style>
  .ui-status {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 0.75rem;
    white-space: nowrap;
  }
  .ui-status::before {
    content: '';
    width: 6px;
    height: 6px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: currentColor;
  }
  .success {
    color: var(--success);
  }
  .warning {
    color: var(--warning);
  }
  .error {
    color: var(--error);
  }
</style>
