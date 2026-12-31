<script lang="ts">
  import NavIcon from './NavIcon.svelte';
  import { sizedImage, imageSrcset } from '$lib/presentation/images';
  import { onMount } from 'svelte';
  import { scenePullState, sceneGesture } from './scene-pull';
  import { shouldTypeHomeTitle, type SceneMode } from './scene-motion';
  import { isSafeExternalLink, isSafeThemeImageUrl, optimizedImage, optimizedSrcset } from '$lib/theme/packs';
  import { onElementError } from '$lib/actions/media-events';
  export type Banner = {
    desktop: string | null;
    mobile: string | null;
    x: number;
    y: number;
    credit: string;
    source: string;
  };
  export type ThemeBanner = {
    src: string;
    mobileSrc?: string;
    x?: number;
    y?: number;
    credit?: string;
    source?: string;
    alt?: string;
  };
  let {
    banner = null,
    themeBanner = null,
    mode = 'home',
    sectionLabel = '',
    sectionIcon = '',
    fullHeight = false
  }: {
    fullHeight?: boolean;
    siteName: string;
    banner?: Banner | null;
    themeBanner?: ThemeBanner | null;
    mode?: SceneMode;
    sectionLabel?: string;
    sectionIcon?: string;
  } = $props();
  let failed = $state(false);
  // Older settings may still hold media keys (UUIDs); only safe public image addresses count as a custom banner.
  const bannerUrl = (value: string | null | undefined) =>
    typeof value === 'string' && isSafeThemeImageUrl(value) ? value.trim() : null;
  const safeCreditHref = (value: string | null | undefined) => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return trimmed && isSafeExternalLink(trimmed) ? trimmed : null;
  };
  const custom = $derived(Boolean(bannerUrl(banner?.desktop)));
  const src = $derived(custom ? bannerUrl(banner?.desktop)! : themeBanner?.src || '/images/makeine-img_visual03.jpg');
  $effect(() => {
    void src;
    failed = false;
  });
  const mobileSrc = $derived(custom ? bannerUrl(banner?.mobile) : themeBanner?.mobileSrc || null);
  // Custom uploads carry their own focus; theme packs supply focusX/focusY from the appearance studio.
  const focus = $derived(custom ? `${banner!.x}% ${banner!.y}%` : `${themeBanner?.x ?? 50}% ${themeBanner?.y ?? 23}%`);
  // Credit text links to its source only when one is known; theme packs without a source show plain text.
  const creditText = $derived(
    custom
      ? banner?.credit || '站点场景'
      : themeBanner
        ? themeBanner.credit || '站点场景'
        : '©雨森たきび／小学館／マケイン応援委員会'
  );
  const creditHref = $derived(
    custom
      ? (safeCreditHref(banner?.source) ?? '/about')
      : themeBanner
        ? safeCreditHref(themeBanner.source)
        : 'https://makeine-anime.com/'
  );
  const imageSrc = $derived(sizedImage(optimizedImage(src, 800), 1600));
  const srcset = $derived(optimizedSrcset(src) ?? imageSrcset(src));
  const mobileImage = $derived(mobileSrc ? sizedImage(mobileSrc, 800) : null);
  const mobileSrcset = $derived(mobileSrc ? (optimizedSrcset(mobileSrc) ?? imageSrcset(mobileSrc)) : null);
  const compact = $derived(mode !== 'home');
  const titleLineOne = Array.from('保持好奇，');
  const titleLineTwoLead = Array.from('让热爱');
  const titleLineTwoAccent = Array.from('慢慢生长。');
  const titleLines = [titleLineOne, [...titleLineTwoLead, ...titleLineTwoAccent]];
  let typedLine = $state(0);
  let typedText = $state(['', '']);
  let typingStarted = $state(false);
  let typingDone = $state(false);
  let lineTransitioning = $state(false);
  let pullDistance = $state(0);
  let pulling = $state(false);
  let reducedMotion = $state(false);
  const pullState = $derived(scenePullState(pullDistance));
  function updatePull(distance: number, direct: boolean) {
    pullDistance = distance;
    pulling = direct;
  }

  function lineText(line: number) {
    if (!typingStarted || typingDone) return titleLines[line].join('');
    return typedText[line];
  }

  function lineLead(line: number) {
    return lineText(line).slice(0, line === 1 ? titleLineTwoLead.length : undefined);
  }

  function lineAccent(line: number) {
    return line === 1 ? lineText(line).slice(titleLineTwoLead.length) : '';
  }

  function cursorVisible(line: number) {
    return typingStarted && !typingDone && line === typedLine;
  }

  function secondLineVisible() {
    return !typingStarted || typedLine > 0 || typingDone;
  }

  onMount(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      reducedMotion = document.documentElement.dataset.motion === 'reduced' || media.matches;
    };
    update();
    media.addEventListener('change', update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    return () => {
      media.removeEventListener('change', update);
      observer.disconnect();
    };
  });

  $effect(() => {
    if (!shouldTypeHomeTitle(mode, reducedMotion)) {
      typingStarted = false;
      typingDone = false;
      typedLine = 0;
      typedText = ['', ''];
      lineTransitioning = false;
      return;
    }
    typingStarted = true;
    typingDone = false;
    typedLine = 0;
    typedText = ['', ''];
    let line = 0;
    let step = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let transitionTimer: ReturnType<typeof setTimeout> | undefined;
    const typeNext = () => {
      const current = titleLines[line][step];
      step += 1;
      typedLine = line;
      typedText[line] = titleLines[line].slice(0, step).join('');
      if (step < titleLines[line].length) {
        const pause = current === '，' ? 560 : current === '。' ? 820 : current === '、' ? 300 : 132;
        timer = setTimeout(typeNext, pause);
        return;
      }
      if (line < titleLines.length - 1) {
        timer = setTimeout(
          () => {
            lineTransitioning = true;
            line += 1;
            step = 0;
            typedLine = line;
            typedText[line] = '';
            transitionTimer = setTimeout(() => {
              lineTransitioning = false;
            }, 540);
            timer = setTimeout(typeNext, 220);
          },
          current === '，' ? 620 : 260
        );
        return;
      }
      typingDone = true;
    };
    timer = setTimeout(typeNext, 260);
    return () => {
      if (timer) clearTimeout(timer);
      if (transitionTimer) clearTimeout(transitionTimer);
    };
  });

  $effect(() => {
    // The pull gesture needs non-passive wheel/touchmove listeners on <body>, which make the browser
    // wait on the main thread before scrolling. Only attach them where the gesture can actually run.
    if (mode !== 'home' || reducedMotion) {
      updatePull(0, false);
      return;
    }
    const controller = sceneGesture(document.body, { enabled: true, onChange: updatePull });
    return () => controller.destroy();
  });
