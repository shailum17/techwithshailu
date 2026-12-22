/**
 * Runs the real /api/cron/fetch-jobs handler against an in-memory fake of the
 * Supabase client and stubbed source/Telegram HTTP calls.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { dedupeKey } from '@/lib/jobPipeline';

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
let failWrites = false;
let settingsError = false;
let expirationFailure: 'database' | 'network' | 'unconfirmed' | null = null;
let cleanupFailure: 'database' | 'network' | null = null;
const calls: { table: string; op: string; arg?: unknown }[] = [];
/** Simulate the database before / after migrations/20261126000100_job_dedupe_key.sql */
const mode: { migrated: boolean; failLookup: boolean; raceRow: Row | null } = { migrated: true, failLookup: false, raceRow: null };

/** The generated column: computed from title/company like Postgres would. */
const keyOf = (r: Row) => dedupeKey(String(r.title ?? ''), String(r.company ?? ''));
const missingColumn = { code: '42703', message: 'column dedupe_key does not exist' };

/**
 * Parses a PostgREST `in` list the way PostgREST does: quoted values with
 * backslash escapes. Unescaped quotes inside a value make it unparseable.
 */
function parseInList(raw: string): string[] | null {
  if (!raw.startsWith('(') || !raw.endsWith(')')) return null;
  const body = raw.slice(1, -1);
  const out: string[] = [];
  let i = 0;
  while (i < body.length) {
    if (body[i] !== '"') return null;
    let v = '';
    i++;
    while (i < body.length && body[i] !== '"') {
      if (body[i] === '\\') i++;
      v += body[i++];
    }
    if (body[i] !== '"') return null;
    i++;
    out.push(v);
    if (i < body.length) { if (body[i] !== ',') return null; i++; }
  }
  return out;
}

function table(name: string) {
  db[name] ??= [];
  return {
    select() {
      return {
        filter(col: string, op: string, raw: string) {
          expect(op).toBe('in');
          const vals = parseInList(raw);
          if (!vals) return Promise.resolve({ data: null, error: { code: 'PGRST100', message: 'unparseable in list' } });
          calls.push({ table: name, op: `select-in:${col}`, arg: vals.length });
          if (mode.failLookup) return Promise.resolve({ data: null, error: { code: '57014', message: 'timeout' } });
          if (col === 'dedupe_key') {
            if (!mode.migrated) return Promise.resolve({ data: null, error: missingColumn });
            return Promise.resolve({
              data: db[name].filter(r => vals.includes(keyOf(r))).map(r => ({ dedupe_key: keyOf(r) })),
              error: null,
            });
          }
          return Promise.resolve({ data: db[name].filter(r => vals.includes(String(r[col]))), error: null });
        },
        eq(col: string, val: unknown) {
          return {
            maybeSingle: () => Promise.resolve({ data: db[name].find(r => r[col] === val) ?? null, error: settingsError ? { code: '57014' } : null }),
          };
        },
      };
    },
    delete() {
      const conds: ((r: Row) => boolean)[] = [];
      const q = {
        in(col: string, vals: unknown[]) { conds.push(r => vals.includes(r[col])); return q; },
        lt(col: string, val: string) {
          if (cleanupFailure === 'network') return Promise.reject(new Error('private connection details'));
          if (cleanupFailure === 'database') return Promise.resolve({ error: { message: 'private database details' } });
          conds.push(r => String(r[col]) < val);
          const before = db[name].length;
          db[name] = db[name].filter(r => !conds.every(c => c(r)));
          calls.push({ table: name, op: 'delete', arg: before - db[name].length });
          return Promise.resolve({ error: null });
        },
      };
      return q;
    },
    update(patch: Row, options?: { count?: string }) {
      const conds: ((r: Row) => boolean)[] = [];
      const q = {
        eq(col: string, val: unknown) { conds.push(r => r[col] === val); return q; },
        async lt(col: string, val: string) {
          if (expirationFailure === 'network') throw new Error('private connection details');
          if (expirationFailure === 'database') return { count: null, error: { code: '57014', message: 'private database details' } };
          conds.push(r => r[col] != null && String(r[col]) < val);
          const hit = db[name].filter(r => conds.every(c => c(r)));
          hit.forEach(r => Object.assign(r, patch));
          calls.push({ table: name, op: 'update', arg: hit.length });
          const count = options?.count === 'exact' && expirationFailure !== 'unconfirmed' ? hit.length : null;
          return { count, error: null };
        },
      };
      return q;
    },
    // ON CONFLICT (dedupe_key) DO NOTHING — only exists once migrated
    upsert(rows: Row[], opts: { onConflict?: string; ignoreDuplicates?: boolean }) {
      return {
        select: () => {
          calls.push({ table: name, op: 'upsert', arg: rows.length });
          if (failWrites) return Promise.resolve({ data: null, error: { code: '57014', message: 'timeout' } });
          if (!mode.migrated) return Promise.resolve({ data: null, error: missingColumn });
          expect(opts).toMatchObject({ onConflict: 'dedupe_key', ignoreDuplicates: true });
          // Another run committed this row after our lookup but before our insert
          if (mode.raceRow) { db[name].push(mode.raceRow); mode.raceRow = null; }
          const inserted: Row[] = [];
          for (const r of rows) {
            if (db[name].some(e => keyOf(e) === keyOf(r))) continue;
            db[name].push(r);
            inserted.push({ id: String(db[name].length) });
          }
          return Promise.resolve({ data: inserted, error: null });
        },
      };
    },
    insert(rows: Row | Row[]) {
      const list = Array.isArray(rows) ? rows : [rows];
      calls.push({ table: name, op: 'insert', arg: list.length });
      db[name].push(...list);
      const done = Promise.resolve({ error: null });
      return Object.assign(done, {
        select: () => Promise.resolve({ data: list.map((_, i) => ({ id: String(i) })), error: null }),
      });
    },
  };
}

vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: { from: (t: string) => table(t) },
  supabase:      { from: (t: string) => table(t) },
}));

function unstopItem(title: string, company: string, extra: Row = {}) {
  return {
    id: Math.floor(Math.random() * 1e6), title, subtype: 'internships', status: 'LIVE',
    regn_open: 1, paid: 0, region: 'online', organisation: { name: company },
    details: '<p>Build things</p>', seo_url: `https://unstop.com/${encodeURIComponent(title)}`,
    ...extra,
  };
}

const telegramCalls: string[] = [];

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  calls.length = 0;
  failWrites = false;
  settingsError = false;
  expirationFailure = null;
  cleanupFailure = null;
  mode.migrated = true;
  mode.failLookup = false;
  mode.raceRow = null;
  telegramCalls.length = 0;
  process.env.CRON_SECRET = 'cron-secret';
  process.env.ADMIN_SECRET = 'admin-secret';
  process.env.TELEGRAM_BOT_TOKEN = 'tg-token';
  process.env.TELEGRAM_CHAT_ID = '123';
  delete process.env.ADZUNA_APP_ID;
  delete process.env.ADZUNA_APP_KEY;
  delete process.env.RAPIDAPI_KEY;

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://unstop.com/api/public/opportunity/search')) {
      return new Response(JSON.stringify({ data: { data: [
        unstopItem('Frontend Intern', 'Acme'),
        unstopItem('Backend Intern', 'Globex', { region: 'Pune' }),
        unstopItem('Frontend Intern', 'ACME '),                 // in-batch duplicate (case/space)
        unstopItem('Data Intern', 'Initech'),                   // already pending in DB
      ] } }), { status: 200 });
    }
    if (url.startsWith('https://api.telegram.org/')) {
      telegramCalls.push(String(init?.body));
      return new Response('{"ok":true}', { status: 200 });
    }
    throw new Error(`unexpected fetch ${url}`);
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function run(query = '', headers: Record<string, string> = { authorization: 'Bearer cron-secret' }) {
  const { GET, POST } = await import('@/app/api/cron/fetch-jobs/route');
  const handler = headers['x-admin-key'] ? POST : GET;
  const res = await handler(new NextRequest(`http://localhost/api/cron/fetch-jobs${query}`, {
    method: handler === GET ? 'GET' : 'POST',
    headers: { 'x-forwarded-for': `198.51.100.${Math.floor(Math.random() * 250)}`, ...headers },
  }));
  return { status: res.status, body: await res.json() };
}

