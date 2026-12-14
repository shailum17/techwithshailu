-- Initialize fresh installations once. Never overwrite an existing counter.
begin;
insert into public.app_settings (key, value)
values ('admin_session', '{"epoch":0}'::jsonb)
on conflict (key) do nothing;

create or replace function public.bump_session_epoch()
returns int
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  new_epoch int;
begin
  -- Concurrent updates serialize on this row. STRICT also rejects a missing
  -- or corrupt counter instead of reusing a previously issued epoch.
  update public.app_settings
     set value = jsonb_build_object('epoch', (value ->> 'epoch')::int + 1),
         updated_at = now()
   where key = 'admin_session'
     and jsonb_typeof(value -> 'epoch') = 'number'
     and (value ->> 'epoch') ~ '^[0-9]+$'
  returning (value ->> 'epoch')::int into strict new_epoch;
  return new_epoch;
end;
$$;

revoke all on function public.bump_session_epoch() from public, anon, authenticated;
grant execute on function public.bump_session_epoch() to service_role;
commit;
