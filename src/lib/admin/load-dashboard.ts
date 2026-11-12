import "server-only";
import { adminDashboardSchema } from "@/lib/admin/dashboard";
import { createAdminClient } from "@/lib/supabase/admin";

// The figures of the admin overview (W4-06, DEC-65): one server-only SQL function, read
// with the admin client, so the caller must have passed requireAdmin() first (the page
// does, as the first thing it runs). The answer is checked on arrival: a function that
// changed shape is an error to fix, not a page of zeros.
export async function loadAdminDashboard() {
  const { data, error } = await createAdminClient().rpc(
    "admin_dashboard_stats",
  );
  if (error) throw new Error(`dashboard failed: ${error.code}`);
  const parsed = adminDashboardSchema.safeParse(data);
  if (!parsed.success) throw new Error("dashboard has an unexpected shape");
  return parsed.data;
}
