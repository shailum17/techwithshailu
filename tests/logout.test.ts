import { afterEach, describe, expect, it, vi } from 'vitest';
import { logoutAdmin } from '@/lib/logout';

afterEach(() => { vi.unstubAllGlobals(); });

describe('admin logout feedback', () => {
  it.each([
    [200, { revoked: true, cleared: true }, 'revoked'],
    [503, { revoked: false, cleared: true }, 'local'],
    [200, { revoked: false, cleared: true }, 'local'],
    [503, { revoked: true }, 'unconfirmed'],
    [200, { ok: true }, 'unconfirmed'],
    [502, null, 'unconfirmed'],
  ] as const)('handles HTTP %i with %j', async (status, data, result) => {
    vi.stubGlobal('fetch', async () => new Response(data ? JSON.stringify(data) : 'gateway error', { status }));
    expect(await logoutAdmin()).toBe(result);
  });

  it('lets the user retry an interrupted request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ revoked: true })));
    expect(await logoutAdmin()).toBe('unconfirmed');
    expect(await logoutAdmin()).toBe('revoked');
  });
});
