/**
 * lib/localIdSet.ts
 *
 * A set of ids kept in localStorage (bookmarked jobs, tools this browser
 * upvoted). Storage can be unavailable (private mode, blocked site data),
 * so every access is wrapped and failures fall back to an empty set.
 */

export function readIdSet(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    const arr: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Adds or removes `id` and saves. Returns the updated set. */
export function setIdInSet(key: string, id: string, present: boolean): Set<string> {
  const set = readIdSet(key);
  if (present) set.add(id); else set.delete(id);
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch { /* storage unavailable: keep working for this page view */ }
  return set;
}

export const BOOKMARKS_KEY  = 'tws_job_bookmarks';
// Old flags described IP-based votes and cannot identify the new browser ledger.
export const TOOL_VOTES_KEY = 'tws_browser_votes_v1';
