import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Database } from "@/types/database";

// Admin client: secret key, BYPASSES RLS. Only for trusted server code such as
// revealing answers after submission, activating subscriptions, and writing
// attempts. Never import this from a Client Component, and always authorise
// the caller (requireUser / requireAdmin) before using it.
export function createAdminClient() {
  return createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
