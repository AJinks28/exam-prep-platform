import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/types/database";
import { assertProjectGuard, requireEnv } from "./env";

export type Admin = SupabaseClient<Database>;

// The service-role client: it bypasses RLS, so the tests can build and inspect what a
// student cannot. Only for setup, clean-up and checking the database; the pages are
// always driven as a real user.
export function adminClient(): Admin {
  assertProjectGuard();
  return createClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SECRET_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

// Everything the suite makes carries one of these, so a crashed run can be swept.
export const EMAIL_PREFIX = "e2e-";
export const EMAIL_DOMAIN = "@example.test";
export const NAME_PREFIX = "E2E ";
