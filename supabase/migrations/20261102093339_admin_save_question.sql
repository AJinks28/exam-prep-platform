-- Migration 5 (W2-03): save a question and its answer in one transaction.
--
-- A question and its solution live in two tables, and the answer key has no
-- user-level access at all (DEC-33), so no user client can write both. The admin
-- client (service_role) can, but two separate calls could leave a question without
-- an answer. This function does both writes inside one transaction: if the
-- solution insert fails (for example a blank explanation), the question insert is
-- rolled back with it.
--
-- Only service_role may run it, and the server calls it only after requireAdmin().
-- It is SECURITY INVOKER on purpose: service_role already holds the privileges it
-- needs, so running as the caller adds no power and avoids a definer function that
-- could be abused if a grant were ever widened by mistake.

create function public.admin_save_question(
  p_subject_id uuid,
  p_chapter_id uuid,
  p_stem text,
  p_options jsonb,
  p_difficulty public.difficulty,
  p_status public.question_status,
  p_correct_option text,
  p_explanation text,
  p_created_by uuid,
  -- Null creates a question; an id updates that question.
  p_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  qid uuid;
begin
  -- The shape the forms already guarantee, checked again here because this is the
  -- last gate before the data is stored: 2 to 5 options (the table also checks the
  -- count), keys A to E and each used once, no blank option text.
  if jsonb_typeof(p_options) is distinct from 'array' then
    raise exception 'options must be a JSON array' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_options) o
    where jsonb_typeof(o) is distinct from 'object'
       or not (coalesce(o->>'key', '') = any (array['A', 'B', 'C', 'D', 'E']))
       or btrim(coalesce(o->>'text', '')) = ''
  ) then
    raise exception 'each option needs a key from A to E and some text' using errcode = '22023';
  end if;
  if (select count(distinct o->>'key') from jsonb_array_elements(p_options) o)
     <> jsonb_array_length(p_options) then
    raise exception 'option keys must be unique' using errcode = '22023';
  end if;

  -- Exactly one correct option, and it must be one of the options. A CHECK on
  -- question_solutions cannot see questions.options, so it is enforced here.
  if not exists (
    select 1 from jsonb_array_elements(p_options) o where o->>'key' = p_correct_option
  ) then
    raise exception 'the correct option must be one of the options' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.questions
      (subject_id, chapter_id, stem, options, difficulty, status, created_by)
    values
      (p_subject_id, p_chapter_id, p_stem, p_options, p_difficulty, p_status, p_created_by)
    returning id into qid;
  else
    update public.questions
    set subject_id = p_subject_id,
        chapter_id = p_chapter_id,
        stem = p_stem,
        options = p_options,
        difficulty = p_difficulty,
        status = p_status
    where id = p_id
    returning id into qid;
    if qid is null then
      raise exception 'question not found' using errcode = 'P0002';
    end if;
  end if;

  insert into public.question_solutions (question_id, correct_option, explanation)
  values (qid, p_correct_option, p_explanation)
  on conflict (question_id) do update
    set correct_option = excluded.correct_option,
        explanation = excluded.explanation;

  return qid;
end;
$$;

-- New functions are executable by PUBLIC by default: close that, then open it to
-- service_role only. The RLS proof fails if this function is reachable by a user.
revoke all on function public.admin_save_question(
  uuid, uuid, text, jsonb, public.difficulty, public.question_status, text, text, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.admin_save_question(
  uuid, uuid, text, jsonb, public.difficulty, public.question_status, text, text, uuid, uuid
) to service_role;
