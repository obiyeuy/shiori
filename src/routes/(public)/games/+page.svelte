<script lang="ts">
  import Metadata from '$lib/components/public/Metadata.svelte';
  import PageHeading from '$lib/components/public/PageHeading.svelte';
  import RunnerFox from '$lib/components/public/RunnerFox.svelte';
</script>

<Metadata title="小游戏" description="数字益智，或迎风奔跑。挑一款小游戏，给自己几分钟轻松时间。" path="/games" />
<main class="games-page">
  <PageHeading title="小游戏" eyebrow="A LITTLE PLAYROOM" icon="play" intro="挑一个喜欢的，给自己几分钟轻松时间。" />
  <ul class="game-directory" aria-label="小游戏入口">
    <li>
      <a class="game-card" href="/games/2048" aria-label="进入 2048">
        <div class="game-copy">
          <span class="game-kicker">01 / 数字益智</span>
          <h2>2048 <span aria-hidden="true">↗</span></h2>
          <p>让相同的数字相遇，离 2048 再近一步。</p>
          <span class="game-meta">方向键 / WASD / 滑动 <i>·</i> 自动存档</span>
        </div>
        <div class="game-cover number-cover" aria-hidden="true">
          <div class="number-tiles"><span>2</span><span>4</span><span>8</span><span>16</span></div>
          <small>ONE MORE MOVE</small>
        </div>
      </a>
    </li>
    <li>
      <a class="game-card" href="/games/runner" aria-label="进入 逐风">
        <div class="game-copy">
          <span class="game-kicker">02 / 无尽跑酷</span>
          <h2>逐风 <span aria-hidden="true">↗</span></h2>
          <p>一只小狐狸，一段月光路。起跳，越过下一道障碍。</p>
          <span class="game-meta">空格 / ↑ / 轻触跳跃 <i>·</i> 本地最高纪录</span>
        </div>
        <div class="game-cover runner-cover" aria-hidden="true">
          <svg viewBox="0 0 180 126" fill="none"
            ><circle cx="133" cy="30" r="16" fill="#f7e7b5" /><path
              d="M0 93 41 59 76 83 120 54 180 88v38H0Z"
              fill="#536677"
            /><path d="M0 105 53 82 93 105 144 82 180 100v26H0Z" fill="#829b9a" /><path
              d="M0 110h180"
              stroke="#b6c8ba"
            /><g transform="translate(40 40)"><RunnerFox width={100} height={72} /></g><path
              d="m24 28 2 2-2 2-2-2Z"
              fill="#dfd9bf"
            /></svg
          ><small>INTO THE MOONLIGHT</small>
        </div>
      </a>
    </li>
  </ul>
</main>

<style>
  .games-page {
    width: 100%;
    max-width: 1080px;
    margin: auto;
    min-width: 0;
    font-family: var(--font-display);
  }
  .game-directory {
    list-style: none;
    padding: 0;
    margin: 24px 0 0;
    display: grid;
    gap: 0;
  }
  .game-directory li {
    min-width: 0;
    border-top: 1px solid var(--line);
  }
  .game-directory li:last-child {
    border-bottom: 1px solid var(--line);
  }
  .game-card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 160px;
    align-items: center;
    gap: 24px;
    min-height: 166px;
    padding: 22px 0;
    color: var(--text);
    text-decoration: none;
  }
  .game-card:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
    border-radius: 10px;
  }
  .game-copy {
    min-width: 0;
  }
  .game-kicker {
    color: var(--focus);
    font: 0.65rem/1.5 var(--font-display);
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 8px 0;
    font: 600 1.5rem/1.3 var(--font-display);
  }
  h2 > span {
    color: var(--muted);
    font: 400 1rem/1 var(--font-accent);
    transition: transform 0.2s;
  }
  .game-card:hover h2 {
    color: var(--focus);
  }
  .game-card:hover h2 > span {
    transform: translate(2px, -2px);
  }
  .game-copy p {
    margin: 0;
    color: var(--muted);
    font: 0.8rem/1.7 var(--font-display);
  }
  .game-meta {
    display: block;
    margin-top: 10px;
    color: var(--muted);
    font: 0.64rem/1.6 var(--font-display);
  }
  .game-meta i {
    padding-inline: 7px;
    font-style: normal;
  }
  .game-cover {
    position: relative;
    height: 112px;
    overflow: hidden;
    border-radius: 10px;
  }
  .game-cover small {
    position: absolute;
    bottom: 8px;
    left: 10px;
    font: 0.4rem/1 var(--font-mono);
    letter-spacing: 0.08em;
  }
  .number-cover {
    display: grid;
    place-items: center;
    background: var(--soft);
    color: var(--focus);
    background-image: radial-gradient(color-mix(in srgb, var(--focus) 15%, transparent) 0.7px, transparent 0.7px);
    background-size: 10px 10px;
  }
  .number-tiles {
    display: grid;
    grid-template-columns: repeat(2, 34px);
    gap: 5px;
    transform: rotate(-12deg) translateY(-4px);
  }
  .number-tiles span {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--content-card);
    font: 600 1rem/1 var(--font-accent);
    box-shadow: 0 3px 4px color-mix(in srgb, var(--primary) 10%, transparent);
  }
  .number-tiles span:last-child {
    background: var(--primary);
    color: var(--on-primary);
    border-color: transparent;
  }
  .runner-cover {
    background: #304553;
    color: #f2e6cc;
  }
  .runner-cover svg {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .runner-cover small {
    text-shadow: 0 1px 3px #263846;
  }
  @media (max-width: 620px) {
    .game-card {
      grid-template-columns: minmax(0, 1fr) 106px;
      gap: 14px;
      padding: 19px 0;
      min-height: 158px;
    }
    .game-cover {
      height: 106px;
    }
    .game-copy p {
      font-size: 0.73rem;
    }
    .game-kicker {
      font-size: 0.6rem;
    }
    h2 {
      font-size: 1.3rem;
      margin: 7px 0;
    }
    .game-meta {
      font-size: 0.58rem;
      margin-top: 8px;
    }
    .game-meta i {
      padding-inline: 3px;
    }
    .game-cover small {
      font-size: 0.32rem;
      left: 7px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    h2 > span {
      transition: none;
    }
    .game-card:hover h2 > span {
      transform: none;
    }
  }
</style>
