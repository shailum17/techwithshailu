-- Recheck the effective values under the pending row lock.
begin;
create or replace function public.approve_pending_job(p_id uuid, p_overrides jsonb default '{}'::jsonb)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  p      pending_jobs%rowtype;
  o      jsonb := coalesce(p_overrides, '{}'::jsonb);
  new_id uuid;
  effective_deadline date;
  effective_link text;
begin
  -- Only rows still awaiting review; lock so concurrent approvals can't both publish
  select * into p from pending_jobs where id = p_id and status = 'pending' for update;
  if not found then
    raise exception 'pending job not found' using errcode = 'P0002';
  end if;

  -- A missing link override inherits the reviewed URL. An explicit clear must
  -- never restore the source URL. A missing date retains the source deadline.
  effective_link := btrim(case when o ? 'apply_link' then o->>'apply_link' else p.apply_link end);
  if effective_link is null or effective_link !~* '^https?://[^[:space:]/?#]+[^[:space:]]*$' then
    raise exception 'valid application link required' using errcode = 'P4001';
  end if;
  effective_deadline := coalesce((o->>'deadline')::date, p.deadline);
  if effective_deadline < (clock_timestamp() at time zone 'Asia/Kolkata')::date then
    raise exception 'deadline passed' using errcode = 'P4002';
  end if;

  insert into jobs (
    title, company, location, type, salary, description, apply_link,
    tags, deadline, batch_year, is_featured, status, source
  ) values (
    case when jsonb_typeof(o->'title')       = 'string' then o->>'title'       else p.title end,
    case when jsonb_typeof(o->'company')     = 'string' then o->>'company'     else p.company end,
    case when jsonb_typeof(o->'location')    = 'string' then o->>'location'    else coalesce(p.location, 'Remote') end,
    case when jsonb_typeof(o->'type')        = 'string' then o->>'type'        else coalesce(p.type, 'Internship') end,
    case when o ? 'salary' then nullif(o->>'salary', '') else p.salary end,
    case when jsonb_typeof(o->'description') = 'string' then o->>'description' else coalesce(p.description, '') end,
    effective_link,
    case when jsonb_typeof(o->'tags') = 'array'
         then array(select jsonb_array_elements_text(o->'tags'))
         else '{}'::text[] end,
    effective_deadline,
    case when jsonb_typeof(o->'batch_year')  = 'number' then (o->>'batch_year')::int else null end,
    case when jsonb_typeof(o->'is_featured') = 'boolean' then (o->>'is_featured')::boolean else false end,
    'live',
    coalesce(p.source, 'manual')
  )
  returning id into new_id;

  -- Keep the row (with its original title/company) so the fetch won't re-queue it
  update pending_jobs set status = 'approved' where id = p_id;

  return new_id;
end;
$$;

revoke all     on function public.approve_pending_job(uuid, jsonb) from public, anon, authenticated;
grant  execute on function public.approve_pending_job(uuid, jsonb) to service_role;
commit;
