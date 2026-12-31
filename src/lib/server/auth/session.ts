import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { readSignedCookie, signCookie } from './signed-cookie.js';

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const IDLE_MS = 24 * 60 * 60 * 1000;

export function createSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function isSessionFresh(session: { createdAt: Date; lastSeenAt: Date }, now = new Date()): boolean {
  const age = now.getTime() - session.createdAt.getTime();
  const idle = now.getTime() - session.lastSeenAt.getTime();
  return age >= 0 && idle >= 0 && age < MAX_AGE_MS && idle < IDLE_MS;
}

export function verifyCsrf(origin: string | null, trustedOrigin: string | null): boolean {
  if (!origin || !trustedOrigin) return false;
  try {
    return origin === new URL(origin).origin && origin === new URL(trustedOrigin).origin;
  } catch {
    return false;
  }
}

export const sessionPolicy = {
  maxAgeMs: MAX_AGE_MS,
  idleMs: IDLE_MS,
  sameSite: 'lax' as const,
  httpOnly: true,
  secure: true
};

const sessionSchema = z
  .object({
    iat: z.number().int().nonnegative(),
    lastSeen: z.number().int().nonnegative(),
    reauthAt: z.number().int().nonnegative(),
    sid: z.string().uuid()
  })
  .strict();
export type SessionPayload = z.infer<typeof sessionSchema>;
export function newSession(secret: string, now = Date.now()) {
  const payload: SessionPayload = { iat: now, lastSeen: now, reauthAt: now, sid: randomUUID() };
  return { payload, token: signSession(payload, secret), sessionId: payload.sid };
}
export function signSession(payload: SessionPayload, secret: string): string {
  return signCookie(sessionSchema.parse(payload), secret, 'session');
}
export function readSession(token: string, secret: string, now = Date.now()): SessionPayload | null {
  const result = sessionSchema.safeParse(readSignedCookie(token, secret, 'session'));
  if (!result.success) return null;
  const value = result.data;
  return value.iat <= value.lastSeen &&
    value.iat <= value.reauthAt &&
    value.reauthAt <= value.lastSeen &&
    value.lastSeen <= now &&
    now - value.iat < MAX_AGE_MS &&
    now - value.lastSeen < IDLE_MS
    ? value
    : null;
}
export function sessionCookieOptions(origin: URL, payload: SessionPayload, now = Date.now()) {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: origin.protocol === 'https:',
    maxAge: Math.max(0, Math.ceil((payload.iat + MAX_AGE_MS - now) / 1000))
  };
}
