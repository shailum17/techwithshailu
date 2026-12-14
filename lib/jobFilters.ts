import { JOB_TYPES, todayInIndia } from '@/lib/jobPipeline';

export const JOBS_PER_PAGE = 24;
export const SEARCH_LENGTH = 160;

export interface JobFilters {
  q: string;
  locations: string[];
  batchYears: string[];
  jobType: string;
  featured: boolean;
  sort: 'newest' | 'deadline';
  page: number;
}

export type JobParams = Record<string, string | string[] | undefined>;

export function batchYearOptions(now: Date = new Date()): string[] {
  const y = Number(todayInIndia(now).slice(0, 4));
  return [String(y), String(y + 1), String(y + 2), `${y + 3}+`];
}

/** Next page searchParams and the API use the same repeated query parameters. */
export function parseJobFilters(params: URLSearchParams | JobParams): JobFilters {
  const all = (name: string) => {
    if (params instanceof URLSearchParams) return params.getAll(name);
    const value = params[name];
    return Array.isArray(value) ? value : value ? [value] : [];
  };
  const first = (name: string) => all(name)[0]?.trim() ?? '';
  const jobType = first('type');
  const page = Number(first('page'));
  return {
    q: first('q').slice(0, SEARCH_LENGTH),
    locations: [...new Set(all('location').map(s => s.trim().slice(0, 100)).filter(Boolean))].slice(0, 20),
    batchYears: [...new Set(all('batch_year').filter(s => /^\d{4}\+?$/.test(s)))].slice(0, 20),
    jobType: JOB_TYPES.some(t => t === jobType) ? jobType : '',
    featured: first('featured') === 'true',
    sort: first('sort') === 'deadline' ? 'deadline' : 'newest',
    page: Number.isSafeInteger(page) && page > 0 && page <= 2_000_000_000 / 100 ? page : 1,
  };
}

export function jobsHref(filters: JobFilters, page = 1) {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set('q', filters.q.trim());
  for (const l of filters.locations) params.append('location', l);
  for (const y of filters.batchYears) params.append('batch_year', y);
  if (filters.jobType) params.set('type', filters.jobType);
  if (filters.featured) params.set('featured', 'true');
  if (filters.sort === 'deadline') params.set('sort', filters.sort);
  if (page > 1) params.set('page', String(page));
  return params.size ? `/jobs?${params}` : '/jobs';
}

export function jobSearchArgs({ q = '', locations = [], batchYears = [] }: Partial<JobFilters>) {
  const later = batchYears.filter(y => y.endsWith('+')).map(y => Number(y.slice(0, -1)));
  return {
    p_query: q,
    p_locations: locations,
    p_years: batchYears.filter(y => !y.endsWith('+')).map(Number),
    p_from_year: later.length ? Math.min(...later) : null,
  };
}
