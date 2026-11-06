<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import { createHanoi, minHanoiMoves, selectPeg, type HanoiState } from '$lib/games/hanoi';
  import { ignoredKey, loadNumber, saveNumber } from '$lib/games/kit';

  const names = ['左', '中', '右'];
  let game = $state.raw<HanoiState>(createHanoi(4));
  let best = $state(0);
  let focus = $state(0);
  let nudge = $state(-1);
  let pegs: HTMLDivElement;
  const bestKey = $derived(`public-game-hanoi-best-${game.disks}`);

  function reset(disks = game.disks) {
    game = createHanoi(disks);
    best = loadNumber(bestKey);
    nudge = -1;
  }
  function choose(peg: number) {
    focus = peg;
    const before = game;
    game = selectPeg(game, peg);
    nudge = before.selected !== null && before.selected !== peg && game.moves === before.moves ? peg : -1;
    if (game.status === 'won' && (!best || game.moves < best)) {
      best = game.moves;
      saveNumber(bestKey, best);
    }
  }
  async function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    if (/^[1-3]$/.test(key)) {
      event.preventDefault();
      choose(Number(key) - 1);
    } else if (key === 'arrowleft' || key === 'arrowright') {
      event.preventDefault();
      focus = (focus + (key === 'arrowleft' ? 2 : 1)) % 3;
      await tick();
      pegs?.querySelector<HTMLButtonElement>(`[data-peg="${focus}"]`)?.focus();
    } else if (key === 'escape' && game.selected !== null) {
      game = { ...game, selected: null };
      nudge = -1;
    }
  }
  function label(peg: number) {
    const stack = game.pegs[peg];
    const top = stack.at(-1);
    return `${names[peg]}柱，${stack.length ? `${stack.length} 个圆盘，最上面是 ${top} 号` : '空'}${game.selected === peg ? '，已拿起' : ''}`;
  }

  onMount(() => reset(4));
</script>

<svelte:window onkeydown={keydown} />
<GameShell
  slug="hanoi"
  eyebrow="ONE DISK AT A TIME"
  intro="把整座塔从左边搬到右边。一次只能拿一个圆盘，大的不能压在小的上面。"
  notes={[
    '先点一根柱子拿起最上面的圆盘，再点目标柱子放下。',
    'n 层塔最少需要 2ⁿ − 1 步。',
    '数字键 1、2、3 也可以选择柱子。'
  ]}
>
  <section class="gk-cabinet" aria-label="汉诺塔">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">步数 <strong>{game.moves}</strong></span>
        <span class="gk-stat">最少需要 <strong>{minHanoiMoves(game.disks)}</strong></span>
        <span class="gk-stat">你的最佳 <strong>{best || '--'}</strong></span>
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="层数">
          {#each [3, 4, 5, 6, 7, 8] as disks (disks)}
            <button type="button" aria-pressed={game.disks === disks} onclick={() => reset(disks)}>{disks} 层</button>
          {/each}
        </div>
        <button class="gk-btn" type="button" onclick={() => reset()}>重来</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="scene">
        <div bind:this={pegs} class="pegs" role="group" aria-label="三根柱子" style={`--disks:${game.disks}`}>
          {#each game.pegs as stack, peg (peg)}
            <button
              type="button"
              class="peg"
              class:selected={game.selected === peg}
              class:target={game.selected !== null && game.selected !== peg}
              class:shake={nudge === peg}
              data-peg={peg}
              tabindex={peg === focus ? 0 : -1}
              aria-label={label(peg)}
              onclick={() => choose(peg)}
            >
              <span class="rod"></span>
              <span class="stack">
                {#each stack as disk, level (disk)}
                  <span
                    class="disk"
                    class:lifted={game.selected === peg && level === stack.length - 1}
                    style={`--size:${disk}`}><b>{disk}</b></span
                  >
                {/each}
              </span>
              <span class="base"></span>
              <span class="tag">{peg + 1}</span>
            </button>
          {/each}
        </div>
        {#if game.status === 'won'}
          <GameOverlay
            kicker="TOWER MOVED"
            title={game.moves === minHanoiMoves(game.disks) ? '完美，一步不多！' : '整座塔搬完了！'}
            detail={`${game.moves} 步，最少需要 ${minHanoiMoves(game.disks)} 步`}
          >
            {#if game.disks < 8}
              <button class="gk-btn primary" type="button" onclick={() => reset(game.disks + 1)}
                >挑战 {game.disks + 1} 层</button
              >
            {/if}
            <button class="gk-btn" type="button" onclick={() => reset()}>再来一次</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
    <div class="gk-bar">
      <p class="gk-status" aria-live="polite">
        {nudge >= 0
          ? '大盘不能压在小盘上，换一根柱子试试。'
          : game.selected === null
            ? '选一根柱子，拿起最上面的圆盘。'
            : `已拿起 ${game.pegs[game.selected].at(-1)} 号圆盘，选择要放到哪根柱子。`}
      </p>
    </div>
  </section>
</GameShell>

<style>
  .scene {
    position: relative;
    width: min(100%, 720px);
  }
  .pegs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: clamp(6px, 2vw, 18px);
  }
  .peg {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    height: calc(var(--disks) * clamp(18px, 4.2vw, 26px) + 110px);
    min-height: 0;
    padding: 0 0 26px;
    border: 0;
    border-radius: 14px;
    background: transparent;
    cursor: pointer;
  }
  .peg:hover {
    background: transparent;
  }
  .peg.target {
    background: color-mix(in srgb, var(--primary) 6%, transparent);
  }
  .peg.selected {
    background: color-mix(in srgb, var(--primary) 10%, transparent);
  }
  .peg:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }
  .rod {
    position: absolute;
    bottom: 26px;
    left: 50%;
    width: 8px;
    height: calc(100% - 50px);
    border-radius: 6px 6px 0 0;
    background: color-mix(in srgb, var(--primary) 30%, var(--soft-strong));
    transform: translateX(-50%);
  }
  .stack {
    position: relative;
    display: flex;
    flex-direction: column-reverse;
    align-items: center;
    width: 100%;
    gap: 2px;
  }
  .disk {
    display: grid;
    place-items: center;
    width: calc(26% + var(--size) / var(--disks) * 70%);
    height: clamp(18px, 4.2vw, 26px);
    border-radius: 999px;
    background: oklch(73% 0.12 calc(var(--palette-hue) + var(--size) * 32));
    box-shadow: inset 0 -3px 0 rgb(0 0 0 / 0.12);
    transition: transform 0.15s ease-out;
  }
  .disk b {
    color: rgb(0 0 0 / 0.45);
    font: 600 0.6rem/1 var(--font-accent);
  }
  .disk.lifted {
    transform: translateY(-34px);
    box-shadow:
      inset 0 -3px 0 rgb(0 0 0 / 0.12),
      0 10px 14px rgb(0 0 0 / 0.15);
  }
  .base {
    position: absolute;
    bottom: 18px;
    left: 6%;
    right: 6%;
    height: 8px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--primary) 30%, var(--soft-strong));
  }
  .tag {
    position: absolute;
    bottom: 0;
    color: var(--muted);
    font: 0.6rem/1 var(--font-mono);
  }
  @media (prefers-reduced-motion: no-preference) {
    .peg.shake {
      animation: shake 0.28s ease-in-out;
    }
  }
  @keyframes shake {
    25% {
      transform: translateX(-4px);
    }
    75% {
      transform: translateX(4px);
    }
  }
</style>
