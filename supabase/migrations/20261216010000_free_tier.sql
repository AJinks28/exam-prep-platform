-- Migration 31: free access to selected chapters and papers (DEC-87; the client's Terms,
-- Refund Policy and About Us describe it: "selected chapters and 5 previous-year papers").
--
-- A chapter can be marked free. A signed-in student WITHOUT a plan can then:
--   * practise that chapter (and only a chapter: not a subject, not the whole bank);
--   * take the previous year paper of that chapter, when it is a chapter of the
--     previous-year subject (a paper is a chapter test on such a chapter, migration 25);
--   * read the published questions of free chapters (the read policy), which the practice
--     page does with the student's own client.
-- Everything else still needs a plan: every other test, a student's own test
-- (start_own_test is unchanged), and practice across a subject. A visitor who is not
-- signed in reads no question, as before.
--   * chapters.is_free, false for every chapter that exists.
--   * chapter_is_free(uuid): the one place the rule is asked; false for null or unknown,
--     and for a chapter or subject that is not active.
--   * the questions read policy, start_practice_attempt, record_practice_answer and
--     start_test_attempt take "has a plan OR the chapter is free" where they took "has a
--     plan". Nothing else in them changes.

alter table public.chapters
  add column is_free boolean not null default false;

create function public.chapter_is_free(p_chapter_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
    select c.is_free
    from public.chapters c
    join public.subjects s on s.id = c.subject_id
    where c.id = p_chapter_id and c.is_active and s.is_active
  ), false);
$$;
revoke all on function public.chapter_is_free(uuid) from public, anon, authenticated;
grant execute on function public.chapter_is_free(uuid) to service_role;

-- The read policy does not call the function (students cannot execute it): the same
-- rule, written out, next to the test for active content that was already there.
drop policy questions_select_published_subscribed on public.questions;
create policy questions_select_published_subscribed on public.questions
  for select to authenticated
  using (
    status = 'published'
    and exists (
      select 1
      from public.chapters c
      join public.subjects s on s.id = c.subject_id
      where c.id = questions.chapter_id and c.is_active and s.is_active
        and (c.is_free or (select public.current_user_has_active_subscription()))
    )
  );

-- ---------------------------------------------------------------------------
-- start_practice_attempt: as migration 30, and a free chapter needs no plan
-- ---------------------------------------------------------------------------
create or replace function public.start_practice_attempt(
  p_user_id uuid,
  p_count integer,
  p_subject_id uuid default null,
  p_chapter_id uuid default null,
  p_difficulty public.difficulty default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_attempt uuid;
  subject_scope uuid := p_subject_id;
  picked integer;
begin
  if p_count is null or p_count not between 1 and 5000 then
    raise exception 'a practice session has 1 to 5000 questions' using errcode = '22023';
  end if;
  -- Without a plan a student may practise a free chapter, and nothing wider (migration
  -- 31): the session is then that chapter's questions only, by the filter below.
  if not public.has_active_subscription(p_user_id)
     and not public.chapter_is_free(p_chapter_id) then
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

  insert into public.attempts (user_id, mode, subject_id, chapter_id)
  values (p_user_id, 'practice', subject_scope, p_chapter_id)
  returning id into new_attempt;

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
      -- Previous year questions belong to their papers and to mock tests (DEC-81).
      and not s.is_previous_year
      and (subject_scope is null or q.subject_id = subject_scope)
      and (p_chapter_id is null or q.chapter_id = p_chapter_id)
      and (p_difficulty is null or q.difficulty = p_difficulty)
    order by sort_key
    limit p_count
  ) chosen;
  get diagnostics picked = row_count;

  if picked = 0 then
    -- Rolls back the attempt row as well.
    raise exception 'no questions match' using errcode = 'P0002';
  end if;

  update public.attempts set total_questions = picked where id = new_attempt;
  return new_attempt;
end;
$$;

-- ---------------------------------------------------------------------------
-- record_practice_answer: as migration 8, and a free chapter's session needs no plan
-- ---------------------------------------------------------------------------
create or replace function public.record_practice_answer(
  p_user_id uuid,
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected text
)
returns table (
  o_selected text,
  o_is_correct boolean,
  o_correct_option text,
  o_explanation text
)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Without a plan, only in a session of a free chapter (migration 31). The session's
  -- chapter is read from the attempt, never from the caller.
  if not public.has_active_subscription(p_user_id)
     and not public.chapter_is_free((
       select a.chapter_id from public.attempts a
       where a.id = p_attempt_id and a.user_id = p_user_id and a.mode = 'practice'
     )) then
    raise exception 'an active subscription is required' using errcode = '42501';
  end if;

  -- The caller's own, still open, practice session.
  -- FOR SHARE: finish_practice_attempt locks the same row FOR UPDATE, so a finish waits
  -- for an answer that has passed this check (and counts it), and an answer that
  -- arrives after a finish has committed no longer matches status = 'in_progress'.
  perform 1 from public.attempts a
  where a.id = p_attempt_id and a.user_id = p_user_id
    and a.mode = 'practice' and a.status = 'in_progress'
  for share;
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  -- A question of that session.
  perform 1 from public.attempt_questions aq
  where aq.attempt_id = p_attempt_id and aq.question_id = p_question_id;
  if not found then
    raise exception 'question not in this attempt' using errcode = 'P0002';
  end if;

  -- One of the options the question actually has.
  if not exists (
    select 1
    from public.questions q, jsonb_array_elements(q.options) o
    where q.id = p_question_id and o->>'key' = p_selected
  ) then
    raise exception 'not an option of this question' using errcode = '22023';
  end if;

  update public.attempt_questions aq
  set selected_option = p_selected,
      is_correct = (p_selected = s.correct_option),
      answered_at = now()
  from public.question_solutions s
  where aq.attempt_id = p_attempt_id
    and aq.question_id = p_question_id
    and aq.selected_option is null
    and s.question_id = p_question_id;

  return query
  select aq.selected_option, aq.is_correct, s.correct_option, s.explanation
  from public.attempt_questions aq
  join public.question_solutions s on s.question_id = aq.question_id
  where aq.attempt_id = p_attempt_id and aq.question_id = p_question_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- start_test_attempt: as migration 27, and a free paper needs no plan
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

  -- A plan is needed, except for a previous year paper whose chapter is free (migration
  -- 31). Checked here, once the test is known; nothing has been drawn yet, and the
  -- attempt row above goes with the refusal.
  if not public.has_active_subscription(p_user_id)
     and not (is_paper and public.chapter_is_free(t.chapter_id)) then
    raise exception 'an active subscription is required' using errcode = '42501';
  end if;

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

-- create or replace keeps the privileges; stated again so this file says them.
revoke all on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  from public, anon, authenticated;
grant execute on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  to service_role;
revoke all on function public.record_practice_answer(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_practice_answer(uuid, uuid, uuid, text) to service_role;
revoke all on function public.start_test_attempt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_test_attempt(uuid, uuid) to service_role;
