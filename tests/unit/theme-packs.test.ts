vi.mock('$app/environment', () => ({ dev: false }));
import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_THEME_PACKS,
  isSafeExternalLink,
  isSafeThemeImageUrl,
  mergeThemePacks,
  optimizedImage,
  optimizedSrcset,
  resolveThemePack
} from '../../src/lib/theme/packs';
import { parseThemeStudioConfig } from '../../src/lib/server/workspace/themes';

describe('theme packs', () => {
  it('exposes built-in ACG theme packs with valid image paths', () => {
    expect(BUILTIN_THEME_PACKS.length).toBeGreaterThanOrEqual(4);
    for (const pack of BUILTIN_THEME_PACKS) {
      expect(isSafeThemeImageUrl(pack.images.heroBanner)).toBe(true);
      expect(isSafeThemeImageUrl(pack.images.avatar)).toBe(true);
      expect(isSafeThemeImageUrl(pack.images.profileCard)).toBe(true);
      expect(isSafeThemeImageUrl(pack.images.workspaceBg)).toBe(true);
      expect(isSafeThemeImageUrl(pack.images.loginHero)).toBe(true);
    }
  });

  it('rejects unsafe image URLs and external links', () => {
    expect(isSafeThemeImageUrl('https://img.example.com/a.webp')).toBe(true);
    expect(isSafeThemeImageUrl('/content-assets/article/hello/cover.jpg')).toBe(true);
    expect(isSafeThemeImageUrl('/media/public/abc')).toBe(false);
    expect(isSafeThemeImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeThemeImageUrl('http://insecure.example.com/a.jpg')).toBe(false);
    expect(isSafeThemeImageUrl('/images/../secret')).toBe(false);
    expect(isSafeExternalLink('https://example.com')).toBe(true);
    expect(isSafeExternalLink('javascript:alert(1)')).toBe(false);
  });

  it('merges custom packs and falls back cleanly', () => {
    const merged = mergeThemePacks([
      {
        id: 'my-custom',
        name: '自定义樱花',
        tagline: '春光',
        accent: 'pink',
        hue: 350,
        mode: 'light',
        images: {
          heroBanner: 'https://img.example.com/hero.jpg',
          avatar: 'https://img.example.com/avatar.jpg',
          profileCard: 'https://img.example.com/card.jpg',
          workspaceBg: 'https://img.example.com/bg.jpg',
          loginHero: 'https://img.example.com/login.jpg'
        }
      }
    ]);
    expect(merged.some((p) => p.id === 'my-custom')).toBe(true);
    expect(resolveThemePack(merged, 'my-custom').name).toBe('自定义樱花');
    expect(resolveThemePack(merged, 'nonexistent').id).toBe(BUILTIN_THEME_PACKS[0].id);
  });

  it('parses invalid stored config safely to defaults', () => {
    const parsed = parseThemeStudioConfig({ invalid: true });
    expect(parsed.activePublicThemeId).toBe('makeine-summer');
    expect(parsed.workspaceBackdrop).toBe('soft');
  });
});

