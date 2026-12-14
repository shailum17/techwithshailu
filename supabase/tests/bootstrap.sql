-- Only for a fresh, disposable PostgreSQL test instance (no Supabase auth).
create role anon;
create role authenticated;
create role service_role bypassrls;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to public;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{"email":"audit@example.invalid"}'::jsonb $$;
