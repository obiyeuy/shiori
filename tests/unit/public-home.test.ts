import { describe, it, expect } from 'vitest';
import { PUBLIC_SHELL_SOURCES, compactSource, readSource, readSources } from '../helpers/source';
import { getMobileMenuGroups } from '../../src/lib/content/public-nav';

const scene = readSource('src/lib/components/public/SceneBanner.svelte', 'utf8');
const layout = readSources(PUBLIC_SHELL_SOURCES);
const list = readSource('src/lib/components/public/ContentList.svelte', 'utf8');
const homePage = readSource('src/routes/(public)/+page.svelte', 'utf8');

describe('homepage visual and interaction baseline', () => {
  it('keeps a visible homepage heading in the scene banner', () => {
    expect(scene).toContain('保持好奇，');
    expect(scene).toContain('让热爱');
    expect(scene).toContain('慢慢生长。');
    expect(scene).toContain('class="home-title"');
    expect(scene).toContain('home-title-float');
    expect(scene).toContain('lineTransitioning');
    expect(scene).toContain('animation-play-state:paused');
    expect(scene).toContain('home-title-text');
    expect(scene).toContain('font-size:clamp(1.55rem,3.2vw,2.8rem)');
    expect(scene).not.toContain('往下看看');
    expect(scene).toContain('prefers-reduced-motion:reduce');
    expect(scene).not.toContain('centerOut');
    expect(scene).toContain('typedLine');
    expect(scene).toContain('typedText');
    expect(scene).toContain('slice(0,step).join');
    expect(scene).not.toContain('visibleIndices');
    expect(scene).not.toContain('charVisible');
    expect(scene).toContain('typing-caret');
    expect(scene).toContain('home-title-stage');
    expect(scene).toContain('second-line-active');
    expect(scene).toContain('setTimeout(typeNext');
  });
  it('provides a private-origin login entry and grouped mobile navigation', () => {
    const groups = getMobileMenuGroups({ isOwner: false, privateOrigin: true });
    expect(groups.map((group) => group.label)).toEqual(['内容', '展示', '站点']);
    expect(groups.flatMap((group) => group.links).map((link) => link.href)).toContain('/login');
  });
  it('returns focus to menu triggers and exposes empty content state', () => {
    expect(layout).toContain('menuButton?.focus()');
    expect(layout).toContain('colorButton?.focus()');
    expect(list).toContain('role="status"');
  });

  it('uses one shared content rail across homepage and listing pages', () => {
    expect(layout).toContain('.home-shell,.aligned-shell{');
    expect(layout).not.toContain('.search-shell,.listing-shell{grid-template-columns:220px minmax(0,1fr)}');
    expect(layout).not.toContain('.listing-shell .context-column{display:none}');
    expect(layout).not.toContain('minmax(0,920px)');
    const listing = readSource('src/lib/components/public/Listing.svelte', 'utf8');
    expect(listing).toContain('.listing{max-width:1080px');
    expect(listing).toContain(compactSource('.listing :global(.content-list){max-width:none}'));
    expect(listing).not.toContain('.listing.projects-page{max-width:720px');
    expect(homePage.match(/fullWidth/g)?.length).toBe(4);
    expect(homePage).not.toContain('往下看看');

    const about = readSource('src/routes/(public)/about/+page.svelte', 'utf8');
    expect(about).toContain('.about-page{max-width:1080px');
  });
});
