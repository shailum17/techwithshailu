-- ═══════════════════════════════════════════════════════════════
-- techwithshailu — RLS policy cleanup (Supabase advisor findings)
--
-- Databases built by hand (including production) carried policies from an
-- earlier setup next to the ones the migrations create:
--  • "service role all <table>" (using auth.role() = 'service_role'):
--    redundant — the service role bypasses RLS — and evaluated per row
--    (advisor: auth_rls_initplan, multiple_permissive_policies);
--  • "public read tools" / "public read roadmaps" / "public read published
--    blogs": duplicates of tools_public_read / roadmaps_public_read /
--    blogs_public_read with the same conditions.
-- Also pins update_updated_at()'s search_path (function_search_path_mutable)
-- and revokes public EXECUTE on Supabase's rls_auto_enable() event-trigger
-- helper (event triggers don't need it).
--
-- What anon/authenticated can read is unchanged. Idempotent; statements on
-- objects that don't exist are skipped.
-- ═══════════════════════════════════════════════════════════════

do $$
declare t text;
begin
  foreach t in array array['jobs','pending_jobs','tools','blogs','roadmaps','users','automation_logs'] loop
    execute format('drop policy if exists %I on %I', 'service role all ' || t, t);
  end loop;
end $$;

drop policy if exists "public read tools"           on tools;
drop policy if exists "public read roadmaps"        on roadmaps;
drop policy if exists "public read published blogs" on blogs;

do $$
begin
  if to_regprocedure('public.update_updated_at()') is not null then
    alter function public.update_updated_at() set search_path = public;
  end if;
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
