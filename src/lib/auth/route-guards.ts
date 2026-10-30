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

// What the proxy does with a request. Cookie-only: no database calls (DEC-27).
export type ProxyAction =
  "redirect-to-login" | "redirect-to-dashboard" | "continue";

export function proxyAction(input: {
  signedIn: boolean;
  pathname: string;
  // A reason on /login (for example other-device) means the visitor was just sent
  // there by the app; sending them away again would loop.
  hasReason: boolean;
}): ProxyAction {
  if (!input.signedIn && isProtectedPath(input.pathname)) {
    return "redirect-to-login";
  }
  if (input.signedIn && isAuthPage(input.pathname) && !input.hasReason) {
    return "redirect-to-dashboard";
  }
  return "continue";
}
