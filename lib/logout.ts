export type LogoutResult = 'revoked' | 'local' | 'unconfirmed';

export async function logoutAdmin(): Promise<LogoutResult> {
  try {
    const response = await fetch('/api/admin/session', {
      method: 'DELETE',
      signal: AbortSignal.timeout(15_000),
    });
    const result = await response.json();
    if (response.ok && result?.revoked === true) return 'revoked';
    if (result?.cleared === true && result.revoked === false) return 'local';
  } catch {
    // A timeout may have happened before or after the server received the request.
  }
  return 'unconfirmed';
}
