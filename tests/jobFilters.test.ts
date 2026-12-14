import { describe, it, expect } from 'vitest';
import { batchYearOptions, jobSearchArgs, jobsHref, parseJobFilters } from '@/lib/jobFilters';

describe('shared job filters', () => {
  it('uses the same URL for server rendering and the API, including literal + and repeated values', () => {
    const filters = parseJobFilters({
      q: ' C++ ', location: ['Pune', 'Remote'], batch_year: ['2026', '2029+'],
      sort: 'deadline', type: 'Internship', page: '4', featured: 'true',
    });
    const url = new URL(jobsHref(filters, 4), 'https://example.org');
    expect(parseJobFilters(url.searchParams)).toEqual(filters);
    expect(jobsHref(filters)).not.toContain('page=');
    expect(jobSearchArgs(filters)).toEqual({
      p_query: 'C++', p_locations: ['Pune', 'Remote'], p_years: [2026], p_from_year: 2029,
    });
  });

  it('normalizes malformed and duplicated filters without sending NaN to the database', () => {
    const filters = parseJobFilters({
      batch_year: ['invalid', '2026+', '2027+', '2026+', '2025.5'], page: 'Infinity',
      location: ['Pune', 'Pune', ' '], q: '  ',
    });
    expect(filters.page).toBe(1);
    expect(jobSearchArgs(filters)).toEqual({ p_query: '', p_locations: ['Pune'], p_years: [], p_from_year: 2026 });
    expect(jobsHref(parseJobFilters({}))).toBe('/jobs');
  });

  it('switches batch options at Indian midnight', () => {
    expect(batchYearOptions(new Date('2026-12-31T18:29:59Z'))).toEqual(['2026', '2027', '2028', '2029+']);
    expect(batchYearOptions(new Date('2026-12-31T18:30:00Z'))).toEqual(['2027', '2028', '2029', '2030+']);
  });
});
