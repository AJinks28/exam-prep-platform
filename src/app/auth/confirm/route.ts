import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { safeNextPath } from "@/lib/auth/redirect";
import { createClient } from "@/lib/supabase/server";

// Target of the links in the verification and password-reset emails (section 10.1).
// Only the two link types we send are accepted.
const querySchema = z.object({
  token_hash: z.string().min(1),
  type: z.enum(["email", "recovery"]),
  next: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  if (!parsed.success) redirect("/login?error=invalid-link");
  const { token_hash, type, next } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash });
  if (error) {
    console.error(
      "[auth:confirm]",
      error.code ?? "unknown",
      error.status ?? "",
    );
    redirect("/login?error=link-expired");
  }

  if (type === "recovery") {
    // The link signed the user in so they can set a new password.
    redirect(safeNextPath(next, "/reset-password"));
  }

  // Signup confirmation also signs the user in. Sign out so they log in normally,
  // which is where the single-device lock is set up (W1-07).
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?verified=1");
}
