/**
 * app/api/cron/fetch-jobs/route.ts
 *
 * Automation system — fetches from 3 verified sources in parallel:
 *
 *   SOURCE 1 — Unstop        (India, no key, public API)
 *   SOURCE 2 — Adzuna        (India aggregator, free key: developer.adzuna.com)
 *   SOURCE 3 — RapidAPI JSearch (covers Naukri, Internshala, LinkedIn, Indeed,
 *                                Glassdoor, company career portals via Google Jobs)
 *
 * All 3 sources run simultaneously. Results are merged, deduplicated,
 * and inserted into pending_jobs for admin review.
 *
 * Auth:
 *   Vercel Cron : Authorization: Bearer <CRON_SECRET>
 *   Manual POST: same-origin admin session or x-admin-key
 *
 * Every run is logged to automation_logs table.
 */

import { NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkAdminAuth, safeEqual } from '@/lib/adminAuth';
import { formatJobDescription, MAX_RAW_DESCRIPTION_CHARS } from '@/lib/formatJobDescription';
import { isMissingColumnError, safeHttpUrl } from '@/lib/validate';
import { SITE_URL } from '@/lib/site';
import { fetchWithTimeout } from '@/lib/http';
import { getAutoFetchEnabled } from '@/lib/settings';
import {
  applyFetchFilters, chunk, companyQueriesPerDay, dedupeKey, formatInrRange, jsearchDatePosted, normalizeJobType, parseFetchFilters, pgrstInList, todayInIndia,
} from '@/lib/jobPipeline';

export const dynamic  = 'force-dynamic';
export const maxDuration = 60; // allow up to 60s on Vercel Pro / increase if needed

/** Days to keep approved/rejected pending_jobs rows for de-duplication. */
const REVIEWED_RETENTION_DAYS = 120;

/* ─────────────────────────────────────────────────────────────
   Shared type
───────────────────────────────────────────────────────────── */
interface Job {
  title:       string;
  company:     string;
  location:    string;
  type:        string;
  description: string;
  apply_link:  string;
  salary:      string | null;
  deadline:    string | null;
  source:      string;
}

/* ─────────────────────────────────────────────────────────────
   Salary extractor — parses salary from job description text
   when the API's structured salary fields are empty.
   Handles common Indian formats found in job descriptions:
     ₹15,000/month · ₹15k/mo · ₹5-8 LPA · 15000 per month
     INR 15000 · Rs. 15,000 · CTC 5L · Stipend: ₹10k
───────────────────────────────────────────────────────────── */
function extractSalaryFromText(text: string): string | null {
  if (!text) return null;
  // Same bound as the description formatter, then strip HTML tags
  const plain = text.slice(0, MAX_RAW_DESCRIPTION_CHARS).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  const patterns: RegExp[] = [
    // ₹15,000 - ₹20,000 per month | ₹15000/month
    /₹\s*[\d,]+(?:\s*[-–to]+\s*₹?\s*[\d,]+)?\s*(?:per\s+)?(?:month|mo|\/mo|monthly)/i,
    // ₹5 LPA | ₹5-8 LPA | ₹5L - ₹8L
    /₹\s*[\d.]+\s*[-–to]*\s*₹?\s*[\d.]*\s*(?:LPA|L\.?P\.?A|lakhs?\s*p\.?a|lakh\s*per\s*annum)/i,
    // ₹5L | ₹5k per month
    /₹\s*[\d.]+\s*[Lk]\s*(?:[-–]\s*₹?\s*[\d.]+\s*[Lk])?\s*(?:per\s+(?:month|year|annum)|\/mo|\/yr|PA)?/i,
    // Stipend: 15000 | Stipend of ₹15,000
    /stipend[:\s]+(?:of\s+)?(?:₹|Rs\.?\s*|INR\s*)?\s*[\d,]+(?:\s*[-–]\s*[\d,]+)?(?:\s*(?:per\s+)?(?:month|mo))?/i,
    // INR 15,000 | Rs 15000 | Rs. 15,000
    /(?:INR|Rs\.?)\s*[\d,]+(?:\s*[-–]\s*[\d,]+)?(?:\s*(?:per\s+)?(?:month|year|annum|LPA))?/i,
    // CTC: 5 LPA | CTC of 6-8 LPA
    /CTC[:\s]+(?:of\s+)?[\d.]+\s*[-–to]*\s*[\d.]*\s*(?:LPA|L\.?P\.?A|lakhs?)/i,
    // 15,000 per month | 15000/month (plain number + period)
    /\b[\d,]{4,}\s*(?:[-–]\s*[\d,]+)?\s*(?:per\s+month|\/month|per\s*mo|\/mo)\b/i,
  ];

  for (const pattern of patterns) {
    const match = plain.match(pattern);
    if (match) {
      // Clean up and normalise
      let s = match[0].trim()
        .replace(/\s+/g, ' ')
        .replace(/Rs\.\s*/i, '₹')
        .replace(/INR\s*/i, '₹')
        .replace(/per month/i, '/mo')
        .replace(/per annum/i, 'PA')
        .replace(/per year/i, 'PA')
        .replace(/lakhs? per annum/i, 'LPA')
        .replace(/L\.P\.A\.?/i, 'LPA');
      // Trim to 40 chars so it fits the card
      if (s.length > 40) s = s.slice(0, 38) + '…';
      return s;
    }
  }
  return null;
}
/**
 * A third-party value as trimmed text of at most `max` characters, or null.
 * Sources sometimes send numbers or objects where text is expected; one
 * such value used to fail the whole bulk insert (#68).
 */
