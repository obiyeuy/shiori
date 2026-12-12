import { hashPassword, verifyPassword } from './password.js';
import { createSessionToken, newSession, readSession, signSession, type SessionPayload } from './session.js';
import type { RuntimeConfig } from '../config.js';
import { audit } from '../audit/events.js';

export class AuthenticationError extends Error {}
export type OwnerContext = {
  userId: string;
  sessionId: string;
  reauthenticatedAt: Date;
  session: SessionPayload;
};
let dummy: Promise<string> | undefined;
async function checkPassword(config: RuntimeConfig, password: string): Promise<void> {
  const digest = config.ownerPasswordDigest ?? (await (dummy ??= hashPassword(createSessionToken())));
  const valid = Buffer.byteLength(password) <= 1024 && (await verifyPassword(password, digest).catch(() => false));
  if (!config.ownerPasswordDigest || !valid) throw new AuthenticationError('invalid credentials');
}
export async function authenticatePassword(config: RuntimeConfig, password: string) {
  await checkPassword(config, password);
  const session = newSession(config.sessionSecret);
  audit('session.created', { method: 'password', sessionId: session.sessionId }, 'owner');
  return session;
}
export function resolveSession(config: RuntimeConfig, token: string, now = Date.now()): OwnerContext | null {
  if (!config.ownerPasswordDigest && !config.github) return null;
  const session = readSession(token, config.sessionSecret, now);
  return session
    ? { userId: 'owner', sessionId: session.sid, reauthenticatedAt: new Date(session.reauthAt), session }
    : null;
}
export async function reauthenticate(config: RuntimeConfig, owner: OwnerContext, password: string) {
  await checkPassword(config, password);
  const now = Date.now();
  if (!readSession(signSession(owner.session, config.sessionSecret), config.sessionSecret, now))
    throw new AuthenticationError('session expired');
  const payload = { ...owner.session, lastSeen: now, reauthAt: now };
  audit('session.reauthenticated', { sessionId: owner.sessionId }, owner.userId);
  return { payload, token: signSession(payload, config.sessionSecret) };
}
export function requireRecentAuthentication(owner: OwnerContext, now = Date.now()): void {
  if (now < owner.session.reauthAt || now - owner.session.reauthAt >= 10 * 60_000)
    throw new AuthenticationError('recent reauthentication required');
}
export function authenticateGithub(config: RuntimeConfig, id: string) {
  if (!config.github || id !== config.github.ownerId || !/^\d+$/.test(id))
    throw new AuthenticationError('GitHub identity does not match configured owner');
  const session = newSession(config.sessionSecret);
  audit('session.created', { method: 'github', sessionId: session.sessionId }, 'owner');
  return session;
}
