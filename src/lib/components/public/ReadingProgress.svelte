<script lang="ts">
  import { subscribeReadingProgress } from './reading-progress';
  let { contentId }: { contentId: string } = $props();
  let host: HTMLDivElement;
  let progress = $state<number | null>(null);
  $effect(() => {
    void contentId;
    if (!host) return;
    return subscribeReadingProgress(host, (value) => {
      progress = value;
    });
  });
</script>

<div
  bind:this={host}
  class="reading-progress"
  role="progressbar"
  aria-label="文章阅读进度"
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={progress ?? 0}
>
  <span style:transform={`scaleX(${(progress ?? 0) / 100})`}></span>
</div>

<style>
  .reading-progress {
    position: fixed;
    inset: 0 0 auto;
    height: 3px;
    z-index: 60;
    pointer-events: none;
  }
  span {
    display: block;
    height: 100%;
    background: var(--primary);
    transform-origin: left;
    transition: transform 120ms linear;
  }
  @media (prefers-reduced-motion: reduce) {
    span {
      transition: none;
    }
  }
</style>
