"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { fail } from "@/lib/admin/results";
import { countMatchingQuestions } from "@/lib/admin/test-matching";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";
import { GPAT } from "@/lib/tests/gpat";
import {
  OWN_TEST_DAILY_LIMIT,
  ownTestsLeftText,
  ownTestTitle,
  tooFewQuestionsMessage,
} from "@/lib/tests/own";
import { readFields } from "@/lib/validation/auth";
import {
  ownTestSchema,
  saveAnswerSchema,
  submitTestSchema,
} from "@/lib/validation/attempts";
import { idSchema } from "@/lib/validation/catalog";

// Students cannot write attempts or read the answer key, so these actions use the
// admin client (it bypasses RLS). Every one starts with requireUser(), and the user
// id given to the database comes from the signed-in session, never from the
// request: the SQL functions (migration 9) check ownership again. Nothing here
// returns a correct option or an explanation: a test is judged only when it ends.

const NO_SUBSCRIPTION = "Tests need an active subscription.";
const NOT_FOUND = "This test was not found.";
const ATTEMPT_NOT_FOUND = "This attempt was not found.";

export type SaveOutcome = "saved" | "closed" | "late";

// Creates the attempt and goes to it; only returns when something is wrong.
export async function startTest(testId: string): Promise<ActionResult<never>> {
  const user = await requireUser();
  const id = idSchema.safeParse(testId);
  if (!id.success) return { ok: false, error: NOT_FOUND };

  const { data, error } = await createAdminClient().rpc("start_test_attempt", {
    p_user_id: user.id,
    p_test_id: id.data,
  });

  if (error) {
    if (error.code === "42501") return { ok: false, error: NO_SUBSCRIPTION };
    if (error.code === "P0002") return { ok: false, error: NOT_FOUND };
    // The questions that match changed since the test was published.
    if (error.code === "P0001") {
      return {
        ok: false,
        error:
          "This test cannot be started right now because it does not have enough questions yet.",
      };
    }
    // one_active_test_attempt: one test at a time.
    if (error.code === "23505") {
      return { ok: false, code: "in_progress", error: IN_PROGRESS };
    }
    return fail("test-start", error);
  }

  redirect(`/attempts/${data}`);
}

const IN_PROGRESS =
  "You already have a test in progress. Finish it before starting another.";
const BAD_CHOICE =
  "That subject or chapter cannot be used. Choose again and try once more.";

