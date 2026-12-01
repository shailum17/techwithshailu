/**
 * lib/jobFilters.ts
 *
 * Client-side filtering for the /jobs page. Pure, so it can be unit-tested.
 * The page loads every open job once; these filters run in the browser.
 */

export interface FilterableJob {
  title: string;
  company: string;
  location: string;
  type: string;
  batch_year?: number | null;
  tags?: string[] | null;
}

export interface JobFilterState {
  q: string;
  locations: string[];
  batchYears: string[];
  jobType: string;
}

/** Batch-year options: this year and the next two, then "N+" for later batches. */
export function batchYearOptions(now: Date = new Date()): string[] {
  const y = now.getFullYear();
  return [String(y), String(y + 1), String(y + 2), `${y + 3}+`];
}

/** True when the job's batch matches an option ("2028" exactly, or "2028+" = 2028 or later). */
export function matchesBatch(batchYear: number | null | undefined, option: string): boolean {
  if (!batchYear) return false;
  if (option.endsWith('+')) return batchYear >= parseInt(option, 10);
  return String(batchYear) === option;
}

export function matchesLocation(location: string, option: string): boolean {
  return location.toLowerCase().includes(option.toLowerCase());
}

/** Search text: title, company, location and tags (case-insensitive). */
export function matchesQuery(job: FilterableJob, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [job.title, job.company, job.location, ...(job.tags ?? [])]
    .some(v => (v ?? '').toLowerCase().includes(needle));
}

export function filterJobs<T extends FilterableJob>(jobs: T[], f: JobFilterState): T[] {
  return jobs.filter(j =>
    matchesQuery(j, f.q) &&
    (f.locations.length === 0 || f.locations.some(l => matchesLocation(j.location, l))) &&
    (f.batchYears.length === 0 || f.batchYears.some(y => matchesBatch(j.batch_year, y))) &&
    (!f.jobType || j.type === f.jobType),
  );
}
