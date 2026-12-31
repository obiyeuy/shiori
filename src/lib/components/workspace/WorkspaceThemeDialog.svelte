<script lang="ts">
  // Command-bar theme controls: the pack/appearance popover and the quick light/dark cycle button.
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import { trapFocus } from '$lib/actions/trap-focus';
  import { FONT_OPTIONS, THEME_OPTIONS } from '$lib/theme/display-preferences';
  import { WORKSPACE_BACKDROP_OPTIONS, optimizedImage } from '$lib/theme/packs';
  import type { WorkspacePreferences } from './workspace-preferences.svelte';

  let { prefs }: { prefs: WorkspacePreferences } = $props();

  let open = $state(false);
  let dialog: HTMLDialogElement | undefined = $state();
  let triggerButton: HTMLButtonElement | undefined = $state();

  function toggle() {
    if (!dialog || !triggerButton) return;
    if (dialog.open) {
      dialog.close();
      return;
    }
    dialog.showModal();
    open = true;
    const trigger = triggerButton.getBoundingClientRect(),
      panel = dialog.getBoundingClientRect();
    dialog.style.left = Math.max(16, Math.min(innerWidth - panel.width - 16, trigger.right - panel.width)) + 'px';
    dialog.style.top = Math.max(16, Math.min(innerHeight - panel.height - 16, trigger.bottom + 10)) + 'px';
  }
  function closeAndFocus() {
    open = false;
    triggerButton?.focus();
  }
</script>

