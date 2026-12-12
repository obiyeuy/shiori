import type { Pool } from 'pg';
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
  return parsed.success ? parsed.data : defaultPublicTheme;
}
export async function siteIdentity(pool: Pool) {
  // One round trip for the three settings every public page needs.
  const rows = (
    await pool.query<{ key: string; value: unknown }>(
      "SELECT key, value FROM site_settings WHERE key IN ('banner','identity','public_theme')"
    )
  ).rows;
  const setting = (key: string) => rows.find((row) => row.key === key)?.value;
  const banner = setting('banner') as
    { desktop: string | null; mobile: string | null; x: number; y: number; credit: string; source: string } | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- free-form JSON, validated field by field below
  const raw = setting('identity') as any;
  const publicTheme = setting('public_theme');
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
          if (typeof l.label !== 'string' || !l.label.trim() || typeof l.url !== 'string') return false;
          try {
            return ['https:', 'http:'].includes(new URL(l.url).protocol);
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
    banner: banner ?? null,
    publicTheme: readPublicTheme(publicTheme),
    siteName: typeof raw?.siteName === 'string' ? raw.siteName : '个人综合站',
    intro: typeof raw?.intro === 'string' ? raw.intro : '这里整理文章与笔记，记录近况，分享作品、工具和有用的资源。'
  };
}
