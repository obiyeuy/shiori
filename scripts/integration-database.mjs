import { Pool, defaults } from 'pg';

const blockedPorts = new Set(['55432', '55433']);
const blockedHosts = new Set(['db', 'personal-site-db', 'personal-site-web']);
const blockedDatabases = new Set(['personal_site', 'personal-site', 'preview']);

/** @returns {Record<string,string|undefined>} */
export function testDatabaseEnvironment(raw = process.env.TEST_DATABASE_URL, inherited = process.env) {
  const connectionString = getTestDatabaseUrl(raw);
  const env = { ...inherited };
  for (const key of Object.keys(env)) if (key.startsWith('PG')) env[key] = undefined;
  return { ...env, TEST_DATABASE_URL: connectionString, DATABASE_URL: connectionString, DATABASE_SSL: 'false' };
}

export function getTestDatabaseUrl(raw = process.env.TEST_DATABASE_URL) {
  if (!raw)
    throw new Error(
      'TEST_DATABASE_URL is required; use a dedicated PostgreSQL test database, never the website DATABASE_URL'
    );
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL connection URL');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol))
    throw new Error('TEST_DATABASE_URL must use postgres:// or postgresql://');
  if (url.search)
    throw new Error(
      'TEST_DATABASE_URL query parameters are not allowed; put the complete target in the URL authority and path'
    );
  if (!url.hostname) throw new Error('TEST_DATABASE_URL must include a database host');
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database) throw new Error('TEST_DATABASE_URL must include a database name');
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  const normalizedPort = url.port || '5432';
  if (
    blockedPorts.has(normalizedPort) ||
    blockedHosts.has(hostname) ||
    blockedDatabases.has(database.toLowerCase()) ||
    database.toLowerCase().startsWith('personal_site')
  ) {
    throw new Error(
      `TEST_DATABASE_URL points at a protected website database (${url.hostname}:${url.port || '5432'}/${database}); choose a separate PostgreSQL instance`
    );
  }
  return url.toString();
}

/** @returns {import('pg').PoolConfig} */
export function testDatabaseParameters(raw = process.env.TEST_DATABASE_URL) {
  const url = new URL(getTestDatabaseUrl(raw));
  // pg falls back to PGOPTIONS/PGPASSWORD for empty strings, so keep these explicit.
  return {
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username) || defaults.user,
    password: () => decodeURIComponent(url.password),
    options: '-c application_name=personal-site-tests',
    ssl: false,
    sslnegotiation: 'postgres'
  };
}

export async function assertTestDatabase(raw = process.env.TEST_DATABASE_URL) {
  const connectionString = getTestDatabaseUrl(raw);
  const url = new URL(connectionString);
  const pool = new Pool({ ...testDatabaseParameters(connectionString), max: 1, connectionTimeoutMillis: 1500 });
  try {
    const {
      rows: [row]
    } = await pool.query(
      `SELECT current_database() AS database,current_user AS role,current_setting('transaction_read_only') AS read_only,has_database_privilege(current_user,current_database(),'CREATE') AS can_create`
    );
    if (row.read_only === 'on') throw new Error('TEST_DATABASE_URL points to a read-only PostgreSQL session');
    if (!row.can_create)
      throw new Error(
        `PostgreSQL role ${row.role} cannot create test schemas; grant CREATE on the dedicated test database`
      );
    if (String(row.database).toLowerCase().startsWith('personal_site'))
      throw new Error(
        `PostgreSQL database ${row.database} looks like the website database; use a dedicated test database`
      );
    console.log(
      `[integration] PostgreSQL preflight passed: ${url.hostname}:${url.port || '5432'}/${row.database} as ${row.role}`
    );
    return { connectionString, database: row.database, role: row.role };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('PostgreSQL')) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`PostgreSQL test database preflight failed for ${url.hostname}:${url.port || '5432'}: ${message}`, {
      cause: error
    });
  } finally {
    await pool.end();
  }
}
