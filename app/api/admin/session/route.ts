/**
 * app/api/admin/session/route.ts
 *
 * POST   /api/admin/session   Body: { key: string }
 *        Logs in: checks the key and sets an httpOnly admin session cookie.
 * DELETE /api/admin/session
 *        Logs out: clears the cookie and, when the caller holds a valid
 *        session, bumps the session epoch so every outstanding admin session
 *        (other browsers, a copied cookie) stops working too.
 *
 * The /admin panel uses this so it never has to keep ADMIN_SECRET in
 * JavaScript after login. Scripts can still send the x-admin-key header.
 */

import { NextRequest, NextResponse } from 'next/server';
import { checkAdminAuth, checkAdminKey } from '@/lib/adminAuth';
import { BodyTooLarge, readSmallJson } from '@/lib/boundedBody';
import { rateLimit } from '@/lib/rateLimit';
import { bumpSessionEpoch, getSessionEpoch } from '@/lib/settings';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  createSessionToken,
  sessionCookieOptions,
} from '@/lib/adminSession';

export async function POST(req: NextRequest) {
  const limited = rateLimit(req, { limit: 120, prefix: 'login-body' });
  if (limited) return limited;
  let key = '';
  try {
    const body = await readSmallJson(req, 4096);
    if (typeof body?.key === 'string') key = body.key;
  } catch (err) {
    if (err instanceof BodyTooLarge) return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const authError = await checkAdminKey(req, key);
  if (authError) return authError;

  let epoch: number;
  try {
    epoch = await getSessionEpoch();
  } catch (err) {
    console.error('[POST /api/admin/session]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Service temporarily unavailable' }, { status: 503 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(
    ADMIN_SESSION_COOKIE,
    createSessionToken(process.env.ADMIN_SECRET as string, Date.now(), epoch),
    sessionCookieOptions(ADMIN_SESSION_TTL_SECONDS),
  );
  return res;
}

export async function DELETE(req: NextRequest) {
  // Only a valid, same-origin session may revoke sessions — otherwise anyone
  // could log the admin out. Without one, this just clears the cookie.
  let revoked = false;
  let status = 200;
  if (req.cookies.get(ADMIN_SESSION_COOKIE)?.value) {
    const denied = await checkAdminAuth(req);
    if (denied) {
      status = denied.status;
    } else {
      try {
        await bumpSessionEpoch();
        revoked = true;
      } catch {
        status = 503;
      }
    }
    if (!revoked) console.error('admin_logout_unconfirmed', { status });
  }

  const res = NextResponse.json({ ok: revoked, revoked, cleared: true }, { status });
  res.cookies.set(ADMIN_SESSION_COOKIE, '', sessionCookieOptions(0));
  return res;
}
