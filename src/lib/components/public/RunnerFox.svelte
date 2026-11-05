<script lang="ts">
  let {
    width = 144,
    height = 104,
    running = false,
    airborne = false
  }: { width?: number; height?: number; running?: boolean; airborne?: boolean } = $props();
</script>

<svg
  class="fox-character"
  class:running={running && !airborne}
  class:airborne
  {width}
  {height}
  viewBox="0 0 144 104"
  fill="none"
  aria-hidden="true"
>
  <g class="fox-body">
    <g class="far-legs" fill="#774834">
      <path class="back-leg far" d="M67 68c5-1 9 2 9 7l-3 18h5c3 0 5 3 4 5H68c-3 0-5-2-4-5l2-14-4-6Z" />
      <path class="front-leg far" d="M94 66c5-1 9 2 9 7l2 20h5c3 0 5 3 4 5h-13c-3 0-5-2-5-5l-5-19Z" />
    </g>
    <g class="fox-tail">
      <path
        d="M67 58C54 41 33 49 22 34c-5-6-5-12-9-12-5 0-7 10-6 17 2 22 24 42 45 39 13-2 21-10 15-20Z"
        fill="#D97B3B"
      />
      <path d="M65 60C51 48 32 54 22 39 13 31 14 28 12 27c-3 14 9 32 24 39 13 6 23 5 29-6Z" fill="#ED9950" />
      <path d="M13 22c4 0 4 6 9 12 4 6 9 9 15 11l-9 2 1 7-8-4-1 5C12 47 7 37 7 31c0-5 2-9 6-9Z" fill="#FFF1D9" />
      <path d="m9 28 7 7 1-6c-2-4-2-7-4-7-2 0-3 2-4 6Z" fill="#FFF9EB" />
    </g>
    <path d="M57 53c9-12 24-13 39-8 12 4 17 13 13 24-4 12-18 17-33 12-16-2-26-13-19-28Z" fill="#E78B41" />
    <path d="M59 55c8-10 22-11 33-7-14-1-23 3-27 10-3 5-3 10-1 14-8-4-10-11-5-17Z" fill="#F5AA60" />
    <path d="M78 73c10 3 18 1 23-5l4 6c-6 8-17 10-27 5Z" fill="#F5C18A" />
    <path d="M96 48c-2 8-1 17 5 24l-6-1 3 6-7-1 1 6c13-2 22-11 19-23Z" fill="#FFF0D7" />
    <g class="near-legs">
      <g class="back-leg near">
        <path d="M65 68c5-1 11 1 10 7l-4 18h5c4 0 6 3 5 6H67c-4 0-6-3-5-6l2-12-5-6Z" fill="#E78B41" />
        <path d="m64 86-2 7c-1 3 1 6 5 6h14c1-3-1-6-5-6h-5l2-7Z" fill="#623D32" />
        <path d="M66 95h4m4 0h3" stroke="#A07155" stroke-width="1.2" stroke-linecap="round" />
      </g>
      <g class="front-leg near">
        <path d="M95 70c5-1 10 2 9 7l-2 16h5c4 0 6 3 5 6H98c-4 0-6-3-5-6l-2-16Z" fill="#EF9A50" />
        <path d="m93 86 0 7c-1 3 1 6 5 6h14c1-3-1-6-5-6h-5l1-7Z" fill="#623D32" />
        <path d="M98 95h4m4 0h3" stroke="#A07155" stroke-width="1.2" stroke-linecap="round" />
      </g>
    </g>
    <g class="fox-head">
      <path d="M114 32c3-12 10-21 16-23 3-1 5 0 5 4l-1 27Z" fill="#C86A36" />
      <path d="m121 29 9-14 0 18Z" fill="#754534" />
      <path d="M91 37c-4-9-5-24-1-31 1-2 3-3 5-1 9 7 16 17 19 26Z" fill="#EE9850" />
      <path d="M94 28c-3-6-4-13-2-17 5 4 9 10 12 16Z" fill="#7A4536" />
      <path d="m94 16 3 11 6-1Z" fill="#D08B72" />
      <path
        d="M93 29c9-8 26-7 34 4 4 5 4 9 10 13 4 2 4 6 0 10-7 8-22 14-35 9-11-4-17-12-16-21l-4 2 5-9-4 1Z"
        fill="#EF9850"
      />
      <path d="M98 31c6-4 15-4 21-1-9-1-16 2-20 7l-9 6 1-7Z" fill="#F9B875" />
      <path
        d="M100 47c7 3 11-1 17-3 7-1 14 1 20 2 4 2 4 6 0 10-7 8-22 14-35 9-5-2-9-5-12-9l7 1-4-6 7 2Z"
        fill="#FFF2DD"
      />
      <path d="M111 60c9 0 18-3 24-8-3 6-15 12-24 12Z" fill="#EED5AF" />
      <ellipse cx="120" cy="39" rx="3.5" ry="4.4" fill="#283B3C" />
      <circle cx="121" cy="37.5" r="1.15" fill="#FFFCF2" />
      <path d="m115 32 5-1" stroke="#AA5B32" stroke-width="1.8" stroke-linecap="round" />
      <path d="M135 45c3-1 6 0 6 2 0 3-3 5-5 4-2-1-3-4-1-6Z" fill="#293C3C" />
      <path d="M126 55c3 1 6 0 7-2" stroke="#895B43" stroke-width="1.4" stroke-linecap="round" />
      <ellipse cx="110" cy="49" rx="4" ry="2" fill="#E8A087" opacity=".65" />
    </g>
  </g>
</svg>

<style>
  .fox-character {
    display: block;
    overflow: visible;
    pointer-events: none;
  }
  .fox-tail {
    transform-origin: 61px 67px;
  }
  .back-leg {
    transform-origin: 68px 73px;
  }
  .front-leg {
    transform-origin: 98px 74px;
  }
  .running .fox-body {
    animation: fox-bounce 0.32s ease-in-out infinite;
  }
  .running .near.back-leg,
  .running .far.front-leg {
    animation: fox-stride 0.32s ease-in-out infinite;
  }
  .running .near.front-leg,
  .running .far.back-leg {
    animation: fox-stride 0.32s ease-in-out -0.16s infinite;
  }
  .running .fox-tail {
    animation: fox-tail 0.64s ease-in-out infinite alternate;
  }
  .airborne .back-leg {
    transform: rotate(-29deg);
  }
  .airborne .front-leg {
    transform: rotate(26deg);
  }
  .airborne .fox-tail {
    transform: rotate(-8deg);
  }
  @keyframes fox-bounce {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-2px);
    }
  }
  @keyframes fox-stride {
    0%,
    100% {
      transform: rotate(-19deg);
    }
    50% {
      transform: rotate(22deg);
    }
  }
  @keyframes fox-tail {
    from {
      transform: rotate(-3deg);
    }
    to {
      transform: rotate(4deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .running .fox-body,
    .running .near.back-leg,
    .running .far.front-leg,
    .running .near.front-leg,
    .running .far.back-leg,
    .running .fox-tail {
      animation: none;
    }
  }
</style>
