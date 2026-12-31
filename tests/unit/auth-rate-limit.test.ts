import { expect, it } from 'vitest';
import { LoginRateLimiter } from '../../src/lib/server/auth/rate-limit.js';

it('keeps a blocked source from consuming another source account budget', () => {
  const limiter = new LoginRateLimiter();
  for (let attempt = 0; attempt < 10; attempt++) expect(limiter.allow('attacker')).toBe(true);
  for (let attempt = 0; attempt < 110; attempt++) expect(limiter.allow('attacker')).toBe(false);
  expect(limiter.allow('owner-device')).toBe(true);
});
it('shares the account ceiling across otherwise allowed sources', () => {
  const limiter = new LoginRateLimiter();
  for (let source = 0; source < 10; source++)
    for (let attempt = 0; attempt < 10; attempt++) expect(limiter.allow(`source-${source}`)).toBe(true);
  expect(limiter.allow('another-source')).toBe(false);
});
it('expires windows at their deadline and periodically discards expired entries', () => {
  let now = 0;
  const limiter = new LoginRateLimiter(() => now);
  for (let attempt = 0; attempt < 10; attempt++) limiter.allow('device');
  expect(limiter.allow('device')).toBe(false);
  now = 15 * 60000 - 1;
  expect(limiter.allow('device')).toBe(false);
  now++;
  expect(limiter.allow('device')).toBe(true);
  now += 15 * 60000;
  expect(limiter.allow('different-device')).toBe(true);
});
it('keeps OAuth and password account budgets separate and isolates signing keys', () => {
  const limiter = new LoginRateLimiter();
  for (let source = 0; source < 10; source++)
    for (let attempt = 0; attempt < 10; attempt++) limiter.allow(`oauth-${source}`, 'github');
  expect(limiter.allow('new-oauth', 'github')).toBe(false);
  expect(limiter.allow('password-device', 'owner')).toBe(true);
  expect(limiter.allow('new-oauth', 'github', 10, 'rotated')).toBe(true);
});

it('caps source map size without evicting the shared account ceiling under distributed floods', () => {
  let now = 1000;
  const limiter = new LoginRateLimiter(() => now, 32);
  for (let i = 0; i < 100; i++) expect(limiter.allow(`src-${i}`, 'owner', 10, 'sec')).toBe(true);
  expect(limiter.allow('src-100', 'owner', 10, 'sec')).toBe(false);
  for (let i = 101; i < 200; i++) expect(limiter.allow(`src-${i}`, 'owner', 10, 'sec')).toBe(false);
  expect(limiter.size).toBeLessThanOrEqual(33);
  now += 15 * 60_000;
  expect(limiter.allow('owner-device', 'owner', 10, 'sec')).toBe(true);
});
