import { isUuid } from '@/lib/validate';
import { readIdSet, setIdInSet, TOOL_VOTES_KEY } from '@/lib/localIdSet';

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

const receiptKey = (id: string) => `${TOOL_VOTES_KEY}:${id}`;

/** The homepage can serve a pre-vote row for 60s. Prefer the confirmed
 * total until a newer version of that tool arrives from the database. */
export function restoreVote(id: string, count: number, updatedAt: string): Vote {
  const pressed = readIdSet(TOOL_VOTES_KEY).has(id);
  try {
    const saved = JSON.parse(window.localStorage.getItem(receiptKey(id)) ?? 'null');
    if (saved?.pressed === pressed && Number.isSafeInteger(saved.count) && saved.count >= 0 &&
        Date.parse(updatedAt) <= Date.parse(saved.previousUpdatedAt)) {
      return { pressed, count: saved.count };
    }
  } catch { /* Blocked or corrupted storage: use the server total. */ }
  return { pressed, count };
}

export async function saveVote(id: string, pressed: boolean, previousUpdatedAt: string): Promise<Vote> {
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
  const confirmed = { pressed, count: data.votes };
  try {
    window.localStorage.setItem(receiptKey(id), JSON.stringify({ ...confirmed, previousUpdatedAt }));
  } catch { /* Storage failure does not undo a confirmed server write. */ }
  return confirmed;
}
