import { redirect } from "next/navigation";
import { checkDevice, clearDeviceCookie } from "@/lib/auth/device";
import { classifySession } from "@/lib/auth/session-health";
import { createClient } from "@/lib/supabase/server";

// Where requireUser() sends a browser whose session is not usable. A GET changes
// state here, so the route first checks that the session really is broken. A
// link on another site pointing at it does nothing to a healthy session.
//   no session            -> /login
//   valid student device  -> /dashboard (nothing to do)
//   admin                 -> /dashboard (admins have no device lock)
//   no profile            -> sign out, /login
//   device mismatch       -> sign out, /login with the other-device message
// Sign-out is LOCAL: the default scope is global and would also end the session
// of the device that just took over.
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", claims.sub)
    .maybeSingle();
  if (error) throw new Error(`profile lookup failed: ${error.code}`);

  // Only students have a device to compare.
  const deviceMatches =
    profile?.role === "student"
      ? (await checkDevice(claims.sub)).matches
      : true;
  const outcome = classifySession(profile, deviceMatches);

  if (outcome === "healthy") redirect("/dashboard");

  await supabase.auth.signOut({ scope: "local" });
  await clearDeviceCookie();
  redirect(
    outcome === "other-device" ? "/login?reason=other-device" : "/login",
  );
}
