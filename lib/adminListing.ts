import { NextRequest, NextResponse } from 'next/server';
import { checkAdminAuth } from '@/lib/adminAuth';
import { supabaseAdmin } from '@/lib/supabase';
import { jobDescriptionPreview } from '@/lib/formatJobDescription';
import { clampOffset, isUuid } from '@/lib/validate';

// Fixed server-side projections. Never accept table or column names from a request.
const summaries = {
  jobs: 'id,title,company,location,is_featured,status,logo_url',
  tools: 'id,name,category,is_free,is_featured,icon_url',
  blogs: 'id,title,slug,category,read_time,published,published_at',
  pending_jobs: 'id,title,company,location,type,salary,source,fetched_at,deadline,apply_link,description',
};
const pageSize = 24;
const privateHeaders = { 'Cache-Control': 'private, no-store' };

export async function adminListing(req: NextRequest, table: keyof typeof summaries) {
  const denied = await checkAdminAuth(req);
  if (denied) return denied;

  const params = req.nextUrl.searchParams;
  const pending = table === 'pending_jobs';
  const id = params.get('id');
  const offset = clampOffset(params.get('offset'), 2_000_000_000);
  const countOnly = params.get('count') === '1';
  try {
    if (id !== null) {
      if (!isUuid(id) || !(pending || table === 'blogs')) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
      }
      const fields = pending ? summaries.pending_jobs : summaries.blogs + ',content,excerpt,cover_url,tags';
      let detail = supabaseAdmin.from(table).select(fields).eq('id', id);
      if (pending) detail = detail.eq('status', 'pending');
      const { data, error } = await detail.maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      return NextResponse.json(data, { headers: privateHeaders });
    }

    let query = supabaseAdmin.from(table).select(countOnly ? 'id' : summaries[table], {
      count: 'exact', head: countOnly,
    });
    if (pending) query = query.eq('status', 'pending');
    if (!countOnly) {
      query = query.order(pending ? 'fetched_at' : 'created_at', { ascending: false })
        .order('id', { ascending: true }).range(offset, offset + pageSize - 1);
    }
    const { data, count, error } = await query;
    if (error?.code === 'PGRST103' && offset > 0) {
      return NextResponse.json({ rows: [], total: 0 }, { headers: privateHeaders });
    }
    if (error || count == null) throw error ?? new Error('Missing total');
    if (countOnly) return NextResponse.json({ total: count }, { headers: privateHeaders });
    if (!Array.isArray(data)) throw new Error('Invalid listing');

    let published: number | undefined;
    if (table === 'blogs') {
      const result = await supabaseAdmin.from('blogs').select('id', { count: 'exact', head: true })
        .eq('published', true);
      if (result.error || result.count == null) throw result.error ?? new Error('Missing published count');
      published = result.count;
    }
    const rows = pending ? data.map(row => {
      const { description, ...summary } = row as unknown as { description: string | null; id: string };
      return { ...summary, description_preview: jobDescriptionPreview(description) };
    }) : data;
    return NextResponse.json({ rows, total: count, published }, { headers: privateHeaders });
  } catch {
    console.error('admin_listing_failed', { table });
    return NextResponse.json({ error: 'Unable to load records' }, { status: 503 });
  }
}
