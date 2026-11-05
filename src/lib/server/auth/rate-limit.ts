import { createHmac } from 'node:crypto';
import type { Pool } from 'pg';
import { transaction } from '../db/transaction.js';
export async function allowLogin(
  pool: Pool,
  source: string,
  account = 'owner',
  limit = 10,
  secret = 'test-only'
): Promise<boolean> {
  // Only attempts within the source budget consume the higher account budget.
  // Repeating a blocked request from one source cannot lock out other sources.
  const digest = (s: string) => createHmac('sha256', secret).update(s).digest('hex');
  return transaction(pool, async (client) => {
    const consume = async (key: string) => {
      const { rows } = await client.query(
        `INSERT INTO rate_limits(key,count,reset_at) VALUES($1,1,now()+interval '15 minutes')
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.reset_at<=now() THEN 1 ELSE LEAST(rate_limits.count+1,1000000) END,
    reset_at=CASE WHEN rate_limits.reset_at<=now() THEN now()+interval '15 minutes' ELSE rate_limits.reset_at END RETURNING count`,
        [key]
      );
      return Number(rows[0].count);
    };
    if ((await consume(`source:${digest(source)}`)) > limit) return false;
    return (await consume(`account:${digest(account)}`)) <= limit * 10;
  });
}
