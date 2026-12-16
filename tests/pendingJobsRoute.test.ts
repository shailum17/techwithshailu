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
  fakeDb.queue({ data: descriptions.map(description => ({ description })) });
  const response = await GET(new NextRequest('http://localhost/api/admin/jobs/pending'));
  expect(response.status).toBe(200);
  return response.json();
}

it('returns a plain text preview and keeps the original description for the editor', async () => {
  const description = '<p title="a > b">Build tools &amp; apps.</p>' +
    '<script>Hidden code</script ><style>Hidden styles</style>' +
    '<ul><li>React</li><li>TypeScript</li></ul>';
  expect(await pendingJobs([description])).toEqual([{
    description,
    description_preview: 'Build tools & apps. • React • TypeScript',
  }]);
});

it('limits previews after parsing and omits missing or hidden content', async () => {
  const jobs = await pendingJobs(['<p>' + 'x'.repeat(300) + '</p>', null, '<script>Hidden code']);
  expect(jobs.map((job: { description_preview: string }) => job.description_preview))
    .toEqual(['x'.repeat(220), '', '']);
});
