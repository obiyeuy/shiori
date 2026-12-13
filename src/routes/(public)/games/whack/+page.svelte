<script lang="ts">
  import { onMount } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import { WHACK_HOLES, WHACK_SECONDS, createWhack, startWhack, stepWhack, whackHole } from '$lib/games/whack';
  import { ignoredKey, loadNumber, revealGame, saveNumber, startLoop } from '$lib/games/kit';

  const BEST_KEY = 'public-game-whack-best';
  const keys = ['q', 'w', 'e', 'a', 's', 'd', 'z', 'x', 'c'];
  let game = $state.raw(createWhack());
  let best = $state(0);
  let mounted = $state(false);
  let paused = $state(false);
  let cabinet: HTMLElement;
  const holes = $derived(
    Array.from({ length: WHACK_HOLES }, (_, hole) => game.moles.find((mole) => mole.hole === hole) ?? null)
  );

  function start() {
    if (!mounted) return;
    game = startWhack(game);
    paused = false;
    revealGame(cabinet);
  }
  function hit(hole: number) {
    if (!mounted || paused || game.status !== 'running') return;
    game = whackHole(game, hole);
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    const hole = /^[1-9]$/.test(key) ? Number(key) - 1 : keys.indexOf(key);
    if (hole >= 0) {
      event.preventDefault();
      if (!event.repeat) hit(hole);
    } else if ((key === ' ' || key === 'enter') && game.status !== 'running') {
      if (event.target instanceof HTMLElement && event.target.closest('button,a')) return;
      event.preventDefault();
      start();
    } else if ((key === 'p' || key === 'escape') && game.status === 'running') {
      event.preventDefault();
      paused = !paused;
    }
  }
  function pause() {
    if (game.status === 'running') paused = true;
  }

  onMount(() => {
    mounted = true;
    best = loadNumber(BEST_KEY);
    const stop = startLoop((seconds) => {
      if (paused || game.status !== 'running') return;
      game = stepWhack(game, seconds);
      if (game.status === 'over' && game.score > best) {
        best = game.score;
        saveNumber(BEST_KEY, best);
      }
    });
    return () => {
      mounted = false;
      stop();
    };
  });
</script>

<svelte:window onkeydown={keydown} onblur={pause} />
<svelte:document onvisibilitychange={() => document.hidden && pause()} />
<GameShell
  slug="whack"
  eyebrow="QUICK, BEFORE IT HIDES"
  intro="草地上有九个洞。三十秒里，看到地鼠冒头就敲下去。"
  notes={[
    '普通地鼠 10 分，金色地鼠 30 分，但它躲得更快。',
    '连续敲中 5 只以上，每只额外加 5 分。',
    '键盘上 QWE / ASD / ZXC 对应九个洞。'
  ]}
