import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import JobsClient, { type Job } from '@/app/jobs/(list)/JobsClient';
import styles from '@/app/jobs/(list)/JobGrid.module.css';
import { JOBS_PER_PAGE, parseJobFilters } from '@/lib/jobFilters';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

it.each([3, JOBS_PER_PAGE])('staggers only the first six of %i jobs, up to 200 ms', count => {
  const jobs = Array.from({ length: count }, (_, index): Job => ({
    id: String(index), title: `Developer ${index}`, company: 'Acme', location: 'Remote', type: 'Job',
  }));
  const html = renderToStaticMarkup(createElement(JobsClient, {
    jobs, total: count, filters: parseJobFilters({}),
  }));

  const delays = [0, 40, 80, 120, 160, 200].slice(0, count);
  expect(html.match(/animation-delay:\d+ms/g)).toEqual(delays.map(ms => `animation-delay:${ms}ms`));
  expect(html.split(`class="${styles.enter}"`).length - 1).toBe(delays.length);
  for (const job of jobs) expect(html).toContain(`href="/jobs/${job.id}"`);
});
