import {assertTestDatabase} from '../../scripts/integration-database.mjs';

const {connectionString}=await assertTestDatabase();
process.env.TEST_DATABASE_URL=connectionString;
process.env.DATABASE_URL=connectionString;
