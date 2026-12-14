/**
 * lib/data/public.ts
 *
 * Read queries for public pages and the public API, shared so Server
 * Components query Supabase directly instead of calling this app's own
 * /api routes over HTTP.
 *
 * Why: server-side self-fetches all came from the server's own IP, so every
 * visitor shared one rate-limit bucket on /api/jobs (and /jobs is rendered
 * per request) — under traffic the API returned 429 and pages showed no jobs.
 * Direct queries also drop an HTTP hop and the dependency on
 * NEXT_PUBLIC_APP_URL pointing at the right deployment.
 *
 * Uses the anon client, so RLS still applies; live-only filters are also
 * applied here as defence in depth. Server-side only.
 */

import { cache } from 'react';
import { supabase } from '@/lib/supabase';
import { jobSearchArgs, type JobFilters } from '@/lib/jobFilters';
import { isUuid } from '@/lib/validate';
import { openDeadlineFilter } from '@/lib/jobPipeline';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type JobRow  = Record<string, any> & { id: string; title: string; company: string };
export type ToolRow = Record<string, any> & { id: string; name: string };
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Columns for job lists/cards: everything except the (large) description. */
export const JOB_LIST_COLUMNS =
  'id, title, company, location, type, salary, batch_year, deadline, tags, is_featured, status, source, apply_link, logo_url, created_at, updated_at';

// The UI offers explicit retries. Avoid stacking the database client's
// backoff delays on a failing page and bound hangs on slow connections.
const JOB_TIMEOUT_MS = 8_000;

interface JobQuery extends Partial<Omit<JobFilters, 'page'>> {
  columns?: string;
  limit?: number;
  offset?: number;
}

function liveJobQuery(opts: JobQuery, signal: AbortSignal, useRpc: boolean, withTotal: boolean) {
  const args = jobSearchArgs(opts);
  const count = withTotal ? 'exact' as const : undefined;
  const columns = opts.columns ?? '*';
  const source = useRpc
    ? supabase.rpc('filter_jobs', args, { count }).select(columns)
    : supabase.from('jobs').select(columns, { count });

  let query = source.eq('status', 'live').or(openDeadlineFilter())
    .abortSignal(signal).retry(false);
  if (!useRpc) {
    // Only simple place names can enter PostgREST's raw OR syntax.
    if (args.p_locations.length && simpleLocations(args.p_locations)) {
      query = query.or(args.p_locations.map(loc => `location.ilike.*${loc}*`).join(','));
    }
    const years = args.p_years.map(year => `batch_year.eq.${year}`);
    if (args.p_from_year !== null) years.push(`batch_year.gte.${args.p_from_year}`);
    if (years.length) query = query.or(years.join(','));
  }
  if (opts.jobType) query = query.eq('type', opts.jobType);
  if (opts.featured) query = query.eq('is_featured', true);
  query = opts.sort === 'deadline'
    ? query.order('deadline', { ascending: true, nullsFirst: false })
    : query.order('created_at', { ascending: false });
  return query.order('id', { ascending: true });
}

function simpleLocations(locations: string[]) {
  return locations.every(location => /^[a-zA-Z0-9 -]+$/.test(location));
}

// Older projects may not yet expose filter_jobs. Scan ordered, bounded batches
// under the original timeout so literal tag/description matches survive paging.
async function searchWithoutRpc(opts: JobQuery, signal: AbortSignal, withTotal: boolean) {
  const term = opts.q?.toLowerCase();
  const locations = opts.locations?.map(loc => loc.toLowerCase()) ?? [];
  const from = opts.offset ?? 0;
  const jobs: JobRow[] = [];
  const addDescription = term && opts.columns === JOB_LIST_COLUMNS;
  const scan = addDescription ? { ...opts, columns: JOB_LIST_COLUMNS + ',description' } : opts;
  let total = 0;
  let offset = 0;
  const batchSize = 200;
  let candidates: number | null = null;
  while (true) {
    const { data, error, count } = await liveJobQuery(scan, signal, false, offset === 0)
      .range(offset, offset + batchSize - 1);
    if (error?.code === 'PGRST103' && offset > 0) break;
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Invalid job list response');
    if (!data.length) break;
    if (count != null) candidates = count;
    for (const job of data as unknown as JobRow[]) {
      if (locations.length && !locations.some(loc => job.location?.toLowerCase().includes(loc))) continue;
      if (term && ![job.title, job.company, job.location, job.description, ...(job.tags ?? [])]
        .some(value => value?.toLowerCase().includes(term))) continue;
      total++;
      if (total <= from || (opts.limit && jobs.length >= opts.limit)) continue;
      const row = { ...job };
      if (addDescription) delete row.description;
      jobs.push(row);
      if (!withTotal && jobs.length === opts.limit) return { jobs, total: jobs.length };
    }
    offset += data.length;
    if (candidates === null ? data.length < batchSize : offset >= candidates) break;
  }
  return { jobs, total: withTotal ? total : jobs.length };
}

