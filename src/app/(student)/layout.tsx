import Link from "next/link";
import { Button } from "@/components/ui/button";
import { brand } from "@/content/home";
import { logout } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/require-user";

// The frame of the student pages. Every page and action below still calls
// requireUser() itself: this layout only shows who is signed in (and never throws).
export default async function StudentLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="bg-background sr-only rounded px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <header className="bg-background/95 z-40 border-b backdrop-blur md:sticky md:top-0">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          {/* The name leads to the public homepage; Dashboard is the next link (DEC-84). */}
          <Link
            href="/"
            className="text-sm font-semibold max-md:inline-flex max-md:min-h-11 max-md:items-center sm:text-base"
          >
            {brand.name}
          </Link>
          <nav
            aria-label="Student"
            className="flex flex-wrap items-center gap-1 text-sm"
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
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}
