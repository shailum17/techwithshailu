import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AIToolsPage from '@/app/ai-tools/page';
import { fakeDb } from './helpers/fakeSupabase';

let params: URLSearchParams;
vi.mock('next/navigation', () => ({ useSearchParams: () => params }));
vi.mock('@/lib/supabase', async () => {
  const { fakeDb } = await import('./helpers/fakeSupabase');
  return { supabase: fakeDb.client };
});

describe('AI Tools directory recovery (FE-10)', () => {
  beforeEach(() => {
    params = new URLSearchParams();
    fakeDb.reset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('offers a fresh request with the same search and filters, then renders the matching tools', async () => {
    params = new URLSearchParams({ q: 'C++ & AI', category: 'Coding', pricing: 'free', sort: 'newest' });
    const tool = {
      id: 'one', name: 'C++ & AI', description: 'Assistant', category: 'Coding', is_free: true,
      created_at: '2026-12-01', updated_at: '2026-12-01', votes: 3, url: 'https://example.org',
    };
    fakeDb.queue(
      { data: null, error: { message: 'internal database details' } },
      { data: [tool, { ...tool, id: 'two', name: 'C++ & AI Pro', is_free: false }] },
    );
    const html = renderToStaticMarkup(await AIToolsPage());
    expect(html).toContain('role="alert"');
    expect(html).toContain('Retry</a>');
    expect(html).not.toContain('internal database details');
    expect(html).not.toContain('No tools found');
    expect(html).not.toContain('tools found');
    expect(fakeDb.of('abortSignal')[0].args[0]).toBeInstanceOf(AbortSignal);
    expect(fakeDb.of('retry')[0].args).toEqual([false]);

    const href = html.match(/href="([^"]+)"/)?.[1].replaceAll('&amp;', '&');
    expect(href).toBe(`/ai-tools?${params}`);
    params = new URL(href!, 'https://example.org').searchParams;
    const recovered = renderToStaticMarkup(await AIToolsPage());
    expect(fakeDb.of('from')).toHaveLength(2);
    expect(recovered).toContain('aria-label="Upvote C++ &amp; AI, 3 votes"');
    expect(recovered).not.toContain('AI Pro');
    expect(recovered).toContain('value="newest" selected=""');
    expect(recovered).not.toContain('role="alert"');
  });

  it('keeps retry available for a thrown request and an invalid response without filters', async () => {
    vi.spyOn(fakeDb.client, 'from').mockImplementationOnce(() => { throw new Error('timeout'); });
    fakeDb.queue({ data: null, error: null });
    for (let attempt = 0; attempt < 2; attempt++) {
      const html = renderToStaticMarkup(await AIToolsPage());
      expect(html).toContain('href="/ai-tools"');
      expect(html).toContain('role="alert"');
      expect(html).not.toContain('No tools found');
    }
  });

  it('preserves the empty state for a successful request with no rows', async () => {
    fakeDb.queue({ data: [], error: null });
    const html = renderToStaticMarkup(await AIToolsPage());
    expect(html).toContain('No tools found');
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('Retry');
  });
});
