-- Migration 34: a student without a plan may practise the whole of a free subject
-- (release 2, decision D8; DEC-87 allowed one free chapter at a time).
--
-- A subject is free when it is active, is not the previous-year subject, has at least one
-- active chapter, and every active chapter of it is marked free. An inactive chapter does
-- not count: its questions are never drawn. Marking one active chapter paid makes the
-- subject paid again, also for a session already open (its answers are then refused,
-- as for a chapter made paid, migration 31).
--   * subject_is_free(uuid): the one place the rule is asked; false for null or unknown.
--   * start_practice_attempt and record_practice_answer take "has a plan OR the chapter
--     is free OR (no chapter AND the subject is free)". Nothing else in them changes;
--     both are otherwise the text of migration 31.
--   * The questions read policy needs no change: every question of a free subject is in
--     a free chapter, which the policy already lets a student read.

create function public.subject_is_free(p_subject_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  -- bool_and of no rows is null: a subject with no active chapter is not free.
  select coalesce((
    select bool_and(c.is_free)
    from public.subjects s
    join public.chapters c on c.subject_id = s.id and c.is_active
    where s.id = p_subject_id and s.is_active and not s.is_previous_year
  ), false);
$$;
revoke all on function public.subject_is_free(uuid) from public, anon, authenticated;
grant execute on function public.subject_is_free(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- start_practice_attempt: as migration 31, and a whole free subject needs no plan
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
  -- Without a plan a student may practise a free chapter (migration 31) or, since
  -- migration 34, the whole of a subject whose active chapters are all free; nothing
  -- wider. The session is then those questions only, by the filter below.
  if not public.has_active_subscription(p_user_id)
     and not public.chapter_is_free(p_chapter_id)
     and not (p_chapter_id is null and public.subject_is_free(p_subject_id)) then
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
-- record_practice_answer: as migration 31, and a whole free subject's session needs no plan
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
  -- Without a plan, only in a session of a free chapter (migration 31) or of a whole
  -- free subject (migration 34). The session's chapter and subject are read from the
  -- attempt, never from the caller.
  if not public.has_active_subscription(p_user_id)
     and not exists (
       select 1 from public.attempts a
       where a.id = p_attempt_id and a.user_id = p_user_id and a.mode = 'practice'
         and (
           public.chapter_is_free(a.chapter_id)
           or (a.chapter_id is null and public.subject_is_free(a.subject_id))
         )
     ) then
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

-- create or replace keeps the privileges; stated again so this file says them.
revoke all on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  from public, anon, authenticated;
grant execute on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  to service_role;
revoke all on function public.record_practice_answer(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_practice_answer(uuid, uuid, uuid, text) to service_role;
