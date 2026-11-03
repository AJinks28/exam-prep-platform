"use server";

import type { ActionResult } from "@/lib/action-result";
import { fail } from "@/lib/admin/results";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { bookmarkInputSchema } from "@/lib/validation/practice";

// Bookmarks are the student's own rows, so this uses the student's own client and
// leaves the work to RLS (own rows only, section 9); the id is also set from the
// session here, never taken from the request.
export async function setBookmark(input: {
  questionId: string;
  saved: boolean;
}): Promise<ActionResult<{ saved: boolean }>> {
  const user = await requireUser();
  const parsed = bookmarkInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "That question could not be bookmarked." };
  }
  const { questionId, saved } = parsed.data;
  const supabase = await createClient();

  if (saved) {
    // "Ignore duplicates" makes a second press harmless instead of an error.
    const { error } = await supabase
      .from("bookmarks")
      .upsert(
        { user_id: user.id, question_id: questionId },
        { onConflict: "user_id,question_id", ignoreDuplicates: true },
      );
    if (error) {
      // The foreign key: the question was deleted.
      if (error.code === "23503") {
        return { ok: false, error: "This question is no longer available." };
      }
      return fail("bookmark-add", error);
    }
  } else {
    const { error } = await supabase
      .from("bookmarks")
      .delete()
      .eq("user_id", user.id)
      .eq("question_id", questionId);
    if (error) return fail("bookmark-remove", error);
  }

  return { ok: true, data: { saved } };
}
