import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AIToolsClient from '@/app/ai-tools/AIToolsClient';
import ToolCard from '@/components/ToolCard';

const tool = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Sample', category: 'Coding', description: 'Test tool',
  url: 'https://example.com', is_free: true,
  created_at: '2026-12-14T08:00:00Z', updated_at: '2026-12-14T08:00:00Z',
};

describe('vote counts on the homepage and AI Tools directory (FE-03)', () => {
  it.each([
    [0, '0'], [1, '1'], [10, '10'], [100, '100'], [500, '500'], [999, '999'],
    [1_000, '1.0K'], [1_234, '1.2K'], [12_345, '12.3K'], [1_000_000, '1.0M'],
  ] as const)('displays %i votes as %s and keeps the exact accessible total', (votes, display) => {
    const row = { ...tool, votes };
    const homepage = renderToStaticMarkup(createElement(ToolCard, row));
    const directory = renderToStaticMarkup(createElement(AIToolsClient, { initialTools: [row] }));

    for (const html of [homepage, directory]) {
      const exactTotal = `${votes} ${votes === 1 ? 'vote' : 'votes'}`;
      expect(html).toContain(`aria-label="Upvote Sample, ${exactTotal}"`);
      expect(html).toContain(`title="${exactTotal}"`);
      expect(html).toContain(`>${display}</button>`);
    }
  });
});
