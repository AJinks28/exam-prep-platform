"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { done, fail, GENERIC_ERROR, type Result } from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { REFERRAL_CAP } from "@/lib/referrals";
import { createAdminClient } from "@/lib/supabase/admin";
import { readFields } from "@/lib/validation/auth";
import { idSchema } from "@/lib/validation/catalog";

// The admin's mark that the cashback for one referred student was paid (DEC-83), or its
// removal. The money itself is paid by hand, outside the platform: this is the record.
// Starts with requireAdmin(); the SQL function is service_role only and checks again that
// the referral counts (the friend has paid and is within the cap).
export async function setReferralCashback(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  const admin = await requireAdmin();
  const fields = z
    .object({
      studentId: idSchema,
      paid: z.enum(["true", "false"]).transform((v) => v === "true"),
    })
    .safeParse(readFields(formData, ["studentId", "paid"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const { error } = await createAdminClient().rpc(
    "admin_set_referral_cashback",
    {
      p_student_id: fields.data.studentId,
      p_admin_id: admin.id,
      p_paid: fields.data.paid,
      p_cap: REFERRAL_CAP,
    },
  );
  if (error) {
    if (error.code === "P0002") {
      return { ok: false, error: "This referral no longer exists." };
    }
    if (error.code === "22023") {
      return {
        ok: false,
        error:
          "This referral does not count: the student has no paid plan now, or it is past the limit.",
      };
    }
    return fail("referral-cashback", error);
  }
  refresh();
  return done;
}
