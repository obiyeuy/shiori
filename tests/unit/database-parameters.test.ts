import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from 'pg';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';
import { createDbPool } from '../../src/lib/server/db/client.js';

afterEach(() => vi.unstubAllEnvs());
const secret = 'database-config-test-session-secret-123456';

describe('independent PostgreSQL parameters', () => {
  it('passes reserved characters unchanged to the actual pg client', async () => {
    for (const [name, value] of Object.entries({
      SESSION_SECRET: secret,
      DATABASE_URL: 'postgres://ignored.invalid/ignored',
      PGHOST: 'db.example',
      PGPORT: '5439',
      PGDATABASE: 'site_test',
      PGUSER: 'owner@test',
      PGPASSWORD: 'literal:#/?%@[] password'
    }))
      vi.stubEnv(name, value);
    const pool = createDbPool();
    try {
      const client = new Client(pool.options);
      const actual = (
        client as unknown as {
          connectionParameters: { host: string; port: number; database: string; user: string; password: string };
        }
      ).connectionParameters;
      expect({
        host: actual.host,
        port: actual.port,
        database: actual.database,
        user: actual.user,
        password: actual.password
      }).toEqual({
        host: 'db.example',
        port: 5439,
        database: 'site_test',
        user: 'owner@test',
        password: 'literal:#/?%@[] password'
      });
    } finally {
      await pool.end();
    }
  });
  it('accepts complete independent fields without DATABASE_URL', () => {
    expect(() =>
      parseRuntimeConfig({
        SESSION_SECRET: secret,
        PGHOST: 'db',
        PGDATABASE: 'site',
        PGUSER: 'owner',
        PGPASSWORD: 'literal:#/?%'
      })
    ).not.toThrow();
  });
  it('preserves an explicitly empty password for trust authentication', async () => {
    const fields = { SESSION_SECRET: secret, PGHOST: 'db', PGDATABASE: 'site', PGUSER: 'owner', PGPASSWORD: '' };
    expect(parseRuntimeConfig(fields).databaseParameters).toEqual({
      host: 'db',
      port: 5432,
      database: 'site',
      user: 'owner',
      password: ''
    });
    for (const [name, value] of Object.entries(fields)) vi.stubEnv(name, value);
    const pool = createDbPool();
    try {
      expect(pool.options.password).toBe('');
    } finally {
      await pool.end();
    }
  });
  it('requires the password field to be explicitly provided', () => {
    expect(() =>
      parseRuntimeConfig({ SESSION_SECRET: secret, PGHOST: 'db', PGDATABASE: 'site', PGUSER: 'owner' })
    ).toThrow(/PGHOST.*PGDATABASE.*PGUSER.*PGPASSWORD/);
  });
  it.each(['PGHOST', 'PGDATABASE', 'PGUSER'])(
    'rejects empty %s even when the password is explicitly empty',
    (field) => {
      expect(() =>
        parseRuntimeConfig({
          SESSION_SECRET: secret,
          PGHOST: 'db',
          PGDATABASE: 'site',
          PGUSER: 'owner',
          PGPASSWORD: '',
          [field]: ''
        })
      ).toThrow();
    }
  );
  it('rejects partial independent fields instead of silently selecting a different database', () => {
    expect(() =>
      parseRuntimeConfig({ SESSION_SECRET: secret, DATABASE_URL: 'postgres://fallback.invalid/site', PGHOST: 'db' })
    ).toThrow(/PGHOST.*PGDATABASE.*PGUSER.*PGPASSWORD/);
  });
  it('keeps URL-only development and test configuration compatible', async () => {
    for (const name of ['PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD']) vi.stubEnv(name, undefined);
    vi.stubEnv('SESSION_SECRET', secret);
    vi.stubEnv('DATABASE_URL', 'postgres://url-user:url-password@127.0.0.1:5438/url_test');
    const pool = createDbPool();
    try {
      const client = new Client(pool.options);
      expect((client as unknown as { connectionParameters: { database: string } }).connectionParameters.database).toBe(
        'url_test'
      );
    } finally {
      await pool.end();
    }
  });
});
