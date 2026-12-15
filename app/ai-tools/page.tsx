import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import AIToolsClient from './AIToolsClient';
import type { AiTool } from './AIToolsClient';

export const metadata: Metadata = {
  title: 'AI Tools Directory — Best AI Tools for Students 2026',
  description: 'Curated collection of the best AI tools for writing, coding, image generation, productivity and research. Updated for 2026.',
};

// Render the requested URL's filters and fresh vote counts on the first load.
export const dynamic = 'force-dynamic';

async function fetchTools(): Promise<AiTool[] | null> {
  try {
    const { data, error } = await supabase
      .from('tools')
      .select('id, name, description, category, url, logo, icon_url, is_free, votes, is_featured, created_at, updated_at')
      .order('votes', { ascending: false })
      .abortSignal(AbortSignal.timeout(8_000))
      .retry(false);

    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Invalid tools response');
    return data as AiTool[];
  } catch (err) {
    console.error('[AIToolsPage] fetch failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

export default async function AIToolsPage() {
  return <AIToolsClient initialTools={await fetchTools()} />;
}
