import site from '../../config/site.json';
import themeStudio from '../../config/theme-studio.json';
import { isSafeExternalLink, isSafeThemeImageUrl } from '../../theme/packs.js';
import { z } from 'zod';

export const publicThemeSchema = z
  .object({
    accent: z.enum(['purple', 'blue', 'pink', 'yellow', 'graphite']),
    hue: z.number().int().min(0).max(360),
    mode: z.enum(['system', 'light', 'dark']),
    sceneBackground: z.boolean()
  })
  .strict();
export type PublicTheme = z.infer<typeof publicThemeSchema>;
export const defaultPublicTheme: PublicTheme = { accent: 'purple', hue: 275, mode: 'system', sceneBackground: true };

export function readPublicTheme(value: unknown): PublicTheme {
  const parsed = publicThemeSchema.safeParse(value);
  if (!parsed.success) console.warn('[config] Invalid public theme; using defaults');
  return parsed.success ? parsed.data : { ...defaultPublicTheme };
}
const themeStudioSource: unknown = themeStudio;
const themeStudioData =
  themeStudioSource && typeof themeStudioSource === 'object' ? (themeStudioSource as Record<string, unknown>) : {};
export function siteIdentity(value: unknown = site, theme: unknown = themeStudioData.publicTheme) {
  const raw: {
    siteName?: string;
    intro?: string;
    banner?: unknown;
    status?: { text?: string; updatedAt?: string };
    socialLinks?: unknown;
  } = value && typeof value === 'object' ? value : {};
  const rawBanner = raw.banner && typeof raw.banner === 'object' ? (raw.banner as Record<string, unknown>) : null;
  const banner = rawBanner
    ? {
        desktop:
          typeof rawBanner.desktop === 'string' && isSafeThemeImageUrl(rawBanner.desktop)
            ? rawBanner.desktop.trim()
            : null,
        mobile:
          typeof rawBanner.mobile === 'string' && isSafeThemeImageUrl(rawBanner.mobile)
            ? rawBanner.mobile.trim()
            : null,
        x:
          typeof rawBanner.x === 'number' && Number.isFinite(rawBanner.x)
            ? Math.min(100, Math.max(0, rawBanner.x))
            : 50,
        y:
          typeof rawBanner.y === 'number' && Number.isFinite(rawBanner.y)
            ? Math.min(100, Math.max(0, rawBanner.y))
            : 50,
        credit: typeof rawBanner.credit === 'string' ? rawBanner.credit.trim().slice(0, 120) : '',
        source:
          typeof rawBanner.source === 'string' && isSafeExternalLink(rawBanner.source)
            ? rawBanner.source.trim().slice(0, 500)
            : ''
      }
    : null;
  const status =
    typeof raw?.status?.text === 'string' && raw.status.text.trim()
      ? {
          text: raw.status.text.trim().slice(0, 120),
          updatedAt:
            typeof raw.status.updatedAt === 'string' && Number.isFinite(Date.parse(raw.status.updatedAt))
              ? raw.status.updatedAt
              : null
        }
      : null;
  const socialLinks: { label: string; url: string }[] = Array.isArray(raw?.socialLinks)
    ? raw.socialLinks
        .filter((link: unknown): link is { label: string; url: string } => {
          if (!link || typeof link !== 'object') return false;
          const l = link as Record<string, unknown>;
          if (
            typeof l.label !== 'string' ||
            !l.label.trim() ||
            typeof l.url !== 'string' ||
            /[\s\\\u0000-\u001f\u007f]/.test(l.url)
          )
            return false;
          try {
            const parsed = new URL(l.url);
            return ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
          } catch {
            return false;
          }
        })
        .slice(0, 5)
        .map((l: { label: string; url: string }) => ({ label: l.label.trim(), url: l.url }))
    : [];
  return {
    status,
    socialLinks,
    banner,
    publicTheme: readPublicTheme(theme),
    siteName: typeof raw?.siteName === 'string' ? raw.siteName : '个人综合站',
    intro: typeof raw?.intro === 'string' ? raw.intro : '这里整理文章与笔记，记录近况，分享作品、工具和有用的资源。'
  };
}
