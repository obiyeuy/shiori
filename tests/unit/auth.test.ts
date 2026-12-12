import { describe, expect, it } from 'vitest';
import {
  newSession,
  readSession,
  signSession,
  sessionPolicy,
  verifyCsrf,
  sessionCookieOptions
} from '../../src/lib/server/auth/session.js';
import { signCookie } from '../../src/lib/server/auth/signed-cookie.js';
import {
  authenticatePassword,
  authenticateGithub,
  resolveSession,
  requireRecentAuthentication,
  reauthenticate
} from '../../src/lib/server/auth/service.js';
import { hashPassword } from '../../src/lib/server/auth/password.js';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';

const secret = 'signed-session-test-secret-at-least-32';
const now = Date.parse('2026-12-01T12:00:00Z');
const config = () => parseRuntimeConfig({ SESSION_SECRET: secret, NODE_ENV: 'test' });
describe('signed owner sessions', () => {
  it('authenticates payloads and rejects tampering, malformed signatures and secret rotation', () => {
    const session = newSession(secret, now);
    expect(readSession(session.token, secret, now)).toEqual(session.payload);
    const [body, signature] = session.token.split('.');
    const changed = Buffer.from(JSON.stringify({ ...session.payload, reauthAt: now + 1 })).toString('base64url');
    for (const token of ['', 'bad', body + '.x', changed + '.' + signature, session.token + '.extra', 'x'.repeat(5000)])
      expect(readSession(token, secret, now)).toBeNull();
    expect(readSession(session.token, secret + 'rotated', now)).toBeNull();
    expect(readSession(signCookie(session.payload, secret, 'oauth'), secret, now)).toBeNull();
  });
  it('enforces absolute and idle deadlines and rejects future or inconsistent timestamps', () => {
    const { payload, token } = newSession(secret, now);
    expect(readSession(token, secret, now + sessionPolicy.idleMs - 1)).not.toBeNull();
    expect(readSession(token, secret, now + sessionPolicy.idleMs)).toBeNull();
    expect(readSession(token, secret, now - 1)).toBeNull();
    const active = signSession({ ...payload, lastSeen: now + sessionPolicy.maxAgeMs - 1 }, secret);
    expect(readSession(active, secret, now + sessionPolicy.maxAgeMs - 1)).not.toBeNull();
    expect(readSession(active, secret, now + sessionPolicy.maxAgeMs)).toBeNull();
    expect(readSession(signSession({ ...payload, reauthAt: now + 1 }, secret), secret, now + 1)).toBeNull();
    expect(readSession(signCookie({ ...payload, sid: 1 }, secret, 'session'), secret, now)).toBeNull();
  });
  it('slides idle activity without extending the original absolute deadline', () => {
    const { payload } = newSession(secret, now);
    const active = { ...payload, lastSeen: now + 23 * 3600000 };
    expect(readSession(signSession(active, secret), secret, now + 25 * 3600000)).toEqual(active);
    expect(sessionCookieOptions(new URL('http://100.64.1.1'), active, active.lastSeen)).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      maxAge: (7 * 24 - 23) * 3600
    });
    expect(sessionCookieOptions(new URL('https://private.example'), active, active.lastSeen).secure).toBe(true);
  });
  it('accepts the existing Argon2 digest format and disables login without configured credentials', async () => {
    const password = 'existing-owner-test-secret';
    const ownerConfig = { ...config(), ownerPasswordDigest: await hashPassword(password) };
    const session = await authenticatePassword(ownerConfig, password);
    const owner = resolveSession(ownerConfig, session.token)!;
    expect(owner).toMatchObject({ userId: 'owner', sessionId: session.sessionId });
    await expect(authenticatePassword(ownerConfig, 'wrong')).rejects.toThrow('invalid credentials');
    await expect(authenticatePassword(config(), password)).rejects.toThrow('invalid credentials');
    expect(resolveSession(config(), session.token)).toBeNull();
    expect(() => authenticateGithub(config(), '123')).toThrow();
    const githubConfig = { ...config(), github: { ownerId: '123', clientId: 'client', clientSecret: 'secret' } };
    expect(resolveSession(githubConfig, authenticateGithub(githubConfig, '123').token)).not.toBeNull();
    expect(() => authenticateGithub(githubConfig, '456')).toThrow();
    const renewed = await reauthenticate(ownerConfig, owner, password);
    expect(readSession(renewed.token, secret)).toMatchObject({ iat: session.payload.iat, sid: session.payload.sid });
    expect(() => requireRecentAuthentication(owner, session.payload.reauthAt + 600000 - 1)).not.toThrow();
    expect(() => requireRecentAuthentication(owner, session.payload.reauthAt + 600000)).toThrow();
  });
  it('requires matching request origins for CSRF protection', () => {
    expect(verifyCsrf('https://site.example', 'https://site.example/path')).toBe(true);
    for (const origin of [null, 'null', 'https://other.example'])
      expect(verifyCsrf(origin, 'https://site.example')).toBe(false);
  });
});
