import { notFound } from 'next/navigation';
import { getLiveJob } from '@/lib/data/public';
import { isUuid } from '@/lib/validate';

/**
 * Checks the job exists *before* the page's loading.tsx boundary starts
 * streaming, so a missing or expired job gets a real HTTP 404 instead of
 * the not-found page with status 200. getLiveJob is wrapped in React
 * `cache`, so the page reuses this query.
 */
export default async function JobLayout(
  { children, params }: { children: React.ReactNode; params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id) || !(await getLiveJob(id))) notFound();
  return children;
}
