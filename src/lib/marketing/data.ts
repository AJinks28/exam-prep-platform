import "server-only";
import { createClient } from "@/lib/supabase/server";

// Public homepage data. Both tables allow anyone to read active rows (section 9),
// so these work for visitors and logged-in users alike. A failed query returns
// failed: true so the page can show an error state instead of looking empty.

export async function getActiveSubjects() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subjects")
    .select("id, name, slug, description")
    .eq("is_active", true)
    // The previous-year subject holds papers, not a subject to study (DEC-81).
    .eq("is_previous_year", false)
    .order("display_order")
    .order("name");
  if (error) console.error("[home:subjects]", error.code ?? "unknown");
  return { subjects: data ?? [], failed: Boolean(error) };
}

export async function getActivePlans() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("plans")
    .select(
      "id, name, description, price_paise, duration_days, one_per_student",
    )
    .eq("is_active", true)
    .order("display_order")
    .order("price_paise");
  if (error) console.error("[home:plans]", error.code ?? "unknown");
  return { plans: data ?? [], failed: Boolean(error) };
}
