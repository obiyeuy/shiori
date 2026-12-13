import { createHmac, timingSafeEqual } from 'node:crypto';

export function signCookie(payload: unknown, secret: string, purpose: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${purpose}:${body}`).digest('base64url');
  return `${body}.${signature}`;
}

export function readSignedCookie(token: string, secret: string, purpose: string): unknown {
  if (token.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [body, signature] = token.split('.');
  const expected = createHmac('sha256', secret).update(`${purpose}:${body}`).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (
    actual.toString('base64url') !== signature ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  )
    return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
