import { describe, expect, it, vi, afterEach } from 'vitest';
import { Client, Pool } from 'pg';
import { createVitest } from 'vitest/node';
import {
  getTestDatabaseUrl,
  testDatabaseEnvironment,
  assertTestDatabase
} from '../../scripts/integration-database.mjs';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';
import { testDatabase } from '../helpers/database.js';

afterEach(() => vi.unstubAllEnvs());

describe('dedicated PostgreSQL test boundary', () => {
  it('preflights the URL default port without inherited PostgreSQL overrides', async () => {
    for (const [key, value] of Object.entries({
      PGPORT: '55433',
      PGOPTIONS: '-c search_path=public',
      PGSSLMODE: 'require'
    }))
      vi.stubEnv(key, value);
    let actual: any;
    const query = vi.spyOn(Pool.prototype, 'query').mockImplementation(function (this: Pool) {
      actual = (new Client(this.options) as any).connectionParameters;
      return Promise.resolve({
        rows: [{ database: 'governance_test', role: 'test', read_only: 'off', can_create: true }]
      }) as any;
    });
    try {
      await assertTestDatabase('postgresql://test:only-test@127.0.0.1/governance_test');
      expect({ port: actual.port, options: actual.options, ssl: actual.ssl }).toEqual({
        port: 5432,
        options: '-c application_name=personal-site-tests',
        ssl: false
      });
    } finally {
      query.mockRestore();
    }
  });
  it('uses the checked target despite inherited application PG fields and options', () => {
    const inherited = {
      SESSION_SECRET: 'test-only-database-secret-over-32-characters',
      PGHOST: 'website.invalid',
      PGPORT: '55433',
      PGDATABASE: 'personal_site',
      PGUSER: 'owner',
      PGPASSWORD: 'application-password',
      PGOPTIONS: '-c search_path=public',
      PGSSLMODE: 'require',
      DATABASE_SSL: 'true'
    };
    const env = testDatabaseEnvironment('postgresql://test:only-test@127.0.0.1:53589/governance_test', inherited);
    for (const key of Object.keys(inherited)) vi.stubEnv(key, env[key]);
    const config = parseRuntimeConfig(env);
    const client = new Client(config.databaseParameters ?? { connectionString: config.databaseUrl });
    const actual = (client as any).connectionParameters;
    expect({ host: actual.host, port: actual.port, database: actual.database, user: actual.user }).toEqual({
      host: '127.0.0.1',
      port: 53589,
      database: 'governance_test',
      user: 'test'
    });
    expect(env.PGOPTIONS).toBeUndefined();
    expect(env.PGSSLMODE).toBeUndefined();
    expect(config.databaseSsl).toBe(false);
    expect(inherited.PGHOST).toBe('website.invalid');
  });
  it('requires a test URL even when the application URL is set', () => {
    vi.stubEnv('TEST_DATABASE_URL', '');
    vi.stubEnv('DATABASE_URL', 'postgres://test@127.0.0.1:1/personal_site');
    expect(() => getTestDatabaseUrl()).toThrow('TEST_DATABASE_URL is required');
  });
  it.each([
    'postgres://test@127.0.0.1:5432/isolated_test?host=db&port=5432&database=personal_site',
    'postgres://test@127.0.0.1:5432/isolated_test?hostaddr=127.0.0.1',
    'postgres://test@127.0.0.1:5432/isolated_test?port=55433',
    'postgres://test@127.0.0.1:5432/isolated_test?dbname=personal_site',
    'postgres://test@127.0.0.1:5432/isolated_test?options=-c%20search_path%3Dpublic',
    'postgres://test@127.0.0.1:5432/isolated_test?application_name=test&application_name=other'
  ])('rejects query overrides before pg can change the target: %s', (url) => {
    expect(() => getTestDatabaseUrl(url)).toThrow(/query parameters/);
  });
  it.each([
    'postgres://test@127.0.0.1:055433/isolated_test',
    'postgres://test@DB/isolated_test',
    'postgres://test@personal-site-db./isolated_test',
    'postgres://test@127.0.0.1:5432/personal_site_backup'
  ])('rejects equivalent protected targets: %s', (url) => {
    expect(() => getTestDatabaseUrl(url)).toThrow(/protected website database/);
  });
  it('preserves the checked target in pg actual parsing', () => {
    const value = getTestDatabaseUrl('postgresql://test@127.0.0.1:53589/governance_test');
    const client = new Client({ connectionString: value });
    const target = (client as any).connectionParameters;
    expect({ host: target.host, port: target.port, database: target.database }).toEqual({
      host: '127.0.0.1',
      port: 53589,
      database: 'governance_test'
    });
  });
  it('never opens a pool query via testDatabase when only DATABASE_URL is present', async () => {
    vi.stubEnv('TEST_DATABASE_URL', '');
    vi.stubEnv('DATABASE_URL', 'postgres://test@127.0.0.1:1/personal_site');
    // Intercept the I/O boundary so a regression cannot touch any real database.
    const query = vi.spyOn(Pool.prototype, 'query').mockImplementation(() => {
      throw new Error('database I/O attempted');
    });
    try {
      await expect(testDatabase()).rejects.toThrow('TEST_DATABASE_URL is required');
      expect(query).not.toHaveBeenCalled();
    } finally {
      query.mockRestore();
    }
  });
  it('collects only integration files with the integration config', async () => {
    const ctx = await createVitest('test', { config: 'vitest.integration.config.ts', watch: false });
    try {
      const files = (await ctx.globTestSpecifications()).map((spec) => spec.moduleId);
      expect(files.length).toBeGreaterThan(20);
      expect(files.every((file) => file.includes('/tests/integration/'))).toBe(true);
      expect(files.some((file) => file.endsWith('/tests/integration/migrations.test.ts'))).toBe(true);
    } finally {
      await ctx.close();
    }
  });
});
