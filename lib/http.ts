/**
 * lib/http.ts
 *
 * Outbound HTTP helpers for server code that calls third-party APIs.
 */

import { readBoundedBody } from '@/lib/boundedBody';

/** Default timeout for third-party calls, in ms. */
export const DEFAULT_FETCH_TIMEOUT_MS = 8000;

/**
 * fetch() that aborts after `ms`, so one slow upstream can't hold a
 * serverless function until the platform kills it. Rejects with an
 * AbortError (`isTimeout(err)` is true) when the timeout fires.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  ms = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer      = setTimeout(() => controller.abort(), ms);
  try {
    const signal = init.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal;
    const response = await fetch(input, { ...init, signal });
    if (!response.body) return response;
    // Only used for provider JSON. Include the entire download in the deadline.
    const bytes = await readBoundedBody(response, 4 * 1024 * 1024, signal);
    return new Response(bytes, { status: response.status, headers: response.headers });
  } finally {
    clearTimeout(timer);
  }
}

/** True for the error fetchWithTimeout throws when it times out. */
export function isTimeout(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}
