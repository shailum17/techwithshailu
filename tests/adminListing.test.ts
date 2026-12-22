import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { fakeDb as db } from './helpers/fakeSupabase';
import { GET as jobs } from '@/app/api/admin/jobs/route';
import { GET as tools } from '@/app/api/admin/tools/route';
import { GET as blogs } from '@/app/api/admin/blogs/route';
import { GET as pending } from '@/app/api/admin/jobs/pending/route';

vi.mock('@/lib/supabase', async () => {
  const { fakeDb } = await import('./helpers/fakeSupabase');
  return { supabaseAdmin: fakeDb.client };
});

beforeEach(() => {
  process.env.ADMIN_SECRET = 'test-secret';
  db.reset();
});

const request = (query: string) => new NextRequest('https://example.org/api/admin/content?' + query, {
  headers: { 'x-admin-key': 'test-secret', 'x-forwarded-for': '192.0.2.22' },
});

it.each([jobs, tools, blogs, pending])('authenticates before reading any records %#', async handler => {
  expect((await handler(new NextRequest('https://example.org/api/admin/content'))).status).toBe(401);
  expect(db.of('from')).toHaveLength(0);
});

it.each([jobs, tools, blogs, pending])('pages summaries with an ID tie breaker %#', async handler => {
  db.queue({ count: 1301, data: [{ id: 'x' }] }, { count: 405, data: null });
  const response = await handler(request('offset=1008'));
  const result = await response.json();
  expect(result.total).toBe(1301);
  expect(result.rows[0].id).toBe('x');
  expect(db.of('range')[0].args).toEqual([1008, 1031]);
  expect(db.of('order').at(-1)?.args).toEqual(['id', { ascending: true }]);
  expect(db.of('select')[0].args[0]).not.toBe('*');
  if (handler === blogs) {
    expect(result.published).toBe(405);
    expect(db.of('select')[0].args[0]).not.toContain('content');
  }
});

it('loads pending totals without fetching descriptions', async () => {
  db.queue({ data: null, count: 1100 });
  expect(await (await pending(request('count=1'))).json()).toEqual({ total: 1100 });
  expect(db.of('select')[0].args).toEqual(['id', { count: 'exact', head: true }]);
  expect(db.of('eq')[0].args).toEqual(['status', 'pending']);
});

it('returns the full contents of a single draft to the admin editor', async () => {
  const id = '11111111-2222-4333-8444-555555555555';
  db.queue({ data: { id, content: 'body', published: false } });
  expect(await (await blogs(request('id=' + id))).json()).toEqual({ id, content: 'body', published: false });
  expect(db.of('select')[0].args[0]).toContain('content');
  expect(db.of('eq')[0].args).toEqual(['id', id]);
});

it('does not return a misleading empty page if the database fails', async () => {
  db.queue({ error: { message: 'private database detail' } });
  const response = await jobs(request('offset=0'));
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('private database detail');
});
