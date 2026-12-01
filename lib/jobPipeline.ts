/**
 * lib/jobPipeline.ts
 *
 * Pure helpers for the job-fetch pipeline (app/api/cron/fetch-jobs).
 * Kept free of I/O so they can be unit-tested.
 */

/** The job types the site and its filters understand (see supabase/schema.sql). */
export type JobType = 'Internship' | 'Job' | 'Full-time';
export const JOB_TYPES: readonly JobType[] = ['Internship', 'Job', 'Full-time'];

export const JOB_SOURCES = ['unstop', 'adzuna', 'rapidapi'] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

/**
 * Maps a source's employment-type value (e.g. JSearch "FULLTIME", "INTERN",
 * "PARTTIME", "CONTRACTOR") plus the title to one of the site's JobTypes.
 * Anything that mentions intern(ship) wins, so "Software Intern" stays an
 * Internship even if the source says FULLTIME.
 */
export function normalizeJobType(raw: unknown, title = ''): JobType {
  const value = String(raw ?? '').toLowerCase().replace(/[\s_-]+/g, '');
  if (value.includes('intern') || /\bintern(ship)?s?\b/i.test(title)) return 'Internship';
  if (value === 'fulltime') return 'Full-time';
  return 'Job';
}

export interface FetchFilters {
  type?: JobType;
  source?: JobSource;
  /** Case-insensitive substring of the job's location. */
  location?: string;
  /** Only listings posted within this many days (where the source supports it). */
  maxDays?: number;
}

/** Reads the admin panel's fetch filters from the request query string. */
export function parseFetchFilters(params: URLSearchParams): FetchFilters {
  const filters: FetchFilters = {};

  const type = params.get('type');
  if (type && (JOB_TYPES as readonly string[]).includes(type)) filters.type = type as JobType;

  const source = params.get('source');
  if (source && (JOB_SOURCES as readonly string[]).includes(source)) filters.source = source as JobSource;

  const location = params.get('location')?.trim();
  if (location) filters.location = location.slice(0, 100);

  const maxDays = Number(params.get('max_days'));
  if (Number.isInteger(maxDays) && maxDays > 0) filters.maxDays = Math.min(maxDays, 365);

  return filters;
}

/** Applies the type and location filters to already-fetched jobs. */
export function applyFetchFilters<T extends { type: string; location: string }>(
  jobs: T[],
  filters: FetchFilters,
): T[] {
  const loc = filters.location?.toLowerCase();
  return jobs.filter(job =>
    (!filters.type || job.type === filters.type) &&
    (!loc || job.location.toLowerCase().includes(loc)),
  );
}

/** JSearch `date_posted` value for a max-age in days. */
export function jsearchDatePosted(maxDays?: number): 'today' | '3days' | 'week' | 'month' | 'all' {
  if (!maxDays) return 'all';
  if (maxDays <= 1) return 'today';
  if (maxDays <= 3) return '3days';
  if (maxDays <= 7) return 'week';
  if (maxDays <= 30) return 'month';
  return 'all';
}

/**
 * Key used to treat two listings as the same job (case/whitespace-insensitive
 * title + company, truncated like the original in-memory dedupe).
 */
export function dedupeKey(title: string, company: string): string {
  const norm = (v: string, n: number) => v.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, n);
  return `${norm(title, 60)}||${norm(company, 40)}`;
}

/**
 * PostgREST `in.(...)` list for free-text values. Every value is
 * double-quoted with `\` and `"` backslash-escaped. supabase-js `.in()`
 * quotes values containing `,` or `()` but does not escape quotes inside
 * them, so one job title like `SDE (Backend) "Remote"` made the whole
 * filter unparseable. Use with `.filter(column, 'in', pgrstInList(values))`.
 */
export function pgrstInList(values: readonly string[]): string {
  return `(${values.map(v => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`;
}

/**
 * Short rupee amount for job cards: lakhs from 1,00,000 (₹6L, ₹4.5L),
 * thousands from 1,000 (₹15k), plain rupees below that (₹500, e.g. hourly).
 */
export function formatInr(v: number): string {
  if (!Number.isFinite(v) || v < 0) return '';
  if (v >= 100_000) return `₹${(v / 100_000).toFixed(1).replace(/\.0$/, '')}L`;
  if (v >= 1_000)   return `₹${(v / 1_000).toFixed(0)}k`;
  return `₹${Math.round(v)}`;
}

/** "₹15k–₹20k/mo" style range; one value when min = max or max is missing. */
export function formatInrRange(min: number, max: number | null | undefined, suffix = ''): string {
  return max && max !== min ? `${formatInr(min)}–${formatInr(max)}${suffix}` : `${formatInr(min)}${suffix}`;
}

/** Company-specific JSearch queries per scheduled run when not configured. */
export const DEFAULT_COMPANY_QUERIES_PER_DAY = 5;

/**
 * RAPIDAPI_COMPANY_QUERIES_PER_DAY as an integer in [0, max]. Each scheduled
 * run costs 4 base JSearch requests plus this many, so the default (5)
 * uses about 270 requests a month — lower it on a small RapidAPI plan.
 */
export function companyQueriesPerDay(raw: string | undefined, max: number): number {
  if (raw === undefined || raw.trim() === '') return Math.min(DEFAULT_COMPANY_QUERIES_PER_DAY, max);
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : Math.min(DEFAULT_COMPANY_QUERIES_PER_DAY, max);
}

/** Splits an array into chunks of at most `size` items. */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The site's audience is in India: deadlines are calendar dates in IST. */
export const SITE_TIME_ZONE = 'Asia/Kolkata';

/** Today's date (YYYY-MM-DD) in India. A job is open through its whole deadline day. */
export function todayInIndia(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SITE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/**
 * When a deadline actually ends: a YYYY-MM-DD date is open through that
 * whole day in India (23:59:59.999 IST), matching openDeadlineFilter().
 * `new Date('2026-12-05')` would be midnight UTC = 05:30 IST, ~18.5 h
 * early. Full timestamps are used as given.
 */
export function deadlineEndsAt(deadline: string | Date): Date {
  if (typeof deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
    return new Date(`${deadline}T23:59:59.999+05:30`);
  }
  return new Date(deadline);
}

/** PostgREST `or` filter: no deadline, or a deadline today or later (still open). */
export function openDeadlineFilter(today: string = todayInIndia()): string {
  return `deadline.is.null,deadline.gte.${today}`;
}

/**
 * Sort comparator for "Deadline soon": earliest deadline first, jobs
 * without a deadline last (an empty string would otherwise sort first).
 * Deadlines are YYYY-MM-DD, so string order is date order.
 */
export function compareByDeadline(a: { deadline?: string | null }, b: { deadline?: string | null }): number {
  const da = a.deadline || '';
  const db = b.deadline || '';
  if (!da || !db) return da ? -1 : db ? 1 : 0;
  return da.localeCompare(db);
}