// A student's own test (DEC-82): makes the test and its one attempt and goes to it;
// only returns when something is wrong. The names in the title are read with the
// student's own client, so a subject or chapter the student cannot see is refused here;
// the database function checks the scope, the plan and the daily limit again.
export async function startOwnTest(
  formData: FormData,
): Promise<ActionResult<never>> {
  const user = await requireUser();
  const parsed = ownTestSchema.safeParse(
    readFields(formData, ["subjectId", "chapterId", "difficulty"]),
  );
  if (!parsed.success) return { ok: false, error: BAD_CHOICE };
  const { subjectId, chapterId, difficulty } = parsed.data;
  // A chapter is chosen inside a subject on the form.
  if (chapterId && !subjectId) return { ok: false, error: BAD_CHOICE };

  const supabase = await createClient();
  let subjectName: string | null = null;
  let chapterName: string | null = null;
  if (subjectId) {
    const { data, error } = await supabase
      .from("subjects")
      .select("name")
      .eq("id", subjectId)
      .eq("is_previous_year", false)
      .maybeSingle();
    if (error) return fail("own-test-subject", error);
    if (!data) return { ok: false, error: BAD_CHOICE };
    subjectName = data.name;
  }
  if (chapterId && subjectId) {
    const { data, error } = await supabase
      .from("chapters")
      .select("name")
      .eq("id", chapterId)
      .eq("subject_id", subjectId)
      .maybeSingle();
    if (error) return fail("own-test-chapter", error);
    if (!data) return { ok: false, error: BAD_CHOICE };
    chapterName = data.name;
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("start_own_test", {
    p_user_id: user.id,
    p_title: ownTestTitle({
      subjectName,
      chapterName,
      difficulty: difficulty ?? null,
    }),
    // The function takes null for "not chosen"; the generated types do not say so.
    p_subject_id: (subjectId ?? null) as string,
    p_chapter_id: (chapterId ?? null) as string,
    p_difficulty: (difficulty ?? null) as NonNullable<typeof difficulty>,
    p_question_count: GPAT.questionCount,
    p_minutes: GPAT.durationMinutes,
    p_daily_limit: OWN_TEST_DAILY_LIMIT,
  });

  if (error) {
    if (error.code === "42501") return { ok: false, error: NO_SUBSCRIPTION };
    if (error.code === "OT001") {
      return { ok: false, error: ownTestsLeftText(OWN_TEST_DAILY_LIMIT) };
    }
    if (error.code === "23505") {
      return { ok: false, code: "in_progress", error: IN_PROGRESS };
    }
    if (error.code === "P0002" || error.code === "22023") {
      return { ok: false, error: BAD_CHOICE };
    }
    // Too few questions match: say how many, so the student knows how far off it is.
    if (error.code === "P0001") {
      try {
        const matching = await countMatchingQuestions(admin, {
          testType: chapterId ? "chapter" : subjectId ? "subject" : "mock",
          subjectId: subjectId ?? null,
          chapterId: chapterId ?? null,
          difficulty: difficulty ?? null,
        });
        return {
          ok: false,
          error: tooFewQuestionsMessage(matching ?? 0, GPAT.questionCount),
        };
      } catch (countError) {
        console.error("[action:own-test-count]", (countError as Error).message);
        return {
          ok: false,
          error: `Too few questions match these choices: a test needs ${GPAT.questionCount}. Choose a wider subject, all chapters or any difficulty.`,
        };
      }
    }
    return fail("own-test-start", error);
  }

  redirect(`/attempts/${data}`);
}

// Autosave of one answer and its review mark. 'closed' and 'late' tell the page the
// test is over: it submits (which closes it) and shows the result.
export async function saveAnswer(input: {
  attemptId: string;
  questionId: string;
  selected: string | null;
  marked: boolean;
}): Promise<ActionResult<{ outcome: SaveOutcome }>> {
  const user = await requireUser();
  const parsed = saveAnswerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That answer is not valid." };

  const { data, error } = await createAdminClient().rpc("save_test_answer", {
    p_user_id: user.id,
    p_attempt_id: parsed.data.attemptId,
    p_question_id: parsed.data.questionId,
    // The generated type for a nullable argument is string; null clears the answer.
    p_selected: parsed.data.selected as string,
    p_marked: parsed.data.marked,
  });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: ATTEMPT_NOT_FOUND };
    if (error.code === "22023") {
      return {
        ok: false,
        error: "That is not one of this question's options.",
      };
    }
    return fail("test-save", error);
  }
  if (data !== "saved" && data !== "closed" && data !== "late") {
    return fail("test-save", { code: "unexpected-outcome" });
  }
  return { ok: true, data: { outcome: data } };
}

// Submits with the page's current answers (accepted only while the deadline and the
// grace period have not passed), judges the test and closes it. Safe to call twice.
export async function submitTest(input: {
  attemptId: string;
  answers: { questionId: string; selected: string | null; marked: boolean }[];
}): Promise<
  ActionResult<{
    status: "submitted" | "expired";
    total: number;
    correct: number;
    incorrect: number;
    skipped: number;
  }>
> {
  const user = await requireUser();
  const parsed = submitTestSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Those answers are not valid." };

  const { data, error } = await createAdminClient().rpc("submit_test_attempt", {
    p_user_id: user.id,
    p_attempt_id: parsed.data.attemptId,
    p_answers: parsed.data.answers.map((answer) => ({
      question_id: answer.questionId,
      selected: answer.selected,
      marked: answer.marked,
    })),
  });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: ATTEMPT_NOT_FOUND };
    if (error.code === "22023") {
      // One refused entry must not stop the test being handed in: the page sends
      // it again without answers (what is saved is judged).
      return {
        ok: false,
        code: "invalid_answers",
        error: "Those answers are not valid.",
      };
    }
    return fail("test-submit", error);
  }

  const row = data[0];
  if (!row || row.o_status === "in_progress") {
    return fail("test-submit", { code: "unexpected-status" });
  }
  return {
    ok: true,
    data: {
      status: row.o_status,
      total: row.o_total,
      correct: row.o_correct,
      incorrect: row.o_incorrect,
      skipped: row.o_skipped,
    },
  };
}

// The database's clock, for the page's countdown (the deadline is the database's).
// Also finishes this student's tests whose time ran out, as the pages do.
export async function serverClock(): Promise<ActionResult<{ nowMs: number }>> {
  const user = await requireUser();
  try {
    return {
      ok: true,
      data: { nowMs: await finaliseExpiredAttempts(user.id) },
    };
  } catch (error) {
    return fail("test-clock", { code: (error as Error).message });
  }
}
