import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

const votes: Record<string, number> = {};
const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
  if (fn === 'rate_limit_hit') return { data: null, error: { message: 'no db' } };   // → in-memory limiter
  const id = args.p_id as string;
  if (!(id in votes)) return { data: null, error: { code: 'P0002', message: 'tool not found' } };
  votes[id] = Math.max(0, votes[id] + (args.p_delta as number));
  return { data: votes[id], error: null };
});
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: { rpc: (f: string, a: Record<string, unknown>) => rpc(f, a) }, supabase: {} }));

import { POST } from '@/app/api/tools/[id]/vote/route';

const TOOL = '11111111-1111-4111-8111-111111111111';
let ipN = 0;
const vote = (id: string, body: unknown, ip = `100.70.0.${++ipN}`) =>
  POST(new NextRequest(`http://localhost/api/tools/${id}/vote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }), { params: Promise.resolve({ id }) });

beforeEach(() => { votes[TOOL] = 10; });

describe('POST /api/tools/:id/vote (#51)', () => {
  it('saves an upvote and an undo', async () => {
    const ip = '100.70.9.1';
    const up = await vote(TOOL, { delta: 1 }, ip);
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ votes: 11 });
    expect(await (await vote(TOOL, { delta: -1 }, ip)).json()).toEqual({ votes: 10 });
  });

  it('limits one IP to a vote and an undo per tool per day', async () => {
    const ip = '100.70.9.2';
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await vote(TOOL, { delta: 1 }, ip)).status);
    expect(statuses).toEqual([200, 200, 429]);
    expect(votes[TOOL]).toBe(12);
  });

  it('validates the id and delta', async () => {
    expect((await vote('not-a-uuid', { delta: 1 })).status).toBe(404);
    expect((await vote(TOOL, { delta: 5 })).status).toBe(400);
    expect((await vote(TOOL, '{bad')).status).toBe(400);
    expect((await vote('22222222-2222-4222-8222-222222222222', { delta: 1 })).status).toBe(404);
  });
});
