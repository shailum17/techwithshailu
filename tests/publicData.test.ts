import { describe, it, expect, beforeEach, vi } from 'vitest';

type Call = [string, ...unknown[]];
let calls: Call[] = [];
let result: { data: unknown; error: unknown } = { data: [], error: null };

function builder() {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'or', 'abortSignal', 'retry', 'ilike', 'textSearch', 'order', 'limit', 'range']) {
    b[m] = (...args: unknown[]) => { calls.push([m, ...args]); return b; };
  }
  b.maybeSingle = () => { calls.push(['maybeSingle']); return Promise.resolve(result); };
  b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
  return b;
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => { calls.push(['rpc', ...args]); return builder(); },
    from: (t: string) => { calls.push(['from', t]); return builder(); } },
}));

import JobsPage from '@/app/jobs/(list)/page';
import { listLiveJobs, queryLiveJobs, JOB_LIST_COLUMNS, getLiveJob, listTools, featuredOrLatest } from '@/lib/data/public';

beforeEach(() => { calls = []; result = { data: [], error: null }; });

describe('listLiveJobs', () => {
  it('always restricts to live jobs and applies filters', async () => {
    await listLiveJobs({ jobType: 'Internship', locations: ['Pune'], batchYears: ['2026'], featured: true, q: 'react', sort: 'deadline', limit: 6 });
    expect(calls[0]).toEqual(['rpc', 'filter_jobs', {
      p_query: 'react', p_locations: ['Pune'], p_years: [2026], p_from_year: null,
    }, { count: undefined }]);
    expect(calls).toContainEqual(['eq', 'status', 'live']);
    expect(calls).toContainEqual(['abortSignal', expect.any(AbortSignal)]);
    expect(calls).toContainEqual(['retry', false]);
    expect(calls).toContainEqual(['eq', 'type', 'Internship']);
    expect(calls).toContainEqual(['eq', 'is_featured', true]);
    expect(calls).toContainEqual(['order', 'deadline', { ascending: true, nullsFirst: false }]);
    expect(calls.slice(-2)).toEqual([['order', 'id', { ascending: true }], ['range', 0, 5]]);
  });

  it('pages with offset', async () => {
    await listLiveJobs({ limit: 50, offset: 100 });
    expect(calls).toContainEqual(['range', 100, 149]);
  });

  it('hides jobs whose deadline has passed (India date), keeps undated ones (#19)', async () => {
    await listLiveJobs();
    const or = calls.find(c => c[0] === 'or');
    expect(or?.[1]).toMatch(/^deadline\.is\.null,deadline\.gte\.\d{4}-\d{2}-\d{2}$/);
  });

  it('requests only card fields and stable pages with an exact total', async () => {
    await queryLiveJobs({ columns: JOB_LIST_COLUMNS, limit: 24, offset: 24 }, true);
    expect(calls[1]).toEqual(['select', JOB_LIST_COLUMNS, { count: 'exact' }]);
    expect(JOB_LIST_COLUMNS).not.toContain('description');
    expect(calls.slice(-3)).toEqual([
      ['order', 'created_at', { ascending: false }], ['order', 'id', { ascending: true }], ['range', 24, 47],
    ]);
  });

  it('throws on database errors', async () => {
    result = { data: null, error: new Error('db down') };
    await expect(listLiveJobs()).rejects.toThrow('db down');
  });
});

describe('jobs page', () => {
  const searchParams = Promise.resolve({ q: 'tag', batch_year: '2029+', page: '2' });

  it('sends the same filters to the server before requesting only the visible page', async () => {
    const page = await JobsPage({ searchParams });
    expect(page.props.total).toBe(0);
    expect(calls[0]).toEqual(['rpc', 'filter_jobs', {
      p_query: 'tag', p_locations: [], p_years: [], p_from_year: 2029,
    }, { count: 'exact' }]);
    expect(calls.at(-1)).toEqual(['range', 24, 47]);
  });

  it('keeps filters for retry and distinguishes an outage from zero matches', async () => {
    result = { data: null, error: new Error('timeout') };
    const page = await JobsPage({ searchParams });
    expect(page.props.total).toBeNull();
    expect(page.props.filters).toMatchObject({ q: 'tag', batchYears: ['2029+'], page: 2 });
  });
});

describe('getLiveJob', () => {
  const id = '33333333-3333-4333-8333-333333333333';
  it('returns the row, scoped to live', async () => {
    result = { data: { id: 'j1', title: 'T', company: 'C' }, error: null };
    expect(await getLiveJob(id)).toMatchObject({ id: 'j1' });
    expect(calls).toContainEqual(['abortSignal', expect.any(AbortSignal)]);
    expect(calls).toContainEqual(['retry', false]);
    expect(calls).toContainEqual(['eq', 'status', 'live']);
    expect(calls.some(c => c[0] === 'or' && String(c[1]).startsWith('deadline.is.null'))).toBe(true);
  });

  it('distinguishes absent jobs, malformed IDs and database outages', async () => {
    expect(await getLiveJob('not-a-uuid')).toBeNull();
    expect(calls).toHaveLength(0);
    result = { data: null, error: null };
    expect(await getLiveJob(id)).toBeNull();
    result = { data: null, error: new Error('timeout') };
    await expect(getLiveJob(id)).rejects.toThrow('timeout');
  });
});

describe('featuredOrLatest', () => {
  it('uses featured items when there are any', async () => {
    const fetcher = vi.fn(async (featured: boolean) => (featured ? ['f'] : ['l']));
    expect(await featuredOrLatest(fetcher)).toEqual(['f']);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('falls back to latest, and to [] on errors', async () => {
    expect(await featuredOrLatest(async f => (f ? [] : ['l']))).toEqual(['l']);
    expect(await featuredOrLatest(async () => { throw new Error('x'); })).toEqual([]);
  });

  it('works with listTools', async () => {
    result = { data: [{ id: 't', name: 'Tool' }], error: null };
    expect(await featuredOrLatest(featured => listTools({ featured, limit: 4 }))).toHaveLength(1);
  });
});
