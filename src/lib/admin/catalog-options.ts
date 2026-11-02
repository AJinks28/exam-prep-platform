import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

// Every subject and chapter, including inactive ones (an admin may still be
// finishing content in a hidden chapter). Needs a user client of an admin: the
// admin RLS policies let it read inactive rows.
export async function loadCatalogOptions(supabase: SupabaseClient<Database>) {
  const [subjects, chapters] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name, is_active")
      .order("display_order")
      .order("created_at")
      .order("id"),
    supabase
      .from("chapters")
      .select("id, subject_id, name, is_active")
      .order("display_order")
      .order("created_at")
      .order("id"),
  ]);
  if (subjects.error) {
    throw new Error(`subjects lookup failed: ${subjects.error.code}`);
  }
  if (chapters.error) {
    throw new Error(`chapters lookup failed: ${chapters.error.code}`);
  }

  return {
    subjects: subjects.data.map((s) => ({
      id: s.id,
      name: s.name,
      isActive: s.is_active,
    })),
    chapters: chapters.data.map((c) => ({
      id: c.id,
      subjectId: c.subject_id,
      name: c.name,
      isActive: c.is_active,
    })),
  };
}
