import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// Student and admin areas (section 7). Logged-out visitors are sent to /login.
const PROTECTED_PREFIXES = [
  "/dashboard",
  "/practice",
  "/tests",
  "/attempts",
  "/results",
  "/bookmarks",
  "/subscribe",
  "/account",
  "/admin",
];
// /reset-password is left out on purpose: the recovery link signs the user in
// first, so a logged-in visitor must be able to reach it.
const AUTH_PAGES = ["/login", "/register", "/forgot-password"];

function matches(pathname: string, prefixes: string[]) {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

// A redirect built here would drop the refreshed auth cookies and the no-store
// headers that updateSession put on its own response, so copy them across.
function redirectTo(url: URL, source: NextResponse) {
  const redirect = NextResponse.redirect(url);
  source.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  ["cache-control", "expires", "pragma"].forEach((name) => {
    const value = source.headers.get(name);
    if (value) redirect.headers.set(name, value);
  });
  return redirect;
}

// Optimistic checks only: reads the verified token, no database calls. The real
// authorisation is requireUser() / requireAdmin() inside each page and action.
export async function proxy(request: NextRequest) {
  const { response, claims } = await updateSession(request);
  const { pathname, search, searchParams } = request.nextUrl;

  if (!claims && matches(pathname, PROTECTED_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return redirectTo(url, response);
  }

  // Skipped when a reason is present, so a user who was just bounced to
  // /login?reason=other-device is not sent straight back (W1-07).
  if (claims && matches(pathname, AUTH_PAGES) && !searchParams.has("reason")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return redirectTo(url, response);
  }

  return response;
}

export const config = {
  // Everything except static files and images.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
