import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { clearDeviceCookie } from "@/lib/auth/device";
import { createClient } from "@/lib/supabase/server";

// Where requireUser() sends a browser whose device cookie no longer matches
// (another device logged in, or the cookie is gone). It must sign out LOCALLY:
// the default scope is global and would also end the session of the device that
// just took over.
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason");

  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  await clearDeviceCookie();

  redirect(reason === "other-device" ? "/login?reason=other-device" : "/login");
}
