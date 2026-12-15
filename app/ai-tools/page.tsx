import type { Metadata } from 'next';
import { Suspense } from 'react';
import { supabase } from '@/lib/supabase';
import AIToolsClient from './AIToolsClient';
import type { AiTool } from './AIToolsClient';

export const metadata: Metadata = {
  title: 'AI Tools Directory — Best AI Tools for Students 2026',
  description: 'Curated collection of the best AI tools for writing, coding, image generation, productivity and research. Updated for 2026.',
};

// Render the requested URL's filters and fresh vote counts on the first load.
export const dynamic = 'force-dynamic';

async function fetchTools(): Promise<AiTool[]> {
  try {
    const { data, error } = await supabase
      .from('tools')
      .select('id, name, description, category, url, logo, icon_url, is_free, votes, is_featured, created_at, updated_at')
      .order('votes', { ascending: false });

    if (error) {
      console.error('[AIToolsPage] Supabase error:', error.message);
      return [];
    }
    return (data ?? []) as AiTool[];
  } catch (err) {
    console.error('[AIToolsPage] fetch failed:', err);
    return [];
  }
}

export default function AIToolsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" style={{ background: '#080808' }} />}>
      <AIToolsContent />
    </Suspense>
  );
}

async function AIToolsContent() {
  return <AIToolsClient initialTools={await fetchTools()} />;
}