/** Shared by the page, API and homepage. Only the paginated UI needs a total. */
export async function queryLiveJobs(opts: JobQuery, withTotal = false) {
  const started = Date.now();
  const signal = AbortSignal.timeout(JOB_TIMEOUT_MS);
  const useRpc = !!opts.q || !simpleLocations(opts.locations ?? []);
  let query = liveJobQuery(opts, signal, useRpc, withTotal);

  const from = opts.offset ?? 0;
  if (opts.limit) query = query.range(from, from + opts.limit - 1);
  const { data, error, count: total } = await query;
  if (useRpc && error?.code === 'PGRST202') return searchWithoutRpc(opts, signal, withTotal);
  // PostgREST can return 416 for a bookmarked page that no longer exists.
  if (error?.code === 'PGRST103' && from > 0) return { jobs: [], total: 0 };
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid job list response');
  if (process.env.NODE_ENV === 'production') {
    console.info('jobs_query', {
      ms: Date.now() - started, sort: opts.sort ?? 'newest', searched: !!opts.q,
      empty: from === 0 && data.length === 0,
    });
  }
  return { jobs: data as unknown as JobRow[], total: total ?? data.length };
}

export async function listLiveJobs(opts: JobQuery = {}): Promise<JobRow[]> {
  return (await queryLiveJobs(opts)).jobs;
}

/**
 * One live job by id, or null. Wrapped in React `cache` so a page's
 * generateMetadata and its body share a single query per request.
 */
export const getLiveJob = cache(async (id: string): Promise<JobRow | null> => {
  if (!isUuid(id)) return null;
  const { data, error } = await supabase
    .from('jobs')
    .select('*')
    .eq('id', id)
    .eq('status', 'live')
    .or(openDeadlineFilter())
    .abortSignal(AbortSignal.timeout(JOB_TIMEOUT_MS))
    .retry(false)
    .maybeSingle();
  if (error) throw error;
  return (data as JobRow) ?? null;
});

export interface ToolQuery {
  category?: string;
  featured?: boolean;
  q?: string;
  limit?: number;
  offset?: number;
}

/** AI tools matching the query, newest first. Throws on database errors. */
export async function listTools(opts: ToolQuery = {}): Promise<ToolRow[]> {
  let query = supabase.from('tools').select('*');

  if (opts.category) query = query.eq('category', opts.category);
  if (opts.featured) query = query.eq('is_featured', true);
  if (opts.q)        query = query.textSearch('fts', opts.q, { type: 'websearch' });

  query = query.order('created_at', { ascending: false });
  if (opts.limit) {
    const from = opts.offset ?? 0;
    query = query.range(from, from + opts.limit - 1);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as ToolRow[];
}

/** Featured items if any exist, otherwise the latest ones (home page sections). */
export async function featuredOrLatest<T>(
  fetcher: (featured: boolean) => Promise<T[]>,
): Promise<T[]> {
  try {
    const featured = await fetcher(true);
    if (featured.length > 0) return featured;
    return await fetcher(false);
  } catch (err) {
    console.error('[featuredOrLatest]', err instanceof Error ? err.message : err);
    return [];
  }
}

/* ── Sitemap ──────────────────────────────────────────────────────────── */

export interface SitemapRow { path: string; lastModified?: string }

/** Lightweight id/slug + timestamp lists for app/sitemap.ts. Never throw. */
export async function listSitemapJobs(max = 5000): Promise<SitemapRow[]> {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, updated_at')
    .eq('status', 'live')
    .or(openDeadlineFilter())
    .order('updated_at', { ascending: false })
    .limit(max);
  if (error) { console.error('[sitemap jobs]', error.message); return []; }
  return (data ?? []).map(r => ({ path: `/jobs/${r.id}`, lastModified: r.updated_at ?? undefined }));
}

export async function listSitemapBlogs(max = 5000): Promise<SitemapRow[]> {
  const { data, error } = await supabase
    .from('blogs')
    .select('slug, updated_at, published_at')
    .eq('published', true)
    .order('published_at', { ascending: false })
    .limit(max);
  if (error) { console.error('[sitemap blogs]', error.message); return []; }
  return (data ?? []).map(r => ({
    path: `/blog/${encodeURIComponent(r.slug)}`,
    lastModified: r.updated_at ?? r.published_at ?? undefined,
  }));
}
