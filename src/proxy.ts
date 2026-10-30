import { NextResponse, type NextRequest } from "next/server";
import { proxyAction } from "@/lib/auth/route-guards";
import { updateSession } from "@/lib/supabase/proxy";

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

  const action = proxyAction({
    signedIn: Boolean(claims),
    pathname,
    hasReason: searchParams.has("reason"),
  });

  if (action === "redirect-to-login") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return redirectTo(url, response);
  }

  if (action === "redirect-to-dashboard") {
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
