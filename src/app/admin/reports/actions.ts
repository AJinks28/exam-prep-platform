"use server";

import { refresh } from "next/cache";
import { done, fail, GENERIC_ERROR, type Result } from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { readFields } from "@/lib/validation/auth";
import { reportDecisionSchema } from "@/lib/validation/reports";

// Starts with requireAdmin() (a layout alone is not enough) and uses the user client,
// so the admin-only policy question_reports_admin_all is a second layer.

// Resolve or dismiss an open report. Only an open report changes: pressing the button
// twice, or in two tabs, leaves the first decision in place and says so.
export async function setReportStatus(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  const admin = await requireAdmin();
  const fields = reportDecisionSchema.safeParse(
    readFields(formData, ["id", "decision"]),
  );
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("question_reports")
    .update({
      status: fields.data.decision,
      resolved_by: admin.id,
      resolved_at: new Date().toISOString(),
    })
    .eq("id", fields.data.id)
    .eq("status", "open")
    .select("id");
  if (error) return fail("report-status", error);

  // Nothing changed: someone else got there first. No refresh, so the message stays
  // next to the button that was pressed (the row would vanish with a refresh).
  if (data.length === 0) {
    return { ok: false, error: "This report was already handled." };
  }
  refresh();
  return done;
}
