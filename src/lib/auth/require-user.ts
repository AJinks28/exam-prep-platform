import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import {
  checkDevice,
  clearDeviceCookie,
  touchDeviceSession,
} from "@/lib/auth/device";
import { isLastSeenStale } from "@/lib/auth/device-token";
import {
  brokenSessionKind,
  guardRedirect,
  loginUrlAfterCleanup,
} from "@/lib/auth/session-health";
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
    // Next signals "this page is dynamic" (and redirects) by throwing. Let those
    // through; only real failures are swallowed.
    unstable_rethrow(e);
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

// Next.js puts this header on the request of every Server Action.
async function isServerAction() {
  return (await headers()).has("next-action");
}

// Signs the broken session out here, which only works where cookies can be written (a
// Server Action or a route handler, not a render). false when it could not be done.
async function endBrokenSessionHere() {
  try {
    // signOut returns an error (it does not throw) when the network or Supabase fails, and
    // then leaves the cookies in place: that is a failed clean-up, not a finished one.
    const { error } = await (
      await createClient()
    ).auth.signOut({
      scope: "local",
    });
    if (error) {
      console.error("[auth:end-session]", error.message);
      return false;
    }
    await clearDeviceCookie();
    return true;
  } catch (e) {
    unstable_rethrow(e);
    console.error("[auth:end-session]", e instanceof Error ? e.message : e);
    return false;
  }
}

// Every protected page and server action starts with this (section 9). The proxy
// only does a cheap first check; this is the real one. Layouts do not re-run on
// navigation, so do not rely on a layout alone.
export async function requireUser() {
  const session = await loadSession();

  // The device check only applies to students, so only they cost a query.
  const deviceMatches =
    session.kind === "user" && session.user.role === "student"
      ? await verifyDevice(session.user.id)
      : true;

  const snapshot =
    session.kind === "user"
      ? ({ kind: "user", role: session.user.role } as const)
      : ({ kind: session.kind } as const);
  const to = guardRedirect(snapshot, deviceMatches);
  if (to) {
    // A page sends a broken session to /auth/signout, which cleans up and redirects on.
    // Inside a Server Action that does not work: the client follows a redirect to a
    // route handler badly (the address stays on the route, and a login form posted from
    // there gets a 405). So the action cleans up here and goes straight to /login.
    const broken = brokenSessionKind(snapshot, deviceMatches);
    if (broken && (await isServerAction()) && (await endBrokenSessionHere())) {
      redirect(loginUrlAfterCleanup(broken));
    }
    redirect(to);
  }

  // guardRedirect lets only a signed-in user through.
  if (session.kind !== "user") throw new Error("unreachable: no user");
  return session.user;
}

// For route handlers that answer JSON (the payment routes): the same checks as
// requireUser(), including the single-device lock, but a visitor who fails them gets
// null and the handler answers 401. A redirect is no answer for fetch(), and a route
// handler cannot sign a broken session out here without a response to carry the
// cookies, so the client sends the visitor to /login on a 401 and the next page
// request cleans the session up.
export async function getApiUser(): Promise<CurrentUser | null> {
  const session = await loadSession();
  const deviceMatches =
    session.kind === "user" && session.user.role === "student"
      ? await verifyDevice(session.user.id)
      : true;
  const snapshot =
    session.kind === "user"
      ? ({ kind: "user", role: session.user.role } as const)
      : ({ kind: session.kind } as const);
  if (guardRedirect(snapshot, deviceMatches)) return null;
  return session.kind === "user" ? session.user : null;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard");
  return user;
}
