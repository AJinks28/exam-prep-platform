import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OWN_TEST_WINDOW_MS } from "@/lib/tests/own";
import type { Database } from "@/types/database";

// How many tests of their own the student has made in the window the daily limit counts
// over (DEC-82), for the line the Tests page shows. Read with the student's own client:
// the policy shows a student their own tests. The database counts again, on its own
// clock, when a test is made; this is only what the page says.
export async function countOwnTestsMade(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<number> {
  const since = new Date(Date.now() - OWN_TEST_WINDOW_MS).toISOString();
  const { count, error } = await supabase
    .from("tests")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", userId)
    .gt("created_at", since);
  if (error) throw new Error(`own tests lookup failed: ${error.code}`);
  return count ?? 0;
}
