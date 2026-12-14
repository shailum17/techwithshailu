/**
 * lib/limits.ts
 *
 * Request limits shared by route handlers and their tests. (Route files
 * may only export Next.js route fields, so constants live here.)
 */

/** Newsletter signups allowed per IP per hour (many students can share one network). */
export const SUBSCRIBE_LIMIT_PER_HOUR = 30;

/** Tool votes per IP per hour, across all tools. */
export const VOTE_LIMIT_PER_HOUR = 60;

/** Requests per direction, IP and tool per day. Leave room for a retry and an undo. */
export const VOTE_LIMIT_PER_TOOL_PER_DAY = 2;
