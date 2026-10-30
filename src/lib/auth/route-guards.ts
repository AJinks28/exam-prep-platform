// Which paths the proxy treats as signed-in only, and which signed-in visitors it
// sends away. Pure functions so the matching can be unit tested.

// Student and admin areas (section 7). Logged-out visitors are sent to /login.
export const PROTECTED_PREFIXES = [
  "/dashboard",
  "/practice",
  "/tests",
  "/attempts",
  "/results",
  "/bookmarks",
  "/subscribe",
  "/account",
  "/admin",
] as const;

// /reset-password is left out on purpose: the recovery link signs the user in
// first, so a logged-in visitor must be able to reach it.
export const AUTH_PAGES = ["/login", "/register", "/forgot-password"] as const;

// A prefix matches the path itself and anything below it, but not a sibling that
// merely starts with the same letters ("/administrator" is not "/admin").
export function matchesPrefix(
  pathname: string,
  prefixes: readonly string[],
): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export const isProtectedPath = (pathname: string) =>
  matchesPrefix(pathname, PROTECTED_PREFIXES);

export const isAuthPage = (pathname: string) =>
  matchesPrefix(pathname, AUTH_PAGES);
