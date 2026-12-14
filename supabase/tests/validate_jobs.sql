-- Optional maintenance step on a restored copy, after reviewing the inventory.
-- Any exception aborts both validations. No historical rows are modified.
begin;
set local lock_timeout = '3s';
do $$
begin
  if exists (
    select 1 from public.jobs
    where type is null or type not in ('Job','Full-time','Internship')
       or status is null or status not in ('live','draft','expired')
  ) then
    raise exception 'Review invalid job types/statuses before validation';
  end if;
end $$;
alter table public.jobs validate constraint jobs_type_check;
alter table public.jobs validate constraint jobs_status_check;
commit;
