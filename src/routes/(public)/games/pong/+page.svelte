<script lang="ts">
  import { onMount } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import {
    AI_X,
    PLAYER_X,
    PONG_BALL,
    PONG_HEIGHT,
    PONG_PADDLE,
    PONG_TARGET,
    PONG_WIDTH,
    createPong,
    movePlayer,
    pongLevels,
    startPong,
    stepPong,
    type PongLevel,
    type PongState
  } from '$lib/games/pong';
  import { ignoredKey, revealGame, startLoop } from '$lib/games/kit';

  let level = $state<PongLevel>('normal');
  let game = $state.raw<PongState>(createPong());
  let paused = $state(false);
  let mounted = $state(false);
  let field: SVGSVGElement;
  let cabinet: HTMLElement;
  const held = new Set<string>();
  const live = $derived(game.status === 'running' || game.status === 'serve');

  function restart(nextLevel: PongLevel = level) {
    level = nextLevel;
    game = createPong();
    paused = false;
  }
  function primaryAction() {
    if (!mounted) return;
    if (game.status === 'ready' || game.status === 'over') {
      game = startPong(game.status === 'ready' ? game : createPong());
      revealGame(cabinet);
    } else paused = !paused;
  }
  function pointerMove(event: PointerEvent) {
    if (!mounted || paused || game.status === 'over') return;
    const box = field.getBoundingClientRect();
    game = movePlayer(game, ((event.clientY - box.top) / box.height) * PONG_HEIGHT);
  }
  function pointerDown(event: PointerEvent) {
    // Keep steering when a finger slides past the edge of the court.
    if (event.isPrimary && event.pointerType !== 'mouse') field.setPointerCapture(event.pointerId);
    pointerMove(event);
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'w', 's'].includes(key)) {
      event.preventDefault();
      held.add(key);
    } else if (key === ' ' || key === 'enter') {
      if (event.target instanceof HTMLElement && event.target.closest('button,a')) return;
      event.preventDefault();
      if (!event.repeat) primaryAction();
    } else if ((key === 'p' || key === 'escape') && live) {
      event.preventDefault();
      paused = !paused;
    }
  }
  function pause() {
    held.clear();
    if (live) paused = true;
  }

  onMount(() => {
    mounted = true;
    const stop = startLoop((seconds) => {
      if (paused || !live) return;
      const axis = ((held.has('arrowdown') || held.has('s') ? 1 : 0) -
        (held.has('arrowup') || held.has('w') ? 1 : 0)) as -1 | 0 | 1;
      game = stepPong(game, seconds, { axis }, level);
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
  slug="pong"
  eyebrow="BACK AND FORTH"
  intro="左边是你，右边是电脑。接住每一个球，先拿到 7 分就赢。"
  notes={['球打在球拍边缘会改变角度。', '每回合来回越久，球就越快。', '鼠标或手指在场地上下移动来控制球拍。']}
>
  <section bind:this={cabinet} class="gk-cabinet" aria-label="乒乓">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">你 <strong>{game.score.player}</strong></span>
        <span class="gk-stat">电脑 <strong>{game.score.ai}</strong></span>
        <span class="gk-stat">目标 <strong>{PONG_TARGET}<small> 分</small></strong></span>
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="电脑水平">
          {#each Object.entries(pongLevels) as [id, item] (id)}
            <button type="button" aria-pressed={level === id} onclick={() => restart(id as PongLevel)}
              >{item.label}</button
            >
          {/each}
        </div>
        <button class="gk-btn" type="button" disabled={!live} onclick={() => (paused = !paused)}
          >{paused ? '继续' : '暂停'}</button
        >
      </div>
    </div>
    <div class="gk-stage">
      <div class="court">
        <svg
          bind:this={field}
          viewBox={`0 0 ${PONG_WIDTH} ${PONG_HEIGHT}`}
          role="img"
          aria-label={`乒乓场地，比分 ${game.score.player} 比 ${game.score.ai}`}
          onpointermove={pointerMove}
          onpointerdown={pointerDown}
        >
          <rect class="table" width={PONG_WIDTH} height={PONG_HEIGHT} />
          <path class="net" d={`M${PONG_WIDTH / 2} 8V${PONG_HEIGHT - 8}`} />
          <text class="big" x={PONG_WIDTH / 2 - 44} y="80" text-anchor="middle">{game.score.player}</text>
          <text class="big" x={PONG_WIDTH / 2 + 44} y="80" text-anchor="middle">{game.score.ai}</text>
          <rect
            class="paddle you"
            x={PLAYER_X - 4}
            y={game.player - PONG_PADDLE / 2}
            width="8"
            height={PONG_PADDLE}
            rx="4"
          />
          <rect class="paddle cpu" x={AI_X - 4} y={game.ai - PONG_PADDLE / 2} width="8" height={PONG_PADDLE} rx="4" />
          {#if game.status === 'running'}
            <circle class="ball" cx={game.ball.x} cy={game.ball.y} r={PONG_BALL} />
          {:else if game.status === 'serve' && !paused}
            <text class="serve" x={PONG_WIDTH / 2} y={PONG_HEIGHT / 2 + 5} text-anchor="middle">准备发球</text>
          {/if}
        </svg>
        {#if game.status === 'ready'}
          <GameOverlay kicker="FIRST TO SEVEN" title="拿起球拍。" detail="上下移动鼠标或手指，也可以用 ↑ ↓ / W S。">
            <button class="gk-btn primary" type="button" onclick={primaryAction}>开始比赛</button>
          </GameOverlay>
        {:else if paused}
          <GameOverlay kicker="TIME OUT" title="暂停一下。">
            <button class="gk-btn primary" type="button" onclick={() => (paused = false)}>继续</button>
          </GameOverlay>
        {:else if game.status === 'over'}
          <GameOverlay
            kicker="MATCH POINT"
            title={game.winner === 'player' ? '你赢下了这场比赛！' : '电脑赢了这一场。'}
            detail={`比分 ${game.score.player} : ${game.score.ai}`}
          >
            <button class="gk-btn primary" type="button" onclick={primaryAction}>再来一场</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
    <div class="gk-bar">
      <div class="gk-hints">
        <kbd>↑</kbd><kbd>↓</kbd><span>或拖动移动球拍</span><span aria-hidden="true">·</span><kbd>P</kbd><span>暂停</span
        >
      </div>
    </div>
  </section>
  <p class="sr-only" role="status" aria-live="polite">
    {game.status === 'over'
      ? `比赛结束，${game.winner === 'player' ? '你赢了' : '电脑赢了'}，${game.score.player} 比 ${game.score.ai}`
      : `比分 ${game.score.player} 比 ${game.score.ai}`}
  </p>
</GameShell>

<style>
  .gk-stat small {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .court {
    position: relative;
    width: min(100%, 680px, max(300px, calc((100dvh - 360px) * 8 / 5)));
    aspect-ratio: 8 / 5;
    overflow: hidden;
    border-radius: 14px;
    box-shadow: 0 0 0 1px var(--card-line);
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    user-select: none;
  }
  .table {
    fill: oklch(32% 0.06 calc(var(--palette-hue) - 80));
  }
  .net {
    stroke: rgb(255 255 255 / 0.35);
    stroke-width: 2;
    stroke-dasharray: 8 9;
  }
  .big {
    fill: rgb(255 255 255 / 0.13);
    font: 600 64px var(--font-accent);
  }
  .paddle.you {
    fill: #f6f1df;
  }
  .paddle.cpu {
    fill: oklch(80% 0.1 var(--palette-hue));
  }
  .ball {
    fill: #ffd56a;
  }
  .serve {
    fill: rgb(255 255 255 / 0.6);
    font: 14px var(--font-display);
  }
</style>
