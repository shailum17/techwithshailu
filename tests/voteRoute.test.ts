import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

const votes: Record<string, number> = {};
const ledger = new Set<string>();   // models the tool_votes table
const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
  if (fn === 'rate_limit_hit') return { data: null, error: { message: 'no db' } };   // → in-memory limiter
  const id = args.p_id as string;
  if (!(id in votes)) return { data: null, error: { code: 'P0002', message: 'tool not found' } };
  const key = `${id}|${args.p_voter as string}`;
  if (args.p_delta === 1 && !ledger.has(key)) { ledger.add(key); votes[id] += 1; }
  if (args.p_delta === -1 && ledger.has(key)) { ledger.delete(key); votes[id] = Math.max(0, votes[id] - 1); }
  return { data: votes[id], error: null };
});
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: { rpc: (f: string, a: Record<string, unknown>) => rpc(f, a) }, supabase: {} }));

import { POST } from '@/app/api/tools/[id]/vote/route';

const TOOL = '11111111-1111-4111-8111-111111111111';
const browserId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
let ipN = 0;
const vote = (id: string, body: unknown, ip = `100.70.0.${++ipN}`) =>
  POST(new NextRequest(`http://localhost/api/tools/${id}/vote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: typeof body === 'string' ? body : JSON.stringify({ browserId, ...(body as object) }),
  }), { params: Promise.resolve({ id }) });

beforeEach(() => { votes[TOOL] = 10; ledger.clear(); });

describe('POST /api/tools/:id/vote (#51)', () => {
  it('saves an upvote and an undo', async () => {
    const ip = '100.70.9.1';
    const up = await vote(TOOL, { delta: 1 }, ip);
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ votes: 11 });
    expect(await (await vote(TOOL, { delta: -1 }, ip)).json()).toEqual({ votes: 10 });
  });

  it('counts one upvote per visitor: a repeated +1 is a no-op (#62)', async () => {
    const ip = '100.70.9.2';
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await vote(TOOL, { delta: 1 }, ip)).status);
    expect(statuses).toEqual([200, 200, 429]);   // the per-tool daily limit still applies
    expect(votes[TOOL]).toBe(11);
  });

  it("a -1 without the visitor's own vote doesn't lower the count (#62)", async () => {
    const ip = '100.70.9.3';
    expect(await (await vote(TOOL, { delta: -1 }, ip)).json()).toEqual({ votes: 10 });
    expect(await (await vote(TOOL, { delta: -1 }, ip)).json()).toEqual({ votes: 10 });
  });

  it('separates browsers sharing one IP and preserves votes when moving networks', async () => {
    const ip = '100.70.9.5';
    const second = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
    await vote(TOOL, { delta: 1 }, ip);
    await vote(TOOL, { delta: 1, browserId: second }, ip);
    expect(votes[TOOL]).toBe(12);
    await vote(TOOL, { delta: 1 });
    expect(votes[TOOL]).toBe(12);
    await vote(TOOL, { delta: -1 }, ip);
    await vote(TOOL, { delta: -1 }, ip);
    expect(votes[TOOL]).toBe(11);
  });

  it('allows retries of both directions on one IP without changing the legacy total', async () => {
    for (const delta of [1, 1, -1, -1]) {
      const res = await vote(TOOL, { delta }, '100.70.9.6');
      expect(await res.json()).toEqual({ votes: delta === 1 ? 11 : 10 });
    }
  });

  it('sends a hashed voter id, never the raw IP', async () => {
    await vote(TOOL, { delta: 1 }, '100.70.9.4');
    const args = rpc.mock.calls.filter(c => c[0] === 'vote_tool').at(-1)![1];
    expect(args.p_voter).toMatch(/^browser:/);
    expect(args.p_voter).not.toContain(browserId);
    expect(String(args.p_voter)).not.toContain('100.70.9.4');
  });

  it('rejects oversized vote bodies even without a content length', async () => {
    expect((await vote(TOOL, { delta: 1, extra: 'a'.repeat(1024) })).status).toBe(413);
    expect(votes[TOOL]).toBe(10);
  });

  it('validates the id and delta', async () => {
    expect((await vote('not-a-uuid', { delta: 1 })).status).toBe(404);
    expect((await vote(TOOL, { delta: 1, browserId: 'bad' })).status).toBe(400);
    expect((await vote(TOOL, { delta: 5 })).status).toBe(400);
    expect((await vote(TOOL, '{bad')).status).toBe(400);
    expect((await vote('22222222-2222-4222-8222-222222222222', { delta: 1 })).status).toBe(404);
  });
});
