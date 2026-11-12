-- Migration 15: the admin dashboard figures (W4-06, AC-ADM-07, AC-PAY-08, section 13).
--
-- One function, admin_dashboard_stats(), server-only like student_dashboard_stats:
-- SECURITY INVOKER, search_path = '', revoked from public, anon and authenticated,
-- granted to service_role. The admin overview calls it with the admin client after
-- requireAdmin(). It returns every figure as one JSON value, in one statement (one
-- snapshot), so the numbers on the page agree with each other. No table changes.
--
-- The definitions are DEC-65 (written down before this was built); in short:
--   * registered_students: students (role 'student'); admins are not counted.
--   * paid_students: distinct users with at least one 'paid' payment.
--   * active_students: distinct students with a plan running now by the one date rule
--     (DEC-11: status 'active' and starts_at <= now() < ends_at). Distinct, because a
--     renewal starts while the plan before it still runs.
--   * revenue_paise: the sum of 'paid' payments. A refunded payment has the status
--     'refunded' and a created or failed one never paid, so none of them is in the sum.
--   * questions_attempted, correct, incorrect: the answered questions (a selected option)
--     of finished attempts (submitted or expired), practice and tests, of everyone: the
--     same definition as student_dashboard_stats, summed. The page turns correct and
--     incorrect into an accuracy with section 8's formula (skipped ones are ignored).
--   * tests: for every test, newest first by attempts then title, at most 200:
--       attempts        finished attempts of that test (submitted or expired; one still in
--                       progress is not counted);
--       timed_out       how many of them expired;
--       avg_score_percent  the mean of each attempt's correct_count as a percentage of its
--                       total_questions (no negative marking, DEC-19), one decimal;
--       avg_seconds     the mean of submitted_at - started_at over the attempts the student
--                       handed in (an expired one ran out of time and is not averaged in),
--                       whole seconds. Both are null when there is nothing to average.

create function public.admin_dashboard_stats()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'registered_students', (
      select count(*) from public.profiles where role = 'student'
    ),
    'paid_students', (
      select count(distinct user_id) from public.payments where status = 'paid'
    ),
    'active_students', (
      select count(distinct user_id) from public.subscriptions
      where status = 'active' and starts_at <= now() and ends_at > now()
    ),
    'revenue_paise', (
      select coalesce(sum(amount_paise), 0)::bigint from public.payments where status = 'paid'
    ),
    'questions_attempted', (
      select count(*)
      from public.attempt_questions aq
      join public.attempts a on a.id = aq.attempt_id
      where a.status in ('submitted', 'expired') and aq.selected_option is not null
    ),
    'correct', (
      select count(*)
      from public.attempt_questions aq
      join public.attempts a on a.id = aq.attempt_id
      where a.status in ('submitted', 'expired') and aq.is_correct is true
    ),
    'incorrect', (
      select count(*)
      from public.attempt_questions aq
      join public.attempts a on a.id = aq.attempt_id
      where a.status in ('submitted', 'expired') and aq.is_correct is false
    ),
    'tests', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', x.id,
                 'title', x.title,
                 'is_published', x.is_published,
                 'attempts', x.attempts,
                 'timed_out', x.timed_out,
                 'avg_score_percent', x.avg_score_percent,
                 'avg_seconds', x.avg_seconds
               ) order by x.attempts desc, x.title, x.id)
      from (
        select t.id,
               t.title,
               t.is_published,
               count(a.id) as attempts,
               count(a.id) filter (where a.status = 'expired') as timed_out,
               round(avg(100.0 * a.correct_count / nullif(a.total_questions, 0)), 1) as avg_score_percent,
               round(avg(extract(epoch from (a.submitted_at - a.started_at)))
                     filter (where a.status = 'submitted')) as avg_seconds
        from public.tests t
        left join public.attempts a
          on a.test_id = t.id and a.mode = 'test' and a.status in ('submitted', 'expired')
        group by t.id, t.title, t.is_published
        order by count(a.id) desc, t.title, t.id
        limit 200
      ) x
    ), '[]'::jsonb)
  );
$$;

-- New functions are executable by PUBLIC by default.
revoke all on function public.admin_dashboard_stats() from public, anon, authenticated;
grant execute on function public.admin_dashboard_stats() to service_role;
