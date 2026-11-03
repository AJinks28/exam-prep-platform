import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import type { Database } from "@/types/database";

// Every subject and chapter, including inactive ones (an admin may still be
// finishing content in a hidden chapter). Needs a user client of an admin: the
// admin RLS policies let it read inactive rows.
export async function loadCatalogOptions(supabase: SupabaseClient<Database>) {
  // Paged: past 1,000 rows PostgREST stops without saying so, and a chapter missing
  // here would be "unknown" to an import and absent from the question form.
  const [subjects, chapters] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("subjects")
        .select("id, name, is_active")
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

  return {
    subjects: subjects.map((s) => ({
      id: s.id,
      name: s.name,
      isActive: s.is_active,
    })),
    chapters: chapters.map((c) => ({
      id: c.id,
      subjectId: c.subject_id,
      name: c.name,
      isActive: c.is_active,
    })),
  };
}
