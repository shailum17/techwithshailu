-- Match the service-only access model in the migrations. The base schema
-- previously left a subscriber read policy for matching JWT email addresses.
begin;
drop policy if exists "users: owner select" on public.users;
drop policy if exists "users: owner update" on public.users;
drop policy if exists "users: owner or service_role select" on public.users;
alter function public.vote_tool(uuid, int, text) set search_path = pg_catalog, public, pg_temp;
revoke all on public.tool_votes, public.app_settings, public.rate_limits, public.pending_jobs,
  public.automation_logs, public.users from anon, authenticated, public;
grant select, insert, update, delete on public.tool_votes, public.app_settings, public.rate_limits,
  public.pending_jobs, public.automation_logs, public.users to service_role;
commit;
