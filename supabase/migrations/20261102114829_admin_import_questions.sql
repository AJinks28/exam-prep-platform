-- Migration 6 (W2-04): bulk import of questions, all or nothing.
--
-- The bulk upload (section 13) validates every row in the app, shows the admin a
-- preview, and then imports the valid rows. This function does the import in ONE
-- statement inside one transaction: if anything is wrong with any row, nothing is
-- stored. A set-based insert (not a loop) keeps 5,000 rows to a fraction of a
-- second. Like admin_save_question (migration 5) it is SECURITY INVOKER and
-- executable by service_role only, and the server calls it only after
-- requireAdmin().

-- Is this question's options array well formed, and does the correct option point
-- at one of them? Used by the import function, and written as plain IF/RETURN so a
-- malformed value returns false instead of raising halfway through a query.
create function public.options_are_valid(p_options jsonb, p_correct text)
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if jsonb_typeof(p_options) is distinct from 'array' then
    return false;
  end if;
  if jsonb_array_length(p_options) not between 2 and 5 then
    return false;
  end if;
  -- Keys A to E, text present.
  if exists (
    select 1 from jsonb_array_elements(p_options) o
    where jsonb_typeof(o) is distinct from 'object'
       or not (coalesce(o->>'key', '') = any (array['A', 'B', 'C', 'D', 'E']))
       or btrim(coalesce(o->>'text', '')) = ''
  ) then
    return false;
  end if;
  -- Each key once.
  if (select count(distinct o->>'key') from jsonb_array_elements(p_options) o)
     <> jsonb_array_length(p_options) then
    return false;
  end if;
  -- Exactly one correct option, and it is one of the options.
  return exists (
    select 1 from jsonb_array_elements(p_options) o where o->>'key' = p_correct
  );
end;
$$;

-- p_rows: an array of objects with subject_id, chapter_id, stem, options (array of
-- {key, text}), difficulty, status, correct_option, explanation. Returns how many
-- questions were created.
create function public.admin_import_questions(p_rows jsonb, p_created_by uuid)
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

revoke all on function public.options_are_valid(jsonb, text)
  from public, anon, authenticated;
grant execute on function public.options_are_valid(jsonb, text) to service_role;

revoke all on function public.admin_import_questions(jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_import_questions(jsonb, uuid) to service_role;