function textField(value: unknown, max: number): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

/** Rows retried at once when a bulk insert fails (bounds the run's duration, #68). */
const RETRY_CONCURRENCY = 10;

async function saveLog(entry: {
  trigger_type:        string;
  query:               string;
  status:              string;
  fetched?:            number;
  added_to_pending?:   number;
  skipped_duplicates?: number;
  error_message?:      string;
  raw_response?:       string;
}) {
  const { error } = await supabaseAdmin.from('automation_logs').insert({
    trigger_type:       entry.trigger_type,
    query:              entry.query,
    status:             entry.status,
    fetched:            entry.fetched            ?? 0,
    added_to_pending:   entry.added_to_pending   ?? 0,
    skipped_duplicates: entry.skipped_duplicates ?? 0,
    error_message:      entry.error_message      ?? null,
    raw_response:       entry.raw_response       ?? null,
  });
  if (error) console.error('[cron] log save failed:', error.message);
}

/* ═════════════════════════════════════════════════════════════
   SOURCE 1 — UNSTOP
   Public API — no key required
   Filters: LIVE + regn open + free + deadline in future
   URL: unstop.com/api/public/opportunity/search
═════════════════════════════════════════════════════════════ */
async function fetchUnstop(query: string): Promise<Job[]> {
  try {
    const url = new URL('https://unstop.com/api/public/opportunity/search');
    url.searchParams.set('per_page',   '40');
    url.searchParams.set('page',       '1');
    url.searchParams.set('oppstatus',  'recent');
    url.searchParams.set('searchTerm', query);

    const res = await fetchWithTimeout(url.toString(), {
      headers: {
        'Accept':          'application/json',
        'Accept-Language': 'en-IN,en;q=0.9',
        'Referer':         'https://unstop.com/',
        'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const text = await res.text();
    if (!text.trim()) throw new Error('Empty provider response');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parsed: any = JSON.parse(text);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: any[] = parsed?.data?.data;
    if (!Array.isArray(items)) throw new Error('Invalid provider response');
    const now = Date.now();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const valid = items.filter((i: any) => {
      if (!['internships', 'jobs'].includes(i.subtype ?? '')) return false;
      if (i.status    !== 'LIVE') return false;
      if (i.regn_open !== 1)      return false;
      if (i.paid      !== 0)      return false;
      const end = i.regnRequirements?.end_regn_dt;
      if (end && new Date(end).getTime() < now) return false;
      return true;
    });

    console.log(`[Unstop] total=${items.length} valid=${valid.length}`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return valid.map((i: any): Job => {
      // Unstop returns stipend in i.prizes (for internships) or i.salary_details
      let salary: string | null = null;
      const stipend = i.prizes?.[0];   // e.g. { type: 'cash', min: 5000, max: 15000, unit: 'month' }
      if (stipend?.min) {
        const unit = (stipend.unit ?? '').toLowerCase().includes('month') ? '/mo' :
                     (stipend.unit ?? '').toLowerCase().includes('year')  ? ' PA' : '';
        salary = formatInrRange(Number(stipend.min), stipend.max ? Number(stipend.max) : null, unit);
      } else {
        salary = textField(i.salary, 100); // plain string fallback (#68: never a non-string)
      }
      // Last resort: extract salary from description text
      if (!salary) salary = extractSalaryFromText(i.details ?? '');
      return {
        title:       textField(i.title, 300) ?? '',
        company:     textField(i.organisation?.name, 200) ?? 'Unknown',
        location:    i.region === 'online' ? 'Remote' : (textField(i.region, 200) ?? 'India'),
        type:        i.subtype === 'internships' ? 'Internship' : normalizeJobType('', i.title ?? ''),
        description: formatJobDescription(i.details ?? ''),
        apply_link:  safeHttpUrl(i.seo_url) ?? `https://unstop.com/${i.type ?? 'internships'}/${i.id}`,
        salary,
        // Only a parseable date: a malformed value would fail the insert (#68)
        deadline:    typeof i.regnRequirements?.end_regn_dt === 'string' &&
                     !Number.isNaN(Date.parse(i.regnRequirements.end_regn_dt))
                       ? i.regnRequirements.end_regn_dt : null,
        source:      'unstop',
      };
    });
  } catch (err) {
    console.error('[Unstop]', err instanceof Error ? err.message : err);
    throw err;
  }
}

/* ═════════════════════════════════════════════════════════════
   SOURCE 2 — ADZUNA INDIA
   Free API key from: https://developer.adzuna.com
   Aggregates: Naukri, TimesJobs, Shine, Monster India, company pages
   Env vars: ADZUNA_APP_ID, ADZUNA_APP_KEY
═════════════════════════════════════════════════════════════ */
async function fetchAdzuna(query: string, maxDays: number | null = 30): Promise<Job[]> {
  const appId  = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) throw new Error('Adzuna is not configured');

  try {
    const url = new URL('https://api.adzuna.com/v1/api/jobs/in/search/1');
    url.searchParams.set('app_id',           appId);
    url.searchParams.set('app_key',          appKey);
    url.searchParams.set('results_per_page', '20');
    url.searchParams.set('what',             query);
    url.searchParams.set('what_or',          'fresher intern internship graduate entry-level');
    url.searchParams.set('sort_by',          'date');
    if (maxDays !== null) url.searchParams.set('max_days_old',     String(maxDays));
    url.searchParams.set('content-type',     'application/json');

    const res = await fetchWithTimeout(url.toString(), {});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any  = await res.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list: any[] = data?.results;
    if (!Array.isArray(list)) throw new Error('Invalid provider response');
    console.log(`[Adzuna] found ${list.length}`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return list.map((j: any): Job => {
      const title = (j.title ?? '').trim();
      const loc   = [j.location?.display_name, j.location?.area?.slice(-2, -1)?.[0]]
        .filter(Boolean).join(', ') || 'India';
      const type  = normalizeJobType(
        `${j.contract_time ?? ''} ${(j.category?.label ?? '').toLowerCase().includes('intern') ? 'intern' : ''}`,
        title,
      );
      let salary: string | null = null;
      if (j.salary_min) {
        const min = Number(j.salary_min);
        const max = j.salary_max ? Number(j.salary_max) : null;
        // Adzuna India returns annual INR values
        salary = formatInrRange(min, max, ' PA');
      }
      // Fallback: extract from description text
      if (!salary) salary = extractSalaryFromText(j.description ?? '');
      return {
        title,
        company:     (j.company?.display_name ?? 'Unknown').trim(),
        location:    loc,
        type,
        description: formatJobDescription(j.description ?? ''),
        apply_link:  safeHttpUrl(j.redirect_url) ?? '',
        salary,
        deadline:    null,
        source:      'adzuna',
      };
    });
  } catch (err) {
    console.error('[Adzuna]', err instanceof Error ? err.message : err);
    throw err;
  }
}

/* ═════════════════════════════════════════════════════════════
   SOURCE 3 — RAPIDAPI JSEARCH
   Aggregates via Google Jobs index:
     • Naukri.com          (site:naukri.com query)
     • Internshala         (site:internshala.com query)
     • LinkedIn Jobs       (site:linkedin.com query)
     • Indeed India        (base query)
     • Glassdoor           (base query)
     • Freshersworld       (base query)
     • Shine / Monster     (base query)
     • Company career pages — Google, Amazon, TCS, Infosys,
       Wipro, Cognizant, Flipkart, Razorpay etc.
       (rotating daily company-specific queries)
   Env var: RAPIDAPI_KEY
═════════════════════════════════════════════════════════════ */

// Full list of company-specific queries covering all portals from the document
const COMPANY_QUERIES = [
  // MNC Tech (careers.google.com, amazon.jobs, microsoft.com/careers etc.)
  'software developer intern Google India 2026',
  'software developer intern Amazon India 2026',
  'software developer intern Microsoft India 2026',
  'software engineer fresher IBM India',
  'software intern Adobe India',
  'software intern Oracle India',
  'software intern SAP India',
  'software intern Salesforce India',
  'software intern Meta India',
  'software intern Apple India',
  // Indian IT Services — mass fresher hiring
  'TCS NQT fresher hiring 2026',
  'Infosys fresher hiring 2026',
  'Wipro fresher hiring 2026',
  'Capgemini fresher hiring India 2026',
  'HCLTech fresher hiring India 2026',
  'Cognizant fresher hiring India 2026',
  'Accenture fresher hiring India 2026',
  'Tech Mahindra fresher hiring India 2026',
  // Indian Product / Startup
  'Flipkart software intern 2026',
  'Razorpay software intern India',
  'Freshworks software intern India',
  'Zoho fresher developer India',
  'PhonePe software engineer fresher India',
  'Zomato software intern India',
  'Swiggy software intern India',
  'Groww software intern India',
  'CRED software engineer intern India',
  'Paytm software engineer fresher India',
];

async function fetchOneRapidQuery(query: string, key: string, datePosted: string): Promise<Job[]> {
  try {
    const res = await fetchWithTimeout(
      `https://jsearch.p.rapidapi.com/search-v2?query=${encodeURIComponent(query)}&num_pages=1&date_posted=${datePosted}`,
      {
        method:  'GET',
        headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': 'jsearch.p.rapidapi.com' },
      },
      9000
    );

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parsed: any = await res.json();
    const raw = parsed?.data;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: any[] = Array.isArray(raw) ? raw : raw?.jobs ?? raw?.results;
    if (!Array.isArray(items)) throw new Error('Invalid provider response');

    console.log(`[RapidAPI] "${query}" → ${items.length} jobs`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return items.map((j: any): Job => {
      let salary: string | null = null;
      if (j.job_min_salary) {
        const currency = (j.job_salary_currency ?? '').toUpperCase();
        const period   = (j.job_salary_period   ?? '').toUpperCase();
        const min      = Number(j.job_min_salary);
        const max      = j.job_max_salary ? Number(j.job_max_salary) : null;

        // Format period label
        const periodLabel = period === 'MONTH'  ? '/mo'
                          : period === 'YEAR'   ? ' PA'
                          : period === 'HOUR'   ? '/hr'
                          : period === 'WEEK'   ? '/wk'
                          : '';

        if (currency === 'INR') {
          salary = formatInrRange(min, max, periodLabel);
        } else {
          // USD or other — show as-is with currency symbol
          const sym = currency === 'USD' ? '$' : currency + ' ';
          const fmtAmt = (v: number) => v >= 1000
            ? `${sym}${(v / 1000).toFixed(0)}k`
            : `${sym}${v}`;
          salary = max && max !== min
            ? `${fmtAmt(min)}–${fmtAmt(max)}${periodLabel}`
            : `${fmtAmt(min)}${periodLabel}`;
        }
      }
      // Fallback: extract from description text
      if (!salary) salary = extractSalaryFromText(j.job_description ?? '');
      return {
        title:       (j.job_title ?? '').trim(),
        company:     (j.employer_name ?? 'Unknown').trim(),
        location:    j.job_city ?? j.job_country ?? 'Remote',
        // JSearch uses FULLTIME / PARTTIME / INTERN / CONTRACTOR — map to site types
        type:        normalizeJobType(j.job_employment_type ?? j.job_employment_types?.[0], j.job_title ?? ''),
        description: formatJobDescription(j.job_description ?? ''),
        apply_link:  safeHttpUrl(j.job_apply_link) ?? '',
        salary,
        deadline:    null,
        source:      'rapidapi',
      };
    });
  } catch (err) {
    console.error('[RapidAPI] search failed', {
      query,
      error: err instanceof Error ? err.message : err,
    });
    throw err;
  }
}

type TrackProvider = (source: string, request: Promise<Job[]>) => Promise<Job[]>;

async function fetchRapidAPI(
  query: string,
  track: TrackProvider,
  { includeCompanyQueries, maxDays }: { includeCompanyQueries: boolean; maxDays?: number },
): Promise<Job[]> {
  const key = process.env.RAPIDAPI_KEY;
  if (!key) return track('RapidAPI', Promise.reject(new Error('RapidAPI is not configured')));

  // ── Base queries — always run (cover all major Indian job boards) ──
  const baseQueries = [
    query,                              // Indeed, Glassdoor, Freshersworld, Shine, Monster
    `${query} site:naukri.com`,         // Naukri.com
    `${query} site:internshala.com`,    // Internshala
    `${query} site:linkedin.com`,       // LinkedIn Jobs
  ];

  // ── Company queries — rotate RAPIDAPI_COMPANY_QUERIES_PER_DAY a day
  //    (default 5: all 28 companies in about 6 days; 0 turns them off) ──
  const dayIdx   = Math.floor(Date.now() / 86_400_000);
  const batchSz  = companyQueriesPerDay(process.env.RAPIDAPI_COMPANY_QUERIES_PER_DAY, COMPANY_QUERIES.length);
  const start    = batchSz ? (dayIdx * batchSz) % COMPANY_QUERIES.length : 0;
  const todaySet = batchSz === 0 ? [] : [
    ...COMPANY_QUERIES.slice(start, start + batchSz),
    ...COMPANY_QUERIES.slice(0, Math.max(0, (start + batchSz) - COMPANY_QUERIES.length)),
  ];

  // Manual (admin) searches only run the base queries to save API quota;
  // the daily cron also runs today's rotating company queries.
  const isManual   = !includeCompanyQueries;
  const datePosted = jsearchDatePosted(maxDays);
  const toRun    = isManual ? baseQueries : [...baseQueries, ...todaySet];

  console.log(`[RapidAPI] ${toRun.length} queries (${baseQueries.length} base + ${isManual ? 0 : todaySet.length} company)`);

  const batches = await Promise.all(toRun.map(q => track('RapidAPI', fetchOneRapidQuery(q, key, datePosted))));
  const all = batches.flat();
  console.log(`[RapidAPI] total: ${all.length}`);
  return all;
}

/* ─────────────────────────────────────────────────────────────
   De-duplication helpers
   Uses the generated `dedupe_key` column + unique index from
   supabase/migrations/20261126000100_job_dedupe_key.sql. Until that
   migration is applied, falls back to the older exact-title lookup and
   plain insert.
───────────────────────────────────────────────────────────── */
type PendingRow = Record<string, unknown>;

/** Keys of jobs already in pending_jobs or jobs. `error` set when a lookup failed. */
async function findExistingKeys(jobs: Job[]): Promise<{ keys: Set<string>; error?: string }> {
  const keys     = new Set<string>();
  const wanted   = Array.from(new Set(jobs.map(j => dedupeKey(j.title, j.company))));
  const titles   = Array.from(new Set(jobs.map(j => j.title)));

  for (const table of ['pending_jobs', 'jobs'] as const) {
    let byKey = true;
    for (const batch of chunk(wanted, 50)) {
      const { data, error } = await supabaseAdmin.from(table).select('dedupe_key').filter('dedupe_key', 'in', pgrstInList(batch));
      if (error && isMissingColumnError(error)) { byKey = false; break; }
      if (error) return { keys, error: `check ${table}: ${error.message}` };
      for (const row of data ?? []) if (row.dedupe_key) keys.add(String(row.dedupe_key));
    }
    if (byKey) continue;

    // Legacy path (migration not applied): exact title match, normalised compare
    for (const batch of chunk(titles, 50)) {
      const { data, error } = await supabaseAdmin.from(table).select('title, company').filter('title', 'in', pgrstInList(batch));
      if (error) return { keys, error: `check ${table}: ${error.message}` };
      for (const row of data ?? []) keys.add(dedupeKey(row.title ?? '', row.company ?? ''));
    }
  }
  return { keys };
}

/**
 * Inserts rows, skipping any whose dedupe_key already exists (ON CONFLICT DO
 * NOTHING), so overlapping runs can't double-queue a listing. Returns how
 * many rows were actually inserted.
 */
async function insertPending(rows: PendingRow[]): Promise<{ inserted: number; error?: string }> {
  const up = await supabaseAdmin
    .from('pending_jobs')
    .upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true })
    .select('id');
  if (!up.error) return { inserted: up.data?.length ?? 0 };

  // 42P10 = no unique index for ON CONFLICT yet; missing column = migration not applied
  if (up.error.code === '42P10' || isMissingColumnError(up.error)) {
    const ins = await supabaseAdmin.from('pending_jobs').insert(rows).select('id');
    if (!ins.error) return { inserted: ins.data?.length ?? rows.length };
    return { inserted: 0, error: ins.error.message };
  }
  return { inserted: 0, error: up.error.message };
}

/**
 * Marks live jobs whose deadline has passed (India date) as expired.
 * Public queries already hide them; this keeps the admin panel and the
 * database in step. A job is open through its whole deadline day.
 * A confirmed zero is different from an update whose outcome is unknown.
 */
async function expirePastDeadlineJobs(): Promise<number | null> {
  try {
    // Count affected rows without downloading IDs subject to the API row cap.
    const { count, error } = await supabaseAdmin
      .from('jobs')
      .update({ status: 'expired' }, { count: 'exact' })
      .eq('status', 'live')
      .lt('deadline', todayInIndia());
    if (!error && count !== null && Number.isSafeInteger(count) && count >= 0) return count;
    console.warn('[cron] job expiration unconfirmed', error?.code ?? 'invalid count');
  } catch {
    console.warn('[cron] job expiration request failed');
  }
  return null;
}

/* ═════════════════════════════════════════════════════════════
   MAIN HANDLER
═════════════════════════════════════════════════════════════ */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return runImport(req, 'cron');
}

export async function POST(req: NextRequest) {
  // Scripts send an explicit key. Browser sessions must prove the request's origin.
  // Next can normalize the loopback address or use the server's internal hostname.
  // Compare against the public host and scheme as forwarded by the deployment proxy.
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
  const scheme = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.slice(0, -1);
  const expectedOrigin = scheme + '://' + host;
  if (req.headers.get('sec-fetch-site') === 'cross-site' ||
      (!req.headers.get('x-admin-key') && req.headers.get('origin') !== expectedOrigin)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }
  const denied = await checkAdminAuth(req);
  if (denied) return denied;
  return runImport(req, 'manual');
}

async function runImport(req: NextRequest, trigger: 'cron' | 'manual') {
  const params   = new URL(req.url).searchParams;
  const rawQuery = (params.get('q') ?? 'software developer internship india').slice(0, 200);
  // Admin panel filters (type / source / location / max_days). The cron sends none.
  const filters  = parseFetchFilters(params);
  const anyAge = params.get('max_days') === 'all';

  // Scheduled runs respect the admin panel's pause switch; manual runs always go ahead
  if (trigger === 'cron') {
    let enabled: boolean;
    try {
      enabled = await getAutoFetchEnabled();
    } catch {
      const error = 'Schedule check failed. No provider requests were sent.';
      await saveLog({ trigger_type: trigger, query: rawQuery, status: 'error', error_message: error });
      return Response.json({ success: false, error }, { status: 503 });
    }
    if (!enabled) {
      await saveLog({ trigger_type: trigger, query: rawQuery, status: 'skipped',
                      fetched: 0, error_message: 'Auto-fetch paused in admin settings' });
      return Response.json({ success: true, skipped: true, reason: 'Auto-fetch is paused' });
    }
  }

  console.log(`[cron] START trigger=${trigger} query="${rawQuery}" filters=${JSON.stringify(filters)}`);

  const expiredCount = await expirePastDeadlineJobs();
  const failures = new Set<string>();
  let completed = 0;
  const track: TrackProvider = async (source, request) => {
    try {
      const result = await request;
      completed++;
      return result;
    } catch {
      failures.add(source);
      return [];
    }
  };

  // Optional providers without credentials are skipped on a general search.
  // An explicitly selected, unconfigured provider is a failed request.
  const [unstopJobs, adzunaJobs, rapidJobs] = await Promise.all([
    !filters.source || filters.source === 'unstop' ? track('Unstop', fetchUnstop(rawQuery)) : [],
    filters.source === 'adzuna' || (!filters.source && process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY)
      ? track('Adzuna', fetchAdzuna(rawQuery, anyAge ? null : filters.maxDays)) : [],
    filters.source === 'rapidapi' || (!filters.source && process.env.RAPIDAPI_KEY)
      ? fetchRapidAPI(rawQuery, track, { includeCompanyQueries: trigger === 'cron', maxDays: filters.maxDays }) : [],
  ]);

  // ── Merge + global dedupe by title+company, then apply filters ──
  const seen    = new Set<string>();
  const allJobs: Job[] = [];
  for (const job of applyFetchFilters([...unstopJobs, ...adzunaJobs, ...rapidJobs], filters)) {
    if (!job.title.trim() || !job.company.trim()) continue;
    const key = dedupeKey(job.title, job.company);
    if (!seen.has(key)) { seen.add(key); allJobs.push(job); }
  }

  const summary = {
    unstop:   unstopJobs.length,
    adzuna:   adzunaJobs.length,
    rapidapi: rapidJobs.length,
    merged:   allJobs.length,
  };
  console.log(`[cron] merged:`, summary);

  const problems: string[] = [];
  if (expiredCount === null) problems.push('Could not confirm job expiration');
  if (failures.size) problems.push('Provider failed: ' + [...failures].join(', '));

  // ── Insert non-duplicates into pending_jobs ───────────────
  // Batched: one lookup per 50 keys per table + one bulk insert.
  let newCount  = 0;
  let dupeCount = 0;
  const errors: string[] = [];

  // "Seen before" = any pending_jobs row (pending, approved or rejected — reviewed
  // rows are kept for exactly this) or any job already on the site.
  const lookup = await findExistingKeys(allJobs);
  if (lookup.error) {
    // Without a reliable lookup every job would look new — don't flood the queue
    console.error('[cron] duplicate lookup failed, nothing inserted:', lookup.error);
    problems.push('Duplicate check failed. No jobs were added');
    const error = problems.join('. ');
    await saveLog({ trigger_type: trigger, query: rawQuery, status: 'error', fetched: allJobs.length,
                    error_message: error, raw_response: JSON.stringify(summary) });
    return Response.json({ success: false, status: 'error', error, expired_jobs: expiredCount }, { status: 500 });
  }

  const rows = [];
  for (const job of allJobs) {
    if (lookup.keys.has(dedupeKey(job.title, job.company))) { dupeCount++; continue; }
    rows.push({
      title:       job.title,
      company:     job.company,
      location:    job.location,
      type:        job.type,
      description: job.description,
      apply_link:  job.apply_link,
      salary:      job.salary,
      source:      job.source,
      deadline:    job.deadline,   // column added by migrations/20261124000000_schema_sync.sql
    });
  }

  if (rows.length > 0) {
    const bulk = await insertPending(rows);
    if (!bulk.error) {
      newCount   = bulk.inserted;
      dupeCount += rows.length - bulk.inserted;   // lost a race with a concurrent run
    } else {
      // One bad row fails the whole statement — retry individually so the
      // good rows still land and the bad ones are reported.
      // Retried RETRY_CONCURRENCY at a time: one by one, ~150 rows of DB
      // round trips could outlast maxDuration (#68).
      console.warn('[cron] bulk insert failed, retrying per row:', bulk.error);
      for (const group of chunk(rows, RETRY_CONCURRENCY)) {
        for (const one of await Promise.all(group.map(row => insertPending([row])))) {
          if (one.error)         errors.push(one.error);
          else if (one.inserted) newCount++;
          else                   dupeCount++;
        }
      }
    }
  }

  // ── Purge long-reviewed rows ──────────────────────────────
  // Approved/rejected rows are only kept to stop listings being re-queued;
  // after ~4 months the source listing has expired anyway.
  if (allJobs.length) {
    const cutoff = new Date(Date.now() - REVIEWED_RETENTION_DAYS * 86_400_000).toISOString();
    try {
      const { error } = await supabaseAdmin
        .from('pending_jobs')
        .delete()
        .in('status', ['approved', 'rejected'])
        .lt('fetched_at', cutoff);
      if (error) throw error;
    } catch {
      console.warn('[cron] purge of reviewed rows failed');
      problems.push('Cleanup of old reviewed jobs failed');
    }
  }

  if (errors.length) problems.push(errors.length + ' pending job(s) could not be saved');
  const failed = completed === 0 || (errors.length > 0 && newCount === 0);
  const outcome = failed ? 'error' : problems.length ? 'partial' : 'success';
  const errorMessage = problems.join('. ') || undefined;
  await saveLog({
    trigger_type:       trigger,
    query:              rawQuery,
    status:             outcome,
    fetched:            allJobs.length,
    added_to_pending:   newCount,
    skipped_duplicates: dupeCount,
    error_message:      errorMessage,
    raw_response:       JSON.stringify(summary),
  });

  // ── Telegram notification ─────────────────────────────────
  // Awaited (with a timeout) so the serverless function isn't frozen before
  // the request is sent. Plain text: legacy Markdown rejects stray brackets.
  let telegram: 'sent' | 'failed' | 'skipped' = 'skipped';
  if (newCount > 0 && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    try {
      const tgRes = await fetchWithTimeout(
        `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: process.env.TELEGRAM_CHAT_ID,
            text:    `techwithshailu: ${newCount} new ${newCount === 1 ? 'opportunity' : 'opportunities'} waiting for review\n` +
                     `Sources: Unstop ${unstopJobs.length} · Adzuna ${adzunaJobs.length} · RapidAPI ${rapidJobs.length}\n` +
                     `Review: ${SITE_URL}/admin`,
            disable_web_page_preview: true,
          }),
        },
        5000,
      );
      telegram = tgRes.ok ? 'sent' : 'failed';
      if (!tgRes.ok) console.error('[cron] Telegram HTTP', tgRes.status, (await tgRes.text()).slice(0, 200));
    } catch (err) {
      telegram = 'failed';
      console.error('[cron] Telegram error:', err instanceof Error ? err.message : err);
    }
  }

  console.log(`[cron] DONE status=${outcome} added=${newCount} dupes=${dupeCount} insertErrors=${errors.length}`);

  return Response.json({
    success:            outcome === 'success',
    status:             outcome,
    error:              errorMessage,
    query:              rawQuery,
    trigger,
    sources:            summary,
    fetched:            allJobs.length,       // total before DB dedupe
    added_to_pending:   newCount,
    skipped_duplicates: dupeCount,
    expired_jobs:       expiredCount,
    telegram,
  }, { status: failed ? (completed === 0 ? 502 : 503) : outcome === 'partial' ? 207 : 200 });
}
