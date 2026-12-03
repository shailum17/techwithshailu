/**
 * POST /api/tools/:id/vote   Body: { delta: 1 | -1 }
 *
 * Public upvote / undo for an AI tool. Returns { votes } (the new count).
 *
 * vote_tool() records one vote per visitor (an HMAC of the IP) per tool, so
 * +1 counts once and -1 only removes the caller's own vote; repeats are
 * no-ops (#62). The per-IP rate limits (VOTE_LIMIT_PER_HOUR in total,
 * VOTE_LIMIT_PER_TOOL_PER_DAY per tool) still bound how often one visitor
 * can toggle. Needs supabase/migrations/20261203000000_tool_vote_ledger.sql.
 */

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { hashedClient, sharedRateLimit } from '@/lib/sharedRateLimit';
import { isUuid } from '@/lib/validate';
import { VOTE_LIMIT_PER_HOUR, VOTE_LIMIT_PER_TOOL_PER_DAY } from '@/lib/limits';

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  let delta: unknown;
  try {
    ({ delta } = await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (delta !== 1 && delta !== -1) {
    return NextResponse.json({ error: '`delta` must be 1 or -1' }, { status: 400 });
  }

  const limited =
    (await sharedRateLimit(req, { limit: VOTE_LIMIT_PER_HOUR, windowMs: 60 * 60_000, prefix: 'vote' })) ??
    (await sharedRateLimit(req, { limit: VOTE_LIMIT_PER_TOOL_PER_DAY, windowMs: 24 * 60 * 60_000, prefix: `vote:${id}` }));
  if (limited) return limited;

  const { data, error } = await supabaseAdmin.rpc('vote_tool', {
    p_id:    id,
    p_delta: delta,
    p_voter: hashedClient(req, 'voter'),
  });
  if (error) {
    if (error.code === 'P0002') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    console.error('[POST /api/tools/:id/vote]', error.code, error.message);
    return NextResponse.json({ error: 'Voting is unavailable right now' }, { status: 503 });
  }
  return NextResponse.json({ votes: Number(data) });
}
