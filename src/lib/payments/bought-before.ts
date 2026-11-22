import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Whether this person (a normalised email, not just this account) already has the plan
// (DEC-74). The admin client, because the function reads other accounts' emails and is
// closed to users; every caller has authorised the student first. null means the database
// could not be asked, and the caller decides what that means (`purchaseRefusal`).
export async function boughtBySamePerson(
  userId: string,
  planId: string,
): Promise<boolean | null> {
  const { data, error } = await createAdminClient().rpc(
    "plan_bought_by_same_person",
    { p_user_id: userId, p_plan_id: planId },
  );
  if (error) {
    console.error("[payments:one-per-student]", error.code ?? "unknown");
    return null;
  }
  return data === true;
}
