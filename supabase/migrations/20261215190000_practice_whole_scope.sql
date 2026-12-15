-- Migration 30: a practice session can hold every question of its subject or chapter
-- (DEC-84, the owner's instruction of 2026-12-15).
--
-- A session was 1 to 50 questions. With the client's question bank loaded, a student
-- chooses a subject (and a chapter) and practises all of its questions, so the function
-- now accepts up to 5,000 (the largest subject has about 2,000; the app asks for at most
-- PRACTICE_QUESTION_LIMIT in src/lib/practice/rules.ts). Nothing else changes: the same
-- selection, still without the previous year questions (migration 25).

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

revoke all on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  from public, anon, authenticated;
grant execute on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  to service_role;
