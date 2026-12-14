-- ═══════════════════════════════════════════════════════════════
-- techwithshailu — site_stats.updated_at
--
-- increment_stat() (20261124000000_schema_sync.sql) sets
-- site_stats.updated_at, but databases built by hand (including
-- production) have only key/value, so every call would fail and the
-- visitor counter would stop counting. Adds the column if missing.
-- Idempotent.
-- ═══════════════════════════════════════════════════════════════

alter table site_stats add column if not exists updated_at timestamptz not null default now();
