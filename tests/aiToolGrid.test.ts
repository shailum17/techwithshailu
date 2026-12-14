import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import AIToolsClient, { type AiTool } from '@/app/ai-tools/AIToolsClient';
import styles from '@/app/ai-tools/ToolGrid.module.css';

function renderGrid(count: number, initialQ?: string) {
  const initialTools = Array.from({ length: count }, (_, index): AiTool => ({
    id: String(index), name: `Tool ${index}`, category: 'Coding', description: 'Code assistant',
    url: `https://example.org/tools/${index}`, is_free: true, votes: count - index,
    created_at: '2026-12-01', updated_at: '2026-12-01',
  }));
  return renderToStaticMarkup(createElement(AIToolsClient, { initialTools, initialQ }));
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
  const html = renderGrid(20, 'Tool 19');
  expect(html).toContain('aria-label="Upvote Tool 19,');
  expect(html).not.toContain('animation-delay:');
  expect(html).not.toContain(`class="${styles.enter}"`);
});
