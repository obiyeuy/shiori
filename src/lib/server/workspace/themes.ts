import type { Pool } from 'pg';
import { audit } from '../audit/events.js';
import type { OwnerContext } from '../auth/service.js';
import { transaction } from '../db/transaction.js';
import { readPublicTheme } from './identity.js';
import { requireWorkspaceSession } from './service.js';
import { z } from 'zod';
import {
  DEFAULT_THEME_STUDIO_CONFIG,
  isSafeExternalLink,
  isSafeThemeImageUrl,
  mergeThemePacks,
  resolveThemePack,
  type ThemePack,
  type ThemeStudioConfig
} from '../../theme/packs.js';

const imageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine(isSafeThemeImageUrl, '图片地址仅支持站内图片路径或 HTTPS 链接');

const optionalImageUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => !v || isSafeThemeImageUrl(v), '图片地址仅支持站内图片路径或 HTTPS 链接')
  .optional();

export const themeImageSlotsSchema = z.object({
  heroBanner: imageUrlSchema,
  heroBannerMobile: optionalImageUrlSchema,
  avatar: imageUrlSchema,
  profileCard: imageUrlSchema,
  workspaceBg: imageUrlSchema,
  loginHero: imageUrlSchema,
  credit: z.string().trim().max(120).optional(),
  source: z.string().trim().max(500).refine(isSafeExternalLink, '来源链接仅支持 HTTP(S) 或站内路径').optional(),
  focusX: z.number().int().min(0).max(100).optional(),
  focusY: z.number().int().min(0).max(100).optional()
});

export const themePackSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-_]*$/, '主题 ID 仅支持小写字母、数字、短横线和下划线'),
  name: z.string().trim().min(1).max(40),
  tagline: z.string().trim().max(120),
  builtin: z.boolean().optional(),
  accent: z.enum(['purple', 'blue', 'pink', 'yellow', 'graphite']),
  hue: z.number().int().min(0).max(360),
  mode: z.enum(['system', 'light', 'dark']),
  images: themeImageSlotsSchema
});

export const themeStudioConfigSchema = z.object({
  activePublicThemeId: z.string().trim().min(1).max(64),
  activeWorkspaceThemeId: z.string().trim().min(1).max(64),
  workspaceBackdrop: z.enum(['vivid', 'soft', 'minimal']),
  allowVisitorSwitch: z.boolean(),
  customPacks: z.array(themePackSchema).max(20)
});

/**
 * Parse stored config field by field. A single invalid pack (e.g. after a schema tightening) must not
 * reset everything, because the next save would then permanently overwrite all custom packs.
 */
export function parseThemeStudioConfig(value: unknown): ThemeStudioConfig {
  const parsed = themeStudioConfigSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  if (!value || typeof value !== 'object') return DEFAULT_THEME_STUDIO_CONFIG;
  const raw = value as Record<string, unknown>;
  const field = <K extends keyof ThemeStudioConfig>(key: K): ThemeStudioConfig[K] => {
    const result = themeStudioConfigSchema.shape[key].safeParse(raw[key]);
    return result.success ? (result.data as ThemeStudioConfig[K]) : DEFAULT_THEME_STUDIO_CONFIG[key];
  };
  const packs = Array.isArray(raw.customPacks) ? raw.customPacks.slice(0, 20) : [];
  const customPacks = packs.flatMap((pack) => {
    const result = themePackSchema.safeParse(pack);
    return result.success ? [result.data] : [];
  });
  if (customPacks.length !== packs.length)
    console.warn(`[theme] dropped ${packs.length - customPacks.length} invalid stored theme pack(s)`);
  return {
    activePublicThemeId: field('activePublicThemeId'),
    activeWorkspaceThemeId: field('activeWorkspaceThemeId'),
    workspaceBackdrop: field('workspaceBackdrop'),
    allowVisitorSwitch: field('allowVisitorSwitch'),
    customPacks
  };
}

export async function readThemeStudio(pool: Pool): Promise<{
  config: ThemeStudioConfig;
  packs: ThemePack[];
  activePublicPack: ThemePack;
  activeWorkspacePack: ThemePack;
}> {
  let raw: unknown;
  try {
    raw = (await pool.query("SELECT value FROM site_settings WHERE key='theme_studio'")).rows[0]?.value;
  } catch {
    raw = undefined;
  }
  const config = parseThemeStudioConfig(raw);
  const packs = mergeThemePacks(config.customPacks);
  return {
    config,
    packs,
    activePublicPack: resolveThemePack(packs, config.activePublicThemeId),
    activeWorkspacePack: resolveThemePack(packs, config.activeWorkspaceThemeId)
  };
}

/**
 * Save the theme studio. Like other site-wide settings this requires a recently re-authenticated
 * session and is audited. When the public default pack changes, its accent/hue/mode become the
 * public colour defaults so pack and palette never disagree; the scene-background toggle is kept.
 */
export async function saveThemeStudio(
  pool: Pool,
  owner: OwnerContext,
  input: ThemeStudioConfig
): Promise<ThemeStudioConfig> {
  const value = themeStudioConfigSchema.parse(input);
  return transaction(pool, async (db) => {
    await requireWorkspaceSession(db, owner, true);
    const previous = await db.query<{ key: string; value: unknown }>(
      "SELECT key, value FROM site_settings WHERE key IN ('theme_studio','public_theme') FOR UPDATE"
    );
    const stored = new Map(previous.rows.map((row) => [row.key, row.value]));
    const before = parseThemeStudioConfig(stored.get('theme_studio'));
    await db.query(
      "INSERT INTO site_settings(key,value) VALUES('theme_studio',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      [JSON.stringify(value)]
    );
    const publicPackChanged = !stored.has('theme_studio') || before.activePublicThemeId !== value.activePublicThemeId;
    if (publicPackChanged) {
      const pack = resolveThemePack(mergeThemePacks(value.customPacks), value.activePublicThemeId);
      const current = readPublicTheme(stored.get('public_theme'));
      await db.query(
        "INSERT INTO site_settings(key,value) VALUES('public_theme',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [JSON.stringify({ ...current, accent: pack.accent, hue: pack.hue, mode: pack.mode })]
      );
    }
    await audit(
      db,
      'site.theme_studio.saved',
      { activePublicThemeId: value.activePublicThemeId, customPacks: value.customPacks.length },
      owner.userId
    );
    return value;
  });
}
