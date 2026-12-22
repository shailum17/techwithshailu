/**
 * app/api/users/route.ts
 *
 * GET  /api/users  — subscriber count (admin only)
 * POST /api/users  — register / subscribe (public)
 */

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkAdminAuth } from '@/lib/adminAuth';
import { sharedRateLimit } from '@/lib/sharedRateLimit';
import { SUBSCRIBE_LIMIT_PER_HOUR } from '@/lib/limits';

/** Same response whether the email is new or already subscribed (no enumeration). */
const SUBSCRIBED = { ok: true, message: 'Thanks! You are subscribed.' };

/* ── GET (admin only) ─────────────────────────────────────────── */
export async function GET(req: NextRequest) {
  const authError = await checkAdminAuth(req);
  if (authError) return authError;

  try {
    const { count, error } = await supabaseAdmin
      .from('users').select('id', { count: 'exact', head: true });
    if (error || count === null) throw error ?? new Error('Count unavailable');
    return NextResponse.json({ count }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    console.error('[GET /api/users]', err);
    // 503 (not 200 []) so clients and monitoring can tell "no data" from "DB down"
    return NextResponse.json({ error: 'Service temporarily unavailable' }, { status: 503 });
  }
}

/* ── POST (public — register / subscribe) ─────────────────────── */
export async function POST(req: NextRequest) {
  // Signups per hour per IP, shared across instances. Generous enough for
  // students behind one college/hostel NAT, still bounding scripted abuse.
  const limited = await sharedRateLimit(req, { limit: SUBSCRIBE_LIMIT_PER_HOUR, windowMs: 60 * 60_000, prefix: 'subscribe' });
  if (limited) return limited;

  let body: { email?: unknown; name?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    if (typeof body?.email !== 'string' || !body.email) {
      return NextResponse.json({ error: 'email is required' }, { status: 400 });
    }

    const email = body.email.trim().toLowerCase();
    if (email.length > 254) return NextResponse.json({ error: 'Email address is too long' }, { status: 400 });

    // Basic email format validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
    }

    /* Prevent duplicates */
    const { data: existing } = await supabaseAdmin
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existing) return NextResponse.json(SUBSCRIBED, { status: 200 });

    // Allowlist only the fields a subscriber may set — never spread the full
    // body to prevent mass assignment (e.g. callers cannot override `role`,
    // `id`, `created_at`, or any other privileged column).
    const { error } = await supabaseAdmin
      .from('users')
      .insert({
        email,
        name: typeof body.name === 'string' ? body.name.slice(0, 100).trim() : null,
        role: 'user',  // always force role — never accept from client
      });
    // 23505 = unique violation (a concurrent signup with the same email)
    if (error && error.code !== '23505') throw error;
    // Don't echo the stored row back, and answer identically for new/existing emails
    return NextResponse.json(SUBSCRIBED, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'DB error';
    console.error('[POST /api/users]', msg);
    return NextResponse.json({ error: 'Database error' }, { status: 503 });
  }
}
