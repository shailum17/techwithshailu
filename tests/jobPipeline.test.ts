import { describe, it, expect } from 'vitest';
import {
  companyQueriesPerDay, deadlineEndsAt, formatInr, formatInrRange, pgrstInList,
  normalizeJobType, parseFetchFilters, applyFetchFilters, jsearchDatePosted,
} from '@/lib/jobPipeline';

describe('normalizeJobType', () => {
  it.each([
    ['FULLTIME', '', 'Full-time'],
    ['full_time', '', 'Full-time'],
    ['Full-time', '', 'Full-time'],
    ['INTERN', '', 'Internship'],
    ['PARTTIME', '', 'Job'],
    ['CONTRACTOR', '', 'Job'],
    [undefined, '', 'Job'],
    ['FULLTIME', 'Software Engineering Intern', 'Internship'],
    ['', 'Backend Internship 2026', 'Internship'],
    ['', 'Internal Tools Engineer', 'Job'],
  ])('%j + title %j → %s', (raw, title, expected) => {
    expect(normalizeJobType(raw, title)).toBe(expected);
  });
});

describe('parseFetchFilters', () => {
  it('reads valid filters', () => {
    const f = parseFetchFilters(new URLSearchParams('type=Internship&source=adzuna&location=%20Pune%20&max_days=7'));
    expect(f).toEqual({ type: 'Internship', source: 'adzuna', location: 'Pune', maxDays: 7 });
  });

  it('ignores unknown or invalid values', () => {
    const f = parseFetchFilters(new URLSearchParams('type=Gig&source=linkedin&location=%20&max_days=-1'));
    expect(f).toEqual({});
  });

  it('caps max_days', () => {
    expect(parseFetchFilters(new URLSearchParams('max_days=9999')).maxDays).toBe(365);
  });
});

describe('applyFetchFilters', () => {
  const jobs = [
    { type: 'Internship', location: 'Pune, Maharashtra' },
    { type: 'Job',        location: 'Bengaluru' },
    { type: 'Internship', location: 'Remote' },
  ];

  it('filters by type and location (case-insensitive)', () => {
    expect(applyFetchFilters(jobs, { type: 'Internship', location: 'pune' })).toEqual([jobs[0]]);
  });

  it('returns everything without filters', () => {
    expect(applyFetchFilters(jobs, {})).toHaveLength(3);
  });
});

describe('jsearchDatePosted', () => {
  it.each([[undefined, 'all'], [1, 'today'], [3, '3days'], [7, 'week'], [14, 'month'], [30, 'month'], [90, 'all']])(
    '%j days → %s', (days, expected) => {
      expect(jsearchDatePosted(days as number | undefined)).toBe(expected);
    },
  );
});

describe('todayInIndia (#19)', () => {
  it('uses the India calendar date, not UTC', async () => {
    const { todayInIndia, openDeadlineFilter } = await import('@/lib/jobPipeline');
    expect(todayInIndia(new Date('2026-11-25T18:29:59.999Z'))).toBe('2026-11-25'); // last millisecond in India
    expect(todayInIndia(new Date('2026-11-25T18:30:00Z'))).toBe('2026-11-26'); // midnight IST next day
    expect(openDeadlineFilter('2026-11-26')).toBe('deadline.is.null,deadline.gte.2026-11-26');
  });
});

describe('compareByDeadline (#27)', () => {
  it('orders by date with undated jobs last', async () => {
    const { compareByDeadline } = await import('@/lib/jobPipeline');
    const jobs = [{ id: 'none' }, { id: 'dec', deadline: '2026-12-10' }, { id: 'nul', deadline: null },
                  { id: 'nov', deadline: '2026-11-30' }, { id: 'empty', deadline: '' }];
    expect([...jobs].sort(compareByDeadline).map(j => j.id).slice(0, 2)).toEqual(['nov', 'dec']);
    expect([...jobs].sort(compareByDeadline).slice(2).every(j => !j.deadline)).toBe(true);
  });
});

describe('pgrstInList (#32)', () => {
  it('quotes every value and escapes backslashes and double quotes', () => {
    expect(pgrstInList(['a', 'b,c', 'say "hi"', 'C:\\x'])).toBe('("a","b,c","say \\"hi\\"","C:\\\\x")');
  });
  it('handles an empty list', () => {
    expect(pgrstInList([])).toBe('()');
  });
});

describe('formatInr (#41)', () => {
  it('uses lakhs, thousands, or plain rupees', () => {
    expect(formatInr(600_000)).toBe('₹6L');
    expect(formatInr(450_000)).toBe('₹4.5L');
    expect(formatInr(15_000)).toBe('₹15k');
    expect(formatInr(500)).toBe('₹500');          // was "₹1k" / "₹0k"
  });
  it('formats ranges with a suffix', () => {
    expect(formatInrRange(10_000, 15_000, '/mo')).toBe('₹10k–₹15k/mo');
    expect(formatInrRange(250, 250, '/hr')).toBe('₹250/hr');
    expect(formatInrRange(600_000, null, ' PA')).toBe('₹6L PA');
  });
});

describe('companyQueriesPerDay (#44)', () => {
  it('defaults to 5 and clamps to [0, max]', () => {
    expect(companyQueriesPerDay(undefined, 28)).toBe(5);
    expect(companyQueriesPerDay('', 28)).toBe(5);
    expect(companyQueriesPerDay('0', 28)).toBe(0);
    expect(companyQueriesPerDay('2', 28)).toBe(2);
    expect(companyQueriesPerDay('99', 28)).toBe(28);
    expect(companyQueriesPerDay('-3', 28)).toBe(0);
    expect(companyQueriesPerDay('abc', 28)).toBe(5);
  });
});

describe('deadlineEndsAt (#47)', () => {
  it('a date deadline ends at the end of that day in India', () => {
    expect(deadlineEndsAt('2026-12-05').toISOString()).toBe('2026-12-05T18:29:59.999Z');
  });
  it('keeps full timestamps as given', () => {
    expect(deadlineEndsAt('2026-12-05T10:00:00Z').toISOString()).toBe('2026-12-05T10:00:00.000Z');
  });
});
