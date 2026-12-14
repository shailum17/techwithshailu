-- ═══════════════════════════════════════════════════════════════
-- techwithshailu — Row Level Security Policies
--
-- Legacy setup for older installations. Prefer schema.sql plus migrations
-- on fresh databases. Only replace the policies owned by this script.
begin;

-- 1. JOBS  (live, approved — public content)
-- ═══════════════════════════════════════════════════════════════
alter table jobs enable row level security;

-- Anyone (anon or authenticated) can read live jobs
drop policy if exists "jobs: public select" on public.jobs;
create policy "jobs: public select"
  on jobs
  for select
  using (status = 'live' and (deadline is null or deadline >= (now() at time zone 'Asia/Kolkata')::date));

-- Only the server (service_role) can insert new jobs
drop policy if exists "jobs: service_role insert" on public.jobs;
create policy "jobs: service_role insert"
  on jobs
  for insert
  with check (auth.role() = 'service_role');

-- Only the server can update jobs
drop policy if exists "jobs: service_role update" on public.jobs;
create policy "jobs: service_role update"
  on jobs
  for update
  using  (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- Only the server can delete jobs
drop policy if exists "jobs: service_role delete" on public.jobs;
create policy "jobs: service_role delete"
  on jobs
  for delete
  using (auth.role() = 'service_role');


-- ═══════════════════════════════════════════════════════════════
-- 2. PENDING_JOBS  (internal — never expose to the public)
-- ═══════════════════════════════════════════════════════════════
alter table pending_jobs enable row level security;

-- No public read — pending jobs are admin-only
-- (anon key cannot enumerate jobs awaiting approval)

drop policy if exists "pending_jobs: service_role insert" on public.pending_jobs;
create policy "pending_jobs: service_role insert"
  on pending_jobs
  for insert
  with check (auth.role() = 'service_role');

drop policy if exists "pending_jobs: service_role select" on public.pending_jobs;
create policy "pending_jobs: service_role select"
  on pending_jobs
  for select
  using (auth.role() = 'service_role');

drop policy if exists "pending_jobs: service_role update" on public.pending_jobs;
create policy "pending_jobs: service_role update"
  on pending_jobs
  for update
  using  (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "pending_jobs: service_role delete" on public.pending_jobs;
create policy "pending_jobs: service_role delete"
  on pending_jobs
  for delete
  using (auth.role() = 'service_role');


-- ═══════════════════════════════════════════════════════════════
-- 3. TOOLS  (AI tools directory — public content)
-- ═══════════════════════════════════════════════════════════════
alter table tools enable row level security;

-- Anyone can read tools
drop policy if exists "tools: public select" on public.tools;
create policy "tools: public select"
  on tools
  for select
  using (true);

drop policy if exists "tools: service_role insert" on public.tools;
create policy "tools: service_role insert"
  on tools
  for insert
  with check (auth.role() = 'service_role');

drop policy if exists "tools: service_role update" on public.tools;
create policy "tools: service_role update"
  on tools
  for update
  using  (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "tools: service_role delete" on public.tools;
create policy "tools: service_role delete"
  on tools
  for delete
  using (auth.role() = 'service_role');


-- ═══════════════════════════════════════════════════════════════
-- 4. BLOGS  (published posts are public; drafts are server-only)
-- ═══════════════════════════════════════════════════════════════
alter table blogs enable row level security;

-- Anon can only read published posts — drafts stay hidden
drop policy if exists "blogs: public select published" on public.blogs;
create policy "blogs: public select published"
  on blogs
  for select
  using (published = true);

-- Service role can read all posts (including drafts for the admin panel)
drop policy if exists "blogs: service_role select all" on public.blogs;
create policy "blogs: service_role select all"
  on blogs
  for select
  using (auth.role() = 'service_role');

drop policy if exists "blogs: service_role insert" on public.blogs;
create policy "blogs: service_role insert"
  on blogs
  for insert
  with check (auth.role() = 'service_role');

drop policy if exists "blogs: service_role update" on public.blogs;
create policy "blogs: service_role update"
  on blogs
  for update
  using  (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "blogs: service_role delete" on public.blogs;
create policy "blogs: service_role delete"
  on blogs
  for delete
  using (auth.role() = 'service_role');


-- ═══════════════════════════════════════════════════════════════
-- 5. ROADMAPS  (public content)
-- ═══════════════════════════════════════════════════════════════
alter table roadmaps enable row level security;

drop policy if exists "roadmaps: public select" on public.roadmaps;
create policy "roadmaps: public select"
  on roadmaps
  for select
  using (true);

drop policy if exists "roadmaps: service_role insert" on public.roadmaps;
create policy "roadmaps: service_role insert"
  on roadmaps
  for insert
  with check (auth.role() = 'service_role');

drop policy if exists "roadmaps: service_role update" on public.roadmaps;
create policy "roadmaps: service_role update"
  on roadmaps
  for update
  using  (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "roadmaps: service_role delete" on public.roadmaps;
create policy "roadmaps: service_role delete"
  on roadmaps
  for delete
  using (auth.role() = 'service_role');


-- ═══════════════════════════════════════════════════════════════
-- 6. USERS (service role only)
alter table public.users enable row level security;
drop policy if exists "users: owner select" on public.users;
drop policy if exists "users: owner update" on public.users;
drop policy if exists "users: owner or service_role select" on public.users;

-- 7. AUTOMATION_LOGS  (internal — admin/cron only)
-- ═══════════════════════════════════════════════════════════════
alter table automation_logs enable row level security;

-- No public access at all
drop policy if exists "automation_logs: service_role select" on public.automation_logs;
create policy "automation_logs: service_role select"
  on automation_logs
  for select
  using (auth.role() = 'service_role');

drop policy if exists "automation_logs: service_role insert" on public.automation_logs;
create policy "automation_logs: service_role insert"
  on automation_logs
  for insert
  with check (auth.role() = 'service_role');

-- Logs are append-only — no updates or deletes even for service_role
-- (Uncomment below if you need to purge old logs via the API)
-- create policy "automation_logs: service_role delete"
--   on automation_logs
--   for delete
--   using (auth.role() = 'service_role');


-- ═══════════════════════════════════════════════════════════════
-- 8. SITE_STATS  (aggregate counters — public read, server write)
-- ═══════════════════════════════════════════════════════════════
-- Create the table if it doesn't already exist (it was created
-- manually in the dashboard and is missing from schema.sql)
create table if not exists site_stats (
  key        text        primary key,
  value      bigint      not null default 0,
  updated_at timestamptz not null default now()
);

-- Seed the visitor_count row if absent
insert into site_stats (key, value)
values ('visitor_count', 0)
on conflict (key) do nothing;

alter table site_stats enable row level security;

-- Anyone can read aggregate stats (visitor count widget)
drop policy if exists "site_stats: public select" on public.site_stats;
create policy "site_stats: public select"
  on site_stats
  for select
  using (true);

-- Only service_role can mutate stats
-- (the increment_stat RPC runs as security definer, so it implicitly
--  has elevated rights — but we lock direct DML to service_role too)
drop policy if exists "site_stats: service_role insert" on public.site_stats;
create policy "site_stats: service_role insert"
  on site_stats
  for insert
  with check (auth.role() = 'service_role');

drop policy if exists "site_stats: service_role update" on public.site_stats;
create policy "site_stats: service_role update"
  on site_stats
  for update
  using  (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "site_stats: service_role delete" on public.site_stats;
create policy "site_stats: service_role delete"
  on site_stats
  for delete
  using (auth.role() = 'service_role');


-- ═══════════════════════════════════════════════════════════════
commit;

-- VERIFY — shows all active policies after applying this file
-- ═══════════════════════════════════════════════════════════════
select
  tablename,
  policyname,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
order by tablename, cmd, policyname;
