"use server";

import { refresh } from "next/cache";
import { mobileChange } from "@/lib/admin/people-list";
import { done, fail, INVALID_FIELDS, type Result } from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { readFields } from "@/lib/validation/auth";
import { idSchema } from "@/lib/validation/catalog";

const MOBILE_HELP =
  "Enter a valid 10-digit Indian mobile number, or leave it empty to release the number.";

// Changes or releases a student's mobile number (OQ-18, DEC-64). requireAdmin() first (a
// layout alone is not enough); the admin client is needed because the profile column is
// the student's own to edit, and the SQL function only touches a student's row. What is
// logged: the kind of change and the two ids, never a number.
export async function changeMobile(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  const admin = await requireAdmin();
  const fields = readFields(formData, ["id", "mobile"]);
  const id = idSchema.safeParse(fields.id);
  if (!id.success) return { ok: false, error: "That student was not found." };

  const change = mobileChange(fields.mobile);
  if (change.kind === "invalid") {
    return {
      ok: false,
      error: INVALID_FIELDS,
      fieldErrors: { mobile: [MOBILE_HELP] },
    };
  }

  const { error } = await createAdminClient().rpc("admin_set_mobile", {
    p_user_id: id.data,
    // The generated type has no null for a text argument without a default; null is how
    // the function is told to release the number.
    p_mobile: (change.kind === "set" ? change.mobile : null) as string,
  });
  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        error: INVALID_FIELDS,
        fieldErrors: {
          mobile: [
            "Another account already has this number. Release it there first.",
          ],
        },
      };
    }
    if (error.code === "23514") {
      return {
        ok: false,
        error: INVALID_FIELDS,
        fieldErrors: { mobile: [MOBILE_HELP] },
      };
    }
    if (error.code === "P0002") {
      return { ok: false, error: "That student was not found." };
    }
    return fail("mobile-change", error);
  }

  console.info(
    "[admin:mobile]",
    change.kind === "set" ? "reassigned" : "released",
    `admin=${admin.id}`,
    `student=${id.data}`,
  );
  refresh();
  return done;
}
