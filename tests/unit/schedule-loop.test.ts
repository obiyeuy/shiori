import { afterEach, describe, expect, it, vi } from 'vitest';
import { startScheduleLoop } from '../../src/lib/server/publish/schedule-loop';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('in-process schedule loop', () => {
  it('scans immediately, then on every interval without overlapping', async () => {
    vi.useFakeTimers();
    const scan = vi.fn().mockResolvedValue({ completed: 0 });
    const loop = startScheduleLoop({ scan, recordFailure: vi.fn(), log: () => {}, intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(scan).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(scan).toHaveBeenCalledTimes(3);
    await loop.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(scan).toHaveBeenCalledTimes(3);
  });

  it('records a failed scan and keeps running', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const scan = vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue({ completed: 1 });
    const recordFailure = vi.fn().mockResolvedValue(undefined);
    const loop = startScheduleLoop({ scan, recordFailure, log: () => {}, intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(recordFailure).toHaveBeenCalledOnce();
    expect(scan).toHaveBeenCalledTimes(2);
    await loop.stop();
  });
});