<div class="workspace-theme-menu">
  <button
    bind:this={triggerButton}
    class="command-pill theme-trigger"
    type="button"
    aria-expanded={open}
    aria-controls="workspace-theme-popover"
    aria-haspopup="dialog"
    onclick={toggle}
  >
    <span class="theme-swatch" aria-hidden="true"></span>
    <span>{prefs.activePack.name}</span>
    <NavIcon name="palette" />
  </button>

  <dialog
    id="workspace-theme-popover"
    class="theme-popover"
    aria-label="切换工作台主题与外观"
    bind:this={dialog}
    use:trapFocus
    onclose={closeAndFocus}
    onclick={(event) => {
      if (event.target !== dialog || !dialog) return;
      const box = dialog.getBoundingClientRect();
      if (
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom
      )
        dialog.close();
    }}
  >
    <div class="popover-head">
      <div>
        <strong>二次元主题切换</strong>
        <p>一键更换背景插画与主题配色</p>
      </div>
      <a href="/workspace/appearance" onclick={() => dialog?.close()}>自定义管理 →</a>
    </div>

    <div class="pack-grid">
      {#each prefs.packs as pack (pack.id)}
        <button
          type="button"
          class="pack-card"
          class:selected={pack.id === prefs.activePack.id}
          aria-pressed={pack.id === prefs.activePack.id}
          onclick={() => prefs.selectPack(pack)}
        >
          <span class="pack-thumb">
            <img src={optimizedImage(pack.images.workspaceBg, 120)} alt="" loading="lazy" />
          </span>
          <span class="pack-meta">
            <strong>{pack.name}</strong>
            <small>{pack.tagline}</small>
          </span>
        </button>
      {/each}
    </div>

    <div class="popover-row">
      <span class="popover-label">背景氛围</span>
      <div class="segmented" role="group" aria-label="背景氛围强度">
        {#each WORKSPACE_BACKDROP_OPTIONS as opt (opt.value)}
          <button
            type="button"
            class:active={prefs.backdropStrength === opt.value}
            aria-pressed={prefs.backdropStrength === opt.value}
            onclick={() => prefs.setBackdropStrength(opt.value)}
          >
            {opt.label}
          </button>
        {/each}
      </div>
    </div>

    <div class="popover-row">
      <span class="popover-label">明暗模式</span>
      <div class="segmented" role="group" aria-label="明暗模式">
        {#each THEME_OPTIONS as opt (opt.value)}
          <button
            type="button"
            class:active={prefs.theme === opt.value}
            aria-pressed={prefs.theme === opt.value}
            onclick={() => prefs.setTheme(opt.value)}
          >
            {opt.label}
          </button>
        {/each}
      </div>
    </div>

    <div class="popover-row">
      <span class="popover-label">文字大小</span>
      <div class="segmented" role="group" aria-label="文字大小">
        {#each FONT_OPTIONS as opt (opt.value)}
          <button
            type="button"
            class:active={prefs.fontSize === opt.value}
            aria-pressed={prefs.fontSize === opt.value}
            onclick={() => prefs.setFontSize(opt.value)}
          >
            {opt.label}
          </button>
        {/each}
      </div>
    </div>

    <div class="popover-hue">
      <div>
        <label for="workspace-hue">微调主题色相</label>
        <output>{prefs.hue}°</output>
      </div>
      <input
        id="workspace-hue"
        type="range"
        min="0"
        max="360"
        step="1"
        value={prefs.hue}
        aria-label="主题色相"
        oninput={(event) => prefs.setHue(Number(event.currentTarget.value))}
      />
    </div>
  </dialog>
</div>

<button
  class="command-pill icon-pill"
  type="button"
  aria-label={prefs.themeHint}
  title={prefs.themeHint}
  onclick={() => prefs.cycleTheme()}
>
  <NavIcon name={prefs.currentTheme.icon} />
</button>

<style>
  .command-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    padding: 4px 10px;
    border: 1px solid var(--glass-line);
    border-radius: 9px;
    background: var(--glass-bg-subtle);
    color: var(--text);
    font-size: 12.5px;
    font-weight: 500;
    white-space: nowrap;
  }

  .command-pill:hover,
  .command-pill[aria-expanded='true'] {
    background: var(--primary-soft);
    border-color: color-mix(in srgb, var(--primary) 34%, transparent);
    color: var(--focus);
  }

  .icon-pill {
    padding-inline: 8px;
  }

  .theme-swatch {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--primary);
    box-shadow: 0 0 0 2px var(--primary-soft);
  }

  /* One-Click Theme Switcher Popover */
  .workspace-theme-menu {
    position: relative;
  }

  .theme-popover {
    position: fixed;
    inset: 60px 16px auto auto;
    margin: 0;
    z-index: 40;
    width: min(370px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 16px;
    border: 1px solid var(--glass-border);
    border-radius: 20px;
    background: var(--surface-raised);
    box-shadow: var(--shadow-md);
    color: var(--text);
    gap: 14px;
  }

  .theme-popover[open] {
    display: grid;
  }
  .theme-popover::backdrop {
    background: transparent;
  }

  .popover-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .popover-head strong {
    display: block;
    font-size: 0.94rem;
  }

  .popover-head p {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 0.76rem;
  }

  .popover-head a {
    font-size: 0.76rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }

  .pack-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    max-height: 224px;
    overflow-y: auto;
  }

  .pack-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    padding: 6px;
    border: 1.5px solid var(--line);
    border-radius: 13px;
    background: var(--canvas);
    text-align: left;
    overflow: hidden;
  }

  .pack-card:hover {
    border-color: var(--primary);
    background: var(--soft);
  }

  .pack-card.selected {
    border-color: var(--primary);
    background: var(--primary-soft);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 18%, transparent);
  }

  .pack-thumb {
    display: block;
    width: 100%;
    height: 74px;
    flex-shrink: 0;
    border-radius: 8px;
    overflow: hidden;
    background: var(--soft);
  }

  .pack-thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pack-meta {
    display: grid;
    gap: 1px;
    padding: 0 2px 2px;
  }

  .pack-meta strong {
    font-size: 0.8rem;
    line-height: 1.3;
  }

  .pack-meta small {
    font-size: 0.68rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .popover-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .popover-label {
    font-size: 0.78rem;
    color: var(--muted);
    white-space: nowrap;
  }

  .segmented {
    display: inline-flex;
    padding: 3px;
    border-radius: 11px;
    background: var(--soft);
    gap: 2px;
  }

  .segmented button {
    min-height: 30px;
    padding: 4px 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 500;
  }

  .segmented button:hover {
    color: var(--text);
    background: transparent;
  }

  .segmented button.active {
    background: var(--surface-raised);
    color: var(--focus);
    font-weight: 700;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  }

  .popover-hue {
    display: grid;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }

  .popover-hue > div {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .popover-hue label {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted);
  }

  .popover-hue output {
    font: 600 0.74rem/1 var(--font-mono);
    color: var(--primary);
  }

  .popover-hue input {
    width: 100%;
    height: 12px;
    min-height: 12px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: linear-gradient(90deg, #ef6b7d, #edbd55, #8bcf7b, #59c8ca, #719ef0, #b47de5, #ef6b7d);
  }

  .popover-hue input::-webkit-slider-thumb {
    appearance: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid var(--primary);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  }

  @media (max-width: 560px) {
    .pack-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
