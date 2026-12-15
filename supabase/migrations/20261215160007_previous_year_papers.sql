-- Migration 25: previous year papers (item 3 of the client's revision list, DEC-81).
--
-- A previous year paper is a fixed set of questions in a fixed order, of its own length.
-- It is stored with what already exists: ONE subject is flagged as the previous-year
-- subject, each paper is a chapter of it, and the paper a student starts is a chapter test
-- on that chapter. What this migration adds:
--   * subjects.is_previous_year: at most one subject has it, and it never changes after
--     the subject is created (a trigger), because the rules below hang on it.
--   * questions.paper_position: the question's place in its paper.
--   * questions.difficulty may be null: the client's papers have no difficulty.
--   * a trigger on questions that keeps the two kinds apart whatever writes the row (the
--     save function, the import function, an admin through the API): a question of the
--     previous-year subject has a position and no difficulty; every other question has a
--     difficulty and no position.
--   * start_test_attempt: a chapter test on a previous-year chapter takes every published
--     question of the chapter in paper order (no random draw); every other test draws at
--     random as before, and draws previous year questions only when it is a mock test of
--     the whole bank (no subject).
--   * start_practice_attempt: never draws previous year questions.
--   * admin_import_questions: stores paper_position when a row has one (the app's upload
--     never sends it; the papers are loaded by a script, as the question bank was).
-- Nothing changes for the 38,237 questions already stored: none is in a flagged subject.

alter table public.subjects
  add column is_previous_year boolean not null default false;
create unique index subjects_one_previous_year_key
  on public.subjects (is_previous_year) where is_previous_year;

create function public.subjects_keep_previous_year()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_previous_year is distinct from old.is_previous_year then
    raise exception 'a subject cannot become or stop being the previous-year subject'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.subjects_keep_previous_year() from public, anon, authenticated;
create trigger subjects_keep_previous_year
  before update on public.subjects
  for each row execute function public.subjects_keep_previous_year();

alter table public.questions
  alter column difficulty drop not null,
  add column paper_position integer check (paper_position > 0);

create function public.questions_check_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  previous_year boolean;
begin
  select s.is_previous_year into previous_year
  from public.subjects s where s.id = new.subject_id;
  if coalesce(previous_year, false) then
    if new.paper_position is null or new.difficulty is not null then
      raise exception 'a previous year question has a place in its paper and no difficulty'
        using errcode = '23514';
    end if;
  elsif new.paper_position is not null or new.difficulty is null then
    raise exception 'a question has a difficulty and no place in a paper'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.questions_check_kind() from public, anon, authenticated;
create trigger questions_check_kind
  before insert or update of subject_id, difficulty, paper_position on public.questions
  for each row execute function public.questions_check_kind();

-- ---------------------------------------------------------------------------
-- start_practice_attempt: as migration 7, without previous year questions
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
-- start_test_attempt: as migration 9, with the paper branch and the mock-only rule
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

  select * into t from public.tests where id = p_test_id and is_published;
  if not found then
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
-- admin_import_questions: as migration 8, storing paper_position when given
-- ---------------------------------------------------------------------------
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
      x.correct_option, x.explanation, x.paper_position
    from jsonb_to_recordset(p_rows) as x(
      subject_id uuid,
      chapter_id uuid,
      stem text,
      options jsonb,
      difficulty public.difficulty,
      status public.question_status,
      correct_option text,
      explanation text,
      -- Only a previous year question has one (migration 25); absent means null.
      paper_position integer
    )
  ),
  new_questions as (
    insert into public.questions
      (id, subject_id, chapter_id, stem, options, difficulty, status, created_by, paper_position)
    select id, subject_id, chapter_id, btrim(stem), options, difficulty, status, p_created_by, paper_position
    from src
    returning id
  )
  insert into public.question_solutions (question_id, correct_option, explanation)
  select id, correct_option, btrim(explanation) from src;

  get diagnostics created = row_count;
  return created;
end;
$$;

-- create or replace keeps the privileges; stated again so this file says them.
revoke all on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  from public, anon, authenticated;
grant execute on function public.start_practice_attempt(uuid, integer, uuid, uuid, public.difficulty)
  to service_role;
revoke all on function public.start_test_attempt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_test_attempt(uuid, uuid) to service_role;
revoke all on function public.admin_import_questions(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.admin_import_questions(jsonb, uuid) to service_role;
