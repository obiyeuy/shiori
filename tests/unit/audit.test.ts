import { expect, it, vi } from 'vitest';
import { audit } from '../../src/lib/server/audit/events.js';
it('emits one structured JSON record to stdout', () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    audit('session.logged-out', { sessionId: 'example' }, 'owner');
    expect(info).toHaveBeenCalledOnce();
    expect(JSON.parse(info.mock.calls[0][0])).toMatchObject({
      type: 'audit',
      userId: 'owner',
      action: 'session.logged-out',
      payload: { sessionId: 'example' },
      at: expect.any(String),
      id: expect.any(String)
    });
  } finally {
    info.mockRestore();
  }
});
