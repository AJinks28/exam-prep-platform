-- Migration 24: the admin overview shows each test's average MARKS, not the average of
-- the attempts' percentages (DEC-80; the follow-up DEC-73 left open).
--
-- Every test is marked by the GPAT rule (+4 correct, -1 incorrect, 0 skipped), and the
-- student's pages show marks, so "Average score 33.3%" on the overview said something
-- the student never sees and ignored the negative marking. Marks are never stored and the
-- rule lives in one place, src/lib/tests/gpat.ts (DEC-73), so this function does not
-- repeat the numbers 4 and -1: per test it returns the three averages the rule needs
-- (correct answers, incorrect answers, questions in the attempt) and the page applies
-- marksFor() and maxMarks() to them. That is exact, because marks are a linear function of
-- the counts: the mean of (4c - i) is 4 * mean(c) - mean(i).
--
-- Changed in the function, and nothing else: 'avg_score_percent' is gone; 'avg_correct',
-- 'avg_incorrect' and 'avg_questions' are new (null for a test nobody has finished, four
-- decimals otherwise). The finished attempts counted are the same as before (mode 'test',
-- submitted or expired). create or replace keeps the privileges; the revoke and grant are
-- repeated so this file states them.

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
                 'avg_correct', round(g.raw_correct, 4),
                 'avg_incorrect', round(g.raw_incorrect, 4),
                 'avg_questions', round(g.raw_questions, 4),
                 'avg_seconds', round(g.raw_seconds)
               ) order by g.attempts desc, g.title, g.id)
      from (
        select t.id,
               t.title,
               t.is_published,
               count(a.id) as attempts,
               count(a.id) filter (where a.status = 'expired') as timed_out,
               avg(a.correct_count) as raw_correct,
               avg(a.incorrect_count) as raw_incorrect,
               avg(a.total_questions) as raw_questions,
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
