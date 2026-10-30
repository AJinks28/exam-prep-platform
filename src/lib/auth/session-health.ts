// The decisions behind requireUser(), /auth/signout and logout, as pure functions so
// they can be unit tested. These are exactly the places where the redirect loop, the
// displaced-device logout and the healthy-session sign-out bugs lived.

export type Role = "student" | "admin";

export type SessionHealth = "healthy" | "no-profile" | "other-device";

// What /auth/signout finds. Anything but "healthy" gets cleaned up; a healthy session
// is left alone so a link on another site cannot log a user out.
export function classifySession(
  profile: { role: Role } | null,
  deviceMatches: boolean,
): SessionHealth {
  if (!profile) return "no-profile";
  if (profile.role === "admin") return "healthy"; // admins are exempt from the lock
  return deviceMatches ? "healthy" : "other-device";
}

export type SessionSnapshot =
  | { kind: "anonymous" }
  | { kind: "orphan" } // valid token, no profile (user deleted while the token lives)
  | { kind: "user"; role: Role };

// Where requireUser() sends the visitor, or null to let the request through. An orphan
// goes to /auth/signout and never straight to /login: the proxy sends signed-in
// visitors away from /login, which is the loop this prevents.
export function guardRedirect(
  session: SessionSnapshot,
  deviceMatches: boolean,
): string | null {
  switch (session.kind) {
    case "anonymous":
      return "/login";
    case "orphan":
      return "/auth/signout";
    case "user":
      return session.role === "student" && !deviceMatches
        ? "/auth/signout"
        : null;
  }
}

// Logout releases the single-device lock only if this browser owns it. A device that
// was already replaced must not revoke the new device's row when its user logs out.
export async function releaseLockIfOwner(
  userId: string,
  deps: {
    checkDevice: (userId: string) => Promise<{ matches: boolean }>;
    revoke: (userId: string) => Promise<void>;
  },
): Promise<boolean> {
  if (!(await deps.checkDevice(userId)).matches) return false;
  await deps.revoke(userId);
  return true;
}