>
  <section bind:this={cabinet} class="gk-cabinet" aria-label="打地鼠">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">得分 <strong>{game.score}</strong></span>
        <span class="gk-stat">剩余 <strong>{Math.ceil(game.time)}<small> 秒</small></strong></span>
        <span class="gk-stat">连击 <strong>{game.combo}</strong></span>
        <span class="gk-stat">最高纪录 <strong>{best}</strong></span>
      </div>
      <div class="gk-actions">
        <button class="gk-btn" type="button" disabled={game.status !== 'running'} onclick={() => (paused = !paused)}
          >{paused ? '继续' : '暂停'}</button
        >
      </div>
    </div>
    <div class="timebar" aria-hidden="true"><i style={`transform:scaleX(${game.time / WHACK_SECONDS})`}></i></div>
    <div class="gk-stage">
      <div class="meadow">
        <div class="holes" role="group" aria-label="九个地洞">
          {#each holes as mole, hole (hole)}
            <button
              type="button"
              class="hole"
              class:up={!!mole && !mole.hit}
              class:hit={!!mole?.hit}
              class:gold={mole?.kind === 'gold'}
              aria-label={`第 ${hole + 1} 个洞${mole && !mole.hit ? '，有地鼠' : ''}`}
              onpointerdown={(event) => {
                if (event.isPrimary) hit(hole);
              }}
              onclick={(event) => {
                if (event.detail === 0) hit(hole);
              }}
            >
              <span class="window">
                <svg class="mole" viewBox="0 0 100 100" aria-hidden="true">
                  <path class="fur" d="M18 100V58C18 32 32 16 50 16s32 16 32 42v42Z" />
                  <path class="belly" d="M32 100V72c0-11 8-18 18-18s18 7 18 18v28Z" />
                  <g class="eyes-open">
                    <circle cx="39" cy="44" r="4.6" /><circle cx="61" cy="44" r="4.6" />
                    <circle class="glint" cx="40.6" cy="42.4" r="1.4" /><circle
                      class="glint"
                      cx="62.6"
                      cy="42.4"
                      r="1.4"
                    />
                  </g>
                  <g class="eyes-shut"><path d="m35 40 8 5-8 4M65 40l-8 5 8 4" /></g>
                  <ellipse class="nose" cx="50" cy="54" rx="6" ry="4.5" />
                  <path class="teeth" d="M46 60h8v5c0 1.5-1 2.5-2.5 2.5h-3C47 67.5 46 66.5 46 65Z" />
                  <path class="whisker" d="M30 52h-13M30 57l-12 3M70 52h13M70 57l12 3" />
                </svg>
                {#if mole?.hit}<span class="bonk">{mole.kind === 'gold' ? '+30' : '+10'}</span>{/if}
              </span>
              <span class="mound"></span>
              <kbd>{keys[hole].toUpperCase()}</kbd>
            </button>
          {/each}
        </div>
        {#if game.status === 'ready'}
          <GameOverlay kicker="30 SECONDS" title="地鼠们准备好了。" detail="点击冒头的地鼠，或用键盘 QWE / ASD / ZXC。">
            <button class="gk-btn primary" type="button" onclick={start}>开始</button>
          </GameOverlay>
        {:else if paused}
          <GameOverlay kicker="PAUSED" title="地鼠也歇一会儿。">
            <button class="gk-btn primary" type="button" onclick={() => (paused = false)}>继续</button>
          </GameOverlay>
        {:else if game.status === 'over'}
          <GameOverlay
            kicker="TIME'S UP"
            title={`得分 ${game.score}${game.score >= best && game.score > 0 ? '，新纪录！' : ''}`}
            detail={`敲中 ${game.hits} 只，溜走 ${game.escaped} 只，最长连击 ${game.bestCombo}`}
          >
            <button class="gk-btn primary" type="button" onclick={start}>再来一局</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
  </section>
  <p class="sr-only" role="status" aria-live="polite">{game.status === 'over' ? `时间到，得分 ${game.score}` : ''}</p>
</GameShell>

<style>
  .gk-stat small {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .timebar {
    height: 4px;
    background: var(--line);
  }
  .timebar i {
    display: block;
    height: 100%;
    background: var(--primary);
    transform-origin: left;
  }
  .meadow {
    position: relative;
    width: min(100%, 520px, max(280px, calc(100dvh - 380px)));
    padding: 18px;
    border-radius: 18px;
    background:
      radial-gradient(circle at 20% 15%, rgb(255 255 255 / 0.18), transparent 40%), linear-gradient(#8fc27a, #6da45e);
  }
  .holes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: clamp(8px, 3vw, 18px);
  }
  .hole {
    position: relative;
    display: block;
    aspect-ratio: 1;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 16px;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
  }
  .hole:hover {
    background: transparent;
  }
  .hole:focus-visible {
    outline: 3px solid #fff7d6;
    outline-offset: 2px;
  }
  .window {
    position: absolute;
    left: 12%;
    right: 12%;
    top: 4%;
    bottom: 26%;
    overflow: hidden;
    border-radius: 0 0 40% 40% / 0 0 30% 30%;
  }
  .mole {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 100%;
    transform: translateY(105%);
    transition: transform 0.12s ease-out;
  }
  .up .mole {
    transform: translateY(8%);
  }
  .hit .mole {
    transform: translateY(26%);
    transition-duration: 0.06s;
  }
  .fur {
    fill: #8b5e3c;
  }
  .belly {
    fill: #c99a6b;
  }
  .gold .fur {
    fill: #e2a93a;
  }
  .gold .belly {
    fill: #f6d886;
  }
  .eyes-open circle {
    fill: #2a1d16;
  }
  .eyes-open .glint {
    fill: #fff;
  }
  .eyes-shut path {
    fill: none;
    stroke: #2a1d16;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .eyes-shut,
  .hit .eyes-open {
    display: none;
  }
  .hit .eyes-shut {
    display: inline;
  }
  .nose {
    fill: #e58a8a;
  }
  .teeth {
    fill: #fffaf0;
  }
  .whisker {
    stroke: #3b2a20;
    stroke-width: 1.4;
    stroke-linecap: round;
    opacity: 0.6;
  }
  .bonk {
    position: absolute;
    top: 6%;
    left: 50%;
    transform: translateX(-50%);
    color: #fffbe8;
    font: 700 clamp(0.8rem, 3.6vw, 1.1rem) / 1 var(--font-accent);
    text-shadow: 0 1px 2px rgb(0 0 0 / 0.4);
  }
  .mound {
    position: absolute;
    left: 6%;
    right: 6%;
    bottom: 12%;
    height: 22%;
    border-radius: 50%;
    background: radial-gradient(ellipse at 50% 30%, #3d2a1e 0 48%, #6b4a33 50% 100%);
    box-shadow: 0 4px 0 rgb(0 0 0 / 0.12);
  }
  .hole kbd {
    position: absolute;
    right: 6%;
    bottom: 2%;
    min-width: 20px;
    min-height: 20px;
    padding: 2px 4px;
    opacity: 0.75;
  }
  @media (max-width: 600px) {
    .meadow {
      padding: 10px;
    }
    .hole kbd {
      display: none;
    }
  }
</style>
