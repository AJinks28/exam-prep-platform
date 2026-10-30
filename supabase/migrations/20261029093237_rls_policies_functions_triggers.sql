-- Migration 2 (W1-05): helper functions, triggers, grants and RLS policies
-- (approach doc sections 8 and 9).
--
-- Two layers of defence:
--   1. Privileges: everything is revoked from the API roles, then only what
--      section 9 allows is granted back. Tables with no write grant cannot be
--      written by a student even if a policy were wrong.
--   2. RLS policies narrow the granted privileges to the right rows.
-- The server's admin client uses service_role, which bypasses RLS and keeps
-- its default privileges.

-- ---------------------------------------------------------------------------
-- Helper functions (security definer, empty search_path)
-- ---------------------------------------------------------------------------

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- "Active" is always computed from dates, never from the stored flag alone (DEC-11).
create function public.has_active_subscription(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions
    where user_id = uid
      and status = 'active'
      and starts_at <= now()
      and ends_at > now()
  );
$$;

-- The caller's own status, for RLS policies and anything running as a user. The
-- parameterised version above is server-only, so users cannot probe other
-- people's subscription status by passing in someone else's id.
create function public.current_user_has_active_subscription()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_active_subscription((select auth.uid()));
$$;

-- Copies signup metadata into profiles. Metadata keys: full_name, mobile,
-- referral_code. The role is never read from metadata, so it is always 'student'.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, mobile, referral_code_used)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'mobile', ''),
    nullif(btrim(new.raw_user_meta_data ->> 'referral_code'), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Single-device lock: revoke the current active row and insert the new one in
-- one transaction. The advisory lock serialises two simultaneous logins for the
-- same user; the partial unique index is the final guarantee. Server only.
create function public.rotate_device_session(
  p_user_id uuid,
  p_token_hash text,
  p_user_agent text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  update public.device_sessions
  set revoked_at = now()
  where user_id = p_user_id and revoked_at is null;

  insert into public.device_sessions (user_id, token_hash, user_agent)
  values (p_user_id, p_token_hash, p_user_agent)
  returning id into new_id;

  return new_id;
end;
$$;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger questions_set_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

create trigger tests_set_updated_at
  before update on public.tests
  for each row execute function public.set_updated_at();

-- Function privileges: nothing is callable through the API unless granted here.
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

revoke all on function public.has_active_subscription(uuid) from public, anon, authenticated;
grant execute on function public.has_active_subscription(uuid) to service_role;

revoke all on function public.current_user_has_active_subscription() from public, anon;
grant execute on function public.current_user_has_active_subscription() to authenticated, service_role;

revoke all on function public.rotate_device_session(uuid, text, text) from public, anon, authenticated;
grant execute on function public.rotate_device_session(uuid, text, text) to service_role;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Table privileges (layer 1)
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
-- Tables added in later migrations start with no API access; grant deliberately.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;

-- Anonymous visitors: homepage subjects list and pricing only.
grant select on public.subjects, public.plans to anon;

-- Logged-in users. Which rows each can touch is decided by the policies below.
grant select on
  public.profiles, public.subjects, public.chapters, public.questions,
  public.question_solutions, public.tests, public.attempts,
  public.attempt_questions, public.bookmarks, public.question_reports,
  public.plans, public.payments, public.payment_events,
  public.subscriptions, public.device_sessions
to authenticated;

-- Students can only change these two columns of their own profile, so role
-- can never be self-edited.
grant update (full_name, mobile) on public.profiles to authenticated;

-- Admin content management (restricted to admins by policy).
grant insert, update, delete on
  public.subjects, public.chapters, public.questions, public.question_solutions
to authenticated;
grant insert, update on public.tests to authenticated;

-- Student writes.
grant insert, delete on public.bookmarks to authenticated;
grant insert, update on public.question_reports to authenticated; -- update: admin resolves

-- attempts, attempt_questions, plans, payments, payment_events, subscriptions,
-- device_sessions: read only for users. All writes go through server code.

-- ---------------------------------------------------------------------------
-- Policies (layer 2)
-- ---------------------------------------------------------------------------

-- profiles
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_select_admin on public.profiles
  for select to authenticated
  using ((select public.is_admin()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- subjects: active rows are public (homepage); admins do everything
create policy subjects_select_active on public.subjects
  for select to anon, authenticated
  using (is_active);
create policy subjects_admin_all on public.subjects
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- chapters
create policy chapters_select_active on public.chapters
  for select to authenticated
  using (is_active);
create policy chapters_admin_all on public.chapters
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- questions: published only, and only with an active subscription
create policy questions_select_published_subscribed on public.questions
  for select to authenticated
  using (
    status = 'published'
    and (select public.current_user_has_active_subscription())
  );
create policy questions_admin_all on public.questions
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- question_solutions: admins only. Students have no policy, so no access (DEC-07).
create policy question_solutions_admin_all on public.question_solutions
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- tests
create policy tests_select_published on public.tests
  for select to authenticated
  using (is_published);
create policy tests_admin_all on public.tests
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- attempts and attempt_questions: own rows, read only
create policy attempts_select_own on public.attempts
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy attempts_select_admin on public.attempts
  for select to authenticated
  using ((select public.is_admin()));

create policy attempt_questions_select_own on public.attempt_questions
  for select to authenticated
  using (
    exists (
      select 1 from public.attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );
create policy attempt_questions_select_admin on public.attempt_questions
  for select to authenticated
  using ((select public.is_admin()));

-- bookmarks: full control of own rows
create policy bookmarks_select_own on public.bookmarks
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy bookmarks_insert_own on public.bookmarks
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy bookmarks_delete_own on public.bookmarks
  for delete to authenticated
  using (user_id = (select auth.uid()));
create policy bookmarks_select_admin on public.bookmarks
  for select to authenticated
  using ((select public.is_admin()));

-- question_reports: students insert and read their own; admins manage all
create policy question_reports_select_own on public.question_reports
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy question_reports_insert_own on public.question_reports
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'open'
    and resolved_by is null
    and resolved_at is null
  );
create policy question_reports_admin_all on public.question_reports
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- plans: active plans are public (pricing); changes only via migration (DEC-18)
create policy plans_select_active on public.plans
  for select to anon, authenticated
  using (is_active);
create policy plans_select_admin on public.plans
  for select to authenticated
  using ((select public.is_admin()));

-- payments, subscriptions: own rows read only; no client writes
create policy payments_select_own on public.payments
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy payments_select_admin on public.payments
  for select to authenticated
  using ((select public.is_admin()));

create policy subscriptions_select_own on public.subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy subscriptions_select_admin on public.subscriptions
  for select to authenticated
  using ((select public.is_admin()));

-- payment_events: admins read only
create policy payment_events_select_admin on public.payment_events
  for select to authenticated
  using ((select public.is_admin()));

-- device_sessions: own rows read only (admins are exempt from the lock, DEC-13)
create policy device_sessions_select_own on public.device_sessions
  for select to authenticated
  using (user_id = (select auth.uid()));
