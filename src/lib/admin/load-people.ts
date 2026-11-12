import "server-only";
import {
  PAGE_SIZE,
  studentPageSchema,
  subscriptionPageSchema,
  type SubscriptionFilter,
} from "@/lib/admin/people-list";
import { createAdminClient } from "@/lib/supabase/admin";

// The admin lists (W4-05): one page of people at a time from a server-only SQL function
// (migration 14). Read with the admin client, so every caller must have passed
// requireAdmin() first: the pages do, as the first thing they run.

export async function loadStudents(params: { q?: string; page: number }) {
  const { data, error } = await createAdminClient().rpc("admin_list_students", {
    p_search: params.q,
    p_limit: PAGE_SIZE,
    p_offset: (params.page - 1) * PAGE_SIZE,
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
