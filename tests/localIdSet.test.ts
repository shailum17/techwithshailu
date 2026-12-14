import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { saveVote } from '@/lib/browserVote';
import { readIdSet, setIdInSet, TOOL_VOTES_KEY } from '@/lib/localIdSet';

describe('localIdSet (#51)', () => {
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
    await expect(saveVote('t', true)).rejects.toThrow();
    expect(readIdSet(TOOL_VOTES_KEY).has('t')).toBe(false);
    expect(await saveVote('t', true)).toEqual({ pressed: true, count: 7 });
    await expect(saveVote('t', false)).rejects.toThrow();
    await expect(saveVote('t', false)).rejects.toThrow();
    expect(readIdSet(TOOL_VOTES_KEY).has('t')).toBe(true);
    const ids = fetch.mock.calls.map(([, options]) => JSON.parse(options.body).browserId);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids).size).toBe(1);
  });

  it('ignores corrupt data and unavailable storage', () => {
    store.k = '{not json';
    expect(readIdSet('k').size).toBe(0);
    vi.stubGlobal('window', { localStorage: { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } });
    expect(readIdSet('k').size).toBe(0);
    expect(setIdInSet('k', 'x', true).has('x')).toBe(true);
  });
});
