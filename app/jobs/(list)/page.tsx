import type { Metadata } from 'next';
import JobsClient, { type Job } from './JobsClient';
import { JOB_LIST_COLUMNS, queryLiveJobs } from '@/lib/data/public';
import { JOBS_PER_PAGE, parseJobFilters, type JobParams } from '@/lib/jobFilters';

export const metadata: Metadata = {
  title: 'Tech Jobs & Internships for CS Freshers 2026',
  description: 'Browse curated software engineering jobs and internships for CS students and freshers in India. Filter by location, type, batch year and more.',
};

export default async function JobsPage({ searchParams }: { searchParams: Promise<JobParams> }) {
  const filters = parseJobFilters(await searchParams);
  try {
    const { jobs, total } = await queryLiveJobs({
      ...filters,
      columns: JOB_LIST_COLUMNS,
      limit: JOBS_PER_PAGE,
      offset: (filters.page - 1) * JOBS_PER_PAGE,
    }, true);
    return <JobsClient jobs={jobs as Job[]} total={total} filters={filters} />;
  } catch (err) {
    console.error('[jobs page]', err instanceof Error ? err.message : err);
    return <JobsClient jobs={[]} total={null} filters={filters} />;
  }
}
