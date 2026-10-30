-- Migration 3: hardening found in the review of PR 1. Additive and tightening only.

-- ---------------------------------------------------------------------------
-- 1. The answer key gets one more layer (DEC-07, section 9)
-- ---------------------------------------------------------------------------
-- question_solutions was protected by a single admin-only policy. A mistaken or
-- later "using (true)" policy would have exposed every correct answer, because
-- the authenticated role still held table privileges. Remove all user-level
-- access: the answer key is read and written only by server code with the admin
-- client (service_role) after requireAdmin() or after a student has answered.
drop policy question_solutions_admin_all on public.question_solutions;
revoke all on public.question_solutions from authenticated;

-- ---------------------------------------------------------------------------
-- 2. Functions created later must not be callable through the API by default
-- ---------------------------------------------------------------------------
-- Supabase grants execute on new public functions to anon and authenticated.
-- Remove those grants. PostgreSQL also lets PUBLIC execute new functions; that
-- default cannot be removed per schema, so supabase/tests/rls.sql fails if any
-- public function is executable by anon or authenticated outside its allowlist.
-- New function? Revoke from public, anon, authenticated explicitly, then grant.
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Length limits on text users can write
-- ---------------------------------------------------------------------------
-- The zod limits only apply to the forms; a direct sign-up call bypasses them.
alter table public.profiles
  add constraint profiles_full_name_length check (char_length(full_name) <= 100),
  add constraint profiles_referral_code_length
    check (referral_code_used is null or char_length(referral_code_used) <= 50);

-- The signup trigger truncates instead of failing, so an oversized value in the
-- sign-up metadata cannot break account creation. Same function as migration 2
-- apart from left(); create or replace keeps its privileges.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, mobile, referral_code_used)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 100),
    nullif(new.raw_user_meta_data ->> 'mobile', ''),
    left(nullif(btrim(new.raw_user_meta_data ->> 'referral_code'), ''), 50)
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Indexes for RLS predicates and delete cascades
-- ---------------------------------------------------------------------------
create index payments_user_idx on public.payments (user_id);
create index bookmarks_question_idx on public.bookmarks (question_id);
create index attempt_questions_question_idx on public.attempt_questions (question_id);
create index attempts_test_idx on public.attempts (test_id);
create index question_reports_user_idx on public.question_reports (user_id);
create index question_reports_question_idx on public.question_reports (question_id);
