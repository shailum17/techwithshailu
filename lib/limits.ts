/**
 * lib/limits.ts
 *
 * Request limits shared by route handlers and their tests. (Route files
 * may only export Next.js route fields, so constants live here.)
 */

/** Newsletter signups allowed per IP per hour (many students can share one network). */
export const SUBSCRIBE_LIMIT_PER_HOUR = 30;
