-- Migration 8: fixes from the independent review of Week 2.
--
-- Both are CREATE OR REPLACE of functions from migrations 6 and 7: the signatures
-- and the privileges (service_role only) are unchanged, and the RLS proof still
-- fails if either becomes callable by a user.
--
-- 1. record_practice_answer and finish_practice_attempt could interleave: an answer
--    could pass its status check, a finish could commit and fix the counts, and the
--    answer would then be stored with the question counted as skipped.
-- 2. admin_import_questions relied on the app to refuse duplicates, so two imports of
--    the same file at once could store every question twice.

create or replace function public.admin_import_questions(p_rows jsonb, p_created_by uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  total integer;
  first_bad bigint;
  created integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'rows must be a JSON array' using errcode = '22023';
  end if;
  total := jsonb_array_length(p_rows);
  if total = 0 then
    raise exception 'there are no rows to import' using errcode = '22023';
  end if;
  -- The same limit as the upload (section 13); a larger call is a bug or abuse.
  if total > 5000 then
    raise exception 'too many rows (the limit is 5000)' using errcode = '22023';
  end if;

  -- The first row (1-based) that is not usable. The app has already validated
  -- every row; this is the last gate before the data is stored.
  select min(r.ord) into first_bad
  from jsonb_array_elements(p_rows) with ordinality as r(item, ord)
  where jsonb_typeof(r.item) is distinct from 'object'
     or btrim(coalesce(r.item->>'stem', '')) = ''
     or btrim(coalesce(r.item->>'explanation', '')) = ''
     or not public.options_are_valid(r.item->'options', r.item->>'correct_option');
  if first_bad is not null then
    raise exception 'row % is not valid', first_bad using errcode = '22023';
  end if;

  -- Two imports of the same file must not both store it. The app checks for stored
  -- duplicates before it calls this function, but two calls (a second tab, a retry
  -- while the first is still running) would both pass that check. So the whole import
  -- takes one lock, and after getting it looks again: the same question text (case,
  -- spacing and Unicode form ignored) twice in this batch, or already stored in the
  -- same chapter, refuses the whole import. The lock is released at commit or rollback.
  perform pg_advisory_xact_lock(hashtext('admin_import_questions'));
  if exists (
    with batch as (
      select x.chapter_id,
             lower(regexp_replace(btrim(normalize(x.stem, NFC)), '\s+', ' ', 'g')) as key
      from jsonb_to_recordset(p_rows) as x(chapter_id uuid, stem text)
    )
    select 1 from batch group by chapter_id, key having count(*) > 1
    union all
    select 1
    from batch
    join public.questions q on q.chapter_id = batch.chapter_id
    where lower(regexp_replace(btrim(normalize(q.stem, NFC)), '\s+', ' ', 'g')) = batch.key
  ) then
    raise exception 'a question in this import already exists in its chapter' using errcode = '23505';
  end if;

  -- Ids are generated up front so the answer keys can point at the new questions
  -- in the same statement. The composite foreign key (chapter must belong to the
  -- subject) and the explanation check still apply, and any failure rolls back
  -- the whole call.
  with src as materialized (
    select
      gen_random_uuid() as id,
      x.subject_id, x.chapter_id, x.stem, x.options, x.difficulty, x.status,
      x.correct_option, x.explanation
    from jsonb_to_recordset(p_rows) as x(
      subject_id uuid,
      chapter_id uuid,
      stem text,
      options jsonb,
      difficulty public.difficulty,
      status public.question_status,
      correct_option text,
      explanation text
    )
  ),
  new_questions as (
    insert into public.questions
      (id, subject_id, chapter_id, stem, options, difficulty, status, created_by)
    select id, subject_id, chapter_id, btrim(stem), options, difficulty, status, p_created_by
    from src
    returning id
  )
  insert into public.question_solutions (question_id, correct_option, explanation)
  select id, correct_option, btrim(explanation) from src;

  get diagnostics created = row_count;
  return created;
end;
$$;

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
  if not public.has_active_subscription(p_user_id) then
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
