import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Closes the student's tests whose time ran out (judged on what was saved) and
// returns the database's clock in milliseconds. Pages call it before showing tests
// or an attempt, so a test whose browser was closed is finished the next time the
// student looks: there is no background job. The user id comes from requireUser().
export async function finaliseExpiredAttempts(userId: string): Promise<number> {
  const { data, error } = await createAdminClient().rpc(
    "finalise_expired_attempts",
    { p_user_id: userId },
  );
  if (error) throw new Error(`finalise failed: ${error.code}`);
  return new Date(data).getTime();
}
