import { createHmac } from 'node:crypto';

const windowMs = 15 * 60_000;
export class LoginRateLimiter {
  private readonly entries = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = -Infinity;
  constructor(private readonly clock: () => number = Date.now) {}
  allow(source: string, account = 'owner', limit = 10, secret = 'test-only'): boolean {
    const now = this.clock();
    if (now - this.lastSweep >= 60_000) {
      for (const [key, value] of this.entries) if (value.resetAt <= now) this.entries.delete(key);
      this.lastSweep = now;
    }
    const digest = (value: string) => createHmac('sha256', secret).update(value).digest('hex');
    const consume = (key: string) => {
      const previous = this.entries.get(key);
      const current =
        previous && previous.resetAt > now
          ? { ...previous, count: Math.min(previous.count + 1, 1_000_000) }
          : { count: 1, resetAt: now + windowMs };
      this.entries.set(key, current);
      return current.count;
    };
    // Blocked source requests do not consume the shared account budget.
    if (consume(`source:${digest(source)}`) > limit) return false;
    return consume(`account:${digest(account)}`) <= limit * 10;
  }
}
const limiter = new LoginRateLimiter();
export function allowLogin(source: string, account = 'owner', limit = 10, secret = 'test-only'): boolean {
  return limiter.allow(source, account, limit, secret);
}
