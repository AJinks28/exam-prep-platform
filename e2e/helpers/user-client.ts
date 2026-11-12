import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/types/database";
import { requireEnv } from "./env";
import type { TestUser } from "./users";

// The user's own client: the publishable key and the user's own session, so the database
// answers as it does to a student's browser (RLS applies). The admin client bypasses RLS
// and cannot show what a student can or cannot read.
export async function signInClient(
  user: Pick<TestUser, "email" | "password">,
): Promise<SupabaseClient<Database>> {
  const client = createClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error } = await client.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error) throw new Error(`signing in the user client: ${error.code}`);
  return client;
}
