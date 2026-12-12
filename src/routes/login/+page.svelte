<script lang="ts">
  import '$lib/components/ui/tokens.css';
  import { themeBootstrap } from '$lib/components/ui/theme-bootstrap';
  import { BUILTIN_THEME_PACKS, optimizedImage } from '$lib/theme/packs';
  import { onElementError } from '$lib/actions/media-events';
  import type { ActionData, PageData } from './$types';

  let { form, data }: { form: ActionData; data: PageData } = $props();
  const pack = $derived(data.themePack ?? BUILTIN_THEME_PACKS[0]);
  let heroFallback = $state(false);
  let avatarFallback = $state(false);

  const heroSrc = $derived(
    heroFallback ? '/images/makeine-img_visual09.jpg' : optimizedImage(pack.images.loginHero, 800)
  );
  const avatarSrc = $derived(avatarFallback ? '/images/makeine-anna.png' : optimizedImage(pack.images.avatar, 40));
</script>

<svelte:head><title>站长登录</title>{@html themeBootstrap}</svelte:head>

<main class="login-page">
  <a class="back" href="/"><span>返回公开站</span></a>
  <div class="login-layout">
    <section class="login-art" aria-label="主题插画">
      <img src={heroSrc} alt="" loading="eager" decoding="async" use:onElementError={() => (heroFallback = true)} />
      <div class="art-caption">
        <p class="art-kicker">PRIVATE AREA · {pack.name}</p>
        <p class="art-copy">把灵感留在这里。</p>
      </div>
    </section>

    <section class="login-card" aria-labelledby="login-title">
      <div class="panel-meta" aria-hidden="true"><span>PRIVATE AREA</span><span>01 / 01</span></div>
      <div class="login-brand">
        <img
          src={avatarSrc}
          alt=""
          width="36"
          height="36"
          aria-hidden="true"
          use:onElementError={() => (avatarFallback = true)}
        />
        <div>
          <span>站长工作台</span>
          <h1 id="login-title">欢迎回来。</h1>
        </div>
      </div>
      <p class="panel-note">仅供站点管理使用</p>
      {#if form?.message}
        <p id="login-message" class="alert" role="alert" aria-live="assertive">{form.message}</p>
      {/if}
      <form method="post">
        <label for="password"
          >站长密码<input
            id="password"
            name="password"
            type="password"
            autocomplete="current-password"
            required
            aria-describedby={form?.message ? 'login-message' : undefined}
            maxlength="1024"
          /></label
        >
        <button class="primary" type="submit">进入工作台</button>
      </form>
      {#if data.githubEnabled}
        <div class="divider"><span>或</span></div>
        <a class="github" href="/auth/github">使用 GitHub 登录</a>
      {/if}
    </section>
  </div>
</main>

<style>
  :global(body) {
    background: #171521;
  }
  .login-page {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    min-height: 100dvh;
    background: #171521;
    color: #fff;
    font-family: var(--font-display);
  }
  .login-page::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background: var(--canvas);
  }
  .back {
    position: absolute;
    top: 28px;
    left: clamp(20px, 4vw, 64px);
    z-index: 4;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: rgba(255, 255, 255, 0.86);
    text-decoration: none;
    font-size: 0.9375rem;
    transition: color 0.2s ease;
  }
  .back:hover {
    color: #fff;
  }
  .login-layout {
    position: relative;
    z-index: 1;
    width: 100%;
    min-height: 100dvh;
    padding: 0;
    display: block;
  }
  .login-art {
    position: absolute;
    inset: 0;
    isolation: isolate;
    overflow: hidden;
    background: #221f2c;
  }
  .login-art::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    background:
      linear-gradient(90deg, rgba(18, 16, 28, 0.04) 0%, rgba(18, 16, 28, 0.08) 44%, rgba(18, 16, 28, 0.78) 100%),
      linear-gradient(180deg, rgba(18, 16, 28, 0.08) 0%, transparent 35%, rgba(18, 16, 28, 0.72) 100%);
  }
  .login-art img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 28%;
  }
  .art-caption {
    position: absolute;
    z-index: 2;
    left: clamp(24px, 5vw, 80px);
    bottom: clamp(28px, 5vw, 64px);
    color: #fff;
  }
  .art-kicker {
    margin: 0 0 8px;
    font: 600 0.6875rem/1.2 var(--font-mono);
    letter-spacing: 0.17em;
  }
  .art-copy {
    margin: 0;
    font-size: clamp(1.35rem, 2.3vw, 1.9rem);
    font-weight: 600;
    text-shadow: 0 2px 18px rgba(0, 0, 0, 0.26);
  }
  .login-card {
    --login-ink: #fff;
    --login-accent: color-mix(in srgb, #e8bd78 70%, var(--primary));
    position: absolute;
    right: clamp(36px, 8vw, 150px);
    top: 50%;
    z-index: 3;
    transform: translateY(-50%);
    width: min(36vw, 420px);
    padding: 30px 0 30px 36px;
    display: block;
    color: var(--login-ink);
  }
  .login-card::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 1px;
    background: linear-gradient(
      180deg,
      transparent,
      var(--login-accent) 18%,
      rgba(255, 255, 255, 0.45) 50%,
      transparent 84%
    );
  }
  .login-card::after {
    content: '';
    position: absolute;
    left: -3px;
    top: 0;
    width: 7px;
    height: 56px;
    border-radius: 0 6px 6px 0;
    background: var(--login-accent);
    box-shadow: 0 0 24px color-mix(in srgb, var(--login-accent) 55%, transparent);
  }
  .login-card > * {
    position: relative;
    z-index: 1;
  }
  .panel-meta {
    display: flex;
    gap: 18px;
    margin-bottom: 30px;
    color: rgba(255, 255, 255, 0.64);
    font: 600 0.625rem/1.2 var(--font-mono);
    letter-spacing: 0.16em;
  }
  .panel-meta span + span {
    color: rgba(255, 255, 255, 0.4);
  }
  .login-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
  }
  .login-brand img {
    width: 40px;
    height: 40px;
    object-fit: cover;
    border-radius: var(--radius-sm);
  }
  .login-brand div {
    display: grid;
    gap: 4px;
  }
  .login-brand span {
    color: rgba(255, 255, 255, 0.65);
    font: 600 0.6875rem/1.2 var(--font-mono);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .login-card h1 {
    margin: 0;
    color: #fff;
    font-size: clamp(1.9rem, 3vw, 2.7rem);
    letter-spacing: -0.05em;
    line-height: 1.2;
  }
  .panel-note {
    margin: 0 0 30px;
    color: rgba(255, 255, 255, 0.68);
    font-size: 0.875rem;
  }
  .login-card form {
    display: grid;
    gap: 16px;
  }
  label {
    display: grid;
    gap: 7px;
    margin: 0;
    color: rgba(255, 255, 255, 0.82);
    font-weight: 700;
    font-size: 0.8125rem;
  }
  label input {
    width: 100%;
    margin: 0;
    min-height: 48px;
    padding: 8px 0;
    border: 0;
    border-bottom: 1px solid color-mix(in srgb, var(--login-accent) 72%, rgba(255, 255, 255, 0.28));
    border-radius: 0;
    background: transparent;
    color: #fff;
    box-shadow: none;
    appearance: none;
  }
  label input:focus {
    border-color: var(--login-accent);
    box-shadow: 0 3px 0 -1px var(--login-accent);
  }
  .primary {
    display: flex;
    align-items: center;
    justify-content: center;
    width: max-content;
    min-width: 144px;
    min-height: 46px;
    padding: 8px 22px;
    border: 0;
    border-radius: 999px;
    background: var(--login-accent);
    color: #2a2030;
    font-weight: 700;
    box-shadow: 0 10px 26px rgba(8, 6, 18, 0.24);
  }
  .primary:hover {
    background: color-mix(in srgb, var(--login-accent) 78%, #fff);
    transform: translateY(-1px);
  }
  .alert {
    margin: 0 0 18px;
    padding: 10px 14px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-left: 3px solid var(--error);
    border-radius: var(--radius-sm);
    background: rgba(20, 16, 30, 0.32);
    color: #fff;
    font-size: 0.8125rem;
  }
  .divider {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 20px 0 12px;
    color: rgba(255, 255, 255, 0.64);
    font-size: 0.75rem;
  }
  .divider::before,
  .divider::after {
    content: '';
    height: 1px;
    flex: 1;
    background: rgba(255, 255, 255, 0.24);
  }
  .github {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid rgba(255, 255, 255, 0.45);
    border-radius: 999px;
    color: #fff;
    text-decoration: none;
    font-weight: 700;
  }
  .github:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: #fff;
  }
  .login-card :is(input, button, a):focus-visible {
    outline: 3px solid color-mix(in srgb, var(--focus) 60%, #fff);
    outline-offset: 3px;
  }
  .login-card input:focus-visible {
    outline: 0 !important;
    outline-offset: 0;
    box-shadow: 0 3px 0 -1px var(--login-accent) !important;
  }
  @media (max-width: 820px) {
    .login-art::after {
      background: linear-gradient(
        180deg,
        rgba(18, 16, 28, 0.12),
        rgba(18, 16, 28, 0.04) 30%,
        rgba(18, 16, 28, 0.62) 74%,
        rgba(18, 16, 28, 0.9) 100%
      );
    }
    .login-art img {
      object-position: 42% 24%;
    }
    .art-caption {
      left: 24px;
      top: 88px;
      bottom: auto;
    }
    .login-card {
      left: 20px;
      right: 20px;
      top: auto;
      bottom: 24px;
      transform: none;
      width: auto;
      padding: 22px 0 0 22px;
    }
    .login-card::before {
      top: 0;
      bottom: 0;
    }
    .login-card::after {
      top: 0;
      height: 44px;
    }
    .panel-meta {
      margin-bottom: 18px;
    }
    .login-brand {
      margin-bottom: 12px;
    }
    .login-brand img {
      width: 36px;
      height: 36px;
    }
    .login-card h1 {
      font-size: 1.65rem;
    }
    .panel-note {
      margin-bottom: 20px;
      font-size: 0.8125rem;
    }
    .login-card form {
      gap: 14px;
    }
    .primary {
      width: 100%;
      min-width: 0;
    }
    .divider,
    .github {
      margin-right: 22px;
    }
  }
  @media (max-width: 480px) {
    .back {
      top: 20px;
      left: 18px;
    }
    .login-card {
      left: 20px;
      right: 20px;
      bottom: 20px;
      padding-left: 18px;
    }
    .art-caption {
      left: 20px;
    }
    .art-copy {
      font-size: 1.3rem;
    }
    .login-card h1 {
      font-size: 1.5rem;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .primary {
      transition: none;
    }
    .primary:hover {
      transform: none;
    }
  }
</style>
