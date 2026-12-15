"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  done,
  fail,
  GENERIC_ERROR,
  invalid,
  INVALID_FIELDS,
  type Result,
} from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { readFields } from "@/lib/validation/auth";
import { idSchema } from "@/lib/validation/catalog";
import { questionFieldNames, questionSchema } from "@/lib/validation/questions";
import type { Database } from "@/types/database";

type Difficulty = Database["public"]["Enums"]["difficulty"];

// Whether the chosen subject is the previous-year subject (DEC-81). Its questions have
// no difficulty; the database enforces the rule (a trigger), this only decides which
// way the form is read. Null when the lookup failed.
async function isPreviousYearSubject(
  subjectId: string | undefined,
): Promise<boolean | null> {
  const id = idSchema.safeParse(subjectId);
  if (!id.success) return false;
  const { data, error } = await (
    await createClient()
  )
    .from("subjects")
    .select("is_previous_year")
    .eq("id", id.data)
    .maybeSingle();
  if (error) {
    console.error("[action:question-subject]", error.code);
    return null;
  }
  return data?.is_previous_year === true;
}

// A question and its answer key are written by one SQL function in one
// transaction (migration 5). The answer key has no user-level access, so that
// call uses the admin client: it runs only after requireAdmin() has passed, and
// the function itself is executable by service_role only. Questions with no
// answer key cannot exist.
async function save(formData: FormData, id: string | null): Promise<Result> {
  const admin = await requireAdmin();

  const fields = readFields(formData, questionFieldNames);
  const paper = await isPreviousYearSubject(fields.subjectId);
  if (paper === null) return { ok: false, error: GENERIC_ERROR };
  if (paper && (fields.difficulty ?? "") !== "") {
    return {
      ok: false,
      error: INVALID_FIELDS,
      fieldErrors: {
        difficulty: ["A question of a previous year paper has no difficulty."],
      },
    };
  }

  // Every other rule is the same for both kinds, so a paper's question is checked
  // with a stand-in difficulty that is never stored.
  const parsed = questionSchema.safeParse(
    paper ? { ...fields, difficulty: "medium" } : fields,
  );
  if (!parsed.success) return invalid(parsed.error);
  const question = parsed.data;

  const { error } = await createAdminClient().rpc("admin_save_question", {
    p_subject_id: question.subjectId,
    p_chapter_id: question.chapterId,
    p_stem: question.stem,
    p_options: question.options,
    // The function takes a null difficulty; the generated types do not say so.
    p_difficulty: (paper ? null : question.difficulty) as Difficulty,
    p_status: question.status,
    p_correct_option: question.correct,
    p_explanation: question.explanation,
    p_created_by: admin.id,
    ...(id ? { p_id: id } : {}),
  });

  if (error) {
    // The composite foreign key: the chapter has to belong to the subject.
    if (error.code === "23503") {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: {
          chapterId: ["This chapter does not belong to the chosen subject."],
        },
      };
    }
    // The trigger that keeps the two kinds of question apart (migrations 25 and 26):
    // a new question in a paper, or a question moved into or out of the papers.
    if (error.code === "PY001") {
      return {
        ok: false,
        error:
          "A previous year paper is loaded as a whole by the developer: a question cannot be added to one here, or moved into or out of one.",
      };
    }
    // Raised by the function when the question id no longer exists.
    if (error.code === "P0002") {
      return { ok: false, error: "This question no longer exists." };
    }
    return fail("question-save", error);
  }
  return done;
}

export async function createQuestion(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  const result = await save(formData, null);
  if (!result.ok) return result;
  redirect("/admin/questions");
}

export async function updateQuestion(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  // Authorise before touching anything, including the id check.
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };

  const result = await save(formData, id.data);
  if (result.ok) refresh();
  return result;
}

// Students' attempts keep a reference to the questions they were given
// (attempt_questions has no cascade), so a question that has been practiced
// cannot be deleted: set it to draft instead. Bookmarks, reports and the answer
// key go with the question.
export async function deleteQuestion(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { error } = await supabase.from("questions").delete().eq("id", id.data);
  if (error) {
    if (error.code === "23503") {
      return {
        ok: false,
        error:
          "Students have already practiced this question, so it cannot be deleted. Set it to draft instead.",
      };
    }
    return fail("question-delete", error);
  }

  redirect("/admin/questions");
}
