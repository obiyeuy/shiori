import { describe, expect, it } from 'vitest';
import {
  BUILTIN_THEME_PACKS,
  isSafeExternalLink,
  isSafeThemeImageUrl,
  mergeThemePacks,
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
    expect(isSafeThemeImageUrl('/media/public/abc')).toBe(true);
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
