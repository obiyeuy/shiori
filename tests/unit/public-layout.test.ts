import { describe, it, expect } from 'vitest';
import { PUBLIC_SHELL_SOURCES, compactSource, readSource, readSources } from '../helpers/source';
import { resolve } from 'node:path';

const layout = readSource(resolve('src/lib/components/public/PublicLayout.svelte'), 'utf8');
const shell = readSources(PUBLIC_SHELL_SOURCES);
const footer = readSource(resolve('src/lib/components/public/PublicFooter.svelte'), 'utf8');
const scene = readSource(resolve('src/lib/components/public/SceneBanner.svelte'), 'utf8');

describe('public page scene system', () => {
  it('supports home, section and detail scene modes', () => {
    expect(scene).toContain('type SceneMode');
    expect(layout).toContain(compactSource("mode={sceneMode === 'off' ? 'section' : sceneMode}"));
    expect(layout).toContain('sceneMode');
  });
  it('uses section and detail routes instead of homepage-only scene', () => {
    expect(layout).toContain(compactSource("page.url.pathname === '/'"));
    expect(layout).toContain(compactSource("sceneMode !== 'off'"));
  });
  it('keeps ordinary navigation free of circular arrow affordances', () => {
    expect(shell).not.toContain('aria-hidden="true">↗</span></a></nav>');
  });
  it('exposes the public services link only through the public-service flag', () => {
    expect(layout).toContain('hasPublicServices');
    expect(shell).toContain("link('/services'");
    expect(shell).toContain('hasPublicServices?[SERVICES]:[]');
  });
  it('reserves mobile footer space for the fixed music player', () => {
    const mobileCss = footer.slice(footer.indexOf('@media(max-width:767px)'));
    const footerRule = mobileCss.indexOf('.footer-inner{flex-wrap:wrap;');
    const reservedPadding = mobileCss.indexOf(
      compactSource('padding:22px 16px calc(110px + env(safe-area-inset-bottom))'),
      footerRule
    );
    expect(footerRule).toBeGreaterThanOrEqual(0);
    expect(reservedPadding).toBeGreaterThan(footerRule);
  });
});
