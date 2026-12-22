import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { fakeDb as db } from './helpers/fakeSupabase';

vi.mock('@/lib/supabase', async () => {
  const { fakeDb } = await import('./helpers/fakeSupabase');
  return { supabase: { ...fakeDb.client, rpc: (fn: string) => fakeDb.client.from(fn) }, supabaseAdmin: fakeDb.client };
});

import { GET as jobs } from '@/app/api/jobs/route';
import JobsPage from '@/app/jobs/(list)/page';
import { GET as tools } from '@/app/api/tools/route';
import { GET as blogs } from '@/app/api/blogs/route';
import { GET as roadmaps } from '@/app/api/roadmaps/route';
import { GET as users } from '@/app/api/users/route';

let ip = 0;
const get = (path: string, extra: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${path}`, { headers: { 'x-forwarded-for': `10.30.0.${++ip}`, ...extra } });

beforeEach(() => {
  process.env.ADMIN_SECRET = 'admin-secret';
  db.reset();
});

describe('public list routes on database failure', () => {
  it.each([
    ['/api/jobs', jobs],
    ['/api/tools', tools],
    ['/api/blogs', blogs],
    ['/api/roadmaps', roadmaps],
  ])('%s returns 503, not 200 []', async (path, handler) => {
    db.queue({ data: null, error: { message: 'connection refused' } });
    const res = await handler(get(path));
    expect(res.status).toBe(503);
  });

  it('requests only an exact subscriber count and returns no rows', async () => {
    db.queue({ count: 1234, data: [{ email: 'sample@example.org' }] });
    const res = await users(get('/api/users', { 'x-admin-key': 'admin-secret' }));
    expect(await res.json()).toEqual({ count: 1234 });
    expect(db.of('select')[0].args).toEqual(['id', { count: 'exact', head: true }]);
  });

  it('admin GET /api/users returns 503 on failure', async () => {
    db.queue({ data: null, error: { message: 'connection refused' } });
    const res = await users(get('/api/users', { 'x-admin-key': 'admin-secret' }));
    expect(res.status).toBe(503);
  });
});

import { GET as dbCheck } from '@/app/api/db-check/route';

describe('GET /api/db-check', () => {
  it('requires admin auth', async () => {
    expect((await dbCheck(get('/api/db-check'))).status).toBe(401);
    expect(db.of('from')).toHaveLength(0);
  });

  it('pings the database for an admin', async () => {
    db.queue({ data: null, error: null, count: 3 });
    const res = await dbCheck(get('/api/db-check', { 'x-admin-key': 'admin-secret' }));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});

import { GET as logs } from '@/app/api/admin/logs/route';

describe('GET /api/admin/logs', () => {
  it.each([['abc', 100], ['-5', 100], ['0', 100], ['9999', 500], ['25', 25]])(
    'limit=%s is clamped to %d',
    async (raw, expected) => {
      db.queue({ data: [], error: null });
      const res = await logs(get(`/api/admin/logs?limit=${raw}`, { 'x-admin-key': 'admin-secret' }));
      expect(res.status).toBe(200);
      expect(db.of('limit').at(-1)?.args[0]).toBe(expected);
    },
  );
});

describe('job filters without the search migration', () => {
  const missingRpc = { data: null, error: { code: 'PGRST202' } };

  it('filters the jobs table directly for repeated location and batch selections', async () => {
    db.queue({ data: [], count: 0, error: null });
    const page = await JobsPage({ searchParams: Promise.resolve({
      location: ['Remote', 'Bengaluru'], batch_year: ['2026', '2029+'], type: 'Internship',
    }) });
    expect(page.props.total).toBe(0);
    expect(db.of('from').map(c => c.table)).toEqual(['jobs']);
    expect(db.of('eq').map(c => c.args)).toEqual([['status', 'live'], ['type', 'Internship']]);
    expect(db.of('or').map(c => c.args[0])).toEqual([
      expect.stringMatching(/^deadline\.is\.null,deadline\.gte\./),
      'location.ilike.*Remote*,location.ilike.*Bengaluru*',
      'batch_year.eq.2026,batch_year.gte.2029',
    ]);
  });

  it('counts literal matches across database batches before slicing the visible page', async () => {
    const first = Array.from({ length: 24 }, (_, id) => ({ id, tags: ['C++'] }));
    db.queue(missingRpc,
      { data: [...first, { id: 24, title: 'C', tags: null }], count: 26 },
      { data: [{ id: 25, description: 'Uses C++' }] },
    );
    const page = await JobsPage({ searchParams: Promise.resolve({ q: 'c++', page: '2' }) });
    expect(page.props.total).toBe(25);
    expect(page.props.jobs).toEqual([{ id: 25 }]);
    expect(db.of('range').at(-1)?.args[0]).toBe(25);
    expect(db.of('abortSignal').every(c => c.args[0] === db.of('abortSignal')[0].args[0])).toBe(true);
  });

  it('keeps punctuation literal and preserves the API response when the RPC is missing', async () => {
    const match = { id: 'one', location: 'Pune, India', description: '100% remote' };
    db.queue(missingRpc, { data: [match, { ...match, location: 'Pune' }, { ...match, description: '100' }] });
    const response = await jobs(get('/api/jobs?location=Pune%2C%20India&q=100%25'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([match]);
    expect(db.of('or').every(c => !String(c.args[0]).includes('Pune'))).toBe(true);
  });

  it('does not silently drop filters on a database failure', async () => {
    db.queue(missingRpc, { data: null, error: { code: 'timeout' } });
    const response = await jobs(get('/api/jobs?q=intern'));
    expect(response.status).toBe(503);
  });
});

describe('public lists are always bounded', () => {
  it('returns a real empty list for no matches after applying filters and paging', async () => {
    db.queue({ data: [], error: null });
    const response = await jobs(get('/api/jobs?q=empty&batch_year=2029%2B&limit=24&page=2'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
    expect(db.of('range')[0]).toMatchObject({ table: 'filter_jobs', args: [24, 47] });
  });

  it.each([
    ['/api/jobs', jobs, [0, 49]],
    ['/api/jobs?limit=5000&offset=20', jobs, [20, 119]],
    ['/api/tools', tools, [0, 49]],
    ['/api/blogs', blogs, [0, 49]],
    ['/api/roadmaps?limit=10', roadmaps, [0, 9]],
  ] as const)('%s → range %j', async (path, handler, range) => {
    db.queue({ data: [], error: null });
    expect((await handler(get(path))).status).toBe(200);
    expect(db.of('range').at(-1)?.args).toEqual(range);
  });

  it('/api/blogs list omits the full post content', async () => {
    db.queue({ data: [], error: null });
    await blogs(get('/api/blogs'));
    const cols = String(db.of('select').at(-1)?.args[0]);
    expect(cols).not.toContain('content');
    expect(cols).not.toBe('*');
  });
});
