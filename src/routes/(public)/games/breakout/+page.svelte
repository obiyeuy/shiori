<script lang="ts">
  import { onMount } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import {
    BALL_RADIUS,
    BREAKOUT_HEIGHT,
    BREAKOUT_WIDTH,
    PADDLE_HEIGHT,
    PADDLE_Y,
    createBreakout,
    launchBall,
    movePaddle,
    nextBreakoutLevel,
    stepBreakout,
    type BreakoutState
  } from '$lib/games/breakout';
  import { ignoredKey, loadNumber, revealGame, saveNumber, startLoop } from '$lib/games/kit';

  const BEST_KEY = 'public-game-breakout-best';
  let game = $state.raw<BreakoutState>(createBreakout());
  let paused = $state(false);
  let best = $state(0);
  let mounted = $state(false);
  let field: SVGSVGElement;
  let cabinet: HTMLElement;
  const held = new Set<string>();
  const waiting = $derived(game.status === 'ready' || game.status === 'serve');

  function record() {
    if (game.score > best) {
      best = game.score;
      saveNumber(BEST_KEY, best);
    }
  }
  function primaryAction() {
    if (!mounted) return;
    if (game.status === 'over') restart();
    else if (game.status === 'cleared') game = nextBreakoutLevel(game);
    else if (paused) paused = false;
    else if (waiting) {
      if (game.status === 'ready') revealGame(cabinet);
      game = launchBall(game);
    } else paused = true;
  }
  function restart() {
    game = createBreakout();
    paused = false;
  }
  function pointerX(event: PointerEvent) {
    const box = field.getBoundingClientRect();
    return ((event.clientX - box.left) / box.width) * BREAKOUT_WIDTH;
  }
  function pointerMove(event: PointerEvent) {
    if (!mounted || paused) return;
    game = movePaddle(game, pointerX(event));
  }
  function pointerDown(event: PointerEvent) {
    if (!mounted || paused || !event.isPrimary) return;
    // Keep steering when a finger slides past the edge of the field.
    if (event.pointerType !== 'mouse') field.setPointerCapture(event.pointerId);
    game = movePaddle(game, pointerX(event));
    if (game.status === 'ready') revealGame(cabinet);
    if (waiting) game = launchBall(game);
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'a', 'd'].includes(key)) {
      event.preventDefault();
      held.add(key);
    } else if (key === ' ' || key === 'enter') {
      if (event.target instanceof HTMLElement && event.target.closest('button,a')) return;
      event.preventDefault();
      if (!event.repeat) primaryAction();
    } else if ((key === 'p' || key === 'escape') && game.status === 'running') {
      event.preventDefault();
      paused = !paused;
    }
  }
  function pause() {
    held.clear();
    if (game.status === 'running') paused = true;
  }

  onMount(() => {
    mounted = true;
    best = loadNumber(BEST_KEY);
    const stop = startLoop((seconds) => {
      if (paused || game.status === 'over' || game.status === 'cleared') return;
      const axis = (held.has('arrowright') || held.has('d') ? 1 : 0) - (held.has('arrowleft') || held.has('a') ? 1 : 0);
      if (axis) game = movePaddle(game, game.paddle + axis * 460 * seconds);
      if (game.status === 'running') {
        game = stepBreakout(game, seconds);
        if (game.status === 'over' || game.status === 'cleared') record();
      }
    });
    return () => {
      mounted = false;
      stop();
    };
  });
</script>

<svelte:window onkeydown={keydown} onkeyup={(event) => held.delete(event.key.toLowerCase())} onblur={pause} />
<svelte:document onvisibilitychange={() => document.hidden && pause()} />
<GameShell
  slug="breakout"
  eyebrow="KNOCK DOWN THE WALL"
  intro="一块挡板、一颗小球，把整面砖墙敲开一个口子。"
  notes={['球打在挡板边缘会斜着飞出去。', '深色的砖块需要打两次。', '每过一关，球都会更快一点。']}
