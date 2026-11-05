<script lang="ts">
  import NavIcon from './NavIcon.svelte';
  let {
    title,
    intro = '',
    eyebrow = '',
    icon = 'articles'
  }: { title: string; intro?: string; eyebrow?: string; icon?: string } = $props();
</script>

<header class="page-heading">
  <div class="heading-copy">
    {#if eyebrow}<p class="eyebrow">{eyebrow}</p>{/if}
    <h1>{title}</h1>
    {#if intro}<p class="intro">{intro}</p>{/if}
  </div>
  <span class="heading-icon"><NavIcon name={icon} size={26} /></span>
</header>

<style>
  .page-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 0;
    margin: 0 0 14px;
    font-family: var(--font-display);
  }
  .heading-copy {
    min-width: 0;
  }
  .eyebrow {
    display: none;
  }
  h1 {
    display: flex;
    align-items: baseline;
    gap: 9px;
    margin: 0;
    font: 700 1.14rem/1.38 var(--font-display);
    overflow-wrap: anywhere;
  }
  h1::before {
    content: '';
    flex: none;
    width: 3px;
    height: 16px;
    align-self: center;
    border-radius: 99px;
    background: var(--primary);
  }
  .intro {
    margin: 8px 0 0;
    color: var(--muted);
    font: 0.78rem/1.65 var(--font-display);
  }
  .heading-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 10px;
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
  }
  .heading-icon :global(svg) {
    width: 20px;
    height: 20px;
  }
  @media (max-width: 760px) {
    .page-heading {
      gap: 12px;
    }
  }
</style>
