import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { TestFinished } from "@/components/tests/test-finished";
import { TestSession } from "@/components/tests/test-session";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";
import { attemptIdSchema } from "@/lib/validation/practice";
import { optionKeys } from "@/lib/validation/questions";

export const metadata: Metadata = { title: "Test" };

const storedOptions = z.array(
  z.object({ key: z.enum(optionKeys), text: z.string() }),
);

export default async function AttemptPage(
  props: PageProps<"/attempts/[attemptId]">,
) {
  const user = await requireUser();
  const parsedId = attemptIdSchema.safeParse((await props.params).attemptId);
  if (!parsedId.success) notFound();

  // A test whose time ran out in a closed browser is finished before anything is
  // shown, and the database's clock comes back for the countdown.
  const serverNowMs = await finaliseExpiredAttempts(user.id);

  const supabase = await createClient();
  const { data: attempt, error } = await supabase
    .from("attempts")
    .select(
      "id, status, deadline_at, total_questions, correct_count, incorrect_count, skipped_count, tests(title)",
    )
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .eq("mode", "test")
    .maybeSingle();
  if (error) throw new Error(`attempt lookup failed: ${error.code}`);
  if (!attempt) notFound();

  const title = attempt.tests?.title ?? "Test";

  if (attempt.status !== "in_progress") {
    return (
      <TestFinished
        title={title}
        expired={attempt.status === "expired"}
        total={attempt.total_questions}
        correct={attempt.correct_count}
        incorrect={attempt.incorrect_count}
        skipped={attempt.skipped_count}
      />
    );
  }
  if (!attempt.deadline_at) throw new Error("a test attempt has no deadline");

  // The student's own answers so far: the choices and the review marks, never
  // is_correct (not readable by students).
  const { data: rows, error: rowsError } = await supabase
    .from("attempt_questions")
    .select("question_id, position, selected_option, marked_for_review")
    .eq("attempt_id", attempt.id)
    .order("position");
  if (rowsError) throw new Error(`attempt lookup failed: ${rowsError.code}`);

  // Question text and options only, never the answer key (AC-TEST-07). The admin
  // client, after the ownership check above, because a plan that ends mid-test must
  // not take the questions away: the test can be finished.
  const { data: questionRows, error: questionsError } =
    await createAdminClient()
      .from("questions")
      .select("id, stem, options")
      .in(
        "id",
        rows.map((row) => row.question_id),
      );
  if (questionsError) {
    throw new Error(`questions lookup failed: ${questionsError.code}`);
  }
  const questionById = new Map(questionRows.map((q) => [q.id, q]));

  const questions = rows.flatMap((row) => {
    const question = questionById.get(row.question_id);
    if (!question) return [];
    const options = storedOptions.safeParse(question.options);
    if (!options.success) throw new Error("question options are malformed");
    return [{ id: question.id, stem: question.stem, options: options.data }];
  });
  if (questions.length === 0)
    throw new Error("a test attempt has no questions");

  const initialAnswers = Object.fromEntries(
    rows.map((row) => [
      row.question_id,
      { selected: row.selected_option, marked: row.marked_for_review },
    ]),
  );

  return (
    <TestSession
      attemptId={attempt.id}
      title={title}
      questions={questions}
      initialAnswers={initialAnswers}
      deadlineMs={new Date(attempt.deadline_at).getTime()}
      serverNowMs={serverNowMs}
    />
  );
}
