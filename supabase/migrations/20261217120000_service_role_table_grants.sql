-- The server's admin client (service_role) needs full access to the public tables: it
-- does every write the API roles may not (payments, subscriptions, the admin console,
-- the webhook, the content and demo scripts). Until now that access came from Supabase's
-- default privileges, which gave service_role every table the owner created. Projects
-- created from late 2026 no longer have those defaults: on the Mumbai project
-- (2026-12-17, docs/RELEASE_2_PLAN.md D1) service_role had no privilege on any of the 17
-- tables after all migrations, while the development project had all of them.
--
-- This states the grant explicitly, so every project ends up the same. On a project that
-- already has it, it changes nothing. RLS is unaffected (service_role bypasses it by
-- design); anon and authenticated get nothing here.

grant all on all tables in schema public to service_role;

-- Tables made by later migrations get the same, as the old defaults gave them.
alter default privileges for role postgres in schema public
  grant all on tables to service_role;