>
  <section bind:this={cabinet} class="gk-cabinet" aria-label="打砖块">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">得分 <strong>{game.score}</strong></span>
        <span class="gk-stat">关卡 <strong>{game.level}</strong></span>
        <span class="gk-stat"
          >生命 <strong class="lives" aria-label={`剩余 ${game.lives} 条命`}
            >{#each [0, 1, 2] as life (life)}<i class:spent={life >= game.lives}></i>{/each}</strong
          ></span
        >
        <span class="gk-stat">最高纪录 <strong>{best}</strong></span>
      </div>
      <div class="gk-actions">
        <button class="gk-btn" type="button" disabled={game.status !== 'running'} onclick={() => (paused = !paused)}
          >{paused ? '继续' : '暂停'}</button
        >
        <button class="gk-btn" type="button" onclick={restart}>重新开始</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="arena">
        <svg
          bind:this={field}
          viewBox={`0 0 ${BREAKOUT_WIDTH} ${BREAKOUT_HEIGHT}`}
          role="img"
          aria-label="打砖块场地"
          onpointermove={pointerMove}
          onpointerdown={pointerDown}
        >
          <rect class="field" width={BREAKOUT_WIDTH} height={BREAKOUT_HEIGHT} />
          {#each game.bricks as brick (`${brick.x}-${brick.y}`)}
            <rect
              class="brick"
              class:tough={brick.max > 1}
              class:cracked={brick.hp < brick.max}
              style={`--row:${Math.round((brick.y - 44) / 20)}`}
              x={brick.x}
              y={brick.y}
              width={brick.w}
              height={brick.h}
              rx="3"
            />
          {/each}
          <rect
            class="paddle"
            x={game.paddle - game.paddleWidth / 2}
            y={PADDLE_Y}
            width={game.paddleWidth}
            height={PADDLE_HEIGHT}
            rx="5"
          />
          <circle class="ball" cx={game.ball.x} cy={game.ball.y} r={BALL_RADIUS} />
          {#if game.status === 'serve' && !paused}
            <text class="hint" x={BREAKOUT_WIDTH / 2} y={PADDLE_Y - 40} text-anchor="middle">点击或按空格发球</text>
          {/if}
        </svg>
        {#if game.status === 'ready'}
          <GameOverlay kicker="BREAK THE WALL" title="移动挡板，接住小球。" detail="鼠标、手指或 ← → 控制挡板。">
            <button class="gk-btn primary" type="button" onclick={primaryAction}>发球</button>
          </GameOverlay>
        {:else if paused}
          <GameOverlay kicker="PAUSED" title="小球停在半空，等你回来。">
            <button class="gk-btn primary" type="button" onclick={() => (paused = false)}>继续</button>
          </GameOverlay>
        {:else if game.status === 'cleared'}
          <GameOverlay
            kicker={`LEVEL ${game.level} CLEAR`}
            title={`第 ${game.level} 关完成！`}
            detail={`当前得分 ${game.score}`}
          >
            <button class="gk-btn primary" type="button" onclick={primaryAction}>下一关</button>
          </GameOverlay>
        {:else if game.status === 'over'}
          <GameOverlay
            kicker="GAME OVER"
            title="小球都用完了。"
            detail={`走到第 ${game.level} 关，得分 ${game.score}${game.score >= best && game.score > 0 ? '，新纪录！' : ''}`}
          >
            <button class="gk-btn primary" type="button" onclick={restart}>再来一局</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
    <div class="gk-bar">
      <div class="gk-hints">
        <kbd>←</kbd><kbd>→</kbd><span>或拖动移动挡板</span><span aria-hidden="true">·</span><kbd>SPACE</kbd><span
          >发球</span
        ><kbd>P</kbd><span>暂停</span>
      </div>
    </div>
  </section>
  <p class="sr-only" role="status" aria-live="polite">
    {game.status === 'over'
      ? `游戏结束，得分 ${game.score}`
      : game.status === 'cleared'
        ? `第 ${game.level} 关完成`
        : ''}
  </p>
</GameShell>

<style>
  .arena {
    position: relative;
    width: min(100%, 640px, max(280px, calc((100dvh - 360px) * 4 / 3)));
    aspect-ratio: 4 / 3;
    overflow: hidden;
    border-radius: 14px;
    box-shadow: 0 0 0 1px var(--card-line);
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: none;
    user-select: none;
  }
  .field {
    fill: oklch(23% 0.035 var(--palette-hue));
  }
  .brick {
    fill: oklch(74% 0.13 calc(var(--palette-hue) + var(--row) * 34));
  }
  .brick.tough {
    fill: oklch(56% 0.14 calc(var(--palette-hue) + var(--row) * 34));
    stroke: oklch(82% 0.1 calc(var(--palette-hue) + var(--row) * 34));
    stroke-width: 1.5;
  }
  .brick.cracked {
    fill: oklch(66% 0.12 calc(var(--palette-hue) + var(--row) * 34));
    stroke-dasharray: 4 3;
  }
  .paddle {
    fill: oklch(88% 0.07 var(--palette-hue));
  }
  .ball {
    fill: #fff7e6;
  }
  .hint {
    fill: oklch(88% 0.04 var(--palette-hue));
    font: 13px var(--font-display);
    opacity: 0.85;
  }
  .lives {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 1.4rem;
  }
  .lives i {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--primary);
  }
  .lives i.spent {
    background: var(--line);
  }
  @media (max-width: 600px) {
    .lives {
      height: 1.2rem;
    }
  }
</style>