</script>

<svelte:head>
  {#if !failed}
    <link
      rel="preload"
      as="image"
      href={imageSrc}
      imagesrcset={srcset}
      imagesizes="100vw"
      fetchpriority="high"
      media={mobileSrc ? '(min-width:768px)' : undefined}
    />
    {#if mobileImage}<link
        rel="preload"
        as="image"
        href={mobileImage}
        imagesrcset={mobileSrcset}
        imagesizes="100vw"
        fetchpriority="high"
        media="(max-width:767px)"
      />{/if}
  {/if}
</svelte:head>

<section
  class="scene"
  class:compact
  class:detail={mode === 'detail'}
  class:full-height={fullHeight}
  class:is-pulling={pulling}
  class:scene-revealed={pullState.progress > 0.5}
  aria-label={compact ? sectionLabel || '站点栏目' : '欢迎'}
  style={`--pull-image-scale:${pullState.imageScale};--pull-wave-shift:${pullState.waveShift}px;--pull-copy-shift:${pullState.copyShift}px;--pull-copy-opacity:${pullState.copyOpacity};--pull-note-opacity:${pullState.noteOpacity};--pull-shade-opacity:${pullState.shadeOpacity};--pull-note-shift:${(1 - pullState.noteOpacity) * 14}px`}
>
  {#if !failed}<picture class:custom>
      {#if mobileSrc}<source
          media="(max-width:767px)"
          srcset={mobileSrcset ?? mobileImage ?? undefined}
          sizes="100vw"
        />{/if}
      <img
        src={imageSrc}
        {srcset}
        sizes="100vw"
        alt={custom ? '站点场景' : themeBanner?.alt || themeBanner?.credit || '站点场景'}
        fetchpriority="high"
        loading="eager"
        decoding="async"
        width="1590"
        height="2250"
        style:object-position={focus}
        use:onElementError={() => (failed = true)}
      />
    </picture>{/if}
  <div class="shade"></div>
  <div class="scene-copy">
    {#if compact}<p class="section-mark"><NavIcon name={sectionIcon} /><span>{sectionLabel || '站点栏目'}</span></p>
      <p class="eyebrow">{mode === 'detail' ? 'READING SPACE' : 'PERSONAL SPACE'}</p>{:else}<p class="eyebrow">
        日常，与喜欢的事。
      </p>
      <h1
        class="home-title"
        class:typing-ready={typingStarted}
        class:line-transitioning={lineTransitioning}
        aria-label="保持好奇，让热爱慢慢生长。"
      >
        <span class="home-title-stage" class:second-line-active={secondLineVisible()}>
          <span class="home-title-line"
            ><span class="home-title-text" aria-hidden="true">{lineText(0)}</span>{#if cursorVisible(0)}<span
                class="typing-caret"
                aria-hidden="true">|</span
              >{/if}</span
          >
          <span
            class="home-title-line second-line"
            class:line-active={secondLineVisible()}
            aria-hidden={!secondLineVisible()}
            ><span class="home-title-text" aria-hidden="true">{lineLead(1)}</span><em>{lineAccent(1)}</em
            >{#if cursorVisible(1)}<span class="typing-caret" aria-hidden="true">|</span>{/if}</span
          >
        </span>
      </h1>
      <p>记录好奇，也收藏生活里的小小心动。</p>{/if}{#if failed}<small>场景暂未加载，欢迎继续阅读。</small>{/if}
  </div>
  {#if !compact}
    <div id="scene-pause" class="scene-pause" aria-hidden={pullState.noteOpacity < 0.5}>
      <span class="pause-rule" aria-hidden="true"
        ><i></i><svg viewBox="0 0 24 24" fill="none"><path d="M12 3v18M3 12h18M6 6l12 12M6 18 18 6" /></svg><i
        ></i></span
      >
      <p class="pause-label">A LITTLE PAUSE</p>
      <p class="pause-title">慢一点，也很好。</p>
      <p class="pause-caption">给日常，留一点空白。</p>
    </div>
  {/if}
  {#if creditHref}<a class="credit" href={creditHref} rel="noopener noreferrer">{creditText} ↗</a>{:else}<span
      class="credit">{creditText}</span
    >{/if}
  <svg class="shore" viewBox="0 20 150 32" preserveAspectRatio="none" shape-rendering="auto" aria-hidden="true"
    ><defs><path id="gentle-wave" d="M-160 44c30 0 58-18 88-18s58 18 88 18 58-18 88-18 58 18 88 18v48h-352z" /></defs><g
      class="parallax"
      ><use href="#gentle-wave" x="48" y="0" class="wave" opacity=".25" /><use
        href="#gentle-wave"
        x="48"
        y="3"
        class="wave"
        opacity=".5"
      /><use href="#gentle-wave" x="48" y="5" class="wave" opacity=".75" /><use
        href="#gentle-wave"
        x="48"
        y="7"
        class="wave"
      /></g
    ></svg
  >
</section>

<style>
  .scene {
    --pull-image-scale: 1.08;
    --pull-wave-shift: 0px;
    --pull-copy-shift: 0px;
    --pull-copy-opacity: 1;
    --pull-note-opacity: 0;
    --pull-shade-opacity: 1;
    --pull-note-shift: 14px;
    position: relative;
    width: 100%;
    height: clamp(380px, 52vh, 540px);
    min-height: 380px;
    max-height: 540px;
    background: #23394f;
    isolation: isolate;
    overflow: hidden;
    font-family: var(--font-display);
    touch-action: pan-y;
  }
  .scene.compact {
    height: 260px;
    min-height: 0;
    max-height: none;
  }
  .scene.detail {
    height: 220px;
  }
  .scene picture {
    position: absolute;
    inset: -6%;
    overflow: hidden;
  }
  .scene img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    object-position: center 30%;
    transform: scale(var(--pull-image-scale));
    transform-origin: center;
    transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1);
    will-change: transform;
  }
  .scene.is-pulling img {
    transition: none;
  }
  .shade {
    opacity: var(--pull-shade-opacity);
    transition: opacity 0.6s ease;
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, #142d48cc, transparent 72%), linear-gradient(0deg, #14283d65, transparent 48%);
  }
  .scene-copy {
    opacity: var(--pull-copy-opacity);
    position: absolute;
    z-index: 2;
    left: 50%;
    top: 50%;
    transform: translate(-50%, calc(-42% + var(--pull-copy-shift)));
    color: #fff;
    max-width: min(720px, 88%);
    width: 100%;
    text-align: center;
    text-shadow: 0 2px 16px #09203b85;
    transition:
      transform 0.6s cubic-bezier(0.16, 1, 0.3, 1),
      opacity 0.35s ease;
    will-change: transform, opacity;
  }
  .scene.is-pulling .scene-copy,
  .scene.is-pulling .shade {
    transition: none;
  }
  .scene.compact .scene-copy {
    left: clamp(24px, 10vw, 160px);
    top: auto;
    bottom: 52px;
    transform: translateY(var(--pull-copy-shift));
    text-align: left;
  }
  .scene.compact .section-mark {
    margin: 0 0 6px;
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: 0.04em;
  }
  .scene.compact .eyebrow {
    margin: 0;
    font-size: 0.625rem;
    letter-spacing: 0.18em;
    opacity: 0.8;
  }
  .eyebrow {
    font-size: 0.8125rem;
    letter-spacing: 0.22em;
    margin: 0 0 16px;
  }
  .home-title {
    display: block;
    font-size: clamp(2.75rem, 6vw, 5.25rem);
    line-height: 1.3;
    margin: 0 0 16px;
    letter-spacing: 0.04em;
    font-weight: 800;
  }
  .scene-copy > p:not(.eyebrow):not(.section-mark) {
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 1rem;
    margin-bottom: 16px;
  }
  .scene-copy small {
    display: block;
    margin-top: 12px;
  }
  .credit {
    position: absolute;
    right: 24px;
    bottom: 82px;
    z-index: 2;
    color: white;
    text-shadow: 0 1px 4px #000;
    font-size: 0.625rem;
    text-decoration: none;
  }
  .scene:not(.compact) .credit {
    bottom: 118px;
  }
  .shore {
    position: absolute;
    bottom: -1px;
    left: 0;
    width: 100%;
    height: 15vh;
    min-height: 80px;
    max-height: 150px;
    z-index: 3;
    pointer-events: none;
    transform: translateY(var(--pull-wave-shift)) translateZ(0);
    transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1);
    will-change: transform;
  }
  .scene.is-pulling .shore {
    transition: none;
  }
  .parallax {
    transform: translateZ(0);
  }
  .wave {
    fill: var(--canvas);
    will-change: transform;
    animation: shore-drift 20s linear infinite;
  }
  .wave:nth-child(1) {
    animation-duration: 7s;
    animation-delay: -2s;
  }
  .wave:nth-child(2) {
    animation-duration: 10s;
    animation-delay: -3s;
  }
  .wave:nth-child(3) {
    animation-duration: 13s;
    animation-delay: -4s;
  }
  .wave:nth-child(4) {
    animation-duration: 20s;
    animation-delay: -5s;
  }
  @keyframes shore-drift {
    from {
      transform: translateX(-90px);
    }
    to {
      transform: translateX(86px);
    }
  }
  @media (max-width: 767px) {
    .scene {
      height: 420px;
      min-height: 0;
    }
    .scene.compact {
      height: 200px;
    }
    .scene.detail {
      height: 180px;
    }
    .scene-copy {
      max-width: 90%;
      text-align: center;
    }
    .scene.compact .scene-copy {
      left: 20px;
      bottom: 38px;
      max-width: calc(100% - 40px);
    }
    .scene.compact .section-mark {
      font-size: 1.0625rem;
    }
    .home-title {
      display: block;
    }
    .scene h1 {
      font-size: 2rem;
      margin-bottom: 8px;
    }
    .eyebrow {
      margin-bottom: 8px;
    }
    .scene-copy > p:not(.eyebrow):not(.section-mark) {
      font-size: 0.875rem;
      margin-bottom: 8px;
    }
    .credit {
      bottom: 60px;
      right: 14px;
      font-size: 0.5625rem;
    }
    .scene:not(.compact) .credit {
      bottom: 70px;
    }
    .shore {
      height: 8vh;
      min-height: 60px;
      max-height: 80px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .wave {
      animation: none !important;
    }
    .scene img,
    .scene-copy,
    .shore,
    .scene-pause {
      transition: none !important;
    }
  }

  .home-title {
    display: block;
    font-size: clamp(1.55rem, 3.2vw, 2.8rem);
    line-height: 1.32;
    margin: 0 0 16px;
    letter-spacing: 0.08em;
    font-weight: 800;
    animation: home-title-float 8s ease-in-out infinite alternate;
  }
  .home-title.line-transitioning {
    animation-play-state: paused;
  }
  .home-title-stage {
    position: relative;
    display: block;
    min-height: 2.64em;
  }
  .home-title-line {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    display: block;
    white-space: nowrap;
    transform: translateY(-50%);
    transition:
      top 0.5s cubic-bezier(0.22, 0.8, 0.3, 1),
      transform 0.5s cubic-bezier(0.22, 0.8, 0.3, 1),
      visibility 0.01s linear;
    will-change: top, transform;
  }
  .home-title-line.second-line:not(.line-active) {
    visibility: hidden;
  }
  .home-title-stage.second-line-active .home-title-line:first-child {
    top: 0;
    transform: none;
  }
  .home-title-stage.second-line-active .home-title-line.second-line.line-active {
    top: 1.32em;
    transform: none;
    visibility: visible;
  }
  .home-title em {
    font-style: normal;
    color: #f7d9e9;
  }
  .home-title-text {
    display: inline;
  }
  .typing-caret {
    display: inline-block;
    color: #fff;
    font-weight: 500;
    line-height: 1;
    transform: translateY(0.02em);
    animation: typing-caret-blink 0.72s steps(1, end) infinite;
  }
  @keyframes typing-caret-blink {
    0%,
    48% {
      opacity: 1;
    }
    49%,
    100% {
      opacity: 0.18;
    }
  }
  @keyframes home-title-float {
    0%,
    100% {
      transform: translateY(-3px);
    }
    50% {
      transform: translateY(3px);
    }
  }
  @media (max-width: 767px) {
    .scene h1 {
      font-size: 1.6rem;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .home-title,
    .typing-caret,
    .wave {
      animation: none !important;
    }
  }

  .home-title {
    font-family: var(--font-display);
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .scene:not(.compact) {
    cursor: grab;
  }
  .scene.is-pulling {
    cursor: grabbing;
    user-select: none;
  }
  .scene img {
    pointer-events: none;
  }
  .scene-pause {
    position: absolute;
    z-index: 2;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0 24px 24px;
    text-align: center;
    color: #fff;
    pointer-events: none;
    opacity: var(--pull-note-opacity);
    transform: translateY(var(--pull-note-shift));
    transition:
      opacity 0.35s ease,
      transform 0.6s cubic-bezier(0.16, 1, 0.3, 1);
    text-shadow: 0 2px 18px #102b43b3;
  }
  .scene.is-pulling .scene-pause {
    transition: none;
  }
  .pause-rule {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 20px;
    color: #f7d9e9;
  }
  .pause-rule i {
    width: 44px;
    height: 1px;
    background: linear-gradient(90deg, transparent, currentColor);
    opacity: 0.7;
  }
  .pause-rule i:last-child {
    transform: rotate(180deg);
  }
  .pause-rule svg {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 1;
    stroke-linecap: round;
  }
  .pause-label {
    margin: 0 0 16px;
    font: 500 0.625rem/1.5 var(--font-display);
    letter-spacing: 0.3em;
    color: #f7d9e9;
  }
  .pause-title {
    margin: 0;
    font: 500 clamp(1.7rem, 3vw, 2.6rem)/1.4 var(--font-display);
    letter-spacing: 0.06em;
  }
  .pause-caption {
    margin: 16px 0 0;
    font: 0.8125rem/1.8 var(--font-display);
    letter-spacing: 0.1em;
    color: #f1e9ef;
  }
  .scene-revealed .wave {
    animation-play-state: paused;
  }
  @media (max-width: 767px) {
    .scene-pause {
      padding-bottom: 24px;
    }
    .pause-caption {
      font-size: 0.75rem;
    }
    .pause-rule {
      margin-bottom: 18px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .scene img,
    .scene-copy,
    .scene-pause,
    .shade,
    .shore {
      transform: none;
      transition: none;
    }
    .scene-copy {
      transform: translate(-50%, -42%);
    }
    .scene.compact .scene-copy {
      transform: none;
    }
  }
  :global(html[data-motion='reduced']) .scene img,
  :global(html[data-motion='reduced']) .scene-copy,
  :global(html[data-motion='reduced']) .scene-pause,
  :global(html[data-motion='reduced']) .shore,
  :global(html[data-motion='reduced']) .shade {
    transition: none !important;
  }
  .scene.full-height {
    height: clamp(380px, 52vh, 540px);
    min-height: 380px;
    max-height: 540px;
  }
  .scene.full-height .scene-copy {
    left: 50%;
    top: 50%;
    bottom: auto;
    transform: translate(-50%, -42%);
    max-width: min(720px, 88%);
    text-align: center;
  }
  .scene.full-height .section-mark {
    font-size: clamp(1.55rem, 3.2vw, 2.8rem);
    line-height: 1.32;
    letter-spacing: 0.08em;
    margin-bottom: 16px;
  }
  .scene.full-height .credit {
    bottom: 118px;
  }
  @media (max-width: 767px) {
    .scene.full-height {
      height: 420px;
      min-height: 0;
    }
    .scene.full-height .scene-copy {
      max-width: 90%;
    }
    .scene.full-height .section-mark {
      font-size: 2rem;
      margin-bottom: 8px;
    }
    .scene.full-height .credit {
      bottom: 70px;
    }
  }
</style>
