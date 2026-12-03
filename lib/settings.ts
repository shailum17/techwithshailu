/**
 * lib/settings.ts
 *
 * Runtime settings stored in the `app_settings` table
 * (supabase/migrations/20261125000000_app_settings.sql). Server-only.
 */

import { supabaseAdmin } from '@/lib/supabase';

const AUTO_FETCH_KEY = 'auto_fetch';

/**
 * Whether the scheduled (cron) job fetch should run.
 * Fails open (true) if the setting or table is missing, so a database that
 * hasn't had the migration applied keeps today's behaviour.
 */
export async function getAutoFetchEnabled(): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', AUTO_FETCH_KEY)
    .maybeSingle();
  if (error) {
    console.warn('[settings] could not read auto_fetch, assuming enabled:', error.message);
    return true;
  }
  return (data?.value as { enabled?: unknown } | undefined)?.enabled !== false;
}

export async function setAutoFetchEnabled(enabled: boolean): Promise<void> {
  const { error } = await supabaseAdmin
    .from('app_settings')
    .upsert({ key: AUTO_FETCH_KEY, value: { enabled }, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/* ── Admin session epoch ─────────────────────────────────────────────── */

const SESSION_KEY = 'admin_session';

/** Postgres 42P01 / PostgREST PGRST205: the app_settings table doesn't exist (migration not applied). */
function isMissingTable(err: { code?: string } | null | undefined): boolean {
  return err?.code === '42P01' || err?.code === 'PGRST205';
}

/**
 * Current admin session epoch (see lib/adminSession.ts). 0 when the row
 * or the app_settings table doesn't exist (nothing has been revoked yet).
 *
 * Any other read failure THROWS. It used to return 0, which during a
 * database error made every session from before the last logout valid
 * again (#64). Callers treat a throw as "can't verify" and refuse.
 */
export async function getSessionEpoch(): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', SESSION_KEY)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return 0;
    throw new Error(`could not read admin session epoch: ${error.message}`);
  }
  const epoch = (data?.value as { epoch?: unknown } | undefined)?.epoch;
  return Number.isInteger(epoch) && (epoch as number) >= 0 ? (epoch as number) : 0;
}

/**
 * Revokes every admin session by moving to a new epoch. Returns the new epoch.
 *
 * Uses the bump_session_epoch() function (one atomic UPDATE, see
 * supabase/migrations/20261203000100_bump_session_epoch.sql). Until that is
 * applied it falls back to read-then-write; a failed read throws instead of
 * restarting from 0, so the epoch can never move backwards (#64).
 */
export async function bumpSessionEpoch(): Promise<number> {
  const { data, error } = await supabaseAdmin.rpc('bump_session_epoch');
  if (!error && Number.isInteger(Number(data))) return Number(data);
  if (error && error.code !== 'PGRST202' && error.code !== '42883') {
    throw new Error(`could not bump admin session epoch: ${error.message}`);
  }

  const next = (await getSessionEpoch()) + 1;
  const { error: upsertError } = await supabaseAdmin
    .from('app_settings')
    .upsert({ key: SESSION_KEY, value: { epoch: next }, updated_at: new Date().toISOString() });
  if (upsertError) throw upsertError;
  return next;
}
