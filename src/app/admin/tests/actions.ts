"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { countMatchingQuestions } from "@/lib/admin/test-matching";
import { publishBlockedMessage, type TestScope } from "@/lib/admin/test-rules";
import {
  done,
  fail,
  GENERIC_ERROR,
  invalid,
  INVALID_FIELDS,
  type Result,
} from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { readFields } from "@/lib/validation/auth";
import { idSchema } from "@/lib/validation/catalog";
import {
  testFieldNames,
  testSchema,
  testScopeSchema,
} from "@/lib/validation/tests";

// Every action here starts with requireAdmin() (a layout alone is not enough) and
// then uses the user client, so the admin-only RLS policies are a second layer.
// There is no delete: the database grants none on tests, a test is unpublished.

type Client = Awaited<ReturnType<typeof createClient>>;

const PAPER_NOT_EDITABLE =
  "Previous year papers are set up by the developer. Publish or unpublish them from the list of tests.";

// A test can go live only when enough published questions match it. Checked on
// every save of a published test and on every publish, and again when a student
// starts it. A failed count refuses the publish: an unchecked test must not go live.
async function publishError(
  supabase: Client,
  scope: TestScope,
  needed: number,
): Promise<string | null> {
  try {
    const matching = await countMatchingQuestions(supabase, scope);
    return publishBlockedMessage(matching ?? 0, needed);
  } catch (error) {
    console.error("[action:test-count]", (error as Error).message);
    return GENERIC_ERROR;
  }
}

async function save(formData: FormData, id: string | null): Promise<Result> {
  const admin = await requireAdmin();

  const parsed = testSchema.safeParse(readFields(formData, testFieldNames));
  if (!parsed.success) return invalid(parsed.error);
  const test = parsed.data;

  const supabase = await createClient();

  // A previous year paper has its own length and time, which this form would
  // overwrite with the pattern's (DEC-81): it is never created or saved here.
  if (test.subjectId) {
    const { data: subject, error } = await supabase
      .from("subjects")
      .select("is_previous_year")
      .eq("id", test.subjectId)
      .maybeSingle();
    if (error) return fail("test-subject", error);
    if (subject?.is_previous_year) {
      return { ok: false, error: PAPER_NOT_EDITABLE };
    }
  }

  // The tests table does not tie the chapter to the subject, so check it here.
  if (test.testType === "chapter") {
    const { data: chapter, error } = await supabase
      .from("chapters")
      .select("id")
      .eq("id", test.chapterId ?? "")
      .eq("subject_id", test.subjectId ?? "")
      .maybeSingle();
    if (error) return fail("test-chapter", error);
    if (!chapter) {
      return {
        ok: false,
        error: INVALID_FIELDS,
        fieldErrors: {
          chapterId: ["This chapter does not belong to the chosen subject."],
        },
      };
    }
  }

  if (test.isPublished) {
    const message = await publishError(supabase, test, test.questionCount);
    if (message) {
      return {
        ok: false,
        error: INVALID_FIELDS,
        fieldErrors: { status: [message] },
      };
    }
  }

  const row = {
    title: test.title,
    description: test.description,
    test_type: test.testType,
    subject_id: test.subjectId,
    chapter_id: test.chapterId,
    duration_minutes: test.durationMinutes,
    question_count: test.questionCount,
    difficulty: test.difficulty,
    is_published: test.isPublished,
  };

  if (id) {
    const { data, error } = await supabase
      .from("tests")
      .update(row)
      .eq("id", id)
      // Never a student's own test (DEC-82).
      .is("owner_id", null)
      .select("id");
    if (error) return saveFailure("test-update", error);
    if (data.length === 0) return { ok: false, error: "Test not found." };
    return done;
  }

  const { error } = await supabase
    .from("tests")
    .insert({ ...row, created_by: admin.id });
  if (error) return saveFailure("test-create", error);
  return done;
}

// 23503: a subject or chapter deleted in another tab leaves a dangling id.
function saveFailure(
  action: string,
  error: { code?: string },
): ActionResult<never> {
  if (error.code === "23503") {
    return {
      ok: false,
      error: "The chosen subject or chapter no longer exists.",
    };
  }
  return fail(action, error);
}

export async function createTest(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  const result = await save(formData, null);
  if (!result.ok) return result;
  redirect("/admin/tests");
}

export async function updateTest(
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

// Publish or unpublish from the list. Publishing re-checks the matching count with
// the saved scope.
export async function setTestPublished(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const fields = z
    .object({
      id: idSchema,
      publish: z.enum(["true", "false"]).transform((v) => v === "true"),
    })
    .safeParse(readFields(formData, ["id", "publish"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  if (fields.data.publish) {
    const { data: test, error } = await supabase
      .from("tests")
      .select("test_type, subject_id, chapter_id, difficulty, question_count")
      .eq("id", fields.data.id)
      .is("owner_id", null)
      .maybeSingle();
    if (error) return fail("test-publish", error);
    if (!test) return { ok: false, error: "Test not found." };

    const message = await publishError(
      supabase,
      {
        testType: test.test_type,
        subjectId: test.subject_id,
        chapterId: test.chapter_id,
        difficulty: test.difficulty,
      },
      test.question_count,
    );
    if (message) return { ok: false, error: message };
  }

  const { data, error } = await supabase
    .from("tests")
    .update({ is_published: fields.data.publish })
    .eq("id", fields.data.id)
    .is("owner_id", null)
    .select("id");
  if (error) return fail("test-publish", error);
  if (data.length === 0) return { ok: false, error: "Test not found." };

  refresh();
  return done;
}

// The live count on the form, before anything is saved. Read-only.
export async function previewMatchingCount(
  input: unknown,
): Promise<ActionResult<{ count: number | null }>> {
  await requireAdmin();
  const scope = testScopeSchema.safeParse(input);
  if (!scope.success) return { ok: true, data: { count: null } };

  try {
    const count = await countMatchingQuestions(
      await createClient(),
      scope.data,
    );
    return { ok: true, data: { count } };
  } catch (error) {
    console.error("[action:test-preview]", (error as Error).message);
    return { ok: false, error: GENERIC_ERROR };
  }
}
