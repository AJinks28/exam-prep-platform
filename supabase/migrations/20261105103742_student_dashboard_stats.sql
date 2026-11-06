-- Migration 10: the numbers on the student dashboard (W3-05, section 11.5).
--
-- One server-only function: SECURITY INVOKER, search_path = '', revoked from public,
-- anon and authenticated, granted to service_role. The server calls it with the admin
-- client after requireUser(), passing the session's user id. It is server-only because
-- the totals need the judged answers (attempt_questions.is_correct), which students
-- cannot read, and because a student whose plan has ended must still see their
-- numbers (the questions policy hides questions from them).
--
-- Definitions (section 8 formulas; DEC-53):
--   * Only finished attempts count: submitted or expired, practice and tests. A
--     session or test that is still running is ignored.
--   * Attempted = answered questions (selected_option is not null) in those attempts.
--     A question answered in two sessions counts twice; skipped questions are not
--     attempted. Correct and incorrect are the judged answers (is_correct), so
--     accuracy = correct / (correct + incorrect), as everywhere else.
--   * Progress = distinct questions answered at least once, divided by all published
--     questions of active subjects and chapters. Both sides use that same set, so a
--     question unpublished or retired since it was answered drops out of both and
--     progress cannot pass 100%. Per subject the same ratio.
--   * Subscription: the same date rule as has_active_subscription (status 'active' and
--     starts_at <= now() < ends_at); expired when the student has had one that is not
--     active now; none when never.

create function public.student_dashboard_stats(p_user_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with answered as (
    select aq.question_id, aq.is_correct
    from public.attempt_questions aq
    join public.attempts a on a.id = aq.attempt_id
    where a.user_id = p_user_id
      and a.status in ('submitted', 'expired')
      and aq.selected_option is not null
  ),
  open_questions as (
    select q.id, q.subject_id
    from public.questions q
    join public.chapters c on c.id = q.chapter_id
    join public.subjects s on s.id = q.subject_id
    where q.status = 'published' and c.is_active and s.is_active
  ),
  seen as (
    select distinct o.id, o.subject_id
    from open_questions o
    join answered an on an.question_id = o.id
  ),
  subs as (
    select x.ends_at,
           (x.status = 'active' and x.starts_at <= now() and x.ends_at > now()) as is_active
    from public.subscriptions x
    where x.user_id = p_user_id
  )
  select jsonb_build_object(
    'attempted', (select count(*) from answered),
    'correct', (select count(*) from answered where is_correct is true),
    'incorrect', (select count(*) from answered where is_correct is false),
    'answered_questions', (select count(*) from seen),
    'published_questions', (select count(*) from open_questions),
    'subjects', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'answered', (select count(*) from seen where seen.subject_id = s.id),
          'total', (select count(*) from open_questions o where o.subject_id = s.id)
        )
        order by s.display_order, s.name, s.id
      )
      from public.subjects s
      where s.is_active
    ), '[]'::jsonb),
    'subscription', jsonb_build_object(
      'state', case
        when exists (select 1 from subs where is_active) then 'active'
        when exists (select 1 from subs) then 'expired'
        else 'none'
      end,
      'ends_at', coalesce(
        (select max(ends_at) from subs where is_active),
        (select max(ends_at) from subs)
      )
    )
  );
$$;

-- New functions are executable by PUBLIC by default.
revoke all on function public.student_dashboard_stats(uuid)
  from public, anon, authenticated;
grant execute on function public.student_dashboard_stats(uuid) to service_role;
