/**
 * app/api/admin/jobs/pending/route.ts
 *
 * GET /api/admin/jobs/pending
 * Returns all pending jobs ordered by fetched_at desc.
 * Admin-only.
 */

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkAdminAuth } from '@/lib/adminAuth';
import { jobDescriptionPreview } from '@/lib/formatJobDescription';

export async function GET(req: NextRequest) {
  const authError = await checkAdminAuth(req);
  if (authError) return authError;

  try {
    const { data, error } = await supabaseAdmin
      .from('pending_jobs')
      .select('*')
      .eq('status', 'pending')   // approved / rejected rows are kept for de-duplication
      .order('fetched_at', { ascending: false });

    if (error) throw error;
    return NextResponse.json((data ?? []).map(job => ({
      ...job,
      description_preview: jobDescriptionPreview(job.description),
    })));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/admin/jobs/pending]', msg);
    return NextResponse.json({ error: 'Failed to load pending jobs' }, { status: 500 });
  }
}
