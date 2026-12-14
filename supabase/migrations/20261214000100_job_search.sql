begin;

-- A direct public read must respect the same closing date as a job link.
drop policy if exists "jobs: public select" on public.jobs;
drop policy if exists "public read jobs" on public.jobs;
drop policy if exists jobs_public_read on public.jobs;
create policy jobs_public_read on public.jobs for select to anon, authenticated
  using (status = 'live' and (deadline is null or deadline >= (now() at time zone 'Asia/Kolkata')::date));

-- A composable relation for PostgREST: projection, ordering and the page
-- range are applied to matching rows. No user input is interpreted as SQL,
-- PostgREST filters or wildcard syntax.
create or replace function public.filter_jobs(
  p_query text, p_locations text[], p_years int[], p_from_year int
) returns setof public.jobs
language sql stable security invoker
as $$
  select j.* from public.jobs j
  where (cardinality(p_locations) = 0 or exists (
    select 1 from unnest(p_locations) as loc where strpos(lower(j.location), lower(loc)) > 0
  ))
  and (
    (cardinality(p_years) = 0 and p_from_year is null)
    or j.batch_year = any(p_years)
    or j.batch_year >= p_from_year
  )
  and (
    p_query = ''
    or strpos(lower(j.title), lower(p_query)) > 0
    or strpos(lower(j.company), lower(p_query)) > 0
    or strpos(lower(j.location), lower(p_query)) > 0
    or strpos(lower(j.description), lower(p_query)) > 0
    or exists (select 1 from unnest(j.tags) as tag where strpos(lower(tag), lower(p_query)) > 0)
  );
$$;

revoke all on function public.filter_jobs(text, text[], int[], int) from public;
grant execute on function public.filter_jobs(text, text[], int[], int) to anon, authenticated, service_role;
commit;
