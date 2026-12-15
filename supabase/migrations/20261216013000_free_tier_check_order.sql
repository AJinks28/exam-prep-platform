-- Migration 32: start_test_attempt refuses a caller without a plan before it writes
-- anything (DEC-87).
--
-- Migration 31 moved the plan check below the insert of the attempt row, because the
-- check now needs the test (a free paper needs no plan). A call for a user who cannot
-- have an attempt at all then failed on the insert (23503) instead of being refused for
-- the missing plan (42501), which the proof caught. The check is now after the test is
-- read and before the insert. The function is otherwise the one of migration 31.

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

  -- A previous year paper is a chapter test on a chapter of the previous-year subject
  -- (DEC-81): it is every published question of that chapter, in the paper's own order.
  select coalesce(
    (select s.is_previous_year from public.subjects s where s.id = t.subject_id), false
  ) and t.chapter_id is not null into is_paper;

  -- A plan is needed, except for a previous year paper whose chapter is free (migration
  -- 31). Checked once the test is known and BEFORE anything is written (migration 32):
  -- a caller without a plan is refused as such, whatever else is wrong with the call.
  if not public.has_active_subscription(p_user_id)
     and not (is_paper and public.chapter_is_free(t.chapter_id)) then
    raise exception 'an active subscription is required' using errcode = '42501';
  end if;

  insert into public.attempts (user_id, mode, test_id, subject_id, chapter_id, deadline_at)
  values (p_user_id, 'test', t.id, t.subject_id, t.chapter_id,
          now() + make_interval(mins => t.duration_minutes))
  returning id into new_attempt;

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

revoke all on function public.start_test_attempt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_test_attempt(uuid, uuid) to service_role;