describe('theme pack hardening', () => {
  const customPack = {
    id: 'ok-pack',
    name: '保留',
    tagline: '',
    accent: 'pink',
    hue: 350,
    mode: 'light',
    images: {
      heroBanner: '/images/makeine-img_visual04.jpg',
      avatar: '/images/makeine-anna.png',
      profileCard: '/images/makeine-img_visual05.jpg',
      workspaceBg: '/images/makeine-img_visual07.jpg',
      loginHero: '/images/makeine-img_visual07.jpg'
    }
  };

  it('rejects URLs that could break out of a CSS url("…") or expose private media', () => {
    expect(isSafeThemeImageUrl('https://a.example/x.png");position:fixed;background:url("https://b/y')).toBe(false);
    expect(isSafeThemeImageUrl('https://a.example/x (1).png')).toBe(false);
    expect(isSafeThemeImageUrl('https://a.example/x\\y.png')).toBe(false);
    expect(isSafeThemeImageUrl('/media/private/abc?variant=display')).toBe(false);
    expect(isSafeThemeImageUrl('/images/%2e%2e/clippings-assets/secret/a.png')).toBe(false);
    expect(isSafeThemeImageUrl('/images/a\x00.png')).toBe(false);
    expect(isSafeThemeImageUrl('https://user:pass@img.example/a.png')).toBe(false);
    expect(isSafeExternalLink('/\\evil.test')).toBe(false);
    expect(isSafeExternalLink('/workspace')).toBe(false);
    expect(isSafeExternalLink('/clippings/secret')).toBe(false);
    expect(isSafeExternalLink('/logout')).toBe(false);
    expect(isSafeExternalLink('https://user:pass@example.com')).toBe(false);
    expect(isSafeExternalLink('/articles/hello')).toBe(true);
  });

  it('repairs a stored pack whose image URLs became invalid instead of dropping it', () => {
    const legacy = {
      ...customPack,
      id: 'legacy-pack',
      images: {
        ...customPack.images,
        heroBanner: '/media/private/abc?variant=display',
        heroBannerMobile: 'https://img.example/a (1).jpg'
      }
    };
    const parsed = parseThemeStudioConfig({
      activePublicThemeId: 'legacy-pack',
      activeWorkspaceThemeId: 'makeine-summer',
      workspaceBackdrop: 'soft',
      allowVisitorSwitch: true,
      customPacks: [legacy]
    });
    expect(parsed.activePublicThemeId).toBe('legacy-pack');
    const pack = parsed.customPacks[0];
    expect(pack.name).toBe('保留');
    expect(isSafeThemeImageUrl(pack.images.heroBanner)).toBe(true);
    expect(pack.images.heroBannerMobile).toBeUndefined();
    expect(pack.images.avatar).toBe(customPack.images.avatar);
  });

  it('keeps valid custom packs when one stored pack is invalid', () => {
    const parsed = parseThemeStudioConfig({
      activePublicThemeId: 'ok-pack',
      activeWorkspaceThemeId: 'makeine-summer',
      workspaceBackdrop: 'vivid',
      allowVisitorSwitch: false,
      customPacks: [customPack, { ...customPack, id: 'Broken ID!' }]
    });
    expect(parsed.customPacks.map((p) => p.id)).toEqual(['ok-pack']);
    expect(parsed.activePublicThemeId).toBe('ok-pack');
    expect(parsed.workspaceBackdrop).toBe('vivid');
    expect(parsed.allowVisitorSwitch).toBe(false);
  });
});

describe('optimized built-in images', () => {
  it('maps built-in artwork to the smallest WebP variant covering 2x density', () => {
    expect(optimizedImage('/images/makeine-img_visual03.jpg', 800)).toBe('/images/opt/makeine-img_visual03-1600.webp');
    expect(optimizedImage('/images/makeine-img_visual03.jpg', 260)).toBe('/images/opt/makeine-img_visual03-800.webp');
    expect(optimizedImage('/images/chihiro-night.webp', 120)).toBe('/images/opt/chihiro-night-360.webp');
    expect(optimizedImage('/images/makeine-anna.png', 40)).toBe('/images/opt/makeine-anna-96.webp');
    expect(optimizedSrcset('/images/makeine-img_visual03.jpg')).toContain('-1600.webp 1600w');
  });

  it('leaves custom and external images unchanged', () => {
    expect(optimizedImage('https://img.example.com/a.jpg', 800)).toBe('https://img.example.com/a.jpg');
    expect(optimizedImage('/media/public/abc', 800)).toBe('/media/public/abc');
    expect(optimizedSrcset('/media/public/abc')).toBeNull();
  });

  it('has a generated file for every built-in variant', () => {
    for (const pack of BUILTIN_THEME_PACKS)
      for (const url of Object.values(pack.images))
        if (typeof url === 'string' && url.startsWith('/images/'))
          for (const width of [100, 300, 800]) {
            const mapped = optimizedImage(url, width);
            expect(existsSync(`static${mapped}`), mapped).toBe(true);
          }
  });
});
