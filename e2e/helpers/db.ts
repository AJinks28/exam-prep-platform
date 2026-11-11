import type { Admin } from "./admin";

function fail(
  what: string,
  error: { code?: string; message?: string } | null,
): never {
  throw new Error(`${what}: ${error?.code ?? error?.message ?? "failed"}`);
}

// What a student did, from the database: the rows a student cannot read in full.
export async function latestAttempt(admin: Admin, userId: string) {
  const { data, error } = await admin
    .from("attempts")
    .select(
      "id, mode, status, deadline_at, correct_count, incorrect_count, skipped_count, total_questions",
    )
    .eq("user_id", userId)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail("reading the latest attempt", error);
  return data;
}

export async function attemptRows(admin: Admin, attemptId: string) {
  const { data, error } = await admin
    .from("attempt_questions")
    .select(
      "question_id, position, selected_option, marked_for_review, is_correct",
    )
    .eq("attempt_id", attemptId)
    .order("position");
  if (error) fail("reading the attempt's answers", error);
  return data;
}

export async function openReports(admin: Admin, userId: string) {
  const { data, error } = await admin
    .from("question_reports")
    .select("id, question_id, reason, status")
    .eq("user_id", userId)
    .eq("status", "open");
  if (error) fail("reading reports", error);
  return data;
}

export async function bookmarkCount(admin: Admin, userId: string) {
  const { count, error } = await admin
    .from("bookmarks")
    .select("question_id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error) fail("counting bookmarks", error);
  return count ?? 0;
}

// Back to a student with a plan and nothing done, between tests that share one login.
export async function resetActivity(admin: Admin, userId: string) {
  for (const table of ["attempts", "bookmarks", "question_reports"] as const) {
    const { error } = await admin.from(table).delete().eq("user_id", userId);
    if (error) fail(`clearing ${table}`, error);
  }
}
