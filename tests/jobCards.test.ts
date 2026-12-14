import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import JobCard from '@/components/JobCard';

it('renders imported jobs without tags or a verified target batch on the homepage', () => {
  const html = renderToStaticMarkup(createElement(JobCard, {
    id: '33333333-3333-4333-8333-333333333333',
    company: 'Acme', title: 'Developer', type: 'Job', location: 'Remote', tags: null,
  }));
  expect(html).toContain('Developer');
  expect(html).toContain('Batch not specified');
});
