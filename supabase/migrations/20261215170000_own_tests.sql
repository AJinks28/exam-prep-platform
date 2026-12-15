-- Migration 27: a student makes their own test (item 5 of the client's revision list,
-- DEC-82).
--
-- A student chooses a scope (the whole bank, a subject or a chapter) and a difficulty and
-- gets a test of their own, drawn at random by the same rules as every other test and
-- started at once. What this migration adds:
--   * tests.owner_id: null for the tests an admin makes; the student for their own test.
--     The students' read policy shows a student the published tests of nobody and their
--     own, so one student's test is not in another's list or reachable by its id.
--   * start_own_test: server-only. It checks the plan and the daily limit, creates the
--     test row and starts it through start_test_attempt in the same transaction, so a
--     test that cannot be filled (too few questions match) leaves nothing behind and
--     does not count towards the limit. The length, the time and the limit are passed in
--     by the server: the pattern lives in src/lib/tests/gpat.ts and the limit in
--     src/lib/tests/own.ts, not here.
--   * start_test_attempt: only the owner starts an own test, and only once.
--   * admin_dashboard_stats: own tests are not in the per-test list (the totals still
--     count their answers).
-- Students still have no insert on tests: the only way to an own test is the function.

alter table public.tests
  add column owner_id uuid references public.profiles (id) on delete cascade;
create index tests_owner_created_idx
  on public.tests (owner_id, created_at) where owner_id is not null;

