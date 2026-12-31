import { createHmac } from 'node:crypto';

const windowMs = 15 * 60_000;
type RateEntry = { count: number; resetAt: number };

function sweepExpired(entries: Map<string, RateEntry>, now: number): void {
  for (const [key, value] of entries) if (value.resetAt <= now) entries.delete(key);
}

export class LoginRateLimiter {
  private readonly sources = new Map<string, RateEntry>();
  private readonly accounts = new Map<string, RateEntry>();
  private lastSweep = -Infinity;
  constructor(
    private readonly clock: () => number = Date.now,
    private readonly maxSourceEntries = 4096,
    private readonly maxAccountEntries = 256
  ) {}
  get size(): number {
    return this.sources.size + this.accounts.size;
  }
  allow(source: string, account = 'owner', limit = 10, secret = 'test-only'): boolean {
    const now = this.clock();
    if (now - this.lastSweep >= 60_000) {
      sweepExpired(this.sources, now);
      sweepExpired(this.accounts, now);
      this.lastSweep = now;
    }
    const digest = (value: string) => createHmac('sha256', secret).update(value).digest('hex');
    const consume = (entries: Map<string, RateEntry>, key: string, maxEntries: number) => {
      const previous = entries.get(key);
      const current =
        previous && previous.resetAt > now
          ? { ...previous, count: Math.min(previous.count + 1, 1_000_000) }
          : { count: 1, resetAt: now + windowMs };
      entries.delete(key);
      if (entries.size >= maxEntries) {
        sweepExpired(entries, now);
        while (entries.size >= maxEntries) {
          const oldest = entries.keys().next().value;
          if (!oldest) break;
          entries.delete(oldest);
        }
      }
      entries.set(key, current);
      return current.count;
    };
    // Blocked source requests do not consume the shared account budget, and source floods cannot evict account ceilings.
    if (consume(this.sources, `source:${digest(source)}`, this.maxSourceEntries) > limit) return false;
    return consume(this.accounts, `account:${digest(account)}`, this.maxAccountEntries) <= limit * 10;
  }
}
const limiter = new LoginRateLimiter();
export function allowLogin(source: string, account = 'owner', limit = 10, secret = 'test-only'): boolean {
  return limiter.allow(source, account, limit, secret);
}
