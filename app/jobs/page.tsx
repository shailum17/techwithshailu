import type { Metadata } from 'next';
import { Suspense } from 'react';
import JobsClient, { type Job } from './JobsClient';
import { JOB_LIST_COLUMNS, listLiveJobs } from '@/lib/data/public';

/** Most open jobs loaded into the page (filtering happens in the browser). */
const MAX_JOBS_ON_PAGE = 500;

export const metadata: Metadata = {
  title: 'Tech Jobs & Internships for CS Freshers 2026',
  description: 'Browse curated software engineering jobs and internships for CS students and freshers in India. Filter by location, type, batch year and more.',
};

export default function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; location?: string; batch_year?: string; sort?: string }>;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen" style={{ background: '#080808' }} />}>
      <JobsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function JobsContent({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; location?: string; batch_year?: string; sort?: string }>;
}) {
  const params = await searchParams;

  // Query Supabase directly (lib/data/public.ts). Calling our own /api/jobs from
  // the server made every visitor share one rate-limit bucket (issue #3).
  //
  // Every open job is loaded (without descriptions) and the URL params only
  // seed the client-side filters. Filtering here as well meant that changing
  // or clearing a filter on the page could never show the other jobs (#35).
  let jobs: Job[] = [];
  try {
    const rows = await listLiveJobs({ columns: JOB_LIST_COLUMNS, limit: MAX_JOBS_ON_PAGE });
    // Rows come from the jobs table (schema matches JobsClient's Job shape)
    jobs = rows.map(j => ({
      ...j,
      createdAt: j.created_at ?? j.createdAt ?? new Date().toISOString(),
    })) as unknown as Job[];
  } catch (err) {
    console.error('[jobs page]', err instanceof Error ? err.message : err);
    jobs = [];
  }

  return <JobsClient initialJobs={jobs} initialParams={params} />;
}
