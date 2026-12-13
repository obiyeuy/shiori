import { randomUUID } from 'node:crypto';

export function audit(action: string, payload: Record<string, unknown> = {}, userId: string | null = null): void {
  console.info(
    JSON.stringify({ type: 'audit', id: randomUUID(), at: new Date().toISOString(), userId, action, payload })
  );
}
