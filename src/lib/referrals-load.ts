import "server-only";
import {
  REFERRAL_LIST_LIMIT,
  referralRowSchema,
  referralSummarySchema,
  type ReferralRow,
} from "@/lib/referrals";
import { createAdminClient } from "@/lib/supabase/admin";

// Both are server-only SQL functions read with the admin client (DEC-83), so the caller
// must have passed requireAdmin() or requireUser() first and, for the summary, pass the
// session's own user id. The answers are checked on arrival: a function that changed
// shape is an error to fix, not an empty page.

export async function loadReferrals(): Promise<ReferralRow[]> {
  const { data, error } = await createAdminClient().rpc("admin_referrals", {
    p_limit: REFERRAL_LIST_LIMIT,
  });
  if (error) throw new Error(`referrals failed: ${error.code}`);
  const parsed = referralRowSchema.array().safeParse(data);
  if (!parsed.success) throw new Error("referrals have an unexpected shape");
  return parsed.data;
}

export async function loadReferralSummary(userId: string) {
  const { data, error } = await createAdminClient().rpc("referral_summary", {
    p_user_id: userId,
  });
  if (error) throw new Error(`referral summary failed: ${error.code}`);
  const parsed = referralSummarySchema.safeParse(data);
  if (!parsed.success) {
    throw new Error("the referral summary has an unexpected shape");
  }
  return parsed.data;
}
