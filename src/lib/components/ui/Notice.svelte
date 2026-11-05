<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    error,
    success,
    children,
    tone = 'info'
  }: {
    error?: string | null;
    success?: string | null;
    children?: Snippet;
    tone?: 'info' | 'success' | 'error';
  } = $props();
</script>

{#if error}<p class="notice ui-notice error" role="alert" aria-live="assertive">{error}</p>{/if}
{#if success}<p class="notice ui-notice success" role="status" aria-live="polite">{success}</p>{/if}
{#if children}<div
    class={['notice', 'ui-notice', tone]}
    role={tone === 'error' ? 'alert' : 'status'}
    aria-live={tone === 'error' ? 'assertive' : 'polite'}
  >
    {@render children()}
  </div>{/if}

<style>
  .ui-notice {
    margin: 0 0 24px;
    padding: 8px 12px;
    border: 0;
    border-inline-start: 2px solid currentColor;
    border-radius: 0;
    background: transparent;
    color: var(--muted);
    box-shadow: none;
    overflow-wrap: anywhere;
  }
  .ui-notice.error {
    color: var(--error);
  }
  .ui-notice.success {
    color: var(--success);
  }
</style>
