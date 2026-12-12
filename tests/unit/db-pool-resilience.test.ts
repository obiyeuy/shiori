import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDbPool } from '../../src/lib/server/db/client.js';

describe('database pool resilience', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('survives idle-client errors such as a database restart instead of crashing the process', async () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('SESSION_SECRET', 'pool-resilience-test-session-secret-123456');
    vi.stubEnv('DATABASE_URL', 'postgres://user@127.0.0.1:1/none');
    const pool = createDbPool({ connectionString: 'postgres://user@127.0.0.1:1/none' });
    const fatal = Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' });
    // An EventEmitter with no 'error' listener throws on emit, which is what killed the web container.
    expect(() => pool.emit('error', fatal)).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0])).toContain('57P01');
    await pool.end();
  });
});
