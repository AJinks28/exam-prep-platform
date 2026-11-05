import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { matchFilters, type TestScope } from "@/lib/admin/test-rules";
import type { Database } from "@/types/database";

// How many questions a test could draw from: published, in an active subject and
// chapter, inside the test's scope. The same rule start_practice_attempt applies,
// counted in the database (head request, no rows travel). Null while the scope is
// incomplete. Needs an admin's user client; the count is only a guide, the real
// check runs again when a student starts the test.
export async function countMatchingQuestions(
  supabase: SupabaseClient<Database>,
  scope: TestScope,
): Promise<number | null> {
  const filters = matchFilters(scope);
  if (!filters) return null;

  let query = supabase
    .from("questions")
    .select("id, subjects!inner(is_active), chapters!inner(is_active)", {
      count: "exact",
      head: true,
    })
    .eq("status", "published")
    .eq("subjects.is_active", true)
    .eq("chapters.is_active", true);
  if (filters.subjectId) query = query.eq("subject_id", filters.subjectId);
  if (filters.chapterId) query = query.eq("chapter_id", filters.chapterId);
  if (filters.difficulty) query = query.eq("difficulty", filters.difficulty);

  const { count, error } = await query;
  if (error) throw new Error(`matching count failed: ${error.code}`);
  return count ?? 0;
}
