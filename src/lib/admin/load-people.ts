import "server-only";
import { exportSchema } from "@/lib/admin/students-csv";
import {
  PAGE_SIZE,
  studentPageSchema,
  subscriptionPageSchema,
  type PlanStateFilter,
  type SubscriptionFilter,
} from "@/lib/admin/people-list";
import { createAdminClient } from "@/lib/supabase/admin";

// The admin lists (W4-05): one page of people at a time from a server-only SQL function
// (migration 14). Read with the admin client, so every caller must have passed
// requireAdmin() first: the pages do, as the first thing they run.

type StudentQuery = {
  q?: string;
  state?: string;
  college?: string;
  plan?: PlanStateFilter;
};

export async function loadStudents(params: StudentQuery & { page: number }) {
  const { data, error } = await createAdminClient().rpc("admin_list_students", {
    p_search: params.q,
    p_limit: PAGE_SIZE,
    p_offset: (params.page - 1) * PAGE_SIZE,
    p_state: params.state,
    p_college: params.college,
    p_plan_state: params.plan,
  });
  if (error) throw new Error(`student list failed: ${error.code}`);
  const parsed = studentPageSchema.safeParse(data);
  if (!parsed.success) throw new Error("student list has an unexpected shape");
  return parsed.data;
}

export async function loadSubscriptions(params: {
  filter: SubscriptionFilter;
  page: number;
}) {
  const { data, error } = await createAdminClient().rpc(
    "admin_list_subscriptions",
    {
      p_filter: params.filter,
      p_limit: PAGE_SIZE,
      p_offset: (params.page - 1) * PAGE_SIZE,
    },
  );
  if (error) throw new Error(`subscription list failed: ${error.code}`);
  const parsed = subscriptionPageSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error("subscription list has an unexpected shape");
  }
  return parsed.data;
}

// Every student that matches, for the file an admin downloads (migration 19). The function
// writes the log row of the download in the same call, naming this admin: the caller has
// passed requireAdmin() and gives that admin's id.
export async function exportStudents(adminId: string, params: StudentQuery) {
  const { data, error } = await createAdminClient().rpc(
    "admin_export_students",
    {
      p_admin_id: adminId,
      p_search: params.q,
      p_state: params.state,
      p_college: params.college,
      p_plan_state: params.plan,
    },
  );
  if (error) throw new Error(`student export failed: ${error.code}`);
  const parsed = exportSchema.safeParse(data);
  if (!parsed.success)
    throw new Error("student export has an unexpected shape");
  return parsed.data;
}
