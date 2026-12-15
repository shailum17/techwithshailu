import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import AIToolsClient, { type AiTool } from '@/app/ai-tools/AIToolsClient';
import styles from '@/app/ai-tools/ToolGrid.module.css';
import { readToolFilters, toolFiltersUrl } from '@/app/ai-tools/filters';

let params = new URLSearchParams();
vi.mock('next/navigation', () => ({ useSearchParams: () => params }));

function renderGrid(count: number, query = '') {
  params = new URLSearchParams(query);
  const initialTools = Array.from({ length: count }, (_, index): AiTool => ({
    id: String(index), name: `Tool ${index}`, category: 'Coding', description: 'Code assistant',
    url: `https://example.org/tools/${index}`, is_free: true, votes: count - index,
    created_at: '2026-12-01', updated_at: '2026-12-01',
  }));
  return renderToStaticMarkup(createElement(AIToolsClient, { initialTools }));
}

it.each([3, 500])('limits entrance delays to the first six of %i tools (FE-05)', count => {
  const html = renderGrid(count);
  const delays = [0, 40, 80, 120, 160, 200].slice(0, count);
  expect(html.match(/animation-delay:\d+ms/g)).toEqual(delays.map(ms => `animation-delay:${ms}ms`));
  expect(html.split(`class="${styles.enter}"`).length - 1).toBe(delays.length);
  expect(html.match(/aria-label="Upvote /g)).toHaveLength(count);
  expect(html).toContain(`href="https://example.org/tools/${count - 1}"`);
});

it('shows search matches immediately without staggering the result grid', () => {
  const html = renderGrid(20, 'q=Tool+19');
  expect(html).toContain('aria-label="Upvote Tool 19,');
  expect(html).not.toContain('animation-delay:');
  expect(html).not.toContain(`class="${styles.enter}"`);
});

it('restores category, pricing, search and sort together from a copied link', () => {
  const query = 'category=Coding&pricing=free&q=Tool+1&sort=az';
  const html = renderGrid(20, query);
  expect(html).toContain('value="Tool 1"');
  expect(html).toContain('value="az" selected=""');
  expect(html.match(/aria-label="Upvote /g)).toHaveLength(11);
  expect(html).toContain('aria-label="Upvote Tool 19,');
  expect(renderGrid(20, query.replace('free', 'paid'))).toContain('No tools found');
  expect(renderGrid(20, query.replace('Coding', 'Writing'))).toContain('No tools found');
});

it('round-trips special characters and removes default filters without losing unrelated parameters', () => {
  const start = 'https://example.org/ai-tools?ref=home#tools';
  const filters = { category: 'Career & Resume', pricing: 'Free', sort: 'newest', q: 'C++ & AI' } as const;
  const link = toolFiltersUrl(start, filters);
  expect(readToolFilters(new URL(link).searchParams)).toEqual(filters);
  expect(toolFiltersUrl(link, { category: 'All', pricing: 'All', sort: 'popular', q: '' })).toBe(start);
});

it('falls back to known defaults for unsupported filter values and reads repeated keys safely', () => {
  const query = new URLSearchParams('category=unknown&pricing=other&sort=bad&q=test&q=ignored');
  expect(readToolFilters(query)).toEqual({ category: 'All', pricing: 'All', sort: 'popular', q: 'test' });
});
