export class BodyTooLarge extends Error {}

/** Limit actual bytes, including streamed requests with no Content-Length. */
export async function readBoundedBody(
  source: Request | Response, limit: number, signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(source.headers.get('content-length')) > limit) {
    void source.body?.cancel().catch(() => {});
    throw new BodyTooLarge();
  }
  if (!source.body) return new Uint8Array();
  const reader = source.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const chunks: Uint8Array[] = [];
  let total = 0;
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    signal?.throwIfAborted();
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        cancel();
        throw new BodyTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readSmallJson(req: Request, limit: number): Promise<Record<string, unknown>> {
  const data = JSON.parse(new TextDecoder().decode(await readBoundedBody(req, limit)));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('Expected a JSON object');
  return data;
}
