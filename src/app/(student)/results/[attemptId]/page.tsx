import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { TestResults } from "@/components/tests/test-results";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { inChunks } from "@/lib/supabase/in-chunks";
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
  // result instead of sending the student back into a test that is over. The plan is
  // read at the same time (R2-01 C); it is used only further down.
  const supabase = await createClient();
  const [, subscribedResult] = await Promise.all([
    finaliseExpiredAttempts(user.id),
    supabase.rpc("current_user_has_active_subscription"),
  ]);

  const { data: attempt, error } = await supabase
    .from("attempts")
    .select(
      "id, status, total_questions, correct_count, incorrect_count, skipped_count, tests(title), chapters(is_free, is_active)",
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

  // The review (question text, the student's answers, the key and the explanations) needs
  // an active plan, like practice and bookmarks (DEC-61). The counts are the student's own
  // numbers and stay. Decided before anything of the review is read with the admin client.
  const { data: subscribed, error: subscribedError } = subscribedResult;
  if (subscribedError) {
    throw new Error(`subscription lookup failed: ${subscribedError.code}`);
  }
  // A free paper is free to review as well (DEC-87): the attempt's chapter is free.
  const freeChapter =
    attempt.chapters?.is_free === true && attempt.chapters.is_active === true;
  if (!subscribed && !freeChapter) {
    return (
      <TestResults
        title={attempt.tests?.title ?? "Test"}
        expired={attempt.status === "expired"}
        total={attempt.total_questions}
        correct={attempt.correct_count}
        incorrect={attempt.incorrect_count}
        skipped={attempt.skipped_count}
        items={[]}
        unavailable={0}
        reviewHidden
      />
    );
  }

  // The student's judged answers and the answer key are not readable by students:
  // the admin client, after the ownership, status and subscription checks above.
  const admin = createAdminClient();
  const { data: rows, error: rowsError } = await admin
    .from("attempt_questions")
    .select(
      "question_id, position, selected_option, marked_for_review, is_correct",
    )
    .eq("attempt_id", attempt.id);
  if (rowsError) throw new Error(`result lookup failed: ${rowsError.code}`);
  const questionIds = rows.map((row) => row.question_id);

  // In groups of ids: 200 ids in one filter would make a URL of about 8,000
  // characters (see in-chunks.ts).
  const [questionRows, keys, bookmarkRows, reportRows] = await Promise.all([
    inChunks(questionIds, (group) =>
      admin
        .from("questions")
        .select("id, stem, options, difficulty")
        .in("id", group),
    ),
    inChunks(questionIds, (group) =>
      admin
        .from("question_solutions")
        .select("question_id, correct_option, explanation")
        .in("question_id", group),
    ),
    // The student's own bookmarks. RLS lets an admin read everyone's, so the user is
    // named here too.
    inChunks(questionIds, (group) =>
      supabase
        .from("bookmarks")
        .select("question_id")
        .eq("user_id", user.id)
        .in("question_id", group),
    ),
    // Questions the student has an open report on (their own rows; named for the
    // same reason as the bookmarks).
    inChunks(questionIds, (group) =>
      supabase
        .from("question_reports")
        .select("question_id")
        .eq("user_id", user.id)
        .eq("status", "open")
        .in("question_id", group),
    ),
  ]);

  const questions = questionRows.map((question) => {
    const options = storedOptions.safeParse(question.options);
    if (!options.success) throw new Error("question options are malformed");
    return { ...question, options: options.data };
  });
  const { items, unavailable } = buildReview({
    rows,
    questions,
    keys,
    bookmarked: new Set(bookmarkRows.map((b) => b.question_id)),
    reported: new Set(reportRows.map((r) => r.question_id)),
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
