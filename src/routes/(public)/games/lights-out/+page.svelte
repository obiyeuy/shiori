<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import { createLights, lightsHint, pressLight, type LightsState } from '$lib/games/lights-out';
  import { ignoredKey, loadNumber, saveNumber } from '$lib/games/kit';

  const LEVEL_KEY = 'public-game-lights-level';
  const BEST_KEY = 'public-game-lights-best';
  const SIZE = 5;
  let game = $state.raw<LightsState>({
    size: SIZE,
    lights: Array(SIZE * SIZE).fill(false),
    solution: Array(SIZE * SIZE).fill(false),
    level: 1,
    moves: 0,
    hints: 0,
    status: 'playing'
  });
  let initial = $state.raw<LightsState | null>(null);
  let hinted = $state(-1);
  let best = $state(0);
  let focus = $state(12);
  let grid: HTMLDivElement;
  const lit = $derived(game.lights.filter(Boolean).length);

  function load(level: number) {
    game = createLights(level);
    initial = game;
    hinted = -1;
    saveNumber(LEVEL_KEY, level);
  }
  function press(index: number) {
    focus = index;
    if (game.status === 'won') return;
    game = pressLight(game, index);
    hinted = -1;
    if (game.status === 'won' && game.level > best) {
      best = game.level;
      saveNumber(BEST_KEY, best);
    }
  }
  function hint() {
    hinted = lightsHint(game);
    if (hinted >= 0) game = { ...game, hints: game.hints + 1 };
  }
  function restart() {
    if (initial) game = initial;
    hinted = -1;
  }
  async function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const steps: { [key: string]: number } = { arrowleft: -1, arrowright: 1, arrowup: -SIZE, arrowdown: SIZE };
    const step = steps[event.key.toLowerCase()];
    if (step === undefined) return;
    event.preventDefault();
    const x = focus % SIZE;
    if ((step === -1 && x === 0) || (step === 1 && x === SIZE - 1) || focus + step < 0 || focus + step >= SIZE * SIZE)
      return;
    focus += step;
    await tick();
    grid?.querySelector<HTMLButtonElement>(`[data-index="${focus}"]`)?.focus();
  }

  onMount(() => {
    best = loadNumber(BEST_KEY);
    load(Math.max(1, Math.floor(loadNumber(LEVEL_KEY, 1))));
  });
</script>

<GameShell
  slug="lights-out"
  eyebrow="SWITCH THEM ALL OFF"
  intro="按下一盏灯，它和上下左右的邻居都会切换开关。把整片灯光熄灭。"
  notes={[
    '同一盏灯按两次等于没按，顺序并不重要。',
    '每一关都由随机按键生成，一定有解。',
    '卡住了可以用提示，它会指出下一盏该按的灯。'
  ]}
>
  <section class="gk-cabinet" aria-label="熄灯">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">关卡 <strong>{game.level}</strong></span>
        <span class="gk-stat">步数 <strong>{game.moves}</strong></span>
        <span class="gk-stat">亮着 <strong>{lit}</strong></span>
        <span class="gk-stat">最高关卡 <strong>{best || '--'}</strong></span>
      </div>
      <div class="gk-actions">
        <button class="gk-btn" type="button" disabled={game.status === 'won'} onclick={hint}>提示</button>
        <button class="gk-btn" type="button" onclick={restart}>重置本关</button>
      </div>
    </div>
    <div class="gk-stage night">
      <div class="lamp-board">
        <div bind:this={grid} class="lamps" role="grid" tabindex="-1" aria-label="五乘五灯阵" onkeydown={keydown}>
          {#each Array.from({ length: SIZE }, (_, row) => row) as row (row)}
            <div class="row" role="row">
              {#each Array.from({ length: SIZE }, (_, col) => row * SIZE + col) as index (index)}
                <button
                  type="button"
                  role="gridcell"
                  class="lamp"
                  class:on={game.lights[index]}
                  class:hinted={index === hinted}
                  data-index={index}
                  tabindex={index === focus ? 0 : -1}
                  aria-label={`第 ${row + 1} 行第 ${(index % SIZE) + 1} 列，${game.lights[index] ? '亮' : '灭'}`}
                  onclick={() => press(index)}><span></span></button
                >
              {/each}
            </div>
          {/each}
        </div>
        {#if game.status === 'won'}
          <GameOverlay
            kicker="LIGHTS OFF"
            title={`第 ${game.level} 关完成`}
            detail={`${game.moves} 步${game.hints ? `，用了 ${game.hints} 次提示` : ''}`}
          >
            <button class="gk-btn primary" type="button" onclick={() => load(game.level + 1)}>下一关</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
    <div class="gk-bar">
      <p class="gk-status">点击灯泡，方向键移动，回车按下。</p>
      {#if game.level > 1}<button class="gk-btn" type="button" onclick={() => load(1)}>回到第一关</button>{/if}
    </div>
  </section>
</GameShell>

<style>
  .night {
    background:
      radial-gradient(circle at 50% 0, oklch(36% 0.05 var(--palette-hue)), transparent 70%),
      oklch(21% 0.03 var(--palette-hue));
  }
  .lamp-board {
    position: relative;
    width: min(100%, 420px);
    border-radius: 18px;
    overflow: hidden;
  }
  .lamps {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: clamp(8px, 2.6vw, 16px);
    padding: clamp(12px, 3vw, 20px);
  }
  .row {
    display: contents;
  }
  .lamp {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
  }
  .lamp:hover {
    background: transparent;
  }
  .lamp span {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: radial-gradient(
      circle at 35% 30%,
      oklch(40% 0.03 var(--palette-hue)),
      oklch(27% 0.03 var(--palette-hue))
    );
    box-shadow:
      inset 0 2px 4px rgb(0 0 0 / 0.45),
      0 1px 0 rgb(255 255 255 / 0.06);
    transition:
      background 0.18s,
      box-shadow 0.18s;
  }
  .lamp.on span {
    background: radial-gradient(circle at 38% 32%, #fffbe6, #ffd36a 45%, #f0a93a);
    box-shadow:
      0 0 18px rgb(255 205 100 / 0.55),
      0 0 4px rgb(255 240 200 / 0.9);
  }
  .lamp.hinted span {
    outline: 3px dashed oklch(85% 0.12 var(--palette-hue));
    outline-offset: 4px;
  }
  .lamp:focus-visible {
    outline: none;
  }
  .lamp:focus-visible span {
    outline: 3px solid #fff3c4;
    outline-offset: 3px;
  }
</style>
