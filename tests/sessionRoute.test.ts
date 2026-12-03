import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { fakeDb as db } from './helpers/fakeSupabase';

vi.mock('@/lib/supabase', async () => {
  const { fakeDb } = await import('./helpers/fakeSupabase');
  return { supabase: fakeDb.client, supabaseAdmin: fakeDb.client };
});

import { DELETE, POST } from '@/app/api/admin/session/route';
import { ADMIN_SESSION_COOKIE, createSessionToken } from '@/lib/adminSession';
import { checkAdminAuth } from '@/lib/adminAuth';

const SECRET = 'admin-secret';
let ip = 0;
const req = (method: string, init: { cookie?: string; body?: unknown } = {}) =>
  new NextRequest('https://techwithshailu.in/api/admin/session', {
    method,
    headers: {
      host: 'techwithshailu.in',
      origin: 'https://techwithshailu.in',
      'content-type': 'application/json',
      'x-forwarded-for': `10.50.0.${++ip}`,
      ...(init.cookie ? { cookie: `${ADMIN_SESSION_COOKIE}=${init.cookie}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
const epochRow = (epoch: number) => ({ data: { value: { epoch } }, error: null });

beforeEach(() => {
  process.env.ADMIN_SECRET = SECRET;
  db.reset();
});

describe('/api/admin/session', () => {
  it('login issues a token for the current epoch', async () => {
    db.queue(epochRow(5));
    const res = await POST(req('POST', { body: { key: SECRET } }));
    expect(res.status).toBe(200);
    const token = res.cookies.get(ADMIN_SESSION_COOKIE)?.value ?? '';
    expect(token.split('.')[1]).toBe('5');
  });

  it('logout bumps the epoch atomically with bump_session_epoch() (#64)', async () => {
    const rpc = vi.spyOn(db.client, 'rpc').mockImplementation((async (fn: string) =>
      fn === 'bump_session_epoch'
        ? { data: 4, error: null }
        : { data: null, error: { message: 'no db in tests' } }) as typeof db.client.rpc);
    try {
      const token = createSessionToken(SECRET, Date.now(), 3);
      db.queue(epochRow(3));   // auth read
      const res = await DELETE(req('DELETE', { cookie: token }));
      expect((await res.json()).revoked).toBe(true);
      expect(rpc.mock.calls.some(c => (c as unknown[])[0] === 'bump_session_epoch')).toBe(true);
      expect(db.of('upsert')).toHaveLength(0);
    } finally {
      rpc.mockRestore();
    }
  });

  it('refuses a session cookie when the epoch cannot be read (fail closed, #64)', async () => {
    const token = createSessionToken(SECRET, Date.now(), 0);
    db.queue({ data: null, error: { code: '08006', message: 'connection failure' } });
    const r = new NextRequest('https://techwithshailu.in/api/admin/x', {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${token}`, 'x-forwarded-for': '10.50.1.9' },
    });
    expect((await checkAdminAuth(r))?.status).toBe(503);
  });

  it('a missing app_settings table still means epoch 0', async () => {
    const token = createSessionToken(SECRET, Date.now(), 0);
    db.queue({ data: null, error: { code: 'PGRST205', message: 'table not found' } });
    const r = new NextRequest('https://techwithshailu.in/api/admin/x', {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${token}`, 'x-forwarded-for': '10.50.1.10' },
    });
    expect(await checkAdminAuth(r)).toBeNull();
  });

  it('fallback bump never restarts the epoch from 0 when its read fails (#64)', async () => {
    const rpc = vi.spyOn(db.client, 'rpc').mockImplementation((async () =>
      ({ data: null, error: { code: 'PGRST202', message: 'function not found' } })) as typeof db.client.rpc);
    try {
      const token = createSessionToken(SECRET, Date.now(), 0);
      db.queue(epochRow(0), { data: null, error: { code: '08006', message: 'connection failure' } });
      const res = await DELETE(req('DELETE', { cookie: token }));
      expect((await res.json()).revoked).toBe(false);
      expect(db.of('upsert')).toHaveLength(0);
    } finally {
      rpc.mockRestore();
    }
  });

  it('logout with a valid session bumps the epoch, revoking old tokens (fallback before the migration)', async () => {
    const rpc = vi.spyOn(db.client, 'rpc').mockImplementation((async () =>
      ({ data: null, error: { code: 'PGRST202', message: 'function not found' } })) as typeof db.client.rpc);
    const token = createSessionToken(SECRET, Date.now(), 0);
    db.queue(epochRow(0), epochRow(0), { data: null, error: null }); // auth read, bump read, upsert
    const res = await DELETE(req('DELETE', { cookie: token }));
    rpc.mockRestore();
    expect((await res.json()).revoked).toBe(true);
    const upsert = db.of('upsert')[0].args[0] as { key: string; value: { epoch: number } };
    expect(upsert).toMatchObject({ key: 'admin_session', value: { epoch: 1 } });

    // The same token is now rejected
    db.queue(epochRow(1));
    const r = new NextRequest('https://techwithshailu.in/api/admin/x', {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${token}`, 'x-forwarded-for': '10.50.1.1' },
    });
    expect((await checkAdminAuth(r))?.status).toBe(401);
  });

  it('logout without a session only clears the cookie', async () => {
    const res = await DELETE(req('DELETE'));
    expect((await res.json()).revoked).toBe(false);
    expect(db.of('upsert')).toHaveLength(0);
  });
});
