<script lang="ts">
  import RunnerFox from '$lib/components/public/RunnerFox.svelte';
  let { slug }: { slug: string } = $props();

  const captions: Record<string, string> = {
    '2048': 'ONE MORE MOVE',
    runner: 'INTO THE MOONLIGHT',
    snake: 'ONE MORE BITE',
    blocks: 'CLEAR THE LINE',
    breakout: 'KNOCK DOWN THE WALL',
    pong: 'BACK AND FORTH',
    whack: 'QUICK, BEFORE IT HIDES',
    minesweeper: 'READ THE NUMBERS',
    sudoku: 'ONE TO NINE',
    sliding: 'ONE EMPTY SQUARE',
    sokoban: 'PUSH, NEVER PULL',
    memory: 'REMEMBER WHERE',
    'lights-out': 'SWITCH THEM OFF',
    hanoi: 'ONE DISK AT A TIME',
    gomoku: 'FIVE IN A ROW',
    reversi: 'FLIP THE BOARD',
    'connect-four': 'DROP AND CONNECT',
    'tic-tac-toe': 'THREE IN A LINE'
  };
  const tone: Record<string, string> = {
    '2048': 'paper',
    runner: 'runner',
    snake: 'paper',
    blocks: 'night',
    breakout: 'night',
    pong: 'court',
    whack: 'meadow',
    minesweeper: 'paper',
    sudoku: 'paper',
    sliding: 'paper',
    sokoban: 'paper',
    memory: 'paper',
    'lights-out': 'night',
    hanoi: 'paper',
    gomoku: 'wood',
    reversi: 'felt',
    'connect-four': 'paper',
    'tic-tac-toe': 'paper'
  };
  const lit = new Set([1, 4, 5, 6, 9]);
  const sudokuDigits = [
    { x: 58, y: 30, digit: '5' },
    { x: 102, y: 30, digit: '3' },
    { x: 80, y: 52, digit: '4', focus: true },
    { x: 102, y: 52, digit: '7', soft: true },
    { x: 58, y: 74, digit: '1' },
    { x: 102, y: 74, digit: '9' }
  ];
</script>

