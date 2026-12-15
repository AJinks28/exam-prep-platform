-- Migration 28: the daily limit of own tests answers with OT001, not PT001 (DEC-82).
--
-- The API layer (PostgREST) reads an error code that starts with "PT" as an instruction
-- to answer with that HTTP status ("PT402" is a 402), so PT001 reached the app as a
-- broken response and the student saw "Something went wrong" instead of the limit's own
-- message. Found by the browser spec. The function is otherwise the one of migration 27.

create or replace function public.start_own_test(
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
    raise exception 'the daily limit of own tests is reached' using errcode = 'OT001';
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

revoke all on function public.start_own_test(uuid, text, uuid, uuid, public.difficulty, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.start_own_test(uuid, text, uuid, uuid, public.difficulty, integer, integer, integer)
  to service_role;
