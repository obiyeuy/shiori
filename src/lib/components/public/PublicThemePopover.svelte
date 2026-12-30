<script lang="ts">
  import { onMount } from 'svelte';
  import { trapFocus } from '$lib/actions/trap-focus';
  import { optimizedImage, type ThemePack } from '$lib/theme/packs';
  import type { PublicPreferences } from './public-preferences.svelte';

  let {
    prefs,
    packs,
    activePack,
    onclose
  }: {
    prefs: PublicPreferences;
    /** Theme packs visitors may choose from; empty when the owner disabled switching. */
    packs: ThemePack[];
    activePack: ThemePack;
    onclose: () => void;
  } = $props();
  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    const trigger = dialog.parentElement!.getBoundingClientRect(),
      panel = dialog.getBoundingClientRect();
    dialog.style.left = Math.max(12, Math.min(innerWidth - panel.width - 12, trigger.right - panel.width)) + 'px';
    dialog.style.top = Math.max(12, Math.min(innerHeight - panel.height - 12, trigger.bottom + 12)) + 'px';
  });
</script>

<dialog
  id="theme-colors"
  aria-label="主题与配色"
  class="color-popover"
  bind:this={dialog}
  use:trapFocus
  {onclose}
  onclick={(event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
      dialog.close();
  }}
>
  {#if packs.length}
    <div class="pack-popover-head">
      <strong>切换二次元主题</strong>
      <span>{activePack.name}</span>
    </div>
    <div class="public-pack-grid">
      {#each packs as pack (pack.id)}
        <button
          type="button"
          class="public-pack-card"
          class:selected={pack.id === activePack.id}
          aria-pressed={pack.id === activePack.id}
          onclick={() => prefs.selectPack(pack)}
        >
          <span class="public-pack-thumb"
            ><img src={optimizedImage(pack.images.heroBanner, 120)} alt="" loading="lazy" /></span
          >
          <span class="public-pack-name">{pack.name}</span>
        </button>
      {/each}
    </div>
  {/if}
  <div class="hue-heading"><label for="theme-hue">主题颜色</label><output>{prefs.hue}°</output></div>
  <input
    id="theme-hue"
    class="hue-slider"
    type="range"
    min="0"
    max="360"
    step="1"
    value={prefs.hue}
    aria-label="主题色相"
    oninput={(e) => prefs.setHue(Number(e.currentTarget.value))}
  />
</dialog>

<style>
  .color-popover {
    position: fixed;
    inset: 70px 12px auto auto;
    margin: 0;
    width: min(320px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    overflow-y: auto;
    padding: 14px 16px;
    background: var(--surface-raised);
    color: var(--text);
    border: 1px solid var(--glass-border);
    border-radius: 18px;
    box-shadow: var(--shadow-md);
    z-index: 31;
    gap: 10px;
  }
  .color-popover[open] {
    display: grid;
  }
  .color-popover::backdrop {
    background: transparent;
  }
  .pack-popover-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.78rem;
  }
  .pack-popover-head span {
    color: var(--primary);
    font-size: 0.72rem;
    font-weight: 600;
  }
  .public-pack-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
    max-height: 196px;
    overflow-y: auto;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line);
  }
  .public-pack-card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-height: 0;
    padding: 4px;
    border: 1.5px solid var(--line);
    border-radius: 11px;
    background: var(--canvas);
    text-align: left;
    overflow: hidden;
  }
  .public-pack-card:hover {
    border-color: var(--primary);
    background: var(--soft);
  }
  .public-pack-card.selected {
    border-color: var(--primary);
    background: var(--primary-soft);
  }
  .public-pack-thumb {
    display: block;
    width: 100%;
    height: 62px;
    flex-shrink: 0;
    border-radius: 7px;
    overflow: hidden;
  }
  .public-pack-thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .public-pack-name {
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0 2px 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hue-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .hue-heading label {
    font-size: 0.8125rem;
    margin: 0 0 10px;
  }
  .hue-heading output {
    font-size: 0.6875rem;
    color: var(--primary);
  }
  .hue-slider {
    width: 100%;
    height: 16px;
    min-height: 16px;
    padding: 0;
    margin: 0 0 4px;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: linear-gradient(90deg, #ef6b7d, #edbd55, #8bcf7b, #59c8ca, #719ef0, #b47de5, #ef6b7d);
  }
  .hue-slider::-webkit-slider-thumb {
    appearance: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--surface-raised);
    border: 3px solid var(--primary);
  }
</style>
