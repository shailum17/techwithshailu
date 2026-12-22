/** POST /api/tools/:id/vote — set or withdraw this browser's vote.
 * The ledger stores a digest of a random browser ID. IPs only limit requests.
 */
import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { sharedRateLimit } from '@/lib/sharedRateLimit';
import { BodyTooLarge, readSmallJson } from '@/lib/boundedBody';
import { isUuid } from '@/lib/validate';
import { VOTE_LIMIT_PER_HOUR, VOTE_LIMIT_PER_TOOL_PER_DAY } from '@/lib/limits';

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const hourly = await sharedRateLimit(req, { limit: VOTE_LIMIT_PER_HOUR, windowMs: 60 * 60_000, prefix: 'vote' });
  if (hourly) return hourly;
  let delta: unknown;
  let browserId: unknown;
  try {
    ({ delta, browserId } = await readSmallJson(req, 1024));
  } catch (err) {
    if (err instanceof BodyTooLarge) return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (delta !== 1 && delta !== -1) {
    return NextResponse.json({ error: '`delta` must be 1 or -1' }, { status: 400 });
  }

  if (!isUuid(browserId)) {
    return NextResponse.json({ error: 'A browser identifier is required' }, { status: 400 });
  }
  const voter = 'browser:' + createHash('sha256').update(browserId.toLowerCase()).digest('base64url');
  const limited = await sharedRateLimit(req, {
    limit: VOTE_LIMIT_PER_TOOL_PER_DAY, windowMs: 24 * 60 * 60_000, prefix: `vote:${id.toLowerCase()}:${delta}`,
  });
  if (limited) return limited;

  try {
    const { data, error } = await supabaseAdmin.rpc('vote_tool', {
      p_id: id, p_delta: delta, p_voter: voter,
    });
    if (error?.code === 'P0002') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (error || !Number.isSafeInteger(data) || data < 0) throw new Error('Vote not confirmed');
    return NextResponse.json({ votes: data });
  } catch {
    console.error('tool_vote_unconfirmed');
    return NextResponse.json({ error: 'Voting is unavailable right now' }, { status: 503 });
  }
}
