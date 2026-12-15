"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  classifyUniqueViolation,
  moveId,
  orderUpdates,
  slugify,
} from "@/lib/admin/catalog";
import {
  done,
  fail,
  GENERIC_ERROR,
  invalid,
  type Result,
} from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import {
  activeSchema,
  chapterSchema,
  directionSchema,
  idSchema,
  subjectSchema,
} from "@/lib/validation/catalog";
import { readFields } from "@/lib/validation/auth";

// Every action here starts with requireAdmin() (a layout alone is not enough) and
// then uses the user client, so the admin-only RLS policies are a second layer.
// No admin client: nothing in these tables needs to bypass RLS.

function conflict(
  action: string,
  error: { code?: string; message?: string },
  what: "subject" | "chapter",
): Result {
  const kind = classifyUniqueViolation(error);
  if (kind === "name") {
    return {
      ok: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: {
        name: [
          what === "subject"
            ? "A subject with this name already exists."
            : "This subject already has a chapter with this name.",
        ],
      },
    };
  }
  if (kind === "slug") {
    return {
      ok: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: {
        // An exact duplicate also lands here: Postgres reports the slug rule first.
        name: [
          "A subject with this name or a very similar one already exists.",
        ],
      },
    };
  }
  return fail(action, error);
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

export async function createSubject(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const parsed = subjectSchema.safeParse(
    readFields(formData, ["name", "description"]),
  );
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data: last, error: lastError } = await supabase
    .from("subjects")
    .select("display_order")
    .order("display_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastError) return fail("subject-create", lastError);

  const { error } = await supabase.from("subjects").insert({
    name: parsed.data.name,
    slug: slugify(parsed.data.name),
    description: parsed.data.description,
    display_order: (last?.display_order ?? 0) + 1,
  });
  if (error) return conflict("subject-create", error, "subject");

  refresh();
  return done;
}

// The slug is set when the subject is created and never changes, so a rename
// cannot break a link built from it.
export async function updateSubject(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };
  const parsed = subjectSchema.safeParse(
    readFields(formData, ["name", "description"]),
  );
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subjects")
    .update({
      name: parsed.data.name,
      description: parsed.data.description,
    })
    .eq("id", id.data)
    .select("id");
  if (error) return conflict("subject-update", error, "subject");
  if (data.length === 0) return { ok: false, error: "Subject not found." };

  refresh();
  return done;
}

