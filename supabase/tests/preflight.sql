-- Read-only inventory. Safe to capture before and after a staging deployment.
begin transaction read only;
select tablename, policyname, roles, cmd, qual, with_check from pg_policies
where schemaname = 'public' order by tablename, cmd, policyname;

select c.relname, c.relrowsecurity, r.rolname,
       has_table_privilege(r.oid, c.oid, 'SELECT') as can_select
from pg_class c cross join pg_roles r
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by c.relname, r.rolname;

select conname, convalidated, pg_get_constraintdef(oid) from pg_constraint
where conrelid = 'public.jobs'::regclass and conname in ('jobs_type_check', 'jobs_status_check');
select type, status, count(*) as exceptions from public.jobs
where type is null or type not in ('Job','Full-time','Internship')
   or status is null or status not in ('live','draft','expired')
group by type, status;

select indexname, indexdef from pg_indexes
where schemaname = 'public' and tablename in ('jobs','rate_limits') order by indexname;
select t.id, t.votes as displayed, count(v.tool_id) as recorded,
       t.votes - count(v.tool_id) as implied_legacy_total
from public.tools t left join public.tool_votes v on t.id = v.tool_id
group by t.id, t.votes order by implied_legacy_total, t.id;

explain (analyze, buffers) select id, created_at from public.jobs
where status = 'live' and (deadline is null or deadline >= (now() at time zone 'Asia/Kolkata')::date)
order by created_at desc, id limit 24;
explain (analyze, buffers) select id, deadline from public.jobs
where status = 'live' and (deadline is null or deadline >= (now() at time zone 'Asia/Kolkata')::date)
order by deadline asc nulls last, id limit 24;
-- Inspect the cleanup plan without executing a delete.
explain delete from public.rate_limits where reset_at < now() - interval '1 day';
rollback;
