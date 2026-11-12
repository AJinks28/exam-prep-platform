// Where a signed-in user lands when they were not heading anywhere in particular: an admin
// has no student dashboard (no plan, no numbers), their home is the console.
export function homePath(role: "student" | "admin"): string {
  return role === "admin" ? "/admin" : "/dashboard";
}

// Only same-site relative paths may be used as a post-login or post-confirm
// destination. Anything else (absolute URLs, "//host", "/\host") could send a
// user to an attacker's site after they log in.
export function safeNextPath(
  value: string | null | undefined,
  fallback = "/dashboard",
): string {
  // Browsers treat a backslash like a slash, so "/\host" means "//host".
  if (!value || !value.startsWith("/") || value.includes("\\")) return fallback;
  try {
    const base = "http://localhost";
    const url = new URL(value, base);
    if (url.origin !== base) return fallback;
    const path = url.pathname + url.search;
    // Dot segments are resolved, so "/.//host" becomes "//host", which is
    // protocol-relative. Check the normalised result, not just the input.
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
      return fallback;
    }
    // /auth/* are action endpoints (confirm, signout), never a place to land. Without
    // this, /login?next=/auth/signout would sign a user out right after login.
    if (path === "/auth" || path.startsWith("/auth/")) return fallback;
    return path;
  } catch {
    return fallback;
  }
}
