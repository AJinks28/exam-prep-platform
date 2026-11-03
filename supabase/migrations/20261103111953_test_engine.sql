-- Migration 9: the timed test engine (W3-02, section 11.3).
--
-- Five functions, all server-only: SECURITY INVOKER, search_path = '', revoked from
-- public, anon and authenticated, granted to service_role. The server calls them with
-- the admin client after requireUser(), passing the session's user id; each one
-- re-checks that the attempt belongs to that user. No table changes: attempts
-- already supports tests (mode = 'test' needs test_id and deadline_at, one in-progress
-- test per user through one_active_test_attempt).
--
-- The deadline lives in the database. A write is accepted until deadline_at plus a
-- 5 second grace period (a slow request must not lose a valid answer); the literal
-- appears in three places below and in the RLS proof, keep them equal. Judging
-- happens only when an attempt is closed, never on save, so is_correct stays null
-- (and the answer key stays in question_solutions) for the whole test.

-- ---------------------------------------------------------------------------
-- close_test_attempt: judge every answer and fix the counts
-- ---------------------------------------------------------------------------
-- The caller must hold the attempt row locked FOR UPDATE. Scoring follows section 8:
-- no negative marking, skipped means never answered (a question answered and then
-- cleared counts as skipped). An attempt that ran out of time is stamped with its
-- deadline as the time it ended, not with the moment it was noticed.
create function public.close_test_attempt(
  p_attempt_id uuid,
  p_status public.attempt_status
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_status = 'in_progress' then
    raise exception 'an attempt is closed as submitted or expired' using errcode = '22023';
  end if;

  update public.attempt_questions aq
  set is_correct = (aq.selected_option = s.correct_option)
  from public.question_solutions s
  where aq.attempt_id = p_attempt_id
    and s.question_id = aq.question_id
    and aq.selected_option is not null;

  update public.attempts a
  set status = p_status,
      submitted_at = case when p_status = 'expired' then a.deadline_at else now() end,
      correct_count = (
        select count(*) from public.attempt_questions aq
        where aq.attempt_id = p_attempt_id and aq.is_correct is true),
      incorrect_count = (
        select count(*) from public.attempt_questions aq
        where aq.attempt_id = p_attempt_id and aq.is_correct is false),
      skipped_count = (
        select count(*) from public.attempt_questions aq
        where aq.attempt_id = p_attempt_id and aq.selected_option is null)
  where a.id = p_attempt_id and a.status = 'in_progress';
end;
$$;

-- ---------------------------------------------------------------------------
-- finalise_expired_attempts: close the user's tests whose time ran out
-- ---------------------------------------------------------------------------
-- Called when a student opens /tests or an attempt, and before starting a test, so a
-- test whose browser was closed neither blocks the next one nor stays open. Judged
-- on what was saved. Returns the database's clock, which the page counts down from.
create function public.finalise_expired_attempts(p_user_id uuid)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  expired record;
begin
  for expired in
    select a.id from public.attempts a
    where a.user_id = p_user_id
      and a.mode = 'test'
      and a.status = 'in_progress'
      and now() > a.deadline_at + interval '5 seconds'
    for update
  loop
    perform public.close_test_attempt(expired.id, 'expired');
  end loop;
  return now();
end;
$$;

-- ---------------------------------------------------------------------------
-- start_test_attempt: a snapshot of random questions and a deadline
-- ---------------------------------------------------------------------------
-- The same selection rule as start_practice_attempt (published questions of active
-- subjects and chapters), narrowed by the test: a chapter test uses its chapter, a
-- subject test its subject, a mock test its subject or, with none, every subject; and
-- its difficulty if it has one. A test that cannot be filled is refused (P0001): the
-- matching count the admin saw can be out of date. One test at a time: a second
-- start while one is in progress hits one_active_test_attempt (23505).
create function public.start_test_attempt(p_user_id uuid, p_test_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.tests%rowtype;
  new_attempt uuid;
  picked integer;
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
    order by sort_key
    limit t.question_count
  ) chosen;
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
-- save_test_answer: autosave one answer and its review mark
-- ---------------------------------------------------------------------------
-- Returns 'saved', 'closed' (the attempt is already submitted or expired) or 'late'
-- (past the deadline plus grace: nothing is written and the attempt is closed by the
-- next finalise). A null selection clears the answer. The answer can be changed
-- until the test ends, and nothing is judged here. No subscription check: a plan
-- that ends mid-test does not cut the test short.
create function public.save_test_answer(
  p_user_id uuid,
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected text,
  p_marked boolean
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_status public.attempt_status;
  current_deadline timestamptz;
begin
  if p_marked is null then
    raise exception 'marked must be true or false' using errcode = '22023';
  end if;

  -- FOR SHARE: submit and finalise lock the same row FOR UPDATE, so they wait for a
  -- save that has passed this check (and count it), and a save that arrives after
  -- they have committed sees the closed status.
  select a.status, a.deadline_at into current_status, current_deadline
  from public.attempts a
  where a.id = p_attempt_id and a.user_id = p_user_id and a.mode = 'test'
  for share;
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;
  if current_status <> 'in_progress' then
    return 'closed';
  end if;
  if now() > current_deadline + interval '5 seconds' then
    return 'late';
  end if;

  perform 1 from public.attempt_questions aq
  where aq.attempt_id = p_attempt_id and aq.question_id = p_question_id;
  if not found then
    raise exception 'question not in this attempt' using errcode = 'P0002';
  end if;

  if p_selected is not null and not exists (
    select 1
    from public.questions q, jsonb_array_elements(q.options) o
    where q.id = p_question_id and o->>'key' = p_selected
  ) then
    raise exception 'not an option of this question' using errcode = '22023';
  end if;

  update public.attempt_questions aq
  set selected_option = p_selected,
      marked_for_review = p_marked,
      answered_at = case
        when p_selected is null then null
        when aq.selected_option is distinct from p_selected then now()
        else aq.answered_at
      end
  where aq.attempt_id = p_attempt_id and aq.question_id = p_question_id;

  return 'saved';
end;
$$;

-- ---------------------------------------------------------------------------
-- submit_test_attempt: apply the final answers, judge, close
-- ---------------------------------------------------------------------------
-- p_answers is the page's current state, [{question_id, selected, marked}], so a save
-- that failed on a bad connection does not cost an answer; it is applied only while
-- the deadline plus grace has not passed. After that the attempt is closed as
-- expired on what was saved. Submitting twice, or after the attempt was closed
-- elsewhere (the other tab, a finalise), changes nothing and returns the result.
create function public.submit_test_attempt(
  p_user_id uuid,
  p_attempt_id uuid,
  p_answers jsonb default null
)
returns table (
  o_status public.attempt_status,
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
  current_deadline timestamptz;
  bad_row bigint;
begin
  -- Locked, so two submits (or a submit and a finalise) cannot both count.
  select a.status, a.deadline_at into current_status, current_deadline
  from public.attempts a
  where a.id = p_attempt_id and a.user_id = p_user_id and a.mode = 'test'
  for update;
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;

  if current_status = 'in_progress' then
    if now() <= current_deadline + interval '5 seconds' then
      if p_answers is not null then
        if jsonb_typeof(p_answers) is distinct from 'array' then
          raise exception 'answers must be a JSON array' using errcode = '22023';
        end if;
        -- The first answer that is not usable: not an object, a question that is not
        -- in this attempt, a selection that is not an option of that question, a
        -- mark that is not true or false.
        select min(r.ord) into bad_row
        from jsonb_array_elements(p_answers) with ordinality as r(item, ord)
        where jsonb_typeof(r.item) is distinct from 'object'
           or not exists (
                select 1 from public.attempt_questions aq
                where aq.attempt_id = p_attempt_id
                  and aq.question_id::text = r.item->>'question_id')
           or jsonb_typeof(r.item->'marked') is distinct from 'boolean'
           or (r.item->>'selected' is not null and not exists (
                select 1
                from public.questions q, jsonb_array_elements(q.options) o
                where q.id::text = r.item->>'question_id'
                  and o->>'key' = r.item->>'selected'));
        if bad_row is not null then
          raise exception 'answer % is not valid', bad_row using errcode = '22023';
        end if;
        -- One entry per question, or the last one would win by accident.
        if (select count(distinct r.item->>'question_id')
            from jsonb_array_elements(p_answers) as r(item)) <> jsonb_array_length(p_answers) then
          raise exception 'a question appears twice in the answers' using errcode = '22023';
        end if;

        update public.attempt_questions aq
        set selected_option = x.selected,
            marked_for_review = x.marked,
            answered_at = case
              when x.selected is null then null
              when aq.selected_option is distinct from x.selected then now()
              else aq.answered_at
            end
        from jsonb_to_recordset(p_answers) as x(question_id uuid, selected text, marked boolean)
        where aq.attempt_id = p_attempt_id and aq.question_id = x.question_id;
      end if;
      perform public.close_test_attempt(p_attempt_id, 'submitted');
    else
      perform public.close_test_attempt(p_attempt_id, 'expired');
    end if;
  end if;

  return query
  select a.status, a.total_questions, a.correct_count, a.incorrect_count, a.skipped_count
  from public.attempts a
  where a.id = p_attempt_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: server only
-- ---------------------------------------------------------------------------
-- New functions are executable by PUBLIC by default.
revoke all on function public.close_test_attempt(uuid, public.attempt_status)
  from public, anon, authenticated;
grant execute on function public.close_test_attempt(uuid, public.attempt_status)
  to service_role;

revoke all on function public.finalise_expired_attempts(uuid)
  from public, anon, authenticated;
grant execute on function public.finalise_expired_attempts(uuid) to service_role;

revoke all on function public.start_test_attempt(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.start_test_attempt(uuid, uuid) to service_role;

revoke all on function public.save_test_answer(uuid, uuid, uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.save_test_answer(uuid, uuid, uuid, text, boolean)
  to service_role;

revoke all on function public.submit_test_attempt(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.submit_test_attempt(uuid, uuid, jsonb) to service_role;
