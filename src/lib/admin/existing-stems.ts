import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeName, type ExistingStems } from "@/lib/import/rows";
import type { Database } from "@/types/database";

// PostgREST returns at most this many rows per request, so the lookup pages.
const PAGE = 1000;

// The stored question texts of the given chapters, normalised, so an import can
// refuse a question that is already there. Needs an admin's user client: the admin
// RLS policy lets it read draft questions too.
export async function loadExistingStems(
  supabase: SupabaseClient<Database>,
  chapterIds: readonly string[],
): Promise<ExistingStems> {
  const stems = new Map<string, Set<string>>();
  if (chapterIds.length === 0) return stems;

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("questions")
      .select("chapter_id, stem")
      .in("chapter_id", [...chapterIds])
      .order("id")
      .range(from, from + PAGE - 1);
    if (error)
      throw new Error(`existing questions lookup failed: ${error.code}`);

    for (const row of data) {
      const set = stems.get(row.chapter_id) ?? new Set<string>();
      set.add(normalizeName(row.stem));
      stems.set(row.chapter_id, set);
    }
    if (data.length < PAGE) break;
  }
  return stems;
}
