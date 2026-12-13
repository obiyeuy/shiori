<script lang="ts">
  import type { PublicType } from '$lib/content/public';
  let { type }: { type: PublicType } = $props();
</script>

<svg viewBox="0 0 104 104" fill="none" aria-hidden="true" focusable="false">
  {#if type === 'moment'}
    <rect class="wash" x="23" y="18" width="65" height="50" rx="9" transform="rotate(5 55 43)" />
    <path class="paper" d="M20 28h57a8 8 0 0 1 8 8v35a8 8 0 0 1-8 8H43L28 90l2-11H20a8 8 0 0 1-8-8V36a8 8 0 0 1 8-8Z" />
    <path class="ink" d="M31 50h9v10h-9V49c0-5 3-8 7-9 M51 50h9v10h-9V49c0-5 3-8 7-9" />
    <path class="rule" d="M31 69h29" />
  {:else if type === 'note'}
    <path class="wash" d="M26 16h54a6 6 0 0 1 6 6v60H26Z" transform="rotate(5 56 49)" />
    <path class="paper" d="M23 24h51a6 6 0 0 1 6 6v39L61 88H23a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6Z" />
    <path class="fold" d="M61 88V73a4 4 0 0 1 4-4h15L61 88Z" />
    <rect class="tape" x="38" y="17" width="24" height="14" rx="2" transform="rotate(-5 50 24)" />
    <path class="ink" d="M30 44h26" /><path class="rule" d="M30 55h34 M30 65h21" />
  {:else if type === 'project'}
    <rect class="wash" x="22" y="16" width="64" height="72" rx="8" transform="rotate(5 54 52)" />
    <rect class="paper" x="15" y="23" width="64" height="65" rx="8" />
    <path class="rule" d="M15 37h64 M25 30h2 M32 30h2" />
    <rect class="fold" x="26" y="47" width="17" height="14" rx="3" /><rect
      class="fold"
      x="51"
      y="47"
      width="17"
      height="14"
      rx="3"
    />
    <path class="ink" d="M34 65v8h26v-8" />
  {:else if type === 'tool'}
    <rect class="wash" x="21" y="17" width="65" height="69" rx="8" transform="rotate(5 53 52)" />
    <rect class="paper" x="15" y="23" width="64" height="65" rx="8" />
    <path class="rule" d="M28 42h38 M28 57h38 M28 72h38" />
    <rect class="fold" x="36" y="38" width="8" height="8" rx="2" /><rect
      class="fold"
      x="53"
      y="53"
      width="8"
      height="8"
      rx="2"
    /><rect class="fold" x="31" y="68" width="8" height="8" rx="2" />
  {:else}
    <rect class="wash" x="26" y="15" width="56" height="72" rx="7" transform="rotate(6 54 51)" />
    <path class="paper" d="M21 24h39l18 18v40a7 7 0 0 1-7 7H21a7 7 0 0 1-7-7V31a7 7 0 0 1 7-7Z" />
    <path class="fold" d="M60 24v14a4 4 0 0 0 4 4h14L60 24Z" />
    <path class="ink" d="M28 46h17" /><path class="rule" d="M28 58h35 M28 68h35 M28 78h23" />
  {/if}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
    color: var(--primary);
    overflow: visible;
  }
  .wash {
    fill: color-mix(in srgb, var(--primary) 7%, transparent);
  }
  .paper {
    fill: color-mix(in srgb, var(--primary) 11%, var(--content-card));
    stroke: color-mix(in srgb, var(--primary) 23%, transparent);
    stroke-width: 1.2;
    stroke-linejoin: round;
  }
  .fold {
    fill: color-mix(in srgb, var(--primary) 23%, var(--content-card));
  }
  .tape {
    fill: color-mix(in srgb, var(--primary) 28%, var(--content-card));
  }
  .ink {
    stroke: currentColor;
    stroke-width: 2.3;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.72;
  }
  .rule {
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.32;
  }
</style>
