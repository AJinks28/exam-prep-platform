import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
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

// Every protected page and server action starts with this (section 9). The proxy
// only does a cheap first check; this is the real one. Layouts do not re-run on
// navigation, so do not rely on a layout alone.
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // W1-07: for students, verify the device session cookie here (DEC-27).
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard");
  return user;
}
