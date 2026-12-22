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
 * A new installation has no setting yet. Never reinterpret a failed
 * read or corrupt setting as permission to use provider quota.
 */
export async function getAutoFetchEnabled(): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('app_settings').select('value').eq('key', AUTO_FETCH_KEY).maybeSingle();
  if (error) throw new Error('Could not read automation settings');
  if (!data) return true;
  if (typeof data.value?.enabled !== 'boolean') throw new Error('Invalid automation settings');
  return data.value.enabled;
}

export async function setAutoFetchEnabled(enabled: boolean): Promise<void> {
  const { error } = await supabaseAdmin
    .from('app_settings')
    .upsert({ key: AUTO_FETCH_KEY, value: { enabled }, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/* ── Admin session epoch ─────────────────────────────────────────────── */

const SESSION_KEY = 'admin_session';

function validEpoch(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}

/** Only the migration may initialize the counter. Never infer an epoch from a failed read. */
export async function getSessionEpoch(): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('app_settings')
    .select('value')
    .eq('key', SESSION_KEY)
    .maybeSingle();
  if (error) throw new Error('could not read admin session epoch');
  if (!data) throw new Error('admin session counter has not been initialized');
  const epoch: unknown = data.value?.epoch;
  if (!validEpoch(epoch)) throw new Error('invalid admin session epoch');
  return epoch;
}

/** Only the atomic database operation can confirm global revocation. */
export async function bumpSessionEpoch(): Promise<number> {
  const { data, error } = await supabaseAdmin.rpc('bump_session_epoch');
  if (error || !validEpoch(data) || data === 0) throw new Error('could not bump admin session epoch');
  return data;
}
