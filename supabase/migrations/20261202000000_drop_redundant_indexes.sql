-- ═══════════════════════════════════════════════════════════════
-- techwithshailu — drop redundant indexes (Supabase "unused index" lint)
--
-- Removed:
--  • blogs_slug_idx, users_email_idx — exact duplicates of the indexes
--    behind the unique constraints blogs_slug_key / users_email_key.
--  • jobs_title_idx, pending_jobs_title_idx — only served the job fetch's
--    exact-title fallback, which runs only before
--    20261126000100_job_dedupe_key.sql; lookups now use dedupe_key.
--  • pending_jobs_deadline_idx — no query filters pending_jobs by deadline.
--
-- Kept although the linter lists them as unused (no traffic yet): the
-- full-text `fts` indexes (?q= search on the public APIs), jobs type /
-- featured, tools / roadmaps category, pending_jobs status (admin queue,
-- purge) and jobs.dedupe_key (daily fetch duplicate check).
--
-- Dropping an index deletes no data. Idempotent.
-- ═══════════════════════════════════════════════════════════════

drop index if exists public.blogs_slug_idx;
drop index if exists public.users_email_idx;
drop index if exists public.jobs_title_idx;
drop index if exists public.pending_jobs_title_idx;
drop index if exists public.pending_jobs_deadline_idx;
