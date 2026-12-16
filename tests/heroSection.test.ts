import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sanitizeHtml from 'sanitize-html';
import { expect, it } from 'vitest';
import HeroSection from '@/components/HeroSection';

it('renders a visible static hero before the motion preference is known (FE-12)', () => {
  const stats = { students: 950, jobs: 52, tools: 41, resources: 30 };
  const html = renderToStaticMarkup(createElement(HeroSection, { stats }));
  // Preserve the heading boundary while ignoring styling and nested spans.
  const textWithHeadings = sanitizeHtml(html, { allowedTags: ['h1'], allowedAttributes: {} });
  expect(textWithHeadings).toContain('<h1>Your One-Stop Hub for Tech Jobs</h1>');
  expect(html).not.toMatch(/opacity:0[;"]/);
  for (const count of Object.values(stats)) expect(html).toContain(`>${count}+</p>`);
  expect(html).toContain('href="/jobs"');
  expect(html).toContain('href="/resources"');
});
