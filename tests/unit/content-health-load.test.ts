import { beforeEach, expect, it, vi } from 'vitest';
const health = vi.hoisted(() => vi.fn().mockResolvedValue({ available: true, counts: { drafts: 7 } }));
vi.mock('$lib/server/operations/content-health', () => ({ getContentHealth: health }));
vi.mock('$lib/server/backup/status', () => ({ streams: [], readStatus: vi.fn() }));
import { load } from '../../src/routes/workspace/operations/+page.server';

beforeEach(() => {
  health.mockClear();
});
it('checks ownership before accessing private content health', async () => {
  await expect(load({ locals: { owner: null } } as Parameters<typeof load>[0])).rejects.toMatchObject({ status: 401 });
  expect(health).not.toHaveBeenCalled();
});
it('returns the read-only health result only to the authenticated workspace loader', async () => {
  const result = await load({ locals: { owner: { account: 'owner' } } } as unknown as Parameters<typeof load>[0]);
  expect(result).toMatchObject({ contentHealth: { available: true, counts: { drafts: 7 } } });
  expect(health).toHaveBeenCalledOnce();
});
