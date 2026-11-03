"use server";

import type { ActionResult } from "@/lib/action-result";
import { loadCatalogOptions } from "@/lib/admin/catalog-options";
import { loadExistingStems } from "@/lib/admin/existing-stems";
import { fail } from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { readTable } from "@/lib/import/file";
import { MAX_FILE_BYTES, MAX_LISTED_ISSUES } from "@/lib/import/limits";
import {
  referencedChapterIds,
  validateTable,
  type RowIssue,
  type ValidationResult,
} from "@/lib/import/rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ImportPreview = {
  total: number;
  valid: number;
  invalid: number;
  // The first problems (the rest are only counted in issueCount).
  issues: RowIssue[];
  issueCount: number;
  ignoredColumns: string[];
  published: number;
  draft: number;
  sample: { row: number; subject: string; chapter: string; question: string }[];
};

export type ImportOutcome = { imported: number; skipped: number };

type Prepared =
  | { ok: false; error: string }
  | {
      ok: true;
      adminId: string;
      result: ValidationResult;
      names: { subjects: Map<string, string>; chapters: Map<string, string> };
    };

// The whole pipeline, shared by the preview and the import. The import does it again
// from the file instead of trusting what the preview showed: the browser sends the
// file twice, the server never keeps or believes an earlier result.
async function prepare(formData: FormData): Promise<Prepared> {
  const admin = await requireAdmin();

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, error: "Choose a file first." };
  }
  if (file.size === 0) return { ok: false, error: "The file is empty." };
  // Checked on the declared size before the bytes are read into memory.
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, error: "The file is larger than 5 MB." };
  }

  const read = await readTable(new Uint8Array(await file.arrayBuffer()));
  if (!read.ok) return { ok: false, error: read.error };

  const supabase = await createClient();
  const catalog = await loadCatalogOptions(supabase);
  const existing = await loadExistingStems(supabase, [
    ...referencedChapterIds(read.table, catalog),
  ]);

  const result = validateTable(read.table, catalog, existing);
  if (result.headerError) return { ok: false, error: result.headerError };
  if (result.total === 0) {
    return { ok: false, error: "There are no questions below the first row." };
  }

  return {
    ok: true,
    adminId: admin.id,
    result,
    names: {
      subjects: new Map(catalog.subjects.map((s) => [s.id, s.name])),
      chapters: new Map(catalog.chapters.map((c) => [c.id, c.name])),
    },
  };
}

// Step 1: read the file and say what would happen. Nothing is stored.
export async function previewImport(
  formData: FormData,
): Promise<ActionResult<ImportPreview>> {
  const prepared = await prepare(formData);
  if (!prepared.ok) return { ok: false, error: prepared.error };
  const { result, names } = prepared;

  return {
    ok: true,
    data: {
      total: result.total,
      valid: result.valid.length,
      invalid: result.invalidRows,
      issues: result.issues.slice(0, MAX_LISTED_ISSUES),
      issueCount: result.issues.length,
      ignoredColumns: result.ignoredColumns,
      published: result.valid.filter((row) => row.status === "published")
        .length,
      draft: result.valid.filter((row) => row.status === "draft").length,
      sample: result.valid.slice(0, 5).map((row) => ({
        row: row.row,
        subject: names.subjects.get(row.subjectId) ?? "",
        chapter: names.chapters.get(row.chapterId) ?? "",
        question:
          row.stem.length > 90 ? `${row.stem.slice(0, 90)}...` : row.stem,
      })),
    },
  };
}

// Step 2: import the valid rows, all in one transaction (migration 6). Rows with
// problems are skipped and reported; nothing is partly imported.
export async function confirmImport(
  formData: FormData,
): Promise<ActionResult<ImportOutcome>> {
  const prepared = await prepare(formData);
  if (!prepared.ok) return { ok: false, error: prepared.error };
  const { result, adminId } = prepared;

  // The admin confirmed a number from the preview. If the file or the stored
  // questions changed in between, show the preview again instead of importing
  // something the admin has not seen.
  const expected = Number(formData.get("expectedValid"));
  if (!Number.isInteger(expected) || expected !== result.valid.length) {
    return {
      ok: false,
      error:
        "The result changed since the preview (the file or the stored questions are different). Choose the file again and check it.",
    };
  }
  if (result.valid.length === 0) {
    return { ok: false, error: "There are no valid questions to import." };
  }

  // The admin client bypasses RLS and is the only way to write answer keys; it is
  // used only after requireAdmin() (in prepare) has passed.
  const { data, error } = await createAdminClient().rpc(
    "admin_import_questions",
    {
      p_created_by: adminId,
      p_rows: result.valid.map((row) => ({
        subject_id: row.subjectId,
        chapter_id: row.chapterId,
        stem: row.stem,
        options: row.options,
        difficulty: row.difficulty,
        status: row.status,
        correct_option: row.correct,
        explanation: row.explanation,
      })),
    },
  );

  if (error) {
    // The composite foreign key: a subject or chapter was deleted, or the chapter no
    // longer belongs to the subject, after the file was checked.
    if (error.code === "23503") {
      return {
        ok: false,
        error:
          "A subject or chapter changed while the file was importing. Nothing was imported. Choose the file again and check it.",
      };
    }
    // Another import stored one of these questions between the check and the insert:
    // the function refuses the whole batch (migration 8).
    if (error.code === "23505") {
      return {
        ok: false,
        error:
          "Some of these questions were added while the file was importing, so nothing was imported. Choose the file again and check it.",
      };
    }
    return fail("question-import", error);
  }

  return { ok: true, data: { imported: data, skipped: result.invalidRows } };
}
