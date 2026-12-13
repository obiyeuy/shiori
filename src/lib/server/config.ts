import { z } from 'zod';
import { isIP } from 'node:net';

const envSchema = z.object({
  SESSION_SECRET: z.string().min(32),
  // Compose expands unquoted `$` in env files; reject a mangled digest at startup instead of
  // failing every login silently.
  OWNER_PASSWORD_DIGEST: z
    .string()
    .regex(/^\$argon2(id|i|d)\$/, 'OWNER_PASSWORD_DIGEST must be an Argon2 PHC string')
    .optional(),
  PRIVATE_SITE_ORIGINS: z.string().optional(),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .default('personal_site_session'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  BACKUP_STATUS_ROOT: z.string().default('./.local/backup-status'),
  CONTENT_ROOT: z.string().min(1).default('./site-content'),
  PUBLIC_SITE_URL: z.string().url().default('http://127.0.0.1:5173'),
  // Additional public origins served by the same process.
  EXTRA_SITE_ORIGINS: z.string().optional(),
  // Origins allowed to embed public pages in a frame (comma-separated), e.g. a dashboard.
  FRAME_ANCESTORS: z.string().optional(),
  TAILSCALE_HTTP: z.enum(['true', 'false']).default('false'),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_OWNER_ID: z.string().regex(/^\d+$/).optional()
});

export type RuntimeConfig = {
  sessionSecret: string;
  ownerPasswordDigest?: string;
  privateSiteOrigins: string[];
  frameAncestors: string[];
  sessionCookieName: string;
  backupStatusRoot: string;
  contentRoot: string;
  publicSiteUrl: string;
  trustedOrigins: string[];
  nodeEnv: 'development' | 'test' | 'production';
  github?: { clientId: string; clientSecret: string; ownerId: string };
};

export function parseRuntimeConfig(input: Record<string, string | undefined>): RuntimeConfig {
  const normalized = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value === '' ? undefined : value])
  );
  const parsed = envSchema.parse(normalized);
  const siteOrigin = (value: string, name: string) => {
    const origin = new URL(value);
    if (
      !['http:', 'https:'].includes(origin.protocol) ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    )
      throw new Error(`${name} must be an origin`);
    const [firstOctet, secondOctet] = origin.hostname.split('.').map(Number);
    const tailscaleOrigin =
      parsed.TAILSCALE_HTTP === 'true' &&
      isIP(origin.hostname) === 4 &&
      firstOctet === 100 &&
      secondOctet >= 64 &&
      secondOctet <= 127;
    if (
      parsed.NODE_ENV === 'production' &&
      origin.protocol !== 'https:' &&
      !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) &&
      !tailscaleOrigin
    )
      throw new Error('Production requires HTTPS');
    return origin.origin;
  };
  const publicSiteUrl = siteOrigin(parsed.PUBLIC_SITE_URL, 'PUBLIC_SITE_URL');
  const extraOrigins = (parsed.EXTRA_SITE_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => siteOrigin(value, 'EXTRA_SITE_ORIGINS'));
  const privateSiteOrigins = [
    ...new Set(
      parsed.PRIVATE_SITE_ORIGINS?.trim()
        ? parsed.PRIVATE_SITE_ORIGINS.split(',')
            .map((value) => value.trim())
            .filter(Boolean)
            .map((value) => siteOrigin(value, 'PRIVATE_SITE_ORIGINS'))
        : parsed.NODE_ENV === 'development'
          ? [publicSiteUrl]
          : []
    )
  ];
  const trustedOrigins = [...new Set([publicSiteUrl, ...extraOrigins, ...privateSiteOrigins])];
  const frameAncestors = [
    ...new Set(
      (parsed.FRAME_ANCESTORS ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => siteOrigin(value, 'FRAME_ANCESTORS'))
    )
  ];
  const githubValues = [parsed.GITHUB_CLIENT_ID, parsed.GITHUB_CLIENT_SECRET, parsed.GITHUB_OWNER_ID];
  if (githubValues.some(Boolean) && githubValues.some((value) => !value)) {
    throw new Error('GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and GITHUB_OWNER_ID must be configured together');
  }
  return {
    sessionSecret: parsed.SESSION_SECRET,
    ownerPasswordDigest: parsed.OWNER_PASSWORD_DIGEST,
    privateSiteOrigins,
    frameAncestors,
    sessionCookieName: parsed.SESSION_COOKIE_NAME,
    backupStatusRoot: parsed.BACKUP_STATUS_ROOT,
    contentRoot: parsed.CONTENT_ROOT,
    publicSiteUrl,
    trustedOrigins,
    nodeEnv: parsed.NODE_ENV,
    github:
      parsed.GITHUB_CLIENT_ID && parsed.GITHUB_CLIENT_SECRET && parsed.GITHUB_OWNER_ID
        ? {
            clientId: parsed.GITHUB_CLIENT_ID,
            clientSecret: parsed.GITHUB_CLIENT_SECRET,
            ownerId: parsed.GITHUB_OWNER_ID
          }
        : undefined
  };
}

export function isPrivateOrigin(config: Pick<RuntimeConfig, 'privateSiteOrigins'>, origin: string): boolean {
  return config.privateSiteOrigins.includes(origin);
}

/** Whether a request origin is one of the site's own entrances. */
export function isTrustedOrigin(config: Pick<RuntimeConfig, 'trustedOrigins'>, origin: string): boolean {
  return config.trustedOrigins.includes(origin);
}

export function runtimeConfigFromEnv(): RuntimeConfig {
  return parseRuntimeConfig(process.env);
}
