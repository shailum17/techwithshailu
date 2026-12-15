import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { restoreVote, saveVote } from '@/lib/browserVote';
import { readIdSet, setIdInSet, TOOL_VOTES_KEY } from '@/lib/localIdSet';

describe('localIdSet (#51)', () => {
  const updatedAt = '2026-12-14T08:00:00Z';
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('window', { crypto: globalThis.crypto, localStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
    } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('remembers ids across reads', () => {
    setIdInSet('k', 'job-1', true);
    setIdInSet('k', 'job-2', true);
    setIdInSet('k', 'job-1', false);
    expect(Array.from(readIdSet('k'))).toEqual(['job-2']);
  });

  it('keeps one browser identity and changes its vote flag only after confirmation', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ votes: 7 }))
      .mockResolvedValueOnce(Response.json({ votes: null }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    await expect(saveVote('t', true, updatedAt)).rejects.toThrow();
    expect(readIdSet(TOOL_VOTES_KEY).has('t')).toBe(false);
    expect(await saveVote('t', true, updatedAt)).toEqual({ pressed: true, count: 7 });
    await expect(saveVote('t', false, updatedAt)).rejects.toThrow();
    await expect(saveVote('t', false, updatedAt)).rejects.toThrow();
    expect(restoreVote('t', 6, updatedAt)).toEqual({ pressed: true, count: 7 });
    expect(readIdSet(TOOL_VOTES_KEY).has('t')).toBe(true);
    const ids = fetch.mock.calls.map(([, options]) => JSON.parse(options.body).browserId);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids).size).toBe(1);
  });

  it('restores confirmed votes and withdrawals across cached pages without overriding fresh counts (FE-02)', async () => {
    const fresh = '2026-12-14T08:00:30Z';
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ votes: 11 }))
      .mockResolvedValueOnce(Response.json({ votes: 12 }));
    vi.stubGlobal('fetch', fetch);

    await saveVote('a', true, updatedAt);
    expect(restoreVote('a', 10, updatedAt)).toEqual({ pressed: true, count: 11 });
    expect(restoreVote('b', 5, updatedAt)).toEqual({ pressed: false, count: 5 });
    expect(restoreVote('a', 13, fresh)).toEqual({ pressed: true, count: 13 });

    await saveVote('a', false, fresh);
    expect(restoreVote('a', 10, updatedAt)).toEqual({ pressed: false, count: 12 });
    expect(restoreVote('a', 13, fresh)).toEqual({ pressed: false, count: 12 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps the last confirmed count and retries the same upvote or removal (FE-11)', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ votes: 11 }))
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(Response.json({ votes: 10 }));
    vi.stubGlobal('fetch', fetch);

    await expect(saveVote('tool', true, updatedAt)).rejects.toThrow();
    expect(restoreVote('tool', 10, updatedAt)).toEqual({ pressed: false, count: 10 });
    await saveVote('tool', true, updatedAt);
    await expect(saveVote('tool', false, updatedAt)).rejects.toThrow();
    expect(restoreVote('tool', 10, updatedAt)).toEqual({ pressed: true, count: 11 });
    await saveVote('tool', false, updatedAt);
    expect(restoreVote('tool', 10, updatedAt)).toEqual({ pressed: false, count: 10 });

    const requests = fetch.mock.calls.map(([, options]) => JSON.parse(options.body));
    expect(requests.map(r => r.delta)).toEqual([1, 1, -1, -1]);
    expect(new Set(requests.map(r => r.browserId)).size).toBe(1);
  });

  it('ignores corrupt data and unavailable storage', () => {
    store.k = '{not json';
    expect(readIdSet('k').size).toBe(0);
    vi.stubGlobal('window', { localStorage: { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } });
    expect(readIdSet('k').size).toBe(0);
    expect(setIdInSet('k', 'x', true).has('x')).toBe(true);
  });
});
