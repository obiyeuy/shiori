<script lang="ts">
  import { dateLabel } from './listing-utils';
  import NavIcon from './NavIcon.svelte';
  import { optimizedImage, optimizedSrcset } from '$lib/theme/packs';
  import { onElementError } from '$lib/actions/media-events';
  let {
    siteName,
    intro,
    status = null,
    socialLinks = [],
    portraitSrc = '/images/makeine-img_visual03.jpg'
  }: {
    siteName: string;
    intro: string;
    status?: { text: string; updatedAt: string | null } | null;
    socialLinks?: { label: string; url: string }[];
    portraitSrc?: string;
  } = $props();
  let portraitFallback = $state(false);
  $effect(() => {
    void portraitSrc;
    portraitFallback = false;
  });
  const resolvedPortrait = $derived(
    portraitFallback ? '/images/makeine-img_visual03.jpg' : optimizedImage(portraitSrc, 260)
  );
</script>

<aside class="personal-space" aria-label="个人空间">
  <details class="profile-disclosure" open>
    <summary>认识一下 <span>{siteName}</span></summary>
    <div class="profile-body">
      <a class="portrait" href="/about" aria-label="关于站主"
        ><img
          src={resolvedPortrait}
          srcset={portraitFallback ? undefined : optimizedSrcset(portraitSrc)}
          sizes="(max-width:760px) 80px, 244px"
          decoding="async"
          alt="个人空间插画"
          width="260"
          height="220"
          use:onElementError={() => (portraitFallback = true)}
        /></a
      >
      <div class="identity">
        <p class="overline">MY LITTLE CORNER</p>
        <h2>{siteName}</h2>
        <p class="intro">{intro}</p>
        {#if status}<div class="personal-status">
            <span class="dot"></span>
            <p>
              {status.text}{#if status.updatedAt}<time datetime={status.updatedAt}>{dateLabel(status.updatedAt)}</time
                >{/if}
            </p>
          </div>{/if}
        <nav class="social-links" aria-label="联系与订阅">
          <a href="/about" aria-label="关于" title="关于"><NavIcon name="about" size={18} /></a><a
            href="/rss.xml"
            aria-label="RSS 订阅"
            title="RSS 订阅"
            ><svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              aria-hidden="true"
              ><circle cx="5" cy="19" r="1" /><path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" /></svg
            ></a
          >{#each socialLinks as link}<a
              href={link.url}
              aria-label={link.label}
              title={link.label}
              rel="noopener noreferrer"><span>{link.label.slice(0, 2)}</span></a
            >{/each}
        </nav>
      </div>
    </div>
  </details>
</aside>

<style>
  .personal-space {
    align-self: start;
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--card-line);
    border-radius: 18px;
    background: var(--content-card);
    box-shadow: 0 10px 28px rgba(47, 39, 31, 0.08);
  }
  .profile-disclosure > summary {
    display: none;
  }
  .portrait {
    display: block;
    overflow: hidden;
    border-radius: 16px 16px 8px 8px;
    margin: 7px 7px 0;
  }
  .portrait img {
    width: 100%;
    height: 176px;
    display: block;
    object-fit: cover;
    object-position: center 22%;
    transition: transform 0.35s ease;
  }
  .portrait:hover img {
    transform: scale(1.03);
  }
  .identity {
    padding: 18px 18px 12px;
  }
  .overline {
    font: 0.6rem/1.4 var(--font-display);
    letter-spacing: 0.14em;
    color: var(--primary);
    margin: 0 0 9px;
  }
  h2 {
    font-size: 1.12rem;
    line-height: 1.5;
    margin: 0 0 10px;
  }
  .intro {
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 0.8rem;
    color: var(--muted);
    line-height: 1.85;
    margin: 0;
  }
  .personal-status {
    display: flex;
    gap: 9px;
    align-items: start;
    margin-top: 18px;
  }
  .personal-status p {
    margin: 0;
    font-size: 0.78rem;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--primary);
    margin-top: 8px;
    flex: none;
  }
  time {
    display: block;
    font-size: 0.65rem;
    color: var(--muted);
    margin-top: 5px;
  }
  .social-links {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 17px;
  }
  .social-links a {
    display: grid;
    place-items: center;
    min-width: 36px;
    min-height: 36px;
    border-radius: 50%;
    text-decoration: none;
    color: var(--muted);
    font-size: 0.7rem;
  }
  .social-links a:hover {
    background: var(--soft);
    color: var(--primary);
  }
  @media (min-width: 761px) {
    .profile-disclosure:not([open]) > .profile-body {
      display: block !important;
    }
  }
  @media (max-width: 760px) {
    .personal-space {
      margin-bottom: 16px;
      border-radius: 20px;
      background: var(--content-card);
    }
    .profile-disclosure > summary {
      display: flex;
      gap: 12px;
      align-items: center;
      cursor: pointer;
      padding: 12px 14px;
      font-size: 0.75rem;
      color: var(--muted);
    }
    summary span {
      color: var(--text);
    }
    .profile-body {
      display: grid;
      grid-template-columns: 80px minmax(0, 1fr);
      gap: 12px;
      padding: 0 14px 14px;
    }
    .portrait {
      margin: 0;
      border-radius: 12px;
      align-self: start;
    }
    .portrait img {
      height: 96px;
    }
    .identity {
      padding: 0;
    }
    .identity h2 {
      font-size: 1rem;
      margin-bottom: 5px;
    }
    .overline {
      display: none;
    }
    .intro {
      font-size: 0.75rem;
      line-height: 1.6;
    }
    .personal-status {
      margin-top: 10px;
    }
    .social-links {
      margin-top: 8px;
    }
    .social-links a {
      min-width: 44px;
      min-height: 44px;
    }
  }
</style>
