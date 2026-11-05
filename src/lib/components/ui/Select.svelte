<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import './select.css';

  type Props = Omit<HTMLSelectAttributes, 'value' | 'multiple' | 'size'> & { value?: string; children: Snippet };
  let { value = $bindable(), children, class: className, ...attributes }: Props = $props();
</script>

<select {...attributes} class={['ui-select', className]} bind:value>{@render children()}</select>
