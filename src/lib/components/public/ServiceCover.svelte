<script lang="ts">
  import ServiceMark from './ServiceMark.svelte';
  let { name, category }: { name: string; category: string } = $props();
</script>

<div class="service-cover" aria-hidden="true">
  <span class="cover-orbit orbit-one"></span><span class="cover-orbit orbit-two"></span>
  <svg
    class="cover-art"
    viewBox="0 0 100 120"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {#if category === '音乐'}
      <circle cx="53" cy="57" r="31" class="art-fill" /><circle cx="53" cy="57" r="23" /><circle
        cx="53"
        cy="57"
        r="15"
      /><circle cx="53" cy="57" r="5" class="art-solid" /><path d="M27 31v26M22 37v14M78 72v20M84 77v10" />
    {:else if category === '运维'}
      <path d="m18 38 34-18 34 18-34 18z" class="art-fill" /><path
        d="m18 38 34 18v42L18 80zM52 56l34-18v42L52 98M35 48l34-18M35 48v19"
      /><path d="m61 70 15-8m-15 18 15-8" />
    {:else if category === '邮件'}
      <rect x="17" y="34" width="68" height="46" rx="8" transform="rotate(-12 51 57)" class="art-fill" /><path
        d="m17 41 37 18 29-30M21 80l19-25m19-4 25 15M21 91h35M13 98h23"
      />
    {:else if category === '文献'}
      <path d="M51 37c-14-10-26-9-35-6v55c14-5 24-3 35 4 11-7 21-9 35-4V31c-9-3-21-4-35 6z" class="art-fill" /><path
        d="M51 37v53M25 44l15 3M25 54l15 3M25 64l15 3m22-20 15-3m-15 13 15-3m-15 13 15-3"
      />
    {:else if category === '订单'}
      <path d="M25 20h51v79l-9-5-8 5-9-5-8 5-8-5-9 5z" class="art-fill" /><path
        d="M36 39h29M36 50h18M36 64h8m12 0h9M36 76h8m12 0h9"
      />
    {:else}
      <path d="m50 20 31 18v36L50 92 19 74V38z" class="art-fill" /><path
        d="m19 38 31 18 31-18M50 56v36M35 29l31 18M35 83V47l31-18"
      /><circle cx="50" cy="56" r="7" class="art-solid" />
    {/if}
  </svg>
  <div class="cover-mark"><ServiceMark {name} {category} /></div>
  <span class="cover-caption"
    >{category === '音乐'
      ? 'SOUND'
      : category === '运维'
        ? 'SYSTEM'
        : category === '邮件'
          ? 'INBOX'
          : category === '文献'
            ? 'READ'
            : category === '订单'
              ? 'ORDER'
              : 'CREATE'}</span
  >
</div>

<style>
  .service-cover {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    align-self: stretch;
    min-width: 0;
    overflow: hidden;
    background: var(--app-tint);
    color: var(--app-ink);
    isolation: isolate;
  }
  .service-cover::before {
    content: '';
    position: absolute;
    inset: 0;
    background-image: radial-gradient(currentColor 0.65px, transparent 0.65px);
    background-size: 10px 10px;
    opacity: 0.1;
  }
  .cover-orbit {
    position: absolute;
    border: 1px solid currentColor;
    border-radius: 50%;
    opacity: 0.12;
    pointer-events: none;
  }
  .orbit-one {
    width: 145px;
    height: 145px;
    left: -75px;
    top: -65px;
  }
  .orbit-two {
    width: 120px;
    height: 120px;
    right: -70px;
    bottom: -50px;
  }
  .cover-art {
    width: 100%;
    max-width: 110px;
    opacity: 0.8;
    transform: translateY(3px);
  }
  .art-fill {
    fill: color-mix(in srgb, var(--app-ink) 7%, var(--app-tint));
  }
  .art-solid {
    fill: var(--app-ink);
    stroke: var(--app-tint);
  }
  .cover-mark {
    position: absolute;
    top: 10px;
    left: 10px;
  }
  .cover-mark :global(.app-mark) {
    width: 27px;
    height: 27px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--content-card) 65%, var(--app-tint));
    box-shadow: none;
  }
  .cover-mark :global(.app-mark::after) {
    display: none;
  }
  .cover-mark :global(.app-mark > span) {
    font-size: 0.66rem;
  }
  .cover-caption {
    position: absolute;
    bottom: 10px;
    left: 12px;
    font: 0.44rem/1.5 var(--font-mono);
    letter-spacing: 0.13em;
    opacity: 0.8;
  }
</style>
