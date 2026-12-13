<script lang="ts">
  import type { Snippet } from 'svelte';
  type Control = { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined };
  const generatedId = $props.id();
  let {
    label,
    id = generatedId,
    labelHidden = false,
    description = '',
    error = '',
    class: className = '',
    children
  }: {
    label: string;
    id?: string;
    labelHidden?: boolean;
    description?: string;
    error?: string;
    class?: string;
    children: Snippet<[Control]>;
  } = $props();
  const describedBy = $derived(
    [description ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
  );
</script>

<div class={['ui-field', className]}>
  <label for={id} class:hidden-label={labelHidden}>{label}</label>
  {@render children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
  {#if description}<p class="help" id={`${id}-help`}>{description}</p>{/if}
  {#if error}<p class="error" id={`${id}-error`} role="alert">{error}</p>{/if}
</div>

<style>
  .ui-field {
    display: grid;
    align-content: start;
    gap: 4px;
    min-width: 0;
    color: var(--muted);
  }
  .ui-field label {
    display: block;
    margin: 0;
    font: inherit;
  }
  .hidden-label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .ui-field :global(input),
  .ui-field :global(select),
  .ui-field :global(textarea) {
    margin: 0;
    min-width: 0;
    width: 100%;
  }
  .help,
  .error {
    margin: 0;
    font-size: 0.75rem;
    line-height: 1.7;
  }
  .error {
    color: var(--error);
  }
</style>
