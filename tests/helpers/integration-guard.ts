import { assertTestDatabase, testDatabaseEnvironment } from '../../scripts/integration-database.mjs';

const { connectionString } = await assertTestDatabase();
for (const [key, value] of Object.entries(testDatabaseEnvironment(connectionString))) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}