<div class={`cover ${tone[slug] ?? 'paper'}`} aria-hidden="true">
  {#if slug === '2048'}
    <div class="number-tiles"><span>2</span><span>4</span><span>8</span><span>16</span></div>
  {:else if slug === 'runner'}
    <svg viewBox="0 0 180 126" fill="none"
      ><circle cx="133" cy="30" r="16" fill="#f7e7b5" /><path
        d="M0 93 41 59 76 83 120 54 180 88v38H0Z"
        fill="#536677"
      /><path d="M0 105 53 82 93 105 144 82 180 100v26H0Z" fill="#829b9a" /><path d="M0 110h180" stroke="#b6c8ba" /><g
        transform="translate(40 40)"><RunnerFox width={100} height={72} /></g
      ><path d="m24 28 2 2-2 2-2-2Z" fill="#dfd9bf" /></svg
    >
  {:else}
    <svg viewBox="0 0 160 112" preserveAspectRatio="xMidYMid slice">
      {#if slug === 'snake'}
        <path class="sn-body" d="M32 84H62V56H96V34H116" />
        <circle class="sn-head" cx="118" cy="34" r="9" />
        <circle class="white" cx="121" cy="31" r="2.3" />
        <circle class="sn-apple" cx="120" cy="80" r="7.5" />
        <path class="sn-leaf" d="M120 72.5c2-5 7-6 10-5-2 4-6 6-10 5Z" />
      {:else if slug === 'blocks'}
        {#each [[32, 88, 'J'], [44, 88, 'J'], [56, 88, 'L'], [68, 88, 'L'], [92, 88, 'S'], [104, 88, 'S'], [116, 88, 'Z'], [32, 76, 'T'], [44, 76, 'T'], [68, 76, 'O'], [92, 76, 'O'], [104, 76, 'Z'], [116, 76, 'Z'], [32, 64, 'T'], [116, 64, 'L']] as [x, y, piece] (`${x}-${y}`)}
          <rect class={`blk c-${piece}`} {x} {y} width="11" height="11" rx="2" />
        {/each}
        {#each [16, 28, 40, 52] as y (y)}<rect class="blk c-I" x="80" {y} width="11" height="11" rx="2" />{/each}
        <rect class="ghost" x="80.5" y="76.5" width="10" height="22" rx="2" />
      {:else if slug === 'breakout'}
        {#each [0, 1, 2] as row (row)}
          {#each [0, 1, 2, 3, 4, 5] as col (col)}
            {#if !(row === 2 && (col === 2 || col === 3)) && !(row === 1 && col === 3)}
              <rect class={`brick r${row}`} x={21 + col * 20} y={18 + row * 9} width="18" height="7" rx="1.5" />
            {/if}
          {/each}
        {/each}
        <path class="trail" d="M72 92 98 60" />
        <circle class="white" cx="99" cy="58" r="4" />
        <rect class="pad" x="52" y="94" width="38" height="5" rx="2.5" />
      {:else if slug === 'pong'}
        <path class="net" d="M80 10v92" />
        <text class="faint" x="62" y="34" text-anchor="middle">3</text>
        <text class="faint" x="98" y="34" text-anchor="middle">5</text>
        <rect class="paddle" x="34" y="36" width="5" height="26" rx="2.5" />
        <rect class="paddle alt" x="121" y="56" width="5" height="26" rx="2.5" />
        <circle class="ball faded" cx="76" cy="56" r="3" />
        <circle class="ball faded" cx="84" cy="52" r="3.3" />
        <circle class="ball" cx="93" cy="47" r="3.8" />
      {:else if slug === 'whack'}
        <path class="grass" d="M30 98c2-6 3-6 5 0M118 98c2-7 4-7 6 0M128 96c1-5 3-5 4 0" />
        <path class="mole" d="M58 94V68c0-17 44-17 44 0v26Z" />
        <path class="mole-belly" d="M68 94V78c0-9 24-9 24 0v16Z" />
        <circle class="dark" cx="72" cy="66" r="2.6" /><circle class="dark" cx="88" cy="66" r="2.6" />
        <ellipse class="nose" cx="80" cy="73" rx="4" ry="3" />
        <path class="teeth" d="M77.5 76.5h5v3a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5Z" />
        <ellipse class="dirt" cx="80" cy="96" rx="38" ry="9" />
      {:else if slug === 'minesweeper'}
        {#each Array.from({ length: 20 }, (_, index) => index) as index (index)}
          {@const x = 36 + (index % 5) * 18}
          {@const y = 18 + Math.floor(index / 5) * 18}
          {@const open = [0, 1, 5, 6, 10, 11, 12, 15, 16, 17].includes(index)}
          <rect class={open ? 'tile open' : 'tile'} {x} {y} width="16" height="16" rx="3" />
          {#if index === 1 || index === 12}<text class="n1" x={x + 8} y={y + 12} text-anchor="middle">1</text>{/if}
          {#if index === 6 || index === 17}<text class="n2" x={x + 8} y={y + 12} text-anchor="middle">2</text>{/if}
        {/each}
        <path class="pole" d="M77 25v10" />
        <path class="flag" d="M77.5 25.5h7l-2 2.5 2 2.5h-7Z" />
        <circle class="dark" cx="116" cy="62" r="4" />
        <path class="dark-stroke" d="M116 55v14M109 62h14M111 57l10 10M121 57l-10 10" />
      {:else if slug === 'sudoku'}
        <rect class="grid-box" x="47" y="14" width="66" height="66" rx="4" />
        <path class="grid-line" d="M69 14v66M91 14v66M47 36h66M47 58h66" />
        <rect class="pick" x="69.5" y="36.5" width="21" height="21" />
        {#each sudokuDigits as cell (cell.digit)}
          <text class="digit" class:focus={cell.focus} class:soft={cell.soft} x={cell.x} y={cell.y} text-anchor="middle"
            >{cell.digit}</text
          >
        {/each}
      {:else if slug === 'sliding'}
        <g transform="rotate(-8 80 50)">
          <rect class="tray" x="44" y="14" width="72" height="72" rx="7" />
          {#each [1, 2, 3, 4, 5, 6, 7, 0, 8] as tile, index (index)}
            {#if tile}
              <rect
                class="slide"
                x={48 + (index % 3) * 22 + (tile === 8 ? -6 : 0)}
                y={18 + Math.floor(index / 3) * 22}
                width="20"
                height="20"
                rx="4"
              />
              <text
                class="slide-n"
                x={58 + (index % 3) * 22 + (tile === 8 ? -6 : 0)}
                y={32 + Math.floor(index / 3) * 22}
                text-anchor="middle">{tile}</text
              >
            {/if}
          {/each}
        </g>
      {:else if slug === 'sokoban'}
        {#each [0, 1, 2, 3, 4, 5] as col (col)}<rect
            class="wall"
            x={38 + col * 14}
            y="26"
            width="13"
            height="13"
            rx="2"
          />{/each}
        <rect class="floor" x="38" y="40" width="84" height="40" rx="3" />
        <circle class="goal" cx="108" cy="60" r="5" />
        <rect class="crate" x="76" y="52" width="16" height="16" rx="3" />
        <path class="crate-line" d="M78 54l12 12M90 54 78 66" />
        <circle class="hero" cx="60" cy="60" r="7" />
        <circle class="white" cx="62" cy="58.5" r="1.4" /><circle class="white" cx="65" cy="58.5" r="1.4" />
      {:else if slug === 'memory'}
        <g transform="rotate(-12 58 56)"><rect class="card-back" x="40" y="32" width="32" height="44" rx="5" /></g>
        <rect class="card-back" x="60" y="28" width="32" height="44" rx="5" />
        <g transform="rotate(10 102 56)">
          <rect class="card-face" x="84" y="32" width="32" height="44" rx="5" />
          <text class="moon" x="100" y="61" text-anchor="middle">月</text>
        </g>
      {:else if slug === 'lights-out'}
        {#each Array.from({ length: 12 }, (_, index) => index) as index (index)}
          <circle
            class={lit.has(index) ? 'lamp on' : 'lamp'}
            cx={50 + (index % 4) * 20}
            cy={30 + Math.floor(index / 4) * 20}
            r="7"
          />
        {/each}
      {:else if slug === 'hanoi'}
        <rect class="rod" x="24" y="88" width="112" height="5" rx="2.5" />
        {#each [46, 80, 114] as x (x)}<rect class="rod" x={x - 2} y="40" width="4" height="50" rx="2" />{/each}
        {#each [34, 26, 18] as width, level (width)}
          <rect class={`disk d${level}`} x={46 - width / 2} y={79 - level * 9} {width} height="8" rx="4" />
        {/each}
        <rect class="disk d3" x="74" y="28" width="12" height="8" rx="4" />
      {:else if slug === 'gomoku'}
        <path
          class="wood-line"
          d="M10 8V106M24 8V106M38 8V106M52 8V106M66 8V106M80 8V106M94 8V106M108 8V106M122 8V106M136 8V106M150 8V106M10 8H150M10 22H150M10 36H150M10 50H150M10 64H150M10 78H150M10 92H150M10 106H150"
        />
        {#each [[52, 22], [66, 36], [80, 50], [94, 64], [108, 78]] as [x, y] (`${x}-${y}`)}<circle
            class="black"
            cx={x}
            cy={y}
            r="6"
          />{/each}
        {#each [[66, 22], [80, 36], [52, 64], [108, 50]] as [x, y] (`${x}-${y}`)}<circle
            class="white-stone"
            cx={x}
            cy={y}
            r="6"
          />{/each}
        <path class="win-line" d="M48 18 112 82" />
      {:else if slug === 'reversi'}
        <path
          class="felt-line"
          d="M32 8v96M56 8v96M80 8v96M104 8v96M128 8v96M20 28h120M20 52h120M20 76h120M20 100h120"
        />
        <circle class="black" cx="68" cy="40" r="9" /><circle class="white-stone" cx="92" cy="40" r="9" />
        <circle class="white-stone" cx="68" cy="64" r="9" /><circle class="black" cx="92" cy="64" r="9" />
        <ellipse class="white-stone" cx="116" cy="64" rx="3.5" ry="9" />
        <path class="flip-arc" d="M106 52c6-6 14-6 20 0" />
      {:else if slug === 'connect-four'}
        <circle class="disc red" cx="99" cy="7" r="6.5" />
        <rect class="c4-frame" x="34" y="16" width="92" height="80" rx="8" />
        {#each Array.from({ length: 20 }, (_, index) => index) as index (index)}
          {@const cx = 47 + (index % 5) * 16.5}
          {@const cy = 29 + Math.floor(index / 5) * 18}
          <circle
            class={[17, 12, 18, 13].includes(index)
              ? 'disc red'
              : [15, 16, 11, 19].includes(index)
                ? 'disc yellow'
                : 'hole'}
            {cx}
            {cy}
            r="6.5"
          />
        {/each}
      {:else if slug === 'tic-tac-toe'}
        <path class="hand" d="M66 16c-1 26 1 54 0 80M94 15c1 27-1 55 0 81M40 42c26-1 54 1 80 0M41 70c26 1 54-1 79 0" />
        <path class="mark-x" d="M46 22l14 14M60 22 46 36M102 50l12 12M114 50l-12 12" />
        <circle class="mark-o" cx="80" cy="56" r="7.5" /><circle class="mark-o" cx="108" cy="29" r="7.5" />
        <circle class="mark-o" cx="52" cy="84" r="7.5" />
        <path class="strike" d="M44 90 114 22" />
      {/if}
    </svg>
  {/if}
  <small>{captions[slug] ?? ''}</small>
</div>

<style>
  .cover {
    position: relative;
    height: 100%;
    overflow: hidden;
    border-radius: 10px;
  }
  .cover > svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  small {
    position: absolute;
    bottom: 8px;
    left: 10px;
    font: 0.4rem/1 var(--font-mono);
    letter-spacing: 0.08em;
  }
  .paper {
    display: grid;
    place-items: center;
    background: var(--soft);
    background-image: radial-gradient(color-mix(in srgb, var(--focus) 15%, transparent) 0.7px, transparent 0.7px);
    background-size: 10px 10px;
    color: var(--focus);
  }
  .paper > svg {
    position: absolute;
    inset: 0;
  }
  .night {
    background: oklch(24% 0.035 var(--palette-hue));
    color: oklch(88% 0.05 var(--palette-hue));
  }
  .court {
    background: oklch(32% 0.06 calc(var(--palette-hue) - 80));
    color: rgb(255 255 255 / 0.8);
  }
  .meadow {
    background: linear-gradient(#a3cf8c, #74aa63);
    color: #24452a;
  }
  .wood {
    background: #e4c38c;
    color: #6b4c22;
  }
  .felt {
    background: #2f7262;
    color: #e8f3d8;
  }
  .runner {
    background: #304553;
    color: #f2e6cc;
  }
  .runner small {
    text-shadow: 0 1px 3px #263846;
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
  .white {
    fill: #fff;
  }
  .dark {
    fill: #2a2733;
  }
  .dark-stroke {
    stroke: #2a2733;
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  .sn-body {
    fill: none;
    stroke: var(--primary);
    stroke-width: 12;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .sn-head {
    fill: var(--focus);
  }
  .sn-apple {
    fill: #e25c4b;
  }
  .sn-leaf {
    fill: #5d9c59;
  }
  .blk {
    stroke: none;
  }
  .c-I {
    fill: oklch(74% 0.12 210);
  }
  .c-O {
    fill: oklch(84% 0.14 92);
  }
  .c-T {
    fill: oklch(66% 0.16 305);
  }
  .c-S {
    fill: oklch(74% 0.15 150);
  }
  .c-Z {
    fill: oklch(66% 0.18 25);
  }
  .c-J {
    fill: oklch(62% 0.15 258);
  }
  .c-L {
    fill: oklch(76% 0.15 62);
  }
  .ghost {
    fill: none;
    stroke: oklch(74% 0.12 210);
    stroke-dasharray: 2 2;
    opacity: 0.7;
  }
  .brick.r0 {
    fill: oklch(74% 0.13 var(--palette-hue));
  }
  .brick.r1 {
    fill: oklch(74% 0.13 calc(var(--palette-hue) + 34));
  }
  .brick.r2 {
    fill: oklch(74% 0.13 calc(var(--palette-hue) + 68));
  }
  .trail {
    stroke: rgb(255 255 255 / 0.4);
    stroke-width: 1.4;
    stroke-dasharray: 2 3;
  }
  .pad {
    fill: oklch(88% 0.07 var(--palette-hue));
  }
  .net {
    stroke: rgb(255 255 255 / 0.4);
    stroke-width: 1.5;
    stroke-dasharray: 5 5;
  }
  .faint {
    fill: rgb(255 255 255 / 0.18);
    font: 600 22px var(--font-accent);
  }
  .paddle {
    fill: #f6f1df;
  }
  .paddle.alt {
    fill: oklch(80% 0.1 var(--palette-hue));
  }
  .ball {
    fill: #ffd56a;
  }
  .ball.faded {
    opacity: 0.3;
  }
  .grass {
    fill: none;
    stroke: #3f7a3a;
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  .mole {
    fill: #8b5e3c;
  }
  .mole-belly {
    fill: #c99a6b;
  }
  .nose {
    fill: #e58a8a;
  }
  .teeth {
    fill: #fffaf0;
  }
  .dirt {
    fill: #5a3d29;
  }
  .tile {
    fill: color-mix(in srgb, var(--primary) 22%, var(--content-card));
  }
  .tile.open {
    fill: var(--content-card);
  }
  .n1,
  .n2 {
    font: 600 11px var(--font-accent);
  }
  .n1 {
    fill: oklch(52% 0.16 255);
  }
  .n2 {
    fill: oklch(52% 0.14 150);
  }
  .pole {
    stroke: #2a2733;
    stroke-width: 1.4;
  }
  .flag {
    fill: #d9534f;
  }
  .grid-box {
    fill: var(--content-card);
    stroke: var(--text);
    stroke-width: 1.6;
  }
  .grid-line {
    stroke: var(--line);
    stroke-width: 1;
  }
  .pick {
    fill: color-mix(in srgb, var(--primary) 26%, transparent);
  }
  .digit {
    fill: var(--text);
    font: 600 14px var(--font-accent);
  }
  .digit.focus {
    fill: var(--focus);
  }
  .digit.soft {
    fill: var(--muted);
    font-weight: 400;
  }
  .tray {
    fill: color-mix(in srgb, var(--primary) 20%, var(--soft-strong));
  }
  .slide {
    fill: var(--content-card);
  }
  .slide-n {
    fill: var(--text);
    font: 600 11px var(--font-accent);
  }
  .wall {
    fill: color-mix(in srgb, var(--primary) 34%, var(--soft-strong));
  }
  .floor {
    fill: color-mix(in srgb, var(--primary) 6%, var(--content-card));
  }
  .goal {
    fill: none;
    stroke: var(--focus);
    stroke-width: 1.5;
    stroke-dasharray: 2 2;
  }
  .crate {
    fill: #d8a25e;
    stroke: #a8733c;
    stroke-width: 1.5;
  }
  .crate-line {
    stroke: #8a5a2b;
    stroke-width: 1.5;
  }
  .hero {
    fill: var(--primary);
  }
  .card-back {
    fill: var(--primary);
    stroke: color-mix(in srgb, var(--on-primary) 40%, transparent);
    stroke-width: 1;
  }
  .card-face {
    fill: var(--content-card);
    stroke: var(--card-line);
  }
  .moon {
    fill: var(--focus);
    font: 500 22px var(--font-display);
  }
  .lamp {
    fill: oklch(34% 0.03 var(--palette-hue));
  }
  .lamp.on {
    fill: #ffd36a;
    filter: drop-shadow(0 0 4px rgb(255 205 100 / 0.8));
  }
  .rod {
    fill: color-mix(in srgb, var(--primary) 30%, var(--soft-strong));
  }
  .disk.d0 {
    fill: oklch(73% 0.12 calc(var(--palette-hue) + 128));
  }
  .disk.d1 {
    fill: oklch(73% 0.12 calc(var(--palette-hue) + 96));
  }
  .disk.d2 {
    fill: oklch(73% 0.12 calc(var(--palette-hue) + 64));
  }
  .disk.d3 {
    fill: oklch(73% 0.12 calc(var(--palette-hue) + 32));
  }
  .wood-line {
    stroke: #8b6a3c;
    stroke-width: 0.8;
  }
  .black {
    fill: #1d1c23;
  }
  .white-stone {
    fill: #f8f6ef;
  }
  .win-line {
    stroke: var(--primary);
    stroke-width: 2;
    stroke-linecap: round;
  }
  .felt-line {
    stroke: rgb(0 0 0 / 0.18);
    stroke-width: 1;
  }
  .flip-arc {
    fill: none;
    stroke: #f3e7b4;
    stroke-width: 1.4;
    stroke-linecap: round;
  }
  .c4-frame {
    fill: color-mix(in srgb, var(--primary) 86%, #1d2a5a);
  }
  .hole {
    fill: var(--soft);
  }
  .disc.red {
    fill: #e0533f;
  }
  .disc.yellow {
    fill: #f2b630;
  }
  .hand {
    fill: none;
    stroke: color-mix(in srgb, var(--text) 50%, transparent);
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .mark-x {
    stroke: oklch(60% 0.17 25);
    stroke-width: 2.6;
    stroke-linecap: round;
  }
  .mark-o {
    fill: none;
    stroke: var(--primary);
    stroke-width: 2.6;
  }
  .strike {
    stroke: var(--primary);
    stroke-width: 2;
    stroke-linecap: round;
    opacity: 0.55;
  }
  @media (max-width: 620px) {
    small {
      font-size: 0.32rem;
      left: 7px;
    }
  }
</style>
