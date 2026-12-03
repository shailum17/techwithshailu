-- ═══════════════════════════════════════════════════════════════
-- techwithshailu — atomic admin session revocation (#64)
--
-- Logging out bumps app_settings 'admin_session' → { "epoch": n }.
-- The app used to read the epoch and then write epoch + 1, so a failed
-- read restarted from 0 and two concurrent logouts could race. This does
-- it in one statement and returns the new epoch.
--
-- Service-role only. Idempotent. Needs 20261125000000_app_settings.sql.
-- ═══════════════════════════════════════════════════════════════

drop function if exists public.bump_session_epoch();

create function public.bump_session_epoch()
returns int
language sql
security definer
set search_path = public
as $$
  insert into app_settings as s (key, value, updated_at)
  values ('admin_session', '{"epoch": 1}'::jsonb, now())
  on conflict (key) do update
    set value      = jsonb_build_object(
                       'epoch',
                       coalesce(case when jsonb_typeof(s.value -> 'epoch') = 'number'
                                     then (s.value ->> 'epoch')::int end, 0) + 1),
        updated_at = now()
  returning (value ->> 'epoch')::int;
$$;

revoke all     on function public.bump_session_epoch() from public, anon, authenticated;
grant  execute on function public.bump_session_epoch() to service_role;
