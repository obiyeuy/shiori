import { afterEach, expect, it, vi } from 'vitest';
import { siteIdentity, defaultPublicTheme, readPublicTheme } from '../../src/lib/server/workspace/identity.js';
import { publicGiscusConfig } from '../../src/lib/server/giscus.js';
import { readServices } from '../../src/lib/server/public-services.js';
import { readThemeStudioFile, readThemeStudio } from '../../src/lib/server/workspace/themes.js';
import { DEFAULT_THEME_STUDIO_CONFIG } from '../../src/lib/theme/packs.js';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
it('reads the packaged identity, banner, comments and service gateway', () => {
  expect(siteIdentity()).toMatchObject({
    siteName: '个人综合站',
    intro: '这里整理文章与笔记，记录近况，分享作品、工具和有用的资源。',
    socialLinks: [],
    banner: { x: 50, y: 50, desktop: null, mobile: null }
  });
  expect(publicGiscusConfig()).toEqual({
    repo: 'obiyeuy/shiori',
    repoId: 'R_kgDOUyDoJA',
    categoryId: 'DIC_kwDOUyDoJM4DHgJl'
  });
  expect(readServices()).toEqual([]);
  vi.stubEnv(
    'PUBLIC_SERVICES_JSON',
    JSON.stringify([
      { name: 'Termix', description: '服务入口、运行状态和备份统一在 Termix 管理。', url: 'http://100.64.0.10:8080/' }
    ])
  );
  expect(readServices()).toEqual([
    { name: 'Termix', description: '服务入口、运行状态和备份统一在 Termix 管理。', url: 'http://100.64.0.10:8080/' }
  ]);
  expect(readThemeStudioFile()).toEqual({ config: DEFAULT_THEME_STUDIO_CONFIG, publicTheme: defaultPublicTheme });
  expect(readThemeStudio().activeWorkspacePack.id).toBe(DEFAULT_THEME_STUDIO_CONFIG.activeWorkspaceThemeId);
});
it('warns and falls back when either theme configuration or service links fail validation', () => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(readThemeStudioFile({ config: null, publicTheme: { hue: 999 } })).toEqual({
    config: DEFAULT_THEME_STUDIO_CONFIG,
    publicTheme: defaultPublicTheme
  });
  expect(readPublicTheme({})).toEqual(defaultPublicTheme);
  expect(readServices([{ name: 'bad', description: '', url: 'javascript:alert(1)' }])).toEqual([]);
  expect(warning).toHaveBeenCalledTimes(4);
});

it('sanitizes custom site identity banner URLs, credit links, and social link credentials', () => {
  const identity = siteIdentity({
    siteName: '测试站',
    socialLinks: [
      { label: '安全', url: 'https://example.com/u' },
      { label: '含凭据', url: 'https://user:pass@example.com/u' },
      { label: '控制字符', url: 'https://example.com/\x7f' }
    ],
    banner: {
      desktop: '/images/%2e%2e/secret.png',
      mobile: 'https://user:pass@img.example/m.png',
      x: 40,
      y: 60,
      credit: '来源',
      source: 'javascript:alert(1)'
    }
  });
  expect(identity.socialLinks).toEqual([{ label: '安全', url: 'https://example.com/u' }]);
  expect(identity.banner).toEqual({
    desktop: null,
    mobile: null,
    x: 40,
    y: 60,
    credit: '来源',
    source: ''
  });
});
