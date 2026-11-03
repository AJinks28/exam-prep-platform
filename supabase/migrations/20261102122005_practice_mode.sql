-- Migration 7 (W2-05): the writes behind practice mode (section 11.2).
--
-- Students have no write access to attempts or attempt_questions, and the answer
-- key (question_solutions) has no user-level access at all (DEC-33). So practice
-- is three SQL functions, each one transaction, run by the server with the admin
-- client after requireUser(). Like the functions in migrations 5 and 6 they are
-- SECURITY INVOKER and executable by service_role only. Each takes the user id as
-- a parameter and checks ownership itself, so a bug in the app cannot let one
-- student touch another's attempt.
--
-- Subscription is checked again here (section 11.1): the pages check it too, but
-- this is the gate that holds if a request is forged.

-- ---------------------------------------------------------------------------
-- Start: choose random published questions and snapshot them
-- ---------------------------------------------------------------------------
-- Scope: a chapter, a subject, or neither (random across everything), optionally one
-- difficulty. Only published questions of active subjects and chapters qualify, the
-- same rule the questions policy applies. If fewer questions match than were asked
-- for, the session simply has fewer. Returns the new attempt's id.
create function public.start_practice_attempt(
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
  if p_count is null or p_count not between 1 and 50 then
    raise exception 'a practice session has 1 to 50 questions' using errcode = '22023';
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
-- Check: record one answer and reveal the key for that question only
-- ---------------------------------------------------------------------------
-- The first answer wins: a second call for the same question changes nothing and
-- returns what was stored, so a double click or a retry is harmless and answers
-- cannot be changed after seeing the key. The correct option and the explanation
-- leave the database only here, after the answer is recorded.
create function public.record_practice_answer(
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
  if not public.has_active_subscription(p_user_id) then
    raise exception 'an active subscription is required' using errcode = '42501';
  end if;

  -- The caller's own, still open, practice session.
  perform 1 from public.attempts a
  where a.id = p_attempt_id and a.user_id = p_user_id
    and a.mode = 'practice' and a.status = 'in_progress';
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
-- Finish: close the session and fix its counts
-- ---------------------------------------------------------------------------
-- Correct, incorrect and skipped (never answered) are counted from the answers, in
-- the same transaction that closes the attempt. Finishing twice is harmless. No
-- subscription check: a student whose plan ends mid-session can still close it.
create function public.finish_practice_attempt(
  p_user_id uuid,
  p_attempt_id uuid
)
returns table (
  o_total integer,
  o_correct integer,
  o_incorrect integer,
  o_skipped integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_status public.attempt_status;
begin
  -- Locked, so two finishes cannot both count.
  select a.status into current_status
  from public.attempts a
  where a.id = p_attempt_id and a.user_id = p_user_id and a.mode = 'practice'
  for update;
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  if current_status = 'in_progress' then
    update public.attempts a
    set status = 'submitted',
        submitted_at = now(),
        correct_count = (
          select count(*) from public.attempt_questions aq
          where aq.attempt_id = p_attempt_id and aq.is_correct is true),
        incorrect_count = (
          select count(*) from public.attempt_questions aq
          where aq.attempt_id = p_attempt_id and aq.is_correct is false),
        skipped_count = (
          select count(*) from public.attempt_questions aq
          where aq.attempt_id = p_attempt_id and aq.selected_option is null)
    where a.id = p_attempt_id;
  end if;

  return query
  select a.total_questions, a.correct_count, a.incorrect_count, a.skipped_count
  from public.attempts a
  where a.id = p_attempt_id;
end;
$$;

revoke all on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  from public, anon, authenticated;
grant execute on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  to service_role;

revoke all on function public.record_practice_answer(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_practice_answer(uuid, uuid, uuid, text)
  to service_role;

revoke all on function public.finish_practice_attempt(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.finish_practice_attempt(uuid, uuid)
  to service_role;
