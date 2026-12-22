import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/admin/jobs/pending/route';
import { fakeDb } from './helpers/fakeSupabase';

vi.mock('@/lib/adminAuth', () => ({ checkAdminAuth: async () => null }));
vi.mock('@/lib/supabase', async () => {
  const { fakeDb } = await import('./helpers/fakeSupabase');
  return { supabaseAdmin: fakeDb.client };
});

beforeEach(() => fakeDb.reset());

async function pendingJobs(descriptions: (string | null)[]) {
  fakeDb.queue({ count: descriptions.length, data: descriptions.map(description => ({ description })) });
  const response = await GET(new NextRequest('http://localhost/api/admin/jobs/pending'));
  expect(response.status).toBe(200);
  return (await response.json()).rows;
}

it('returns just the preview in the list and loads the original separately for editing', async () => {
  const description = '<p title="a > b">Build tools &amp; apps.</p>' +
    '<script>Hidden code</script ><style>Hidden styles</style>' +
    '<ul><li>React</li><li>TypeScript</li></ul>';
  expect(await pendingJobs([description])).toEqual([{
    description_preview: 'Build tools & apps. • React • TypeScript',
  }]);
  const id = '11111111-2222-4333-8444-555555555555';
  fakeDb.queue({ data: { id, description } });
  const res = await GET(new NextRequest('http://localhost/api/admin/jobs/pending?id=' + id));
  expect(await res.json()).toEqual({ id, description });
  expect(fakeDb.of('eq').at(-1)?.args).toEqual(['status', 'pending']);
});

it('limits previews after parsing and omits missing or hidden content', async () => {
  const jobs = await pendingJobs(['<p>' + 'x'.repeat(300) + '</p>', null, '<script>Hidden code']);
  expect(jobs.map((job: { description_preview: string }) => job.description_preview))
    .toEqual(['x'.repeat(220), '', '']);
});
