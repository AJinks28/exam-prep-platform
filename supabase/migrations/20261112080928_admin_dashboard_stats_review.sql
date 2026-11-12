-- Migration 16: admin_dashboard_stats after the W4-06 review (DEC-65).
--
-- migration 15 is applied, so the function is replaced here (create or replace keeps its
-- privileges; the revoke and grant are repeated so this file states them). Three changes:
--   * paid_students and active_students count STUDENTS (a join to profiles with role
--     'student'), as DEC-65 says. Before, an admin with a plan or a payment would have been
--     counted, and the proof's direct query (which restricts to students) would have
--     disagreed with the function. Revenue stays every paid payment: it is money received.
--   * the three counts of answered, right and wrong questions come from ONE scan of
--     attempt_questions joined to attempts (they were three), the expensive part of the
--     function on a large database.
--   * a test's average score is capped at 99.9 while some attempt missed a question: the
--     rounding to one decimal would show 99.96 as 100, which says "everyone got everything
--     right". Only a true 100 shows 100 (the same rule as accuracyPercent, section 8).
-- Also: the tests come "most attempts first" (the migration 15 comment said "newest").

create or replace function public.admin_dashboard_stats()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with answers as (
    select count(*) filter (where aq.selected_option is not null) as attempted,
           count(*) filter (where aq.is_correct is true) as correct,
           count(*) filter (where aq.is_correct is false) as incorrect
    from public.attempt_questions aq
    join public.attempts a on a.id = aq.attempt_id
    where a.status in ('submitted', 'expired')
  )
  select jsonb_build_object(
    'registered_students', (
      select count(*) from public.profiles where role = 'student'
    ),
    'paid_students', (
      select count(distinct pay.user_id)
      from public.payments pay
      join public.profiles p on p.id = pay.user_id and p.role = 'student'
      where pay.status = 'paid'
    ),
    'active_students', (
      select count(distinct s.user_id)
      from public.subscriptions s
      join public.profiles p on p.id = s.user_id and p.role = 'student'
      where s.status = 'active' and s.starts_at <= now() and s.ends_at > now()
    ),
    'revenue_paise', (
      select coalesce(sum(amount_paise), 0)::bigint from public.payments where status = 'paid'
    ),
    'questions_attempted', (select attempted from answers),
    'correct', (select correct from answers),
    'incorrect', (select incorrect from answers),
    'tests', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', g.id,
                 'title', g.title,
                 'is_published', g.is_published,
                 'attempts', g.attempts,
                 'timed_out', g.timed_out,
                 'avg_score_percent', case
                   when g.raw_score is null then null
                   when g.raw_score < 100 then least(round(g.raw_score, 1), 99.9)
                   else round(g.raw_score, 1)
                 end,
                 'avg_seconds', round(g.raw_seconds)
               ) order by g.attempts desc, g.title, g.id)
      from (
        select t.id,
               t.title,
               t.is_published,
               count(a.id) as attempts,
               count(a.id) filter (where a.status = 'expired') as timed_out,
               avg(100.0 * a.correct_count / nullif(a.total_questions, 0)) as raw_score,
               avg(extract(epoch from (a.submitted_at - a.started_at)))
                 filter (where a.status = 'submitted') as raw_seconds
        from public.tests t
        left join public.attempts a
          on a.test_id = t.id and a.mode = 'test' and a.status in ('submitted', 'expired')
        group by t.id, t.title, t.is_published
        order by count(a.id) desc, t.title, t.id
        limit 200
      ) g
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.admin_dashboard_stats() from public, anon, authenticated;
grant execute on function public.admin_dashboard_stats() to service_role;
