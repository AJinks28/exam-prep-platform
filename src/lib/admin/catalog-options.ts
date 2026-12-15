import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import type { Database } from "@/types/database";

// Every subject and chapter, including inactive ones (an admin may still be
// finishing content in a hidden chapter). Needs a user client of an admin: the
// admin RLS policies let it read inactive rows.
//
// The previous-year subject and its chapters (DEC-81) are left out unless asked for:
// its questions are loaded as whole papers, so the question form, the test form and
// the upload must not offer it. "only" is for editing a question that is in a paper,
// which cannot leave it; "include" is for the filters of the question list.
export async function loadCatalogOptions(
  supabase: SupabaseClient<Database>,
  previousYear: "exclude" | "only" | "include" = "exclude",
) {
  // Paged: past 1,000 rows PostgREST stops without saying so, and a chapter missing
  // here would be "unknown" to an import and absent from the question form.
  const [subjects, chapters] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("subjects")
        .select("id, name, is_active, is_previous_year")
        .order("display_order")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("chapters")
        .select("id, subject_id, name, is_active")
        .order("display_order")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
  ]);

  const wanted = subjects.filter(
    (s) =>
      previousYear === "include" ||
      s.is_previous_year === (previousYear === "only"),
  );
  const wantedIds = new Set(wanted.map((s) => s.id));

  return {
    subjects: wanted.map((s) => ({
      id: s.id,
      name: s.name,
      isActive: s.is_active,
    })),
    chapters: chapters
      .filter((c) => wantedIds.has(c.subject_id))
      .map((c) => ({
        id: c.id,
        subjectId: c.subject_id,
        name: c.name,
        isActive: c.is_active,
      })),
  };
}
