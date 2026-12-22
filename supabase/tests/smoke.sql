-- Disposable database only. Run after schema.sql and all migrations.
begin;
set local time zone 'UTC';

insert into public.jobs (title, company, created_at, deadline, tags, description, location, batch_year, type)
select 'Opening ' || i, 'Audit', case when i = 501 then now() - interval '1 year' else now() end,
       case when i = 501 then (now() at time zone 'Asia/Kolkata')::date end,
       case when i = 501 then array['C++', 'tag-only'] end,
       case when i = 501 then 'description-only' end,
       case when i = 501 then 'Pune, India' else 'Remote' end,
       case when i = 501 then 2031 when i = 500 then 2026 end,
       case when i = 501 then 'Internship' else 'Job' end
from generate_series(1, 501) i;
insert into public.jobs (title, company, status, deadline) values
  ('Hidden draft', 'Audit', 'draft', null),
  ('Hidden expired', 'Audit', 'expired', null),
  ('Hidden yesterday', 'Audit', 'live', (now() at time zone 'Asia/Kolkata')::date - 1);
insert into public.blogs (title, slug, published) values ('Visible', 'visible', true), ('Draft', 'private', false);
insert into public.users (email) values ('audit@example.invalid');
insert into public.tools (id, name, url, votes)
  values ('11111111-1111-4111-8111-111111111111', 'Test', 'https://example.invalid/', 12);

-- Use explicit exceptions so checks run even with plpgsql.check_asserts off.
do $$
declare
  test_role text;
  private_table text;
  oldest uuid;
  result uuid[];
  first_page uuid[];
  second_page uuid[];
  term text;
begin
  select id into strict oldest from public.jobs where title = 'Opening 501';
  foreach test_role in array array['anon', 'authenticated'] loop
    execute format('set local role %I', test_role);
    if (select count(*) from public.jobs) <> 501 or
       (select count(*) from public.blogs) <> 1 or
       exists (select from public.blogs where not published) then
      raise exception 'Incorrect public reads for %', test_role;
    end if;

    foreach private_table in array array['app_settings','rate_limits','users','pending_jobs','automation_logs','tool_votes'] loop
      if has_table_privilege(current_user, 'public.' || private_table, 'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'Private grant on % for %', private_table, test_role;
      end if;
    end loop;
    if has_function_privilege(current_user,'public.approve_pending_job(uuid,jsonb)', 'execute')
      or has_function_privilege(current_user,'public.bump_session_epoch()', 'execute')
      or has_function_privilege(current_user,'public.vote_tool(uuid,int,text)', 'execute') then
      raise exception 'Private function exposed to %', test_role;
    end if;

    foreach term in array array['TAG-only','Description-only','C++','Opening 501','pune'] loop
      select array_agg(id) into result from public.filter_jobs(term, '{}', '{}', null);
      if result is distinct from array[oldest] then raise exception 'Search failed for %', term; end if;
    end loop;
    select array_agg(id) into result from public.filter_jobs('audit', array['Delhi','pune'], array[2025], 2029) where type = 'Internship';
    if result is distinct from array[oldest] then raise exception 'Combined filters failed'; end if;
    select array_agg(id) into result from public.filter_jobs('', '{}', '{}', 2029);
    if result is distinct from array[oldest] then raise exception 'Later batch or null-year leak'; end if;
    if (select count(*) from public.filter_jobs('', '{}', array[2026], null)) <> 1
       or exists (select from public.filter_jobs('no match', '{}', '{}', null))
       or exists (select from public.filter_jobs('Hidden', '{}', '{}', null)) then
      raise exception 'Exact batch, empty result or RLS failure';
    end if;
    if (select id from public.jobs order by deadline asc nulls last, id limit 1) <> oldest then
      raise exception 'Dated match missing from first page';
    end if;
    first_page := array(select id from public.jobs order by created_at desc, id limit 24);
    second_page := array(select id from public.jobs order by created_at desc, id limit 24 offset 24);
    if cardinality(first_page) <> 24 or cardinality(second_page) <> 24 or first_page && second_page then
      raise exception 'Unstable pages';
    end if;
    reset role;
  end loop;
end $$;

set local role service_role;
do $$
declare
  pending uuid;
  published uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into public.pending_jobs (title, company, salary, apply_link, deadline)
    values ('Review', 'Demo', 'Old salary', 'https://example.org/apply', today - 1)
    returning id into pending;
  begin
    perform public.approve_pending_job(pending);
    raise exception 'Expired job was accepted';
  exception when sqlstate 'P4002' then null;
  end;
  begin
    perform public.approve_pending_job(pending, jsonb_build_object('apply_link', null, 'deadline', today));
    raise exception 'Cleared URL was restored';
  exception when sqlstate 'P4001' then null;
  end;
  if not exists (select from public.pending_jobs where id = pending and status = 'pending') then
    raise exception 'Rejected approval changed the queue';
  end if;
  published := public.approve_pending_job(pending, jsonb_build_object('salary', null, 'deadline', today));
  if not exists (select from public.jobs where id = published and salary is null and
                 deadline = today and apply_link = 'https://example.org/apply') then
    raise exception 'Wrong published values';
  end if;
  begin
    perform public.approve_pending_job(pending);
    raise exception 'Duplicate approval succeeded';
  exception when no_data_found then null;
  end;
end $$;

do $$
declare
  tool uuid := '11111111-1111-4111-8111-111111111111';
  epoch int;
begin
  if (select count(*) from public.users) <> 1 then raise exception 'Admin lost private reads'; end if;
  select (value->>'epoch')::int into strict epoch from public.app_settings where key = 'admin_session';
  if public.bump_session_epoch() <> epoch + 1 then raise exception 'Epoch failed'; end if;
  update public.app_settings set value = '{"epoch":"bad"}' where key = 'admin_session';
  begin
    perform public.bump_session_epoch();
    raise exception 'Corrupt epoch was reset';
  exception when no_data_found then null;
  end;
  delete from public.app_settings where key = 'admin_session';
  begin
    perform public.bump_session_epoch();
    raise exception 'Missing epoch was reset';
  exception when no_data_found then null;
  end;

  if public.vote_tool(tool,1,'browser:a') <> 13 then raise exception 'First vote'; end if;
  if public.vote_tool(tool,1,'browser:a') <> 13 then raise exception 'Repeated vote'; end if;
  if public.vote_tool(tool,1,'browser:b') <> 14 then raise exception 'Second voter'; end if;
  if public.vote_tool(tool,-1,'browser:a') <> 13 then raise exception 'Undo'; end if;
  if public.vote_tool(tool,-1,'browser:a') <> 13 then raise exception 'Repeated undo'; end if;
  if public.vote_tool(tool,-1,'browser:b') <> 12 then raise exception 'Lost legacy total'; end if;
end $$;
reset role;
rollback;
