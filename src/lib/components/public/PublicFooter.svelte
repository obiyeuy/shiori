<script lang="ts">
  import { getFooterLinks, type PublicNavContext } from '$lib/content/public-nav';

  let { siteName, nav }: { siteName: string; nav: PublicNavContext } = $props();
  const links = $derived(getFooterLinks(nav));
</script>

<footer>
  <div class="footer-inner">
    <p class="footer-signature">把好奇心写成记录，把过程留给以后。</p>
    <nav aria-label="页脚导航">
      {#each links as { href, label } (href)}<a {href}>{label}</a>{/each}
    </nav>
    <p class="muted">© {new Date().getFullYear()} {siteName}</p>
  </div>
</footer>

<style>
  footer {
    font-family: var(--font-display);
    border-top: 1px solid var(--line);
  }
  .footer-inner {
    max-width: 1440px;
    margin: auto;
    padding: 24px;
    display: flex;
    justify-content: space-between;
    gap: 24px;
    align-items: center;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .footer-signature {
    font-family: var(--font-display);
    font-weight: 400;
  }
  .footer-inner p {
    margin: 0;
  }
  .footer-inner nav {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }
  .footer-inner a {
    text-decoration: none;
    color: inherit;
  }
  @media (max-width: 767px) {
    /* The fixed mobile music player covers the bottom of the viewport; keep footer links above it. */
    .footer-inner {
      flex-wrap: wrap;
      padding: 22px 16px calc(110px + env(safe-area-inset-bottom));
      gap: 12px;
    }
    .footer-inner nav a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    .footer-signature {
      width: 100%;
    }
  }
</style>
