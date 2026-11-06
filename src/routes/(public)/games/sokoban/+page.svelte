<script lang="ts">
  import { onMount } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import GamePad from '$lib/components/public/games/GamePad.svelte';
  import { moveSokoban, parseSokoban, sokobanLevels, type SokobanState } from '$lib/games/sokoban';
  import { ignoredKey, keyDirections, loadJson, saveJson, swipeDirection, type Direction } from '$lib/games/kit';

  type Progress = { level: number; unlocked: number; best: number[] };
  const PROGRESS_KEY = 'public-game-sokoban-progress';
  const total = sokobanLevels.length;
  let level = $state(0);
  let unlocked = $state(0);
  let bestMoves = $state.raw<number[]>(Array(total).fill(0));
  let game = $state.raw<SokobanState>(parseSokoban(sokobanLevels[0].rows));
  let history = $state.raw<SokobanState[]>([]);
  let pointer: { x: number; y: number; id: number } | null = null;
  let facing = $state<Direction>('down');
  const boxes = $derived(new Set(game.boxes));
  const placed = $derived(game.boxes.filter((box) => game.goals[box]).length);

  function isProgress(value: unknown): value is Progress {
    const progress = value as Partial<Progress> | null;
    return (
      !!progress &&
      Number.isInteger(progress.level) &&
      Number.isInteger(progress.unlocked) &&
      progress.unlocked! >= 0 &&
      progress.unlocked! < total &&
      progress.level! >= 0 &&
      progress.level! <= progress.unlocked! &&
      Array.isArray(progress.best) &&
      progress.best.length === total &&
      progress.best.every((moves) => Number.isInteger(moves) && moves >= 0)
    );
  }
  function persist() {
    saveJson(PROGRESS_KEY, { level, unlocked, best: bestMoves } satisfies Progress);
  }
  function load(index: number) {
    level = Math.max(0, Math.min(unlocked, index));
    game = parseSokoban(sokobanLevels[level].rows);
    history = [];
    facing = 'down';
    persist();
  }
  function move(direction: Direction) {
    facing = direction;
    const next = moveSokoban(game, direction);
    if (next === game) return;
    history = [...history.slice(-499), game];
    game = next;
    if (game.status === 'won') {
      if (!bestMoves[level] || game.moves < bestMoves[level]) {
        bestMoves = bestMoves.map((moves, index) => (index === level ? game.moves : moves));
      }
      unlocked = Math.max(unlocked, Math.min(total - 1, level + 1));
      persist();
    }
  }
  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    history = history.slice(0, -1);
    game = previous;
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    const direction = keyDirections[key];
    if (direction) {
      event.preventDefault();
      move(direction);
    } else if (key === 'u' || key === 'z' || key === 'backspace') {
      event.preventDefault();
      undo();
    } else if (key === 'r') {
      event.preventDefault();
      load(level);
    }
  }
  function pointerDown(event: PointerEvent) {
    if (event.isPrimary) pointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }
  function pointerUp(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const direction = swipeDirection(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer = null;
    if (direction) move(direction);
  }

  onMount(() => {
    const saved = loadJson(PROGRESS_KEY, isProgress);
    if (saved) {
      unlocked = saved.unlocked;
      bestMoves = saved.best;
      load(saved.level);
    }
  });
</script>

<svelte:window onkeydown={keydown} />
<GameShell
  slug="sokoban"
  eyebrow="PUSH, NEVER PULL"
  intro="小仓库里，每只箱子都有自己的位置。想清楚再推，推到墙角就拉不回来了。"
  notes={['一次只能推一只箱子，不能拉。', '推错了可以撤销，或按 R 重来本关。', '过关后解锁下一关，进度保存在本机。']}
>
  <section class="gk-cabinet" aria-label="推箱子">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat"
          >关卡 <strong>{level + 1}<small> / {total} · {sokobanLevels[level].name}</small></strong></span
        >
        <span class="gk-stat">步数 <strong>{game.moves}</strong></span>
        <span class="gk-stat">推动 <strong>{game.pushes}</strong></span>
        <span class="gk-stat">最佳 <strong>{bestMoves[level] || '--'}</strong></span>
      </div>
      <div class="gk-actions">
        <button class="gk-btn" type="button" disabled={level === 0} onclick={() => load(level - 1)} aria-label="上一关"
          >‹</button
        >
        <button
          class="gk-btn"
          type="button"
          disabled={level >= unlocked}
          onclick={() => load(level + 1)}
          aria-label="下一关">›</button
        >
        <button class="gk-btn" type="button" disabled={!history.length} onclick={undo}>撤销</button>
        <button class="gk-btn" type="button" onclick={() => load(level)}>重来</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="wrap">
        <div
          class="warehouse"
          role="group"
          aria-label={`第 ${level + 1} 关，${placed} / ${game.boxes.length} 只箱子已到位`}
          style={`--cols:${game.width};--rows:${game.height}`}
          onpointerdown={pointerDown}
          onpointerup={pointerUp}
          onpointercancel={() => (pointer = null)}
        >
          {#each game.walls as wall, index (index)}
            <div class="tile" class:wall class:floor={game.floor[index]} class:goal={game.goals[index]}>
              {#if boxes.has(index)}
                <span class="box" class:done={game.goals[index]}></span>
              {:else if index === game.player}
                <span class={`player face-${facing}`}><i></i><i></i></span>
              {/if}
            </div>
          {/each}
          {#if game.status === 'won'}
            <GameOverlay
              kicker="ALL BOXES HOME"
              title={level === total - 1 ? '全部关卡完成！' : `第 ${level + 1} 关完成`}
              detail={`${game.moves} 步，推动 ${game.pushes} 次`}
            >
              {#if level < total - 1}
                <button class="gk-btn primary" type="button" onclick={() => load(level + 1)}>下一关</button>
              {:else}
                <button class="gk-btn primary" type="button" onclick={() => load(0)}>从第一关再来</button>
              {/if}
              <button class="gk-btn" type="button" onclick={() => load(level)}>再玩一次</button>
            </GameOverlay>
          {/if}
        </div>
      </div>
    </div>
    <div class="gk-bar">
      <div class="gk-hints">
        <kbd>↑↓←→</kbd><span>移动</span><kbd>U</kbd><span>撤销</span><kbd>R</kbd><span>重来</span>
      </div>
      <GamePad onpress={move} />
    </div>
  </section>
  <p class="sr-only" role="status" aria-live="polite">
    {game.status === 'won' ? `第 ${level + 1} 关完成，${game.moves} 步` : ''}
  </p>
</GameShell>

<style>
  .gk-stat small {
    color: var(--muted);
    font: 0.68rem/1 var(--font-display);
  }
  .wrap {
    justify-self: stretch;
    display: grid;
    place-items: center;
    width: 100%;
    container-type: inline-size;
  }
  .warehouse {
    --cell: min(54px, calc(100cqi / var(--cols)));
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--cell));
    grid-template-rows: repeat(var(--rows), var(--cell));
    touch-action: none;
    user-select: none;
  }
  .tile {
    position: relative;
    display: grid;
    place-items: center;
  }
  .tile.floor {
    background: color-mix(in srgb, var(--primary) 6%, var(--content-card));
  }
  .tile.wall {
    margin: 1px;
    border-radius: 6px;
    background:
      linear-gradient(135deg, color-mix(in srgb, #fff 12%, transparent), transparent 55%),
      color-mix(in srgb, var(--primary) 30%, var(--soft-strong));
    box-shadow: inset 0 -3px 0 color-mix(in srgb, var(--text) 12%, transparent);
  }
  .tile.goal::before {
    content: '';
    position: absolute;
    width: 34%;
    height: 34%;
    border: 2px dashed color-mix(in srgb, var(--primary) 70%, var(--text));
    border-radius: 50%;
  }
  .box {
    position: relative;
    z-index: 1;
    width: 80%;
    height: 80%;
    border-radius: 18%;
    background:
      linear-gradient(45deg, transparent 46%, #8a5a2b 46% 54%, transparent 54%),
      linear-gradient(-45deg, transparent 46%, #8a5a2b 46% 54%, transparent 54%), #d8a25e;
    box-shadow:
      inset 0 0 0 3px #a8733c,
      0 3px 0 #7c5128;
  }
  .box.done {
    background:
      linear-gradient(45deg, transparent 46%, #2f6b4a 46% 54%, transparent 54%),
      linear-gradient(-45deg, transparent 46%, #2f6b4a 46% 54%, transparent 54%), #7cc49a;
    box-shadow:
      inset 0 0 0 3px #4d9670,
      0 3px 0 #2f6b4a;
  }
  .player {
    position: relative;
    z-index: 1;
    display: flex;
    justify-content: center;
    gap: 16%;
    padding-top: 28%;
    width: 70%;
    height: 70%;
    border-radius: 50%;
    background: var(--primary);
    box-shadow: 0 3px 0 color-mix(in srgb, var(--focus) 80%, #000);
  }
  .player i {
    width: 15%;
    height: 22%;
    border-radius: 50%;
    background: #fff;
  }
  .player.face-up {
    padding-top: 16%;
  }
  .player.face-down {
    padding-top: 40%;
  }
  .player.face-left {
    justify-content: flex-start;
    padding-left: 18%;
  }
  .player.face-right {
    justify-content: flex-end;
    padding-right: 18%;
  }
</style>
