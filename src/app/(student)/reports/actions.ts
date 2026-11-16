"use server";

import type { ActionResult } from "@/lib/action-result";
import { fail, invalid } from "@/lib/admin/results";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { reportQuestionSchema } from "@/lib/validation/reports";
import { userLimits } from "@/lib/security/user-limits";

// A student reports a question through their own client: the policy
// question_reports_insert_own (RLS) makes the row theirs and forces status 'open'.
// No admin client. The user id comes from the signed-in session, never the request.

export async function reportQuestion(input: {
  questionId: string;
  reason: string;
}): Promise<ActionResult> {
  const user = await requireUser();
  // Every report counts, valid or not (DEC-71, RISK-23a).
  if (!userLimits.reportAllowed(user.id)) {
    return {
      ok: false,
      error:
        "You have sent a lot of reports. Please wait a while before sending more.",
    };
  }
  const parsed = reportQuestionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { error } = await (
    await createClient()
  )
    .from("question_reports")
    .insert({
      user_id: user.id,
      question_id: parsed.data.questionId,
      reason: parsed.data.reason,
    });

  if (error) {
    // question_reports_one_open_per_user_question: this question is already reported
    // by this student and not yet handled. Not a failure the student can fix.
    if (error.code === "23505") {
      return {
        ok: false,
        code: "already_reported",
        error: "You have already reported this question. We will look at it.",
      };
    }
    // The question was deleted since the page was built.
    if (error.code === "23503") {
      return { ok: false, error: "This question is no longer available." };
    }
    return fail("report-question", error);
  }
  return { ok: true, data: undefined };
}
