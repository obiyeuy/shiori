<script lang="ts">
  import type { Tally } from '$lib/games/kit';
  let { tally, draws = true }: { tally: Tally; draws?: boolean } = $props();
</script>

<span class="gk-stat"
  >战绩 <strong class="tally"
    >{tally.win}<small>胜</small>{tally.loss}<small>负</small>{#if draws}{tally.draw}<small>平</small>{/if}</strong
  ></span
>

<style>
  .tally {
    display: flex;
    align-items: baseline;
  }
  small {
    margin: 0 9px 0 3px;
    color: var(--muted);
    font: 0.66rem/1 var(--font-display);
  }
  small:last-child {
    margin-right: 0;
  }
</style>
