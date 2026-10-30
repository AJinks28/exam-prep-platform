-- Migration 4: hardening found in the second review of PR 1. Additive and tightening.

-- ---------------------------------------------------------------------------
-- 1. Deactivating a subject or chapter hides its questions (section 13)
-- ---------------------------------------------------------------------------
-- "Deactivate instead of delete" only works if deactivated content disappears. The
-- questions policy checked the question's status and the subscription but not the
-- subject and chapter, so retired content stayed readable through the API. The
-- explicit is_active tests do not depend on the policies of the joined tables.
drop policy questions_select_published_subscribed on public.questions;
create policy questions_select_published_subscribed on public.questions
  for select to authenticated
  using (
    status = 'published'
    and (select public.current_user_has_active_subscription())
    and exists (
      select 1
      from public.chapters c
      join public.subjects s on s.id = c.subject_id
      where c.id = questions.chapter_id and c.is_active and s.is_active
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Students cannot read whether an answer was judged correct (DEC-07)
-- ---------------------------------------------------------------------------
-- attempt_questions.is_correct would show a student, through the API, how they are
-- doing during a timed test. The server reveals it after the test is submitted (or
-- after Check in practice) with the admin client. Everything else stays readable,
-- including the student's own selected_option.
revoke select on public.attempt_questions from authenticated;
grant select (
  id, attempt_id, question_id, position, selected_option, marked_for_review,
  answered_at
) on public.attempt_questions to authenticated;

-- ---------------------------------------------------------------------------
-- 3. One open report per user per question
-- ---------------------------------------------------------------------------
-- Stops a user filling the reports table with duplicates. After an admin resolves or
-- dismisses a report the user can report the same question again.
create unique index question_reports_one_open_per_user_question
  on public.question_reports (user_id, question_id)
  where status = 'open';
