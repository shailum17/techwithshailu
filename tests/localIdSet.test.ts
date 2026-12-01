import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readIdSet, setIdInSet } from '@/lib/localIdSet';

describe('localIdSet (#51)', () => {
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('window', { localStorage: {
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

  it('ignores corrupt data and unavailable storage', () => {
    store.k = '{not json';
    expect(readIdSet('k').size).toBe(0);
    vi.stubGlobal('window', { localStorage: { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } });
    expect(readIdSet('k').size).toBe(0);
    expect(setIdInSet('k', 'x', true).has('x')).toBe(true);
  });
});
