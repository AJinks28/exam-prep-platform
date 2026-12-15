"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { fail } from "@/lib/admin/results";
import { requireUser } from "@/lib/auth/require-user";
import { PRACTICE_QUESTION_LIMIT } from "@/lib/practice/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { readFields } from "@/lib/validation/auth";
import {
  attemptIdSchema,
  checkAnswerSchema,
  startPracticeSchema,
} from "@/lib/validation/practice";

// Students cannot write attempts or read the answer key, so these actions use the
// admin client (it bypasses RLS). Every one starts with requireUser(), and the user
// id given to the database comes from the signed-in session, never from the request:
// the SQL functions (migration 7) check ownership and the subscription again.

export type Reveal = {
  selected: string;
  isCorrect: boolean;
  correctOption: string;
  explanation: string;
};

const NO_SUBSCRIPTION = "Practice needs an active subscription.";
const NOT_FOUND = "This session was not found, or it is already finished.";

// Creates the session and goes to it; only returns when something is wrong.
export async function startPractice(
  formData: FormData,
): Promise<ActionResult<never>> {
  const user = await requireUser();
  const parsed = startPracticeSchema.safeParse(
    readFields(formData, ["subjectId", "chapterId", "difficulty"]),
  );
  if (!parsed.success) {
    return { ok: false, error: "Choose a subject to practise." };
  }

  const { data, error } = await createAdminClient().rpc(
    "start_practice_attempt",
    {
      p_user_id: user.id,
      // Every question that matches, up to the most a session holds (DEC-84).
      p_count: PRACTICE_QUESTION_LIMIT,
      p_subject_id: parsed.data.subjectId,
      p_chapter_id: parsed.data.chapterId,
      p_difficulty: parsed.data.difficulty,
    },
  );

  if (error) {
    if (error.code === "42501") return { ok: false, error: NO_SUBSCRIPTION };
    if (error.code === "P0002") {
      return {
        ok: false,
        error:
          "No published questions match these choices yet. Try another subject, chapter or difficulty.",
      };
    }
    if (error.code === "22023") {
      return {
        ok: false,
        error:
          "These choices do not fit together. Check the subject and chapter.",
      };
    }
    return fail("practice-start", error);
  }

  redirect(`/practice/${data}`);
}

// Records one answer and returns the key for that question only. The correct option
// and the explanation leave the server here and nowhere earlier.
export async function checkAnswer(input: {
  attemptId: string;
  questionId: string;
  selected: string;
}): Promise<ActionResult<Reveal>> {
  const user = await requireUser();
  const parsed = checkAnswerSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Choose one of the options." };

  const { data, error } = await createAdminClient().rpc(
    "record_practice_answer",
    {
      p_user_id: user.id,
      p_attempt_id: parsed.data.attemptId,
      p_question_id: parsed.data.questionId,
      p_selected: parsed.data.selected,
    },
  );

  if (error) {
    if (error.code === "42501") {
      return {
        ok: false,
        error:
          "Your subscription has ended, so answers can no longer be checked.",
      };
    }
    if (error.code === "P0002") return { ok: false, error: NOT_FOUND };
    if (error.code === "22023") {
      return {
        ok: false,
        error: "That is not one of this question's options.",
      };
    }
    return fail("practice-check", error);
  }

  const row = data[0];
  if (!row) return { ok: false, error: NOT_FOUND };
  return {
    ok: true,
    data: {
      selected: row.o_selected,
      isCorrect: row.o_is_correct,
      correctOption: row.o_correct_option,
      explanation: row.o_explanation,
    },
  };
}

// Closes the session; the page then shows the summary.
export async function finishPractice(attemptId: string): Promise<ActionResult> {
  const user = await requireUser();
  const id = attemptIdSchema.safeParse(attemptId);
  if (!id.success) return { ok: false, error: NOT_FOUND };

  const { error } = await createAdminClient().rpc("finish_practice_attempt", {
    p_user_id: user.id,
    p_attempt_id: id.data,
  });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: NOT_FOUND };
    return fail("practice-finish", error);
  }

  refresh();
  return { ok: true, data: undefined };
}