describe('GET /api/cron/fetch-jobs', () => {
  it('requires the scheduler secret on GET and an exact origin for session POST', async () => {
    const { GET, POST } = await import('@/app/api/cron/fetch-jobs/route');
    const url = 'https://example.org/api/cron/fetch-jobs';
    expect((await GET(new NextRequest(url, { headers: { 'x-admin-key': 'admin-secret' } }))).status).toBe(401);
    for (const origin of ['', 'https://other.example.org', 'http://example.org']) {
      const res = await POST(new NextRequest(url, { method: 'POST', headers: { origin } }));
      expect(res.status).toBe(403);
    }
    expect(fetch).not.toHaveBeenCalled();
    const { createSessionToken, ADMIN_SESSION_COOKIE } = await import('@/lib/adminSession');
    db.app_settings = [{ key: 'admin_session', value: { epoch: 0 } }];
    const cookie = ADMIN_SESSION_COOKIE + '=' + createSessionToken('admin-secret');
    const res = await POST(new NextRequest(url, { method: 'POST',
      headers: { origin: 'https://example.org', host: 'example.org', cookie } }));
    expect(res.status).toBe(200);
    expect((await res.json()).trigger).toBe('manual');
  });

  it('accepts the browser origin when Next uses an internal URL', async () => {
    const { POST } = await import('@/app/api/cron/fetch-jobs/route');
    const { createSessionToken, ADMIN_SESSION_COOKIE } = await import('@/lib/adminSession');
    db.app_settings = [{ key: 'admin_session', value: { epoch: 0 } }];
    const cookie = ADMIN_SESSION_COOKIE + '=' + createSessionToken('admin-secret');
    const post = (origin: string) => POST(new NextRequest('http://localhost:3000/api/cron/fetch-jobs', {
      method: 'POST',
      headers: { origin, cookie, host: 'localhost:3000', 'x-forwarded-host': 'admin.example.org', 'x-forwarded-proto': 'https' },
    }));
    expect((await post('http://admin.example.org')).status).toBe(403);
    expect((await post('https://admin.example.org')).status).toBe(200);
  });

  it('rejects requests without valid credentials', async () => {
    expect((await run('', {})).status).toBe(401);
    expect((await run('', { authorization: 'Bearer undefined' })).status).toBe(401);
  });

  it('logs RapidAPI search terms as data when the provider fails', async () => {
    vi.stubEnv('RAPIDAPI_KEY', 'test-key');
    vi.mocked(fetch).mockRejectedValue(new Error('Provider unavailable'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const query = 'developer %s';
    const { status } = await run(`?source=rapidapi&q=${encodeURIComponent(query)}`, { 'x-admin-key': 'admin-secret' });

    expect(status).toBe(502);
    expect(log).toHaveBeenCalledWith('[RapidAPI] search failed', { query, error: 'Provider unavailable' });
  });

  it('distinguishes a provider outage from a successful empty search', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ data: { data: [] } }));
    expect(await run()).toMatchObject({ status: 502, body: { success: false } });
    expect(await run()).toMatchObject({ status: 200, body: { success: true, fetched: 0 } });
    expect(db.automation_logs.map(row => row.status)).toEqual(['error', 'success']);
  });

  it('retains usable results and identifies partial provider failure', async () => {
    vi.stubEnv('ADZUNA_APP_ID', 'test');
    vi.stubEnv('ADZUNA_APP_KEY', 'test');
    expect(await run()).toMatchObject({ status: 207, body: { status: 'partial', success: false, added_to_pending: 3 } });
    expect(db.automation_logs[0].status).toBe('partial');
  });

  it('reports failure when every insert fails', async () => {
    failWrites = true;
    expect(await run()).toMatchObject({ status: 503, body: { success: false, added_to_pending: 0 } });
    expect(db.automation_logs[0].status).toBe('error');
    expect(telegramCalls).toHaveLength(0);
  });

  it('does not run on unreadable or malformed settings', async () => {
    settingsError = true;
    expect((await run()).status).toBe(503);
    settingsError = false;
    db.app_settings = [{ key: 'auto_fetch', value: {} }];
    expect((await run()).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
    expect(db.automation_logs[0].status).toBe('error');
  });

  it('distinguishes Any from the Adzuna default and a specific age', async () => {
    vi.stubEnv('ADZUNA_APP_ID', 'test');
    vi.stubEnv('ADZUNA_APP_KEY', 'test');
    const ages: (string | null)[] = [];
    vi.mocked(fetch).mockImplementation(async url => {
      ages.push(new URL(String(url)).searchParams.get('max_days_old'));
      return Response.json({ results: [] });
    });
    for (const suffix of ['', '&max_days=all', '&max_days=14']) await run('?source=adzuna' + suffix);
    expect(ages).toEqual(['30', null, '14']);
  });

  it('dedupes in-batch and against pending_jobs, bulk-inserts once, and awaits Telegram', async () => {
    db.pending_jobs = [{ title: 'Data Intern', company: 'Initech' }];

    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body.added_to_pending).toBe(2);
    expect(body.skipped_duplicates).toBe(1);
    expect(body.telegram).toBe('sent');

    const inserts = calls.filter(c => c.table === 'pending_jobs' && c.op === 'upsert');
    expect(inserts).toEqual([{ table: 'pending_jobs', op: 'upsert', arg: 2 }]);   // one bulk insert
    // one key lookup per table (pending_jobs + live jobs) for this batch
    expect(calls.filter(c => c.op.startsWith('select-in')).map(c => `${c.table}:${c.op}`))
      .toEqual(['pending_jobs:select-in:dedupe_key', 'jobs:select-in:dedupe_key']);

    expect(db.pending_jobs.map(r => r.title).sort()).toEqual(['Backend Intern', 'Data Intern', 'Frontend Intern']);
    expect(db.pending_jobs.every(r => r.type === 'Internship' || r.title === 'Data Intern')).toBe(true);
    expect(db.automation_logs).toHaveLength(1);
    expect(telegramCalls[0]).toContain('2 new opportunities');
  });

  it('does not re-queue listings that were approved, rejected or are already live (#2)', async () => {
    db.pending_jobs = [
      { title: 'Frontend Intern', company: 'Acme',    status: 'approved', fetched_at: new Date().toISOString() },
      { title: 'Backend Intern',  company: 'Globex',  status: 'rejected', fetched_at: new Date().toISOString() },
    ];
    db.jobs = [{ title: 'Data Intern', company: 'Initech', status: 'live' }];

    const { body } = await run();
    expect(body.added_to_pending).toBe(0);
    expect(body.skipped_duplicates).toBe(3);
    expect(telegramCalls).toHaveLength(0);
  });

  it('purges reviewed rows older than the retention window, keeping pending ones', async () => {
    const old = new Date(Date.now() - 200 * 86_400_000).toISOString();
    const recent = new Date().toISOString();
    db.pending_jobs = [
      { title: 'Old approved', company: 'A', status: 'approved', fetched_at: old },
      { title: 'Old rejected', company: 'B', status: 'rejected', fetched_at: old },
      { title: 'Old pending',  company: 'C', status: 'pending',  fetched_at: old },
      { title: 'New rejected', company: 'D', status: 'rejected', fetched_at: recent },
    ];
    await run();
    const titles = db.pending_jobs.map(r => r.title);
    expect(titles).not.toContain('Old approved');
    expect(titles).not.toContain('Old rejected');
    expect(titles).toEqual(expect.arrayContaining(['Old pending', 'New rejected']));
  });

  it.each(['database', 'network'] as const)('reports failed cleanup after importing jobs (%s)', async failure => {
    cleanupFailure = failure;
    db.pending_jobs = [{ title: 'Old', company: 'A', status: 'approved', fetched_at: '2020-01-01' }];
    const { status, body } = await run();
    expect(status).toBe(207);
    expect(body).toMatchObject({ status: 'partial', success: false, expired_jobs: 0, added_to_pending: 3 });
    expect(body.error).toMatch(/cleanup/i);
    expect(body.error).not.toContain('private');
    expect(db.pending_jobs).toHaveLength(4);
    expect(db.automation_logs[0]).toMatchObject({ status: 'partial', error_message: body.error });
  });

  it('retains both maintenance warnings in the same log entry', async () => {
    expirationFailure = 'database';
    cleanupFailure = 'network';
    const { status, body } = await run();
    expect(status).toBe(207);
    expect(body.error).toMatch(/job expiration/i);
    expect(body.error).toMatch(/cleanup/i);
    expect(db.automation_logs).toMatchObject([{ status: 'partial', error_message: body.error }]);
  });

  it('applies admin filters (location) on a manual run', async () => {
    const { body } = await run('?location=pune&source=unstop', { 'x-admin-key': 'admin-secret' });
    expect(body.trigger).toBe('manual');
    expect(body.added_to_pending).toBe(1);
    expect(db.pending_jobs.map(r => r.title)).toEqual(['Backend Intern']);
  });

  it('skips scheduled runs while auto-fetch is paused, but manual runs still work', async () => {
    db.app_settings = [{ key: 'auto_fetch', value: { enabled: false } }];

    const cron = await run();
    expect(cron.body.skipped).toBe(true);
    expect(db.pending_jobs ?? []).toHaveLength(0);
    expect(db.automation_logs[0].status).toBe('skipped');

    const manual = await run('', { 'x-admin-key': 'admin-secret' });
    expect(manual.body.added_to_pending).toBe(3);   // 4 listings, 1 in-batch duplicate
  });

  it('runs when the setting is missing (migration not applied yet)', async () => {
    const { body } = await run();
    expect(body.skipped).toBeUndefined();
    expect(body.added_to_pending).toBe(3);
  });

  it('skips unselected sources entirely', async () => {
    const { body } = await run('?source=adzuna', { 'x-admin-key': 'admin-secret' });
    expect(body.sources.unstop).toBe(0);
    expect(body.added_to_pending ?? 0).toBe(0);
    expect(telegramCalls).toHaveLength(0);
  });

  it('catches case/whitespace variants already in the DB (#5)', async () => {
    db.pending_jobs = [{ title: 'frontend  INTERN', company: 'acme', status: 'pending' }];
    db.jobs = [{ title: 'Backend Intern ', company: 'GLOBEX', status: 'live' }];
    const { body } = await run();
    expect(body.added_to_pending).toBe(1);              // only Data Intern
    expect(body.skipped_duplicates).toBe(2);
  });

  it('a concurrent run that inserted first is counted as duplicate, not re-inserted', async () => {
    mode.raceRow = { title: 'Backend Intern', company: 'Globex', status: 'pending' };
    const { body } = await run();
    expect(body.added_to_pending).toBe(2);
    expect(body.skipped_duplicates).toBe(1);           // the lost race (in-batch dupes are dropped earlier)
    expect(db.pending_jobs.filter(r => r.title === 'Backend Intern')).toHaveLength(1);
  });

  it('handles titles with quotes, commas, parentheses and backslashes (#32)', async () => {
    const tricky = ['SDE (Backend) "Remote"', 'Intern, "C:\\Dev\\Tools"'];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('https://unstop.com/')) {
        return new Response(JSON.stringify({ data: { data: tricky.map(t => unstopItem(t, 'Quoted Co')) } }), { status: 200 });
      }
      return new Response('{"ok":true}', { status: 200 });
    }));

    for (const migrated of [true, false]) {
      for (const k of Object.keys(db)) delete db[k];
      mode.migrated = migrated;
      db.pending_jobs = [{ title: tricky[0], company: 'Quoted Co', status: 'rejected' }];
      const { status, body } = await run();
      expect(status).toBe(200);
      expect(body.added_to_pending).toBe(1);           // the rejected one is recognised, not re-queued
      expect(body.skipped_duplicates).toBe(1);
      expect(db.pending_jobs.map(r => r.title)).toContain(tricky[1]);
    }
  });

  it('refuses a manual run the browser marks as cross-site (#70)', async () => {
    const { status } = await run('', { 'x-admin-key': 'admin-secret', 'sec-fetch-site': 'cross-site' });
    expect(status).toBe(403);
    expect(db.automation_logs ?? []).toHaveLength(0);
  });

  it('keeps Unstop listings whose fields have the wrong types (#68)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('https://unstop.com/')) {
        return new Response(JSON.stringify({ data: { data: [
          unstopItem('Odd Intern', 'Weird Co', {
            salary: { amount: 5 }, region: 42, regnRequirements: { end_regn_dt: 'not a date' },
          }),
          unstopItem('Long Intern', 'Big Co', { salary: 'x'.repeat(500), region: 'Pune' }),
        ] } }), { status: 200 });
      }
      return new Response('{"ok":true}', { status: 200 });
    }));

    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body.added_to_pending).toBe(2);
    const odd  = db.pending_jobs.find(r => r.title === 'Odd Intern')!;
    const long = db.pending_jobs.find(r => r.title === 'Long Intern')!;
    expect(typeof odd.salary === 'string' || odd.salary === null).toBe(true);
    expect(odd.location).toBe('42');
    expect(odd.deadline).toBeNull();
    expect(String(long.salary).length).toBeLessThanOrEqual(100);
  });

  it('inserts nothing and logs an error when the duplicate lookup fails', async () => {
    mode.failLookup = true;
    const { status, body } = await run();
    expect(status).toBe(500);
    expect(body.success).toBe(false);
    expect(db.pending_jobs ?? []).toHaveLength(0);
    expect(db.automation_logs[0].status).toBe('error');
    expect(telegramCalls).toHaveLength(0);
  });

  it('still works before the dedupe migration is applied (title lookup + plain insert)', async () => {
    mode.migrated = false;
    db.pending_jobs = [{ title: 'Data Intern', company: 'Initech' }];
    const { body } = await run();
    expect(body.added_to_pending).toBe(2);
    expect(calls.some(c => c.op === 'select-in:title')).toBe(true);
    expect(calls.some(c => c.op === 'insert' && c.table === 'pending_jobs')).toBe(true);
  });

  it.each(['database', 'network', 'unconfirmed'] as const)(
    'reports a partial run and keeps new jobs when expiration fails (%s)', async failure => {
      expirationFailure = failure;
      db.jobs = [{ title: 'Closed', company: 'A', status: 'live', deadline: '2020-01-01' }];
      const { status, body } = await run();
      expect(status).toBe(207);
      expect(body).toMatchObject({
        success: false, status: 'partial', expired_jobs: null, added_to_pending: 3, telegram: 'sent',
      });
      expect(body.error).toMatch(/job expiration/i);
      expect(body.error).not.toContain('private');
      // An update may have committed even if the response lost its count.
      expect(db.jobs[0].status).toBe(failure === 'unconfirmed' ? 'expired' : 'live');
      expect(db.pending_jobs).toHaveLength(3);
      expect(db.automation_logs).toMatchObject([{
        status: 'partial', error_message: body.error, added_to_pending: 3,
      }]);
    },
  );

  it('distinguishes failed expiration from zero expired jobs on empty manual searches', async () => {
    const headers = { 'x-admin-key': 'admin-secret' };
    vi.mocked(fetch).mockImplementation(async () => Response.json({ data: { data: [] } }));
    expirationFailure = 'database';
    expect(await run('', headers)).toMatchObject({
      status: 207, body: { status: 'partial', success: false, fetched: 0, expired_jobs: null },
    });
    expirationFailure = null;
    expect(await run('', headers)).toMatchObject({
      status: 200, body: { status: 'success', success: true, fetched: 0, expired_jobs: 0 },
    });
    expect(db.automation_logs.map(r => r.status)).toEqual(['partial', 'success']);
    expect(telegramCalls).toHaveLength(0);
  });

  it.each(['provider', 'lookup', 'insert'] as const)('keeps the %s failure status if expiration also fails', async issue => {
    expirationFailure = 'database';
    if (issue === 'provider') vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));
    if (issue === 'lookup') mode.failLookup = true;
    if (issue === 'insert') failWrites = true;
    const { status, body } = await run();
    expect(status).toBe({ provider: 502, lookup: 500, insert: 503 }[issue]);
    expect(body).toMatchObject({ success: false, status: 'error', expired_jobs: null });
    expect(body.error).toMatch(/job expiration/i);
    expect(body.error).toMatch({ provider: /provider/i, lookup: /duplicate/i, insert: /saved/i }[issue]);
    expect(db.automation_logs[0]).toMatchObject({ status: 'error', error_message: body.error });
    expect(telegramCalls).toHaveLength(0);
  });

  it('expires live jobs past their deadline (India date) on every run, even with no new listings (#19)', async () => {
    const { todayInIndia } = await import('@/lib/jobPipeline');
    const today = todayInIndia();
    const yesterday = todayInIndia(new Date(Date.now() - 86_400_000));
    db.jobs = [
      { title: 'Closed',    company: 'A', status: 'live',  deadline: yesterday },
      { title: 'Last day',  company: 'B', status: 'live',  deadline: today },
      { title: 'No date',   company: 'C', status: 'live',  deadline: null },
      { title: 'Old draft', company: 'D', status: 'draft', deadline: yesterday },
    ];
    const { body } = await run('?source=adzuna', { 'x-admin-key': 'admin-secret' }); // fetches nothing
    expect(body.expired_jobs).toBe(1);
    expect(Object.fromEntries(db.jobs.map(j => [j.title, j.status]))).toEqual({
      'Closed': 'expired', 'Last day': 'live', 'No date': 'live', 'Old draft': 'draft',
    });
  });
});
