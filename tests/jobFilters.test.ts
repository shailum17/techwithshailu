import { describe, it, expect } from 'vitest';
import { batchYearOptions, filterJobs, matchesBatch, matchesQuery } from '@/lib/jobFilters';

const jobs = [
  { title: 'React Developer Intern', company: 'Acme',   location: 'Bengaluru', type: 'Internship', batch_year: 2026, tags: ['react'] },
  { title: 'Backend Engineer',       company: 'Globex', location: 'Remote',    type: 'Full-time',  batch_year: 2029, tags: ['node'] },
  { title: 'Data Analyst',           company: 'Initech', location: 'pune',     type: 'Job',        batch_year: null, tags: [] },
];
const none = { q: '', locations: [], batchYears: [], jobType: '' };

describe('job filters (#35)', () => {
  it('returns everything with no filters', () => {
    expect(filterJobs(jobs, none)).toHaveLength(3);
  });

  it('search matches title, company, location and tags', () => {
    expect(filterJobs(jobs, { ...none, q: 'globex' }).map(j => j.company)).toEqual(['Globex']);
    expect(filterJobs(jobs, { ...none, q: 'node' }).map(j => j.company)).toEqual(['Globex']);
    expect(filterJobs(jobs, { ...none, q: 'PUNE' }).map(j => j.company)).toEqual(['Initech']);
    expect(matchesQuery(jobs[0], '  ')).toBe(true);
  });

  it('location matching is case-insensitive', () => {
    expect(filterJobs(jobs, { ...none, locations: ['Pune'] })).toHaveLength(1);
  });

  it('"N+" batch option matches N and later (it never matched anything before)', () => {
    expect(matchesBatch(2029, '2028+')).toBe(true);
    expect(matchesBatch(2028, '2028+')).toBe(true);
    expect(matchesBatch(2027, '2028+')).toBe(false);
    expect(matchesBatch(2026, '2026')).toBe(true);
    expect(matchesBatch(null, '2026')).toBe(false);
  });

  it('batch options follow the current year', () => {
    expect(batchYearOptions(new Date('2026-12-01'))).toEqual(['2026', '2027', '2028', '2029+']);
  });

  it('combines filters', () => {
    expect(filterJobs(jobs, { ...none, jobType: 'Internship', batchYears: ['2026'] })).toHaveLength(1);
    expect(filterJobs(jobs, { ...none, jobType: 'Job', batchYears: ['2026'] })).toHaveLength(0);
  });
});
