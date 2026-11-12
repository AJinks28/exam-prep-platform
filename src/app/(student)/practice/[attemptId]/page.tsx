import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import type { Reveal } from "@/app/(student)/practice/actions";
import { PracticeSession } from "@/components/practice/practice-session";
import {
  PracticeSummary,
  type SummaryItem,
} from "@/components/practice/practice-summary";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { attemptIdSchema } from "@/lib/validation/practice";
import { optionKeys } from "@/lib/validation/questions";

export const metadata: Metadata = { title: "Practice" };

const storedOptions = z.array(
  z.object({ key: z.enum(optionKeys), text: z.string() }),
);

export default async function PracticeSessionPage(
  props: PageProps<"/practice/[attemptId]">,
) {
  const user = await requireUser();
  const parsedId = attemptIdSchema.safeParse((await props.params).attemptId);
  if (!parsedId.success) notFound();

  const supabase = await createClient();
  const { data: attempt, error } = await supabase
    .from("attempts")
    .select(
      "id, user_id, mode, status, total_questions, correct_count, incorrect_count, skipped_count",
    )
    .eq("id", parsedId.data)
    .maybeSingle();
  if (error) throw new Error(`attempt lookup failed: ${error.code}`);
  // RLS already limits this to the student's own rows. The ownership check is
  // repeated here because the admin client (which bypasses RLS) is used below.
  if (!attempt || attempt.user_id !== user.id || attempt.mode !== "practice") {
    notFound();
  }

  const { data: rows, error: rowsError } = await supabase
    .from("attempt_questions")
    .select("question_id, position, selected_option")
    .eq("attempt_id", attempt.id)
    .order("position");
  if (rowsError) throw new Error(`session lookup failed: ${rowsError.code}`);

  // Explicit columns: never the answer key. Students can only read published
  // questions of active content, and only while their plan is active.
  const { data: questionRows, error: questionsError } = await supabase
    .from("questions")
    .select("id, stem, options, difficulty")
    .in(
      "id",
      rows.map((row) => row.question_id),
    );
  if (questionsError) {
    throw new Error(`questions lookup failed: ${questionsError.code}`);
  }
  const questionById = new Map(questionRows.map((q) => [q.id, q]));

  // Which of these questions the student has bookmarked. RLS lets an admin read
  // everyone's bookmarks, so the user is named here too.
  const { data: bookmarkRows, error: bookmarksError } = await supabase
    .from("bookmarks")
    .select("question_id")
    .eq("user_id", user.id)
    .in(
      "question_id",
      questionRows.map((q) => q.id),
    );
  if (bookmarksError) {
    throw new Error(`bookmarks lookup failed: ${bookmarksError.code}`);
  }
  const bookmarked = new Set(bookmarkRows.map((b) => b.question_id));

  // Questions the student already has an open report on (their own rows).
  const { data: reportRows, error: reportsError } = await supabase
    .from("question_reports")
    .select("question_id")
    .eq("user_id", user.id)
    .eq("status", "open")
    .in(
      "question_id",
      questionRows.map((q) => q.id),
    );
  if (reportsError) {
    throw new Error(`reports lookup failed: ${reportsError.code}`);
  }
  const reported = new Set(reportRows.map((r) => r.question_id));

  // The key of the questions this student has ANSWERED, and only those (AC-TEST-07).
  // Read with the admin client, after the ownership check above.
  // Only those the student can read as a question: without an active plan RLS returns no
  // question rows, and the key must not travel in the page's data for questions that are
  // not shown (the client component keeps whatever it is given).
  const answeredIds = rows
    .filter(
      (row) =>
        row.selected_option !== null && questionById.has(row.question_id),
    )
    .map((row) => row.question_id);
  const reveals: Record<string, Reveal> = {};
  if (answeredIds.length > 0) {
    const admin = createAdminClient();
    const [judged, keys] = await Promise.all([
      admin
        .from("attempt_questions")
        .select("question_id, selected_option, is_correct")
        .eq("attempt_id", attempt.id)
        .in("question_id", answeredIds),
      admin
        .from("question_solutions")
        .select("question_id, correct_option, explanation")
        .in("question_id", answeredIds),
    ]);
    if (judged.error || keys.error) {
      throw new Error(
        `answer lookup failed: ${judged.error?.code ?? keys.error?.code}`,
      );
    }
    const keyById = new Map(keys.data.map((k) => [k.question_id, k]));
    for (const row of judged.data) {
      const key = keyById.get(row.question_id);
      if (!key || row.selected_option === null) continue;
      reveals[row.question_id] = {
        selected: row.selected_option,
        isCorrect: row.is_correct === true,
        correctOption: key.correct_option,
        explanation: key.explanation,
      };
    }
  }

  const items: SummaryItem[] = [];
  for (const row of rows) {
    const question = questionById.get(row.question_id);
    if (!question) continue;
    const options = storedOptions.safeParse(question.options);
    if (!options.success) throw new Error("question options are malformed");
    items.push({
      id: question.id,
      position: row.position,
      stem: question.stem,
      difficulty: question.difficulty,
      options: options.data,
      reveal: reveals[question.id] ?? null,
      bookmarked: bookmarked.has(question.id),
      reported: reported.has(question.id),
    });
  }
  const unavailable = rows.length - items.length;

  if (attempt.status === "in_progress") {
    return (
      <PracticeSession
        attemptId={attempt.id}
        questions={items.map((item) => ({
          id: item.id,
          stem: item.stem,
          difficulty: item.difficulty,
          options: item.options,
        }))}
        initialReveals={reveals}
        unavailable={unavailable}
        initialBookmarks={[...bookmarked]}
        initialReported={[...reported]}
      />
    );
  }

  return (
    <PracticeSummary
      total={attempt.total_questions}
      correct={attempt.correct_count}
      incorrect={attempt.incorrect_count}
      skipped={attempt.skipped_count}
      items={items}
      unavailable={unavailable}
    />
  );
}
