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
  it('rejects an oversized login before checking the key', async () => {
    const result = await POST(req('POST', { body: { key: 'x'.repeat(4096) } }));
    expect(result.status).toBe(413);
    expect(db.calls).toHaveLength(0);
  });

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

  it.each([
    { data: null, error: { code: 'PGRST205', message: 'table not found' } },
    { data: null, error: null },
    { data: { value: {} }, error: null },
    { data: { value: { epoch: '0' } }, error: null },
    epochRow(-1), epochRow(1.2), epochRow(2147483648),
  ])('refuses login and cookie access on unverifiable epoch %#', async row => {
    db.queue(row, row);
    const login = await POST(req('POST', { body: { key: SECRET } }));
    expect(login.status).toBe(503);
    expect(login.cookies.get(ADMIN_SESSION_COOKIE)).toBeUndefined();
    const denied = await checkAdminAuth(req('GET', { cookie: createSessionToken(SECRET) }));
    expect(denied?.status).toBe(503);
    expect(await denied?.json()).toEqual({ error: 'Service temporarily unavailable' });
  });

  it.each([null, 0, '4', -1, 1.5, undefined])('does not emulate a failed or invalid increment (%s)', async data => {
    const rpc = vi.spyOn(db.client, 'rpc').mockImplementation((async (fn: string) =>
      fn === 'bump_session_epoch'
        ? { data, error: data === undefined ? { code: 'PGRST202', message: 'missing function' } : null }
        : { data: null, error: { message: 'no db' } }) as typeof db.client.rpc);
    try {
      db.queue(epochRow(0));
      const res = await DELETE(req('DELETE', { cookie: createSessionToken(SECRET) }));
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ ok: false, revoked: false, cleared: true });
      expect(res.cookies.get(ADMIN_SESSION_COOKIE)?.maxAge).toBe(0);
      expect(db.of('upsert')).toHaveLength(0);
      expect(db.of('from')).toHaveLength(1);
    } finally {
      rpc.mockRestore();
    }
  });

  it('rejects a second browser cookie after the epoch changes', async () => {
    db.queue(epochRow(1));
    expect((await checkAdminAuth(req('GET', { cookie: createSessionToken(SECRET) })))?.status).toBe(401);
  });

  it('logout without a session only clears the cookie', async () => {
    const res = await DELETE(req('DELETE'));
    expect((await res.json()).revoked).toBe(false);
    expect(db.of('upsert')).toHaveLength(0);
  });
});
