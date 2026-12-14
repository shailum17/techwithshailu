import { describe, expect, it } from 'vitest';
import { compareTools, type ToolSort } from '@/app/ai-tools/sort';

const older = { id: 'b', name: 'Alpha', votes: 98, created_at: '2026-12-10T12:00:00Z' };
const newer = { id: 'c', name: 'Beta', votes: 1, created_at: '2026-12-11T12:00:00Z' };

function orderedIds(tools: typeof older[], sort: ToolSort) {
  return [...tools].sort((a, b) => compareTools(a, b, sort)).map(tool => tool.id);
}

describe('AI Tools directory sorting (FE-01)', () => {
  it('ranks the newer tool first even when the older tool has more votes', () => {
    expect(orderedIds([older, newer], 'newest')).toEqual(['c', 'b']);
    expect(orderedIds([newer, older], 'popular')).toEqual(['b', 'c']);
    expect(orderedIds([newer, older], 'az')).toEqual(['b', 'c']);
  });

  it('breaks timestamp ties by ID regardless of input order and time zone', () => {
    const tied = { ...newer, id: 'a', created_at: '2026-12-11T17:30:00+05:30' };
    expect(orderedIds([newer, tied], 'newest')).toEqual(['a', 'c']);
    expect(orderedIds([tied, newer], 'newest')).toEqual(['a', 'c']);
  });

  it('puts invalid dates after dated tools', () => {
    const undated = { ...older, id: 'a', created_at: '' };
    expect(orderedIds([undated, older, newer], 'newest')).toEqual(['c', 'b', 'a']);
  });
});
