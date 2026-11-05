import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { TestResults } from "@/components/tests/test-results";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";
import { buildReview } from "@/lib/tests/review";
import { attemptIdSchema } from "@/lib/validation/practice";
import { optionKeys } from "@/lib/validation/questions";

export const metadata: Metadata = { title: "Test result" };

const storedOptions = z.array(
  z.object({ key: z.enum(optionKeys), text: z.string() }),
);

export default async function ResultsPage(
  props: PageProps<"/results/[attemptId]">,
) {
  const user = await requireUser();
  const parsedId = attemptIdSchema.safeParse((await props.params).attemptId);
  if (!parsedId.success) notFound();

  // A test whose time ran out in a closed browser is finished first, so it shows its
  // result instead of sending the student back into a test that is over.
  await finaliseExpiredAttempts(user.id);

  const supabase = await createClient();
  const { data: attempt, error } = await supabase
    .from("attempts")
    .select(
      "id, status, total_questions, correct_count, incorrect_count, skipped_count, tests(title)",
    )
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .eq("mode", "test")
    .maybeSingle();
  if (error) throw new Error(`attempt lookup failed: ${error.code}`);
  if (!attempt) notFound();

  // Nothing below this line runs for a test that is still going: the answer key
  // leaves the database only after the test has ended (AC-TEST-07).
  if (attempt.status === "in_progress") redirect(`/attempts/${attempt.id}`);

  // The student's judged answers and the answer key are not readable by students:
  // the admin client, after the ownership and status checks above.
  const admin = createAdminClient();
  const { data: rows, error: rowsError } = await admin
    .from("attempt_questions")
    .select(
      "question_id, position, selected_option, marked_for_review, is_correct",
    )
    .eq("attempt_id", attempt.id);
  if (rowsError) throw new Error(`result lookup failed: ${rowsError.code}`);
  const questionIds = rows.map((row) => row.question_id);

  const [questionRows, keys, bookmarkRows] = await Promise.all([
    admin
      .from("questions")
      .select("id, stem, options, difficulty")
      .in("id", questionIds),
    admin
      .from("question_solutions")
      .select("question_id, correct_option, explanation")
      .in("question_id", questionIds),
    // The student's own bookmarks (RLS).
    supabase
      .from("bookmarks")
      .select("question_id")
      .in("question_id", questionIds),
  ]);
  if (questionRows.error || keys.error || bookmarkRows.error) {
    throw new Error(
      `result lookup failed: ${questionRows.error?.code ?? keys.error?.code ?? bookmarkRows.error?.code}`,
    );
  }

  const questions = questionRows.data.map((question) => {
    const options = storedOptions.safeParse(question.options);
    if (!options.success) throw new Error("question options are malformed");
    return { ...question, options: options.data };
  });
  const { items, unavailable } = buildReview({
    rows,
    questions,
    keys: keys.data,
    bookmarked: new Set(bookmarkRows.data.map((b) => b.question_id)),
  });

  return (
    <TestResults
      title={attempt.tests?.title ?? "Test"}
      expired={attempt.status === "expired"}
      total={attempt.total_questions}
      correct={attempt.correct_count}
      incorrect={attempt.incorrect_count}
      skipped={attempt.skipped_count}
      items={items}
      unavailable={unavailable}
    />
  );
}