export async function setSubjectActive(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const fields = z
    .object({ id: idSchema, active: activeSchema })
    .safeParse(readFields(formData, ["id", "active"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subjects")
    .update({ is_active: fields.data.active })
    .eq("id", fields.data.id)
    .select("id");
  if (error) return fail("subject-active", error);
  if (data.length === 0) return { ok: false, error: "Subject not found." };

  refresh();
  return done;
}

export async function moveSubject(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const fields = z
    .object({ id: idSchema, direction: directionSchema })
    .safeParse(readFields(formData, ["id", "direction"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("subjects")
    .select("id, display_order")
    .order("display_order")
    .order("created_at")
    .order("id");
  if (error) return fail("subject-move", error);

  const next = moveId(
    rows.map((row) => row.id),
    fields.data.id,
    fields.data.direction,
  );
  if (!next) return done;

  // One write per changed row. A failure part-way leaves a tie at worst, and the
  // next move renumbers it.
  for (const row of orderUpdates(rows, next)) {
    const { error: updateError } = await supabase
      .from("subjects")
      .update({ display_order: row.display_order })
      .eq("id", row.id);
    if (updateError) return fail("subject-move", updateError);
  }

  refresh();
  return done;
}

// The database refuses (23503) while chapters, questions or tests still point at
// the subject; the admin is told to deactivate instead (section 13).
export async function deleteSubject(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { error } = await supabase.from("subjects").delete().eq("id", id.data);
  if (error) {
    if (error.code === "23503") {
      return {
        ok: false,
        error:
          "This subject still has chapters, questions or tests, so it cannot be deleted. Deactivate it instead.",
      };
    }
    return fail("subject-delete", error);
  }

  // Deleting a row that is already gone (another tab) is fine: the goal is met.
  // The delete button lives on the subject's own page, which no longer exists.
  redirect("/admin/subjects");
}

// ---------------------------------------------------------------------------
// Chapters
// ---------------------------------------------------------------------------

export async function createChapter(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const subjectId = idSchema.safeParse(formData.get("subjectId"));
  if (!subjectId.success) return { ok: false, error: GENERIC_ERROR };
  const parsed = chapterSchema.safeParse(readFields(formData, ["name"]));
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data: last, error: lastError } = await supabase
    .from("chapters")
    .select("display_order")
    .eq("subject_id", subjectId.data)
    .order("display_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastError) return fail("chapter-create", lastError);

  const { error } = await supabase.from("chapters").insert({
    subject_id: subjectId.data,
    name: parsed.data.name,
    display_order: (last?.display_order ?? 0) + 1,
  });
  if (error) {
    // A subject deleted in another tab leaves a dangling id.
    if (error.code === "23503") {
      return { ok: false, error: "This subject no longer exists." };
    }
    return conflict("chapter-create", error, "chapter");
  }

  refresh();
  return done;
}

export async function updateChapter(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };
  const parsed = chapterSchema.safeParse(readFields(formData, ["name"]));
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chapters")
    .update({ name: parsed.data.name })
    .eq("id", id.data)
    .select("id");
  if (error) return conflict("chapter-update", error, "chapter");
  if (data.length === 0) return { ok: false, error: "Chapter not found." };

  refresh();
  return done;
}

export async function setChapterActive(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const fields = z
    .object({ id: idSchema, active: activeSchema })
    .safeParse(readFields(formData, ["id", "active"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chapters")
    .update({ is_active: fields.data.active })
    .eq("id", fields.data.id)
    .select("id");
  if (error) return fail("chapter-active", error);
  if (data.length === 0) return { ok: false, error: "Chapter not found." };

  refresh();
  return done;
}

// Marks a chapter free or paid (DEC-87, migration 31): a student without a plan can
// practise a free chapter and, when it is a chapter of the previous year papers, take its
// paper. The database functions and the read policy enforce it; this is only the switch.
export async function setChapterFree(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const fields = z
    .object({ id: idSchema, free: activeSchema })
    .safeParse(readFields(formData, ["id", "free"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chapters")
    .update({ is_free: fields.data.free })
    .eq("id", fields.data.id)
    .select("id");
  if (error) return fail("chapter-free", error);
  if (data.length === 0) return { ok: false, error: "Chapter not found." };

  refresh();
  return done;
}

export async function moveChapter(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const fields = z
    .object({ id: idSchema, subjectId: idSchema, direction: directionSchema })
    .safeParse(readFields(formData, ["id", "subjectId", "direction"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("chapters")
    .select("id, display_order")
    .eq("subject_id", fields.data.subjectId)
    .order("display_order")
    .order("created_at")
    .order("id");
  if (error) return fail("chapter-move", error);

  const next = moveId(
    rows.map((row) => row.id),
    fields.data.id,
    fields.data.direction,
  );
  if (!next) return done;

  for (const row of orderUpdates(rows, next)) {
    const { error: updateError } = await supabase
      .from("chapters")
      .update({ display_order: row.display_order })
      .eq("id", row.id);
    if (updateError) return fail("chapter-move", updateError);
  }

  refresh();
  return done;
}

export async function deleteChapter(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { error } = await supabase.from("chapters").delete().eq("id", id.data);
  if (error) {
    if (error.code === "23503") {
      return {
        ok: false,
        error:
          "This chapter still has questions or tests, so it cannot be deleted. Deactivate it instead.",
      };
    }
    return fail("chapter-delete", error);
  }

  refresh();
  return done;
}
