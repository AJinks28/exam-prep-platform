"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { fail } from "@/lib/admin/results";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";
import { saveAnswerSchema, submitTestSchema } from "@/lib/validation/attempts";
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
      return {
        ok: false,
        code: "in_progress",
        error:
          "You already have a test in progress. Finish it before starting another.",
      };
    }
    return fail("test-start", error);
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
