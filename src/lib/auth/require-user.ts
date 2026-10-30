import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { checkDevice, touchDeviceSession } from "@/lib/auth/device";
import { isLastSeenStale } from "@/lib/auth/device-token";
import { createClient } from "@/lib/supabase/server";

type CurrentUser = {
  id: string;
  email: string | null;
  fullName: string;
  role: "student" | "admin";
};

// What the request's token says, plus the profile behind it. Cached per request.
//   anonymous: no valid token
//   orphan:    a valid token but no profile (user deleted while the token lives)
//   user:      the normal case
// A failed profile lookup throws, so a database problem is an error page, never
// a silent sign-out and never a redirect loop.
const loadSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) return { kind: "anonymous" } as const;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", claims.sub)
    .maybeSingle();
  if (error) throw new Error(`profile lookup failed: ${error.code}`);
  if (!profile) return { kind: "orphan" } as const;

  const user: CurrentUser = {
    id: claims.sub,
    email: claims.email ?? null,
    fullName: profile.full_name,
    role: profile.role,
  };
  return { kind: "user", user } as const;
});

// For display only (the homepage header). It never throws: if the lookup fails
// the visitor just sees the logged-out header, and the page keeps working.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  try {
    const session = await loadSession();
    return session.kind === "user" ? session.user : null;
  } catch (e) {
    console.error("[auth:current-user]", e instanceof Error ? e.message : e);
    return null;
  }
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
  const session = await loadSession();
  if (session.kind === "anonymous") redirect("/login");
  // /auth/signout decides what is wrong with this session and cleans it up. Going
  // to /login instead would loop: the proxy sends signed-in visitors away from it.
  if (session.kind === "orphan") redirect("/auth/signout");

  const { user } = session;
  // Admins are exempt from the lock (DEC-13).
  if (user.role === "student" && !(await verifyDevice(user.id))) {
    redirect("/auth/signout");
  }
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard");
  return user;
}
