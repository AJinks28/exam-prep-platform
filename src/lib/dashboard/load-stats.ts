import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { dashboardStatsSchema } from "@/lib/dashboard/stats";

// The dashboard numbers for one student, from the database function (migration 10).
// The user id comes from requireUser(), never from the request. The admin client is
// needed because the function reads the judged answers and the question bank, which a
// student's own client cannot (and a student whose plan ended must still see them).
export async function loadDashboardStats(userId: string) {
  const { data, error } = await createAdminClient().rpc(
    "student_dashboard_stats",
    { p_user_id: userId },
  );
  if (error) throw new Error(`dashboard lookup failed: ${error.code}`);
  return dashboardStatsSchema.parse(data);
}
