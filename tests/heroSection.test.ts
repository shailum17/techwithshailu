import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import HeroSection from '@/components/HeroSection';

it('renders a visible static hero before the motion preference is known (FE-12)', () => {
  const stats = { students: 950, jobs: 52, tools: 41, resources: 30 };
  const html = renderToStaticMarkup(createElement(HeroSection, { stats }));
  const headline = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1];
  expect(headline?.replace(/<[^>]+>/g, '')).toBe('Your One-Stop Hub for Tech Jobs');
  expect(html).not.toMatch(/opacity:0[;"]/);
  for (const count of Object.values(stats)) expect(html).toContain(`>${count}+</p>`);
  expect(html).toContain('href="/jobs"');
  expect(html).toContain('href="/resources"');
});
