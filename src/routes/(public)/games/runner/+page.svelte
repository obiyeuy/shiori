<script lang="ts">
  import { onMount } from 'svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  import RunnerFox from '$lib/components/public/RunnerFox.svelte';
  import MoreGames from '$lib/components/public/games/MoreGames.svelte';
  import { createRunner, jumpRunner, stepRunner } from '$lib/games/runner';
  import { gameNumber } from '$lib/games/catalog';
  import '$lib/components/ui/tokens.css';
  let { data } = $props();
  let game = $state(createRunner());
  let best = $state(0);
  let paused = $state(false);
  let mounted = $state(false);
  let scene: HTMLButtonElement;
  let app: HTMLDivElement;
  const score = $derived(Math.floor(game.distance / 10));
  const stars = [
    { x: 8, y: 35 },
    { x: 18, y: 68 },
    { x: 30, y: 22 },
    { x: 43, y: 58 },
    { x: 57, y: 31 },
    { x: 66, y: 79 },
    { x: 83, y: 52 },
    { x: 93, y: 23 }
  ];
  function saveBest() {
    if (score <= best) return;
    best = score;
    try {
      localStorage.setItem('public-game-runner-best', String(best));
    } catch {
      /* optional local record */
    }
  }
  function activate() {
    if (!mounted) return;
    if (game.status === 'over') {
      game = createRunner(game.width);
      paused = false;
    }
    if (paused) {
      paused = false;
      return;
    }
    game = jumpRunner(game);
  }
  function togglePause() {
    if (game.status === 'running') paused = !paused;
  }
  function pauseForFocus() {
    if (game.status === 'running') paused = true;
  }
  function visibilityChanged() {
    if (document.hidden) pauseForFocus();
  }
  function keydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable="true"]'))
      return;
    if (event.key === 'Escape' || event.key.toLowerCase() === 'p') {
      event.preventDefault();
      togglePause();
      return;
    }
    if (![' ', 'ArrowUp', 'w', 'W'].includes(event.key)) return;
    if (event.key === ' ' && event.target instanceof HTMLElement && event.target.closest('button,a')) return;
    event.preventDefault();
    activate();
  }
  onMount(() => {
    mounted = true;
    const theme = data.identity?.publicTheme;
    document.documentElement.dataset.color = theme?.accent ?? 'purple';
    try {
      document.documentElement.dataset.theme = localStorage.getItem('theme') ?? theme?.mode ?? 'system';
      document.documentElement.style.setProperty(
        '--palette-hue',
        localStorage.getItem('color-hue') ?? String(theme?.hue ?? 275)
      );
      const stored = Number(localStorage.getItem('public-game-runner-best'));
      best = Number.isFinite(stored) ? Math.max(0, Math.floor(stored)) : 0;
    } catch {
      /* optional preferences */
    }
    const observer = new ResizeObserver(([entry]) => {
      game = { ...game, width: Math.max(340, entry.contentRect.width) };
    });
    observer.observe(scene);
    // A button clicked with a mouse or finger hands focus back, so Space keeps jumping
    // instead of pressing the pause button again.
    const release = (event: MouseEvent) => {
      if (event.detail > 0 && event.target instanceof Element) event.target.closest('button')?.blur();
    };
    app.addEventListener('click', release);
    let frame = 0,
      last = 0;
    function tick(time: number) {
      const elapsed = last ? (time - last) / 1000 : 0;
      last = time;
      if (!paused && game.status === 'running') {
        const next = stepRunner(game, elapsed);
        game = next;
        if (next.status === 'over') saveBest();
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      mounted = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      app.removeEventListener('click', release);
    };
  });
</script>

<svelte:window onkeydown={keydown} onblur={pauseForFocus} />
<svelte:document onvisibilitychange={visibilityChanged} />
<Metadata
  title="逐风 · 月夜跑酷"
  description="陪小狐狸跑过一段月光路。空格、方向键或轻触跳跃，越过障碍。"
  path="/games/runner"
/>
<div bind:this={app} class="runner-app">
  <header class="app-nav">
    <a href="/games"><span aria-hidden="true">←</span> 返回小游戏</a><span>PLAYROOM / {gameNumber('runner')}</span>
  </header>
  <main>
    <div class="runner-heading">
      <div>
        <p class="eyebrow">CHASE A LITTLE MOONLIGHT</p>
        <h1>逐风<span>Moonlit Run</span></h1>
        <p class="intro">不必赶路，只管向前。陪小狐狸跑过一段月光。</p>
      </div>
      <span class="edition" aria-hidden="true">ONE FOX.<br />ENDLESS NIGHT.</span>
    </div>
    <section class="runner-cabinet" aria-label="逐风跑酷">
      <div class="game-bar">
        <div class="scores">
          <span>本次旅程 <strong>{String(score).padStart(4, '0')}</strong></span><span
            >最远纪录 <strong>{String(best).padStart(4, '0')}</strong></span
          >
        </div>
        <button
          class="pause"
          type="button"
          disabled={game.status !== 'running'}
          onclick={togglePause}
          aria-label={paused ? '继续奔跑' : '暂停游戏'}
          ><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"
            >{#if paused}<path d="m7 4 9 6-9 6Z" />{:else}<path d="M6 4v12M14 4v12" />{/if}</svg
          >{paused ? '继续' : '暂停'}</button
        >
      </div>
      <button
        bind:this={scene}
        class="runner-scene"
        type="button"
        onclick={activate}
        disabled={!mounted}
        aria-label={game.status === 'ready'
          ? '开始逐风'
          : game.status === 'over'
            ? '重新奔跑'
            : paused
              ? '继续奔跑'
              : '轻触画面跳跃'}
      >
        <svg
          class="landscape"
          viewBox={`0 0 ${game.width} 300`}
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
        >
          <rect width={game.width} height="300" fill="#263d4b" />
          {#each stars as star}<circle
              cx={(game.width * star.x) / 100}
              cy={star.y}
              r={star.x % 3 === 0 ? 1.5 : 1}
              fill="#dddbc3"
              opacity=".65"
            />{/each}
          <circle cx={game.width * 0.78} cy="67" r="34" fill="#e9dcad" opacity=".05" /><circle
            cx={game.width * 0.78}
            cy="67"
            r="26"
            fill="#f2e3b9"
          /><circle cx={game.width * 0.78 + 9} cy="59" r="25" fill="#263d4b" />
          <g class="parallax" transform={`translate(${(-game.distance * 0.12) % game.width} 0)`}
            >{#each [0, 1, 2] as layer}<path
                d={`M${layer * game.width} 224 l${game.width * 0.16} -91 ${game.width * 0.15} 49 ${game.width * 0.24} -72 ${game.width * 0.25} 61 ${game.width * 0.2} -20 V300 H${layer * game.width}Z`}
                fill="#3c5563"
              /><path
                d={`M${layer * game.width} 244 q${game.width * 0.2} -98 ${game.width * 0.5} -38 t${game.width * 0.5} -13 V300 H${layer * game.width}Z`}
                fill="#587577"
              />{/each}</g
          >
          <g class="parallax" transform={`translate(${(-game.distance * 0.4) % 220} 0)`}
            >{#each Array.from({ length: Math.ceil(game.width / 220) + 2 }, (_, i) => i) as tree}<g
                transform={`translate(${tree * 220 + 145} 0)`}
                ><path
                  d="M0 237V136M-20 179l20-34 20 34M-25 204l25-40 25 40M-28 223 0 185l28 38"
                  stroke="#73908b"
                  stroke-width="2"
                  fill="#73908b"
                  opacity=".5"
                /></g
              >{/each}</g
          >
          <rect y="246" width={game.width} height="54" fill="#253f43" /><path
            d={`M0 246H${game.width}`}
            stroke="#a1b3a0"
            stroke-width="1.5"
          />
          {#each Array.from({ length: Math.ceil(game.width / 75) + 2 }, (_, i) => i) as tuft}<path
              d={`m${tuft * 75 - (game.distance % 75)} 266 12 -2 m21 17 7 -1`}
              stroke="#55736a"
              stroke-width="1.5"
            />{/each}
          <ellipse cx="92" cy="248" rx={22 - game.playerY / 12} ry="3" fill="#142b30" opacity=".5" />
          <g transform={`translate(36 ${184 - game.playerY})`}
            ><RunnerFox
              width={90}
              height={65}
              running={game.status === 'running' && !paused}
              airborne={game.playerY > 0}
            /></g
          >
          {#each game.obstacles as obstacle}<g transform={`translate(${obstacle.x} ${246 - obstacle.height})`}
              ><path
                d={`M0 ${obstacle.height} 3 9 ${obstacle.width * 0.4} 0 ${obstacle.width * 0.65} 7 ${obstacle.width} 4 ${obstacle.width + 2} ${obstacle.height}Z`}
                fill="#91aaa0"
              /><path
                d={`m${obstacle.width * 0.4} 0 2 ${obstacle.height}M3 9l${obstacle.width * 0.4} 9`}
                stroke="#c3cdb1"
                stroke-width="1.3"
              /></g
            >{/each}
        </svg>
        {#if game.status !== 'running' || paused}<span class="scene-overlay"
            ><span class="overlay-kicker"
              >{paused
                ? 'TAKE YOUR TIME'
                : game.status === 'over'
                  ? 'A LITTLE FURTHER NEXT TIME'
                  : 'THE NIGHT IS YOURS'}</span
            ><span class="overlay-title"
              >{paused
                ? '歇一会儿，再出发。'
                : game.status === 'over'
                  ? '风会等你，再跑一次。'
                  : '月光正好，出发吧。'}</span
            ><span class="overlay-action"
              >{paused ? '轻触继续' : game.status === 'over' ? '轻触重新开始' : '轻触开始 / 按空格'}</span
            ></span
          >{/if}
      </button>
      <div class="control-bar">
        <div class="keyboard-hint">
          <kbd>SPACE</kbd><span>/</span><kbd>↑</kbd><span>/</span><kbd>W</kbd><span>跳跃</span>
        </div>
        <span class="pause-hint">P / Esc 暂停</span><button
          class="jump-button"
          type="button"
          onclick={activate}
          disabled={!mounted}
          >{game.status === 'ready'
            ? '开始奔跑'
            : game.status === 'over'
              ? '再跑一次'
              : paused
                ? '继续旅程'
                : '跳跃'}<svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"><path d="M10 16V4m-5 5 5-5 5 5" /></svg
          ></button
        >
      </div>
    </section>
    <div class="field-notes">
      <p><span>01</span>轻轻一跃，越过路上的石头。</p>
      <p><span>02</span>跑得越远，风也会渐渐加快。</p>
      <p><span>03</span>最高纪录只留在你的浏览器里。</p>
    </div>
    <MoreGames slug="runner" />
    <p class="sr-only" role="status" aria-live="polite">
      {game.status === 'over'
        ? `旅程结束，得分 ${score}，最远纪录 ${best}`
        : paused
          ? '游戏已暂停'
          : game.status === 'ready'
            ? '游戏准备就绪'
            : '正在奔跑'}
    </p>
  </main>
  <footer>MADE FOR A LITTLE BREAK <span>·</span> 逐风</footer>
</div>

<style>
  .runner-app {
    min-height: 100dvh;
    background: var(--canvas);
    color: var(--text);
    padding: 22px 32px 30px;
    font-family: var(--font-display);
  }
  .app-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    max-width: 1080px;
    margin: auto;
  }
  .app-nav a {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    color: var(--focus);
    font-size: 0.8rem;
    text-decoration: none;
  }
  .app-nav > span {
    color: var(--muted);
    font: 0.58rem/1.5 var(--font-mono);
    letter-spacing: 0.12em;
  }
  main {
    max-width: 920px;
    margin: 42px auto 0;
  }
  .runner-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    margin-bottom: 28px;
  }
  .eyebrow {
    margin: 0 0 10px;
    color: var(--focus);
    font: 0.58rem/1.5 var(--font-mono);
    letter-spacing: 0.16em;
  }
  h1 {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 18px;
    margin: 0;
    font: 500 3rem/1.3 var(--font-display);
  }
  h1 span {
    font: 400 1.05rem/1.5 var(--font-accent);
    letter-spacing: -0.02em;
    color: var(--muted);
  }
  .intro {
    margin: 10px 0 0;
    color: var(--muted);
    font: 0.82rem/1.8 var(--font-display);
  }
  .edition {
    font: 0.57rem/1.8 var(--font-mono);
    letter-spacing: 0.08em;
    color: var(--muted);
    text-align: right;
  }
  .runner-cabinet {
    overflow: hidden;
    border: 1px solid var(--card-line);
    border-radius: 18px;
    background: var(--content-card);
    box-shadow: 0 12px 40px color-mix(in srgb, var(--text) 4%, transparent);
  }
  .game-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 16px 22px;
  }
  .scores {
    display: flex;
    gap: 30px;
  }
  .scores > span {
    display: grid;
    gap: 5px;
    color: var(--muted);
    font: 0.66rem/1.4 var(--font-display);
  }
  .scores strong {
    color: var(--text);
    font: 500 1.5rem/1 var(--font-accent);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.03em;
  }
  .pause {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 8px 11px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: transparent;
    color: var(--muted);
    font: 0.72rem/1.5 var(--font-display);
    cursor: pointer;
  }
  .pause svg,
  .jump-button svg {
    width: 18px;
    height: 18px;
  }
  .pause:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .runner-scene {
    position: relative;
    display: block;
    width: 100%;
    height: 300px;
    min-height: 300px;
    padding: 0;
    border: 0;
    border-radius: 0;
    overflow: hidden;
    background: #263d4b;
    cursor: pointer;
    touch-action: manipulation;
    color: #fff0d8;
    text-align: center;
    user-select: none;
  }
  .landscape {
    display: block;
    width: 100%;
    height: 100%;
  }
  .scene-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 14px;
    background: linear-gradient(transparent, #1d343bc4);
    pointer-events: none;
  }
  .overlay-kicker {
    font: 0.53rem/1.5 var(--font-mono);
    letter-spacing: 0.15em;
    color: #ddd8bd;
  }
  .overlay-title {
    font: 500 1.5rem/1.5 var(--font-display);
  }
  .overlay-action {
    padding: 9px 17px;
    border: 1px solid #e9e0c366;
    border-radius: 30px;
    background: #263d4b88;
    font: 0.73rem/1.5 var(--font-display);
  }
  .control-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    padding: 16px 22px;
  }
  .keyboard-hint {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font: 0.7rem/1.5 var(--font-display);
  }
  kbd {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    min-width: 25px;
    min-height: 25px;
    padding: 3px 6px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    font: 0.54rem/1 var(--font-mono);
    color: var(--text);
    background: var(--surface);
  }
  .pause-hint {
    margin-left: auto;
    color: var(--muted);
    font: 0.65rem/1.5 var(--font-display);
  }
  .jump-button {
    display: flex;
    align-items: center;
    gap: 24px;
    justify-content: space-between;
    min-height: 44px;
    min-width: 120px;
    padding: 10px 16px;
    border: 1px solid transparent;
    border-radius: 10px;
    background: var(--primary);
    color: var(--on-primary);
    font: 0.8rem/1.5 var(--font-display);
    cursor: pointer;
  }
  .jump-button:hover {
    background: var(--focus);
  }
  a:focus-visible,
  button:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
  }
  .runner-scene:focus-visible {
    outline: 3px solid #f2e3b9;
    outline-offset: -5px;
  }
  .field-notes {
    display: flex;
    gap: 20px;
    justify-content: space-between;
    margin-top: 22px;
  }
  .field-notes p {
    display: flex;
    gap: 8px;
    margin: 0;
    color: var(--muted);
    font: 0.7rem/1.8 var(--font-display);
  }
  .field-notes span {
    color: var(--focus);
    font: 0.54rem/2.4 var(--font-mono);
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin: 42px auto 0;
    color: var(--muted);
    font: 0.53rem/1.5 var(--font-mono);
    letter-spacing: 0.09em;
  }
  footer span {
    color: var(--focus);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
  }
  @media (max-width: 600px) {
    .runner-app {
      padding: 14px 16px 24px;
    }
    main {
      margin-top: 28px;
    }
    .runner-heading {
      margin-bottom: 22px;
    }
    h1 {
      font-size: 2.5rem;
      gap: 12px;
    }
    h1 span {
      font-size: 0.9rem;
    }
    .intro {
      font-size: 0.76rem;
    }
    .edition {
      display: none;
    }
    .game-bar {
      padding: 14px 16px;
    }
    .scores {
      gap: 24px;
    }
    .scores strong {
      font-size: 1.3rem;
    }
    .runner-scene {
      height: 280px;
      min-height: 280px;
    }
    .overlay-title {
      font-size: 1.25rem;
    }
    .overlay-kicker {
      font-size: 0.44rem;
    }
    .control-bar {
      gap: 12px;
      padding: 14px 16px;
    }
    .keyboard-hint {
      gap: 5px;
      font-size: 0.6rem;
    }
    .pause-hint {
      display: none;
    }
    .jump-button {
      min-width: 100px;
      gap: 12px;
    }
    .field-notes {
      display: grid;
      gap: 7px;
      margin-top: 18px;
    }
    footer {
      margin-top: 28px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .parallax {
      display: none;
    }
  }
</style>
