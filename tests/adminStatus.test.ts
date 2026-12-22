import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ReportsView, SecurityView } from '@/app/admin/_components/MiscViews';

it('distinguishes unverified deployment state from configured controls', () => {
  const html = renderToStaticMarkup(createElement(SecurityView));
  expect(html).toContain('Unverified');
  expect(html).toContain('Missing');
  expect(html).not.toContain('All security measures active');
});

it('shows an unavailable state without sample incidents', () => {
  const html = renderToStaticMarkup(createElement(ReportsView));
  expect(html).toContain('Report counts are unavailable');
  expect(html).not.toContain('Suspicious job listing');
});
