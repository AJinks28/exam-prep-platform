import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { checkDevice, touchDeviceSession } from "@/lib/auth/device";
import { isLastSeenStale } from "@/lib/auth/device-token";
import { createClient } from "@/lib/supabase/server";

// The current user from the verified token (getClaims, never getSession) plus
// their profile. Cached per request, so calling it from a page, a layout and a
// component costs one lookup.
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", claims.sub)
    .maybeSingle();
  // The signup trigger guarantees a profile. Without one, treat as logged out.
  if (!profile) return null;

  return {
    id: claims.sub,
    email: claims.email ?? null,
    fullName: profile.full_name,
    role: profile.role,
  };
});

// Single-device lock (section 10.3, DEC-27): the browser's dsid cookie must
// match the student's one active device row. This check, not token expiry, is
// what makes the lock immediate. Cached per request.
const verifyDevice = cache(async (userId: string) => {
  const device = await checkDevice(userId);
  if (device.matches && isLastSeenStale(device.lastSeenAt)) {
    // After the response is sent, so it never slows the page.
    after(() => touchDeviceSession(userId));
  }
  return device.matches;
});

// Every protected page and server action starts with this (section 9). The proxy
// only does a cheap first check; this is the real one. Layouts do not re-run on
// navigation, so do not rely on a layout alone.
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // Admins are exempt from the lock (DEC-13).
  if (user.role === "student" && !(await verifyDevice(user.id))) {
    // Cookies cannot be changed while a page renders, so a route handler signs
    // this browser out and shows the message.
    redirect("/auth/signout?reason=other-device");
  }
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard");
  return user;
}
