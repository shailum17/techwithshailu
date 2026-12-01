import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {}, supabaseAdmin: {} }));

describe('page caching', () => {
  it('/blog revalidates so new posts appear without a redeploy', async () => {
    const page = await import('@/app/blog/(list)/page');
    expect(page.revalidate).toBe(60);
  });
});