drop policy tests_select_published on public.tests;
create policy tests_select_published on public.tests
  for select to authenticated
  using (is_published and (owner_id is null or owner_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- start_test_attempt: as migration 25, for the owner only and once when it is an own test
-- ---------------------------------------------------------------------------
create or replace function public.start_test_attempt(p_user_id uuid, p_test_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.tests%rowtype;
  new_attempt uuid;
  picked integer;
  is_paper boolean;
begin
  if not public.has_active_subscription(p_user_id) then
    raise exception 'an active subscription is required' using errcode = '42501';
  end if;

  -- A test left open in a closed browser must not block this one.
  perform public.finalise_expired_attempts(p_user_id);

  -- A student's own test (migration 27) is that student's alone, and is taken once:
  -- starting it again would draw a new set of questions and get round the daily limit.
  select * into t from public.tests
  where id = p_test_id and is_published and (owner_id is null or owner_id = p_user_id);
  if not found then
    raise exception 'test not found' using errcode = 'P0002';
  end if;
  if t.owner_id is not null
     and exists (select 1 from public.attempts a where a.test_id = t.id) then
    raise exception 'test not found' using errcode = 'P0002';
  end if;

  insert into public.attempts (user_id, mode, test_id, subject_id, chapter_id, deadline_at)
  values (p_user_id, 'test', t.id, t.subject_id, t.chapter_id,
          now() + make_interval(mins => t.duration_minutes))
  returning id into new_attempt;

  -- A previous year paper is a chapter test on a chapter of the previous-year subject
  -- (DEC-81): it is every published question of that chapter, in the paper's own order.
  select coalesce(
    (select s.is_previous_year from public.subjects s where s.id = t.subject_id), false
  ) and t.chapter_id is not null into is_paper;

  if is_paper then
    insert into public.attempt_questions (attempt_id, question_id, position)
    select new_attempt, q.id, row_number() over (order by q.paper_position, q.id)
    from public.questions q
    join public.chapters c on c.id = q.chapter_id
    join public.subjects s on s.id = q.subject_id
    where q.status = 'published'
      and c.is_active
      and s.is_active
      and q.chapter_id = t.chapter_id;
  else
  insert into public.attempt_questions (attempt_id, question_id, position)
  select new_attempt, chosen.id, row_number() over (order by chosen.sort_key)
  from (
    select q.id, random() as sort_key
    from public.questions q
    join public.chapters c on c.id = q.chapter_id
    join public.subjects s on s.id = q.subject_id
    where q.status = 'published'
      and c.is_active
      and s.is_active
      and (
        (t.chapter_id is not null and q.chapter_id = t.chapter_id)
        or (t.chapter_id is null and (t.subject_id is null or q.subject_id = t.subject_id))
      )
      and (t.difficulty is null or q.difficulty = t.difficulty)
      -- Previous year questions are drawn only by a mock test of the whole bank.
      and (not s.is_previous_year or t.subject_id is null)
    order by sort_key
    limit t.question_count
  ) chosen;
  end if;
  get diagnostics picked = row_count;

  if picked < t.question_count then
    -- Rolls back the attempt row as well.
    raise exception 'not enough questions match this test' using errcode = 'P0001';
  end if;

  update public.attempts set total_questions = picked where id = new_attempt;
  return new_attempt;
end;
$$;

-- ---------------------------------------------------------------------------
-- start_own_test: the limit, the test row and its one attempt, all or nothing
-- ---------------------------------------------------------------------------
-- Refusals: 42501 no active plan; 22023 a choice that is not valid (a chapter of another
-- subject, the previous-year subject, a length, time or limit that is not positive, an
-- empty title); P0002 the chapter or subject does not exist; PT001 the daily limit is
-- reached; and those of start_test_attempt: P0001 too few questions match, 23505 a test
-- is already in progress. The limit counts the own tests made in the last 24 hours; a
-- lock per student makes two requests at the same moment count one after the other.
create function public.start_own_test(
  p_user_id uuid,
  p_title text,
  p_subject_id uuid,
  p_chapter_id uuid,
  p_difficulty public.difficulty,
  p_question_count integer,
  p_minutes integer,
  p_daily_limit integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  subject_scope uuid := p_subject_id;
  previous_year boolean;
  kind public.test_type;
  made uuid;
begin
  if coalesce(p_question_count, 0) <= 0 or coalesce(p_minutes, 0) <= 0
     or coalesce(p_daily_limit, 0) <= 0 or btrim(coalesce(p_title, '')) = '' then
    raise exception 'the test needs a title, a length, a time and a limit' using errcode = '22023';
  end if;
  if not public.has_active_subscription(p_user_id) then
    raise exception 'an active subscription is required' using errcode = '42501';
  end if;

  -- A chapter implies its subject; if both are given they must agree.
  if p_chapter_id is not null then
    select c.subject_id into subject_scope from public.chapters c where c.id = p_chapter_id;
    if subject_scope is null then
      raise exception 'chapter not found' using errcode = 'P0002';
    end if;
    if p_subject_id is not null and p_subject_id <> subject_scope then
      raise exception 'the chapter does not belong to the subject' using errcode = '22023';
    end if;
  end if;
  if subject_scope is not null then
    select s.is_previous_year into previous_year from public.subjects s where s.id = subject_scope;
    if previous_year is null then
      raise exception 'subject not found' using errcode = 'P0002';
    end if;
    -- The papers are tests already; an own test of one would be a second copy of it.
    if previous_year then
      raise exception 'an own test cannot be made from the previous year papers' using errcode = '22023';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('start_own_test:' || p_user_id::text));
  if (select count(*) from public.tests t
      where t.owner_id = p_user_id and t.created_at > now() - interval '24 hours') >= p_daily_limit then
    raise exception 'the daily limit of own tests is reached' using errcode = 'PT001';
  end if;

  kind := case
    when p_chapter_id is not null then 'chapter'
    when subject_scope is not null then 'subject'
    else 'mock'
  end;
  insert into public.tests
    (title, test_type, subject_id, chapter_id, duration_minutes, question_count,
     difficulty, is_published, created_by, owner_id)
  values
    (btrim(p_title), kind, subject_scope, p_chapter_id, p_minutes, p_question_count,
     p_difficulty, true, p_user_id, p_user_id)
  returning id into made;

  -- Fails as a whole when the test cannot be filled or another test is running.
  return public.start_test_attempt(p_user_id, made);
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_dashboard_stats: as migration 24, without the students' own tests in the list
-- ---------------------------------------------------------------------------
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
        -- A student's own test is taken once by one student: not a test to compare.
        where t.owner_id is null
        group by t.id, t.title, t.is_published
        order by count(a.id) desc, t.title, t.id
        limit 200
      ) g
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.start_own_test(uuid, text, uuid, uuid, public.difficulty, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.start_own_test(uuid, text, uuid, uuid, public.difficulty, integer, integer, integer)
  to service_role;
-- create or replace keeps the privileges; stated again so this file says them.
revoke all on function public.start_test_attempt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_test_attempt(uuid, uuid) to service_role;
revoke all on function public.admin_dashboard_stats() from public, anon, authenticated;
grant execute on function public.admin_dashboard_stats() to service_role;
