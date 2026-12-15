import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { brand } from "@/content/home";
import { logout } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/require-user";

// The frame of the student pages. Every page and action below still calls
// requireUser() itself: this layout only shows who is signed in (and never throws).
export default async function StudentLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();

  return (
    // "group": a page that marks itself data-wide (a running test, a practice session)
    // gets a wider frame, and the header's row widens with it (DEC-86).
    <div className="group flex min-h-svh flex-col">
      <a
        href="#main"
        className="bg-background sr-only rounded px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <header className="bg-background/95 z-40 border-b backdrop-blur md:sticky md:top-0">
        {/* The header uses the width of the screen (the owner, 2026-12-16, DEC-86): the
            logo and name, the six links and the student's name fit one row on a
            laptop, where the page's own narrower column made them three rows. */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2 md:px-6">
          {/* The name leads to the public homepage; Dashboard is the next link (DEC-84). */}
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-base font-semibold max-md:min-h-11 sm:text-xl"
          >
            <BrandLogo size={40} className="size-9 sm:size-10" />
            {brand.name}
          </Link>
          <nav
            aria-label="Student"
            className="flex flex-wrap items-center gap-1 text-sm lg:gap-2 lg:text-[0.95rem]"
          >
            {user?.role === "admin" ? (
              // An admin who opens a student page needs a way back (they have no student
              // dashboard, no plan and nothing to buy).
              <Link
                href="/admin"
                className="text-muted-foreground hover:text-foreground rounded px-2 py-2.5 font-medium max-md:inline-flex max-md:min-h-11 max-md:items-center"
              >
                Admin console
              </Link>
            ) : (
              <Link
                href="/dashboard"
                className="text-muted-foreground hover:text-foreground rounded px-2 py-2.5 max-md:inline-flex max-md:min-h-11 max-md:items-center"
              >
                Dashboard
              </Link>
            )}
            <Link
              href="/practice"
              className="text-muted-foreground hover:text-foreground rounded px-2 py-2.5 max-md:inline-flex max-md:min-h-11 max-md:items-center"
            >
              Practice
            </Link>
            <Link
              href="/tests"
              className="text-muted-foreground hover:text-foreground rounded px-2 py-2.5 max-md:inline-flex max-md:min-h-11 max-md:items-center"
            >
              Tests
            </Link>
            <Link
              href="/papers"
              className="text-muted-foreground hover:text-foreground rounded px-2 py-2.5 max-md:inline-flex max-md:min-h-11 max-md:items-center"
            >
              Previous Year Papers
            </Link>
            <Link
              href="/bookmarks"
              className="text-muted-foreground hover:text-foreground rounded px-2 py-2.5 max-md:inline-flex max-md:min-h-11 max-md:items-center"
            >
              Bookmarks
            </Link>
            {user?.role === "admin" ? null : (
              // Where a student buys, and renews while a plan is still running (the
              // dashboard prompts only appear once it has ended).
              <Link
                href="/subscribe"
                className="text-muted-foreground hover:text-foreground rounded px-2 py-2.5 max-md:inline-flex max-md:min-h-11 max-md:items-center"
              >
                Pricing &amp; Referral
              </Link>
            )}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {user ? (
              <span className="text-muted-foreground hidden max-w-40 truncate text-sm sm:inline">
                {user.fullName}
              </span>
            ) : null}
            <form action={logout}>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="max-md:h-11 max-md:px-3"
              >
                Log out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto w-full max-w-3xl flex-1 p-4 has-[[data-wide]]:max-w-6xl md:p-6"
      >
        {children}
      </main>
    </div>
  );
}
