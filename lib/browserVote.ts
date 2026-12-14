import { isUuid } from '@/lib/validate';
import { setIdInSet, TOOL_VOTES_KEY } from '@/lib/localIdSet';

const BROWSER_ID = 'tws_voter_v1';

function voterId(): string {
  const storage = window.localStorage;
  const existing = storage.getItem(BROWSER_ID);
  if (isUuid(existing)) return existing;
  // Persist before the first request so even a lost response can be retried
  // under the same identity. Do not mint disposable votes if storage is blocked.
  const id = window.crypto.randomUUID();
  storage.setItem(BROWSER_ID, id);
  return id;
}

export type Vote = { pressed: boolean; count: number };

export async function saveVote(id: string, pressed: boolean): Promise<Vote> {
  const response = await fetch(`/api/tools/${id}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ delta: pressed ? 1 : -1, browserId: voterId() }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('Vote unavailable');
  const data = await response.json();
  if (!Number.isSafeInteger(data?.votes) || data.votes < 0) throw new Error('Invalid count');
  setIdInSet(TOOL_VOTES_KEY, id, pressed);
  return { pressed, count: data.votes };
}
