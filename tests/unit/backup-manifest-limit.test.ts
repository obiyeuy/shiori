import { expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { manifestSchema, type BackupManifest } from '../../src/lib/server/backup/sets.js';

function manifest(count: number): BackupManifest {
  return {
    format: 1,
    id: randomUUID(),
    snapshotId: 'snapshot',
    snapshotAt: '2026-10-20T00:00:00.000Z',
    completedAt: '2026-10-20T00:01:00.000Z',
    keyId: 'test',
    cipher: 'aes-256-gcm',
    signature: 'ed25519',
    migrations: [{ name: '0000_initial', sha256: 'a'.repeat(64) }],
    files: Array.from({ length: count }, (_, i) => ({
      name: `media-${i}.enc`,
      logicalName: `media/${String(i).padStart(200, 'a')}`,
      sha256: 'b'.repeat(64),
      bytes: 1,
      encryptedBytes: 29
    }))
  };
}
it('rejects a manifest that cannot pass the bounded Mac transfer before it can be signed', () => {
  const oversized = manifest(30_000);
  expect(Buffer.byteLength(JSON.stringify(oversized))).toBeGreaterThan(8_388_608);
  expect(() => manifestSchema.parse(oversized)).toThrow(/manifest.*limit/i);
});
it('accepts the existing format with a bounded media inventory', () => {
  const bounded = manifest(2);
  expect(manifestSchema.parse(bounded)).toEqual(bounded);
});
