import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/roadmaps', () => ({
  getRoadmapCategory: async (slug: string) => (slug === 'backend' ? { id: 'backend' } : null),
}));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));

import Page from '@/app/resources/[slug]/page';
const visit = (slug: string) => Page({ params: Promise.resolve({ slug }) });

describe('/resources/[slug] legacy redirect (#53)', () => {
  it('redirects real roadmap slugs', async () => {
    await expect(visit('backend')).rejects.toThrow('REDIRECT /resources/roadmaps/backend');
  });
  it('404s for anything else instead of a permanent redirect', async () => {
    await expect(visit('typo-page')).rejects.toThrow('NOT_FOUND');
  });
});
